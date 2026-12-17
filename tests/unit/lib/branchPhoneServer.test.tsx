import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

let path = '/kochi';
vi.mock('next/navigation', () => ({ usePathname: () => path }));
import BranchPhoneLink from '@/app/components/BranchPhoneLink';
import ContactInfo from '@/app/components/ContactInfo';
import { SiteConfigProvider } from '@/app/components/SiteConfigContext';
import { SITE_CONFIG_DEFAULTS } from '@/app/lib/siteConfigTypes';

const html = (p: string) => {
  path = p;
  return renderToString(
    <SiteConfigProvider initial={SITE_CONFIG_DEFAULTS} branchContacts={{ kochi: { address: 'Vyttila', phone: '90377 31351' } }}>
      <BranchPhoneLink fallback="99944 49535" /><ContactInfo defaultPhone="99944 49535" defaultAddress="Chennai" />
    </SiteConfigProvider>
  );
};

describe('phone numbers in server HTML', () => {
  it('a city page shows only its branch number and address', () => {
    const out = html('/kochi/services/hair');
    expect(out).toContain('tel:+919037731351');
    expect(out).toContain('Vyttila');
    expect(out).not.toContain('99944');
  });
  it('a page with no known branch keeps the general number', () => {
    expect(html('/about')).toContain('tel:+919994449535');
  });
});
