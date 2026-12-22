"use client";

import React from "react";
import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center space-y-6">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-500/15 border border-amber-400/30">
        <WifiOff className="h-8 w-8 text-amber-400" />
      </div>
      <h1 className="text-3xl font-extrabold">You Are Offline</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        Spokemint keeps zero cached chat transcripts or authentication tokens offline for your privacy.
        <strong> Live text chat, voice calling, and WebRTC video calling require an active internet connection.</strong>
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-purple-600 px-5 py-2.5 text-sm font-bold text-white"
        >
          <RefreshCw className="h-4 w-4" />
          Try Reconnecting
        </button>
        <Link
          href="/"
          className="rounded-2xl border border-slate-300 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold"
        >
          Go Home
        </Link>
      </div>
    </div>
  );
}
