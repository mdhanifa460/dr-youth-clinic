import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import Booking from "@/app/models/Booking";
import { Lead } from "@/app/models/Lead";
import { getSettings } from "@/app/models/Settings";
import { maskPhone } from "@/app/lib/phoneMask";
import { canAccess } from "@/app/lib/permissions";
import { branchCondition, assessmentLeadBranchQuery } from "@/app/lib/branchAccess";
import { istWeekRange, summarizeWeek, sourceLabel, branchLabel } from "@/app/lib/leadWeeklySummary";

export const dynamic = "force-dynamic";

// Weekly summary panel on Admin → Leads: how many leads came in this week
// (vs last week), from where, for which branch, and who still needs a call.
// Same permission, branch limits and phone masking as GET /api/admin/leads.
export async function GET(req: NextRequest) {
  const denied = await requirePermission("leads", "view");
  if (denied) return denied;

  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const range = istWeekRange(new URL(req.url).searchParams.get("week"));

  const branch = branchCondition(user);
  const scope: Record<string, unknown> = branch ? { location: branch } : {};

  // "Waiting for a call" looks back 14 days from the end of the chosen week,
  // not just inside it — a Sunday-night lead is still waiting on Monday.
  const followUpFrom = new Date(range.end.getTime() - 14 * 24 * 60 * 60 * 1000);

  const canSeeAssessments = canAccess(user.role, "assessment-records", "view", user.permissionOverrides);
  const assessmentScope = assessmentLeadBranchQuery(user) ?? {};
  const weekWindow = { $gte: range.start, $lt: range.end };

  const [weekBookings, previousTotal, waiting, hotOpen, assessments, assessmentsPending, settings] = await Promise.all([
    (Booking as any)
      .find({ ...scope, createdAt: weekWindow })
      .select("createdAt status source location leadTemperature isPartial")
      .lean(),
    (Booking as any).countDocuments({ ...scope, createdAt: { $gte: range.prevStart, $lt: range.start } }),
    (Booking as any)
      .find({ ...scope, status: "new", createdAt: { $gte: followUpFrom, $lt: range.end } })
      .select("name phone service location source leadTemperature isPartial createdAt")
      .sort({ createdAt: 1 })
      .limit(15)
      .lean(),
    (Booking as any).countDocuments({
      ...scope,
      createdAt: weekWindow,
      leadTemperature: { $in: ["hot", "very_hot"] },
      status: { $in: ["new", "contacted", "follow_up"] },
    }),
    canSeeAssessments ? (Lead as any).countDocuments({ ...assessmentScope, createdAt: weekWindow }) : Promise.resolve(null),
    canSeeAssessments
      ? (Lead as any).countDocuments({ ...assessmentScope, createdAt: weekWindow, "aiSummary.status": { $ne: "approved" } })
      : Promise.resolve(null),
    getSettings(),
  ]);

  const allowedPhoneRoles: string[] = settings.contactPrivacy?.showPatientPhoneRoles ?? ["super_admin", "clinic_owner", "receptionist", "customer_support"];
  const phoneMaskEnabled = settings.contactPrivacy?.phoneMaskEnabled ?? true;

  return NextResponse.json({
    success: true,
    week: { start: range.weekStart, isCurrent: range.isCurrent },
    summary: summarizeWeek(weekBookings, previousTotal, range),
    hotOpen,
    assessments: canSeeAssessments ? { total: assessments, pendingReview: assessmentsPending } : null,
    waiting: waiting.map((b: any) => ({
      _id: String(b._id),
      name: b.name || "",
      phone: maskPhone(b.phone || "", user.role, allowedPhoneRoles, phoneMaskEnabled),
      service: b.service || "",
      branch: branchLabel(b.location),
      source: sourceLabel(b.source),
      temperature: b.leadTemperature || "",
      partial: Boolean(b.isPartial),
      createdAt: b.createdAt,
    })),
  });
}
