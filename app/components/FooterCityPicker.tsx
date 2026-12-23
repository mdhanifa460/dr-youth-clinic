'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { locations } from '@/app/data/locations';
import { useSiteConfig } from '@/app/components/SiteConfigContext';
import { resolveFooterLocation, switchCityPath, CITY_SLUGS, LOCATION_COOKIE } from '@/app/lib/footerLinks';
import { saveBranch } from '@/app/lib/branchPreference';
import { useLocationChangeVersion } from '@/app/lib/locationChange';

// "Your clinic" in the footer: shows which branch the footer's procedure
// links, address and phone are for, and lets the visitor change it. Before
// this, the only way to change a wrong guess (an internet provider that
// looks like it's in another city, or a city page opened earlier) was the
// homepage clinic tabs. A choice here is "manual": nothing automatic
// replaces it (see app/lib/branchPreference.ts).
export default function FooterCityPicker() {
  const pathname = usePathname() || '';
  const router = useRouter();
  const { homepageBranch } = useSiteConfig();
  const [city, setCity] = useState(() => resolveFooterLocation(pathname, '', homepageBranch));
  const locationVersion = useLocationChangeVersion();

  useEffect(() => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${LOCATION_COOKIE}=([^;]+)`));
    setCity(resolveFooterLocation(pathname, match ? decodeURIComponent(match[1]) : '', homepageBranch));
  }, [pathname, homepageBranch, locationVersion]);

  const choose = (key: string) => {
    if (!CITY_SLUGS.includes(key)) return;
    setCity(key);
    saveBranch(key, 'manual');
    const target = switchCityPath(pathname, key);
    if (target && target !== pathname) router.push(target);
  };

  return (
    <div className="mb-5">
      <label htmlFor="footer-city" className="block text-white/60 text-xs mb-1.5">Your clinic</label>
      <select
        id="footer-city"
        value={city}
        onChange={(e) => choose(e.target.value)}
        className="w-full max-w-[200px] bg-white/10 text-white text-sm rounded-lg px-3 py-2 border border-white/20 focus:outline-none focus:ring-2 focus:ring-white/40"
      >
        {CITY_SLUGS.filter((k) => locations[k]).map((k) => (
          <option key={k} value={k} className="text-gray-900">{locations[k].name}</option>
        ))}
      </select>
    </div>
  );
}
