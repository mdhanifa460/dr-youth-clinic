import { describe, it, expect, vi, beforeEach } from 'vitest';

// End-to-end check of the short-code attribution loop, with only the
// database replaced by an in-memory store:
// website cookies → POST /api/wa-ref → "Ref: CODE" in the WhatsApp text →
// inbound webhook → Booking saved with the right source/campaign/click id.

const store: any[] = [];
const bookings: any[] = [];
let cookieJar: Record<string, string> = {};

function matches(doc: any, q: any) {
  return Object.entries(q).every(([k, v]) => doc[k] === v);
}
const lean = (v: any) => ({ select: () => ({ lean: async () => v }), lean: async () => v });

vi.mock('@/app/models/WaRef', () => ({
  WaRef: {
    findOne: (q: any) => lean(store.find((d) => matches(d, q)) || null),
    create: async (doc: any) => {
      if (store.some((d) => d.code === doc.code)) throw Object.assign(new Error('dup'), { code: 11000 });
      store.push(doc);
      return doc;
    },
  },
}));
vi.mock('@/app/models/Booking', () => ({
  default: {
    findOne: async () => null,
    create: async (doc: any) => { bookings.push(doc); return { _id: `b${bookings.length}` }; },
    findByIdAndUpdate: async () => null,
  },
}));
vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => ({}) }));
vi.mock('@/app/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ allowed: true, resetAt: 0 }),
  getClientIp: () => '1.1.1.1',
  tooManyRequestsResponse: () => new Response('', { status: 429 }),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (n in cookieJar ? { value: cookieJar[n] } : undefined) }),
}));
vi.mock('@/app/lib/leadSourceMapping/resolveBranch', () => ({
  resolveBranchForLead: async () => ({ branch: 'chennai' }),
}));
vi.mock('@/app/lib/leadQualification/persist', () => ({ qualifyAndPersist: async () => {} }));

const { POST } = await import('@/app/api/wa-ref/route');
const { processInboundWhatsAppMessage } = await import('@/app/lib/whatsapp/inboundProcessing');
const { appendWaRef, encodeAttributionToken } = await import('@/app/lib/whatsappAttribution');

async function getCode(): Promise<string> {
  const res = await POST(new Request('http://x/api/wa-ref', { method: 'POST' }) as any);
  return (await res.json()).code;
}

function inbound(text: string, id = 'wamid.1') {
  return processInboundWhatsAppMessage({ phoneNumberId: 'PN1', from: '919876543210', messageId: id, text, contactName: 'Asha' });
}

beforeEach(() => {
  store.length = 0;
  bookings.length = 0;
  cookieJar = {};
});

describe('WhatsApp short reference — full attribution loop', () => {
  it('a Google Ads visitor\'s WhatsApp lead keeps source, campaign and gclid', async () => {
    cookieJar = {
      visitor_id: '93db2ced-9658-43dd-938e-b936a08650e9',
      utm_last: JSON.stringify({ source: 'google', medium: 'cpc', campaign: 'hair_loss_chennai', clickId: 'Cj0KCQjw_long_gclid_value', clickIdType: 'gclid' }),
    };
    const code = await getCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);

    const text = appendWaRef("Hi, I'd like to book a free consultation", code);
    expect(text).toBe(`Hi, I'd like to book a free consultation\n\nRef: ${code}`);

    const result = await inbound(text);
    expect(result.attributed).toBe(true);
    expect(bookings[0]).toMatchObject({
      source: 'google',
      utmMedium: 'cpc',
      utmCampaign: 'hair_loss_chennai',
      clickId: 'Cj0KCQjw_long_gclid_value',
      clickIdType: 'gclid',
      attributionId: '93db2ced-9658-43dd-938e-b936a08650e9',
      conversionChannel: 'whatsapp',
      location: 'chennai',
      notes: `Inbound WhatsApp message: "Hi, I'd like to book a free consultation"`,
    });
  });

  it('falls back to first-touch fields that last touch did not set', async () => {
    cookieJar = {
      visitor_id: 'v2',
      utm_first: JSON.stringify({ source: 'facebook', medium: 'paid_social', campaign: 'acne_offer', clickId: 'fbclid123', clickIdType: 'fbclid' }),
      utm_last: JSON.stringify({ source: 'instagram' }),
    };
    await inbound(appendWaRef('Hi', await getCode()));
    expect(bookings[0]).toMatchObject({ source: 'instagram', utmMedium: 'paid_social', utmCampaign: 'acne_offer', clickId: 'fbclid123' });
  });

  it('the same visitor reuses one code across page views', async () => {
    cookieJar = { visitor_id: 'v3', utm_last: JSON.stringify({ source: 'google', campaign: 'x' }) };
    const a = await getCode();
    const b = await getCode();
    expect(a).toBe(b);
    expect(store).toHaveLength(1);
  });

  it('a visitor with no cookies gets no code, and the lead is still saved as plain WhatsApp', async () => {
    expect(await getCode()).toBe('');
    const result = await inbound('Hi, I want to book');
    expect(result.processed).toBe(true);
    expect(result.attributed).toBe(false);
    expect(bookings[0]).toMatchObject({ source: 'whatsapp', utmCampaign: '' });
  });

  it('an unknown or mistyped code does not guess a campaign', async () => {
    const result = await inbound('Hi\n\nRef: ZZZZZZ');
    expect(result.attributed).toBe(false);
    expect(bookings[0].source).toBe('whatsapp');
  });

  it('messages with the old long token still attribute correctly', async () => {
    const token = encodeAttributionToken({ a: 'v-old', s: 'google', m: 'cpc', c: 'old_campaign', ci: 'gclidOld', cit: 'gclid' });
    const result = await inbound(`Hi, I'd like to know more\n\n(ref: ${token})`);
    expect(result.attributed).toBe(true);
    expect(bookings[0]).toMatchObject({ source: 'google', utmCampaign: 'old_campaign', clickId: 'gclidOld', notes: `Inbound WhatsApp message: "Hi, I'd like to know more"` });
  });
});
