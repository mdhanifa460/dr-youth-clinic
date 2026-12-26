import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

let pathname = '/faqs';
const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push }) }));
vi.mock('@/app/components/SiteConfigContext', () => ({ useSiteConfig: () => ({ homepageBranch: 'chennai' }) }));

import FooterCityPicker from '@/app/components/FooterCityPicker';

const clearCookies = () => {
  for (const c of ['preferred_location', 'preferred_location_src']) document.cookie = `${c}=; path=/; max-age=0`;
};
const cookie = (name: string) => document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1] || '';
const select = () => screen.getByLabelText('Your clinic') as HTMLSelectElement;

describe('FooterCityPicker', () => {
  beforeEach(() => { clearCookies(); push.mockClear(); pathname = '/faqs'; });
  afterEach(clearCookies);

  it('shows the branch saved in the browser', () => {
    document.cookie = 'preferred_location=bangalore; path=/';
    render(<FooterCityPicker />);
    expect(select().value).toBe('bangalore');
  });

  it('with no branch known, asks the visitor to choose instead of claiming Chennai', () => {
    render(<FooterCityPicker />);
    expect(select().value).toBe('');
    expect(screen.getByText('Choose your clinic')).toBeTruthy();
  });

  it('picking a city saves it as the visitor\'s own choice and stays on the page', () => {
    document.cookie = 'preferred_location=bangalore; path=/';
    render(<FooterCityPicker />);
    fireEvent.change(select(), { target: { value: 'chennai' } });
    expect(select().value).toBe('chennai');
    expect(cookie('preferred_location')).toBe('chennai');
    expect(cookie('preferred_location_src')).toBe('manual');
    expect(push).not.toHaveBeenCalled();
  });

  it('on a city page, uses that city and opens the same page for the new city', () => {
    pathname = '/bangalore/services/hair';
    render(<FooterCityPicker />);
    expect(select().value).toBe('bangalore');
    fireEvent.change(select(), { target: { value: 'chennai' } });
    expect(push).toHaveBeenCalledWith('/chennai/services/hair');
  });

  it('"Use my location" picks the nearest clinic and opens that city\'s page', () => {
    pathname = '/coimbatore/services/hair';
    vi.stubGlobal('navigator', { ...navigator, geolocation: {
      getCurrentPosition: (ok: (p: any) => void) => ok({ coords: { latitude: 13.05, longitude: 80.25, accuracy: 20 } }), // Chennai
    } });
    render(<FooterCityPicker />);
    expect(select().value).toBe('coimbatore');
    fireEvent.click(screen.getByRole('button', { name: /Use my location/ }));
    // The page itself moves to /chennai/... (the picker follows the address).
    expect(cookie('preferred_location')).toBe('chennai');
    expect(cookie('preferred_location_src')).toBe('gps');
    expect(push).toHaveBeenCalledWith('/chennai/services/hair');
    vi.unstubAllGlobals();
  });

  it('says so when location is refused, and changes nothing', () => {
    document.cookie = 'preferred_location=bangalore; path=/';
    vi.stubGlobal('navigator', { ...navigator, geolocation: {
      getCurrentPosition: (_ok: unknown, fail: () => void) => fail(),
    } });
    render(<FooterCityPicker />);
    fireEvent.click(screen.getByRole('button', { name: /Use my location/ }));
    expect(screen.getByRole('status').textContent).toMatch(/Couldn.t get your location/);
    expect(select().value).toBe('bangalore');
    expect(push).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
