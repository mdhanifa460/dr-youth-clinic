"use client";

import { useCallback, useEffect, useState } from "react";
import type { WeeklyLeadSummary, Bucket } from "@/app/lib/leadWeeklySummary";

type WaitingLead = {
  _id: string;
  name: string;
  phone: string;
  service: string;
  branch: string;
  source: string;
  temperature: string;
  partial: boolean;
  createdAt: string;
};

type SummaryResponse = {
  success: boolean;
  message?: string;
  week: { start: string; isCurrent: boolean };
  summary: WeeklyLeadSummary;
  hotOpen: number;
  assessments: { total: number; pendingReview: number } | null;
  waiting: WaitingLead[];
};

const BAR = "#0B2545"; // admin navy — one series per chart, so one colour

function shiftWeek(start: string, weeks: number): string {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

function fmtDay(ymd: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
}

function waitedFor(iso: string): string {
  const hours = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function Tile({ label, value, note, tone = "default", onClick }: {
  label: string; value: string | number; note?: string; tone?: "default" | "alert"; onClick?: () => void;
}) {
  const body = (
    <>
      <p className="text-xs font-semibold text-gray-500">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${tone === "alert" ? "text-red-700" : "text-gray-900"}`}>{value}</p>
      {note && <p className="text-xs text-gray-500 mt-0.5">{note}</p>}
    </>
  );
  const cls = "text-left rounded-xl border border-gray-100 bg-white p-4 shadow-sm";
  return onClick ? (
    <button onClick={onClick} className={`${cls} hover:border-gray-300 transition`} title="Show these leads below">{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// Horizontal bars: label · bar · count. Count is always printed, so the
// number never depends on reading bar length (and doubles as the table view).
function BarList({ title, rows, max = 6 }: { title: string; rows: Bucket[]; max?: number }) {
  const shown = rows.slice(0, max);
  const rest = rows.slice(max).reduce((n, r) => n + r.count, 0);
  const list = rest > 0 ? [...shown, { key: "Other", count: rest }] : shown;
  const top = Math.max(1, ...list.map((r) => r.count));
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold text-gray-500 mb-3">{title}</p>
      {list.length === 0 ? (
        <p className="text-sm text-gray-400">No leads</p>
      ) : (
        <ul className="space-y-2">
          {list.map((r) => (
            <li key={r.key} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-2 text-sm" title={`${r.key}: ${r.count}`}>
              <span className="truncate text-gray-700">{r.key}</span>
              <span className="h-2.5 rounded-r bg-gray-100">
                <span className="block h-full rounded-r" style={{ width: `${(r.count / top) * 100}%`, background: BAR }} />
              </span>
              <span className="text-right font-semibold text-gray-800 tabular-nums">{r.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DayColumns({ days }: { days: Bucket[] }) {
  const top = Math.max(1, ...days.map((d) => d.count));
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold text-gray-500 mb-3">Leads per day</p>
      <div className="flex items-end gap-2 h-28">
        {days.map((d) => (
          <div key={d.key} className="flex-1 flex flex-col items-center justify-end h-full" title={`${fmtDay(d.key, { weekday: "long", day: "numeric", month: "short" })}: ${d.count}`}>
            <span className="text-xs font-semibold text-gray-700 tabular-nums">{d.count || ""}</span>
            <span
              className="w-full max-w-8 rounded-t"
              style={{ height: `${(d.count / top) * 80}%`, minHeight: d.count ? 4 : 1, background: d.count ? BAR : "#E5E7EB" }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-1 border-t border-gray-200 pt-1">
        {days.map((d) => (
          <span key={d.key} className="flex-1 text-center text-[11px] text-gray-500">{fmtDay(d.key, { weekday: "short" })}</span>
        ))}
      </div>
    </div>
  );
}

export default function WeeklySummary({
  onShowLeads,
}: {
  /** Applies filters to the leads table below. */
  onShowLeads: (f: { status?: string; temperature?: string; dateFrom?: string; dateTo?: string }) => void;
}) {
  const [week, setWeek] = useState<string>("");
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/leads/summary${week ? `?week=${week}` : ""}`);
      const json: SummaryResponse = await res.json();
      if (!json.success) throw new Error(json.message || "Failed to load summary");
      setData(json);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [week]);

  useEffect(() => { load(); }, [load]);

  const start = data?.week.start;
  const end = start ? shiftWeek(start, 1) : "";
  const lastDay = end ? new Date(new Date(`${end}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10) : "";
  const s = data?.summary;
  const weekFilter = start ? { dateFrom: start, dateTo: lastDay } : {};

  return (
    <section className="bg-gray-50 rounded-2xl border border-gray-100 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={() => setOpen((o) => !o)} className="text-left">
          <h2 className="text-lg font-bold text-gray-900">
            Weekly summary {open ? "▾" : "▸"}
          </h2>
          {start && (
            <p className="text-sm text-gray-500">
              {fmtDay(start, { day: "numeric", month: "short" })} – {fmtDay(lastDay, { day: "numeric", month: "short", year: "numeric" })}
              {data?.week.isCurrent && " · this week so far"}
            </p>
          )}
        </button>
        <div className="flex items-center gap-2 text-sm">
          <button
            onClick={() => start && setWeek(shiftWeek(start, -1))}
            disabled={!start || loading}
            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40"
          >
            ← Previous week
          </button>
          <button
            onClick={() => start && setWeek(shiftWeek(start, 1))}
            disabled={!start || loading || data?.week.isCurrent}
            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40"
          >
            Next week →
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{error}</p>}
      {loading && !data && <p className="text-sm text-gray-500">Loading summary…</p>}

      {open && s && data && (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Tile
              label="Leads this week"
              value={s.total}
              note={
                s.changePct === null
                  ? `Last week: ${s.previousTotal}`
                  : `${s.changePct >= 0 ? "▲" : "▼"} ${Math.abs(s.changePct)}% vs last week (${s.previousTotal})`
              }
              onClick={() => onShowLeads(weekFilter)}
            />
            <Tile
              label="Not contacted yet"
              value={s.notContacted}
              tone={s.notContacted > 0 ? "alert" : "default"}
              note="Status still “new”"
              onClick={() => onShowLeads({ ...weekFilter, status: "new" })}
            />
            <Tile
              label="Hot, not booked"
              value={data.hotOpen}
              tone={data.hotOpen > 0 ? "alert" : "default"}
              note={`${s.hot} hot lead${s.hot === 1 ? "" : "s"} in total`}
              onClick={() => onShowLeads({ ...weekFilter, temperature: "hot" })}
            />
            <Tile
              label="Confirmed or visited"
              value={s.confirmed}
              note={s.total ? `${Math.round((s.confirmed / s.total) * 100)}% of this week’s leads` : undefined}
              onClick={() => onShowLeads({ ...weekFilter, status: "confirmed" })}
            />
            <Tile label="Half-filled forms" value={s.partial} note="Left before finishing" />
            {data.assessments && (
              <Tile
                label="Skin assessments"
                value={data.assessments.total}
                note={`${data.assessments.pendingReview} awaiting doctor review`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <DayColumns days={s.byDay} />
            <BarList title="Where leads came from" rows={s.bySource} />
            <BarList title="Branch" rows={s.byBranch} />
          </div>

          <div className="rounded-xl border border-gray-100 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <p className="text-sm font-semibold text-gray-800">
                Waiting for a call <span className="font-normal text-gray-500">— “new” leads from the last 14 days, oldest first</span>
              </p>
              {data.waiting.length > 0 && (
                <button onClick={() => onShowLeads({ status: "new" })} className="text-xs font-semibold text-[#0B2560] hover:underline">
                  Show all new →
                </button>
              )}
            </div>
            {data.waiting.length === 0 ? (
              <p className="px-4 py-6 text-sm text-gray-500">Everyone has been contacted. 🎉</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-500">
                    <tr>
                      <th className="px-4 py-2">Waiting</th>
                      <th className="px-4 py-2">Patient</th>
                      <th className="px-4 py-2">Service</th>
                      <th className="px-4 py-2">Branch</th>
                      <th className="px-4 py-2">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.waiting.map((w) => (
                      <tr key={w._id}>
                        <td className="px-4 py-2 font-semibold text-red-700 whitespace-nowrap">{waitedFor(w.createdAt)}</td>
                        <td className="px-4 py-2">
                          <p className="font-medium text-gray-800">{w.name || "—"}</p>
                          <p className="text-xs text-gray-500">{w.phone}</p>
                        </td>
                        <td className="px-4 py-2 text-gray-700">
                          {w.service || "—"}
                          {w.partial && <span className="ml-1 text-[10px] font-semibold text-amber-700">(half-filled)</span>}
                          {(w.temperature === "hot" || w.temperature === "very_hot") && <span className="ml-1">🔥</span>}
                        </td>
                        <td className="px-4 py-2 text-gray-700">{w.branch}</td>
                        <td className="px-4 py-2 text-gray-700">{w.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
