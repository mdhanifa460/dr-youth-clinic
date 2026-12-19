import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import PartnerFinderClient from "@/app/admin/partner-finder/PartnerFinderClient";
import { PARTNER_BRANCHES, PARTNER_CATEGORIES, LEAD_COUNT_OPTIONS } from "@/app/lib/partnerFinder/catalog";

const partner = (id: string, extra: Record<string, unknown> = {}) => ({
  placeId: id, name: `Studio ${id}`, address: "Anna Nagar, Chennai", shortAddress: "Anna Nagar", phone: "098400 12345",
  intlPhone: "+91 98400 12345", whatsapp: "https://wa.me/919840012345", website: `https://${id}.in/`, mapsUrl: "https://maps.google.com/x",
  rating: 4.5, ratingCount: 80, type: "Beauty salon", distanceKm: 1.2, categoryKey: "bridal", area: "Anna Nagar", saved: null, ...extra,
});

describe("Partner Finder page", () => {
  const calls: { url: string; body?: any }[] = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });
      const json = (o: unknown) => ({ json: async () => o });
      if (url === "/api/admin/partner-finder") {
        return json({ success: true, configured: true, canEdit: true, usage: { used: 10, limit: 300 }, branches: PARTNER_BRANCHES, categories: PARTNER_CATEGORIES, countOptions: LEAD_COUNT_OPTIONS, pipeline: { found: 2 } });
      }
      if (url.endsWith("/search")) return json({ success: true, partners: [partner("glow"), partner("bloom", { website: "", saved: { id: "s1", status: "contacted" } })], requests: 3, skippedClosed: 1, usage: { used: 13, limit: 300 } });
      if (url.endsWith("/enrich")) return json({ success: true, results: [{ placeId: "glow", reachable: true, emails: ["hello@glow.in"], instagram: "https://instagram.com/glow", facebook: "" }] });
      if (url.endsWith("/prospects")) return json({ success: true, prospect: { id: "new1", status: "found" } });
      return json({ success: false });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("searches, checks websites, then saves a partner", async () => {
    render(<PartnerFinderClient />);
    await screen.findByText("Partner Finder");
    expect(screen.getByText(/Google requests this month/).textContent).toContain("10");

    fireEvent.click(screen.getByText("Wedding planners & venues"));
    fireEvent.click(screen.getByText("30"));
    fireEvent.click(screen.getByText("⚡ Find partners"));

    await screen.findByText("Studio glow");
    const search = calls.find((c) => c.url.endsWith("/search"))!;
    expect(search.body).toEqual({ branch: "chennai", areas: ["Anna Nagar", "Anna Nagar West", "Shenoy Nagar"], categories: ["bridal", "wedding"], count: 30 });

    await screen.findByText("hello@glow.in");
    const enrich = calls.find((c) => c.url.endsWith("/enrich"))!;
    expect(enrich.body.items).toEqual([{ placeId: "glow", website: "https://glow.in/" }]); // bloom has no website
    expect(screen.getByText(/2 businesses found using 3 Google requests; 1 closed ones left out/)).toBeTruthy();
    expect(screen.getByText("Saved · Contacted")).toBeTruthy();

    fireEvent.click(screen.getByText("＋ Save"));
    await screen.findByText("Saved · Found");
    const save = calls.find((c) => c.url.endsWith("/prospects"))!;
    expect(save.body).toMatchObject({ placeId: "glow", branch: "chennai", emails: ["hello@glow.in"] });
  });

  it("switching branch resets the areas to that branch", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText(/Kochi/));
    expect(screen.getByText("Vyttila").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Anna Nagar")).toBeNull();
  });
});
