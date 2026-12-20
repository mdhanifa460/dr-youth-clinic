// @vitest-environment node
// Partner Finder → Setup API: saving edits, and refusing to delete a branch
// or partner type that still has saved partners.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/mongodb", () => ({ connectDB: async () => {} }));
let allowed = true;
vi.mock("@/app/lib/adminAuth", () => ({
  requirePermission: async () => (allowed ? null : new Response(null, { status: 403 })),
  getAdminUser: async () => ({ email: "owner@clinic.test", role: "super_admin", assignedClinics: ["all"] }),
}));

let stored: any = null;
vi.mock("@/app/models/PartnerFinderSettings", () => ({
  PartnerFinderSettings: {
    findOne: () => ({ lean: async () => stored }),
    findOneAndUpdate: async (_q: any, doc: any) => { stored = doc; },
  },
}));
let savedByBranch: any[] = [];
let savedByCategory: any[] = [];
let savedByStatus: any[] = [];
vi.mock("@/app/models/PartnerProspect", () => ({
  PartnerProspect: {
    aggregate: async (p: any[]) => ({ $branch: savedByBranch, $categoryKey: savedByCategory, $status: savedByStatus } as any)[p[0].$group._id],
  },
}));

import { NextRequest } from "next/server";
import { GET, PUT } from "@/app/api/admin/partner-finder/settings/route";
import { catalogFromStored } from "@/app/lib/partnerFinder/settings";

const put = async (body: unknown) => {
  const res = await PUT(new NextRequest("https://dryouthclinics.com/api/admin/partner-finder/settings", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json().catch(() => null) };
};

describe("Partner Finder set-up API", () => {
  beforeEach(() => { stored = null; allowed = true; savedByBranch = []; savedByCategory = []; savedByStatus = []; });

  it("returns the built-in lists and saved counts", async () => {
    savedByBranch = [{ _id: "chennai", n: 4 }];
    const json = await (await GET()).json();
    expect(json.branches).toHaveLength(4);
    expect(json.saved.branches).toEqual({ chennai: 4 });
  });

  it("saves a new partner type and branch", async () => {
    const c = catalogFromStored(null);
    const { status, json } = await put({
      branches: [...c.branches, { slug: "hyderabad", city: "Hyderabad", state: "Telangana", lat: 17.43, lng: 78.4, areas: ["Banjara Hills"] }],
      categories: [...c.categories, { key: "dental", label: "Dental clinics", queries: ["dental clinic"] }],
    });
    expect(status).toBe(200);
    expect(stored.updatedBy).toBe("owner@clinic.test");
    expect(json.branches.map((b: any) => b.slug)).toContain("hyderabad");
    expect(json.categories.map((x: any) => x.key)).toContain("dental");
  });

  it("refuses to delete a type with saved partners, but allows turning it off", async () => {
    const c = catalogFromStored(null);
    stored = { ...c, categories: [...c.categories, { key: "dental", label: "Dental clinics", queries: ["dental clinic"] }] };
    savedByCategory = [{ _id: "dental", n: 2 }];
    const del = await put({ ...c });
    expect(del.status).toBe(409);
    expect(del.json.message).toMatch(/Dental clinics.*2 saved partners/);
    const off = await put({ ...c, categories: [...c.categories, { key: "dental", label: "Dental clinics", queries: ["dental clinic"], enabled: false }] });
    expect(off.status).toBe(200);
  });

  it("refuses to delete a stage with saved partners; saves stages, counts and cap", async () => {
    const c = catalogFromStored(null);
    savedByStatus = [{ _id: "meeting", n: 5 }];
    const del = await put({ ...c, statuses: c.statuses.filter((s) => s.key !== "meeting") });
    expect(del.status).toBe(409);
    expect(del.json.message).toMatch(/Meeting.*5 saved partners/);

    const ok = await put({ ...c, statuses: c.statuses.filter((s) => s.key !== "contacted"), countOptions: [10, 25], monthlyLimit: 600 });
    expect(ok.status).toBe(200);
    expect(stored.statuses.map((s: any) => s.key)).not.toContain("contacted");
    expect(ok.json).toMatchObject({ countOptions: [10, 25], monthlyLimit: 600 });
  });

  it("rejects invalid set-ups and users without full access", async () => {
    expect((await put({ branches: [], categories: [] })).status).toBe(400);
    allowed = false;
    expect((await put(catalogFromStored(null))).status).toBe(403);
  });
});
