import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { PartnerProspect } from "@/app/models/PartnerProspect";
import { PartnerSearchLog } from "@/app/models/PartnerSearchLog";
import { findBranch } from "@/app/lib/partnerFinder/catalog";
import { placeDetails, PlacesApiError } from "@/app/lib/partnerFinder/places";
import { checkWebsite } from "@/app/lib/partnerFinder/website";
import { branchesFor, loadCatalog, monthlyRequestLimit, placesApiKey, requestsUsedThisMonth } from "@/app/lib/partnerFinder/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

async function load(id: string, user: { assignedClinics?: string[] }) {
  if (!mongoose.isValidObjectId(id)) return null;
  const doc = await (PartnerProspect as any).findById(id);
  if (!doc || !branchesFor(user, (await loadCatalog()).branches).some((b) => b.slug === doc.branch)) return null;
  return doc;
}

// Update pipeline fields: status, notes, owner.
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const { id } = await props.params;
  const doc = await load(id, user);
  if (!doc) return NextResponse.json({ success: false, message: "Partner not found" }, { status: 404 });

  const b = await req.json().catch(() => ({}));
  if (typeof b.status === "string") {
    // Any turned-on stage from Setup; keeping a turned-off one is fine.
    const { statuses } = await loadCatalog();
    if (b.status !== doc.status && !statuses.some((s) => s.key === b.status && s.enabled !== false)) {
      return NextResponse.json({ success: false, message: "Unknown status" }, { status: 400 });
    }
    if (doc.status !== b.status) doc.statusChangedAt = new Date();
    doc.status = b.status;
  }
  if (typeof b.notes === "string") doc.notes = b.notes.slice(0, 2000);
  if (typeof b.owner === "string") doc.owner = b.owner.slice(0, 120);
  await doc.save();
  return NextResponse.json({ success: true, prospect: { id: String(doc._id), status: doc.status, notes: doc.notes, owner: doc.owner } });
}

// Refresh Google details (they expire after 30 days) and re-check the website.
export async function POST(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const apiKey = placesApiKey();
  if (!apiKey) return NextResponse.json({ success: false, message: "GOOGLE_PLACES_API_KEY is not set on the server." }, { status: 503 });
  if ((await requestsUsedThisMonth()) >= monthlyRequestLimit(await loadCatalog())) {
    return NextResponse.json({ success: false, message: "This month's Google request limit is used up." }, { status: 429 });
  }

  const { id } = await props.params;
  const doc = await load(id, user);
  if (!doc) return NextResponse.json({ success: false, message: "Partner not found" }, { status: 404 });

  let place;
  try {
    place = await placeDetails(doc.placeId, findBranch(doc.branch, (await loadCatalog()).branches), apiKey);
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message }, { status: e instanceof PlacesApiError ? 502 : 500 });
  } finally {
    await (PartnerSearchLog as any).create({ adminEmail: user.email, branch: doc.branch, requests: 1, kind: "refresh" });
  }
  if (!place) return NextResponse.json({ success: false, message: "Google no longer lists this business." }, { status: 404 });

  const site = place.website ? await checkWebsite(place.website) : { emails: [], instagram: "", facebook: "" };
  doc.name = place.name || doc.name;
  doc.details = {
    address: place.address, phone: place.phone, intlPhone: place.intlPhone, whatsapp: place.whatsapp,
    website: place.website, mapsUrl: place.mapsUrl, rating: place.rating, ratingCount: place.ratingCount,
    type: place.type, distanceKm: place.distanceKm, emails: site.emails, instagram: site.instagram, facebook: site.facebook,
  };
  doc.detailsFetchedAt = new Date();
  await doc.save();
  const out = doc.toObject();
  return NextResponse.json({ success: true, prospect: { ...out, _id: String(out._id), stale: false, operational: place.operational } });
}
