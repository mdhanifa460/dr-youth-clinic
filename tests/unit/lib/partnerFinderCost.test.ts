import { describe, it, expect } from "vitest";
import { maxRequestsFor, searchCacheKey, usageLevel, MAX_REQUESTS_PER_SEARCH } from "@/app/lib/partnerFinder/cost";

describe("maxRequestsFor", () => {
  it("scales with the result count and partner types", () => {
    expect(maxRequestsFor(15, 1)).toBe(3);   // ceil(1.875) + 1
    expect(maxRequestsFor(20, 2)).toBe(5);   // ceil(2.5) + 2
    expect(maxRequestsFor(60, 7)).toBe(MAX_REQUESTS_PER_SEARCH);
  });
  it("never exceeds what is left this month", () => {
    expect(maxRequestsFor(60, 3, 4)).toBe(4);
    expect(maxRequestsFor(60, 3, 0)).toBe(0);
    expect(maxRequestsFor(60, 3, -5)).toBe(0);
  });
});

describe("searchCacheKey", () => {
  it("ignores the order things were picked in and duplicates", () => {
    expect(searchCacheKey("chennai", ["Kilpauk", "Anna Nagar"], ["gym", "bridal"]))
      .toBe(searchCacheKey("chennai", ["Anna Nagar", "Kilpauk", "Kilpauk"], ["bridal", "gym"]));
  });
  it("differs by branch, area and partner type", () => {
    const base = searchCacheKey("chennai", ["Anna Nagar"], ["bridal"]);
    expect(searchCacheKey("kochi", ["Anna Nagar"], ["bridal"])).not.toBe(base);
    expect(searchCacheKey("chennai", ["Kilpauk"], ["bridal"])).not.toBe(base);
    expect(searchCacheKey("chennai", ["Anna Nagar"], ["gym"])).not.toBe(base);
    expect(searchCacheKey("chennai", [], ["bridal"])).not.toBe(base);
  });
});

describe("usageLevel", () => {
  it("warns at 80% and blocks at the cap", () => {
    expect(usageLevel(0, 300)).toBe("ok");
    expect(usageLevel(239, 300)).toBe("ok");
    expect(usageLevel(240, 300)).toBe("warn");
    expect(usageLevel(300, 300)).toBe("blocked");
    expect(usageLevel(310, 300)).toBe("blocked");
  });
});
