import type { PartnerBranch, PartnerCategory } from "./catalog";

// Google Places API (New) — Text Search and Place Details. Official API
// only: Google's terms allow storing a place ID indefinitely but caching
// other place content for at most 30 days (see PARTNER_DETAILS_TTL_DAYS).
// https://developers.google.com/maps/documentation/places/web-service/text-search

export const PARTNER_DETAILS_TTL_DAYS = 30;

const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const DETAILS_URL = "https://places.googleapis.com/v1/places/";

const PLACE_FIELDS = [
  "id", "displayName", "formattedAddress", "shortFormattedAddress", "location",
  "nationalPhoneNumber", "internationalPhoneNumber", "websiteUri", "rating",
  "userRatingCount", "businessStatus", "primaryTypeDisplayName", "googleMapsUri",
];
const SEARCH_FIELD_MASK = [...PLACE_FIELDS.map((f) => `places.${f}`), "nextPageToken"].join(",");
const DETAILS_FIELD_MASK = PLACE_FIELDS.join(",");

export type PartnerPlace = {
  placeId: string;
  name: string;
  address: string;
  shortAddress: string;
  lat: number | null;
  lng: number | null;
  phone: string;          // as Google formats it nationally, e.g. "098765 43210"
  intlPhone: string;
  whatsapp: string;       // wa.me link when the number is an Indian mobile, else ""
  website: string;
  mapsUrl: string;
  rating: number | null;
  ratingCount: number;
  type: string;
  operational: boolean;
  distanceKm: number | null;
};

type RawPlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  primaryTypeDisplayName?: { text?: string };
  googleMapsUri?: string;
};

/**
 * WhatsApp link for an Indian mobile number (10 digits starting 6–9, with
 * or without +91/0). Landlines get "". Having a mobile doesn't prove the
 * business uses WhatsApp — the UI labels it "likely".
 */
export function whatsappLink(phone: string): string {
  let d = (phone || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? `https://wa.me/91${d}` : "";
}

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export function normalizePlace(p: RawPlace, branch?: Pick<PartnerBranch, "lat" | "lng">): PartnerPlace | null {
  if (!p.id) return null;
  const lat = p.location?.latitude ?? null;
  const lng = p.location?.longitude ?? null;
  const phone = p.nationalPhoneNumber || "";
  const intlPhone = p.internationalPhoneNumber || "";
  return {
    placeId: p.id,
    name: p.displayName?.text || "",
    address: p.formattedAddress || "",
    shortAddress: p.shortFormattedAddress || p.formattedAddress || "",
    lat,
    lng,
    phone,
    intlPhone,
    whatsapp: whatsappLink(intlPhone || phone),
    website: p.websiteUri || "",
    mapsUrl: p.googleMapsUri || "",
    rating: typeof p.rating === "number" ? p.rating : null,
    ratingCount: p.userRatingCount ?? 0,
    type: p.primaryTypeDisplayName?.text || "",
    // Missing status = Google didn't say; treat as open rather than drop it.
    operational: !p.businessStatus || p.businessStatus === "OPERATIONAL",
    distanceKm: branch && lat !== null && lng !== null ? distanceKm(branch.lat, branch.lng, lat, lng) : null,
  };
}

export type SearchQuery = { text: string; categoryKey: string; area: string };

/**
 * One query per (category phrase, area), interleaved so a small search still
 * covers every chosen category and the nearest areas first.
 */
export function planQueries(branch: PartnerBranch, categories: PartnerCategory[], areas: string[]): SearchQuery[] {
  const where = areas.length ? areas : [branch.city];
  const out: SearchQuery[] = [];
  const maxPhrases = Math.max(...categories.map((c) => c.queries.length), 1);
  for (let phrase = 0; phrase < maxPhrases; phrase++) {
    for (const area of where) {
      for (const c of categories) {
        const q = c.queries.at(phrase);
        if (!q) continue;
        const place = area === branch.city ? branch.city : `${area}, ${branch.city}`;
        out.push({ text: `${q} in ${place}`, categoryKey: c.key, area });
      }
    }
  }
  return out;
}

export class PlacesApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type FetchLike = typeof fetch;

// Google's own reason (e.g. BILLING_DISABLED, API_KEY_SERVICE_BLOCKED) is
// appended so whoever fixes the key in Google Cloud knows what to change.
function googleReason(body: string): string {
  try {
    const err = JSON.parse(body)?.error;
    const reason = (err?.details ?? []).map((d: { reason?: string }) => d?.reason).find(Boolean);
    const msg = [reason, err?.message].filter(Boolean).join(": ");
    return msg ? ` Google says: ${String(msg).slice(0, 300)}` : "";
  } catch {
    return "";
  }
}

function explain(status: number, body: string): string {
  const why = googleReason(body);
  if (/BILLING_DISABLED|requires billing/i.test(body)) {
    return `Billing is not enabled on the Google Cloud project that owns this key. Link a billing account in Google Cloud → Billing.${why}`;
  }
  if (status === 403 && /not been used|SERVICE_DISABLED/i.test(body)) {
    return `Places API (New) is not enabled for this Google Cloud key. Enable "Places API (New)" in Google Cloud Console → APIs & Services.${why}`;
  }
  if (status === 403 || status === 401) return `Google refused the API key. Check GOOGLE_PLACES_API_KEY and its API restrictions.${why}`;
  if (status === 429) return `Google's Places quota is used up for now. Try again later or raise the quota in Google Cloud.${why}`;
  return `Google Places returned HTTP ${status}.${why}`;
}

// Google caps a location-bias circle at 50 km.
export function biasRadiusMeters(branch: Pick<PartnerBranch, "radiusKm">): number {
  const km = Number(branch.radiusKm);
  return Math.round(Math.min(50, Math.max(1, Number.isFinite(km) && km > 0 ? km : 20)) * 1000);
}

export async function searchTextPage(
  query: string,
  branch: PartnerBranch,
  apiKey: string,
  pageToken?: string,
  fetchImpl: FetchLike = fetch
): Promise<{ places: PartnerPlace[]; nextPageToken?: string }> {
  const res = await fetchImpl(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": SEARCH_FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery: query,
      pageSize: 20,
      languageCode: "en",
      regionCode: "IN",
      locationBias: { circle: { center: { latitude: branch.lat, longitude: branch.lng }, radius: biasRadiusMeters(branch) } },
      ...(pageToken ? { pageToken } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new PlacesApiError(explain(res.status, await res.text().catch(() => "")), res.status);
  const json = (await res.json()) as { places?: RawPlace[]; nextPageToken?: string };
  return {
    places: (json.places ?? []).map((p) => normalizePlace(p, branch)).filter((p): p is PartnerPlace => p !== null),
    nextPageToken: json.nextPageToken,
  };
}

export async function placeDetails(
  placeId: string,
  branch: PartnerBranch | undefined,
  apiKey: string,
  fetchImpl: FetchLike = fetch
): Promise<PartnerPlace | null> {
  const res = await fetchImpl(`${DETAILS_URL}${encodeURIComponent(placeId)}?languageCode=en&regionCode=IN`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": DETAILS_FIELD_MASK },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new PlacesApiError(explain(res.status, await res.text().catch(() => "")), res.status);
  return normalizePlace((await res.json()) as RawPlace, branch);
}

export type FoundPartner = PartnerPlace & { categoryKey: string; area: string };

/**
 * Runs planned queries (paging each up to Google's 3 pages) until `target`
 * unique, open businesses are found or `maxRequests` is spent. Returns the
 * partners plus how many billable requests were made.
 */
export async function findPartners(opts: {
  branch: PartnerBranch;
  queries: SearchQuery[];
  target: number;
  maxRequests: number;
  apiKey: string;
  fetchImpl?: FetchLike;
}): Promise<{ partners: FoundPartner[]; requests: number; skippedClosed: number }> {
  const seen = new Map<string, FoundPartner>();
  let requests = 0;
  let skippedClosed = 0;
  // Round-robin: page 1 of every query first, then page 2s, then page 3s.
  const tokens: (string | undefined | null)[] = opts.queries.map(() => undefined); // null = exhausted
  for (let page = 0; page < 3; page++) {
    for (let i = 0; i < opts.queries.length; i++) {
      if (seen.size >= opts.target || requests >= opts.maxRequests) break;
      const token = tokens.at(i);
      if (token === null || (page > 0 && !token)) continue;
      const q = opts.queries.at(i)!;
      const { places, nextPageToken } = await searchTextPage(q.text, opts.branch, opts.apiKey, token ?? undefined, opts.fetchImpl);
      requests++;
      tokens.splice(i, 1, nextPageToken ?? null);
      for (const p of places) {
        if (!p.operational) { skippedClosed++; continue; }
        if (!seen.has(p.placeId) && seen.size < opts.target) {
          seen.set(p.placeId, { ...p, categoryKey: q.categoryKey, area: q.area });
        }
      }
    }
  }
  const partners = [...seen.values()].sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  return { partners, requests, skippedClosed };
}

/**
 * Finds the map point for a clinic address, for a new branch in Setup.
 * One billable Text Search request; asks only for location and address.
 */
export async function locateAddress(
  query: string,
  apiKey: string,
  fetchImpl: FetchLike = fetch
): Promise<{ lat: number; lng: number; address: string } | null> {
  const res = await fetchImpl(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "places.location,places.formattedAddress",
    },
    body: JSON.stringify({ textQuery: query, pageSize: 1, languageCode: "en", regionCode: "IN" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new PlacesApiError(explain(res.status, await res.text().catch(() => "")), res.status);
  const json = (await res.json()) as { places?: { location?: { latitude?: number; longitude?: number }; formattedAddress?: string }[] };
  const p = json.places?.[0];
  const lat = p?.location?.latitude;
  const lng = p?.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, address: p?.formattedAddress ?? "" };
}
