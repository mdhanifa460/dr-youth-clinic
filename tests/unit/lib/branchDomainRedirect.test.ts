import { describe, it, expect } from 'vitest';
import { branchDomainHostname, buildBranchDomainTarget } from '@/app/lib/domainMigration/branchDomainRedirect';

const CANONICAL = 'https://dryouthclinics.com';
const target = (host: string, query = '', path = '/') =>
  buildBranchDomainTarget({ canonicalSiteUrl: CANONICAL, host, path, searchParams: new URLSearchParams(query) });

describe('branchDomainHostname', () => {
  it('matches the Coimbatore domain with or without www, any case, with a port', () => {
    expect(branchDomainHostname('dryouthcliniccoimbatore.com')).toBe('dryouthcliniccoimbatore.com');
    expect(branchDomainHostname('WWW.DryouthClinicCoimbatore.com:443')).toBe('www.dryouthcliniccoimbatore.com');
  });

  it('ignores the main site, the old domain and lookalikes', () => {
    expect(branchDomainHostname('dryouthclinics.com')).toBeNull();
    expect(branchDomainHostname('dryouthclinic.co.in')).toBeNull();
    expect(branchDomainHostname('dryouthcliniccoimbatore.com.evil.example')).toBeNull();
    expect(branchDomainHostname(null)).toBeNull();
  });
});

describe('buildBranchDomainTarget', () => {
  it('sends the domain to the Coimbatore page on the main site', () => {
    const url = new URL(target('dryouthcliniccoimbatore.com'));
    expect(url.origin + url.pathname).toBe('https://dryouthclinics.com/coimbatore');
    expect(url.searchParams.get('migration_source')).toBe('old_domain');
    expect(url.searchParams.get('migration_from')).toBe('dryouthcliniccoimbatore.com');
  });

  it('labels www visits with the bare domain', () => {
    expect(new URL(target('www.dryouthcliniccoimbatore.com')).searchParams.get('migration_from')).toBe('dryouthcliniccoimbatore.com');
  });

  it('keeps ad attribution params and drops other query params', () => {
    const url = new URL(target('dryouthcliniccoimbatore.com', 'utm_source=google&gclid=abc&page_id=12'));
    expect(url.searchParams.get('utm_source')).toBe('google');
    expect(url.searchParams.get('gclid')).toBe('abc');
    expect(url.searchParams.has('page_id')).toBe(false);
  });

  it('sends each old page to its matching page, with or without www', () => {
    const where = (path: string, host = 'dryouthcliniccoimbatore.com') => {
      const u = new URL(target(host, '', path));
      return u.pathname + u.hash;
    };
    expect(where('/')).toBe('/coimbatore');
    expect(where('/about')).toBe('/about');
    expect(where('/contact')).toBe('/coimbatore#contact');
    expect(where('/services')).toBe('/coimbatore/services');
    expect(where('/testimonials')).toBe('/about');
    expect(where('/Services/', 'www.dryouthcliniccoimbatore.com')).toBe('/coimbatore/services');
  });

  it('sends unknown old paths to the branch page', () => {
    const u = new URL(target('dryouthcliniccoimbatore.com', '', '/hair-care-clinic-coimbatore/assets/css/style.css'));
    expect(u.pathname).toBe('/coimbatore');
  });

  it('keeps the contact anchor after the query string', () => {
    expect(target('dryouthcliniccoimbatore.com', 'utm_source=fb', '/contact')).toBe(
      'https://dryouthclinics.com/coimbatore?utm_source=fb&migration_source=old_domain&migration_from=dryouthcliniccoimbatore.com#contact',
    );
  });
});
