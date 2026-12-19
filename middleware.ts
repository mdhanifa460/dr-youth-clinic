import { NextResponse } from "next/server";
import { getLocationFromIpHeaders } from "@/app/lib/ipLocation";
import type { NextRequest } from "next/server";
import {
  extractUtmParams, extractClickIds, inferSourceMediumFromClickId, classifyFreshEntrance,
  UTM_FIRST_COOKIE, UTM_LAST_COOKIE, UTM_FIRST_MAX_AGE, UTM_LAST_MAX_AGE,
} from "@/app/lib/utmAttribution";
import { extractMigrationParams, MIGRATION_FIRST_COOKIE, MIGRATION_FIRST_MAX_AGE } from "@/app/lib/migrationAttribution";
import { normalizeOldUrl } from "@/app/lib/domainMigration/parseSitemap";
import { getCachedRedirect } from "@/app/lib/domainMigration/redirectCache";
import { parseAdminAllowlist, isIpAllowed, getRequestIp } from "@/app/lib/adminIpAllowlist";
import { BOOKING_SUCCESS_ID_COOKIE } from "@/app/lib/bookingSuccessRedirect";
import { oldSiteHostname, OLD_SITE_RESOLVER_PATH, OLD_SITE_PATH_HEADER } from "@/app/lib/domainMigration/oldSiteRedirect";
import { branchDomainHostname, buildBranchDomainTarget } from "@/app/lib/domainMigration/branchDomainRedirect";

// Canonical www -> non-www redirect. Confirmed LIVE before adding this
// (not assumed): both hostnames already resolve to this exact Vercel
// deployment right now — they just serve identical content independently
// with no canonicalizing redirect between them, which is a real Google
// Search Console duplicate-content/indexing concern even though neither
// hostname itself errors. Reuses the SAME canonical-domain source of
// truth every other file already reads (app/layout.tsx's metadataBase/
// canonical, app/sitemap.ts, app/robots.ts) rather than a second,
// driftable hardcoded copy of the domain name.
const CANONICAL_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://dryouthclinics.com";
const CANONICAL_HOSTNAME = new URL(CANONICAL_SITE_URL).hostname;
const WWW_HOSTNAME = `www.${CANONICAL_HOSTNAME}`;

const ADMIN_COOKIE = "admin_session";
// Short-lived, path-scoped — holds the post-login destination instead of a
// ?next= query param. See its own set-site for why.
const ADMIN_LOGIN_NEXT_COOKIE = "admin_login_next";
const LOCATION_COOKIE = "preferred_location";
const LOCATION_SOURCE_COOKIE = "preferred_location_src";
// Must mirror the exact fallback chain in app/lib/adminAuth.ts — that file
// signs session cookies with this same chain, so if the two ever diverge,
// middleware verifies against a different secret than the one sessions were
// actually signed with, and legitimately logged-in admins get locked out.
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  process.env.ADMIN_PASSWORD ||
  "change-this-admin-session-secret";

const VALID_LOCATIONS = ["chennai", "bangalore", "coimbatore", "kochi"];
const VISITOR_COOKIE = "visitor_id";

// Personalization engine foundation (Phase 1) — a random, non-PII visitor
// identifier, set on whichever public page the visitor lands on first
// (not just "/" — most visitors arrive via search/ads on a blog post or
// service page, never the homepage). No name/email/phone is ever stored
// against this; it only ever labels anonymous InterestEvent rows so a
// later page (e.g. the homepage) can look up that visitor's own event
// history. `crypto.randomUUID()` is available in the Edge runtime
// middleware runs in, same as sessionId generation elsewhere in the app.
function ensureVisitorId(req: NextRequest, res: NextResponse) {
  if (req.cookies.get(VISITOR_COOKIE)?.value) return;
  res.cookies.set(VISITOR_COOKIE, crypto.randomUUID(), {
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
    secure: true,
    sameSite: "lax",
  });
}

// Campaign attribution — only writes cookies on a visit whose URL actually
// carries utm_* params (an ad click, an email link, a QR code with UTMs
// appended), so most page loads are a no-op here. `utm_last` is always
// overwritten on such a visit (whichever campaign most recently sent this
// visitor is "last touch"); `utm_first` is written once and never again,
// so the very first campaign that ever brought this visitor stays intact
// even after later campaigns overwrite `utm_last`. Both feed
// Lead/Booking.utmSource etc. at submission time (see utmAttribution.ts).
function captureUtmAttribution(req: NextRequest, res: NextResponse) {
  const utm = extractUtmParams(req.nextUrl.searchParams);
  const click = extractClickIds(req.nextUrl.searchParams);
  const cookieOpts = { path: "/", secure: true, sameSite: "lax" as const };

  if (Object.keys(utm).length > 0 || Object.keys(click).length > 0) {
    // Google Ads/Meta auto-tag a click ID even without utm_* params (a
    // very common setup — UTMs are opt-in on top of auto-tagging). Only
    // fills source/medium from the click ID when utm_source wasn't
    // explicitly provided — real campaign tagging always wins.
    const inferred = utm.source ? {} : inferSourceMediumFromClickId(click.clickIdType);
    const payload = JSON.stringify({
      ...inferred,
      ...utm,
      ...click,
      landingPage: req.nextUrl.pathname,
      capturedAt: new Date().toISOString(),
    });

    res.cookies.set(UTM_LAST_COOKIE, payload, { ...cookieOpts, maxAge: UTM_LAST_MAX_AGE });
    if (!req.cookies.get(UTM_FIRST_COOKIE)?.value) {
      res.cookies.set(UTM_FIRST_COOKIE, payload, { ...cookieOpts, maxAge: UTM_FIRST_MAX_AGE });
    }
    return;
  }

  // No utm_*/click params on this request — most page loads. Previously a
  // full no-op here, which left two real gaps: an organic-search or
  // direct-typed visit was never recorded as a touch at all, and a return
  // visitor who first arrived via a campaign weeks ago would keep showing
  // that stale campaign as "last touch" forever, since nothing ever
  // overwrote it. classifyFreshEntrance() only fires for a genuine new
  // entrance (no referrer, or an external one) — an ordinary click to
  // another page on this site returns null and changes nothing, so this
  // can never overwrite a real campaign touch mid-browse.
  const fresh = classifyFreshEntrance(req.headers.get("referer"), req.nextUrl.hostname);
  if (!fresh) return;

  const payload = JSON.stringify({
    ...fresh,
    landingPage: req.nextUrl.pathname,
    capturedAt: new Date().toISOString(),
  });
  res.cookies.set(UTM_LAST_COOKIE, payload, { ...cookieOpts, maxAge: UTM_LAST_MAX_AGE });
  if (!req.cookies.get(UTM_FIRST_COOKIE)?.value) {
    res.cookies.set(UTM_FIRST_COOKIE, payload, { ...cookieOpts, maxAge: UTM_FIRST_MAX_AGE });
  }
}

// Domain-migration marker — entirely separate cookie/param space from
// captureUtmAttribution above (see app/lib/migrationAttribution.ts for
// why), so a request carrying both a real utm_* campaign AND the old
// domain's migration_source marker gets full, correct treatment from
// both: this never touches utm_first/utm_last, and captureUtmAttribution
// never touches this. Write-once, like utm_first — the very first
// old-domain-tagged visit is what matters; a rare second one later must
// not reset which visit gets credited as this lead's origin.
function captureMigrationMarker(req: NextRequest, res: NextResponse) {
  const migration = extractMigrationParams(req.nextUrl.searchParams);
  if (!migration) return;
  if (req.cookies.get(MIGRATION_FIRST_COOKIE)?.value) return;

  const payload = JSON.stringify({
    ...migration,
    landingPage: req.nextUrl.pathname,
    capturedAt: new Date().toISOString(),
  });
  res.cookies.set(MIGRATION_FIRST_COOKIE, payload, {
    path: "/", secure: true, sameSite: "lax", maxAge: MIGRATION_FIRST_MAX_AGE,
  });
}

function bytesToHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function signSessionId(sessionId: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(ADMIN_SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(sessionId)
  );

  return bytesToHex(signature);
}

async function hasValidSignedSession(value?: string) {
  if (!value) return false;

  const [sessionId, signature] = value.split(".");
  if (!sessionId || !signature) return false;

  return signature === await signSessionId(sessionId);
}

function getLocationFromIp(req: NextRequest): string | null {
  return getLocationFromIpHeaders(req.headers);
}

function withPathname(req: NextRequest) {
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", req.nextUrl.pathname);
  // For app/lib/adminActivity.ts. Always overwritten here so a client can't
  // supply its own values and falsify the activity log.
  requestHeaders.set("x-admin-method", req.method);
  requestHeaders.set("x-admin-search", req.nextUrl.search);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export async function middleware(req: NextRequest) {
  // Exact hostname match only — never a prefix/substring check — so this
  // can never accidentally catch a Vercel preview deployment
  // (*.vercel.app), localhost, or any other unrelated host. 308: matches
  // this file's own existing redirect (the domain-migration cached
  // redirect below) and next/navigation's permanentRedirect() convention
  // used elsewhere in this app — a real permanent redirect, method- and
  // body-preserving. Path + query string are carried through unchanged.
  // Reads the actual `Host` request header, NOT req.nextUrl.hostname —
  // confirmed live during verification that nextUrl.hostname reports
  // "localhost" in Next.js dev mode regardless of the real incoming Host
  // header, which would have made this check silently never fire in any
  // environment where that same quirk applies. The Host header itself is
  // what both curl and a real browser/Vercel actually send.
  // Old domain (dryouthclinic.co.in): every request, including old .aspx
  // pages, images and anything under /api, goes to the resolver route, which
  // answers with one permanent redirect to the right page on the new domain
  // (approved Domain Migration mapping first). See oldSiteRedirect.ts.
  // Single-branch domains (dryouthcliniccoimbatore.com): every path gets one
  // 301 to its matching page here, else the branch page. See branchDomainRedirect.ts.
  const branchHost = branchDomainHostname(req.headers.get("host"));
  if (branchHost) {
    return NextResponse.redirect(
      buildBranchDomainTarget({ canonicalSiteUrl: CANONICAL_SITE_URL, host: branchHost, path: req.nextUrl.pathname, searchParams: req.nextUrl.searchParams }),
      301,
    );
  }

  const oldHost = oldSiteHostname(req.headers.get("host"));
  if (oldHost) {
    // Clone nextUrl (not new URL(.., req.url)) so the rewrite stays an
    // in-app rewrite; a different origin makes Next proxy it over the network.
    // The old path travels in a request header: the rewrite keeps the
    // original query string, so query params set here would not arrive.
    const resolver = req.nextUrl.clone();
    resolver.pathname = OLD_SITE_RESOLVER_PATH;
    const headers = new Headers(req.headers);
    headers.set(OLD_SITE_PATH_HEADER, req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.rewrite(resolver, { request: { headers } });
  }

  if (req.headers.get("host") === WWW_HOSTNAME) {
    return NextResponse.redirect(new URL(req.nextUrl.pathname + req.nextUrl.search, CANONICAL_SITE_URL), 308);
  }

  const { pathname } = req.nextUrl;
  const isAdminPage = pathname.startsWith("/admin");
  const isAdminApi = pathname.startsWith("/api/admin");

  if (isAdminPage || isAdminApi) {
    // Optional network-level restriction, checked before anything else in
    // this block (including the login page itself and the Google OAuth
    // callback — both are still requests FROM the admin's own browser, on
    // the admin's own network, so there's no reason to exempt them). OFF
    // by default: ADMIN_IP_ALLOWLIST unset/empty means unrestricted,
    // exactly today's behavior. A blanket 404 (not a 403 explaining why)
    // for a blocked request — outside the allowed network, this should
    // look like nothing is there at all, not confirm an admin panel
    // exists to probe further. See app/lib/adminIpAllowlist.ts's own
    // comment for why this is env-var-configured rather than DB/UI-driven
    // (so a wrong entry can never lock the admin out with no way back in).
    const allowlist = parseAdminAllowlist(process.env.ADMIN_IP_ALLOWLIST);
    if (!isIpAllowed(getRequestIp(req), allowlist)) {
      return isAdminApi
        ? NextResponse.json({ success: false, message: "Not found" }, { status: 404 })
        : new NextResponse("Not found", { status: 404 });
    }

    if (
      pathname === "/admin/login" || pathname === "/api/admin/login" || pathname === "/api/admin/login/verify" ||
      // Forgot password: reached while logged out by definition.
      pathname === "/admin/forgot-password" || pathname === "/admin/reset-password" ||
      pathname === "/api/admin/password-reset/request" || pathname === "/api/admin/password-reset/confirm"
    ) {
      return withPathname(req);
    }

    // Same exception, same reason as /api/admin/login above — this exact
    // path is only ever reached via Google's own cross-site redirect back
    // from accounts.google.com, which the browser treats as a top-level
    // cross-site navigation. The admin_session cookie is SameSite=Strict
    // (by design, everywhere else) and is withheld on exactly that kind of
    // request, so this blanket check can never see it here regardless of
    // whether the admin is genuinely logged in. Exact-path only — never a
    // prefix/wildcard — so no other /api/admin/* route is affected. The
    // route itself (see its own comment) validates the request through the
    // signed OAuth `state` + double-submit cookie instead, which DOES
    // survive this redirect (SameSite=Lax) and is what actually proves
    // this is a continuation of a genuinely-authenticated /authorize call.
    // Same reason for the Google Business Profile (reviews) callback.
    if (pathname === "/api/admin/google-site-verification/callback" || pathname === "/api/admin/google-business/callback") {
      return withPathname(req);
    }

    const hasSession = await hasValidSignedSession(
      req.cookies.get(ADMIN_COOKIE)?.value
    );

    if (!hasSession) {
      if (isAdminApi) {
        return NextResponse.json(
          { success: false, message: "Unauthorized" },
          { status: 401 }
        );
      }

      // The intended post-login destination used to travel as a
      // ?next=/admin/... query parameter. Confirmed LIVE (via a direct
      // curl through a Zscaler-secured network) that a corporate security
      // gateway was blocking exactly that URL shape — the bare
      // /admin/login loaded fine, but /admin/login?next=%2Fadmin%2F...
      // came back as a Zscaler block page, almost certainly a generic
      // anti-open-redirect heuristic many proxies apply to any
      // next=/redirect=/return_to=-shaped query string, regardless of
      // whether it's actually exploitable (this one always was — the
      // login page itself already validates it's an /admin path — but a
      // corporate proxy has no way to know that). Moving it to a
      // short-lived, path-scoped cookie means the redirect URL is just
      // /admin/login with no query string at all, so there's nothing
      // left for that kind of pattern-matching to trip on. See
      // app/admin/login/page.tsx's getSafeRedirectPath() for the reader.
      const res = NextResponse.redirect(new URL("/admin/login", req.url));
      res.cookies.set(ADMIN_LOGIN_NEXT_COOKIE, pathname, {
        path: "/admin",
        maxAge: 300,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
      return res;
    }

    return withPathname(req);
  }

  // Domain Migration — approved-redirect check, ahead of everything else
  // in the public branch. Exists specifically because app/not-found.tsx's
  // own lookup (Domain Migration Phase 3) doesn't reliably work for old
  // URLs that happen to collide with a single-segment SSG dynamic route
  // (app/(public)/[location]/page.tsx) — a confirmed, pre-existing Next.js
  // 14.2.35 bug where that route's own notFound()/redirect() calls don't
  // propagate a correct HTTP status. Checking here instead means this can
  // never depend on any downstream page's rendering pipeline at all — a
  // hit short-circuits before any of the cookie/attribution work below,
  // since a request about to redirect away doesn't need any of that.
  // Cheap Redis GET, never throws (see redirectCache.ts) — a miss (the
  // overwhelming majority of real page requests) or any Redis hiccup just
  // falls through to normal handling exactly as if this block didn't
  // exist; the not-found.tsx lookup remains a second, Mongo-backed
  // fallback for multi-segment old URLs.
  const cachedRedirect = await getCachedRedirect(normalizeOldUrl(pathname));
  if (cachedRedirect) {
    return NextResponse.redirect(new URL(cachedRedirect, req.url), 308);
  }

  // Booking success page — same confirmed Next.js 14.2.35 bug as the
  // comment above (page-level redirect()/notFound() calls don't reliably
  // set the real HTTP status here either): verified live against a real
  // production build — a plain redirect()/notFound() in
  // app/(public)/book/success/[bookingId]/page.tsx and
  // app/(public)/book/success/page.tsx both returned 200 with no
  // Location header and rendered the wrong content. Handling both cases
  // here instead, mirroring the Domain Migration fix's exact approach,
  // is what actually works.
  //
  // Legacy /book/success/{bookingId} path — kept only for any already-
  // shared/bookmarked old-style link; every current booking flow now
  // navigates straight to a bare /book/success instead (see
  // app/lib/bookingSuccessRedirect.ts's own comment: at least one ad
  // platform's Thank-You-page trigger needs a truly static, exact-match
  // URL, which ruled out even a query param). This legacy redirect still
  // lands on the ?bookingId= shape rather than the cookie — nothing sets
  // the cookie for an old link being opened fresh — and the success page
  // below still accepts that as a fallback, so this keeps working
  // unchanged; 308 (permanent) since the path itself really did move.
  const legacyBookingSuccessMatch = pathname.match(/^\/book\/success\/([^\/]+)$/);
  if (legacyBookingSuccessMatch) {
    const url = req.nextUrl.clone();
    url.pathname = "/book/success";
    url.searchParams.set("bookingId", legacyBookingSuccessMatch[1]);
    return NextResponse.redirect(url, 308);
  }
  // /book/success with nothing real to identify at all (typed by hand, or
  // an incomplete/stale link) — 307 (temporary, this isn't a moved URL)
  // back to the booking form instead of relying on the page's own
  // notFound(). Checks the legacy bookingId query param, the current
  // cookie-based signal (see app/lib/bookingSuccessRedirect.ts), AND a
  // recognized `location` — that last one matters because the URL an ad
  // platform's Thank-You-Page trigger actually targets going forward is
  // exactly "/book/success?location=<branch>" with NO bookingId anywhere
  // (deliberately — see that file's own comment), and at least one
  // platform's own setup flow fetches that URL itself to confirm it
  // resolves before saving the conversion action. Bouncing that straight
  // to /book would fail that check every time even though it's a
  // perfectly legitimate hit; the success page itself renders a real
  // (non-personalized) confirmation for this exact case — see
  // GenericBranchThankYou in app/(public)/book/success/page.tsx.
  if (
    pathname === "/book/success" &&
    !req.nextUrl.searchParams.get("bookingId") &&
    !req.cookies.get(BOOKING_SUCCESS_ID_COOKIE)?.value &&
    !VALID_LOCATIONS.includes((req.nextUrl.searchParams.get("location") || "").toLowerCase())
  ) {
    return NextResponse.redirect(new URL("/book", req.url), 307);
  }

  // There is no separate contact page: /contact (and /contact-us) go to the
  // contact card on the visitor's city page (saved branch, else IP guess), or
  // the homepage clinic section when neither is known. Temporary (307) because the target depends on
  // the visitor's branch. Query strings (UTM tags from ads) are kept.
  if (/^\/contact(?:-us)?\/?$/i.test(pathname)) {
    const branch = (req.cookies.get(LOCATION_COOKIE)?.value || getLocationFromIp(req) || "").toLowerCase();
    const target = req.nextUrl.clone();
    target.pathname = VALID_LOCATIONS.includes(branch) ? `/${branch}` : "/";
    target.hash = "contact";
    return NextResponse.redirect(target, 307);
  }

  // Also carries x-pathname on every public request now (previously only
  // set for /admin routes) — required so app/not-found.tsx (Server
  // Component, no direct access to the failed URL otherwise) can read the
  // path that 404'd and look it up against approved redirect mappings.
  // Also fixes a latent gap: Footer.tsx's city-from-URL detection already
  // reads this same header and was silently falling back to the cookie/
  // default on any public page with a city segment, since the header was
  // never set outside /admin before now.
  const response = withPathname(req);

  // The visitor's branch (LOCATION_COOKIE) drives the navbar, footer, contact
  // details, WhatsApp button and homepage clinic tabs.
  // LOCATION_SOURCE_COOKIE records how it was chosen (see
  // app/lib/branchPreference.ts): "manual" (tapped a clinic), "gps" (precise
  // browser location), "city" (opened a city page) or absent (IP guess). Only an
  // IP guess is re-checked on later visits.
  const cookieOpts = { path: "/", secure: true, sameSite: "lax" as const };
  const savedLocation = req.cookies.get(LOCATION_COOKIE)?.value;
  // The older preferred_location_manual flag (live for about a day) is ignored on
  // purpose: it was mostly set while testing, and kept browsers stuck on one branch.
  const savedSource = req.cookies.get(LOCATION_SOURCE_COOKIE)?.value || "";
  const citySegment = pathname.split("/")[1]?.toLowerCase();
  const onCityPage = !!citySegment && VALID_LOCATIONS.includes(citySegment);
  // Opening a city page (/kochi, /kochi/services/...) saves that branch, but NOT
  // here: Next.js prefetches every
  // city page merely linked from the current page (footer, navbar, location
  // cards), and it strips the prefetch headers before middleware runs, so a
  // prefetch looks exactly like a visit. Saving here switched visitors' branch a
  // few seconds after load with no click. LocationAutoDetect saves it in the
  // browser instead, only when a city page actually renders.

  // IP detection on any public page (most visitors arrive from search or ads on a
  // service or blog page, not "/"). It runs when there is no branch yet, AND on every
  // visit while the branch is itself an IP guess. A guess used to be kept for a
  // year, so someone first seen through an office proxy, VPN or Zscaler (which can
  // appear to be in another city), or who later moved city, stayed on the wrong
  // branch for good. Never overrides a manual, GPS or city-page choice.
  if (!onCityPage && !savedSource) {
    const detectedLocation = getLocationFromIp(req);
    if (detectedLocation && VALID_LOCATIONS.includes(detectedLocation) && detectedLocation !== savedLocation) {
      response.cookies.set(LOCATION_COOKIE, detectedLocation, { ...cookieOpts, maxAge: 60 * 60 * 24 * 365 });
    }
  }

  ensureVisitorId(req, response);
  captureUtmAttribution(req, response);
  captureMigrationMarker(req, response);
  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/admin/:path*",
    // Every public page — needed so a first-time visitor gets a visitor_id
    // regardless of which page they land on first (search/ad traffic rarely
    // enters through "/"). Excludes /api (its own routes read the cookie
    // directly, no need to re-run this), static assets, and Next internals.
    "/((?!api|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?)$).*)",
    // Every path on the OLD domain, so old images and /api links redirect
    // too. Literal host list: keep in sync with OLD_SITE_HOSTNAMES in
    // app/lib/domainMigration/oldSiteRedirect.ts.
    { source: "/:path*", has: [{ type: "host", value: "(?:www\\.)?dryouthclinic\\.co\\.in" }] },
    // Every path on single-branch domains. Literal host list: keep in sync
    // with BRANCH_DOMAINS in app/lib/domainMigration/branchDomainRedirect.ts.
    { source: "/:path*", has: [{ type: "host", value: "(?:www\\.)?dryouthcliniccoimbatore\\.com" }] },
  ],
};
