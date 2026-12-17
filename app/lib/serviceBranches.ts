// Server-side rules and the split operation behind "one service = one
// branch". Services used to be shareable across branches ("All Locations"),
// which gave every branch page the same text — Google treats those as
// duplicates. New services belong to exactly one branch; older shared ones
// keep working until an admin splits them.
import { Service } from '@/app/models/Service';
import { Section } from '@/app/models/Section';
import {
  ALL_SERVICE_CITIES,
  flattenServiceToBranch,
  getEffectiveSlug,
  getPrimaryCity,
  getServiceCities,
  type ServiceLocationShapeLike,
} from '@/app/lib/serviceSeo';

/** Error message when the branches being saved aren't allowed, else null. */
export function branchRuleError(next: ServiceLocationShapeLike, existing?: ServiceLocationShapeLike | null): string | null {
  const cities = getServiceCities(next);
  if (cities.length === 0) return 'Select a branch';
  if (cities.some((c) => !(ALL_SERVICE_CITIES as readonly string[]).includes(c))) return 'Unknown branch';
  if (cities.length === 1) return null;
  // A service that was already shared may still be edited, but never widened.
  const before = existing ? getServiceCities(existing) : [];
  if (before.length > 1 && cities.every((c) => before.includes(c))) return null;
  return 'A service belongs to one branch. Create a separate service for each branch.';
}

/** Slugs already used by other active services at any of these branches. */
export async function getTakenSlugs(cities: string[], excludeId?: string): Promise<Set<string>> {
  const candidates = (await Service.find({
    status: 'active',
    $or: cities.flatMap((c) => [
      { targetLocations: c },
      { targetLocations: { $exists: false }, location: { $in: [c, 'all'] } },
    ]),
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  } as any).select('location targetLocations urlSlug locationSeo').lean()) as any[];
  const taken = new Set<string>();
  for (const s of candidates) {
    for (const c of cities) {
      if (getServiceCities(s).includes(c)) taken.add(getEffectiveSlug(s, c));
    }
  }
  return taken;
}

export function nextFreeSlug(base: string, taken: Set<string>): string {
  let slug = base;
  for (let n = 1; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/**
 * Turns one shared service into one service per branch. Every branch keeps
 * its current URL, title and local text. The main branch keeps the original
 * document (and its id); the others become copies marked `copiedFrom`, which
 * stay out of Google until they have their own local intro.
 */
export async function splitServiceByBranch(id: string): Promise<{ kept: string; created: string[] } | null> {
  const original = (await (Service as any).findById(id).lean()) as any;
  if (!original) return null;
  const cities = getServiceCities(original);
  const primary = getPrimaryCity(original);
  if (cities.length <= 1 || !primary) return { kept: cities[0] ?? '', created: [] };

  const sections = (await (Section as any).find({ pageType: 'service', pageId: original._id }).lean()) as any[];
  const createdIds: any[] = [];
  const others = cities.filter((c) => c !== primary);
  try {
    for (const city of others) {
      const { _id, __v, internalCode, createdAt, updatedAt, ...rest } = flattenServiceToBranch(original, city);
      const copy = new Service({ ...rest, copiedFrom: original._id });
      await copy.save();
      createdIds.push(copy._id);
      if (sections.length) {
        await (Section as any).insertMany(
          sections.map(({ _id: _s, __v: _v, createdAt: _c, updatedAt: _u, ...s }: any) => ({ ...s, pageId: copy._id }))
        );
      }
    }
    // Last, so a failure above leaves the shared service exactly as it was.
    const own = flattenServiceToBranch(original, primary);
    await (Service as any).findByIdAndUpdate(
      id,
      { $set: {
        location: own.location,
        targetLocations: own.targetLocations,
        metaTitle: own.metaTitle,
        metaDescription: own.metaDescription,
        urlSlug: own.urlSlug,
        locationSeo: own.locationSeo,
      } },
      { returnDocument: 'after', runValidators: true }
    );
  } catch (e) {
    await (Section as any).deleteMany({ pageType: 'service', pageId: { $in: createdIds } }).catch(console.error);
    await (Service as any).deleteMany({ _id: { $in: createdIds } }).catch(console.error);
    throw e;
  }
  return { kept: primary, created: others };
}

/** Of these Cloudinary ids, the ones no other service still shows. */
export async function imagesOnlyUsedBy(serviceId: string, publicIds: string[]): Promise<string[]> {
  const ids = Array.from(new Set(publicIds.filter(Boolean)));
  if (ids.length === 0) return [];
  const others = (await Service.find({
    _id: { $ne: serviceId },
    $or: [
      { 'heroImage.publicId': { $in: ids } },
      { 'beforeAfterImages.before.publicId': { $in: ids } },
      { 'beforeAfterImages.after.publicId': { $in: ids } },
    ],
  } as any).select('heroImage beforeAfterImages').lean()) as any[];
  const used = new Set<string>();
  for (const s of others) {
    used.add(s.heroImage?.publicId);
    for (const p of s.beforeAfterImages || []) { used.add(p.before?.publicId); used.add(p.after?.publicId); }
  }
  return ids.filter((i) => !used.has(i));
}
