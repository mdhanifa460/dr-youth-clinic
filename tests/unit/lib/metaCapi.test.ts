import crypto from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMetaLeadEvent, getMetaCapiToken, normalizePhoneForMeta, sendMetaLead } from '@/app/lib/metaCapi';

const PIXEL = '1175793655431469';
const sha = (v: string) => crypto.createHash('sha256').update(v).digest('hex');
const base = {
  bookingId: 'DR-1700000000000',
  phone: '+91 98765 43210',
  email: ' Test@Example.COM ',
  name: 'Priya Kumar',
  city: 'Chennai',
  eventSourceUrl: 'https://dryouthclinics.com/lp/chennai-skin-treatment',
  clientIp: '1.2.3.4',
  userAgent: 'UA',
  eventTimeMs: 1_700_000_000_000,
};

describe('normalizePhoneForMeta', () => {
  it('adds India code to a 10-digit number and strips formatting', () => {
    expect(normalizePhoneForMeta('98765 43210')).toBe('919876543210');
    expect(normalizePhoneForMeta('+91-98765-43210')).toBe('919876543210');
    expect(normalizePhoneForMeta('09876543210')).toBe('919876543210');
  });
});

describe('buildMetaLeadEvent', () => {
  it('builds a website Lead with the booking ID as event ID and hashed personal data', () => {
    const body: any = buildMetaLeadEvent(base);
    const e = body.data[0];
    expect(e).toMatchObject({ event_name: 'Lead', event_id: base.bookingId, event_time: 1_700_000_000, action_source: 'website', event_source_url: base.eventSourceUrl });
    expect(e.user_data.ph).toEqual([sha('919876543210')]);
    expect(e.user_data.em).toEqual([sha('test@example.com')]);
    expect(e.user_data.fn).toEqual([sha('priya')]);
    expect(e.user_data.ct).toEqual([sha('chennai')]);
    expect(e.user_data.country).toEqual([sha('in')]);
    expect(e.user_data.client_ip_address).toBe('1.2.3.4');
    expect(JSON.stringify(body)).not.toContain('98765');
    expect(JSON.stringify(body)).not.toContain('Priya');
  });

  it('sends no treatment or other custom data', () => {
    expect((buildMetaLeadEvent(base) as any).data[0].custom_data).toBeUndefined();
  });

  it('uses the _fbc cookie, or builds fbc from fbclid', () => {
    expect((buildMetaLeadEvent({ ...base, fbc: 'fb.1.1.abc' }) as any).data[0].user_data.fbc).toBe('fb.1.1.abc');
    expect((buildMetaLeadEvent({ ...base, fbclid: 'XYZ' }) as any).data[0].user_data.fbc).toBe('fb.1.1700000000000.XYZ');
    expect((buildMetaLeadEvent(base) as any).data[0].user_data.fbc).toBeUndefined();
  });

  it('adds test_event_code only when given', () => {
    expect((buildMetaLeadEvent(base) as any).test_event_code).toBeUndefined();
    expect((buildMetaLeadEvent(base, 'TEST123') as any).test_event_code).toBe('TEST123');
  });
});

describe('sendMetaLead', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('does nothing without a token for that pixel', async () => {
    expect(await sendMetaLead(PIXEL, base)).toEqual({ sent: false, reason: 'no token' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads the token from META_CAPI_TOKEN_<pixel id> only', () => {
    vi.stubEnv(`META_CAPI_TOKEN_${PIXEL}`, ' tok ');
    expect(getMetaCapiToken(PIXEL)).toBe('tok');
    expect(getMetaCapiToken('9999999999')).toBe('');
    expect(getMetaCapiToken('../x')).toBe('');
  });

  it('posts to the pixel events endpoint with the token in the body', async () => {
    vi.stubEnv(`META_CAPI_TOKEN_${PIXEL}`, 'tok');
    (fetch as any).mockResolvedValue({ ok: true, status: 200, json: async () => ({ events_received: 1 }) });
    expect(await sendMetaLead(PIXEL, base)).toEqual({ sent: true, eventsReceived: 1 });
    const [url, init] = (fetch as any).mock.calls[0];
    expect(url).toMatch(new RegExp(`^https://graph\\.facebook\\.com/v\\d+\\.0/${PIXEL}/events$`));
    expect(JSON.parse(init.body).access_token).toBe('tok');
  });

  it('reports a Meta error without the token, and never throws', async () => {
    vi.stubEnv(`META_CAPI_TOKEN_${PIXEL}`, 'secret-token');
    (fetch as any).mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { message: 'Invalid OAuth access token' } }) });
    const r: any = await sendMetaLead(PIXEL, base);
    expect(r.sent).toBe(false);
    expect(r.reason).toContain('Invalid OAuth');
    expect(r.reason).not.toContain('secret-token');
    (fetch as any).mockRejectedValue(new Error('down'));
    expect(await sendMetaLead(PIXEL, base)).toEqual({ sent: false, reason: 'network error' });
  });
});
