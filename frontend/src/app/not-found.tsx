import React from "react";
import Link from "next/link";
import { Activity, Home, MessageSquare, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center space-y-6">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-sky-500/15 border border-sky-400/30">
        <SearchX className="h-8 w-8 text-sky-400" />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-sky-500 dark:text-sky-400">Error 404</p>
        <h1 className="text-3xl sm:text-4xl font-extrabold">Page Not Found</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          That Spokemint page or chat link does not exist. Start a new encrypted session or head back home safely.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-lg"
        >
          <Home className="h-4 w-4" /> Back to Home
        </Link>
        <Link
          href="/chat"
          className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 px-5 py-3 text-sm font-semibold"
        >
          <MessageSquare className="h-4 w-4 text-sky-400" /> Live Chat
        </Link>
        <Link
          href="/status"
          className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 px-5 py-3 text-sm font-semibold"
        >
          <Activity className="h-4 w-4 text-emerald-400" /> System Status
        </Link>
      </div>
    </div>
  );
}
