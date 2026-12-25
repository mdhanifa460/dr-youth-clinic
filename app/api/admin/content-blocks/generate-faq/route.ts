import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/app/lib/adminAuth";
import type { AdminModule } from "@/app/lib/permissions";
import { generateText } from "@/app/lib/ai";
import { businessDna } from "@/app/lib/ai/businessDna";
import { parseClaudeJson } from "@/app/lib/ai/anthropic";

const MODULE_BY_SYSTEM: Record<string, AdminModule> = {
  "content-block-service": "services",
  "content-block-blog": "blog",
};

// "✨ Generate FAQ" — proposes a freestanding FAQ block ("faq" type, distinct
// from Service's live-data "faq-block" reference — see
// app/lib/contentBlocks/types.ts). Also feeds the article's FAQPage schema
// and the Article Intelligence "FAQ presence" check once inserted.
export async function POST(req: NextRequest) {
  try {
    const { topic, context, sourceSystem } = await req.json();
    const denied = await requirePermission(MODULE_BY_SYSTEM[sourceSystem] || "services", "full");
    if (denied) return denied;

    if (!topic?.trim() && !context?.trim()) {
      return NextResponse.json({ success: false, message: "Add a title or some content first" }, { status: 400 });
    }

    const prompt = `You are a medical content editor for DR Youth Clinic, a skin, hair and laser clinic in India.

${businessDna(topic)}

Article topic: "${topic || "Untitled"}"
${context ? `Article content so far:\n"""\n${context.slice(0, 6000)}\n"""` : "(No content written yet — write general, medically responsible FAQs for this topic.)"}

Write 4-6 frequently asked questions a patient researching this topic would have, with concise answers (2-3 sentences each) — do not invent prices, statistics, or medical claims not already supported by the content above; keep answers general and safe where specifics aren't given.

Return ONLY valid JSON, no markdown: {"items": [{"question": "...", "answer": "..."}]}`;

    // Phase 1 pilot: this route is the first to call the provider-agnostic
    // facade (app/lib/ai/index.ts) instead of callClaude() directly, so it
    // now honors AI_PROVIDER — every other AI route still calls Claude by
    // name. Defaults to Anthropic (unchanged behavior) unless AI_PROVIDER is
    // explicitly set to "openai" or "gemini" with the matching key present.
    // Cached: the same topic/context resubmitted (double-click, another
    // admin trying the same article) shouldn't pay for a second generation
    // of what would come back nearly identical.
    const text = await generateText(prompt, { maxTokens: 900, cacheKey: "content-blocks:generate-faq" });
    const parsed = parseClaudeJson<{ items: Array<{ question: string; answer: string }> }>(text);
    const items = Array.isArray(parsed.items) ? parsed.items.filter((i) => i?.question?.trim() && i?.answer?.trim()) : [];
    if (items.length === 0) throw new Error("AI didn't return usable FAQ items");

    return NextResponse.json({ success: true, data: { items: items.slice(0, 8) } });
  } catch (err: any) {
    const status = err.message === "AI not configured" ? 503 : 500;
    return NextResponse.json({ success: false, message: err.message || "Generate FAQ failed" }, { status });
  }
}
