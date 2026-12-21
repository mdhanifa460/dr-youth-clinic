import { describe, expect, it, vi } from 'vitest';
import {
  buildConversionRows, checkUploadAuth, conversionNames, formatIndiaTime,
  stampBookingStatusTimes, toGoogleAdsCsv,
} from '@/app/lib/googleAdsConversions';

const names = { booking: 'Booking confirmed', visit: 'Clinic visit' };
const created = new Date('2026-12-01T04:30:00Z'); // 10:00 India time

describe('buildConversionRows', () => {
  it('a confirmed Google ad booking gives one booking conversion', () => {
    const rows = buildConversionRows([
      { clickId: 'G1', clickIdType: 'gclid', status: 'confirmed', createdAt: created, confirmedAt: new Date('2026-12-02T04:30:00Z') },
    ], names);
    expect(rows).toEqual([{ gclid: 'G1', name: 'Booking confirmed', time: new Date('2026-12-02T04:30:00Z'), value: null }]);
  });

  it('a visit gives a booking and a visit conversion, with the treatment value', () => {
    const rows = buildConversionRows([
      { clickId: 'G2', clickIdType: 'gclid', status: 'completed', createdAt: created, arrivedAt: new Date('2026-12-05T06:00:00Z'), treatmentValue: 15000 },
    ], names);
    expect(rows.map((r) => r.name)).toEqual(['Booking confirmed', 'Clinic visit']);
    expect(rows[1].value).toBe(15000);
    expect(rows[1].time).toEqual(new Date('2026-12-05T06:00:00Z'));
  });

  it('bookings saved before the times existed use their creation time, so a row never changes', () => {
    const rows = buildConversionRows([{ clickId: 'G3', clickIdType: 'gclid', status: 'arrived', createdAt: created }], names);
    expect(rows.every((r) => r.time.getTime() === created.getTime())).toBe(true);
  });

  it('leaves out other click types, missing click IDs and unconfirmed or lost bookings', () => {
    const rows = buildConversionRows([
      { clickId: 'F1', clickIdType: 'fbclid', status: 'confirmed', createdAt: created },
      { clickId: '', clickIdType: 'gclid', status: 'confirmed', createdAt: created },
      ...['new', 'contacted', 'follow_up', 'no_show', 'cancelled'].map((status) => ({ clickId: 'G9', clickIdType: 'gclid', status, createdAt: created })),
    ], names);
    expect(rows).toEqual([]);
  });
});

describe('toGoogleAdsCsv', () => {
  it("writes Google's template in India time", () => {
    const csv = toGoogleAdsCsv([
      { gclid: 'G1', name: 'Booking confirmed', time: created, value: null },
      { gclid: 'G1', name: 'Clinic visit', time: created, value: 2500 },
    ]);
    expect(csv.split('\n')).toEqual([
      'Parameters:TimeZone=Asia/Kolkata',
      'Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency',
      'G1,Booking confirmed,2026-12-01 10:00:00,,',
      'G1,Clinic visit,2026-12-01 10:00:00,2500,INR',
      '',
    ]);
  });

  it('quotes a conversion name with a comma', () => {
    expect(toGoogleAdsCsv([{ gclid: 'G', name: 'Visit, Chennai', time: created, value: null }])).toContain('G,"Visit, Chennai",');
  });

  it('formats India time', () => {
    expect(formatIndiaTime(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01 01:30:00');
  });
});

describe('conversionNames', () => {
  it('defaults, and takes names from Vercel when set', () => {
    expect(conversionNames({})).toEqual(names);
    expect(conversionNames({ GOOGLE_ADS_BOOKING_CONVERSION: ' Booked ', GOOGLE_ADS_VISIT_CONVERSION: 'Visited' })).toEqual({ booking: 'Booked', visit: 'Visited' });
  });
});

describe('checkUploadAuth', () => {
  const env = { GOOGLE_ADS_UPLOAD_USER: 'gads', GOOGLE_ADS_UPLOAD_PASSWORD: 's3cret' };
  const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
  it('is closed until both are set in Vercel', () => {
    expect(checkUploadAuth(basic('gads', 's3cret'), {})).toBe('not_configured');
    expect(checkUploadAuth(basic('gads', 's3cret'), { GOOGLE_ADS_UPLOAD_USER: 'gads' })).toBe('not_configured');
  });
  it('accepts only the right username and password', () => {
    expect(checkUploadAuth(basic('gads', 's3cret'), env)).toBe('ok');
    expect(checkUploadAuth(basic('gads', 'wrong'), env)).toBe('denied');
    expect(checkUploadAuth(basic('other', 's3cret'), env)).toBe('denied');
    expect(checkUploadAuth(null, env)).toBe('denied');
    expect(checkUploadAuth('Bearer x', env)).toBe('denied');
  });
});

describe('stampBookingStatusTimes', () => {
  it('sets only times not set yet, and nothing for other statuses', async () => {
    const updateOne = vi.fn(async () => ({}));
    const now = new Date();
    await stampBookingStatusTimes({ updateOne }, 'b1', 'arrived', now);
    expect(updateOne).toHaveBeenCalledWith({ _id: 'b1', confirmedAt: null }, { $set: { confirmedAt: now } });
    expect(updateOne).toHaveBeenCalledWith({ _id: 'b1', arrivedAt: null }, { $set: { arrivedAt: now } });
    updateOne.mockClear();
    await stampBookingStatusTimes({ updateOne }, 'b1', 'contacted', now);
    await stampBookingStatusTimes({ updateOne }, 'b1', undefined, now);
    expect(updateOne).not.toHaveBeenCalled();
  });
});
