// Partner Finder → Setup: every option the page offers — branches (with
// their areas), partner types, pipeline stages, the "How many businesses"
// choices and the monthly Google request cap. Stored as one
// PartnerFinderSettings document; anything not stored uses the built-in
// defaults in catalog.ts. Pure helpers, shared by the admin page and the
// API, so both validate the same way.
import {
  DEFAULT_PARTNER_STATUSES,
  DEFAULT_RADIUS_KM,
  LEAD_COUNT_OPTIONS,
  MAX_LEAD_COUNT,
  PARTNER_BRANCHES,
  PARTNER_CATEGORIES,
  STATUS_COLORS,
  type PartnerBranch,
  type PartnerCategory,
  type PartnerStatusDef,
  type StatusColor,
} from "./catalog";

export type PartnerFinderCatalog = {
  branches: PartnerBranch[];
  categories: PartnerCategory[];
  statuses: PartnerStatusDef[];
  countOptions: number[];
  /** Monthly Google request cap set in Setup; null = server default. */
  monthlyLimit: number | null;
};

export const SETUP_LIMITS = {
  branches: 20,
  areasPerBranch: 40,
  categories: 40,
  queriesPerCategory: 5,
  pitchPerCategory: 6,
  statuses: 12,
  countOptions: 8,
  minCount: 5,
  maxCount: MAX_LEAD_COUNT,
  minMonthlyLimit: 10,
  maxMonthlyLimit: 100000,
} as const;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Stage keys also allow "_" (the built-in "not_interested").
const STATUS_KEY_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** Only what search may use. Saved partners keep showing for turned-off ones. */
export function enabledOnly<T extends { enabled?: boolean }>(list: T[]): T[] {
  return list.filter((x) => x.enabled !== false);
}

/** Where a newly saved partner starts: the first turned-on stage. */
export function startStatus(statuses: PartnerStatusDef[]): string {
  return enabledOnly(statuses)[0]?.key ?? statuses[0]?.key ?? "found";
}

const isColor = (c: unknown): c is StatusColor => typeof c === "string" && c in STATUS_COLORS;

/**
 * The catalogue to use, from what's stored (or nothing). Each list falls
 * back to the built-in one until Setup has saved it.
 */
export function catalogFromStored(stored?: {
  branches?: unknown; categories?: unknown; statuses?: unknown; countOptions?: unknown; monthlyLimit?: unknown;
} | null): PartnerFinderCatalog {
  const has = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0;
  const branches: PartnerBranch[] = has(stored?.branches)
    ? (stored!.branches as PartnerBranch[]).map((b) => ({ ...b, radiusKm: b.radiusKm ?? DEFAULT_RADIUS_KM, enabled: b.enabled !== false }))
    : PARTNER_BRANCHES.map((b) => ({ ...b, radiusKm: DEFAULT_RADIUS_KM, enabled: true }));
  const categories: PartnerCategory[] = has(stored?.categories)
    ? (stored!.categories as PartnerCategory[]).map((c) => ({ ...c, enabled: c.enabled !== false }))
    : PARTNER_CATEGORIES.map((c) => ({ ...c, enabled: true }));
  const statuses: PartnerStatusDef[] = has(stored?.statuses)
    ? (stored!.statuses as PartnerStatusDef[]).map((s) => ({ ...s, color: isColor(s.color) ? s.color : "gray", enabled: s.enabled !== false }))
    : DEFAULT_PARTNER_STATUSES.map((s) => ({ ...s, enabled: true }));
  const countOptions = has(stored?.countOptions)
    ? (stored!.countOptions as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [...LEAD_COUNT_OPTIONS];
  const limit = Number(stored?.monthlyLimit);
  return {
    branches,
    categories,
    statuses,
    countOptions: countOptions.length ? countOptions : [...LEAD_COUNT_OPTIONS],
    monthlyLimit: stored?.monthlyLimit != null && Number.isInteger(limit) && limit > 0 ? limit : null,
  };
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
  const raw = (input ?? {}) as { branches?: unknown; categories?: unknown; statuses?: unknown; countOptions?: unknown; monthlyLimit?: unknown };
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

  // Pipeline stages. Missing = keep the built-in ones.
  const rawStatuses = raw.statuses === undefined ? DEFAULT_PARTNER_STATUSES : raw.statuses;
  if (!Array.isArray(rawStatuses)) return { ok: false, error: "Pipeline stages must be a list." };
  if (rawStatuses.length > SETUP_LIMITS.statuses) return { ok: false, error: `At most ${SETUP_LIMITS.statuses} pipeline stages.` };
  const statuses: PartnerStatusDef[] = [];
  for (const st of rawStatuses as Record<string, unknown>[]) {
    const label = text(st?.label, 40);
    const key = text(st?.key, 40).toLowerCase();
    if (!label) return { ok: false, error: "Every pipeline stage needs a name." };
    if (!STATUS_KEY_RE.test(key)) return { ok: false, error: `Stage “${label}” has an invalid ID.` };
    if (statuses.some((x) => x.key === key)) return { ok: false, error: `Two stages share the ID “${key}”.` };
    if (statuses.some((x) => x.label.toLowerCase() === label.toLowerCase())) return { ok: false, error: `Two stages are both called “${label}”.` };
    statuses.push({ key, label, color: isColor(st?.color) ? st.color : "gray", enabled: st?.enabled !== false });
  }
  if (!statuses.some((x) => x.enabled)) return { ok: false, error: "Keep at least one pipeline stage turned on." };

  // "How many businesses" choices. Missing = built-in ones.
  const rawCounts = raw.countOptions === undefined ? [...LEAD_COUNT_OPTIONS] : raw.countOptions;
  if (!Array.isArray(rawCounts)) return { ok: false, error: "Result counts must be a list." };
  const counts = [...new Set(rawCounts.map(Number))].sort((a, b) => a - b);
  if (counts.length === 0) return { ok: false, error: "Add at least one result count." };
  if (counts.length > SETUP_LIMITS.countOptions) return { ok: false, error: `At most ${SETUP_LIMITS.countOptions} result counts.` };
  if (counts.some((n) => !Number.isInteger(n) || n < SETUP_LIMITS.minCount || n > SETUP_LIMITS.maxCount)) {
    return { ok: false, error: `Result counts must be whole numbers from ${SETUP_LIMITS.minCount} to ${SETUP_LIMITS.maxCount}.` };
  }

  // Monthly Google request cap. Empty = server default.
  let monthlyLimit: number | null = null;
  if (raw.monthlyLimit !== undefined && raw.monthlyLimit !== null && raw.monthlyLimit !== "") {
    const n = Number(raw.monthlyLimit);
    if (!Number.isInteger(n) || n < SETUP_LIMITS.minMonthlyLimit || n > SETUP_LIMITS.maxMonthlyLimit) {
      return { ok: false, error: `The monthly Google cap must be a whole number from ${SETUP_LIMITS.minMonthlyLimit} to ${SETUP_LIMITS.maxMonthlyLimit.toLocaleString("en-IN")}, or empty for the default.` };
    }
    monthlyLimit = n;
  }

  return { ok: true, value: { branches, categories, statuses, countOptions: counts, monthlyLimit } };
}

type Lists = Pick<PartnerFinderCatalog, "branches" | "categories"> & Partial<Pick<PartnerFinderCatalog, "statuses">>;

/** Branch IDs, partner-type keys and stage keys present before but missing now. */
export function removedEntries(prev: Lists, next: Lists) {
  return {
    branches: prev.branches.filter((b) => !next.branches.some((x) => x.slug === b.slug)).map((b) => b.slug),
    categories: prev.categories.filter((c) => !next.categories.some((x) => x.key === c.key)).map((c) => c.key),
    statuses: (prev.statuses ?? []).filter((s) => !(next.statuses ?? []).some((x) => x.key === s.key)).map((s) => s.key),
  };
}

/** A search-cache signature: changes when anything that shapes results does. */
export function branchSignature(b: PartnerBranch): string {
  return `${b.slug}@${b.lat},${b.lng},${b.radiusKm ?? DEFAULT_RADIUS_KM}`;
}

export function categorySignature(c: PartnerCategory): string {
  return `${c.key}:${c.queries.join("|")}`;
}
