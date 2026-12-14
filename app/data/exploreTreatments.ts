// Copy for /explore-treatments, the treatment discovery page. Every
// visitor-facing word on that page lives here so the doctors can review it in
// one place. Same rules as app/data/treatmentsHowItWorks.ts:
// - No medical claims, statistics or promised results.
// - Every text field is { en, ta }; `ta` stays empty until a Tamil translation
//   is ready and the page falls back to English.
// - "[DOCTOR TO CONFIRM]" marks text a doctor must check before go-live.

import type { Text } from '@/app/data/treatmentsHowItWorks';

export const EXPLORE_TREATMENTS_PATH = '/explore-treatments';

/** Anchor the hero's "Explore treatments" button scrolls to. */
export const EXPLORE_ANCHOR = 'treatments';

export const EXPLORE_HERO = {
  eyebrow: { en: 'The science of beauty', ta: '' },
  title: { en: 'Advanced aesthetic treatments', ta: '' },
  intro: {
    en: 'Discover skin, hair and aesthetic treatments through the science behind them, the technology we use and the care of our doctors.',
    ta: '',
  },
  primaryCta: { en: 'Explore treatments', ta: '' },
  secondaryCta: { en: 'How it works', ta: '' },
  quickLinksLabel: { en: 'See how these work', ta: '' },
  pauseLabel: { en: 'Pause animation', ta: '' },
  playLabel: { en: 'Play animation', ta: '' },
} satisfies Record<string, Text>;

/**
 * The hero illustration's story, in order. Shown as captions in sync with the
 * animation and read out as a plain list to screen readers.
 */
export const EXPLORE_HERO_STORY: { id: string; caption: Text }[] = [
  { id: 'surface', caption: { en: 'What you see: the skin’s surface', ta: '' } },
  { id: 'epidermis', caption: { en: 'Epidermis: the thin, protective outer layer', ta: '' } },
  { id: 'dermis', caption: { en: 'Dermis: the supportive layer beneath it', ta: '' } },
  { id: 'collagen', caption: { en: 'Collagen: protein fibres that give skin its structure', ta: '' } },
];

/** Labels drawn inside the skin cross-section. */
export const SKIN_LAYER_LABELS = {
  epidermis: { en: 'Epidermis', ta: '' },
  dermis: { en: 'Dermis', ta: '' },
  collagen: { en: 'Collagen', ta: '' },
  hypodermis: { en: 'Hypodermis', ta: '' },
} satisfies Record<string, Text>;

export interface HeroPhoto {
  src: string;
  /** Empty: the photo is decorative (the story is told in captions). */
  alt: Text;
}

/**
 * Hero photo. Adobe Stock #628166439 (standard licence, licensed 2026-12-13
 * to the clinic's Adobe account), background removed, mirrored and cropped
 * to the 660×620 hero frame with the cheek at (314, 332) so the animation lands on it. Set to
 * null to fall back to the drawn line-art face. Never use a patient photo
 * without written consent.
 */
export const EXPLORE_HERO_PHOTO: HeroPhoto | null = {
  src: '/images/explore/hero-face.webp',
  alt: { en: '', ta: '' },
};

/** Treatment explorer section. `{count}` and `{city}` are filled in on the page. */
export const EXPLORER_COPY = {
  eyebrow: { en: 'Find your treatment', ta: '' },
  title: { en: 'Explore our treatments', ta: '' },
  intro: {
    en: 'Browse by category or by the concern you’d like to discuss. Each treatment page explains the procedure; our doctor will advise what suits you at a consultation.',
    ta: '',
  },
  cityLabel: { en: 'Clinic', ta: '' },
  categoryFilterLabel: { en: 'Category', ta: '' },
  concernFilterLabel: { en: 'Concern', ta: '' },
  allTreatments: { en: 'All treatments', ta: '' },
  anyConcern: { en: 'Any', ta: '' },
  resultCount: { en: '{count} treatments at our {city} clinic', ta: '' },
  viewTreatment: { en: 'View treatment', ta: '' },
  howItWorks: { en: 'How it works', ta: '' },
  empty: { en: 'No treatments match these filters at this clinic.', ta: '' },
  bookConsult: { en: 'Book a consultation', ta: '' },
  fallbackTitle: { en: 'Browse treatments by category', ta: '' },
} satisfies Record<string, Text>;

export const EXPLORE_PAGE_COPY = {
  metaTitle: { en: 'Explore Our Skin, Hair & Aesthetic Treatments', ta: '' },
  metaDescription: {
    en: 'Explore skin, hair and aesthetic treatments at DR Youth Clinic: how each one works, the technology behind it, and how to book a consultation with our doctors.',
    ta: '',
  },
  breadcrumb: { en: 'Explore treatments', ta: '' },
  disclaimer: {
    en: 'This page is for general education only and is not medical advice. Illustrations are simplified and not to scale. Photos show models, not patients, and are not treatment results. Suitability, number of sessions and results vary from person to person and can only be decided after a consultation with our doctor.',
    ta: '',
  },
} satisfies Record<string, Text>;
