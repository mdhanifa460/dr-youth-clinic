import { z } from 'zod';

// Rules for Admin → Marketing Intelligence → Competitor Intel. No database or
// server imports: the API routes, the admin screen and the tests all use this.
// Missing values are null everywhere, never 0 or a stand-in number.

export const COMPETITOR_BRANCHES = ['chennai', 'bangalore', 'coimbatore', 'kochi'] as const;
export type CompetitorBranch = (typeof COMPETITOR_BRANCHES)[number];

export const OFFER_PLATFORMS = ['Google', 'Facebook', 'Instagram', 'YouTube', 'WhatsApp', 'Website', 'Other'] as const;

export const CHECK_AGAIN_AFTER_DAYS = 60;

export interface CompetitorPrice {
  treatment: string;
  sessions: number | null;
  priceFrom: number;
  priceTo: number | null;
  sourceUrl: string;
  dateChecked: string; // YYYY-MM-DD, a calendar date in India
}

export interface CompetitorOffer {
  platform: string;
  offer: string;
  message: string;
  callToAction: string;
  adUrl: string;
  dateSeen: string; // YYYY-MM-DD
}

export interface Competitor {
  _id: string;
  __v?: number; // edit version, sent back when saving
  name: string;
  branch: CompetitorBranch;
  area: string;
  website: string;
  googleRating: number | null;
  reviewCount: number | null;
  notes: string;
  active: boolean;
  prices: CompetitorPrice[];
  offers: CompetitorOffer[];
}

/** Our own figures for one branch, read from our database. */
export interface OurBranch {
  branch: CompetitorBranch;
  googleRating: number | null;
  reviewCount: number | null;
  prices: { treatment: string; price: number }[]; // one session
}

// ── Dates ────────────────────────────────────────────────────────────────────

/** Today's calendar date in India, where every branch is. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** True once more than 60 days have passed. An unreadable date also needs checking. */
export function needsCheckAgain(date: string, today: string = todayInIndia()): boolean {
  if (!isCalendarDate(date)) return true;
  return (Date.parse(today) - Date.parse(date)) / 864e5 > CHECK_AGAIN_AFTER_DAYS;
}

export function formatDate(date: string): string {
  if (!isCalendarDate(date)) return 'Not available';
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

// ── Validation ───────────────────────────────────────────────────────────────

/** Only absolute http/https links, without an embedded username or password. */
export function isHttpUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

const requiredText = (label: string, max: number) =>
  z.string(`${label} is required`).trim().min(1, `${label} is required`).max(max, `${label} must be ${max} characters or fewer`);

const optionalText = (label: string, max: number) =>
  z.string(`${label} must be text`).trim().max(max, `${label} must be ${max} characters or fewer`).optional().default('');

const optionalLink = (label: string) =>
  optionalText(label, 2000).refine((v) => v === '' || isHttpUrl(v), `${label} must start with http:// or https://`);

// Forms send '' for an empty box. Booleans, arrays and other types are refused.
const toNumber = (v: unknown) => {
  if (v === '' || v === undefined) return null;
  return typeof v === 'string' && v.trim() ? Number(v) : v;
};
const optionalNumber = (schema: z.ZodNumber) => z.preprocess(toNumber, schema.nullable());

const pastDate = (label: string) =>
  z.string(`${label} is required`)
    .refine(isCalendarDate, `${label} must be a valid date`)
    .refine((v) => v <= todayInIndia(), `${label} can't be in the future`);

const MAX_PRICE = 10_000_000;

export const competitorPriceSchema = z.object({
  treatment: requiredText('Treatment', 200),
  sessions: optionalNumber(z.number('Sessions must be a number').int('Sessions must be a whole number').min(1, 'Sessions must be at least 1').max(100, 'Sessions must be 100 or fewer')),
  priceFrom: z.preprocess(toNumber, z.number('Price from is required and must be a number').min(1, 'Price from must be at least ₹1').max(MAX_PRICE, 'Price from is too high')),
  priceTo: optionalNumber(z.number('Price to must be a number').min(1, 'Price to must be at least ₹1').max(MAX_PRICE, 'Price to is too high')),
  sourceUrl: optionalLink('Source link'),
  dateChecked: pastDate('Date checked'),
}).refine((p) => p.priceTo === null || p.priceTo >= p.priceFrom, {
  message: "Price to can't be lower than price from", path: ['priceTo'],
});

export const competitorOfferSchema = z.object({
  platform: z.enum(OFFER_PLATFORMS, 'Select a platform'),
  offer: optionalText('Offer', 300),
  message: optionalText('Main message', 1000),
  callToAction: optionalText('Call to action', 200),
  adUrl: optionalLink('Ad link'),
  dateSeen: pastDate('Date seen'),
}).refine((o) => o.offer || o.message, { message: 'Enter the offer or the main message', path: ['offer'] });

// `active` is left out on purpose: archiving is its own confirmed action.
export const competitorSchema = z.object({
  name: requiredText('Name', 200),
  branch: z.enum(COMPETITOR_BRANCHES, 'Select a branch'),
  area: optionalText('Area', 200),
  website: optionalLink('Website'),
  googleRating: optionalNumber(z.number('Google rating must be a number').min(1, 'Google rating must be between 1 and 5').max(5, 'Google rating must be between 1 and 5')),
  reviewCount: optionalNumber(z.number('Review count must be a number').int('Review count must be a whole number').min(0, "Review count can't be negative").max(MAX_PRICE, 'Review count is too high')),
  notes: optionalText('Notes', 2000),
  prices: z.array(competitorPriceSchema, 'Prices must be a list').max(100, 'Up to 100 prices per competitor').optional().default([]),
  offers: z.array(competitorOfferSchema, 'Offers must be a list').max(100, 'Up to 100 offers per competitor').optional().default([]),
});

export type CompetitorInput = z.infer<typeof competitorSchema>;

/** Validated input, or the first problem in words an admin can act on. */
export function parseCompetitor(body: unknown): { data: CompetitorInput; error?: undefined } | { data?: undefined; error: string } {
  const result = competitorSchema.safeParse(body);
  if (result.success) return { data: result.data };
  const issue = result.error.issues[0];
  const [list, index] = issue.path;
  const row = typeof index === 'number' ? `${list === 'prices' ? 'Price' : 'Offer'} ${index + 1}: ` : '';
  return { error: issue.path.length ? `${row}${issue.message}` : 'Enter the competitor details' };
}

// ── Prices ───────────────────────────────────────────────────────────────────

export const treatmentKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

export interface PriceRange { from: number; to: number }
/** `to` is null for a "from" price: the highest price isn't known. */
export interface OpenPriceRange { from: number; to: number | null }

/** A competitor's price for one session, or null when sessions wasn't recorded. */
export function perSession(p: Pick<CompetitorPrice, 'sessions' | 'priceFrom' | 'priceTo'>): OpenPriceRange | null {
  if (!p.sessions) return null;
  return { from: p.priceFrom / p.sessions, to: p.priceTo === null ? null : p.priceTo / p.sessions };
}

export function ourPrice(ours: OurBranch | undefined, treatment: string): PriceRange | null {
  const found = (ours?.prices ?? []).filter((p) => p.price > 0 && treatmentKey(p.treatment) === treatmentKey(treatment)).map((p) => p.price);
  return found.length ? { from: Math.min(...found), to: Math.max(...found) } : null;
}

export type PricePosition = 'lower' | 'higher' | 'similar';

/**
 * Where our one-session price sits against theirs. Overlapping ranges are
 * "similar". Against a "from" price we can only be sure when we are lower.
 */
export function comparePrices(ours: PriceRange | null, theirs: OpenPriceRange | null): PricePosition | null {
  if (!ours || !theirs) return null;
  if (ours.to < theirs.from) return 'lower';
  if (theirs.to === null) return null;
  if (ours.from > theirs.to) return 'higher';
  return 'similar';
}

/** A competitor's saved prices for a treatment, most recently checked first. */
export function pricesFor(c: Pick<Competitor, 'prices'>, treatment: string): CompetitorPrice[] {
  return c.prices
    .filter((p) => treatmentKey(p.treatment) === treatmentKey(treatment))
    .sort((a, b) => b.dateChecked.localeCompare(a.dateChecked));
}

/** Every treatment we or a competitor has a price for, without case duplicates. */
export function treatmentOptions(ours: OurBranch[], competitors: Pick<Competitor, 'prices'>[]): string[] {
  const names = new Map<string, string>();
  for (const { treatment } of [...ours.flatMap((o) => o.prices), ...competitors.flatMap((c) => c.prices)]) {
    if (!names.has(treatmentKey(treatment))) names.set(treatmentKey(treatment), treatment.trim());
  }
  return Array.from(names.values()).sort((a, b) => a.localeCompare(b));
}

// ── Our figures ──────────────────────────────────────────────────────────────

interface Listing { branch: string; averageRating?: number | null; totalReviewCount?: number | null }
interface ServiceRow { name?: string; price?: number | null; currency?: string | null; cities: string[] }

/**
 * Our figures per branch: the rating and review count Google gave for our own
 * listings, and rupee prices of active services (competitor prices are in rupees
 * too). Anything we don't hold is null.
 */
export function buildOurBranches(listings: Listing[], services: ServiceRow[]): OurBranch[] {
  return COMPETITOR_BRANCHES.map((branch) => {
    const mine = listings.filter((l) => l.branch === branch);
    const counts = mine.map((l) => l.totalReviewCount);
    const reviewCount = mine.length && counts.every((n) => typeof n === 'number')
      ? (counts as number[]).reduce((a, b) => a + b, 0) : null;
    return {
      branch,
      googleRating: combinedRating(mine),
      reviewCount,
      prices: services
        .filter((s) => s.name && typeof s.price === 'number' && s.price > 0 && (s.currency || 'INR') === 'INR' && s.cities.includes(branch))
        .map((s) => ({ treatment: s.name!.trim(), price: s.price! })),
    };
  });
}

// Google reports 0 for a listing with no reviews; that is "no rating", not 0/5.
function combinedRating(listings: Listing[]): number | null {
  const rated = listings.filter((l) => typeof l.averageRating === 'number' && l.averageRating >= 1 && l.averageRating <= 5);
  // A listing with reviews (or an unknown count) but no rating would make this a
  // partial figure for the branch. One with no reviews has nothing to add.
  if (!rated.length || listings.some((l) => !rated.includes(l) && l.totalReviewCount !== 0)) return null;
  if (rated.length === 1) return Math.round(rated[0].averageRating! * 10) / 10;
  // Two listings at one branch can only be combined when both counts are known.
  if (!rated.every((l) => l.totalReviewCount)) return null;
  const total = rated.reduce((sum, l) => sum + l.totalReviewCount!, 0);
  return Math.round((rated.reduce((sum, l) => sum + l.averageRating! * l.totalReviewCount!, 0) / total) * 10) / 10;
}

// ── Insights ─────────────────────────────────────────────────────────────────

export interface CompetitorInsight { id: string; kind: 'rating' | 'reviews' | 'price'; title: string; detail: string }

const MAX_PRICE_INSIGHTS = 6;
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const formatRange = (r: OpenPriceRange) =>
  r.to === null || Math.round(r.to) === Math.round(r.from) ? inr(r.from) : `${inr(r.from)}–${inr(r.to)}`;
const label = (branch: string) => branch.charAt(0).toUpperCase() + branch.slice(1);
const clinics = (n: number) => `${n} competitor${n === 1 ? '' : 's'}`;

/**
 * Statements that follow directly from saved figures. Each needs both our own
 * figure and a competitor's at the same branch; otherwise it isn't produced.
 * Prices past the 60-day check are left out.
 */
export function buildInsights(
  ours: OurBranch[], competitors: Competitor[], treatment = '', today: string = todayInIndia(),
): CompetitorInsight[] {
  const out: CompetitorInsight[] = [];
  const priceInsights: { size: number; insight: CompetitorInsight }[] = [];

  for (const us of ours) {
    const local = competitors.filter((c) => c.active && c.branch === us.branch);
    const place = label(us.branch);

    const rated = local.filter((c) => c.googleRating !== null).sort((a, b) => b.googleRating! - a.googleRating!);
    if (us.googleRating !== null && rated.length) {
      const top = rated[0];
      const gap = Math.round((top.googleRating! - us.googleRating) * 10) / 10;
      out.push({
        id: `rating-${us.branch}`, kind: 'rating',
        title: gap > 0 ? `${place}: rated ${gap.toFixed(1)} below the top competitor`
          : gap === 0 ? `${place}: level with the top competitor on rating`
          : `${place}: our rating is the highest`,
        detail: `Our Google rating is ${us.googleRating.toFixed(1)}. ${top.name} is rated ${top.googleRating!.toFixed(1)}${rated.length > 1 ? `, the highest of ${clinics(rated.length)} with a saved rating` : ''}.`,
      });
    }

    const counted = local.filter((c) => c.reviewCount !== null).sort((a, b) => b.reviewCount! - a.reviewCount!);
    if (us.reviewCount !== null && counted.length) {
      const top = counted[0];
      const gap = top.reviewCount! - us.reviewCount;
      out.push({
        id: `reviews-${us.branch}`, kind: 'reviews',
        title: gap > 0 ? `${place}: ${gap.toLocaleString('en-IN')} fewer reviews than the top competitor`
          : gap === 0 ? `${place}: level with the top competitor on reviews`
          : `${place}: we have the most reviews`,
        detail: `We have ${us.reviewCount.toLocaleString('en-IN')} Google reviews. ${top.name} has ${top.reviewCount!.toLocaleString('en-IN')}${counted.length > 1 ? `, the most of ${clinics(counted.length)} with a saved count` : ''}.`,
      });
    }

    for (const name of treatment ? [treatment] : treatmentOptions([us], [])) {
      const mine = ourPrice(us, name);
      if (!mine) continue;
      const positions = local
        .map((c) => pricesFor(c, name).find((p) => p.sessions && !needsCheckAgain(p.dateChecked, today)))
        .map((p) => (p ? comparePrices(mine, perSession(p)) : null))
        .filter((p): p is PricePosition => p !== null);
      if (!positions.length) continue;
      const count = (k: PricePosition) => positions.filter((p) => p === k).length;
      const parts = [
        count('lower') && `lower than ${count('lower')}`,
        count('similar') && `similar to ${count('similar')}`,
        count('higher') && `higher than ${count('higher')}`,
      ].filter(Boolean);
      priceInsights.push({
        size: positions.length,
        insight: {
          id: `price-${us.branch}-${treatmentKey(name)}`, kind: 'price',
          title: `${place}: ${name} price compared`,
          detail: `Our one-session price, ${formatRange(mine)}, is ${parts.join(', ')} of ${clinics(positions.length)} with a recent price we can compare.`,
        },
      });
    }
  }

  priceInsights.sort((a, b) => b.size - a.size);
  return [...out, ...priceInsights.slice(0, MAX_PRICE_INSIGHTS).map((p) => p.insight)];
}
