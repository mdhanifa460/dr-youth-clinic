import type { ChannelReport } from './marketingChannel';

// Google Ads and Meta send a campaign's number, not its name (utm_campaign is
// the campaign ID). Staff give each number a readable name in Marketing
// Intelligence. Display only: bookings keep the ID the ad sent.
export interface CampaignName { id: string; name: string }

export const MAX_CAMPAIGN_NAME = 80;

const key = (v: unknown) => String(v ?? '').trim().toLowerCase();

export function setCampaignName(list: CampaignName[], id: string, name: string): CampaignName[] {
  const rest = list.filter((c) => key(c.id) !== key(id));
  const clean = name.trim().slice(0, MAX_CAMPAIGN_NAME);
  return clean ? [...rest, { id: id.trim(), name: clean }] : rest;
}

export function withCampaignNames(report: ChannelReport, list: CampaignName[]): ChannelReport {
  const names = new Map(list.map((c) => [key(c.id), c.name]));
  return { ...report, campaigns: report.campaigns.map((c) => ({ ...c, displayName: names.get(key(c.name)) })) };
}
