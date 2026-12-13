import { getSiteConfig } from '@/app/lib/siteConfig';
import { isReviewEnvironment } from '@/app/lib/howItWorksAccess';

/**
 * Whether /explore-treatments is public. Controlled by Settings → Public
 * Display → "Explore Treatments page" (off by default). Local dev and Vercel
 * preview deploys always show it so it can be reviewed first.
 */
export async function isExploreTreatmentsEnabled(): Promise<boolean> {
  if (isReviewEnvironment()) return true;
  return (await getSiteConfig()).showExploreTreatmentsPage;
}
