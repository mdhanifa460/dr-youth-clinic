import { test, expect } from '@playwright/test';

// With Settings → Free Label Controls set to paid, no page may promise a free
// consultation, including text typed into Admin. Community camps are allowed.
const PROMISE = /(?:free|complimentary)\s+(?:initial\s+|first\s+)?consult(?:ation)?s?(?!ations?\s+(?:camps?|to underserved))/i;
const visible = (html: string) => html.replace(/<script(?! type="application\/ld\+json")[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '')
  .replace(/free consultation camps/gi, '').replace(/free consultations to underserved/gi, '');

test.beforeEach(async ({ request }) => {
  const html = visible(await (await request.get('/book')).text());
  test.skip(/Book Free Consultation/.test(html), 'consultations are set as free');
});

for (const path of ['/', '/about', '/doctors', '/faqs', '/book', '/chennai', '/chennai/services', '/bangalore/services', '/kochi/services', '/coimbatore/services']) {
  test(`${path} does not promise a free consultation`, async ({ request }) => {
    expect(visible(await (await request.get(path)).text())).not.toMatch(PROMISE);
  });
}

test('doctor pages name the doctor and promise nothing free', async ({ request }) => {
  const list = await (await request.get('/doctors')).text();
  const paths = Array.from(new Set(Array.from(list.matchAll(/href="(\/doctors\/[^"#?]+)"/g), (m) => m[1])));
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) {
    const html = visible(await (await request.get(path)).text());
    expect(html, path).not.toMatch(PROMISE);
    expect(html, path).not.toContain('{firstName}');
    expect(html, path).not.toMatch(/\bDr\. \w+\. (?:Today|—)/);
    expect(html, path).not.toMatch(/\b(?:with|consult)\s+dr\.?\s*(?:—|-|today|<)/i);
  }
});
