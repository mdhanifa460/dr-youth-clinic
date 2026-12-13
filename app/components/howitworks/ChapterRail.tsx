'use client';

// Chapter navigation. Wide screens (2xl+): a fixed vertical rail on the left edge
// with one numbered button per chapter (name read out to screen readers), the active one highlighted. Below 2xl: a horizontal
// row of chips above the chapters (not sticky, so it never stacks with the
// site's own sticky header and bottom bar). Plain #hash links, so it works
// without JS and the browser handles focus and scrolling.

import { PAGE_COPY, t, type HowItWorksChapter, type Lang } from '@/app/data/treatmentsHowItWorks';

export default function ChapterRail({
  chapters,
  active,
  lang,
}: {
  chapters: HowItWorksChapter[];
  active: number;
  lang: Lang;
}) {
  const label = t(PAGE_COPY.railLabel, lang);
  return (
    <>
      <nav aria-label={label} className="mx-auto max-w-7xl px-5 pb-2 md:px-10 2xl:hidden">
        <ol className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
          {chapters.map((ch, i) => (
            <li key={ch.id} className="shrink-0">
              <a
                href={`#${ch.id}`}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-primary"
              >
                <span className="text-secondary">{String(i + 1).padStart(2, '0')}</span>
                {t(ch.railLabel, lang)}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <nav aria-label={label} className="fixed left-4 top-1/2 z-30 hidden -translate-y-1/2 2xl:block">
        <ol className="flex flex-col gap-1 rounded-2xl border border-line bg-white/85 p-2 shadow-sm backdrop-blur">
          {chapters.map((ch, i) => {
            const on = i === active;
            return (
              <li key={ch.id}>
                <a
                  href={`#${ch.id}`}
                  aria-current={on ? 'true' : undefined}
                  className={`group flex min-h-[44px] items-center justify-center rounded-xl px-3 text-sm font-semibold transition-colors ${
                    on ? 'bg-primary text-white' : 'text-text-secondary hover:bg-surface-soft'
                  }`}
                >
                  <span className="tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                  <span className="sr-only">{t(ch.railLabel, lang)}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
