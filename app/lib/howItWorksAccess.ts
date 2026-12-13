import { getSiteConfig } from '@/app/lib/siteConfig';
import { visibleChapters, type HowItWorksChapter } from '@/app/data/treatmentsHowItWorks';

/** Local dev and Vercel preview deploys: show the page and draft chapters. */
export const isReviewEnvironment = () =>
  process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'preview';

/**
 * Whether /treatments/how-it-works is public. Controlled by Settings →
 * Public Display → "How Our Treatments Work page (3D)" (off by default).
 * Local dev and Vercel preview deploys always show it, so the page can be
 * reviewed before it is switched on for production.
 */
export async function isHowItWorksEnabled(): Promise<boolean> {
  if (isReviewEnvironment()) return true;
  return (await getSiteConfig()).showHowItWorksPage;
}

/** The chapters to render: live ones, plus drafts in dev / preview deploys. */
export function getVisibleChapters(): HowItWorksChapter[] {
  return visibleChapters(isReviewEnvironment());
}
