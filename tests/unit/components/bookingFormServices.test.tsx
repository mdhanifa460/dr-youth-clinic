// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
import ConsultationForm from '@/app/(public)/book/Form';

const option = () => screen.getByRole('button', { name: /^Plastic Surgery/ });

afterEach(() => { cleanup(); window.history.replaceState({}, '', '/'); });

describe('booking form: Plastic Surgery', () => {
  it('can be chosen', () => {
    render(<ConsultationForm step={1} setStep={vi.fn()} />);
    expect(option().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(option());
    expect(option().getAttribute('aria-pressed')).toBe('true');
  });

  it('is pre-selected by a ?service= link', () => {
    window.history.replaceState({}, '', '/book?service=Plastic%20Surgery');
    render(<ConsultationForm step={1} setStep={vi.fn()} />);
    expect(option().getAttribute('aria-pressed')).toBe('true');
  });
});
