import { describe, it, expect } from 'vitest';
import { branchDomainHostname, buildBranchDomainTarget } from '@/app/lib/domainMigration/branchDomainRedirect';

const CANONICAL = 'https://dryouthclinics.com';
const target = (host: string, query = '') =>
  buildBranchDomainTarget({ canonicalSiteUrl: CANONICAL, host, searchParams: new URLSearchParams(query) });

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
});
