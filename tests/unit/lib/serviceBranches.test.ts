import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ original: null as any, saved: [] as any[], failOn: '', update: null as any, deleted: null as any, sections: [] as any[], inserted: [] as any[], others: [] as any[] }));

vi.mock('@/app/models/Service', () => {
  class Service {
    [k: string]: any;
    constructor(d: any) { Object.assign(this, d); this._id = `new-${d.location}`; }
    async save() { if (this.location === db.failOn) throw new Error('boom'); db.saved.push(this); }
    static findById() { return { lean: async () => db.original }; }
    static find() { return { select: () => ({ lean: async () => db.others }) }; }
    static async findByIdAndUpdate(_id: string, u: any) { db.update = u.$set; }
    static async deleteMany(q: any) { db.deleted = q._id.$in; }
  }
  return { Service };
});
vi.mock('@/app/models/Section', () => ({ Section: {
  find: () => ({ lean: async () => db.sections }),
  insertMany: async (r: any[]) => { db.inserted.push(...r); },
  deleteMany: async () => {},
} }));

import { branchRuleError, splitServiceByBranch, imagesOnlyUsedBy, nextFreeSlug } from '@/app/lib/serviceBranches';
import { flattenServiceToBranch, isCityPageIndexable, uniqueByName } from '@/app/lib/serviceSeo';

const intro = 'x'.repeat(130);
const shared = () => ({
  _id: 'orig', internalCode: 'SRV-001', name: 'Hair PRP', location: 'all', metaTitle: 'Hair PRP', metaDescription: 'd', urlSlug: 'hair-prp',
  locationSeo: [{ location: 'kochi', urlSlug: 'prp-kochi', metaTitle: 'PRP Kochi', localIntro: intro }],
});

beforeEach(() => { Object.assign(db, { original: shared(), saved: [], failOn: '', update: null, deleted: null, sections: [], inserted: [], others: [] }); });

describe('branchRuleError', () => {
  it('rejects "all" and several branches for a new service', () => {
    expect(branchRuleError({ location: 'all' })).toBeTruthy();
    expect(branchRuleError({ location: 'chennai', targetLocations: ['chennai', 'kochi'] })).toBeTruthy();
    expect(branchRuleError({ location: '' })).toBeTruthy();
  });
  it('accepts one branch', () => expect(branchRuleError({ location: 'kochi' })).toBeNull());
  it('lets an older shared service be edited but not widened', () => {
    const before = { location: 'chennai', targetLocations: ['chennai', 'kochi'] };
    expect(branchRuleError(before, before)).toBeNull();
    expect(branchRuleError({ location: 'all' }, before)).toBeTruthy();
    expect(branchRuleError({ location: 'all' }, { location: 'kochi' })).toBeTruthy();
  });
});

describe('splitServiceByBranch', () => {
  it('keeps the original for Chennai and every branch URL unchanged', async () => {
    expect(await splitServiceByBranch('orig')).toEqual({ kept: 'chennai', created: ['bangalore', 'coimbatore', 'kochi'] });
    expect(db.update).toMatchObject({ location: 'chennai', targetLocations: ['chennai'], urlSlug: 'hair-prp' });
    const bySlug = Object.fromEntries(db.saved.map((s) => [s.location, s.urlSlug]));
    expect(bySlug).toEqual({ bangalore: 'hair-prp', coimbatore: 'hair-prp', kochi: 'prp-kochi' });
    expect(db.saved.every((s) => s.copiedFrom === 'orig' && s.internalCode === undefined)).toBe(true);
  });
  it('indexes only the branches that were indexable before', async () => {
    await splitServiceByBranch('orig');
    const ok = db.saved.filter((s) => isCityPageIndexable(s, s.location)).map((s) => s.location);
    expect(ok).toEqual(['kochi']);
    expect(isCityPageIndexable(db.update, 'chennai')).toBe(true);
  });
  it('copies page sections to each new branch', async () => {
    db.sections = [{ _id: 's1', pageId: 'orig', sectionType: 'faq' }];
    await splitServiceByBranch('orig');
    expect(db.inserted.map((s) => s.pageId)).toEqual(['new-bangalore', 'new-coimbatore', 'new-kochi']);
    expect(db.inserted[0]._id).toBeUndefined();
  });
  it('undoes the copies and leaves the original alone when one fails', async () => {
    db.failOn = 'kochi';
    await expect(splitServiceByBranch('orig')).rejects.toThrow('boom');
    expect(db.deleted).toEqual(['new-bangalore', 'new-coimbatore']);
    expect(db.update).toBeNull();
  });
  it('does nothing to a one-branch service', async () => {
    db.original = { ...shared(), location: 'kochi' };
    expect(await splitServiceByBranch('orig')).toEqual({ kept: 'kochi', created: [] });
    expect(db.saved).toHaveLength(0);
  });
});

it('flattenServiceToBranch drops other branches and the stale overrides', () => {
  const f = flattenServiceToBranch(shared(), 'chennai');
  expect(f).toMatchObject({ metaTitle: 'Hair PRP', locationSeo: [] });
});
it('keeps images another branch still uses', async () => {
  db.others = [{ heroImage: { publicId: 'a' }, beforeAfterImages: [{ before: { publicId: 'b' } }] }];
  expect(await imagesOnlyUsedBy('x', ['a', 'b', 'c', ''])).toEqual(['c']);
});
it('nextFreeSlug and uniqueByName', () => {
  expect(nextFreeSlug('prp', new Set(['prp', 'prp-1']))).toBe('prp-2');
  expect(uniqueByName([{ name: 'A' }, { name: 'a ' }, { name: 'B' }], 2)).toHaveLength(2);
});
