// @vitest-environment node
// Landing-page lead route: Meta is told about each person's lead once.
// The database and every outside service are replaced with fakes.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const afterTasks: Array<() => unknown> = [];
vi.mock('next/server', async (orig) => ({ ...(await orig<any>()), after: (fn: () => unknown) => { afterTasks.push(fn); } }));

const sendMetaLead = vi.fn(async () => ({ sent: true, eventsReceived: 1 }));
vi.mock('@/app/lib/metaCapi', () => ({ sendMetaLead: (...a: unknown[]) => (sendMetaLead as any)(...a) }));
vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => {} }));
vi.mock('@/app/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ allowed: true }),
  getClientIp: () => '1.2.3.4',
  tooManyRequestsResponse: () => new Response(null, { status: 429 }),
}));
vi.mock('@/app/lib/clinicNotify', () => ({ getClinicNotifyNumber: async () => '' }));
vi.mock('@/app/lib/whatsapp', () => ({ sendWhatsAppText: async () => {} }));
vi.mock('@/app/lib/crm/pushBooking', () => ({ pushBookingToCrm: async () => {} }));
vi.mock('@/app/lib/leadQualification/persist', () => ({ qualifyAndPersist: async () => {} }));
vi.mock('@/app/lib/ipIntelligence', () => ({ checkIpRisk: async () => ({ checked: false }) }));

const lp = { _id: 'lp1', slug: 'chennai-skin-treatment', title: 'Chennai Skin', status: 'published', tracking: { metaPixelId: '1175793655431469' }, sections: [] };
vi.mock('@/app/models/LandingPage', () => ({
  LandingPage: { findOne: () => ({ lean: async () => lp }), findByIdAndUpdate: async () => ({}) },
}));

// countDocuments is called twice: all bookings for the phone, then the
// 24h landing-page repeat check. `recentLpLeads` drives the second.
let recentLpLeads = 0;
const countDocuments = vi.fn(async (q: any) => ('lpSlug' in q ? recentLpLeads : 0));
vi.mock('@/app/models/Booking', () => ({
  default: {
    countDocuments: (q: any) => countDocuments(q),
    findOne: (q: any) => (q.isPartial ? null : { lean: async () => null }),
    updateOne: () => ({ catch: () => {} }),
  },
}));
vi.mock('@/app/lib/bookingIdempotency', async (orig) => ({
  ...(await orig<any>()),
  createBookingIdempotent: async (_m: unknown, _k: unknown, fields: any) => ({ status: 'created', booking: { ...fields } }),
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/lp/[slug]/lead/route';

async function submit() {
  const req = new NextRequest('https://dryouthclinics.com/api/lp/chennai-skin-treatment/lead', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: '_fbp=fb.1.1.111' },
    body: JSON.stringify({ name: 'Priya', phone: '9876543210', fields: {} }),
  });
  const res = await POST(req, { params: Promise.resolve({ slug: 'chennai-skin-treatment' }) });
  for (const t of afterTasks.splice(0)) await t();
  return res.json();
}

describe('landing-page lead → Meta, once per person', () => {
  beforeEach(() => { sendMetaLead.mockClear(); recentLpLeads = 0; afterTasks.length = 0; });

  it('a first lead is sent to Meta from the server with the booking ID as event ID', async () => {
    const json = await submit();
    expect(json.success).toBe(true);
    expect(json.repeatLead).toBe(false);
    expect(sendMetaLead).toHaveBeenCalledTimes(1);
    const [pixel, input] = sendMetaLead.mock.calls[0] as any;
    expect(pixel).toBe('1175793655431469');
    expect(input.bookingId).toBe(json.bookingId);
    expect(input.fbp).toBe('fb.1.1.111');
  });

  it('the same phone again within 24h: booking saved, Meta not told again', async () => {
    recentLpLeads = 1;
    const json = await submit();
    expect(json.success).toBe(true);
    expect(json.bookingId).toBeTruthy();
    expect(json.repeatLead).toBe(true);
    expect(sendMetaLead).not.toHaveBeenCalled();
  });

  it('the repeat check ignores abandoned partial records and looks back 24h', async () => {
    await submit();
    const q = countDocuments.mock.calls.map((c) => c[0]).find((x: any) => 'lpSlug' in x) as any;
    expect(q.isPartial).toEqual({ $ne: true });
    const ageMs = Date.now() - q.createdAt.$gte.getTime();
    expect(ageMs).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000 - 1000);
    expect(ageMs).toBeLessThan(24 * 60 * 60 * 1000 + 5000);
  });
});
