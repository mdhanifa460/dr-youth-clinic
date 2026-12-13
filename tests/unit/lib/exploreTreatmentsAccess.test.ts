import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSiteConfig = vi.fn();
vi.mock('@/app/lib/siteConfig', () => ({ getSiteConfig: () => getSiteConfig() }));

import { isExploreTreatmentsEnabled } from '@/app/lib/exploreTreatmentsAccess';

describe('isExploreTreatmentsEnabled', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'production');
    getSiteConfig.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('is off on production while the setting is off (the default)', async () => {
    getSiteConfig.mockResolvedValue({ showExploreTreatmentsPage: false, showHowItWorksPage: true });
    expect(await isExploreTreatmentsEnabled()).toBe(false);
  });

  it('is on on production once its own setting is switched on', async () => {
    getSiteConfig.mockResolvedValue({ showExploreTreatmentsPage: true, showHowItWorksPage: false });
    expect(await isExploreTreatmentsEnabled()).toBe(true);
  });

  it('always shows on Vercel preview deploys, for review', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(await isExploreTreatmentsEnabled()).toBe(true);
    expect(getSiteConfig).not.toHaveBeenCalled();
  });
});
