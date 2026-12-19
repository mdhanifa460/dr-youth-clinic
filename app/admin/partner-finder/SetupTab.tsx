"use client";

import { useEffect, useMemo, useState } from "react";
import type { PartnerBranch, PartnerCategory } from "@/app/lib/partnerFinder/catalog";
import { DEFAULT_RADIUS_KM } from "@/app/lib/partnerFinder/catalog";
import { SETUP_LIMITS, isBuiltInBranch, isBuiltInCategory, sanitizeCatalog, slugify } from "@/app/lib/partnerFinder/settings";

// Partner Finder → Setup: add, edit, reorder and turn off partner types and
// branches (with their areas). Lists are edited as one line per item. A new
// entry gets its ID from its name when saved; IDs never change afterwards.

type BranchDraft = {
  id: string;            // local only
  slug: string;          // "" until first saved
  city: string;
  state: string;
  lat: string;
  lng: string;
  radiusKm: string;
  areasText: string;
  enabled: boolean;
};

type CategoryDraft = {
  id: string;
  key: string;
  label: string;
  queriesText: string;
  pitchText: string;
  decisionMaker: string;
  why: string;
  enabled: boolean;
};

type Saved = { branches: Record<string, number>; categories: Record<string, number> };

const lines = (t: string) => t.split("\n").map((s) => s.trim()).filter(Boolean);
let localId = 0;
const nextId = () => `n${++localId}`;

const toBranchDraft = (b: PartnerBranch): BranchDraft => ({
  id: nextId(), slug: b.slug, city: b.city, state: b.state, lat: String(b.lat), lng: String(b.lng),
  radiusKm: String(b.radiusKm ?? DEFAULT_RADIUS_KM), areasText: b.areas.join("\n"), enabled: b.enabled !== false,
});

const toCategoryDraft = (c: PartnerCategory): CategoryDraft => ({
  id: nextId(), key: c.key, label: c.label, queriesText: c.queries.join("\n"), pitchText: c.pitch.join("\n"),
  decisionMaker: c.decisionMaker, why: c.why, enabled: c.enabled !== false,
});

function uniqueSlug(base: string, taken: Set<string>, fallback: string): string {
  const root = slugify(base) || fallback;
  let slug = root;
  for (let i = 2; taken.has(slug); i++) slug = `${root}-${i}`;
  taken.add(slug);
  return slug;
}

/** Drafts → the payload the API validates. New entries get IDs here. */
export function draftsToCatalog(branches: BranchDraft[], categories: CategoryDraft[]) {
  const slugs = new Set(branches.map((b) => b.slug).filter(Boolean));
  const keys = new Set(categories.map((c) => c.key).filter(Boolean));
  return {
    branches: branches.map((b) => ({
      slug: b.slug || uniqueSlug(b.city, slugs, "branch"),
      city: b.city, state: b.state,
      lat: b.lat.trim() === "" ? NaN : Number(b.lat),
      lng: b.lng.trim() === "" ? NaN : Number(b.lng),
      radiusKm: Number(b.radiusKm) || DEFAULT_RADIUS_KM,
      areas: lines(b.areasText),
      enabled: b.enabled,
    })),
    categories: categories.map((c) => ({
      key: c.key || uniqueSlug(c.label, keys, "partner"),
      label: c.label, queries: lines(c.queriesText), pitch: lines(c.pitchText),
      decisionMaker: c.decisionMaker, why: c.why, enabled: c.enabled,
    })),
  };
}

const input = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B2545]/20";
const label = "block text-xs font-semibold text-gray-500 mb-1";

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

function RowControls({ index, total, onMove, enabled, onToggle, removable, removeHint, onRemove }: {
  index: number; total: number; onMove: (by: number) => void;
  enabled: boolean; onToggle: () => void;
  removable: boolean; removeHint: string; onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up" className="px-2 py-1 rounded border border-gray-200 text-xs disabled:opacity-30">↑</button>
      <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label="Move down" className="px-2 py-1 rounded border border-gray-200 text-xs disabled:opacity-30">↓</button>
      <label className="flex items-center gap-1 text-xs text-gray-600 ml-1">
        <input type="checkbox" checked={enabled} onChange={onToggle} /> On
      </label>
      <button
        type="button"
        onClick={onRemove}
        disabled={!removable}
        title={removeHint}
        className="px-2 py-1 rounded text-xs text-red-700 hover:bg-red-50 disabled:text-gray-300 disabled:hover:bg-transparent"
      >
        Delete
      </button>
    </div>
  );
}

function BranchEditor({ b, onChange, configured }: { b: BranchDraft; onChange: (p: Partial<BranchDraft>) => void; configured: boolean }) {
  const [address, setAddress] = useState("");
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState("");
  const areaCount = lines(b.areasText).length;

  const locate = async () => {
    setLocating(true);
    setNote("");
    try {
      const json = await (await fetch("/api/admin/partner-finder/settings/locate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: address || [b.city, b.state].filter(Boolean).join(", ") }),
      })).json();
      if (!json.success) throw new Error(json.message);
      onChange({ lat: String(json.lat), lng: String(json.lng) });
      setNote(`Found: ${json.address}`);
    } catch (e: any) {
      setNote(e.message || "Couldn't find that address.");
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="grid md:grid-cols-2 gap-4 pt-3">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>City</label><input className={input} value={b.city} onChange={(e) => onChange({ city: e.target.value })} maxLength={60} /></div>
          <div><label className={label}>State</label><input className={input} value={b.state} onChange={(e) => onChange({ state: e.target.value })} maxLength={60} /></div>
        </div>
        <div>
          <label className={label}>Clinic location</label>
          <div className="flex gap-2">
            <input className={input} placeholder="Clinic address, e.g. 12 MG Road, Kochi" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} />
            <button type="button" onClick={locate} disabled={locating || !configured} title={configured ? "Uses 1 Google request" : "Needs the Google Places key"} className="shrink-0 px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium hover:bg-gray-50 disabled:opacity-40">
              {locating ? "Finding…" : "📍 Find on map"}
            </button>
          </div>
          {note && <p className="text-xs text-gray-500 mt-1">{note}</p>}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><label className={label}>Latitude</label><input className={input} inputMode="decimal" value={b.lat} onChange={(e) => onChange({ lat: e.target.value })} placeholder="13.0860" /></div>
          <div><label className={label}>Longitude</label><input className={input} inputMode="decimal" value={b.lng} onChange={(e) => onChange({ lng: e.target.value })} placeholder="80.2180" /></div>
          <div><label className={label}>Search radius (km)</label><input className={input} type="number" min={1} max={50} value={b.radiusKm} onChange={(e) => onChange({ radiusKm: e.target.value })} /></div>
        </div>
        <p className="text-xs text-gray-400">Tip: in Google Maps, right-click the clinic and click the numbers at the top to copy latitude, longitude.</p>
      </div>
      <div>
        <label className={label}>Areas, one per line, nearest first ({areaCount}/{SETUP_LIMITS.areasPerBranch})</label>
        <textarea className={`${input} h-56 font-mono`} value={b.areasText} onChange={(e) => onChange({ areasText: e.target.value })} />
        <p className="text-xs text-gray-400 mt-1">The first three are picked by default when someone chooses this branch.</p>
      </div>
    </div>
  );
}

function CategoryEditor({ c, onChange }: { c: CategoryDraft; onChange: (p: Partial<CategoryDraft>) => void }) {
  return (
    <div className="grid md:grid-cols-2 gap-4 pt-3">
      <div className="space-y-3">
        <div><label className={label}>Name</label><input className={input} value={c.label} onChange={(e) => onChange({ label: e.target.value })} maxLength={80} placeholder="e.g. Dental clinics" /></div>
        <div>
          <label className={label}>Google search phrases, one per line (up to {SETUP_LIMITS.queriesPerCategory})</label>
          <textarea className={`${input} h-24`} value={c.queriesText} onChange={(e) => onChange({ queriesText: e.target.value })} placeholder={"dental clinic\ndentist"} />
          <p className="text-xs text-gray-400 mt-1">What you’d type into Google Maps. The first is used most. The area and city are added for you.</p>
        </div>
        <div><label className={label}>Who to ask for</label><input className={input} value={c.decisionMaker} onChange={(e) => onChange({ decisionMaker: e.target.value })} maxLength={80} placeholder="Owner" /></div>
      </div>
      <div className="space-y-3">
        <div>
          <label className={label}>What we offer them, one per line</label>
          <textarea className={`${input} h-24`} value={c.pitchText} onChange={(e) => onChange({ pitchText: e.target.value })} placeholder={"Referral commission\nJoint offers"} />
        </div>
        <div>
          <label className={label}>Why they’d refer patients</label>
          <textarea className={`${input} h-24`} value={c.why} onChange={(e) => onChange({ why: e.target.value })} maxLength={300} />
          <p className="text-xs text-gray-400 mt-1">Shown on each result and used by the AI message drafts.</p>
        </div>
      </div>
    </div>
  );
}

export default function SetupTab({ configured, onSaved }: { configured: boolean; onSaved: () => void }) {
  const [branches, setBranches] = useState<BranchDraft[]>([]);
  const [categories, setCategories] = useState<CategoryDraft[]>([]);
  const [saved, setSaved] = useState<Saved>({ branches: {}, categories: {} });
  const [open, setOpen] = useState<string>("");
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = (json: any) => {
    setBranches(json.branches.map(toBranchDraft));
    setCategories(json.categories.map(toCategoryDraft));
    setSaved(json.saved ?? { branches: {}, categories: {} });
    setDirty(false);
  };

  useEffect(() => {
    fetch("/api/admin/partner-finder/settings")
      .then((r) => r.json())
      .then((json) => {
        if (!json.success) throw new Error(json.message || "Failed to load set-up");
        apply(json);
        setLoaded(true);
      })
      .catch((e) => setMessage({ ok: false, text: e.message }));
  }, []);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const touch = () => { setDirty(true); setMessage(null); };
  const editBranch = (id: string, p: Partial<BranchDraft>) => { setBranches((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b))); touch(); };
  const editCategory = (id: string, p: Partial<CategoryDraft>) => { setCategories((cs) => cs.map((c) => (c.id === id ? { ...c, ...p } : c))); touch(); };

  const payload = useMemo(() => draftsToCatalog(branches, categories), [branches, categories]);
  const problem = useMemo(() => { const r = sanitizeCatalog(payload); return r.ok ? "" : r.error; }, [payload]);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const json = await (await fetch("/api/admin/partner-finder/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })).json();
      if (!json.success) throw new Error(json.message || "Save failed");
      apply(json);
      setOpen("");
      setMessage({ ok: true, text: "Saved. Find partners now uses the new set-up." });
      onSaved();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const addCategory = () => {
    if (categories.length >= SETUP_LIMITS.categories) return;
    const d: CategoryDraft = { id: nextId(), key: "", label: "", queriesText: "", pitchText: "", decisionMaker: "Owner", why: "", enabled: true };
    setCategories((cs) => [...cs, d]);
    setOpen(d.id);
    touch();
  };

  const addBranch = () => {
    if (branches.length >= SETUP_LIMITS.branches) return;
    const d: BranchDraft = { id: nextId(), slug: "", city: "", state: "", lat: "", lng: "", radiusKm: String(DEFAULT_RADIUS_KM), areasText: "", enabled: true };
    setBranches((bs) => [...bs, d]);
    setOpen(d.id);
    touch();
  };

  if (!loaded) {
    return message
      ? <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{message.text}</p>
      : <p className="text-sm text-gray-500">Loading set-up…</p>;
  }

  const removeInfo = (builtIn: boolean, savedCount: number) => {
    if (builtIn) return { removable: false, hint: "Built-in: turn it off instead" };
    if (savedCount) return { removable: false, hint: `${savedCount} saved partners: turn it off instead` };
    return { removable: true, hint: "Delete" };
  };

  return (
    <div className="space-y-6 pb-20">
      <p className="text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
        Changes here apply to everyone using Partner Finder. Turning something off hides it from searches; partners already saved under it stay in Saved partners.
      </p>

      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Partner types</h2>
            <p className="text-xs text-gray-500">The kinds of business to look for, what to search Google for, and what to offer them.</p>
          </div>
          <button type="button" onClick={addCategory} disabled={categories.length >= SETUP_LIMITS.categories} className="text-sm font-semibold px-3 py-2 rounded-lg bg-[#0B2545] text-white disabled:opacity-40">+ Add partner type</button>
        </div>
        <ul className="divide-y divide-gray-100">
          {categories.map((c, i) => {
            const count = c.key ? saved.categories[c.key] ?? 0 : 0;
            const { removable, hint } = removeInfo(Boolean(c.key) && isBuiltInCategory(c.key), count);
            return (
              <li key={c.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => setOpen(open === c.id ? "" : c.id)} className={`text-left text-sm font-medium ${c.enabled ? "text-gray-900" : "text-gray-400 line-through"}`}>
                    {open === c.id ? "▾" : "▸"} {c.label || "New partner type"}
                    <span className="ml-2 text-xs font-normal text-gray-400">{lines(c.queriesText).slice(0, 2).join(", ")}{count ? ` · ${count} saved` : ""}</span>
                  </button>
                  <RowControls
                    index={i} total={categories.length}
                    onMove={(by) => { setCategories((cs) => move(cs, i, by)); touch(); }}
                    enabled={c.enabled} onToggle={() => editCategory(c.id, { enabled: !c.enabled })}
                    removable={removable} removeHint={hint}
                    onRemove={() => { setCategories((cs) => cs.filter((x) => x.id !== c.id)); touch(); }}
                  />
                </div>
                {open === c.id && <CategoryEditor c={c} onChange={(p) => editCategory(c.id, p)} />}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Branches & areas</h2>
            <p className="text-xs text-gray-500">Where each clinic is, how far around it to search, and the areas staff can pick.</p>
          </div>
          <button type="button" onClick={addBranch} disabled={branches.length >= SETUP_LIMITS.branches} className="text-sm font-semibold px-3 py-2 rounded-lg bg-[#0B2545] text-white disabled:opacity-40">+ Add branch</button>
        </div>
        <ul className="divide-y divide-gray-100">
          {branches.map((b, i) => {
            const count = b.slug ? saved.branches[b.slug] ?? 0 : 0;
            const { removable, hint } = removeInfo(Boolean(b.slug) && isBuiltInBranch(b.slug), count);
            return (
              <li key={b.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => setOpen(open === b.id ? "" : b.id)} className={`text-left text-sm font-medium ${b.enabled ? "text-gray-900" : "text-gray-400 line-through"}`}>
                    {open === b.id ? "▾" : "▸"} {b.city || "New branch"}{b.state ? `, ${b.state}` : ""}
                    <span className="ml-2 text-xs font-normal text-gray-400">{lines(b.areasText).length} areas · {b.radiusKm || DEFAULT_RADIUS_KM} km{count ? ` · ${count} saved` : ""}</span>
                  </button>
                  <RowControls
                    index={i} total={branches.length}
                    onMove={(by) => { setBranches((bs) => move(bs, i, by)); touch(); }}
                    enabled={b.enabled} onToggle={() => editBranch(b.id, { enabled: !b.enabled })}
                    removable={removable} removeHint={hint}
                    onRemove={() => { setBranches((bs) => bs.filter((x) => x.id !== b.id)); touch(); }}
                  />
                </div>
                {open === b.id && <BranchEditor b={b} configured={configured} onChange={(p) => editBranch(b.id, p)} />}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-gray-400">Staff limited to certain clinics only see a new branch if its city matches one of their clinics.</p>
      </section>

      <div className="fixed bottom-0 left-64 right-0 bg-white/95 border-t border-gray-200 px-6 py-3 flex flex-wrap items-center justify-end gap-3 z-10">
        {message && <span role="status" className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span>}
        {!message && dirty && problem && <span className="text-sm text-amber-700">{problem}</span>}
        {!message && dirty && !problem && <span className="text-sm text-gray-500">Unsaved changes</span>}
        <button
          type="button"
          onClick={() => { setMessage(null); fetch("/api/admin/partner-finder/settings").then((r) => r.json()).then((j) => j.success && apply(j)); }}
          disabled={!dirty || saving}
          className="text-sm font-medium px-3 py-2 rounded-lg border border-gray-200 disabled:opacity-40"
        >
          Undo changes
        </button>
        <button type="button" onClick={save} disabled={!dirty || saving || Boolean(problem)} className="text-sm font-semibold px-4 py-2 rounded-lg bg-[#0B2545] text-white disabled:opacity-40">
          {saving ? "Saving…" : "Save set-up"}
        </button>
      </div>
    </div>
  );
}
