import { getEffectiveSlug } from '@/app/lib/serviceSeo';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { CACHE_SAFETY_NET_SECONDS } from '@/app/lib/cacheConfig';
import { connectDB } from '@/app/lib/mongodb';
import { HomepageSection } from '@/app/models/HomepageSection';
import { Review, PUBLIC_REVIEW_FIELDS } from '@/app/models/Review';
import { Doctor } from '@/app/models/Doctor';
import { Video } from '@/app/models/Video';
import { Blog } from '@/app/models/Blog';
import { Service } from '@/app/models/Service';
import { Result, PUBLISHED_RESULT } from '@/app/models/Result';
import { Achievement } from '@/app/models/Achievement';
import { Story } from '@/app/models/Story';
// Registers StoryType with Mongoose for the .populate('storyType') call
// below — each API route/page is bundled as its own isolated serverless
// function in production, so this model is never registered here unless
// imported directly (unlike `next dev`'s one shared, already-warmed process).
import '@/app/models/StoryType';
import { Faq } from '@/app/models/Faq';
import { getSettings } from '@/app/models/Settings';
import { getSiteConfig } from '@/app/lib/siteConfig';
import { consultationWording } from '@/app/lib/consultationWording';
import { getCachedCategories } from '@/app/lib/getCachedCategories';
import { PageSeo } from '@/app/models/PageSeo';
import { LocationContent } from '@/app/models/LocationContent';
import Booking from '@/app/models/Booking';
import { HOMEPAGE_DEFAULTS } from '@/app/lib/homepageDefaults';
import { scrubClaims } from '@/app/lib/patientClaims';
import { normalizeLegacyImageUrls } from '@/app/lib/legacyImageUrls';
import { resolveBanner, resolveSpotlight } from '@/app/lib/banners/resolveBanner';
import BannerCarousel from '@/app/components/banners/BannerCarousel';
import HomepageOfferSplash from '@/app/components/banners/HomepageOfferSplash';
import BannerRenderer from '@/app/components/banners/BannerRenderer';

import HeroSection from '@/app/components/homepage/HeroSection';
import StatsBar from '@/app/components/homepage/StatsBar';
import ConsultationFormBar from '@/app/components/homepage/ConsultationFormBar';
import ServicesCards from '@/app/components/homepage/ServicesCards';
import BeforeAfterSection from '@/app/components/homepage/BeforeAfterSection';
import AchievementsSection from '@/app/components/homepage/AchievementsSection';
import DoctorsSection from '@/app/components/homepage/DoctorsSection';
import FounderSection from '@/app/components/homepage/FounderSection';
import TrustTimeline from '@/app/components/homepage/TrustTimeline';
import HomepageLocations from '@/app/components/homepage/HomepageLocations';
import CTAStrip from '@/app/components/homepage/CTAStrip';
import CampaignSpotlight from '@/app/components/homepage/CampaignSpotlight';
import TestimonialsSlider from '@/app/components/homepage/TestimonialsSlider';
import FAQAccordion from '@/app/components/homepage/FAQAccordion';
import { FAQSchema } from '@/app/components/SchemaMarkup';
import BlogInsights from '@/app/components/homepage/BlogInsights';
import VideoAcademySection from '@/app/components/homepage/VideoAcademySection';
import WebStoriesSection from '@/app/components/homepage/WebStoriesSection';
import VideoReelsSection, { type WatchMediaItem } from '@/app/components/homepage/VideoReelsSection';
import { renderZoneSections } from '@/app/components/layoutEngine/renderZoneSections';
import { HOME_PAGE_ID } from '@/app/lib/layoutEngine/pseudoPageId';
export const revalidate = 300;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || '';

const getHomeSeo = unstable_cache(
  async () => {
    try {
      await connectDB();
      return PageSeo.findOne({ pageKey: 'home' } as any).lean() as Promise<any>;
    } catch { return null; }
  },
  ['home-seo'],
  { revalidate: 300, tags: ['page-seo'] }
);

const getCachedLocationEmbeds = unstable_cache(
  async () => {
    try {
      await connectDB();
      const docs = await LocationContent.find({
        location: { $in: ['chennai', 'bangalore', 'coimbatore', 'kochi'] },
      } as any).lean() as any[];
      return Object.fromEntries(
        docs.map((d) => [d.location, {
          googleMapsUrl:  (d as any).googleMapsUrl  || '',
          mapEmbedUrl:    (d as any).mapEmbedUrl    || '',
          heroImageUrl:   (d as any).heroImage?.url || '',
          clinicInfo:     (d as any).clinicInfo     || null,
        }])
      );
    } catch { return {}; }
  },
  ['location-embeds-v1'],
  { revalidate: 300, tags: ['location-content'] }
);

export async function generateMetadata(): Promise<Metadata> {
  try {
    const seo = await getHomeSeo();
    if (seo?.metaTitle) {
      return {
        // The homepage title stands alone (doesn't follow the "%s | DR Youth
        // Clinic" template every other page uses) — .absolute bypasses the
        // root layout's template, since an admin-authored homepage title is
        // meant to be the complete brand tagline, not a suffixed page title.
        title: { absolute: seo.metaTitle },
        description: seo.metaDescription || undefined,
        alternates: { canonical: `${SITE_URL}/` },
        openGraph: {
          title: seo.metaTitle,
          description: seo.metaDescription || '',
          url: SITE_URL,
          siteName: 'DR Youth Clinic',
          type: 'website',
          locale: 'en_IN',
        },
        twitter: {
          card: 'summary_large_image',
          title: seo.metaTitle,
          description: seo.metaDescription || '',
        },
      };
    }
  } catch {
    // fall through to static defaults
  }
  return {
    title: { absolute: 'DR Youth Clinic – Advanced Skin & Aesthetic Care' },
    description: 'Skin, hair and aesthetic treatments in Chennai, Bangalore, Coimbatore and Kochi.',
    alternates: { canonical: `${SITE_URL}/` },
    openGraph: {
      title: 'DR Youth Clinic – Advanced Skin & Aesthetic Care',
      description: 'Skin, hair and aesthetic treatments in Chennai, Bangalore, Coimbatore and Kochi.',
      url: SITE_URL,
      siteName: 'DR Youth Clinic',
      type: 'website',
      locale: 'en_IN',
    },
  };
}

type SectionOrderItem = {
  key: string;
  visible: boolean;
  order: number;
};

// The admin Homepage Builder's drag-and-drop reorder writes directly to each
// section's `order` field (see app/admin/homepage/page.tsx's handleReorder) —
// this must stay the sole source of truth for display order here, or admin
// reordering has no effect on the live site.
function sortPublicSections(sections: SectionOrderItem[]) {
  return [...sections].sort((a, b) => a.order - b.order);
}

// Sections below the first screen skip layout and paint until they near the
// viewport (.cv-auto in globals.css). On a slow phone the first layout of the
// whole 14,000 px page took about 0.4 s before anything showed. Sections with
// full-screen pop-ups stay out: containment would trap a position: fixed modal
// inside the section.
const DEFER_LAYOUT_SKIP = new Set(['hero', 'doctors', 'testimonials']);
function deferLayoutClass(key: string, index: number): string | undefined {
  return index >= 2 && !DEFER_LAYOUT_SKIP.has(key) ? 'cv-auto' : undefined;
}

const DEFAULT_SECTIONS = {
  sectionData: Object.fromEntries(
    Object.entries(HOMEPAGE_DEFAULTS).map(([k, v]) => [k, v.data])
  ),
  sectionOrder: sortPublicSections(
    Object.entries(HOMEPAGE_DEFAULTS)
      .filter(([k]) => !['topbar', 'header', 'footer'].includes(k))
      .map(([k, v]) => ({ key: k, visible: v.visible, order: v.order }))
  ),
};

// Bump cache key whenever the normalizer logic changes to avoid serving stale data.
const getCachedSections = unstable_cache(
  async () => {
    try {
      await connectDB();
      const raw = await HomepageSection.find({} as any).sort({ order: 1 }).lean() as any[];

      if (raw.length === 0) return DEFAULT_SECTIONS;

      return {
        sectionData: Object.fromEntries(
          raw.map((s) => [
            s.sectionKey,
            normalizeLegacyImageUrls({ ...s.data, visible: s.visible }),
          ])
        ),
        sectionOrder: raw
          .filter((s) => !['topbar', 'header', 'footer'].includes(s.sectionKey))
          .map((s) => ({ key: s.sectionKey, visible: s.visible, order: s.order })),
      };
    } catch {
      return DEFAULT_SECTIONS;
    }
  },
  ['homepage-sections-v3'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['homepage-layout'] }
);

const getCachedReviews = unstable_cache(
  async (count: number, source: string, location: string, service: string) => {
    try {
      await connectDB();
      const settings = await getSettings();
      const minRating = settings.content?.testimonialMinRating ?? 1;
      const filter: Record<string, any> = { isVisible: true, showOnHomepage: true, rating: { $gte: minRating } };
      if (source) filter.source = source;
      if (location) filter.location = location;
      if (service) filter.services = service;
      const docs = await Review.find(filter as any)
        .sort({ isFeatured: -1, displayOrder: 1, createdAt: -1 })
        .limit(Math.min(count, 50))
        .select(PUBLIC_REVIEW_FIELDS)
        .lean();
      return JSON.parse(JSON.stringify(docs));
    } catch {
      return [];
    }
  },
  ['homepage-reviews-v2'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['reviews'] }
);

const getCachedDoctors = unstable_cache(
  async (location: string) => {
    try {
      await connectDB();
      const filter = location
        ? { locations: { $in: [location, 'all'] }, active: true }
        : { active: true };
      const docs = await Doctor.find(filter as any)
        .sort({ order: 1, createdAt: -1 })
        .select('name slug title role photo qualifications experience locations linkedIn')
        .lean();
      return JSON.parse(JSON.stringify(docs));
    } catch {
      return [];
    }
  },
  ['homepage-doctors-v2'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['doctors'] }
);

const getCachedBlogPosts = unstable_cache(
  async () => {
    try {
      await connectDB();
      const posts = await Blog.find({ active: true } as any)
        .sort({ featured: -1, publishedAt: -1 })
        .limit(3)
        .lean();
      return JSON.parse(JSON.stringify(posts));
    } catch {
      return [];
    }
  },
  ['homepage-blog-v1'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['blog'] }
);

// Feeds the homepage's before_after carousel — Result docs replaced the old
// embedded HomepageSection.data.pairs as the source of truth (admin now
// manages these from Admin → Results), so the carousel must read from here
// or it's frozen on whatever pairs existed at the time of that migration.
const getCachedResultPairs = unstable_cache(
  async () => {
    try {
      await connectDB();
      const docs = await (Result as any)
        .find(PUBLISHED_RESULT)
        .sort({ order: 1, createdAt: -1 })
        .limit(6)
        .lean();
      return JSON.parse(JSON.stringify(docs));
    } catch {
      return [];
    }
  },
  ['homepage-result-pairs'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['results'] }
);

// Feeds the achievements section — same "live collection, not embedded
// section data" pattern as getCachedResultPairs above.
const getCachedAchievements = unstable_cache(
  async () => {
    try {
      await connectDB();
      const docs = await (Achievement as any)
        .find({ active: true })
        .sort({ order: 1, createdAt: -1 })
        .lean();
      return JSON.parse(JSON.stringify(docs));
    } catch {
      return [];
    }
  },
  ['homepage-achievements'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['achievements'] }
);

const getCachedFeaturedVideos = unstable_cache(
  async () => {
    try {
      await connectDB();
      const docs = await (Video as any)
        .find({ status: 'published' } as any)
        .sort({ featured: -1, displayOrder: 1, createdAt: -1 })
        .limit(9)
        .select('title platform format youtubeId instagramUrl thumbnail duration doctor slug category categories featured')
        .populate('doctor', 'name')
        .lean();
      return JSON.parse(JSON.stringify(docs));
    } catch {
      return [];
    }
  },
  ['homepage-video-academy'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['videos'] }
);

// Maps a Video document (app/models/Video.ts) to VideoReelsSection's
// WatchMediaItem — 'video' format renders in the grid, 'short'/'reel' both
// render in the "Shorts & Reels" tray (the mockup already treats those as
// one combined section; ReelCard's own Shorts-vs-Reels badge text is
// already correctly platform-derived, so no separate third `kind` is
// needed). No `views` — this codebase has no real view-count data source
// for either platform, and fabricating one would violate the same
// no-fabricated-numbers rule the trust_timeline section follows.
function toWatchMedia(docs: any[]): WatchMediaItem[] {
  return docs.map((v) => ({
    id: String(v._id),
    kind: v.format === 'video' ? 'video' : 'reel',
    platform: v.platform === 'instagram' ? 'instagram' : 'youtube',
    title: v.title,
    doctor: v.doctor?.name,
    views: '',
    duration: v.duration || undefined,
    thumbnail: v.thumbnail?.url ? { url: v.thumbnail.url, alt: v.title } : undefined,
    youtubeId: v.platform === 'youtube' ? v.youtubeId : undefined,
    href: v.platform === 'instagram' ? v.instagramUrl : undefined,
  }));
}

// Live counts only — never admin-editable, so this section can't show fabricated
// numbers (see the comment on the trust_timeline default in homepageDefaults.ts).
const getCachedTrustStats = unstable_cache(
  async () => {
    try {
      await connectDB();
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const weekStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const [todayCount, weekCount, monthPatients] = await Promise.all([
        (Booking as any).countDocuments({ createdAt: { $gte: todayStart } }),
        (Booking as any).countDocuments({ status: 'completed', updatedAt: { $gte: weekStart } }),
        (Booking as any).distinct('phone', { status: 'completed', updatedAt: { $gte: monthStart } }),
      ]);

      return { todayCount, weekCount, monthCount: monthPatients.length };
    } catch {
      return null;
    }
  },
  ['homepage-trust-timeline'],
  { revalidate: 300, tags: ['bookings'] }
);

// Real active-service counts per category, for the homepage's category
// cards — never fabricated, always reflects what's actually bookable.
// Per-category list of bookable services (name + effective city slug) for the
// homepage cards' hover quick-menu. Chennai is the homepage's fixed default
// city (see resolvedLocation), so the slugs resolve for that city.
const getCachedQuickServices = unstable_cache(
  async (city: string) => {
    try {
      await connectDB();
      const [svcs, categories] = await Promise.all([
        (Service as any).find({
          status: 'active',
          $or: [{ targetLocations: city }, { targetLocations: { $exists: false }, location: { $in: [city, 'all'] } }],
        }).select('name category urlSlug locationSeo targetLocations location').sort({ createdAt: 1 }).limit(200).lean(),
        getCachedCategories(),
      ]);
      const slugByDb: Record<string, string> = {};
      for (const c of categories) slugByDb[c.dbKey] = c.slug;
      const out: Record<string, { name: string; slug: string }[]> = {};
      for (const sv of svcs as any[]) {
        const catSlug = slugByDb[sv.category];
        const slug = getEffectiveSlug(sv, city);
        if (!catSlug || !slug || !sv.name) continue;
        (out[catSlug] ||= []).push({ name: sv.name, slug });
      }
      return out;
    } catch {
      return {};
    }
  },
  ['homepage-quick-services'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['services'] }
);

const getCachedServiceCategoryCounts = unstable_cache(
  async () => {
    try {
      await connectDB();
      const rows = await (Service as any).aggregate([
        { $match: { status: 'active' } },
        // Count each treatment once, not once per branch that has its own page.
        { $group: { _id: { category: '$category', name: { $toLower: { $trim: { input: '$name' } } } } } },
        { $group: { _id: '$_id.category', count: { $sum: 1 } } },
      ]);
      const byDbCategory: Record<string, number> = {};
      for (const row of rows) byDbCategory[row._id] = row.count;

      const categories = await getCachedCategories();
      const bySlug: Record<string, number> = {};
      for (const cat of categories) {
        bySlug[cat.slug] = byDbCategory[cat.dbKey] || 0;
      }
      return bySlug;
    } catch {
      return {};
    }
  },
  ['homepage-service-category-counts'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['services'] }
);

const getCachedStories = unstable_cache(
  async () => {
    try {
      await connectDB();
      const docs = await (Story as any)
        .find({ status: 'published' } as any)
        .select('-slides')
        .populate('storyType', 'name icon')
        .sort({ featured: -1, order: 1, publishedAt: -1 })
        .limit(10)
        .lean();
      return JSON.parse(JSON.stringify(docs));
    } catch {
      return [];
    }
  },
  ['homepage-web-stories'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['stories'] }
);

// Feeds the homepage FAQ accordion from the reusable Faq model (Admin →
// FAQs) instead of the old CMS-embedded array — featured first, falls back
// to whatever's in sectionData['faq'].faqs if no Faq documents exist yet
// (a fresh site that hasn't added any).
const getCachedHomepageFaqs = unstable_cache(
  async () => {
    try {
      await connectDB();
      const docs = await (Faq as any)
        .find({ active: true })
        .sort({ featured: -1, order: 1, createdAt: -1 })
        .limit(8)
        .select('question answer category')
        .lean();
      return scrubClaims(JSON.parse(JSON.stringify(docs)).map((d: any) => ({ question: d.question, answer: d.answer }))) as { question: string; answer: string }[];
    } catch {
      return [];
    }
  },
  ['homepage-faqs'],
  { revalidate: 60, tags: ['faqs'] }
);

const getCachedTestimonialsRotateMs = unstable_cache(
  async () => {
    try {
      await connectDB();
      const settings = await getSettings();
      return settings.content?.testimonialsRotateMs ?? 4000;
    } catch {
      return 4000;
    }
  },
  ['testimonials-rotate-ms'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['settings'] }
);

const SECTION_COMPONENTS: Record<string, React.ComponentType<{ data: any }>> = {
  hero: HeroSection,
  stats: StatsBar,
  consultation_form: ConsultationFormBar,
  services: ServicesCards,
  before_after: BeforeAfterSection,
  achievements: AchievementsSection,
  founder: FounderSection,
  trust_timeline: TrustTimeline,
  doctors: DoctorsSection,
  video_academy: VideoAcademySection,
  web_stories: WebStoriesSection,
  locations: HomepageLocations,
  cta_strip: CTAStrip,
  testimonials: TestimonialsSlider,
  faq: FAQAccordion,
  blog: BlogInsights,
};

export default async function Home() {
  const [{ sectionData: savedSections, sectionOrder }, { showBeforeAfterOnPublic, consultationFree }] = await Promise.all([getCachedSections(), getSiteConfig()]);
  // Claims are filtered after the cache, so a filter change applies on the next deploy
  // instead of waiting for a cache entry an older deployment saved.
  const sectionData: typeof savedSections = consultationWording(scrubClaims(savedSections), consultationFree);
  const publicSectionOrder = sortPublicSections(sectionOrder);

  const testimonialsConfig = publicSectionOrder.find((s) => s.key === 'testimonials' && s.visible);
  const td = sectionData['testimonials'] ?? {};

  // NOT read via headers()/cookies() — the exact same unguarded pattern in
  // Footer.tsx just caused a real, live production incident (every
  // /[city]/services/[category] page 500ing since Aug 17). This page
  // wasn't hit yet only because it always has a valid cached copy from the
  // initial build for stale-while-revalidate to keep serving; the same
  // static/dynamic conflict would still fire on every background
  // revalidate attempt (this page's revalidate=300), and would 500 for
  // real the moment that cached copy is ever evicted. See Footer.tsx's
  // comment for the full root cause (confirmed via `next build && next
  // start` that wrapping the calls in try/catch is not sufficient — by
  // the time either is called, Next.js has already committed to static
  // output). Both already have a safe "no signal" fallback below.
  const rawCity = '';
  const detectedCity = rawCity ? decodeURIComponent(rawCity) : '';

  // The branch the homepage's treatment cards link to is chosen in
  // Admin → Settings → Public Display ("Homepage branch"). Same 4 city
  // slugs used sitewide (Navbar.tsx, [location] routes).
  const CITY_SLUGS = ['chennai', 'bangalore', 'coimbatore', 'kochi'];
  const settingsDoc = await getSettings();
  const adminBranch = String((settingsDoc as any)?.display?.homepageBranch || '').toLowerCase();
  const resolvedLocation = CITY_SLUGS.includes(adminBranch) ? adminBranch : 'chennai';

  const [initialReviews, locationEmbeds, liveDoctors, liveBlogPosts, liveVideos, trustStats, heroBanners, serviceCategoryCounts, liveResultPairs, liveAchievements, liveStories, liveFaqs, testimonialsRotateMs, settings, serviceCategories, quickServices, spotlight] = await Promise.all([
    testimonialsConfig
      ? getCachedReviews(td.displayCount ?? 6, td.filterSource || '', td.filterLocation || '', td.filterService || '')
      : Promise.resolve([]),
    getCachedLocationEmbeds(),
    getCachedDoctors(''), // fetch all — client filters by detected location
    getCachedBlogPosts(),
    getCachedFeaturedVideos(),
    getCachedTrustStats(),
    resolveBanner({ page: 'homepage', location: resolvedLocation }),
    getCachedServiceCategoryCounts(),
    getCachedResultPairs(),
    getCachedAchievements(),
    getCachedStories(),
    getCachedHomepageFaqs().then((faqs) => consultationWording(faqs, consultationFree)),
    getCachedTestimonialsRotateMs(),
    Promise.resolve(settingsDoc),
    getCachedCategories(),
    getCachedQuickServices(resolvedLocation),
    resolveSpotlight({ page: 'homepage' }),
  ]);

  // Content Layout Engine — additive zone, opt-in site-wide via
  // Settings.homepageLayoutEngineEnabled. The SECTION_COMPONENTS map above
  // and HomepageSection-driven sectionOrder are untouched; this only adds
  // extra registry sections after them, before the still-hardcoded
  // VideoReelsSection.
  const layoutEngineExtra = settings.homepageLayoutEngineEnabled
    ? await renderZoneSections({ pageType: 'home', pageId: HOME_PAGE_ID, context: { page: {} }, zone: 'main' })
    : null;

  const enriched = {
    ...sectionData,
    stats: {
      ...(sectionData['stats'] ?? {}),
      _liveStats: [
        { label: 'Clinics', value: CITY_SLUGS.length },
        { label: 'Doctors', value: liveDoctors.length },
        { label: 'Treatments', value: Object.values(serviceCategoryCounts as Record<string, number>).reduce((sum, n) => sum + n, 0) },
      ],
    },
    hero: {
      ...(sectionData['hero'] ?? {}),
      _doctorCount: liveDoctors.length,
      _cityLine: 'Clinics in Chennai, Bangalore, Coimbatore and Kochi',
    },
    testimonials: { ...td, _reviews: initialReviews, _rotateMs: testimonialsRotateMs },
    locations: {
      ...(sectionData['locations'] ?? {}),
      _embeds: locationEmbeds,
      _detectedCity: detectedCity,
      _doctorCountByCity: Object.fromEntries(CITY_SLUGS.map((c) => [c, liveDoctors.filter((d: any) => (d.locations || []).some((l: string) => l === c || l === 'all')).length])),
    },
    doctors: {
      ...(sectionData['doctors'] ?? {}),
      doctors: liveDoctors,
      _detectedCity: detectedCity,
    },
    video_academy: {
      ...(sectionData['video_academy'] ?? {}),
      videos: liveVideos,
    },
    web_stories: {
      ...(sectionData['web_stories'] ?? {}),
      stories: liveStories.filter((st: any) => !/^untitled/i.test(st.title || '')),
    },
    blog: {
      ...(sectionData['blog'] ?? {}),
      posts: liveBlogPosts.length > 0 ? liveBlogPosts : (sectionData['blog']?.posts ?? []),
    },
    before_after: {
      ...(sectionData['before_after'] ?? {}),
      pairs: liveResultPairs.length > 0 ? liveResultPairs : (sectionData['before_after']?.pairs ?? []),
    },
    achievements: {
      ...(sectionData['achievements'] ?? {}),
      achievements: liveAchievements,
    },
    trust_timeline: {
      ...(sectionData['trust_timeline'] ?? {}),
      todayCount: trustStats?.todayCount ?? null,
      weekCount: trustStats?.weekCount ?? null,
      monthCount: trustStats?.monthCount ?? null,
    },
    faq: {
      ...(sectionData['faq'] ?? {}),
      faqs: liveFaqs.length > 0 ? liveFaqs : (sectionData['faq']?.faqs ?? []),
    },
  };

  const faqItems: { question: string; answer: string }[] = enriched['faq']?.faqs ?? [];
  // Reuses the same homepage banner fetch above (heroBanners) rather than a
  // second query — an admin opts a banner into the Flash Offer Popup
  // treatment additively (Banner → Presentation → "Flash Offer Popup"),
  // it isn't a separate banner type.
  const splashBanner = heroBanners.find((b: any) => b.splashEnabled) || null;
  // Duplicate-popup fix: by default (splashAlsoInRotation: true) a popup
  // banner ALSO appears in the normal hero carousel, matching the original
  // splash's intended "in addition to, not instead of" behavior. An admin
  // can opt a specific banner out of the carousel (splashAlsoInRotation:
  // false) so it shows ONLY as the popup — carouselBanners (not
  // heroBanners) is what actually feeds the hero slot below.
  const carouselBanners = splashBanner && splashBanner.splashAlsoInRotation === false
    ? heroBanners.filter((b: any) => String(b._id) !== String(splashBanner._id))
    : heroBanners;

  return (
    <div>
      <FAQSchema faqs={faqItems} />
      <HomepageOfferSplash banner={splashBanner} />
      {/* Festival / offer section from Admin → Banners (Campaign Spotlight). Re-checked on
          every revalidation (revalidate = 300), so it switches on and off at its set times
          within about five minutes, with no deploy. */}
      {spotlight && <CampaignSpotlight banner={spotlight} />}
      {publicSectionOrder
        // trust_timeline shows live monthly patient counts; before_after and testimonials are patient endorsements.
        .filter((s) => s.visible && s.key !== 'trust_timeline' && (showBeforeAfterOnPublic || (s.key !== 'before_after' && s.key !== 'testimonials')))
        .map((s, i) => {
          // Matching Banner(s) (admin-configured, scheduled/targeted) take
          // over the hero slot when any exist — as a carousel when there's
          // more than one — otherwise the existing HomepageSection-driven
          // HeroSection renders exactly as before; this feature never
          // deletes the original hero, only overrides it.
          if (s.key === 'hero' && carouselBanners.length > 0) {
            return (
              <div key={s.key}>
                <BannerCarousel slides={carouselBanners.map((b: any) => <BannerRenderer key={String(b._id)} banner={b} />)} intervalMs={settings.display?.carouselIntervalMs ?? 6000} />
              </div>
            );
          }
          // Needs extra props (location, real category counts) beyond the
          // generic {data} every other section component takes.
          if (s.key === 'services') {
            return (
              <div key={s.key} className={deferLayoutClass(s.key, i)}>
                <ServicesCards data={enriched[s.key]} location={resolvedLocation} categoryCounts={serviceCategoryCounts} categories={serviceCategories as any} quickServices={quickServices as any} contactPhone={settings.contact?.publicPhone || ''} contactWhatsApp={settings.contact?.publicWhatsApp || ''} />
              </div>
            );
          }
          const Component = SECTION_COMPONENTS[s.key];
          if (!Component) return null;
          return (
            <div key={s.key} className={deferLayoutClass(s.key, i)}>
              <Component data={enriched[s.key]} />
            </div>
          );
        })}

      {layoutEngineExtra && layoutEngineExtra.length > 0 && (
        <div className="space-y-0">{layoutEngineExtra}</div>
      )}

      {/* "Watch & Learn" — placed directly here (not yet in the admin
          section-order system above). Renders only once a real video has
          been synced/published — it used to fall back to the mockup's
          SAMPLE_WATCH_MEDIA fixture when empty, but that fixture reuses an
          unrelated placeholder YouTube video (a stock demo ID) and two
          Instagram "reels" whose href is just the generic instagram.com
          homepage, not a real post. To a real visitor that looked like a
          broken/fake video that "asks to open Instagram" instead of
          playing, so it's better to render nothing here than fabricated
          content — same reasoning as VideoAcademySection's own
          `if (!videos.length) return null`. Move this into
          SECTION_COMPONENTS + HomepageSection (sectionKey: "watch_and_learn")
          the same way every section above it works, so an admin can
          reorder/hide it too. */}
      {liveVideos.length > 0 && !publicSectionOrder.some((s) => s.key === 'video_academy' && s.visible) && (
        <VideoReelsSection media={toWatchMedia(liveVideos)} />
      )}
    </div>
  );
}
