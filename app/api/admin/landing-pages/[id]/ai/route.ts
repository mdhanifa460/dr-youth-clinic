import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/app/lib/adminAuth';
import { generateText } from '@/app/lib/ai';
import { businessDna } from '@/app/lib/ai/businessDna';

type AiType = 'headline' | 'cta' | 'faq' | 'seo' | 'benefits' | 'problem';

function buildPrompt(type: AiType, context: string): string {
  return `${businessDna(context)}\n\n${buildTask(type, context)}`;
}

function buildTask(type: AiType, context: string): string {
  switch (type) {
    case 'headline':
      return `You are a conversion-focused copywriter for DR Youth Clinic. Write 3 headline options for a landing page about: "${context}". Each headline should be clear, specific to the patient's concern, and under 12 words. Return only the 3 headlines, one per line, no numbering.`;

    case 'cta':
      return `Write 5 compelling call-to-action button texts for a clinic landing page about: "${context}". Each CTA should make the next step clear, without false urgency. Keep each under 6 words. Return only the CTAs, one per line.`;

    case 'faq':
      return `Generate 5 frequently asked questions with concise answers for a DR Youth Clinic landing page about: "${context}". Format as JSON array: [{"q": "question", "a": "answer"}]. Return only the JSON array.`;

    case 'seo':
      return `Write SEO metadata for a DR Youth Clinic landing page about: "${context}". Return as JSON: {"title": "...", "description": "...", "keywords": "..."}. Title under 60 chars, description under 155 chars, keywords as comma-separated list. Return only the JSON.`;

    case 'benefits':
      return `List up to 6 honest benefits of DR Youth Clinic's treatment for: "${context}". Format as JSON array: [{"icon": "emoji", "title": "short title", "desc": "1-line description"}]. Return only the JSON array.`;

    case 'problem':
      return `List 8 common problems or pain points that patients experience related to: "${context}" in the context of a skin/hair clinic. Return only the problems as a JSON array of strings. Example: ["Hair fall every morning", "Thinning at the crown"]. Return only the JSON array.`;

    default:
      return `Write compelling marketing copy for DR Youth Clinic about: "${context}".`;
  }
}

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const params = await props.params;
  const denied = await requirePermission('landing-pages', 'full');
  if (denied) return denied;

  try {
    const { type, context } = await req.json() as { type: AiType; context: string };

    const prompt = buildPrompt(type, context || 'skin and hair treatments');
    // Cached — the prompt already fully encodes `type` and `context`, so
    // identical (type, context) pairs (re-clicking the same AI action)
    // reuse the cached copy instead of paying for it again.
    const result = await generateText(prompt, { maxTokens: 1024, cacheKey: "landing-pages:ai" });

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error('AI route error:', error);
    return NextResponse.json(
      { success: false, message: 'AI generation failed' },
      { status: 500 }
    );
  }
}
