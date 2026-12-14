import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BreadcrumbSchema } from '@/app/components/SchemaMarkup';
import Link from 'next/link';
import CinematicHero from '@/app/components/explore/CinematicHero';
import TreatmentExplorer, { type HowItWorksLinks } from '@/app/components/explore/TreatmentExplorer';
import { devSampleCatalogue, getExploreCatalogue } from '@/app/lib/exploreCatalogue';
import { getSiteConfig } from '@/app/lib/siteConfig';
import { getCachedCategories } from '@/app/lib/getCachedCategories';
import { CITY_SLUGS } from '@/app/lib/footerLinks';
import { isExploreTreatmentsEnabled } from '@/app/lib/exploreTreatmentsAccess';
import { getVisibleChapters, isHowItWorksEnabled } from '@/app/lib/howItWorksAccess';
import { EXPLORE_ANCHOR, EXPLORE_PAGE_COPY, EXPLORE_TREATMENTS_PATH, EXPLORER_COPY } from '@/app/data/exploreTreatments';
import { findChapterForService, HOW_IT_WORKS_PATH, t } from '@/app/data/treatmentsHowItWorks';

// Dynamic inputs: the on/off switches (Settings → Public Display) and the
// treatment catalogue (Admin → Services), re-checked at most once a minute.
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
  const [catalogue, siteConfig] = await Promise.all([getExploreCatalogue(), getSiteConfig()]);
  const shownCatalogue = catalogue ?? devSampleCatalogue();
  const defaultCity = CITY_SLUGS.includes(siteConfig.homepageBranch) ? siteConfig.homepageBranch : 'chennai';
  // "How it works" links, only for treatments with a visible chapter.
  const howItWorksLinks: HowItWorksLinks = {};
  for (const tr of shownCatalogue?.treatments ?? []) {
    const ch = findChapterForService(`${tr.name} ${Object.values(tr.slugByCity)[0] ?? ''}`, howItWorksChapters);
    if (ch) howItWorksLinks[tr.id] = ch.id;
  }
  // Database unreachable (production): plain links to the category pages.
  const fallbackCategories = shownCatalogue ? [] : await getCachedCategories();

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

      <section id={EXPLORE_ANCHOR} className="mx-auto max-w-7xl scroll-mt-24 px-5 py-14 md:px-8 md:py-20">
        {shownCatalogue ? (
          <TreatmentExplorer
            catalogue={shownCatalogue}
            defaultCity={defaultCity}
            howItWorksLinks={howItWorksLinks}
            howItWorksPath={HOW_IT_WORKS_PATH}
            lang={lang}
          />
        ) : (
          <div>
            <h2 className="heading-section">{t(EXPLORER_COPY.fallbackTitle, lang)}</h2>
            <ul className="mt-6 flex flex-wrap gap-3">
              {(fallbackCategories as any[]).map((c) => (
                <li key={c.slug}>
                  <Link href={`/${defaultCity}/services/${c.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-white px-5 text-sm font-semibold text-primary hover:bg-surface-soft">
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <aside className="mx-auto max-w-3xl px-5 pb-12 text-center text-xs leading-relaxed text-text-secondary md:px-8">
        {t(EXPLORE_PAGE_COPY.disclaimer, lang)}
      </aside>
    </div>
  );
}
