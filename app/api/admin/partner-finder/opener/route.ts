import { NextRequest, NextResponse } from "next/server";
import { requirePermission, getAdminUser } from "@/app/lib/adminAuth";
import { checkRateLimit, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { generateText } from "@/app/lib/ai";
import { connectDB } from "@/app/lib/mongodb";
import { findBranch, findCategory } from "@/app/lib/partnerFinder/catalog";
import { branchesFor, loadCatalog } from "@/app/lib/partnerFinder/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Drafts a short first message (WhatsApp or email) to a partner business.
// Staff review and send it themselves — nothing is sent from here.
export async function POST(req: NextRequest) {
  const denied = await requirePermission("leads", "full");
  if (denied) return denied;
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(`partner-opener:${user.email}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  const body = await req.json().catch(() => ({}));
  await connectDB();
  // Turned-off branches and types still count: saved partners may use them.
  const catalog = await loadCatalog();
  const branch = typeof body.branch === "string" ? findBranch(body.branch, branchesFor(user, catalog.branches)) : undefined;
  const category = typeof body.categoryKey === "string" ? findCategory(body.categoryKey, catalog.categories) : undefined;
  const name = typeof body.name === "string" ? body.name.slice(0, 120) : "";
  const area = typeof body.area === "string" ? body.area.slice(0, 80) : "";
  const channel = body.channel === "email" ? "email" : "whatsapp";
  if (!branch || !category || !name) {
    return NextResponse.json({ success: false, message: "branch, categoryKey and name are required" }, { status: 400 });
  }

  const prompt = [
    `Write a first ${channel === "email" ? "email (with a subject line first, as 'Subject: ...')" : "WhatsApp message"} from Dr Youth Clinic, a dermatology, hair and aesthetic clinic, to a local business we would like as a referral partner.`,
    `Business: ${name}${area ? `, in ${area}` : ""}, ${branch.city}. Type: ${category.label}.`,
    `Our branch: ${branch.city} (${branch.state}).`,
    `Why they fit: ${category.why}`,
    `What we can offer them: ${category.pitch.join("; ")}.`,
    `Rules: under ${channel === "email" ? 120 : 70} words; warm, plain English; no medical claims, no guaranteed results, no before-and-after promises, no prices or discounts with numbers; end by asking for a 10-minute call or visit; sign off as "Team Dr Youth Clinic, ${branch.city}". Output only the message text.`,
  ].join("\n");

  try {
    // Same business + channel within 7 days → the first draft again, no AI
    // cost. "Draft again" sends fresh: true for a new version.
    const text = await generateText(
      prompt,
      body.fresh === true
        ? { maxTokens: 400 }
        : { maxTokens: 400, cacheKey: "partner-opener", cacheTtlSeconds: 7 * 24 * 60 * 60 }
    );
    return NextResponse.json({ success: true, text: text.trim() });
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message || "AI is unavailable" }, { status: 502 });
  }
}
