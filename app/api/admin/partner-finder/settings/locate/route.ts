import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { checkRateLimit, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { PartnerSearchLog } from "@/app/models/PartnerSearchLog";
import { locateAddress, PlacesApiError } from "@/app/lib/partnerFinder/places";
import { loadCatalog, monthlyRequestLimit, placesApiKey, requestsUsedThisMonth } from "@/app/lib/partnerFinder/server";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

// Setup → "Find on map": turns a clinic address into a map point for a new
// branch. One Google request, counted against the monthly cap.
export async function POST(req: NextRequest) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  await connectDB();
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(`partner-locate:${user.email}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  const body = await req.json().catch(() => ({}));
  const query = typeof body.query === "string" ? body.query.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (query.length < 3) return NextResponse.json({ success: false, message: "Type the clinic address or area and city." }, { status: 400 });

  const apiKey = placesApiKey();
  if (!apiKey) return NextResponse.json({ success: false, message: "GOOGLE_PLACES_API_KEY is not set. Type the latitude and longitude instead." }, { status: 503 });
  if ((await requestsUsedThisMonth()) >= monthlyRequestLimit(await loadCatalog())) {
    return NextResponse.json({ success: false, message: "This month's Google request limit is used up. Type the latitude and longitude instead." }, { status: 429 });
  }

  try {
    const point = await locateAddress(query, apiKey);
    if (!point) return NextResponse.json({ success: false, message: "Google couldn't find that address. Try adding the city." }, { status: 404 });
    return NextResponse.json({ success: true, ...point });
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message }, { status: e instanceof PlacesApiError ? 502 : 500 });
  } finally {
    await (PartnerSearchLog as any).create({ adminEmail: user.email, requests: 1, kind: "locate" });
  }
}
