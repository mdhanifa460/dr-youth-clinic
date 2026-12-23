import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';

let pathname = '/faqs';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import LocationAutoDetect from '@/app/components/LocationAutoDetect';

const CHENNAI = { coords: { latitude: 13.05, longitude: 80.25, accuracy: 20 } };
const clear = () => {
  for (const c of ['preferred_location', 'preferred_location_src']) document.cookie = `${c}=; path=/; max-age=0`;
};
const cookie = (name: string) => document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1] || '';

function allowLocation(granted: boolean) {
  vi.stubGlobal('navigator', {
    ...navigator,
    permissions: { query: async () => ({ state: granted ? 'granted' : 'prompt' }) },
    geolocation: { getCurrentPosition: (ok: (p: any) => void) => ok(CHENNAI) },
  });
}

describe('LocationAutoDetect', () => {
  beforeEach(() => { clear(); pathname = '/faqs'; });
  afterEach(() => { clear(); vi.unstubAllGlobals(); });

  it('allowed location replaces a city page the visitor only opened', async () => {
    document.cookie = 'preferred_location=coimbatore; path=/';
    document.cookie = 'preferred_location_src=city; path=/';
    allowLocation(true);
    render(<LocationAutoDetect />);
    await waitFor(() => expect(cookie('preferred_location')).toBe('chennai'));
    expect(cookie('preferred_location_src')).toBe('gps');
  });

  it('never replaces a clinic the visitor picked', async () => {
    document.cookie = 'preferred_location=kochi; path=/';
    document.cookie = 'preferred_location_src=manual; path=/';
    allowLocation(true);
    render(<LocationAutoDetect />);
    await new Promise((r) => setTimeout(r, 20));
    expect(cookie('preferred_location')).toBe('kochi');
  });

  it('does nothing (and asks nothing) when location was not allowed', async () => {
    document.cookie = 'preferred_location=coimbatore; path=/';
    document.cookie = 'preferred_location_src=city; path=/';
    allowLocation(false);
    render(<LocationAutoDetect />);
    await new Promise((r) => setTimeout(r, 20));
    expect(cookie('preferred_location')).toBe('coimbatore');
  });

  it('still saves an opened city page', async () => {
    pathname = '/bangalore/services';
    allowLocation(false);
    render(<LocationAutoDetect />);
    expect(cookie('preferred_location')).toBe('bangalore');
    expect(cookie('preferred_location_src')).toBe('city');
  });
});
