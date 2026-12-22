import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AppointmentsClient from '@/app/admin/appointments/AppointmentsClient';

const calls: Array<{ url: string; init?: RequestInit }> = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.startsWith('/api/admin/settings')) {
      return new Response(JSON.stringify({ data: { booking: { sources: ['Instagram', 'Walk-in', 'Phone'] } } }));
    }
    if (url === '/api/admin/appointments' && init?.method === 'POST') {
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 201 });
    }
    return new Response(JSON.stringify({ success: true, data: [], total: 0, totalPages: 1 }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

function openForm() {
  render(<AppointmentsClient userRole={'admin' as any} assignedClinics={['all']} linkedDoctorId={null} doctors={[]} />);
  fireEvent.click(screen.getByRole('button', { name: /New Appointment/ }));
  return screen.getByText('Source *').parentElement!.querySelector('select')!;
}

describe('New Appointment — Source', () => {
  it('starts with no source chosen, not "Phone"', async () => {
    const select = openForm();
    expect(select.value).toBe('');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Instagram' })).toBeTruthy());
    expect(screen.getByRole('option', { name: 'Where did they hear about us?' })).toBeTruthy();
  });

  it('will not create the appointment until a source is chosen', async () => {
    openForm();
    fireEvent.click(screen.getByRole('button', { name: /Create Appointment/ }));
    expect(await screen.findByText('Choose where this patient came from (Source).')).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/admin/appointments' && c.init?.method === 'POST')).toBe(false);
  });

  it('sends the chosen source', async () => {
    const select = openForm();
    await waitFor(() => expect(screen.getByRole('option', { name: 'Walk-in' })).toBeTruthy());
    fireEvent.change(select, { target: { value: 'Walk-in' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Appointment/ }));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/admin/appointments' && c.init?.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.url === '/api/admin/appointments' && c.init?.method === 'POST')!;
    expect(JSON.parse(String(post.init!.body)).bookingSource).toBe('Walk-in');
  });
});
