import { it, expect } from 'vitest';
import { categorySlug, looksLikePlasticSurgery, CATEGORY_MAP } from '@/app/lib/serviceCategories';
import { DEFAULT_CATEGORIES } from '@/app/models/Category';

it('category URLs match the category records', () => {
  for (const c of DEFAULT_CATEGORIES) {
    expect(categorySlug(c.dbKey)).toBe(c.slug);
    expect(CATEGORY_MAP[c.slug]).toBe(c.dbKey);
  }
});
it.each(['Blepharoplasty for the periorbital region', 'Breast augmentation', 'Breast Augmentation Silicone surgery', 'Breast Reduction',
  'Butt reduction and augmentation', 'full body liposuction', 'Liposuction and Tummy Tuck', 'Earlobe Correction', 'Lipoma removal'])('%s is surgical', (n) => expect(looksLikePlasticSurgery(n)).toBe(true));
it.each(['Breast Enlargement', 'Butt Correction', 'Lip Correction', 'Under Eye Bag Reduction', 'Breast HIFU', 'Leg Hair Reduction', 'Hair PRP'])('%s is not', (n) => expect(looksLikePlasticSurgery(n)).toBe(false));
