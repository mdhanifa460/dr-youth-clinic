'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import { Pause, Play } from 'lucide-react';
import { t, type Lang } from '@/app/data/treatmentsHowItWorks';
import { EXPLORE_HERO, EXPLORE_HERO_STORY, SKIN_LAYER_LABELS, type HeroPhoto } from '@/app/data/exploreTreatments';
import styles from './SkinStory.module.css';

// Fixed positions (no Math.random) so server and client render the same SVG.
const PARTICLES: [number, number, number][] = [
  [268, 286, 2.6], [292, 262, 1.8], [334, 270, 2.2], [360, 300, 1.6], [372, 338, 2.4],
  [350, 372, 1.8], [314, 388, 2.2], [280, 368, 1.6], [262, 330, 2], [300, 312, 1.4],
  [338, 320, 1.6], [322, 350, 1.4], [246, 300, 1.6], [384, 310, 1.4], [296, 404, 1.6],
];

// Cheek mesh: curved lines clipped to a circle around the cheek.
const MESH_ROWS = [280, 300, 320, 340, 360, 380];
const MESH_COLS = [262, 282, 302, 322, 342, 362];

// Lens (skin cross-section callout).
const LX = 414, LY = 470, LR = 118;
const EPI_TOP = 384, EPI_BOT = 412, DER_BOT = 520;

const CAP_CLASS: Record<string, string> = {
  surface: styles.capSurface,
  epidermis: styles.capEpidermis,
  dermis: styles.capDermis,
  collagen: styles.capCollagen,
};
const DOT_CLASS: Record<string, string> = {
  surface: styles.dotSurface,
  epidermis: styles.dotEpidermis,
  dermis: styles.dotDermis,
  collagen: styles.dotCollagen,
};

/**
 * Hero illustration: a face in profile (a photo cropped so the cheek sits at
 * viewBox 314,332, or drawn line art); particles and a mesh gather on the
 * cheek, then a lens opens onto the skin in cross-section and highlights the
 * epidermis, dermis and collagen before settling back. Pure SVG + CSS: no
 * canvas, no animation library. Pauses off-screen and on request; reduced
 * motion shows the finished picture without movement.
 */
export default function SkinStory({ lang = 'en', photo }: { lang?: Lang; photo?: HeroPhoto | null }) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `${uid}-${name}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [userPaused, setUserPaused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const L = (k: keyof typeof SKIN_LAYER_LABELS) => t(SKIN_LAYER_LABELS[k], lang);

  return (
    <div ref={rootRef} className={`${styles.root} relative`} data-paused={userPaused || offscreen ? 'true' : 'false'}>
      {/* Frame keeps the 660×620 viewBox ratio so the photo and the SVG overlay line up. */}
      <div className="relative mx-auto aspect-[660/620] w-full" style={{ maxWidth: 'calc(64vh * 660 / 620)' }}>
      {photo && (
        <div className="absolute left-[12%] top-[8%] aspect-square w-[84%] rounded-full bg-[radial-gradient(circle,rgba(96,165,216,0.28)_0%,rgba(96,165,216,0.08)_55%,transparent_72%)]" aria-hidden="true" />
      )}
      {photo && (
        <div
          className="absolute inset-0"
          style={{
            // Transparent cutout: only the shoulders, cut by the frame, fade out.
            WebkitMaskImage: 'linear-gradient(to bottom, #000 82%, transparent 99%)',
            maskImage: 'linear-gradient(to bottom, #000 82%, transparent 99%)',
          }}
        >
          <Image src={photo.src} alt={t(photo.alt, lang)} fill priority sizes="(min-width: 768px) 45vw, 100vw" className="object-cover" />
        </div>
      )}
      <svg viewBox="0 0 660 620" className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={id('halo')} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#60A5D8" stopOpacity="0.28" />
            <stop offset="70%" stopColor="#60A5D8" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#60A5D8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id('skin')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FBEDE4" />
            <stop offset="55%" stopColor="#F3D8C8" />
            <stop offset="100%" stopColor="#E7C1AE" />
          </linearGradient>
          <linearGradient id={id('hair')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1C3D7D" />
            <stop offset="100%" stopColor="#0B2560" />
          </linearGradient>
          <radialGradient id={id('cheekGlow')} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F5A623" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#F5A623" stopOpacity="0" />
          </radialGradient>
          <clipPath id={id('meshClip')}>
            <circle cx="314" cy="332" r="64" />
          </clipPath>
          <clipPath id={id('lensClip')}>
            <circle cx={LX} cy={LY} r={LR} />
          </clipPath>
          <linearGradient id={id('epi')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F8E4D8" />
            <stop offset="100%" stopColor="#EFCDBC" />
          </linearGradient>
          <linearGradient id={id('der')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F2C2B2" />
            <stop offset="100%" stopColor="#E9A99A" />
          </linearGradient>
          <filter id={id('lensShadow')} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#0B2560" floodOpacity="0.22" />
          </filter>
          <linearGradient id={id('fadeGrad')} gradientUnits="userSpaceOnUse" x1="0" y1="500" x2="0" y2="620">
            <stop offset="0%" stopColor="#fff" />
            <stop offset="100%" stopColor="#000" />
          </linearGradient>
          <mask id={id('fade')} maskUnits="userSpaceOnUse" x="0" y="0" width="660" height="620">
            <rect width="660" height="620" fill={`url(#${id('fadeGrad')})`} />
          </mask>
        </defs>

        {!photo && (<>
        <circle cx="300" cy="300" r="280" fill={`url(#${id('halo')})`} />

        <g mask={`url(#${id('fade')})`}>
        {/* Hair, behind the face */}
        <path
          d="M250 74 C 320 30, 450 48, 500 130 C 540 196, 532 300, 506 380 C 488 440, 470 520, 474 620 L 360 620 C 372 560, 392 500, 410 430 C 418 380, 412 320, 380 260 Z"
          fill={`url(#${id('hair')})`}
        />
        {/* Face and neck in profile, looking left */}
        <path
          d="M252 76 C 226 96, 212 140, 220 186 C 222 200, 216 208, 214 216
             C 208 236, 196 262, 178 292 C 172 302, 176 310, 190 312
             C 198 314, 204 318, 202 326 C 200 334, 194 338, 196 344
             C 204 348, 206 352, 200 358 C 196 362, 196 368, 202 372
             C 208 378, 206 386, 204 394 C 200 410, 202 428, 216 440
             C 232 452, 262 458, 290 462 C 306 500, 318 560, 316 620
             L 430 620 C 420 560, 418 500, 430 440
             C 446 380, 440 300, 410 250 C 380 200, 330 120, 252 76 Z"
          fill={`url(#${id('skin')})`}
          stroke="#0B2560"
          strokeOpacity="0.55"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Ear */}
        <path d="M398 284 C 418 276, 430 296, 424 318 C 420 336, 408 346, 398 340" fill="none" stroke="#0B2560" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
        {/* Hair falling over the shoulder */}
        <path d="M380 260 C 402 300, 412 360, 404 430 C 398 480, 372 540, 360 620" fill="none" stroke="#0B2560" strokeOpacity="0.25" strokeWidth="2" />
        </g>
        {/* Brow, closed eye and lashes */}
        <path d="M228 208 C 244 200, 262 200, 276 206" fill="none" stroke="#0B2560" strokeOpacity="0.6" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M236 236 C 248 244, 262 244, 272 236" fill="none" stroke="#0B2560" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
        <path d="M242 240 l -4 6 M250 243 l -2 7 M258 243 l 0 7 M266 240 l 2 6" stroke="#0B2560" strokeOpacity="0.5" strokeWidth="1.4" strokeLinecap="round" />
        {/* Lips */}
        <path d="M196 344 C 204 348, 208 350, 214 348" fill="none" stroke="#B9655A" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
        </>)}
        {/* Soft cheek light */}
        <circle cx="314" cy="332" r="70" fill={`url(#${id('cheekGlow')})`} />

        {/* Mesh over the cheek */}
        <g clipPath={`url(#${id('meshClip')})`} fill="none" stroke="#2A6BA8" strokeWidth="1.2" strokeLinecap="round">
          {MESH_ROWS.map((y, i) => (
            <path key={`r${y}`} className={styles.mesh} d={`M240 ${y} Q 314 ${y - 14 + i * 2}, 390 ${y + 4}`} />
          ))}
          {MESH_COLS.map((x, i) => (
            <path key={`c${x}`} className={styles.mesh} d={`M${x} 262 Q ${x + 10 - i * 2} 332, ${x + 4} 402`} />
          ))}
          <circle className={styles.mesh} cx="314" cy="332" r="62" strokeDasharray="4 6" />
        </g>

        {/* Particles */}
        <g className={styles.particles}>
          {PARTICLES.map(([x, y, r], i) => (
            <circle
              key={i}
              className={styles.particle}
              cx={x}
              cy={y}
              r={r}
              fill={i % 3 === 0 ? '#F5A623' : '#FFFFFF'}
              stroke={i % 3 === 0 ? 'none' : '#60A5D8'}
              strokeWidth="0.8"
              style={{ animationDelay: `${(i % 5) * -0.7}s` }}
            />
          ))}
        </g>

        {/* Lens: skin in cross-section */}
        <g className={styles.lens}>
          <line x1="336" y1="356" x2={LX - LR * 0.62} y2={LY - LR * 0.78} stroke="#0B2560" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="4 4" />
          <circle cx={LX} cy={LY} r={LR + 6} fill="#FFFFFF" filter={`url(#${id('lensShadow')})`} />
          <g clipPath={`url(#${id('lensClip')})`}>
            <rect x={LX - LR} y={LY - LR} width={LR * 2} height={EPI_TOP - (LY - LR)} fill="#EEF5FC" />
            {/* Epidermis with a wavy surface and cells */}
            <path d={`M${LX - LR} ${EPI_TOP} Q ${LX - 60} ${EPI_TOP - 8}, ${LX} ${EPI_TOP} T ${LX + LR} ${EPI_TOP} L ${LX + LR} ${EPI_BOT} L ${LX - LR} ${EPI_BOT} Z`} fill={`url(#${id('epi')})`} />
            {Array.from({ length: 12 }, (_, i) => (
              <ellipse key={i} cx={LX - LR + 10 + i * 20} cy={EPI_TOP + 15} rx="8" ry="5" fill="none" stroke="#D9A58F" strokeWidth="1" />
            ))}
            {/* Dermis */}
            <rect x={LX - LR} y={EPI_BOT} width={LR * 2} height={DER_BOT - EPI_BOT} fill={`url(#${id('der')})`} />
            {/* Collagen fibres (wavy, amber) and elastin (thin, blue) */}
            {[430, 448, 466, 484, 502].map((y, i) => (
              <path
                key={y}
                className={styles.fibre}
                d={`M${LX - LR} ${y} q 15 -10 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0`}
                fill="none"
                stroke="#E09520"
                strokeWidth="2.4"
                strokeLinecap="round"
                style={{ transform: `translateX(${(i % 2) * 15}px)` }}
              />
            ))}
            {[440, 474, 494].map((y) => (
              <path key={`e${y}`} d={`M${LX - LR} ${y} c 20 6 40 -6 60 0 s 40 6 60 0 s 40 -6 60 0 s 40 6 60 0`} fill="none" stroke="#2A6BA8" strokeOpacity="0.6" strokeWidth="1" />
            ))}
            {/* Hypodermis: fat lobules */}
            <rect x={LX - LR} y={DER_BOT} width={LR * 2} height={LY + LR - DER_BOT} fill="#FBE8B4" />
            {[[330, 538], [362, 548], [396, 540], [430, 550], [464, 538], [498, 548], [346, 568], [380, 576], [414, 570], [448, 578], [482, 570]].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="15" fill="#FCEFC8" stroke="#E8C979" strokeWidth="1" />
            ))}
            {/* Highlights, one per story step */}
            <rect className={styles.hiEpidermis} x={LX - LR} y={EPI_TOP - 6} width={LR * 2} height={EPI_BOT - EPI_TOP + 6} fill="#60A5D8" fillOpacity="0.3" />
            <rect className={styles.hiDermis} x={LX - LR} y={EPI_BOT} width={LR * 2} height={DER_BOT - EPI_BOT} fill="#60A5D8" fillOpacity="0.22" />
            <rect className={styles.hiCollagen} x={LX - LR} y={EPI_BOT} width={LR * 2} height={DER_BOT - EPI_BOT} fill="#F5A623" fillOpacity="0.14" />
          </g>
          <circle cx={LX} cy={LY} r={LR} fill="none" stroke="#0B2560" strokeOpacity="0.8" strokeWidth="2" />
          {/* Layer labels */}
          <g fontFamily="var(--font-body), sans-serif" fontSize="15" fontWeight="600" fill="#0B2560">
            {([
              ['epidermis', EPI_TOP + 14],
              ['dermis', 462],
              ['hypodermis', 556],
            ] as const).map(([k, y]) => (
              <g key={k}>
                <line x1={LX + LR - 30} y1={y} x2={LX + LR + 16} y2={y} stroke="#0B2560" strokeOpacity="0.5" />
                <circle cx={LX + LR - 30} cy={y} r="3" fill="#0B2560" />
                <rect x={LX + LR + 16} y={y - 12} width={L(k).length * 8.6 + 14} height="24" rx="12" fill="#FFFFFF" fillOpacity="0.9" />
                <text x={LX + LR + 23} y={y} dominantBaseline="middle">{L(k)}</text>
              </g>
            ))}
          </g>
        </g>
      </svg>
      </div>

      {/* Captions in sync with the animation */}
      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="relative min-h-[2.75rem] flex-1" aria-hidden="true">
          <div className={styles.capAnim}>
            {EXPLORE_HERO_STORY.map((s) => (
              <p key={s.id} className={`${styles.cap} ${CAP_CLASS[s.id]} absolute inset-x-0 top-0 text-sm font-semibold text-primary`}>
                {t(s.caption, lang)}
              </p>
            ))}
            <div className="absolute bottom-0 left-0 flex gap-1.5">
              {EXPLORE_HERO_STORY.map((s) => (
                <span key={s.id} className="relative h-1.5 w-6 overflow-hidden rounded-full bg-line-strong/60">
                  <span className={`${styles.cap} ${DOT_CLASS[s.id]} absolute inset-0 rounded-full bg-primary`} />
                </span>
              ))}
            </div>
          </div>
          <p className={`${styles.capStatic} text-sm font-semibold text-primary`}>
            {EXPLORE_HERO_STORY.slice(1).map((s) => t(s.caption, lang).split(':')[0]).join(' · ')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUserPaused((p) => !p)}
          aria-pressed={userPaused}
          className="motion-reduce:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-white text-primary transition hover:bg-surface-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {userPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
          <span className="sr-only">{t(userPaused ? EXPLORE_HERO.playLabel : EXPLORE_HERO.pauseLabel, lang)}</span>
        </button>
      </div>

      {/* What the animation shows, for screen readers */}
      <ol className="sr-only">
        {EXPLORE_HERO_STORY.map((s) => (
          <li key={s.id}>{t(s.caption, lang)}</li>
        ))}
      </ol>
    </div>
  );
}
