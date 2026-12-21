// @vitest-environment node
// Quiz lead route: hair fall check leads are sent to the site's Meta
// dataset once per person; other quiz leads are not sent.
// The database and every outside service are replaced with fakes.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const afterTasks: Array<() => unknown> = [];
vi.mock('next/server', async (orig) => ({ ...(await orig<any>()), after: (fn: () => unknown) => { afterTasks.push(fn); } }));

const sendMetaLead = vi.fn(async () => ({ sent: true, eventsReceived: 1 }));
vi.mock('@/app/lib/metaCapi', () => ({ sendMetaLead: (...a: unknown[]) => (sendMetaLead as any)(...a) }));
let pixelId = '1175793655431469';
vi.mock('@/app/lib/analyticsConfig', () => ({ getAnalyticsConfig: async () => ({ metaPixelId: pixelId }) }));
vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => {} }));
vi.mock('@/app/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ allowed: true }),
  getClientIp: () => '1.2.3.4',
  tooManyRequestsResponse: () => new Response(null, { status: 429 }),
}));
vi.mock('@/app/lib/clinicNotify', () => ({ getClinicNotifyNumber: async () => '' }));
vi.mock('@/app/lib/whatsapp', () => ({ sendWhatsAppText: async () => ({ success: true }) }));

let recentHairLeads = 0;
const countDocuments = vi.fn(async () => recentHairLeads);
vi.mock('@/app/models/Lead', () => ({
  Lead: {
    create: async (fields: any) => ({ _id: 'lead123', ...fields }),
    countDocuments: (q: any) => (countDocuments as any)(q),
  },
}));

import { NextRequest } from 'next/server';
import { POST } from '@/app/api/leads/route';

async function submit(extra: Record<string, unknown>) {
  const req = new NextRequest('https://dryouthclinics.com/api/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: '_fbp=fb.1.1.111' },
    body: JSON.stringify({ name: 'Priya', phone: '9876543210', preferredClinic: 'kochi', ...extra }),
  });
  const res = await POST(req);
  for (const t of afterTasks.splice(0)) await t();
  return res.json();
}

const HAIR = { campaign: 'hair-fall-check-kochi', channel: 'hair-fall-check' };

describe('hair fall check lead → Meta', () => {
  beforeEach(() => {
    sendMetaLead.mockClear(); countDocuments.mockClear();
    recentHairLeads = 0; pixelId = '1175793655431469'; afterTasks.length = 0;
  });

  it('sends a new hair fall lead to the site pixel, with the lead ID as event ID', async () => {
    const json = await submit(HAIR);
    expect(json.success).toBe(true);
    expect(sendMetaLead).toHaveBeenCalledTimes(1);
    const [pixel, input] = sendMetaLead.mock.calls[0] as any;
    expect(pixel).toBe('1175793655431469');
    expect(input.bookingId).toBe('lead123');
    expect(input.bookingId).toBe(json.leadId);
    expect(input.fbp).toBe('fb.1.1.111');
    expect(input.city).toBe('kochi');
    // No query string: it would name the concern, and Meta restricts health data.
    expect(input.eventSourceUrl).toMatch(/\/skin-quiz$/);
  });

  it('does not send other quiz leads', async () => {
    await submit({ campaign: 'summer', channel: 'website' });
    expect(sendMetaLead).not.toHaveBeenCalled();
  });

  it('does not send the same phone again within 24 hours', async () => {
    recentHairLeads = 1;
    const json = await submit(HAIR);
    expect(json.success).toBe(true);
    expect(sendMetaLead).not.toHaveBeenCalled();
    const q = countDocuments.mock.calls[0][0] as any;
    expect(q.channel).toBe('hair-fall-check');
    expect(q._id).toEqual({ $ne: 'lead123' });
  });

  it('sends nothing when no site Meta Pixel ID is set', async () => {
    pixelId = '';
    const json = await submit(HAIR);
    expect(json.success).toBe(true);
    expect(sendMetaLead).not.toHaveBeenCalled();
  });

  it('a Meta failure never fails the lead', async () => {
    sendMetaLead.mockRejectedValueOnce(new Error('boom') as never);
    const json = await submit(HAIR);
    expect(json.success).toBe(true);
  });
});
