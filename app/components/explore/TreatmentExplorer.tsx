'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, PlayCircle, Sparkles } from 'lucide-react';
import FocalImage from '@/app/components/media/FocalImage';
import { CITY_SLUGS, LOCATION_COOKIE } from '@/app/lib/footerLinks';
import { locations } from '@/app/data/locations';
import { t, type Lang } from '@/app/data/treatmentsHowItWorks';
import { EXPLORER_COPY } from '@/app/data/exploreTreatments';
import type { ExploreCatalogue } from '@/app/lib/exploreCatalogue';

const ALL = '__all';

/** Chapter id per treatment id, for the "How it works" link (empty when that page is off). */
export type HowItWorksLinks = Record<string, string>;

/**
 * Treatment discovery: category and concern filters over the existing
 * catalogue. The full list is server-rendered (crawlable, works without JS);
 * filtering happens client-side. Links go to the treatment's page in the
 * visitor's city (their saved city, else the admin's default branch).
 */
export default function TreatmentExplorer({
  catalogue,
  defaultCity,
  howItWorksLinks,
  howItWorksPath,
  lang = 'en',
}: {
  catalogue: ExploreCatalogue;
  defaultCity: string;
  howItWorksLinks: HowItWorksLinks;
  howItWorksPath: string;
  lang?: Lang;
}) {
  const [city, setCity] = useState(defaultCity);
  const [category, setCategory] = useState(ALL);
  const [concern, setConcern] = useState(ALL);

  useEffect(() => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${LOCATION_COOKIE}=([^;]+)`));
    const saved = m ? decodeURIComponent(m[1]) : '';
    if (CITY_SLUGS.includes(saved)) setCity(saved);
  }, []);

  const inCity = useMemo(() => catalogue.treatments.filter((tr) => tr.slugByCity[city]), [catalogue.treatments, city]);

  // Only offer filters that match at least one treatment in this city.
  const categories = catalogue.categories.filter((c) => inCity.some((tr) => tr.category === c.slug));
  const concerns = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const tr of inCity) {
      if (category !== ALL && tr.category !== category) continue;
      for (const c of tr.concerns) {
        const key = c.toLowerCase();
        const e = map.get(key);
        if (e) e.count += 1;
        else map.set(key, { label: c, count: 1 });
      }
    }
    return [...map.entries()].sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label)).slice(0, 14);
  }, [inCity, category]);

  // A concern that no longer exists under the chosen category is dropped.
  const activeConcern = concern !== ALL && concerns.some(([k]) => k === concern) ? concern : ALL;

  const shown = inCity.filter(
    (tr) =>
      (category === ALL || tr.category === category) &&
      (activeConcern === ALL || tr.concerns.some((c) => c.toLowerCase() === activeConcern)),
  );

  const chip = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
      active ? 'border-primary bg-primary text-white shadow-[0_6px_16px_rgba(11,37,96,0.22)]' : 'border-line-strong bg-white text-primary hover:border-primary/40 hover:bg-surface-soft'
    }`;

  const categoryLabel = (slug: string) => catalogue.categories.find((c) => c.slug === slug)?.label ?? '';

  return (
    <div>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-bronze sm:text-sm">{t(EXPLORER_COPY.eyebrow, lang)}</p>
          <h2 className="heading-section mt-2">{t(EXPLORER_COPY.title, lang)}</h2>
          <p className="mt-3 text-text-secondary">{t(EXPLORER_COPY.intro, lang)}</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold text-primary">
          <MapPin size={16} className="text-bronze" aria-hidden="true" />
          <span>{t(EXPLORER_COPY.cityLabel, lang)}</span>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="min-h-11 rounded-xl border border-line-strong bg-white px-3 text-sm font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            {CITY_SLUGS.map((c) => (
              <option key={c} value={c}>{locations[c]?.name ?? c}</option>
            ))}
          </select>
        </label>
      </div>

      {catalogue.sample && (
        <p className="mt-6 rounded-2xl border-2 border-dashed border-champagne bg-champagne/10 px-4 py-3 text-sm font-semibold text-bronze">
          Dev preview: no database is connected here, so these are sample cards. The live site shows your real treatments from Admin → Services.
        </p>
      )}

      <div className="mt-8 space-y-4">
        <div role="group" aria-label={t(EXPLORER_COPY.categoryFilterLabel, lang)} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          <button type="button" aria-pressed={category === ALL} onClick={() => setCategory(ALL)} className={chip(category === ALL)}>
            {t(EXPLORER_COPY.allTreatments, lang)}
          </button>
          {categories.map((c) => (
            <button key={c.slug} type="button" aria-pressed={category === c.slug} onClick={() => setCategory(c.slug)} className={chip(category === c.slug)}>
              {c.label}
            </button>
          ))}
        </div>

        {concerns.length > 0 && (
          <div className="sm:flex sm:items-center sm:gap-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary sm:mb-0" aria-hidden="true">{t(EXPLORER_COPY.concernFilterLabel, lang)}</p>
          <div role="group" aria-label={t(EXPLORER_COPY.concernFilterLabel, lang)} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:items-center">
            <button type="button" aria-pressed={activeConcern === ALL} onClick={() => setConcern(ALL)} className={chip(activeConcern === ALL)}>
              {t(EXPLORER_COPY.anyConcern, lang)}
            </button>
            {concerns.map(([key, { label }]) => (
              <button key={key} type="button" aria-pressed={activeConcern === key} onClick={() => setConcern(key)} className={chip(activeConcern === key)}>
                {label}
              </button>
            ))}
          </div>
          </div>
        )}
      </div>

      <p className="mt-6 text-sm text-text-secondary" aria-live="polite">
        {t(EXPLORER_COPY.resultCount, lang).replace('{count}', String(shown.length)).replace('{city}', locations[city]?.name ?? city)}
      </p>

      <ul className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((tr) => {
          const href = `/${city}/services/${tr.category}/${tr.slugByCity[city]}`;
          const chapter = howItWorksLinks[tr.id];
          return (
            <li key={tr.id} className="group relative flex flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-[0_8px_24px_rgba(11,37,96,0.06)] transition hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(11,37,96,0.12)]">
              {tr.image ? (
                <FocalImage
                  image={tr.image as any}
                  aspectRatio="3/2"
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  alt=""
                  className="bg-canvas"
                  imgClassName="transition-transform duration-500 group-hover:scale-105"
                  fallbackEmoji="✨"
                />
              ) : (
                <div className="flex aspect-[3/2] items-center justify-center bg-gradient-to-br from-sand to-surface-container" aria-hidden="true">
                  <Sparkles size={36} className="text-tertiary" />
                </div>
              )}
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-bronze">{categoryLabel(tr.category)}</p>
                <h3 className="mt-1 font-headline text-lg font-extrabold leading-snug text-primary">
                  <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none">{tr.name}</Link>
                </h3>
                {tr.summary && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-text-secondary">{tr.summary}</p>}
                {tr.concerns.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={t(EXPLORER_COPY.concernFilterLabel, lang)}>
                    {tr.concerns.slice(0, 3).map((c) => (
                      <li key={c} className="rounded-full bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-primary">{c}</li>
                    ))}
                  </ul>
                )}
                <div className="relative z-10 mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary group-hover:text-secondary" aria-hidden="true">
                    {t(EXPLORER_COPY.viewTreatment, lang)} <ArrowRight size={15} />
                  </span>
                  {chapter && (
                    <Link href={`${howItWorksPath}#${chapter}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-bronze hover:underline">
                      <PlayCircle size={16} aria-hidden="true" /> {t(EXPLORER_COPY.howItWorks, lang)}
                    </Link>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {shown.length === 0 && (
        <div className="mt-6 rounded-3xl border border-line bg-white p-8 text-center">
          <p className="font-semibold text-primary">{t(EXPLORER_COPY.empty, lang)}</p>
          <Link href="/book" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white">
            {t(EXPLORER_COPY.bookConsult, lang)} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}
