// Permanent (301) redirects for single-branch domains that now live on the
// main site, e.g. dryouthcliniccoimbatore.com -> dryouthclinics.com/coimbatore.
//
// Every path on such a domain goes to its branch page: the old branch site's
// own page structure has no counterpart here, and sending a visitor (or
// Google) to the branch page beats a same-path 404. Campaign/click params
// are kept so ads pointing at the old domain still attribute correctly.
//
// Edge-safe (no Node-only imports): middleware.ts imports this file.
// Keep the host list in sync with the literal host matcher in middleware.ts
// `config.matcher` (Next requires that matcher to be a literal).

export const BRANCH_DOMAINS: Record<string, string> = {
  'dryouthcliniccoimbatore.com': '/coimbatore',
  'www.dryouthcliniccoimbatore.com': '/coimbatore',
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
  searchParams: URLSearchParams;
}): string {
  const target = new URL(BRANCH_DOMAINS[opts.host], new URL(opts.canonicalSiteUrl).origin);
  opts.searchParams.forEach((v, k) => {
    if (KEPT_PARAM.test(k) || KEPT_CLICK_IDS.includes(k.toLowerCase())) target.searchParams.append(k, v);
  });
  // Existing old-domain attribution convention (app/lib/migrationAttribution.ts).
  target.searchParams.set('migration_source', 'old_domain');
  target.searchParams.set('migration_from', opts.host.replace(/^www\./, ''));
  return target.toString();
}
