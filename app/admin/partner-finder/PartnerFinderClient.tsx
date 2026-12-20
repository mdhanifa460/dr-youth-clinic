"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PartnerBranch, PartnerCategory, PartnerStatus, PartnerStatusDef } from "@/app/lib/partnerFinder/catalog";
import { DEFAULT_PARTNER_STATUSES, statusClass, statusLabel } from "@/app/lib/partnerFinder/catalog";
import { partnersToCsv } from "@/app/lib/partnerFinder/csv";
import SetupTab from "./SetupTab";
import { GOOGLE_FREE_MONTHLY_REQUESTS, PARTNER_SEARCH_CACHE_DAYS, maxRequestsFor, usageLevel } from "@/app/lib/partnerFinder/cost";

// ─── Types ────────────────────────────────────────────────────────────────────

type Config = {
  configured: boolean;
  canEdit: boolean;
  usage: { used: number; limit: number };
  branches: PartnerBranch[];
  categories: PartnerCategory[];
  /** Turned-off ones too, for labelling saved partners. */
  allBranches?: PartnerBranch[];
  allCategories?: PartnerCategory[];
  /** Pipeline stages from Setup, turned-off ones too (for labels). */
  statuses?: PartnerStatusDef[];
  countOptions: number[];
  pipeline: Partial<Record<PartnerStatus, number>>;
};

type Contacts = { checked?: boolean; reachable?: boolean; emails?: string[]; instagram?: string; facebook?: string };

export type FoundPartner = Contacts & {
  placeId: string;
  name: string;
  address: string;
  shortAddress: string;
  phone: string;
  intlPhone: string;
  whatsapp: string;
  website: string;
  mapsUrl: string;
  rating: number | null;
  ratingCount: number;
  type: string;
  distanceKm: number | null;
  categoryKey: string;
  area: string;
  saved: { id: string; status: PartnerStatus } | null;
};

type SavedPartner = {
  _id: string;
  placeId: string;
  branch: string;
  categoryKey: string;
  area: string;
  name: string;
  status: PartnerStatus;
  notes: string;
  owner: string;
  stale: boolean;
  updatedAt: string;
  details: {
    address: string; phone: string; whatsapp: string; website: string; mapsUrl: string;
    rating: number | null; ratingCount: number; distanceKm: number | null;
    emails: string[]; instagram: string; facebook: string;
  };
};

const NAVY = "#0B2545";

const stagesOf = (config: Config) => (config.statuses?.length ? config.statuses : DEFAULT_PARTNER_STATUSES);

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`px-3 py-1.5 rounded-full text-sm border transition ${on ? "bg-[#0B2545] text-white border-[#0B2545]" : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"}`}
    >
      {children}
    </button>
  );
}

function templateOpener(p: { name: string; area: string }, cat: PartnerCategory | undefined, branch: PartnerBranch | undefined) {
  const city = branch?.city ?? "";
  return `Hi ${p.name} team! This is Dr Youth Clinic${city ? `, ${city}` : ""} — skin, hair and aesthetic care by dermatologists. ${cat ? `We'd love to work with ${cat.label.toLowerCase()} like you: ${cat.pitch.slice(0, 2).join(" and ").toLowerCase()}.` : ""} Could we have a 10-minute call or drop by this week?\n\nTeam Dr Youth Clinic${city ? `, ${city}` : ""}`;
}

function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Message drafting (shared by found + saved cards) ─────────────────────────

function OpenerPanel({ partner, category, branch, whatsapp, email }: {
  partner: { name: string; area: string; categoryKey: string };
  category?: PartnerCategory;
  branch?: PartnerBranch;
  whatsapp: string;
  email?: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "whatsapp" | "email">("");
  const [note, setNote] = useState("");
  // A channel drafted once is "Draft again" next time, which asks the AI for
  // a new version; the first click reuses a saved draft at no AI cost.
  const [drafted, setDrafted] = useState<{ whatsapp?: boolean; email?: boolean }>({});

  const draft = async (channel: "whatsapp" | "email") => {
    setBusy(channel);
    setNote("");
    try {
      const res = await fetch("/api/admin/partner-finder/opener", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch: branch?.slug, categoryKey: partner.categoryKey, name: partner.name, area: partner.area, channel, fresh: Boolean(drafted[channel]) }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message);
      setText(json.text);
      setDrafted((d) => ({ ...d, [channel]: true }));
    } catch {
      setText(templateOpener(partner, category, branch));
      setNote("AI unavailable — showing a template instead.");
    } finally {
      setBusy("");
    }
  };

  const subject = text.match(/^Subject:\s*(.+)$/m)?.[1] ?? `Partnership with Dr Youth Clinic`;
  const emailBody = text.replace(/^Subject:.*\n+/m, "");

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => draft("whatsapp")} disabled={!!busy} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-50">
          {busy === "whatsapp" ? "Writing…" : drafted.whatsapp ? "↻ Draft WhatsApp again" : "✍️ Draft WhatsApp message"}
        </button>
        <button onClick={() => draft("email")} disabled={!!busy} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-50">
          {busy === "email" ? "Writing…" : drafted.email ? "↻ Draft email again" : "✉️ Draft email"}
        </button>
      </div>
      {text && (
        <div className="space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className="w-full text-sm border border-gray-200 rounded-lg p-2" />
          {note && <p className="text-xs text-amber-700">{note}</p>}
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <button onClick={() => navigator.clipboard.writeText(text)} className="px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200">Copy</button>
            {whatsapp && (
              <a href={`${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">Open in WhatsApp</a>
            )}
            {email && (
              <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`} className="px-3 py-1.5 rounded-lg bg-[#0B2545] text-white">Open in email</a>
            )}
          </div>
          <p className="text-[11px] text-gray-500">Review before sending. Message businesses only, at their published business contacts.</p>
        </div>
      )}
    </div>
  );
}

// ─── Contact row ──────────────────────────────────────────────────────────────

function ContactLinks({ phone, whatsapp, website, emails, instagram, facebook, mapsUrl }: {
  phone?: string; whatsapp?: string; website?: string; emails?: string[]; instagram?: string; facebook?: string; mapsUrl?: string;
}) {
  const item = "flex items-baseline gap-2 min-w-0";
  const label = "text-[11px] font-semibold uppercase tracking-wide text-gray-500 w-20 shrink-0";
  const link = "text-sm text-[#0B2560] hover:underline truncate";
  return (
    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5">
      <div className={item}><span className={label}>Phone</span>{phone ? <a className={link} href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a> : <span className="text-sm text-gray-400">—</span>}</div>
      <div className={item}><span className={label}>WhatsApp</span>{whatsapp ? <a className={link} href={whatsapp} target="_blank" rel="noopener noreferrer" title="Mobile number — WhatsApp likely">Mobile · likely</a> : <span className="text-sm text-gray-400">Landline / none</span>}</div>
      <div className={item}><span className={label}>Email</span>{emails?.length ? <a className={link} href={`mailto:${emails[0]}`}>{emails[0]}</a> : <span className="text-sm text-gray-400">—</span>}</div>
      <div className={item}><span className={label}>Website</span>{website ? <a className={link} href={website} target="_blank" rel="noopener noreferrer">{website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a> : <span className="text-sm text-gray-400">—</span>}</div>
      <div className={item}><span className={label}>Social</span>
        <span className="flex gap-3 min-w-0">
          {instagram && <a className={link} href={instagram} target="_blank" rel="noopener noreferrer">Instagram</a>}
          {facebook && <a className={link} href={facebook} target="_blank" rel="noopener noreferrer">Facebook</a>}
          {!instagram && !facebook && <span className="text-sm text-gray-400">—</span>}
        </span>
      </div>
      <div className={item}><span className={label}>Google</span>{mapsUrl ? <a className={link} href={mapsUrl} target="_blank" rel="noopener noreferrer">Open in Maps</a> : <span className="text-sm text-gray-400">—</span>}</div>
    </div>
  );
}

// ─── Found partner card ───────────────────────────────────────────────────────

function PartnerCard({ p, category, branch, canEdit, statuses, onSave }: {
  p: FoundPartner; category?: PartnerCategory; branch?: PartnerBranch; canEdit: boolean; statuses: PartnerStatusDef[]; onSave: (p: FoundPartner) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [showMsg, setShowMsg] = useState(false);
  return (
    <article className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-gray-900 truncate" title={p.name}>{p.name}</h3>
          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs">
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">✓ Open on Google</span>
            {category && <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800">{category.label}</span>}
            <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{p.area}</span>
            {p.distanceKm !== null && <span className="text-gray-500">{p.distanceKm} km from clinic</span>}
            {p.rating !== null && <span className="text-gray-500">★ {p.rating.toFixed(1)} ({p.ratingCount})</span>}
          </div>
        </div>
        {p.saved ? (
          <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${statusClass(p.saved.status, statuses)}`}>Saved · {statusLabel(p.saved.status, statuses)}</span>
        ) : canEdit ? (
          <button
            onClick={async () => { setSaving(true); await onSave(p); setSaving(false); }}
            disabled={saving}
            className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#0B2545] text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "＋ Save"}
          </button>
        ) : null}
      </div>

      <p className="text-xs text-gray-500">{p.shortAddress}</p>

      <div className="rounded-xl bg-gray-50 p-3">
        <ContactLinks phone={p.phone} whatsapp={p.whatsapp} website={p.website} emails={p.emails} instagram={p.instagram} facebook={p.facebook} mapsUrl={p.mapsUrl} />
        {p.website && !p.checked && <p className="text-[11px] text-gray-500 mt-1.5">Checking website for email and social pages…</p>}
        {p.checked && p.website && !p.reachable && <p className="text-[11px] text-amber-700 mt-1.5">Website didn’t load — it may be down.</p>}
      </div>

      {category && (
        <div className="border-l-2 border-[#0B2545] pl-3 space-y-1.5">
          <p className="text-xs font-semibold text-[#0B2560]">What to pitch</p>
          <div className="flex flex-wrap gap-1.5">
            {category.pitch.map((s) => <span key={s} className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-900">{s}</span>)}
          </div>
          <p className="text-xs text-gray-700"><span className="font-semibold">Talk to:</span> {category.decisionMaker}</p>
          <p className="text-xs text-gray-500 italic">{category.why}</p>
        </div>
      )}

      {canEdit && (
        <div>
          <button onClick={() => setShowMsg((s) => !s)} className="text-xs font-semibold text-[#0B2560] hover:underline">
            {showMsg ? "Hide message" : "Write a first message →"}
          </button>
          {showMsg && <div className="mt-2"><OpenerPanel partner={p} category={category} branch={branch} whatsapp={p.whatsapp} email={p.emails?.[0]} /></div>}
        </div>
      )}
    </article>
  );
}

// ─── Saved partners (pipeline) ────────────────────────────────────────────────

function SavedTab({ config }: { config: Config }) {
  const allBranches = config.allBranches ?? config.branches;
  const allCategories = config.allCategories ?? config.categories;
  const stages = stagesOf(config);
  const [rows, setRows] = useState<SavedPartner[]>([]);
  const [branch, setBranch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (branch) qs.set("branch", branch);
      if (status) qs.set("status", status);
      const json = await (await fetch(`/api/admin/partner-finder/prospects?${qs}`)).json();
      if (!json.success) throw new Error(json.message);
      setRows(json.prospects);
    } catch (e: any) {
      setError(e.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [branch, status]);
  useEffect(() => { load(); }, [load]);

  const patch = async (id: string, body: Partial<Pick<SavedPartner, "status" | "notes" | "owner">>) => {
    setRows((r) => r.map((x) => (x._id === id ? { ...x, ...body } : x)));
    const json = await (await fetch(`/api/admin/partner-finder/prospects/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    })).json();
    if (!json.success) { setError(json.message || "Save failed"); load(); }
  };

  const refresh = async (id: string) => {
    const json = await (await fetch(`/api/admin/partner-finder/prospects/${id}`, { method: "POST" })).json();
    if (!json.success) { setError(json.message || "Refresh failed"); return; }
    setRows((r) => r.map((x) => (x._id === id ? { ...x, ...json.prospect } : x)));
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  const exportRows = () =>
    downloadCsv(`partners-${new Date().toISOString().slice(0, 10)}.csv`, partnersToCsv(rows.map((r) => ({
      name: r.name, branch: r.branch, category: allCategories.find((c) => c.key === r.categoryKey)?.label ?? "", area: r.area,
      status: statusLabel(r.status, stages), owner: r.owner, notes: r.notes, ...r.details,
    }))));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-gray-500 space-y-1">
          <span className="block">Branch</span>
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800">
            <option value="">All my branches</option>
            {allBranches.map((b) => <option key={b.slug} value={b.slug}>{b.city}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Chip on={status === ""} onClick={() => setStatus("")}>All</Chip>
          {stages.filter((s) => s.enabled !== false || counts[s.key] || status === s.key).map((s) => (
            <Chip key={s.key} on={status === s.key} onClick={() => setStatus(s.key)}>
              {s.label}{status === "" && counts[s.key] ? ` · ${counts[s.key]}` : ""}
            </Chip>
          ))}
        </div>
        {rows.length > 0 && <button onClick={exportRows} className="ml-auto text-sm font-semibold px-3 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700">📤 Export CSV</button>}
      </div>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{error}</p>}
      {loading && <p className="text-sm text-gray-500">Loading…</p>}
      {!loading && rows.length === 0 && <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-100 p-6 text-center">No saved partners yet. Run a search and save the good ones.</p>}

      <div className="space-y-3">
        {rows.map((r) => {
          const category = allCategories.find((c) => c.key === r.categoryKey);
          const b = allBranches.find((x) => x.slug === r.branch);
          const isOpen = open === r._id;
          return (
            <div key={r._id} className="bg-white rounded-xl border border-gray-100 shadow-sm">
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <button onClick={() => setOpen(isOpen ? null : r._id)} className="text-left min-w-0 flex-1">
                  <p className="font-semibold text-gray-900 truncate">{r.name || "(name expired — refresh)"}</p>
                  <p className="text-xs text-gray-500">{category?.label ?? "—"} · {r.area} · {b?.city ?? r.branch}{r.owner ? ` · owner: ${r.owner}` : ""}</p>
                </button>
                <select
                  value={r.status}
                  disabled={!config.canEdit}
                  onChange={(e) => patch(r._id, { status: e.target.value as PartnerStatus })}
                  className={`text-xs font-semibold rounded-full px-3 py-1.5 border-0 ${statusClass(r.status, stages)}`}
                >
                  {!stages.some((s) => s.key === r.status) && <option value={r.status}>{statusLabel(r.status, stages)}</option>}
                  {stages.filter((s) => s.enabled !== false || s.key === r.status).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <button onClick={() => setOpen(isOpen ? null : r._id)} className="text-xs text-gray-500">{isOpen ? "▲" : "▼"}</button>
              </div>
              {isOpen && (
                <div className="border-t border-gray-100 px-4 py-4 space-y-4">
                  {r.stale ? (
                    <div className="flex items-center gap-3 text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
                      Google details are kept for 30 days only.
                      {config.canEdit && <button onClick={() => refresh(r._id)} className="font-semibold underline">Refresh from Google</button>}
                    </div>
                  ) : (
                    <ContactLinks {...r.details} />
                  )}
                  <div className="grid md:grid-cols-[1fr_14rem] gap-3">
                    <label className="text-xs font-semibold text-gray-500 space-y-1">
                      <span className="block">Notes</span>
                      <textarea
                        defaultValue={r.notes}
                        disabled={!config.canEdit}
                        onBlur={(e) => e.target.value !== r.notes && patch(r._id, { notes: e.target.value })}
                        rows={3}
                        placeholder="Who you spoke to, what they said, next step…"
                        className="w-full border border-gray-200 rounded-lg p-2 text-sm font-normal text-gray-800"
                      />
                    </label>
                    <label className="text-xs font-semibold text-gray-500 space-y-1">
                      <span className="block">Owner</span>
                      <input
                        defaultValue={r.owner}
                        disabled={!config.canEdit}
                        onBlur={(e) => e.target.value !== r.owner && patch(r._id, { owner: e.target.value })}
                        placeholder="Staff name"
                        className="w-full border border-gray-200 rounded-lg px-2 py-2 text-sm font-normal text-gray-800"
                      />
                    </label>
                  </div>
                  {config.canEdit && !r.stale && (
                    <OpenerPanel partner={r} category={category} branch={b} whatsapp={r.details.whatsapp} email={r.details.emails?.[0]} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function PartnerFinderClient() {
  const [config, setConfig] = useState<Config | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<"find" | "saved" | "setup">("find");

  const [branch, setBranch] = useState("");
  const [areas, setAreas] = useState<string[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [count, setCount] = useState(20);

  const [phase, setPhase] = useState<"idle" | "searching" | "checking" | "done">("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<FoundPartner[]>([]);
  const [searchNote, setSearchNote] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [onlyMobile, setOnlyMobile] = useState(false);
  const cancelled = useRef(false);

  // Loads branches, partner types and usage. After a Setup save it runs
  // again and keeps the current picks that still exist.
  const loadConfig = useCallback(() => {
    fetch("/api/admin/partner-finder")
      .then((r) => r.json())
      .then((json: Config & { success: boolean; message?: string }) => {
        if (!json.success) throw new Error(json.message || "Failed to load");
        setConfig(json);
        setBranch((cur) => {
          const keep = json.branches.find((b) => b.slug === cur) ?? json.branches[0];
          if (!keep) return "";
          setAreas((as) => (keep.slug === cur ? as.filter((a) => keep.areas.includes(a)) : keep.areas.slice(0, 3)));
          return keep.slug;
        });
        setCount((n) => (json.countOptions.includes(n) ? n : json.countOptions.includes(20) ? 20 : json.countOptions[0] ?? 20));
        setCats((cs) => {
          const kept = cs.filter((k) => json.categories.some((c) => c.key === k));
          return kept.length ? kept : json.categories[0] ? [json.categories[0].key] : [];
        });
      })
      .catch((e) => setLoadError(e.message));
  }, []);

  useEffect(() => { loadConfig(); }, [loadConfig]);

  const currentBranch = config?.branches.find((b) => b.slug === branch);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  // fresh = "Search again": skip results saved in the last 7 days.
  const run = async (fresh = false) => {
    if (!config || !currentBranch) return;
    cancelled.current = false;
    setError("");
    setSearchNote("");
    setCachedAt(null);
    setResults([]);
    setPhase("searching");
    let found: FoundPartner[] = [];
    try {
      const res = await fetch("/api/admin/partner-finder/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch, areas, categories: cats, count, ...(fresh ? { fresh: true } : {}) }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Search failed");
      found = json.partners;
      setResults(found);
      setCachedAt(json.cachedAt ?? null);
      setConfig((c) => (c ? { ...c, usage: json.usage } : c));
      const closed = json.skippedClosed ? `; ${json.skippedClosed} closed ones left out` : "";
      setSearchNote(
        json.cachedAt
          ? `${found.length} businesses${closed}.`
          : `${found.length} businesses found using ${json.requests} Google request${json.requests === 1 ? "" : "s"}${closed}.`
      );
    } catch (e: any) {
      setError(e.message);
      setPhase("idle");
      return;
    }

    // Contact check, 8 websites at a time, with progress.
    const withSite = found.filter((p) => p.website);
    setResults((r) => r.map((p) => (p.website ? p : { ...p, checked: true })));
    setPhase("checking");
    setProgress({ done: 0, total: withSite.length });
    for (let i = 0; i < withSite.length; i += 8) {
      if (cancelled.current) break;
      const batch = withSite.slice(i, i + 8);
      try {
        const json = await (await fetch("/api/admin/partner-finder/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: batch.map((p) => ({ placeId: p.placeId, website: p.website })) }),
        })).json();
        const byId = new Map<string, Contacts>((json.results ?? []).map((r: any) => [r.placeId, r]));
        setResults((rs) => rs.map((p) => (byId.has(p.placeId) ? { ...p, ...byId.get(p.placeId), checked: true } : p)));
      } catch {
        setResults((rs) => rs.map((p) => (batch.some((b) => b.placeId === p.placeId) ? { ...p, checked: true, reachable: false } : p)));
      }
      setProgress({ done: Math.min(i + 8, withSite.length), total: withSite.length });
    }
    setResults((rs) => rs.map((p) => ({ ...p, checked: true })));
    setPhase("done");
  };

  const save = async (p: FoundPartner) => {
    const json = await (await fetch("/api/admin/partner-finder/prospects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...p, branch }),
    })).json();
    if (!json.success) { setError(json.message || "Save failed"); return; }
    setResults((rs) => rs.map((x) => (x.placeId === p.placeId ? { ...x, saved: { id: json.prospect.id, status: json.prospect.status } } : x)));
  };

  const shown = onlyMobile ? results.filter((p) => p.whatsapp) : results;

  const exportResults = () =>
    downloadCsv(`partner-search-${branch}-${new Date().toISOString().slice(0, 10)}.csv`, partnersToCsv(shown.map((p) => {
      const cat = config?.categories.find((c) => c.key === p.categoryKey);
      return { ...p, branch, category: cat?.label ?? "", pitch: cat?.pitch.join("; ") ?? "", status: p.saved ? statusLabel(p.saved.status, stagesOf(config!)) : "" };
    })));

  if (loadError) return <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{loadError}</p>;
  if (!config) return <p className="text-sm text-gray-500">Loading Partner Finder…</p>;

  const pipelineTotal = Object.values(config.pipeline).reduce((s, n) => s + (n ?? 0), 0);
  const busy = phase === "searching" || phase === "checking";
  const usageLeft = config.usage.limit - config.usage.used;
  const level = usageLevel(config.usage.used, config.usage.limit);
  const estimate = maxRequestsFor(count, cats.length, usageLeft);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Partner Finder</h1>
          <p className="text-sm text-gray-500 mt-0.5">Find local businesses near each branch that can refer patients, and track who you’ve approached.</p>
        </div>
        <div className="flex rounded-xl border border-gray-200 overflow-hidden text-sm font-medium">
          <button onClick={() => setTab("find")} className={`px-4 py-2 ${tab === "find" ? "bg-[#0B2545] text-white" : "hover:bg-gray-50 text-gray-600"}`}>🔎 Find partners</button>
          <button onClick={() => setTab("saved")} className={`px-4 py-2 border-l border-gray-200 ${tab === "saved" ? "bg-[#0B2545] text-white" : "hover:bg-gray-50 text-gray-600"}`}>🤝 Saved partners{pipelineTotal ? ` · ${pipelineTotal}` : ""}</button>
          {config.canEdit && (
            <button onClick={() => setTab("setup")} className={`px-4 py-2 border-l border-gray-200 ${tab === "setup" ? "bg-[#0B2545] text-white" : "hover:bg-gray-50 text-gray-600"}`}>⚙ Setup</button>
          )}
        </div>
      </div>

      {tab === "saved" && <SavedTab config={config} />}
      {tab === "setup" && config.canEdit && <SetupTab configured={config.configured} onSaved={loadConfig} />}

      {tab === "find" && (
        <>
          {!config.configured && (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              Search needs <code>GOOGLE_PLACES_API_KEY</code> on the server with “Places API (New)” enabled in Google Cloud.
            </p>
          )}
          {!config.canEdit && (
            <p className="text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">You have view access: saved partners only. Searching needs full Leads access.</p>
          )}

          {config.canEdit && (
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-500">1. Branch</p>
                <div className="flex flex-wrap gap-2">
                  {config.branches.map((b) => (
                    <Chip key={b.slug} on={branch === b.slug} onClick={() => { setBranch(b.slug); setAreas(b.areas.slice(0, 3)); }}>
                      {b.city} <span className="opacity-60">· {b.state}</span>
                    </Chip>
                  ))}
                </div>
              </div>

              {currentBranch && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-gray-500">2. Areas near the clinic <span className="font-normal">({areas.length || "whole city"} selected, nearest first)</span></p>
                    <div className="text-xs space-x-3">
                      <button onClick={() => setAreas(currentBranch.areas)} className="text-[#0B2560] hover:underline">Select all</button>
                      <button onClick={() => setAreas([])} className="text-gray-500 hover:underline">Whole city</button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {currentBranch.areas.map((a) => <Chip key={a} on={areas.includes(a)} onClick={() => setAreas(toggle(areas, a))}>{a}</Chip>)}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-500">3. Partner types</p>
                <div className="flex flex-wrap gap-2">
                  {config.categories.map((c) => <Chip key={c.key} on={cats.includes(c.key)} onClick={() => setCats(toggle(cats, c.key))}>{c.label}</Chip>)}
                </div>
              </div>

              {level !== "ok" && (
                <p className={`text-sm rounded-lg px-4 py-2 border ${level === "blocked" ? "text-red-800 bg-red-50 border-red-200" : "text-amber-800 bg-amber-50 border-amber-200"}`}>
                  {level === "blocked"
                    ? `This month's limit of ${config.usage.limit} Google requests is used up. New searches are paused until next month; searches from the last ${PARTNER_SEARCH_CACHE_DAYS} days still open for free.`
                    : `${config.usage.used} of this month's ${config.usage.limit} Google requests are used. Prefer repeating recent searches (free) and smaller result counts.`}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-gray-100">
                <label className="text-sm text-gray-600 flex items-center gap-2">
                  Show
                  <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="border border-gray-200 rounded-lg px-2 py-2 text-sm text-gray-800" aria-label="How many businesses">
                    {config.countOptions.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  businesses
                </label>
                <button
                  onClick={() => run()}
                  disabled={busy || !config.configured || cats.length === 0}
                  className="px-6 py-2.5 rounded-xl text-white font-semibold disabled:opacity-40"
                  style={{ background: NAVY }}
                >
                  {phase === "searching" ? "Searching Google…" : "⚡ Find partners"}
                </button>
                <p className="text-xs text-gray-500">
                  {cats.length === 0
                    ? "Pick at least one partner type."
                    : <>Up to <strong>{estimate}</strong> Google request{estimate === 1 ? "" : "s"} (free if run in the last {PARTNER_SEARCH_CACHE_DAYS} days)</>}
                  {" · "}
                  <span title={`Google gives ${GOOGLE_FREE_MONTHLY_REQUESTS.toLocaleString("en-IN")} free a month`}>
                    {config.usage.used}/{config.usage.limit} used this month
                  </span>
                </p>
              </div>
            </section>
          )}

          {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{error}</p>}

          {phase === "checking" && (
            <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-700">Checking contact channels on websites… {progress.done} / {progress.total}</span>
                <button onClick={() => { cancelled.current = true; }} className="text-xs text-red-600 hover:underline">Stop</button>
              </div>
              <div className="h-2 rounded bg-gray-100 overflow-hidden">
                <div className="h-full bg-[#0B2545] transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 100}%` }} />
              </div>
            </div>
          )}

          {results.length > 0 && (
            <>
              {cachedAt && (
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-blue-900 bg-blue-50 border border-blue-100 rounded-xl px-4 py-2.5">
                  <span>
                    ♻️ Reused results from {new Date(cachedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} — no Google requests used.
                  </span>
                  <button
                    onClick={() => run(true)}
                    disabled={busy || usageLeft <= 0}
                    className="font-semibold underline disabled:opacity-40"
                    title={`Ask Google again: uses up to ${estimate} request${estimate === 1 ? "" : "s"}`}
                  >
                    Search again for newest results
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-gray-600">{searchNote} Sorted by distance from the clinic.</p>
                <div className="flex items-center gap-3">
                  <label className="text-sm text-gray-600 flex items-center gap-1.5">
                    <input type="checkbox" checked={onlyMobile} onChange={(e) => setOnlyMobile(e.target.checked)} /> Only with a mobile number
                  </label>
                  <button onClick={exportResults} disabled={busy} className="text-sm font-semibold px-3 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-40">📤 Export CSV</button>
                </div>
              </div>
              <div className="grid lg:grid-cols-2 gap-4">
                {shown.map((p) => (
                  <PartnerCard
                    key={p.placeId}
                    p={p}
                    category={config.categories.find((c) => c.key === p.categoryKey)}
                    branch={currentBranch}
                    canEdit={config.canEdit}
                    statuses={stagesOf(config)}
                    onSave={save}
                  />
                ))}
              </div>
            </>
          )}

          {phase === "done" && results.length === 0 && (
            <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-100 p-6 text-center">No open businesses matched. Try more areas or another partner type.</p>
          )}
        </>
      )}
    </div>
  );
}
