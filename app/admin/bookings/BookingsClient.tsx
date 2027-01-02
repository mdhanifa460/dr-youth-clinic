"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Search, X, ChevronLeft, ChevronRight, RefreshCw,
  MessageCircle, Phone, Calendar, AlertCircle,
  CheckCircle, Clock, TrendingUp, Users, Loader2, Edit2,
  IndianRupee, Filter, Download, Plus, History, StickyNote,
  Info, Repeat2, Trash2, Copy, Check,
} from "lucide-react";
import { isWhatsAppAd } from "@/app/lib/attribution/marketingChannel";
import { EXPORT_ALLOWED_ROLES, type AdminRole } from "@/app/lib/permissions";
import ConvertToAppointmentModal from "@/app/admin/components/ConvertToAppointmentModal";
import LeadExportModal from "@/app/admin/components/LeadExportModal";

// ─── Types ────────────────────────────────────────────────────────────────────

type BookingStatus =
  | "new" | "contacted" | "follow_up" | "confirmed"
  | "arrived" | "completed" | "no_show" | "cancelled";

type BookingSource =
  | "website" | "instagram" | "facebook" | "google"
  | "referral" | "walk_in" | "phone" | "whatsapp" | "other";

interface Booking {
  _id: string;
  bookingId?: string;
  name: string;
  phone: string;
  email?: string;
  service?: string;
  location?: string;
  // Set when this booking came in through a third-party lead-source
  // connector (JustDial/IndiaMART/...) whose provider account/phone
  // didn't match any configured Branch Mapping row — see
  // app/lib/leadSourceMapping/resolveBranch.ts. `location` is left blank
  // rather than guessed; this is what tells staff it needs assigning.
  branchUnresolved?: boolean;
  sourceAccount?: string;
  sourcePhone?: string;
  date?: string;
  time?: string;
  concern?: string;
  status: BookingStatus;
  source?: BookingSource;
  internalNote?: string;
  treatmentValue?: number;
  isReturnVisit?: boolean;
  // Abandoned-form recovery — see app/models/Booking.ts's own comment.
  isPartial?: boolean;
  assignedTo?: string;
  contactedAt?: string;
  convertedToAppointmentId?: string;
  rescheduleRequest?: { requestedDate: string; requestedTime: string; note?: string; requestedAt: string } | null;
  promoCode?: string;
  promoDiscount?: number;
  // Real campaign attribution (app/lib/utmAttribution.ts) — captured
  // automatically from utm_* query params via cookie, independent of the
  // `source` field above (which is a manual/hardcoded label that defaults
  // to "website" for every flow except landing pages). This is the
  // accurate signal for "did this actually come from a Google/Meta ad",
  // but was previously captured and stored with nowhere in the admin UI
  // that ever displayed it.
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  landingPage?: string;
  originalLandingPage?: string;
  firstTouchSource?: string;
  lastTouchSource?: string;
  // Marketing Attribution (Phase 2) — HOW this booking converted, kept
  // separate from `source` above (WHERE it came from). See
  // app/models/Booking.ts's conversionChannel comment.
  conversionChannel?: string;
  clickId?: string;
  clickIdType?: string;
  attributionId?: string;
  gender?: string;
  // Meta Lead Ads (and any future dynamic-question provider) — a form's
  // custom questions vary per form and are unbounded, so these are never
  // fixed columns; see app/models/Booking.ts's own comment. Purely
  // additive/optional — every non-dynamic-question lead simply has an
  // empty array here.
  customAnswers?: { questionId: string; question: string; answer: unknown; answerType: string }[];
  providerMeta?: { formId?: string; formName?: string; adId?: string; adSetId?: string; campaignId?: string };
  // VPN/proxy/datacenter risk signal (app/lib/ipIntelligence.ts) — a
  // staff-visible flag only, never a submission gate. undefined = the
  // lookup never completed or predates this field ("never checked", not
  // "clean").
  ipRiskFlagged?: boolean;
  createdAt: string;
}

interface Stats {
  byStatus: Record<string, number>;
  todayNew: number;
  pipelineValue: number;
  pipelineCount: number;
  avgResponseHours: number | null;
  sourceBreakdown: Record<string, number>;
  total: number;
}

interface Doctor { _id: string; name: string; locations: string[] }

interface Props {
  userRole: AdminRole;
  assignedClinics: string[];
  doctors: Doctor[];
}

// ─── Static data ──────────────────────────────────────────────────────────────

const STATUS_META: Record<BookingStatus, { label: string; dot: string; badge: string; icon: string }> = {
  new:        { label: "New Lead",   dot: "bg-blue-500",    badge: "bg-blue-50 text-blue-700 border-blue-200",       icon: "📥" },
  contacted:  { label: "Contacted",  dot: "bg-violet-500",  badge: "bg-violet-50 text-violet-700 border-violet-200", icon: "📞" },
  follow_up:  { label: "Follow Up",  dot: "bg-amber-500",   badge: "bg-amber-50 text-amber-700 border-amber-200",    icon: "🔄" },
  confirmed:  { label: "Confirmed",  dot: "bg-green-500",   badge: "bg-green-50 text-green-700 border-green-200",    icon: "✅" },
  arrived:    { label: "Arrived",    dot: "bg-teal-500",    badge: "bg-teal-50 text-teal-700 border-teal-200",       icon: "🏥" },
  completed:  { label: "Completed",  dot: "bg-emerald-600", badge: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: "🎉" },
  no_show:    { label: "No Show",    dot: "bg-red-500",     badge: "bg-red-50 text-red-700 border-red-200",          icon: "❌" },
  cancelled:  { label: "Cancelled",  dot: "bg-gray-400",    badge: "bg-gray-50 text-gray-500 border-gray-200",       icon: "🚫" },
};

const SOURCE_META: Record<string, { label: string; icon: string; color: string }> = {
  website:   { label: "Website",    icon: "🌐", color: "bg-blue-50 text-blue-600"    },
  "landing-page": { label: "Landing Page", icon: "🎯", color: "bg-violet-50 text-violet-600" },
  instagram: { label: "Instagram",  icon: "📸", color: "bg-pink-50 text-pink-600"    },
  facebook:  { label: "Facebook",   icon: "🔵", color: "bg-indigo-50 text-indigo-600"},
  // A real, honest value — not a gap to fix. A Meta ad click's own fbclid
  // genuinely can't tell Facebook from Instagram (see
  // inferSourceMediumFromClickId's own comment); this is what every such
  // lead is captured as now, instead of the old, actively wrong default
  // of always guessing "Facebook". Meta Lead Form native submissions
  // (app/lib/leadSource/metaWebhookProcessing.ts) already used this exact
  // value independently — this gives it a real badge instead of falling
  // through to the generic capitalized-source fallback.
  meta:      { label: "Meta (FB/IG)", icon: "📘", color: "bg-indigo-50 text-indigo-600"},
  google:    { label: "Google",     icon: "🔍", color: "bg-yellow-50 text-yellow-700"},
  referral:  { label: "Referral",   icon: "👥", color: "bg-green-50 text-green-600"  },
  walk_in:   { label: "Walk-in",    icon: "🚶", color: "bg-orange-50 text-orange-600"},
  phone:     { label: "Phone Call", icon: "📞", color: "bg-gray-50 text-gray-600"    },
  whatsapp:  { label: "WhatsApp",   icon: "💬", color: "bg-emerald-50 text-emerald-600"},
  just_dial: { label: "Just Dial",  icon: "📇", color: "bg-red-50 text-red-600"       },
  // Lead-source connector providers (app/admin/lead-sources) write their
  // own `provider` value straight to Booking.source — "justdial"/
  // "indiamart" (lowercase, no space) is the convention the connector
  // creation UI itself suggests, distinct from just_dial above (the
  // pre-existing manual-entry value from Settings.booking.sources,
  // "Just Dial" with a space — a staff member picking a source by hand
  // for a phone-in booking, not a webhook-driven one).
  justdial:  { label: "JustDial",   icon: "📇", color: "bg-red-50 text-red-600"       },
  indiamart: { label: "IndiaMART",  icon: "🛒", color: "bg-orange-50 text-orange-700" },
  crm:       { label: "CRM",        icon: "🔗", color: "bg-teal-50 text-teal-600"     },
  // Marketing Attribution (Phase 2) — the corrected acquisition-source
  // fallback for a website booking with no UTM/click-ID/referrer signal at
  // all (previously always fell through to "website" itself; see
  // app/api/booking/route.ts's resolvedSource comment). Matches GA4's own
  // "(direct)" convention.
  direct:    { label: "Direct",     icon: "🔗", color: "bg-slate-50 text-slate-600"   },
  other:     { label: "Other",      icon: "📌", color: "bg-gray-50 text-gray-500"    },
};

// `Booking.source` is open-ended — app/api/booking/route.ts's own
// resolvedSource falls back to the RAW utm_source string verbatim
// ("adwords", "bing", any ad platform's own value), not a fixed enum, so
// SOURCE_META above can never have every real key covered. The previous
// inline lookup, `SOURCE_META[source || "website"] || SOURCE_META.other`,
// silently displayed a real, correctly-captured source (e.g. "adwords")
// as the generic, unhelpful "Other" whenever it wasn't one of the
// hand-picked keys — reported live as "unable to check the UTM" even
// though the actual UTM data was fully present in the Marketing
// Attribution section right below it. "Other" should mean "genuinely no
// source data," never "a real value we didn't bother to add a label
// for." Preserves the exact existing behavior for a genuinely empty
// source (defaults to "website", unchanged) — only the "non-empty but
// unrecognized" case is different: it now shows the real value itself
// (capitalized) instead of "Other".
function getSourceMeta(source?: string) {
  const key = source || "website";
  if (SOURCE_META[key]) return SOURCE_META[key];
  if (!source) return SOURCE_META.other;
  return { label: source.charAt(0).toUpperCase() + source.slice(1), icon: SOURCE_META.other.icon, color: SOURCE_META.other.color };
}

// HOW a booking converted (Phase 2) — deliberately a separate small map
// from SOURCE_META above, which is WHERE it came from. "" covers a
// booking that predates this field (undefined) or one this route simply
// never set — displayed as an honest "Website (assumed)" rather than a
// confident claim, per the explicit "do not rewrite historical
// attribution" requirement: this is a DISPLAY fallback only, never
// written back to the database.
const CHANNEL_META: Record<string, { label: string; icon: string }> = {
  website:           { label: "Website",           icon: "🌐" },
  whatsapp:           { label: "WhatsApp",           icon: "💬" },
  google_lead_form:  { label: "Google Lead Form",   icon: "📝" },
  // Was missing entirely — found during this audit. A real,
  // conversionChannel-confirmed Meta Lead Form submission
  // (app/lib/leadSource/metaWebhookProcessing.ts sets this exact value)
  // had nowhere to match in this map, so channelLabel() fell all the way
  // through to the generic "Website (assumed — not recorded)" fallback —
  // not just vague, actively wrong for a channel the system was already
  // certain about.
  meta_lead_form:    { label: "Meta Lead Form",     icon: "📘" },
  justdial:           { label: "JustDial",           icon: "📇" },
  indiamart:          { label: "IndiaMART",          icon: "🛒" },
  other:              { label: "Other",              icon: "📌" },
};
function channelLabel(channel?: string, source?: string): { label: string; icon: string; assumed: boolean } {
  if (channel && CHANNEL_META[channel]) return { ...CHANNEL_META[channel], assumed: false };
  // A real, written conversionChannel value with no hand-picked label yet
  // — e.g. a lead-source connector provider added after this map was last
  // updated (Admin -> Lead Sources lets an admin create one for any new
  // vendor; conversionChannel is written as that provider's raw key, see
  // webhookProcessing.ts's own comment). Same "never silently relabel a
  // real value as something else" fix getSourceMeta() already got —
  // without this, a genuinely-recorded channel this map doesn't know
  // about yet fell all the way through to "Website (assumed — not
  // recorded)", which is worse than just showing the real value: it's
  // confidently wrong about something the system actually knew.
  if (channel) {
    return { label: channel.charAt(0).toUpperCase() + channel.slice(1).replace(/_/g, ' '), icon: "📌", assumed: false };
  }
  // No conversionChannel recorded at all (a booking that predates this
  // field, or a creation path this phase didn't touch) — infer the most
  // likely channel from `source` for DISPLAY only; never written back to
  // the DB.
  if (source && CHANNEL_META[source]) return { ...CHANNEL_META[source], assumed: true };
  return { ...CHANNEL_META.website, assumed: true };
}

// Compact "via google/cpc" chip for real campaign attribution — separate
// from the `source` badge above (which is often just the unhelpful
// "Website" default; see the Booking interface comment). Only ever
// rendered when lastTouchSource is actually present, since most bookings
// today have no UTM data at all (the visit's URL never carried utm_*
// params) — this makes the presence/absence of real ad-click data
// visible at a glance, instead of a misleading blank/default everywhere.
function CampaignChip({ lastTouchSource, utmCampaign }: { lastTouchSource?: string; utmCampaign?: string }) {
  if (!lastTouchSource) return null;
  return (
    <span
      title={`Real campaign attribution (source/medium${utmCampaign ? "/campaign" : ""}) — captured from the URL this visitor arrived on, distinct from the manual "Source" label`}
      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 mt-1"
    >
      🎯 {lastTouchSource}{utmCampaign ? ` · ${utmCampaign}` : ""}
    </span>
  );
}

// A raw gclid/fbclid/campaign-ID string means nothing to a non-technical
// reader on its own — it's genuinely just an opaque token that ad
// platforms use internally to join a click to a conversion. Rather than
// hide it (staff sometimes DO need to hand it to Google/Meta support, or
// search it in Ads Manager), show it small, labeled with what platform it
// belongs to, with one line explaining what it's FOR, and a one-tap copy
// button instead of expecting anyone to select/copy raw monospace text.
function CopyableValue({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard permission denied or unavailable — the value is
          // still visible on screen to select manually, so this just
          // silently skips the convenience, never breaks the view.
        }
      }}
      title="Copy to clipboard"
      className="inline-flex items-center gap-1 max-w-full font-mono text-amber-900 hover:text-amber-700 text-left"
    >
      <span className="truncate">{value}</span>
      {copied
        ? <Check size={11} className="shrink-0 text-emerald-600" />
        : <Copy size={11} className="shrink-0 opacity-50" />}
    </button>
  );
}

// Which ad platform a click ID belongs to, and — the actual point of this
// request — a plain-English sentence for what it's even FOR, since
// "gclid" / "fbclid" mean nothing to non-technical staff.
const CLICK_ID_META: Record<string, { platform: string; explainer: string }> = {
  gclid:  { platform: "Google Ads",              explainer: "Google's own reference number for this exact ad click. Not something to read — it lets this lead be matched back to the precise Google Ads campaign/keyword if ever needed." },
  gbraid: { platform: "Google Ads (iOS app)",     explainer: "Google's privacy-safe click reference for an app-attributed ad click on iPhone." },
  wbraid: { platform: "Google Ads (web, privacy-safe)", explainer: "Google's privacy-safe click reference for a web ad click." },
  fbclid: { platform: "Meta Ads (Facebook / Instagram)", explainer: "Meta's own reference number for this exact ad click. Lets this lead be matched back to the precise Facebook/Instagram ad if ever needed." },
  ctwa_clid: { platform: "Meta WhatsApp ad", explainer: "Meta's own reference number for the ad click that opened this WhatsApp chat." },
};

// The single, plain-English "how did this person find us" sentence — the
// same job Google Ads/Meta Ads Manager do natively by leading with a
// Campaign name and only showing raw IDs as a secondary detail, and the
// same idea as GA4's "Default channel group" or a CRM's "Original
// Source" field. Built specifically because a bare grid of Source/
// Medium/Click-ID fields makes every reader reassemble the story
// themselves — and for several real leads (an organic search, a native
// Meta Lead Form ad with no campaign name yet fetched) that grid can look
// "empty" even though real signal exists. This never changes what's
// stored — display only, computed fresh from whatever fields the booking
// actually has.
function getChannelStory(booking: Booking): { icon: string; headline: string; note?: string } {
  const source = (booking.utmSource || booking.source || "").toLowerCase();
  const medium = (booking.utmMedium || "").toLowerCase();
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  // A native lead-ad form (visitor never even reached the website —
  // Meta/Google collected the lead inside their own app) is its own,
  // unambiguous story, and by definition always a paid ad.
  if (booking.conversionChannel === "meta_lead_form" || booking.providerMeta?.formId) {
    return {
      icon: "📘",
      headline: "Submitted a Meta (Facebook/Instagram) Lead Form ad",
      note: booking.utmCampaign
        ? `Campaign: ${booking.utmCampaign}`
        : "Campaign name wasn't auto-fetched — see the Meta Ads reference below to look it up in Ads Manager.",
    };
  }
  if (booking.conversionChannel === "google_lead_form") {
    return {
      icon: "🔴",
      headline: "Submitted a Google Lead Form ad",
      note: booking.utmCampaign ? `Campaign: ${booking.utmCampaign}` : "Never visited the website — collected directly inside Google's ad format.",
    };
  }

  // A WhatsApp chat opened straight from a Meta ad: Meta sends the ad's
  // headline and ID, never the campaign's name.
  if (isWhatsAppAd(booking)) {
    return {
      icon: "📘",
      headline: "Opened WhatsApp from a Meta ad (Facebook/Instagram)",
      note: booking.utmContent ? `Ad headline: ${booking.utmContent}` : undefined,
    };
  }

  // A click ID is the strongest signal available on a real website visit
  // — it means an ad platform itself tagged the click, regardless of
  // whether utm_medium happened to be set correctly too.
  if (booking.clickIdType === "fbclid") {
    return { icon: "📘", headline: "Clicked a paid Meta ad (Facebook/Instagram)", note: booking.utmCampaign ? `Campaign: ${booking.utmCampaign}` : undefined };
  }
  if (booking.clickIdType === "gclid" || booking.clickIdType === "gbraid" || booking.clickIdType === "wbraid") {
    return { icon: "🔴", headline: "Clicked a paid Google ad", note: booking.utmCampaign ? `Campaign: ${booking.utmCampaign}` : undefined };
  }

  const PAID_MEDIUMS = ["cpc", "ppc", "paid", "paidsearch", "paid-search", "display"];
  if (PAID_MEDIUMS.includes(medium)) {
    return { icon: "📢", headline: `Clicked a paid ad${source ? ` on ${cap(source)}` : ""}`, note: booking.utmCampaign ? `Campaign: ${booking.utmCampaign}` : undefined };
  }

  const SEARCH_ENGINES = ["google", "bing", "yahoo", "duckduckgo", "baidu"];
  if (medium === "organic" && SEARCH_ENGINES.includes(source)) {
    return { icon: "🔍", headline: `Found us via ${cap(source)} Search`, note: "Unpaid, organic search result — not an ad click." };
  }

  const SOCIAL_SITES = ["facebook", "instagram", "linkedin", "twitter", "youtube"];
  if (medium === "social" || SOCIAL_SITES.includes(source)) {
    return { icon: "📱", headline: `Found us via ${cap(source || "social media")}`, note: "An organic post, bio link, or shared link — not a paid ad." };
  }

  if (medium === "referral") {
    return { icon: "🔗", headline: `Came from another website${source ? ` (${source})` : ""}` };
  }

  if (source === "direct" || medium === "none" || (!source && !medium && !booking.clickId)) {
    return { icon: "⌨️", headline: "Typed the website directly, or used a bookmark/saved link", note: "No ad, search engine, or referring link detected for this visit." };
  }

  return { icon: "📌", headline: source ? cap(source) : "Source unclear" };
}

const SERVICES    = ["Skin", "Hair", "Laser", "Plastic Surgery", "Other"];
const LOCATIONS   = ["Chennai", "Bangalore", "Kochi", "Coimbatore"];
const PIPELINE_STATUSES: BookingStatus[] = ["new","contacted","follow_up","confirmed","arrived","completed"];
const ALL_STATUSES: BookingStatus[] = ["new","contacted","follow_up","confirmed","arrived","completed","no_show","cancelled"];

function fmtINR(n: number) {
  return "₹" + n.toLocaleString("en-IN");
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 1) return `${Math.floor(diff / 60000)}m ago`;
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: BookingStatus }) {
  const m = STATUS_META[status] || STATUS_META.new;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${m.badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
      {m.label}
    </span>
  );
}

// ─── Stats Bar ────────────────────────────────────────────────────────────────

function StatsBar({ stats, loading }: { stats: Stats | null; loading: boolean }) {
  const cards = [
    {
      label: "New Today",
      value: loading ? "—" : String(stats?.todayNew ?? 0),
      icon: <Plus size={16} className="text-blue-600" />,
      bg: "bg-blue-50",
      sub: "leads submitted",
    },
    {
      label: "Confirmed",
      value: loading ? "—" : String(stats?.byStatus?.confirmed ?? 0),
      icon: <CheckCircle size={16} className="text-green-600" />,
      bg: "bg-green-50",
      sub: "slots locked in",
    },
    {
      label: "Pipeline",
      value: loading ? "—" : fmtINR(stats?.pipelineValue ?? 0),
      icon: <IndianRupee size={16} className="text-violet-600" />,
      bg: "bg-violet-50",
      sub: `${stats?.pipelineCount ?? 0} confirmed bookings`,
    },
    {
      label: "Avg Response",
      value: loading ? "—" : stats?.avgResponseHours != null ? `${stats.avgResponseHours}h` : "N/A",
      icon: <Clock size={16} className="text-amber-600" />,
      bg: "bg-amber-50",
      sub: "time to first contact",
    },
    {
      label: "Total Leads",
      value: loading ? "—" : String(stats?.total ?? 0),
      icon: <Users size={16} className="text-gray-600" />,
      bg: "bg-gray-50",
      sub: "all time",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
      {cards.map((c) => (
        <div key={c.label} className={`${c.bg} rounded-2xl p-4 border border-white shadow-sm`}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide">{c.label}</span>
            {c.icon}
          </div>
          <p className="text-2xl font-bold text-gray-800 leading-none">{c.value}</p>
          <p className="text-[11px] text-gray-400 mt-1">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}

// ─── Status Pipeline row ──────────────────────────────────────────────────────

function PipelineBar({ current, onChange, saving }: {
  current: BookingStatus;
  onChange: (s: BookingStatus) => void;
  saving: boolean;
}) {
  return (
    <div className="mb-4">
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Status Pipeline</p>
      <div className="flex items-center gap-1 flex-wrap">
        {PIPELINE_STATUSES.map((s, i) => {
          const m = STATUS_META[s];
          const isActive = s === current;
          const isPast   = PIPELINE_STATUSES.indexOf(current) > i;
          return (
            <div key={s} className="flex items-center gap-1">
              <button
                onClick={() => onChange(s)}
                disabled={saving}
                title={m.label}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all
                  ${isActive ? `${m.badge} shadow-sm ring-1 ring-current` : isPast ? "bg-gray-50 text-gray-400 border-gray-100" : "bg-white text-gray-400 border-gray-200 hover:border-gray-300"}
                `}
              >
                {m.icon} {m.label}
              </button>
              {i < PIPELINE_STATUSES.length - 1 && (
                <ChevronRight size={10} className="text-gray-300 shrink-0" />
              )}
            </div>
          );
        })}
        {/* Special statuses */}
        <div className="flex gap-1 ml-2 pl-2 border-l border-gray-200">
          {(["no_show","cancelled"] as BookingStatus[]).map((s) => {
            const m = STATUS_META[s];
            return (
              <button key={s} onClick={() => onChange(s)} disabled={saving} title={m.label}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all
                  ${s === current ? `${m.badge} shadow-sm ring-1 ring-current` : "bg-white text-gray-400 border-gray-200 hover:border-gray-300"}
                `}
              >
                {m.icon} {m.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Right Drawer ─────────────────────────────────────────────────────────────

export function BookingDrawer({
  booking, onClose, onUpdate, doctors,
}: {
  booking: Booking;
  onClose: () => void;
  onUpdate: (updated: Partial<Booking>) => void;
  doctors: Doctor[];
}) {
  const [tab,        setTab]        = useState<"details"|"notes"|"history">("details");
  const [status,     setStatusVal]  = useState<BookingStatus>(booking.status);
  const [note,       setNote]       = useState(booking.internalNote || "");
  const [value,      setValue]      = useState(String(booking.treatmentValue || ""));
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingNote,   setSavingNote]   = useState(false);
  const [savedValue,   setSavedValue]   = useState(String(booking.treatmentValue || ""));
  const [savingValue,  setSavingValue]  = useState(false);
  const [valueError,   setValueError]   = useState("");

  // Branch assignment — mirrors saveNote's own PATCH pattern exactly.
  // Authorization is enforced the same way every other field in this
  // drawer already is: server-side, by /api/admin/bookings/[id]'s own
  // requirePermission("bookings", "full") — status/notes/reschedule have
  // no separate client-side gate either, so a one-off check here would be
  // inconsistent with this component's own established convention rather
  // than an added safeguard.
  const [location,     setLocationVal] = useState(booking.location || "");
  const [savingLocation, setSavingLocation] = useState(false);
  const [locationSaved,  setLocationSaved]  = useState(false);
  const [history,    setHistory]    = useState<{ bookings: any[]; appointments: any[]; timeline: any[]; totalVisits: number } | null>(null);
  const [histLoading,setHistLoading]= useState(false);
  const [showConvert,setShowConvert]= useState(false);
  const [convertedId,setConvertedId]= useState(booking.convertedToAppointmentId || "");
  const [convSuccess,setConvSuccess]= useState("");

  // Reschedule (change preferred date/time)
  const [reschedDate,    setReschedDate]    = useState(booking.date || "");
  const [reschedTime,    setReschedTime]    = useState(booking.time || "");
  const [reschedReason,  setReschedReason]  = useState("");
  const [savingResched,  setSavingResched]  = useState(false);
  const [reschedDone,    setReschedDone]    = useState(false);

  // Patient-initiated reschedule request, from /my-appointments — distinct
  // from the admin's own "Preferred Slot" editor above: this is a request
  // the patient made, sitting on the booking until an admin approves
  // (applies the requested date/time) or declines (dismisses it, keeping
  // the current slot) it.
  const [reschedRequest, setReschedRequest] = useState(booking.rescheduleRequest || null);
  const [actioningRequest, setActioningRequest] = useState<"approve" | "decline" | null>(null);

  const waNumber = (booking.phone || "").replace(/\D/g, "");
  const waHref   = waNumber ? `https://wa.me/${waNumber}?text=Hi%20${encodeURIComponent(booking.name)}%2C%20this%20is%20DR%20Youth%20Clinic%20regarding%20your%20booking.` : null;
  const telHref  = waNumber ? `tel:+${waNumber}` : null;

  const loadHistory = useCallback(async () => {
    if (!booking.phone) return;
    setHistLoading(true);
    const res  = await fetch(`/api/admin/bookings/patient-history?phone=${encodeURIComponent(booking.phone)}`);
    const data = await res.json();
    if (data.success) setHistory(data.data);
    setHistLoading(false);
  }, [booking.phone]);

  useEffect(() => {
    if (tab === "history") loadHistory();
  }, [tab, loadHistory]);

  async function updateStatus(s: BookingStatus) {
    if (s === status) return;
    setSavingStatus(true);
    const res  = await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: s, ...(s === "contacted" ? { setContactedAt: true } : {}) }),
    });
    if (res.ok) { setStatusVal(s); onUpdate({ status: s }); }
    setSavingStatus(false);
  }

  async function saveReschedule() {
    if (!reschedDate || !reschedTime) return;
    setSavingResched(true);
    const res = await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: reschedDate, time: reschedTime }),
    });
    if (res.ok) {
      onUpdate({ date: reschedDate, time: reschedTime });
      setReschedDone(true);
      setTimeout(() => setReschedDone(false), 3000);
    }
    setSavingResched(false);
  }

  async function approveReschedRequest() {
    if (!reschedRequest) return;
    setActioningRequest("approve");
    const res = await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: reschedRequest.requestedDate, time: reschedRequest.requestedTime, rescheduleRequest: null }),
    });
    if (res.ok) {
      onUpdate({ date: reschedRequest.requestedDate, time: reschedRequest.requestedTime });
      setReschedDate(reschedRequest.requestedDate);
      setReschedTime(reschedRequest.requestedTime);
      setReschedRequest(null);
    }
    setActioningRequest(null);
  }

  async function declineReschedRequest() {
    setActioningRequest("decline");
    const res = await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rescheduleRequest: null }),
    });
    if (res.ok) setReschedRequest(null);
    setActioningRequest(null);
  }

  async function saveNote() {
    setSavingNote(true);
    await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internalNote: note, treatmentValue: value ? Number(value) : null }),
    });
    onUpdate({ internalNote: note, treatmentValue: value ? Number(value) : undefined });
    setSavingNote(false);
  }

  // The value box sits on the Details tab, so it saves from there. It used
  // to save only with "Save Note" on the Notes tab, and a value typed and
  // left was lost when the drawer closed.
  async function saveValue() {
    const n = value.trim() === "" ? null : Number(value);
    if (n !== null && (!Number.isFinite(n) || n < 0)) { setValueError("Enter an amount in rupees, or leave it empty."); return; }
    setSavingValue(true); setValueError("");
    const res = await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ treatmentValue: n }),
    });
    setSavingValue(false);
    if (!res.ok) { setValueError("Couldn't save. Try again."); return; }
    setSavedValue(value);
    onUpdate({ treatmentValue: n ?? undefined });
  }

  async function saveLocation(newLocation: string) {
    if (!newLocation || newLocation === location) return;
    setSavingLocation(true);
    const res = await fetch(`/api/admin/bookings/${booking._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ location: newLocation }),
    });
    if (res.ok) {
      setLocationVal(newLocation);
      // The PATCH route always clears branchUnresolved server-side once a
      // real location is set — mirrored here so the "needs assignment"
      // warning disappears immediately without waiting on a full refetch.
      onUpdate({ location: newLocation, branchUnresolved: false });
      setLocationSaved(true);
      setTimeout(() => setLocationSaved(false), 2000);
    }
    setSavingLocation(false);
  }

  const src = getSourceMeta(booking.source);

  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={onClose} />
      <div className="fixed right-0 top-0 h-full w-full max-w-md z-40 flex flex-col bg-white shadow-2xl border-l border-gray-200 overflow-hidden">

        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-[#f6faff] to-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-[#0B2560] text-lg leading-tight truncate">{booking.name}</h2>
                {booking.isReturnVisit && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full shrink-0">
                    <Repeat2 size={10} /> Returning
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1 text-sm text-gray-500">
                <span className="font-mono">{booking.phone}</span>
                {booking.email && <span className="text-gray-400">·</span>}
                {booking.email && <span className="text-xs truncate">{booking.email}</span>}
              </div>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <StatusBadge status={status} />
                {/* Abandoned-form recovery (app/api/lp/[slug]/partial-lead)
                    — this visitor typed their own number but never hit
                    Submit. Flagged distinctly so staff open with an
                    honest "we noticed you were checking out our site..."
                    rather than treating it as a completed booking. */}
                {booking.isPartial && (
                  <span
                    title="This visitor typed their details but didn't complete the form — reach out with an honest 'we noticed you were checking out our site' opener, not as a completed booking"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200"
                  >
                    💾 Partial — didn&apos;t complete
                  </span>
                )}
                <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${src.color}`}>
                  {src.icon} {src.label}
                </span>
                {/* Campaign visible at a glance, not just buried in the
                    Details tab — same chip the list row already uses. */}
                <CampaignChip lastTouchSource={booking.lastTouchSource} utmCampaign={booking.utmCampaign} />
                <span className="text-[11px] text-gray-400">{timeAgo(booking.createdAt)}</span>
              </div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 shrink-0 mt-0.5">
              <X size={18} />
            </button>
          </div>

          {/* Quick actions */}
          <div className="flex items-center gap-2 mt-3">
            {waHref && (
              <a href={waHref} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs font-semibold bg-[#25D366] text-white px-3 py-1.5 rounded-xl hover:brightness-105 transition">
                <MessageCircle size={13} /> WhatsApp
              </a>
            )}
            {telHref && (
              <a href={telHref}
                className="flex items-center gap-1.5 text-xs font-semibold bg-[#0B2560] text-white px-3 py-1.5 rounded-xl hover:bg-[#0d2d72] transition">
                <Phone size={13} /> Call
              </a>
            )}
            {!convertedId ? (
              <button
                onClick={() => setShowConvert(true)}
                className="flex items-center gap-1.5 text-xs font-semibold border border-[#0B2560] text-[#0B2560] px-3 py-1.5 rounded-xl hover:bg-[#f6faff] transition ml-auto">
                <Calendar size={13} /> → Appointment
              </button>
            ) : (
              <span className="flex items-center gap-1 text-xs text-emerald-700 font-semibold bg-emerald-50 px-3 py-1.5 rounded-xl ml-auto">
                <CheckCircle size={12} /> Converted
              </span>
            )}
          </div>
          {convSuccess && (
            <div className="mt-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              ✅ Appointment created: {convSuccess}. <a href="/admin/appointments" className="underline">View Appointments →</a>
            </div>
          )}
        </div>

        {/* Pipeline */}
        <div className="px-5 py-3 border-b border-gray-100 shrink-0">
          <PipelineBar current={status} onChange={updateStatus} saving={savingStatus} />
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100 shrink-0">
          {([
            { key: "details", label: "Details",  icon: <Info size={13} /> },
            { key: "notes",   label: "Notes",    icon: <StickyNote size={13} /> },
            { key: "history", label: "History",  icon: <History size={13} /> },
          ] as const).map(({ key, label, icon }) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition-colors
                ${tab === key ? "border-[#0B2560] text-[#0B2560]" : "border-transparent text-gray-400 hover:text-gray-600"}`}>
              {icon} {label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto">

          {/* ── Details tab ── */}
          {tab === "details" && (
            <div className="px-5 py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Service",    value: booking.service  || "—" },
                  { label: "Booking ID", value: booking.bookingId || "—" },
                  { label: "Source",     value: src.label },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-gray-50 rounded-xl p-3">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-0.5">{label}</p>
                    <p className="text-sm font-semibold text-gray-700">{value}</p>
                  </div>
                ))}
              </div>

              {/* Branch — editable, not just displayed. Was read-only text
                  before this; the PATCH API already accepted a location
                  update, nothing in the UI let staff actually send one.
                  Matters most for a lead-source booking (JustDial/
                  IndiaMART/...) that came in with no matching Branch
                  Mapping row — booking.branchUnresolved flags exactly
                  that case, shown here as a warning instead of a quiet
                  blank field, since an unassigned branch means nobody
                  knows which clinic should follow up. */}
              <div className={`rounded-xl p-3 ${booking.branchUnresolved ? "bg-amber-50 border border-amber-200" : "bg-gray-50"}`}>
                <p className={`text-[10px] font-bold uppercase tracking-wide mb-1.5 flex items-center gap-1 ${booking.branchUnresolved ? "text-amber-700" : "text-gray-400"}`}>
                  {booking.branchUnresolved && <AlertCircle size={11} />}
                  Branch{booking.branchUnresolved ? " — needs assignment" : ""}
                </p>
                {booking.branchUnresolved && (
                  <p className="text-xs text-amber-700 mb-2">
                    This lead came in from {booking.source || "an external source"} with no matching branch
                    mapping — pick the right clinic below.
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <select
                    value={location}
                    onChange={(e) => saveLocation(e.target.value)}
                    disabled={savingLocation}
                    className="flex-1 border border-gray-200 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:border-[#0B2560] disabled:opacity-50 capitalize"
                  >
                    <option value="">Select branch…</option>
                    {LOCATIONS.map((l) => (
                      <option key={l} value={l.toLowerCase()}>{l}</option>
                    ))}
                  </select>
                  {savingLocation && <Loader2 size={14} className="animate-spin text-gray-400 shrink-0" />}
                  {locationSaved && <CheckCircle size={14} className="text-emerald-500 shrink-0" />}
                </div>
              </div>

              {/* Marketing Attribution (Phase 2) — Source/Medium/Campaign
                  answer WHERE this lead came from; Conversion Channel
                  answers HOW it converted; both are independent of the
                  `source` badge shown at the top of this drawer (which,
                  since Phase 2, already holds the corrected acquisition
                  source itself — "google"/"direct"/etc. — not a generic
                  "website" label). Renders whenever there's ANY signal to
                  show — a real conversionChannel, UTM data, or a click ID —
                  so a WhatsApp/Google Lead Form conversion with no UTM
                  fields still shows its channel. */}
              {(booking.utmSource || booking.utmCampaign || booking.utmMedium || booking.conversionChannel ||
                booking.lastTouchSource || booking.firstTouchSource || booking.clickId ||
                booking.providerMeta?.campaignId || booking.providerMeta?.adId || booking.providerMeta?.adSetId) && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                  <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                    🎯 Marketing Attribution
                  </p>
                  {(() => {
                    const story = getChannelStory(booking);
                    return (
                      <div className="flex items-start gap-2 mb-3 pb-3 border-b border-amber-200">
                        <span className="text-lg leading-none shrink-0">{story.icon}</span>
                        <div className="min-w-0">
                          <p className="text-amber-900 font-bold text-sm leading-snug">{story.headline}</p>
                          {story.note && <p className="text-amber-600/90 text-[11px] mt-0.5 leading-snug">{story.note}</p>}
                        </div>
                      </div>
                    );
                  })()}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Source</p>
                      <p className="text-amber-900 font-semibold capitalize">{booking.source || "—"}</p>
                    </div>
                    <div>
                      <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Medium</p>
                      <p className="text-amber-900 font-semibold capitalize">{booking.utmMedium || "—"}</p>
                    </div>
                    {(() => {
                      // Same "explain the blank, don't just show nothing"
                      // fix as Search Term below — a real paid click
                      // (clickId present) with no campaign name captured
                      // is a different, equally real situation from a
                      // Meta Lead Form's name pending ID lookup, and both
                      // are different again from "there's genuinely no
                      // campaign at all" (organic/direct/referral —
                      // correctly shows nothing).
                      if (!booking.utmCampaign && !booking.providerMeta?.campaignId && !booking.clickId) return null;
                      // Meta never sends it with a WhatsApp chat; the ad's own
                      // headline and ID are shown below instead.
                      if (!booking.utmCampaign && isWhatsAppAd(booking)) return null;
                      return (
                        <div className="col-span-2">
                          <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Campaign</p>
                          {booking.utmCampaign ? (
                            <p className="text-amber-900 font-semibold">{booking.utmCampaign}</p>
                          ) : booking.providerMeta?.campaignId ? (
                            <p className="text-amber-700 text-xs italic">Name not available yet — matched by ID in the Meta Ads reference below</p>
                          ) : (
                            <p className="text-amber-700 text-[11px] italic leading-snug">
                              Not captured on this click — the ad account&apos;s URL doesn&apos;t pass a campaign name yet. Ask them to add utm_campaign to the Final URL suffix to capture this going forward.
                            </p>
                          )}
                        </div>
                      );
                    })()}
                    {(() => {
                      const ch = channelLabel(booking.conversionChannel, booking.source);
                      return (
                        <div className="col-span-2">
                          <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Conversion Channel</p>
                          <p className="text-amber-900 font-semibold">
                            {ch.icon} {ch.label}{ch.assumed && <span className="text-amber-500 font-normal"> (assumed — not recorded)</span>}
                          </p>
                        </div>
                      );
                    })()}
                    {(() => {
                      // Reported live: "search term missing for some leads,
                      // problem is some have not came" — a blank field with
                      // no explanation reads as broken/inconsistent tracking.
                      // It almost never is — these are two DIFFERENT real
                      // reasons, and only one of them is actually fixable:
                      //
                      // 1. Organic (unpaid) search — Google/Bing have not
                      //    shared real search terms with ANY website since
                      //    ~2013 (search went HTTPS-only; shows up
                      //    everywhere, including Google's own Search
                      //    Console, as "(not provided)"). No code fix
                      //    exists for this, on this site or any other.
                      // 2. A paid Google Ads click whose own Final URL
                      //    doesn't include the keyword — gclid/wbraid/
                      //    gbraid is still present (the click IS being
                      //    tracked), but utm_term was never appended, so
                      //    there's genuinely nothing captured. This one IS
                      //    fixable, on the ad account's side: add
                      //    utm_term={'{'}keyword{'}'} to the campaign's Final
                      //    URL suffix going forward.
                      const source = (booking.utmSource || booking.source || "").toLowerCase();
                      const medium = (booking.utmMedium || "").toLowerCase();
                      const SEARCH_ENGINES = ["google", "bing", "yahoo", "duckduckgo", "baidu"];
                      const isOrganicSearch = medium === "organic" && SEARCH_ENGINES.includes(source);
                      const isPaidGoogleClick = ["gclid", "gbraid", "wbraid"].includes(booking.clickIdType || "");
                      const showTermRow = !!booking.utmTerm || isOrganicSearch || isPaidGoogleClick;

                      return (
                        <>
                          {showTermRow && (
                            <div>
                              <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Search Term / Keyword</p>
                              {booking.utmTerm ? (
                                <p className="text-amber-900 font-mono truncate">{booking.utmTerm}</p>
                              ) : isOrganicSearch ? (
                                <p className="text-amber-700 text-[11px] italic leading-snug">
                                  Not shared by {source.charAt(0).toUpperCase() + source.slice(1)} for unpaid search results — a privacy restriction on every website since ~2013, not a tracking gap here.
                                </p>
                              ) : (
                                <p className="text-amber-700 text-[11px] italic leading-snug">
                                  Not captured on this click — the Google Ads account&apos;s URL doesn&apos;t pass the keyword yet. Ask them to add utm_term={'{'}keyword{'}'} to the campaign&apos;s Final URL suffix to capture this going forward.
                                </p>
                              )}
                            </div>
                          )}
                          {booking.utmContent && (
                            <div>
                              <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Ad / Content Variant</p>
                              <p className="text-amber-900 font-mono truncate">{booking.utmContent}</p>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    {booking.clickId && (() => {
                      const idMeta = CLICK_ID_META[booking.clickIdType || ""] || { platform: booking.clickIdType || "Unknown platform", explainer: "An ad platform's own reference number for this specific click." };
                      return (
                        <div className="col-span-2">
                          <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Ad Click Reference — {idMeta.platform}</p>
                          <CopyableValue value={booking.clickId} />
                          <p className="text-amber-500/80 text-[10px] mt-0.5 leading-snug">{idMeta.explainer}</p>
                        </div>
                      );
                    })()}
                    {(booking.providerMeta?.campaignId || booking.providerMeta?.adId || booking.providerMeta?.adSetId) && (
                      <div className="col-span-2">
                        <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Meta Ads Reference</p>
                        <p className="text-amber-500/80 text-[10px] mb-1 leading-snug">
                          Meta&apos;s own IDs for the exact campaign/ad this lead came from — search these in Meta Ads Manager if the campaign name above isn&apos;t showing.
                        </p>
                        <div className="space-y-0.5">
                          {booking.providerMeta?.campaignId && (
                            <div className="flex items-center gap-1"><span className="text-amber-500 text-[10px] shrink-0">Campaign ID:</span> <CopyableValue value={booking.providerMeta.campaignId} /></div>
                          )}
                          {booking.providerMeta?.adSetId && (
                            <div className="flex items-center gap-1"><span className="text-amber-500 text-[10px] shrink-0">Ad Set ID:</span> <CopyableValue value={booking.providerMeta.adSetId} /></div>
                          )}
                          {booking.providerMeta?.adId && (
                            <div className="flex items-center gap-1"><span className="text-amber-500 text-[10px] shrink-0">Ad ID:</span> <CopyableValue value={booking.providerMeta.adId} /></div>
                          )}
                        </div>
                      </div>
                    )}
                    {booking.firstTouchSource && booking.firstTouchSource !== booking.lastTouchSource && (
                      <div className="col-span-2">
                        <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">First-ever visit (first touch)</p>
                        <p className="text-amber-900 font-mono">{booking.firstTouchSource}</p>
                      </div>
                    )}
                    {booking.landingPage && (
                      <div className="col-span-2">
                        <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">Landing Page</p>
                        <a
                          href={typeof window !== 'undefined' ? `${window.location.origin}${booking.landingPage}` : booking.landingPage}
                          target="_blank" rel="noopener noreferrer"
                          className="text-amber-900 font-mono text-xs underline decoration-amber-300 hover:text-amber-700 break-all"
                        >
                          {booking.landingPage}
                        </a>
                      </div>
                    )}
                    {booking.originalLandingPage && booking.originalLandingPage !== booking.landingPage && (
                      <div className="col-span-2">
                        <p className="text-amber-500 font-semibold uppercase tracking-wide text-[9px]">First-ever Entry Page</p>
                        <a
                          href={typeof window !== 'undefined' ? `${window.location.origin}${booking.originalLandingPage}` : booking.originalLandingPage}
                          target="_blank" rel="noopener noreferrer"
                          className="text-amber-900 font-mono text-xs underline decoration-amber-300 hover:text-amber-700 break-all"
                        >
                          {booking.originalLandingPage}
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Dynamic form answers — Meta Lead Ads (and any future
                  provider whose forms carry different custom questions).
                  Every form asks something different, so this is never a
                  fixed set of columns — questionId/question/answer/
                  answerType are all preserved exactly as the provider sent
                  them (see app/models/Booking.ts's customAnswers comment
                  and app/lib/leadSource/metaWebhookProcessing.ts's
                  normalizeMetaAnswers) rather than collapsed into a single
                  string, so a multiple_choice answer stays a real list a
                  staff member can actually read, not "[object Object]". */}
              {((booking.customAnswers && booking.customAnswers.length > 0) || booking.gender || booking.providerMeta?.formId) && (
                <div className="bg-violet-50 border border-violet-200 rounded-xl p-4">
                  <p className="text-[10px] font-bold text-violet-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                    📋 Form Answers
                  </p>
                  {booking.gender && (
                    <div className="mb-2">
                      <p className="text-violet-500 font-semibold uppercase tracking-wide text-[9px]">Gender</p>
                      <p className="text-violet-900 text-sm">{booking.gender}</p>
                    </div>
                  )}
                  {(booking.customAnswers || []).map((a, i) => (
                    <div key={a.questionId || i} className="mb-2 last:mb-0">
                      <p className="text-violet-500 font-semibold text-[11px] leading-snug">{a.question}</p>
                      <p className="text-violet-900 text-sm">
                        {Array.isArray(a.answer) ? a.answer.join(", ") : String(a.answer ?? "—")}
                      </p>
                    </div>
                  ))}
                  {booking.providerMeta?.formId && (
                    <div className="mt-3 pt-3 border-t border-violet-200 text-[10px] font-mono text-violet-400">
                      {/* Which form these answers came from — campaign/ad/ad-set
                          identity now lives in the Marketing Attribution panel
                          above, alongside the rest of "where this lead came
                          from," instead of split across two unrelated panels. */}
                      <span>Form: {booking.providerMeta.formName || booking.providerMeta.formId}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Patient-requested reschedule, from /my-appointments — separate
                  from the admin's own Preferred Slot editor just below */}
              {reschedRequest && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                  <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                    <Repeat2 size={11} /> Patient Requested Reschedule
                  </p>
                  <p className="text-sm font-semibold text-gray-700">{reschedRequest.requestedDate} · {reschedRequest.requestedTime}</p>
                  {reschedRequest.note && <p className="text-xs text-gray-500 mt-1">&quot;{reschedRequest.note}&quot;</p>}
                  <div className="flex gap-2 mt-3">
                    <button onClick={approveReschedRequest} disabled={actioningRequest !== null}
                      className="flex-1 py-2 rounded-lg text-xs font-semibold bg-[#0B2560] text-white hover:bg-[#0d2d72] disabled:opacity-40 flex items-center justify-center gap-1.5">
                      {actioningRequest === "approve" ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />} Approve
                    </button>
                    <button onClick={declineReschedRequest} disabled={actioningRequest !== null}
                      className="flex-1 py-2 rounded-lg text-xs font-semibold bg-white border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 flex items-center justify-center gap-1.5">
                      {actioningRequest === "decline" ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />} Decline
                    </button>
                  </div>
                </div>
              )}

              {/* Reschedule preferred slot */}
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <Calendar size={11} /> Preferred Slot {booking.date ? `— currently ${booking.date} · ${booking.time}` : ""}
                </p>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <div>
                    <label className="text-[10px] font-semibold text-gray-400 mb-1 block">Date</label>
                    <input type="date" value={reschedDate} onChange={(e) => { setReschedDate(e.target.value); setReschedDone(false); }}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-gray-400 mb-1 block">Time</label>
                    <select value={reschedTime} onChange={(e) => { setReschedTime(e.target.value); setReschedDone(false); }}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                      <option value="">Select…</option>
                      {["09:00 AM","10:00 AM","11:00 AM","12:00 PM","02:00 PM","03:00 PM","04:00 PM","05:00 PM","06:00 PM"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <button onClick={saveReschedule} disabled={savingResched || !reschedDate || !reschedTime}
                  className={`w-full py-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5
                    ${reschedDone ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-[#0B2560] text-white hover:bg-[#0d2d72] disabled:opacity-40"}`}>
                  {savingResched ? <Loader2 size={12} className="animate-spin" /> : reschedDone ? <><CheckCircle size={12} /> Slot updated</> : <><Calendar size={12} /> Update Preferred Slot</>}
                </button>
              </div>

              {booking.concern && (
                <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-blue-400 uppercase tracking-wide mb-1">Patient Concern</p>
                  <p className="text-sm text-blue-800 leading-relaxed">{booking.concern}</p>
                </div>
              )}

              {booking.promoCode && (
                <div className="flex items-center gap-2 bg-amber-50 border border-amber-100 rounded-xl p-3">
                  <TrendingUp size={14} className="text-amber-600 shrink-0" />
                  <p className="text-sm text-amber-800">Promo: <strong>{booking.promoCode}</strong> ({booking.promoDiscount}% off)</p>
                </div>
              )}

              {/* Treatment value */}
              <div className="bg-white border border-gray-200 rounded-xl p-3">
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5 block">
                  Estimated Treatment Value (₹)
                </label>
                <div className="flex gap-2">
                  <input
                    id="treatment-value"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => { setValue(e.target.value); setValueError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") saveValue(); }}
                    placeholder="e.g. 8000"
                    aria-label="Estimated treatment value in rupees"
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]"
                  />
                  <button
                    type="button"
                    onClick={saveValue}
                    disabled={savingValue || value === savedValue}
                    className="shrink-0 bg-[#0B2560] text-white px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 hover:bg-[#0d2d72] transition"
                  >
                    {savingValue ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />}
                    {value === savedValue && savedValue !== "" ? "Saved" : "Save"}
                  </button>
                </div>
                {valueError && <p role="alert" className="mt-1.5 text-xs text-red-600">{valueError}</p>}
                {!valueError && value !== savedValue && (
                  <p className="mt-1.5 text-xs text-amber-600">Not saved yet. Press Save.</p>
                )}
              </div>
            </div>
          )}

          {/* ── Notes tab ── */}
          {tab === "notes" && (
            <div className="px-5 py-4">
              <label className="text-xs font-semibold text-gray-500 mb-2 block">Internal Notes</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={6}
                placeholder="Add internal notes visible only to your team…"
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560] resize-none"
              />
              <button onClick={saveNote} disabled={savingNote}
                className="mt-3 w-full bg-[#0B2560] text-white py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#0d2d72] transition">
                {savingNote ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                Save Note
              </button>
            </div>
          )}

          {/* ── History tab ── */}
          {tab === "history" && (
            <div className="px-5 py-4">
              {histLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 size={20} className="animate-spin text-gray-300" />
                </div>
              ) : !history ? (
                <p className="text-sm text-gray-400 text-center py-8">No history found.</p>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                    {history.totalVisits} total visits for this number
                  </p>
                  {history.appointments.map((a: any) => (
                    <div key={a._id} className="flex items-start gap-3 bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                      <Calendar size={14} className="text-emerald-600 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{a.service}</p>
                        <p className="text-xs text-gray-500">{a.date} · {a.startTime} · {a.doctorName}</p>
                        <StatusBadge status={a.status} />
                      </div>
                    </div>
                  ))}
                  {history.bookings.filter((b: any) => b._id !== booking._id).map((b: any) => (
                    <div key={b._id} className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl p-3">
                      <Info size={14} className="text-blue-600 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{b.service || "Booking"}</p>
                        <p className="text-xs text-gray-500">{b.date} · {b.time} · {b.location}</p>
                        <StatusBadge status={b.status || "new"} />
                      </div>
                    </div>
                  ))}
                  {history.totalVisits === 0 && (
                    <p className="text-sm text-gray-400 text-center py-4">First-time patient.</p>
                  )}

                  {/* Patient Timeline — every real event on record for this
                      phone number in one chronological feed: bookings,
                      appointments, status-change audit trail, and every
                      WhatsApp/email notification sent or attempted. */}
                  {history.timeline?.length > 0 && (
                    <div className="pt-4 mt-4 border-t border-gray-100">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">Patient Timeline</p>
                      <div className="space-y-2.5">
                        {history.timeline.map((ev: any, i: number) => (
                          <div key={i} className="flex items-start gap-2.5">
                            <span className="text-sm shrink-0 mt-0.5">{ev.icon}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-gray-700 capitalize">{ev.label}</p>
                                <p className="text-[10px] text-gray-400 shrink-0">{ev.at ? new Date(ev.at).toLocaleString() : ""}</p>
                              </div>
                              {ev.detail && <p className="text-[11px] text-gray-500">{ev.detail}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showConvert && (
        <ConvertToAppointmentModal
          booking={booking}
          doctors={doctors}
          onClose={() => setShowConvert(false)}
          onSuccess={(id) => {
            setConvertedId(id);
            setConvSuccess(id);
            setShowConvert(false);
            onUpdate({ convertedToAppointmentId: id, status: "confirmed" });
            setStatusVal("confirmed");
          }}
        />
      )}
    </>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function BookingsClient({ userRole, assignedClinics, doctors }: Props) {
  const [bookings,    setBookings]    = useState<Booking[]>([]);
  const [total,       setTotal]       = useState(0);
  const [totalPages,  setTotalPages]  = useState(1);
  const [page,        setPage]        = useState(1);
  const [loading,     setLoading]     = useState(true);
  const [stats,       setStats]       = useState<Stats | null>(null);
  const [statsLoading,setStatsLoading]= useState(true);
  const [selected,    setSelected]    = useState<Booking | null>(null);
  const [error,       setError]       = useState("");
  const [checkedIds,  setCheckedIds]  = useState<Set<string>>(new Set());
  const [deleting,    setDeleting]    = useState(false);

  // Filters
  const [search,   setSearch]   = useState("");
  const [status,   setStatus]   = useState("");
  const [service,  setService]  = useState("");
  const [location, setLocation] = useState("");
  const [source,   setSource]   = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo,   setDateTo]   = useState("");

  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const canWrite = !["content_editor"].includes(userRole);
  const branchRestricted = !assignedClinics.includes("all");

  // ── Fetch data ──────────────────────────────────────────────────────────────

  const fetchBookings = useCallback(async (p = page) => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(p), limit: "20",
      ...(search   && { search }),
      ...(status   && { status }),
      ...(service  && { service }),
      ...(location && { location }),
      ...(source   && { source }),
      ...(dateFrom && { dateFrom }),
      ...(dateTo   && { dateTo }),
    });
    const res = await fetch(`/api/admin/bookings?${params}`);
    const data = await res.json();
    if (data.success) {
      setBookings(data.data);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } else {
      setError(data.message || "Failed to load bookings");
    }
    setLoading(false);
  }, [page, search, status, service, location, source, dateFrom, dateTo]);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    const res  = await fetch("/api/admin/bookings/stats");
    const data = await res.json();
    if (data.success) setStats(data.data);
    setStatsLoading(false);
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    if (search) {
      searchTimer.current = setTimeout(() => { setPage(1); fetchBookings(1); }, 400);
    } else {
      setPage(1); fetchBookings(1);
    }
    return () => clearTimeout(searchTimer.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, status, service, location, source, dateFrom, dateTo]);

  useEffect(() => { fetchBookings(page); }, [page]); // eslint-disable-line

  const activeFilters = [status, service, location, source, dateFrom, dateTo].filter(Boolean).length;

  function clearFilters() {
    setSearch(""); setStatus(""); setService(""); setLocation(""); setSource(""); setDateFrom(""); setDateTo("");
  }

  function toggleChecked(id: string) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleCheckAll() {
    setCheckedIds((prev) => (prev.size === bookings.length ? new Set() : new Set(bookings.map((b) => b._id))));
  }

  async function deleteOne(id: string, name: string) {
    if (!confirm(`Delete the booking/lead for "${name}"? This can't be undone.`)) return;
    setDeleting(true);
    const res = await fetch(`/api/admin/bookings/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (data.success) {
      setBookings((prev) => prev.filter((b) => b._id !== id));
      setCheckedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
      if (selected?._id === id) setSelected(null);
      setTotal((t) => t - 1);
      fetchStats();
    } else {
      setError(data.message || "Failed to delete");
    }
    setDeleting(false);
  }

  async function deleteSelected() {
    const ids = Array.from(checkedIds);
    if (ids.length === 0) return;
    if (!confirm(`Delete ${ids.length} selected booking${ids.length !== 1 ? "s" : ""}/lead${ids.length !== 1 ? "s" : ""}? This can't be undone.`)) return;
    setDeleting(true);
    const res = await fetch("/api/admin/bookings/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (data.success) {
      setCheckedIds(new Set());
      setSelected(null);
      fetchBookings(page);
      fetchStats();
    } else {
      setError(data.message || "Failed to delete selected");
    }
    setDeleting(false);
  }

  function handleUpdate(id: string, patch: Partial<Booking>) {
    setBookings((prev) => prev.map((b) => b._id === id ? { ...b, ...patch } : b));
    if (selected?._id === id) setSelected((s) => s ? { ...s, ...patch } : s);
    fetchStats();
  }

  // Export used to be a plain client-side button that dumped whatever was
  // already loaded in the browser (name/phone/email/UTM data for every
  // visible lead) straight to a CSV file — no auth check beyond "can this
  // role open the Bookings page at all," no filter requirement, no record
  // of who did it. That meant every role that can view Bookings —
  // including receptionist and customer_support, neither of whom are on
  // EXPORT_ALLOWED_ROLES — could silently walk away with the entire lead
  // database (a real risk: a bulk patient-contact list is exactly what a
  // competing clinic or a data reseller would pay for). Now routed through
  // the SAME secure, audited pipeline app/admin/leads already uses:
  // password re-auth, a mandatory filter (no unfiltered full-DB dump),
  // role+field allow-lists, a one-time signed download token, and a
  // permanent audit-log row (name/email/IP/filters/record count) — see
  // app/admin/components/LeadExportModal.tsx and
  // app/api/admin/leads/export/route.ts for the full mechanism.
  const canExport = EXPORT_ALLOWED_ROLES.includes(userRole);
  const [showExport, setShowExport] = useState(false);
  const exportFilters = { dateFrom, dateTo, location, status, service };
  const hasExportFilter = Boolean(dateFrom || dateTo || location || status || service);

  return (
    <div className="min-h-screen bg-[#f6faff]">
      <div className={`transition-all duration-300 ${selected ? "mr-[400px]" : ""}`}>
        <div className="px-6 py-8 max-w-[1400px]">

          {/* ── Page header ── */}
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-[#0B2560]">Booking Leads</h1>
              <p className="text-gray-400 text-sm mt-0.5">CRM pipeline — from inquiry to treatment</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => { fetchBookings(); fetchStats(); }}
                className="flex items-center gap-1.5 text-xs font-semibold border border-gray-200 bg-white text-gray-600 px-3 py-2 rounded-xl hover:bg-gray-50 transition">
                <RefreshCw size={13} /> Refresh
              </button>
              {canExport && (
                <button onClick={() => setShowExport(true)}
                  disabled={!hasExportFilter}
                  title={!hasExportFilter ? "Apply at least one filter (date, branch, status, or service) to enable export" : "Securely export filtered leads — this is logged"}
                  className="flex items-center gap-1.5 text-xs font-semibold border border-gray-200 bg-white text-gray-600 px-3 py-2 rounded-xl hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition">
                  <Download size={13} /> Export
                </button>
              )}
              {canWrite && checkedIds.size > 0 && (
                <button onClick={deleteSelected} disabled={deleting}
                  className="flex items-center gap-1.5 text-xs font-semibold border border-red-200 bg-red-50 text-red-600 px-3 py-2 rounded-xl hover:bg-red-100 transition disabled:opacity-50">
                  {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete Selected ({checkedIds.size})
                </button>
              )}
            </div>
          </div>

          {/* ── Stats ── */}
          <StatsBar stats={stats} loading={statsLoading} />

          {/* ── Filters ── */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3 mb-4">
            <div className="flex items-center gap-3 flex-wrap">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, phone, email, concern, campaign…"
                  className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-[#0B2560]"
                />
              </div>

              {/* Status */}
              <select value={status} onChange={(e) => setStatus(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                <option value="">All Statuses</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_META[s].icon} {STATUS_META[s].label}</option>
                ))}
              </select>

              {/* Service */}
              <select value={service} onChange={(e) => setService(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                <option value="">All Services</option>
                {SERVICES.map((s) => <option key={s}>{s}</option>)}
              </select>

              {/* Location */}
              <select value={location} onChange={(e) => setLocation(e.target.value)}
                disabled={branchRestricted}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white disabled:opacity-50 disabled:cursor-not-allowed">
                <option value="">All Locations</option>
                {(branchRestricted ? assignedClinics : LOCATIONS).map((l) => <option key={l}>{l}</option>)}
              </select>

              {/* Source */}
              <select value={source} onChange={(e) => setSource(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                <option value="">All Sources</option>
                {Object.entries(SOURCE_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.icon} {v.label}</option>
                ))}
              </select>

              {/* Date range */}
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                title="Date from"
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] w-36" />
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                title="Date to"
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] w-36" />

              {activeFilters > 0 && (
                <button onClick={clearFilters}
                  className="flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-red-600 transition">
                  <X size={12} /> Clear ({activeFilters})
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3 rounded-xl mb-4">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* ── Result info ── */}
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-gray-500">
              {loading ? "Loading…" : `${total} booking${total !== 1 ? "s" : ""}`}
              {activeFilters > 0 && <span className="ml-1 text-gray-400">(filtered)</span>}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-gray-400">
              <Filter size={11} /> {activeFilters} filter{activeFilters !== 1 ? "s" : ""} active
            </div>
          </div>

          {/* ── Table ── */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden mb-4">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={24} className="animate-spin text-gray-300" />
              </div>
            ) : bookings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <Search size={32} className="mb-3 opacity-30" />
                <p className="font-semibold">No bookings found</p>
                <p className="text-sm mt-1">Try adjusting your filters</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50/70">
                      {canWrite && (
                        <th className="px-4 py-3 w-8">
                          <input
                            type="checkbox"
                            checked={bookings.length > 0 && checkedIds.size === bookings.length}
                            onChange={toggleCheckAll}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded border-gray-300"
                          />
                        </th>
                      )}
                      {["Patient","Service","Location","Date & Time","Status","Source","Actions"].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {bookings.map((b) => {
                      const src = getSourceMeta(b.source);
                      const waNum = (b.phone || "").replace(/\D/g, "");
                      return (
                        <tr
                          key={b._id}
                          onClick={() => setSelected(b._id === selected?._id ? null : b)}
                          className={`cursor-pointer transition-colors hover:bg-blue-50/40 ${b._id === selected?._id ? "bg-blue-50/60" : ""}`}
                        >
                          {canWrite && (
                            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={checkedIds.has(b._id)}
                                onChange={() => toggleChecked(b._id)}
                                className="rounded border-gray-300"
                              />
                            </td>
                          )}
                          {/* Patient */}
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="font-semibold text-sm text-gray-800 truncate max-w-[140px]">{b.name}</p>
                                  {b.isReturnVisit && (
                                    <span title="Returning patient" className="text-violet-500 shrink-0">
                                      <Repeat2 size={12} />
                                    </span>
                                  )}
                                  {b.convertedToAppointmentId && (
                                    <span title="Converted to appointment" className="text-emerald-500 shrink-0">
                                      <CheckCircle size={12} />
                                    </span>
                                  )}
                                  {b.rescheduleRequest && (
                                    <span title={`Patient requested ${b.rescheduleRequest.requestedDate} · ${b.rescheduleRequest.requestedTime}`} className="text-amber-500 shrink-0">
                                      <AlertCircle size={12} />
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-gray-400 font-mono">{b.phone}</p>
                              </div>
                            </div>
                          </td>

                          {/* Service */}
                          <td className="px-4 py-3">
                            <p className="text-sm text-gray-700">{b.service || "—"}</p>
                            {b.treatmentValue ? (
                              <p className="text-xs text-violet-600 font-semibold">{fmtINR(b.treatmentValue)}</p>
                            ) : null}
                          </td>

                          {/* Location */}
                          <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">{b.location || "—"}</td>

                          {/* Date/Time */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            {b.date ? (
                              <>
                                <p className="text-sm text-gray-700">{b.date}</p>
                                <p className="text-xs text-gray-400">{b.time}</p>
                              </>
                            ) : <span className="text-gray-400 text-sm">—</span>}
                          </td>

                          {/* Status */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge status={b.status || "new"} />
                          </td>

                          {/* Source */}
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${src.color}`}>
                              {src.icon} {src.label}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              <CampaignChip lastTouchSource={b.lastTouchSource} utmCampaign={b.utmCampaign} />
                              {b.ipRiskFlagged && (
                                <span
                                  title="Submitted via a VPN, proxy, or datacenter IP — a risk signal only, not a reason to reject on its own. Plenty of real patients use a VPN for privacy."
                                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 mt-1"
                                >
                                  🛡️ VPN/Proxy
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center gap-1">
                              {waNum && (
                                <a
                                  href={`https://wa.me/${waNum}?text=Hi%20${encodeURIComponent(b.name)}%2C%20this%20is%20DR%20Youth%20Clinic.`}
                                  target="_blank" rel="noopener noreferrer"
                                  title="WhatsApp"
                                  className="p-1.5 rounded-lg text-[#25D366] hover:bg-green-50 transition">
                                  <MessageCircle size={15} />
                                </a>
                              )}
                              <button title="Open details" onClick={() => setSelected(b)}
                                className="p-1.5 rounded-lg text-gray-400 hover:text-[#0B2560] hover:bg-blue-50 transition">
                                <Edit2 size={15} />
                              </button>
                              {canWrite && (
                                <button title="Delete" onClick={() => deleteOne(b._id, b.name)} disabled={deleting}
                                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition disabled:opacity-50">
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ── Pagination ── */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">Page {page} of {totalPages}</p>
              <div className="flex items-center gap-2">
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                  className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition">
                  <ChevronLeft size={14} /> Prev
                </button>
                <div className="flex gap-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    const pNum = page <= 3 ? i + 1 : page + i - 2;
                    if (pNum < 1 || pNum > totalPages) return null;
                    return (
                      <button key={pNum} onClick={() => setPage(pNum)}
                        className={`w-8 h-8 rounded-xl text-sm font-semibold transition ${pNum === page ? "bg-[#0B2560] text-white" : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                        {pNum}
                      </button>
                    );
                  })}
                </div>
                <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                  className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition">
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ── Drawer ── */}
      {selected && (
        <BookingDrawer
          booking={selected}
          doctors={doctors}
          onClose={() => setSelected(null)}
          onUpdate={(patch) => handleUpdate(selected._id, patch)}
        />
      )}

      {/* ── Export modal (secure/audited — see canExport's own comment) ── */}
      {showExport && (
        <LeadExportModal filters={exportFilters} onClose={() => setShowExport(false)} />
      )}
    </div>
  );
}
