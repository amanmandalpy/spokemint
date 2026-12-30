"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Gift, KeyRound, Lock, Mail, UserPlus } from "lucide-react";
import { ActorSnapshot, apiFetch, loadCredentials, saveCredentials } from "@/services/api";
import { useSpokemint } from "@/components/SpokemintProvider";

function AuthPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { actor, setActor, bootstrap } = useSpokemint();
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
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const googleClientId = bootstrap?.integrations?.google_oauth_client_id || "";

  useEffect(() => {
    if (!bootstrap?.integrations?.google_oauth_enabled || !googleClientId || typeof window === "undefined") return;
    if (tab !== "login" && tab !== "register") return;
    let cancelled = false;
    const renderGoogleButton = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g = (window as any).google;
      if (cancelled || !g?.accounts?.id || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = "";
      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          if (!response?.credential) return;
          setError("");
          setLoading(true);
          try {
            const res = await apiFetch<{ tokens: { access: string; refresh: string }; actor: ActorSnapshot }>("/auth/google/", {
              method: "POST",
              skipAuth: true,
              body: JSON.stringify({ id_token: response.credential }),
            });
            saveCredentials({ jwtAccess: res.tokens.access, jwtRefresh: res.tokens.refresh });
            setActor(res.actor);
            router.replace(res.actor?.is_staff ? "/admin-portal" : "/chat");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Google Sign-In failed.");
          } finally {
            setLoading(false);
          }
        },
      });
      g.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        width: 320,
        text: "continue_with",
      });
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any).google?.accounts?.id) {
      renderGoogleButton();
    } else {
      const existing = document.getElementById("google-gsi-sdk");
      if (existing) {
        existing.addEventListener("load", renderGoogleButton, { once: true });
      } else {
        const script = document.createElement("script");
        script.id = "google-gsi-sdk";
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = renderGoogleButton;
        document.body.appendChild(script);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [bootstrap?.integrations?.google_oauth_enabled, googleClientId, router, setActor, tab]);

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
        const res = await apiFetch<{ tokens: { access: string; refresh: string }; actor: ActorSnapshot }>(
          "/auth/login/",
          {
            method: "POST",
            skipAuth: true,
            body: JSON.stringify({ email, password }),
          }
        );
        saveCredentials({ jwtAccess: res.tokens.access, jwtRefresh: res.tokens.refresh });
        setActor(res.actor);
        const nextPath = params.get("next");
        const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : null;
        router.replace(safeNext || (res.actor?.is_staff ? "/admin-portal" : "/chat"));
      } else if (tab === "register") {
        const anonToken = loadCredentials().anonToken;
        const headers: Record<string, string> = {};
        if (anonToken) {
          headers["X-Anonymous-Token"] = anonToken;
        }
        const res = await apiFetch<{ tokens: { access: string; refresh: string }; actor: ActorSnapshot }>(
          "/auth/register/",
          {
            method: "POST",
            skipAuth: true,
            headers,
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
        if (typeof window !== "undefined") window.localStorage.removeItem("spokemint_ref_code");
        const nextPath = params.get("next");
        const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : null;
        setStatusMsg("Account created! Redirecting to Spokemint...");
        router.replace(safeNext || (res.actor?.is_staff ? "/admin-portal" : "/chat"));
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

        {actor?.actor_type === "registered" && tab !== "verify" && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs flex items-center justify-between gap-2">
            <span className="font-medium text-emerald-700 dark:text-emerald-300">
              Signed in as <strong>{actor.profile.display_name}</strong>
            </span>
            <Link
              href={actor.is_staff ? "/admin-portal" : "/chat"}
              className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-500 transition"
            >
              Continue →
            </Link>
          </div>
        )}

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
              <label className="block text-xs font-semibold mb-1">
                {tab === "login" ? "Email or Username" : "Email Address"}
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type={tab === "login" ? "text" : "email"}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={tab === "login" ? "you@example.com or username" : "you@example.com"}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {(tab === "login" || tab === "register") && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tab === "register" ? "Password (min 10 characters)" : "Password"}
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={tab === "register" ? 10 : 1}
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

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 text-center space-y-2.5">
          {bootstrap?.integrations?.google_oauth_enabled && googleClientId ? (
            <div ref={googleBtnRef} className="flex justify-center" />
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Google Sign-In awaits GOOGLE_OAUTH_CLIENT_ID configuration in .env.
            </p>
          )}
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
