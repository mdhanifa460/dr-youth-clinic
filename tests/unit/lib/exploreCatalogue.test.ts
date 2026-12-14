import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({ unstable_cache: (fn: any) => fn }));
const connectDB = vi.fn();
vi.mock('@/app/lib/mongodb', () => ({ connectDB: () => connectDB() }));
const lean = vi.fn();
vi.mock('@/app/models/Service', () => ({
  Service: { find: () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: () => lean() }) }) }) }) },
}));
vi.mock('@/app/lib/getCachedCategories', () => ({
  getCachedCategories: async () => [
    { slug: 'skin', label: 'Skin & Aesthetics', dbKey: 'Skin' },
    { slug: 'hair', label: 'Hair Restoration', dbKey: 'Hair' },
  ],
}));

import { devSampleCatalogue, getExploreCatalogue } from '@/app/lib/exploreCatalogue';

describe('getExploreCatalogue', () => {
  beforeEach(() => { connectDB.mockReset().mockResolvedValue(undefined); lean.mockReset(); });

  it('maps services to cards with a per-city slug and merged concerns', async () => {
    lean.mockResolvedValue([
      {
        _id: 'a', name: 'PRP Hair Treatment', category: 'Hair', urlSlug: 'prp-hair',
        targetLocations: ['chennai', 'kochi'],
        locationSeo: [{ location: 'kochi', urlSlug: 'prp-hair-kochi' }],
        concerns: ['Hair fall', 'hair fall ', 'Thinning'],
        heroDescription: 'Uses your own plasma.',
      },
    ]);
    const cat = await getExploreCatalogue();
    expect(cat?.treatments).toHaveLength(1);
    const tr = cat!.treatments[0];
    expect(tr.category).toBe('hair');
    expect(tr.slugByCity).toEqual({ chennai: 'prp-hair', kochi: 'prp-hair-kochi' });
    expect(tr.concerns).toEqual(['Hair fall', 'Thinning']);
    expect(tr.summary).toBe('Uses your own plasma.');
  });

  it('skips services whose category no longer exists, or with no city', async () => {
    lean.mockResolvedValue([
      { _id: 'b', name: 'Old', category: 'Laser', urlSlug: 'old', location: 'all' },
      { _id: 'c', name: 'Nowhere', category: 'Skin', urlSlug: 'x', targetLocations: [] , location: '' },
    ]);
    expect((await getExploreCatalogue())?.treatments).toEqual([]);
  });

  it('expands location "all" to every city', async () => {
    lean.mockResolvedValue([{ _id: 'd', name: 'Hydra facial', category: 'Skin', urlSlug: 'hydra', location: 'all' }]);
    const tr = (await getExploreCatalogue())!.treatments[0];
    expect(Object.keys(tr.slugByCity).sort()).toEqual(['bangalore', 'chennai', 'coimbatore', 'kochi']);
  });

  it('returns null (not a cached empty list) when the database is unreachable', async () => {
    connectDB.mockRejectedValue(new Error('down'));
    expect(await getExploreCatalogue()).toBeNull();
  });
});

describe('devSampleCatalogue', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('is never available in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(devSampleCatalogue()).toBeNull();
  });
  it('is marked as sample data in dev', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(devSampleCatalogue()?.sample).toBe(true);
  });
});
