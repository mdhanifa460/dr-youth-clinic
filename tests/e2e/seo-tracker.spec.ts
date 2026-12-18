import { test, expect } from '@playwright/test';

const CITIES = ['chennai', 'bangalore', 'coimbatore', 'kochi'];
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');

for (const path of ['/', '/faqs']) {
  test(`${path} has every FAQ answer in the page HTML`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    const faqs = Array.from(html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g), (m) => JSON.parse(m[1]))
      .flat().filter((b) => b['@type'] === 'FAQPage').flatMap((b) => b.mainEntity);
    expect(faqs.length).toBeGreaterThan(0);
    const page = text(html);
    for (const f of faqs) expect(page).toContain(f.acceptedAnswer.text.replace(/\s+/g, ' ').trim().slice(0, 60));
  });
}

test('city service pages have their own H1', async ({ request }) => {
  for (const path of ['services', 'services/hair', 'services/skin', 'services/laser', 'services/other']) {
    const headings: string[] = [];
    for (const city of CITIES) {
      const html = await (await request.get(`/${city}/${path}`)).text();
      const h1 = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g), (m) => text(m[1]).trim());
      expect(h1).toHaveLength(1);
      headings.push(h1[0]);
    }
    // A category banner from Admin replaces the page's own heading.
    if (path !== 'services' && !/^(Hair Restoration|Skin & Aesthetics|Laser Precision|Specialist Care)\b/.test(headings[0])) continue;
    CITIES.forEach((city, i) => expect(headings[i].toLowerCase()).toContain(city));
    expect(new Set(headings).size).toBe(CITIES.length);
  }
});

test('blog posts link to the clinics and the booking form', async ({ request }) => {
  const slug = (await (await request.get('/blog')).text()).match(/href="(\/blog\/[^"#?]+)"/)?.[1];
  test.skip(!slug, 'no blog posts');
  const html = await (await request.get(slug!)).text();
  for (const city of CITIES) expect(html).toContain(`href="/${city}"`);
  expect(html).toMatch(/aria-label="Our clinics"/);
  expect(html).toContain('href="/book"');
});

test('a phone tap is counted once, with its city', async ({ page }) => {
  await page.goto('/kochi');
  await page.waitForLoadState('networkidle');
  const events = await page.evaluate(() => {
    // Keep the browser from opening the dialler.
    document.addEventListener('click', (e) => e.preventDefault());
    (document.querySelector('a[href^="tel:"]') as HTMLElement).click();
    return ((window as any).dataLayer || []).filter((e: any) => e.event === 'call_click');
  });
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ branch: 'kochi', page_path: '/kochi' });
});
