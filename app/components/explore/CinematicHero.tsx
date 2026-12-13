import Link from 'next/link';
import { ArrowDown, Droplets, FlaskConical, PlayCircle, Sparkles } from 'lucide-react';
import { ButtonLink } from '@/app/components/ui/Button';
import SkinStory from '@/app/components/explore/SkinStory';
import { EXPLORE_ANCHOR, EXPLORE_HERO, EXPLORE_HERO_PHOTO } from '@/app/data/exploreTreatments';
import { HOW_IT_WORKS_PATH, t, type HowItWorksChapter, type Lang } from '@/app/data/treatmentsHowItWorks';

const CHAPTER_ICON = { 'skin-hydra': Droplets, centrifuge: FlaskConical, video: Sparkles } as const;

/**
 * Hero for /explore-treatments. Text is server-rendered HTML (it is the LCP);
 * the illustration is inline SVG animated with CSS, so nothing heavy loads.
 * `howItWorksChapters` is empty when /treatments/how-it-works is switched off,
 * which also hides the "How it works" button.
 */
export default function CinematicHero({ howItWorksChapters, lang = 'en' }: { howItWorksChapters: HowItWorksChapter[]; lang?: Lang }) {
  const showHowItWorks = howItWorksChapters.length > 0;
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#f6faff] via-[#eef5fc] to-[#e3edf8]">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-tertiary/15 blur-3xl" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-6 px-5 pb-10 pt-10 md:grid-cols-[1.05fr_1fr] md:gap-10 md:px-8 md:pb-14 md:pt-12 lg:gap-12 lg:pt-14">
        <div className="max-w-xl">
          <p className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-bronze sm:text-sm">{t(EXPLORE_HERO.eyebrow, lang)}</p>
          <h1 className="heading-display">{t(EXPLORE_HERO.title, lang)}</h1>
          <p className="mt-5 text-base leading-relaxed text-text-secondary md:text-lg">{t(EXPLORE_HERO.intro, lang)}</p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={`#${EXPLORE_ANCHOR}`}>
              {t(EXPLORE_HERO.primaryCta, lang)}
              <ArrowDown size={16} aria-hidden="true" />
            </ButtonLink>
            {showHowItWorks && (
              <ButtonLink href={HOW_IT_WORKS_PATH} variant="secondary">
                <PlayCircle size={18} aria-hidden="true" />
                {t(EXPLORE_HERO.secondaryCta, lang)}
              </ButtonLink>
            )}
          </div>

          {showHowItWorks && (
            <nav className="mt-8" aria-label={t(EXPLORE_HERO.quickLinksLabel, lang)}>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">{t(EXPLORE_HERO.quickLinksLabel, lang)}</p>
              <ul className="flex flex-wrap gap-3">
                {howItWorksChapters.map((ch) => {
                  const Icon = CHAPTER_ICON[ch.scene] ?? Sparkles;
                  return (
                    <li key={ch.id}>
                      <Link
                        href={`${HOW_IT_WORKS_PATH}#${ch.id}`}
                        className="flex min-h-11 items-center gap-2 rounded-2xl border border-white bg-white/80 px-4 py-2 text-sm font-semibold text-primary shadow-[0_6px_18px_rgba(11,37,96,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(11,37,96,0.12)]"
                      >
                        <Icon size={18} className="text-bronze" aria-hidden="true" />
                        {t(ch.railLabel, lang)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>

        <div className="mx-auto w-full max-w-[30rem] md:max-w-none">
          <SkinStory lang={lang} photo={EXPLORE_HERO_PHOTO} />
        </div>
      </div>
    </section>
  );
}
