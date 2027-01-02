import Booking from "@/app/models/Booking";
import { resolveBranchForLead } from "@/app/lib/leadSourceMapping/resolveBranch";
import { buildDedupQuery } from "@/app/lib/leadSource/webhookProcessing";
import { extractAttributionTokenFromMessage, decodeAttributionToken, extractWaRefCode, stripWaRef, type WaAttributionPayload } from "@/app/lib/whatsappAttribution";
import { WaRef } from "@/app/models/WaRef";
import { normalizePhone } from "@/app/lib/phone";
import { qualifyAndPersist } from "@/app/lib/leadQualification/persist";

// Closes the WhatsApp attribution loop: Google Ads → Website → WhatsApp
// CTA (token embedded, see whatsappAttribution.ts) → this inbound webhook
// → the SAME Lead/Booking pipeline every other source uses. Deliberately
// no separate WhatsApp lead model and no separate branch-routing system —
// resolveBranchForLead() and Booking are reused exactly as they already
// are for JustDial/IndiaMART and the website itself.

export interface InboundWhatsAppMessage {
  phoneNumberId: string; // Meta's metadata.phone_number_id — WHICH of our branch numbers received this
  from: string;           // sender's wa_id (phone number, no '+')
  messageId: string;      // Meta's own message id (wamid...) — our idempotency key
  text: string;
  contactName?: string;
  referral?: WhatsAppReferral; // set when the chat was opened from a Facebook/Instagram ad or post
}

export interface WhatsAppReferral {
  paid: boolean;    // false only for an unpaid Facebook/Instagram post
  adId: string;     // empty when Meta gives a post's ID instead of an ad's
  headline: string;
  clickId: string;  // Meta's ctwa_clid; ads in WhatsApp Status don't have one
}

// Meta's `referral` object on a message. It may hold only source_url, when the
// patient sent the message before the ad had loaded in their WhatsApp. It never
// holds the campaign's name.
export function parseReferral(raw: any): WhatsAppReferral | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const clickId = str(raw.ctwa_clid, 1000);
  const sourceId = str(raw.source_id, 100);
  const headline = str(raw.headline, 200);
  if (!clickId && !sourceId && !headline && !raw.source_url) return undefined;
  const isPost = raw.source_type === "post";
  return { paid: !isPost || !!clickId, adId: isPost ? "" : sourceId, headline, clickId };
}

// Pure — parses Meta's actual WhatsApp Cloud API webhook payload shape
// (documented at developers.facebook.com/docs/whatsapp/cloud-api/webhooks/
// payload-examples) into the flat shape above. The same endpoint also
// delivers non-message "changes" (status callbacks — sent/delivered/read
// receipts, and changes with `field !== "messages"`) — those are silently
// skipped here, not errors. Only `type: "text"` messages are extracted:
// every other message type (image, audio, location, button reply, ...)
// has no text body to carry our attribution token in, so there is nothing
// for this module to attribute differently — its branch still gets
// created via the same Booking pipeline if a future extension adds
// non-text handling, but that's explicitly out of scope here.
export function extractInboundMessages(payload: unknown): InboundWhatsAppMessage[] {
  const out: InboundWhatsAppMessage[] = [];
  const entries = Array.isArray((payload as any)?.entry) ? (payload as any).entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      if (change?.field !== "messages") continue;
      const value = change?.value || {};
      const phoneNumberId = String(value?.metadata?.phone_number_id || "");
      const messages = Array.isArray(value?.messages) ? value.messages : [];
      const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
      for (const msg of messages) {
        if (msg?.type !== "text") continue;
        const contact = contacts.find((c: any) => c?.wa_id === msg?.from);
        out.push({
          phoneNumberId,
          from: String(msg?.from || ""),
          messageId: String(msg?.id || ""),
          text: String(msg?.text?.body || ""),
          contactName: contact?.profile?.name ? String(contact.profile.name) : undefined,
          referral: parseReferral(msg?.referral),
        });
      }
    }
  }
  return out;
}

export interface ProcessInboundResult {
  processed: boolean;
  reason?: string;
  bookingId?: unknown;
  branch?: string | null;
  // True when Meta sent ad details, or a valid attribution token was found —
  // false covers BOTH "no token present" and "token present but
  // unparseable" (edited/truncated by the customer). Either way the
  // conversion is still recorded, just as conversionChannel="whatsapp"
  // with source="whatsapp" itself rather than a guessed campaign — see
  // this function's fieldsToSet comment below.
  attributed: boolean;
}

async function resolveAttribution(text: string): Promise<WaAttributionPayload | null> {
  const code = extractWaRefCode(text);
  if (code) {
    const ref = await (WaRef as any).findOne({ code }).lean().catch(() => null);
    if (ref) {
      return { a: ref.attributionId, s: ref.source, m: ref.medium, c: ref.campaign, ci: ref.clickId, cit: ref.clickIdType };
    }
  }
  const token = extractAttributionTokenFromMessage(text);
  return token ? decodeAttributionToken(token) : null;
}

// Where the patient came from, as the lead stores it. Meta's own ad details
// come first; otherwise the code our website put in the message. Null when
// neither is there.
function campaignFields(referral: WhatsAppReferral | undefined, decoded: WaAttributionPayload | null): Record<string, unknown> | null {
  if (referral) {
    return {
      source: "meta",
      utmMedium: referral.paid ? "cpc" : "social",
      utmCampaign: "",
      utmContent: referral.headline,
      clickId: referral.clickId,
      clickIdType: referral.clickId ? "ctwa_clid" : "",
      attributionId: decoded?.a || "",
      providerMeta: { adId: referral.adId },
    };
  }
  if (!decoded) return null;
  return {
    source: decoded.s || "whatsapp",
    utmMedium: decoded.m || "",
    utmCampaign: decoded.c || "",
    clickId: decoded.ci || "",
    clickIdType: decoded.cit || "",
    attributionId: decoded.a || "",
  };
}

const CONVERSATION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function messageNote(text: string): string {
  return text ? `Inbound WhatsApp message: "${stripWaRef(text)}"` : "";
}

// Adds a later message to an existing lead's notes. Everything staff may have
// edited (status, branch, name, their own notes) stays. The campaign is filled
// in only when the lead has none yet. The write goes through only if the notes
// are unchanged since they were read, so messages arriving together, or a note
// staff save at that moment, aren't lost.
async function appendMessage(leadId: unknown, msg: InboundWhatsAppMessage, campaign: Record<string, unknown> | null): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const lead = await (Booking as any).findById(leadId).lean();
    if (!lead) throw new Error("WhatsApp lead was removed while adding a message");
    if (lead.externalCrmId === msg.messageId || lead.waMessageIds?.includes(msg.messageId)) return;

    const hasCampaign = lead.source !== "whatsapp" || lead.utmCampaign || lead.clickId;
    const fill = !!campaign && campaign.source !== "whatsapp" && !hasCampaign;
    // The lead keeps its first campaign, so a later ad is only noted.
    const ad = msg.referral;
    const adNote = ad?.paid && !fill
      ? `Came back from a Meta ad${ad.headline ? `: "${ad.headline}"` : ""}${ad.adId ? ` (ad ID ${ad.adId})` : ""}`
      : "";
    const set: Record<string, unknown> = {
      ...(fill ? campaign : {}),
      notes: [lead.notes, adNote, messageNote(msg.text)].filter(Boolean).join("\n"),
    };
    const res = await (Booking as any).updateOne(
      { _id: leadId, notes: lead.notes, waMessageIds: { $ne: msg.messageId } },
      { $set: set, $push: { waMessageIds: msg.messageId } }
    );
    if (res.matchedCount) return;
  }
  throw new Error("Could not add WhatsApp message to its lead");
}

// `fallbackLocation` — a branch slug the caller already knows (e.g. the Make
// relay for one branch's number), used only when no LeadSourceMapping
// matches the phone_number_id.
export async function processInboundWhatsAppMessage(msg: InboundWhatsAppMessage, fallbackLocation = ""): Promise<ProcessInboundResult> {
  if (!msg.messageId) return { processed: false, reason: "Missing message id", attributed: false };

  const phone = normalizePhone(msg.from);
  if (!phone) return { processed: false, reason: "Missing/invalid sender phone", attributed: false };

  // Branch resolution — the EXISTING multi-branch WhatsApp routing
  // (resolveBranchForLead's whatsappPhoneNumberId priority, see
  // app/lib/leadSourceMapping/resolveBranch.ts), the same function
  // outbound sending and JustDial/IndiaMART already use. Never guesses:
  // an unresolved branch still saves the lead, flagged for manual
  // assignment, exactly like every other lead-source path.
  const mapped = await resolveBranchForLead({ source: "whatsapp", whatsappPhoneNumberId: msg.phoneNumberId });
  const resolved = { branch: mapped.branch || fallbackLocation || null };

  // Attribution token — see whatsappAttribution.ts's contract in full. A
  // missing or unparseable token is NOT an error condition; it means this
  // conversation carries no recoverable campaign attribution, which is
  // recorded honestly (source stays "whatsapp" itself) rather than guessed.
  // Current CTAs send a short "Ref: K7P2QX" code (looked up in WaRef);
  // messages from before that change carry the long "(ref: <token>)".
  // A chat opened from a Meta ad carries Meta's ad details instead.
  const campaign = campaignFields(msg.referral, await resolveAttribution(msg.text));

  const fieldsToSet: Record<string, unknown> = {
    name: msg.contactName || "WhatsApp Lead",
    phone,
    source: "whatsapp",
    sourceAccount: msg.phoneNumberId,
    conversionChannel: "whatsapp",
    location: resolved.branch || "",
    branchUnresolved: !resolved.branch,
    utmMedium: "",
    utmCampaign: "",
    clickId: "",
    clickIdType: "",
    attributionId: "",
    ...(campaign ?? {}),
    notes: messageNote(msg.text),
    externalCrmId: msg.messageId,
  };

  // A message Meta or Make re-sends: already saved, so leave the lead alone.
  // Writing it again would undo any edits staff have made since.
  const dedupQuery = buildDedupQuery("whatsapp", msg.phoneNumberId, msg.messageId);
  const duplicate = dedupQuery ? await (Booking as any).findOne(dedupQuery) : null;
  if (duplicate) return { processed: true, bookingId: duplicate._id, branch: resolved.branch, attributed: !!campaign };

  // One lead per patient per branch number within 30 days: later messages go
  // into that lead's notes. The relay may not know the phone_number_id, so
  // then the branch itself tells two clinics' chats apart.
  const conversation = {
    conversionChannel: "whatsapp",
    sourceAccount: msg.phoneNumberId,
    phone,
    ...(msg.phoneNumberId ? {} : { location: resolved.branch || "" }),
  };
  const openLead = await (Booking as any)
    .findOne({ ...conversation, createdAt: { $gte: new Date(Date.now() - CONVERSATION_WINDOW_MS) } })
    .sort({ createdAt: -1 })
    .lean();
  if (openLead) {
    await appendMessage(openLead._id, msg, campaign);
    return { processed: true, bookingId: openLead._id, branch: resolved.branch, attributed: !!campaign };
  }

  // Two first messages sent seconds apart can both get here. They share this
  // key, which is unique in the database, so the second joins the first's lead.
  const idempotencyKey = ["wa", msg.phoneNumberId || resolved.branch || "", phone, new Date().toISOString().slice(0, 10)].join(":");
  let bookingId: unknown;
  try {
    const created = await (Booking as any).create({ ...fieldsToSet, idempotencyKey });
    bookingId = created._id;
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
    const winner = await (Booking as any).findOne({ idempotencyKey });
    if (!winner) throw err;
    await appendMessage(winner._id, msg, campaign);
    return { processed: true, bookingId: winner._id, branch: resolved.branch, attributed: !!campaign };
  }

  qualifyAndPersist({ ...fieldsToSet, _id: bookingId }, { reason: "auto:initial" }).catch(() => {});

  return { processed: true, bookingId, branch: resolved.branch, attributed: !!campaign };
}
