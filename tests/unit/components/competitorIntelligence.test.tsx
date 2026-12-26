import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CompetitorIntelligence from '@/app/admin/intelligence/components/CompetitorIntelligence';
import { todayInIndia } from '@/app/lib/competitors';

const ours = ['chennai', 'bangalore', 'coimbatore', 'kochi'].map((branch) => ({
  branch, googleRating: null, reviewCount: null, prices: branch === 'chennai' ? [{ treatment: 'Laser', price: 2500 }] : [],
}));
const clinic = {
  _id: 'a', name: 'Test Clinic A', branch: 'chennai', area: 'Test Area', website: '', googleRating: 4.1, reviewCount: null, notes: '', active: true, offers: [],
  prices: [{ treatment: 'Laser', sessions: 2, priceFrom: 8000, priceTo: null, sourceUrl: '', dateChecked: '2020-01-05' }],
};

const show = (competitors: any[], canEdit = true, selectedBranch = 'all') => {
  const fetchMock = vi.fn(async (_url: string, _init?: any) => ({ json: async () => ({ success: true, competitors, ours, canEdit }) }));
  vi.stubGlobal('fetch', fetchMock);
  render(<CompetitorIntelligence data={{ selectedBranch }} />);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('CompetitorIntelligence', () => {
  it('shows an empty state with no figures', async () => {
    show([]);
    expect(await screen.findByText('No competitors added yet')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Insights')).toBeNull();
  });

  it('puts our clinic first and says "Not available" for our missing rating', async () => {
    show([clinic], true, 'chennai');
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(rows[1].textContent).toMatch(/^DR Youth Clinic.*Not available.*Not available/);
    expect(rows[2].textContent).toContain('★ 4.1');
    expect(screen.queryByText('Insights')).toBeNull();
  });

  it('compares the chosen treatment and flags an old check', async () => {
    show([clinic], true, 'chennai');
    fireEvent.change(await screen.findByLabelText('Treatment'), { target: { value: 'Laser' } });
    const row = within(screen.getByRole('table')).getAllByRole('row')[2];
    expect(row.textContent).toContain('From ₹8,000 for 2 sessions · ₹4,000 per session');
    expect(row.textContent).not.toMatch(/We are|Similar price/);
    expect(row.textContent).toContain('Checked on 5 Jan 2020');
    expect(row.textContent).toContain('Check again');
  });

  it('labels a recent price, but not a "from" price below ours', async () => {
    const recent = { ...clinic.prices[0], sessions: 1, dateChecked: todayInIndia() };
    show([{ ...clinic, prices: [{ ...recent, priceFrom: 8000 }] }, { ...clinic, _id: 'b', prices: [{ ...recent, priceFrom: 1000 }] }], true, 'chennai');
    fireEvent.change(await screen.findByLabelText('Treatment'), { target: { value: 'Laser' } });
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[2].textContent).toContain('We are lower');
    expect(rows[3].textContent).not.toMatch(/We are|Similar price/);
  });

  it('filters by branch', async () => {
    show([clinic], true, 'kochi');
    expect(await screen.findByText('No competitors added for Kochi yet')).toBeTruthy();
  });

  it('hides editing from view-only users', async () => {
    show([clinic], false);
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: /add competitor|edit|archive/i })).toBeNull();
  });

  it('archives only after confirmation', async () => {
    const confirmMock = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmMock);
    const fetchMock = show([clinic]);
    const button = await screen.findByRole('button', { name: 'Archive Test Clinic A' });
    fireEvent.click(button);
    expect(confirmMock).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    confirmMock.mockReturnValue(true);
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/competitors/a', expect.objectContaining({ method: 'PATCH', body: '{"active":false}' })));
  });

  it('shows what is wrong in the form instead of sending it', async () => {
    const fetchMock = show([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add competitor' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save competitor' }));
    expect(screen.getByRole('alert').textContent).toBe('Name is required');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'A' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps Tab inside the form', async () => {
    show([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add competitor' }));
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Save competitor' });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('keeps the typed changes and says so when someone else saved first', async () => {
    const fetchMock = show([{ ...clinic, __v: 2 }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Test Clinic A' }));
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'mine' } });
    fetchMock.mockResolvedValueOnce({ status: 409, json: async () => ({ success: false, message: 'Someone else saved' }) } as any);
    fireEvent.click(screen.getByRole('button', { name: 'Save competitor' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Someone else saved');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).__v).toBe(2);
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('mine');
    expect(fetchMock).toHaveBeenCalledTimes(3); // the list was reloaded
  });
});
