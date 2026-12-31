'use client';

// Resolves the visitor's actual branch's WhatsApp number instead of one
// sitewide number — a Chennai visitor tapping "WhatsApp us" should reach
// the Chennai desk, not whichever number happens to be configured
// globally. Location is detected the same way Navbar.tsx already does
// (URL path segment first, then the preferred_location cookie set by
// middleware.ts from IP geolocation); once known, fetches that branch's
// number via /api/branch-whatsapp. Returns `fallback` until (or unless) a
// location signal and branch-specific number are both found.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { locations } from '@/app/data/locations';
import { parseUtmCookie, UTM_LAST_COOKIE, UTM_FIRST_COOKIE } from '@/app/lib/utmAttribution';
import { appendWaRef, type WaAttributionPayload } from '@/app/lib/whatsappAttribution';
import { useLocationChangeVersion } from '@/app/lib/locationChange';
import { fetchBranchJson } from '@/app/lib/branchFetch';
import { useBranchContacts } from '@/app/components/SiteConfigContext';

const CITY_SLUGS = Object.keys(locations);

// Re-exported unchanged — see app/lib/waLink.ts's own comment for why
// this pure function now actually lives in its own directive-free file
// (a Server Component needed it too, which this 'use client' file can't
// safely provide). Every existing `import { toWaLink } from
// '@/app/lib/useBranchWhatsApp'` call site keeps working exactly as-is.
export { toWaLink } from '@/app/lib/waLink';

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

// Reads the visitor's current attribution off the EXISTING utm_last/
// utm_first cookies (app/lib/utmAttribution.ts) and the EXISTING visitor_id
// cookie (middleware.ts) — no second attribution read path, no second
// visitor identity, just reused client-side. Last touch wins (same
// precedence buildAttributionFields() already uses server-side for website
// bookings), falling back to first touch only for the fields last touch
// didn't set.
export function readWaAttribution(): WaAttributionPayload {
  const last = parseUtmCookie(readCookie(UTM_LAST_COOKIE));
  const first = parseUtmCookie(readCookie(UTM_FIRST_COOKIE));
  const visitorId = readCookie('visitor_id') || '';
  return {
    a: visitorId || undefined,
    s: last?.source || first?.source || undefined,
    m: last?.medium || first?.medium || undefined,
    c: last?.campaign || first?.campaign || undefined,
    ci: last?.clickId || first?.clickId || undefined,
    cit: last?.clickIdType || first?.clickIdType || undefined,
  };
}

// Fetches a short reference code ("Ref: K7P2QX") for the visitor's
// attribution and appends it to a WhatsApp CTA's prefilled message. The
// server reads the attribution cookies itself and stores them against the
// code (app/api/wa-ref); the inbound webhook looks the code up again. One
// request per page load, shared by every CTA on the page.
let waRefPromise: Promise<string> | null = null;
function fetchWaRefCode(): Promise<string> {
  if (!waRefPromise) {
    waRefPromise = fetch('/api/wa-ref', { method: 'POST' })
      .then((r) => (r.ok ? r.json() : { code: '' }))
      .then((d) => (typeof d?.code === 'string' ? d.code : ''))
      .catch(() => '');
  }
  return waRefPromise;
}

function hasAnyAttribution(): boolean {
  return Object.values(readWaAttribution()).some(Boolean);
}

// Starts with the plain message (matching the server render, so there is no
// hydration mismatch) and adds the reference after mount. A visitor with no
// attribution, or a failed request, keeps the plain message; nothing here
// ever stops the button from working.
export function useAttributedWaText(message: string): string {
  const [text, setText] = useState(message);
  useEffect(() => {
    setText(message);
    if (!message || !hasAnyAttribution()) return;
    let cancelled = false;
    fetchWaRefCode().then((code) => {
      if (!cancelled && code) setText(appendWaRef(message, code));
    });
    return () => { cancelled = true; };
  }, [message]);
  return text;
}

// `explicitLocation` — when the caller already knows the visitor's branch
// more precisely than pathname/cookie inference can (e.g. AI Beauty
// Journey's own Branch Selection step, Module 8), it takes priority over
// both. Neither of those two flows apply on non-location-scoped routes
// like /plan-my-journey or /skin-quiz, so without this override those
// pages could never resolve a branch-specific number at all.
function detectBranch(pathname: string, explicitLocation?: string): string {
  const fromExplicit = (explicitLocation || '').toLowerCase();
  if (CITY_SLUGS.includes(fromExplicit)) return fromExplicit;
  const fromPath = (pathname.split('/')[1] || '').toLowerCase();
  if (CITY_SLUGS.includes(fromPath)) return fromPath;
  const match = document.cookie.match(/(?:^|; )preferred_location=([^;]+)/);
  const fromCookie = match ? decodeURIComponent(match[1]).toLowerCase() : '';
  return CITY_SLUGS.includes(fromCookie) ? fromCookie : '';
}

// Phone counterpart of useBranchWhatsApp below: same detection, so a visitor's
// call and WhatsApp buttons can't point at different branches. On a city page
// the branch's number is there from the first render (server HTML included);
// `fallback` is only for visitors with no known branch.
export function useBranchPhone(fallback: string): string {
  const pathname = usePathname();
  const contacts = useBranchContacts();
  const [detected, setDetected] = useState('');
  const [fetched, setFetched] = useState({ branch: '', phone: '' });
  const locationVersion = useLocationChangeVersion();

  useEffect(() => {
    const location = detectBranch(pathname);
    setDetected(location);
    // The fetch is for pages outside the public layout (no contacts given).
    if (!location || contacts[location]?.phone) return;

    let cancelled = false;
    fetchBranchJson(`/api/branch-contact?location=${location}`)
      .then((data) => {
        if (!cancelled && data.success && data.data.phone) setFetched({ branch: location, phone: data.data.phone });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pathname, locationVersion, contacts]);

  const pathCity = (pathname?.split('/')[1] || '').toLowerCase();
  const branch = CITY_SLUGS.includes(pathCity) ? pathCity : detected;
  return contacts[branch]?.phone || (branch && fetched.branch === branch ? fetched.phone : '') || fallback;
}

// Like useBranchPhone above, a city page (or an explicit branch) has the branch's
// number from the first render, so a tap before the scripts load can't open
// another branch's WhatsApp.
export function useBranchWhatsApp(fallback: string, explicitLocation?: string): string {
  const pathname = usePathname();
  const contacts = useBranchContacts();
  const [detected, setDetected] = useState('');
  const [fetched, setFetched] = useState({ branch: '', whatsapp: '' });
  const locationVersion = useLocationChangeVersion();

  useEffect(() => {
    const location = detectBranch(pathname, explicitLocation);
    setDetected(location);
    if (!location || contacts[location]?.whatsapp) return;

    let cancelled = false;
    fetchBranchJson(`/api/branch-whatsapp?location=${location}`)
      .then((data) => {
        if (!cancelled && data.success && data.data.whatsapp) setFetched({ branch: location, whatsapp: data.data.whatsapp });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pathname, explicitLocation, locationVersion, contacts]);

  const known = [explicitLocation, pathname?.split('/')[1]]
    .map((v) => (v || '').toLowerCase())
    .find((v) => CITY_SLUGS.includes(v));
  const branch = known || detected;
  return contacts[branch]?.whatsapp || (branch && fetched.branch === branch ? fetched.whatsapp : '') || fallback;
}
