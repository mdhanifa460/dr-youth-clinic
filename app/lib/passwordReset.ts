import { createHash, randomBytes } from "crypto";

// Admin "forgot password" helpers, kept free of database code so they can be
// unit-tested. The routes live in app/api/admin/password-reset/.

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://dryouthclinics.com").replace(/\/+$/, "");

export function createResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashResetToken(token) };
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// A well-formed token is 43 base64url characters (32 random bytes).
export function isWellFormedToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

// The token goes in the #fragment, not the query string: browsers never send
// the fragment to the server, so it stays out of access logs and Referer
// headers, and corporate proxies (Zscaler) don't inspect it.
// Built from the fixed site address, never the request's Host header, so a
// forged Host can't make the email point somewhere else.
export function buildResetLink(token: string, siteUrl = SITE_URL): string {
  return `${siteUrl}/admin/reset-password#${token}`;
}

export function validateNewPassword(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters`;
  }
  return null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

export function resetEmail(name: string, link: string): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(name || "there");
  const safeLink = escapeHtml(link);
  const minutes = RESET_TOKEN_TTL_MS / 60000;
  return {
    subject: "Reset your DR Youth Clinic admin password",
    text:
      `Hi ${name || "there"},\n\n` +
      `Someone asked to reset the password for your DR Youth Clinic admin account. ` +
      `Open this link within ${minutes} minutes to choose a new password:\n\n${link}\n\n` +
      `If you didn't ask for this, ignore this email; your password won't change.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#0B2545">
  <h2 style="margin:0 0 16px">Reset your admin password</h2>
  <p>Hi ${safeName},</p>
  <p>Someone asked to reset the password for your DR Youth Clinic admin account. This link works once and expires in ${minutes} minutes.</p>
  <p style="margin:28px 0"><a href="${safeLink}" style="background:#0B2545;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
  <p style="font-size:13px;color:#5b6675">Or paste this address into your browser:<br>${safeLink}</p>
  <p style="font-size:13px;color:#5b6675">If you didn't ask for this, ignore this email; your password won't change.</p>
</div>`,
  };
}

export async function sendResetEmail(to: string, name: string, link: string): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { success: false, error: "RESEND_API_KEY not configured" };
  const { subject, html, text } = resetEmail(name, link);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || "DR Youth Clinic <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { success: false, error: `Resend API error (${res.status}): ${body.slice(0, 200)}` };
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || "Network error calling Resend" };
  }
}
