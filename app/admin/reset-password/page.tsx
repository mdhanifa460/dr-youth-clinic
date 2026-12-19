"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import AdminAuthCard from "../components/AdminAuthCard";

const MIN_LENGTH = 8;

export default function ResetPasswordPage() {
  // The emailed link carries the token after "#", which never reaches the
  // server or its logs (see buildResetLink in app/lib/passwordReset.ts).
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = window.location.hash.replace(/^#/, "");
    setToken(t);
    // Drop the token from the address bar and browser history.
    if (t) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (password.length < MIN_LENGTH) {
      setError(`Password must be at least ${MIN_LENGTH} characters`);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (res.status === 429) {
        setError("Too many attempts. Please wait a few minutes and try again.");
        return;
      }
      const data = await res.json();
      if (data.success) setDone(true);
      else setError(data.message || "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "h-full w-full bg-transparent text-sm text-[#0B2545] outline-none placeholder:text-[#8a96a5]";
  const boxClass =
    "mt-2 flex h-12 items-center gap-3 rounded-xl bg-[#e9eff6] px-4 text-[#8290a0] focus-within:ring-2 focus-within:ring-[#0B2560]/30";

  return (
    <AdminAuthCard title="Choose a New Password" subtitle="Pick a password of at least 8 characters that you don't use anywhere else.">
      {token === null ? null : done ? (
        <div className="space-y-4 text-left" role="status">
          <p className="rounded-lg bg-green-50 px-3 py-3 text-sm text-green-700">
            Your password has been changed and you&apos;ve been signed out on every device.
          </p>
          <Link
            href="/admin/login"
            className="flex h-14 w-full items-center justify-center rounded-xl bg-[#0B2545] text-sm font-bold text-white hover:bg-[#12345c]"
          >
            Log in
          </Link>
        </div>
      ) : !token ? (
        <div className="space-y-4 text-left">
          <p className="rounded-lg bg-red-50 px-3 py-3 text-sm text-red-600">
            This reset link is incomplete. Open the link from your email again, or ask for a new one.
          </p>
          <Link href="/admin/forgot-password" className="block text-center text-sm font-semibold text-[#2d6fb0] hover:underline">
            Send a new reset link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5 text-left">
          <label className="block">
            <span className="text-xs font-bold text-[#0B2545]">New password</span>
            <div className={boxClass}>
              <Lock className="h-4 w-4 shrink-0" />
              <input
                name="password"
                type={show ? "text" : "password"}
                autoFocus
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#667789] transition hover:bg-white/70"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          <label className="block">
            <span className="text-xs font-bold text-[#0B2545]">Confirm new password</span>
            <div className={boxClass}>
              <Lock className="h-4 w-4 shrink-0" />
              <input
                name="confirm"
                type={show ? "text" : "password"}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  setError("");
                }}
                className={inputClass}
              />
            </div>
          </label>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
              {error.includes("expired") && (
                <Link href="/admin/forgot-password" className="mt-1 block font-semibold underline">
                  Send a new reset link
                </Link>
              )}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !password || !confirm}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#0B2545] text-sm font-bold text-white shadow-[0_14px_28px_rgba(11,37,69,0.24)] transition hover:bg-[#12345c] disabled:cursor-not-allowed disabled:opacity-70"
          >
            <ShieldCheck className="h-4 w-4" />
            {loading ? "Saving..." : "Save New Password"}
          </button>
        </form>
      )}
    </AdminAuthCard>
  );
}
