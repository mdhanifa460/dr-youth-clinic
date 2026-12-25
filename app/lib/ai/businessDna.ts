import { CLINIC_YEARS } from '@/app/lib/patientClaims';

// The one description of the clinic that Admin's copywriting tools share, so
// every generated paragraph, FAQ and landing page sounds the same. Edit it here
// and every tool follows.
//
// Prices, offers and opening hours are left out on purpose: they change, and
// live in Admin (Services, Offers, Locations). SEO title, description and
// keyword tools don't use this file, so search listings are unaffected.
const CLINIC = `About the clinic:
- DR Youth Clinic is a skin, hair and laser clinic with branches in Chennai, Bangalore, Coimbatore and Kochi, and ${CLINIC_YEARS} years of experience.
- A doctor assesses each patient first and recommends a treatment only if it suits them. The cost is explained before treatment starts.`;

const HAIR = `Hair patients:
- Mostly adults with early or moderate thinning: men with a receding hairline, women thinning after pregnancy or stress, and people who tried oils, minoxidil or biotin with little change.
- PRP and GFC both use the patient's own blood. Results take months and vary from person to person.`;

const RULES = `Tone: a calm doctor explaining options. Warm, plain and honest.
Never:
- promise, guarantee or imply certain results, or say painless, permanent, best, No. 1, leading or most trusted
- say "dermatologist"; say "our doctors"
- invent prices, statistics, reviews, offers, deadlines or limited slots`;

const HAIR_TOPIC = /\b(?:hair\w*|scalp|prp|gfc|bald\w*|alopecia|dandruff|trichoscopy)\b/i;
const NOT_HAIR_LOSS = /\bhair[\s-]+(?:removal|reduction)\b/i;

export function businessDna(topic = ''): string {
  const hair = HAIR_TOPIC.test(topic) && !NOT_HAIR_LOSS.test(topic);
  return [CLINIC, hair ? HAIR : '', RULES].filter(Boolean).join('\n\n');
}
