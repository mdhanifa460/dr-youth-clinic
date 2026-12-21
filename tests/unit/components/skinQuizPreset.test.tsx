import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import SkinQuizPage from "@/app/(public)/skin-quiz/page";
import { DEFAULT_ASSESSMENT_TYPES } from "@/app/lib/assessmentTypeDefaults";

// Concern pages (/[city]/hair-fall-check) open /skin-quiz?type=hair&clinic=..&campaign=..
// and expect the patient to land on the details step, clinic pre-filled, with
// the lead tagged — not on the intro or the Hair/Skin/Body choice.
describe("skin quiz opened from a concern page", () => {
  const calls: { url: string; body?: any }[] = [];
  let hairEnabled = true;
  beforeEach(() => {
    calls.length = 0;
    hairEnabled = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });
      const json = (o: unknown) => ({ json: async () => o });
      if (url === "/api/assessment-config") {
        const types = DEFAULT_ASSESSMENT_TYPES.filter((t) => hairEnabled || t.key !== "hair");
        return json({ success: true, data: types.map(({ key, label, icon, colorFrom, colorTo }) => ({ key, label, icon, colorFrom, colorTo })) });
      }
      if (url.startsWith("/api/assessment-config?type=")) {
        const key = new URL(url, "https://x.test").searchParams.get("type");
        return json({ success: true, data: DEFAULT_ASSESSMENT_TYPES.find((t) => t.key === key) });
      }
      if (url === "/api/leads") return json({ success: true, leadId: "lead1" });
      return json({ success: true });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

  it("skips to the details step and tags the lead", async () => {
    window.history.replaceState(null, "", "/skin-quiz?type=hair&clinic=kochi&campaign=hair-fall-check-kochi&channel=hair-fall-check");
    render(<SkinQuizPage />);
    await screen.findByText(/Let's get your consultation ready/, {}, { timeout: 3000 });
    expect(screen.queryByText("Start Analysis")).toBeNull();
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("kochi");
    expect(calls.some((c) => c.url === "/api/assessment-config?type=hair")).toBe(true);

    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Asha" } });
    fireEvent.change(screen.getByPlaceholderText("10-digit mobile number"), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByText("Continue →"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/leads")).toBe(true));
    expect(calls.find((c) => c.url === "/api/leads")!.body).toMatchObject({
      preferredClinic: "kochi", clinicLocation: "kochi", campaign: "hair-fall-check-kochi", channel: "hair-fall-check", source: "skin-quiz",
    });
  });

  it("falls back to the normal intro when the type isn't offered", async () => {
    hairEnabled = false;
    window.history.replaceState(null, "", "/skin-quiz?type=hair");
    render(<SkinQuizPage />);
    await screen.findByText("Start Analysis");
    expect(calls.some((c) => c.url.startsWith("/api/assessment-config?type="))).toBe(false);
  });
});
