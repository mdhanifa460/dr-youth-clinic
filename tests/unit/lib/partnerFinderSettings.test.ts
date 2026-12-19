import { describe, it, expect } from "vitest";
import { PARTNER_BRANCHES, PARTNER_CATEGORIES } from "@/app/lib/partnerFinder/catalog";
import {
  branchSignature, catalogFromStored, categorySignature, enabledOnly, removedEntries, sanitizeCatalog, slugify,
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

  it("brings back a built-in missing from storage, turned off", () => {
    const c = catalogFromStored({ branches: base().branches.filter((b) => b.slug !== "kochi"), categories: base().categories.filter((x) => x.key !== "photo") });
    expect(c.branches.find((b) => b.slug === "kochi")?.enabled).toBe(false);
    expect(c.categories.find((x) => x.key === "photo")?.enabled).toBe(false);
    expect(enabledOnly(c.branches).map((b) => b.slug)).not.toContain("kochi");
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
    const next = { branches: c.branches.slice(1), categories: c.categories.slice(0, -1) };
    expect(removedEntries(c, next)).toEqual({ branches: ["chennai"], categories: ["photo"] });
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
