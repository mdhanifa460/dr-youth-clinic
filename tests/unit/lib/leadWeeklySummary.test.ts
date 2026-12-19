import { describe, it, expect } from "vitest";
import { istWeekRange, istDay, summarizeWeek, sourceLabel, branchLabel } from "@/app/lib/leadWeeklySummary";

describe("istWeekRange", () => {
  it("defaults to the IST week containing now (Monday start)", () => {
    // Sat 19 Dec 2026, 17:00 IST
    const r = istWeekRange(null, new Date("2026-12-19T11:30:00Z"));
    expect(r.weekStart).toBe("2026-12-14");
    expect(r.start.toISOString()).toBe("2026-12-13T18:30:00.000Z"); // Mon 00:00 IST
    expect(r.end.toISOString()).toBe("2026-12-20T18:30:00.000Z");
    expect(r.prevStart.toISOString()).toBe("2026-12-06T18:30:00.000Z");
    expect(r.isCurrent).toBe(true);
  });

  it("uses the IST date, not UTC, near midnight", () => {
    // Sun 20 Dec 2026 23:00 UTC = Mon 21 Dec 04:30 IST → next week
    expect(istWeekRange(undefined, new Date("2026-12-20T23:00:00Z")).weekStart).toBe("2026-12-21");
  });

  it("snaps any day to its Monday and flags past weeks", () => {
    const r = istWeekRange("2026-12-10", new Date("2026-12-19T11:30:00Z")); // a Thursday
    expect(r.weekStart).toBe("2026-12-07");
    expect(r.isCurrent).toBe(false);
  });

  it("treats a Sunday as the end of its week", () => {
    expect(istWeekRange("2026-12-20").weekStart).toBe("2026-12-14");
  });

  it("falls back to the current week on junk input", () => {
    const now = new Date("2026-12-19T11:30:00Z");
    expect(istWeekRange("not-a-date", now).weekStart).toBe("2026-12-14");
    expect(istWeekRange("2026-13-45", now).weekStart).toBe("2026-12-14");
  });
});

describe("summarizeWeek", () => {
  const range = istWeekRange("2026-12-14");

  it("counts per IST day, status, temperature and partial forms", () => {
    const s = summarizeWeek(
      [
        // Mon 00:10 IST is still Sunday in UTC — must land on Monday
        { createdAt: "2026-12-13T18:40:00Z", status: "new", source: "google", location: "Chennai", leadTemperature: "hot" },
        { createdAt: "2026-12-15T06:00:00Z", status: "confirmed", source: "ig", location: "chennai" },
        { createdAt: "2026-12-15T07:00:00Z", status: "completed", source: "google", location: "Kochi Clinic", leadTemperature: "very_hot" },
        { createdAt: "2026-12-20T10:00:00Z", source: "", location: "", isPartial: true },
      ],
      2,
      range
    );
    expect(s.total).toBe(4);
    expect(s.changePct).toBe(100);
    expect(s.byDay.map((d) => d.count)).toEqual([1, 2, 0, 0, 0, 0, 1]);
    expect(s.byDay[0].key).toBe("2026-12-14");
    expect(s.byDay[6].key).toBe("2026-12-20");
    expect(s.notContacted).toBe(2); // explicit "new" + missing status
    expect(s.confirmed).toBe(2);
    expect(s.hot).toBe(2);
    expect(s.partial).toBe(1);
    expect(s.byBranch).toEqual([
      { key: "Chennai", count: 2 },
      { key: "Kochi", count: 1 },
      { key: "Unknown", count: 1 },
    ]);
    expect(s.bySource[0]).toEqual({ key: "Google", count: 2 });
  });

  it("has no % change when last week was empty", () => {
    expect(summarizeWeek([], 0, range).changePct).toBeNull();
    expect(summarizeWeek([], 4, range).changePct).toBe(-100);
  });
});

describe("labels", () => {
  it("names common sources and title-cases the rest", () => {
    expect(sourceLabel("ig")).toBe("Instagram");
    expect(sourceLabel("plan-my-journey")).toBe("Plan My Journey");
    expect(sourceLabel("new_partner")).toBe("New Partner");
    expect(sourceLabel(undefined)).toBe("Unknown");
  });

  it("merges branch spellings", () => {
    expect(branchLabel("coimbatore")).toBe("Coimbatore");
    expect(branchLabel("  ")).toBe("Unknown");
  });
});
