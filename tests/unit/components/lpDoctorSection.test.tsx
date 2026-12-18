// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import DoctorSection from '@/app/components/lp/sections/DoctorSection';

(globalThis as any).IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
afterEach(cleanup);

describe('landing page doctor section', () => {
  it.each([undefined, '', 'Dr. Name', 'Dr. Expert'])('is hidden while the doctor is %s', (name) => {
    const { container } = render(<DoctorSection data={{ name, qualification: 'MBBS, MD Dermatology' }} />);
    expect(container.innerHTML).toBe('');
  });
  it('shows a real doctor without invented figures or quotes', () => {
    const { container } = render(<DoctorSection data={{ name: 'Dr. Murali K' }} />);
    expect(screen.getByRole('heading', { name: 'Dr. Murali K' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/5000|20 Years|breakthrough|Experience/);
  });
});
