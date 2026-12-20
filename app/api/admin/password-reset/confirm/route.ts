import { NextResponse } from "next/server";
import { connectDB } from "@/app/lib/mongodb";
import AdminUser from "@/app/models/AdminUser";
import AdminSession from "@/app/models/AdminSession";
import PasswordResetToken from "@/app/models/PasswordResetToken";
import { hashPassword } from "@/app/lib/adminAuth";
import { recordAdminActivity } from "@/app/lib/adminActivity";
import { checkRateLimit, getClientIp, tooManyRequestsResponse } from "@/app/lib/rateLimit";
import { hashResetToken, isWellFormedToken, validateNewPassword } from "@/app/lib/passwordReset";

export const dynamic = "force-dynamic";

const EXPIRED = {
  success: false,
  message: "This reset link has expired or was already used. Ask for a new one.",
};

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`pwreset-confirm:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  let token: unknown;
  let password: unknown;
  try {
    ({ token, password } = await req.json());
  } catch {
    return NextResponse.json(EXPIRED, { status: 400 });
  }
  if (!isWellFormedToken(token)) return NextResponse.json(EXPIRED, { status: 400 });

  const invalid = validateNewPassword(password);
  if (invalid) return NextResponse.json({ success: false, message: invalid }, { status: 400 });

  try {
    await connectDB();
    // Claim the link atomically, so two submits can't both use it.
    const claimed = await (PasswordResetToken as any).findOneAndUpdate(
      { tokenHash: hashResetToken(token), usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    if (!claimed) return NextResponse.json(EXPIRED, { status: 400 });

    const user = await (AdminUser as any).findOne({ _id: claimed.adminUserId, isActive: true }).select("email name").lean();
    if (!user) return NextResponse.json(EXPIRED, { status: 400 });

    const { hash, salt, iterations } = hashPassword(password as string);
    await (AdminUser as any).updateOne(
      { _id: user._id },
      { $set: { passwordHash: hash, passwordSalt: salt, passwordIterations: iterations } }
    );

    // Whoever had the old password is signed out everywhere. Two-step login
    // stays on, so the new password alone still isn't enough for those accounts.
    await (AdminSession as any).updateMany(
      { adminUserId: user._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
    await (PasswordResetToken as any).deleteMany({ adminUserId: user._id, _id: { $ne: claimed._id } });

    await recordAdminActivity({
      actor: { _id: String(user._id), email: user.email, name: user.name },
      module: "team",
      details: "Password reset by email link",
    });
  } catch (err: any) {
    console.error("[password-reset] confirm failed:", err?.message);
    return NextResponse.json({ success: false, message: "Something went wrong. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
