"use client";

import { useEffect, useMemo, useState } from "react";
import type { PartnerBranch, PartnerCategory, PartnerStatusDef, StatusColor } from "@/app/lib/partnerFinder/catalog";
import { DEFAULT_RADIUS_KM, STATUS_COLORS } from "@/app/lib/partnerFinder/catalog";
import { SETUP_LIMITS, sanitizeCatalog, slugify } from "@/app/lib/partnerFinder/settings";

// Partner Finder → Setup: every option shown on the Partner Finder page.
// Admins add, edit, reorder, turn off and delete partner types, branches
// (with their areas) and pipeline stages, and choose the "How many
// businesses" options and the monthly Google request cap. Anything with
// saved partners can be turned off but not deleted, so those partners keep
// their label. A new entry gets its ID from its name when saved; IDs never
// change afterwards.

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

type StatusDraft = {
  id: string;
  key: string;
  label: string;
  color: StatusColor;
  enabled: boolean;
};

type Saved = { branches: Record<string, number>; categories: Record<string, number>; statuses: Record<string, number> };
const NO_SAVED: Saved = { branches: {}, categories: {}, statuses: {} };

type Section = "categories" | "branches" | "statuses" | "options";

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

const toStatusDraft = (st: PartnerStatusDef): StatusDraft => ({
  id: nextId(), key: st.key, label: st.label, color: st.color, enabled: st.enabled !== false,
});

function uniqueSlug(base: string, taken: Set<string>, fallback: string): string {
  const root = slugify(base) || fallback;
  let slug = root;
  for (let i = 2; taken.has(slug); i++) slug = `${root}-${i}`;
  taken.add(slug);
  return slug;
}

type OptionsDraft = { countsText: string; monthlyLimit: string };

const counts = (t: string) => t.split(/[\s,]+/).filter(Boolean).map(Number);

/** Drafts → the payload the API validates. New entries get IDs here. */
export function draftsToCatalog(branches: BranchDraft[], categories: CategoryDraft[], statuses?: StatusDraft[], options?: OptionsDraft) {
  const slugs = new Set(branches.map((b) => b.slug).filter(Boolean));
  const keys = new Set(categories.map((c) => c.key).filter(Boolean));
  const stageKeys = new Set((statuses ?? []).map((st) => st.key).filter(Boolean));
  return {
    ...(statuses && {
      statuses: statuses.map((st) => ({
        key: st.key || uniqueSlug(st.label, stageKeys, "stage"),
        label: st.label, color: st.color, enabled: st.enabled,
      })),
    }),
    ...(options && {
      countOptions: counts(options.countsText),
      monthlyLimit: options.monthlyLimit.trim() === "" ? null : Number(options.monthlyLimit),
    }),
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

function StatusRow({ st, index, total, count, onChange, onMove, onRemove }: {
  st: StatusDraft; index: number; total: number; count: number;
  onChange: (p: Partial<StatusDraft>) => void; onMove: (by: number) => void; onRemove: () => void;
}) {
  return (
    <li className="py-2.5 flex flex-wrap items-center gap-3">
      <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_COLORS[st.color]} ${st.enabled ? "" : "opacity-50 line-through"}`}>
        {st.label || "New stage"}
      </span>
      <input className={`${input} max-w-[14rem]`} value={st.label} onChange={(e) => onChange({ label: e.target.value })} maxLength={40} placeholder="Stage name, e.g. Follow-up" aria-label="Stage name" />
      <select className={`${input} max-w-[8rem]`} value={st.color} onChange={(e) => onChange({ color: e.target.value as StatusColor })} aria-label="Colour">
        {(Object.keys(STATUS_COLORS) as StatusColor[]).map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
      </select>
      {index === 0 && <span className="text-xs text-gray-400">New saves start here</span>}
      {count > 0 && <span className="text-xs text-gray-400">{count} saved</span>}
      <div className="ml-auto">
        <RowControls
          index={index} total={total} onMove={onMove}
          enabled={st.enabled} onToggle={() => onChange({ enabled: !st.enabled })}
          removable={count === 0} removeHint={count ? `${count} saved partners: move them or turn it off instead` : "Delete"}
          onRemove={onRemove}
        />
      </div>
    </li>
  );
}

export default function SetupTab({ configured, onSaved }: { configured: boolean; onSaved: () => void }) {
  const [branches, setBranches] = useState<BranchDraft[]>([]);
  const [categories, setCategories] = useState<CategoryDraft[]>([]);
  const [statuses, setStatuses] = useState<StatusDraft[]>([]);
  const [options, setOptions] = useState<OptionsDraft>({ countsText: "", monthlyLimit: "" });
  const [defaultLimit, setDefaultLimit] = useState(300);
  const [saved, setSaved] = useState<Saved>(NO_SAVED);
  const [section, setSection] = useState<Section>("categories");
  const [open, setOpen] = useState<string>("");
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = (json: any) => {
    setBranches(json.branches.map(toBranchDraft));
    setCategories(json.categories.map(toCategoryDraft));
    setStatuses((json.statuses ?? []).map(toStatusDraft));
    setOptions({ countsText: (json.countOptions ?? []).join(", "), monthlyLimit: json.monthlyLimit == null ? "" : String(json.monthlyLimit) });
    if (typeof json.defaultMonthlyLimit === "number") setDefaultLimit(json.defaultMonthlyLimit);
    setSaved({ ...NO_SAVED, ...(json.saved ?? {}) });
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
  const editStatus = (id: string, p: Partial<StatusDraft>) => { setStatuses((ss) => ss.map((st) => (st.id === id ? { ...st, ...p } : st))); touch(); };

  const payload = useMemo(() => draftsToCatalog(branches, categories, statuses, options), [branches, categories, statuses, options]);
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

  const addStatus = () => {
    if (statuses.length >= SETUP_LIMITS.statuses) return;
    setStatuses((ss) => [...ss, { id: nextId(), key: "", label: "", color: "blue", enabled: true }]);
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

  const removeInfo = (savedCount: number) =>
    savedCount ? { removable: false, hint: `${savedCount} saved partners: turn it off instead` } : { removable: true, hint: "Delete" };

  const countList = counts(options.countsText);
  const sections: { id: Section; label: string; n?: number }[] = [
    { id: "categories", label: "Partner types", n: categories.length },
    { id: "branches", label: "Branches & areas", n: branches.length },
    { id: "statuses", label: "Pipeline stages", n: statuses.length },
    { id: "options", label: "Search options" },
  ];

  return (
    <div className="space-y-4 pb-20">
      <div className="flex flex-wrap items-center gap-2">
        {sections.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => { setSection(x.id); setOpen(""); }}
            aria-pressed={section === x.id}
            className={`px-3 py-1.5 rounded-full text-sm border transition ${section === x.id ? "bg-[#0B2545] text-white border-[#0B2545]" : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"}`}
          >
            {x.label}{x.n !== undefined ? <span className="opacity-60"> · {x.n}</span> : null}
          </button>
        ))}
        <p className="text-xs text-gray-500 ml-auto">Applies to everyone. Turned-off items are hidden; their saved partners stay.</p>
      </div>

      {section === "categories" && <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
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
            const { removable, hint } = removeInfo(count);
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
      </section>}

      {section === "branches" && <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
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
            const { removable, hint } = removeInfo(count);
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
      </section>}

      {section === "statuses" && <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Pipeline stages</h2>
            <p className="text-xs text-gray-500">The steps a saved partner moves through, in order. Shown as filters and in each partner’s status menu.</p>
          </div>
          <button type="button" onClick={addStatus} disabled={statuses.length >= SETUP_LIMITS.statuses} className="text-sm font-semibold px-3 py-2 rounded-lg bg-[#0B2545] text-white disabled:opacity-40">+ Add stage</button>
        </div>
        <ul className="divide-y divide-gray-100">
          {statuses.map((st, i) => (
            <StatusRow
              key={st.id} st={st} index={i} total={statuses.length}
              count={st.key ? saved.statuses[st.key] ?? 0 : 0}
              onChange={(p) => editStatus(st.id, p)}
              onMove={(by) => { setStatuses((ss) => move(ss, i, by)); touch(); }}
              onRemove={() => { setStatuses((ss) => ss.filter((x) => x.id !== st.id)); touch(); }}
            />
          ))}
        </ul>
      </section>}

      {section === "options" && <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 grid md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <h2 className="font-semibold text-gray-900">“How many businesses” choices</h2>
          <input
            className={input}
            value={options.countsText}
            onChange={(e) => { setOptions((o) => ({ ...o, countsText: e.target.value })); touch(); }}
            placeholder="15, 20, 30, 50, 60"
            aria-label="Result counts"
          />
          <div className="flex flex-wrap gap-1.5">
            {[...new Set(countList)].filter((n) => Number.isFinite(n)).sort((a, b) => a - b).map((n) => (
              <span key={n} className="px-2.5 py-1 rounded-full text-xs bg-gray-100 text-gray-700">{n}</span>
            ))}
          </div>
          <p className="text-xs text-gray-400">
            Separate with commas. Up to {SETUP_LIMITS.countOptions} choices, each {SETUP_LIMITS.minCount}–{SETUP_LIMITS.maxCount}. Bigger numbers use more Google requests.
          </p>
        </div>
        <div className="space-y-2">
          <h2 className="font-semibold text-gray-900">Monthly Google request cap</h2>
          <input
            className={input}
            type="number"
            min={SETUP_LIMITS.minMonthlyLimit}
            max={SETUP_LIMITS.maxMonthlyLimit}
            value={options.monthlyLimit}
            onChange={(e) => { setOptions((o) => ({ ...o, monthlyLimit: e.target.value })); touch(); }}
            placeholder={`Default: ${defaultLimit}`}
            aria-label="Monthly Google request cap"
          />
          <p className="text-xs text-gray-400">
            New searches stop for the month once this many requests are used. Leave empty for the default ({defaultLimit}). Google gives 1,000 free a month.
          </p>
        </div>
      </section>}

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
