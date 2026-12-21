"use client";

import { categorySlug } from '@/app/lib/serviceCategories';
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Plus, Trash2 } from "lucide-react";
import ImageUpload from "./ImageUpload";
import FocalPointPicker from "./FocalPointPicker";
import SeoPreviewCard from "./SeoPreviewCard";
import KeywordSuggestions from "./KeywordSuggestions";
import MetaSuggestions from "./MetaSuggestions";
import LocationSeoPanel from "./LocationSeoPanel";
import { getServiceCities, flattenServiceToBranch, ALL_SERVICE_CITIES } from "@/app/lib/serviceSeo";
import ContentBlockEditor from "./contentblocks/ContentBlockEditor";
import LayoutEngineSectionBuilder from "./builder/LayoutEngineSectionBuilder";
import SaveBar, { useUnsavedChanges } from "./SaveBar";
import { plainTextToBlocks, blocksToPlainText } from "@/app/lib/contentBlocks/types";

interface LocationSeoOverride {
  location: string;
  metaTitle: string;
  metaDescription: string;
  urlSlug: string;
  isCustomized: boolean;
  localIntro?: string;
  localFaq?: { question: string; answer: string }[];
}

interface FormData {
  name: string;
  urlSlug: string;
  location: string;
  targetLocations: string[];
  locationSeo: LocationSeoOverride[];
  category: string;
  price: number;
  duration: number;
  currency: string;
  sessionsRequired: string;
  recoveryTime: string;
  technology: string;
  anaesthesia: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  concerns: string;
  narrative: string;
  narrativeBlocks: Array<{ id: string; type: string; visible: boolean; data: Record<string, any> }>;
  heroDescription: string;
  idealFor: string[];
  benefits: Array<{ icon: string; title: string; description: string }>;
  whyChooseUs: string[];
  treatmentSteps: Array<{ title: string; description: string }>;
  recoveryStages: Array<{ phase: string; icon: string; label: string; description: string }>;
  sessionsCount: number;
  journeyPhases: Array<{ title: string; description: string }>;
  myths: Array<{ myth: string; fact: string }>;
  faq: Array<{ question: string; answer: string }>;
  heroImage: { url: string; publicId: string; focalPoint?: any } | null;
  beforeAfterImages: Array<{ before: any; after: any; focalPoint?: any }>;
  status: "draft" | "active" | "hidden";
  journeyExplorer: Array<{
    stage: string;
    progressPercent: number;
    summary: string;
    doctorTip: string;
    dos: string[];
    donts: string[];
    faqs: Array<{ question: string; answer: string }>;
  }>;
  journeyExplorerVisible: boolean;
  painLevel: "" | "None" | "Mild" | "Moderate" | "High";
  comparisonVisible: boolean;
  aftercareGuidance: Array<{ activity: string; waitPeriod: string; guidance: string }>;
  aftercareVisible: boolean;
  layoutEngineEnabled: boolean;
}

const ICONS = ["⚡", "🛡️", "🏥", "💎", "✨", "🔬", "💪", "👨‍⚕️", "🌿", "⭐"];

const STEP_LABELS = [
  "Basic Info",
  "SEO Setup",
  "Content",
  "Journey & FAQ",
  "Benefits",
  "Publish",
];

function toSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export default function ServiceForm({ initialData: savedService }: { initialData?: any }) {
  // One-branch services are edited as that branch's own page: its title,
  // description and slug are the main fields, not an override further down.
  const [initialData] = useState<any>(() => {
    if (!savedService) return savedService;
    const cities = getServiceCities(savedService);
    return cities.length === 1 ? flattenServiceToBranch(savedService, cities[0]) : savedService;
  });
  // Older shared service, still shown at several branches.
  const isLegacyShared = !!initialData && getServiceCities(initialData).length > 1;
  // Changing the slug of a live page would break its Google listing and ads.
  const slugLocked = initialData?.status === "active";
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [newIdealFor, setNewIdealFor] = useState("");
  const [slugCheck, setSlugCheck] = useState<{
    checking: boolean;
    available: boolean | null;
    suggestion: string | null;
  }>({ checking: false, available: null, suggestion: null });

  const [form, setForm] = useState<FormData>(
    initialData
      ? {
          ...initialData,
          keywords: Array.isArray(initialData.keywords)
            ? initialData.keywords.join(", ")
            : initialData.keywords ?? "",
          concerns: Array.isArray(initialData.concerns) ? initialData.concerns.join(", ") : "",
          urlSlug: initialData.urlSlug ?? "",
          targetLocations: getServiceCities(initialData),
          locationSeo: (initialData.locationSeo ?? []).map((l: any) => ({
            location: l.location,
            metaTitle: l.metaTitle ?? "",
            metaDescription: l.metaDescription ?? "",
            urlSlug: l.urlSlug ?? "",
            isCustomized: !!l.isCustomized,
            localIntro: l.localIntro ?? "",
            localFaq: (l.localFaq ?? []).map((f: any) => ({ question: f.question ?? "", answer: f.answer ?? "" })),
          })),
          idealFor: initialData.idealFor ?? [],
          whyChooseUs: initialData.whyChooseUs ?? [],
          treatmentSteps: initialData.treatmentSteps ?? [],
          recoveryStages: initialData.recoveryStages ?? [],
          sessionsCount: initialData.sessionsCount ?? 6,
          journeyPhases: initialData.journeyPhases ?? [],
          myths: initialData.myths ?? [],
          faq: initialData.faq ?? [],
          narrativeBlocks: initialData.narrativeBlocks ?? [],
          sessionsRequired: initialData.sessionsRequired ?? "",
          recoveryTime: initialData.recoveryTime ?? "",
          technology: initialData.technology ?? "",
          anaesthesia: initialData.anaesthesia ?? "",
          heroDescription: initialData.heroDescription ?? "",
          journeyExplorer: initialData.journeyExplorer ?? [],
          journeyExplorerVisible: initialData.journeyExplorerVisible ?? true,
          painLevel: initialData.painLevel ?? "",
          comparisonVisible: initialData.comparisonVisible ?? true,
          aftercareGuidance: initialData.aftercareGuidance ?? [],
          aftercareVisible: initialData.aftercareVisible ?? true,
          layoutEngineEnabled: initialData.layoutEngineEnabled ?? false,
        }
      : {
          name: "",
          urlSlug: "",
          location: "",
          targetLocations: [],
          locationSeo: [],
          category: "",
          price: 0,
          duration: 45,
          currency: "INR",
          sessionsRequired: "",
          recoveryTime: "",
          metaTitle: "",
          metaDescription: "",
          keywords: "",
          concerns: "",
          narrative: "",
          narrativeBlocks: [],
          heroDescription: "",
          technology: "",
          anaesthesia: "",
          idealFor: [],
          whyChooseUs: [],
          benefits: [],
          treatmentSteps: [],
          recoveryStages: [],
          sessionsCount: 6,
          journeyPhases: [],
          myths: [],
          faq: [],
          heroImage: null,
          beforeAfterImages: [],
          status: "active",
          journeyExplorer: [],
          journeyExplorerVisible: true,
          painLevel: "",
          comparisonVisible: true,
          aftercareGuidance: [],
          aftercareVisible: true,
          layoutEngineEnabled: false,
        }
  );

  const updateForm = (data: Partial<FormData>) => {
    setForm((prev) => ({ ...prev, ...data }));
  };
  const { dirty, markSaved } = useUnsavedChanges(form);

  // Guarantees a baseline geo-modified keyword ("{service} {city}") is
  // present even if the admin never touches the AI keyword generator on Step
  // 2 — local/geo search intent is some of the highest-value SEO for a
  // clinic, so it shouldn't only exist as an optional AI suggestion pill.
  // One keyword per selected city.
  const seedGeoKeywords = (name: string, cities: string[]) => {
    const svc = name.trim().toLowerCase();
    if (!svc || cities.length === 0) return;
    const geoKeywords = cities.map((c) => `${svc} ${c}`);

    setForm((prev) => {
      const current = prev.keywords.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);
      const currentSet = new Set(current);
      const toAdd = geoKeywords.filter((k) => !currentSet.has(k));
      if (toAdd.length === 0) return prev;
      return { ...prev, keywords: [...current, ...toAdd].join(", ") };
    });
  };

  // Existing services created before this feature existed may be missing the
  // baseline geo-keyword — seed it once on load when editing, same as a
  // fresh creation gets via the name/location field handlers below.
  useEffect(() => {
    if (initialData) seedGeoKeywords(initialData.name, getServiceCities(initialData));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (step !== 2 || !form.name || form.targetLocations.length === 0) {
      setSlugCheck({ checking: false, available: null, suggestion: null });
      return;
    }
    const slug = form.urlSlug || toSlug(form.name);
    const excludeId = initialData?._id || "";
    const params = new URLSearchParams({ slug, locations: form.targetLocations.join(",") });
    if (excludeId) params.set("excludeId", excludeId);

    setSlugCheck({ checking: true, available: null, suggestion: null });
    fetch(`/api/admin/services/check-slug?${params}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setSlugCheck({
            checking: false,
            available: d.available,
            suggestion: d.suggestion ?? null,
          });
        }
      })
      .catch(() => setSlugCheck({ checking: false, available: null, suggestion: null }));
  }, [step, form.name, form.urlSlug, form.targetLocations]);

  const isMultiCity = form.targetLocations.length > 1;
  const primaryLocation = form.targetLocations[0] || "";
  // 'all' signals "city-agnostic" to the shared AI generators whenever this
  // service shows at more than one city — not just when literally all 4 are
  // selected, since a title shared by even 2 cities can't safely name either.
  const seoLocationForAi = isMultiCity ? "all" : primaryLocation;

  const validateStep = (stepNum: number): boolean => {
    switch (stepNum) {
      case 1:
        if (!form.name.trim()) { setError("Service name is required"); return false; }
        if (form.targetLocations.length === 0) { setError("Select a branch"); return false; }
        if (!form.category) { setError("Category is required"); return false; }
        break;
      case 2: {
        if (!form.metaTitle.trim()) { setError("Meta title is required"); return false; }
        if (form.metaTitle.length > 60) { setError("Meta title should be max 60 characters"); return false; }
        if (!form.metaDescription.trim()) { setError("Meta description is required"); return false; }
        if (form.metaDescription.length > 160) { setError("Meta description should be max 160 characters"); return false; }
        // The shared title/description is the fallback for EVERY selected
        // city (unless a city has its own per-city override below) — naming
        // one city here would be wrong wherever a different city inherits it,
        // so this is a correctness check, not just a style nit.
        if (form.targetLocations.length > 1) {
          const cityHit = ["chennai", "bangalore", "bengaluru", "coimbatore", "kochi"].find((c) =>
            form.metaTitle.toLowerCase().includes(c) || form.metaDescription.toLowerCase().includes(c)
          );
          if (cityHit) {
            setError(`This service shows at ${form.targetLocations.length} cities but the shared meta title/description mentions ${cityHit[0].toUpperCase()}${cityHit.slice(1)} — remove it, or set a custom title for that specific city below.`);
            return false;
          }
        }
        break;
      }
      case 3:
        if (!form.narrative.trim() && form.narrativeBlocks.length === 0) { setError("Treatment narrative is required"); return false; }
        if (!form.heroImage) { setError("Hero image is required"); return false; }
        break;
      case 5:
        if (form.benefits.length === 0) { setError("Add at least one benefit"); return false; }
        if (!form.price || form.price <= 0) { setError("Price is required"); return false; }
        break;
    }
    setError("");
    return true;
  };

  const handleSubmit = async () => {
    // The sticky Save works from any step, so check every step's required
    // fields first and jump to the first step that still needs something.
    for (const s of [1, 2, 3, 5]) {
      if (!validateStep(s)) { setStep(s); return; }
    }
    setLoading(true);
    setError("");
    const sent = form;
    try {
      const url = initialData
        ? `/api/admin/services/${initialData._id}`
        : "/api/admin/services";
      const method = initialData ? "PUT" : "POST";
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          urlSlug: toSlug(form.urlSlug) || toSlug(form.name),
          keywords: form.keywords.split(",").map((k) => k.trim()).filter(Boolean),
          concerns: form.concerns.split(",").map((k) => k.trim()).filter(Boolean),
        }),
      });
      const data = await response.json().catch(() => ({} as any));
      if (!response.ok || !data.success) { setError(data.message || `Failed to save service (error ${response.status})`); return; }
      markSaved(sent);
      setSuccess(true);
      setTimeout(() => router.push("/admin/services"), 3200);
    } catch (err: any) {
      setError(err.message || "Failed to save service");
    } finally {
      setLoading(false);
    }
  };

  const addIdealForTag = () => {
    const val = newIdealFor.trim();
    if (val && !form.idealFor.includes(val)) {
      updateForm({ idealFor: [...form.idealFor, val] });
    }
    setNewIdealFor("");
  };

  // ── Animated success screen ──
  if (success) {
    const isActive = form.status === "active";
    const slug = toSlug(form.urlSlug) || toSlug(form.name);
    const city = isMultiCity ? "all" : primaryLocation;

    return (
      <>
        <style>{`
          @keyframes confetti-fall {
            0%   { transform: translateY(-10px) rotate(0deg); opacity: 1; }
            100% { transform: translateY(550px) rotate(720deg); opacity: 0; }
          }
          @keyframes scale-in {
            0%   { transform: scale(0); opacity: 0; }
            60%  { transform: scale(1.08); }
            100% { transform: scale(1); opacity: 1; }
          }
          @keyframes draw-circle {
            0%   { stroke-dashoffset: 283; }
            100% { stroke-dashoffset: 0; }
          }
          @keyframes draw-check {
            0%   { stroke-dashoffset: 80; }
            100% { stroke-dashoffset: 0; }
          }
          @keyframes fill-progress {
            0%   { width: 0%; }
            100% { width: 100%; }
          }
          @keyframes fade-up {
            0%   { opacity: 0; transform: translateY(14px); }
            100% { opacity: 1; transform: translateY(0); }
          }
          .anim-circle  { animation: draw-circle 0.6s ease-out 0.2s both; }
          .anim-check   { animation: draw-check 0.4s ease-out 0.7s both; }
          .anim-icon    { animation: scale-in 0.5s ease-out 0.1s both; }
          .anim-text    { animation: fade-up 0.5s ease-out 0.9s both; }
          .anim-badge   { animation: fade-up 0.4s ease-out 1.1s both; }
          .anim-sub     { animation: fade-up 0.4s ease-out 1.3s both; }
          .anim-bar     { animation: fill-progress 3.2s linear 1.0s both; }
          .anim-btn     { animation: fade-up 0.4s ease-out 1.5s both; }
          .confetti-particle { animation: confetti-fall linear both; }
        `}</style>

        <div className="relative bg-white min-h-[480px] rounded-2xl flex flex-col items-center justify-center px-6 py-12 overflow-hidden text-center">
          {[...Array(22)].map((_, i) => {
            const colors = ["#0B2560", "#F5A623", "#4CAF50", "#E91E63", "#9C27B0", "#2196F3"];
            const shapes = ["rounded-full", "rounded-sm", "rounded"];
            return (
              <div
                key={i}
                className={`absolute confetti-particle ${shapes[i % shapes.length]}`}
                style={{
                  left: `${5 + (i * 4.3) % 90}%`,
                  top: "-12px",
                  width: i % 3 === 0 ? "10px" : "7px",
                  height: i % 3 === 0 ? "10px" : "7px",
                  backgroundColor: colors[i % colors.length],
                  animationDuration: `${1.4 + (i % 5) * 0.22}s`,
                  animationDelay: `${(i % 7) * 0.08}s`,
                }}
              />
            );
          })}

          <div className="anim-icon mb-5">
            <svg width="96" height="96" viewBox="0 0 100 100" fill="none">
              <circle cx="50" cy="50" r="45" stroke={isActive ? "#22c55e" : "#3b82f6"} strokeWidth="5" fill="none" strokeDasharray="283" className="anim-circle" />
              <path d="M28 50 L44 66 L72 34" stroke={isActive ? "#22c55e" : "#3b82f6"} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray="80" className="anim-check" />
            </svg>
          </div>

          <h2 className="anim-text text-2xl font-bold text-gray-900 mb-1">
            {isActive ? "🎉 Service Published!" : "✅ Service Saved!"}
          </h2>
          <p className="anim-text text-gray-700 font-medium mb-3">{form.name}</p>
          <span className={`anim-badge inline-block px-4 py-1 rounded-full text-sm font-semibold mb-4 ${isActive ? "bg-green-100 text-green-700" : form.status === "draft" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600"}`}>
            {form.status.toUpperCase()}
          </span>
          <p className="anim-sub text-sm text-gray-500 mb-1">
            {isActive ? "Your service is now live and visible to patients." : `Saved as ${form.status}.`}
          </p>
          {isActive && slug && city && (
            <p className="anim-sub text-xs text-gray-400 mb-4 font-mono">
              /{city === "all" ? "chennai" : city}/services/{categorySlug(form.category) || "category"}/{slug}
              {city === "all" && <span className="not-italic"> &nbsp;(and every other city)</span>}
            </p>
          )}
          <div className="w-full max-w-xs bg-gray-100 rounded-full h-1 mb-2 overflow-hidden mt-4">
            <div className={`anim-bar h-1 rounded-full ${isActive ? "bg-green-500" : "bg-blue-500"}`} style={{ width: "0%" }} />
          </div>
          <p className="text-xs text-gray-400 mb-5">Redirecting to services dashboard…</p>
          <button className="anim-btn bg-[#0B2560] text-white px-6 py-2.5 rounded-xl font-semibold text-sm hover:bg-blue-900 transition" onClick={() => router.push("/admin/services")}>
            Go to Services Dashboard →
          </button>
        </div>
      </>
    );
  }

  const computedSlug = form.urlSlug || toSlug(form.name);
  const TOTAL_STEPS = 6;

  return (
    <div className="max-w-4xl mx-auto">
      {/* Sticky Save — an existing service can be saved from any step; a new
          one once every step has been seen. */}
      <SaveBar
        compact
        title={form.name.trim() || (initialData ? "Untitled service" : "New service")}
        subtitle={`Step ${step} of ${TOTAL_STEPS} · ${STEP_LABELS[step - 1]}`}
        dirty={dirty}
        saving={loading}
        saved={false}
        error={error}
        onSave={handleSubmit}
        label={initialData ? "Save Service" : "Publish Service"}
        savingLabel={initialData ? "Saving…" : "Publishing…"}
        disabled={!initialData && step < TOTAL_STEPS}
        disabledHint="Finish all steps to publish a new service"
      />

      {/* PROGRESS BAR */}
      <div className="mb-8">
        <div className="flex justify-between mb-3">
          {STEP_LABELS.map((label, i) => {
            const s = i + 1;
            return (
              <div key={s} className="flex flex-col items-center gap-1">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition ${step >= s ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-400"}`}>
                  {s}
                </div>
                <span className={`text-[10px] font-medium hidden sm:block ${step === s ? "text-blue-600" : "text-gray-400"}`}>{label}</span>
              </div>
            );
          })}
        </div>
        <div className="w-full bg-gray-100 h-1 rounded-full">
          <div className="bg-blue-600 h-1 rounded-full transition-all" style={{ width: `${((step - 1) / (TOTAL_STEPS - 1)) * 100}%` }} />
        </div>
      </div>

      {/* ERROR */}
      {error && (
        <div className="bg-red-50 border border-red-100 p-4 rounded-xl mb-6 flex gap-3">
          <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={18} />
          <p className="text-red-700 text-sm">{error}</p>
        </div>
      )}

      {/* ── STEP 1: BASIC INFO ── */}
      {step === 1 && (
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-6">
          <h2 className="text-2xl font-bold text-[#0B2560]">Basic Information</h2>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Service Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateForm({ name: e.target.value })}
              onBlur={() => seedGeoKeywords(form.name, form.targetLocations)}
              placeholder="e.g., Advanced Dermal Fillers"
              className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Branch *</label>
            <div className="flex flex-wrap gap-2">
              {ALL_SERVICE_CITIES.map((city) => {
                const checked = form.targetLocations.includes(city);
                return (
                  <button
                    key={city}
                    type="button"
                    aria-pressed={checked}
                    disabled={isLegacyShared}
                    onClick={() => {
                      updateForm({ targetLocations: [city], location: city });
                      seedGeoKeywords(form.name, [city]);
                    }}
                    className={`disabled:cursor-not-allowed px-4 py-2 rounded-xl text-sm font-semibold border transition capitalize ${
                      checked
                        ? "bg-[#0B2560] text-white border-[#0B2560]"
                        : "bg-white text-gray-600 border-gray-200 hover:border-[#0B2560]"
                    }`}
                  >
                    {city}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[#2A6BA8] mt-2">
              {isLegacyShared
                ? `This older service is shared by ${form.targetLocations.length} branches. Use “Split by branch” on the Services list to give each branch its own page.`
                : "Each service belongs to one branch. Create a separate service, with its own text, for every other branch that offers it."}
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Category *</label>
            <select value={form.category} onChange={(e) => updateForm({ category: e.target.value })} className="w-full sm:w-1/2 px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Select Category</option>
              <option value="Skin">Skin</option>
              <option value="Hair">Hair</option>
              <option value="Laser">Laser</option>
              <option value="Plastic Surgery">Plastic Surgery</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Concerns Treated <span className="text-gray-400 font-normal">(comma-separated, optional)</span>
            </label>
            <input type="text" value={form.concerns} onChange={(e) => updateForm({ concerns: e.target.value })} placeholder="e.g., Acne, Pigmentation, Hair Fall" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <p className="text-xs text-gray-400 mt-1">Used for the “By Concern” group in the website’s Services menu. Reuse the same spelling across treatments so they group together.</p>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Price (₹) *</label>
              <input type="number" value={form.price} onChange={(e) => updateForm({ price: Number(e.target.value) })} placeholder="0" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Duration (mins) *</label>
              <input type="number" value={form.duration} onChange={(e) => updateForm({ duration: Number(e.target.value) })} min="5" max="480" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Currency</label>
              <select value={form.currency} onChange={(e) => updateForm({ currency: e.target.value })} className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="INR">INR ₹</option>
                <option value="USD">USD $</option>
                <option value="EUR">EUR €</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-50">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Sessions Required</label>
              <input type="text" value={form.sessionsRequired} onChange={(e) => updateForm({ sessionsRequired: e.target.value })} placeholder="e.g., 3–6 sessions" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm" />
              <p className="text-xs text-gray-400 mt-1">Shown on service page as a trust badge</p>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Recovery / Downtime</label>
              <input type="text" value={form.recoveryTime} onChange={(e) => updateForm({ recoveryTime: e.target.value })} placeholder="e.g., Zero downtime" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm" />
              <p className="text-xs text-gray-400 mt-1">Highly conversion-relevant for busy patients</p>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Anaesthesia</label>
              <input type="text" value={form.anaesthesia} onChange={(e) => updateForm({ anaesthesia: e.target.value })} placeholder="e.g., Topical / None" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm" />
              <p className="text-xs text-gray-400 mt-1">Shown in the &quot;Treatment at a Glance&quot; card — leave blank to default to &quot;Topical / None&quot;</p>
            </div>
          </div>
        </div>
      )}

      {/* ── STEP 2: SEO SETUP ── */}
      {step === 2 && (
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-6">
          <h2 className="text-2xl font-bold text-[#0B2560]">SEO Setup</h2>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Meta Title * <span className="text-gray-400 font-normal">{form.metaTitle.length}/60</span>
            </label>
            <input type="text" value={form.metaTitle} onChange={(e) => updateForm({ metaTitle: e.target.value })} placeholder={isMultiCity ? "e.g., Advanced Dermal Fillers: Results, Reviews & Cost | DR Youth Clinic" : "e.g., Advanced Dermal Fillers in Chennai | DR Youth Clinic"} maxLength={60} className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <p className="text-xs text-gray-400 mt-1">
              {isMultiCity
                ? `This is shared across all ${form.targetLocations.length} selected city pages — don't name a specific city here. Customize a city below if it needs its own title.`
                : "Keep it concise · Include service + city"}
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Meta Description * <span className="text-gray-400 font-normal">{form.metaDescription.length}/160</span>
            </label>
            <textarea value={form.metaDescription} onChange={(e) => updateForm({ metaDescription: e.target.value })} placeholder="Describe what users will see in Google search results…" maxLength={160} rows={3} className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" />
            <p className="text-xs text-gray-400 mt-1">Only appears in Google search results — not shown on the page itself. Use Hero Description (Step 3) for the on-page pitch.</p>
          </div>

          <MetaSuggestions
            serviceName={form.name}
            category={form.category}
            location={seoLocationForAi}
            onApply={(title, description) => updateForm({ metaTitle: title, metaDescription: description })}
          />

          <div className="space-y-3">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Focus Keywords <span className="text-gray-400 font-normal">(comma-separated)</span>
              </label>
              <input type="text" value={form.keywords} onChange={(e) => updateForm({ keywords: e.target.value })} placeholder="e.g., dermal fillers, lip augmentation, anti-aging" className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <KeywordSuggestions
              serviceName={form.name}
              category={form.category}
              location={seoLocationForAi}
              keywords={form.keywords}
              onChange={(v) => updateForm({ keywords: v })}
            />
          </div>

          <div className="bg-gray-50 rounded-xl px-4 py-3">
            <p className="text-xs font-semibold text-gray-500 mb-1">URL slug for this {isMultiCity ? "service (shared default)" : "branch"}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-gray-400 font-mono">
                dryouthclinics.com/{isMultiCity ? `{${form.targetLocations.join("|")}}` : (primaryLocation || "city")}/services/{categorySlug(form.category) || "category"}/
              </span>
              {slugLocked || isMultiCity ? (
                <span className="text-xs font-mono font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">{computedSlug || "service-name"}</span>
              ) : (
                <input
                  type="text"
                  aria-label="URL slug"
                  value={form.urlSlug}
                  onChange={(e) => updateForm({ urlSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
                  placeholder={toSlug(form.name) || "service-name"}
                  className="min-w-0 flex-1 text-xs font-mono font-semibold text-blue-700 bg-white px-2 py-1.5 rounded border border-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
              {slugCheck.checking && <span className="text-xs text-gray-400">checking…</span>}
              {!slugCheck.checking && slugCheck.available === true && <span className="text-xs text-green-600 font-semibold">✓ Available</span>}
              {!slugCheck.checking && slugCheck.available === false && (
                <span className="text-xs text-red-500 font-semibold">
                  ✗ Taken {slugCheck.suggestion && <span className="text-gray-500 font-normal ml-1">→ suggest: <span className="font-mono">{slugCheck.suggestion}</span></span>}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-400 mt-1">
              {slugLocked
                ? "Fixed while the page is live, so Google results and ad links keep working."
                : "The city is already part of the URL, so there is no need to repeat it here."}
            </p>
          </div>

          <LocationSeoPanel
            needsLocalIntro={!!initialData?.copiedFrom}
            cities={form.targetLocations}
            serviceName={form.name}
            category={form.category}
            sharedTitle={form.metaTitle}
            sharedDescription={form.metaDescription}
            sharedSlug={computedSlug}
            locationSeo={form.locationSeo}
            onChange={(next) => updateForm({ locationSeo: next })}
          />

          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Live Preview</p>
            <SeoPreviewCard title={form.metaTitle} description={form.metaDescription} keywords={form.keywords} slug={computedSlug} location={primaryLocation} isMultiCity={isMultiCity} serviceName={form.name} benefits={form.benefits} narrative={form.narrativeBlocks.length > 0 ? blocksToPlainText(form.narrativeBlocks, 5000) : form.narrative} />
          </div>
        </div>
      )}

      {/* ── STEP 3: CONTENT & MEDIA ── */}
      {step === 3 && (
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-8">
          <h2 className="text-2xl font-bold text-[#0B2560]">Content & Media</h2>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Hero Description <span className="text-gray-400 font-normal">{form.heroDescription.length}/220</span>
            </label>
            <textarea value={form.heroDescription} onChange={(e) => updateForm({ heroDescription: e.target.value })} placeholder="A short, compelling pitch shown prominently at the top of the page — write for patients, not search engines." maxLength={220} rows={3} className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none text-sm leading-relaxed" />
            <p className="text-xs text-gray-400 mt-1">Shown directly under the page title. Leave blank to fall back to the start of the Treatment Narrative below.</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Treatment Narrative *</label>
            <p className="text-xs text-gray-400 mb-3">Rich content here directly improves Google ranking for this treatment page.</p>
            {form.narrativeBlocks.length === 0 && form.narrative.trim() && (
              <button
                type="button"
                onClick={() => updateForm({ narrativeBlocks: plainTextToBlocks(form.narrative) })}
                className="mb-3 text-xs font-semibold text-[#0B2560] bg-[#f6faff] border border-[#0B2560]/10 rounded-lg px-3 py-2 hover:bg-[#0B2560]/5 transition"
              >
                ✨ Convert existing text to blocks
              </button>
            )}
            <ContentBlockEditor
              blocks={form.narrativeBlocks}
              onChange={(next) => updateForm({ narrativeBlocks: next })}
              sourceSystem="content-block-service"
              serviceContext={{
                faq: form.faq,
                benefits: form.benefits,
                treatmentSteps: form.treatmentSteps,
                recoveryTime: form.recoveryTime,
                recoveryStages: form.recoveryStages,
                journeyPhases: form.journeyPhases,
                sessionsCount: form.sessionsCount,
                serviceName: form.name,
                journeyExplorer: form.journeyExplorer,
                journeyExplorerVisible: form.journeyExplorerVisible,
                painLevel: form.painLevel,
                comparisonVisible: form.comparisonVisible,
              }}
            />
            {form.narrativeBlocks.length === 0 && (
              <div className="mt-3">
                <label className="block text-xs font-semibold text-gray-500 mb-1">
                  Or use plain text for now <span className="text-gray-400 font-normal">{form.narrative.length}/5000</span>
                </label>
                <textarea value={form.narrative} onChange={(e) => updateForm({ narrative: e.target.value })} placeholder="Describe the treatment in detail — what it is, how it works, expected outcomes, who it's for. More detail = better SEO." rows={6} maxLength={5000} className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm leading-relaxed" />
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Hero Image *</label>
            <ImageUpload onUpload={(data) => updateForm({ heroImage: data })} label="Service Hero Image (3:2 crop on the detail page, 4:5 on listing cards)" folder={`dr-youth-clinic/services/${primaryLocation || "general"}`} />
            {form.heroImage?.url && (
              <div className="mt-3">
                <label className="block text-xs font-semibold text-gray-600 mb-2">Focal Point (keep the treatment area visible in both crops)</label>
                <FocalPointPicker
                  imageUrl={form.heroImage.url}
                  aspectRatio="3/2"
                  value={(form.heroImage as any).focalPoint}
                  onChange={(fp) => updateForm({ heroImage: { ...form.heroImage!, focalPoint: fp } as any })}
                />
              </div>
            )}
          </div>

          {/* Technology */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Technology / What Powers This Treatment</label>
            <textarea value={form.technology} onChange={(e) => updateForm({ technology: e.target.value })} placeholder="e.g., FDA-cleared Nd:YAG 1064nm laser with integrated cooling — targets melanin without damaging surrounding tissue…" rows={3} className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm leading-relaxed" />
            <p className="text-xs text-gray-400 mt-1">Shown as a dedicated &quot;Technology&quot; section on the service page — builds credibility.</p>
          </div>

          {/* Ideal For */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Ideal For</label>
            <p className="text-xs text-gray-400 mb-3">Who should consider this treatment? Add as tags (e.g., Pigmentation, Acne Scars, Dark Spots)</p>
            {form.idealFor.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {form.idealFor.map((tag, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 border border-blue-100 px-3 py-1 rounded-full text-xs font-medium">
                    {tag}
                    <button onClick={() => updateForm({ idealFor: form.idealFor.filter((_, j) => j !== i) })} className="text-blue-400 hover:text-red-500 leading-none">×</button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={newIdealFor}
                onChange={(e) => setNewIdealFor(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addIdealForTag(); } }}
                placeholder="Type a condition and press Enter…"
                className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button onClick={addIdealForTag} className="px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition">
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── STEP 4: TREATMENT JOURNEY & FAQ ── */}
      {step === 4 && (
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-10">
          <div>
            <h2 className="text-2xl font-bold text-[#0B2560]">Treatment Journey & FAQ</h2>
            <p className="text-sm text-gray-500 mt-1">These sections are the #1 patient questions — filling them converts browsers into bookers and boosts Google ranking.</p>
          </div>

          {/* Treatment Steps */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Treatment Journey Steps</label>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-1 rounded-lg">{form.treatmentSteps.length} steps</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">Walk the patient through what they&apos;ll experience — Consultation → Treatment → Recovery → Results</p>

            <div className="space-y-3">
              {form.treatmentSteps.map((ts, idx) => (
                <div key={idx} className="flex gap-3 p-4 border border-gray-100 rounded-xl bg-gray-50">
                  <div className="w-8 h-8 rounded-full bg-[#0B2560] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-1">
                    {idx + 1}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      value={ts.title}
                      onChange={(e) => {
                        const updated = [...form.treatmentSteps];
                        updated[idx] = { ...updated[idx], title: e.target.value };
                        updateForm({ treatmentSteps: updated });
                      }}
                      placeholder="Step title (e.g., Consultation, Treatment, Recovery)"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <textarea
                      value={ts.description}
                      onChange={(e) => {
                        const updated = [...form.treatmentSteps];
                        updated[idx] = { ...updated[idx], description: e.target.value };
                        updateForm({ treatmentSteps: updated });
                      }}
                      placeholder="What happens at this stage — be specific and reassuring…"
                      rows={2}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button onClick={() => updateForm({ treatmentSteps: form.treatmentSteps.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition mt-1">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ treatmentSteps: [...form.treatmentSteps, { title: "", description: "" }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-blue-200 text-blue-600 rounded-xl hover:bg-blue-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Step
            </button>
          </div>

          {/* Recovery Timeline */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Recovery Timeline</label>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-1 rounded-lg">{form.recoveryStages.length} stages</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">Shown as a 4-card grid under &quot;Recovery Timeline&quot;. Leave empty to use the generic default (Day 1 / Days 2–3 / Week 1 / Month 1+).</p>

            <div className="space-y-3">
              {form.recoveryStages.map((stage, idx) => (
                <div key={idx} className="p-4 border border-gray-100 rounded-xl bg-gray-50 space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={stage.phase}
                      onChange={(e) => { const updated = [...form.recoveryStages]; updated[idx] = { ...updated[idx], phase: e.target.value }; updateForm({ recoveryStages: updated }); }}
                      placeholder="Phase (e.g., Day 1)"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      value={stage.icon}
                      onChange={(e) => { const updated = [...form.recoveryStages]; updated[idx] = { ...updated[idx], icon: e.target.value }; updateForm({ recoveryStages: updated }); }}
                      placeholder="Icon (e.g., 🛌)"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      value={stage.label}
                      onChange={(e) => { const updated = [...form.recoveryStages]; updated[idx] = { ...updated[idx], label: e.target.value }; updateForm({ recoveryStages: updated }); }}
                      placeholder="Label (e.g., Immediate)"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex gap-2">
                    <textarea
                      value={stage.description}
                      onChange={(e) => { const updated = [...form.recoveryStages]; updated[idx] = { ...updated[idx], description: e.target.value }; updateForm({ recoveryStages: updated }); }}
                      placeholder="What to expect at this stage…"
                      rows={2}
                      className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button onClick={() => updateForm({ recoveryStages: form.recoveryStages.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition self-start mt-1">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ recoveryStages: [...form.recoveryStages, { phase: "", icon: "", label: "", description: "" }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-green-200 text-green-600 rounded-xl hover:bg-green-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Recovery Stage
            </button>
          </div>

          {/* Phase-Based Multi-Session Journey */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Multi-Session Journey (Phase 1–4)</label>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-1 rounded-lg">{form.journeyPhases.length}/4 phases set</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              A separate &quot;Phase 1–4&quot; timeline further down the page for multi-session treatments. Session ranges are calculated automatically from Total Sessions below. Each phase you fill in overrides that slot&apos;s generic title/description — leave any phase blank (or all of them) to use the default for just that slot.
            </p>

            <div className="mb-4 max-w-[180px]">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Total Sessions</label>
              <input
                type="number" min={1} max={30}
                value={form.sessionsCount}
                onChange={(e) => {
                  const raw = e.target.value;
                  updateForm({ sessionsCount: raw === "" ? 1 : Math.min(30, Math.max(1, Number(raw))) });
                }}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-3">
              {form.journeyPhases.map((phase, idx) => (
                <div key={idx} className="flex gap-3 p-4 border border-gray-100 rounded-xl bg-gray-50">
                  <div className="w-8 h-8 rounded-full bg-[#F5A623] text-[#0B2560] text-xs font-bold flex items-center justify-center shrink-0 mt-1">
                    {idx + 1}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input
                      value={phase.title}
                      onChange={(e) => { const updated = [...form.journeyPhases]; updated[idx] = { ...updated[idx], title: e.target.value }; updateForm({ journeyPhases: updated }); }}
                      placeholder="Phase title (e.g., Initial Assessment)"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <textarea
                      value={phase.description}
                      onChange={(e) => { const updated = [...form.journeyPhases]; updated[idx] = { ...updated[idx], description: e.target.value }; updateForm({ journeyPhases: updated }); }}
                      placeholder="What happens in this phase…"
                      rows={2}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button onClick={() => updateForm({ journeyPhases: form.journeyPhases.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition mt-1">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ journeyPhases: [...form.journeyPhases, { title: "", description: "" }] })}
              disabled={form.journeyPhases.length >= 4}
              className="mt-3 w-full py-3 border-2 border-dashed border-[#F5A623]/50 text-[#c47f10] rounded-xl hover:bg-[#F5A623]/5 transition text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus size={15} /> Add Phase {form.journeyPhases.length >= 4 ? "(max 4)" : ""}
            </button>
          </div>

          {/* Myths vs Facts */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Myths vs. Facts</label>
              <span className="text-xs text-orange-600 bg-orange-50 px-2 py-1 rounded-lg font-medium">🔥 High engagement</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">Patients often have misconceptions — clear them here. This section dramatically increases time-on-page and trust.</p>

            <div className="space-y-3">
              {form.myths.map((item, idx) => (
                <div key={idx} className="p-4 border border-gray-100 rounded-xl bg-gray-50 space-y-2">
                  <div className="flex gap-2">
                    <div className="flex-1 space-y-2">
                      <input
                        value={item.myth}
                        onChange={(e) => {
                          const updated = [...form.myths];
                          updated[idx] = { ...updated[idx], myth: e.target.value };
                          updateForm({ myths: updated });
                        }}
                        placeholder='Myth: e.g., "Laser treatments are painful and risky"'
                        className="w-full px-3 py-2 border border-red-100 bg-red-50/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                      />
                      <input
                        value={item.fact}
                        onChange={(e) => {
                          const updated = [...form.myths];
                          updated[idx] = { ...updated[idx], fact: e.target.value };
                          updateForm({ myths: updated });
                        }}
                        placeholder='Fact: e.g., "Our laser uses integrated cooling — most patients describe it as mild warmth"'
                        className="w-full px-3 py-2 border border-green-100 bg-green-50/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-300"
                      />
                    </div>
                    <button onClick={() => updateForm({ myths: form.myths.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition self-start mt-1">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ myths: [...form.myths, { myth: "", fact: "" }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-orange-200 text-orange-600 rounded-xl hover:bg-orange-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Myth vs. Fact
            </button>
          </div>

          {/* FAQ */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Frequently Asked Questions</label>
              <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg font-medium">⚡ Boosts Google ranking</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">These appear in Google&apos;s &quot;People Also Ask&quot; section and as rich result stars. Add 4–8 questions.</p>

            <div className="space-y-3">
              {form.faq.map((item, idx) => (
                <div key={idx} className="p-4 border border-gray-100 rounded-xl bg-gray-50 space-y-2">
                  <div className="flex gap-2">
                    <input
                      value={item.question}
                      onChange={(e) => {
                        const updated = [...form.faq];
                        updated[idx] = { ...updated[idx], question: e.target.value };
                        updateForm({ faq: updated });
                      }}
                      placeholder="Question (e.g., How many sessions are required?)"
                      className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button onClick={() => updateForm({ faq: form.faq.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <textarea
                    value={item.answer}
                    onChange={(e) => {
                      const updated = [...form.faq];
                      updated[idx] = { ...updated[idx], answer: e.target.value };
                      updateForm({ faq: updated });
                    }}
                    placeholder="Answer — write clearly for patients, not medical jargon…"
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ faq: [...form.faq, { question: "", answer: "" }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-emerald-200 text-emerald-600 rounded-xl hover:bg-emerald-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add FAQ
            </button>
          </div>

          {/* Interactive Journey Explorer */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Interactive Journey Explorer</label>
              <label className="flex items-center gap-1.5 text-xs text-gray-500">
                <input type="checkbox" checked={form.journeyExplorerVisible} onChange={(e) => updateForm({ journeyExplorerVisible: e.target.checked })} />
                Show on service page
              </label>
            </div>
            <p className="text-xs text-gray-400 mb-4">
              A clickable Today → Week 1 → Month 1 → Month 3 → Month 6 → Results explorer, separate from the AI journey simulator. Each stage is written by you/your doctors — add up to 6.
            </p>

            <div className="space-y-4">
              {form.journeyExplorer.map((stage, idx) => (
                <div key={idx} className="p-4 border border-gray-100 rounded-xl bg-gray-50 space-y-2.5">
                  <div className="flex gap-2 items-start">
                    <div className="flex-1 grid grid-cols-[1fr_100px] gap-2">
                      <input
                        value={stage.stage}
                        onChange={(e) => { const u = [...form.journeyExplorer]; u[idx] = { ...u[idx], stage: e.target.value }; updateForm({ journeyExplorer: u }); }}
                        placeholder="Stage label (e.g., Week 1)"
                        className="px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <input
                        type="number" min={0} max={100}
                        value={stage.progressPercent}
                        onChange={(e) => { const u = [...form.journeyExplorer]; u[idx] = { ...u[idx], progressPercent: Math.min(100, Math.max(0, Number(e.target.value))) }; updateForm({ journeyExplorer: u }); }}
                        placeholder="% progress"
                        className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button onClick={() => updateForm({ journeyExplorer: form.journeyExplorer.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition mt-1">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <textarea
                    value={stage.summary}
                    onChange={(e) => { const u = [...form.journeyExplorer]; u[idx] = { ...u[idx], summary: e.target.value }; updateForm({ journeyExplorer: u }); }}
                    placeholder="What's happening at this stage — 2-3 sentences…"
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <textarea
                    value={stage.doctorTip}
                    onChange={(e) => { const u = [...form.journeyExplorer]; u[idx] = { ...u[idx], doctorTip: e.target.value }; updateForm({ journeyExplorer: u }); }}
                    placeholder="Doctor's tip for this stage (optional)"
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="grid sm:grid-cols-2 gap-2">
                    <textarea
                      value={(stage.dos || []).join('\n')}
                      onChange={(e) => { const u = [...form.journeyExplorer]; u[idx] = { ...u[idx], dos: e.target.value.split('\n').filter(Boolean) }; updateForm({ journeyExplorer: u }); }}
                      placeholder={"Do's — one per line"}
                      rows={3}
                      className="w-full px-3 py-2 border border-green-100 bg-green-50/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-300"
                    />
                    <textarea
                      value={(stage.donts || []).join('\n')}
                      onChange={(e) => { const u = [...form.journeyExplorer]; u[idx] = { ...u[idx], donts: e.target.value.split('\n').filter(Boolean) }; updateForm({ journeyExplorer: u }); }}
                      placeholder={"Don'ts — one per line"}
                      rows={3}
                      className="w-full px-3 py-2 border border-red-100 bg-red-50/30 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ journeyExplorer: [...form.journeyExplorer, { stage: "", progressPercent: 0, summary: "", doctorTip: "", dos: [], donts: [], faqs: [] }] })}
              disabled={form.journeyExplorer.length >= 6}
              className="mt-3 w-full py-3 border-2 border-dashed border-blue-200 text-blue-600 rounded-xl hover:bg-blue-50 transition text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus size={15} /> Add Stage {form.journeyExplorer.length >= 6 ? "(max 6)" : ""}
            </button>
          </div>

          {/* Aftercare Calendar */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Aftercare Guide</label>
              <label className="flex items-center gap-1.5 text-xs text-gray-500">
                <input type="checkbox" checked={form.aftercareVisible} onChange={(e) => updateForm({ aftercareVisible: e.target.checked })} />
                Show on service page
              </label>
            </div>
            <p className="text-xs text-gray-400 mb-4">Everyday aftercare questions — when can I wash my hair, exercise, swim, travel, dye my hair?</p>

            <div className="space-y-3">
              {form.aftercareGuidance.map((item, idx) => (
                <div key={idx} className="p-4 border border-gray-100 rounded-xl bg-gray-50 space-y-2">
                  <div className="grid grid-cols-[1fr_140px_auto] gap-2">
                    <input
                      value={item.activity}
                      onChange={(e) => { const u = [...form.aftercareGuidance]; u[idx] = { ...u[idx], activity: e.target.value }; updateForm({ aftercareGuidance: u }); }}
                      placeholder="Activity (e.g., Washing hair)"
                      className="px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      value={item.waitPeriod}
                      onChange={(e) => { const u = [...form.aftercareGuidance]; u[idx] = { ...u[idx], waitPeriod: e.target.value }; updateForm({ aftercareGuidance: u }); }}
                      placeholder="Wait period (e.g., 24 hours)"
                      className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button onClick={() => updateForm({ aftercareGuidance: form.aftercareGuidance.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <textarea
                    value={item.guidance}
                    onChange={(e) => { const u = [...form.aftercareGuidance]; u[idx] = { ...u[idx], guidance: e.target.value }; updateForm({ aftercareGuidance: u }); }}
                    placeholder="Guidance — e.g., Use lukewarm water and a mild shampoo…"
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ aftercareGuidance: [...form.aftercareGuidance, { activity: "", waitPeriod: "", guidance: "" }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-blue-200 text-blue-600 rounded-xl hover:bg-blue-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Aftercare Item
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 5: BENEFITS & BEFORE/AFTER ── */}
      {step === 5 && (
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-10">
          <h2 className="text-2xl font-bold text-[#0B2560]">Benefits & Results Gallery</h2>

          {/* Benefits */}
          <div>
            <div className="flex justify-between items-center mb-4">
              <label className="text-base font-semibold text-gray-800">Why Choose This Treatment? *</label>
              {form.benefits.length > 0 && <span className="text-sm text-gray-500 bg-gray-50 px-3 py-1 rounded-lg">{form.benefits.length} added</span>}
            </div>

            <div className="space-y-3">
              {form.benefits.map((benefit, idx) => (
                <div key={idx} className="p-4 border border-gray-100 rounded-xl bg-gray-50">
                  <div className="flex gap-2 mb-3">
                    <select
                      value={benefit.icon}
                      onChange={(e) => {
                        const updated = [...form.benefits];
                        updated[idx] = { ...updated[idx], icon: e.target.value };
                        updateForm({ benefits: updated });
                      }}
                      className="px-3 py-2 border border-gray-200 rounded-lg text-lg"
                    >
                      {ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                    </select>
                    <input
                      type="text"
                      value={benefit.title}
                      onChange={(e) => {
                        const updated = [...form.benefits];
                        updated[idx] = { ...updated[idx], title: e.target.value };
                        updateForm({ benefits: updated });
                      }}
                      placeholder="Benefit title"
                      className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button onClick={() => updateForm({ benefits: form.benefits.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <textarea
                    value={benefit.description}
                    onChange={(e) => {
                      const updated = [...form.benefits];
                      updated[idx] = { ...updated[idx], description: e.target.value };
                      updateForm({ benefits: updated });
                    }}
                    placeholder="Benefit description"
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ benefits: [...form.benefits, { icon: "✨", title: "", description: "" }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-blue-200 text-blue-600 rounded-xl hover:bg-blue-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Benefit
            </button>
          </div>

          {/* Why Choose DR Youth Clinic (per-service trust points) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Why Choose DR Youth Clinic?</label>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-1 rounded-lg">{form.whyChooseUs.length} points</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">Clinic trust points shown near the bottom of this service&apos;s page. Leave empty to use the default clinic-wide points.</p>

            <div className="space-y-3">
              {form.whyChooseUs.map((point, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    value={point}
                    onChange={(e) => {
                      const updated = [...form.whyChooseUs];
                      updated[idx] = e.target.value;
                      updateForm({ whyChooseUs: updated });
                    }}
                    placeholder="e.g., FDA-approved technology and evidence-based protocols"
                    className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button onClick={() => updateForm({ whyChooseUs: form.whyChooseUs.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ whyChooseUs: [...form.whyChooseUs, ""] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-blue-200 text-blue-600 rounded-xl hover:bg-blue-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Trust Point
            </button>
          </div>

          {/* Treatment Comparison */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Treatment Comparison</label>
              <label className="flex items-center gap-1.5 text-xs text-gray-500">
                <input type="checkbox" checked={form.comparisonVisible} onChange={(e) => updateForm({ comparisonVisible: e.target.checked })} />
                Show on service page
              </label>
            </div>
            <p className="text-xs text-gray-400 mb-3">
              Shows a side-by-side comparison against similar treatments in the same category (price, sessions, recovery, etc. are pulled automatically — set pain level here).
            </p>
            <select
              value={form.painLevel}
              onChange={(e) => updateForm({ painLevel: e.target.value as any })}
              className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Pain level — not specified</option>
              <option value="None">None</option>
              <option value="Mild">Mild</option>
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
            </select>
          </div>

          {/* Before / After Image Pairs */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-base font-semibold text-gray-800">Before & After Gallery</label>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-1 rounded-lg">{form.beforeAfterImages.length} pairs</span>
            </div>
            <p className="text-xs text-gray-400 mb-4">Upload real patient result pairs — shown on the service page as proof of results.</p>

            <div className="space-y-5">
              {form.beforeAfterImages.map((pair, idx) => (
                <div key={idx} className="border border-gray-100 rounded-2xl overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-100">
                    <span className="text-sm font-semibold text-gray-700">Result Pair {idx + 1}</span>
                    <button onClick={() => updateForm({ beforeAfterImages: form.beforeAfterImages.filter((_, i) => i !== idx) })} className="text-gray-300 hover:text-red-400 transition flex items-center gap-1 text-xs">
                      <Trash2 size={13} /> Remove pair
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-4 p-4">
                    <div>
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Before</p>
                      {pair.before?.url ? (
                        <div className="relative aspect-square rounded-xl overflow-hidden border border-gray-100">
                          <img src={pair.before.url} alt="Before" className="w-full h-full object-cover" />
                          <button
                            onClick={() => {
                              const updated = [...form.beforeAfterImages];
                              updated[idx] = { ...updated[idx], before: null };
                              updateForm({ beforeAfterImages: updated });
                            }}
                            className="absolute top-2 right-2 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-red-500 transition"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <ImageUpload
                          onUpload={(data) => {
                            const updated = [...form.beforeAfterImages];
                            updated[idx] = { ...updated[idx], before: data };
                            updateForm({ beforeAfterImages: updated });
                          }}
                          label="Upload Before"
                          folder={`dr-youth-clinic/services/${primaryLocation || "general"}/before-after`}
                        />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">After</p>
                      {pair.after?.url ? (
                        <div className="relative aspect-square rounded-xl overflow-hidden border border-gray-100">
                          <img src={pair.after.url} alt="After" className="w-full h-full object-cover" />
                          <button
                            onClick={() => {
                              const updated = [...form.beforeAfterImages];
                              updated[idx] = { ...updated[idx], after: null };
                              updateForm({ beforeAfterImages: updated });
                            }}
                            className="absolute top-2 right-2 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-red-500 transition"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <ImageUpload
                          onUpload={(data) => {
                            const updated = [...form.beforeAfterImages];
                            updated[idx] = { ...updated[idx], after: data };
                            updateForm({ beforeAfterImages: updated });
                          }}
                          label="Upload After"
                          folder={`dr-youth-clinic/services/${primaryLocation || "general"}/before-after`}
                        />
                      )}
                    </div>
                  </div>
                  {pair.before?.url && pair.after?.url && (
                    <div className="px-4 pb-4">
                      <label className="block text-xs font-semibold text-gray-600 mb-2">
                        Focal Point (applied identically to both photos — 1:1 crop)
                      </label>
                      <FocalPointPicker
                        imageUrl={pair.after.url}
                        aspectRatio="1/1"
                        value={pair.focalPoint}
                        onChange={(fp) => {
                          const updated = [...form.beforeAfterImages];
                          updated[idx] = { ...updated[idx], focalPoint: fp };
                          updateForm({ beforeAfterImages: updated });
                        }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={() => updateForm({ beforeAfterImages: [...form.beforeAfterImages, { before: null, after: null }] })}
              className="mt-3 w-full py-3 border-2 border-dashed border-purple-200 text-purple-600 rounded-xl hover:bg-purple-50 transition text-sm font-medium flex items-center justify-center gap-2"
            >
              <Plus size={15} /> Add Before &amp; After Pair
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 6: PUBLISH ── */}
      {step === 6 && (
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 space-y-6">
          <h2 className="text-2xl font-bold text-[#0B2560]">Review & Publish</h2>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-3">Service Status</label>
            <div className="grid grid-cols-3 gap-3">
              {(["draft", "active", "hidden"] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => updateForm({ status })}
                  className={`p-4 rounded-xl border-2 transition text-left ${form.status === status ? "border-blue-600 bg-blue-50" : "border-gray-100 hover:border-gray-200"}`}
                >
                  <div className="font-semibold capitalize text-sm">{status}</div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {status === "draft" && "Only for admins"}
                    {status === "active" && "Public & bookable ✓"}
                    {status === "hidden" && "Hidden from public"}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#f6faff] p-5 rounded-xl border border-blue-50 space-y-3">
            <h3 className="font-bold text-[#0B2560] text-sm">Service Summary</h3>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <p><span className="text-gray-500">Name:</span> <span className="font-semibold">{form.name}</span></p>
              <p><span className="text-gray-500">Branch:</span> <span className="font-semibold capitalize">{form.targetLocations.join(", ") || "—"}</span></p>
              <p><span className="text-gray-500">Price:</span> <span className="font-semibold">{form.currency} {form.price}</span></p>
              <p><span className="text-gray-500">Duration:</span> <span className="font-semibold">{form.duration} mins</span></p>
              {form.sessionsRequired && <p><span className="text-gray-500">Sessions:</span> <span className="font-semibold">{form.sessionsRequired}</span></p>}
              {form.recoveryTime && <p><span className="text-gray-500">Recovery:</span> <span className="font-semibold">{form.recoveryTime}</span></p>}
              <p><span className="text-gray-500">FAQ:</span> <span className="font-semibold">{form.faq.length} Q&amp;As</span></p>
              <p><span className="text-gray-500">Journey:</span> <span className="font-semibold">{form.treatmentSteps.length} steps</span></p>
            </div>
            {computedSlug && (
              <p className="text-xs text-gray-400 font-mono pt-1 border-t border-blue-50">
                URL: /{isMultiCity ? "{every selected city}" : primaryLocation}/services/{categorySlug(form.category) || "category"}/{computedSlug}
              </p>
            )}
          </div>

          {/* Content Layout Engine — sidebar zone opt-in, per service. Old
              hardcoded sidebar keeps rendering for every service until this
              is switched on here. */}
          <div className="border-t border-gray-100 pt-6 space-y-4">
            <label className="flex items-center gap-3 cursor-pointer">
              <div
                onClick={() => updateForm({ layoutEngineEnabled: !form.layoutEngineEnabled })}
                className="rounded-full transition-colors shrink-0"
                style={{ width: "40px", height: "22px", background: form.layoutEngineEnabled ? "#0B2560" : "#d1d5db" }}
              >
                <div
                  className="bg-white rounded-full shadow transition-transform"
                  style={{ width: "18px", height: "18px", margin: "2px", transform: form.layoutEngineEnabled ? "translateX(18px)" : "translateX(0)" }}
                />
              </div>
              <span className="font-bold text-[#0B2560] text-sm">Use Content Layout Engine</span>
            </label>
            <p className="text-xs text-gray-500">
              When on, the sidebar is fully replaced by whatever you build below (instead of the fixed booking-card/eligibility-checker/EMI-calculator stack), and extra sections can be added to the main content column after the existing narrative. Every other part of this page is unaffected.
            </p>
            {form.layoutEngineEnabled && initialData?._id && (
              <LayoutEngineSectionBuilder
                pageType="service"
                pageId={initialData._id}
                zones={[{ name: "main", label: "Main Content" }, { name: "sidebar", label: "Sidebar" }]}
              />
            )}
            {form.layoutEngineEnabled && !initialData?._id && (
              <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
                Save this service first, then reopen it here to add sections.
              </p>
            )}
          </div>
        </div>
      )}

      {/* NAVIGATION */}
      <div className="flex gap-4 mt-8">
        {step > 1 && (
          <button onClick={() => { setError(""); setStep(step - 1); }} className="px-6 py-3 border border-gray-200 rounded-xl hover:bg-gray-50 transition text-sm font-medium">
            ← Previous
          </button>
        )}
        {step < TOTAL_STEPS ? (
          <button
            onClick={() => { if (validateStep(step)) { setError(""); setStep(step + 1); } }}
            className="ml-auto px-8 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition text-sm font-semibold"
          >
            Next →
          </button>
        ) : (
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="ml-auto px-8 py-3 bg-[#0B2560] text-white rounded-xl hover:bg-blue-900 transition text-sm font-semibold disabled:opacity-50"
          >
            {loading ? "Publishing…" : "Publish Service"}
          </button>
        )}
      </div>
    </div>
  );
}
