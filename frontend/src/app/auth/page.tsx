"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Gift, KeyRound, Lock, Mail, UserPlus } from "lucide-react";
import { apiFetch, saveCredentials } from "@/services/api";
import { useSpokemint } from "@/components/SpokemintProvider";

function AuthPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { setActor, bootstrap } = useSpokemint();
  const [tab, setTab] = useState<"login" | "register" | "verify" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [handle, setHandle] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetRequested, setResetRequested] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const tParam = params.get("tab");
    if (tParam === "register" || tParam === "verify" || tParam === "reset") {
      setTab(tParam);
    }
    const rParam = params.get("ref") || (typeof window !== "undefined" ? window.localStorage.getItem("spokemint_ref_code") : "");
    if (rParam) {
      setReferralCode(rParam.toUpperCase());
    }
  }, [params]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatusMsg("");
    setLoading(true);
    try {
      if (tab === "login") {
        const res = await apiFetch<{ tokens: { access: string; refresh: string }; actor: never }>(
          "/auth/login/",
          {
            method: "POST",
            skipAuth: true,
            body: JSON.stringify({ email, password }),
          }
        );
        saveCredentials({ jwtAccess: res.tokens.access, jwtRefresh: res.tokens.refresh });
        setActor(res.actor);
        router.push("/chat");
      } else if (tab === "register") {
        const res = await apiFetch<{ tokens: { access: string; refresh: string }; actor: never }>(
          "/auth/register/",
          {
            method: "POST",
            skipAuth: true,
            body: JSON.stringify({
              email,
              password,
              display_handle: handle,
              referral_code: referralCode || undefined,
            }),
          }
        );
        saveCredentials({ jwtAccess: res.tokens.access, jwtRefresh: res.tokens.refresh });
        setActor(res.actor);
        setStatusMsg("Account created! Enter your email verification token in the Verify tab.");
      } else if (tab === "verify") {
        await apiFetch("/auth/verify-email/", {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({ token: tokenInput }),
        });
        setStatusMsg("Email verified successfully. You may now sign in.");
      } else if (!resetRequested) {
        await apiFetch("/auth/password-reset/", {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({ email }),
        });
        setResetRequested(true);
        setStatusMsg("Reset token sent (check your inbox). Enter the token and new password below.");
      } else {
        await apiFetch("/auth/password-reset/confirm/", {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({ token: tokenInput, new_password: newPassword }),
        });
        setStatusMsg("Password updated! You can now sign in with your new password.");
        setResetRequested(false);
        setTab("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="glass-panel rounded-3xl p-7 shadow-2xl space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-extrabold">Spokemint Account</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Optional registration syncs preferences, Premium filters, and blocked lists across devices.
          </p>
        </div>

        <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-slate-200/60 dark:bg-slate-900 p-1">
          {[
            { id: "login" as const, label: "Sign In" },
            { id: "register" as const, label: "Register" },
            { id: "verify" as const, label: "Verify" },
            { id: "reset" as const, label: "Reset" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError("");
                setStatusMsg("");
              }}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                tab === item.id
                  ? "bg-white dark:bg-slate-800 shadow text-sky-500"
                  : "text-slate-500"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-4">
          {tab === "register" && (
            <>
              <div>
                <label className="block text-xs font-semibold mb-1">Display Handle</label>
                <div className="relative">
                  <UserPlus className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="e.g. Aarav"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Referral Code (Optional)</label>
                <div className="relative">
                  <Gift className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="SPM-XXXXXX"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
              </div>
            </>
          )}

          {(tab === "login" || tab === "register" || (tab === "reset" && !resetRequested)) && (
            <div>
              <label className="block text-xs font-semibold mb-1">Email Address</label>
              <div className="relative">
                <Mail className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {(tab === "login" || tab === "register") && (
            <div>
              <label className="block text-xs font-semibold mb-1">Password (min 10 characters)</label>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {(tab === "verify" || (tab === "reset" && resetRequested)) && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tab === "verify" ? "Verification Token (vrf_...)" : "Reset Token (rst_...)"}
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {tab === "reset" && resetRequested && (
            <div>
              <label className="block text-xs font-semibold mb-1">New Password (min 10 chars)</label>
              <input
                type="password"
                required
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm"
              />
            </div>
          )}

          {error && <p role="alert" className="text-xs font-medium text-rose-500">{error}</p>}
          {statusMsg && (
            <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-purple-600 py-3 text-sm font-bold text-white shadow-lg"
          >
            {loading
              ? "Please wait..."
              : tab === "login"
              ? "Sign In"
              : tab === "register"
              ? "Create Account"
              : tab === "verify"
              ? "Verify Email"
              : resetRequested
              ? "Confirm New Password"
              : "Send Reset Instructions"}
          </button>
        </form>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 text-center">
          <p className="text-[11px] text-slate-400">
            {bootstrap?.integrations?.google_oauth_enabled
              ? "Google Sign-In is enabled on this deployment."
              : "Google Sign-In awaits GOOGLE_OAUTH_CLIENT_ID configuration in .env."}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm">Loading authentication...</div>}>
      <AuthPageInner />
    </Suspense>
  );
}
