// Homepage "view all" / "details" link wording. Every label is editable in
// Admin → Homepage; these are the defaults used when a field is left blank.
// Descriptive wording (not "View Details") tells Google and visitors where
// each link goes.

export const LINK_LABEL_DEFAULTS = {
  /** Services Cards header link. */
  servicesExploreAll: 'Explore all DR Youth Clinic treatments',
  /** Category card button. {category} is replaced with the category name. */
  servicesDetails: '{category} treatments',
  /** Locations block button. {city} is replaced with the selected clinic's city. */
  locationsViewAll: 'View all DR Youth Clinic locations',
  blogViewAll: 'Read all skin and hair care articles',
  webStoriesViewAll: 'Watch all skin and hair web stories',
} as const;

// Generic wording saved before these labels became descriptive. Treated as
// blank so the live site picks up the descriptive default without anyone
// having to re-save the section.
const LEGACY_GENERIC = new Set(['details', 'view details', 'view all clinics', 'view all articles', 'view all web stories', 'explore all services']);

/**
 * Value to show in the admin field: the saved text, or the default when it was
 * never set or still holds old generic wording (so admin matches the site).
 * A field the admin deliberately cleared stays empty while they type.
 */
export function linkLabelFieldValue(saved: unknown, fallback: string): string {
  if (typeof saved !== 'string') return fallback;
  return LEGACY_GENERIC.has(saved.trim().toLowerCase()) ? fallback : saved;
}

/** Saved admin label (or the default when blank/legacy), with {tokens} filled in. */
export function linkLabel(saved: unknown, fallback: string, vars: Record<string, string> = {}): string {
  const text = typeof saved === 'string' ? saved.trim() : '';
  const template = !text || LEGACY_GENERIC.has(text.toLowerCase()) ? fallback : text;
  return template.replace(/\{(\w+)\}/g, (m, key: string) => vars[key] ?? m);
}
