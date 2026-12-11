// Permanent (301) redirects for single-branch domains that now live on the
// main site, e.g. dryouthcliniccoimbatore.com -> dryouthclinics.com/coimbatore.
//
// Each known page of the old branch site goes to its closest page here
// (BRANCH_DOMAIN_PAGES); any other path goes to the branch page, which beats
// a same-path 404. Campaign/click params are kept so ads pointing at the old
// domain still attribute correctly.
//
// Edge-safe (no Node-only imports): middleware.ts imports this file.
// Keep the host list in sync with the literal host matcher in middleware.ts
// `config.matcher` (Next requires that matcher to be a literal).

export const BRANCH_DOMAINS: Record<string, string> = {
  'dryouthcliniccoimbatore.com': '/coimbatore',
  'www.dryouthcliniccoimbatore.com': '/coimbatore',
};

// Old page path -> new page, per bare domain. Paths are matched lower-cased
// without a trailing slash. Taken from a crawl of the live old site on
// 2026-12-11: it had exactly these 5 pages (no sitemap.xml); the treatments
// were all listed on /services, with no page of their own.
export const BRANCH_DOMAIN_PAGES: Record<string, Record<string, string>> = {
  'dryouthcliniccoimbatore.com': {
    '/': '/coimbatore',
    '/about': '/about',
    '/contact': '/coimbatore#contact',
    '/services': '/coimbatore/services',
    '/testimonials': '/about', // the About page carries the patient testimonials
  },
};

const KEPT_PARAM = /^utm_/i;
const KEPT_CLICK_IDS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid'];

// Host header may carry a port; compare the bare, lower-cased hostname.
export function branchDomainHostname(hostHeader: string | null | undefined): string | null {
  if (!hostHeader) return null;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, '');
  return host in BRANCH_DOMAINS ? host : null;
}

export function buildBranchDomainTarget(opts: {
  canonicalSiteUrl: string;
  host: string;
  path?: string;
  searchParams: URLSearchParams;
}): string {
  const bare = opts.host.replace(/^www\./, '');
  const path = (opts.path || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const mapped = BRANCH_DOMAIN_PAGES[bare]?.[path];
  // Built on the canonical origin only, so neither table can send anyone off-site.
  const target = new URL(mapped || BRANCH_DOMAINS[opts.host], new URL(opts.canonicalSiteUrl).origin);
  opts.searchParams.forEach((v, k) => {
    if (KEPT_PARAM.test(k) || KEPT_CLICK_IDS.includes(k.toLowerCase())) target.searchParams.append(k, v);
  });
  // Existing old-domain attribution convention (app/lib/migrationAttribution.ts).
  target.searchParams.set('migration_source', 'old_domain');
  target.searchParams.set('migration_from', bare);
  return target.toString();
}
