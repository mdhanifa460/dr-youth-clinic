// Which marketing channel a booking or quiz lead came from, for Admin →
// Marketing Intelligence. Read from what the record already stores (lead
// form / click ID / UTM tags / source), in the same order as the
// "how did this person find us" line in Booking Leads, so both screens agree.
// Display only: nothing stored is changed.

export type MarketingChannel =
  | 'google_ads' | 'meta_ads' | 'other_paid'
  | 'google_search' | 'social' | 'whatsapp' | 'justdial' | 'indiamart'
  | 'referral' | 'walk_in' | 'phone' | 'direct';

export const CHANNEL_META: Record<MarketingChannel, { label: string; icon: string; color: string }> = {
  google_ads:    { label: 'Google Ads',            icon: '🔴', color: '#4285F4' },
  meta_ads:      { label: 'Meta Ads (FB / Insta)', icon: '📘', color: '#1877F2' },
  other_paid:    { label: 'Other paid ads',        icon: '📢', color: '#F59E0B' },
  google_search: { label: 'Search (unpaid)',       icon: '🔍', color: '#34A853' },
  social:        { label: 'Social (unpaid)',       icon: '📸', color: '#E1306C' },
  whatsapp:      { label: 'WhatsApp',              icon: '💬', color: '#25D366' },
  justdial:      { label: 'JustDial',              icon: '📒', color: '#0EA5E9' },
  indiamart:     { label: 'IndiaMART',             icon: '🏬', color: '#6366F1' },
  referral:      { label: 'Other websites',        icon: '🔗', color: '#8B5CF6' },
  walk_in:       { label: 'Walk-in',               icon: '🚶', color: '#10B981' },
  phone:         { label: 'Phone call',            icon: '📞', color: '#14B8A6' },
  direct:        { label: 'Direct / not tracked',  icon: '⌨️', color: '#9CA3AF' },
};

export const PAID_CHANNELS: MarketingChannel[] = ['google_ads', 'meta_ads', 'other_paid'];

export interface AttributedRecord {
  source?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  clickIdType?: string;
  conversionChannel?: string;
  providerMeta?: { formId?: string; adId?: string } | null;
}

const PAID_MEDIUMS = ['cpc', 'ppc', 'paid', 'paidsearch', 'paid-search', 'paid_search', 'paidsocial', 'paid-social', 'paid_social', 'display'];
const SEARCH_ENGINES = ['google', 'bing', 'yahoo', 'duckduckgo', 'baidu'];
const META_SOURCES = ['facebook', 'instagram', 'meta', 'fb', 'ig'];
const SOCIAL_SITES = [...META_SOURCES, 'linkedin', 'twitter', 'x', 'youtube'];

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();

// A WhatsApp chat opened straight from a Meta ad.
export function isWhatsAppAd(r: AttributedRecord): boolean {
  return norm(r.conversionChannel) === 'whatsapp' && (norm(r.clickIdType) === 'ctwa_clid' || !!r.providerMeta?.adId);
}

// Meta doesn't send the campaign's name with a WhatsApp chat, so those leads
// are listed by ad.
function whatsAppAdName(r: AttributedRecord): string {
  if (!isWhatsAppAd(r)) return '';
  const id = r.providerMeta?.adId;
  return `WhatsApp ad: ${[r.utmContent, id && (r.utmContent ? `(${id})` : id)].filter(Boolean).join(' ') || 'details not sent'}`;
}

export function classifyChannel(r: AttributedRecord): MarketingChannel {
  const conv = norm(r.conversionChannel);
  if (conv === 'meta_lead_form' || r.providerMeta?.formId) return 'meta_ads';
  if (conv === 'google_lead_form') return 'google_ads';
  if (conv === 'justdial') return 'justdial';
  if (conv === 'indiamart') return 'indiamart';
  if (isWhatsAppAd(r)) return 'meta_ads';
  if (conv === 'whatsapp') return 'whatsapp';

  const click = norm(r.clickIdType);
  if (click === 'fbclid') return 'meta_ads';
  if (click === 'gclid' || click === 'gbraid' || click === 'wbraid') return 'google_ads';

  const source = norm(r.utmSource) || norm(r.source);
  const medium = norm(r.utmMedium);
  if (PAID_MEDIUMS.includes(medium)) {
    if (META_SOURCES.includes(source)) return 'meta_ads';
    if (source === 'google') return 'google_ads';
    return 'other_paid';
  }
  if (medium === 'organic' && SEARCH_ENGINES.includes(source)) return 'google_search';
  if (medium === 'social' || SOCIAL_SITES.includes(source)) return 'social';
  if (medium === 'referral') return 'referral';

  // Sources staff pick by hand in Booking Leads (Settings → booking sources).
  const raw = norm(r.source).replace(/[\s_]+/g, '-');
  if (raw === 'whatsapp') return 'whatsapp';
  if (raw === 'justdial' || raw === 'just-dial') return 'justdial';
  if (raw === 'indiamart') return 'indiamart';
  if (raw === 'walk-in' || raw === 'walkin') return 'walk_in';
  if (raw === 'phone' || raw === 'call' || raw === 'phone-call') return 'phone';
  if (raw === 'referral') return 'referral';
  // Staff picking "Google" / "Instagram" / "Facebook" by hand: the patient
  // found us there, but whether through an ad isn't known.
  if (raw === 'google') return 'google_search';
  return 'direct';
}

export interface ReportBooking extends AttributedRecord {
  status?: string;
  createdAt?: Date | string;
  treatmentValue?: number | null;
  lpSlug?: string;
}

export interface ReportLead extends AttributedRecord {
  campaign?: string;
  createdAt?: Date | string;
}

// An appointment staff created directly in Admin → Appointments. Ones made
// from a booking (sourceBookingId set) are left out: that booking is
// already counted.
export interface ReportAppointment {
  bookingSource?: string;
  status?: string;
  createdAt?: Date | string;
  sourceBookingId?: unknown;
}

export interface ChannelRow {
  channel: MarketingChannel;
  label: string;
  icon: string;
  color: string;
  bookings: number;     // booking enquiries (every Booking record, plus staff-added appointments)
  quizLeads: number;    // hair / skin / body check leads
  confirmed: number;    // reached confirmed, arrived or completed
  visited: number;      // arrived or completed
  value: number;        // treatment value staff entered for visits (INR)
  confirmRate: number | null; // confirmed ÷ bookings, %
}

export interface CampaignRow {
  name: string;
  displayName?: string; // readable name staff gave this campaign, see campaignNames.ts
  channel: MarketingChannel;
  channelLabel: string;
  bookings: number;
  quizLeads: number;
  confirmed: number;
  visited: number;
  value: number;
}

export interface ChannelReport {
  channels: ChannelRow[];
  campaigns: CampaignRow[];
  totals: { bookings: number; quizLeads: number; confirmed: number; visited: number; value: number; staffAppointments: number };
  untrackedPct: number | null; // share of bookings + quiz leads with no source at all
}

const CONFIRMED = ['confirmed', 'arrived', 'completed'];
const VISITED = ['arrived', 'completed'];
const APPT_VISITED = ['checked_in', 'consultation_started', 'treatment_completed', 'follow_up_scheduled', 'closed'];
const APPT_CONFIRMED = ['confirmed', 'reminder_sent', ...APPT_VISITED];

const time = (v: Date | string | undefined) => {
  const t = v instanceof Date ? v.getTime() : v ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

function campaignName(utm: string | undefined, fallback: string | undefined): string {
  return String(utm || '').trim() || String(fallback || '').trim();
}

export function buildChannelReport(
  bookings: ReportBooking[],
  leads: ReportLead[],
  since: Date,
  maxCampaigns = 10,
  appointments: ReportAppointment[] = [],
): ChannelReport {
  const from = since.getTime();
  const rows = new Map<MarketingChannel, ChannelRow>();
  const camps = new Map<string, CampaignRow>();
  const row = (c: MarketingChannel) => {
    let r = rows.get(c);
    if (!r) {
      r = { channel: c, ...CHANNEL_META[c], bookings: 0, quizLeads: 0, confirmed: 0, visited: 0, value: 0, confirmRate: null };
      rows.set(c, r);
    }
    return r;
  };
  const camp = (name: string, c: MarketingChannel) => {
    const key = `${c}\u0000${name.toLowerCase()}`;
    let r = camps.get(key);
    if (!r) {
      r = { name, channel: c, channelLabel: CHANNEL_META[c].label, bookings: 0, quizLeads: 0, confirmed: 0, visited: 0, value: 0 };
      camps.set(key, r);
    }
    return r;
  };

  for (const b of bookings) {
    const t = time(b.createdAt);
    if (t == null || t < from) continue;
    const c = classifyChannel(b);
    const status = norm(b.status);
    const confirmed = CONFIRMED.includes(status) ? 1 : 0;
    const visited = VISITED.includes(status) ? 1 : 0;
    const value = visited && typeof b.treatmentValue === 'number' && b.treatmentValue > 0 ? b.treatmentValue : 0;
    const r = row(c);
    r.bookings++; r.confirmed += confirmed; r.visited += visited; r.value += value;
    const name = campaignName(b.utmCampaign, b.lpSlug ? `Landing page: ${b.lpSlug}` : whatsAppAdName(b));
    if (name) {
      const cr = camp(name, c);
      cr.bookings++; cr.confirmed += confirmed; cr.visited += visited; cr.value += value;
    }
  }
  let staffAppointments = 0;
  for (const a of appointments) {
    if (a.sourceBookingId) continue;
    const t = time(a.createdAt);
    if (t == null || t < from) continue;
    const status = norm(a.status);
    const r = row(classifyChannel({ source: a.bookingSource }));
    r.bookings++;
    r.confirmed += APPT_CONFIRMED.includes(status) ? 1 : 0;
    r.visited += APPT_VISITED.includes(status) ? 1 : 0;
    staffAppointments++;
  }
  for (const l of leads) {
    const t = time(l.createdAt);
    if (t == null || t < from) continue;
    const c = classifyChannel(l);
    row(c).quizLeads++;
    const name = campaignName(l.utmCampaign, l.campaign);
    if (name) camp(name, c).quizLeads++;
  }

  const channels = [...rows.values()]
    .map((r) => ({ ...r, confirmRate: r.bookings ? Math.round((r.confirmed / r.bookings) * 100) : null }))
    .sort((a, b) => (b.bookings + b.quizLeads) - (a.bookings + a.quizLeads) || a.label.localeCompare(b.label));
  const campaigns = [...camps.values()]
    .sort((a, b) => b.confirmed - a.confirmed || (b.bookings + b.quizLeads) - (a.bookings + a.quizLeads) || a.name.localeCompare(b.name))
    .slice(0, maxCampaigns);
  const totals = channels.reduce(
    (s, r) => ({ ...s, bookings: s.bookings + r.bookings, quizLeads: s.quizLeads + r.quizLeads, confirmed: s.confirmed + r.confirmed, visited: s.visited + r.visited, value: s.value + r.value }),
    { bookings: 0, quizLeads: 0, confirmed: 0, visited: 0, value: 0, staffAppointments },
  );
  const all = totals.bookings + totals.quizLeads;
  const direct = rows.get('direct');
  const untrackedPct = all ? Math.round((((direct?.bookings || 0) + (direct?.quizLeads || 0)) / all) * 100) : null;
  return { channels, campaigns, totals, untrackedPct };
}
