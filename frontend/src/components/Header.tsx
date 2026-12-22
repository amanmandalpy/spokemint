"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bell,
  Compass,
  Download,
  Globe,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { SpokemintLogo } from "@/components/Logo";
import { useSpokemint } from "@/components/SpokemintProvider";
import { LangCode, SUPPORTED_LANGUAGES } from "@/i18n/translations";

export function Header() {
  const {
    theme,
    toggleTheme,
    lang,
    setLang,
    t,
    onlineCount,
    actor,
    notifications,
    unreadCount,
    markAllNotificationsRead,
    canInstallPwa,
    installPwa,
  } = useSpokemint();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState("");

  const navItems = [
    { href: "/chat", label: t.nav.chat },
    { href: "/rooms", label: "Topic Rooms" },
    { href: "/explore", label: "Explore" },
    { href: "/friends", label: "Friends" },
    { href: "/safety-guide", label: t.nav.safety },
    { href: "/premium", label: t.nav.premium },
  ];

  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];

  const enableBrowserPush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPushStatus("Browser notifications unsupported.");
      return;
    }
    const res = await Notification.requestPermission();
    setPushStatus(res === "granted" ? "Browser alerts enabled!" : "Browser notifications declined.");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#060a17]/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link href="/" className="focus:outline-none shrink-0">
            <SpokemintLogo />
          </Link>
          <div
            className="hidden sm:inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-300"
            data-testid="online-counter"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              {onlineCount} {t.nav.onlineNow}
            </span>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-700 dark:text-slate-200">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="transition-colors hover:text-sky-500 dark:hover:text-sky-400 whitespace-nowrap"
            >
              {item.label}
            </Link>
          ))}
          {actor?.is_staff && (
            <Link
              href="/admin-portal"
              className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-400 font-semibold"
            >
              <ShieldCheck className="h-4 w-4" />
              Ops
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {canInstallPwa && (
            <button
              type="button"
              onClick={installPwa}
              aria-label="Install Spokemint app"
              className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-sky-400/40 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-400"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          {/* Notification Inbox Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setLangOpen(false);
              }}
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
            >
              <Bell className="h-4 w-4 text-sky-400" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute end-0 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-2xl z-50 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Notifications</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={enableBrowserPush}
                      className="text-[11px] text-sky-400 hover:underline"
                    >
                      Enable Push
                    </button>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-[11px] text-emerald-400 hover:underline"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
                {pushStatus && <p className="text-[11px] text-sky-400">{pushStatus}</p>}
                {actor?.actor_type !== "registered" ? (
                  <p className="text-xs text-slate-500">
                    Sign in to unlock friend request & account security notifications.
                  </p>
                ) : notifications.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent notifications.</p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-2">
                    {notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-2 text-xs ${
                          n.is_read
                            ? "border-slate-200 dark:border-slate-800 opacity-75"
                            : "border-sky-400/40 bg-sky-500/10"
                        }`}
                      >
                        <p className="font-bold">{n.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-300 mt-0.5">{n.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setLangOpen((v) => !v);
                setNotifOpen(false);
              }}
              aria-label="Change language"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
            >
              <Globe className="h-4 w-4 text-sky-400" />
              <span className="uppercase">{currentLang.code}</span>
            </button>
            {langOpen && (
              <div className="absolute end-0 mt-2 w-52 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-2xl z-50">
                {SUPPORTED_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLang(l.code as LangCode);
                      setLangOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                      lang === l.code
                        ? "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                        : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>{l.nativeName}</span>
                    <span className="text-[10px] uppercase opacity-60">{l.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-indigo-600" />}
          </button>

          {actor?.actor_type === "registered" ? (
            <Link
              href="/account"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-indigo-500/15 border border-indigo-400/30 px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300"
            >
              <UserCheck className="h-4 w-4" />
              <span>{actor.profile.display_name}</span>
              {actor.is_premium && <Sparkles className="h-3.5 w-3.5 text-amber-400" />}
            </Link>
          ) : (
            <Link
              href="/auth"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-sky-500/20 hover:opacity-95 transition"
            >
              {t.nav.signIn}
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Menu"
            className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700/80"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200/70 dark:border-slate-800/70 px-4 py-4 space-y-3 bg-white/95 dark:bg-[#080d1d]/95">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-500">
            <span>
              ● {onlineCount} {t.nav.onlineNow}
            </span>
            <div className="flex items-center gap-3">
              {actor?.is_staff && (
                <Link href="/admin-portal" onClick={() => setMobileOpen(false)} className="text-purple-400">
                  Ops
                </Link>
              )}
              <Link href="/status" onClick={() => setMobileOpen(false)} className="text-emerald-400">
                Status
              </Link>
              <Link href="/account" onClick={() => setMobileOpen(false)} className="text-sky-400">
                {t.nav.account}
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm font-medium"
              >
                {item.href === "/explore" ? (
                  <Compass className="h-3.5 w-3.5 text-sky-400" />
                ) : item.href === "/friends" ? (
                  <Users className="h-3.5 w-3.5 text-purple-400" />
                ) : null}
                <span>{item.label}</span>
              </Link>
            ))}
            {actor?.actor_type !== "registered" && (
              <Link
                href="/auth"
                onClick={() => setMobileOpen(false)}
                className="rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-3 py-2 text-sm font-semibold text-white text-center"
              >
                {t.nav.signIn}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
