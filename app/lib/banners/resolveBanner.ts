import { consultationWording } from "@/app/lib/consultationWording";
import { getSiteConfig } from "@/app/lib/siteConfig";
import { connectDB } from "@/app/lib/mongodb";
import { Banner } from "@/app/models/Banner";
import type { BannerDoc } from "@/app/lib/banners/types";
import { isSpotlightLive, spotlightPublishError } from "@/app/lib/banners/spotlight";
// Registers Doctor with Mongoose for the .populate() call below — see the
// note in app/(public)/academy/[slug]/page.tsx for why this is required.
import "@/app/models/Doctor";

export type BannerSlot =
  // location is optional here — when provided (the homepage already
  // computes a "which city is this visitor" answer for ServicesCards),
  // a banner's targetLocations is also checked, same as the location slot.
  | { page: "homepage"; location?: string }
  | { page: "location"; location: string }
  | { page: "service"; location: string; service: string }
  | { page: "category"; location: string; category: string }
  // Landing pages have no location concept of their own (an LP is a
  // standalone campaign page, not nested under /[location]) — targeting is
  // by slug only.
  | { page: "landing"; slug: string };

// Derives the admin-list-display-only `targetPages` field from the three
// show*Page booleans that are the actual source of truth — called
// explicitly by the admin API route handlers on every create/update, since
// this codebase's CRUD convention (findByIdAndUpdate) does not trigger
// Mongoose 'save' middleware (see the note in app/models/Banner.ts).
export function deriveTargetPages(banner: {
  showOnHomepage?: boolean;
  showOnLocationPage?: boolean;
  showOnServicePage?: boolean;
  showOnCategoryPage?: boolean;
  showOnLandingPage?: boolean;
}): ("homepage" | "location" | "service" | "category" | "landing")[] {
  const pages: ("homepage" | "location" | "service" | "category" | "landing")[] = [];
  if (banner.showOnHomepage) pages.push("homepage");
  if (banner.showOnLocationPage) pages.push("location");
  if (banner.showOnServicePage) pages.push("service");
  if (banner.showOnCategoryPage) pages.push("category");
  if (banner.showOnLandingPage) pages.push("landing");
  return pages;
}

function timeStringToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

// Handles overnight windows (e.g. 22:00-02:00) by checking whether `now`
// falls in either segment when start > end.
function inTimeWindow(nowMinutes: number, start: string, end: string): boolean {
  const s = timeStringToMinutes(start);
  const e = timeStringToMinutes(end);
  if (s <= e) return nowMinutes >= s && nowMinutes <= e;
  return nowMinutes >= s || nowMinutes <= e;
}

// Same inclusive-range-with-wraparound logic as inTimeWindow, generalized
// to any 1-12 month pair — lets a "summer" or "monsoon" season recur every
// year (e.g. start:11 end:2 for Nov-through-Feb) without an admin having to
// re-enter dateRangeStart/End annually. Exported for reuse by
// experienceEngine.ts's Phase 4 seasonal/campaign preset override — same
// season window that already drives banner *visibility* here now also
// drives which preset applies while active, per the Experience Engine
// design doc's Task 10 ("no code change" scalability argument).
export function inMonthWindow(nowMonth: number, start: number, end: number): boolean {
  if (start <= end) return nowMonth >= start && nowMonth <= end;
  return nowMonth >= start || nowMonth <= end;
}

// The admin's <input type="date"> submits a midnight timestamp
// ("YYYY-MM-DDT00:00:00.000Z"); comparing that directly against `now` for an
// END bound would make the banner disappear at the START of its last day
// instead of running through it. Every *End* comparison below uses this to
// mean "through the end of that calendar day." Exported for the same
// reason as inMonthWindow above.
export function endOfDayUTC(date: Date | string): Date {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

// now = new Date() uses the server's local time (UTC on Vercel by default).
// No timezone conversion in v1 — consistent with Offer.validUntil, which
// has the exact same caveat and has never needed one. Smart-rule
// day-of-week/time-window fields in the admin UI should be labeled as
// "evaluated in UTC" rather than silently assumed to be IST.
function matchesSchedule(b: Pick<any, "startDate" | "endDate">, now: Date): boolean {
  if (b.startDate && new Date(b.startDate) > now) return false;
  if (b.endDate && endOfDayUTC(b.endDate) < now) return false;
  return true;
}

// A banner with no smartRules attached (undefined) is always eligible —
// this is the documented fallback/default behavior. A banner WITH
// smartRules but every sub-field empty behaves identically (avoids a
// footgun where an accidentally-empty rules object silently disables a
// banner). Every present sub-condition must pass (AND).
function matchesSmartRules(rules: any, now: Date): boolean {
  if (!rules) return true;

  if (Array.isArray(rules.daysOfWeek) && rules.daysOfWeek.length > 0) {
    if (!rules.daysOfWeek.includes(now.getDay())) return false;
  }

  // A one-sided window (only start or only end set) still expresses a real
  // restriction — "from 22:00 onward" or "until 06:00" — rather than being
  // silently ignored just because its sibling field is empty.
  if (rules.timeWindowStart || rules.timeWindowEnd) {
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const start = rules.timeWindowStart || "00:00";
    const end = rules.timeWindowEnd || "23:59";
    if (!inTimeWindow(nowMinutes, start, end)) return false;
  }

  // Same one-sided-window tolerance as the time-window check above.
  if (rules.seasonStartMonth || rules.seasonEndMonth) {
    const nowMonth = now.getMonth() + 1; // getMonth() is 0-indexed
    const start = rules.seasonStartMonth || 1;
    const end = rules.seasonEndMonth || 12;
    if (!inMonthWindow(nowMonth, start, end)) return false;
  }

  if (rules.dateRangeStart && new Date(rules.dateRangeStart) > now) return false;
  if (rules.dateRangeEnd && endOfDayUTC(rules.dateRangeEnd) < now) return false;

  return true;
}

// Resolves every eligible banner for a given slot, ordered for carousel
// display — an empty array when nothing matches, which the caller (a
// homepage/location/service page server component) treats as "render the
// existing hardcoded hero instead." Queries Mongoose directly (no public
// REST hop), matching how these pages already fetch all their other
// content.
//
// Sort order: `order` (admin drag-reorder position, see
// app/api/admin/banners/reorder/route.ts) leads, `priority` breaks ties —
// existing banners all default to order:0, so priority (the pre-existing
// single-winner tiebreak) still decides which banner leads the carousel
// until an admin actually drags to reorder.
export async function resolveBanner(slot: BannerSlot): Promise<BannerDoc[]> {
  try {
    await connectDB();

    // Campaign Spotlights are Banner documents too, but render as their own
    // section above the slider (resolveSpotlight below), never as a slide.
    const query: Record<string, any> = { status: "active", templateType: { $ne: "spotlight" } };

    if (slot.page === "homepage") {
      query.showOnHomepage = true;
      // Only add the location filter when the caller actually has one —
      // an unfiltered homepage slot call must keep matching every banner
      // exactly as it did before this field existed.
      if (slot.location) {
        query.$or = [{ targetLocations: { $size: 0 } }, { targetLocations: slot.location }];
      }
    } else if (slot.page === "location") {
      query.showOnLocationPage = true;
      query.$or = [{ targetLocations: { $size: 0 } }, { targetLocations: slot.location }];
    } else if (slot.page === "category") {
      query.showOnCategoryPage = true;
      query.$and = [
        { $or: [{ targetCategories: { $size: 0 } }, { targetCategories: slot.category }] },
        { $or: [{ targetLocations: { $size: 0 } }, { targetLocations: slot.location }] },
      ];
    } else if (slot.page === "landing") {
      query.showOnLandingPage = true;
      query.$or = [{ targetLandingPages: { $size: 0 } }, { targetLandingPages: slot.slug }];
    } else {
      query.showOnServicePage = true;
      // Both service AND location targeting apply to a service-page banner
      // — combined explicitly as two ANDed $or conditions rather than a mix
      // of top-level $or/$and keys, so the intent (both must match) is
      // unambiguous.
      query.$and = [
        { $or: [{ targetServices: { $size: 0 } }, { targetServices: slot.service }] },
        { $or: [{ targetLocations: { $size: 0 } }, { targetLocations: slot.location }] },
      ];
    }

    const candidates = await (Banner as any)
      .find(query)
      .sort({ order: 1, priority: -1 })
      .populate({ path: "doctorHighlight.doctorId", select: "name title photo qualifications" })
      .lean();
    if (!candidates.length) return [];

    const now = new Date();
    const eligible = candidates.filter((b: any) => matchesSchedule(b, now) && matchesSmartRules(b.smartRules, now));

    return consultationWording(eligible, (await getSiteConfig()).consultationFree) as BannerDoc[];
  } catch {
    // Never let a banner-resolution failure break the page it's decorating
    // — fall back to the existing hardcoded hero exactly as if no banner
    // were configured.
    return [];
  }
}

export type SpotlightSlot = { page: "homepage" } | { page: "location"; location: string };

// The one Campaign Spotlight (templateType "spotlight") live for a page, or null.
// Same order/priority as the slider, but only the first eligible one shows.
//
// City targeting applies to city pages only: the homepage is the same page for
// every visitor, so a spotlight ticked for the homepage shows there for everyone,
// and a city-only offer should be shown on city pages instead.
//
// Runs between two exact moments (isSpotlightLive), and anything with cards must
// have been confirmed as doctor-checked, even if the flag was bypassed on save.
export async function resolveSpotlight(slot: SpotlightSlot): Promise<BannerDoc | null> {
  try {
    await connectDB();
    const query: Record<string, any> = { status: "active", templateType: "spotlight" };
    if (slot.page === "homepage") {
      query.showOnHomepage = true;
    } else {
      query.showOnLocationPage = true;
      query.$or = [{ targetLocations: { $size: 0 } }, { targetLocations: slot.location }];
    }
    const candidates = await (Banner as any).find(query).sort({ order: 1, priority: -1 }).lean();
    const now = new Date();
    const live = candidates.find((b: any) =>
      isSpotlightLive(b, now) &&
      matchesSmartRules(b.smartRules, now) &&
      !spotlightPublishError(b)
    );
    return live ? consultationWording(JSON.parse(JSON.stringify(live)) as BannerDoc, (await getSiteConfig()).consultationFree) : null;
  } catch {
    return null;
  }
}
