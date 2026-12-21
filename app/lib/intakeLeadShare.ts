// Builds the WhatsApp/clipboard text for one Clinical Intake lead
// (Admin → Clinical Intake → Leads → Share). Plain text with WhatsApp's
// *bold* markers; empty fields are left out. Photos are not included.

export interface IntakeShareAnswer { question: string; answer: string }

export interface IntakeShareLead {
  name?: string;
  phone?: string;
  email?: string;
  city?: string;
  source?: string;
  qrSource?: boolean;
  clinicLocation?: string;
  channel?: string;
  primaryConcern?: string;
  createdAt?: string | Date;
  doctorNotes?: string;
  finalRecommendation?: string;
  treatmentPlan?: string;
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

export function buildIntakeLeadShareText(
  lead: IntakeShareLead,
  answers: IntakeShareAnswer[],
  notes: string[] = [],
): string {
  const lines: string[] = ['*Clinical Intake Lead – DR Youth Clinic*', ''];
  const field = (label: string, value: unknown) => {
    const v = clean(value);
    if (v && v !== '—') lines.push(`*${label}:* ${v}`);
  };
  field('Name', lead.name || 'Anonymous');
  field('Phone', lead.phone);
  field('Email', lead.email);
  field('City', lead.city);
  field('Concern', lead.primaryConcern);
  field('Source', clean(lead.source) ? `${clean(lead.source)}${lead.qrSource ? ' (QR)' : ''}` : '');
  field('Location / Channel', [clean(lead.clinicLocation), clean(lead.channel)].filter(Boolean).join(' · '));
  if (lead.createdAt) {
    const d = new Date(lead.createdAt);
    if (!Number.isNaN(d.getTime())) {
      field('Date', d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }));
    }
  }

  const answered = answers.filter((a) => clean(a.answer) && clean(a.answer) !== '—');
  if (answered.length) {
    lines.push('', '*Intake answers*');
    for (const a of answered) lines.push(`• ${clean(a.question)}: ${clean(a.answer)}`);
  }

  const patientNotes = notes.map(clean).filter(Boolean);
  if (patientNotes.length) {
    lines.push('', '*Patient note*');
    lines.push(...patientNotes);
  }

  const review: [string, unknown][] = [
    ['Doctor notes', lead.doctorNotes],
    ['Recommendation', lead.finalRecommendation],
    ['Treatment plan', lead.treatmentPlan],
  ];
  if (review.some(([, v]) => clean(v))) {
    lines.push('', '*Doctor review*');
    for (const [label, v] of review) if (clean(v)) lines.push(`*${label}:* ${clean(v)}`);
  }

  return lines.join('\n');
}

/** WhatsApp link that opens the app with the text ready; the user picks the chat. */
export function whatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
