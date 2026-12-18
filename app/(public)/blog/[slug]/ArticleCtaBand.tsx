'use client';

import Link from 'next/link';
import { Sparkles, Calendar, MessageCircle, MapPin } from 'lucide-react';
import { locations } from '@/app/data/locations';
import { useBranchWhatsApp, toWaLink } from '@/app/lib/useBranchWhatsApp';

export default function ArticleCtaBand({
  consultationFree,
  consultationCta,
  publicWhatsApp,
  location,
}: {
  consultationFree: boolean;
  consultationCta: string;
  publicWhatsApp?: string;
  /** Set on a city's copy of the post: link that clinic only. */
  location?: string;
}) {
  const clinics = location && locations[location] ? [[location, locations[location]] as const] : Object.entries(locations);
  // Branch-aware — /blog isn't location-scoped, resolves from pathname/
  // cookie detection only, same as MobileStickyBar/TopBar/Footer.
  const branchWhatsApp = useBranchWhatsApp(publicWhatsApp || '');
  const waHref = branchWhatsApp ? toWaLink(branchWhatsApp) : null;

  return (
    <section className="bg-primary py-14">
      <div className="max-w-2xl mx-auto px-6 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-champagne mb-3">Take the Next Step</p>
        <h2 className="text-2xl md:text-3xl font-headline font-extrabold text-white mb-3">Still Not Sure?</h2>
        <p className="text-white/60 text-sm mb-8 max-w-md mx-auto">
          Get a personalised recommendation, book a {consultationFree ? 'free ' : ''}consultation, or talk to a doctor directly — whichever helps you decide.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link href="/skin-quiz" className="inline-flex items-center gap-2 bg-white/10 text-white border border-white/20 px-6 py-3.5 rounded-2xl font-semibold text-sm hover:bg-white/20 transition">
            <Sparkles size={15} /> Start Clinical Intake
          </Link>
          <Link href={location ? `/book?location=${location}` : '/book'} className="inline-flex items-center gap-2 bg-champagne text-primary px-6 py-3.5 rounded-2xl font-extrabold text-sm hover:-translate-y-0.5 transition shadow-lg">
            <Calendar size={15} /> {consultationCta}
          </Link>
          {waHref && (
            <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 bg-white/10 text-white border border-white/20 px-6 py-3.5 rounded-2xl font-semibold text-sm hover:bg-white/20 transition">
              <MessageCircle size={15} /> Talk to Doctor
            </a>
          )}
        </div>
        <nav aria-label="Our clinics" className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {clinics.map(([key, clinic]) => (
            <Link key={key} href={`/${key}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white/80 underline-offset-4 hover:text-white hover:underline">
              <MapPin size={14} aria-hidden="true" /> {clinic.name} clinic
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
