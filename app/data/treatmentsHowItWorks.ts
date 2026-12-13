// Copy for /treatments/how-it-works — the scroll-driven "how our treatments
// work" explainer. Every visitor-facing word on that page lives here so the
// doctors can review and edit it in one place.
//
// RULES FOR EDITING THIS FILE
// - No medical claims, statistics or promised results. Describe the process,
//   not the outcome. "[DOCTOR TO CONFIRM]" marks text a doctor must fill in
//   before this page goes live.
// - Every text field is { en, ta }. The site has no language switcher yet;
//   `ta` is left empty until a Tamil translation is ready, and the page falls
//   back to English for any empty `ta`.
// - Do not name or describe branded devices (e.g. HydraFacial®). Describe the
//   technique ("hydradermabrasion") and a generic handpiece.
//
// The shape is deliberately flat and serialisable so it can move into a
// Mongo model + admin screen later without changing the page components.

export type Lang = 'en' | 'ta';
export type Text = { en: string; ta: string };

export const t = (text: Text, lang: Lang = 'en'): string => (lang === 'ta' && text.ta) || text.en;

export type SceneKind =
  /** Real-time 3D skin cross-section with a handpiece and particles. */
  | 'skin-hydra'
  /** Real-time 3D blood tube / centrifuge (PRP, GFC) — chapter 2+. */
  | 'centrifuge'
  /** No 3D scene: scroll-scrubbed video only (AI clips). */
  | 'video';

export interface ChapterStep {
  title: Text;
  body: Text;
}

export interface HowItWorksChapter {
  /** URL hash and DOM id: /treatments/how-it-works#hydra-facial */
  id: string;
  /** true: shown on the live site (once the page itself is switched on in
   *  Settings → Public Display). false: a draft — only shown in local dev and
   *  on Vercel preview deploys, with a "Draft" badge, so it can be reviewed. */
  live: boolean;
  /** Short label for the side progress rail. */
  railLabel: Text;
  title: Text;
  /** Technique name shown under the title (and used in JSON-LD). */
  techniqueName: string;
  whatItIs: Text;
  /** 3–4 steps. Each one is synced to an equal slice of the scroll animation. */
  steps: ChapterStep[];
  whoItsFor: Text;
  sessions: Text;
  downtime: Text;
  /** Prefills the booking form: /book?service=<bookingService>&concern=<bookingConcern> */
  bookingService: 'Skin' | 'Hair' | 'Laser' | 'Other';
  bookingConcern: string;
  scene: SceneKind;
  media: {
    /** Cloudinary public ID of a poster image (AVIF/WebP via next/image). Optional:
     *  without one, the page shows the built-in SVG illustration instead. */
    posterPublicId?: string;
    /** Cloudinary public ID of a short looping clip (< 1 MB). Used on mobile,
     *  low-end devices, and as the whole visual for scene: 'video' chapters.
     *  Higgsfield / Kling / Veo clips can be uploaded and pasted here. */
    videoPublicId?: string;
    /** A real device model (.glb), e.g. a phone scan of the clinic's own
     *  handpiece, placed in /public/models/. Replaces the simple procedural
     *  handpiece on 3D-capable devices; if the file is missing, the
     *  procedural one is shown. `height` is in scene units (the default
     *  handpiece is 1.8); `rotation` (radians, x/y/z) fixes a scan that was
     *  captured lying down. The model's lowest point is treated as the tip. */
    handpieceModel?: { url: string; height?: number; rotation?: [number, number, number] };
  };
  /** Lower-case words that link a service page (by its name) to this chapter. */
  serviceKeywords: string[];
}

export const PAGE_COPY = {
  eyebrow: { en: 'How it works', ta: '' },
  title: { en: 'See how our treatments work, step by step', ta: '' },
  intro: {
    en: 'Scroll through each treatment to see what happens beneath the skin and scalp: the device, the technique, and each step of a session. Your doctor will explain which option suits you during a consultation.',
    ta: '',
  },
  whatItIsLabel: { en: 'What it is', ta: '' },
  stepsLabel: { en: 'Step by step', ta: '' },
  whoItsForLabel: { en: "Who it's for", ta: '' },
  sessionsLabel: { en: 'Sessions', ta: '' },
  downtimeLabel: { en: 'Downtime', ta: '' },
  bookLabel: { en: 'Book this treatment', ta: '' },
  railLabel: { en: 'Treatments on this page', ta: '' },
  disclaimer: {
    en: 'This page is for general education only and is not medical advice. Animations are simplified illustrations, not real patient footage. Suitability, number of sessions and results vary from person to person and can only be decided after a consultation with our doctor.',
    ta: '',
  },
} satisfies Record<string, Text>;

export const CHAPTERS: HowItWorksChapter[] = [
  {
    id: 'hydra-facial',
    live: true,
    railLabel: { en: 'Hydra facial', ta: '' },
    title: { en: 'Hydra facial', ta: '' },
    techniqueName: 'Hydradermabrasion',
    whatItIs: {
      en: 'A multi-step facial that uses a handpiece with a gentle vortex suction to cleanse, exfoliate, extract and then hydrate the skin.',
      ta: '',
    },
    steps: [
      {
        title: { en: 'Cleanse and exfoliate', ta: '' },
        body: {
          en: 'The handpiece glides over the skin with a cleansing solution, loosening dead surface cells from the top layer (epidermis).',
          ta: '',
        },
      },
      {
        title: { en: 'Vortex extraction', ta: '' },
        body: {
          en: 'Gentle suction at the tip lifts loosened debris and excess oil out of the pores and carries it away into a waste chamber.',
          ta: '',
        },
      },
      {
        title: { en: 'Serum infusion', ta: '' },
        body: {
          en: 'The same handpiece then delivers a hydrating serum onto the freshly cleansed skin as it passes over.',
          ta: '',
        },
      },
      {
        title: { en: 'Hydrate and protect', ta: '' },
        body: {
          en: 'The session finishes with hydration and sun protection. Your doctor will advise on aftercare for your skin type.',
          ta: '',
        },
      },
    ],
    whoItsFor: { en: '[DOCTOR TO CONFIRM]', ta: '' },
    sessions: { en: '[DOCTOR TO CONFIRM]', ta: '' },
    downtime: { en: '[DOCTOR TO CONFIRM]', ta: '' },
    bookingService: 'Skin',
    bookingConcern: 'Hydra facial',
    scene: 'skin-hydra',
    media: {
      handpieceModel: { url: '/models/hydra-handpiece.glb' },
    },
    serviceKeywords: ['hydra', 'hydrafacial', 'hydradermabrasion', 'hydra facial'],
  },
  {
    id: 'prp-hair',
    // Draft until the doctors confirm the copy and you ask for it to go live.
    live: false,
    railLabel: { en: 'PRP for hair', ta: '' },
    title: { en: 'PRP for hair', ta: '' },
    techniqueName: 'Platelet-rich plasma (PRP) therapy',
    whatItIs: {
      en: 'A treatment that uses a concentrate of platelets from your own blood, prepared in the clinic and placed into the scalp with fine injections.',
      ta: '',
    },
    steps: [
      {
        title: { en: 'Blood draw', ta: '' },
        body: {
          en: 'A small amount of blood is drawn from your arm into a sterile tube, much like a routine blood test.',
          ta: '',
        },
      },
      {
        title: { en: 'Centrifuge', ta: '' },
        body: {
          en: 'The tube is spun in a centrifuge. Spinning separates the blood into layers: red cells at the bottom, a thin white layer (the buffy coat), and golden plasma on top.',
          ta: '',
        },
      },
      {
        title: { en: 'Plasma into the scalp', ta: '' },
        body: {
          en: 'The platelet-rich plasma is drawn into a syringe and placed into the treatment area of the scalp with a series of fine injections.',
          ta: '',
        },
      },
      {
        title: { en: 'Follicle support', ta: '' },
        body: {
          en: 'Platelets carry growth factors. The aim is to support the hair follicles in the treated area. How each person responds varies, and your doctor reviews progress at follow-up visits.',
          ta: '',
        },
      },
    ],
    whoItsFor: { en: '[DOCTOR TO CONFIRM]', ta: '' },
    sessions: { en: '[DOCTOR TO CONFIRM]', ta: '' },
    downtime: { en: '[DOCTOR TO CONFIRM]', ta: '' },
    bookingService: 'Hair',
    bookingConcern: 'PRP for hair',
    scene: 'centrifuge',
    media: {},
    // Hair PRP only — a "PRP facial" service should not link to this chapter.
    serviceKeywords: ['hair prp', 'prp hair', 'prp for hair', 'scalp prp'],
  },
];

/** Chapters visitors may see: live ones, plus drafts when `showDrafts`. */
export function visibleChapters(showDrafts: boolean): HowItWorksChapter[] {
  return CHAPTERS.filter((ch) => ch.live || showDrafts);
}

export function bookingHref(ch: HowItWorksChapter): string {
  const p = new URLSearchParams({ service: ch.bookingService, concern: ch.bookingConcern });
  return `/book?${p.toString()}`;
}

/** Service page → matching chapter, by the service's name/slug. */
export function findChapterForService(
  nameOrSlug: string,
  chapters: HowItWorksChapter[] = CHAPTERS,
): HowItWorksChapter | undefined {
  const s = nameOrSlug.toLowerCase().replace(/[-_]+/g, ' ');
  return chapters.find((ch) => ch.serviceKeywords.some((k) => s.includes(k)));
}

export const HOW_IT_WORKS_PATH = '/treatments/how-it-works';
