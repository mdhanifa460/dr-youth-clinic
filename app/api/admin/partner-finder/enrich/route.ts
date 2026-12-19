import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/app/lib/adminAuth";
import { checkWebsite } from "@/app/lib/partnerFinder/website";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Checks up to 8 partner websites at a time for a business email and
// Instagram/Facebook page. The page calls this in batches and shows
// progress ("Checking contact channels 8 / 30").
export async function POST(req: NextRequest) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  const items: { placeId: string; website: string }[] = (Array.isArray(body.items) ? body.items : [])
    .filter((i: any) => i && typeof i.placeId === "string" && typeof i.website === "string")
    .slice(0, 8);

  const results = await Promise.all(
    items.map(async (i) => ({ placeId: i.placeId, ...(await checkWebsite(i.website)) }))
  );
  return NextResponse.json({ success: true, results });
}
