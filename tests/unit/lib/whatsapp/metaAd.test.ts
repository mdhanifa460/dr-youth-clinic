import { describe, it, expect, vi, beforeEach } from 'vitest';

const bookings: any[] = [];
const refs = [{ code: 'VB35H7', source: 'google', medium: 'cpc', campaign: 'hair_chennai', clickId: 'gc1', clickIdType: 'gclid' }];
vi.mock('@/app/models/Booking', async () => ({ default: (await import('./bookingStore')).bookingStore(bookings) }));
vi.mock('@/app/models/WaRef', () => ({
  WaRef: { findOne: (q: any) => ({ lean: async () => refs.find((r) => r.code === q.code) || null }) },
}));
vi.mock('@/app/lib/leadSourceMapping/resolveBranch', () => ({ resolveBranchForLead: async () => ({ branch: 'kochi' }) }));
vi.mock('@/app/lib/leadQualification/persist', () => ({ qualifyAndPersist: async () => {} }));
const { extractInboundMessages, processInboundWhatsAppMessage } = await import('@/app/lib/whatsapp/inboundProcessing');
const { parseRelayPayload } = await import('@/app/lib/whatsapp/relayPayload');
const { buildChannelReport, classifyChannel } = await import('@/app/lib/attribution/marketingChannel');

const AD = {
  source_url: 'https://fb.me/abc', source_type: 'ad', source_id: '120210000000000001',
  headline: 'Hair treatment in Kochi', body: 'Chat with us', ctwa_clid: 'ARAkLkA8rm',
};
const value = (referral: any, text: string, id: string) => ({
  metadata: { phone_number_id: 'PN1' },
  messages: [{ from: '919876543210', id, type: 'text', text: { body: text }, ...(referral ? { referral } : {}) }],
});
const send = (referral: any, text = 'Hi', id = 'w1') =>
  processInboundWhatsAppMessage(
    extractInboundMessages({ entry: [{ changes: [{ field: 'messages', value: value(referral, text, id) }] }] })[0]);

beforeEach(() => { bookings.length = 0; });

describe('a WhatsApp chat opened from a Meta ad', () => {
  it('saves the ad ID, headline and click ID, and counts as Meta Ads', async () => {
    expect(await send(AD)).toMatchObject({ processed: true, attributed: true });
    expect(bookings[0]).toMatchObject({
      source: 'meta', utmMedium: 'cpc', utmContent: 'Hair treatment in Kochi', clickId: 'ARAkLkA8rm', clickIdType: 'ctwa_clid',
      providerMeta: { adId: '120210000000000001' }, conversionChannel: 'whatsapp', location: 'kochi',
    });
    expect(classifyChannel(bookings[0])).toBe('meta_ads');
    expect(buildChannelReport(bookings, [], new Date(0)).campaigns[0].name)
      .toBe('WhatsApp ad: Hair treatment in Kochi (120210000000000001)');
  });

  it('an ad in WhatsApp Status has no click ID but is still a Meta ad', async () => {
    await send({ ...AD, ctwa_clid: undefined });
    expect(bookings[0]).toMatchObject({ clickId: '', clickIdType: '' });
    expect(classifyChannel(bookings[0])).toBe('meta_ads');
  });

  it('an unpaid post is not counted as an ad; a boosted post is', async () => {
    await send({ ...AD, source_type: 'post', ctwa_clid: undefined });
    expect(bookings[0]).toMatchObject({ source: 'meta', utmMedium: 'social', providerMeta: { adId: '' } });
    expect(classifyChannel(bookings[0])).toBe('whatsapp');
    bookings.length = 0;
    await send({ ...AD, source_type: 'post' });
    expect(classifyChannel(bookings[0])).toBe('meta_ads');
  });

  it('only a link, or an empty referral, never breaks the lead', async () => {
    await send({ source_url: 'https://fb.me/abc' });
    expect(bookings[0]).toMatchObject({ source: 'meta', utmMedium: 'cpc' });
    bookings.length = 0;
    await send({});
    expect(bookings[0]).toMatchObject({ source: 'whatsapp' });
  });

  it('fills in a plain WhatsApp lead, keeping what staff changed', async () => {
    await send(null);
    Object.assign(bookings[0], { status: 'confirmed', notes: 'Called' });
    await send(AD, 'Price?', 'w2');
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({
      status: 'confirmed', source: 'meta', providerMeta: { adId: AD.source_id },
      notes: 'Called\nInbound WhatsApp message: "Price?"',
    });
  });

  it('a lead that already has a campaign keeps it, and the ad is noted', async () => {
    await send(null, 'Book me\n\nRef: VB35H7');
    await send(AD, 'Price?', 'w2');
    expect(bookings[0]).toMatchObject({ source: 'google', utmCampaign: 'hair_chennai', clickId: 'gc1' });
    expect(bookings[0].providerMeta).toBeUndefined();
    expect(bookings[0].notes).toContain('Came back from a Meta ad: "Hair treatment in Kochi" (ad ID 120210000000000001)');
  });

  it('the Make relay passes the same details, in any of its shapes', () => {
    const want = { paid: true, adId: AD.source_id, headline: AD.headline, clickId: AD.ctwa_clid };
    const flat = { from: '919876543210', messageId: 'w1', text: 'Hi' };
    expect(parseRelayPayload(value(AD, 'Hi', 'w1'))[0].referral).toEqual(want);
    expect(parseRelayPayload({ ...flat, referral: AD })[0].referral).toEqual(want);
    expect(parseRelayPayload({ ...flat, adId: AD.source_id, adHeadline: AD.headline, adClickId: AD.ctwa_clid })[0].referral).toEqual(want);
    expect(parseRelayPayload(flat)[0].referral).toBeUndefined();
  });
});
