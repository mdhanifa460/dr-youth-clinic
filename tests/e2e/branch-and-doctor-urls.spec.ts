import { test, expect, type APIResponse } from '@playwright/test';

// Server responses only (no browser), so this can also be run read-only
// against the live site: BASE_URL=https://dryouthclinics.com
const CITIES = ['chennai', 'bangalore', 'coimbatore', 'kochi'];
const DB_ID = /^[a-f0-9]{24}$/;

const unique = (values: string[]) => Array.from(new Set(values));
// Next's own server can repeat an identical Location header on an uncached
// redirect (Vercel sends one). Browsers accept that, but not differing ones.
function redirectPath(res: APIResponse): string {
  const targets = unique(res.headersArray().filter((h) => h.name.toLowerCase() === 'location').map((h) => h.value));
  expect(targets).toHaveLength(1);
  return new URL(targets[0], 'http://x').pathname;
}

const doctorSlugs = (html: string) => unique(Array.from(html.matchAll(/href="\/doctors\/([^"#?]+)"/g), (m) => m[1]));

test('doctor pages use readable URLs, each with its own canonical', async ({ request }) => {
  const slugs = doctorSlugs(await (await request.get('/doctors')).text());
  expect(slugs.length).toBeGreaterThan(0);
  for (const slug of slugs) {
    expect(slug).not.toMatch(DB_ID);
    const res = await request.get(`/doctors/${slug}`, { maxRedirects: 0 });
    expect(res.status(), slug).toBe(200);
    const canonical = (await res.text()).match(/<link rel="canonical" href="([^"]+)"/)?.[1] || '';
    expect(new URL(canonical, 'http://x').pathname).toBe(`/doctors/${slug}`);
  }
});

test('old doctor ID links redirect permanently to the readable URL', async ({ request }) => {
  const html = await (await request.get('/doctors')).text();
  const slugs = doctorSlugs(html);
  // The page data holds other records' ids too (menus); those are simply 404.
  const ids = unique(Array.from(html.matchAll(/_id\\?":\\?"([a-f0-9]{24})/g), (m) => m[1]));
  const reached: string[] = [];
  for (const id of ids) {
    const res = await request.get(`/doctors/${id}`, { maxRedirects: 0 });
    if (res.status() === 404) continue;
    expect(res.status(), id).toBe(308);
    reached.push(redirectPath(res).replace('/doctors/', ''));
  }
  expect(reached.sort()).toEqual([...slugs].sort());
});

test('an unknown doctor is a real 404', async ({ request }) => {
  expect((await request.get('/doctors/zz-nobody')).status()).toBe(404);
});

test('the sitemap lists readable doctor URLs only', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  const slugs = Array.from(xml.matchAll(/\/doctors\/([^<]+)<\/loc>/g), (m) => m[1]);
  expect(slugs.length).toBeGreaterThan(0);
  for (const slug of slugs) expect(slug).not.toMatch(DB_ID);
});

for (const city of CITIES) {
  test(`${city} pages show one phone number only, with +91`, async ({ request }) => {
    const numbers: string[] = [];
    for (const path of [`/${city}`, `/${city}/services`, `/${city}/services/hair`]) {
      const html = await (await request.get(path)).text();
      numbers.push(...Array.from(html.matchAll(/href="tel:([^"]+)"/g), (m) => m[1]));
    }
    expect(unique(numbers)).toHaveLength(1);
    expect(numbers[0]).toMatch(/^\+91\d{10}$/);
  });
}

test('a treatment opened under the wrong category redirects to its own', async ({ request }) => {
  const html = await (await request.get('/chennai/services/hair')).text();
  const slug = html.match(/href="\/chennai\/services\/hair\/([^"#?]+)"/)?.[1];
  expect(slug, 'needs a hair treatment at Chennai').toBeTruthy();
  const res = await request.get(`/chennai/services/skin/${slug}`, { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(redirectPath(res)).toBe(`/chennai/services/hair/${slug}`);
});

test('moving and splitting treatments needs an admin login', async ({ request }) => {
  for (const path of ['/api/admin/services/move-category', `/api/admin/services/${'0'.repeat(24)}/split`]) {
    expect((await request.post(path, { data: {} })).status(), path).toBe(401);
  }
});
