import { useId } from 'react';

// Static illustration of the hydradermabrasion chapter: a skin cross-section
// with a generic handpiece. Server-renderable (no 'use client'), so it paints
// with the first HTML and acts as the instant poster before any JS or WebGL
// loads (it's rendered on the server as part of the client tree). It's also the reduced-motion / low-end view: `step` shows the state
// of each numbered step. Purely decorative — the HTML text next to it carries
// the meaning, so it's aria-hidden.

const DEBRIS = [
  [148, 112], [170, 96], [158, 80], [184, 70], [176, 54], [192, 44],
] as const;
const DROPLETS = [
  [226, 60], [238, 78], [218, 92], [246, 102], [232, 116], [252, 124],
] as const;

export default function HydraIllustration({
  step = -1,
  className = '',
}: {
  /** -1 = overview (poster); 0..3 = the state for that step. */
  step?: number;
  className?: string;
}) {
  const showDebris = step === -1 || step === 1;
  const showDroplets = step === -1 || step === 2;
  const showFlakes = step === 0;
  const glow = step === 3;
  // Unique gradient ids per instance: the page renders this twice (mobile card
  // + desktop stage), and a duplicate id resolves to the copy inside the hidden
  // box, whose gradients Chrome doesn't paint.
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `${uid}-${name}`;
  // Handpiece slides left → right across the steps.
  const tipX = step <= 0 ? 170 : step === 1 ? 180 : step === 2 ? 236 : 260;

  return (
    <svg
      viewBox="0 0 400 300"
      className={className}
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={id('epi')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f9dccb" />
          <stop offset="1" stopColor="#f2c3ad" />
        </linearGradient>
        <linearGradient id={id('derm')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efb2a8" />
          <stop offset="1" stopColor="#e39a92" />
        </linearGradient>
        <linearGradient id={id('body')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#e8eff7" />
          <stop offset="1" stopColor="#c4c6cf" />
        </linearGradient>
        <radialGradient id={id('glow')} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#60A5D8" stopOpacity="0.45" />
          <stop offset="1" stopColor="#60A5D8" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="400" height="300" rx="20" fill="#edf4fc" />

      {/* Fat layer */}
      <rect x="0" y="236" width="400" height="64" fill="#f6e3b4" />
      {[40, 110, 180, 250, 320, 380].map((x) => (
        <circle key={x} cx={x} cy={266} r={18} fill="#f1d692" opacity="0.7" />
      ))}
      {/* Dermis */}
      <rect x="0" y="152" width="400" height="86" fill={`url(#${id('derm')})`} />
      {/* Collagen strands */}
      {[176, 196, 216].map((y) => (
        <path
          key={y}
          d={`M0 ${y} C 60 ${y - 8}, 120 ${y + 8}, 200 ${y} S 340 ${y - 8}, 400 ${y}`}
          stroke="#f6cfc8"
          strokeWidth="2"
          fill="none"
          opacity="0.8"
        />
      ))}
      {/* Epidermis with a gently wavy surface */}
      <path
        d="M0 124 C 50 118, 90 130, 140 124 S 240 118, 290 124 S 370 130, 400 124 L400 156 L0 156 Z"
        fill={`url(#${id('epi')})`}
      />
      <path
        d="M0 124 C 50 118, 90 130, 140 124 S 240 118, 290 124 S 370 130, 400 124"
        stroke="#e7b59c"
        strokeWidth="2"
        fill="none"
      />

      {/* Hair follicles + pores */}
      {[150, 300].map((x) => (
        <g key={x}>
          <path d={`M${x - 7} 124 Q ${x - 9} 180, ${x - 5} 214 L ${x + 5} 214 Q ${x + 9} 180, ${x + 7} 124 Z`} fill="#d98a82" />
          <ellipse cx={x} cy={218} rx={9} ry={11} fill="#c2706a" />
          <line x1={x} y1={210} x2={x + 2} y2={110} stroke="#5b3a2e" strokeWidth="2" />
          <ellipse cx={x} cy={124} rx={8} ry={3} fill="#c98b78" />
        </g>
      ))}

      {glow && <ellipse cx="220" cy="126" rx="150" ry="40" fill={`url(#${id('glow')})`} />}

      {/* Dead surface flakes (step 1) */}
      {showFlakes &&
        [120, 196, 214, 262, 330].map((x, i) => (
          <rect key={x} x={x} y={114 - (i % 2) * 3} width="12" height="4" rx="2" fill="#e9c9b6" transform={`rotate(${i * 9 - 14} ${x} 116)`} />
        ))}

      {/* Debris drawn up into the tip (step 2) */}
      {showDebris &&
        DEBRIS.map(([x, y], i) => (
          <circle key={i} cx={x + (step === 1 ? 6 : 0)} cy={y} r={3.5 - i * 0.3} fill="#8a6a4f" opacity={0.9 - i * 0.08} />
        ))}

      {/* Serum droplets going in (step 3) */}
      {showDroplets &&
        DROPLETS.map(([x, y], i) => (
          <path
            key={i}
            d={`M${x} ${y - 6} Q ${x + 5} ${y + 1}, ${x} ${y + 5} Q ${x - 5} ${y + 1}, ${x} ${y - 6} Z`}
            fill="#60A5D8"
            opacity="0.9"
          />
        ))}

      {/* Generic handpiece: tilted pen-shaped body with a round tip */}
      <g transform={`translate(${tipX} 106) rotate(-32)`}>
        <rect x="-12" y="-150" width="24" height="132" rx="12" fill={`url(#${id('body')})`} stroke="#c4c6cf" />
        <rect x="-12" y="-120" width="24" height="10" fill="#0B2560" opacity="0.85" />
        <path d="M-12 -22 L12 -22 L8 -4 L-8 -4 Z" fill="#c4c6cf" />
        <ellipse cx="0" cy="-2" rx="9" ry="4" fill="#60A5D8" opacity="0.9" />
      </g>
    </svg>
  );
}
