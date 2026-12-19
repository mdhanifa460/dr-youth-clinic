// Reads a partner business's own public website for its contact channels:
// business email, Instagram and Facebook pages. Only the homepage and, if
// no email is found there, one contact page. Business contact details
// published by the business itself — never personal data from elsewhere.

export type WebsiteContacts = {
  reachable: boolean;
  emails: string[];
  instagram: string;
  facebook: string;
};

const MAX_BYTES = 400_000;
const TIMEOUT_MS = 5_000;

/** Only public http(s) hostnames — no IPs, localhost or internal names. */
export function isSafePublicUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") return null;
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return null; // IPv4 / IPv6 literals
  return u;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const JUNK_EMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|@(example|sentry|wixpress|sentry-next|domain)\.|^(name|email|your|user)@/i;

export function extractContacts(html: string, siteHost?: string): Omit<WebsiteContacts, "reachable"> {
  const text = html.replace(/&#64;|&#x40;|\s*\[at\]\s*|\s*\(at\)\s*/gi, "@");
  const found = new Set<string>();
  for (const m of text.matchAll(EMAIL_RE)) {
    const e = m[0].replace(/^mailto:/i, "").toLowerCase().replace(/\.$/, "");
    if (!JUNK_EMAIL.test(e) && e.length <= 80) found.add(e);
  }
  const base = siteHost?.replace(/^www\./, "");
  const emails = [...found].sort((a, b) => {
    const aOwn = base && a.endsWith(`@${base}`) ? 0 : 1;
    const bOwn = base && b.endsWith(`@${base}`) ? 0 : 1;
    return aOwn - bOwn || a.localeCompare(b);
  }).slice(0, 3);

  const social = (re: RegExp, skip: RegExp) => {
    for (const m of html.matchAll(re)) {
      const url = m[0].replace(/["'<>\\]+$/, "").replace(/\/$/, "");
      if (!skip.test(url)) return url;
    }
    return "";
  };
  return {
    emails,
    instagram: social(/https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9_.]+\/?/g, /instagram\.com\/(p|reel|reels|explore|accounts|stories)(\/|$)/i),
    facebook: social(/https?:\/\/(?:www\.|m\.)?facebook\.com\/[A-Za-z0-9_.-]+\/?/g, /facebook\.com\/(sharer|share|plugins|tr|dialog|login|policy|help)(\.php)?(\/|$)/i),
  };
}

async function fetchText(url: URL, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PartnerFinder/1.0)", Accept: "text/html" },
    });
    if (!res.ok) return null;
    if (!(res.headers.get("content-type") || "").includes("html")) return "";
    const reader = res.body?.getReader();
    if (!reader) return await res.text();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
    reader.cancel().catch(() => {});
    return new TextDecoder().decode(Buffer.concat(chunks));
  } catch {
    return null;
  }
}

export async function checkWebsite(raw: string, fetchImpl: typeof fetch = fetch): Promise<WebsiteContacts> {
  const empty = { reachable: false, emails: [], instagram: "", facebook: "" };
  const url = isSafePublicUrl(raw);
  if (!url) return empty;

  // A website field that is itself a social page is still a channel.
  const host = url.hostname.replace(/^www\.|^m\./, "");
  if (host === "instagram.com") return { ...empty, reachable: true, instagram: url.href };
  if (host === "facebook.com") return { ...empty, reachable: true, facebook: url.href };

  const home = await fetchText(url, fetchImpl);
  if (home === null) return empty;
  const contacts = extractContacts(home, url.hostname);
  if (contacts.emails.length === 0) {
    for (const path of ["/contact-us", "/contact"]) {
      const page = await fetchText(new URL(path, url.origin), fetchImpl);
      if (page) {
        const more = extractContacts(page, url.hostname);
        contacts.emails = more.emails;
        contacts.instagram ||= more.instagram;
        contacts.facebook ||= more.facebook;
        if (contacts.emails.length) break;
      }
    }
  }
  return { reachable: true, ...contacts };
}
