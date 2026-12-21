'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronUp, Plus, Trash2, Upload, Loader, Images, Info } from 'lucide-react';
import { locations } from '@/app/data/locations';
import { LINK_LABEL_DEFAULTS, linkLabelFieldValue } from '@/app/lib/homepageLinkLabels';
import { HOMEPAGE_DEFAULTS } from '@/app/lib/homepageDefaults';
import MediaGalleryModal from '@/app/admin/components/MediaGalleryModal';
import SectionList from '@/app/admin/components/builder/SectionList';
import SectionCard from '@/app/admin/components/builder/SectionCard';
import SaveTemplateModal from '@/app/admin/components/builder/SaveTemplateModal';
import LayoutEngineSectionBuilder from '@/app/admin/components/builder/LayoutEngineSectionBuilder';
import NMCComplianceHint from '@/app/admin/components/NMCComplianceHint';
import SaveBar, { useUnsavedChanges } from '@/app/admin/components/SaveBar';

// md5('home').slice(0, 24) — Home is a singleton with no Mongo document, so
// Section docs for it use this fixed, deterministic pseudo-ObjectId rather
// than a real page _id (see app/lib/layoutEngine/pseudoPageId.ts, which this
// mirrors — that helper uses Node's `crypto`, which doesn't bundle into a
// client component, so the precomputed literal is used here instead).
const HOME_PAGE_ID = '106a6c241b8797f52e1e7731';
import { CATEGORY_MAP } from '@/app/lib/serviceCategories';

// ─── Types ────────────────────────────────────────────────
// id/type mirror sectionKey — homepage sections are fixed, one-per-type slots
// (unlike Landing Pages/About's free-form lists), but keeping this shape
// structurally compatible with BuilderSection lets it reuse the same shared
// drag-and-drop SectionList/SectionCard components.
interface Section {
  _id?: string;
  id: string;
  type: string;
  sectionKey: string;
  label: string;
  order: number;
  visible: boolean;
  data: Record<string, any>;
}

// Homepage sections don't carry their own icon field (unlike Landing Pages/
// About's SECTION_LABELS) — this is purely cosmetic for the shared SectionCard.
const SECTION_ICONS: Record<string, string> = {
  topbar: '🔝',
  header: '🧭',
  hero: '🖼️',
  stats: '📊',
  trust_timeline: '🔴',
  achievements: '🏆',
  consultation_form: '📝',
  cta_strip: '📣',
  before_after: '↔️',
  services: '🩺',
  founder: '👤',
  doctors: '👨‍⚕️',
  video_academy: '🎬',
  web_stories: '📱',
  locations: '📍',
  testimonials: '💬',
  faq: '❓',
  blog: '📰',
  footer: '🔻',
};

// ─── FAQ categories ────────────────────────────────────────
// Mirrors the category groupings on the public /faqs page (app/(public)/faqs/page.tsx
// STATIC_FAQS) so an admin-authored FAQ lands in the matching section there.
const FAQ_CATEGORIES = [
  'General',
  'Skin Treatments',
  'Hair Treatments',
  'Laser Treatments',
  'Pricing & EMI',
  'Safety & Results',
  'Booking',
];

// ─── Dynamic FAQ keyword suggestions ──────────────────────
const STATIC_FAQ_SUGGESTIONS: Record<string, string[]> = {
  General: [
    'What treatments does DR Youth Clinic offer?',
    'Are your doctors certified dermatologists?',
    'Do you offer a free consultation?',
    'Can I book an appointment online?',
    'How do I choose the right treatment for me?',
  ],
  'Skin Treatments': [
    'What skin conditions do you treat?',
    'How many sessions of HydraFacial do I need?',
    'Is chemical peel safe for sensitive skin?',
    'What is the best treatment for pigmentation?',
    'How long does acne scar treatment take?',
  ],
  'Hair Treatments': [
    'Is PRP treatment effective for hair loss?',
    'How many sessions of GFC therapy do I need?',
    'What causes hair loss in women?',
    'Is hair transplant permanent?',
    'What is the difference between PRP and GFC?',
  ],
  Laser: [
    'How many laser hair removal sessions will I need?',
    'Is laser treatment safe for dark skin?',
    'Does laser hair removal hurt?',
    'What areas can be treated with laser?',
    'How long do laser hair removal results last?',
  ],
  'Pricing & EMI': [
    'How much does laser hair removal cost?',
    'Do you offer EMI or instalment payment options?',
    'Are treatment prices all-inclusive?',
    'Does insurance cover skin treatments?',
  ],
  Safety: [
    'Are treatments safe for all skin types?',
    'Is the treatment painful?',
    'What is the recovery time after treatment?',
    'How long do results last?',
    'Are there any side effects?',
  ],
};

function FAQSuggestions({
  existing,
  onAdd,
}: {
  existing: { question: string }[];
  onAdd: (question: string) => void;
}) {
  const [services, setServices] = useState<{ name: string; category: string }[]>([]);
  const [activeTab, setActiveTab] = useState('General');

  useEffect(() => {
    fetch('/api/admin/services?limit=50')
      .then((r) => r.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data)) {
          setServices(data.data.map((s: any) => ({ name: s.name, category: s.category })));
        }
      })
      .catch(() => {});
  }, []);

  const existingQuestions = new Set(existing.map((f) => f.question));

  // Build service-specific suggestions
  const serviceQuestions: string[] = services.flatMap((svc) => [
    `How many sessions does ${svc.name} require?`,
    `Is ${svc.name} safe for sensitive skin?`,
    `How long do results from ${svc.name} last?`,
  ]);

  const allSuggestions: Record<string, string[]> = {
    ...STATIC_FAQ_SUGGESTIONS,
    ...(serviceQuestions.length > 0 ? { 'By Treatment': serviceQuestions } : {}),
  };

  const tabs = Object.keys(allSuggestions);
  const current = allSuggestions[activeTab] ?? [];
  const available = current.filter((q) => !existingQuestions.has(q));

  return (
    <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
      <p className="text-xs font-bold text-[#0B2560] mb-0.5">Schema Markup Suggestions</p>
      <p className="text-[10px] text-gray-500 mb-3 leading-relaxed">
        Google shows these Q&amp;As as rich snippets in search results. Click any question to add it, then fill in your answer.
      </p>
      {/* Category tabs */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`text-[10px] px-2.5 py-1 rounded-full font-semibold transition ${
              activeTab === tab
                ? 'bg-[#0B2560] text-white'
                : 'bg-white border border-blue-200 text-[#0B2560] hover:bg-blue-100'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>
      {/* Question chips */}
      {available.length === 0 ? (
        <p className="text-[10px] text-gray-400 italic">All suggestions in this category already added.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {available.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onAdd(q)}
              className="text-[10px] bg-white border border-blue-200 text-[#0B2560] px-2.5 py-1 rounded-full hover:bg-[#0B2560] hover:text-white hover:border-[#0B2560] transition text-left"
            >
              + {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Tiny image upload widget ─────────────────────────────
function ImgField({
  label,
  value,
  onChange,
  folder = 'dr-youth-clinic/homepage',
}: {
  label: string;
  value: { url: string; publicId: string };
  onChange: (v: { url: string; publicId: string }) => void;
  folder?: string;
}) {
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [galleryOpen, setGallery]   = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    const oldPublicId = value?.publicId;
    setError('');
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', folder);
      const res  = await fetch('/api/admin/services/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      onChange({ url: json.data.secure_url, publicId: json.data.public_id });
      // Delete the replaced image from Cloudinary (fire-and-forget)
      if (oldPublicId) {
        fetch('/api/admin/media', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ publicId: oldPublicId }),
        }).catch(() => {});
      }
    } catch (e: any) {
      setError(e.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
      <div className="flex items-start gap-3">
        {value?.url ? (
          <div className="relative w-20 h-16 rounded-lg overflow-hidden border border-gray-200 shrink-0">
            <img src={value.url} alt="preview" className="w-full h-full object-cover" />
          </div>
        ) : (
          <div className="w-20 h-16 rounded-lg border-2 border-dashed border-gray-300 flex items-center justify-center shrink-0 bg-gray-50">
            <span className="text-gray-300 text-2xl">🖼️</span>
          </div>
        )}
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <input ref={inputRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
            <button type="button" onClick={() => inputRef.current?.click()}
              className="flex items-center gap-1.5 text-xs bg-[#0B2560] text-white px-3 py-1.5 rounded-lg hover:bg-[#0d2d73] transition"
              disabled={loading}>
              {loading ? <Loader size={12} className="animate-spin" /> : <Upload size={12} />}
              {loading ? 'Uploading…' : 'Upload'}
            </button>
            <button type="button" onClick={() => setGallery(true)}
              className="flex items-center gap-1.5 text-xs border border-gray-200 text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition">
              <Images size={12} className="text-[#0B2560]" />
              Gallery
            </button>
          </div>
          {value?.url && (
            <button type="button" onClick={() => onChange({ url: '', publicId: '' })}
              className="text-xs text-red-500 hover:underline block">
              Remove
            </button>
          )}
          {error && <p className="text-xs text-red-500">{error}</p>}
        </div>
      </div>
      <MediaGalleryModal
        isOpen={galleryOpen}
        onClose={() => setGallery(false)}
        onSelect={(img) => { onChange(img); setGallery(false); }}
        defaultFolder={folder}
      />
    </div>
  );
}

// ─── Generic helpers ──────────────────────────────────────
// Small labelled on/off switch used by the Quick Menu editor.
function SwitchField({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start justify-between gap-4 cursor-pointer">
      <span>
        <span className="block text-xs font-semibold text-gray-700">{label}</span>
        {hint && <span className="block text-[11px] text-gray-400">{hint}</span>}
      </span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 accent-[#0B2560]" />
    </label>
  );
}

function NumberField({ label, value, onChange, min = 0, max = 10 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-gray-600 mb-1">{label}</span>
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
    </label>
  );
}

function TextField({ label, value, onChange, multiline = false }: {
  label: string; value: string; onChange: (v: string) => void; multiline?: boolean;
}) {
  // useId(), not a slugified label — two fields on the page (in different
  // sections, both expanded at once) could otherwise share a label like
  // "Heading" and collide on the same id. React guarantees this is unique
  // per component instance and stable across re-renders/hydration.
  const id = useId();
  const cls = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560] focus:ring-1 focus:ring-[#0B2560]";
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
      {multiline
        ? <textarea id={id} rows={3} className={cls} value={value || ''} onChange={(e) => onChange(e.target.value)} />
        : <input id={id} type="text" className={cls} value={value || ''} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

function StringListField({ label, value, onChange }: {
  label: string; value: string[]; onChange: (v: string[]) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
      <div className="space-y-2">
        {(value || []).map((item, i) => (
          <div key={i} className="flex gap-2">
            <input type="text" value={item} onChange={(e) => {
              const next = [...value]; next[i] = e.target.value; onChange(next);
            }} className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-[#0B2560]" />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))}
              className="text-red-400 hover:text-red-600"><Trash2 size={14} /></button>
          </div>
        ))}
        <button type="button" onClick={() => onChange([...(value || []), ''])}
          className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline">
          <Plus size={12} /> Add item
        </button>
      </div>
    </div>
  );
}

// Generic {label, href} list editor — used for every footer column
// (Quick Links, Procedures, Patient Care) and, with `withAccent`, the
// footer's bottom-bar links (where one entry, e.g. "Plan My Journey", can
// be styled in the site's gold accent instead of the default muted style).
//
// Redesigned from a cramped Label+Href pair squeezed side by side (three
// of these used to sit in a 3-column grid inside an already-narrow
// max-w-4xl admin panel — with barely 250px per column, both text inputs
// visibly collapsed/wrapped, which is exactly what read as "confusing").
// Each row is now its own card with the two fields stacked, each with a
// real accessible label (not just a shared placeholder), and explicit
// move up/down controls — previously the only way to fix an out-of-order
// link was delete-and-retype from scratch.
function LinkListField({ label, value, onChange, withAccent = false, hint }: {
  label: string; value: Array<{ label: string; href: string; accent?: boolean }>;
  onChange: (v: Array<{ label: string; href: string; accent?: boolean }>) => void;
  withAccent?: boolean;
  hint?: string;
}) {
  const items = value || [];
  // A stable, guaranteed-valid base id for this field instance — `label`
  // itself (e.g. "Quick Links Column") isn't safe to use directly in an
  // id (spaces, and two fields could theoretically share the same
  // label text).
  const baseId = useId();
  const update = (i: number, patch: Partial<{ label: string; href: string; accent?: boolean }>) => {
    onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  };
  const move = (i: number, dir: -1 | 1) => {
    const target = i + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[i], next[target]] = [next[target], next[i]];
    onChange(next);
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-50">
        <h5 className="text-sm font-bold text-[#0B2560]">{label}</h5>
        <span className="text-[11px] font-semibold text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">
          {items.length} link{items.length !== 1 ? 's' : ''}
        </span>
      </div>
      {hint && <p className="text-[11px] text-gray-400 px-4 pt-3">{hint}</p>}
      <div className="p-4 space-y-2.5">
        {items.length === 0 && (
          <p className="text-xs text-gray-400 italic py-2">No links yet — click &ldquo;Add link&rdquo; below to add one.</p>
        )}
        {items.map((item, i) => (
          <div key={i} className="border border-gray-100 rounded-lg p-3 bg-gray-50/60">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0 grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor={`${baseId}-label-${i}`} className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
                    Link text
                  </label>
                  <input id={`${baseId}-label-${i}`} type="text" placeholder="e.g. Book Appointment" value={item.label}
                    onChange={(e) => update(i, { label: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-[#0B2560] focus:ring-1 focus:ring-[#0B2560]" />
                </div>
                <div>
                  <label htmlFor={`${baseId}-href-${i}`} className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
                    Destination
                  </label>
                  <input id={`${baseId}-href-${i}`} type="text" placeholder="/page or #anchor" value={item.href}
                    onChange={(e) => update(i, { href: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-mono bg-white focus:outline-none focus:border-[#0B2560] focus:ring-1 focus:ring-[#0B2560]" />
                </div>
              </div>
              {/* Reorder + delete — grouped together, away from the text
                  fields, so they're not mistaken for part of the input. */}
              <div className="flex flex-col items-center gap-0.5 shrink-0 pt-4">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0}
                  aria-label={`Move "${item.label || 'this link'}" up`}
                  title="Move up"
                  className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-[#0B2560] disabled:opacity-30 disabled:hover:bg-transparent transition">
                  <ChevronUp size={14} />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1}
                  aria-label={`Move "${item.label || 'this link'}" down`}
                  title="Move down"
                  className="w-6 h-6 flex items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-[#0B2560] disabled:opacity-30 disabled:hover:bg-transparent transition">
                  <ChevronDown size={14} />
                </button>
                <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))}
                  aria-label={`Delete "${item.label || 'this link'}"`}
                  title="Delete"
                  className="w-6 h-6 flex items-center justify-center rounded text-red-300 hover:bg-red-50 hover:text-red-600 transition mt-1">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            {withAccent && (
              <label className="flex items-center gap-1.5 text-[11px] text-gray-500 mt-2.5" title="Highlight this link in the site's gold accent color">
                <input type="checkbox" checked={!!item.accent} onChange={(e) => update(i, { accent: e.target.checked })}
                  className="rounded border-gray-300" />
                Highlight in gold accent
              </label>
            )}
          </div>
        ))}
        <button type="button" onClick={() => onChange([...items, { label: '', href: '', ...(withAccent ? { accent: false } : {}) }])}
          className="w-full flex items-center justify-center gap-1.5 text-xs text-[#0B2560] font-semibold border border-dashed border-gray-200 rounded-lg py-2 hover:bg-[#f6faff] hover:border-[#0B2560]/30 transition">
          <Plus size={12} /> Add link
        </button>
      </div>
    </div>
  );
}

// ─── Hero multi-slide editor ──────────────────────────────
const HERO_ACCENT_PRESETS = [
  { label: 'Blue',   value: 'from-[#f6faff] to-[#e8eff7]' },
  { label: 'Sky',    value: 'from-[#eef6ff] to-[#dcedfb]' },
  { label: 'Indigo', value: 'from-[#f0f4ff] to-[#e2eaf8]' },
  { label: 'Amber',  value: 'from-[#fffbeb] to-[#fef3c7]' },
  { label: 'Mint',   value: 'from-[#f0fdf4] to-[#dcfce7]' },
  { label: 'Rose',   value: 'from-[#fff1f2] to-[#ffe4e6]' },
];

function HeroSlidesEditor({ d, onChange }: { d: any; onChange: (data: any) => void }) {
  const slides: any[] = d.slides || [];
  const [openIdx, setOpenIdx] = useState<number | null>(slides.length > 0 ? 0 : null);

  const setSlide = (idx: number, path: string, value: any) => {
    const next = JSON.parse(JSON.stringify(d));
    if (!next.slides) next.slides = [];
    const keys = path.split('.');
    let cur: any = next.slides[idx];
    for (let i = 0; i < keys.length - 1; i++) {
      if (!cur[keys[i]]) cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
    onChange(next);
  };

  const addSlide = () => {
    const next = JSON.parse(JSON.stringify(d));
    if (!next.slides) next.slides = [];
    next.slides.push({
      badge: '', headline: '', highlightText: '', description: '',
      ctaPrimary: { text: 'Book Consultation', href: '/book' },
      ctaSecondary: { text: 'Our Services', href: '#services' },
      image: { url: '', publicId: '' },
      trustBadges: [{ icon: '✅', text: '' }],
      accentBg: HERO_ACCENT_PRESETS[0].value,
    });
    setOpenIdx(next.slides.length - 1);
    onChange(next);
  };

  const removeSlide = (idx: number) => {
    const next = JSON.parse(JSON.stringify(d));
    next.slides.splice(idx, 1);
    setOpenIdx(next.slides.length === 0 ? null : idx > 0 ? idx - 1 : 0);
    onChange(next);
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const next = JSON.parse(JSON.stringify(d));
    const target = idx + dir;
    if (target < 0 || target >= next.slides.length) return;
    [next.slides[idx], next.slides[target]] = [next.slides[target], next.slides[idx]];
    setOpenIdx(target);
    onChange(next);
  };

  const importFromFlat = () => {
    const next = JSON.parse(JSON.stringify(d));
    next.slides = [{
      badge: d.badge || '',
      headline: d.headline || '',
      highlightText: d.highlightText || '',
      description: d.description || '',
      ctaPrimary: d.ctaPrimary || { text: 'Book Consultation', href: '/book' },
      ctaSecondary: d.ctaSecondary || { text: 'Our Services', href: '#services' },
      image: d.image || { url: '', publicId: '' },
      trustBadges: d.trustBadges || [],
      accentBg: HERO_ACCENT_PRESETS[0].value,
    }];
    setOpenIdx(0);
    onChange(next);
  };

  const hasFlatData = !!(d.badge || d.headline || d.image?.url);

  if (slides.length === 0) {
    return (
      <div className="text-center py-10 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/50">
        <p className="text-3xl mb-2">🖼️</p>
        <p className="text-sm font-semibold text-gray-500 mb-1">No banner slides configured</p>
        <p className="text-xs text-gray-400 mb-4">Add slides to build a multi-banner carousel</p>
        <div className="flex gap-2 justify-center flex-wrap">
          {hasFlatData && (
            <button type="button" onClick={importFromFlat}
              className="text-xs font-semibold text-[#0B2560] border border-[#0B2560] px-4 py-2 rounded-lg hover:bg-[#0B2560]/5 transition">
              Import existing data as Slide 1
            </button>
          )}
          <button type="button" onClick={addSlide}
            className="text-xs font-semibold bg-[#0B2560] text-white px-4 py-2 rounded-lg hover:bg-[#0d2d73] transition flex items-center gap-1.5">
            <Plus size={13} /> Add First Slide
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {slides.map((slide, idx) => (
        <div key={idx} className="border border-gray-200 rounded-xl overflow-hidden">
          {/* Header row */}
          <div
            className={`flex items-center gap-3 px-4 py-3 cursor-pointer select-none transition-colors ${openIdx === idx ? 'bg-[#f0f4ff]' : 'bg-gray-50/60 hover:bg-gray-100/60'}`}
            onClick={() => setOpenIdx(openIdx === idx ? null : idx)}
          >
            {slide.image?.url ? (
              <img src={slide.image.url} alt="" className="w-10 h-8 rounded object-cover shrink-0 border border-gray-200" />
            ) : (
              <div className="w-10 h-8 rounded bg-gray-100 flex items-center justify-center text-gray-300 shrink-0 text-sm border border-gray-200">🖼️</div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#0B2560]">Slide {idx + 1}</p>
              <p className="text-xs text-gray-400 truncate">{slide.badge || slide.headline || 'Untitled slide'}</p>
            </div>
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <button type="button" onClick={() => moveSlide(idx, -1)} disabled={idx === 0} title="Move up"
                className="w-7 h-7 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200 disabled:opacity-30 transition">
                <ChevronUp size={13} />
              </button>
              <button type="button" onClick={() => moveSlide(idx, 1)} disabled={idx === slides.length - 1} title="Move down"
                className="w-7 h-7 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200 disabled:opacity-30 transition">
                <ChevronDown size={13} />
              </button>
              <button type="button" onClick={() => removeSlide(idx)} title="Delete slide"
                className="w-7 h-7 flex items-center justify-center rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition">
                <Trash2 size={13} />
              </button>
            </div>
            <div className="w-4 text-gray-400 shrink-0">
              {openIdx === idx ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </div>
          </div>

          {/* Expanded form */}
          {openIdx === idx && (
            <div className="px-4 pb-5 pt-4 space-y-4 border-t border-gray-100">
              <div className="grid sm:grid-cols-2 gap-4">
                <TextField label="Badge Text" value={slide.badge} onChange={(v) => setSlide(idx, 'badge', v)} />
                <TextField label="Highlight Text" value={slide.highlightText} onChange={(v) => setSlide(idx, 'highlightText', v)} />
              </div>
              <TextField label="Headline (use \\n for line break)" value={slide.headline} onChange={(v) => setSlide(idx, 'headline', v)} multiline />
              <TextField label="Description" value={slide.description} onChange={(v) => setSlide(idx, 'description', v)} multiline />
              <div className="grid sm:grid-cols-2 gap-4">
                <TextField label="Primary CTA Text" value={slide.ctaPrimary?.text} onChange={(v) => setSlide(idx, 'ctaPrimary.text', v)} />
                <TextField label="Primary CTA Link" value={slide.ctaPrimary?.href} onChange={(v) => setSlide(idx, 'ctaPrimary.href', v)} />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <TextField label="Secondary CTA Text" value={slide.ctaSecondary?.text} onChange={(v) => setSlide(idx, 'ctaSecondary.text', v)} />
                <TextField label="Secondary CTA Link" value={slide.ctaSecondary?.href} onChange={(v) => setSlide(idx, 'ctaSecondary.href', v)} />
              </div>

              {/* Background theme */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">Background Theme</label>
                <div className="flex flex-wrap gap-2">
                  {HERO_ACCENT_PRESETS.map((p) => (
                    <button key={p.value} type="button"
                      onClick={() => setSlide(idx, 'accentBg', p.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                        (slide.accentBg || HERO_ACCENT_PRESETS[0].value) === p.value
                          ? 'border-[#0B2560] bg-[#0B2560] text-white'
                          : 'border-gray-200 bg-gray-50 text-gray-600 hover:border-gray-400'
                      }`}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Trust badges */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">Trust Badges</label>
                <div className="space-y-2">
                  {(slide.trustBadges || []).map((b: any, bi: number) => (
                    <div key={bi} className="flex gap-2 items-center">
                      <input type="text" placeholder="Icon" value={b.icon || ''}
                        onChange={(e) => {
                          const next = JSON.parse(JSON.stringify(d));
                          next.slides[idx].trustBadges[bi].icon = e.target.value;
                          onChange(next);
                        }}
                        className="w-16 border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:border-[#0B2560]" />
                      <input type="text" placeholder="Text" value={b.text || ''}
                        onChange={(e) => {
                          const next = JSON.parse(JSON.stringify(d));
                          next.slides[idx].trustBadges[bi].text = e.target.value;
                          onChange(next);
                        }}
                        className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-[#0B2560]" />
                      <button type="button" onClick={() => {
                        const next = JSON.parse(JSON.stringify(d));
                        next.slides[idx].trustBadges.splice(bi, 1);
                        onChange(next);
                      }} className="text-red-400 hover:text-red-600 shrink-0"><Trash2 size={13} /></button>
                    </div>
                  ))}
                  <button type="button" onClick={() => {
                    const next = JSON.parse(JSON.stringify(d));
                    if (!next.slides[idx].trustBadges) next.slides[idx].trustBadges = [];
                    next.slides[idx].trustBadges.push({ icon: '✅', text: '' });
                    onChange(next);
                  }} className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline">
                    <Plus size={12} /> Add badge
                  </button>
                </div>
              </div>

              <ImgField
                label="Slide Image"
                value={slide.image || { url: '', publicId: '' }}
                onChange={(v) => setSlide(idx, 'image', v)}
              />
            </div>
          )}
        </div>
      ))}

      <button type="button" onClick={addSlide}
        className="w-full py-3 border-2 border-dashed border-gray-200 rounded-xl text-xs font-semibold text-[#0B2560] hover:border-[#0B2560]/40 hover:bg-[#f6faff] transition flex items-center justify-center gap-1.5">
        <Plus size={13} /> Add New Slide
      </button>
    </div>
  );
}

// ─── Section-specific form renderers ─────────────────────
function SectionForm({ section, onChange }: { section: Section; onChange: (data: any) => void }) {
  const d = section.data;

  // Read-only glance at each branch's own WhatsApp number, shown next to
  // the Top Bar's single fallback field so an admin doesn't have to guess
  // whether per-branch numbers are even set without leaving this screen.
  // Only the Top Bar section needs this, and only fetches once it's the
  // section actually being edited (this component re-renders once per
  // section card, so gating on section.type avoids firing it ~15x).
  const [branchNumbers, setBranchNumbers] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (section.type !== 'topbar' || branchNumbers !== null) return;
    Promise.all(
      Object.keys(locations).map((city) =>
        fetch(`/api/admin/locations/${city}`)
          .then((r) => r.json())
          .then((res) => [city, res?.data?.clinicInfo?.publicWhatsApp || ''] as const)
          .catch(() => [city, ''] as const)
      )
    ).then((entries) => setBranchNumbers(Object.fromEntries(entries)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section.type]);

  // Same read-only glance pattern as branchNumbers above — the header
  // section used to carry its own disconnected logoUrl text field (stored
  // but never actually applied to the real Navbar). Replaced with a live
  // preview of the one logo that's actually wired to the site, sourced
  // from Settings > Brand, so there's no longer a second field to confuse
  // admins into thinking it does something.
  const [liveLogoUrl, setLiveLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    if (section.type !== 'header' || liveLogoUrl !== null) return;
    fetch('/api/admin/settings')
      .then((r) => r.json())
      .then((json) => { if (json.success) setLiveLogoUrl(json.data?.brand?.logoUrl || ''); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section.type]);

  const set = (path: string, value: any) => {
    const keys = path.split('.');
    const next = JSON.parse(JSON.stringify(d));
    let cur: any = next;
    for (let i = 0; i < keys.length - 1; i++) {
      if (cur[keys[i]] === undefined) cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
    onChange(next);
  };

  const setArr = (key: string, idx: number, subKey: string, value: any) => {
    const next = JSON.parse(JSON.stringify(d));
    next[key][idx][subKey] = value;
    onChange(next);
  };

  const addArrItem = (key: string, template: any) => {
    const next = JSON.parse(JSON.stringify(d));
    next[key] = [...(next[key] || []), template];
    onChange(next);
  };

  const removeArrItem = (key: string, idx: number) => {
    const next = JSON.parse(JSON.stringify(d));
    next[key].splice(idx, 1);
    onChange(next);
  };

  switch (section.sectionKey) {
    case 'topbar':
      return (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <TextField label="Phone" value={d.phone} onChange={(v) => set('phone', v)} />
            <TextField label="Email" value={d.email} onChange={(v) => set('email', v)} />
          </div>
          <TextField label="Badge Text" value={d.badge} onChange={(v) => set('badge', v)} />
          <NMCComplianceHint text={d.badge} />
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-2">Social Links</p>
            {(d.socialLinks || []).map((s: any, i: number) => (
              <div key={i} className="flex gap-2 mb-2">
                <select value={s.platform} onChange={(e) => setArr('socialLinks', i, 'platform', e.target.value)}
                  className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm">
                  {['facebook','instagram','youtube','twitter','whatsapp'].map(p => <option key={p}>{p}</option>)}
                </select>
                <input type="url" placeholder="URL" value={s.url}
                  onChange={(e) => setArr('socialLinks', i, 'url', e.target.value)}
                  className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                <button type="button" onClick={() => removeArrItem('socialLinks', i)} className="text-red-400 hover:text-red-600">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => addArrItem('socialLinks', { platform: 'facebook', url: '#' })}
              className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline">
              <Plus size={12} /> Add social link
            </button>
            {(d.socialLinks || []).some((s: any) => s.platform === 'whatsapp') && (
              <div className="mt-3 flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2.5">
                <Info size={14} className="text-blue-500 shrink-0 mt-0.5" />
                <div className="text-xs text-blue-700 leading-relaxed">
                  <p>
                    This WhatsApp number is only the <strong>sitewide fallback</strong> — a visitor on a specific
                    branch&apos;s pages (or who&apos;s landed there before, via cookie) sees that branch&apos;s own number instead,
                    automatically. To set a different WhatsApp number per branch, edit each clinic&apos;s{' '}
                    <Link href="/admin/locations" className="underline font-semibold hover:text-blue-900">
                      Patient WhatsApp Number in Locations
                    </Link>{' '}
                    — only fill this in as the number to use everywhere else.
                  </p>
                  <div className="mt-2 pt-2 border-t border-blue-100 grid grid-cols-2 gap-x-4 gap-y-1">
                    {Object.entries(locations).map(([city, loc]) => (
                      <div key={city} className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{loc.name}</span>
                        <span className={branchNumbers?.[city] ? 'text-blue-900' : 'text-blue-400 italic'}>
                          {branchNumbers === null ? '…' : branchNumbers[city] || 'not set'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      );

    case 'header':
      return (
        <div className="space-y-4">
          <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Header/Nav is managed via the existing Navbar component. Changes here are stored but apply on next Navbar update.
          </p>
          <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5">
            {liveLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={liveLogoUrl} alt="Current site logo" className="h-8 object-contain bg-white rounded px-1.5 py-1 border border-gray-100" />
            ) : (
              <span className="text-xs text-gray-400">{liveLogoUrl === null ? 'Loading logo…' : 'Using default logo'}</span>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-700">Site logo</p>
              <p className="text-[11px] text-gray-500">Shown in the header, footer, and landing pages — updated from Settings.</p>
            </div>
            <Link
              href="/admin/settings/brand"
              className="shrink-0 text-xs font-semibold text-[#0B2560] hover:underline whitespace-nowrap"
            >
              Update logo →
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <TextField label="CTA Button Text" value={d.ctaText} onChange={(v) => set('ctaText', v)} />
            <TextField label="CTA Button Link" value={d.ctaHref} onChange={(v) => set('ctaHref', v)} />
          </div>
          <TextField label="Phone" value={d.phone} onChange={(v) => set('phone', v)} />
        </div>
      );

    case 'hero':
      return <HeroSlidesEditor d={d} onChange={onChange} />;

    case 'trust_timeline':
      return (
        <div className="space-y-4">
          <div className="rounded-xl border border-green-100 bg-green-50 p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">🔴</span>
            <p className="text-xs text-green-800">
              The numbers themselves are always live — calculated from real bookings, never editable. Only the
              labels below can be changed.
            </p>
          </div>
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Today Label" value={d.todayLabel} onChange={(v) => set('todayLabel', v)} />
          <TextField label="This Week Label" value={d.weekLabel} onChange={(v) => set('weekLabel', v)} />
          <TextField label="This Month Label" value={d.monthLabel} onChange={(v) => set('monthLabel', v)} />
        </div>
      );

    case 'stats':
      return (
        <div>
          <p className="text-xs font-semibold text-gray-600 mb-3">Stats (4 items)</p>
          <div className="space-y-3">
            {(d.stats || []).map((s: any, i: number) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-center">
                <input type="text" placeholder="Value (e.g. 25K+)" value={s.value}
                  onChange={(e) => setArr('stats', i, 'value', e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                <input type="text" placeholder="Label" value={s.label}
                  onChange={(e) => setArr('stats', i, 'label', e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                <label className="flex items-center gap-1 text-xs text-gray-500 whitespace-nowrap">
                  <input type="checkbox" checked={!!s.showStars}
                    onChange={(e) => setArr('stats', i, 'showStars', e.target.checked)} />
                  Stars
                </label>
              </div>
            ))}
            <button type="button" onClick={() => addArrItem('stats', { value: '', label: '' })}
              className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline mt-1">
              <Plus size={12} /> Add stat
            </button>
          </div>
        </div>
      );

    case 'consultation_form':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-text" value={d.subtext} onChange={(v) => set('subtext', v)} multiline />
          <TextField label="CTA Button Text" value={d.ctaText} onChange={(v) => set('ctaText', v)} />
          <StringListField label="Services (dropdown options)" value={d.services} onChange={(v) => set('services', v)} />
          <StringListField label="Cities (dropdown options)" value={d.cities} onChange={(v) => set('cities', v)} />
        </div>
      );

    case 'services':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline" value={d.subheadline} onChange={(v) => set('subheadline', v)} multiline />
          <TextField label="“Explore all” link text" value={linkLabelFieldValue(d.exploreAllText, LINK_LABEL_DEFAULTS.servicesExploreAll)} onChange={(v) => set('exploreAllText', v)} />
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1">Category Card Images</p>
            <p className="text-xs text-gray-400 mb-3">
              These 4 cards always link to the real category pages with live treatment counts —
              titles/tags/links aren&apos;t editable here. Add an optional photo per category; it renders
              behind the gradient overlay. Leave blank to keep the plain gradient + icon.
            </p>
            {Object.entries(CATEGORY_MAP).map(([slug, label]) => (
              <div key={slug} className="border border-gray-200 rounded-xl p-4 mb-3">
                <p className="text-xs font-bold text-gray-500 mb-2">{label}</p>
                <ImgField
                  label={`${label} card image (optional)`}
                  value={d.categoryImages?.[slug] || { url: '', publicId: '' }}
                  onChange={(v) => set(`categoryImages.${slug}`, v)}
                />
              </div>
            ))}
          </div>
          <div className="border border-gray-200 rounded-xl p-4 space-y-4">
            <div>
              <p className="text-xs font-bold text-gray-500">Hover Quick Menu</p>
              <p className="text-xs text-gray-400">
                On desktop, hovering a category card slides up a menu with its top services and quick actions;
                on touch devices the card shows a Book button, and tapping the card opens the category page.
              </p>
            </div>
            <SwitchField label="Enable quick menu" value={d.quickMenu?.enabled !== false} onChange={(v) => set('quickMenu.enabled', v)} />
            <SwitchField label="List services in the hover menu" hint="Real, active services for the category (Chennai slugs)." value={d.quickMenu?.showServices !== false} onChange={(v) => set('quickMenu.showServices', v)} />
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="Min services to show the list" value={d.quickMenu?.minServices ?? 2} onChange={(v) => set('quickMenu.minServices', v)} />
              <NumberField label="Max services listed" value={d.quickMenu?.maxServices ?? 4} onChange={(v) => set('quickMenu.maxServices', v)} />
            </div>
            <div className="border-t border-gray-100 pt-3 space-y-3">
              <SwitchField label="“View Details” button" hint="Goes to the category page. Shown in the desktop hover menu." value={d.quickMenu?.details?.enabled !== false} onChange={(v) => set('quickMenu.details.enabled', v)} />
              <TextField label="Details label" value={linkLabelFieldValue(d.quickMenu?.details?.label, LINK_LABEL_DEFAULTS.servicesDetails)} onChange={(v) => set('quickMenu.details.label', v)} />
              <p className="text-[11px] text-gray-400 -mt-2">{'{category}'} is replaced with each card&rsquo;s category name, e.g. &ldquo;Hair Restoration treatments&rdquo;.</p>
            </div>
            <div className="border-t border-gray-100 pt-3 space-y-3">
              <SwitchField label="“Book Appointment” button" value={d.quickMenu?.book?.enabled !== false} onChange={(v) => set('quickMenu.book.enabled', v)} />
              <div className="grid sm:grid-cols-2 gap-3">
                <TextField label="Book label" value={d.quickMenu?.book?.label} onChange={(v) => set('quickMenu.book.label', v)} />
                <TextField label="Book link (default /book)" value={d.quickMenu?.book?.href} onChange={(v) => set('quickMenu.book.href', v)} />
              </div>
            </div>
            <div className="border-t border-gray-100 pt-3 space-y-3">
              <SwitchField label="“Contact” button" value={d.quickMenu?.contact?.enabled !== false} onChange={(v) => set('quickMenu.contact.enabled', v)} />
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-gray-600 mb-1">Contact action</span>
                  <select value={d.quickMenu?.contact?.type || 'call'} onChange={(e) => set('quickMenu.contact.type', e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white">
                    <option value="call">Call (Settings → public phone)</option>
                    <option value="whatsapp">WhatsApp (Settings → public WhatsApp)</option>
                    <option value="link">Custom link</option>
                  </select>
                </label>
                <TextField label="Contact label" value={d.quickMenu?.contact?.label} onChange={(v) => set('quickMenu.contact.label', v)} />
              </div>
              {d.quickMenu?.contact?.type === 'link' && (
                <TextField label="Contact link" value={d.quickMenu?.contact?.href} onChange={(v) => set('quickMenu.contact.href', v)} />
              )}
            </div>
          </div>
          <div className="border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-bold text-gray-500 mb-3">Diagnosis Panel</p>
            <div className="space-y-3">
              <TextField label="Title" value={d.diagnosisPanel?.title} onChange={(v) => set('diagnosisPanel.title', v)} />
              <TextField label="Description" value={d.diagnosisPanel?.description} onChange={(v) => set('diagnosisPanel.description', v)} multiline />
              <div className="grid sm:grid-cols-2 gap-3">
                <TextField label="CTA Text" value={d.diagnosisPanel?.ctaText} onChange={(v) => set('diagnosisPanel.ctaText', v)} />
                <TextField label="CTA Link" value={d.diagnosisPanel?.ctaHref} onChange={(v) => set('diagnosisPanel.ctaHref', v)} />
              </div>
            </div>
          </div>
        </div>
      );

    case 'before_after':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline" value={d.subheadline} onChange={(v) => set('subheadline', v)} multiline />
          <div className="rounded-xl border border-blue-100 bg-[#f6faff] p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">📸</span>
            <div>
              <p className="text-xs font-bold text-[#0B2560] mb-1">Before / After photos are managed separately</p>
              <p className="text-xs text-gray-500 mb-2">
                Add, edit, reorder, and delete individual results (title, category, before/after images) from
                the dedicated Results page — changes there show up on <a href="/results" target="_blank" rel="noopener noreferrer" className="underline">/results</a> immediately.
              </p>
              <a href="/admin/results" className="text-xs font-semibold text-[#2A6BA8] hover:underline">
                Go to Admin → Results →
              </a>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1">Stats Row</p>
            <p className="text-[11px] text-gray-400 mb-3">
              Not shown on the homepage itself anymore (it repeated the numbers already in the Stats Bar section above it) —
              still used on the standalone <a href="/results" target="_blank" rel="noopener noreferrer" className="underline">/results</a> page.
            </p>
            <div className="space-y-3">
              {(d.stats || []).map((s: any, i: number) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-center">
                  <input type="text" placeholder="Value (e.g. 98%)" value={s.value}
                    onChange={(e) => setArr('stats', i, 'value', e.target.value)}
                    className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <input type="text" placeholder="Label" value={s.label}
                    onChange={(e) => setArr('stats', i, 'label', e.target.value)}
                    className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <button type="button" onClick={() => removeArrItem('stats', i)} className="text-red-400 hover:text-red-600"><Trash2 size={13} /></button>
                </div>
              ))}
              <button type="button" onClick={() => addArrItem('stats', { value: '', label: '' })}
                className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline mt-1">
                <Plus size={12} /> Add stat
              </button>
            </div>
          </div>
        </div>
      );

    case 'achievements':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline (optional)" value={d.subheadline} onChange={(v) => set('subheadline', v)} multiline />
          <div className="rounded-xl border border-blue-100 bg-[#f6faff] p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">🏆</span>
            <div>
              <p className="text-xs font-bold text-[#0B2560] mb-1">Badges are managed separately</p>
              <p className="text-xs text-gray-500 mb-2">
                Add, edit, reorder, and delete the actual award/accreditation badge graphics from the dedicated
                Achievements page — only the section&apos;s headline lives here.
              </p>
              <a href="/admin/achievements" className="text-xs font-semibold text-[#2A6BA8] hover:underline">
                Go to Admin → Achievements & Awards →
              </a>
            </div>
          </div>
        </div>
      );

    case 'founder':
      return (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">💡</span>
            <p className="text-xs text-amber-800">
              This section is hidden by default. Fill in the founder&apos;s real name, photo, and quote below, then
              switch it to Visible in the section list once it&apos;s ready.
            </p>
          </div>
          <TextField label="Eyebrow Label" value={d.eyebrow} onChange={(v) => set('eyebrow', v)} />
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Quote / Philosophy" value={d.quote} onChange={(v) => set('quote', v)} multiline />
          <div className="grid sm:grid-cols-2 gap-3">
            <TextField label="Founder Name" value={d.name} onChange={(v) => set('name', v)} />
            <TextField label="Title" value={d.title} onChange={(v) => set('title', v)} />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <ImgField label="Photo" value={d.photo} onChange={(v) => set('photo', v)} folder="dr-youth-clinic/homepage/founder" />
            <ImgField label="Signature (optional)" value={d.signature} onChange={(v) => set('signature', v)} folder="dr-youth-clinic/homepage/founder" />
          </div>
          <StringListField label="Credential Badges (e.g. MBBS, MD - Dermatology)" value={d.credentials} onChange={(v) => set('credentials', v)} />
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-3">Stats (optional)</p>
            <div className="space-y-3">
              {(d.stats || []).map((s: any, i: number) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-center">
                  <input type="text" placeholder="Value (e.g. 15+ Years)" value={s.value}
                    onChange={(e) => setArr('stats', i, 'value', e.target.value)}
                    className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <input type="text" placeholder="Label" value={s.label}
                    onChange={(e) => setArr('stats', i, 'label', e.target.value)}
                    className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <button type="button" onClick={() => removeArrItem('stats', i)} className="text-red-400 hover:text-red-600"><Trash2 size={14} /></button>
                </div>
              ))}
              <button type="button" onClick={() => addArrItem('stats', { value: '', label: '' })}
                className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline mt-1">
                <Plus size={12} /> Add stat
              </button>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <TextField label="CTA Button Text" value={d.ctaText} onChange={(v) => set('ctaText', v)} />
            <TextField label="CTA Link" value={d.ctaHref} onChange={(v) => set('ctaHref', v)} />
          </div>
        </div>
      );

    case 'doctors':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline" value={d.subheadline} onChange={(v) => set('subheadline', v)} multiline />
          <div className="grid sm:grid-cols-2 gap-3">
            <TextField label="View All Text" value={d.viewAllText} onChange={(v) => set('viewAllText', v)} />
            <TextField label="View All Link" value={d.viewAllHref} onChange={(v) => set('viewAllHref', v)} />
          </div>
          <div className="rounded-xl border border-blue-100 bg-[#f6faff] p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">👨‍⚕️</span>
            <div>
              <p className="text-xs font-bold text-[#0B2560] mb-1">Doctor profiles are managed separately</p>
              <p className="text-xs text-gray-500 mb-2">
                Individual doctor records (photo, bio, specializations, location) are now controlled from the
                dedicated Doctors page. They are automatically shown here filtered by the visitor&apos;s location.
              </p>
              <a href="/admin/doctors" className="text-xs font-semibold text-[#2A6BA8] hover:underline">
                Go to Admin → Doctors →
              </a>
            </div>
          </div>
        </div>
      );

    case 'locations':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline" value={d.subheadline} onChange={(v) => set('subheadline', v)} />
          <StringListField label="Cities List" value={d.cities} onChange={(v) => set('cities', v)} />
          <TextField label="Button text (below the city list)" value={linkLabelFieldValue(d.viewAllText, LINK_LABEL_DEFAULTS.locationsViewAll)} onChange={(v) => set('viewAllText', v)} />
          <p className="text-[11px] text-gray-400 -mt-2">The button opens the selected city&rsquo;s page. You can use {'{city}'} for the city name.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {/* Falls back to the real default when this section was saved
                before these two fields existed — otherwise a pre-existing
                document shows a blank input here even though the public
                site is correctly still showing "20+"/"50+" (component-level
                fallback in HomepageLocations.tsx). Saving once persists
                whichever value ends up in the field, closing the gap. */}
            <TextField label="Expert Doctors Stat (e.g. 20+)" value={d.doctorsStat ?? HOMEPAGE_DEFAULTS.locations.data.doctorsStat} onChange={(v) => set('doctorsStat', v)} />
            <TextField label="Advanced Treatments Stat (e.g. 50+)" value={d.treatmentsStat ?? HOMEPAGE_DEFAULTS.locations.data.treatmentsStat} onChange={(v) => set('treatmentsStat', v)} />
          </div>
          <div className="rounded-xl border border-blue-100 bg-[#f6faff] p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">📍</span>
            <div>
              <p className="text-xs font-bold text-[#0B2560] mb-1">Per-city details are managed separately</p>
              <p className="text-xs text-gray-500">
                Address, hours, phone, map embed, and directions for each city come live from{' '}
                <a href="/admin/locations" className="underline">Admin → Locations</a> — this block now shows
                every city as an interactive selector with its own real detail card, not a single static
                &quot;featured&quot; one.
              </p>
            </div>
          </div>
        </div>
      );

    case 'video_academy':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Subheadline" value={d.subheadline} onChange={(v) => set('subheadline', v)} />
          <p className="text-xs text-gray-400 bg-gray-50 rounded-xl px-3 py-2">
            Videos themselves are managed in Admin → Video Academy — add, categorise, and feature videos there.
          </p>
        </div>
      );

    case 'web_stories':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Subheadline" value={d.subheadline} onChange={(v) => set('subheadline', v)} />
          <TextField label="“View all” link text" value={linkLabelFieldValue(d.viewAllText, LINK_LABEL_DEFAULTS.webStoriesViewAll)} onChange={(v) => set('viewAllText', v)} />
          <div className="rounded-xl border border-blue-100 bg-[#f6faff] p-4 flex items-start gap-3">
            <span className="text-lg shrink-0">📱</span>
            <div>
              <p className="text-xs font-bold text-[#0B2560] mb-1">Stories are managed separately</p>
              <p className="text-xs text-gray-500 mb-2">
                Create, edit, and publish stories from the dedicated Web Stories builder. Featured/published
                stories appear here automatically, newest first.
              </p>
              <a href="/admin/stories" className="text-xs font-semibold text-[#2A6BA8] hover:underline">
                Go to Admin → Web Stories →
              </a>
            </div>
          </div>
        </div>
      );

    case 'cta_strip':
      return (
        <div className="space-y-6">
          {/* Rewards */}
          <div className="border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-bold text-gray-500 mb-3">Column 1 — Rewards</p>
            <div className="space-y-3">
              <TextField label="Title" value={d.rewards?.title} onChange={(v) => set('rewards.title', v)} />
              <TextField label="Subtitle" value={d.rewards?.subtitle} onChange={(v) => set('rewards.subtitle', v)} />
              <StringListField label="Features" value={d.rewards?.features}
                onChange={(v) => { const next = JSON.parse(JSON.stringify(d)); next.rewards.features = v; onChange(next); }} />
              <div className="grid sm:grid-cols-2 gap-3">
                <TextField label="CTA Text" value={d.rewards?.ctaText} onChange={(v) => set('rewards.ctaText', v)} />
                <TextField label="CTA Link" value={d.rewards?.ctaHref} onChange={(v) => set('rewards.ctaHref', v)} />
              </div>
            </div>
          </div>
          {/* Booking */}
          <div className="border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-bold text-gray-500 mb-3">Column 2 — Book Consultation</p>
            <div className="space-y-3">
              <TextField label="Title" value={d.booking?.title} onChange={(v) => set('booking.title', v)} />
              <TextField label="Description" value={d.booking?.description} onChange={(v) => set('booking.description', v)} multiline />
              <div className="grid sm:grid-cols-2 gap-3">
                <TextField label="Primary CTA Text" value={d.booking?.ctaPrimary?.text} onChange={(v) => set('booking.ctaPrimary.text', v)} />
                <TextField label="Primary CTA Link" value={d.booking?.ctaPrimary?.href} onChange={(v) => set('booking.ctaPrimary.href', v)} />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <TextField label="Secondary CTA Text" value={d.booking?.ctaSecondary?.text} onChange={(v) => set('booking.ctaSecondary.text', v)} />
                <TextField label="Secondary CTA Link" value={d.booking?.ctaSecondary?.href} onChange={(v) => set('booking.ctaSecondary.href', v)} />
              </div>
            </div>
          </div>
          {/* Why Us */}
          <div className="border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-bold text-gray-500 mb-3">Column 3 — Why Choose Us</p>
            <div className="space-y-3">
              <TextField label="Title" value={d.whyUs?.title} onChange={(v) => set('whyUs.title', v)} />
              <StringListField label="Reasons" value={d.whyUs?.reasons}
                onChange={(v) => { const next = JSON.parse(JSON.stringify(d)); next.whyUs.reasons = v; onChange(next); }} />
            </div>
          </div>
        </div>
      );

    case 'testimonials':
      return (
        <div className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-700 font-medium">
            Review content (quotes, authors, ratings) is managed in{' '}
            <a href="/admin/reviews" className="underline font-bold">Admin → Reviews</a>.
            Configure display layout here.
          </div>
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline" value={d.subheadline} onChange={(v) => set('subheadline', v)} />
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Layout</label>
            <select
              value={d.layout || 'slider'}
              onChange={(e) => set('layout', e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-full"
            >
              <option value="slider">Slider (one at a time with arrows)</option>
              <option value="grid">Grid (3-column card layout)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Number of Reviews to Show</label>
            <input
              type="number"
              min={1}
              max={50}
              value={d.displayCount ?? 6}
              onChange={(e) => set('displayCount', Number(e.target.value))}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Filter by Source (leave blank for all)</label>
            <select
              value={d.filterSource || ''}
              onChange={(e) => set('filterSource', e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-full"
            >
              <option value="">All Sources</option>
              <option value="google">Google Reviews only</option>
              <option value="manual">Manual (Verified Patient) only</option>
              <option value="video">Video Reviews only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Filter by City (leave blank for all)</label>
            <select
              value={d.filterLocation || ''}
              onChange={(e) => set('filterLocation', e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-full"
            >
              <option value="">All Cities</option>
              <option value="chennai">Chennai</option>
              <option value="bangalore">Bangalore</option>
              <option value="coimbatore">Coimbatore</option>
              <option value="kochi">Kochi</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Filter by Service (leave blank for all)</label>
            <input
              type="text"
              placeholder="e.g. Hair Restoration"
              value={d.filterService || ''}
              onChange={(e) => set('filterService', e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-full"
            />
          </div>
          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={d.showSourceBadges !== false}
                onChange={(e) => set('showSourceBadges', e.target.checked)}
                className="rounded"
              />
              <span className="text-gray-700 font-medium">Show source badges (Google / Manual / Video)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={!!d.showDate}
                onChange={(e) => set('showDate', e.target.checked)}
                className="rounded"
              />
              <span className="text-gray-700 font-medium">Show review date</span>
            </label>
          </div>
        </div>
      );

    case 'faq':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <div className="grid sm:grid-cols-2 gap-3">
            <TextField label="View All Text" value={d.viewAllText} onChange={(v) => set('viewAllText', v)} />
            <TextField label="View All Link" value={d.viewAllHref} onChange={(v) => set('viewAllHref', v)} />
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-3">FAQs</p>
            {(d.faqs || []).map((faq: any, i: number) => (
              <div key={i} className="border border-gray-200 rounded-xl p-4 mb-3">
                <div className="flex justify-between items-center mb-3">
                  <span className="text-xs font-bold text-gray-500">FAQ {i + 1}</span>
                  <button type="button" onClick={() => removeArrItem('faqs', i)} className="text-red-400 hover:text-red-600"><Trash2 size={13} /></button>
                </div>
                <div className="space-y-2">
                  <input type="text" placeholder="Question" value={faq.question}
                    onChange={(e) => setArr('faqs', i, 'question', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <textarea rows={3} placeholder="Answer" value={faq.answer}
                    onChange={(e) => setArr('faqs', i, 'answer', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <select value={faq.category || 'General'}
                    onChange={(e) => setArr('faqs', i, 'category', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white">
                    {FAQ_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  <p className="text-[10px] text-gray-400">
                    Every question here shows on the homepage FAQ block, in this order. Category decides which section it appears under on the /faqs page.
                  </p>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => addArrItem('faqs', { question: '', answer: '', category: 'General' })}
              className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline">
              <Plus size={12} /> Add FAQ
            </button>
          </div>

          {/* ── FAQ keyword suggestions (dynamic) ── */}
          <FAQSuggestions
            existing={d.faqs || []}
            onAdd={(q) => addArrItem('faqs', { question: q, answer: '', category: 'General' })}
          />
        </div>
      );

    case 'blog':
      return (
        <div className="space-y-4">
          <TextField label="Headline" value={d.headline} onChange={(v) => set('headline', v)} />
          <TextField label="Sub-headline" value={d.subheadline} onChange={(v) => set('subheadline', v)} />
          <TextField label="“View all” link text" value={linkLabelFieldValue(d.viewAllText, LINK_LABEL_DEFAULTS.blogViewAll)} onChange={(v) => set('viewAllText', v)} />
          <div>
            <p className="text-xs font-semibold text-gray-600 mb-3">Blog Posts (max 3 shown)</p>
            {(d.posts || []).map((post: any, i: number) => (
              <div key={i} className="border border-gray-200 rounded-xl p-4 mb-3">
                <div className="flex justify-between items-center mb-3">
                  <span className="text-xs font-bold text-gray-500">Post {i + 1}</span>
                  <button type="button" onClick={() => removeArrItem('posts', i)} className="text-red-400 hover:text-red-600"><Trash2 size={13} /></button>
                </div>
                <div className="space-y-2">
                  <div className="grid sm:grid-cols-2 gap-2">
                    <input type="text" placeholder="Category" value={post.category}
                      onChange={(e) => setArr('posts', i, 'category', e.target.value)}
                      className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                    <input type="text" placeholder="Read time (e.g. 5 min read)" value={post.readTime}
                      onChange={(e) => setArr('posts', i, 'readTime', e.target.value)}
                      className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  </div>
                  <input type="text" placeholder="Title" value={post.title}
                    onChange={(e) => setArr('posts', i, 'title', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <textarea rows={2} placeholder="Excerpt" value={post.excerpt}
                    onChange={(e) => setArr('posts', i, 'excerpt', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  <div className="grid sm:grid-cols-2 gap-2">
                    <input type="text" placeholder="Date" value={post.date}
                      onChange={(e) => setArr('posts', i, 'date', e.target.value)}
                      className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                    <input type="url" placeholder="Post URL" value={post.href}
                      onChange={(e) => setArr('posts', i, 'href', e.target.value)}
                      className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm" />
                  </div>
                  <ImgField label="Featured Image" value={post.image}
                    onChange={(v) => { const next = JSON.parse(JSON.stringify(d)); next.posts[i].image = v; onChange(next); }} />
                </div>
              </div>
            ))}
            <button type="button" onClick={() => addArrItem('posts', { category: '', title: '', excerpt: '', date: '', readTime: '', href: '#', image: { url: '', publicId: '' } })}
              className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline">
              <Plus size={12} /> Add post
            </button>
          </div>
        </div>
      );

    case 'footer':
      // Redesigned for readability — the three link-list columns used to
      // sit side by side in a 3-column grid inside this already-narrow
      // (max-w-4xl) panel, leaving each Label+Href pair well under 150px
      // to work with; on a normal screen this visibly collapsed/wrapped,
      // which is exactly what read as confusing. Each subsection is now
      // its own clearly-labeled, full-width card instead — more vertical
      // scroll, but every field is actually legible and each link row has
      // real (not just placeholder) accessible labels. See LinkListField's
      // own comment for the per-row redesign.
      return (
        <div className="space-y-5">
          <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
            Every column, link, and the bottom bar below are live on the real site footer — nothing here is
            hardcoded. Social icons are intentionally not shown in the footer (they&apos;re already in the top bar).
          </p>

          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-4">
            <h5 className="text-sm font-bold text-[#0B2560]">Brand</h5>
            <TextField label="Tagline" value={d.tagline} onChange={(v) => set('tagline', v)} multiline />
            <TextField label="Copyright Text" value={d.copyright} onChange={(v) => set('copyright', v)} />
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-4">
            <h5 className="text-sm font-bold text-[#0B2560]">Column Headings</h5>
            <div className="grid sm:grid-cols-2 gap-4">
              <TextField label="Quick Links" value={d.quickLinksHeading} onChange={(v) => set('quickLinksHeading', v)} />
              <TextField label="Procedures" value={d.proceduresHeading} onChange={(v) => set('proceduresHeading', v)} />
              <TextField label="Patient Care" value={d.patientCareHeading} onChange={(v) => set('patientCareHeading', v)} />
              <TextField label="Contact" value={d.contactHeading} onChange={(v) => set('contactHeading', v)} />
            </div>
          </div>

          <LinkListField
            label="Quick Links Column"
            value={d.quickLinks}
            onChange={(v) => set('quickLinks', v)}
            hint={'Use /#services or /#contact as the destination for an automatic, branch-aware link — it resolves to the visitor’s own city (e.g. /chennai/services) instead of one fixed city.'}
          />
          <LinkListField
            label="Procedures Column"
            value={d.procedures}
            onChange={(v) => set('procedures', v)}
            hint={'Same /#services convention as Quick Links — each procedure name maps to its own treatment category automatically.'}
          />
          <LinkListField label="Patient Care Column" value={d.patientCare} onChange={(v) => set('patientCare', v)} />

          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <h5 className="text-sm font-bold text-[#0B2560] mb-4">Contact Info</h5>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <TextField label="Address" value={d.contact?.address} onChange={(v) => set('contact.address', v)} multiline />
              </div>
              <TextField label="Phone" value={d.contact?.phone} onChange={(v) => set('contact.phone', v)} />
              <TextField label="Email" value={d.contact?.email} onChange={(v) => set('contact.email', v)} />
            </div>
          </div>

          {/* Same fallback reasoning as the Locations stats above — a
              section saved before this field existed shows the real live
              defaults here rather than an empty list. */}
          <LinkListField
            label="Bottom Bar Links"
            value={d.bottomLinks ?? HOMEPAGE_DEFAULTS.footer.data.bottomLinks}
            onChange={(v) => set('bottomLinks', v)}
            withAccent
          />
        </div>
      );

    default:
      return <p className="text-sm text-gray-400">No editor for this section yet.</p>;
  }
}

// ─── Main Admin Builder ───────────────────────────────────
export default function HomepageBuilderPage() {
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const { dirty, markSaved } = useUnsavedChanges(sections, !loading);

  // Section templates ("Save as Template" only — homepage sections are fixed
  // one-per-type slots, so there's no generic "Insert Template" here the way
  // Landing Pages/About have it).
  const [templateModalIdx, setTemplateModalIdx] = useState<number | null>(null);

  // Content Layout Engine — site-wide opt-in (Home has no per-record model
  // to hang a flag off, unlike Service/Blog/LandingPage).
  const [layoutEngineEnabled, setLayoutEngineEnabled] = useState(false);
  useEffect(() => {
    fetch('/api/admin/settings')
      .then((r) => r.json())
      .then((json) => { if (json.success) setLayoutEngineEnabled(!!json.data?.homepageLayoutEngineEnabled); })
      .catch(() => {});
  }, []);
  const toggleLayoutEngine = async () => {
    const next = !layoutEngineEnabled;
    setLayoutEngineEnabled(next);
    await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ homepageLayoutEngineEnabled: next }),
    });
  };

  // Fetch sections
  useEffect(() => {
    fetch('/api/admin/homepage')
      .then((r) => r.json())
      .then((json) => {
        if (json.success) {
          setSections(json.sections.map((s: any) => ({ ...s, id: s.sectionKey, type: s.sectionKey })));
        }
      })
      .catch(() => setError('Failed to load sections'))
      .finally(() => setLoading(false));
  }, []);

  // Toggle visibility
  const toggleVisible = (i: number) => {
    setSections((prev) => {
      const next = [...prev];
      next[i] = { ...next[i], visible: !next[i].visible };
      return next;
    });
  };

  // Update section data
  const updateData = (i: number, data: any) => {
    setSections((prev) => {
      const next = [...prev];
      next[i] = { ...next[i], data };
      return next;
    });
  };

  // Drag-to-reorder
  const handleReorder = (next: Section[]) => {
    setSections(next.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const saveSectionAsTemplate = async (name: string) => {
    if (templateModalIdx === null) return;
    const section = sections[templateModalIdx];
    const res = await fetch('/api/admin/section-templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        type: section.sectionKey,
        icon: SECTION_ICONS[section.sectionKey] || '📄',
        data: section.data,
        sourceSystem: 'homepage',
      }),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'Failed to save template');
  };

  // Save & Publish
  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSaved(false);
    const sent = sections;
    try {
      const payload = sections.map((s, idx) => ({ ...s, order: idx + 1 }));
      const res = await fetch('/api/admin/homepage', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sections: payload }),
      });
      const json = await res.json().catch(() => ({} as any));
      if (!res.ok || !json.success) throw new Error(json.message || `Save failed (error ${res.status})`);
      markSaved(sent);

      // Trigger ISR revalidation
      await fetch('/api/admin/homepage/revalidate', { method: 'POST' });

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: any) {
      setError(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader className="animate-spin text-[#0B2560]" size={32} />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* HEADER — sticky, so Save & Publish is always in reach */}
      <SaveBar
        title="Homepage Builder"
        subtitle="Drag sections to reorder • Toggle visibility • Edit content • Save & Publish"
        dirty={dirty}
        saving={saving}
        saved={saved}
        error={error}
        onSave={handleSave}
        label="💾 Save & Publish"
        savingLabel="Publishing…"
        savedText="Published ✓ live within a few minutes"
      />

      {/* SECTION CARDS */}
      <SectionList
        sections={sections}
        onReorder={handleReorder}
        renderSection={(section, i, dragControls) => (
          <SectionCard
            section={section}
            label={section.label}
            icon={SECTION_ICONS[section.sectionKey] || '📄'}
            dragControls={dragControls}
            onToggleVisible={() => toggleVisible(i)}
            onSaveAsTemplate={() => setTemplateModalIdx(i)}
          >
            <SectionForm
              section={section}
              onChange={(data) => updateData(i, data)}
            />
          </SectionCard>
        )}
      />

      <SaveTemplateModal
        isOpen={templateModalIdx !== null}
        onClose={() => setTemplateModalIdx(null)}
        onSave={saveSectionAsTemplate}
        defaultName={templateModalIdx !== null ? sections[templateModalIdx].label : ''}
      />

      {/* Content Layout Engine — additive extra sections, rendered after
          everything above, before the still-hardcoded VideoReelsSection. */}
      <div className="mt-8 pt-6 border-t border-gray-100">
        <label className="flex items-center gap-3 cursor-pointer">
          <div
            onClick={toggleLayoutEngine}
            className="rounded-full transition-colors shrink-0"
            style={{ width: '40px', height: '22px', background: layoutEngineEnabled ? '#0B2560' : '#d1d5db' }}
          >
            <div
              className="bg-white rounded-full shadow transition-transform"
              style={{ width: '18px', height: '18px', margin: '2px', transform: layoutEngineEnabled ? 'translateX(18px)' : 'translateX(0)' }}
            />
          </div>
          <span className="font-bold text-[#0B2560] text-sm">Content Layout Engine sections</span>
        </label>
        <p className="text-xs text-gray-500 mt-1">
          Adds extra registry sections after the sections above, before the hardcoded &quot;Watch &amp; Learn&quot; row.
        </p>
        {layoutEngineEnabled && (
          <div className="mt-4">
            <LayoutEngineSectionBuilder
              pageType="home"
              pageId={HOME_PAGE_ID}
              zones={[{ name: 'main', label: 'Main Content' }]}
            />
          </div>
        )}
      </div>

      {/* BOTTOM SAVE */}
      <div className="mt-6 flex items-center justify-end gap-3">
        {error && <span role="alert" className="text-xs font-semibold text-red-600">{error}</span>}
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 bg-[#0B2560] text-white px-8 py-3 rounded-xl font-semibold hover:bg-[#0d2d73] transition disabled:opacity-60"
        >
          {saving ? <Loader size={16} className="animate-spin" /> : null}
          {saving ? 'Publishing…' : '💾 Save & Publish'}
        </button>
      </div>
    </div>
  );
}
