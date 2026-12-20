import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { PartnerProspect } from "@/app/models/PartnerProspect";
import { PartnerFinderSettings } from "@/app/models/PartnerFinderSettings";
import { defaultMonthlyRequestLimit, loadCatalog } from "@/app/lib/partnerFinder/server";
import { removedEntries, sanitizeCatalog } from "@/app/lib/partnerFinder/settings";

export const dynamic = "force-dynamic";

// Partner Finder → Setup. Editing branches, areas, partner types, pipeline
// stages and search options changes what every branch's staff can do, so it
// needs full Leads access.

async function savedCounts() {
  const [byBranch, byCategory, byStatus] = await Promise.all([
    (PartnerProspect as any).aggregate([{ $group: { _id: "$branch", n: { $sum: 1 } } }]),
    (PartnerProspect as any).aggregate([{ $group: { _id: "$categoryKey", n: { $sum: 1 } } }]),
    (PartnerProspect as any).aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const toMap = (rows: { _id: string; n: number }[] = []) =>
    Object.fromEntries(rows.filter((r) => r._id).map((r) => [r._id, r.n])) as Record<string, number>;
  return { branches: toMap(byBranch), categories: toMap(byCategory), statuses: toMap(byStatus) };
}

export async function GET() {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const [catalog, saved] = await Promise.all([loadCatalog(), savedCounts()]);
  return NextResponse.json({ success: true, ...catalog, saved, defaultMonthlyLimit: defaultMonthlyRequestLimit() });
}

export async function PUT(req: NextRequest) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const checked = sanitizeCatalog(await req.json().catch(() => null));
  if (!checked.ok) return NextResponse.json({ success: false, message: checked.error }, { status: 400 });

  // A branch or type with saved partners can be turned off, not deleted,
  // so those partners keep their label and stay in the pipeline.
  const [current, saved] = await Promise.all([loadCatalog(), savedCounts()]);
  const removed = removedEntries(current, checked.value);
  const blockedBranch = removed.branches.find((s) => saved.branches[s]);
  if (blockedBranch) {
    const name = current.branches.find((b) => b.slug === blockedBranch)?.city ?? blockedBranch;
    return NextResponse.json({ success: false, message: `${name} has ${saved.branches[blockedBranch]} saved partners. Turn it off instead of deleting it.` }, { status: 409 });
  }
  const blockedCategory = removed.categories.find((k) => saved.categories[k]);
  if (blockedCategory) {
    const name = current.categories.find((c) => c.key === blockedCategory)?.label ?? blockedCategory;
    return NextResponse.json({ success: false, message: `“${name}” has ${saved.categories[blockedCategory]} saved partners. Turn it off instead of deleting it.` }, { status: 409 });
  }
  const blockedStatus = removed.statuses.find((k) => saved.statuses[k]);
  if (blockedStatus) {
    const name = current.statuses.find((s) => s.key === blockedStatus)?.label ?? blockedStatus;
    return NextResponse.json({ success: false, message: `The “${name}” stage has ${saved.statuses[blockedStatus]} saved partners. Move them to another stage, or turn it off instead of deleting it.` }, { status: 409 });
  }

  await (PartnerFinderSettings as any).findOneAndUpdate(
    { key: "default" },
    { key: "default", ...checked.value, updatedBy: user.email },
    { upsert: true }
  );
  return NextResponse.json({ success: true, ...(await loadCatalog()), saved, defaultMonthlyLimit: defaultMonthlyRequestLimit() });
}
