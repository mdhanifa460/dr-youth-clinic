import { describe, it, expect } from 'vitest';
import { keepOldSlug } from '@/app/lib/previousSlugs';

describe('keepOldSlug', () => {
  it('keeps the old slug when the page is renamed', () => {
    expect(keepOldSlug({ slug: 'botox' }, 'anti-wrinkle-treatment')).toEqual(['botox']);
  });
  it('drops a slug the page takes back', () => {
    expect(keepOldSlug({ slug: 'new', previousSlugs: ['old'] }, 'old')).toEqual(['new']);
  });
  it('changes nothing when the slug stays the same', () => {
    expect(keepOldSlug({ slug: 'same', previousSlugs: ['older'] }, 'same')).toEqual(['older']);
  });
  it('handles a missing page', () => {
    expect(keepOldSlug(null, 'x')).toBeUndefined();
  });
});
