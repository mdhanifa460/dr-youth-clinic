import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

let path = '/kochi';
vi.mock('next/navigation', () => ({ usePathname: () => path }));
import BranchWhatsAppLink from '@/app/components/BranchWhatsAppLink';
import { SiteConfigProvider } from '@/app/components/SiteConfigContext';
import { SITE_CONFIG_DEFAULTS } from '@/app/lib/siteConfigTypes';

const html = (p: string, explicitLocation?: string) => {
  path = p;
  return renderToString(
    <SiteConfigProvider
      initial={SITE_CONFIG_DEFAULTS}
      branchContacts={{
        kochi: { address: '', phone: '', whatsapp: '+919037731351' },
        bangalore: { address: '', phone: '', whatsapp: '9980596007' },
        coimbatore: { address: '', phone: '', whatsapp: '' },
      }}
    >
      <BranchWhatsAppLink fallback="9994449535" explicitLocation={explicitLocation}>Chat</BranchWhatsAppLink>
    </SiteConfigProvider>
  );
};

describe('WhatsApp number in server HTML', () => {
  it("a city page opens its own branch's WhatsApp", () => {
    expect(html('/kochi/services/hair')).toContain('https://wa.me/919037731351');
    expect(html('/bangalore')).toContain('https://wa.me/919980596007');
  });
  it('an explicit branch beats the page', () => {
    expect(html('/kochi', 'bangalore')).toContain('wa.me/919980596007');
  });
  it('no known branch, or a branch with no number, keeps the general number', () => {
    expect(html('/about')).toContain('wa.me/919994449535');
    expect(html('/coimbatore')).toContain('wa.me/919994449535');
  });
});
