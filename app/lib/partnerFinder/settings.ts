// Partner Finder → Setup: the editable list of branches (with their areas)
// and partner types. Stored as one PartnerFinderSettings document; when there
// is none, the built-in lists in catalog.ts are used. Pure helpers, shared by
// the admin page and the API, so both validate the same way.
import {
  DEFAULT_RADIUS_KM,
  PARTNER_BRANCHES,
  PARTNER_CATEGORIES,
  type PartnerBranch,
  type PartnerCategory,
} from "./catalog";

export type PartnerFinderCatalog = { branches: PartnerBranch[]; categories: PartnerCategory[] };

export const SETUP_LIMITS = {
  branches: 20,
  areasPerBranch: 40,
  categories: 40,
  queriesPerCategory: 5,
  pitchPerCategory: 6,
} as const;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export function isBuiltInBranch(slug: string): boolean {
  return PARTNER_BRANCHES.some((b) => b.slug === slug);
}

export function isBuiltInCategory(key: string): boolean {
  return PARTNER_CATEGORIES.some((c) => c.key === key);
}

/** Only what search may use. Saved partners keep showing for turned-off ones. */
export function enabledOnly<T extends { enabled?: boolean }>(list: T[]): T[] {
  return list.filter((x) => x.enabled !== false);
}

/**
 * The catalogue to use, from what's stored (or nothing). Built-ins removed
 * from storage come back turned off, so their saved partners keep a label.
 */
export function catalogFromStored(stored?: { branches?: unknown; categories?: unknown } | null): PartnerFinderCatalog {
  const branches: PartnerBranch[] = Array.isArray(stored?.branches) && stored!.branches.length
    ? (stored!.branches as PartnerBranch[]).map((b) => ({ ...b, radiusKm: b.radiusKm ?? DEFAULT_RADIUS_KM, enabled: b.enabled !== false }))
    : PARTNER_BRANCHES.map((b) => ({ ...b, radiusKm: DEFAULT_RADIUS_KM, enabled: true }));
  const categories: PartnerCategory[] = Array.isArray(stored?.categories) && stored!.categories.length
    ? (stored!.categories as PartnerCategory[]).map((c) => ({ ...c, enabled: c.enabled !== false }))
    : PARTNER_CATEGORIES.map((c) => ({ ...c, enabled: true }));

  for (const b of PARTNER_BRANCHES) {
    if (!branches.some((x) => x.slug === b.slug)) branches.push({ ...b, radiusKm: DEFAULT_RADIUS_KM, enabled: false });
  }
  for (const c of PARTNER_CATEGORIES) {
    if (!categories.some((x) => x.key === c.key)) categories.push({ ...c, enabled: false });
  }
  return { branches, categories };
}

type Result = { ok: true; value: PartnerFinderCatalog; error?: undefined } | { ok: false; error: string; value?: undefined };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function textList(v: unknown, maxItems: number, maxLen: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(v) ? v : []) {
    const t = text(item, maxLen);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Checks and tidies a whole catalogue sent from Setup. */
export function sanitizeCatalog(input: unknown): Result {
  const raw = (input ?? {}) as { branches?: unknown; categories?: unknown };
  if (!Array.isArray(raw.branches) || !Array.isArray(raw.categories)) {
    return { ok: false, error: "Send both branches and partner types." };
  }
  if (raw.branches.length > SETUP_LIMITS.branches) return { ok: false, error: `At most ${SETUP_LIMITS.branches} branches.` };
  if (raw.categories.length > SETUP_LIMITS.categories) return { ok: false, error: `At most ${SETUP_LIMITS.categories} partner types.` };

  const branches: PartnerBranch[] = [];
  for (const b of raw.branches as Record<string, unknown>[]) {
    const city = text(b?.city, 60);
    const slug = text(b?.slug, 40).toLowerCase();
    if (!city) return { ok: false, error: "Every branch needs a city name." };
    if (!SLUG_RE.test(slug)) return { ok: false, error: `Branch “${city}” has an invalid ID.` };
    if (branches.some((x) => x.slug === slug)) return { ok: false, error: `Two branches share the ID “${slug}”.` };
    const lat = Number(b?.lat);
    const lng = Number(b?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
      return { ok: false, error: `Branch “${city}” needs a map location (latitude and longitude).` };
    }
    const radius = Number(b?.radiusKm);
    branches.push({
      slug,
      city,
      state: text(b?.state, 60),
      lat: Math.round(lat * 1e5) / 1e5,
      lng: Math.round(lng * 1e5) / 1e5,
      radiusKm: Number.isFinite(radius) ? Math.min(50, Math.max(1, Math.round(radius))) : DEFAULT_RADIUS_KM,
      areas: textList(b?.areas, SETUP_LIMITS.areasPerBranch, 60),
      enabled: b?.enabled !== false,
    });
  }

  const categories: PartnerCategory[] = [];
  for (const c of raw.categories as Record<string, unknown>[]) {
    const label = text(c?.label, 80);
    const key = text(c?.key, 40).toLowerCase();
    if (!label) return { ok: false, error: "Every partner type needs a name." };
    if (!SLUG_RE.test(key)) return { ok: false, error: `Partner type “${label}” has an invalid ID.` };
    if (categories.some((x) => x.key === key)) return { ok: false, error: `Two partner types share the ID “${key}”.` };
    const queries = textList(c?.queries, SETUP_LIMITS.queriesPerCategory, 60).filter((q) => q.length >= 2);
    if (queries.length === 0) return { ok: false, error: `Partner type “${label}” needs at least one Google search phrase.` };
    categories.push({
      key,
      label,
      queries,
      pitch: textList(c?.pitch, SETUP_LIMITS.pitchPerCategory, 120),
      decisionMaker: text(c?.decisionMaker, 80),
      why: text(c?.why, 300),
      enabled: c?.enabled !== false,
    });
  }

  if (!branches.some((b) => b.enabled)) return { ok: false, error: "Keep at least one branch turned on." };
  if (!categories.some((c) => c.enabled)) return { ok: false, error: "Keep at least one partner type turned on." };
  return { ok: true, value: { branches, categories } };
}

/** Branch IDs and partner-type keys present before but missing now. */
export function removedEntries(prev: PartnerFinderCatalog, next: PartnerFinderCatalog) {
  return {
    branches: prev.branches.filter((b) => !next.branches.some((x) => x.slug === b.slug)).map((b) => b.slug),
    categories: prev.categories.filter((c) => !next.categories.some((x) => x.key === c.key)).map((c) => c.key),
  };
}

/** A search-cache signature: changes when anything that shapes results does. */
export function branchSignature(b: PartnerBranch): string {
  return `${b.slug}@${b.lat},${b.lng},${b.radiusKm ?? DEFAULT_RADIUS_KM}`;
}

export function categorySignature(c: PartnerCategory): string {
  return `${c.key}:${c.queries.join("|")}`;
}
