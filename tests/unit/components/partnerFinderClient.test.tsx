import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import PartnerFinderClient from "@/app/admin/partner-finder/PartnerFinderClient";
import { DEFAULT_PARTNER_STATUSES, PARTNER_BRANCHES, PARTNER_CATEGORIES, LEAD_COUNT_OPTIONS } from "@/app/lib/partnerFinder/catalog";

const partner = (id: string, extra: Record<string, unknown> = {}) => ({
  placeId: id, name: `Studio ${id}`, address: "Anna Nagar, Chennai", shortAddress: "Anna Nagar", phone: "098400 12345",
  intlPhone: "+91 98400 12345", whatsapp: "https://wa.me/919840012345", website: `https://${id}.in/`, mapsUrl: "https://maps.google.com/x",
  rating: 4.5, ratingCount: 80, type: "Beauty salon", distanceKm: 1.2, categoryKey: "bridal", area: "Anna Nagar", saved: null, ...extra,
});

describe("Partner Finder page", () => {
  const calls: { url: string; body?: any }[] = [];
  let searchCount = 0;
  let usage = { used: 10, limit: 300 };
  let statuses: any[] = DEFAULT_PARTNER_STATUSES;
  let countOptions: number[] = [...LEAD_COUNT_OPTIONS];
  beforeEach(() => {
    calls.length = 0;
    searchCount = 0;
    usage = { used: 10, limit: 300 };
    statuses = DEFAULT_PARTNER_STATUSES;
    countOptions = [...LEAD_COUNT_OPTIONS];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });
      const json = (o: unknown) => ({ json: async () => o });
      if (url === "/api/admin/partner-finder") {
        return json({ success: true, configured: true, canEdit: true, usage, branches: PARTNER_BRANCHES, categories: PARTNER_CATEGORIES, statuses, countOptions, pipeline: { found: 2 } });
      }
      if (url.endsWith("/search")) {
        const cached = !body.fresh && searchCount++ > 0;
        return json({ success: true, partners: [partner("glow"), partner("bloom", { website: "", saved: { id: "s1", status: "contacted" } })], requests: cached ? 0 : 3, skippedClosed: 1, cachedAt: cached ? "2026-12-19T06:00:00Z" : null, usage: { used: 13, limit: 300 } });
      }
      if (url.endsWith("/opener")) return json({ success: true, text: body.fresh ? "Second draft" : "First draft" });
      if (url.endsWith("/enrich")) return json({ success: true, results: [{ placeId: "glow", reachable: true, emails: ["hello@glow.in"], instagram: "https://instagram.com/glow", facebook: "" }] });
      if (url.endsWith("/prospects")) return json({ success: true, prospect: { id: "new1", status: "found" } });
      if (url.endsWith("/settings")) {
        const saved = { branches: { chennai: 3 }, categories: {}, statuses: { found: 2 } };
        if (init?.method === "PUT") return json({ success: true, ...body, saved, defaultMonthlyLimit: 300 });
        return json({ success: true, branches: PARTNER_BRANCHES, categories: PARTNER_CATEGORIES, statuses: DEFAULT_PARTNER_STATUSES, countOptions: LEAD_COUNT_OPTIONS, monthlyLimit: null, saved, defaultMonthlyLimit: 300 });
      }
      return json({ success: false });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("searches, checks websites, then saves a partner", async () => {
    render(<PartnerFinderClient />);
    await screen.findByText("Partner Finder");
    expect(screen.getByText(/used this month/).textContent).toContain("10/300 used this month");
    expect(screen.getByText(/Up to/).textContent).toContain("Up to 4 Google requests"); // 20 results, 1 type

    fireEvent.click(screen.getByText("Wedding planners & venues"));
    fireEvent.change(screen.getByLabelText("How many businesses"), { target: { value: "30" } });
    expect(screen.getByText(/Up to/).textContent).toContain("Up to 6 Google requests"); // ceil(3.75) + 2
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

  it("a repeated search shows reused results, and Search again asks Google", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText("⚡ Find partners"));
    await screen.findByText("Studio glow");
    expect(screen.queryByText(/Reused results/)).toBeNull();

    fireEvent.click(screen.getByText("⚡ Find partners"));
    await screen.findByText(/Reused results from .* no Google requests used/);

    fireEvent.click(screen.getByText("Search again for newest results"));
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/search")).at(-1)?.body.fresh).toBe(true));
    await waitFor(() => expect(screen.queryByText(/Reused results/)).toBeNull());
  });

  it("the first draft is reused; Draft again asks for a new one", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText("⚡ Find partners"));
    await screen.findByText("Studio glow");
    fireEvent.click(screen.getAllByText("Write a first message →").at(0)!);
    fireEvent.click(screen.getByText("✍️ Draft WhatsApp message"));
    await screen.findByDisplayValue("First draft");
    expect(calls.filter((c) => c.url.endsWith("/opener")).at(-1)?.body.fresh).toBe(false);
    fireEvent.click(screen.getByText("↻ Draft WhatsApp again"));
    await screen.findByDisplayValue("Second draft");
    expect(calls.filter((c) => c.url.endsWith("/opener")).at(-1)?.body.fresh).toBe(true);
  });

  it("warns at 80% of the monthly cap", async () => {
    usage = { used: 250, limit: 300 };
    render(<PartnerFinderClient />);
    await screen.findByText(/250 of this month's 300 Google requests are used/);
  });

  it("switching branch resets the areas to that branch", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText(/Kochi/));
    expect(screen.getByText("Vyttila").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Anna Nagar")).toBeNull();
  });

  it("Setup adds a partner type and Find partners reloads", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText("⚙ Setup"));
    await screen.findByText("+ Add partner type");

    // Types without saved partners can be deleted, built-in or not.
    const deletes = screen.getAllByText("Delete") as HTMLButtonElement[];
    expect(deletes.every((b) => !b.disabled)).toBe(true);

    fireEvent.click(screen.getByText("+ Add partner type"));
    expect(screen.getByText("Every partner type needs a name.")).toBeTruthy();
    expect((screen.getByText("Save set-up") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText("e.g. Dental clinics"), { target: { value: "Dental clinics" } });
    fireEvent.change(screen.getByPlaceholderText(/dental clinic\s+dentist/), { target: { value: "dental clinic\ndentist" } });
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    const configLoads = calls.filter((c) => c.url === "/api/admin/partner-finder").length;
    fireEvent.click(screen.getByText("Save set-up"));

    await screen.findByText(/Saved\. Find partners now uses the new set-up/);
    const putCall = calls.find((c) => c.url.endsWith("/settings") && c.body)!;
    expect(putCall.body.categories.at(-1)).toMatchObject({ key: "dental-clinics", label: "Dental clinics", queries: ["dental clinic", "dentist"], enabled: true });
    expect(putCall.body.branches).toHaveLength(PARTNER_BRANCHES.length);
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/admin/partner-finder").length).toBe(configLoads + 1));
  });

  it("turning a branch off is sent as enabled: false", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText("⚙ Setup"));
    fireEvent.click(await screen.findByText("Branches & areas"));
    // A branch with saved partners can't be deleted.
    const chennaiRow = screen.getByText(/Chennai, Tamil Nadu/).closest("li")!;
    expect((chennaiRow.querySelector("button[title^='3 saved']") as HTMLButtonElement).disabled).toBe(true);
    const kochiRow = screen.getByText(/Kochi, Kerala/).closest("li")!;
    fireEvent.click(kochiRow.querySelector("input[type=checkbox]")!);
    fireEvent.click(screen.getByText("Save set-up"));
    await screen.findByText(/Saved\./);
    const putCall = calls.find((c) => c.url.endsWith("/settings") && c.body)!;
    expect(putCall.body.branches.find((b: any) => b.slug === "kochi").enabled).toBe(false);
  });

  it("Setup edits pipeline stages and search options", async () => {
    render(<PartnerFinderClient />);
    fireEvent.click(await screen.findByText("⚙ Setup"));
    fireEvent.click(await screen.findByText("Pipeline stages"));

    // "Found" has saved partners: can't delete. "Meeting" can go.
    const found = screen.getByDisplayValue("Found").closest("li")!;
    expect((found.querySelector("button[title^='2 saved']") as HTMLButtonElement).disabled).toBe(true);
    const meeting = screen.getByDisplayValue("Meeting").closest("li")!;
    fireEvent.click(meeting.querySelector("button[title='Delete']")!);
    fireEvent.click(screen.getByText("+ Add stage"));
    fireEvent.change(screen.getAllByPlaceholderText(/Stage name/).at(-1)!, { target: { value: "Follow-up call" } });

    fireEvent.click(screen.getByText("Search options"));
    fireEvent.change(screen.getByLabelText("Result counts"), { target: { value: "10, 25, 25, 40" } });
    fireEvent.change(screen.getByLabelText("Monthly Google request cap"), { target: { value: "500" } });
    fireEvent.click(screen.getByText("Save set-up"));
    await screen.findByText(/Saved\./);

    const putCall = calls.find((c) => c.url.endsWith("/settings") && c.body)!;
    expect(putCall.body.statuses.map((x: any) => x.key)).toEqual(["found", "contacted", "partner", "not_interested", "follow-up-call"]);
    expect(putCall.body.countOptions).toEqual([10, 25, 25, 40]);
    expect(putCall.body.monthlyLimit).toBe(500);
  });

  it("the page shows the stages and counts from Setup", async () => {
    statuses = [{ key: "found", label: "New lead", color: "blue" }, { key: "signed", label: "Signed up", color: "emerald" }];
    countOptions = [10, 40];
    render(<PartnerFinderClient />);
    await screen.findByText("Partner Finder");
    const select = screen.getByLabelText("How many businesses") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(["10", "40"]);
    expect(select.value).toBe("10"); // 20 isn't offered
    fireEvent.click(screen.getByText(/Saved partners/));
    await screen.findByText("Signed up");
    expect(screen.queryByText("Meeting")).toBeNull();
  });
});
