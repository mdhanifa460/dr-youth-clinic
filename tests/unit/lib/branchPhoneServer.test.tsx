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

describe('footer contact with no known branch', () => {
  const all = {
    chennai: { address: 'Anna Nagar', phone: '99944 49535' },
    bangalore: { address: 'Kalyan Nagar', phone: '90000 11111' },
    coimbatore: { address: 'Malumichampatti', phone: '63837 02257' },
    kochi: { address: 'Vyttila', phone: '90377 31351' },
  };
  const footer = (p: string) => {
    path = p;
    return renderToString(
      <SiteConfigProvider initial={SITE_CONFIG_DEFAULTS} branchContacts={all}>
        <ContactInfo defaultPhone="99944 49535" defaultAddress="Anna Nagar" defaultEmail="admin@dryouthclinics.com" />
      </SiteConfigProvider>
    );
  };
  it('lists every clinic, not just Chennai', () => {
    const out = footer('/');
    for (const city of ['Chennai', 'Bangalore', 'Coimbatore', 'Kochi']) expect(out).toContain(city);
    expect(out).toContain('tel:+919037731351');
    expect(out).toContain('tel:+916383702257');
    expect(out).not.toContain('Anna Nagar');
    expect(out).toContain('admin@dryouthclinics.com');
  });
  it('a city page still shows only that branch', () => {
    const out = footer('/coimbatore');
    expect(out).toContain('Malumichampatti');
    expect(out).not.toContain('Vyttila');
    expect(out).not.toContain('tel:+919037731351');
  });
});
