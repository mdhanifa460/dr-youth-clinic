// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/bookings',
  useSearchParams: () => new URLSearchParams(),
}));

import { BookingDrawer } from '@/app/admin/bookings/BookingsClient';

const booking = { _id: 'b1', name: 'Test Patient', phone: '9999999999', status: 'completed' as const, createdAt: '2026-12-20T10:00:00Z' };
let fetchMock: ReturnType<typeof vi.fn>;
const patches = () => fetchMock.mock.calls.filter(([, o]) => o?.method === 'PATCH').map(([, o]) => JSON.parse(o.body));

beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('booking drawer: treatment value', () => {
  it('saves from the Details tab, without opening Notes', async () => {
    const onUpdate = vi.fn();
    render(<BookingDrawer booking={booking as any} onClose={vi.fn()} onUpdate={onUpdate} doctors={[]} />);
    const input = screen.getByLabelText(/treatment value/i);
    fireEvent.change(input, { target: { value: '8000' } });
    expect(screen.getByText(/Not saved yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(patches()).toContainEqual({ treatmentValue: 8000 }));
    expect(onUpdate).toHaveBeenCalledWith({ treatmentValue: 8000 });
    expect(screen.getByRole('button', { name: /Saved/ })).toBeTruthy();
    expect(screen.queryByText(/Not saved yet/)).toBeNull();
  });

  it('refuses a negative amount', () => {
    render(<BookingDrawer booking={booking as any} onClose={vi.fn()} onUpdate={vi.fn()} doctors={[]} />);
    fireEvent.change(screen.getByLabelText(/treatment value/i), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/amount in rupees/);
    expect(patches()).toEqual([]);
  });
});
