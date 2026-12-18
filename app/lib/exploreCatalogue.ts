import { unstable_cache } from 'next/cache';
import { CACHE_SAFETY_NET_SECONDS } from '@/app/lib/cacheConfig';
import { connectDB } from '@/app/lib/mongodb';
import { Service } from '@/app/models/Service';
import { getCachedCategories } from '@/app/lib/getCachedCategories';
import { getEffectiveSlug, getServiceCities } from '@/app/lib/serviceSeo';
import { cleanCredentialWording, scrubClaims } from '@/app/lib/patientClaims';
import { CITY_SLUGS } from '@/app/lib/footerLinks';

export interface ExploreCategory {
  slug: string;
  label: string;
}

export interface ExploreTreatment {
  id: string;
  name: string;
  /** Category URL slug (skin, hair, laser, other). */
  category: string;
  /** Admin-entered concern tags, as typed (deduplicated, case-insensitive). */
  concerns: string[];
  summary: string;
  image: { url: string; publicId?: string; focalPoint?: unknown } | null;
  /** The treatment page's slug in each city it is offered at. */
  slugByCity: Record<string, string>;
}

export interface ExploreCatalogue {
  categories: ExploreCategory[];
  treatments: ExploreTreatment[];
  /** Sample cards for local dev without a database. Never true in production. */
  sample?: boolean;
}

const summaryOf = (s: any): string => {
  const raw = String(s.heroDescription || s.narrative || '').replace(/\s+/g, ' ').trim();
  const cut = raw.length > 170 ? `${raw.slice(0, 167).replace(/\s+\S*$/, '')}…` : raw;
  return cleanCredentialWording(cut);
};

/**
 * Every active treatment from the existing catalogue (Admin → Services), in
 * the shape the explore page's filters need. Same visibility and per-city slug
 * rules as the service pages and the navbar mega menu. Null if the database
 * can't be reached (the page then falls back to category links); a failure
 * is never cached, so the next request tries again.
 */
export async function getExploreCatalogue(): Promise<ExploreCatalogue | null> {
  try {
    // Claims are filtered after the cache, so filter changes apply as soon as they deploy.
    return scrubClaims(await getCachedCatalogue());
  } catch {
    return null;
  }
}

const getCachedCatalogue = unstable_cache(
  async (): Promise<ExploreCatalogue> => {
    await connectDB();
    const [svcs, categories] = await Promise.all([
      (Service as any)
        .find({ status: 'active' })
        .select('name category concerns heroDescription narrative heroImage urlSlug locationSeo targetLocations location')
        .sort({ createdAt: 1 })
        .limit(300)
        .lean(),
      getCachedCategories(),
    ]);
    const slugByDb: Record<string, string> = {};
    for (const c of categories as any[]) slugByDb[c.dbKey] = c.slug;

    const treatments: ExploreTreatment[] = [];
    for (const s of svcs as any[]) {
      const category = slugByDb[s.category];
      if (!s.name || !category) continue;
      const slugByCity: Record<string, string> = {};
      for (const city of getServiceCities(s)) {
        if (!CITY_SLUGS.includes(city)) continue;
        const slug = getEffectiveSlug(s, city);
        if (slug) slugByCity[city] = slug;
      }
      if (Object.keys(slugByCity).length === 0) continue;
      const seen = new Set<string>();
      const concerns = ((s.concerns || []) as string[])
        .map((c) => String(c).trim().slice(0, 40))
        .filter((c) => c && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()));
      treatments.push({
        id: String(s._id),
        name: s.name,
        category,
        concerns,
        summary: summaryOf(s),
        image: s.heroImage?.url ? { url: s.heroImage.url, publicId: s.heroImage.publicId, focalPoint: s.heroImage.focalPoint } : null,
        slugByCity,
      });
    }
    return ({
      categories: (categories as any[]).map((c) => ({ slug: c.slug as string, label: c.label as string })),
      treatments,
    });
  },
  ['explore-treatments-catalogue'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['services', 'categories'] }
);

/**
 * Local dev only: a few sample cards (treatment names the site's own footer
 * already lists) so the explorer can be reviewed without a database. Marked
 * as samples on the page and never used in production builds.
 */
export function devSampleCatalogue(): ExploreCatalogue | null {
  if (process.env.NODE_ENV === 'production') return null;
  const all = Object.fromEntries(CITY_SLUGS.map((c) => [c, 'sample']));
  const t = (id: string, name: string, category: string, concerns: string[], summary: string): ExploreTreatment => ({
    id, name, category, concerns, summary, image: null, slugByCity: all,
  });
  return {
    sample: true,
    categories: [
      { slug: 'skin', label: 'Skin & Aesthetics' },
      { slug: 'hair', label: 'Hair Restoration' },
      { slug: 'laser', label: 'Laser Precision' },
      { slug: 'other', label: 'Specialist Care' },
    ],
    treatments: [
      t('s1', 'Hydra facial', 'skin', ['Dull skin', 'Skin texture'], 'Sample card. The real summary comes from the treatment’s page in Admin → Services.'),
      t('s2', 'PRP Therapy', 'hair', ['Hair fall', 'Hair thinning'], 'Sample card. The real summary comes from the treatment’s page in Admin → Services.'),
      t('s3', 'GFC Therapy', 'hair', ['Hair thinning'], 'Sample card. The real summary comes from the treatment’s page in Admin → Services.'),
      t('s4', 'Hair Transplant', 'hair', ['Hair loss'], 'Sample card. The real summary comes from the treatment’s page in Admin → Services.'),
      t('s5', 'Hair Loss Treatment', 'hair', ['Hair loss', 'Hair fall'], 'Sample card. The real summary comes from the treatment’s page in Admin → Services.'),
      t('s6', 'Laser & Skin Treatments', 'laser', ['Pigmentation'], 'Sample card. The real summary comes from the treatment’s page in Admin → Services.'),
    ],
  };
}
