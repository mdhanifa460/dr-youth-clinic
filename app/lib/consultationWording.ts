// Text saved in Admin can promise a free consultation even while Settings →
// Free Label Controls says consultations are paid. Pages run saved text through
// here so the promise disappears everywhere, including in anything typed later.
// The same goes for a free skin or hair analysis, assessment or check-up.
// Free community camps are a different thing and stay.
const FREE = /\b(?:(?:absolutely|completely|totally|100%)\s+)?(?:free|complimentary|no[-\s]cost|zero[-\s]cost)\s+(?=((?:(?:of|initial|first|expert|doctor|online|skin|hair|scalp|and|video|in-clinic|personalised|personalized|one-on-one|1-on-1)\s+)*(?:consultations?|consults?|slots?|analys[ie]s|assessments?|evaluations?|check-?ups?|diagnos[ie]s)\b)(?!\s+camps?\b|s?\s+to\s+underserved))/gi;
const IS_FREE = /\b(consultations?\s+)(?:is|are)\s+(?:(?:always|absolutely|completely|totally)\s+)?(?:free(?:\s+of\s+(?:cost|charge))?|complimentary)(?![-\w])/gi;
const AT_NO_COST = /\b(consultations?)\s*(?:,|—|–|-)?\s*(?:free\s+of\s+(?:cost|charge)|(?:at|for)\s+(?:no|zero)\s+cost|for\s+free)\b/gi;

export function removeFreeConsultation(text: string): string {
  return text
    .replace(/\b(a|an)\s+(?=(?:free|complimentary|no[-\s]cost|zero[-\s]cost|absolutely|completely|totally)\b)/gi, (m, _a, at: number, all: string) => {
      const rest = all.slice(at + m.length);
      const after = rest.replace(FREE, '');
      if (after === rest || rest.search(FREE) !== 0) return m;
      const article = /^(?:[aeiou]|in-)/i.test(after) && !/^one/i.test(after) ? 'an' : 'a';
      return `${m[0] === 'A' ? article[0].toUpperCase() + article.slice(1) : article} `;
    })
    .replace(FREE, (m, _next, at: number, all: string) => {
      const next = all[at + m.length];
      // "Free consultation included" -> "Consultation included"
      // Only at the start of a sentence: "Book your FREE skin check-up" keeps "skin".
      const startsSentence = /(?:^|[.!?:]\s+|\n\s*)$/.test(all.slice(0, at));
      return startsSentence && /[A-Z]/.test(m[0]) && /[a-z]/.test(next) ? `\u0000` : '';
    })
    .replace(/\u0000(.)/g, (_m, c: string) => c.toUpperCase())
    .replace(IS_FREE, (_m, noun: string) => `${noun}${/s\s+$/i.test(noun) ? 'are' : 'is'} with a doctor`)
    .replace(AT_NO_COST, '$1');
}

const NOT_COPY = /^(?:_?id|url|href|\w*(?:Href|Url|Link|Slug)|slug|publicId|image|photo|type|key|sectionKey|templateType)$/;

/** Applies removeFreeConsultation through saved content, unless consultations are free. */
export function consultationWording<T>(value: T, consultationFree: boolean): T {
  if (consultationFree || value == null) return value;
  if (typeof value === 'string') return removeFreeConsultation(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => consultationWording(v, false)) as unknown as T;
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, NOT_COPY.test(k) ? v : consultationWording(v, false)])
    ) as T;
  }
  return value;
}

/**
 * The chat and FAQ assistants match questions by keyword, so "is the
 * consultation free?" would get the reworded FAQ's "Yes, we offer a first
 * consultation". Answers that question directly instead; null for any other.
 */
export function paidConsultationAnswer(question: string, consultationFree: boolean): string | null {
  if (consultationFree || !/\bconsult/i.test(question) || !/\b(?:free|complimentary|no cost)\b/i.test(question)) return null;
  return 'Consultations are not free. Please call or message your nearest clinic for the current consultation fee, or book online and our team will confirm it with you.';
}

export const PAID_CONSULTATION_PROMPT =
  'Consultations at the clinic are paid. Never say or imply that a consultation is free; for the fee, ask the patient to contact the clinic.';
