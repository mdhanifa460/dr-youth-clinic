'use client';

import { useEffect, useState } from 'react';

/**
 * Which visual a visitor's device gets on /treatments/how-it-works.
 *
 * - 'pending'  first render (server + hydration): show the static SVG, so the
 *              HTML is identical on server and client and nothing shifts.
 * - 'static'   prefers-reduced-motion: static step illustrations, no motion.
 * - 'lite'     low-end device or no WebGL: video clip if one exists, else static.
 * - 'mobile'   < 768px, capable device: per-card auto-playing light 3D loop
 *              (or the clip), no pinning or scroll-jacking.
 * - 'desktop'  >= 768px, capable device: pinned, scroll-scrubbed 3D.
 */
export type DeviceTier = 'pending' | 'static' | 'lite' | 'mobile' | 'desktop';

const MOBILE_QUERY = '(max-width: 767px)';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    // Free the context straight away; the real one is created by the Canvas.
    (gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export function detectTier(): Exclude<DeviceTier, 'pending'> {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'static';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 8;
  const memory = nav.deviceMemory ?? 8; // Chrome-only; other browsers: assume capable
  if (cores <= 4 || memory <= 4 || !hasWebGL()) return 'lite';
  return window.matchMedia(MOBILE_QUERY).matches ? 'mobile' : 'desktop';
}

export function useDeviceTier(): DeviceTier {
  const [tier, setTier] = useState<DeviceTier>('pending');

  useEffect(() => {
    // ?tier=desktop|mobile|lite|static forces a tier, for QA on any device.
    const forced = new URLSearchParams(window.location.search).get('tier');
    if (forced && ['static', 'lite', 'mobile', 'desktop'].includes(forced)) {
      setTier(forced as DeviceTier);
      return;
    }
    const update = () => setTier(detectTier());
    update();
    const mq = window.matchMedia(MOBILE_QUERY);
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener('change', update);
    rm.addEventListener('change', update);
    return () => {
      mq.removeEventListener('change', update);
      rm.removeEventListener('change', update);
    };
  }, []);

  return tier;
}
