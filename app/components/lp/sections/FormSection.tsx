'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader, CheckCircle, Phone, Star, ShieldCheck } from 'lucide-react';
import { useIdempotencyKey } from '@/app/lib/useIdempotencyKey';
import { trackBookingConversion, pushDataLayerEvent } from '@/app/lib/trackConversion';
import { trackLpMetaLead } from '@/app/lib/lpMetaPixel';
import { isValidIndianMobile, toTelHref, toDisplayPhone } from '@/app/lib/phone';
import { goToBookingSuccess } from '@/app/lib/bookingSuccessRedirect';

interface FormField {
  id: string;
  label: string;
  type: 'text' | 'tel' | 'email' | 'select' | 'textarea';
  placeholder?: string;
  required?: boolean;
  options?: string[];
}

interface FormSectionData {
  headline?: string;
  subtext?: string;
  urgencyPoints?: string[];
  slotsLeft?: number;
  phone?: string;
}

interface FormSectionProps {
  data: FormSectionData;
  fields: FormField[];
  submitText?: string;
  successMessage?: string;
  slug: string;
  variant?: 'A' | 'B';
  // Anchor id other sections scroll to via getElementById — defaults to the
  // historical 'lp-form' so every existing caller is unaffected. Only needs
  // overriding if this section is placed somewhere that isn't paired with
  // the default-anchored CTA/Doctor/Offer sections on the same page.
  formAnchorId?: string;
  // Drives the "Free Consultation" eyebrow tag below, plus the submitText/
  // headline defaults — same Settings -> Free Labels switch the rest of the
  // site respects (app/lib/siteConfig.ts's consultationFree/consultationCta).
  consultationFree: boolean;
}

export default function FormSection({
  data,
  fields,
  submitText,
  successMessage = "Thank you! We'll call you within 2 hours.",
  slug,
  variant = 'A',
  formAnchorId = 'lp-form',
  consultationFree,
}: FormSectionProps) {
  const {
    headline = consultationFree ? 'Book Your Free Consultation' : 'Book Your Consultation',
    subtext = "Fill in your details and we'll call you within 2 hours.",
    slotsLeft,
    phone,
  } = data;
  const resolvedSubmitText = submitText || (consultationFree ? 'Book Free Consultation' : 'Book Consultation');

  const router = useRouter();
  const [form, setForm] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const getIdempotencyKey = useIdempotencyKey();

  // Funnel-step tracking — same reasoning and event names as
  // HeroSection.tsx's own copy (see that file's comment): viewed ->
  // started -> submit_attempted, each fired at most once per page load,
  // so a GTM/GA4 funnel can finally show WHERE a low conversion rate is
  // actually happening instead of just visits-vs-completed with nothing
  // in between.
  const formViewedFiredRef = useRef(false);
  const formStartedFiredRef = useRef(false);
  const formElRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const el = formElRef.current;
    if (!el || formViewedFiredRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !formViewedFiredRef.current) {
          formViewedFiredRef.current = true;
          pushDataLayerEvent('lp_form_viewed', { slug });
          observer.disconnect();
        }
      },
      { threshold: 0.3 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [slug]);

  const set = (key: string, val: string) => {
    if (!formStartedFiredRef.current) {
      formStartedFiredRef.current = true;
      pushDataLayerEvent('lp_form_started', { slug });
    }
    setForm((f) => ({ ...f, [key]: val }));
  };

  // Abandoned-form recovery — same reasoning and mechanism as
  // HeroSection.tsx's own sendPartial (see that file's comment). Field ids
  // here are admin-configurable, not fixed, so the same
  // name/phone/email lookup the real submit handler below already uses
  // (form['phone'] || form['mobile'] || form['tel']) is reused here too.
  const partialSentRef = useRef(false);
  const formRef = useRef(form);
  formRef.current = form;

  const sendPartial = () => {
    if (partialSentRef.current || success) return;
    const f = formRef.current;
    const phone = f['phone'] || f['mobile'] || f['tel'] || '';
    if (!isValidIndianMobile(phone)) return;
    partialSentRef.current = true;
    fetch(`/api/lp/${slug}/partial-lead`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f['name'] || f['full-name'] || '', phone, email: f['email'] || '' }),
      keepalive: true,
    }).catch(() => {});
  };

  useEffect(() => {
    const onLeave = () => sendPartial();
    const onVisibility = () => { if (document.visibilityState === 'hidden') sendPartial(); };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Fired on every real submit click — see HeroSection.tsx's own
    // comment on the same event for why this includes attempts that
    // then fail server-side validation too.
    pushDataLayerEvent('lp_form_submit_attempted', { slug });
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/lp/${slug}/lead`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': getIdempotencyKey({ slug, variant, form }),
        },
        body: JSON.stringify({
          name: form['name'] || form['full-name'] || '',
          phone: form['phone'] || form['mobile'] || form['tel'] || '',
          email: form['email'] || '',
          fields: form,
          variant,
        }),
      });
      const json = await res.json();
      if (json.success) {
        // Landing-page leads previously never fired ANY booking conversion
        // event — the same shared call every other booking-creating flow
        // already makes (ConsultationFormBar.tsx / app/(public)/book/
        // Form.tsx / AiChatWidget.tsx), so ad-funded LP traffic wasn't
        // reaching GA4/GTM as a conversion at all.
        if (json.bookingId) {
          trackBookingConversion({
            bookingId: json.bookingId,
            location: json.location,
            source: json.source,
            medium: json.medium,
            campaign: json.campaign,
            sourceAccount: json.sourceAccount,
            alreadyProcessed: json.alreadyProcessed,
          });
          trackLpMetaLead({
            bookingId: json.bookingId,
            slug,
            location: json.location,
            alreadyProcessed: json.alreadyProcessed,
            repeatLead: json.repeatLead,
          });
        }
        // Same post-booking destination as every other booking-creating
        // flow (see ConsultationFormBar.tsx / AiChatWidget.tsx) — a real
        // Booking row now exists with this exact ID. Keep the inline
        // "You're All Set!" card as a fallback for the edge case where
        // the API reports success with no bookingId, so this never
        // navigates to a broken /book/success/undefined.
        // Fixed, genuinely static /book/success path (bookingId travels via
        // cookie, not the URL) — see app/lib/bookingSuccessRedirect.ts's
        // own comment for why.
        if (json.bookingId) goToBookingSuccess(router, json.bookingId, json.location);
        else setSuccess(true);
      } else {
        setError(json.message || 'Something went wrong. Please try again.');
      }
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayFields: FormField[] = fields.length
    ? fields
    : [
        { id: 'name', label: 'Full Name', type: 'text', placeholder: 'Your name', required: true },
        { id: 'phone', label: 'Mobile Number', type: 'tel', placeholder: '10-digit mobile number', required: true },
        { id: 'email', label: 'Email Address', type: 'email', placeholder: 'your@email.com', required: false },
      ];

  return (
    <section id={formAnchorId} className="bg-canvas py-14 md:py-20">
      <div className="max-w-2xl mx-auto px-5">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="bg-white rounded-3xl shadow-2xl shadow-primary/10 p-6 md:p-10"
        >
          {success ? (
            <div className="text-center py-8">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 200, damping: 15 }}
                className="w-20 h-20 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-5"
              >
                <CheckCircle size={42} className="text-green-500" />
              </motion.div>
              <h3 className="text-2xl font-extrabold text-primary mb-2">You&apos;re All Set!</h3>
              <p className="text-gray-500">{successMessage}</p>
              <p className="text-sm text-secondary font-semibold mt-4 flex items-center justify-center gap-1.5">
                <span className="w-2 h-2 bg-secondary rounded-full animate-pulse" />
                Our team will contact you shortly.
              </p>
            </div>
          ) : (
            <>
              <div className="text-center mb-7">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.2em] text-bronze bg-champagne/15 px-3 py-1.5 rounded-full mb-4">
                  <Star size={11} fill="#F5A623" /> {consultationFree ? 'Free Consultation' : 'Consultation'}
                </span>
                <h2 className="text-2xl md:text-3xl font-extrabold text-primary leading-tight">{headline}</h2>
                <p className="text-gray-500 mt-3 text-sm md:text-base">{subtext}</p>
                {slotsLeft !== undefined && slotsLeft > 0 && (
                  <div className="inline-flex items-center gap-1.5 mt-4 text-sm font-bold text-[#c47f10] bg-champagne/15 px-3 py-1.5 rounded-full">
                    <span className="w-2 h-2 bg-champagne rounded-full animate-pulse" />
                    Only {slotsLeft} slots left this week
                  </div>
                )}
              </div>

              {error && (
                <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3 mb-4">
                  {error}
                </div>
              )}

              <form ref={formElRef} onSubmit={submit} className="grid sm:grid-cols-2 gap-4">
                {displayFields.map((field) => {
                  const fullWidth = field.type === 'textarea' || field.type === 'select' || field.type === 'email';
                  return (
                    <div key={field.id} className={fullWidth ? 'sm:col-span-2' : ''}>
                      <label htmlFor={`lp-field-${field.id}`} className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">
                        {field.label}
                        {field.required && <span className="text-red-500 ml-0.5">*</span>}
                      </label>

                      {field.type === 'textarea' ? (
                        <textarea
                          id={`lp-field-${field.id}`}
                          value={form[field.id] || ''}
                          onChange={(e) => set(field.id, e.target.value)}
                          placeholder={field.placeholder}
                          required={field.required}
                          rows={3}
                          className="w-full border border-gray-200 rounded-xl px-4 py-3.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none transition"
                        />
                      ) : field.type === 'select' ? (
                        <select
                          id={`lp-field-${field.id}`}
                          value={form[field.id] || ''}
                          onChange={(e) => set(field.id, e.target.value)}
                          required={field.required}
                          className="w-full border border-gray-200 rounded-xl px-4 py-3.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition"
                        >
                          <option value="">{field.placeholder || `Select ${field.label}`}</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type}
                          id={`lp-field-${field.id}`}
                          value={form[field.id] || ''}
                          onChange={(e) => set(field.id, e.target.value)}
                          onBlur={sendPartial}
                          placeholder={field.placeholder}
                          required={field.required}
                          className="w-full border border-gray-200 rounded-xl px-4 py-3.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition"
                        />
                      )}
                      {/* Transparent, not silent — same reasoning as
                          HeroSection.tsx's identical microcopy. */}
                      {field.type === 'tel' && (
                        <p className="text-[11px] text-gray-400 mt-1.5">
                          💾 We save your progress as you go — no need to finish in one go.
                        </p>
                      )}
                    </div>
                  );
                })}

                <button
                  type="submit"
                  disabled={submitting}
                  className="sm:col-span-2 w-full flex items-center justify-center gap-2 bg-champagne hover:bg-[#e09516] text-primary font-extrabold px-6 py-4 rounded-2xl text-base shadow-xl shadow-champagne/25 hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed mt-1"
                >
                  {submitting ? (
                    <>
                      <Loader size={18} className="animate-spin" />
                      Submitting…
                    </>
                  ) : (
                    resolvedSubmitText
                  )}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 mt-5">
                <p className="flex items-center gap-1.5 text-xs text-gray-500">
                  <ShieldCheck size={13} className="text-secondary" />
                  100% secure &amp; never shared
                </p>
                {phone && (
                  <a
                    href={toTelHref(phone)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-secondary hover:underline"
                  >
                    <Phone size={13} /> {toDisplayPhone(phone)}
                  </a>
                )}
              </div>
            </>
          )}
        </motion.div>
      </div>
    </section>
  );
}
