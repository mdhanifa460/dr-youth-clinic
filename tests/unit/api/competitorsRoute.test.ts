// @vitest-environment node
// Competitor Intel API: who may read and write, using the real role table.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canAccess, type AdminRole } from '@/app/lib/permissions';

let user: { role: AdminRole; permissionOverrides?: any } | null = null;
const requirePermission = vi.fn(async (module: any, level: any) => {
  if (!user) return new Response(null, { status: 401 });
  return canAccess(user.role, module, level, user.permissionOverrides) ? null : new Response(null, { status: 403 });
});
vi.mock('@/app/lib/adminAuth', () => ({
  requirePermission: (m: any, l: any) => requirePermission(m, l),
  getAdminUser: async () => user,
}));
vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => {} }));

const query = (rows: any) => { const q: any = { select: () => q, sort: () => q, lean: async () => rows }; return q; };
const create = vi.fn(async (doc: any) => ({ _id: 'new', ...doc }));
const findByIdAndUpdate = vi.fn(async (_id: string, _update: any): Promise<any> => ({}));
const findOneAndUpdate = vi.fn(async (_filter: any, _update: any): Promise<any> => ({}));
const exists = vi.fn(async (): Promise<any> => ({ _id: 'a' }));
vi.mock('@/app/models/Competitor', () => ({
  Competitor: { find: () => query([]), create: (d: any) => create(d), findByIdAndUpdate: (i: string, u: any) => findByIdAndUpdate(i, u), findOneAndUpdate: (f: any, u: any) => findOneAndUpdate(f, u), exists: () => exists() },
}));
vi.mock('@/app/models/GoogleReviewSyncState', () => ({ GoogleReviewSyncState: { findOne: () => query(null) } }));
vi.mock('@/app/models/Service', () => ({ Service: { find: () => query([]) } }));

import { GET, POST } from '@/app/api/admin/competitors/route';
import { PATCH, PUT } from '@/app/api/admin/competitors/[id]/route';

const ID = '64b000000000000000000001';
const req = (body: unknown) => new Request('https://x.test', { method: 'POST', body: JSON.stringify(body) }) as any;
const props = (id = ID) => ({ params: Promise.resolve({ id }) });
const valid = { name: 'Test Clinic A', branch: 'chennai' };

describe('competitors API', () => {
  beforeEach(() => { user = { role: 'marketing_manager' }; vi.clearAllMocks(); });

  it('refuses reads and writes without access, before touching the database', async () => {
    for (const [who, status] of [[null, 401], [{ role: 'receptionist' }, 403]] as const) {
      user = who as any;
      const all = await Promise.all([GET(), POST(req(valid)), PUT(req(valid), props()), PATCH(req({ active: false }), props())]);
      expect(all.map((r) => r.status)).toEqual([status, status, status, status]);
    }
    expect(create).not.toHaveBeenCalled();
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('lets a view-only user read but not write', async () => {
    user = { role: 'receptionist', permissionOverrides: { intelligence: 'view' } };
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).canEdit).toBe(false);
    expect((await POST(req(valid))).status).toBe(403);
    expect((await PUT(req(valid), props())).status).toBe(403);
    expect((await PATCH(req({ active: false }), props())).status).toBe(403);
  });

  it('reports our missing figures as null', async () => {
    const json = await (await GET()).json();
    expect(json.canEdit).toBe(true);
    expect(json.ours).toHaveLength(4);
    expect(json.ours[0]).toEqual({ branch: 'chennai', googleRating: null, reviewCount: null, prices: [] });
  });

  it('saves valid input only', async () => {
    expect((await POST(req(valid))).status).toBe(201);
    expect((await POST(req({ ...valid, website: 'javascript:alert(1)' }))).status).toBe(400);
    expect((await PUT(req({ ...valid, branch: 'x' }), props())).status).toBe(400);
    expect(create).toHaveBeenCalledTimes(1);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('saves an edit only on top of the version it started from', async () => {
    expect((await PUT(req({ ...valid, __v: 3 }), props())).status).toBe(200);
    expect(findOneAndUpdate).toHaveBeenCalledWith({ _id: ID, __v: 3 }, { $set: expect.objectContaining(valid), $inc: { __v: 1 } });
    findOneAndUpdate.mockResolvedValueOnce(null);
    const stale = await PUT(req({ ...valid, __v: 3 }), props());
    expect(stale.status).toBe(409);
    expect((await stale.json()).message).toMatch(/not saved/);
  });

  it('refuses an edit without a usable version', async () => {
    for (const __v of [undefined, null, '3', { $gte: 0 }]) expect((await PUT(req({ ...valid, __v }), props())).status).toBe(409);
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('archives and restores by changing active only', async () => {
    expect((await PATCH(req({ active: false, name: 'x' }), props())).status).toBe(200);
    expect(findByIdAndUpdate).toHaveBeenCalledWith(ID, { $set: { active: false } });
    expect((await PATCH(req({ active: 'no' }), props())).status).toBe(400);
  });

  it('answers 404 for an unknown or malformed id', async () => {
    findByIdAndUpdate.mockResolvedValueOnce(null);
    expect((await PATCH(req({ active: false }), props())).status).toBe(404);
    exists.mockResolvedValueOnce(null);
    expect((await PUT(req(valid), props())).status).toBe(404);
    expect((await PUT(req(valid), props('nope'))).status).toBe(404);
  });
});
