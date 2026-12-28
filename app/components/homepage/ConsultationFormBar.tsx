'use client';

import { canonicalizeLocation } from '@/app/lib/locationNormalize';
import { useEffect, useRef, useState } from 'react';
import { useLocationChangeVersion } from '@/app/lib/locationChange';
import { useRouter } from 'next/navigation';
import { trackBookingConversion } from '@/app/lib/trackConversion';
import { isValidIndianMobile, INVALID_MOBILE_MESSAGE } from '@/app/lib/phone';
import { useIdempotencyKey } from '@/app/lib/useIdempotencyKey';
import { goToBookingSuccess } from '@/app/lib/bookingSuccessRedirect';

export default function ConsultationFormBar({ data }: { data: any }) {
  const {
    headline = 'Start Your Transformation Today',
    subtext = 'Book your consultation and take the first step towards healthier skin & confident you.',
    services = [],
    cities = [],
    ctaText = 'Book Your Consultation',
  } = data || {};

  const router = useRouter();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [website, setWebsite] = useState('');
  const getIdempotencyKey = useIdempotencyKey();

  // Pre-select the visitor's saved branch (same cookie the top bar and footer
  // use), after mount because this page is cached and shared. Re-read when the
  // branch changes on this page (the location check can replace an IP guess a
  // moment after load), until the visitor picks a city themselves.
  const cityPicked = useRef(false);
  const locationVersion = useLocationChangeVersion();
  useEffect(() => {
    if (cityPicked.current) return;
    const saved = decodeURIComponent(document.cookie.match(/(?:^|; )preferred_location=([^;]+)/)?.[1] || '').toLowerCase();
    if (!saved) return;
    const match = (cities as string[]).find((c) => {
      const key = c.toLowerCase();
      return key === saved || (saved === 'bangalore' && key === 'bengaluru');
    });
    if (match) setCity(match);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationVersion]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !phone || !service || !city) return;
    if (!isValidIndianMobile(phone)) { setError(INVALID_MOBILE_MESSAGE); return; }
    // The branch key (bangalore), not the shown name (Bengaluru).
    const branchKey = canonicalizeLocation(city) || city.toLowerCase();
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/booking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': getIdempotencyKey({ name, phone, service, location: branchKey }),
        },
        body: JSON.stringify({ name, phone, service, location: branchKey, website }),
      });
      const data = await res.json();
      if (data.success) {
        setSent(true);
        trackBookingConversion({
          bookingId: data.bookingId,
          service,
          location: city,
          source: data.source,
          medium: data.medium,
          campaign: data.campaign,
          sourceAccount: data.sourceAccount,
          alreadyProcessed: data.alreadyProcessed,
        });
        // Same post-booking destination as the dedicated /book page's own
        // form (app/(public)/book/Form.tsx) — a real Booking row now
        // exists with this exact ID, so every place that creates one sends
        // the visitor to the same confirmation page instead of stranding
        // them on an inline message with no way back to their booking.
        // Fixed, genuinely static /book/success path (bookingId travels via
        // cookie, not the URL) — see app/lib/bookingSuccessRedirect.ts's
        // own comment for why (an external ad tool's Thank-You-page
        // trigger needs one exact-match URL, which a query param broke).
        goToBookingSuccess(router, data.bookingId, city);
      } else {
        setError(data.message || 'We could not send your request. Please try again, or call the clinic.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-canvas border-y border-line py-10 md:py-12 lg:py-14" id="booking">
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8">
        <div className="bg-white rounded-3xl shadow-[0_12px_35px_rgba(11,37,96,0.08)] ring-1 ring-line p-4 sm:p-5 md:p-6 lg:p-8">
          <div className="grid lg:grid-cols-[0.85fr_2fr] gap-5 md:gap-6 items-center">
            {/* TEXT */}
            <div>
              <p className="font-headline text-primary font-extrabold text-xl md:text-2xl leading-snug">{headline}</p>
              <p className="text-gray-500 text-sm mt-2 leading-relaxed">{subtext}</p>
            </div>

            {/* FORM */}
            {sent ? (
              <div className="text-center py-4">
                <p className="text-green-600 font-bold text-lg">Request received</p>
                <p className="text-gray-500 text-sm mt-1">Our team will contact you to confirm a time.</p>
                <button onClick={() => setSent(false)} className="mt-3 min-h-11 px-4 text-primary text-sm font-semibold underline">
                  Send another request
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="relative grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-3 items-end">
                <div className="absolute -left-[9999px]" aria-hidden="true">
                  <label htmlFor="quick-website">Leave this field empty</label>
                  <input id="quick-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </div>
                {error && (
                  <p role="alert" className="sm:col-span-2 lg:col-span-5 text-red-700 text-sm font-medium">{error}</p>
                )}
                <input
                  type="text"
                  placeholder="Full Name"
                  aria-label="Full name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-12 min-w-0 border border-line-strong rounded-xl px-4 py-3 text-sm text-primary placeholder:text-text focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition"
                  required
                />
                <input
                  type="tel"
                  placeholder="Mobile Number"
                  aria-label="Mobile number"
                  autoComplete="tel-national"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-12 min-w-0 border border-line-strong rounded-xl px-4 py-3 text-sm text-primary placeholder:text-text focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition"
                  required
                />
                {/* aria-label on both — real Lighthouse/axe finding
                    (select-name): neither had any accessible name at all
                    (no <label>, no aria-label), so a screen reader user
                    couldn't tell these two dropdowns apart. The visible
                    "Select Service"/"Select City" placeholder option text
                    isn't enough — it's the CURRENT VALUE readout, not a
                    field label, and disappears entirely once a real
                    option is chosen. */}
                <select
                  aria-label="Select Service"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="min-h-12 min-w-0 border border-line-strong rounded-xl px-4 py-3 text-sm text-text focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition"
                  required
                >
                  <option value="">Select Service</option>
                  {services.map((s: string) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  aria-label="Select City"
                  value={city}
                  onChange={(e) => { cityPicked.current = true; setCity(e.target.value); }}
                  className="min-h-12 min-w-0 border border-line-strong rounded-xl px-4 py-3 text-sm text-text focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition"
                  required
                >
                  <option value="">Select City</option>
                  {cities.map((c: string) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-12 bg-primary text-white px-5 py-3 rounded-xl font-semibold text-sm hover:bg-primary-hover transition-colors disabled:opacity-60 disabled:hover:translate-y-0 whitespace-nowrap flex items-center justify-center gap-2 sm:col-span-2 lg:col-span-1"
                >
                  {loading ? 'Sending...' : ctaText}
                  {!loading && <span>→</span>}
                </button>
              </form>
            )}
          </div>


        </div>
      </div>
    </section>
  );
}
