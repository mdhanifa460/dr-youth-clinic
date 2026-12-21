"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, CheckCircle, AlertCircle, Save } from "lucide-react";

type DisplaySettings = {
  showPriceOnCards: boolean;
  showDurationOnCards: boolean;
  showBeforeAfterOnPublic: boolean;
  showHowItWorksPage: boolean;
  showExploreTreatmentsPage: boolean;
  relatedServicesCount: number;
  carouselIntervalMs: number;
  homepageBranch: string;
};

const DEFAULTS: DisplaySettings = {
  showPriceOnCards: true,
  showDurationOnCards: true,
  showBeforeAfterOnPublic: true,
  showHowItWorksPage: false,
  showExploreTreatmentsPage: false,
  relatedServicesCount: 3,
  carouselIntervalMs: 5000,
  homepageBranch: "chennai",
};

const BRANCHES = [
  { value: "chennai", label: "Chennai" },
  { value: "bangalore", label: "Bangalore" },
  { value: "coimbatore", label: "Coimbatore" },
  { value: "kochi", label: "Kochi" },
];

const TOGGLES: { key: keyof DisplaySettings; label: string; desc: string }[] = [
  {
    key: "showPriceOnCards",
    label: "Price on Service Cards",
    desc: "Show the price badge on category and service listing cards on the public website.",
  },
  {
    key: "showDurationOnCards",
    label: "Duration on Service Cards",
    desc: "Show the session duration badge (e.g. 60 min) on service cards.",
  },
  {
    key: "showBeforeAfterOnPublic",
    label: "Before / After and Patient Reviews",
    desc: "Show before-and-after photos, the Results pages, and patient reviews on the homepage, About, Offers and service pages. Off by default for NMC advertising guidelines: get legal advice before turning this on.",
  },
  {
    key: "showHowItWorksPage",
    label: "How Our Treatments Work page (3D)",
    desc: "Publish /treatments/how-it-works and its links on service pages, in the sitemap and in any menu item that points to it. While off, the page is hidden from visitors and Google. Get the doctors to confirm its text before turning this on.",
  },
  {
    key: "showExploreTreatmentsPage",
    label: "Explore Treatments page",
    desc: "Publish /explore-treatments (treatment discovery page), list it in the sitemap and show any menu item that points to it. While off, the page is hidden from visitors and Google. Get the doctors to confirm its text before turning this on.",
  },
];

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors ${on ? "bg-[#0B2560]" : "bg-gray-200"}`}
      style={{ width: 44, height: 24 }}
    >
      <span
        className="inline-block bg-white rounded-full shadow transition-transform"
        style={{ width: 18, height: 18, transform: on ? "translateX(22px)" : "translateX(3px)" }}
      />
    </button>
  );
}

export default function DisplaySettingsPage() {
  const [form, setForm] = useState<DisplaySettings>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data?.display) setForm({ ...DEFAULTS, ...d.data.display });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  function set<K extends keyof DisplaySettings>(key: K, val: DisplaySettings[K]) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  async function save() {
    setSaving(true); setError(""); setSuccess(false);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display: form }),
      });
      const data = await res.json();
      if (!data.success) { setError(data.message || "Save failed"); return; }
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch {
      setError("Network error — please try again");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen bg-[#f6faff]">
      <Loader2 size={24} className="animate-spin text-gray-300" />
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f6faff]">
      <div className="max-w-2xl mx-auto px-6 py-10">

        <Link href="/admin/settings" className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-[#0B2560] transition mb-6">
          <ArrowLeft size={14} /> Settings
        </Link>

        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-[#0B2560]">Public Display</h1>
            <p className="text-gray-400 text-sm mt-0.5">Control what visitors see on service cards and detail pages.</p>
          </div>
          <button onClick={save} disabled={saving}
            className="inline-flex items-center gap-2 bg-[#0B2560] text-white px-5 py-2.5 rounded-xl font-semibold text-sm hover:bg-[#0d2d72] transition disabled:opacity-50 shadow-sm">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save
          </button>
        </div>

        {success && (
          <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded-xl mb-6">
            <CheckCircle size={14} /> Settings saved
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 bg-red-50 border border-red-100 text-red-600 text-sm px-4 py-3 rounded-xl mb-6">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        {/* Visibility toggles */}
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden mb-6">
          <div className="px-6 py-4 border-b border-gray-50">
            <h2 className="font-bold text-[#0B2560] text-sm">Visibility</h2>
            <p className="text-gray-400 text-xs mt-0.5">Show or hide elements across the public services section.</p>
          </div>
          <div className="divide-y divide-gray-50">
            {TOGGLES.map(({ key, label, desc }) => (
              <div key={key} className="flex items-center justify-between px-6 py-4 gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-700">{label}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{desc}</p>
                </div>
                <Toggle on={form[key] as boolean} onChange={() => set(key, !form[key] as any)} />
              </div>
            ))}
          </div>
        </div>

        {/* Homepage branch */}
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden mb-6">
          <div className="px-6 py-4 border-b border-gray-50">
            <h2 className="font-bold text-[#0B2560] text-sm">Homepage Branch</h2>
            <p className="text-gray-400 text-xs mt-0.5">The homepage&apos;s treatment cards and quick links open this branch&apos;s treatment pages, and it is the starting branch for the navbar and footer links until a visitor picks or opens a branch themselves. Changes show on the homepage within about 5 minutes.</p>
          </div>
          <div className="px-6 py-5">
            <label htmlFor="homepage-branch" className="sr-only">Homepage branch</label>
            <select
              id="homepage-branch"
              value={form.homepageBranch}
              onChange={(e) => set("homepageBranch", e.target.value)}
              className="w-full sm:w-64 border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-[#0B2560] bg-white focus:outline-none focus:ring-2 focus:ring-[#0B2560]/20"
            >
              {BRANCHES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </div>
        </div>

        {/* Related services count */}
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-50">
            <h2 className="font-bold text-[#0B2560] text-sm">Related Services</h2>
            <p className="text-gray-400 text-xs mt-0.5">How many related services show per page of the Related Treatments pager at the bottom of each service detail page. The pager paginates through however many related services exist, this many at a time.</p>
          </div>
          <div className="px-6 py-5">
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={2}
                max={12}
                value={form.relatedServicesCount}
                onChange={(e) => {
                  const n = Math.max(2, Math.min(12, Number(e.target.value) || 2));
                  set("relatedServicesCount", n);
                }}
                className="w-24 border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-[#0B2560] focus:outline-none focus:ring-2 focus:ring-[#0B2560]/20"
              />
              <span className="text-xs text-gray-400">per page (2–12)</span>
            </div>
          </div>
        </div>

        {/* Carousel auto-scroll interval */}
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden mt-6">
          <div className="px-6 py-4 border-b border-gray-50">
            <h2 className="font-bold text-[#0B2560] text-sm">Carousel Auto-Scroll</h2>
            <p className="text-gray-400 text-xs mt-0.5">How long each slide shows before auto-advancing — applies everywhere a multi-slide carousel appears site-wide (homepage hero, promotional banners on service pages). One setting, not per-page.</p>
          </div>
          <div className="px-6 py-5">
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={2}
                max={20}
                step={0.5}
                value={form.carouselIntervalMs / 1000}
                onChange={(e) => {
                  const seconds = Math.max(2, Math.min(20, Number(e.target.value) || 5));
                  set("carouselIntervalMs", Math.round(seconds * 1000));
                }}
                className="w-24 border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-[#0B2560] focus:outline-none focus:ring-2 focus:ring-[#0B2560]/20"
              />
              <span className="text-xs text-gray-400">seconds per slide (2–20)</span>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
