// A tiny observable number (0..1), shared between the HTML (which step is
// highlighted) and the 3D scene (where the handpiece is), without re-rendering
// React on every scroll event. Replaces GSAP ScrollTrigger / framer-motion's
// useScroll for this page: none of those libraries are loaded on public pages
// today, and this is all the page needs.

export interface ProgressStore {
  get(): number;
  set(v: number): void;
  subscribe(fn: (v: number) => void): () => void;
}

export function createProgressStore(initial = 0): ProgressStore {
  let value = initial;
  const listeners = new Set<(v: number) => void>();
  return {
    get: () => value,
    set(v) {
      if (v === value) return;
      value = v;
      listeners.forEach((fn) => fn(v));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
