// Google Ads offline conversions: tells Google which ad clicks became real
// bookings and clinic visits, so it can bid for more people like them.
//
// How it reaches Google: Google Ads → Goals → Conversions → Uploads →
// Schedules → "HTTPS", pointed at /api/google-ads/conversions with the
// username and password below. Google downloads the list (once a day, or as
// scheduled) — no Google Ads API developer token needed.
//
// Kept in Vercel, never in the database:
//   GOOGLE_ADS_UPLOAD_USER, GOOGLE_ADS_UPLOAD_PASSWORD   (both required; the
//     list is not served at all until both are set)
//   GOOGLE_ADS_BOOKING_CONVERSION   default "Booking confirmed"
//   GOOGLE_ADS_VISIT_CONVERSION     default "Clinic visit"
// The two names must match conversion actions created in Google Ads
// (source: "Import → Other data sources or CRMs → Track conversions from clicks").
//
// Only the Google click ID, the conversion name, its time and the treatment
// value are listed: no name, phone, email or concern, because Google restricts
// health data and the click ID alone is enough to match.

import crypto from 'crypto';

export const CONFIRMED_STATUSES = ['confirmed', 'arrived', 'completed'] as const;
export const VISITED_STATUSES = ['arrived', 'completed'] as const;

// Google accepts click conversions up to 90 days after the click.
export const UPLOAD_WINDOW_DAYS = 90;

export const GOOGLE_ADS_TIMEZONE = 'Asia/Kolkata';

export function conversionNames(env: Record<string, string | undefined> = process.env) {
  return {
    booking: (env.GOOGLE_ADS_BOOKING_CONVERSION || '').trim() || 'Booking confirmed',
    visit: (env.GOOGLE_ADS_VISIT_CONVERSION || '').trim() || 'Clinic visit',
  };
}

export interface ConversionBooking {
  clickId?: string;
  clickIdType?: string;
  status?: string;
  createdAt?: Date | string;
  confirmedAt?: Date | string | null;
  arrivedAt?: Date | string | null;
  treatmentValue?: number | null;
}

export interface ConversionRow {
  gclid: string;
  name: string;
  time: Date;
  value: number | null;
}

const asDate = (v: Date | string | null | undefined): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

// One row per conversion. Times never change once set (bookings saved
// before confirmedAt/arrivedAt existed use their creation time), so Google,
// which ignores a repeat of the same click + name + time, counts each once
// however many times it downloads the list.
export function buildConversionRows(
  bookings: ConversionBooking[],
  names = conversionNames(),
): ConversionRow[] {
  const rows: ConversionRow[] = [];
  for (const b of bookings) {
    const gclid = String(b.clickId || '').trim();
    if (b.clickIdType !== 'gclid' || !gclid) continue;
    const status = String(b.status || '');
    const created = asDate(b.createdAt);
    if (!created) continue;
    if (!(CONFIRMED_STATUSES as readonly string[]).includes(status)) continue;
    const confirmed = asDate(b.confirmedAt) || created;
    rows.push({ gclid, name: names.booking, time: confirmed, value: null });
    if ((VISITED_STATUSES as readonly string[]).includes(status)) {
      const value = typeof b.treatmentValue === 'number' && b.treatmentValue > 0 ? b.treatmentValue : null;
      rows.push({ gclid, name: names.visit, time: asDate(b.arrivedAt) || created, value });
    }
  }
  return rows;
}

// "yyyy-MM-dd HH:mm:ss" in India time (no daylight saving, so a fixed +5:30).
export function formatIndiaTime(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace('T', ' ');
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

// Google's click-conversion upload template.
export function toGoogleAdsCsv(rows: ConversionRow[]): string {
  const lines = [
    `Parameters:TimeZone=${GOOGLE_ADS_TIMEZONE}`,
    'Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency',
    ...rows.map((r) => [
      csvCell(r.gclid),
      csvCell(r.name),
      formatIndiaTime(r.time),
      r.value == null ? '' : String(r.value),
      r.value == null ? '' : 'INR',
    ].join(',')),
  ];
  return lines.join('\n') + '\n';
}

const sameSecret = (a: string, b: string) =>
  crypto.timingSafeEqual(
    crypto.createHash('sha256').update(a).digest(),
    crypto.createHash('sha256').update(b).digest(),
  );

export type UploadAuth = 'not_configured' | 'denied' | 'ok';

// HTTP Basic auth, as Google Ads' scheduled HTTPS upload sends it.
export function checkUploadAuth(
  authorization: string | null,
  env: Record<string, string | undefined> = process.env,
): UploadAuth {
  const user = (env.GOOGLE_ADS_UPLOAD_USER || '').trim();
  const pass = (env.GOOGLE_ADS_UPLOAD_PASSWORD || '').trim();
  if (!user || !pass) return 'not_configured';
  const m = /^Basic\s+(.+)$/i.exec(authorization || '');
  if (!m) return 'denied';
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const i = decoded.indexOf(':');
  if (i < 0) return 'denied';
  // Both compared every time, so timing never says which one was wrong.
  const userOk = sameSecret(decoded.slice(0, i), user);
  const passOk = sameSecret(decoded.slice(i + 1), pass);
  return userOk && passOk ? 'ok' : 'denied';
}

// Records the first time a booking reached confirmed and arrived, for the
// conversion times above. Never overwrites, so moving a booking back and
// forth doesn't create new conversions.
export async function stampBookingStatusTimes(
  BookingModel: any,
  id: unknown,
  status: string | undefined,
  now = new Date(),
): Promise<void> {
  if (!status) return;
  const jobs: Promise<unknown>[] = [];
  if ((CONFIRMED_STATUSES as readonly string[]).includes(status)) {
    jobs.push(BookingModel.updateOne({ _id: id, confirmedAt: null }, { $set: { confirmedAt: now } }));
  }
  if ((VISITED_STATUSES as readonly string[]).includes(status)) {
    jobs.push(BookingModel.updateOne({ _id: id, arrivedAt: null }, { $set: { arrivedAt: now } }));
  }
  await Promise.all(jobs);
}
