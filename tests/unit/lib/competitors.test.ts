import { describe, expect, it } from 'vitest';
import {
  buildInsights, buildOurBranches, comparePrices, isHttpUrl, needsCheckAgain, ourPrice, parseCompetitor, perSession,
  todayInIndia, treatmentOptions, type Competitor, type OurBranch,
} from '@/app/lib/competitors';

const TODAY = '2026-06-30';
const daysBefore = (n: number) => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10);

const valid = { name: 'Test Clinic A', branch: 'chennai' };
const price = { treatment: 'Laser', sessions: 2, priceFrom: 4000, priceTo: 6000, sourceUrl: '', dateChecked: '2026-01-10' };
const offer = { platform: 'Google', offer: '10% off', dateSeen: '2026-01-10' };
const err = (body: unknown) => parseCompetitor(body).error;

describe('parseCompetitor', () => {
  it('keeps missing numbers as null, never 0', () => {
    const { data } = parseCompetitor({ ...valid, googleRating: '', prices: [{ ...price, sessions: '', priceTo: '' }] });
    expect(data).toMatchObject({ googleRating: null, reviewCount: null, prices: [{ sessions: null, priceTo: null }] });
  });

  it('accepts numbers typed into the form and trims text', () => {
    const { data } = parseCompetitor({ ...valid, name: '  Test Clinic A ', googleRating: '4.5', reviewCount: '0' });
    expect(data).toMatchObject({ name: 'Test Clinic A', googleRating: 4.5, reviewCount: 0 });
  });

  it('ignores fields staff may not set here, such as active', () => {
    expect(parseCompetitor({ ...valid, active: false, _id: 'x' }).data).not.toHaveProperty('active');
  });

  it.each([
    ['no body', null],
    ['no name', { ...valid, name: ' ' }],
    ['unknown branch', { ...valid, branch: 'delhi' }],
    ['rating above 5', { ...valid, googleRating: 5.1 }],
    ['rating of 0', { ...valid, googleRating: 0 }],
    ['rating as a boolean', { ...valid, googleRating: true }],
    ['rating as text', { ...valid, googleRating: 'good' }],
    ['negative reviews', { ...valid, reviewCount: -1 }],
    ['fractional reviews', { ...valid, reviewCount: 1.5 }],
    ['name as an object', { ...valid, name: { $ne: '' } }],
    ['javascript website', { ...valid, website: 'javascript:alert(1)' }],
    ['price without a treatment', { ...valid, prices: [{ ...price, treatment: '' }] }],
    ['missing price from', { ...valid, prices: [{ ...price, priceFrom: '' }] }],
    ['price to below price from', { ...valid, prices: [{ ...price, priceTo: 3999 }] }],
    ['zero sessions', { ...valid, prices: [{ ...price, sessions: 0 }] }],
    ['impossible date', { ...valid, prices: [{ ...price, dateChecked: '2026-02-30' }] }],
    ['future date', { ...valid, prices: [{ ...price, dateChecked: '2999-01-01' }] }],
    ['unsafe source link', { ...valid, prices: [{ ...price, sourceUrl: 'data:text/html,x' }] }],
    ['unknown platform', { ...valid, offers: [{ ...offer, platform: 'TV' }] }],
    ['offer with no offer or message', { ...valid, offers: [{ ...offer, offer: '' }] }],
    ['unsafe ad link', { ...valid, offers: [{ ...offer, adUrl: 'ftp://x.test' }] }],
  ])('refuses %s', (_label, body) => {
    expect(err(body)).toBeTruthy();
  });

  it('says which row is wrong', () => {
    expect(err({ ...valid, prices: [price, { ...price, priceTo: 1 }] })).toBe("Price 2: Price to can't be lower than price from");
  });
});

describe('isHttpUrl', () => {
  it('allows only http and https', () => {
    expect(isHttpUrl('https://example.test/a?b=1')).toBe(true);
    expect(isHttpUrl('http://example.test')).toBe(true);
    for (const bad of ['', 'example.test', '//example.test', 'javascript:alert(1)', ' javascript:alert(1)', 'mailto:a@b.test', 'https://', 'https://user:pw@example.test']) {
      expect(isHttpUrl(bad)).toBe(false);
    }
  });
});

describe('60-day check', () => {
  it('asks for a new check only after 60 full days', () => {
    expect(needsCheckAgain(TODAY, TODAY)).toBe(false);
    expect(needsCheckAgain(daysBefore(60), TODAY)).toBe(false);
    expect(needsCheckAgain(daysBefore(61), TODAY)).toBe(true);
    expect(needsCheckAgain('', TODAY)).toBe(true);
  });

  it("uses India's calendar date", () => {
    expect(todayInIndia(new Date('2026-06-29T18:29:00Z'))).toBe('2026-06-29');
    expect(todayInIndia(new Date('2026-06-29T18:31:00Z'))).toBe('2026-06-30');
  });
});

describe('price comparison', () => {
  it('works out the price of one session', () => {
    expect(perSession(price)).toEqual({ from: 2000, to: 3000 });
    expect(perSession({ sessions: 1, priceFrom: 900, priceTo: null })).toEqual({ from: 900, to: null });
    expect(perSession({ ...price, sessions: null })).toBeNull();
  });

  it('places our price against theirs', () => {
    const theirs = { from: 2000, to: 3000 };
    expect(comparePrices({ from: 1999, to: 1999 }, theirs)).toBe('lower');
    expect(comparePrices({ from: 2000, to: 2000 }, theirs)).toBe('similar');
    expect(comparePrices({ from: 3001, to: 3001 }, theirs)).toBe('higher');
    expect(comparePrices(null, theirs)).toBeNull();
    expect(comparePrices(theirs, null)).toBeNull();
  });

  it('never says we are higher than a "from" price, whose top is unknown', () => {
    const open = { from: 2500, to: null };
    expect(comparePrices({ from: 2000, to: 2000 }, open)).toBe('lower');
    expect(comparePrices({ from: 2500, to: 2500 }, open)).toBeNull();
    expect(comparePrices({ from: 3500, to: 3500 }, open)).toBeNull();
  });
});

describe('our figures', () => {
  it('uses only what our database holds', () => {
    const [chennai, bangalore] = buildOurBranches(
      [{ branch: 'chennai', averageRating: 4.62, totalReviewCount: 120 }, { branch: '', averageRating: 5, totalReviewCount: 9 }],
      [{ name: 'Laser', price: 2500, cities: ['chennai'] }, { name: 'Peel', price: 0, cities: ['chennai'] }],
    );
    expect(chennai).toEqual({ branch: 'chennai', googleRating: 4.6, reviewCount: 120, prices: [{ treatment: 'Laser', price: 2500 }] });
    expect(bangalore).toEqual({ branch: 'bangalore', googleRating: null, reviewCount: null, prices: [] });
    expect(ourPrice(chennai, ' LASER ')).toEqual({ from: 2500, to: 2500 });
    expect(ourPrice(chennai, 'Peel')).toBeNull();
  });

  it('treats a 0 rating from Google as missing and weights two listings by reviews', () => {
    expect(buildOurBranches([{ branch: 'kochi', averageRating: 0, totalReviewCount: 0 }], [])[3]).toMatchObject({ googleRating: null, reviewCount: 0 });
    const two = [{ branch: 'kochi', averageRating: 4, totalReviewCount: 10 }, { branch: 'kochi', averageRating: 5, totalReviewCount: 30 }];
    expect(buildOurBranches(two, [])[3]).toMatchObject({ googleRating: 4.8, reviewCount: 40 });
  });

  it('uses only rupee prices, treating an unset currency as the INR default', () => {
    const service = (name: string, currency?: string) => ({ name, price: 100, currency, cities: ['chennai'] });
    const [chennai] = buildOurBranches([], [service('A', 'INR'), service('B', 'USD'), service('C', 'EUR'), service('D')]);
    expect(chennai.prices.map((p) => p.treatment)).toEqual(['A', 'D']);
  });

  it('gives no branch rating when one of its listings is missing its rating', () => {
    const rated = { branch: 'kochi', averageRating: 5, totalReviewCount: 3 };
    const rating = (other: object) => buildOurBranches([rated, { branch: 'kochi', ...other }], [])[3].googleRating;
    expect(rating({ averageRating: null, totalReviewCount: 200 })).toBeNull();
    expect(rating({ averageRating: null, totalReviewCount: null })).toBeNull();
    expect(rating({ averageRating: 0, totalReviewCount: 0 })).toBe(5); // no reviews, so nothing is left out
  });
});

describe('insights', () => {
  const us: OurBranch = { branch: 'chennai', googleRating: 4.5, reviewCount: 100, prices: [{ treatment: 'Laser', price: 2500 }] };
  const them = (over: Partial<Competitor> = {}): Competitor => ({
    _id: 'a', name: 'Test Clinic A', branch: 'chennai', area: '', website: '', googleRating: null, reviewCount: null, notes: '', active: true, prices: [], offers: [], ...over,
  });
  const fresh = { ...price, dateChecked: daysBefore(5) };

  it('says nothing when either side is missing', () => {
    expect(buildInsights([us], [], '', TODAY)).toEqual([]);
    expect(buildInsights([us], [them()], '', TODAY)).toEqual([]);
    expect(buildInsights([{ ...us, googleRating: null, reviewCount: null, prices: [] }], [them({ googleRating: 4.8, reviewCount: 5, prices: [fresh] })], '', TODAY)).toEqual([]);
  });

  it('compares rating, reviews and price from saved figures', () => {
    const out = buildInsights([us], [them({ googleRating: 4.8, reviewCount: 40, prices: [{ ...fresh, priceFrom: 8000, priceTo: null }] })], '', TODAY);
    expect(out.map((i) => i.title)).toEqual(['Chennai: rated 0.3 below the top competitor', 'Chennai: we have the most reviews', 'Chennai: Laser price compared']);
    expect(out[2].detail).toBe('Our one-session price, ₹2,500, is lower than 1 of 1 competitor with a recent price we can compare.');
  });

  it('leaves a "from" price below ours out of the price insight', () => {
    expect(buildInsights([us], [them({ prices: [{ ...fresh, sessions: 1, priceFrom: 1000, priceTo: null }] })], '', TODAY)).toEqual([]);
  });

  it('ignores archived clinics, other branches, old prices and prices without sessions', () => {
    const rows = [
      them({ googleRating: 4.9, active: false }),
      them({ googleRating: 4.9, branch: 'kochi' }),
      them({ prices: [{ ...price, dateChecked: daysBefore(61) }] }),
      them({ prices: [{ ...fresh, sessions: null }] }),
    ];
    expect(buildInsights([us], rows, '', TODAY)).toEqual([]);
  });

  it('lists each treatment once', () => {
    expect(treatmentOptions([us], [them({ prices: [{ ...price, treatment: 'laser ' }, { ...price, treatment: 'Botox' }] })])).toEqual(['Botox', 'Laser']);
  });
});
