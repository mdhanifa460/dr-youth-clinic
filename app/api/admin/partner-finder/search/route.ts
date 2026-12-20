import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { checkRateLimit, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { PartnerProspect } from "@/app/models/PartnerProspect";
import { PartnerSearchLog } from "@/app/models/PartnerSearchLog";
import { PartnerSearchCache } from "@/app/models/PartnerSearchCache";
import { findBranch, findCategory, type PartnerCategory } from "@/app/lib/partnerFinder/catalog";
import { findPartners, planQueries, PlacesApiError, type FoundPartner } from "@/app/lib/partnerFinder/places";
import { maxRequestsFor, searchCacheKey } from "@/app/lib/partnerFinder/cost";
import { branchesFor, loadCatalog, monthlyRequestLimit, placesApiKey, requestsUsedThisMonth } from "@/app/lib/partnerFinder/server";
import { branchSignature, categorySignature, enabledOnly } from "@/app/lib/partnerFinder/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Finds local businesses near a branch through Google Places (official
// API). A repeat of the same search within 7 days is answered from
// PartnerSearchCache at no Google cost unless `fresh: true` is sent. A
// business only joins the pipeline when staff choose "Save" (../prospects).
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
  const catalog = await loadCatalog();
  const branch = typeof body.branch === "string" ? findBranch(body.branch, enabledOnly(branchesFor(user, catalog.branches))) : undefined;
  if (!branch) {
    return NextResponse.json({ success: false, message: "Choose a branch you have access to." }, { status: 400 });
  }
  const categories = (Array.isArray(body.categories) ? body.categories : [])
    .map((k: unknown) => (typeof k === "string" ? findCategory(k, enabledOnly(catalog.categories)) : undefined))
    .filter(Boolean) as PartnerCategory[];
  if (categories.length === 0) {
    return NextResponse.json({ success: false, message: "Choose at least one partner type." }, { status: 400 });
  }
  const areas = (Array.isArray(body.areas) ? body.areas : []).filter(
    (a: unknown): a is string => typeof a === "string" && branch.areas.includes(a)
  );
  const target = catalog.countOptions.includes(Number(body.count))
    ? Number(body.count)
    : catalog.countOptions.includes(20) ? 20 : catalog.countOptions[0];
  const categoryKeys = categories.map((c) => c.key);
  // Signatures, not bare IDs: editing a branch's location or a type's
  // search phrases in Setup must not reuse results from the old settings.
  const cacheKey = searchCacheKey(branchSignature(branch), areas, categories.map(categorySignature));
  const used = await requestsUsedThisMonth();
  const limit = monthlyRequestLimit(catalog);

  // 1. Same search in the last 7 days → reuse it: no Google requests.
  //    A cached search for at least as many businesses covers a smaller ask.
  if (body.fresh !== true) {
    const hit = await (PartnerSearchCache as any).findOne({ key: cacheKey, target: { $gte: target } }).lean();
    if (hit) {
      return NextResponse.json({
        success: true,
        ...(await withSavedStatus(hit.partners.slice(0, target))),
        requests: 0,
        skippedClosed: hit.skippedClosed,
        cachedAt: hit.createdAt,
        usage: { used, limit },
      });
    }
  }

  // 2. Fresh search, within this month's cap.
  const remaining = limit - used;
  if (remaining <= 0) {
    return NextResponse.json(
      { success: false, message: `This month's limit of ${limit} Google requests is used up. Raise the cap in Partner Finder → Setup → Search options to search more.` },
      { status: 429 }
    );
  }
  const maxRequests = maxRequestsFor(target, categories.length, remaining);

  const queries = planQueries(branch, categories, areas);
  let result;
  try {
    result = await findPartners({ branch, queries, target, maxRequests, apiKey });
  } catch (e) {
    const status = e instanceof PlacesApiError ? 502 : 500;
    return NextResponse.json({ success: false, message: (e as Error).message || "Search failed" }, { status });
  }

  await Promise.all([
    (PartnerSearchLog as any).create({
      adminEmail: user.email,
      branch: branch.slug,
      categories: categoryKeys,
      areas,
      target,
      found: result.partners.length,
      requests: result.requests,
    }),
    // Replace any older entry for this search; createdAt restarts the 7 days.
    (PartnerSearchCache as any).findOneAndUpdate(
      { key: cacheKey },
      { key: cacheKey, branch: branch.slug, target, requests: result.requests, skippedClosed: result.skippedClosed, partners: result.partners, createdAt: new Date() },
      { upsert: true }
    ),
  ]);

  return NextResponse.json({
    success: true,
    ...(await withSavedStatus(result.partners)),
    requests: result.requests,
    skippedClosed: result.skippedClosed,
    cachedAt: null,
    usage: { used: used + result.requests, limit },
  });
}

// Marks businesses already in the pipeline — read live, never from the cache.
async function withSavedStatus(partners: FoundPartner[]) {
  const saved = await (PartnerProspect as any)
    .find({ placeId: { $in: partners.map((p) => p.placeId) } })
    .select("placeId status")
    .lean();
  const byId = new Map<string, { id: string; status: string }>(
    saved.map((s: any) => [s.placeId, { id: String(s._id), status: s.status }])
  );
  return { partners: partners.map((p) => ({ ...p, saved: byId.get(p.placeId) ?? null })) };
}
