import mongoose, { Schema, Document } from 'mongoose';
import { syncKnowledgeChunk } from '@/app/lib/rag/KnowledgeBase';
import { FocalPointSchema } from '@/app/models/shared/imageSchema';
import type { FocalPoint } from '@/app/lib/media/focalPoint';
import { blocksToPlainText } from '@/app/lib/contentBlocks/types';

export interface ILocationSeo {
  location: string;
  metaTitle?: string;
  metaDescription?: string;
  urlSlug?: string;
  // true once an admin has directly edited this city's fields — distinguishes
  // "Edited Manually" from "inherited from the shared default" in the UI.
  isCustomized?: boolean;
}

export interface IService extends Document {
  // Basic Info
  name: string;
  internalCode: string;
  location: string;
  // Explicit set of cities this service is shown at (e.g. ['chennai','bangalore','kochi']).
  // Optional and additive — documents created before this existed have no
  // targetLocations, and fall back to the legacy single `location` field
  // (a specific city, or 'all' meaning every city) everywhere this is read.
  targetLocations?: string[];
  // The shared service this branch copy was split from. Such a page stays
  // noindex until it has its own local intro (app/lib/serviceSeo.ts).
  copiedFrom?: mongoose.Types.ObjectId;
  category: 'Skin' | 'Hair' | 'Laser' | 'Plastic Surgery' | 'Other';
  // Patient-facing concerns this treatment addresses (e.g. 'Acne',
  // 'Pigmentation') — drives the navbar mega menu's "By Concern" group.
  concerns?: string[];

  // SEO
  metaTitle: string;
  metaDescription: string;
  urlSlug: string;
  // Addresses this page used to have. Each one permanently redirects to the
  // current slug, so a renamed page keeps its Google results and ad links.
  previousSlugs?: string[];
  keywords: string[];
  seoScore?: number;
  // Sparse per-city overrides of metaTitle/metaDescription/urlSlug — only
  // cities that differ from the shared defaults above need an entry here.
  // This is what lets one service (shared treatment content) rank
  // independently in each city instead of requiring a duplicate document
  // per city just to vary the title.
  locationSeo?: ILocationSeo[];

  // Content
  narrative: string;
  // Structured Content Block Builder version of `narrative` — additive; when
  // present, the public page renders this instead of the plain-text
  // `narrative` paragraph. `narrative` stays as the fallback for services
  // that haven't been converted to blocks yet, and as the plain-text source
  // for SEO meta description / schema.org fallbacks when blocks are absent.
  narrativeBlocks?: Array<{ id: string; type: string; visible: boolean; data: Record<string, any> }>;
  heroDescription?: string;
  idealFor?: string[];
  sessionsRequired?: string;
  recoveryTime?: string;
  technology?: string;
  anaesthesia?: string;
  recoveryStages?: Array<{ phase: string; icon: string; label: string; description: string }>;
  sessionsCount?: number;
  journeyPhases?: Array<{ title: string; description: string }>;
  treatmentSteps?: Array<{ title: string; description: string }>;
  myths?: Array<{ myth: string; fact: string }>;
  faq?: Array<{ question: string; answer: string }>;
  benefits: Array<{
    icon: string;
    title: string;
    description: string;
  }>;
  whyChooseUs?: string[];

  // Interactive Journey Explorer — fixed, doctor-authored stages (distinct from
  // the AI-personalised journey simulator, which stays free-text/AI-generated).
  journeyExplorer?: Array<{
    stage: string;
    progressPercent: number;
    summary: string;
    doctorTip?: string;
    dos?: string[];
    donts?: string[];
    faqs?: Array<{ question: string; answer: string }>;
  }>;
  journeyExplorerVisible: boolean;

  // Treatment Comparison — most fields reuse existing price/duration/
  // sessionsRequired/recoveryTime/idealFor; painLevel is the only new axis.
  painLevel?: 'None' | 'Mild' | 'Moderate' | 'High';
  comparisonVisible: boolean;

  // Aftercare Calendar
  aftercareGuidance?: Array<{ activity: string; waitPeriod?: string; guidance: string }>;
  aftercareVisible: boolean;

  // Media
  heroImage: {
    url: string;
    publicId: string;
    focalPoint?: FocalPoint;
  };
  beforeAfterImages: Array<{
    before: { url: string; publicId: string };
    after: { url: string; publicId: string };
    // One focal point per pair, not per image — before/after must use
    // identical framing so the comparison itself isn't misleading.
    focalPoint?: FocalPoint;
  }>;

  // Pricing & Duration
  price: number;
  duration: number;
  currency: string;

  // Status
  status: 'draft' | 'active' | 'hidden';
  publishedAt?: Date;

  // Per-record Content Layout Engine opt-in — lets the new registry-driven
  // sidebar (Section docs) roll out one service at a time, side by side with
  // the existing hardcoded sidebar, instead of a single global switch.
  layoutEngineEnabled?: boolean;

  // Timestamps
  createdAt: Date;
  updatedAt: Date;
}

const ServiceSchema = new Schema<IService>(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      minlength: [3, 'Name must be at least 3 characters'],
    },
    internalCode: {
      type: String,
      unique: true,
      index: true,
      match: /^SRV-\d{3}$/,
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      // 'all' shows the same service at every clinic location instead of
      // requiring a separate duplicate document per city. Kept as a
      // required legacy field (auto-derived from targetLocations on save
      // when that's set) so every existing query that reads `location`
      // keeps working without a migration.
      enum: ['all', 'chennai', 'bangalore', 'coimbatore', 'kochi'],
      lowercase: true,
    },
    targetLocations: {
      type: [String],
      enum: ['chennai', 'bangalore', 'coimbatore', 'kochi'],
      default: undefined,
    },
    copiedFrom: { type: Schema.Types.ObjectId, ref: 'Service' },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: ['Skin', 'Hair', 'Laser', 'Plastic Surgery', 'Other'],
    },

    // SEO
    metaTitle: {
      type: String,
      maxlength: [60, 'Meta title should be max 60 characters'],
    },
    metaDescription: {
      type: String,
      maxlength: [160, 'Meta description should be max 160 characters'],
    },
    urlSlug: {
      type: String,
      lowercase: true,
      match: /^[a-z0-9-]+$/,
      index: true,
    },
    previousSlugs: { type: [String], default: undefined },
    concerns: { type: [String], default: [] },
    keywords: [String],
    seoScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    locationSeo: {
      type: [
        {
          location: { type: String, enum: ['chennai', 'bangalore', 'coimbatore', 'kochi'], required: true },
          metaTitle: { type: String, maxlength: 60 },
          metaDescription: { type: String, maxlength: 160 },
          urlSlug: { type: String, lowercase: true, match: /^[a-z0-9-]+$/ },
          isCustomized: { type: Boolean, default: false },
          // City-specific copy, so this city's page isn't a near-copy of the
          // others (Google skips near-duplicates). See app/lib/serviceSeo.ts.
          localIntro: { type: String, maxlength: 1500 },
          localFaq: {
            type: [{ question: { type: String, maxlength: 200 }, answer: { type: String, maxlength: 1000 } }],
            default: undefined,
          },
        },
      ],
      default: undefined,
    },

    // Content
    narrative: {
      type: String,
      maxlength: 5000,
    },
    narrativeBlocks: {
      type: [
        {
          id: { type: String, required: true },
          type: { type: String, required: true },
          visible: { type: Boolean, default: true },
          data: { type: Schema.Types.Mixed, default: {} },
        },
      ],
      default: undefined,
    },
    heroDescription: {
      type: String,
      maxlength: 220,
    },
    idealFor: [String],
    sessionsRequired: { type: String, default: '' },
    recoveryTime: { type: String, default: '' },
    technology: { type: String, default: '' },
    anaesthesia: { type: String, default: '' },
    recoveryStages: [{ phase: String, icon: String, label: String, description: String }],
    sessionsCount: { type: Number, default: 6, min: 1, max: 30 },
    journeyPhases: [{ title: String, description: String }],
    treatmentSteps: [{ title: String, description: String }],
    myths: [{ myth: String, fact: String }],
    faq: [{ question: String, answer: String }],
    benefits: [
      {
        icon: String,
        title: String,
        description: String,
      },
    ],
    whyChooseUs: [String],

    journeyExplorer: [
      {
        stage: String,
        progressPercent: { type: Number, min: 0, max: 100, default: 0 },
        summary: String,
        doctorTip: String,
        dos: [String],
        donts: [String],
        faqs: [{ question: String, answer: String }],
      },
    ],
    journeyExplorerVisible: { type: Boolean, default: true },

    // Optional — the admin form defaults this to '' when unset, and Mongoose's
    // enum validator (unlike `required`) rejects '' since it isn't one of the
    // listed values. Treat blank as "not answered" instead of an invalid pick.
    painLevel: {
      type: String,
      enum: ['None', 'Mild', 'Moderate', 'High'],
      set: (v: string) => (v === '' ? undefined : v),
    },
    comparisonVisible: { type: Boolean, default: true },

    aftercareGuidance: [
      {
        activity: String,
        waitPeriod: String,
        guidance: String,
      },
    ],
    aftercareVisible: { type: Boolean, default: true },

    // Media
    heroImage: {
      url: String,
      publicId: String,
      focalPoint: { type: FocalPointSchema, default: undefined },
    },
    beforeAfterImages: [
      {
        before: {
          url: String,
          publicId: String,
        },
        after: {
          url: String,
          publicId: String,
        },
        focalPoint: { type: FocalPointSchema, default: undefined },
      },
    ],

    // Pricing
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: 0,
    },
    duration: {
      type: Number,
      required: [true, 'Duration is required'],
      min: 5,
      max: 480,
    },
    currency: {
      type: String,
      default: 'INR',
      enum: ['INR', 'USD', 'EUR'],
    },

    // Status
    status: {
      type: String,
      default: 'draft',
      enum: ['draft', 'active', 'hidden'],
    },
    publishedAt: Date,

    layoutEngineEnabled: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

// Matches the actual hot query shape used on every city/category listing
// and service-detail page load: `{ status: 'active', category, $or: [...] }`
// — the equality prefix (status+category) narrows via this compound index,
// targetLocations gets its own multikey index for the array-membership half
// of that $or (Mongo can't serve both branches of an $or from one compound
// index when one branch touches an array field).
ServiceSchema.index({ status: 1, category: 1 });
ServiceSchema.index({ targetLocations: 1 });

// Deterministic content-completeness score (0-100) — not a live search-ranking
// signal, just how much of the on-page/SEO content an admin has actually filled
// in. Recomputed on every save so it stays honest as content changes. Exported
// so the admin edit route (findByIdAndUpdate, not .save()) can compute it
// directly against the request body — see the route-level comment for why
// that's more reliable than a pre('findOneAndUpdate') hook here.
export function computeSeoScore(svc: any): number {
  let score = 0;
  const metaTitleLen = svc.metaTitle?.length ?? 0;
  const metaDescLen = svc.metaDescription?.length ?? 0;

  if (metaTitleLen >= 30 && metaTitleLen <= 60) score += 15;
  else if (metaTitleLen > 0) score += 7;

  if (metaDescLen >= 70 && metaDescLen <= 160) score += 15;
  else if (metaDescLen > 0) score += 7;

  if ((svc.keywords?.length ?? 0) >= 3) score += 10;
  if (svc.urlSlug) score += 5;
  if (svc.heroImage?.url) score += 10;
  // Credits whichever body-content field actually has substance — the
  // legacy plain-text `narrative` field, or the structured Content Block
  // Builder's `narrativeBlocks` (blocksToPlainText flattens headings/
  // paragraphs/lists/etc. to text for exactly this kind of length check).
  // Before this, a service written entirely via the block builder — even
  // a long, complete one — always scored 0 here because `narrative` itself
  // stayed empty, which is why the SEO score looked "stuck" despite content
  // clearly being added.
  const narrativeBlocksTextLen = blocksToPlainText(svc.narrativeBlocks, 1000).length;
  if (Math.max(svc.narrative?.length ?? 0, narrativeBlocksTextLen) >= 300) score += 15;
  if (svc.heroDescription) score += 10;
  if ((svc.benefits?.length ?? 0) >= 3) score += 10;
  if ((svc.faq?.length ?? 0) >= 3) score += 10;

  return score;
}

// Auto-generate fields before save.
// Mongoose 6+: async hooks resolve via the returned Promise — do NOT call next().
ServiceSchema.pre('save', async function () {
  if (!this.internalCode) {
    // Highest code + 1, not a count: after any delete a count repeats a code
    // that is still in use, and the unique index rejects the save.
    const last: any = await mongoose.model('Service').findOne({ internalCode: /^SRV-\d{3}$/ })
      .sort({ internalCode: -1 }).select('internalCode').lean();
    const next = last ? Number(last.internalCode.slice(4)) + 1 : 1;
    this.internalCode = `SRV-${String(next).padStart(3, '0')}`;
  }

  if (!this.urlSlug && this.name) {
    this.urlSlug = this.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  if (!this.metaTitle && this.name) {
    this.metaTitle = this.location === 'all'
      ? `${this.name} | DR Youth Clinic`
      : `${this.name} in ${this.location.charAt(0).toUpperCase() + this.location.slice(1)} | DR Youth Clinic`;
  }

  this.seoScore = computeSeoScore(this);
});

// A pre('findOneAndUpdate') hook used to live here to recompute the score
// on the admin edit route's findByIdAndUpdate calls (which bypass the
// 'save' hook above). Removed: under this Mongoose version, a plain update
// body gets split into a top-level object plus an accompanying, separately-
// applied update.$set before the hook runs, and mutating either (even via
// this.setUpdate()) was silently not reflected in the persisted document —
// every edit reset seoScore to 0 regardless of actual content. The admin
// route now computes computeSeoScore(body) directly against the request
// body before calling findByIdAndUpdate, which sidesteps the update-casting
// entirely — see app/api/admin/services/[id]/route.ts.

// Keeps the RAG knowledge base (KnowledgeChunk) in sync whenever a service is
// created or edited. Fire-and-forget + logged, never allowed to fail the
// actual save — a knowledge-base sync hiccup must not block admin content edits.
// Branch copies are skipped: they repeat the original's text, and several
// identical chunks would crowd other treatments out of the AI chat's answers.
ServiceSchema.post('save', function (doc) {
  if (doc.copiedFrom) return;
  syncKnowledgeChunk('service', doc).catch((e) => console.error('[KB] service sync failed', e));
});

// pre('findOneAndUpdate') above only has the update payload, not the full
// resulting document — insufficient for a knowledge chunk, which needs the
// complete name/narrative/benefits/faq. Every admin PUT route already passes
// {returnDocument: 'after'}, so post('findOneAndUpdate') receives the updated doc directly.
ServiceSchema.post('findOneAndUpdate', function (doc) {
  if (doc && !doc.copiedFrom) syncKnowledgeChunk('service', doc).catch((e) => console.error('[KB] service sync failed', e));
});

export const Service = mongoose.models.Service || mongoose.model('Service', ServiceSchema);
