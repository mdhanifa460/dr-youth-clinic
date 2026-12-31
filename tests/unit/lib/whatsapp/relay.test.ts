import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const bookings: any[] = [];
const refs = [{ code: 'VB35H7', attributionId: 'v1', source: 'google', medium: 'cpc', campaign: 'hair_chennai', clickId: 'gc1', clickIdType: 'gclid' }];

vi.mock('@/app/models/WaRef', () => ({
  WaRef: { findOne: (q: any) => ({ lean: async () => refs.find((r) => r.code === q.code) || null }) },
}));
vi.mock('@/app/models/Booking', async () => ({ default: (await import('./bookingStore')).bookingStore(bookings) }));
vi.mock('@/app/lib/mongodb', () => ({ connectDB: async () => ({}) }));
vi.mock('@/app/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ allowed: true, resetAt: 0 }),
  tooManyRequestsResponse: () => new Response('', { status: 429 }),
}));
vi.mock('@/app/lib/leadSourceMapping/resolveBranch', () => ({ resolveBranchForLead: async () => ({ branch: null }) }));
vi.mock('@/app/lib/leadQualification/persist', () => ({ qualifyAndPersist: async () => {} }));
vi.mock('@/app/lib/leadSource/webhookProcessing', () => ({
  buildDedupQuery: (channel: string, account: string, id: string) => ({ externalCrmId: id, conversionChannel: channel, sourceAccount: account }),
}));

const { POST } = await import('@/app/api/webhooks/whatsapp-relay/route');
const { parseRelayPayload } = await import('@/app/lib/whatsapp/relayPayload');

function call(body: unknown, secret = 'test-secret') {
  return POST(new Request('http://x/api/webhooks/whatsapp-relay', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-relay-secret': secret },
    body: JSON.stringify(body),
  }) as any);
}

beforeEach(() => { bookings.length = 0; process.env.WHATSAPP_RELAY_SECRET = 'test-secret'; });
afterEach(() => { delete process.env.WHATSAPP_RELAY_SECRET; });

describe('WhatsApp relay (Make.com → admin leads)', () => {
  it('rejects a missing or wrong secret and creates nothing', async () => {
    expect((await call({ from: '919000000000', messageId: 'w1' }, 'nope')).status).toBe(401);
    delete process.env.WHATSAPP_RELAY_SECRET;
    expect((await call({ from: '919000000000', messageId: 'w1' }, '')).status).toBe(401);
    expect(bookings).toHaveLength(0);
  });

  it('flat fields with a Ref code create an attributed lead in the given branch', async () => {
    const res = await call({ from: '917010205590', name: 'Bala vignesh', text: "Hi, I'd like to book a consultation\n\nRef: VB35H7", messageId: 'wamid.A', phoneNumberId: 'PN1', location: 'Chennai' });
    const json = await res.json();
    expect(json.processed).toBe(1);
    expect(bookings[0]).toMatchObject({
      name: 'Bala vignesh', location: 'chennai', branchUnresolved: false,
      source: 'google', utmCampaign: 'hair_chennai', clickId: 'gc1', conversionChannel: 'whatsapp',
      notes: `Inbound WhatsApp message: "Hi, I'd like to book a consultation"`,
    });
  });

  it('a message without a Ref is still saved, as plain WhatsApp', async () => {
    await call({ from: '919080463465', name: 'ABINAYA M', text: 'Hello', messageId: 'wamid.B', location: 'chennai' });
    expect(bookings[0]).toMatchObject({ source: 'whatsapp', name: 'ABINAYA M', location: 'chennai' });
  });

  it('the same message sent twice (Make retry) is saved once', async () => {
    const body = { from: '919944482027', text: 'Hi', messageId: 'wamid.C', location: 'chennai' };
    await call(body);
    await call(body);
    expect(bookings).toHaveLength(1);
    expect(bookings[0].notes).toBe('Inbound WhatsApp message: "Hi"');
  });

  it('one patient writing to two branches is two leads, even without a phoneNumberId', async () => {
    await call({ from: '919944482027', text: 'Hi', messageId: 'w1', location: 'chennai' });
    await call({ from: '919944482027', text: 'Hi', messageId: 'w2', location: 'kochi' });
    expect(bookings.map((b) => b.location)).toEqual(['chennai', 'kochi']);
  });

  it('an unknown location is ignored and the lead is flagged for branch assignment', async () => {
    await call({ from: '918939707046', text: 'Hi', messageId: 'wamid.D', location: 'mars' });
    expect(bookings[0]).toMatchObject({ location: '', branchUnresolved: true });
  });
});

describe('parseRelayPayload', () => {
  const value = {
    metadata: { phone_number_id: 'PN9' },
    contacts: [{ wa_id: '919000000001', profile: { name: 'Raji' } }],
    messages: [{ from: '919000000001', id: 'wamid.Z', type: 'text', text: { body: 'Hi' } }],
  };
  it('accepts a Meta change value object', () => {
    expect(parseRelayPayload(value)).toEqual([{ phoneNumberId: 'PN9', from: '919000000001', messageId: 'wamid.Z', text: 'Hi', contactName: 'Raji' }]);
  });
  it('accepts the full Meta webhook body', () => {
    expect(parseRelayPayload({ entry: [{ changes: [{ field: 'messages', value }] }] })).toHaveLength(1);
  });
  it('strips + and spaces from a flat phone number', () => {
    expect(parseRelayPayload({ from: '+91 70102 05590', messageId: 'x' })[0].from).toBe('917010205590');
  });
  it('returns nothing without sender or message id', () => {
    expect(parseRelayPayload({ text: 'Hi' })).toEqual([]);
  });
});
