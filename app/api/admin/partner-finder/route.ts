import { NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { canAccess } from "@/app/lib/permissions";
import { PartnerProspect } from "@/app/models/PartnerProspect";
import { LEAD_COUNT_OPTIONS } from "@/app/lib/partnerFinder/catalog";
import { enabledOnly } from "@/app/lib/partnerFinder/settings";
import { branchesFor, loadCatalog, monthlyRequestLimit, placesApiKey, requestsUsedThisMonth } from "@/app/lib/partnerFinder/server";

export const dynamic = "force-dynamic";

// Partner Finder set-up for the admin page: which branches this user may
// search, the partner types, and this month's Google request usage.
export async function GET() {
  const denied = await requirePermission("leads", "view");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const catalog = await loadCatalog();
  // Turned-off branches still list their saved partners.
  const allBranches = branchesFor(user, catalog.branches);
  const [used, counts] = await Promise.all([
    requestsUsedThisMonth(),
    (PartnerProspect as any).aggregate([
      { $match: { branch: { $in: allBranches.map((b) => b.slug) } } },
      { $group: { _id: "$status", n: { $sum: 1 } } },
    ]),
  ]);

  return NextResponse.json({
    success: true,
    configured: Boolean(placesApiKey()),
    canEdit: canAccess(user.role, "leads", "full", user.permissionOverrides),
    usage: { used, limit: monthlyRequestLimit() },
    branches: enabledOnly(allBranches),
    categories: enabledOnly(catalog.categories),
    allBranches,
    allCategories: catalog.categories,
    countOptions: LEAD_COUNT_OPTIONS,
    pipeline: Object.fromEntries(counts.map((c: any) => [c._id, c.n])),
  });
}
