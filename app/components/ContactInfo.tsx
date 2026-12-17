'use client';

import { toTelHref } from '@/app/lib/phone';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MdLocationOn, MdPhone, MdEmail } from 'react-icons/md';
import { resolveFooterLocation, LOCATION_COOKIE } from '@/app/lib/footerLinks';
import { useBranchContacts, useSiteConfig } from '@/app/components/SiteConfigContext';
import { useLocationChangeVersion } from '@/app/lib/locationChange';
import { fetchBranchJson } from '@/app/lib/branchFetch';

// The Footer's "Contact Us" address/phone used to be one fixed value for
// every visitor (whatever an admin typed into Homepage → Footer — Chennai
// by default), regardless of which branch they were actually looking at.
// Same fix, same reasoning, as FooterLinks.tsx: resolve the visitor's
// branch client-side (usePathname() first, refined by the
// preferred_location cookie post-mount — identical to Navbar.tsx's
// already-proven pattern, no hydration mismatch since the URL-based first
// value is identical on server and client), then fetch that branch's own
// address/phone from app/api/branch-contact. The admin-configured
// defaults (props) are the fallback for a location with nothing of its
// own set, AND what's shown for the one render before the fetch resolves.
export default function ContactInfo({
  defaultAddress,
  defaultPhone,
  defaultEmail,
}: {
  defaultAddress?: string;
  defaultPhone?: string;
  defaultEmail?: string;
}) {
  const pathname = usePathname();
  const { homepageBranch } = useSiteConfig();
  const contacts = useBranchContacts();
  // Server HTML already shows the page's own branch, not the general number.
  const initial = contacts[resolveFooterLocation(pathname || '', '', homepageBranch)];
  const [address, setAddress] = useState(initial?.address || defaultAddress || '');
  const [phone, setPhone] = useState(initial?.phone || defaultPhone || '');
  const locationVersion = useLocationChangeVersion();

  // Branch is worked out from the cookie in the same effect that fetches it, so
  // there's no first request for the default branch before the cookie is read.
  useEffect(() => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${LOCATION_COOKIE}=([^;]+)`));
    const cookieValue = match ? decodeURIComponent(match[1]) : '';
    const location = resolveFooterLocation(pathname, cookieValue, homepageBranch);
    let cancelled = false;
    fetchBranchJson(`/api/branch-contact?location=${location}`)
      .then((d) => {
        if (cancelled || !d.success) return;
        setAddress(d.data.address || defaultAddress || '');
        setPhone(d.data.phone || defaultPhone || '');
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, homepageBranch, locationVersion]);

  return (
    <ul className="space-y-4">
      {address && (
        <li className="flex gap-2.5 text-white/60 text-sm leading-relaxed">
          <MdLocationOn className="text-bronze shrink-0 mt-0.5" size={16} />
          <span>{address}</span>
        </li>
      )}
      {phone && (
        <li>
          <a href={toTelHref(phone)} className="flex gap-2.5 text-white/60 text-sm hover:text-white transition">
            <MdPhone className="text-bronze shrink-0 mt-0.5" size={16} />
            {phone}
          </a>
        </li>
      )}
      {defaultEmail && (
        <li>
          <a href={`mailto:${defaultEmail}`} className="flex gap-2.5 text-white/60 text-sm hover:text-white transition">
            <MdEmail className="text-bronze shrink-0 mt-0.5" size={16} />
            {defaultEmail}
          </a>
        </li>
      )}
    </ul>
  );
}
