import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { CACHE_SAFETY_NET_SECONDS } from '@/app/lib/cacheConfig';
import { getSiteConfig } from '@/app/lib/siteConfig';
import { consultationWording } from '@/app/lib/consultationWording';
import { connectDB } from '@/app/lib/mongodb';
import { Doctor } from '@/app/models/Doctor';
import { Review, PUBLIC_REVIEW_FIELDS } from '@/app/models/Review';
import { HomepageSection } from '@/app/models/HomepageSection';
import { getSettings } from '@/app/models/Settings';
import { makeDefaultAboutSections, type AboutSection } from '@/app/lib/aboutPageDefaults';
import { scrubClaims, scrubDoctorBios } from '@/app/lib/patientClaims';

import HeroSection from '@/app/components/about/sections/HeroSection';
import StorySection from '@/app/components/about/sections/StorySection';
import TimelineSection from '@/app/components/about/sections/TimelineSection';
import ValuesSection from '@/app/components/about/sections/ValuesSection';
import LeadershipSection from '@/app/components/about/sections/LeadershipSection';
import ExpertsSection from '@/app/components/about/sections/ExpertsSection';
import TechnologySection from '@/app/components/about/sections/TechnologySection';
import JourneySection from '@/app/components/about/sections/JourneySection';
import GallerySection from '@/app/components/about/sections/GallerySection';
import AwardsSection from '@/app/components/about/sections/AwardsSection';
import ComparisonSection from '@/app/components/about/sections/ComparisonSection';
import CommunitySection from '@/app/components/about/sections/CommunitySection';
import ReviewsSection from '@/app/components/about/sections/ReviewsSection';
import FaqSection from '@/app/components/about/sections/FaqSection';
import CtaSection from '@/app/components/about/sections/CtaSection';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || '';
export const metadata: Metadata = {
  title: 'About Us',
  description:
    'Learn about DR Youth Clinic — a South India aesthetic medicine practice with clinics across Chennai, Bangalore, Kochi and Coimbatore.',
  alternates: { canonical: `${SITE_URL}/about` },
};

export const revalidate = 300;

const getCachedAboutSections = unstable_cache(
  async (): Promise<AboutSection[]> => {
    try {
      await connectDB();
      const s = await HomepageSection.findOne({ sectionKey: 'about_page' } as any).lean() as any;
      const sections = s?.data?.sections;
      return Array.isArray(sections) && sections.length ? sections : makeDefaultAboutSections();
    } catch {
      return makeDefaultAboutSections();
    }
  },
  ['about-page-sections'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['about-page'] }
);

async function getFeaturedDoctors() {
  try {
    await connectDB();
    const docs = await Doctor.find({ active: true } as any)
      .sort({ order: 1, createdAt: -1 })
      .limit(3)
      .lean();
    return scrubDoctorBios(JSON.parse(JSON.stringify(docs)));
  } catch {
    return [];
  }
}

// Prefetches reviews server-side so ReviewsSection (TestimonialsSlider) can skip its
// own client-side fetch/loading-spinner, mirroring app/(public)/page.tsx's pattern.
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
  ['about-page-reviews'],
  { revalidate: CACHE_SAFETY_NET_SECONDS, tags: ['reviews'] }
);

async function getTestimonialsData() {
  try {
    await connectDB();
    const s = await HomepageSection.findOne({ sectionKey: 'testimonials' } as any).lean() as any;
    const data = s?.data ?? {};
    const reviews = await getCachedReviews(data.displayCount ?? 6, data.filterSource || '', data.filterLocation || '', data.filterService || '');
    return { ...data, _reviews: reviews };
  } catch {
    // Return _reviews: [] (not {}) so TestimonialsSlider sees a resolved-but-empty
    // result and skips its own client-side fetch — otherwise `_reviews` is
    // undefined and the client redundantly retries the same failed DB call itself.
    return { _reviews: [] };
  }
}

async function getGeneralFaqs() {
  try {
    await connectDB();
    const s = await HomepageSection.findOne({ sectionKey: 'faq' } as any).lean() as any;
    const items = (s?.data?.faqs ?? []) as { question: string; answer: string; category?: string }[];
    return scrubClaims(items.filter((f) => !f.category || f.category === 'General'));
  } catch {
    return [];
  }
}

export default async function AboutPage() {
  const [savedSections, { consultationCta, consultationFree, showBeforeAfterOnPublic }, doctors, testimonialsData, savedFaqs] = await Promise.all([
    getCachedAboutSections().then((s) => scrubClaims(s)),  // after the cache, so filter changes apply on deploy
    getSiteConfig(),
    getFeaturedDoctors(),
    getTestimonialsData(),
    getGeneralFaqs(),
  ]);
  const sections = consultationWording(savedSections, consultationFree);
  const faqs = consultationWording(savedFaqs, consultationFree);

  return (
    <div>
      {sections.filter((s) => s.visible && (showBeforeAfterOnPublic || s.type !== 'reviews')).map((section) => {
        switch (section.type) {
          case 'hero':
            return <HeroSection key={section.id} data={section.data} />;
          case 'story':
            return <StorySection key={section.id} data={section.data} />;
          case 'timeline':
            return <TimelineSection key={section.id} data={section.data} />;
          case 'values':
            return <ValuesSection key={section.id} data={section.data} />;
          case 'leadership':
            return <LeadershipSection key={section.id} data={section.data} />;
          case 'experts':
            return <ExpertsSection key={section.id} data={section.data} doctors={doctors} />;
          case 'technology':
            return <TechnologySection key={section.id} data={section.data} />;
          case 'journey':
            return <JourneySection key={section.id} data={section.data} />;
          case 'gallery':
            return <GallerySection key={section.id} data={section.data} />;
          case 'awards':
            return <AwardsSection key={section.id} data={section.data} />;
          case 'comparison':
            return <ComparisonSection key={section.id} data={section.data} />;
          case 'community':
            return <CommunitySection key={section.id} data={section.data} />;
          case 'reviews':
            return <ReviewsSection key={section.id} data={testimonialsData} />;
          case 'faq':
            return <FaqSection key={section.id} data={section.data} faqs={faqs} />;
          case 'cta':
            return <CtaSection key={section.id} data={section.data} consultationCta={consultationCta} />;
          default:
            return null;
        }
      })}
    </div>
  );
}
