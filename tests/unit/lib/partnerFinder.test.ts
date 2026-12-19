import { describe, it, expect, vi } from "vitest";
import { PARTNER_BRANCHES, PARTNER_CATEGORIES, findBranch, findCategory } from "@/app/lib/partnerFinder/catalog";
import { whatsappLink, distanceKm, normalizePlace, planQueries, findPartners, PlacesApiError, searchTextPage } from "@/app/lib/partnerFinder/places";
import { isSafePublicUrl, extractContacts, checkWebsite } from "@/app/lib/partnerFinder/website";
import { csvCell, partnersToCsv } from "@/app/lib/partnerFinder/csv";
import { startOfMonthIst } from "@/app/lib/partnerFinder/server";

const chennai = findBranch("chennai")!;

describe("catalog", () => {
  it("covers every clinic branch with areas and coordinates", () => {
    expect(PARTNER_BRANCHES.map((b) => b.slug).sort()).toEqual(["bangalore", "chennai", "coimbatore", "kochi"]);
    for (const b of PARTNER_BRANCHES) {
      expect(b.areas.length).toBeGreaterThanOrEqual(8);
      expect(b.lat).toBeGreaterThan(8);
      expect(b.lng).toBeGreaterThan(75);
    }
    for (const c of PARTNER_CATEGORIES) expect(c.queries.length && c.pitch.length).toBeTruthy();
  });
});

describe("whatsappLink", () => {
  it("links Indian mobiles in any format", () => {
    expect(whatsappLink("+91 98765 43210")).toBe("https://wa.me/919876543210");
    expect(whatsappLink("098765 43210")).toBe("https://wa.me/919876543210");
    expect(whatsappLink("7654321098")).toBe("https://wa.me/917654321098");
  });
  it("skips landlines and junk", () => {
    expect(whatsappLink("044 2626 1234")).toBe("");
    expect(whatsappLink("+91 44 2626 1234")).toBe("");
    expect(whatsappLink("")).toBe("");
  });
});

describe("normalizePlace", () => {
  it("maps Google fields, distance and status", () => {
    const p = normalizePlace({
      id: "abc", displayName: { text: "Glow Bridal Studio" }, shortFormattedAddress: "Anna Nagar, Chennai",
      location: { latitude: 13.09, longitude: 80.21 }, internationalPhoneNumber: "+91 98400 12345",
      nationalPhoneNumber: "098400 12345", websiteUri: "https://glow.in/", rating: 4.6, userRatingCount: 212,
      businessStatus: "OPERATIONAL", primaryTypeDisplayName: { text: "Beauty salon" },
    }, chennai)!;
    expect(p.name).toBe("Glow Bridal Studio");
    expect(p.whatsapp).toBe("https://wa.me/919840012345");
    expect(p.operational).toBe(true);
    expect(p.distanceKm).toBeGreaterThan(0);
    expect(p.distanceKm).toBeLessThan(2);
    expect(normalizePlace({ id: "x", businessStatus: "CLOSED_PERMANENTLY" })!.operational).toBe(false);
    expect(normalizePlace({})).toBeNull();
  });
  it("computes distances in km", () => {
    expect(distanceKm(13.086, 80.218, 12.9716, 77.5946)).toBeGreaterThan(280);
  });
});

describe("planQueries", () => {
  it("interleaves categories and areas, nearest areas first", () => {
    const qs = planQueries(chennai, [findCategory("bridal")!, findCategory("fitness")!], ["Anna Nagar", "Kilpauk"]);
    expect(qs.slice(0, 4).map((q) => q.text)).toEqual([
      "bridal makeup artist in Anna Nagar, Chennai",
      "gym in Anna Nagar, Chennai",
      "bridal makeup artist in Kilpauk, Chennai",
      "gym in Kilpauk, Chennai",
    ]);
    expect(qs.some((q) => q.text === "yoga studio in Kilpauk, Chennai")).toBe(true);
  });
  it("searches the whole city when no area is picked", () => {
    expect(planQueries(chennai, [findCategory("salon")!], []).at(0)?.text).toBe("beauty salon in Chennai");
  });
});

function placesResponse(ids: string[], next?: string, closed: string[] = []) {
  return new Response(JSON.stringify({
    places: ids.map((id) => ({
      id, displayName: { text: `Biz ${id}` }, location: { latitude: 13.09, longitude: 80.21 },
      businessStatus: closed.includes(id) ? "CLOSED_PERMANENTLY" : "OPERATIONAL",
    })),
    nextPageToken: next,
  }), { status: 200 });
}

describe("findPartners", () => {
  it("dedupes, skips closed, stops at the target and counts requests", async () => {
    const calls: any[] = [];
    const fetchImpl = vi.fn(async (_url: any, init: any) => {
      const body = JSON.parse(init.body);
      calls.push(body);
      if (body.textQuery.startsWith("bridal")) return placesResponse(["a", "b", "c"], "tok", ["c"]);
      return placesResponse(["b", "d", "e"]);
    }) as any;
    const queries = planQueries(chennai, [findCategory("bridal")!, findCategory("fitness")!], ["Anna Nagar"]);
    const r = await findPartners({ branch: chennai, queries, target: 4, maxRequests: 10, apiKey: "k", fetchImpl });
    expect(r.partners.map((p) => p.placeId)).toEqual(["a", "b", "d", "e"]);
    expect(r.skippedClosed).toBe(1);
    expect(r.requests).toBe(2);
    expect(calls[0].locationBias.circle.center.latitude).toBe(chennai.lat);
    expect(r.partners.at(0)?.categoryKey).toBe("bridal");
  });

  it("follows page tokens and respects the request cap", async () => {
    let n = 0;
    const fetchImpl = vi.fn(async () => { n++; return placesResponse([`p${n}a`, `p${n}b`], "more"); }) as any;
    const queries = planQueries(chennai, [findCategory("salon")!], ["Anna Nagar"]);
    const r = await findPartners({ branch: chennai, queries, target: 60, maxRequests: 2, apiKey: "k", fetchImpl });
    expect(r.requests).toBe(2);
    expect(r.partners).toHaveLength(4);
  });

  it("explains a disabled API", async () => {
    const fetchImpl = vi.fn(async () => new Response("Places API (New) has not been used in project", { status: 403 })) as any;
    await expect(searchTextPage("gym in Chennai", chennai, "k", undefined, fetchImpl)).rejects.toThrow(/Places API \(New\) is not enabled/);
    await expect(searchTextPage("gym in Chennai", chennai, "k", undefined, fetchImpl)).rejects.toBeInstanceOf(PlacesApiError);
  });

  it("passes on Google's own reason", async () => {
    const billing = vi.fn(async () => new Response(JSON.stringify({ error: { code: 403, message: "This API method requires billing to be enabled.", status: "PERMISSION_DENIED", details: [{ reason: "BILLING_DISABLED" }] } }), { status: 403 })) as any;
    await expect(searchTextPage("gym in Chennai", chennai, "k", undefined, billing)).rejects.toThrow(/Billing is not enabled.*Google says: BILLING_DISABLED: This API method requires billing/);
    const denied = vi.fn(async () => new Response(JSON.stringify({ error: { code: 403, message: "The caller does not have permission", status: "PERMISSION_DENIED" } }), { status: 403 })) as any;
    await expect(searchTextPage("gym in Chennai", chennai, "k", undefined, denied)).rejects.toThrow(/refused the API key\. .*Google says: The caller does not have permission/);
  });
});

describe("website check", () => {
  it("only allows public http(s) hostnames", () => {
    expect(isSafePublicUrl("https://glow.in/")).toBeTruthy();
    for (const bad of ["http://localhost:3000", "http://127.0.0.1/", "http://10.0.0.5", "ftp://glow.in", "http://[::1]/", "http://intranet/", "https://u:p@glow.in", "not a url"]) {
      expect(isSafePublicUrl(bad)).toBeNull();
    }
  });

  it("extracts business emails and social pages, skipping junk", () => {
    const html = `
      <a href="mailto:Hello@GlowBridal.in">mail</a> book@gmail.com
      <img src="logo@2x.png"> contact [at] glowbridal.in
      <a href="https://www.instagram.com/p/xyz">post</a>
      <a href="https://www.instagram.com/glowbridal/">ig</a>
      <a href="https://www.facebook.com/sharer.php?u=1">share</a>
      <a href="https://facebook.com/GlowBridalStudio">fb</a>
      noreply@sentry.io`;
    const c = extractContacts(html, "www.glowbridal.in");
    expect(c.emails.at(0)).toBe("contact@glowbridal.in");
    expect(c.emails).toContain("hello@glowbridal.in");
    expect(c.emails).toContain("book@gmail.com");
    expect(c.emails.join()).not.toMatch(/png|sentry/);
    expect(c.instagram).toBe("https://www.instagram.com/glowbridal");
    expect(c.facebook).toBe("https://facebook.com/GlowBridalStudio");
  });

  it("falls back to the contact page when the homepage has no email", async () => {
    const pages: Record<string, string> = {
      "https://glow.in/": "<html>Welcome</html>",
      "https://glow.in/contact-us": "<html>Write to info@glow.in</html>",
    };
    const fetchImpl = vi.fn(async (url: any) => {
      const body = pages[String(url)];
      return body ? new Response(body, { status: 200, headers: { "content-type": "text/html" } }) : new Response("", { status: 404 });
    }) as any;
    const r = await checkWebsite("https://glow.in/", fetchImpl);
    expect(r).toMatchObject({ reachable: true, emails: ["info@glow.in"] });
  });

  it("treats an Instagram 'website' as a channel and an unreachable site as down", async () => {
    expect((await checkWebsite("https://instagram.com/glow", vi.fn() as any)).instagram).toBe("https://instagram.com/glow");
    const down = vi.fn(async () => { throw new Error("ECONNRESET"); }) as any;
    expect((await checkWebsite("https://glow.in", down)).reachable).toBe(false);
  });
});

describe("csv", () => {
  it("neutralises formulas but keeps phone numbers", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+91 98400 12345")).toBe("+91 98400 12345");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });
  it("writes a header and one row per partner", () => {
    const csv = partnersToCsv([{ name: "Glow, Studio", emails: ["a@b.in", "c@b.in"], rating: 4.5 }]);
    const [head, row] = csv.split("\r\n");
    expect(head.startsWith("Business,Partner type")).toBe(true);
    expect(row).toContain('"Glow, Studio"');
    expect(row).toContain("a@b.in; c@b.in");
  });
});

describe("startOfMonthIst", () => {
  it("is midnight IST on the 1st", () => {
    expect(startOfMonthIst(new Date("2026-12-19T11:30:00Z")).toISOString()).toBe("2026-11-30T18:30:00.000Z");
    // 1 Jan 00:30 IST is still December in UTC
    expect(startOfMonthIst(new Date("2026-12-31T19:00:00Z")).toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
});
