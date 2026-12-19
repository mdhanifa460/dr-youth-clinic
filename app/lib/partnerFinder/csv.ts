// CSV for Partner Finder exports (opens in Excel). Text from Google or a
// business website is untrusted: a cell starting with = + - @ is prefixed
// with ' so Excel shows it as text instead of running it as a formula.

export type PartnerCsvRow = {
  name?: string;
  branch?: string;
  category?: string;
  area?: string;
  distanceKm?: number | null;
  phone?: string;
  whatsapp?: string;
  emails?: string[];
  website?: string;
  instagram?: string;
  facebook?: string;
  rating?: number | null;
  ratingCount?: number;
  address?: string;
  mapsUrl?: string;
  pitch?: string;
  status?: string;
  owner?: string;
  notes?: string;
};

const COLUMNS: [keyof PartnerCsvRow | "email", string][] = [
  ["name", "Business"], ["category", "Partner type"], ["branch", "Branch"], ["area", "Area"],
  ["distanceKm", "Km from clinic"], ["phone", "Phone"], ["whatsapp", "WhatsApp link"], ["email", "Email"],
  ["website", "Website"], ["instagram", "Instagram"], ["facebook", "Facebook"], ["rating", "Google rating"],
  ["ratingCount", "Reviews"], ["address", "Address"], ["mapsUrl", "Google Maps"], ["pitch", "What to pitch"],
  ["status", "Status"], ["owner", "Owner"], ["notes", "Notes"],
];

export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d[\d\s.,-]*$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function partnersToCsv(rows: PartnerCsvRow[]): string {
  const lines = [COLUMNS.map(([, h]) => h).join(",")];
  for (const r of rows) {
    lines.push(COLUMNS.map(([k]) => csvCell(k === "email" ? (r.emails ?? []).join("; ") : r[k])).join(","));
  }
  return lines.join("\r\n");
}
