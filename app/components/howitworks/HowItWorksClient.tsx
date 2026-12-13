'use client';

// Interactive body of /treatments/how-it-works.
//
// The same server-rendered HTML serves every device; CSS breakpoints decide
// the layout and useDeviceTier() only decides what fills the visual boxes:
//
//   >= 768px  two columns. Left: each chapter's text, with one tall block per
//             step that scrolls normally. Right: ONE sticky stage holding the
//             single shared WebGL canvas, scrubbed by scroll progress through
//             the active chapter's steps. No scroll-jacking: the page scrolls
//             natively; only the stage is pinned (CSS position: sticky).
//   <  768px  each chapter is a card: a visual box (light 3D loop, clip, or
//             illustration) and the steps as a horizontal scroll-snap list.
//
// All text is real HTML. The canvas and illustrations are aria-hidden.

import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  bookingHref,
  PAGE_COPY,
  t,
  type HowItWorksChapter,
  type Lang,
} from '@/app/data/treatmentsHowItWorks';
import { cloudImg } from '@/app/lib/cloudinary-url';
import ChapterRail from './ChapterRail';
import HydraIllustration from './HydraIllustration';
import PrpIllustration from './PrpIllustration';
import { createProgressStore, type ProgressStore } from './progressStore';
import { useDeviceTier, type DeviceTier } from './useDeviceTier';

const Stage3D = dynamic(() => import('./Stage3D'), { ssr: false, loading: () => null });

const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? '';
const cloudVideo = (id: string) => `https://res.cloudinary.com/${CLOUD}/video/upload/f_auto:video,q_auto,w_720/${id}`;
const cloudVideoPoster = (id: string) => `https://res.cloudinary.com/${CLOUD}/video/upload/so_0,f_auto,q_auto,w_720/${id}.jpg`;

/** Static picture for a chapter at a given step (-1 = overview). */
function ChapterPicture({ chapter, step, priority }: { chapter: HowItWorksChapter; step: number; priority?: boolean }) {
  if (chapter.media.posterPublicId) {
    return (
      <Image
        src={cloudImg(chapter.media.posterPublicId, { w: 1200, h: 900, crop: 'fill', gravity: 'auto' })}
        alt=""
        aria-hidden="true"
        fill
        sizes="(max-width: 767px) 100vw, 55vw"
        priority={priority}
        className="object-cover"
      />
    );
  }
  // Chapters without an uploaded poster use their built-in illustration.
  switch (chapter.scene) {
    case 'centrifuge':
      return <PrpIllustration step={step} className="h-full w-full" />;
    case 'skin-hydra':
    default:
      return <HydraIllustration step={step} className="h-full w-full" />;
  }
}

function LoopVideo({ id }: { id: string }) {
  return (
    <video
      className="absolute inset-0 h-full w-full object-cover"
      src={cloudVideo(id)}
      poster={cloudVideoPoster(id)}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      aria-hidden="true"
    />
  );
}

/** Mount children only while `el` is within `margin` of the viewport. */
function useNearViewport(margin = '200px') {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [el, margin]);
  return [setEl, near] as const;
}

// ── Mobile card visual ───────────────────────────────────────────────────────

function MobileVisual({
  chapter,
  tier,
  step,
  priority,
}: {
  chapter: HowItWorksChapter;
  tier: DeviceTier;
  step: number;
  priority: boolean;
}) {
  const [ref, near] = useNearViewport('0px');
  const [ready, setReady] = useState(false);
  const video = chapter.media.videoPublicId;
  const use3D = tier === 'mobile' && chapter.scene !== 'video' && near;
  const useVideo = !use3D && !!video && (tier === 'lite' || tier === 'mobile' || chapter.scene === 'video') && near;

  useEffect(() => {
    if (!use3D) setReady(false);
  }, [use3D]);

  return (
    <div ref={ref} className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-sand" aria-hidden="true">
      {/* Illustration first: instant, and the reduced-motion view (follows the swiped step). */}
      <div className="absolute inset-0">
        <ChapterPicture chapter={chapter} step={tier === 'static' || tier === 'lite' ? step : -1} priority={priority} />
      </div>
      {useVideo && video && <LoopVideo id={video} />}
      {use3D && (
        <div className={`absolute inset-0 bg-sand transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}>
          <Stage3D kind={chapter.scene} model={chapter.media.handpieceModel} progress={null} loop mobile onReady={() => setReady(true)} />
        </div>
      )}
    </div>
  );
}

// ── Desktop sticky stage ─────────────────────────────────────────────────────

function DesktopStage({
  chapters,
  active,
  tier,
  stores,
  steps,
  near,
}: {
  chapters: HowItWorksChapter[];
  active: number;
  tier: DeviceTier;
  stores: ProgressStore[];
  steps: number[];
  near: boolean;
}) {
  const ch = chapters[active];
  const [ready, setReady] = useState(false);
  const use3D = tier === 'desktop' && near && ch.scene !== 'video';
  const video = ch.media.videoPublicId;
  const useVideo = !use3D && !!video && (tier === 'lite' || ch.scene === 'video');

  useEffect(() => {
    if (!use3D) setReady(false);
  }, [use3D]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl bg-sand shadow-[0_20px_60px_-30px_rgba(11,37,96,0.35)]" aria-hidden="true">
      <div className="absolute inset-0 p-6">
        <div className="relative h-full w-full">
          {/* Poster / static view: follows the active step when there's no 3D. */}
          <ChapterPicture chapter={ch} step={use3D ? -1 : steps[active]} priority={active === 0} />
        </div>
      </div>
      {useVideo && video && <LoopVideo key={video} id={video} />}
      {use3D && (
        <div className={`absolute inset-0 bg-sand transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}>
          <Stage3D kind={ch.scene} model={ch.media.handpieceModel} progress={stores[active]} loop={false} mobile={false} onReady={() => setReady(true)} />
        </div>
      )}
      <p className="absolute bottom-4 left-5 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-text-secondary backdrop-blur">
        Illustration · not to scale
      </p>
    </div>
  );
}

// ── Page body ────────────────────────────────────────────────────────────────

export default function HowItWorksClient({ chapters, lang = 'en' }: { chapters: HowItWorksChapter[]; lang?: Lang }) {
  const tier = useDeviceTier();
  const stores = useMemo(() => chapters.map(() => createProgressStore(0)), [chapters]);
  const [active, setActive] = useState(0);
  const [steps, setSteps] = useState<number[]>(() => chapters.map(() => 0));
  const [mobileSteps, setMobileSteps] = useState<number[]>(() => chapters.map(() => 0));
  const tracks = useRef<(HTMLOListElement | null)[]>([]);
  const [setStageAnchor, stageNear] = useNearViewport('300px');

  // Desktop: one passive scroll listener maps each chapter's step track to 0..1.
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      if (window.innerWidth < 768) return;
      const mid = window.innerHeight / 2;
      let nextActive = -1;
      const nextSteps: number[] = [];
      tracks.current.forEach((el, i) => {
        if (!el) return nextSteps.push(0);
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (mid - r.top) / Math.max(1, r.height)));
        stores[i].set(p);
        const n = chapters[i].steps.length;
        nextSteps.push(Math.min(n - 1, Math.floor(p * n)));
        if (r.top <= mid + 200 && nextActive === -1) nextActive = i;
        if (r.top <= mid) nextActive = i;
      });
      setSteps((prev) => (prev.every((v, i) => v === nextSteps[i]) ? prev : nextSteps));
      if (nextActive !== -1) setActive((a) => (a === nextActive ? a : nextActive));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [chapters, stores]);

  // Mobile: which step card is snapped in each chapter's swipe list.
  const onSwipe = useCallback((ci: number, el: HTMLOListElement) => {
    if (window.innerWidth >= 768) return;
    const first = el.firstElementChild as HTMLElement | null;
    const w = first ? first.offsetWidth + 16 : el.clientWidth;
    const idx = Math.min(chapters[ci].steps.length - 1, Math.max(0, Math.round(el.scrollLeft / w)));
    setMobileSteps((prev) => (prev[ci] === idx ? prev : prev.map((v, i) => (i === ci ? idx : v))));
  }, [chapters]);

  return (
    <>
      <ChapterRail chapters={chapters} active={active} lang={lang} />

      <div ref={setStageAnchor} className="mx-auto max-w-7xl px-5 md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-12 md:px-10">
        <div>
          {chapters.map((ch, ci) => {
            const n = ch.steps.length;
            return (
              <article
                key={ch.id}
                id={ch.id}
                aria-labelledby={`${ch.id}-title`}
                className="scroll-mt-28 border-b border-line py-12 last:border-b-0 md:py-20"
              >
                <header className="max-w-xl">
                  <p className="text-sm font-bold tracking-widest text-secondary">
                    {String(ci + 1).padStart(2, '0')} · {ch.techniqueName}
                    {!ch.live && (
                      // Only ever rendered in dev / preview deploys (drafts are filtered out on production).
                      <span className="ml-2 rounded-full bg-champagne px-2 py-0.5 align-middle text-xs font-bold tracking-normal text-primary">
                        Draft: not on live site
                      </span>
                    )}
                  </p>
                  <h2 id={`${ch.id}-title`} className="mt-2 font-headline text-3xl font-extrabold text-primary md:text-5xl">
                    {t(ch.title, lang)}
                  </h2>
                  <p className="mt-4 text-base leading-relaxed text-text-secondary md:text-lg">
                    <span className="font-semibold text-text">{t(PAGE_COPY.whatItIsLabel, lang)}: </span>
                    {t(ch.whatItIs, lang)}
                  </p>
                </header>

                <div className="mt-6 md:hidden">
                  <MobileVisual chapter={ch} tier={tier} step={mobileSteps[ci]} priority={ci === 0} />
                </div>

                <h3 className="mt-8 text-sm font-bold uppercase tracking-widest text-text-secondary md:sr-only">
                  {t(PAGE_COPY.stepsLabel, lang)}
                </h3>
                <ol
                  ref={(el) => {
                    tracks.current[ci] = el;
                  }}
                  onScroll={(e) => onSwipe(ci, e.currentTarget)}
                  className="-mx-5 mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 [scrollbar-width:none] md:mx-0 md:mt-0 md:block md:overflow-visible md:px-0 md:pb-0"
                >
                  {ch.steps.map((st, si) => {
                    const on = steps[ci] === si && active === ci;
                    return (
                      <li
                        key={si}
                        aria-current={on ? 'step' : undefined}
                        className="w-[84%] shrink-0 snap-center md:flex md:min-h-[70vh] md:w-auto md:items-center"
                      >
                        <div
                          className={`h-full rounded-2xl border bg-white p-5 transition-all duration-500 md:p-7 ${
                            on ? 'md:border-secondary/40 md:opacity-100 md:shadow-lg' : 'md:border-line md:opacity-40'
                          } border-line`}
                        >
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">
                            {si + 1}
                          </span>
                          <h4 className="mt-3 font-headline text-lg font-extrabold text-primary md:text-2xl">
                            {t(st.title, lang)}
                          </h4>
                          <p className="mt-2 leading-relaxed text-text-secondary md:text-lg">{t(st.body, lang)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {/* Swipe position dots (mobile) */}
                <div className="mt-3 flex justify-center gap-2 md:hidden" aria-hidden="true">
                  {ch.steps.map((_, si) => (
                    <span key={si} className={`h-1.5 rounded-full transition-all ${mobileSteps[ci] === si ? 'w-6 bg-primary' : 'w-1.5 bg-line-strong'}`} />
                  ))}
                </div>
                <p className="sr-only">{`${n} steps.`}</p>

                <dl className="mt-8 grid gap-4 rounded-2xl bg-surface-soft p-5 sm:grid-cols-3 md:p-6">
                  {([
                    [PAGE_COPY.whoItsForLabel, ch.whoItsFor],
                    [PAGE_COPY.sessionsLabel, ch.sessions],
                    [PAGE_COPY.downtimeLabel, ch.downtime],
                  ] as const).map(([label, value]) => (
                    <div key={label.en}>
                      <dt className="text-xs font-bold uppercase tracking-widest text-text-secondary">{t(label, lang)}</dt>
                      <dd className="mt-1 font-semibold text-text">{t(value, lang)}</dd>
                    </div>
                  ))}
                </dl>

                <Link
                  href={bookingHref(ch)}
                  className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-full bg-primary px-7 font-bold text-white transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
                >
                  {t(PAGE_COPY.bookLabel, lang)}
                  <span className="sr-only">: {t(ch.title, lang)}</span>
                </Link>
              </article>
            );
          })}
        </div>

        {/* Desktop sticky stage — the single shared canvas lives here. */}
        <div className="hidden md:block">
          <div className="sticky top-28 h-[calc(100vh-9rem)] py-4">
            <DesktopStage chapters={chapters} active={active} tier={tier} stores={stores} steps={steps} near={stageNear} />
          </div>
        </div>
      </div>
    </>
  );
}
