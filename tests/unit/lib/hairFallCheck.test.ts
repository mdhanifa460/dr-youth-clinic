import { describe, it, expect } from "vitest";
import {
  HAIR_FALL_CAUSES, HAIR_FALL_CHECK_ASKS, HAIR_FALL_CHECK_GIVES, HAIR_FALL_CITIES, HAIR_FALL_SEE_A_DOCTOR,
  hairFallCampaign, hairFallCheckPath, hairFallFaqs, hairFallQuizHref, isHairFallCity,
} from "@/app/lib/hairFallCheck";
import { hasUnsupportedClaim } from "@/app/lib/patientClaims";
import { staticRoutes } from "@/app/lib/siteUrlInventory";

describe("Hair fall check pages", () => {
  it("links each city's page into the Hair assessment, tagged for Leads", () => {
    const url = new URL(hairFallQuizHref("chennai"), "https://x.test");
    expect(url.pathname).toBe("/skin-quiz");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      type: "hair", campaign: "hair-fall-check-chennai", channel: "hair-fall-check", clinic: "chennai",
    });
    const hub = new URL(hairFallQuizHref(), "https://x.test");
    expect(hub.searchParams.get("campaign")).toBe("hair-fall-check");
    expect(hub.searchParams.has("clinic")).toBe(false);
    expect(new URL(hairFallQuizHref("nowhere"), "https://x.test").searchParams.has("clinic")).toBe(false);
  });

  it("has a page per branch, all in the sitemap", () => {
    expect(HAIR_FALL_CITIES.sort()).toEqual(["bangalore", "chennai", "coimbatore", "kochi"]);
    expect(isHairFallCity("kochi")).toBe(true);
    expect(isHairFallCity("toString")).toBe(false);
    expect(hairFallCampaign("kochi")).toBe("hair-fall-check-kochi");
    const paths = staticRoutes().map((r) => r.path);
    expect(paths).toContain("/hair-fall-check");
    for (const c of HAIR_FALL_CITIES) expect(paths).toContain(hairFallCheckPath(c));
  });

  it("only says the check is free when it is", () => {
    expect(hairFallFaqs("Kochi", true)[0].answer).toMatch(/free/);
    expect(hairFallFaqs("Kochi", false)[0].answer).not.toMatch(/free/);
    expect(hairFallFaqs("Kochi").some((f) => f.answer.includes("our Kochi clinic"))).toBe(true);
  });

  it("copy passes the clinic's claim rules", () => {
    const text = [
      ...HAIR_FALL_CHECK_ASKS.flatMap((a) => [a.title, a.text]),
      ...HAIR_FALL_CHECK_GIVES,
      ...HAIR_FALL_CAUSES.flatMap((c) => [c.title, c.text]),
      ...HAIR_FALL_SEE_A_DOCTOR,
      ...hairFallFaqs("Chennai").flatMap((f) => [f.question, f.answer]),
    ];
    for (const t of text) {
      expect(hasUnsupportedClaim(t), t).toBe(false);
      expect(t, t).not.toMatch(/dermatolog|cure|guarantee/i);
    }
  });
});
