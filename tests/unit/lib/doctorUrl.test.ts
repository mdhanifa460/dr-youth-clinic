import { describe, it, expect } from 'vitest';
import { toDoctorSlug, doctorPath, findDoctorBySlug, nextDoctorSlugs, uniqueDoctorSlug } from '@/app/lib/doctorUrl';

describe('doctor URLs', () => {
  it.each([
    ['Dr. Murali. K', 'dr-murali-k'],
    ['Dr. TEJASHWINI GR', 'dr-tejashwini-gr'],
    ['Dr. Moideen Beevee. T', 'dr-moideen-beevee-t'],
    ['', ''],
  ])('%s -> %s', (n, s) => expect(toDoctorSlug(n)).toBe(s));
  it('uses the stored slug, then the name, then the id', () => {
    expect(doctorPath({ _id: '1', name: 'Dr. A', slug: 'dr-x' })).toBe('/doctors/dr-x');
    expect(doctorPath({ _id: '1', name: 'Dr. A' })).toBe('/doctors/dr-a');
    expect(doctorPath({ _id: '1', name: '' })).toBe('/doctors/1');
  });
  it('finds by current slug before a retired one', () => {
    const list = [{ name: 'Dr. B', slug: 'dr-b', previousSlugs: ['dr-a'] }, { name: 'Dr. A' }];
    expect(findDoctorBySlug(list, 'dr-a')?.name).toBe('Dr. A');
    expect(findDoctorBySlug([list[0]], 'dr-a')?.name).toBe('Dr. B');
    expect(findDoctorBySlug(list, 'nobody')).toBeUndefined();
  });
  it('numbers a duplicate name', () => {
    expect(uniqueDoctorSlug('dr-a', [{ name: 'Dr. A' }, { name: 'x', slug: 'dr-a-2' }])).toBe('dr-a-3');
  });
  it('keeps the URL when only the name changes, and retires it when the slug changes', () => {
    expect(nextDoctorSlugs({ name: 'Dr. A' }, '', [])).toEqual({ slug: 'dr-a', previousSlugs: [] });
    expect(nextDoctorSlugs({ name: 'Dr. A', slug: 'dr-a' }, 'dr-new', [])).toEqual({ slug: 'dr-new', previousSlugs: ['dr-a'] });
    expect(nextDoctorSlugs({ name: 'x', slug: 'dr-new', previousSlugs: ['dr-a'] }, 'dr-a', [])).toEqual({ slug: 'dr-a', previousSlugs: ['dr-new'] });
  });
  it('refuses a URL another doctor uses', () => {
    expect(nextDoctorSlugs({ name: 'Dr. A' }, 'dr-b', [{ name: 'Dr. B' }])).toHaveProperty('error');
  });
});
