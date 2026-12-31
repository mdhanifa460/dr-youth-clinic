import { describe, it, expect, vi, beforeEach } from 'vitest';

const bookings: any[] = [];
const refs = [{ code: 'VB35H7', attributionId: 'v1', source: 'google', medium: 'cpc', campaign: 'hair_chennai', clickId: 'gc1', clickIdType: 'gclid' }];
vi.mock('@/app/models/Booking', async () => ({ default: (await import('./bookingStore')).bookingStore(bookings) }));
vi.mock('@/app/models/WaRef', () => ({
  WaRef: { findOne: (q: any) => ({ lean: async () => refs.find((r) => r.code === q.code) || null }) },
}));
vi.mock('@/app/lib/leadSourceMapping/resolveBranch', () => ({ resolveBranchForLead: async () => ({ branch: 'chennai' }) }));
vi.mock('@/app/lib/leadQualification/persist', () => ({ qualifyAndPersist: async () => {} }));
const { processInboundWhatsAppMessage } = await import('@/app/lib/whatsapp/inboundProcessing');

const send = (text: string, messageId: string, over = {}) =>
  processInboundWhatsAppMessage({ phoneNumberId: 'PN1', from: '919876543210', messageId, text, ...over });
const note = (t: string) => `Inbound WhatsApp message: "${t}"`;

beforeEach(() => { bookings.length = 0; });

describe('one lead per WhatsApp chat', () => {
  it('a 10-message chat is one lead with every message in its notes', async () => {
    for (let i = 1; i <= 10; i++) await send(`msg ${i}`, `w${i}`);
    expect(bookings).toHaveLength(1);
    expect(bookings[0].notes.split('\n')).toEqual(Array.from({ length: 10 }, (_, i) => note(`msg ${i + 1}`)));
  });

  it('messages arriving at the same moment still make one lead and none is lost', async () => {
    await Promise.all([send('a', 'w1'), send('b', 'w2'), send('c', 'w3')]);
    expect(bookings).toHaveLength(1);
    for (const t of ['a', 'b', 'c']) expect(bookings[0].notes).toContain(note(t));
  });

  it('keeps what staff changed, on a new message and on a re-sent one', async () => {
    await send('Hi', 'w1');
    Object.assign(bookings[0], { status: 'confirmed', location: 'kochi', name: 'Asha', notes: 'Called, wants Friday' });
    await send('Friday 5pm ok?', 'w2');
    await send('Hi', 'w1');
    await send('Friday 5pm ok?', 'w2');
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({
      status: 'confirmed', location: 'kochi', name: 'Asha', notes: `Called, wants Friday\n${note('Friday 5pm ok?')}`,
    });
  });

  it('a later Ref fills in a missing campaign but never replaces one', async () => {
    await send('Hi', 'w1');
    await send('Book me\n\nRef: VB35H7', 'w2');
    expect(bookings[0]).toMatchObject({ source: 'google', utmCampaign: 'hair_chennai', clickId: 'gc1' });
    Object.assign(bookings[0], { source: 'facebook', utmCampaign: 'acne' });
    await send('Again\n\nRef: VB35H7', 'w3');
    expect(bookings[0]).toMatchObject({ source: 'facebook', utmCampaign: 'acne' });
  });

  it('another patient, another branch number, or 30 days later is a new lead', async () => {
    await send('Hi', 'w1');
    await send('Hi', 'w2', { from: '919876500000' });
    await send('Hi', 'w3', { phoneNumberId: 'PN2' });
    expect(bookings).toHaveLength(3);
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    Object.assign(bookings[0], { createdAt: old, idempotencyKey: `wa:PN1:919876543210:${old.toISOString().slice(0, 10)}` });
    await send('Hi again', 'w4');
    expect(bookings).toHaveLength(4);
  });
});
