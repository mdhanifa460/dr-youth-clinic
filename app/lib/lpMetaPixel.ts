// A landing page's own Meta Pixel (Admin → Landing Pages → Tracking Pixels →
// "Meta Pixel ID"). Each branch's campaign can then report to its own Meta
// dataset, for example the Chennai pixel on /lp/chennai-skin-treatment.
//
// It loads even when site-wide GTM is on. GTM's container already loads
// another pixel on every page, so `window.fbq` may exist already; Meta's
// stock snippet starts with `if (f.fbq) return`, which would then skip this
// page's `init`. Here only the loader is guarded, and `init` always runs.
//
// PageView: GTM's site-wide pixel tag calls fbq('track', 'PageView'), which
// Meta sends to every pixel initialised by then. This script runs before
// GTM's container has downloaded, so with GTM on the page's pixel already
// gets that PageView, and sending our own would count it twice. With GTM
// off, nothing else sends one, so this script does (to this pixel only).

const META_PIXEL_ID = /^\d{10,20}$/;

export function cleanMetaPixelId(raw: unknown): string {
  const id = String(raw ?? '').trim();
  return META_PIXEL_ID.test(id) ? id : '';
}

// Inline script for the page. Returns '' for a missing or malformed ID, so
// nothing a staff member types into the admin field reaches the page as code.
export function buildLpMetaPixelScript(rawId: unknown, opts: { gtmActive: boolean }): string {
  const id = cleanMetaPixelId(rawId);
  if (!id) return '';
  return [
    "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?",
    "n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;",
    "n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;",
    "t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,",
    "document,'script','https://connect.facebook.net/en_US/fbevents.js');",
    `window.__lpMetaPixelId='${id}';`,
    `fbq('init','${id}');`,
    opts.gtmActive ? '' : `fbq('trackSingle','${id}','PageView');`,
  ].join('');
}

export interface LpLeadParams {
  bookingId: string;
  slug: string;
  location?: string;
  alreadyProcessed?: boolean;
  repeatLead?: boolean;
}

// Sends Meta's standard "Lead" event to this landing page's pixel only
// (trackSingle), so other pixels on the page don't count it. The booking ID
// is the event ID, and the server's Conversions API event uses the same one,
// so Meta keeps one. Nothing is sent for a replayed submit (alreadyProcessed)
// or for the same phone's second lead within 24h (repeatLead, decided by the
// server in app/api/lp/[slug]/lead/route.ts).
export function trackLpMetaLead(params: LpLeadParams): void {
  if (typeof window === 'undefined' || params.alreadyProcessed || params.repeatLead) return;
  const w = window as any;
  const id = cleanMetaPixelId(w.__lpMetaPixelId);
  if (!id || typeof w.fbq !== 'function') return;
  try {
    const data: Record<string, string> = { content_name: params.slug };
    if (params.location) data.content_category = params.location.trim().toLowerCase();
    w.fbq('trackSingle', id, 'Lead', data, { eventID: params.bookingId });
  } catch {
    // Tracking must never break the form.
  }
}
