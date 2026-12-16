// Meta Conversions API (CAPI): sends a landing-page lead to the page's Meta
// dataset from our server, so it still counts when the browser pixel is
// blocked (ad blockers, iOS tracking limits, office networks).
//
// One access token per pixel, kept in Vercel, never in the database:
//   META_CAPI_TOKEN_<pixel id>   e.g. META_CAPI_TOKEN_1175793655431469
// Generate it in Events Manager → the dataset → Settings → Conversions API.
// No token, no server event: the browser pixel keeps working on its own.
// Optional META_CAPI_TEST_EVENT_CODE (Events Manager → Test events) sends
// events to the Test events tab instead, for checking the setup.
//
// The event ID is the booking ID, the same one the browser pixel's Lead uses
// (app/lib/lpMetaPixel.ts), so Meta keeps one Lead when both arrive.
//
// Personal data is SHA-256 hashed, as Meta requires. Nothing about the
// treatment is sent: Meta restricts health data, so custom_data is left out.

import crypto from 'crypto';
import { cleanMetaPixelId } from '@/app/lib/lpMetaPixel';

// Graph API versions live about two years; update this when Meta retires it.
const GRAPH_API_VERSION = 'v24.0';
const REQUEST_TIMEOUT_MS = 8_000;

export function getMetaCapiToken(pixelId: string): string {
  const id = cleanMetaPixelId(pixelId);
  return id ? (process.env[`META_CAPI_TOKEN_${id}`] || '').trim() : '';
}

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

// Meta wants digits only, with the country code: 9876543210 → 919876543210.
export function normalizePhoneForMeta(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export interface MetaLeadInput {
  bookingId: string;
  phone: string;
  email?: string;
  name?: string;
  city?: string;
  eventSourceUrl: string;
  clientIp?: string;
  userAgent?: string;
  fbp?: string;            // Meta's _fbp browser cookie
  fbc?: string;            // Meta's _fbc browser cookie
  fbclid?: string;         // used to build fbc when the cookie is missing
  eventTimeMs?: number;
}

// The request body for one Lead event: pure, so it can be unit-tested.
export function buildMetaLeadEvent(input: MetaLeadInput, testEventCode = ''): Record<string, unknown> {
  const now = input.eventTimeMs ?? Date.now();
  const user: Record<string, unknown> = {};
  const ph = normalizePhoneForMeta(input.phone);
  if (ph) user.ph = [sha256(ph)];
  const em = (input.email || '').trim().toLowerCase();
  if (em) user.em = [sha256(em)];
  const fn = (input.name || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
  if (fn) user.fn = [sha256(fn)];
  const ct = (input.city || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (ct) {
    user.ct = [sha256(ct)];
    user.country = [sha256('in')];
  }
  if (input.clientIp) user.client_ip_address = input.clientIp;
  if (input.userAgent) user.client_user_agent = input.userAgent;
  if (input.fbp) user.fbp = input.fbp;
  const fbc = input.fbc || (input.fbclid ? `fb.1.${now}.${input.fbclid}` : '');
  if (fbc) user.fbc = fbc;

  const body: Record<string, unknown> = {
    data: [{
      event_name: 'Lead',
      event_time: Math.floor(now / 1000),
      event_id: input.bookingId,
      action_source: 'website',
      event_source_url: input.eventSourceUrl,
      user_data: user,
    }],
  };
  if (testEventCode) body.test_event_code = testEventCode;
  return body;
}

export type MetaCapiResult =
  | { sent: true; eventsReceived: number }
  | { sent: false; reason: string };

// Never throws: a Meta outage or a bad token must not affect the lead,
// which is already saved before this runs.
// `testEventCode` overrides META_CAPI_TEST_EVENT_CODE (used by the admin check).
export async function sendMetaLead(pixelId: string, input: MetaLeadInput, opts: { testEventCode?: string } = {}): Promise<MetaCapiResult> {
  const id = cleanMetaPixelId(pixelId);
  if (!id) return { sent: false, reason: 'no pixel' };
  const token = getMetaCapiToken(id);
  if (!token) return { sent: false, reason: 'no token' };

  const body = buildMetaLeadEvent(input, opts.testEventCode || (process.env.META_CAPI_TEST_EVENT_CODE || '').trim());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${id}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, access_token: token }),
      signal: controller.signal,
    });
    const json: any = await res.json().catch(() => null);
    if (!res.ok || json?.error) {
      // Meta's message only; never the token.
      return { sent: false, reason: `meta ${res.status}: ${json?.error?.message || 'error'}` };
    }
    return { sent: true, eventsReceived: Number(json?.events_received ?? 0) };
  } catch (e: any) {
    return { sent: false, reason: e?.name === 'AbortError' ? 'timeout' : 'network error' };
  } finally {
    clearTimeout(timer);
  }
}
