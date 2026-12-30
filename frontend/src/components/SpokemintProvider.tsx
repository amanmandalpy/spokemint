"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LangCode, SUPPORTED_LANGUAGES, TRANSLATIONS, TranslationBundle } from "@/i18n/translations";
import { ActorSnapshot, apiFetch, BootstrapData, ensureActorSession, getApiBase, loadCredentials } from "@/services/api";

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface SpokemintContextValue {
  theme: "dark" | "light";
  themeAccent: string;
  setThemeAccent: (accent: string) => void;
  toggleTheme: () => void;
  lang: LangCode;
  setLang: (l: LangCode) => void;
  t: TranslationBundle;
  isRtl: boolean;
  bootstrap: BootstrapData | null;
  actor: ActorSnapshot | null;
  refreshActor: () => Promise<ActorSnapshot | null>;
  setActor: React.Dispatch<React.SetStateAction<ActorSnapshot | null>>;
  onlineCount: number;
  setOnlineCount: React.Dispatch<React.SetStateAction<number>>;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  canInstallPwa: boolean;
  installPwa: () => Promise<void>;
  swUpdateReady: boolean;
  applySwUpdate: () => void;
  isOnline: boolean;
  networkIssue: string | null;
}

const SpokemintContext = createContext<SpokemintContextValue | undefined>(undefined);

export function SpokemintProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [themeAccent, setThemeAccentState] = useState<string>("dark");
  const [lang, setLangState] = useState<LangCode>("en");
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [actor, setActor] = useState<ActorSnapshot | null>(null);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [networkIssue, setNetworkIssue] = useState<string | null>(null);

  const langRef = useRef<LangCode>("en");
  langRef.current = lang;
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const pathname = usePathname();
  const visitKeyRef = useRef<string>("");
  const lastVisitPingRef = useRef<number>(0);

  const applyTheme = useCallback((next: "dark" | "light") => {
    setTheme(next);
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", next === "dark");
      document.documentElement.setAttribute("data-theme", next);
      window.localStorage.setItem("spokemint_theme", next);
    }
  }, []);

  const setThemeAccent = useCallback(
    (accent: string) => {
      setThemeAccentState(accent);
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("theme-midnight_emerald", "theme-royal_plum");
        if (accent === "light") {
          applyTheme("light");
        } else {
          applyTheme("dark");
          if (accent === "midnight_emerald" || accent === "royal_plum") {
            document.documentElement.classList.add(`theme-${accent}`);
          }
        }
        window.localStorage.setItem("spokemint_accent", accent);
      }
    },
    [applyTheme]
  );

  const setLang = useCallback((nextLang: LangCode) => {
    setLangState(nextLang);
    if (typeof document !== "undefined") {
      const meta = SUPPORTED_LANGUAGES.find((l) => l.code === nextLang);
      document.documentElement.lang = nextLang;
      document.documentElement.dir = meta?.rtl ? "rtl" : "ltr";
      window.localStorage.setItem("spokemint_lang", nextLang);
    }
  }, []);

  useEffect(() => {
    const savedTheme = (window.localStorage.getItem("spokemint_theme") as "dark" | "light") || "dark";
    applyTheme(savedTheme);
    const savedAccent = window.localStorage.getItem("spokemint_accent");
    if (savedAccent && (savedAccent === "midnight_emerald" || savedAccent === "royal_plum")) {
      document.documentElement.classList.add(`theme-${savedAccent}`);
      setThemeAccentState(savedAccent);
    }

    const savedLang = (window.localStorage.getItem("spokemint_lang") as LangCode) || "en";
    if (SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
      setLang(savedLang);
    }

    // Capture referral attribution code cleanly across navigation
    const urlParams = new URLSearchParams(window.location.search);
    const refParam = urlParams.get("ref");
    if (refParam && refParam.startsWith("SPM-")) {
      window.localStorage.setItem("spokemint_ref_code", refParam.trim().toUpperCase());
    }

    // Register security-first Service Worker (static shell + /offline only)
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          swRegRef.current = reg;
          reg.addEventListener("updatefound", () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener("statechange", () => {
              if (nw.state === "installed" && navigator.serviceWorker.controller) {
                setSwUpdateReady(true);
              }
            });
          });
        })
        .catch(() => {});
    }

    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onInstallPrompt);
  }, [applyTheme, setLang]);

  const loadBootstrap = useCallback(async (languageCode: LangCode) => {
    try {
      const data = await apiFetch<BootstrapData>(`/core/bootstrap/?lang=${languageCode}`, {
        skipAuth: true,
      });
      setBootstrap(data);
      setOnlineCount(data.presence?.online_total ?? 0);
      setNetworkIssue(null);
    } catch (err) {
      setNetworkIssue(err instanceof Error ? err.message : "Backend temporarily unreachable.");
    }
  }, []);

  // Keep reference stable so language switches never reset active WebSocket/WebRTC sessions
  const refreshActor = useCallback(async (): Promise<ActorSnapshot | null> => {
    try {
      const res = await ensureActorSession("US", langRef.current);
      setActor(res.actor);
      setNetworkIssue(null);
      if (res.actor.preferences?.theme_preference) {
        const tp = res.actor.preferences.theme_preference;
        if (tp === "midnight_emerald" || tp === "royal_plum") {
          setThemeAccent(tp);
        }
      }
      return res.actor;
    } catch {
      return null;
    }
  }, [setThemeAccent]);

  const refreshNotifications = useCallback(async () => {
    if (actor?.actor_type !== "registered") {
      setNotifications([]);
      return;
    }
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>("/notifications/");
      setNotifications(res.notifications || []);
    } catch {
      // Ignore transient errors
    }
  }, [actor?.actor_type]);

  const markAllNotificationsRead = useCallback(async () => {
    if (actor?.actor_type !== "registered") return;
    await apiFetch("/notifications/read/", { method: "POST" }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }, [actor?.actor_type]);

  useEffect(() => {
    loadBootstrap(lang);
  }, [lang, loadBootstrap]);

  useEffect(() => {
    refreshActor();
  }, [refreshActor]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  // Privacy-respecting website analytics telemetry (pageview + dwell duration, no PII)
  useEffect(() => {
    if (typeof window === "undefined" || !pathname || pathname.startsWith("/admin-portal")) return;
    if (!visitKeyRef.current) {
      const existing = window.sessionStorage.getItem("spokemint_visit_key");
      const generated = existing || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `vs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
      visitKeyRef.current = generated;
      window.sessionStorage.setItem("spokemint_visit_key", generated);
    }
    const now = Date.now();
    const elapsedSec = lastVisitPingRef.current ? Math.min(600, Math.max(0, Math.round((now - lastVisitPingRef.current) / 1000))) : 0;
    lastVisitPingRef.current = now;
    const creds = loadCredentials();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (creds.jwtAccess) headers.Authorization = `Bearer ${creds.jwtAccess}`;
    else if (creds.anonToken) headers["X-Anonymous-Token"] = creds.anonToken;

    fetch(`${getApiBase()}/core/telemetry/visit/`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        visit_key: visitKeyRef.current,
        path: pathname,
        referrer: window.localStorage.getItem("spokemint_ref_code")
          ? `referral:${window.localStorage.getItem("spokemint_ref_code")}`
          : document.referrer || "",
        duration_delta_s: elapsedSec,
        is_pageview: true,
      }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const flushDwell = () => {
      if (!visitKeyRef.current || !pathname || pathname.startsWith("/admin-portal")) return;
      const now = Date.now();
      const delta = lastVisitPingRef.current ? Math.min(600, Math.max(0, Math.round((now - lastVisitPingRef.current) / 1000))) : 0;
      if (delta < 2) return;
      lastVisitPingRef.current = now;
      const payload = JSON.stringify({
        visit_key: visitKeyRef.current,
        path: pathname,
        duration_delta_s: delta,
        is_pageview: false,
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(`${getApiBase()}/core/telemetry/visit/`, payload);
      }
    };
    window.addEventListener("pagehide", flushDwell);
    return () => window.removeEventListener("pagehide", flushDwell);
  }, [pathname]);

  // Monitor browser online/offline state & tab focus to keep Web + Android state synchronized
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const onOnline = () => {
      setIsOnline(true);
      setNetworkIssue(null);
      loadBootstrap(langRef.current);
      refreshActor();
      refreshNotifications();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        refreshActor();
        refreshNotifications();
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadBootstrap, refreshActor, refreshNotifications]);

  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    if (actor) {
      apiFetch("/auth/preferences/", {
        method: "PATCH",
        body: JSON.stringify({ theme_preference: next }),
      }).catch(() => {});
    }
  }, [theme, applyTheme, actor]);

  const installPwa = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  }, [installEvent]);

  const applySwUpdate = useCallback(() => {
    if (swRegRef.current?.waiting) {
      swRegRef.current.waiting.postMessage({ type: "SKIP_WAITING" });
    }
    setSwUpdateReady(false);
    window.location.reload();
  }, []);

  const isRtl = SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.rtl ?? false;
  const unreadCount = notifications.filter((n) => !n.is_read).length || actor?.notification_unread_count || 0;

  return (
    <SpokemintContext.Provider
      value={{
        theme,
        themeAccent,
        setThemeAccent,
        toggleTheme,
        lang,
        setLang,
        t: TRANSLATIONS[lang] || TRANSLATIONS.en,
        isRtl,
        bootstrap,
        actor,
        refreshActor,
        setActor,
        onlineCount,
        setOnlineCount,
        notifications,
        unreadCount,
        refreshNotifications,
        markAllNotificationsRead,
        canInstallPwa: Boolean(installEvent),
        installPwa,
        swUpdateReady,
        applySwUpdate,
        isOnline,
        networkIssue,
      }}
    >
      {children}
      {(!isOnline || networkIssue) && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 start-4 z-50 glass-panel rounded-2xl px-4 py-2.5 shadow-2xl flex items-center gap-3 text-xs border border-amber-400/50 text-amber-200 bg-slate-950/90"
        >
          <span>{!isOnline ? "You appear to be offline. Reconnect to continue live chat." : networkIssue}</span>
          <button
            type="button"
            onClick={() => {
              loadBootstrap(langRef.current);
              refreshActor();
            }}
            className="rounded-xl bg-amber-500 px-3 py-1 font-bold text-slate-950"
          >
            Retry
          </button>
        </div>
      )}
      {swUpdateReady && (
        <div className="fixed bottom-4 end-4 z-50 glass-panel rounded-2xl p-3 shadow-2xl flex items-center gap-3 text-xs border border-sky-400/40">
          <span>New Spokemint update ready.</span>
          <button
            type="button"
            onClick={applySwUpdate}
            className="rounded-xl bg-sky-500 px-3 py-1.5 font-bold text-white"
          >
            Refresh
          </button>
        </div>
      )}
    </SpokemintContext.Provider>
  );
}

export function useSpokemint() {
  const ctx = useContext(SpokemintContext);
  if (!ctx) throw new Error("useSpokemint must be used inside SpokemintProvider");
  return ctx;
}
