// Partner Finder's Google request budgeting, shared by the search API and
// the page so the "uses up to N requests" estimate matches what a search
// may actually spend. Pure functions — unit-tested.

/** Most Google requests one search may use. */
export const MAX_REQUESTS_PER_SEARCH = 15;
/** Google's free monthly allowance for Text Search Enterprise (per SKU). */
export const GOOGLE_FREE_MONTHLY_REQUESTS = 1000;
/** A repeat of the same search within this many days reuses saved results. */
export const PARTNER_SEARCH_CACHE_DAYS = 7;
/** Warn staff once this share of the monthly cap is used. */
export const USAGE_WARN_SHARE = 0.8;

/** Upper bound of requests for a search: ~2.5 pages per 20 wanted + one per partner type. */
export function maxRequestsFor(count: number, categoryCount: number, remaining = Infinity): number {
  const want = Math.ceil((Math.max(count, 1) / 20) * 2.5) + Math.max(categoryCount, 1);
  return Math.max(0, Math.min(MAX_REQUESTS_PER_SEARCH, remaining, want));
}

/** Same branch + areas + partner types = same cache entry, whatever the order picked. */
export function searchCacheKey(branch: string, areas: string[], categories: string[]): string {
  return JSON.stringify({
    b: branch,
    a: [...new Set(areas)].sort(),
    c: [...new Set(categories)].sort(),
  });
}

export type UsageLevel = "ok" | "warn" | "blocked";

export function usageLevel(used: number, limit: number): UsageLevel {
  if (used >= limit) return "blocked";
  if (used >= limit * USAGE_WARN_SHARE) return "warn";
  return "ok";
}
