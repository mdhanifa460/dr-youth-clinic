import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import { checkRateLimit, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { processInboundWhatsAppMessage } from "@/app/lib/whatsapp/inboundProcessing";
import { parseRelayPayload, verifyRelaySecret } from "@/app/lib/whatsapp/relayPayload";
import { locations } from "@/app/data/locations";

export const dynamic = "force-dynamic";

// Inbound WhatsApp messages forwarded by an automation tool (Make.com).
// See app/lib/whatsapp/relayPayload.ts. Creates the lead through the same
// pipeline as the direct Meta webhook, so the "Ref" code attribution,
// branch routing and duplicate protection all apply.
//
// Auth: header `x-relay-secret` must equal WHATSAPP_RELAY_SECRET.
// Unlike the Meta webhook, a bad secret returns 401 so the failure shows
// up in the tool's run history.
export async function POST(req: NextRequest) {
  const rl = await checkRateLimit("whatsapp-relay-webhook", 300, 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  if (!verifyRelaySecret(req.headers.get("x-relay-secret"))) {
    return NextResponse.json({ success: false, message: "Invalid or missing x-relay-secret" }, { status: 401 });
  }

  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body must be JSON" }, { status: 400 });
  }

  const messages = parseRelayPayload(body);
  if (messages.length === 0) {
    return NextResponse.json({ success: true, processed: 0, reason: "No text message with sender and message id found" });
  }

  const loc = String(body?.location || "").toLowerCase().trim();
  const fallbackLocation = loc in locations ? loc : "";

  await connectDB();
  const results = [];
  for (const msg of messages) {
    try {
      results.push(await processInboundWhatsAppMessage(msg, fallbackLocation));
    } catch (err: any) {
      console.error("WhatsApp relay processing failed:", err?.message || err);
      results.push({ processed: false, reason: err?.message || "Unexpected error", attributed: false });
    }
  }
  return NextResponse.json({ success: true, processed: results.filter((r) => r.processed).length, results });
}
