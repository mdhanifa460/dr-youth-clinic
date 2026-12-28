// Shared resolution helpers for per-city Service SEO. Used by both the admin
// ServiceForm (editing) and the public service routes (rendering), so the
// "what does city X actually see" logic only lives in one place.

export const ALL_SERVICE_CITIES = ['chennai', 'bangalore', 'coimbatore', 'kochi'] as const;

export interface ServiceLocationSeoLike {
  location: string;
  metaTitle?: string;
  metaDescription?: string;
  urlSlug?: string;
  isCustomized?: boolean;
  localIntro?: string;
  localFaq?: { question: string; answer: string }[];
}

// Minimal shape needed to resolve which cities a service targets — callers
// that only need getServiceCities/isServiceAtCity (e.g. an admin list view
// that never fetched metaTitle/metaDescription/urlSlug) shouldn't have to
// satisfy the fuller SEO shape below just to call them.
export interface ServiceLocationShapeLike {
  location: string;
  targetLocations?: string[];
  // Set on a branch copy made from a shared service (app/lib/serviceBranches.ts).
  copiedFrom?: unknown;
}

export interface ServiceSeoShapeLike extends ServiceLocationShapeLike {
  metaTitle: string;
  metaDescription: string;
  urlSlug: string;
  locationSeo?: ServiceLocationSeoLike[];
}

/**
 * Which cities a service is actually shown at. Prefers the explicit
 * `targetLocations` list; falls back to the legacy single `location` field
 * (a specific city, or 'all' meaning every city) for documents created
 * before per-city targeting existed.
 */
export function getServiceCities(svc: ServiceLocationShapeLike): string[] {
  if (svc.targetLocations && svc.targetLocations.length > 0) return svc.targetLocations;
  if (svc.location === 'all') return [...ALL_SERVICE_CITIES];
  return svc.location ? [svc.location] : [];
}

/**
 * The effective title/description/slug for one city — the per-city override
 * if one exists, otherwise the service-level shared default.
 */
export function getEffectiveSeo(svc: ServiceSeoShapeLike, city: string) {
  const override = svc.locationSeo?.find((l) => l.location === city);
  return {
    metaTitle: override?.metaTitle || svc.metaTitle,
    metaDescription: override?.metaDescription || svc.metaDescription,
    urlSlug: override?.urlSlug || svc.urlSlug,
    isCustomized: !!override?.isCustomized,
  };
}

/** The effective URL slug for one city — used to resolve `/[location]/services/.../[slug]`. */
export function getEffectiveSlug(svc: ServiceSeoShapeLike, city: string): string {
  return svc.locationSeo?.find((l) => l.location === city)?.urlSlug || svc.urlSlug;
}

/**
 * The old addresses to keep after a save: every slug the live page had
 * before, minus any it still uses. Each one redirects to the current page
 * (see findRenamedService), so a rename never breaks Google results or ads.
 */
export function nextPreviousSlugs(
  existing: ServiceSeoShapeLike & { previousSlugs?: string[]; status?: string },
  next: ServiceSeoShapeLike,
): string[] {
  const now = new Set(getServiceCities(next).map((c) => getEffectiveSlug(next, c)));
  const before = existing.status === 'active'
    ? getServiceCities(existing).map((c) => getEffectiveSlug(existing, c))
    : [];
  return Array.from(new Set([...(existing.previousSlugs || []), ...before]))
    .filter((s) => s && !now.has(s));
}

/** The service at this city that used to live at `slug`, if any. */
export function findRenamedService<T extends ServiceSeoShapeLike & { previousSlugs?: string[] }>(
  candidates: T[],
  city: string,
  slug: string,
): T | undefined {
  return candidates.find((s) => isServiceAtCity(s, city) && s.previousSlugs?.includes(slug));
}

/** True if this service is shown at the given city at all. */
export function isServiceAtCity(svc: ServiceLocationShapeLike, city: string): boolean {
  return getServiceCities(svc).includes(city);
}

/** The branch that keeps the original page: Chennai when offered there, else the first. */
export function getPrimaryCity(svc: ServiceLocationShapeLike): string | undefined {
  const cities = getServiceCities(svc);
  return cities.includes('chennai') ? 'chennai' : cities[0];
}

/**
 * The same service as it looks at ONE branch: that branch's title,
 * description and slug become the service's own, and only its local
 * intro/FAQ stay in `locationSeo` (other branches' entries are dropped).
 */
export function flattenServiceToBranch(svc: any, city: string): any {
  const seo = getEffectiveSeo(svc, city);
  const o = svc.locationSeo?.find((l: ServiceLocationSeoLike) => l.location === city);
  const hasLocal = !!(o?.localIntro?.trim() || o?.localFaq?.length);
  return {
    ...svc,
    location: city,
    targetLocations: [city],
    metaTitle: seo.metaTitle,
    metaDescription: seo.metaDescription,
    urlSlug: seo.urlSlug,
    locationSeo: hasLocal
      ? [{ location: city, isCustomized: true, localIntro: o.localIntro ?? '', localFaq: o.localFaq ?? [] }]
      : [],
  };
}

/**
 * An older shared service with its per-city title/description/slug copies
 * folded into the service's own fields, keeping only each city's local
 * intro/FAQ. The slug becomes the one the main branch actually used, so the
 * page keeps its address; any other city's old slug redirects once saved
 * (see nextPreviousSlugs). Title and description fall back to the main
 * branch's copy only when the service's own field is empty.
 */
export function foldCityOverrides(svc: any): any {
  const primary = getPrimaryCity(svc);
  const main = primary ? svc.locationSeo?.find((l: ServiceLocationSeoLike) => l.location === primary) : undefined;
  // Text naming one city can't be used at every branch.
  const cityFree = (t?: string) => (t && !getServiceCities(svc).some((c) => t.toLowerCase().includes(c)) ? t : '');
  return {
    ...svc,
    urlSlug: primary ? getEffectiveSlug(svc, primary) : svc.urlSlug,
    metaTitle: svc.metaTitle || cityFree(main?.metaTitle),
    metaDescription: svc.metaDescription || cityFree(main?.metaDescription),
    locationSeo: (svc.locationSeo || [])
      .filter((l: ServiceLocationSeoLike) => l.localIntro?.trim() || l.localFaq?.length)
      .map((l: ServiceLocationSeoLike) => ({
        location: l.location,
        isCustomized: true,
        localIntro: l.localIntro ?? '',
        localFaq: l.localFaq ?? [],
      })),
  };
}

/** First entry per treatment name — site-wide lists must not repeat a treatment once per branch. */
export function uniqueByName<T extends { name?: string }>(list: T[], max = Infinity): T[] {
  const seen = new Set<string>();
  return list.filter((s) => {
    const key = (s.name || '').trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, max);
}

/** Minimum length of a city intro to count as real, city-specific content. */
export const MIN_LOCAL_INTRO_CHARS = 120;

/** City-specific intro/FAQ for one city, if an admin wrote any. */
export function getLocalContent(svc: { locationSeo?: ServiceLocationSeoLike[] }, city: string) {
  const o = svc.locationSeo?.find((l) => l.location === city);
  const intro = (o?.localIntro || '').trim();
  const faq = (o?.localFaq || []).filter((f) => f.question?.trim() && f.answer?.trim());
  return { intro, faq, hasLocalContent: intro.length >= MIN_LOCAL_INTRO_CHARS };
}

/**
 * The four city versions of one treatment share ~90% of their text, which
 * Google treats as near-duplicates ("Discovered – currently not indexed").
 * A city page is indexable if it has its own written local content, or if it
 * is the service's primary city (Chennai when offered there, otherwise the
 * first city) — so a treatment is never left with no indexable page at all.
 * A branch copy made by splitting a shared service starts with the same text,
 * so it also needs its own local intro before it is indexable.
 * CITY_PAGE_NOINDEX=off restores indexing for every city page.
 */
export function isCityPageIndexable(svc: ServiceLocationShapeLike & { locationSeo?: ServiceLocationSeoLike[] }, city: string): boolean {
  if (process.env.CITY_PAGE_NOINDEX === 'off') return true;
  const cities = getServiceCities(svc);
  if (cities.length <= 1) return !svc.copiedFrom || getLocalContent(svc, city).hasLocalContent;
  return city === getPrimaryCity(svc) || getLocalContent(svc, city).hasLocalContent;
}
