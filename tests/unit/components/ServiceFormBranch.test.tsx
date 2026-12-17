// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import ServiceForm from '@/app/admin/components/ServiceForm';

afterEach(cleanup);
const pressed = () => ['chennai', 'bangalore', 'coimbatore', 'kochi']
  .filter((c) => screen.getByRole('button', { name: c }).getAttribute('aria-pressed') === 'true');

describe('ServiceForm branch choice', () => {
  it('has no All option and keeps only the last branch chosen', () => {
    render(<ServiceForm />);
    expect(screen.queryByText(/all locations/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'chennai' }));
    fireEvent.click(screen.getByRole('button', { name: 'kochi' }));
    expect(pressed()).toEqual(['kochi']);
  });
  it('shows an older shared service without letting its branches change', () => {
    render(<ServiceForm initialData={{ _id: '1', name: 'Hair PRP', location: 'all', category: 'Hair', benefits: [], status: 'active', metaTitle: '', metaDescription: '' }} />);
    expect(pressed()).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'kochi' }));
    expect(pressed()).toHaveLength(4);
    expect(screen.getByText(/Split by branch/)).toBeTruthy();
  });
});
