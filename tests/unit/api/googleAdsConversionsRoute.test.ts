// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => {} }));
vi.mock('@/app/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ allowed: true }),
  getClientIp: () => '1.2.3.4',
  tooManyRequestsResponse: () => new Response(null, { status: 429 }),
}));
let query: any = null;
vi.mock('@/app/models/Booking', () => ({
  default: {
    find: (q: any) => {
      query = q;
      return { select: () => ({ lean: async () => [
        { clickId: 'G1', clickIdType: 'gclid', status: 'confirmed', createdAt: new Date('2026-12-01T04:30:00Z') },
      ] }) };
    },
  },
}));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/google-ads/conversions/route';

const get = (auth?: string) =>
  GET(new NextRequest('https://dryouthclinics.com/api/google-ads/conversions', { headers: auth ? { authorization: auth } : {} }));
const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;

describe('GET /api/google-ads/conversions', () => {
  afterEach(() => { vi.unstubAllEnvs(); query = null; });

  it('is not served until a username and password are set', async () => {
    const res = await get(basic('a', 'b'));
    expect(res.status).toBe(404);
    expect(query).toBeNull();
  });

  it('asks for the password, and refuses a wrong one', async () => {
    vi.stubEnv('GOOGLE_ADS_UPLOAD_USER', 'gads');
    vi.stubEnv('GOOGLE_ADS_UPLOAD_PASSWORD', 's3cret');
    const none = await get();
    expect(none.status).toBe(401);
    expect(none.headers.get('www-authenticate')).toMatch(/^Basic/);
    expect((await get(basic('gads', 'nope'))).status).toBe(401);
    expect(query).toBeNull();
  });

  it('serves the CSV of confirmed Google ad bookings from the last 90 days', async () => {
    vi.stubEnv('GOOGLE_ADS_UPLOAD_USER', 'gads');
    vi.stubEnv('GOOGLE_ADS_UPLOAD_PASSWORD', 's3cret');
    const res = await get(basic('gads', 's3cret'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/csv/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.text();
    expect(body).toContain('G1,Booking confirmed,2026-12-01 10:00:00,,');
    expect(query.clickIdType).toBe('gclid');
    expect(query.status.$in).toEqual(['confirmed', 'arrived', 'completed']);
    const days = (Date.now() - query.createdAt.$gte.getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(90);
  });
});
