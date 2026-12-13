import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getVisibleChapters, isHowItWorksEnabled } from '@/app/lib/howItWorksAccess';
import { BreadcrumbSchema } from '@/app/components/SchemaMarkup';
import HowItWorksClient from '@/app/components/howitworks/HowItWorksClient';
import {
  HOW_IT_WORKS_PATH,
  PAGE_COPY,
  t,
  type HowItWorksChapter,
} from '@/app/data/treatmentsHowItWorks';

// Copy lives in app/data/treatmentsHowItWorks.ts; the only dynamic input is the
// on/off switch (Settings → Public Display), re-checked at most once a minute
// and immediately when settings are saved.
export const revalidate = 60;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
const PAGE_URL = `${SITE_URL}${HOW_IT_WORKS_PATH}`;
const TITLE = 'How Our Treatments Work — Step-by-Step 3D Guide';
const DESCRIPTION =
  'See how hydra facials, PRP, GFC, microneedling, laser hair reduction and trichoscopy work, step by step, with simple 3D illustrations. Educational guide from DR Youth Clinic.';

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

function MedicalPageSchema({ chapters }: { chapters: HowItWorksChapter[] }) {
  const lang = 'en';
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
    about: chapters.map((ch) => ({
      '@type': 'MedicalProcedure',
      '@id': `${PAGE_URL}#${ch.id}`,
      name: t(ch.title, lang),
      alternateName: ch.techniqueName,
      description: t(ch.whatItIs, lang),
      howPerformed: ch.steps.map((s, i) => `${i + 1}. ${t(s.title, lang)}: ${t(s.body, lang)}`).join(' '),
      url: `${PAGE_URL}#${ch.id}`,
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />;
}

export default async function HowItWorksPage() {
  // Switched off: a real 404 for visitors and Google (not indexed, no soft-404).
  if (!(await isHowItWorksEnabled())) notFound();
  const chapters = getVisibleChapters();
  if (chapters.length === 0) notFound();
  const lang = 'en';
  return (
    <div className="bg-canvas pb-24 lg:pb-0">
      <MedicalPageSchema chapters={chapters} />
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: `${SITE_URL}/` },
          { name: 'How our treatments work', url: PAGE_URL },
        ]}
      />

      <section className="mx-auto max-w-7xl px-5 pb-6 pt-12 md:px-10 md:pb-10 md:pt-20">
        <p className="text-sm font-bold uppercase tracking-widest text-secondary">{t(PAGE_COPY.eyebrow, lang)}</p>
        <h1 className="mt-3 max-w-3xl font-headline text-4xl font-extrabold leading-tight text-primary md:text-6xl">
          {t(PAGE_COPY.title, lang)}
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-text-secondary">{t(PAGE_COPY.intro, lang)}</p>
      </section>

      <HowItWorksClient chapters={chapters} lang={lang} />

      <aside className="mx-auto mt-6 max-w-7xl px-5 pb-16 md:px-10" aria-label="Medical disclaimer">
        <p className="rounded-2xl border border-line bg-white p-5 text-sm leading-relaxed text-text-secondary">
          {t(PAGE_COPY.disclaimer, lang)}
        </p>
      </aside>
    </div>
  );
}
