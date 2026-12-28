import { describe, it, expect } from 'vitest';
import { nextPreviousSlugs, findRenamedService, foldCityOverrides, getEffectiveSlug } from '@/app/lib/serviceSeo';

const shared = {
  location: 'all',
  targetLocations: ['chennai', 'bangalore', 'coimbatore', 'kochi'],
  urlSlug: 'botox-for-face',
  metaTitle: 'Anti-Wrinkle Treatment | DR Youth Clinic',
  metaDescription: '',
  status: 'active',
  locationSeo: ['chennai', 'bangalore', 'coimbatore', 'kochi'].map((c) => ({
    location: c,
    urlSlug: 'botox',
    metaTitle: `Botox In ${c}`,
    metaDescription: `Botox treatment in ${c}`,
    isCustomized: true,
  })),
};

describe('service slug rename', () => {
  it('keeps the old live slug when the slug changes', () => {
    const existing = { location: 'kochi', targetLocations: ['kochi'], urlSlug: 'botox', metaTitle: '', metaDescription: '', status: 'active' };
    expect(nextPreviousSlugs(existing, { ...existing, urlSlug: 'anti-wrinkle-treatment' })).toEqual(['botox']);
  });

  it('drops an old slug when the page takes it back', () => {
    const existing = { location: 'kochi', targetLocations: ['kochi'], urlSlug: 'new', previousSlugs: ['old'], metaTitle: '', metaDescription: '', status: 'active' };
    expect(nextPreviousSlugs(existing, { ...existing, urlSlug: 'old' })).toEqual(['new']);
  });

  it('does not record the slug of a page that was never live', () => {
    const existing = { location: 'kochi', targetLocations: ['kochi'], urlSlug: 'draft-name', metaTitle: '', metaDescription: '', status: 'draft' };
    expect(nextPreviousSlugs(existing, { ...existing, urlSlug: 'final-name' })).toEqual([]);
  });

  it('finds a renamed page only at a branch that offers it', () => {
    const svc = { location: 'kochi', targetLocations: ['kochi'], urlSlug: 'new', previousSlugs: ['old'], metaTitle: '', metaDescription: '' };
    expect(findRenamedService([svc], 'kochi', 'old')).toBe(svc);
    expect(findRenamedService([svc], 'chennai', 'old')).toBeUndefined();
    expect(findRenamedService([svc], 'kochi', 'other')).toBeUndefined();
  });
});

describe('foldCityOverrides', () => {
  it('keeps the live address and drops the per-city title, description and slug', () => {
    const folded = foldCityOverrides(shared);
    expect(folded.urlSlug).toBe('botox');
    expect(folded.metaTitle).toBe('Anti-Wrinkle Treatment | DR Youth Clinic');
    // A description naming one city is not reused at every branch.
    expect(folded.metaDescription).toBe('');
    expect(folded.locationSeo).toEqual([]);
    for (const c of shared.targetLocations) expect(getEffectiveSlug(folded, c)).toBe('botox');
  });

  it('keeps each branch local intro and FAQs', () => {
    const svc = { ...shared, locationSeo: [{ ...shared.locationSeo[3], localIntro: 'Kochi text', localFaq: [{ question: 'q', answer: 'a' }] }] };
    expect(foldCityOverrides(svc).locationSeo).toEqual([
      { location: 'kochi', isCustomized: true, localIntro: 'Kochi text', localFaq: [{ question: 'q', answer: 'a' }] },
    ]);
  });

  it('after folding and renaming, the old address redirects at every branch', () => {
    const folded = foldCityOverrides(shared);
    expect(nextPreviousSlugs(shared, { ...folded, urlSlug: 'anti-wrinkle-treatment' })).toEqual(['botox']);
  });
});
