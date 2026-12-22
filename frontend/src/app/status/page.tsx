"use client";

import React, { useEffect, useState } from "react";
import { Activity, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { apiFetch } from "@/services/api";

interface StatusPayload {
  overall_status: string;
  services: Record<string, string>;
  rtc_provider: string;
  turn_configured: boolean;
  telemetry: {
    online_users: number;
    queue_waiting: number;
    active_text_chats: number;
    active_voice_calls: number;
    active_video_calls: number;
    avg_session_seconds: number;
    reconnect_events_recorded: number;
  };
  advisory: { title?: string; message?: string } | null;
}

export default function StatusPage() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [err, setErr] = useState("");

  const loadStatus = async () => {
    setErr("");
    try {
      const res = await apiFetch<StatusPayload>("/core/status/", { skipAuth: true });
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not reach backend status endpoint.");
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold flex items-center gap-2.5">
            <Activity className="h-7 w-7 text-emerald-400" />
            <span>Spokemint System Status</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Live real-time infrastructure health and queue telemetry from Django, Redis, and WebRTC.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStatus}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {err && (
        <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-400">
          {err}
        </div>
      )}

      {data && (
        <>
          <div className={`glass-panel rounded-3xl p-6 flex items-center justify-between border ${data.overall_status === "operational" ? "border-emerald-500/40" : "border-amber-500/40"}`}>
            <div className="flex items-center gap-3">
              {data.overall_status === "operational" ? (
                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-7 w-7 text-amber-400" />
              )}
              <div>
                <h2 className="text-lg font-extrabold capitalize">All Systems {data.overall_status}</h2>
                <p className="text-xs text-slate-400">
                  RTC Mode: {data.rtc_provider} · TURN Relay Configured: {data.turn_configured ? "Yes" : "No (STUN P2P only)"}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {Object.entries(data.services).map(([svc, state]) => (
              <div key={svc} className="glass-panel rounded-2xl p-4 flex items-center justify-between">
                <span className="text-sm font-semibold capitalize">{svc.replace("_", " ")}</span>
                <span className={`text-xs font-bold uppercase ${state === "operational" ? "text-emerald-400" : "text-amber-400"}`}>
                  {state}
                </span>
              </div>
            ))}
          </div>

          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <h3 className="text-base font-bold">Live Anonymized Network Telemetry</h3>
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-xl bg-slate-200/50 dark:bg-slate-900/70 p-3">Online Sessions: <strong>{data.telemetry.online_users}</strong></div>
              <div className="rounded-xl bg-slate-200/50 dark:bg-slate-900/70 p-3">Matchmaking Queue: <strong>{data.telemetry.queue_waiting}</strong></div>
              <div className="rounded-xl bg-slate-200/50 dark:bg-slate-900/70 p-3">Avg Match Duration: <strong>{data.telemetry.avg_session_seconds}s</strong></div>
              <div className="rounded-xl bg-slate-200/50 dark:bg-slate-900/70 p-3">Active Text Chats: <strong>{data.telemetry.active_text_chats}</strong></div>
              <div className="rounded-xl bg-slate-200/50 dark:bg-slate-900/70 p-3">Active Voice Calls: <strong>{data.telemetry.active_voice_calls}</strong></div>
              <div className="rounded-xl bg-slate-200/50 dark:bg-slate-900/70 p-3">Active Video Calls: <strong>{data.telemetry.active_video_calls}</strong></div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
