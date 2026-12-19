// @vitest-environment node
// Partner Finder search: a repeat of the same search within 7 days is
// answered from saved results and costs no Google requests. The database,
// auth and Google are fakes.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/mongodb", () => ({ connectDB: async () => {} }));
vi.mock("@/app/lib/adminAuth", () => ({
  requirePermission: async () => null,
  getAdminUser: async () => ({ email: "owner@clinic.test", role: "super_admin", assignedClinics: ["all"] }),
}));
vi.mock("@/app/lib/rateLimit", () => ({
  checkRateLimit: async () => ({ allowed: true }),
  tooManyRequestsResponse: () => new Response(null, { status: 429 }),
}));

let used = 0;
vi.mock("@/app/lib/partnerFinder/server", async (orig) => ({
  ...(await orig<any>()),
  placesApiKey: () => "test-key",
  monthlyRequestLimit: () => 300,
  requestsUsedThisMonth: async () => used,
}));

// In-memory stand-ins for the three collections the route touches.
let cache: any[] = [];
const logs: any[] = [];
vi.mock("@/app/models/PartnerSearchCache", () => ({
  PartnerSearchCache: {
    findOne: (q: any) => ({ lean: async () => cache.find((c) => c.key === q.key && c.target >= q.target.$gte) ?? null }),
    findOneAndUpdate: async (q: any, doc: any) => { cache = cache.filter((c) => c.key !== q.key); cache.push(doc); },
  },
}));
vi.mock("@/app/models/PartnerSearchLog", () => ({ PartnerSearchLog: { create: async (d: any) => { logs.push(d); } } }));
vi.mock("@/app/models/PartnerProspect", () => ({
  PartnerProspect: { find: () => ({ select: () => ({ lean: async () => [{ _id: "s1", placeId: "p2", status: "contacted" }] }) }) },
}));

// Partner Finder → Setup edits; null = built-in branches and types.
let settingsDoc: any = null;
vi.mock("@/app/models/PartnerFinderSettings", () => ({
  PartnerFinderSettings: { findOne: () => ({ lean: async () => settingsDoc }) },
}));

const google = vi.fn(async () => new Response(JSON.stringify({
  places: ["p1", "p2", "p3"].map((id) => ({ id, displayName: { text: id }, businessStatus: "OPERATIONAL", location: { latitude: 13.09, longitude: 80.21 } })),
}), { status: 200 }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/admin/partner-finder/search/route";
import { catalogFromStored } from "@/app/lib/partnerFinder/settings";

async function search(body: Record<string, unknown>) {
  const res = await POST(new NextRequest("https://dryouthclinics.com/api/admin/partner-finder/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ branch: "chennai", areas: ["Anna Nagar"], categories: ["bridal"], count: 15, ...body }),
  }));
  return { status: res.status, json: await res.json() };
}

describe("Partner Finder search reuse", () => {
  beforeEach(() => {
    cache = [];
    logs.length = 0;
    used = 0;
    settingsDoc = null;
    google.mockClear();
    vi.stubGlobal("fetch", google);
  });

  it("the first search calls Google and saves the results", async () => {
    const { json } = await search({});
    expect(json.success).toBe(true);
    expect(json.cachedAt).toBeNull();
    expect(json.requests).toBeGreaterThan(0);
    expect(google).toHaveBeenCalled();
    expect(cache).toHaveLength(1);
    expect(logs.at(0)?.requests).toBe(json.requests);
    expect(json.partners.find((p: any) => p.placeId === "p2").saved).toEqual({ id: "s1", status: "contacted" });
  });

  it("the same search again (any pick order) is free", async () => {
    await search({});
    google.mockClear();
    const { json } = await search({ areas: ["Anna Nagar"], categories: ["bridal"] });
    expect(google).not.toHaveBeenCalled();
    expect(json.requests).toBe(0);
    expect(json.cachedAt).toBeTruthy();
    expect(json.partners.map((p: any) => p.placeId)).toEqual(["p1", "p2", "p3"]);
    expect(logs).toHaveLength(1); // no second billable log row
  });

  it("a smaller ask reuses a bigger search; a bigger ask goes to Google", async () => {
    await search({ count: 30 });
    google.mockClear();
    expect((await search({ count: 15 })).json.requests).toBe(0);
    expect(google).not.toHaveBeenCalled();
    await search({ count: 50 });
    expect(google).toHaveBeenCalled();
  });

  it("'Search again' (fresh) skips the saved results", async () => {
    await search({});
    google.mockClear();
    const { json } = await search({ fresh: true });
    expect(google).toHaveBeenCalled();
    expect(json.cachedAt).toBeNull();
  });

  it("saved results still open when the monthly cap is used up", async () => {
    await search({});
    used = 300;
    expect((await search({})).json.success).toBe(true);
    const blocked = await search({ fresh: true });
    expect(blocked.status).toBe(429);
  });

  it("searches a partner type added in Setup, with its own phrases and the branch's radius", async () => {
    const catalog = catalogFromStored(null);
    settingsDoc = {
      branches: catalog.branches.map((b) => (b.slug === "chennai" ? { ...b, radiusKm: 8 } : b)),
      categories: [...catalog.categories, { key: "dental", label: "Dental clinics", queries: ["dental clinic"], pitch: [], decisionMaker: "Owner", why: "" }],
    };
    const { json } = await search({ categories: ["dental"] });
    expect(json.success).toBe(true);
    const sent = JSON.parse((google.mock.calls[0] as any)[1].body);
    expect(sent.textQuery).toBe("dental clinic in Anna Nagar, Chennai");
    expect(sent.locationBias.circle.radius).toBe(8000);
  });

  it("turned-off branches and partner types can't be searched", async () => {
    const catalog = catalogFromStored(null);
    settingsDoc = { ...catalog, branches: catalog.branches.map((b) => (b.slug === "chennai" ? { ...b, enabled: false } : b)) };
    expect((await search({})).status).toBe(400);
    settingsDoc = { ...catalog, categories: catalog.categories.map((c) => (c.key === "bridal" ? { ...c, enabled: false } : c)) };
    expect((await search({})).status).toBe(400);
    expect(google).not.toHaveBeenCalled();
  });

  it("changing a type's search phrases in Setup doesn't reuse the old results", async () => {
    await search({});
    google.mockClear();
    const catalog = catalogFromStored(null);
    settingsDoc = { ...catalog, categories: catalog.categories.map((c) => (c.key === "bridal" ? { ...c, queries: ["bridal studio"] } : c)) };
    const { json } = await search({});
    expect(json.cachedAt).toBeNull();
    expect(google).toHaveBeenCalled();
  });
});
