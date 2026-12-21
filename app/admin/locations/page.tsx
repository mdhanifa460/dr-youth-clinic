'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Upload, Trash2, Plus, Loader, CheckCircle, Eye, EyeOff,
  GripVertical, ImageIcon, MapPin, ExternalLink, Images,
} from 'lucide-react';
import Image from 'next/image';
import { CLOUD_FOLDERS } from '@/app/lib/cloudinary-url';
import { locations } from '@/app/data/locations';
import MediaGalleryModal from '@/app/admin/components/MediaGalleryModal';
import LayoutEngineSectionBuilder from '@/app/admin/components/builder/LayoutEngineSectionBuilder';
import FocalPointPicker from '@/app/admin/components/FocalPointPicker';
import LocationBannersPanel from '@/app/admin/components/LocationBannersPanel';
import LocationPageSeoPanel, { EMPTY_LOCATION_SEO } from '@/app/admin/components/LocationPageSeoPanel';
import LocationHeroPanel, { EMPTY_LOCATION_HERO } from '@/app/admin/components/LocationHeroPanel';

const CITIES = [
  { key: 'chennai',    label: 'Chennai' },
  { key: 'bangalore',  label: 'Bangalore' },
  { key: 'coimbatore', label: 'Coimbatore' },
  { key: 'kochi',      label: 'Kochi' },
];

// md5(city).slice(0, 24) per city — Location pages have no Mongo document
// with a real _id (locations.ts is static data), so Section docs use this
// fixed, deterministic pseudo-ObjectId instead (mirrors
// app/lib/layoutEngine/pseudoPageId.ts, which uses Node's `crypto` and so
// can't bundle into this client component — hence the precomputed literals).
const LOCATION_PAGE_IDS: Record<string, string> = {
  chennai: '53481967fe31ef682a32dd20',
  bangalore: '60c7d514e20cc1bfe2d9a931',
  coimbatore: 'd87cb84b382366b717550457',
  kochi: '5990e6d6a8b733e3fef3d86b',
};

const DAYS_OF_WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

const TREATMENTS = [
  'Hair Restoration', 'PRP Therapy', 'GFC Therapy', 'Hair Transplant',
  'Skin Rejuvenation', 'Acne Treatment', 'Laser Hair Removal',
  'Laser Skin Treatment', 'Chemical Peel', 'Anti-Aging', 'Scar Treatment',
  'Pigmentation', 'Other',
];

// ── Tiny image upload field ───────────────────────────────────────────────────
function ImgUpload({
  value,
  onChange,
  folder,
  label,
  aspect = '16/9',
}: {
  value: { publicId: string; url: string };
  onChange: (v: { publicId: string; url: string }) => void;
  folder: string;
  label: string;
  aspect?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [galleryOpen, setGalleryOpen] = useState(false);

  const upload = async (file: File) => {
    setErr('');
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', folder);
      const res = await fetch('/api/admin/services/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      onChange({ url: json.data.secure_url, publicId: json.data.public_id });
    } catch (e: any) {
      setErr(e.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <p className="text-xs font-semibold text-gray-600 mb-1.5">{label}</p>
      <div
        onClick={() => !loading && ref.current?.click()}
        className={`relative rounded-xl border-2 border-dashed transition cursor-pointer group overflow-hidden ${
          value?.url ? 'border-transparent' : 'border-gray-200 hover:border-[#0B2560]/40'
        }`}
        style={{ aspectRatio: aspect }}
      >
        {value?.url ? (
          <>
            <Image src={value.url} alt={label} fill className="object-cover" />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100">
              <button type="button" onClick={(e) => { e.stopPropagation(); onChange({ publicId: '', url: '' }); }}
                className="bg-red-500 text-white p-1.5 rounded-lg shadow"><Trash2 size={13} /></button>
              <span className="bg-white text-[#0B2560] text-xs font-semibold px-3 py-1.5 rounded-lg shadow flex items-center gap-1">
                <Upload size={11} /> Replace
              </span>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gray-50">
            {loading
              ? <Loader size={22} className="animate-spin text-[#0B2560]" />
              : <><ImageIcon size={22} className="text-gray-300" /><span className="text-xs text-gray-400 font-medium">Click to upload</span></>}
          </div>
        )}
        <input ref={ref} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <button type="button" onClick={(e) => { e.stopPropagation(); setGalleryOpen(true); }}
          className="flex items-center gap-1 text-xs border border-gray-200 text-gray-600 px-2.5 py-1 rounded-lg hover:bg-gray-50 transition">
          <Images size={11} className="text-[#0B2560]" /> Choose from Media Library
        </button>
      </div>
      {err && <p className="text-xs text-red-500 mt-1">{err}</p>}
      <MediaGalleryModal
        isOpen={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onSelect={(img) => { onChange(img); setGalleryOpen(false); }}
        defaultFolder={folder}
      />
    </div>
  );
}

// ── Before/After pair editor ──────────────────────────────────────────────────
function PairEditor({
  pair,
  city,
  idx,
  onChange,
  onRemove,
}: {
  pair: any;
  city: string;
  idx: number;
  onChange: (p: any) => void;
  onRemove: () => void;
}) {
  const folder = CLOUD_FOLDERS.locationResults(city);

  return (
    <div className={`border rounded-2xl p-5 space-y-4 ${pair.isVisible ? 'border-gray-100 bg-white' : 'border-dashed border-gray-200 opacity-60 bg-gray-50'}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <GripVertical size={14} className="text-gray-300 cursor-grab" />
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wide">Pair {idx + 1}</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onChange({ ...pair, isVisible: !pair.isVisible })}
            className="text-gray-300 hover:text-[#0B2560] transition">
            {pair.isVisible ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
          <button type="button" onClick={onRemove} className="text-gray-300 hover:text-red-500 transition">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Title</label>
          <input value={pair.title} onChange={(e) => onChange({ ...pair, title: e.target.value })}
            placeholder="e.g. Acne Therapy & Scar Solution"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Treatment Type</label>
          <select value={pair.treatment} onChange={(e) => onChange({ ...pair, treatment: e.target.value })}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]">
            <option value="">Select treatment…</option>
            {TREATMENTS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-gray-600 mb-1">Description (optional)</label>
        <textarea rows={2} value={pair.description} onChange={(e) => onChange({ ...pair, description: e.target.value })}
          placeholder="Brief description of the result…"
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:border-[#0B2560]" />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <ImgUpload
          label="Before Image"
          value={pair.before}
          onChange={(v) => onChange({ ...pair, before: v })}
          folder={folder}
          aspect="4/3"
        />
        <ImgUpload
          label="After Image"
          value={pair.after}
          onChange={(v) => onChange({ ...pair, after: v })}
          folder={folder}
          aspect="4/3"
        />
      </div>
    </div>
  );
}

// ── Gallery image editor ──────────────────────────────────────────────────────
function GalleryItem({
  item,
  city,
  idx,
  onChange,
  onRemove,
}: {
  item: any;
  city: string;
  idx: number;
  onChange: (v: any) => void;
  onRemove: () => void;
}) {
  const folder = CLOUD_FOLDERS.locationPhotos(city);

  return (
    <div className={`border rounded-2xl p-4 space-y-3 ${item.isVisible ? 'border-gray-100 bg-white' : 'border-dashed border-gray-200 opacity-60 bg-gray-50'}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-gray-400">Photo {idx + 1}</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onChange({ ...item, isVisible: !item.isVisible })}
            className="text-gray-300 hover:text-[#0B2560] transition">
            {item.isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          <button type="button" onClick={onRemove} className="text-gray-300 hover:text-red-500 transition">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <ImgUpload
        label=""
        value={{ publicId: item.publicId, url: item.url }}
        onChange={(v) => onChange({ ...item, ...v })}
        folder={folder}
        aspect="1/1"
      />
      {item.url && (
        <FocalPointPicker
          imageUrl={item.url}
          aspectRatio="1/1"
          value={item.focalPoint}
          onChange={(fp) => onChange({ ...item, focalPoint: fp })}
        />
      )}
      <input value={item.caption} onChange={(e) => onChange({ ...item, caption: e.target.value })}
        placeholder="Caption (optional)"
        className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-[#0B2560]" />
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function LocationsAdminPage() {
  const [city, setCity] = useState('chennai');
  const EMPTY_CLINIC_INFO = {
    address: '', phone: '', publicWhatsApp: '', whatsappNotifyNumber: '', whatsappSenderPhoneNumberId: '',
    hours: [{ day: 'Monday - Saturday', hours: '' }, { day: 'Sunday', hours: 'Closed' }],
    operatingHours: DAYS_OF_WEEK.map((day) => ({ day, isOpen: day !== 'sunday', openTime: '09:00', closeTime: '19:00' })),
    holidays: [] as { date: string; label: string }[],
    bookingRules: {
      consultationDuration: undefined, consultationFee: undefined, requirePhone: undefined,
      dailyAppointmentCapacity: undefined, bookingEnabled: undefined, sameDayBookingEnabled: undefined, advanceBookingDays: undefined,
    } as any,
    slotConfig: { slotDurationMinutes: 30, availableTimes: [] as string[] },
    timezone: 'Asia/Kolkata',
    languages: [] as string[],
    rating: 0, reviewCount: 0, serviceCount: 0, doctorCount: 0,
    description: '', specialties: [] as string[], whyUs: [] as { icon: string; title: string; desc: string }[],
  };

  const [data, setData] = useState<any>({
    heroImage: { publicId: '', url: '' },
    googleMapsUrl: '',
    mapEmbedUrl: '',
    clinicInfo: EMPTY_CLINIC_INFO,
    beforeAfterPairs: [],
    galleryImages: [],
    localDoctors: [],
    layoutEngineEnabled: false,
    seo: EMPTY_LOCATION_SEO,
    hero: EMPTY_LOCATION_HERO,
  });
  // ?city=bangalore (e.g. coming back from the banner editor) opens that tab.
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('city');
    if (c && CITIES.some((x) => x.key === c)) setCity(c);
  }, []);
  const WHY_US_ICONS = [
    { key: 'flask', label: 'Flask — Research' },
    { key: 'shield', label: 'Shield — Safety' },
    { key: 'user', label: 'User — Personalised Care' },
    { key: 'stethoscope', label: 'Stethoscope' },
    { key: 'badge', label: 'Badge Check' },
  ];
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  // The form as last loaded or saved; anything different is unsaved work.
  const [savedJson, setSavedJson] = useState('');
  const dirty = useMemo(
    () => !loading && savedJson !== '' && JSON.stringify(data) !== savedJson,
    [data, savedJson, loading],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Switching tabs quickly (or ?city= switching away from the default) can
  // leave an older city's request in flight; its late response must never
  // fill this city's form, or "Save" would write it into the wrong city.
  const currentCity = useRef(city);
  currentCity.current = city;

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`/api/admin/locations/${city}`);
      const json = await res.json();
      if (currentCity.current !== city) return;
      const loc  = locations[city];                       // static fallback
      const db   = json.success ? json.data : null;
      const dci  = db?.clinicInfo;

      const next = {
        heroImage:        db?.heroImage       || { publicId: '', url: '' },
        googleMapsUrl:    db?.googleMapsUrl    || loc?.map  || '',
        mapEmbedUrl:      db?.mapEmbedUrl      || loc?.map  || '',
        clinicInfo: {
          address:      dci?.address      || loc?.address      || '',
          phone:        dci?.phone        || loc?.phone        || '',
          publicWhatsApp: dci?.publicWhatsApp || '',
          whatsappNotifyNumber: dci?.whatsappNotifyNumber || '',
          whatsappSenderPhoneNumberId: dci?.whatsappSenderPhoneNumberId || '',
          hours:        dci?.hours?.length ? dci.hours : (loc?.hours ?? EMPTY_CLINIC_INFO.hours),
          operatingHours: dci?.operatingHours?.length ? dci.operatingHours : EMPTY_CLINIC_INFO.operatingHours,
          holidays:     dci?.holidays || [],
          bookingRules: dci?.bookingRules || EMPTY_CLINIC_INFO.bookingRules,
          slotConfig:   dci?.slotConfig || EMPTY_CLINIC_INFO.slotConfig,
          timezone:     dci?.timezone || EMPTY_CLINIC_INFO.timezone,
          languages:    dci?.languages || [],
          rating:       dci?.rating       ?? 0,
          reviewCount:  dci?.reviewCount  ?? 0,
          serviceCount: dci?.serviceCount ?? 0,
          doctorCount:  dci?.doctorCount  ?? 0,
          description:  dci?.description  || loc?.description  || '',
          specialties:  dci?.specialties?.length ? dci.specialties : (loc?.specialties ?? []),
          whyUs:        dci?.whyUs?.length ? dci.whyUs : [],
        },
        beforeAfterPairs: db?.beforeAfterPairs || [],
        galleryImages:    db?.galleryImages    || [],
        localDoctors:     db?.localDoctors     || [],
        layoutEngineEnabled: !!db?.layoutEngineEnabled,
        seo: {
          metaTitle:       db?.seo?.metaTitle       || '',
          metaDescription: db?.seo?.metaDescription || '',
          keywords:        db?.seo?.keywords        || [],
          ogImage:         db?.seo?.ogImage?.url ? db.seo.ogImage : { publicId: '', url: '' },
          noindex:         !!db?.seo?.noindex,
        },
        hero: { ...EMPTY_LOCATION_HERO, ...(db?.hero || {}) },
      };
      setData(next);
      setSavedJson(JSON.stringify(next));
    } catch {}
    setLoading(false);
  }, [city]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setSaveError('');
    const sentJson = JSON.stringify(data);
    try {
      const res = await fetch(`/api/admin/locations/${city}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: sentJson,
      });
      const json = await res.json().catch(() => ({} as any));
      // Only a confirmed save counts; before, a failed save still said "Saved!".
      if (!res.ok || json?.success === false) {
        throw new Error(json?.message || `Save failed (error ${res.status})`);
      }
      setSavedJson(sentJson);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: any) {
      setSaveError(e?.message && !/fetch/i.test(e.message) ? e.message : 'Save failed. Check your connection and try again.');
    }
    setSaving(false);
  };

  const switchCity = (next: string) => {
    if (next === city) return;
    if (dirty && !window.confirm(`You have unsaved changes for ${CITIES.find((c) => c.key === city)?.label ?? city}. Leave without saving?`)) return;
    setSaveError('');
    setSaved(false);
    setCity(next);
  };

  const addPair = () =>
    setData((d: any) => ({
      ...d,
      beforeAfterPairs: [
        ...d.beforeAfterPairs,
        {
          title: '', treatment: '', description: '',
          before: { publicId: '', url: '' },
          after:  { publicId: '', url: '' },
          isVisible: true,
          displayOrder: d.beforeAfterPairs.length,
        },
      ],
    }));

  const updatePair = (i: number, p: any) =>
    setData((d: any) => {
      const arr = [...d.beforeAfterPairs];
      arr[i] = p;
      return { ...d, beforeAfterPairs: arr };
    });

  const removePair = (i: number) =>
    setData((d: any) => ({ ...d, beforeAfterPairs: d.beforeAfterPairs.filter((_: any, idx: number) => idx !== i) }));

  const addGallery = () =>
    setData((d: any) => ({
      ...d,
      galleryImages: [
        ...d.galleryImages,
        { publicId: '', url: '', caption: '', isVisible: true, displayOrder: d.galleryImages.length },
      ],
    }));

  const updateGallery = (i: number, v: any) =>
    setData((d: any) => {
      const arr = [...d.galleryImages];
      arr[i] = v;
      return { ...d, galleryImages: arr };
    });

  const removeGallery = (i: number) =>
    setData((d: any) => ({ ...d, galleryImages: d.galleryImages.filter((_: any, idx: number) => idx !== i) }));

  const addSpecialty = () =>
    setData((d: any) => ({
      ...d,
      clinicInfo: { ...d.clinicInfo, specialties: [...(d.clinicInfo.specialties || []), ''] },
    }));

  const updateSpecialty = (i: number, v: string) =>
    setData((d: any) => {
      const arr = [...(d.clinicInfo.specialties || [])];
      arr[i] = v;
      return { ...d, clinicInfo: { ...d.clinicInfo, specialties: arr } };
    });

  const removeSpecialty = (i: number) =>
    setData((d: any) => ({
      ...d,
      clinicInfo: { ...d.clinicInfo, specialties: (d.clinicInfo.specialties || []).filter((_: any, idx: number) => idx !== i) },
    }));

  const addWhyUs = () =>
    setData((d: any) => ({
      ...d,
      clinicInfo: { ...d.clinicInfo, whyUs: [...(d.clinicInfo.whyUs || []), { icon: 'flask', title: '', desc: '' }] },
    }));

  const updateWhyUs = (i: number, v: any) =>
    setData((d: any) => {
      const arr = [...(d.clinicInfo.whyUs || [])];
      arr[i] = v;
      return { ...d, clinicInfo: { ...d.clinicInfo, whyUs: arr } };
    });

  const removeWhyUs = (i: number) =>
    setData((d: any) => ({
      ...d,
      clinicInfo: { ...d.clinicInfo, whyUs: (d.clinicInfo.whyUs || []).filter((_: any, idx: number) => idx !== i) },
    }));

  const cityLabel = CITIES.find((c) => c.key === city)?.label ?? city;

  return (
    <div className="p-8 max-w-4xl">
      {/* HEADER — sticky, so Save is always in reach on this long form */}
      <div className="sticky top-0 z-30 -mx-8 px-8 py-3 mb-6 bg-gray-100/95 backdrop-blur border-b border-gray-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2560]">Location Content</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Manage each city page: top banners, SEO, clinic info, results, gallery and photos.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {saveError ? (
            <span role="alert" className="text-xs font-semibold text-red-600 max-w-[240px]">{saveError}</span>
          ) : saved ? (
            <span className="text-xs font-semibold text-green-600">Saved ✓ live within a few minutes</span>
          ) : dirty ? (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-600">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> Unsaved changes
            </span>
          ) : null}
          <button
            onClick={save}
            disabled={saving || loading}
            className="flex items-center gap-2 bg-[#0B2560] text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-[#0d2d73] transition disabled:opacity-60"
          >
            {saving ? <Loader size={15} className="animate-spin" /> : saved ? <CheckCircle size={15} /> : null}
            {saving ? 'Saving…' : saved ? 'Saved!' : `Save ${cityLabel}`}
          </button>
        </div>
      </div>

      {/* CITY TABS */}
      <div className="flex bg-gray-100 rounded-xl p-1 gap-1 mb-8 w-fit">
        {CITIES.map((c) => (
          <button
            key={c.key}
            onClick={() => switchCity(c.key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
              city === c.key ? 'bg-white text-[#0B2560] shadow-sm' : 'text-gray-500 hover:text-[#0B2560]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader size={28} className="animate-spin text-[#0B2560]/30" />
        </div>
      ) : (
        <div className="space-y-10">

          {/* ── TITLE CARD (top of the city page) ──────────────── */}
          <LocationHeroPanel
            key={`hero-${city}`}
            city={city}
            cityLabel={cityLabel}
            value={data.hero}
            onChange={(hero) => setData((d: any) => ({ ...d, hero }))}
            imageField={
              <ImgUpload
                label="Background image"
                value={data.hero.bgImage}
                onChange={(v) => setData((d: any) => ({ ...d, hero: { ...d.hero, bgImage: v } }))}
                folder={CLOUD_FOLDERS.locationPhotos(city)}
                aspect="16/7"
              />
            }
          />

          {/* ── TOP BANNERS (own save — banner documents, not this form) ── */}
          <LocationBannersPanel key={`banners-${city}`} city={city} cityLabel={cityLabel} />

          {/* ── SEO ────────────────────────────────────────────── */}
          <LocationPageSeoPanel
            key={`seo-${city}`}
            city={city}
            cityLabel={cityLabel}
            specialties={(data.clinicInfo.specialties || []).filter(Boolean)}
            about={data.clinicInfo.description || ''}
            value={data.seo}
            onChange={(seo) => setData((d: any) => ({ ...d, seo }))}
            imageField={
              <ImgUpload
                label="Social share image"
                value={data.seo.ogImage}
                onChange={(v) => setData((d: any) => ({ ...d, seo: { ...d.seo, ogImage: v } }))}
                folder={CLOUD_FOLDERS.locationPhotos(city)}
                aspect="1200/630"
              />
            }
          />

          {/* ── CLINIC INFO ────────────────────────────────────── */}
          <section>
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-base font-bold text-[#0B2560]">Clinic Info — {cityLabel}</h2>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              This data powers the public location page and the homepage Locations section.
            </p>
            <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-5">

              {/* Address */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Address</label>
                <textarea
                  rows={2}
                  value={data.clinicInfo.address}
                  onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, address: e.target.value } }))}
                  placeholder="Full clinic address..."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-[#0B2560]"
                />
              </div>

              {/* Phone + stats */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Phone</label>
                    <input
                      value={data.clinicInfo.phone}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, phone: e.target.value } }))}
                      placeholder="+91 98765 43210"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Patient WhatsApp Number <span className="font-normal text-gray-400">(optional)</span></label>
                    <input
                      value={data.clinicInfo.publicWhatsApp || ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, publicWhatsApp: e.target.value } }))}
                      placeholder="Defaults to Settings → Contact → WhatsApp"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                    <p className="text-[10px] text-gray-400 mt-1">&quot;WhatsApp us&quot; links site-wide open this number for visitors on/from this branch, instead of the sitewide default.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">WhatsApp Booking Alerts <span className="font-normal text-gray-400">(optional)</span></label>
                    <input
                      value={data.clinicInfo.whatsappNotifyNumber}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, whatsappNotifyNumber: e.target.value } }))}
                      placeholder="Defaults to Phone above"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                    <p className="text-[10px] text-gray-400 mt-1">New bookings for this location send a WhatsApp alert here instead of the clinic&apos;s default number.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Google Rating <span className="font-normal text-gray-400">(e.g. 4.9)</span></label>
                    <input
                      type="number" step="0.1" min="0" max="5"
                      value={data.clinicInfo.rating || ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, rating: parseFloat(e.target.value) || 0 } }))}
                      placeholder="4.9"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Review Count</label>
                    <input
                      type="number" min="0"
                      value={data.clinicInfo.reviewCount || ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, reviewCount: parseInt(e.target.value) || 0 } }))}
                      placeholder="412"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Services Count</label>
                    <input
                      type="number" min="0"
                      value={data.clinicInfo.serviceCount || ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, serviceCount: parseInt(e.target.value) || 0 } }))}
                      placeholder="25"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Doctors Count</label>
                    <input
                      type="number" min="0"
                      value={data.clinicInfo.doctorCount || ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, doctorCount: parseInt(e.target.value) || 0 } }))}
                      placeholder="6"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                    />
                  </div>
                </div>
              </div>

              {/* Hours */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-gray-700">Clinic Hours</label>
                  <button
                    type="button"
                    onClick={() => setData((d: any) => ({
                      ...d,
                      clinicInfo: { ...d.clinicInfo, hours: [...d.clinicInfo.hours, { day: '', hours: '' }] }
                    }))}
                    className="flex items-center gap-1 text-xs text-[#0B2560] font-semibold hover:underline"
                  >
                    <Plus size={11} /> Add row
                  </button>
                </div>
                <div className="space-y-2">
                  {(data.clinicInfo.hours || []).map((h: any, i: number) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input
                        value={h.day}
                        onChange={(e) => {
                          const hrs = [...data.clinicInfo.hours];
                          hrs[i] = { ...hrs[i], day: e.target.value };
                          setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, hours: hrs } }));
                        }}
                        placeholder="Monday - Saturday"
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]"
                      />
                      <input
                        value={h.hours}
                        onChange={(e) => {
                          const hrs = [...data.clinicInfo.hours];
                          hrs[i] = { ...hrs[i], hours: e.target.value };
                          setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, hours: hrs } }));
                        }}
                        placeholder="9:00 AM - 7:00 PM"
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const hrs = data.clinicInfo.hours.filter((_: any, idx: number) => idx !== i);
                          setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, hours: hrs } }));
                        }}
                        className="text-gray-300 hover:text-red-500 transition shrink-0"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Description <span className="font-normal text-gray-400">(marketing copy shown under the page headline)</span>
                </label>
                <textarea
                  rows={3}
                  value={data.clinicInfo.description}
                  onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, description: e.target.value } }))}
                  placeholder="A short paragraph introducing this clinic location..."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-[#0B2560]"
                />
              </div>

              {/* Specialties */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-gray-700">
                    Specialties <span className="font-normal text-gray-400">(shown as chips in the Services section)</span>
                  </label>
                  <button type="button" onClick={addSpecialty}
                    className="flex items-center gap-1 text-xs text-[#0B2560] font-semibold hover:underline">
                    <Plus size={11} /> Add specialty
                  </button>
                </div>
                <div className="space-y-2">
                  {(data.clinicInfo.specialties || []).map((sp: string, i: number) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input
                        value={sp}
                        onChange={(e) => updateSpecialty(i, e.target.value)}
                        placeholder="e.g. Advanced Laser Treatments"
                        className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]"
                      />
                      <button type="button" onClick={() => removeSpecialty(i)}
                        className="text-gray-300 hover:text-red-500 transition shrink-0">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {(data.clinicInfo.specialties || []).length === 0 && (
                    <p className="text-xs text-gray-400">No specialties added yet — the default site copy will be used.</p>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* ── BRANCH CONFIGURATION ──────────────────────────────────── */}
          <section>
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-base font-bold text-[#0B2560]">Branch Configuration — {cityLabel}</h2>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              Per-branch overrides. Leave a field blank/default to keep using the clinic-wide setting from Settings → Booking.
            </p>
            <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-5">

              {/* Operating hours */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-2">Operating Hours</label>
                <div className="space-y-1.5">
                  {data.clinicInfo.operatingHours.map((oh: any, i: number) => (
                    <div key={oh.day} className="flex items-center gap-2">
                      <button type="button"
                        onClick={() => setData((d: any) => {
                          const arr = [...d.clinicInfo.operatingHours];
                          arr[i] = { ...arr[i], isOpen: !arr[i].isOpen };
                          return { ...d, clinicInfo: { ...d.clinicInfo, operatingHours: arr } };
                        })}
                        className={`w-24 shrink-0 text-[11px] font-bold px-2 py-1.5 rounded-lg capitalize transition ${
                          oh.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'
                        }`}>
                        {oh.day.slice(0, 3)} {oh.isOpen ? '· Open' : '· Closed'}
                      </button>
                      {oh.isOpen && (
                        <>
                          <input type="time" value={oh.openTime}
                            onChange={(e) => setData((d: any) => {
                              const arr = [...d.clinicInfo.operatingHours];
                              arr[i] = { ...arr[i], openTime: e.target.value };
                              return { ...d, clinicInfo: { ...d.clinicInfo, operatingHours: arr } };
                            })}
                            className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-[#0B2560]" />
                          <span className="text-gray-400 text-xs">to</span>
                          <input type="time" value={oh.closeTime}
                            onChange={(e) => setData((d: any) => {
                              const arr = [...d.clinicInfo.operatingHours];
                              arr[i] = { ...arr[i], closeTime: e.target.value };
                              return { ...d, clinicInfo: { ...d.clinicInfo, operatingHours: arr } };
                            })}
                            className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-[#0B2560]" />
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Holidays */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-gray-700">Holidays</label>
                  <button type="button"
                    onClick={() => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, holidays: [...d.clinicInfo.holidays, { date: '', label: '' }] } }))}
                    className="text-[11px] text-[#0B2560] font-semibold flex items-center gap-1 hover:underline">
                    <Plus size={11} /> Add Holiday
                  </button>
                </div>
                <div className="space-y-2">
                  {data.clinicInfo.holidays.map((h: any, i: number) => (
                    <div key={i} className="flex items-center gap-2">
                      <input type="date" value={h.date}
                        onChange={(e) => setData((d: any) => {
                          const arr = [...d.clinicInfo.holidays];
                          arr[i] = { ...arr[i], date: e.target.value };
                          return { ...d, clinicInfo: { ...d.clinicInfo, holidays: arr } };
                        })}
                        className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-[#0B2560]" />
                      <input value={h.label} placeholder="e.g. Independence Day"
                        onChange={(e) => setData((d: any) => {
                          const arr = [...d.clinicInfo.holidays];
                          arr[i] = { ...arr[i], label: e.target.value };
                          return { ...d, clinicInfo: { ...d.clinicInfo, holidays: arr } };
                        })}
                        className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-[#0B2560]" />
                      <button type="button"
                        onClick={() => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, holidays: d.clinicInfo.holidays.filter((_: any, idx: number) => idx !== i) } }))}
                        className="text-gray-300 hover:text-red-500"><Trash2 size={13} /></button>
                    </div>
                  ))}
                  {data.clinicInfo.holidays.length === 0 && <p className="text-xs text-gray-400">No holidays configured.</p>}
                </div>
              </div>

              {/* Booking rule overrides */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-2">Booking Rule Overrides <span className="font-normal text-gray-400">(optional)</span></label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Consultation Duration (min)</label>
                    <input type="number" value={data.clinicInfo.bookingRules?.consultationDuration ?? ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, consultationDuration: e.target.value ? Number(e.target.value) : undefined } } }))}
                      placeholder="Use global setting"
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560]" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Consultation Fee (₹)</label>
                    <input type="number" value={data.clinicInfo.bookingRules?.consultationFee ?? ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, consultationFee: e.target.value ? Number(e.target.value) : undefined } } }))}
                      placeholder="Use global setting"
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560]" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Require Phone</label>
                    <select value={data.clinicInfo.bookingRules?.requirePhone === undefined ? '' : String(data.clinicInfo.bookingRules.requirePhone)}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, requirePhone: e.target.value === '' ? undefined : e.target.value === 'true' } } }))}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                      <option value="">Use global setting</option>
                      <option value="true">Required</option>
                      <option value="false">Not required</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Booking Capacity & Availability overrides — same
                  global-default-unless-overridden pattern as the block
                  above, kept as its own group since capacity has one extra
                  wrinkle: "Use global setting" (undefined) and "Unlimited"
                  (explicit null) are two DIFFERENT states, not one, so the
                  capacity/advance-window fields get an explicit
                  global-vs-override selector rather than a bare number
                  input with a blank-means-global placeholder. */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-2">
                  Booking Capacity & Availability <span className="font-normal text-gray-400">(optional overrides)</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Booking Enabled</label>
                    <select value={data.clinicInfo.bookingRules?.bookingEnabled === undefined ? '' : String(data.clinicInfo.bookingRules.bookingEnabled)}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, bookingEnabled: e.target.value === '' ? undefined : e.target.value === 'true' } } }))}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                      <option value="">Use global setting</option>
                      <option value="true">Enabled</option>
                      <option value="false">Disabled</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Same-Day Booking</label>
                    <select value={data.clinicInfo.bookingRules?.sameDayBookingEnabled === undefined ? '' : String(data.clinicInfo.bookingRules.sameDayBookingEnabled)}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, sameDayBookingEnabled: e.target.value === '' ? undefined : e.target.value === 'true' } } }))}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white">
                      <option value="">Use global setting</option>
                      <option value="true">Enabled</option>
                      <option value="false">Disabled</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Timezone</label>
                    <input type="text" value={data.clinicInfo.timezone || ''}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, timezone: e.target.value } }))}
                      placeholder="Asia/Kolkata"
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Daily Appointment Capacity</label>
                    <select value={data.clinicInfo.bookingRules?.dailyAppointmentCapacity === undefined ? 'global' : 'custom'}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, dailyAppointmentCapacity: e.target.value === 'global' ? undefined : null } } }))}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white mb-1.5">
                      <option value="global">Use global setting</option>
                      <option value="custom">Override for this branch</option>
                    </select>
                    {data.clinicInfo.bookingRules?.dailyAppointmentCapacity !== undefined && (
                      <input type="number" min={0}
                        value={data.clinicInfo.bookingRules?.dailyAppointmentCapacity ?? ''}
                        onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, dailyAppointmentCapacity: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) } } }))}
                        placeholder="Unlimited"
                        className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560]" />
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Advance Booking Days</label>
                    <select value={data.clinicInfo.bookingRules?.advanceBookingDays === undefined ? 'global' : 'custom'}
                      onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, advanceBookingDays: e.target.value === 'global' ? undefined : null } } }))}
                      className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560] bg-white mb-1.5">
                      <option value="global">Use global setting</option>
                      <option value="custom">Override for this branch</option>
                    </select>
                    {data.clinicInfo.bookingRules?.advanceBookingDays !== undefined && (
                      <input type="number" min={0}
                        value={data.clinicInfo.bookingRules?.advanceBookingDays ?? ''}
                        onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, bookingRules: { ...d.clinicInfo.bookingRules, advanceBookingDays: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) } } }))}
                        placeholder="Unlimited"
                        className="w-full border border-gray-200 rounded-lg px-2.5 py-2 text-sm focus:outline-none focus:border-[#0B2560]" />
                    )}
                  </div>
                </div>
              </div>

              {/* Slot config + languages + WhatsApp sender */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Available Time Slots <span className="font-normal text-gray-400">(comma-separated)</span></label>
                  <input
                    value={(data.clinicInfo.slotConfig?.availableTimes || []).join(', ')}
                    onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, slotConfig: { ...d.clinicInfo.slotConfig, availableTimes: e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean) } } }))}
                    placeholder="09:00 AM, 10:00 AM, 11:00 AM..."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Languages Spoken <span className="font-normal text-gray-400">(comma-separated)</span></label>
                  <input
                    value={(data.clinicInfo.languages || []).join(', ')}
                    onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, languages: e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean) } }))}
                    placeholder="English, Tamil, Hindi"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">WhatsApp Sender Phone Number ID <span className="font-normal text-gray-400">(optional — advanced)</span></label>
                <input
                  value={data.clinicInfo.whatsappSenderPhoneNumberId}
                  onChange={(e) => setData((d: any) => ({ ...d, clinicInfo: { ...d.clinicInfo, whatsappSenderPhoneNumberId: e.target.value } }))}
                  placeholder="Leave blank to use the global WhatsApp number"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                />
                <p className="text-[10px] text-gray-400 mt-1">Only needed if this clinic has registered more than one WhatsApp Business phone number with Meta for this specific branch.</p>
              </div>
            </div>
          </section>

          {/* ── WHY CHOOSE US ──────────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-base font-bold text-[#0B2560]">
                Why Choose Us — {cityLabel}
              </h2>
              <button onClick={addWhyUs}
                className="flex items-center gap-1.5 text-xs bg-[#0B2560] text-white px-3 py-1.5 rounded-lg font-semibold hover:bg-[#0d2d73] transition">
                <Plus size={13} /> Add Card
              </button>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              The 3 cards shown in the &quot;Why Choose DR Youth Clinic?&quot; section. Leave empty to use the default site copy.
            </p>
            {(data.clinicInfo.whyUs || []).length === 0 ? (
              <div className="border-2 border-dashed border-gray-200 rounded-2xl py-12 text-center">
                <p className="text-gray-400 text-sm mb-3">No custom cards yet for {cityLabel} — default copy is shown</p>
                <button onClick={addWhyUs}
                  className="text-[#0B2560] text-sm font-semibold hover:underline flex items-center gap-1 mx-auto">
                  <Plus size={14} /> Add first card
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {data.clinicInfo.whyUs.map((item: any, i: number) => (
                  <div key={i} className="border border-gray-100 rounded-2xl p-5 space-y-3 bg-white">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-400">Card {i + 1}</span>
                      <button type="button" onClick={() => removeWhyUs(i)}
                        className="text-gray-300 hover:text-red-500 transition">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Icon</label>
                        <select
                          value={item.icon}
                          onChange={(e) => updateWhyUs(i, { ...item, icon: e.target.value })}
                          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]"
                        >
                          {WHY_US_ICONS.map((opt) => <option key={opt.key} value={opt.key}>{opt.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Title</label>
                        <input
                          value={item.title}
                          onChange={(e) => updateWhyUs(i, { ...item, title: e.target.value })}
                          placeholder="e.g. Evidence-Based Protocols"
                          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0B2560]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Description</label>
                      <textarea
                        rows={2}
                        value={item.desc}
                        onChange={(e) => updateWhyUs(i, { ...item, desc: e.target.value })}
                        placeholder="Brief supporting description..."
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:border-[#0B2560]"
                      />
                    </div>
                  </div>
                ))}
                <button onClick={addWhyUs}
                  className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline mt-2">
                  <Plus size={12} /> Add another card
                </button>
              </div>
            )}
          </section>

          {/* ── HERO IMAGE ─────────────────────────────────────── */}
          <section>
            <h2 className="text-base font-bold text-[#0B2560] mb-1">
              Hero / Banner Image — {cityLabel}
            </h2>
            <p className="text-xs text-gray-400 mb-4">
              Shows at the top of the {cityLabel} city page. Recommended: 1280×720 px.
              Upload to Cloudinary folder: <code className="bg-gray-100 px-1 rounded">{CLOUD_FOLDERS.locationPhotos(city)}</code>
            </p>
            <div className="max-w-lg">
              <ImgUpload
                label=""
                value={data.heroImage}
                onChange={(v) => setData((d: any) => ({ ...d, heroImage: v }))}
                folder={CLOUD_FOLDERS.locationPhotos(city)}
                aspect="16/9"
              />
            </div>
          </section>

          {/* ── GOOGLE MAPS ────────────────────────────────────── */}
          <section>
            <div className="flex items-center gap-2 mb-1">
              <MapPin size={16} className="text-[#0B2560]" />
              <h2 className="text-base font-bold text-[#0B2560]">
                Google Maps — {cityLabel}
              </h2>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              Both fields are optional — the public site falls back to address search automatically.
            </p>
            <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-5">

              {/* Directions link */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Directions Link <span className="font-normal text-gray-400">(shown on &quot;Get Directions&quot; button)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    value={data.googleMapsUrl}
                    onChange={(e) => setData((d: any) => ({ ...d, googleMapsUrl: e.target.value }))}
                    placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/dir/..."
                    className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560]"
                  />
                  {data.googleMapsUrl && (
                    <a
                      href={data.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-3 py-2.5 border border-gray-200 rounded-xl text-xs text-gray-500 hover:text-[#0B2560] hover:border-[#0B2560] transition"
                    >
                      <ExternalLink size={13} /> Test
                    </a>
                  )}
                </div>
                <p className="text-[11px] text-gray-400 mt-1.5 leading-relaxed">
                  In Google Maps: search your clinic → Share → <em>Copy link</em>. Or right-click pin → Directions → copy the URL.
                </p>
              </div>

              {/* Embed URL */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Map Embed <span className="font-normal text-gray-400">(paste the full &lt;iframe&gt; code or just the URL)</span>
                </label>
                <textarea
                  rows={3}
                  value={data.mapEmbedUrl}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    // If the user pastes full <iframe> HTML, extract the src URL automatically
                    const srcMatch = raw.match(/src=["']([^"']+)["']/);
                    setData((d: any) => ({ ...d, mapEmbedUrl: srcMatch ? srcMatch[1] : raw }));
                  }}
                  placeholder={'Paste the <iframe> embed code from Google Maps, or just the src URL'}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0B2560] resize-none font-mono"
                />
                <p className="text-[11px] text-gray-400 mt-1.5">
                  Google Maps → Share → <em>Embed a map</em> → copy the entire &lt;iframe&gt; code and paste here.
                </p>
                {data.mapEmbedUrl && data.mapEmbedUrl.startsWith('http') && (
                  <div className="mt-3 rounded-xl overflow-hidden border border-gray-100 h-40">
                    <iframe
                      src={data.mapEmbedUrl}
                      width="100%"
                      height="100%"
                      style={{ border: 0 }}
                      loading="lazy"
                      title="Map preview"
                    />
                  </div>
                )}
              </div>

            </div>
          </section>

          {/* ── BEFORE / AFTER ─────────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-base font-bold text-[#0B2560]">
                Before / After Results — {cityLabel}
              </h2>
              <button onClick={addPair}
                className="flex items-center gap-1.5 text-xs bg-[#0B2560] text-white px-3 py-1.5 rounded-lg font-semibold hover:bg-[#0d2d73] transition">
                <Plus size={13} /> Add Pair
              </button>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              Shown in the {cityLabel} city page results section. Upload to:
              <code className="bg-gray-100 px-1 rounded ml-1">{CLOUD_FOLDERS.locationResults(city)}</code>
            </p>
            {data.beforeAfterPairs.length === 0 ? (
              <div className="border-2 border-dashed border-gray-200 rounded-2xl py-12 text-center">
                <p className="text-gray-400 text-sm mb-3">No before/after pairs yet for {cityLabel}</p>
                <button onClick={addPair}
                  className="text-[#0B2560] text-sm font-semibold hover:underline flex items-center gap-1 mx-auto">
                  <Plus size={14} /> Add first pair
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {data.beforeAfterPairs.map((pair: any, i: number) => (
                  <PairEditor
                    key={i}
                    pair={pair}
                    city={city}
                    idx={i}
                    onChange={(p) => updatePair(i, p)}
                    onRemove={() => removePair(i)}
                  />
                ))}
                <button onClick={addPair}
                  className="text-xs text-[#0B2560] font-semibold flex items-center gap-1 hover:underline mt-2">
                  <Plus size={12} /> Add another pair
                </button>
              </div>
            )}
          </section>

          {/* ── CLINIC GALLERY ─────────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-base font-bold text-[#0B2560]">
                Clinic Gallery — {cityLabel}
              </h2>
              <button onClick={addGallery}
                className="flex items-center gap-1.5 text-xs bg-[#0B2560] text-white px-3 py-1.5 rounded-lg font-semibold hover:bg-[#0d2d73] transition">
                <Plus size={13} /> Add Photo
              </button>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              Clinic interior, equipment, and ambiance photos. Upload to:
              <code className="bg-gray-100 px-1 rounded ml-1">{CLOUD_FOLDERS.locationPhotos(city)}</code>
            </p>
            {data.galleryImages.length === 0 ? (
              <div className="border-2 border-dashed border-gray-200 rounded-2xl py-12 text-center">
                <p className="text-gray-400 text-sm mb-3">No gallery photos yet for {cityLabel}</p>
                <button onClick={addGallery}
                  className="text-[#0B2560] text-sm font-semibold hover:underline flex items-center gap-1 mx-auto">
                  <Plus size={14} /> Add first photo
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.galleryImages.map((item: any, i: number) => (
                  <GalleryItem
                    key={i}
                    item={item}
                    city={city}
                    idx={i}
                    onChange={(v) => updateGallery(i, v)}
                    onRemove={() => removeGallery(i)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* ── CONTENT LAYOUT ENGINE ──────────────────────────────────── */}
          <section className="pt-4 border-t border-gray-100">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <button type="button" onClick={() => setData((d: any) => ({ ...d, layoutEngineEnabled: !d.layoutEngineEnabled }))}
                className={`w-10 h-5 rounded-full transition-colors relative shrink-0 ${data.layoutEngineEnabled ? 'bg-[#0B2560]' : 'bg-gray-200'}`}>
                <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${data.layoutEngineEnabled ? 'translate-x-5' : ''}`} />
              </button>
              <span className="text-sm font-semibold text-gray-700">Content Layout Engine sections</span>
            </label>
            <p className="text-xs text-gray-400 mt-1">
              Adds extra registry sections before the &quot;Ready to Transform&quot; CTA at the bottom of the {cityLabel} page.
            </p>
            {data.layoutEngineEnabled && (
              <div className="mt-4">
                <LayoutEngineSectionBuilder
                  pageType="location"
                  pageId={LOCATION_PAGE_IDS[city] || LOCATION_PAGE_IDS.chennai}
                  zones={[{ name: 'main', label: 'Main Content' }]}
                />
              </div>
            )}
          </section>

          {/* ── SAVE (bottom) ──────────────────────────────────── */}
          <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
            {saveError && <span role="alert" className="text-xs font-semibold text-red-600">{saveError}</span>}
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-2 bg-[#0B2560] text-white px-6 py-3 rounded-xl text-sm font-bold hover:bg-[#0d2d73] transition disabled:opacity-60"
            >
              {saving ? <Loader size={15} className="animate-spin" /> : saved ? <CheckCircle size={15} /> : null}
              {saving ? 'Saving…' : saved ? 'Saved!' : `Save ${cityLabel} Content`}
            </button>
          </div>

        </div>
      )}
    </div>
  );
}
