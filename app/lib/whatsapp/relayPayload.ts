import crypto from "crypto";
import { extractInboundMessages, parseReferral, type InboundWhatsAppMessage } from "@/app/lib/whatsapp/inboundProcessing";

// For WhatsApp numbers whose Meta webhook is owned by an automation tool
// (Make.com's "WhatsApp Business Cloud → Watch Events") rather than by this
// site. Meta lets an app register only one callback URL, so those messages
// never reach /api/webhooks/whatsapp; the tool forwards them here instead.
//
// Accepted body shapes (whatever is easiest to map in the tool):
//   flat:  { from, name, text, messageId, phoneNumberId, location }, plus
//          Meta's `referral` object, or { adId, adHeadline, adClickId }, for a
//          chat opened from a Meta ad
//   Meta:  the full webhook body { entry: [...] } or one change's value
//          { metadata, contacts, messages }

export function verifyRelaySecret(provided: string | null): boolean {
  const secret = process.env.WHATSAPP_RELAY_SECRET;
  if (!secret || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v)).trim();

export function parseRelayPayload(body: any): InboundWhatsAppMessage[] {
  if (!body || typeof body !== "object") return [];
  if (Array.isArray(body.entry)) return extractInboundMessages(body);
  if (Array.isArray(body.messages)) {
    return extractInboundMessages({ entry: [{ changes: [{ field: "messages", value: body }] }] });
  }
  const from = str(body.from).replace(/\D/g, "");
  const messageId = str(body.messageId || body.id);
  if (!from || !messageId) return [];
  return [{
    from,
    messageId,
    text: str(body.text),
    phoneNumberId: str(body.phoneNumberId),
    contactName: str(body.name) || undefined,
    referral: parseReferral(body.referral || { source_id: body.adId, headline: body.adHeadline, ctwa_clid: body.adClickId }),
  }];
}
