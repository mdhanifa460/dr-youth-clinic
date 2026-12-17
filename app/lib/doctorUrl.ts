// Readable doctor page URLs (/doctors/dr-murali-k). Client-safe: no database.
// A doctor with no stored slug yet uses the one made from their name, so every
// existing doctor gets a readable URL without a data migration.
export interface DoctorUrlLike {
  _id?: unknown;
  name?: string;
  slug?: string;
  previousSlugs?: string[];
}

export function toDoctorSlug(value: string | undefined | null): string {
  return (value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function doctorSlug(doc: DoctorUrlLike): string {
  return doc.slug || toDoctorSlug(doc.name) || String(doc._id ?? '');
}

export function doctorPath(doc: DoctorUrlLike): string {
  return `/doctors/${doctorSlug(doc)}`;
}

/** The doctor a URL segment refers to: current slug first, then a retired one. */
export function findDoctorBySlug<T extends DoctorUrlLike>(doctors: T[], slug: string): T | undefined {
  return doctors.find((d) => d.slug === slug)
    ?? doctors.find((d) => doctorSlug(d) === slug)
    ?? doctors.find((d) => d.previousSlugs?.includes(slug));
}

/** `base`, or base-2, base-3… when another doctor already uses (or used) it. */
export function uniqueDoctorSlug(base: string, others: DoctorUrlLike[]): string {
  const taken = new Set(others.flatMap((d) => [doctorSlug(d), ...(d.previousSlugs || [])]));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/**
 * Slug fields to store when an admin saves a doctor. The URL only changes when
 * the admin changes it (renaming the doctor does not), and the old one is kept
 * in `previousSlugs` so it redirects.
 */
export function nextDoctorSlugs(
  existing: DoctorUrlLike,
  requested: string | undefined,
  others: DoctorUrlLike[],
): { slug: string; previousSlugs: string[] } | { error: string } {
  const current = existing.slug || uniqueDoctorSlug(doctorSlug(existing), others);
  const slug = toDoctorSlug(requested) || current;
  if (slug !== current && uniqueDoctorSlug(slug, others) !== slug) {
    return { error: `The page URL "${slug}" is already used by another doctor` };
  }
  const previousSlugs = Array.from(new Set([...(existing.previousSlugs || []), current])).filter((s) => s !== slug);
  return { slug, previousSlugs };
}

/** "Dr. V. Govindaswamy" -> "Govindaswamy": the first name part that isn't a title or initial. */
export function doctorFirstName(name: string | undefined | null): string {
  const words = (name || '').replace(/^\s*dr(?:\.|\s)\s*/i, '').split(/\s+/).filter(Boolean);
  const first = words.find((w) => w.replace(/\./g, '').length > 1) || words[0] || '';
  return first.replace(/[.,]+$/, '');
}

/** Fills {firstName} in Admin text as "Dr. Murali", without doubling a typed "Dr.". */
export function withDoctorName(template: string, name: string | undefined | null): string {
  const shown = `${/^\s*dr(?:\.|\s)/i.test(name || '') ? 'Dr. ' : ''}${doctorFirstName(name)}`;
  return template.replace(/(?:\bdr\.?\s*)?\{firstName\}/gi, () => shown);
}
