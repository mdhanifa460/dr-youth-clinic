import { describe, expect, it } from 'vitest';
import { consultationWording, paidConsultationAnswer, removeFreeConsultation } from '@/app/lib/consultationWording';
import { doctorFirstName, withDoctorName } from '@/app/lib/doctorUrl';

describe('removeFreeConsultation', () => {
  it.each([
    ['Book Free Consultation', 'Book Consultation'],
    ['Do you offer a free consultation?', 'Do you offer a consultation?'],
    ['Yes, we offer a free first consultation for most treatments.', 'Yes, we offer a first consultation for most treatments.'],
    ['Book a free initial consultation — zero commitment', 'Book an initial consultation — zero commitment'],
    ['Set up your complimentary consultation, either online or over the phone', 'Set up your consultation, either online or over the phone'],
    ['Free Consultation for First Visit', 'Consultation for First Visit'],
    ['Free consultation included', 'Consultation included'],
    ['FREE CONSULTATION', 'CONSULTATION'],
    ['Book Free Slot', 'Book Slot'],
    ['Your first consultation is always free.', 'Your first consultation is with a doctor.'],
    ['Consultations are free of charge.', 'Consultations are with a doctor.'],
    ['Book a consultation at no cost today', 'Book a consultation today'],
    ['A free expert consultation and a free consultation', 'An expert consultation and a consultation'],
    ['Free skin analysis', 'Skin analysis'],
    ['Get a free hair and scalp assessment', 'Get a hair and scalp assessment'],
    ['Book your FREE skin check-up', 'Book your skin check-up'],
    ['A free scalp diagnosis', 'A scalp diagnosis'],
  ])('%s', (input, expected) => {
    expect(removeFreeConsultation(input)).toBe(expected);
    expect(removeFreeConsultation(expected)).toBe(expected);
  });

  it.each([
    'Free Consultation Camps',
    'Periodic camps offering free consultations to underserved communities.',
    'honest, evidence-based care — free from the pressure of upselling.',
    'Non-surgical, drug-free, using your own plasma.',
    'Feel free to consult our doctors.',
    'Precise fractional laser for smooth, scar-free skin.',
    'A consultation is free-flowing.',
    'Free Skin Analysis Camps',
    'Analysis of scar-free skin.',
  ])('leaves "%s"', (text) => expect(removeFreeConsultation(text)).toBe(text));
});

describe('consultationWording', () => {
  const saved = { cta: { label: 'Book Free Consultation', href: '/lp/free-consultation' }, faqs: [{ question: 'Do you offer a free consultation?' }], n: 1, none: null };
  it('rewrites nested text but never links', () => {
    expect(consultationWording(saved, false)).toEqual({
      cta: { label: 'Book Consultation', href: '/lp/free-consultation' }, faqs: [{ question: 'Do you offer a consultation?' }], n: 1, none: null,
    });
  });
  it('changes nothing while consultations are free', () => expect(consultationWording(saved, true)).toBe(saved));
});

describe('doctor name in saved templates', () => {
  it.each([
    ['Dr. Murali K', 'Murali'], ['Dr. Murali. K', 'Murali'], ['Dr Ahilan M', 'Ahilan'], ['Dr.Prasanth', 'Prasanth'],
    ['Dr. V. Govindaswamy', 'Govindaswamy'], ['Drishya Nair', 'Drishya'], ['Dr. K', 'K'],
  ])('%s -> %s', (name, first) => expect(doctorFirstName(name)).toBe(first));

  it('shows the title and name once', () => {
    expect(withDoctorName('Meet with {firstName} — today', 'Dr. Murali K')).toBe('Meet with Dr. Murali — today');
    expect(withDoctorName('Consult Dr. {firstName} Today', 'Dr. Murali K')).toBe('Consult Dr. Murali Today');
    expect(withDoctorName('Consult {firstName}', 'Anita Rao')).toBe('Consult Anita');
  });
});

describe('paidConsultationAnswer', () => {
  it.each(['Is the consultation free?', 'Do you offer a free consultation?', 'free consult?'])('never answers yes to "%s"', (q) => {
    expect(paidConsultationAnswer(q, false)).toMatch(/not free/);
    expect(paidConsultationAnswer(q, true)).toBeNull();
  });
  it.each(['Are you free tomorrow?', 'How do I book a consultation?'])('ignores "%s"', (q) => expect(paidConsultationAnswer(q, false)).toBeNull());
});
