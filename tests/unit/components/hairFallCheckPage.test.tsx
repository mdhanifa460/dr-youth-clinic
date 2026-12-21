import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import HairFallCheckPage from "@/app/components/hairFallCheck/HairFallCheckPage";

describe("Hair fall check page", () => {
  it("city page: heading, clinic and a tagged link into the check", () => {
    render(<HairFallCheckPage city="chennai" address="12 Test Road, Anna Nagar" checkFree />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hair Fall Check in Chennai");
    expect(screen.getByText("12 Test Road, Anna Nagar")).toBeTruthy();
    const ctas = screen.getAllByRole("link", { name: /check/i }).map((a) => a.getAttribute("href"));
    expect(ctas.length).toBeGreaterThan(1);
    for (const href of ctas.filter((h) => h?.startsWith("/skin-quiz"))) {
      expect(href).toContain("type=hair");
      expect(href).toContain("campaign=hair-fall-check-chennai");
      expect(href).toContain("clinic=chennai");
    }
    expect(screen.getByText(/Free · About 1 minute/)).toBeTruthy();
  });

  it("hub page lists every branch and doesn't say free when the check isn't", () => {
    render(<HairFallCheckPage checkFree={false} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hair Fall Check");
    for (const c of ["chennai", "bangalore", "coimbatore", "kochi"]) {
      expect(screen.getAllByRole("link").some((a) => a.getAttribute("href") === `/${c}/hair-fall-check`)).toBe(true);
    }
    expect(screen.queryByText(/Free ·/)).toBeNull();
  });
});
