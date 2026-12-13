import { useId } from 'react';

// Static illustration of the PRP chapter (and later GFC, which shares the
// tube visual). Same role as HydraIllustration: instant poster before WebGL,
// and the reduced-motion / low-end view, one picture per step. Decorative —
// the step text next to it carries the meaning, so it's aria-hidden.

const round2 = (v: number) => Math.round(v * 100) / 100;

function Tube({ x, y, fill, separated, gid }: { x: number; y: number; fill: number; separated: boolean; gid: (n: string) => string }) {
  const H = 150;
  const top = y + 10;
  const bottom = y + H;
  const colH = (H - 22) * fill;
  const red = separated ? colH * 0.55 : colH;
  const buffy = separated ? colH * 0.05 : 0;
  const plasma = separated ? colH * 0.4 : 0;
  return (
    <g>
      <clipPath id={gid('tubeclip')}>
        <path d={`M${x - 14} ${top} L${x - 14} ${bottom - 14} Q${x} ${bottom + 6} ${x + 14} ${bottom - 14} L${x + 14} ${top} Z`} />
      </clipPath>
      <g clipPath={`url(#${gid('tubeclip')})`}>
        <rect x={x - 14} y={bottom - red} width="28" height={red + 10} fill={separated ? '#8c1220' : '#6e0d18'} />
        {separated && <rect x={x - 14} y={bottom - red - buffy} width="28" height={buffy} fill="#efe6d6" />}
        {separated && <rect x={x - 14} y={bottom - red - buffy - plasma} width="28" height={plasma} fill="#f2c14e" />}
      </g>
      <path
        d={`M${x - 14} ${top} L${x - 14} ${bottom - 14} Q${x} ${bottom + 6} ${x + 14} ${bottom - 14} L${x + 14} ${top}`}
        fill="none"
        stroke="#9fb6cf"
        strokeWidth="2.5"
      />
      <rect x={x - 17} y={y - 8} width="34" height="20" rx="4" fill="#60A5D8" />
    </g>
  );
}

function Scalp({ thick, gid }: { thick: boolean; gid: (n: string) => string }) {
  const xs = [70, 135, 200, 265, 330];
  return (
    <g>
      <rect x="0" y="236" width="400" height="64" fill="#f6e3b4" />
      <rect x="0" y="140" width="400" height="98" fill={`url(#${gid('derm')})`} />
      <rect x="0" y="124" width="400" height="18" fill="#ecc2aa" />
      {xs.map((x) => (
        <g key={x}>
          <path d={`M${x - 6} 132 Q ${x - 8} 190, ${x - 5} 222 L ${x + 5} 222 Q ${x + 8} 190, ${x + 6} 132 Z`} fill="#d48077" />
          <ellipse cx={x} cy={226} rx={9} ry={11} fill={thick ? '#d9955a' : '#b9615b'} />
          {thick && <ellipse cx={x} cy={226} rx={16} ry={18} fill={`url(#${gid('glow')})`} />}
          <line x1={x} y1={218} x2={x + 2} y2={thick ? 48 : 96} stroke="#3b2a22" strokeWidth={thick ? 4 : 1.5} strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}

export default function PrpIllustration({ step = -1, className = '' }: { step?: number; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const gid = (n: string) => `${uid}-${n}`;
  const lab = step <= 1;

  return (
    <svg viewBox="0 0 400 300" className={className} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id={gid('derm')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efb2a8" />
          <stop offset="1" stopColor="#e39a92" />
        </linearGradient>
        <radialGradient id={gid('glow')} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#f2c14e" stopOpacity="0.7" />
          <stop offset="1" stopColor="#f2c14e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" rx="20" fill="#edf4fc" />

      {lab ? (
        <g>
          <rect x="20" y="252" width="360" height="10" rx="5" fill="#dfe7f1" />
          {/* Centrifuge, seen from above-front */}
          <g transform="translate(270 196)">
            <ellipse cx="0" cy="40" rx="92" ry="26" fill="#dfe7f1" />
            <rect x="-92" y="0" width="184" height="40" fill="#f5f8fc" />
            <ellipse cx="0" cy="0" rx="92" ry="26" fill="#ffffff" stroke="#0B2560" strokeWidth="3" />
            <ellipse cx="0" cy="2" rx="70" ry="18" fill="#9aa7b8" />
            {[0, 60, 120, 180, 240, 300].map((a) => (
              // Rounded: Node and browsers can differ in the last digit of
              // Math.sin/cos, which would be a hydration mismatch.
              <ellipse key={a} cx={round2(50 * Math.cos((a * Math.PI) / 180))} cy={round2(2 + 12 * Math.sin((a * Math.PI) / 180))} rx="9" ry="5" fill="#6b7a8e" />
            ))}
            {step === 1 && (
              <g fill="none" stroke="#60A5D8" strokeWidth="3" strokeLinecap="round" opacity="0.8">
                <path d="M -60 -30 A 80 22 0 0 1 60 -30" />
                <path d="M 50 -42 l 12 10 l -15 4" />
              </g>
            )}
          </g>
          {/* Blood line while filling */}
          {step === 0 && <line x1="105" y1="0" x2="105" y2="80" stroke="#7a0f1a" strokeWidth="5" />}
          <Tube x={105} y={88} fill={step === 0 ? 0.55 : 1} separated={step !== 0} gid={gid} />
        </g>
      ) : (
        <g>
          <Scalp thick={step === 3} gid={gid} />
          {step === 2 && (
            <g>
              {[120, 150, 175, 205, 232, 260].map((x, i) => (
                <circle key={x} cx={x} cy={186 + (i % 3) * 9} r="6" fill="#f2c14e" />
              ))}
              {/* Syringe */}
              <g transform="translate(262 190) rotate(25)">
                <line x1="0" y1="0" x2="0" y2="-46" stroke="#c9d1db" strokeWidth="2.5" />
                <rect x="-11" y="-140" width="22" height="94" rx="4" fill="#e8f2fb" stroke="#9fb6cf" strokeWidth="2" />
                <rect x="-9" y="-92" width="18" height="44" fill="#f2c14e" />
                <rect x="-3" y="-176" width="6" height="40" fill="#f5f8fc" stroke="#c4c6cf" />
                <rect x="-14" y="-180" width="28" height="6" rx="3" fill="#f5f8fc" stroke="#c4c6cf" />
              </g>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
