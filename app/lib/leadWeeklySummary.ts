import { canonicalizeLocation } from "./locationNormalize";

// Weekly lead summary for Admin → Leads. Pure functions only (no DB), so the
// week maths and bucketing are unit-tested in tests/unit/lib/leadWeeklySummary.test.ts;
// the route at app/api/admin/leads/summary does the querying.

// The clinic runs on Indian time: a "week" is Monday 00:00 → Sunday 24:00 IST.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type WeekRange = {
  /** Monday, YYYY-MM-DD in IST — what the UI passes back as ?week= */
  weekStart: string;
  start: Date;      // Monday 00:00 IST, as a UTC instant
  end: Date;        // next Monday 00:00 IST (exclusive)
  prevStart: Date;  // previous Monday 00:00 IST
  isCurrent: boolean;
};

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** The IST calendar date (YYYY-MM-DD) an instant falls on. */
export function istDay(d: Date): string {
  return ymd(new Date(d.getTime() + IST_OFFSET_MS));
}

/**
 * The IST week containing `week` (any YYYY-MM-DD in it), or the current week
 * when missing/invalid. `now` is injectable for tests.
 */
export function istWeekRange(week?: string | null, now: Date = new Date()): WeekRange {
  const todayIst = istDay(now);
  const day = week && /^\d{4}-\d{2}-\d{2}$/.test(week) && !isNaN(Date.parse(week)) ? week : todayIst;
  // Work on the IST calendar date as if it were UTC midnight.
  const asUtc = new Date(`${day}T00:00:00Z`);
  const mondayOffset = (asUtc.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  const monday = new Date(asUtc.getTime() - mondayOffset * DAY_MS);
  const start = new Date(monday.getTime() - IST_OFFSET_MS);
  const end = new Date(start.getTime() + 7 * DAY_MS);
  const currentMonday = istWeekStartOf(todayIst);
  return {
    weekStart: ymd(monday),
    start,
    end,
    prevStart: new Date(start.getTime() - 7 * DAY_MS),
    isCurrent: ymd(monday) === currentMonday,
  };
}

function istWeekStartOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return ymd(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS));
}

export type SummaryBooking = {
  createdAt: Date | string;
  status?: string;
  source?: string;
  location?: string;
  leadTemperature?: string;
  isPartial?: boolean;
};

export type Bucket = { key: string; count: number };

export type WeeklyLeadSummary = {
  total: number;
  previousTotal: number;
  /** % change vs previous week; null when last week had none. */
  changePct: number | null;
  notContacted: number;
  hot: number;
  confirmed: number;
  partial: number;
  byDay: Bucket[];      // always 7 entries, Mon → Sun
  bySource: Bucket[];
  byBranch: Bucket[];
  byStatus: Bucket[];
};

const HOT = new Set(["hot", "very_hot"]);
// Statuses that mean someone already got through to the patient.
const CONFIRMED = new Set(["confirmed", "arrived", "completed"]);

const SOURCE_LABELS: Record<string, string> = {
  ig: "Instagram",
  instagram: "Instagram",
  fb: "Facebook",
  facebook: "Facebook",
  meta: "Meta ads",
  google: "Google",
  website: "Website",
  direct: "Direct",
  "landing-page": "Landing page",
  whatsapp: "WhatsApp",
  justdial: "JustDial",
  "plan-my-journey": "Plan My Journey",
};

export function sourceLabel(raw?: string): string {
  const v = (raw || "").trim().toLowerCase();
  if (!v) return "Unknown";
  return SOURCE_LABELS[v] ?? v.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function branchLabel(raw?: string): string {
  const slug = canonicalizeLocation(raw);
  if (slug) return slug[0].toUpperCase() + slug.slice(1);
  const v = (raw || "").trim();
  return v ? v : "Unknown";
}

function tally(values: string[]): Bucket[] {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** `bookings` must already be limited to [range.start, range.end). */
export function summarizeWeek(
  bookings: SummaryBooking[],
  previousTotal: number,
  range: Pick<WeekRange, "start">
): WeeklyLeadSummary {
  const days: Bucket[] = Array.from({ length: 7 }, (_, i) => ({
    key: istDay(new Date(range.start.getTime() + i * DAY_MS)),
    count: 0,
  }));
  const dayIndex = new Map(days.map((d, i) => [d.key, i]));

  let notContacted = 0, hot = 0, confirmed = 0, partial = 0;
  for (const b of bookings) {
    const i = dayIndex.get(istDay(new Date(b.createdAt)));
    if (i !== undefined) days[i].count++;
    const status = b.status || "new";
    if (status === "new") notContacted++;
    if (CONFIRMED.has(status)) confirmed++;
    if (HOT.has(b.leadTemperature || "")) hot++;
    if (b.isPartial) partial++;
  }

  const total = bookings.length;
  return {
    total,
    previousTotal,
    changePct: previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : null,
    notContacted,
    hot,
    confirmed,
    partial,
    byDay: days,
    bySource: tally(bookings.map((b) => sourceLabel(b.source))),
    byBranch: tally(bookings.map((b) => branchLabel(b.location))),
    byStatus: tally(bookings.map((b) => b.status || "new")),
  };
}
