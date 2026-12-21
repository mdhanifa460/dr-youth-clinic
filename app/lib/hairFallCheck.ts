// Hair Fall Check pages (/hair-fall-check and /[city]/hair-fall-check).
// Search- and ad-facing pages for people looking for help with hair fall.
// The check itself is the existing Hair assessment at /skin-quiz, opened
// with the type and clinic already chosen and a campaign tag, so every
// lead lands in Admin → Leads as "hair-fall-check-<city>" with no new
// lead pipeline. Pure content and helpers — shared by the pages, the
// sitemap inventory and tests.
//
// Copy rules (see app/lib/patientClaims.ts): say "doctor", not
// "dermatologist"; no "best", "proven", "guaranteed" or result promises.

import { locations } from "@/app/data/locations";

export const HAIR_FALL_CHECK_PATH = "/hair-fall-check";

/** Lead campaign tag for a city's page; the hub page uses the bare tag. */
export function hairFallCampaign(city?: string): string {
  return city ? `hair-fall-check-${city}` : "hair-fall-check";
}

export function hairFallCheckPath(city?: string): string {
  return city ? `/${city}${HAIR_FALL_CHECK_PATH}` : HAIR_FALL_CHECK_PATH;
}

/**
 * Where "Start the check" goes: the Hair assessment, type and clinic
 * pre-picked. Ad UTMs need no forwarding — middleware already keeps them
 * in the utm_first/utm_last cookies that lead capture reads.
 */
/** The lead's `channel` for everyone who starts from a hair fall check page. */
export const HAIR_FALL_CHANNEL = "hair-fall-check";

export function hairFallQuizHref(city?: string): string {
  const qs = new URLSearchParams({ type: "hair", campaign: hairFallCampaign(city), channel: HAIR_FALL_CHANNEL });
  if (city && isHairFallCity(city)) qs.set("clinic", city);
  return `/skin-quiz?${qs}`;
}

export const HAIR_FALL_CITIES = Object.keys(locations);

export function isHairFallCity(city: string): boolean {
  return Object.prototype.hasOwnProperty.call(locations, city);
}

export const HAIR_FALL_CHECK_ASKS = [
  { icon: "🗓️", title: "How long", text: "When the extra shedding started and whether it is getting faster." },
  { icon: "🧭", title: "Where", text: "Thinning at the crown, a receding hairline, a widening parting or patches." },
  { icon: "🧬", title: "Family history", text: "Whether parents or grandparents had hair loss." },
  { icon: "🌙", title: "Lifestyle", text: "Stress, sleep, diet, recent illness, weight change and new medicines." },
];

export const HAIR_FALL_CHECK_GIVES = [
  "A hair fall concern level (mild to high) based on your answers",
  "The factors in your answers that may be adding to it",
  "Your answers shared with the doctor, so your visit starts from your history",
];

export const HAIR_FALL_CAUSES = [
  { title: "Pattern hair loss", text: "Gradual thinning at the crown or hairline, often with a family history. It tends to progress slowly over years." },
  { title: "Shedding after stress or illness", text: "Heavy shedding two to three months after fever, surgery, childbirth, crash dieting or a stressful period. It often settles once the trigger has passed." },
  { title: "Nutrition and thyroid", text: "Low iron, vitamin D or B12, and thyroid changes are commonly checked when hair fall is diffuse." },
  { title: "Scalp conditions", text: "Dandruff, itching or inflammation of the scalp can go with increased hair fall." },
  { title: "Patchy hair loss", text: "Round, smooth bald patches need a doctor's look early." },
];

export const HAIR_FALL_SEE_A_DOCTOR = [
  "Hair fall for more than three months, or getting faster",
  "Visible thinning, a receding hairline or a widening parting",
  "Bald patches, or hair loss with scalp pain, redness or scaling",
  "Hair loss along with tiredness, weight change or irregular periods",
];

export function hairFallFaqs(cityName?: string, checkFree = true) {
  const at = cityName ? ` at our ${cityName} clinic` : "";
  return [
    {
      question: "How long does the hair fall check take?",
      answer: `About a minute. You answer a few multiple-choice questions about your hair fall, history and lifestyle${checkFree ? ", and the check is free" : ""}.`,
    },
    {
      question: "Is this a diagnosis?",
      answer: "No. The check scores your answers to show how concerning your hair fall looks and what may be adding to it. Only a doctor can diagnose the cause, usually after examining your scalp and sometimes ordering blood tests.",
    },
    {
      question: "Why do you ask for my name and mobile number?",
      answer: `So our team can share your result with the doctor and call you to book a consultation${at} if you want one. We don't share your details with anyone else.`,
    },
    {
      question: "How much hair fall is normal?",
      answer: "Losing around 50 to 100 hairs a day is common. Shedding clearly more than usual for several weeks, or visible thinning, is worth checking.",
    },
    {
      question: "What happens at the consultation?",
      answer: `The doctor goes through your check answers, examines your scalp and hair, may suggest tests, and explains the options that suit you${at}.`,
    },
  ];
}
