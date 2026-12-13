import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BreadcrumbSchema } from '@/app/components/SchemaMarkup';
import CinematicHero from '@/app/components/explore/CinematicHero';
import { isExploreTreatmentsEnabled } from '@/app/lib/exploreTreatmentsAccess';
import { getVisibleChapters, isHowItWorksEnabled, isReviewEnvironment } from '@/app/lib/howItWorksAccess';
import { EXPLORE_ANCHOR, EXPLORE_PAGE_COPY, EXPLORE_TREATMENTS_PATH } from '@/app/data/exploreTreatments';
import { t } from '@/app/data/treatmentsHowItWorks';

// The only dynamic inputs are the on/off switches (Settings → Public Display),
// re-checked at most once a minute and immediately when settings are saved.
export const revalidate = 60;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
const PAGE_URL = `${SITE_URL}${EXPLORE_TREATMENTS_PATH}`;
const TITLE = t(EXPLORE_PAGE_COPY.metaTitle);
const DESCRIPTION = t(EXPLORE_PAGE_COPY.metaDescription);

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: `${TITLE} | DR Youth Clinic`,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: 'DR Youth Clinic',
    type: 'website',
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

function PageSchema() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    '@id': `${PAGE_URL}#webpage`,
    url: PAGE_URL,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: 'en-IN',
    audience: { '@type': 'Patient' },
    publisher: { '@id': `${SITE_URL}/#organization` },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />;
}

export default async function ExploreTreatmentsPage() {
  // Switched off: a real 404 for visitors and Google (not indexed, no soft-404).
  if (!(await isExploreTreatmentsEnabled())) notFound();
  const lang = 'en';
  const howItWorksChapters = (await isHowItWorksEnabled()) ? getVisibleChapters() : [];

  return (
    <div className="bg-canvas pb-24 lg:pb-0">
      <PageSchema />
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: `${SITE_URL}/` },
          { name: t(EXPLORE_PAGE_COPY.breadcrumb, lang), url: PAGE_URL },
        ]}
      />

      <CinematicHero howItWorksChapters={howItWorksChapters} lang={lang} />

      <section id={EXPLORE_ANCHOR} className="mx-auto max-w-7xl scroll-mt-24 px-5 py-12 md:px-8">
        {/* Phase B (treatment explorer) goes here. Only visible in dev/preview. */}
        {isReviewEnvironment() && (
          <div className="rounded-3xl border-2 border-dashed border-line-strong p-8 text-center text-sm text-text-secondary">
            Next phase: treatment explorer (categories, concerns and cards from the existing catalogue).
          </div>
        )}
      </section>

      <aside className="mx-auto max-w-3xl px-5 pb-12 text-center text-xs leading-relaxed text-text-secondary md:px-8">
        {t(EXPLORE_PAGE_COPY.disclaimer, lang)}
      </aside>
    </div>
  );
}
