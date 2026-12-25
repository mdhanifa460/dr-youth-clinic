import { describe, expect, it } from 'vitest';
import { setCampaignName, withCampaignNames } from '@/app/lib/attribution/campaignNames';
import { buildChannelReport } from '@/app/lib/attribution/marketingChannel';

describe('setCampaignName', () => {
  it('adds, replaces and removes a name', () => {
    const one = setCampaignName([], '111', ' Hair PRP ');
    expect(one).toEqual([{ id: '111', name: 'Hair PRP' }]);
    expect(setCampaignName(one, '111', 'Hair GFC')).toEqual([{ id: '111', name: 'Hair GFC' }]);
    expect(setCampaignName(one, '111', ' ')).toEqual([]);
  });
});

describe('withCampaignNames', () => {
  it('adds the readable name and keeps the ID and the figures', () => {
    const report = buildChannelReport(
      [
        { clickIdType: 'gclid', utmCampaign: '111', status: 'confirmed', createdAt: '2026-12-10T10:00:00Z' },
        { clickIdType: 'gclid', utmCampaign: '222', status: 'new', createdAt: '2026-12-10T10:00:00Z' },
      ],
      [],
      new Date('2026-12-01T00:00:00Z'),
    );
    const named = withCampaignNames(report, [{ id: '111', name: 'Hair PRP' }]);
    expect(named.campaigns.map((c) => [c.name, c.displayName, c.bookings])).toEqual([['111', 'Hair PRP', 1], ['222', undefined, 1]]);
    expect(named.totals).toEqual(report.totals);
  });
});
