"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, getDefaultRouteForUser } from "../components/AuthProvider";
import { getLogoutReasonMessage } from "../utils/authSessionNotice";

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Read optional forced-logout reason from URL without Suspense requirements
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reason = new URLSearchParams(window.location.search).get("reason");
    queueMicrotask(() => {
      setSessionNotice(getLogoutReasonMessage(reason));
    });
  }, []);

  // Already logged in → go to user's first accessible landing page
  useEffect(() => {
    if (!loading && user) router.replace(getDefaultRouteForUser(user));
  }, [loading, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setIsSubmitting(true);
    const err = await login(email.trim(), password);
    if (err) {
      setError(err);
      setIsSubmitting(false);
    } else {
      router.replace("/");
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center" style={{ background: "var(--bg-page)" }}>
        <div className="w-5 h-5 border-2 border-[#0066FF] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div
      className="min-h-[100dvh] flex items-center justify-center px-4"
      style={{
        background: "var(--bg-page)",
        paddingTop: "max(1rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
      }}
    >
      {/* Card */}
      <div
        className="w-full max-w-[380px] rounded-2xl p-8"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-main)",
          boxShadow: "0 8px 40px rgba(0,0,0,0.08)",
        }}
      >
        {/* Logo / brand */}
        <div className="mb-8">
          <p className="text-[10px] font-bold tracking-widest text-[#0066FF] uppercase mb-1">
            Tchaikovsky School
          </p>
          <h1 className="text-[24px] font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>
            CRM
          </h1>
          <p className="text-[13px] mt-1" style={{ color: "var(--text-secondary)" }}>
            Sign in to your account
          </p>
        </div>

        {sessionNotice && (
          <div
            role="status"
            className="mb-5 rounded-[10px] px-3.5 py-2.5 text-[12px] font-medium leading-relaxed"
            style={{
              background: "rgba(255,59,48,0.08)",
              border: "1px solid rgba(255,59,48,0.22)",
              color: "#FF3B30",
            }}
          >
            {sessionNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Email */}
          <div>
            <label
              htmlFor="login-email"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: "var(--text-primary)" }}
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@tchaikovsky.com"
              className="w-full min-h-[44px] sm:min-h-0 sm:h-[40px] px-3 text-base sm:text-[13px] rounded-[8px] outline-none transition-colors placeholder-gray-400 focus:border-[#0066FF]"
              style={{
                background: "var(--bg-input)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="login-password"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: "var(--text-primary)" }}
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] sm:min-h-0 sm:h-[40px] px-3 pr-14 text-base sm:text-[13px] rounded-[8px] outline-none transition-colors placeholder-gray-400 focus:border-[#0066FF]"
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] px-2 text-[12px] sm:text-[11px] font-medium cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div
              className="rounded-[8px] px-3 py-2 text-[12px] font-medium"
              style={{
                background: "rgba(255,59,48,0.08)",
                border: "1px solid rgba(255,59,48,0.2)",
                color: "#FF3B30",
              }}
            >
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            id="login-submit"
            type="submit"
            disabled={isSubmitting}
            className="w-full h-[40px] mt-2 rounded-[8px] text-[14px] font-semibold text-white transition-all"
            style={{
              background: isSubmitting ? "#78B4F9" : "#0066FF",
              cursor: isSubmitting ? "not-allowed" : "pointer",
            }}
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                Signing in…
              </span>
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
          Contact your admin if you don&apos;t have an account.
        </p>
      </div>
    </div>
  );
}
