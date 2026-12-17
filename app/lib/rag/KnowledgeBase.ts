import { categorySlug } from '@/app/lib/serviceCategories';
import { createHash } from 'crypto';
import { connectDB } from '@/app/lib/mongodb';
import { KnowledgeChunk, IKnowledgeChunk } from '@/app/models/KnowledgeChunk';
import { embedText } from './EmbeddingService';
import { getServiceCities, getEffectiveSlug } from '@/app/lib/serviceSeo';
import { getSettings } from '@/app/models/Settings';

export interface ChunkInput {
  title: string;
  text: string;
  category?: string;
  location?: string;
  url?: string;
}

// name + narrative + heroDescription + benefits + the service's own faq[]
// field (Service.ts already has a per-service FAQ array, separate from the
// site-wide FAQ page) — flattened into one text blob for embedding.
export function buildServiceChunk(doc: any): ChunkInput {
  const benefitsText = (doc.benefits || [])
    .map((b: any) => [b.title, b.description].filter(Boolean).join(': '))
    .join('\n');
  const faqText = (doc.faq || [])
    .map((f: any) => `Q: ${f.question}\nA: ${f.answer}`)
    .join('\n');
  const text = [doc.narrative, doc.heroDescription, benefitsText, faqText]
    .filter(Boolean)
    .join('\n\n');

  // Real service pages are nested per-city: /[location]/services/[category]/[slug]
  // (confirmed via app/sitemap.ts, which builds URLs the same way) — a flat
  // /services/<slug> route doesn't exist. Pick the first targeted city as the
  // one representative citation URL for this chunk.
  const cities = getServiceCities(doc);
  const city = cities[0];
  const url = city && doc.urlSlug
    ? `/${city}/services/${categorySlug(doc.category)}/${getEffectiveSlug(doc, city)}`
    : undefined;

  return {
    title: doc.name,
    text: text || doc.name,
    category: doc.category,
    location: city,
    url,
  };
}

// title + qualifications + bio + specializations — no individual public
// doctor page exists (confirmed: only a /doctors listing), so every doctor
// chunk links to that shared listing.
export function buildDoctorChunk(doc: any): ChunkInput {
  const text = [
    doc.title,
    doc.qualifications,
    doc.bio,
    (doc.specializations || []).join(', '),
  ].filter(Boolean).join('\n');

  return {
    title: doc.name,
    text: text || doc.name,
    location: (doc.locations || [])[0],
    url: '/doctors',
  };
}

export function buildBlogChunk(doc: any): ChunkInput {
  const text = [doc.excerpt, doc.body].filter(Boolean).join('\n\n');
  return {
    title: doc.title,
    text: text || doc.title,
    category: doc.category,
    url: doc.slug ? `/blog/${doc.slug}` : undefined,
  };
}

// clinicInfo.description + specialties + whyUs — the per-city public page
// content (app/(public)/[location]/page.tsx).
export async function buildLocationChunk(doc: any): Promise<ChunkInput> {
  const info = doc.clinicInfo || {};
  const whyUsText = (info.whyUs || [])
    .map((w: any) => [w.title, w.desc].filter(Boolean).join(': '))
    .join('\n');
  const text = [info.description, (info.specialties || []).join(', '), whyUsText]
    .filter(Boolean)
    .join('\n\n');

  const settings = await getSettings();
  const clinicName = settings.clinicProfile?.name || 'DR Youth Clinic';

  return {
    title: `${clinicName} — ${doc.location}`,
    text: text || doc.location,
    location: doc.location,
    url: doc.location ? `/${doc.location}` : undefined,
  };
}

// title + description + category + sessions/duration — feeds the AI chatbot
// with real patient-result context (e.g. "how many sessions for hair PRP?").
export function buildResultChunk(doc: any): ChunkInput {
  const facts = [
    doc.sessions ? `Sessions: ${doc.sessions}` : '',
    doc.duration ? `Duration: ${doc.duration}` : '',
    doc.patientAge ? `Patient age: ${doc.patientAge}` : '',
  ].filter(Boolean).join('\n');
  const text = [doc.description, facts].filter(Boolean).join('\n\n');

  return {
    title: doc.title,
    text: text || doc.title,
    category: doc.category,
    location: doc.branch && doc.branch !== 'all' ? doc.branch : undefined,
    url: doc.slug ? `/results/${doc.slug}` : '/results',
  };
}

// title + description + features + terms — feeds the AI chatbot/RAG with
// live offer context (e.g. "what packages do you have for hair loss?").
export async function buildOfferChunk(doc: any): Promise<ChunkInput> {
  const settings = await getSettings();
  const currency = settings.clinicProfile?.currencySymbol || '₹';
  const featuresText = (doc.features || []).join('\n');
  const priceText = doc.originalPrice && doc.discountedPrice
    ? `Original price: ${currency}${doc.originalPrice}, Offer price: ${currency}${doc.discountedPrice}`
    : '';
  const text = [doc.description, featuresText, priceText, doc.terms].filter(Boolean).join('\n\n');

  return {
    title: doc.title,
    text: text || doc.title,
    category: doc.category,
    url: '/offers',
  };
}

// Admin-authored policies/treatment guides/research notes/internal notes —
// one flexible content type instead of four near-identical models, since
// they're all "title + free text, embed it" from the knowledge base's
// point of view.
export function buildDocumentChunk(doc: any): ChunkInput {
  return {
    title: doc.title,
    text: doc.body || doc.title,
    category: doc.docType,
  };
}

// Flattens visible slide text (title/subtitle/description/quote elements)
// into one blob — enough for the AI assistant to answer "what stories do
// you have about X" without needing to render the story itself.
export function buildStoryChunk(doc: any): ChunkInput {
  const slideText = (doc.slides || [])
    .flatMap((s: any) => (s.elements || [])
      .filter((e: any) => e.visible)
      .map((e: any) => e.data?.text || e.data?.title || e.data?.label || ''))
    .filter(Boolean)
    .join('\n');
  const text = [doc.description, slideText].filter(Boolean).join('\n\n');

  return {
    title: doc.title,
    text: text || doc.title,
    category: doc.tags?.[0],
    url: doc.slug ? `/web-stories/${doc.slug}` : '/web-stories',
  };
}

// title + AI summary + transcript + chapter labels + inline FAQ — whichever
// of these exist; a freshly-added video with only free (Level 1) metadata
// still gets a usable chunk from just its title/category.
export function buildVideoChunk(doc: any): ChunkInput {
  const chapterText = (doc.chapters || []).map((c: any) => c.label).filter(Boolean).join(', ');
  const faqText = (doc.faq || []).map((f: any) => `Q: ${f.question}\nA: ${f.answer}`).join('\n');
  const text = [doc.aiSummary, doc.transcript, chapterText && `Chapters: ${chapterText}`, faqText]
    .filter(Boolean)
    .join('\n\n');

  return {
    title: doc.title,
    text: text || doc.title,
    category: doc.category,
    // /shorts/[slug] doesn't have a public route yet (a later phase per the
    // Academy migration plan) — every video links to /academy/[slug] for now.
    url: doc.slug ? `/academy/${doc.slug}` : '/academy',
  };
}

export function buildFaqChunk(faq: { question: string; answer: string; category?: string }): ChunkInput {
  return {
    title: faq.question,
    text: `Q: ${faq.question}\nA: ${faq.answer}`,
    category: faq.category,
    url: '/faqs',
  };
}

// Stable id for an FAQ chunk — FAQs have no natural _id (STATIC_FAQS is a TS
// array, CMS FAQs live inside a Mixed blob), so the question text itself is
// the identity. sha1 keeps sourceId a short, deterministic string.
export function faqSourceId(question: string): string {
  return createHash('sha1').update(question).digest('hex');
}

// Site FAQs (built-in + homepage) are keyed by a 40-char sha1 of the question;
// FAQ-library entries (the Faq model) by their 24-char database id. Both use
// sourceType 'faq', so clean-up must only ever touch its own kind.
export const SITE_FAQ_ID = /^[a-f0-9]{40}$/;
export const LIBRARY_FAQ_ID = /^[a-f0-9]{24}$/;

// Built-in + homepage FAQs, deduped by question (homepage wins), with ids.
export function currentSiteFaqs(
  staticFaqs: { question: string; answer: string; category?: string }[],
  cmsFaqs: { question: string; answer: string; category?: string }[]
): Array<{ id: string; question: string; answer: string; category?: string }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; question: string; answer: string; category?: string }> = [];
  for (const faq of [...cmsFaqs, ...staticFaqs]) {
    if (!faq?.question || seen.has(faq.question)) continue;
    seen.add(faq.question);
    out.push({ id: faqSourceId(faq.question), ...faq });
  }
  return out;
}

// Removes site-FAQ entries whose question no longer exists. Never touches
// FAQ-library entries (those leave via the Faq model's own hooks).
export async function removeStaleSiteFaqChunks(currentIds: Set<string>): Promise<number> {
  await connectDB();
  const existing = await (KnowledgeChunk as any).find({ sourceType: 'faq' }).select('sourceId').lean();
  const staleIds = existing
    .map((c: any) => String(c.sourceId))
    .filter((id: string) => SITE_FAQ_ID.test(id) && !currentIds.has(id));
  if (staleIds.length === 0) return 0;
  const res = await (KnowledgeChunk as any).deleteMany({ sourceType: 'faq', sourceId: { $in: staleIds } });
  return res.deletedCount || 0;
}

// Builders are looked up by sourceType so syncKnowledgeChunk stays a single
// entry point as more source types are wired in later steps.
const BUILDERS: Partial<Record<IKnowledgeChunk['sourceType'], (doc: any) => ChunkInput | Promise<ChunkInput>>> = {
  service: buildServiceChunk,
  doctor: buildDoctorChunk,
  blog: buildBlogChunk,
  location: buildLocationChunk,
  result: buildResultChunk,
  offer: buildOfferChunk,
  document: buildDocumentChunk,
  story: buildStoryChunk,
  faq: buildFaqChunk,
  video: buildVideoChunk,
};

export async function upsertChunk(
  sourceType: IKnowledgeChunk['sourceType'],
  sourceId: string,
  chunk: ChunkInput
): Promise<void> {
  await connectDB();
  const embedding = await embedText(chunk.text);
  await (KnowledgeChunk as any).findOneAndUpdate(
    { sourceType, sourceId },
    {
      $set: {
        ...chunk,
        embedding,
        embeddingModel: 'gemini-embedding-001',
        embeddingUpdatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

export async function removeChunk(sourceType: IKnowledgeChunk['sourceType'], sourceId: string): Promise<void> {
  await connectDB();
  await (KnowledgeChunk as any).deleteOne({ sourceType, sourceId });
}

// Single entry point called from each model's save/update hooks. Silently
// no-ops for source types that don't have a builder wired up yet (rolled out
// incrementally across steps) rather than throwing on an unrecognized type.
export async function syncKnowledgeChunk(sourceType: IKnowledgeChunk['sourceType'], doc: any): Promise<void> {
  const builder = BUILDERS[sourceType];
  if (!builder || !doc?._id) return;
  await connectDB();
  const chunk = await builder(doc);
  await upsertChunk(sourceType, String(doc._id), chunk);
}

// Reconciles the full current FAQ set (static + CMS) against existing
// sourceType:'faq' chunks — upserts every current question, and removes any
// chunk whose question no longer exists (a deleted/renamed FAQ). CMS entries
// take priority on a question-text collision, mirroring the same priority
// direction as the merge in app/(public)/faqs/page.tsx. Each FAQ is upserted
// independently — one embedding failure doesn't abort the rest of the batch,
// same principle as the admin reindex route.
export async function syncFaqChunks(
  staticFaqs: { question: string; answer: string; category: string }[],
  cmsFaqs: { question: string; answer: string; category?: string }[]
): Promise<{ upserted: number; removed: number; failed: { question: string; error: string }[] }> {
  await connectDB();

  let upserted = 0;
  const currentIds = new Set<string>();
  const failed: { question: string; error: string }[] = [];
  for (const faq of currentSiteFaqs(staticFaqs, cmsFaqs)) {
    currentIds.add(faq.id);
    try {
      await upsertChunk('faq', faq.id, buildFaqChunk(faq));
      upserted++;
    } catch (e: any) {
      failed.push({ question: faq.question, error: e.message || String(e) });
    }
  }

  // Previously removed every 'faq' entry not in this list, which also wiped
  // the FAQ library's entries on every reindex and homepage FAQ save.
  const removed = await removeStaleSiteFaqChunks(currentIds);
  return { upserted, removed, failed };
}
