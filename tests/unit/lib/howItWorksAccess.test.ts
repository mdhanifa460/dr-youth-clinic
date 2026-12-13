import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSiteConfig = vi.fn();
vi.mock('@/app/lib/siteConfig', () => ({ getSiteConfig: () => getSiteConfig() }));

import { isHowItWorksEnabled } from '@/app/lib/howItWorksAccess';

describe('isHowItWorksEnabled', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'production');
    getSiteConfig.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('is off on production while the setting is off (the default)', async () => {
    getSiteConfig.mockResolvedValue({ showHowItWorksPage: false });
    expect(await isHowItWorksEnabled()).toBe(false);
  });

  it('is on on production once the setting is switched on', async () => {
    getSiteConfig.mockResolvedValue({ showHowItWorksPage: true });
    expect(await isHowItWorksEnabled()).toBe(true);
  });

  it('always shows on Vercel preview deploys, for review', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    getSiteConfig.mockResolvedValue({ showHowItWorksPage: false });
    expect(await isHowItWorksEnabled()).toBe(true);
    expect(getSiteConfig).not.toHaveBeenCalled();
  });

  it('always shows in local dev', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    getSiteConfig.mockResolvedValue({ showHowItWorksPage: false });
    expect(await isHowItWorksEnabled()).toBe(true);
  });
});
