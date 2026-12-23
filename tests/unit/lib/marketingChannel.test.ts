import { describe, expect, it } from 'vitest';
import { buildChannelReport, classifyChannel } from '@/app/lib/attribution/marketingChannel';

describe('classifyChannel', () => {
  it.each([
    [{ conversionChannel: 'meta_lead_form' }, 'meta_ads'],
    [{ providerMeta: { formId: '123' } }, 'meta_ads'],
    [{ conversionChannel: 'google_lead_form' }, 'google_ads'],
    [{ conversionChannel: 'justdial' }, 'justdial'],
    [{ conversionChannel: 'indiamart' }, 'indiamart'],
    [{ conversionChannel: 'whatsapp', utmSource: 'google', utmMedium: 'cpc' }, 'whatsapp'],
    [{ clickIdType: 'fbclid' }, 'meta_ads'],
    [{ clickIdType: 'gclid' }, 'google_ads'],
    [{ clickIdType: 'wbraid' }, 'google_ads'],
    [{ utmSource: 'instagram', utmMedium: 'paid_social' }, 'meta_ads'],
    [{ utmSource: 'google', utmMedium: 'cpc' }, 'google_ads'],
    [{ utmSource: 'bing', utmMedium: 'cpc' }, 'other_paid'],
    [{ utmSource: 'google', utmMedium: 'organic' }, 'google_search'],
    [{ utmSource: 'instagram' }, 'social'],
    [{ utmSource: 'newsletter', utmMedium: 'social' }, 'social'],
    [{ utmSource: 'practo', utmMedium: 'referral' }, 'referral'],
    [{ source: 'Walk-in' }, 'walk_in'],
    [{ source: 'walk_in' }, 'walk_in'],
    [{ source: 'phone' }, 'phone'],
    [{ source: 'WhatsApp' }, 'whatsapp'],
    [{ source: 'Just Dial' }, 'justdial'],
    [{ source: 'Google' }, 'google_search'],
    [{ source: 'website' }, 'direct'],
    [{ source: 'skin-quiz' }, 'direct'],
    [{}, 'direct'],
  ])('%j → %s', (record, expected) => {
    expect(classifyChannel(record as any)).toBe(expected);
  });
});

describe('buildChannelReport', () => {
  const since = new Date('2026-12-01T00:00:00Z');
  const at = (d: string) => new Date(`2026-12-${d}T10:00:00Z`);

  const bookings = [
    { clickIdType: 'gclid', utmCampaign: 'Hair Chennai', status: 'completed', treatmentValue: 20000, createdAt: at('05') },
    { clickIdType: 'gclid', utmCampaign: 'Hair Chennai', status: 'confirmed', treatmentValue: 9999, createdAt: at('06') },
    { clickIdType: 'gclid', utmCampaign: 'hair chennai', status: 'new', createdAt: at('07') },
    { clickIdType: 'fbclid', lpSlug: 'kochi-skin', status: 'cancelled', createdAt: at('08') },
    { source: 'walk-in', status: 'arrived', createdAt: at('09') },
    { source: 'website', status: 'new', createdAt: at('10') },
    { clickIdType: 'gclid', status: 'completed', createdAt: new Date('2026-11-20T10:00:00Z') }, // before the period
  ];
  const leads = [
    { utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'Hair Chennai', createdAt: at('05') },
    { campaign: 'hair-fall-check-kochi', createdAt: at('06') },
    { createdAt: new Date('2026-11-01T10:00:00Z') },
  ];

  const report = buildChannelReport(bookings, leads, since);

  it('counts bookings, quiz leads, confirmed, visits and entered value per channel, in the period only', () => {
    const google = report.channels.find((c) => c.channel === 'google_ads')!;
    expect(google).toMatchObject({ bookings: 3, quizLeads: 1, confirmed: 2, visited: 1, value: 20000, confirmRate: 67 });
    const walkIn = report.channels.find((c) => c.channel === 'walk_in')!;
    expect(walkIn).toMatchObject({ bookings: 1, confirmed: 1, visited: 1, value: 0 });
    expect(report.totals).toEqual({ bookings: 6, quizLeads: 2, confirmed: 3, visited: 2, value: 20000, staffAppointments: 0 });
  });

  it('orders channels by enquiries', () => {
    expect(report.channels[0].channel).toBe('google_ads');
  });

  it('groups campaigns case-insensitively and names landing pages and quiz campaigns', () => {
    const names = report.campaigns.map((c) => c.name);
    expect(names[0]).toBe('Hair Chennai');
    expect(report.campaigns[0]).toMatchObject({ bookings: 3, quizLeads: 1, confirmed: 2, visited: 1, value: 20000 });
    expect(names).toContain('Landing page: kochi-skin');
    expect(names).toContain('hair-fall-check-kochi');
  });

  it('reports the share of enquiries with no source', () => {
    // website booking + quiz lead with only ?campaign= = 2 of 8.
    expect(report.untrackedPct).toBe(25);
  });

  it('is empty, not broken, with no data', () => {
    const empty = buildChannelReport([], [], since);
    expect(empty).toEqual({ channels: [], campaigns: [], totals: { bookings: 0, quizLeads: 0, confirmed: 0, visited: 0, value: 0, staffAppointments: 0 }, untrackedPct: null });
  });
});

describe('buildChannelReport — staff-added appointments', () => {
  const since = new Date('2026-12-01T00:00:00Z');
  const at = new Date('2026-12-10T10:00:00Z');
  const appointments = [
    { bookingSource: 'Instagram', status: 'treatment_completed', createdAt: at },
    { bookingSource: 'Instagram', status: 'reminder_sent', createdAt: at },
    { bookingSource: 'Walk-in', status: 'requested', createdAt: at },
    { bookingSource: 'Walk-in', status: 'cancelled', createdAt: at },
    { bookingSource: 'Phone', status: 'confirmed', createdAt: at, sourceBookingId: 'b1' }, // made from a booking
    { bookingSource: 'Phone', status: 'confirmed', createdAt: new Date('2026-11-01T10:00:00Z') }, // before the period
  ];
  const report = buildChannelReport([], [], since, 10, appointments);

  it('counts them as bookings in the channel staff chose, with confirmed and visits', () => {
    const social = report.channels.find((c) => c.channel === 'social')!;
    expect(social).toMatchObject({ bookings: 2, confirmed: 2, visited: 1, value: 0, confirmRate: 100 });
    const walkIn = report.channels.find((c) => c.channel === 'walk_in')!;
    expect(walkIn).toMatchObject({ bookings: 2, confirmed: 0, visited: 0 });
  });

  it('skips appointments made from a booking, and ones outside the period', () => {
    expect(report.channels.find((c) => c.channel === 'phone')).toBeUndefined();
    expect(report.totals).toMatchObject({ bookings: 4, staffAppointments: 4 });
  });

  it('adds nothing to campaigns', () => {
    expect(report.campaigns).toEqual([]);
  });
});
