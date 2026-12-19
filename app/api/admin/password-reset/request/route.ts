import { NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import AdminUser from "@/app/models/AdminUser";
import PasswordResetToken from "@/app/models/PasswordResetToken";
import { checkRateLimit, getClientIp, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { buildResetLink, createResetToken, RESET_TOKEN_TTL_MS, sendResetEmail } from "@/app/lib/passwordReset";

export const dynamic = "force-dynamic";

// Same answer whether or not the email belongs to an account, so this form
// can't be used to find out who works here.
const GENERIC = {
  success: true,
  message: "If that email belongs to an active admin account, a reset link is on its way. It expires in 30 minutes.",
};

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`pwreset-request:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  let email: unknown;
  try {
    ({ email } = await req.json());
  } catch {
    return NextResponse.json({ success: false, message: "Enter your email address" }, { status: 400 });
  }
  if (typeof email !== "string" || !email.trim() || email.length > 254) {
    return NextResponse.json({ success: false, message: "Enter your email address" }, { status: 400 });
  }
  const normalized = email.toLowerCase().trim();

  // Stops one inbox being flooded from many IPs.
  const perEmail = await checkRateLimit(`pwreset-email:${normalized}`, 3, 60 * 60 * 1000);
  if (!perEmail.allowed) return NextResponse.json(GENERIC);

  try {
    await connectDB();
    const user = await (AdminUser as any).findOne({ email: normalized, isActive: true }).select("email name").lean();
    if (user) {
      // Only the newest link works.
      await (PasswordResetToken as any).deleteMany({ adminUserId: user._id });
      const { token, tokenHash } = createResetToken();
      await (PasswordResetToken as any).create({
        adminUserId: user._id,
        tokenHash,
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        requestIp: ip,
      });
      const sent = await sendResetEmail(user.email, user.name, buildResetLink(token));
      if (!sent.success) console.error("[password-reset] email not sent:", sent.error);
    }
  } catch (err: any) {
    console.error("[password-reset] request failed:", err?.message);
    return NextResponse.json({ success: false, message: "Something went wrong. Please try again." }, { status: 500 });
  }

  return NextResponse.json(GENERIC);
}
