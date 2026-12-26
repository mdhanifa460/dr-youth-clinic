'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  MessageCircle, X, Send, Loader2, Sparkles, Stethoscope, Tag, Camera, Calendar,
  ChevronRight, ArrowLeft, CheckCircle, IndianRupee, ThumbsUp, ThumbsDown, Phone, Users, PhoneCall,
} from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import { markdownToHtml } from '@/app/lib/blogMarkdown';
import { trackBookingConversion, pushDataLayerEvent } from '@/app/lib/trackConversion';
import { useBranchWhatsApp, useBranchPhone, toWaLink, useAttributedWaText } from '@/app/lib/useBranchWhatsApp';
import { locations } from '@/app/data/locations';
import { isValidIndianMobile, INVALID_MOBILE_MESSAGE, toTelHref, toDisplayPhone } from '@/app/lib/phone';
import { useIdempotencyKey } from '@/app/lib/useIdempotencyKey';
import { goToBookingSuccess } from '@/app/lib/bookingSuccessRedirect';

type Card = { type: 'doctor' | 'service' | 'offer' | 'result' | 'location'; id?: string; title: string; subtitle?: string; href?: string };
type ChatMessage = { role: 'user' | 'assistant'; content: string; cards?: Card[]; streaming?: boolean; createdAt?: string; feedback?: 'up' | 'down' | null };
type View = 'chat' | 'book' | 'offers' | 'assessment' | 'support';

type GreetingRule = {
  id: string;
  enabled: boolean;
  type: 'time_of_day' | 'date_range' | 'returning_visitor' | 'new_visitor' | 'branch';
  startHour?: number;
  endHour?: number;
  startDate?: string;
  endDate?: string;
  campaignParam?: string;
  branch?: string;
  greeting: string;
  welcomeMessage?: string;
  priority: number;
};

export type AiConfig = {
  enabled: boolean;
  greeting: string;
  welcomeMessage: string;
  theme: 'luxury' | 'minimal' | 'vibrant';
  suggestedQuestions: string[];
  suggestedQuestionsByBranch?: Record<string, string[]>;
  quickActions: { label: string; action: string; branch?: string }[];
  enableBooking: boolean;
  enableWhatsappHandoff: boolean;
  greetingRules?: GreetingRule[];
};

// The only branch signal available without a real intent/geo layer — reuses
// the ?location=/?clinic= convention the skin-quiz's campaign attribution
// already reads, rather than inventing a new one.
function getUrlBranch(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('location') || params.get('clinic') || '').toLowerCase();
}

// Default clinic for the chat's booking and callback forms: the link's branch,
// else the visitor's saved branch (same cookie the top bar and footer use).
// The visitor can still change it. Lead records keep using getUrlBranch only.
function getDefaultBranch(): string {
  const fromUrl = getUrlBranch();
  if (fromUrl || typeof document === 'undefined') return fromUrl;
  const saved = decodeURIComponent(document.cookie.match(/(?:^|; )preferred_location=([^;]+)/)?.[1] || '').toLowerCase();
  return saved in locations ? saved : '';
}

function getUrlCampaign(): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('campaign') || '';
}

// Highest-`priority` enabled rule whose condition matches wins; ties break
// by array order (first match found). `isReturning` is the ONE signal that
// must be read before getSessionId() creates a fresh id, since that call
// itself makes every subsequent read look like a returning visitor.
function resolveGreeting(rules: GreetingRule[] | undefined, isReturning: boolean): { greeting: string; welcomeMessage?: string } | null {
  if (!rules?.length) return null;
  const now = new Date();
  const hour = now.getHours();
  const today = now.toISOString().slice(0, 10);
  const branch = getUrlBranch();
  const campaign = getUrlCampaign();

  const matches = rules.filter(r => {
    if (!r.enabled) return false;
    switch (r.type) {
      case 'time_of_day':
        return r.startHour !== undefined && r.endHour !== undefined &&
          (r.startHour <= r.endHour ? hour >= r.startHour && hour < r.endHour : hour >= r.startHour || hour < r.endHour);
      case 'date_range':
        if (!r.startDate || !r.endDate || today < r.startDate || today > r.endDate) return false;
        return !r.campaignParam || r.campaignParam.toLowerCase() === campaign.toLowerCase();
      case 'returning_visitor':
        return isReturning;
      case 'new_visitor':
        return !isReturning;
      case 'branch':
        return !!r.branch && !!branch && r.branch.toLowerCase() === branch;
      default:
        return false;
    }
  });
  if (matches.length === 0) return null;

  const best = matches.reduce((a, b) => (b.priority > a.priority ? b : a));
  return { greeting: best.greeting, welcomeMessage: best.welcomeMessage };
}

// Quick actions pointing at these three paths render as an inline panel
// inside the widget instead of navigating away — better on mobile, and it
// means never losing the conversation just to book or browse offers. Any
// other admin-added quick action (a custom path) still navigates normally,
// since there's no way to know how to inline an arbitrary future page.
const INLINE_VIEWS: Record<string, View> = { '/book': 'book', '/offers': 'offers', '/skin-quiz': 'assessment' };

// A second class of quick action: instead of opening a panel or navigating
// away, these send a canned prompt straight into the conversation — same
// mechanism as clicking a Suggested Question (send(q) below). Deliberately
// phrased as open questions rather than something that forces a specific
// answer shape: "What's your doctor availability today?" has no date/time
// in it, so it won't itself match the ai-chat route's deterministic
// availability short-circuit (app/lib/ai/simpleIntents.ts) — the AI
// answers with real branch-level hours and asks which day/time, and the
// patient's natural follow-up ("tomorrow 11am") is what actually triggers
// the ₹0 real-doctor-availability answer. Same idea for "find a clinic":
// a bare request for "which locations" is inherently a listing question
// (all 4 branches), not a single named city, so it correctly goes through
// the full AI path (grounded on real location content) rather than the
// single-city clinic-info shortcut, which needs a named city to fire.
const QUICK_ACTION_PROMPTS: Record<string, string> = {
  '/chat/availability': "What's your doctor availability today?",
  '/chat/find-clinic': 'Which clinic locations do you have?',
};

function visibleQuickActions(config: AiConfig) {
  const branch = getUrlBranch();
  const branchScoped = config.quickActions.filter(a => !a.branch || a.branch.toLowerCase() === branch);
  return config.enableBooking ? branchScoped : branchScoped.filter(a => a.action !== '/book');
}

function visibleSuggestedQuestions(config: AiConfig) {
  const branch = getUrlBranch();
  const override = branch ? config.suggestedQuestionsByBranch?.[branch] : undefined;
  return override?.length ? override : config.suggestedQuestions;
}

const CARD_ICON: Record<Card['type'], any> = {
  doctor: Stethoscope, service: Sparkles, offer: Tag, result: Camera, location: MessageCircle,
};

const THEME_ACCENT: Record<AiConfig['theme'], string> = {
  luxury: 'from-primary to-[#1a4a8a]',
  minimal: 'from-gray-800 to-gray-600',
  vibrant: 'from-champagne to-[#e0891a]',
};

const CONCERNS = ['Acne & Scars', 'Hair Fall', 'Pigmentation', 'Anti-Aging', 'Unwanted Hair', 'Something else'];

function getSessionId(): { id: string; isReturning: boolean } {
  if (typeof window === 'undefined') return { id: '', isReturning: false };
  const existing = window.localStorage.getItem('ai_chat_session_id');
  if (existing) return { id: existing, isReturning: true };
  const id = (window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  window.localStorage.setItem('ai_chat_session_id', id);
  return { id, isReturning: false };
}

function CardChip({ card }: { card: Card }) {
  const Icon = CARD_ICON[card.type] || Sparkles;
  const content = (
    <div className="shrink-0 w-44 bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all p-3">
      <div className="w-7 h-7 rounded-lg bg-canvas flex items-center justify-center mb-2">
        <Icon size={13} className="text-primary" />
      </div>
      <p className="text-xs font-bold text-primary leading-snug line-clamp-2">{card.title}</p>
      {card.subtitle && <p className="text-xs text-gray-500 mt-1 line-clamp-1">{card.subtitle}</p>}
      <span className="text-xs font-semibold text-secondary flex items-center gap-0.5 mt-1.5">View <ChevronRight size={10} /></span>
    </div>
  );
  return card.href ? <Link href={card.href} target="_blank">{content}</Link> : content;
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-4 py-3">
      {[0, 1, 2].map(i => (
        <span key={i} className="w-1.5 h-1.5 rounded-full bg-primary/30 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </div>
  );
}

// Progressive lead capture — appears once, inline in the chat thread,
// right after the visitor's first real AI response (never before it, and
// never a second time this session — see the showLeadPrompt/leadCaptured
// wiring in the parent). Deliberately never blocks the conversation:
// "Skip for now" is always one tap away and the visitor can keep chatting
// immediately either way. On submit, reuses the exact same Booking shape
// (and CRM push/qualification/WhatsApp-alert pipeline) as the existing
// "Request a Callback" flow in SupportPanel below — this is the same kind
// of lead, just captured passively instead of by an explicit click.
function LeadCapturePrompt({ sessionId, accent, onDone }: { sessionId: string; accent: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!name.trim()) { setError('Please enter your name'); return; }
    if (!isValidIndianMobile(phone)) { setError(INVALID_MOBILE_MESSAGE); return; }
    setSaving(true); setError('');
    try {
      const res = await fetch('/api/ai-chat/capture-lead', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, name: name.trim(), phone, location: getUrlBranch() }),
      });
      const data = await res.json();
      if (data.success) {
        pushDataLayerEvent('ai_chat_lead_captured', { source: 'ai_chat' });
        setDone(true);
        setTimeout(onDone, 1800);
      } else {
        setError(data.message || 'Could not save — please try again.');
      }
    } catch {
      setError('Network error — please try again.');
    } finally {
      setSaving(false);
    }
  };

  const skip = async () => {
    onDone(); // dismiss immediately — never make declining feel like it costs a step
    fetch('/api/ai-chat/capture-lead', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, skipped: true }),
    }).catch(() => {});
  };

  if (done) {
    return (
      <div className="flex justify-start">
        <div className="max-w-[92%] w-full bg-green-50 border border-green-100 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-2">
          <CheckCircle size={15} className="text-green-600 shrink-0" />
          <p className="text-xs text-green-700 font-semibold">Thanks! Our team may reach out to help further.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] w-full bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-3.5">
        <p className="text-xs text-gray-600 mb-2.5">Want our team to follow up if you need anything else? Leave your name & number — totally optional.</p>
        {error && <p className="text-[11px] text-red-500 mb-2">{error}</p>}
        <div className="flex flex-col gap-2">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Your name"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary" />
          <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Phone number" type="tel"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-primary" />
          <div className="flex items-center gap-2 mt-0.5">
            <button onClick={submit} disabled={saving}
              className={`flex-1 flex items-center justify-center gap-1.5 bg-gradient-to-br ${accent} text-white text-xs font-bold py-2 rounded-xl disabled:opacity-50`}>
              {saving ? <Loader2 size={12} className="animate-spin" /> : null} Share
            </button>
            <button onClick={skip} disabled={saving} className="text-xs font-semibold text-gray-400 hover:text-gray-600 px-2">
              Skip for now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PanelHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 shrink-0">
      <button onClick={onBack} className="text-gray-500 hover:text-primary"><ArrowLeft size={16} /></button>
      <p className="text-sm font-bold text-primary">{title}</p>
    </div>
  );
}

// ── Inline Booking ──────────────────────────────────────────────────────
function BookingPanel({ onBack, accent }: { onBack: () => void; accent: string }) {
  const router = useRouter();
  // `location` is required by the /api/booking Zod schema (bookingSchema)
  // but was missing from this form entirely — every real submission
  // through the AI chat widget was failing with a raw "Invalid input:
  // expected string, received undefined" error shown straight to the
  // patient. Pre-filled from the same ?location=/?clinic= URL convention
  // getUrlBranch() already reads elsewhere in this file, so a branch-scoped
  // visitor doesn't have to pick it again.
  const [form, setForm] = useState({ name: '', phone: '', service: '', location: getDefaultBranch(), date: '', time: '', doctorId: '' });
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [bookingId, setBookingId] = useState('');
  const [error, setError] = useState('');
  // Real per-doctor availability for the exact location+date+time the user
  // has entered — see app/api/doctors/availability. Optional: the "Check &
  // Request" model doesn't require picking a doctor to submit a request
  // (the clinic can assign one when confirming), it's just a nicer,
  // honest way to show who's actually free rather than asking blind.
  const [availLoading, setAvailLoading] = useState(false);
  const [availResult, setAvailResult] = useState<{ open: boolean; reason?: string; doctors: { id: string; name: string; title: string; available: boolean }[] } | null>(null);
  // A review-before-submit step — the form's own inputs stay editable
  // right up until the real /api/booking call, matching the "Check &
  // Request" model's spirit: nothing is sent until the patient explicitly
  // confirms a real summary of what they typed, not just a generic submit
  // button.
  const [reviewing, setReviewing] = useState(false);
  const getIdempotencyKey = useIdempotencyKey();

  const selectedDoctor = availResult?.doctors.find(d => d.id === form.doctorId) || null;
  const locationName = form.location ? (locations as any)[form.location]?.name || form.location : '';

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v, ...(k !== 'doctorId' ? { doctorId: '' } : {}) }));

  useEffect(() => {
    if (!form.location || !form.date || !form.time) { setAvailResult(null); return; }
    let cancelled = false;
    setAvailLoading(true);
    // form.time is already 24-hour "HH:MM" — the native <input type="time">
    // value is always that format regardless of locale display, exactly
    // what /api/doctors/availability expects. No conversion needed here
    // (unlike the free-text chat parser, which does need one).
    fetch(`/api/doctors/availability?location=${form.location}&date=${form.date}&time=${form.time}`)
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        setAvailResult(d.success ? d : null);
        if (d.success) pushDataLayerEvent('ai_availability_checked', { source: 'ai_chat', location: form.location });
      })
      .catch(() => { if (!cancelled) setAvailResult(null); })
      .finally(() => { if (!cancelled) setAvailLoading(false); });
    return () => { cancelled = true; };
  }, [form.location, form.date, form.time]);

  const submit = async () => {
    if (!form.name.trim() || !form.phone.trim() || !form.location || !form.date || !form.time) {
      setError('Name, phone, clinic location, date, and time are required.'); return;
    }
    if (!isValidIndianMobile(form.phone)) {
      setError(INVALID_MOBILE_MESSAGE); return;
    }
    setSaving(true); setError('');
    try {
      // The field is labeled "(optional)" but /api/booking's Zod schema
      // actually requires a non-empty `service` — a real request with it
      // left blank (the label invites exactly that) failed with "Select a
      // service" every time, same class of bug as the missing-location
      // issue found earlier. Defaulting it here keeps the field honestly
      // optional for the patient without changing the server contract.
      const res = await fetch('/api/booking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': getIdempotencyKey(form),
        },
        body: JSON.stringify({ ...form, service: form.service.trim() || 'General Consultation', source: 'ai_chat' }),
      });
      const data = await res.json();
      if (data.success) {
        setBookingId(data.bookingId || '');
        trackBookingConversion({
          bookingId: data.bookingId,
          service: form.service,
          location: form.location,
          source: data.source,
          medium: data.medium,
          campaign: data.campaign,
          sourceAccount: data.sourceAccount,
          alreadyProcessed: data.alreadyProcessed,
        });
        // AI funnel event — same GTM dataLayer bridge, distinct from the
        // sitewide booking_confirmed trackBookingConversion() already
        // fires above, so Marketing Intelligence can tell an AI-chat
        // booking apart from a direct /book submission.
        pushDataLayerEvent('ai_booking_completed', { source: 'ai_chat', service: form.service || undefined });
        // Same post-booking destination as every other booking-creating
        // flow on the site (app/(public)/book/Form.tsx,
        // ConsultationFormBar.tsx) — a real Booking row now exists with
        // this exact ID. The widget's own inline "done" card (below) is
        // no longer the final state; router.push replaces the current
        // page, so it's only ever visible for the brief moment before
        // navigation completes. Fixed, genuinely static /book/success path
        // (bookingId travels via cookie, not the URL) — see
        // app/lib/bookingSuccessRedirect.ts's own comment for why.
        if (data.bookingId) goToBookingSuccess(router, data.bookingId, form.location);
        else setDone(true);
      } else setError(data.message || 'Could not book — please try again.');
    } catch { setError('Network error — please try again.'); }
    finally { setSaving(false); }
  };

  if (done) {
    // Real data only — bookingId from the actual /api/booking response,
    // doctor from the real availability check (if one was picked), map
    // link from app/data/locations.ts (the same source the public site's
    // own location pages use). Status is deliberately "request sent", not
    // "confirmed" — matches the Check & Request model; staff still
    // confirms every appointment, same as today.
    const mapUrl = form.location ? (locations as any)[form.location]?.map : null;
    return (
      <div className="flex-1 overflow-y-auto flex flex-col items-center text-center px-6 py-6 gap-4">
        <CheckCircle size={40} className="text-green-500" />
        <div>
          <p className="font-bold text-primary text-base">Request received!</p>
          <p className="text-xs text-gray-500 mt-1">Our team will call you shortly to confirm your slot.</p>
        </div>
        <div className="w-full bg-canvas border border-blue-50 rounded-2xl p-4 text-left space-y-2">
          {bookingId && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-400">Booking ID</span>
              <span className="font-mono font-bold text-primary">{bookingId}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-400">Clinic</span>
            <span className="font-semibold text-gray-700">{locationName}</span>
          </div>
          {selectedDoctor && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-400">Doctor</span>
              <span className="font-semibold text-gray-700">{selectedDoctor.name}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-400">Date</span>
            <span className="font-semibold text-gray-700">{form.date}</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-400">Time</span>
            <span className="font-semibold text-gray-700">{form.time}</span>
          </div>
        </div>
        <div className="w-full flex gap-2">
          {mapUrl && (
            <a href={mapUrl} target="_blank" rel="noopener noreferrer"
              className="flex-1 border border-gray-200 text-gray-600 text-xs font-bold px-4 py-2.5 rounded-xl text-center">Get Directions</a>
          )}
          <button onClick={onBack} className={`flex-1 bg-gradient-to-br ${accent} text-white text-xs font-bold px-4 py-2.5 rounded-xl`}>Back to Chat</button>
        </div>
      </div>
    );
  }

  if (reviewing) {
    return (
      <>
        <PanelHeader title="Confirm Your Appointment" onBack={() => setReviewing(false)} />
        <div className="flex-1 overflow-y-auto p-4">
          {error && <p className="text-xs text-red-500 bg-red-50 rounded-xl px-3 py-2 mb-3">{error}</p>}
          <div className="bg-canvas border border-blue-50 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Clinic</span>
              <span className="font-bold text-primary">{locationName}</span>
            </div>
            {form.service.trim() && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-400">Treatment</span>
                <span className="font-bold text-primary">{form.service}</span>
              </div>
            )}
            {selectedDoctor && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-400">Doctor</span>
                <span className="font-bold text-primary">{selectedDoctor.name}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Date</span>
              <span className="font-bold text-primary">{form.date}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Time</span>
              <span className="font-bold text-primary">{form.time}</span>
            </div>
          </div>
          <p className="text-[11px] text-gray-400 mt-3 text-center">This is a request — our team will call to confirm your exact slot.</p>
        </div>
        <div className="p-4 border-t border-gray-100 shrink-0 flex gap-2">
          <button onClick={() => setReviewing(false)} className="flex-1 border border-gray-200 text-gray-600 text-sm font-bold py-3 rounded-xl">Change</button>
          <button onClick={submit} disabled={saving}
            className={`flex-1 bg-gradient-to-br ${accent} text-white text-sm font-bold py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2`}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />} Confirm Booking
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <PanelHeader title="Book a Consultation" onBack={onBack} />
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {error && <p className="text-xs text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
        <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Your name"
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
        <input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="Phone number" type="tel"
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
        <input value={form.service} onChange={e => set('service', e.target.value)} placeholder="Concern / treatment (optional)"
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
        <select value={form.location} onChange={e => set('location', e.target.value)}
          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-700 bg-white">
          <option value="">Select clinic location</option>
          {Object.entries(locations).map(([slug, l]) => (
            <option key={slug} value={slug}>{l.name}</option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input value={form.date} onChange={e => set('date', e.target.value)} type="date"
            className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
          <input value={form.time} onChange={e => set('time', e.target.value)} type="time"
            className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        {/* Real doctor availability for the exact slot entered above —
            never a placeholder/fake list. Optional to pick one. */}
        {form.location && form.date && form.time && (
          <div className="pt-1">
            {availLoading ? (
              <p className="text-xs text-gray-400 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Checking real availability…</p>
            ) : !availResult ? (
              <p className="text-xs text-gray-400">Couldn&apos;t check availability — you can still submit and our team will confirm.</p>
            ) : !availResult.open ? (
              <p className="text-xs text-amber-600 bg-amber-50 rounded-xl px-3 py-2">
                {availResult.reason === 'holiday' ? "Clinic is closed that day (holiday)." : availResult.reason === 'closed_day' ? 'Clinic is closed that day.' : "We don't have hours set up for that day yet — submit and our team will confirm a time."}
              </p>
            ) : availResult.doctors.length === 0 ? (
              <p className="text-xs text-gray-400">No doctors configured at this clinic yet — submit and our team will assign one.</p>
            ) : (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-gray-500">Doctors at this time (optional — pick one, or leave blank):</p>
                {availResult.doctors.map(d => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={!d.available}
                    onClick={() => {
                      set('doctorId', form.doctorId === d.id ? '' : d.id);
                      if (form.doctorId !== d.id) pushDataLayerEvent('ai_doctor_selected', { source: 'ai_chat' });
                    }}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                      !d.available ? 'border-gray-100 bg-gray-50 opacity-50 cursor-not-allowed'
                      : form.doctorId === d.id ? 'border-primary bg-canvas' : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-primary truncate">{d.name}</p>
                      <p className="text-xs text-gray-400 truncate">{d.title}</p>
                    </div>
                    <span className={`shrink-0 text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${d.available ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                      {d.available ? 'Available' : 'Busy'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="p-4 border-t border-gray-100 shrink-0">
        <button
          onClick={() => {
            if (!form.name.trim() || !form.phone.trim() || !form.location || !form.date || !form.time) {
              setError('Name, phone, clinic location, date, and time are required.'); return;
            }
            if (!isValidIndianMobile(form.phone)) {
              setError(INVALID_MOBILE_MESSAGE); return;
            }
            setError('');
            setReviewing(true);
          }}
          className={`w-full bg-gradient-to-br ${accent} text-white text-sm font-bold py-3 rounded-xl flex items-center justify-center gap-2`}>
          <Calendar size={14} /> Review &amp; Confirm
        </button>
      </div>
    </>
  );
}

// ── Inline Offers ────────────────────────────────────────────────────────
function OffersPanel({ onBack }: { onBack: () => void }) {
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/offers').then(r => r.json()).then(d => { if (d.success) setOffers(d.data); }).finally(() => setLoading(false));
  }, []);

  return (
    <>
      <PanelHeader title="Current Offers" onBack={onBack} />
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading ? (
          <p className="text-xs text-gray-500 text-center py-8">Loading…</p>
        ) : offers.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-8">No active offers right now — check back soon!</p>
        ) : offers.map(o => (
          <div key={o._id} className="border border-gray-100 rounded-2xl p-3.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-bold text-primary leading-snug">{o.title}</p>
              {o.badge && <span className="shrink-0 text-xs font-bold bg-amber-50 text-bronze px-2 py-0.5 rounded-full whitespace-nowrap">{o.badge}</span>}
            </div>
            {o.description && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{o.description}</p>}
            {o.discountedPrice && (
              <div className="flex items-center gap-2 mt-2">
                <span className="text-xs text-gray-300 line-through flex items-center"><IndianRupee size={10} />{o.originalPrice}</span>
                <span className="text-sm font-extrabold text-primary flex items-center"><IndianRupee size={12} />{o.discountedPrice}</span>
              </div>
            )}
            {o.validUntil && (
              <p className="text-xs text-gray-400 mt-2 flex items-center gap-1">
                <Calendar size={10} /> Valid till {new Date(o.validUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            )}
          </div>
        ))}
      </div>
      {offers.length > 0 && (
        <div className="p-4 border-t border-gray-100 shrink-0">
          <Link href="/offers" className="w-full block text-center border border-gray-200 text-primary text-sm font-bold py-2.5 rounded-xl">
            View All Offers
          </Link>
        </div>
      )}
    </>
  );
}

// ── Inline Assessment concern picker ─────────────────────────────────────
function AssessmentPanel({ onBack, onPickConcern, accent }: { onBack: () => void; onPickConcern: (c: string) => void; accent: string }) {
  return (
    <>
      <PanelHeader title="Quick Clinical Assessment" onBack={onBack} />
      <div className="flex-1 overflow-y-auto p-4">
        <p className="text-xs text-gray-500 mb-3">What&apos;s your main concern? I&apos;ll give you tailored guidance right here.</p>
        <div className="grid grid-cols-2 gap-2">
          {CONCERNS.map(c => (
            <button key={c} onClick={() => onPickConcern(c)}
              className="text-xs font-semibold bg-canvas hover:bg-blue-50 border border-blue-50 text-primary px-3 py-3 rounded-xl transition text-left">
              {c}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-gray-500 mt-4 text-center">
          Want a full photo-based assessment with detailed scoring?{' '}
          <Link href="/skin-quiz" className={`font-bold bg-gradient-to-br ${accent} bg-clip-text text-transparent`}>Take the full quiz →</Link>
        </p>
      </div>
    </>
  );
}

// ── Human Support (WhatsApp / Call / Request Callback) ──────────────────
// Was previously a single WhatsApp-only pill in the quick-actions row —
// this replaces that with a dedicated panel offering all three real
// escalation paths, matching the "Human Support" state every other panel
// in this widget already has (booking, offers, assessment). The WhatsApp
// option here keeps the exact same handoff tracking (POST
// /api/ai-chat/handoff + ai_human_handoff event) the old pill already had.
function SupportPanel({ onBack, accent, whatsapp, phone, sessionId }: { onBack: () => void; accent: string; whatsapp?: string; phone?: string; sessionId: string }) {
  const router = useRouter();
  const branchWhatsApp = useBranchWhatsApp(whatsapp || '');
  const waBase = branchWhatsApp ? toWaLink(branchWhatsApp) : null;
  const waMessage = useAttributedWaText("Hi, I'd like to know more");
  const waHref = waBase
    ? `${waBase}${waBase.includes('?') ? '&' : '?'}text=${encodeURIComponent(waMessage)}`
    : null;
  // Branch number, like the WhatsApp option above; the sitewide one until known.
  const branchPhone = useBranchPhone(phone || '');
  const callHref = branchPhone ? toTelHref(branchPhone) : null;

  const [showCallbackForm, setShowCallbackForm] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', location: getDefaultBranch() });
  const getIdempotencyKey = useIdempotencyKey();
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const submitCallback = async () => {
    if (!form.name.trim() || !form.phone.trim() || !form.location) {
      setError('Name, phone, and clinic location are required.'); return;
    }
    if (!isValidIndianMobile(form.phone)) {
      setError(INVALID_MOBILE_MESSAGE); return;
    }
    setSaving(true); setError('');
    try {
      const res = await fetch('/api/booking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': getIdempotencyKey({ ...form, service: 'Callback Request' }),
        },
        body: JSON.stringify({ ...form, service: 'Callback Request', source: 'ai_chat' }),
      });
      const data = await res.json();
      if (data.success) {
        pushDataLayerEvent('ai_human_handoff', { source: 'ai_chat', method: 'callback_request' });
        // Same post-booking destination as every other booking-creating
        // flow — a callback request is still a real Booking row
        // (service: 'Callback Request'), previously created correctly but
        // with the returned bookingId silently discarded and no
        // navigation at all. Fixed, genuinely static /book/success path
        // (bookingId travels via cookie, not the URL) — see
        // app/lib/bookingSuccessRedirect.ts's own comment for why.
        if (data.bookingId) goToBookingSuccess(router, data.bookingId, form.location);
        else setDone(true);
      } else setError(data.message || 'Could not submit — please try again.');
    } catch { setError('Network error — please try again.'); }
    finally { setSaving(false); }
  };

  if (showCallbackForm) {
    if (done) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-3">
          <CheckCircle size={36} className="text-green-500" />
          <p className="font-bold text-primary text-sm">Request received!</p>
          <p className="text-xs text-gray-500">Our team will call you back shortly.</p>
          <button onClick={onBack} className={`mt-2 bg-gradient-to-br ${accent} text-white text-xs font-bold px-5 py-2.5 rounded-xl`}>Back to Chat</button>
        </div>
      );
    }
    return (
      <>
        <PanelHeader title="Request a Callback" onBack={() => setShowCallbackForm(false)} />
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {error && <p className="text-xs text-red-500 bg-red-50 rounded-xl px-3 py-2">{error}</p>}
          <input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Your name"
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
          <input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="Phone number" type="tel"
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
          <select value={form.location} onChange={e => set('location', e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-700 bg-white">
            <option value="">Preferred clinic location</option>
            {Object.entries(locations).map(([slug, l]) => (
              <option key={slug} value={slug}>{l.name}</option>
            ))}
          </select>
        </div>
        <div className="p-4 border-t border-gray-100 shrink-0">
          <button onClick={submitCallback} disabled={saving}
            className={`w-full bg-gradient-to-br ${accent} text-white text-sm font-bold py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2`}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <PhoneCall size={14} />} Request Callback
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <PanelHeader title="Talk to Our Team" onBack={onBack} />
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        <p className="text-xs text-gray-500 mb-1">Choose how you&apos;d like to reach us:</p>
        {waHref && (
          <a href={waHref} target="_blank" rel="noopener noreferrer"
            onClick={() => {
              fetch('/api/ai-chat/handoff', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId }),
              }).catch(() => {});
              pushDataLayerEvent('ai_human_handoff', { source: 'ai_chat', method: 'whatsapp' });
            }}
            className="w-full flex items-center gap-3 bg-green-50 hover:bg-green-100 border border-green-100 rounded-xl px-4 py-3.5 transition">
            <div className="w-9 h-9 rounded-full bg-green-500 text-white flex items-center justify-center shrink-0"><FaWhatsapp size={16} /></div>
            <div className="text-left min-w-0">
              <p className="text-sm font-bold text-green-800">Chat on WhatsApp</p>
              <p className="text-[11px] text-green-600">Get quick answers</p>
            </div>
            <ChevronRight size={14} className="ml-auto text-green-400 shrink-0" />
          </a>
        )}
        {callHref && (
          <a href={callHref}
            onClick={() => pushDataLayerEvent('ai_human_handoff', { source: 'ai_chat', method: 'call' })}
            className="w-full flex items-center gap-3 bg-canvas hover:bg-blue-50 border border-blue-100 rounded-xl px-4 py-3.5 transition">
            <div className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center shrink-0"><Phone size={16} /></div>
            <div className="text-left min-w-0">
              <p className="text-sm font-bold text-primary">Call Us</p>
              <p className="text-[11px] text-gray-500">{toDisplayPhone(phone)}</p>
            </div>
            <ChevronRight size={14} className="ml-auto text-gray-300 shrink-0" />
          </a>
        )}
        <button onClick={() => setShowCallbackForm(true)}
          className="w-full flex items-center gap-3 bg-amber-50 hover:bg-amber-100 border border-amber-100 rounded-xl px-4 py-3.5 transition text-left">
          <div className="w-9 h-9 rounded-full bg-champagne text-primary flex items-center justify-center shrink-0"><Users size={16} /></div>
          <div className="text-left min-w-0">
            <p className="text-sm font-bold text-amber-800">Request a Callback</p>
            <p className="text-[11px] text-amber-600">We&apos;ll call you back</p>
          </div>
          <ChevronRight size={14} className="ml-auto text-amber-400 shrink-0" />
        </button>
      </div>
    </>
  );
}

export default function AiChatWidget({ config, whatsapp, phone }: { config: AiConfig | null; whatsapp?: string; phone?: string }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [disabled, setDisabled] = useState(false);
  // Progressive lead capture — never shown before the visitor's first real
  // AI response (see app/api/ai-chat/route.ts's showLeadPrompt), and never
  // shown again once leadCaptured (true whether they shared contact info
  // OR explicitly skipped — restored from history on reload so a patient
  // who already answered isn't asked twice mid-session).
  const [showLeadPrompt, setShowLeadPrompt] = useState(false);
  const [leadCaptured, setLeadCaptured] = useState(false);
  const sessionIdRef = useRef('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadedHistory = useRef(false);
  const [resolvedGreeting, setResolvedGreeting] = useState<{ greeting: string; welcomeMessage?: string } | null>(null);
  // Branch-aware — resolves to the visitor's actual clinic's WhatsApp
  // number once their location is known, falling back to the sitewide
  // `whatsapp` prop until then. Must be called unconditionally before the
  // `!config` early return below (Rules of Hooks) — same reason
  // useAttributedWaText right after it must be too (a real
  // react-hooks/rules-of-hooks violation caught by lint, not hypothetical:
  // it was originally placed after the early return, below).
  const branchWhatsApp = useBranchWhatsApp(whatsapp || '');
  const waMessage = useAttributedWaText("Hi, I'd like to know more");

  useEffect(() => {
    const { id, isReturning } = getSessionId();
    sessionIdRef.current = id;
    setResolvedGreeting(resolveGreeting(config?.greetingRules, isReturning));
  }, [config]);

  useEffect(() => {
    if (!open || loadedHistory.current || !sessionIdRef.current) return;
    loadedHistory.current = true;
    fetch(`/api/ai-chat?sessionId=${encodeURIComponent(sessionIdRef.current)}`)
      .then(r => r.json())
      .then(d => {
        if (d.success && d.messages?.length) setMessages(d.messages);
        if (d.success && d.leadCaptured) setLeadCaptured(true);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, streaming]);

  const send = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;
    setError('');
    setInput('');
    setView('chat');
    setMessages(prev => [...prev, { role: 'user', content: trimmed }, { role: 'assistant', content: '', streaming: true }]);
    setStreaming(true);
    // No message content sent — matches this codebase's existing no-PII
    // dataLayer convention (booking_confirmed/lead_submitted etc.).
    pushDataLayerEvent('ai_message_sent', { source: 'ai_chat' });

    try {
      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // location was previously never sent — the server's vector-search
        // location filter and the new availability grounding (see
        // app/api/ai-chat/route.ts) both need it to know which branch the
        // visitor is asking about; getUrlBranch() was already computed
        // here for the widget's own quick-actions/suggested-questions
        // branch scoping, just never forwarded to the API.
        body: JSON.stringify({ sessionId: sessionIdRef.current, message: trimmed, location: getUrlBranch() }),
      });
      if (!res.body) throw new Error('No response stream');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          let evt: any;
          try { evt = JSON.parse(line); } catch { continue; }
          if (evt.type === 'delta') {
            setMessages(prev => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.role === 'assistant') last.content += evt.text;
              return next;
            });
          } else if (evt.type === 'cards') {
            setMessages(prev => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.role === 'assistant') last.cards = evt.cards;
              return next;
            });
          } else if (evt.type === 'meta') {
            setMessages(prev => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.role === 'assistant') last.createdAt = evt.createdAt;
              return next;
            });
          } else if (evt.type === 'lead_prompt') {
            setShowLeadPrompt(true);
          } else if (evt.type === 'disabled') {
            setDisabled(true);
          } else if (evt.type === 'error') {
            setError(evt.message || 'Something went wrong.');
            pushDataLayerEvent('ai_error', { source: 'ai_chat', reason: 'stream' });
          } else if (evt.type === 'done') {
            pushDataLayerEvent('ai_response_generated', { source: 'ai_chat' });
          }
        }
      }
    } catch {
      setError('Connection lost — please try again.');
      pushDataLayerEvent('ai_error', { source: 'ai_chat', reason: 'network' });
    } finally {
      setStreaming(false);
      setMessages(prev => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === 'assistant') last.streaming = false;
        return next;
      });
    }
  }, [streaming]);

  const sendFeedback = useCallback((createdAt: string, feedback: 'up' | 'down') => {
    setMessages(prev => prev.map(m => (m.createdAt === createdAt ? { ...m, feedback } : m)));
    fetch('/api/ai-chat/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: sessionIdRef.current, createdAt, feedback }),
    }).catch(() => {});
  }, []);

  if (!config || !config.enabled) return null;
  const accent = THEME_ACCENT[config.theme] || THEME_ACCENT.luxury;
  const waBase = branchWhatsApp ? toWaLink(branchWhatsApp) : null;
  const waHref = waBase
    ? `${waBase}${waBase.includes('?') ? '&' : '?'}text=${encodeURIComponent(waMessage)}`
    : null;

  const handleQuickAction = (action: string) => {
    const inline = INLINE_VIEWS[action];
    if (inline) {
      setView(inline);
      if (inline === 'book') pushDataLayerEvent('ai_booking_started', { source: 'ai_chat' });
      return;
    }
    const prompt = QUICK_ACTION_PROMPTS[action];
    if (prompt) send(prompt);
  };

  return (
    <>
      {/* Launcher */}
      <button
        onClick={() => {
          // The side effect must live outside the setOpen updater — React
          // StrictMode double-invokes updater functions in dev specifically
          // to catch impurities like this, which was firing this event
          // twice on every real single click. Reading `open` directly from
          // render scope (not via the functional updater) keeps the state
          // update itself pure and the event push a true once-per-click.
          if (open) setView('chat');
          else pushDataLayerEvent('ai_chat_opened', { source: 'ai_chat' });
          setOpen(o => !o);
        }}
        aria-label={open ? 'Close chat assistant' : 'Open chat assistant'}
        className={`fixed z-50 bottom-24 right-5 lg:bottom-6 lg:right-6 w-14 h-14 rounded-full bg-gradient-to-br ${accent} text-white shadow-[0_8px_28px_rgba(11,37,96,0.35)] flex items-center justify-center hover:scale-105 transition-transform`}
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>

      {/* Panel */}
      {open && (
        <div className="fixed z-50 bottom-40 right-5 lg:bottom-24 lg:right-6 w-[92vw] max-w-sm h-[70vh] max-h-[600px] rounded-3xl border border-white/40 bg-white/85 backdrop-blur-2xl shadow-[0_20px_60px_rgba(11,37,96,0.25)] flex flex-col overflow-hidden">

          {/* Header — hidden while in an inline sub-view, which has its own header */}
          {view === 'chat' && (
            <div className={`bg-gradient-to-br ${accent} text-white px-5 py-4 flex items-center gap-3 shrink-0`}>
              <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <Sparkles size={16} />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm leading-snug truncate">{resolvedGreeting?.greeting || config.greeting}</p>
                <p className="text-white/60 text-[11px] leading-snug truncate">{resolvedGreeting?.welcomeMessage || config.welcomeMessage}</p>
              </div>
            </div>
          )}

          {view === 'book' && <BookingPanel onBack={() => setView('chat')} accent={accent} />}
          {view === 'offers' && <OffersPanel onBack={() => setView('chat')} />}
          {view === 'support' && (
            <SupportPanel onBack={() => setView('chat')} accent={accent} whatsapp={whatsapp} phone={phone} sessionId={sessionIdRef.current} />
          )}
          {view === 'assessment' && (
            <AssessmentPanel
              onBack={() => setView('chat')}
              accent={accent}
              onPickConcern={(c) => send(`I'm concerned about ${c.toLowerCase()}. What treatments and next steps would you recommend?`)}
            />
          )}

          {view === 'chat' && (
            <>
              {/* NMC Guidelines on Ethical Advertising & Public Communication
                  (06.10.2026) require AI-generated content shown to the
                  public to carry a clear source mark disclosing it's
                  AI-generated — this is that disclosure, shown once,
                  persistently, for the whole chat surface rather than
                  repeated on every message bubble (which would be noisy
                  without being any more informative). Deliberately plain
                  text, not something a visitor could mistake for a human
                  staff member's own statement. */}
              <p className="text-xs text-gray-400 text-center px-4 pt-2 pb-1 shrink-0">
                🤖 AI-generated responses — for general guidance only, not a medical diagnosis. Call or WhatsApp us to speak with our clinical team.
              </p>

              {/* Messages */}
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                {disabled && (
                  <p className="text-xs text-gray-500 text-center py-6">The AI assistant is currently unavailable. Please call or WhatsApp us instead.</p>
                )}

                {messages.length === 0 && !disabled && (
                  <div className="space-y-2">
                    <p className="text-xs text-gray-500 px-1">Try asking:</p>
                    {visibleSuggestedQuestions(config).map((q, i) => (
                      <button key={i} onClick={() => send(q)}
                        className="w-full text-left text-xs bg-canvas hover:bg-blue-50 border border-blue-50 text-primary px-3.5 py-2.5 rounded-xl transition font-medium">
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {messages.map((m, i) => (
                  <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                    <div className={m.role === 'user' ? 'max-w-[85%]' : 'max-w-[92%] w-full'}>
                      {m.role === 'user' ? (
                        <div className={`bg-gradient-to-br ${accent} text-white text-sm px-4 py-2.5 rounded-2xl rounded-br-sm`}>{m.content}</div>
                      ) : m.streaming && !m.content ? (
                        <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm"><TypingDots /></div>
                      ) : (
                        <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-2.5">
                          <div
                            className="text-sm text-gray-700 leading-relaxed [&_p]:mb-1.5 [&_p:last-child]:mb-0 [&_strong]:text-primary [&_ul]:pl-4 [&_ul]:list-disc [&_li]:mb-0.5"
                            dangerouslySetInnerHTML={{ __html: markdownToHtml(m.content) }}
                          />
                        </div>
                      )}
                      {m.cards && m.cards.length > 0 && (
                        <div className="flex gap-2 mt-2 overflow-x-auto pb-1 scrollbar-hide">
                          {m.cards.map((c, ci) => <CardChip key={ci} card={c} />)}
                        </div>
                      )}
                      {m.role === 'assistant' && !m.streaming && m.createdAt && (
                        <div className="flex items-center gap-1.5 mt-1.5 px-1">
                          <button onClick={() => sendFeedback(m.createdAt!, 'up')}
                            className={`p-1 rounded-md transition ${m.feedback === 'up' ? 'text-green-600 bg-green-50' : 'text-gray-300 hover:text-gray-500'}`}>
                            <ThumbsUp size={11} />
                          </button>
                          <button onClick={() => sendFeedback(m.createdAt!, 'down')}
                            className={`p-1 rounded-md transition ${m.feedback === 'down' ? 'text-red-500 bg-red-50' : 'text-gray-300 hover:text-gray-500'}`}>
                            <ThumbsDown size={11} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {showLeadPrompt && !leadCaptured && !streaming && (
                  <LeadCapturePrompt sessionId={sessionIdRef.current} accent={accent} onDone={() => setLeadCaptured(true)} />
                )}

                {error && <p className="text-xs text-red-500 text-center">{error}</p>}
              </div>

              {/* Quick actions */}
              {visibleQuickActions(config).length > 0 && (
                <div className="flex gap-1.5 px-4 pb-2 overflow-x-auto scrollbar-hide shrink-0">
                  {visibleQuickActions(config).map((a, i) => (
                    INLINE_VIEWS[a.action] || QUICK_ACTION_PROMPTS[a.action] ? (
                      <button key={i} onClick={() => handleQuickAction(a.action)}
                        className="shrink-0 text-[11px] font-semibold bg-gray-50 hover:bg-gray-100 text-primary px-3 py-1.5 rounded-full border border-gray-100 transition whitespace-nowrap">
                        {a.label}
                      </button>
                    ) : (
                      <Link key={i} href={a.action}
                        className="shrink-0 text-[11px] font-semibold bg-gray-50 hover:bg-gray-100 text-primary px-3 py-1.5 rounded-full border border-gray-100 transition whitespace-nowrap">
                        {a.label}
                      </Link>
                    )
                  ))}
                  {/* Opens the dedicated Human Support panel (WhatsApp/Call/
                      Callback) — previously this pill went straight to
                      WhatsApp only; the panel now offers all three real
                      escalation paths, WhatsApp's own handoff tracking
                      (POST /api/ai-chat/handoff + ai_human_handoff event)
                      moved with it, unchanged. */}
                  {config.enableWhatsappHandoff && (waHref || phone) && (
                    <button onClick={() => setView('support')}
                      className="shrink-0 text-[11px] font-semibold bg-green-50 hover:bg-green-100 text-green-700 px-3 py-1.5 rounded-full border border-green-100 transition whitespace-nowrap">
                      💬 Talk to Our Team
                    </button>
                  )}
                </div>
              )}

              {/* Input */}
              <div className="border-t border-gray-100 p-3 flex items-center gap-2 shrink-0">
                <input
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }}
                  placeholder={disabled ? 'AI assistant unavailable' : 'Ask a question…'}
                  disabled={disabled}
                  className="flex-1 border border-gray-200 rounded-full px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-gray-50"
                />
                <button
                  onClick={() => send(input)}
                  disabled={streaming || disabled || !input.trim()}
                  className={`w-10 h-10 rounded-full bg-gradient-to-br ${accent} text-white flex items-center justify-center disabled:opacity-40 transition shrink-0`}
                >
                  {streaming ? <Loader2 size={15} className="animate-spin" /> : <Send size={14} />}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
