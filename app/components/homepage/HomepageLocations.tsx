'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import ImageWithFallback from '@/app/components/media/ImageWithFallback';
import {
  MapPin, Clock, Phone, ChevronRight,
  Users, Navigation, CalendarCheck, LayoutGrid, LocateFixed,
} from 'lucide-react';
import { locations } from '@/app/data/locations';
import { linkLabel, LINK_LABEL_DEFAULTS } from '@/app/lib/homepageLinkLabels';
import { toTelHref } from '@/app/lib/phone';
import { useLocationChangeVersion } from '@/app/lib/locationChange';
import { saveBranch, nearestClinic, readCookie } from '@/app/lib/branchPreference';

const CITY_KEY: Record<string, string> = {
  Chennai: 'chennai',
  Bengaluru: 'bangalore',
  Bangalore: 'bangalore',
  Coimbatore: 'coimbatore',
  Kochi: 'kochi',
};
const toCityKey = (city: string) => CITY_KEY[city] ?? city.toLowerCase();

// ── Open/closed calculator (IST) ─────────────────────────────────────────────
function getOpenStatus(hours: { day: string; hours: string }[]): { isOpen: boolean; text: string } {
  try {
    const ist  = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const day  = ist.getDay();
    const mins = ist.getHours() * 60 + ist.getMinutes();
    const dayLabel = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][day];

    for (const slot of hours) {
      const s = slot.day.toLowerCase();
      const covers =
        s.includes(dayLabel) ||
        (day >= 1 && day <= 6 && (s.includes('monday - saturday') || s.includes('monday–saturday') || s.includes('mon - sat'))) ||
        (day >= 1 && day <= 5 && (s.includes('monday - friday') || s.includes('mon - fri')));
      if (!covers) continue;

      if (/closed/i.test(slot.hours))      return { isOpen: false, text: 'Closed Today' };
      if (/appointment/i.test(slot.hours)) return { isOpen: true,  text: 'By Appointment' };

      const m = slot.hours.match(/(\d+):(\d+)\s*(AM|PM)\s*[-–]\s*(\d+):(\d+)\s*(AM|PM)/i);
      if (!m) continue;
      const toM = (h: number, mn: number, p: string) => {
        let hr = h;
        if (p.toUpperCase() === 'PM' && hr !== 12) hr += 12;
        if (p.toUpperCase() === 'AM' && hr === 12) hr = 0;
        return hr * 60 + mn;
      };
      const open  = toM(+m[1], +m[2], m[3]);
      const close = toM(+m[4], +m[5], m[6]);
      if (mins >= open && mins < close) return { isOpen: true,  text: 'Open Now' };
      if (mins < open)                  return { isOpen: false, text: `Opens at ${+m[1]}:${m[2]} ${m[3].toUpperCase()}` };
      return { isOpen: false, text: 'Closed' };
    }
  } catch {}
  return { isOpen: false, text: 'Closed' };
}

// ── Location thumbnail ────────────────────────────────────────────────────────

export default function HomepageLocations({ data }: { data: any }) {
  const {
    headline      = 'Our Locations',
    subheadline   = 'Advanced skin & hair care treatments. Expert doctors. Multiple locations to serve you better.',
    cities        = [],
    _doctorCountByCity = {},
    _embeds       = {},
    _detectedCity = '',
    viewAllText,
  } = data || {};

  const availableKeys = (cities as string[]).map(toCityKey);
  const detectedKey = toCityKey(_detectedCity);
  // No branch known yet (no saved clinic, no detected city): show every clinic
  // rather than defaulting to the first one, so nobody outside Chennai is
  // handed Chennai's address and Google sees all four branches here.
  const initialKey = availableKeys.includes(detectedKey) ? detectedKey : '';

  const [activeKey, setActiveKey] = useState<string>(initialKey);
  const [autoDetected, setAutoDetected] = useState(availableKeys.includes(detectedKey));

  // This page is cached and shared, so the server can't pick the visitor's city.
  // Their saved branch is read here instead, and again whenever it changes on this
  // page (the site-wide GPS check in LocationAutoDetect, or a tap below).
  const locationVersion = useLocationChangeVersion();
  useEffect(() => {
    const chosen = toCityKey(readCookie('preferred_location'));
    if (availableKeys.includes(chosen)) {
      setActiveKey(chosen);
      setAutoDetected(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationVersion]);

  // Open/closed depends on the visitor's current time, and this page is cached,
  // so it's only worked out in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Only on request: asking on page load showed a permission prompt to every new
  // visitor. The silent check for visitors who already allowed location runs on
  // every page in LocationAutoDetect. A tap here always applies, even over a
  // clinic picked earlier, because the visitor asked for it.
  const [locating, setLocating] = useState(false);
  const locateNearestClinic = () => {
    if (!navigator?.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const { key } = nearestClinic(coords.latitude, coords.longitude, availableKeys);
        setActiveKey(key);
        saveBranch(key, 'gps');
        setAutoDetected(true);
        setLocating(false);
      },
      () => setLocating(false),
      { timeout: 6000, maximumAge: 300_000 },
    );
  };

  const loc          = activeKey ? locations[activeKey] : undefined;
  const embed        = _embeds[activeKey] ?? {};
  const ci           = embed.clinicInfo;

  const address      = ci?.address      || loc?.address      || '';
  const phone        = ci?.phone        || loc?.phone        || '';
  const hours        = ci?.hours?.length ? ci.hours : (loc?.hours ?? []);
  const doctorCount  = _doctorCountByCity[activeKey] ?? 0;

  const embedUrl     = embed.mapEmbedUrl || loc?.map || '';
  const directionsUrl = embed.googleMapsUrl ||
    (address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}` : '#');
  const heroImg      = embed.heroImageUrl || '';
  const openStatus   = getOpenStatus(hours);

  // Only location-specific figures here — clinic-wide patient count and
  // Google rating are already stated once in StatsBar right after the hero;
  // this used to restate both with different numbers than StatsBar, which
  // read as inconsistent rather than reassuring.
  const STATS = [
    { value: String(cities.length || 4), label: 'Clinics', icon: MapPin },
  ];

  return (
    <section id="contact" className="py-14 md:py-20 bg-canvas">
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8">

        {/* ── Section header ── */}
        <div className="text-center mb-10">
          <p className="text-xs font-bold tracking-[0.2em] uppercase text-bronze flex items-center justify-center gap-2 mb-3">
            <MapPin size={13} /> OUR LOCATIONS
          </p>
          <h2 className="text-3xl md:text-4xl font-headline font-extrabold text-primary leading-tight mb-3">
            {headline}
          </h2>
          <p className="text-gray-500 text-sm max-w-xl mx-auto leading-relaxed">{subheadline}</p>
        </div>

        {/* ── 3-column grid ── */}
        <div className="grid md:grid-cols-[280px_1fr_300px] gap-4 lg:gap-5 items-stretch min-h-[420px]">

          {/* ── LEFT: city list ── */}
          <div className="bg-white rounded-3xl shadow-sm ring-1 ring-line overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Select a location</p>
              {/* Always offered: an IP guess can be wrong, and GPS is how a visitor fixes it. */}
              <button type="button" onClick={() => locateNearestClinic()} disabled={locating} className="min-h-11 flex items-center gap-1 text-xs font-semibold text-primary underline underline-offset-2 disabled:opacity-60">
                <LocateFixed size={12} /> {locating ? 'Locating…' : autoDetected ? 'Not right? Use my location' : 'Near me'}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
              {cities.map((city: string, i: number) => {
                const key    = toCityKey(city);
                const cloc   = locations[key];
                const cembed = _embeds[key] ?? {};
                const cci    = cembed.clinicInfo;
                const chours = cci?.hours?.length ? cci.hours : (cloc?.hours ?? []);
                const status = getOpenStatus(chours);
                const cdoc    = _doctorCountByCity[key] ?? 0;
                const active = activeKey === key;

                return (
                  <button
                    key={i}
                    onClick={() => { setActiveKey(key); saveBranch(key, 'manual'); }}
                    className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all group ${
                      active ? 'bg-sand border-l-[3px] border-primary' : 'hover:bg-gray-50 border-l-[3px] border-transparent'
                    }`}
                  >
                    {/* Thumbnail */}
                    <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-gray-100">
                      <ImageWithFallback
                        src={cembed.heroImageUrl}
                        alt={city}
                        width={56}
                        height={56}
                        className="object-cover w-full h-full"
                        fallback={
                          <div className="w-full h-full bg-sand flex items-center justify-center">
                            <MapPin size={18} className="text-bronze" aria-hidden="true" />
                          </div>
                        }
                      />
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <MapPin size={11} className="text-bronze shrink-0" />
                        <span className={`font-bold text-sm truncate ${active ? 'text-primary' : 'text-gray-800'}`}>{city}</span>
                      </div>
                      <div className="flex items-center gap-1.5 mb-1">
                        {mounted && (
                          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                            status.isOpen ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                          }`}>
                            {status.text}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-text-secondary">
                        {cdoc > 0 ? `${cdoc} ${cdoc === 1 ? 'doctor' : 'doctors'}` : 'View clinic'}
                      </p>
                    </div>

                    <ChevronRight size={14} className={`shrink-0 transition-colors ${active ? 'text-primary' : 'text-gray-300 group-hover:text-gray-500'}`} />
                  </button>
                );
              })}
            </div>
            {activeKey && <div className="p-4 border-t border-gray-50">
              <Link
                href={`/${activeKey}`}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border border-primary/20 text-primary text-xs font-bold hover:bg-primary hover:text-white transition-all"
              >
                <LayoutGrid size={13} /> {linkLabel(viewAllText, LINK_LABEL_DEFAULTS.locationsViewAll, { city: loc?.name ?? activeKey })}
              </Link>
            </div>}
          </div>

          {/* ── Branch not known yet: every clinic, side by side ── */}
          {!activeKey && (
            <div className="md:col-span-2 grid sm:grid-cols-2 gap-4">
              {cities.map((city: string) => {
                const key    = toCityKey(city);
                const cloc   = locations[key];
                const cci    = (_embeds[key] ?? {}).clinicInfo;
                const caddr  = cci?.address || cloc?.address || '';
                const cphone = cci?.phone || cloc?.phone || '';
                const chours = cci?.hours?.length ? cci.hours : (cloc?.hours ?? []);
                const cdir   = (_embeds[key] ?? {}).googleMapsUrl ||
                  (caddr ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(caddr)}` : '');
                return (
                  <div key={key} className="bg-white rounded-3xl shadow-sm ring-1 ring-line p-5 flex flex-col gap-3">
                    <h3 className="font-bold text-primary text-base leading-tight">
                      <Link href={`/${key}`} className="hover:underline">DR Youth Clinic — {cloc?.name ?? city}</Link>
                    </h3>
                    <div className="space-y-2 text-sm">
                      {caddr && (
                        <div className="flex gap-2.5 text-gray-600">
                          <MapPin size={14} className="text-bronze shrink-0 mt-0.5" />
                          <span className="leading-snug">{caddr}</span>
                        </div>
                      )}
                      {chours[0] && (
                        <div className="flex gap-2.5 text-gray-600 items-center">
                          <Clock size={14} className="text-bronze shrink-0" />
                          <span>{chours[0].hours}</span>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-auto">
                      {cdir && (
                        <a href={cdir} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 bg-primary text-white text-xs font-bold py-2.5 rounded-xl hover:bg-primary-hover transition">
                          <Navigation size={12} /> Directions
                        </a>
                      )}
                      {cphone && (
                        <a href={toTelHref(cphone)} className="flex items-center justify-center gap-1.5 border border-primary text-primary text-xs font-bold py-2.5 rounded-xl hover:bg-canvas transition">
                          <Phone size={12} /> Call
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── MIDDLE: map iframe ── */}
          {activeKey && <div className="hidden md:block bg-white rounded-3xl shadow-sm ring-1 ring-line overflow-hidden">
            {embedUrl ? (
              <iframe
                key={activeKey}
                src={embedUrl}
                width="100%"
                height="100%"
                style={{ border: 0, display: 'block', minHeight: '420px' }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
                title={`DR Youth Clinic ${loc?.name ?? activeKey} map`}
              />
            ) : (
              <div className="h-full min-h-[420px] flex flex-col items-center justify-center bg-gradient-to-br from-line to-[#c5d9ef] gap-3">
                <MapPin size={32} className="text-primary/30" />
                <p className="text-primary/50 text-sm font-semibold">Map not configured</p>
                <p className="text-gray-500 text-xs">Add embed URL in Admin → Locations</p>
              </div>
            )}
          </div>}

          {/* ── RIGHT: detail card ── */}
          {activeKey && (loc || address) && (
            <div className="bg-white rounded-3xl shadow-sm ring-1 ring-line overflow-hidden flex flex-col">
              {/* Hero image */}
              <div className="relative h-44 w-full shrink-0">
                <ImageWithFallback
                  src={heroImg}
                  alt={`DR Youth Clinic ${loc?.name ?? activeKey}`}
                  fill
                  className="object-cover"
                  fallback={
                    <div className={`w-full h-full bg-primary flex items-center justify-center`}>
                      <p className="text-white font-bold text-xl tracking-wide">DR Youth Clinic</p>
                    </div>
                  }
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
                <span className="absolute bottom-3 left-4 text-white text-xs font-bold bg-black/30 backdrop-blur-sm px-3 py-1 rounded-full">
                  {loc?.name ?? activeKey}
                </span>
              </div>

              <div className="flex-1 flex flex-col p-5 gap-4">
                {/* Title + rating */}
                <div>
                  <h3 className="font-bold text-primary text-base leading-tight mb-1">
                    DR Youth Clinic — {loc?.name ?? activeKey}
                  </h3>
                  {embed.googleMapsUrl && (
                    <a href={embed.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-secondary hover:underline">
                      Read our reviews on Google
                    </a>
                  )}
                </div>

                {/* Info rows */}
                <div className="space-y-2.5 text-sm">
                  {address && (
                    <div className="flex gap-2.5 text-gray-600">
                      <MapPin size={14} className="text-bronze shrink-0 mt-0.5" />
                      <span className="leading-snug">{address}</span>
                    </div>
                  )}
                  {hours[0] && (
                    <div className="flex gap-2.5 text-gray-600 items-center">
                      <Clock size={14} className="text-bronze shrink-0" />
                      <span>{hours[0].hours}</span>
                      {mounted && (
                        <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${
                          openStatus.isOpen ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                        }`}>
                          {openStatus.text}
                        </span>
                      )}
                    </div>
                  )}
                  {doctorCount > 0 && (
                    <div className="flex gap-2.5 text-gray-600 items-center">
                      <Users size={14} className="text-bronze shrink-0" />
                      <span>{doctorCount} {doctorCount === 1 ? 'doctor' : 'doctors'} at this clinic</span>
                    </div>
                  )}
                </div>

                {/* CTAs */}
                <div className="flex flex-col gap-2 mt-auto">
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1.5 bg-primary text-white text-xs font-bold py-2.5 rounded-xl hover:bg-primary-hover transition"
                    >
                      <Navigation size={12} /> Get Directions
                    </a>
                    <a
                      href={toTelHref(phone) || '/book'}
                      className="flex items-center justify-center gap-1.5 border border-primary text-primary text-xs font-bold py-2.5 rounded-xl hover:bg-canvas transition"
                    >
                      <Phone size={12} /> Call Now
                    </a>
                  </div>
                  <Link
                    href="/book"
                    className="flex items-center justify-center gap-2 bg-champagne text-primary text-sm font-bold py-3 rounded-xl hover:bg-[#e69910] transition"
                  >
                    <CalendarCheck size={14} /> Book Consultation
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Stats bar ── */}
        <div className="mt-5 bg-white rounded-3xl shadow-sm ring-1 ring-line px-6 py-5">
          <div className="flex justify-center">
            {STATS.map(({ value, label, icon: Icon }, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sand flex items-center justify-center shrink-0">
                  <Icon size={16} className="text-primary" />
                </div>
                <div>
                  <p className="font-extrabold text-primary text-base leading-none">{value}</p>
                  <p className="text-xs text-text-secondary mt-0.5 leading-tight">{label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </section>
  );
}
