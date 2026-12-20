import { describe, it, expect } from "vitest";
import { PARTNER_BRANCHES, PARTNER_CATEGORIES } from "@/app/lib/partnerFinder/catalog";
import {
  branchSignature, catalogFromStored, categorySignature, enabledOnly, removedEntries, sanitizeCatalog, slugify, startStatus,
} from "@/app/lib/partnerFinder/settings";
import { biasRadiusMeters } from "@/app/lib/partnerFinder/places";
import { draftsToCatalog } from "@/app/admin/partner-finder/SetupTab";

const base = () => catalogFromStored(null);

describe("Partner Finder set-up", () => {
  it("uses the built-in lists when nothing is stored", () => {
    const c = base();
    expect(c.branches.map((b) => b.slug)).toEqual(PARTNER_BRANCHES.map((b) => b.slug));
    expect(c.categories).toHaveLength(PARTNER_CATEGORIES.length);
    expect(c.branches.every((b) => b.enabled && b.radiusKm === 20)).toBe(true);
  });

  it("keeps a deleted built-in deleted", () => {
    const c = catalogFromStored({ branches: base().branches.filter((b) => b.slug !== "kochi"), categories: base().categories.filter((x) => x.key !== "photo") });
    expect(c.branches.map((b) => b.slug)).not.toContain("kochi");
    expect(c.categories.map((x) => x.key)).not.toContain("photo");
    expect(enabledOnly(c.branches)).toHaveLength(PARTNER_BRANCHES.length - 1);
  });

  it("uses built-in stages, counts and the server cap until Setup saves its own", () => {
    const c = base();
    expect(c.statuses.map((s) => s.key)).toEqual(["found", "contacted", "meeting", "partner", "not_interested"]);
    expect(c.countOptions).toEqual([15, 20, 30, 50, 60]);
    expect(c.monthlyLimit).toBeNull();
    const stored = catalogFromStored({ statuses: [{ key: "new", label: "New", color: "nope" }], countOptions: [10, 25], monthlyLimit: 800 });
    expect(stored.statuses).toEqual([{ key: "new", label: "New", color: "gray", enabled: true }]);
    expect(stored.countOptions).toEqual([10, 25]);
    expect(stored.monthlyLimit).toBe(800);
    expect(startStatus([{ key: "a", label: "A", color: "gray", enabled: false }, { key: "b", label: "B", color: "gray" }])).toBe("b");
  });

  it("checks stages, counts and the cap", () => {
    const c = base();
    const ok = sanitizeCatalog({ ...c, countOptions: [40, 10, 10], monthlyLimit: "" });
    expect(ok.value).toMatchObject({ countOptions: [10, 40], monthlyLimit: null });
    const bad = (patch: Record<string, unknown>) => sanitizeCatalog({ ...c, ...patch }).error;
    expect(bad({ statuses: [] })).toMatch(/at least one pipeline stage/);
    expect(bad({ statuses: [{ key: "a", label: "" }] })).toMatch(/needs a name/);
    expect(bad({ statuses: [{ key: "a", label: "X" }, { key: "b", label: "x" }] })).toMatch(/both called/);
    expect(bad({ countOptions: [] })).toMatch(/at least one result count/);
    expect(bad({ countOptions: [2] })).toMatch(/from 5 to 60/);
    expect(bad({ countOptions: [100] })).toMatch(/from 5 to 60/);
    expect(bad({ monthlyLimit: 3 })).toMatch(/monthly Google cap/);
  });

  it("accepts a new branch and type, tidying text and dropping repeated areas", () => {
    const c = base();
    const r = sanitizeCatalog({
      branches: [...c.branches, { slug: "hyderabad", city: "  Hyderabad ", state: "Telangana", lat: "17.43912345", lng: 78.4, radiusKm: 99, areas: ["Banjara Hills", "banjara hills", " Jubilee Hills ", ""] }],
      categories: [...c.categories, { key: "dental", label: "Dental clinics", queries: ["dental clinic", "x"], pitch: ["Referral commission"], decisionMaker: "Owner", why: "" }],
    });
    expect(r.ok).toBe(true);
    const h = r.value!.branches.at(-1)!;
    expect(h).toMatchObject({ city: "Hyderabad", lat: 17.43912, radiusKm: 50, areas: ["Banjara Hills", "Jubilee Hills"], enabled: true });
    expect(r.value!.categories.at(-1)!.queries).toEqual(["dental clinic"]); // "x" too short
  });

  it("rejects what search can't use", () => {
    const c = base();
    const bad = (patch: Record<string, unknown>) => sanitizeCatalog({ ...c, ...patch }).error;
    expect(bad({ branches: [...c.branches, { slug: "x-y", city: "Nowhere", lat: "", lng: "" }] })).toMatch(/map location/);
    expect(bad({ branches: [...c.branches, { ...c.branches[0] }] })).toMatch(/share the ID/);
    expect(bad({ branches: [...c.branches, { ...c.branches[0], slug: "Bad Slug!" }] })).toMatch(/invalid ID/);
    expect(bad({ categories: [...c.categories, { key: "empty", label: "Empty", queries: [] }] })).toMatch(/search phrase/);
    expect(bad({ categories: c.categories.map((x) => ({ ...x, enabled: false })) })).toMatch(/at least one partner type/);
    expect(bad({ branches: c.branches.map((x) => ({ ...x, enabled: false })) })).toMatch(/at least one branch/);
    expect(sanitizeCatalog({}).ok).toBe(false);
  });

  it("lists what a save would delete", () => {
    const c = base();
    const next = { ...c, branches: c.branches.slice(1), categories: c.categories.slice(0, -1) };
    expect(removedEntries(c, next)).toEqual({ branches: ["chennai"], categories: ["photo"], statuses: [] });
    expect(removedEntries(c, { ...c, statuses: c.statuses.slice(1) }).statuses).toEqual(["found"]);
  });

  it("signatures change with location, radius and phrases", () => {
    const b = base().branches[0];
    expect(branchSignature(b)).not.toBe(branchSignature({ ...b, radiusKm: 5 }));
    const cat = base().categories[0];
    expect(categorySignature(cat)).not.toBe(categorySignature({ ...cat, queries: ["other"] }));
  });

  it("keeps the search radius within Google's 1–50 km", () => {
    expect(biasRadiusMeters({})).toBe(20000);
    expect(biasRadiusMeters({ radiusKm: 8 })).toBe(8000);
    expect(biasRadiusMeters({ radiusKm: 500 })).toBe(50000);
  });

  it("gives new entries an ID from their name without clashing", () => {
    expect(slugify("Bengaluru – Whitefield!")).toBe("bengaluru-whitefield");
    const out = draftsToCatalog(
      [{ id: "a", slug: "", city: "Chennai", state: "", lat: "13", lng: "80", radiusKm: "20", areasText: "A\n\n B ", enabled: true },
       { id: "b", slug: "chennai", city: "Chennai", state: "", lat: "13", lng: "80", radiusKm: "", areasText: "", enabled: true }],
      [{ id: "c", key: "", label: "Dental clinics", queriesText: "dental clinic", pitchText: "", decisionMaker: "", why: "", enabled: true }]
    );
    expect(out.branches.map((b) => b.slug)).toEqual(["chennai-2", "chennai"]);
    expect(out.branches[0].areas).toEqual(["A", "B"]);
    expect(out.categories[0].key).toBe("dental-clinics");
  });
});
