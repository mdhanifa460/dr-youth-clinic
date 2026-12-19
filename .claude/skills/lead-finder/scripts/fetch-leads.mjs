#!/usr/bin/env node
// Lead Finder — pulls leads from the live site's admin API into a CSV and
// prints a summary. Read-only: only GET requests after the login.
//
// Usage:
//   node fetch-leads.mjs [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--type bookings|assessment|all]
//                        [--status new] [--temperature hot] [--location <branch>]
//                        [--service <text>] [--campaign <text>] [--source <text>]
//                        [--search <name or phone>] [--base https://dryouthclinics.com]
//                        [--out <folder>] [--max 2000]
//
// Credentials: ADMIN_EMAIL / ADMIN_PASSWORD from the environment, else from
// .env.local in the repo root.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../../..");

// ---------- args ----------
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith("--")) continue;
  const key = a.slice(2);
  const next = argv[i + 1];
  if (next === undefined || next.startsWith("--")) args[key] = "true";
  else { args[key] = next; i++; }
}

const base = (args.base || "https://dryouthclinics.com").replace(/\/$/, "");
const type = args.type || "all";
const max = Number(args.max || 2000);
const outDir = args.out || process.cwd();

// ---------- credentials ----------
function readEnvLocal() {
  const file = path.join(repoRoot, ".env.local");
  if (!fs.existsSync(file)) return {};
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const envLocal = readEnvLocal();
const email = process.env.ADMIN_EMAIL || envLocal.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD || envLocal.ADMIN_PASSWORD;
if (!email || !password) {
  console.error("Missing ADMIN_EMAIL / ADMIN_PASSWORD (env or .env.local).");
  process.exit(2);
}

// ---------- login ----------
async function login() {
  const res = await fetch(`${base}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
    redirect: "manual",
  });
  if (res.status === 429) throw new Error("Login rate-limited (5 tries / 15 min). Wait and retry.");
  if (!res.ok) throw new Error(`Login failed: HTTP ${res.status}`);
  const setCookies = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") || ""];
  const session = setCookies.map((c) => c.split(";")[0]).find((c) => c.startsWith("admin_session="));
  if (!session) throw new Error("Login returned no admin_session cookie.");
  return session;
}

// ---------- paging ----------
async function fetchAll(endpoint, params, cookie) {
  const rows = [];
  let page = 1, totalPages = 1, total = 0;
  while (page <= totalPages && rows.length < max) {
    const qs = new URLSearchParams({ ...params, page: String(page), limit: "50" });
    const res = await fetch(`${base}${endpoint}?${qs}`, { headers: { cookie } });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`${endpoint}: HTTP ${res.status} — this admin account lacks permission.`);
    }
    if (!res.ok) throw new Error(`${endpoint}: HTTP ${res.status}`);
    const json = await res.json();
    if (!json.success) throw new Error(`${endpoint}: ${json.message || "request failed"}`);
    rows.push(...json.data);
    totalPages = json.totalPages || 1;
    total = json.total ?? rows.length;
    page++;
  }
  return { rows: rows.slice(0, max), total };
}

// ---------- normalise ----------
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

function fromBooking(b) {
  return {
    kind: "booking",
    createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : "",
    name: b.name || "",
    phone: b.phone || "",
    email: b.email || "",
    branch: b.location || "",
    service: b.service || "",
    concern: b.concern || "",
    status: b.status || "",
    temperature: b.leadTemperature || "",
    score: b.leadScore ?? "",
    source: b.source || "",
    utmSource: b.utmSource || "",
    utmCampaign: b.utmCampaign || "",
    landingPage: b.landingPage || (b.lpSlug ? `/lp/${b.lpSlug}` : ""),
    assignedTo: b.assignedTo || "",
    partial: b.isPartial ? "yes" : "",
    id: b._id || "",
  };
}

function fromAssessment(l) {
  return {
    kind: "assessment",
    createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : "",
    name: l.name || "",
    phone: l.phone || "",
    email: l.email || "",
    branch: l.clinicLocation || l.preferredClinic || l.city || "",
    service: "",
    concern: l.primaryConcern || "",
    status: l.aiSummary?.status ? `summary:${l.aiSummary.status}` : "",
    temperature: "",
    score: "",
    source: l.source || "",
    utmSource: l.utmSource || "",
    utmCampaign: l.utmCampaign || l.campaign || "",
    landingPage: l.landingPage || "",
    assignedTo: "",
    partial: "",
    id: l._id || "",
  };
}

function csvCell(v) {
  const s = String(v ?? "");
  // Guard against spreadsheet formula injection from visitor-typed fields.
  const safe = /^[=+\-@]/.test(s) && !/^\+?\d[\d\s-]*$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function countBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const raw = String(r[key] ?? "").trim();
    // Branches arrive as "Chennai" and "chennai" — merge them.
    const k = !raw ? "(blank)" : key === "branch" ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : raw;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
}

// ---------- main ----------
const cookie = await login();
let leads = [];
const notes = [];

if (type === "bookings" || type === "all") {
  const params = {};
  for (const k of ["status", "temperature", "location", "service", "campaign", "search", "assignedTo", "minScore", "maxScore"]) {
    if (args[k]) params[k] = args[k];
  }
  if (args.from) params.dateFrom = args.from;
  if (args.to) params.dateTo = args.to;
  const { rows, total } = await fetchAll("/api/admin/leads", params, cookie);
  leads.push(...rows.map(fromBooking));
  notes.push(`bookings: ${rows.length} fetched of ${total} matching`);
}

if (type === "assessment" || type === "all") {
  try {
    // This endpoint has no server-side filters, so filter here.
    const { rows } = await fetchAll("/api/admin/quiz/leads", {}, cookie);
    let a = rows.map(fromAssessment);
    if (args.from) a = a.filter((r) => day(r.createdAt) >= args.from);
    if (args.to) a = a.filter((r) => day(r.createdAt) <= args.to);
    if (args.location) a = a.filter((r) => r.branch.toLowerCase().includes(args.location.toLowerCase()));
    if (args.campaign) a = a.filter((r) => r.utmCampaign.toLowerCase().includes(args.campaign.toLowerCase()));
    if (args.search) {
      const q = args.search.toLowerCase();
      a = a.filter((r) => r.name.toLowerCase().includes(q) || r.phone.includes(args.search));
    }
    leads.push(...a);
    notes.push(`assessment: ${a.length} after filters (fetched ${rows.length})`);
  } catch (e) {
    notes.push(`assessment: skipped — ${e.message}`);
  }
}

if (args.source) {
  const q = args.source.toLowerCase();
  leads = leads.filter((r) => `${r.source} ${r.utmSource}`.toLowerCase().includes(q));
}

leads.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

const cols = Object.keys(fromBooking({}));
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `leads-${stamp}.csv`);
fs.writeFileSync(
  outFile,
  "\uFEFF" + [cols.join(","), ...leads.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n"),
  "utf8",
);

console.log(JSON.stringify({
  site: base,
  filters: args,
  notes,
  totalLeads: leads.length,
  csv: outFile,
  byKind: countBy(leads, "kind"),
  bySource: countBy(leads, "source"),
  byStatus: countBy(leads, "status"),
  byBranch: countBy(leads, "branch"),
  byTemperature: countBy(leads, "temperature"),
  byCampaign: countBy(leads, "utmCampaign"),
  byService: countBy(leads, "service"),
  byDay: countBy(leads.map((r) => ({ d: day(r.createdAt) })), "d"),
  newestFive: leads.slice(0, 5).map((r) => ({ when: r.createdAt, name: r.name, kind: r.kind, service: r.service || r.concern, branch: r.branch, status: r.status })),
}, null, 2));
