import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { PartnerProspect } from "@/app/models/PartnerProspect";
import { findBranch, findCategory } from "@/app/lib/partnerFinder/catalog";
import { startStatus } from "@/app/lib/partnerFinder/settings";
import { PARTNER_DETAILS_TTL_DAYS, whatsappLink } from "@/app/lib/partnerFinder/places";
import { branchesFor, loadCatalog } from "@/app/lib/partnerFinder/server";

export const dynamic = "force-dynamic";

const TTL_MS = PARTNER_DETAILS_TTL_DAYS * 24 * 60 * 60 * 1000;
const EMPTY_DETAILS = {
  address: "", phone: "", intlPhone: "", whatsapp: "", website: "", mapsUrl: "",
  rating: null, ratingCount: 0, type: "", distanceKm: null, emails: [], instagram: "", facebook: "",
};

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");

// Saved partners for the branches this user can see. Google details older
// than 30 days are withheld (stale: true) until refreshed from Google.
export async function GET(req: NextRequest) {
  const denied = await requirePermission("leads", "view");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const sp = new URL(req.url).searchParams;
  const catalog = await loadCatalog();
  const allowed = branchesFor(user, catalog.branches).map((b) => b.slug);
  const branch = sp.get("branch");
  const query: Record<string, unknown> = { branch: branch && allowed.includes(branch) ? branch : { $in: allowed } };
  const status = sp.get("status");
  if (status && catalog.statuses.some((s) => s.key === status)) query.status = status;

  const rows = await (PartnerProspect as any).find(query).sort({ updatedAt: -1 }).limit(500).lean();
  const now = Date.now();
  return NextResponse.json({
    success: true,
    prospects: rows.map((r: any) => {
      const stale = !r.detailsFetchedAt || now - new Date(r.detailsFetchedAt).getTime() > TTL_MS;
      return { ...r, _id: String(r._id), details: stale ? EMPTY_DETAILS : r.details, stale };
    }),
  });
}

// Save a business found by a search (upsert by Google place ID).
export async function POST(req: NextRequest) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const catalog = await loadCatalog();
  const branch = findBranch(str(b.branch), branchesFor(user, catalog.branches));
  if (!branch) {
    return NextResponse.json({ success: false, message: "Choose a branch you have access to." }, { status: 400 });
  }
  const placeId = str(b.placeId, 200);
  if (!placeId) return NextResponse.json({ success: false, message: "placeId is required" }, { status: 400 });

  const phone = str(b.phone, 40);
  const intlPhone = str(b.intlPhone, 40);
  const details = {
    address: str(b.address),
    phone,
    intlPhone,
    whatsapp: whatsappLink(intlPhone || phone),
    website: str(b.website, 500),
    mapsUrl: str(b.mapsUrl, 500),
    rating: typeof b.rating === "number" ? b.rating : null,
    ratingCount: typeof b.ratingCount === "number" ? b.ratingCount : 0,
    type: str(b.type, 80),
    distanceKm: typeof b.distanceKm === "number" ? b.distanceKm : null,
    emails: (Array.isArray(b.emails) ? b.emails : []).filter((e: unknown) => typeof e === "string").slice(0, 3),
    instagram: str(b.instagram, 300),
    facebook: str(b.facebook, 300),
  };

  const doc = await (PartnerProspect as any).findOneAndUpdate(
    { placeId },
    {
      $set: { details, detailsFetchedAt: new Date(), name: str(b.name, 200) },
      $setOnInsert: {
        placeId,
        branch: branch.slug,
        categoryKey: findCategory(str(b.categoryKey), catalog.categories) ? str(b.categoryKey) : "",
        area: str(b.area, 80),
        status: startStatus(catalog.statuses),
        savedBy: user.name || user.email,
      },
    },
    { upsert: true, returnDocument: 'after' }
  ).lean();

  return NextResponse.json({ success: true, prospect: { id: String(doc._id), status: doc.status } });
}
