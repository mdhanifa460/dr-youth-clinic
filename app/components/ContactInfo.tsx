'use client';

import { toTelHref, toDisplayPhone } from '@/app/lib/phone';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MdLocationOn, MdPhone, MdEmail } from 'react-icons/md';
import Link from 'next/link';
import { CITY_SLUGS, LOCATION_COOKIE } from '@/app/lib/footerLinks';
import { locations } from '@/app/data/locations';
import { useBranchContacts } from '@/app/components/SiteConfigContext';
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
// When the branch isn't known (no city in the URL, no clinic picked yet),
// all four clinics are listed instead of falling back to one: a visitor in
// Kochi shouldn't be shown a Chennai address, and Google reads these pages
// before anyone has picked a branch.
const cityFromPath = (pathname: string) => {
  const first = (pathname || '').split('/')[1] || '';
  return CITY_SLUGS.includes(first) ? first : '';
};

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
  const contacts = useBranchContacts();
  // Server HTML only knows the URL; the saved branch is read after mount.
  const [branch, setBranch] = useState(cityFromPath(pathname || ''));
  const initial = branch ? contacts[branch] : undefined;
  const [address, setAddress] = useState(initial?.address || defaultAddress || '');
  const [phone, setPhone] = useState(initial?.phone || defaultPhone || '');
  const locationVersion = useLocationChangeVersion();

  // Branch is worked out from the cookie in the same effect that fetches it, so
  // there's no request at all while the branch is still unknown.
  useEffect(() => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${LOCATION_COOKIE}=([^;]+)`));
    const cookieValue = match ? decodeURIComponent(match[1]) : '';
    const location = cityFromPath(pathname || '') || (CITY_SLUGS.includes(cookieValue) ? cookieValue : '');
    setBranch(location);
    if (!location) return;
    const known = contacts[location];
    if (known) {
      setAddress(known.address || defaultAddress || '');
      setPhone(known.phone || defaultPhone || '');
    }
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
  }, [pathname, locationVersion]);

  const allClinics = CITY_SLUGS.filter((key) => contacts[key]?.phone || contacts[key]?.address);
  const emailItem = defaultEmail && (
    <li>
      <a href={`mailto:${defaultEmail}`} className="flex gap-2.5 text-white/60 text-sm hover:text-white transition">
        <MdEmail className="text-bronze shrink-0 mt-0.5" size={16} />
        {defaultEmail}
      </a>
    </li>
  );

  if (!branch && allClinics.length > 0) {
    return (
      <ul className="space-y-3">
        {allClinics.map((key) => {
          const c = contacts[key];
          return (
            <li key={key} className="flex gap-2.5 text-sm leading-relaxed">
              <MdLocationOn className="text-bronze shrink-0 mt-0.5" size={16} />
              <span className="flex flex-col">
                <Link href={`/${key}`} className="font-semibold text-white/80 hover:text-white transition">
                  {locations[key]?.name ?? key}
                </Link>
                {c.phone && (
                  <a href={toTelHref(c.phone)} className="text-white/60 hover:text-white transition">{toDisplayPhone(c.phone)}</a>
                )}
              </span>
            </li>
          );
        })}
        {emailItem}
      </ul>
    );
  }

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
            {toDisplayPhone(phone)}
          </a>
        </li>
      )}
      {emailItem}
    </ul>
  );
}
