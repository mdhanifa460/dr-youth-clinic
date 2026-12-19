"use client";

import { useState } from "react";
import { Mail, Send } from "lucide-react";
import AdminAuthCard from "../components/AdminAuthCard";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.status === 429) {
        setError("Too many requests. Please wait a few minutes and try again.");
        return;
      }
      const data = await res.json();
      if (data.success) setSentMessage(data.message);
      else setError(data.message || "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AdminAuthCard
      title="Forgot Password"
      subtitle="Enter the email you log in with and we'll send you a link to choose a new password."
    >
      {sentMessage ? (
        <div className="space-y-4 text-left" role="status">
          <p className="rounded-lg bg-green-50 px-3 py-3 text-sm text-green-700">{sentMessage}</p>
          <p className="text-xs text-[#5b6675]">
            Check your spam folder too. No email after a few minutes? Ask a super admin to reset your password from the Team page.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5 text-left">
          <label className="block">
            <span className="text-xs font-bold text-[#0B2545]">Email</span>
            <div className="mt-2 flex h-12 items-center gap-3 rounded-xl bg-[#e9eff6] px-4 text-[#8290a0] focus-within:ring-2 focus-within:ring-[#0B2560]/30">
              <Mail className="h-4 w-4 shrink-0" />
              <input
                name="email"
                type="email"
                required
                autoFocus
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                placeholder="e.g. admin@dryouth.com"
                className="h-full w-full bg-transparent text-sm text-[#0B2545] outline-none placeholder:text-[#8a96a5]"
              />
            </div>
          </label>

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={loading || !email.trim()}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#0B2545] text-sm font-bold text-white shadow-[0_14px_28px_rgba(11,37,69,0.24)] transition hover:bg-[#12345c] disabled:cursor-not-allowed disabled:opacity-70"
          >
            <Send className="h-4 w-4" />
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>
      )}
    </AdminAuthCard>
  );
}
