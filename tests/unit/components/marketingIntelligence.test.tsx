import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import MarketingIntelligence from '@/app/admin/intelligence/components/MarketingIntelligence';
import { buildChannelReport } from '@/app/lib/attribution/marketingChannel';

const since = new Date(Date.now() - 30 * 86_400_000);
const now = new Date();
const bookings = [
  ...Array.from({ length: 6 }, (_, i) => ({ clickIdType: 'gclid', utmCampaign: 'Hair Chennai', status: i < 4 ? 'confirmed' : 'new', createdAt: now })),
  ...Array.from({ length: 4 }, () => ({ source: 'website', status: 'new', createdAt: now })),
];
const report = buildChannelReport(bookings, [], since);
const empty = buildChannelReport([], [], since);

describe('MarketingIntelligence', () => {
  it('shows real channel and campaign figures for the selected period, and no sample data', () => {
    render(<MarketingIntelligence data={{ selectedPeriod: '30 Days', marketingReport: { '30 Days': report, Quarter: empty } }} />);
    expect(screen.queryByText(/sample data/i)).toBeNull();
    expect(screen.queryByText(/Hydra Facial Summer Campaign/)).toBeNull();
    expect(screen.getAllByText('Google Ads').length).toBeGreaterThan(0);
    expect(screen.getByText('Hair Chennai')).toBeTruthy();
    expect(screen.getByText('Google Ads converts best')).toBeTruthy();
    expect(screen.getByText('40% of enquiries have no source')).toBeTruthy();
    expect(screen.getByText(/last 30 days/)).toBeTruthy();
  });

  it('follows the period picker', () => {
    render(<MarketingIntelligence data={{ selectedPeriod: 'Quarter', marketingReport: { '30 Days': report, Quarter: empty } }} />);
    expect(screen.getByText(/No bookings or quiz leads last 90 days/)).toBeTruthy();
  });

  it('says how many staff-added appointments are included', () => {
    const withAppts = buildChannelReport([], [], since, 10, [{ bookingSource: 'Walk-in', status: 'checked_in', createdAt: now }]);
    render(<MarketingIntelligence data={{ selectedPeriod: '30 Days', marketingReport: { '30 Days': withAppts } }} />);
    expect(screen.getByText(/Bookings include 1 appointment staff added directly/)).toBeTruthy();
  });

  it('says so when the figures are missing', () => {
    render(<MarketingIntelligence data={{}} />);
    expect(screen.getByText(/Channel figures are not available/)).toBeTruthy();
  });
});
