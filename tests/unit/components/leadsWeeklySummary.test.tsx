import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import WeeklySummary from "@/app/admin/leads/WeeklySummary";
import { summarizeWeek, istWeekRange } from "@/app/lib/leadWeeklySummary";

function response(weekStart: string, isCurrent: boolean, total: number) {
  const range = istWeekRange(weekStart);
  const bookings = Array.from({ length: total }, (_, i) => ({
    createdAt: new Date(range.start.getTime() + i * 3_600_000).toISOString(),
    status: i === 0 ? "new" : "confirmed",
    source: "google",
    location: "Chennai",
  }));
  return {
    success: true,
    week: { start: weekStart, isCurrent },
    summary: summarizeWeek(bookings, 4, range),
    hotOpen: 1,
    assessments: { total: 2, pendingReview: 2 },
    waiting: [{
      _id: "b1", name: "Test Patient", phone: "98XXXXXX10", service: "Hair", branch: "Coimbatore",
      source: "Google", temperature: "hot", partial: false, createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    }],
  };
}

describe("Admin leads WeeklySummary", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockImplementation(async (url: string) => ({
      json: async () =>
        url.includes("week=2026-12-07") ? response("2026-12-07", false, 2) : response("2026-12-14", true, 6),
    }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the week's numbers and who is waiting", async () => {
    render(<WeeklySummary onShowLeads={() => {}} />);
    await screen.findByText("Leads this week");
    expect(screen.getByText(/this week so far/)).toBeTruthy();
    expect(screen.getByText("▲ 50% vs last week (4)")).toBeTruthy();
    expect(screen.getByText("Test Patient")).toBeTruthy();
    expect(screen.getByText("3d")).toBeTruthy();
    expect(screen.getByText("2 awaiting doctor review")).toBeTruthy();
    expect((screen.getByText("Next week →") as HTMLButtonElement).disabled).toBe(true);
  });

  it("tiles filter the table to that week", async () => {
    const onShow = vi.fn();
    render(<WeeklySummary onShowLeads={onShow} />);
    fireEvent.click(await screen.findByText("Not contacted yet"));
    expect(onShow).toHaveBeenCalledWith({ dateFrom: "2026-12-14", dateTo: "2026-12-20", status: "new" });
  });

  it("navigates to the previous week", async () => {
    render(<WeeklySummary onShowLeads={() => {}} />);
    fireEvent.click(await screen.findByText("← Previous week"));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/leads/summary?week=2026-12-07"));
    await screen.findByText("▼ 50% vs last week (4)");
    expect((screen.getByText("Next week →") as HTMLButtonElement).disabled).toBe(false);
  });
});
