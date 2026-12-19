// @vitest-environment node
// Admin "forgot password": request a link by email, then set a new password
// with it. The database, rate limiter and Resend are in-memory fakes.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/mongodb", () => ({ connectDB: async () => {} }));
vi.mock("@/app/lib/adminActivity", () => ({ recordAdminActivity: async () => {} }));
let rateAllowed = true;
vi.mock("@/app/lib/rateLimit", () => ({
  checkRateLimit: async () => ({ allowed: rateAllowed, resetAt: Date.now() + 60000 }),
  getClientIp: () => "1.2.3.4",
  tooManyRequestsResponse: () => new Response(null, { status: 429 }),
}));

type Row = Record<string, any>;
let users: Row[] = [];
let tokens: Row[] = [];
let sessions: Row[] = [];

const matches = (row: Row, q: Row) =>
  Object.entries(q).every(([k, v]) => {
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("$exists" in v) return (row[k] !== undefined) === v.$exists;
      if ("$gt" in v) return row[k] > v.$gt;
      if ("$ne" in v) return row[k] !== v.$ne;
    }
    return row[k] === v;
  });
const chain = (value: any) => ({ select: () => ({ lean: async () => value }), lean: async () => value });

vi.mock("@/app/models/AdminUser", () => ({
  default: {
    findOne: (q: Row) => chain(users.find((u) => matches(u, q)) ?? null),
    updateOne: async (q: Row, u: Row) => { Object.assign(users.find((x) => matches(x, q))!, u.$set); },
  },
}));
vi.mock("@/app/models/AdminSession", () => ({
  default: {
    updateMany: async (q: Row, u: Row) => { sessions.filter((s) => matches(s, q)).forEach((s) => Object.assign(s, u.$set)); },
  },
}));
vi.mock("@/app/models/PasswordResetToken", () => ({
  default: {
    deleteMany: async (q: Row) => { tokens = tokens.filter((t) => !matches(t, q)); },
    create: async (d: Row) => { tokens.push({ _id: `t${tokens.length + 1}`, ...d }); },
    findOneAndUpdate: (q: Row, u: Row) => {
      const t = tokens.find((x) => matches(x, q));
      if (t) Object.assign(t, u.$set);
      return { lean: async () => t ?? null };
    },
  },
}));

const sentEmails: any[] = [];
vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => {
  sentEmails.push(JSON.parse(init.body));
  return new Response("{}", { status: 200 });
}));
process.env.RESEND_API_KEY = "test";

import { POST as requestReset } from "@/app/api/admin/password-reset/request/route";
import { POST as confirmReset } from "@/app/api/admin/password-reset/confirm/route";
import { checkPassword } from "@/app/lib/adminAuth";
import { buildResetLink, createResetToken, isWellFormedToken, resetEmail } from "@/app/lib/passwordReset";

const post = async (handler: (r: Request) => Promise<Response>, body: unknown) => {
  const res = await handler(new Request("https://dryouthclinics.com/x", {
    method: "POST",
    headers: { "content-type": "application/json", host: "evil.example" },
    body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json().catch(() => null) };
};

const tokenFromLastEmail = () => (sentEmails.at(-1).text as string).match(/#([A-Za-z0-9_-]{43})/)![1];

describe("admin password reset", () => {
  beforeEach(() => {
    rateAllowed = true;
    users = [{ _id: "u1", email: "staff@clinic.test", name: "Staff", isActive: true, passwordHash: "old", passwordSalt: "s", passwordIterations: 1 }];
    tokens = [];
    sessions = [{ adminUserId: "u1" }, { adminUserId: "other" }];
    sentEmails.length = 0;
  });

  it("emails a one-time link on the real site for a known account", async () => {
    const r = await post(requestReset, { email: "  Staff@Clinic.test " });
    expect(r.json.success).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toEqual(["staff@clinic.test"]);
    expect(sentEmails[0].text).toContain("https://dryouthclinics.com/admin/reset-password#");
    expect(sentEmails[0].text).not.toContain("evil.example");
    expect(tokens).toHaveLength(1);
    expect(tokens[0].tokenHash).not.toBe(tokenFromLastEmail());
  });

  it("gives the same answer for an unknown email and sends nothing", async () => {
    const known = await post(requestReset, { email: "staff@clinic.test" });
    const unknown = await post(requestReset, { email: "nobody@clinic.test" });
    expect(unknown).toEqual(known);
    expect(sentEmails).toHaveLength(1);
  });

  it("sends nothing to a deactivated account", async () => {
    users[0].isActive = false;
    await post(requestReset, { email: "staff@clinic.test" });
    expect(sentEmails).toHaveLength(0);
  });

  it("rejects a non-string email (no NoSQL operator objects)", async () => {
    const r = await post(requestReset, { email: { $ne: null } });
    expect(r.status).toBe(400);
  });

  it("sets the new password, signs the user out everywhere and works only once", async () => {
    await post(requestReset, { email: "staff@clinic.test" });
    const token = tokenFromLastEmail();

    const ok = await post(confirmReset, { token, password: "new-password-123" });
    expect(ok).toEqual({ status: 200, json: { success: true } });
    const u = users[0];
    expect(checkPassword("new-password-123", u.passwordHash, u.passwordSalt, u.passwordIterations)).toBe(true);
    expect(sessions[0].revokedAt).toBeInstanceOf(Date);
    expect(sessions[1].revokedAt).toBeUndefined();

    const again = await post(confirmReset, { token, password: "another-password" });
    expect(again.status).toBe(400);
    expect(checkPassword("new-password-123", u.passwordHash, u.passwordSalt, u.passwordIterations)).toBe(true);
  });

  it("only the newest link works", async () => {
    await post(requestReset, { email: "staff@clinic.test" });
    const first = tokenFromLastEmail();
    await post(requestReset, { email: "staff@clinic.test" });
    expect((await post(confirmReset, { token: first, password: "new-password-123" })).status).toBe(400);
    expect((await post(confirmReset, { token: tokenFromLastEmail(), password: "new-password-123" })).status).toBe(200);
  });

  it("refuses an expired link", async () => {
    await post(requestReset, { email: "staff@clinic.test" });
    tokens[0].expiresAt = new Date(Date.now() - 1000);
    const r = await post(confirmReset, { token: tokenFromLastEmail(), password: "new-password-123" });
    expect(r.status).toBe(400);
    expect(r.json.message).toMatch(/expired/);
    expect(users[0].passwordHash).toBe("old");
  });

  it("refuses a short password without using up the link", async () => {
    await post(requestReset, { email: "staff@clinic.test" });
    const token = tokenFromLastEmail();
    expect((await post(confirmReset, { token, password: "short" })).status).toBe(400);
    expect((await post(confirmReset, { token, password: "long-enough-1" })).status).toBe(200);
  });

  it("refuses a made-up token", async () => {
    const r = await post(confirmReset, { token: createResetToken().token, password: "new-password-123" });
    expect(r.status).toBe(400);
  });

  it("answers 429 when rate limited", async () => {
    rateAllowed = false;
    expect((await post(requestReset, { email: "staff@clinic.test" })).status).toBe(429);
    expect((await post(confirmReset, { token: "x", password: "y" })).status).toBe(429);
  });
});

describe("password reset helpers", () => {
  it("makes well-formed, unique tokens", () => {
    const a = createResetToken();
    const b = createResetToken();
    expect(isWellFormedToken(a.token)).toBe(true);
    expect(a.token).not.toBe(b.token);
    expect(isWellFormedToken("short")).toBe(false);
    expect(isWellFormedToken({})).toBe(false);
  });

  it("puts the token in the fragment", () => {
    expect(buildResetLink("abc", "https://site.test")).toBe("https://site.test/admin/reset-password#abc");
  });

  it("escapes the name in the email", () => {
    expect(resetEmail("<b>x</b>", "https://site.test/a").html).not.toContain("<b>x</b>");
  });
});
