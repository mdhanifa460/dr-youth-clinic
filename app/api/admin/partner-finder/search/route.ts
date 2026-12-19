import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { checkRateLimit, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { PartnerProspect } from "@/app/models/PartnerProspect";
import { PartnerSearchLog } from "@/app/models/PartnerSearchLog";
import { findBranch, findCategory, LEAD_COUNT_OPTIONS, type PartnerCategory } from "@/app/lib/partnerFinder/catalog";
import { findPartners, planQueries, PlacesApiError } from "@/app/lib/partnerFinder/places";
import { branchesFor, monthlyRequestLimit, placesApiKey, requestsUsedThisMonth } from "@/app/lib/partnerFinder/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Finds local businesses near a branch through Google Places (official
// API). Results are returned to the page, not stored: a business is only
// saved when staff choose "Save" (see ../prospects).
export async function POST(req: NextRequest) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(`partner-search:${user.email}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  const apiKey = placesApiKey();
  if (!apiKey) {
    return NextResponse.json({ success: false, message: "GOOGLE_PLACES_API_KEY is not set on the server." }, { status: 503 });
  }

  const body = await req.json().catch(() => ({}));
  const branch = typeof body.branch === "string" ? findBranch(body.branch) : undefined;
  if (!branch || !branchesFor(user).some((b) => b.slug === branch.slug)) {
    return NextResponse.json({ success: false, message: "Choose a branch you have access to." }, { status: 400 });
  }
  const categories = (Array.isArray(body.categories) ? body.categories : [])
    .map((k: unknown) => (typeof k === "string" ? findCategory(k) : undefined))
    .filter(Boolean) as PartnerCategory[];
  if (categories.length === 0) {
    return NextResponse.json({ success: false, message: "Choose at least one partner type." }, { status: 400 });
  }
  const areas = (Array.isArray(body.areas) ? body.areas : []).filter(
    (a: unknown): a is string => typeof a === "string" && branch.areas.includes(a)
  );
  const target = LEAD_COUNT_OPTIONS.includes(Number(body.count) as any) ? Number(body.count) : 20;

  // Billable requests: allow ~2.5 pages per 20 wanted, capped at 15 per search.
  const used = await requestsUsedThisMonth();
  const limit = monthlyRequestLimit();
  const remaining = limit - used;
  if (remaining <= 0) {
    return NextResponse.json(
      { success: false, message: `This month's limit of ${limit} Google requests is used up. Raise PARTNER_FINDER_MONTHLY_REQUESTS to search more.` },
      { status: 429 }
    );
  }
  const maxRequests = Math.min(15, remaining, Math.ceil((target / 20) * 2.5) + categories.length);

  const queries = planQueries(branch, categories, areas);
  let result;
  try {
    result = await findPartners({ branch, queries, target, maxRequests, apiKey });
  } catch (e) {
    const status = e instanceof PlacesApiError ? 502 : 500;
    return NextResponse.json({ success: false, message: (e as Error).message || "Search failed" }, { status });
  }

  await (PartnerSearchLog as any).create({
    adminEmail: user.email,
    branch: branch.slug,
    categories: categories.map((c) => c.key),
    areas,
    target,
    found: result.partners.length,
    requests: result.requests,
  });

  const saved = await (PartnerProspect as any)
    .find({ placeId: { $in: result.partners.map((p) => p.placeId) } })
    .select("placeId status")
    .lean();
  const savedStatus = new Map<string, { id: string; status: string }>(
    saved.map((s: any) => [s.placeId, { id: String(s._id), status: s.status }])
  );

  return NextResponse.json({
    success: true,
    partners: result.partners.map((p) => ({ ...p, saved: savedStatus.get(p.placeId) ?? null })),
    requests: result.requests,
    skippedClosed: result.skippedClosed,
    usage: { used: used + result.requests, limit },
  });
}
