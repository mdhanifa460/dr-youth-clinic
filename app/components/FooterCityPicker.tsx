'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { locations } from '@/app/data/locations';
import { switchCityPath, CITY_SLUGS, LOCATION_COOKIE } from '@/app/lib/footerLinks';
import { nearestClinic, saveBranch } from '@/app/lib/branchPreference';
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
  // Empty until a branch is known (city page or saved choice): the footer then
  // lists every clinic, so the picker mustn't claim one of them is "yours".
  const known = (pathname: string, cookie: string) => {
    const first = pathname.split('/')[1] || '';
    if (CITY_SLUGS.includes(first)) return first;
    return CITY_SLUGS.includes(cookie) ? cookie : '';
  };
  const [city, setCity] = useState(() => known(pathname, ''));
  const locationVersion = useLocationChangeVersion();

  useEffect(() => {
    const match = document.cookie.match(new RegExp(`(?:^|; )${LOCATION_COOKIE}=([^;]+)`));
    setCity(known(pathname, match ? decodeURIComponent(match[1]) : ''));
  }, [pathname, locationVersion]);

  const go = (key: string, source: 'manual' | 'gps') => {
    if (!CITY_SLUGS.includes(key)) return;
    setCity(key);
    saveBranch(key, source);
    const target = switchCityPath(pathname, key);
    if (target && target !== pathname) router.push(target);
  };
  const choose = (key: string) => go(key, 'manual');

  // Only on a tap: the browser asks for permission then, never on page load.
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState('');
  const useMyLocation = () => {
    setLocateError('');
    if (!navigator?.geolocation) { setLocateError('Location isn\u2019t available on this device. Pick your clinic above.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        go(nearestClinic(coords.latitude, coords.longitude, CITY_SLUGS).key, 'gps');
      },
      () => {
        setLocating(false);
        setLocateError('Couldn\u2019t get your location. Allow location for this site, or pick your clinic above.');
      },
      { timeout: 10000, maximumAge: 300_000 },
    );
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
        {!city && <option value="" disabled className="text-gray-900">Choose your clinic</option>}
        {CITY_SLUGS.filter((k) => locations[k]).map((k) => (
          <option key={k} value={k} className="text-gray-900">{locations[k].name}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={useMyLocation}
        disabled={locating}
        className="mt-2 block text-xs text-white/70 hover:text-white underline underline-offset-2 disabled:opacity-60"
      >
        {locating ? 'Finding your nearest clinic…' : '📍 Use my location'}
      </button>
      {locateError && <p className="mt-1 text-xs text-amber-300" role="status">{locateError}</p>}
    </div>
  );
}
