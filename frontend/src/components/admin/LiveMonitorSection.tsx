"use client";

import React, { useState } from "react";
import { Globe, MessageSquare, PhoneCall, Radio, RefreshCw, ShieldOff, Users, Video } from "lucide-react";
import { apiFetch } from "@/services/api";
import { formatDateTime, formatDuration, LiveUsersResponse } from "./types";
import { KpiCard } from "./AdminCharts";

export function LiveMonitorSection({
  data,
  wsConnected,
  onRefresh,
}: {
  data: LiveUsersResponse | null;
  wsConnected: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [typeFilter, setTypeFilter] = useState<"all" | "registered" | "anonymous">("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const summary = data?.summary;
  const filteredUsers = (data?.live_users || []).filter((u) => {
    if (typeFilter !== "all" && u.actor_type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        u.display_name.toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        u.public_id.toLowerCase().includes(q) ||
        u.country_code.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const endLiveSession = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await apiFetch(`/admin-ops/connections/${sessionId}/moderate/`, {
        method: "POST",
        body: JSON.stringify({ action: "end_session", reason: "Ended by live monitor moderator" }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
            <span>Live Users & Active Connections Monitor</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                wsConnected
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              <Radio className={`h-3 w-3 ${wsConnected ? "animate-pulse" : ""}`} />
              {wsConnected ? "Live WS Stream" : "Polling Sync"}
            </span>
          </h2>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
            Calculated directly from Redis WebSocket presence heartbeats (45s TTL) & active chat/room records.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="admin-subcard inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 transition"
        >
          <RefreshCw className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Refresh Snapshot
        </button>
      </div>

      {summary && (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard
            label="Online Total"
            value={summary.online_total}
            sub={`Registered: ${summary.online_registered} · Guest: ${summary.online_anonymous}`}
            tone="emerald"
            icon={<Users className="h-4 w-4" />}
          />
          <KpiCard
            label="Offline Registered"
            value={summary.offline_registered}
            sub="Active non-online member accounts"
            tone="slate"
            icon={<Users className="h-4 w-4" />}
          />
          <KpiCard
            label="In 1-to-1 Connections"
            value={summary.users_in_one_to_one}
            sub={`${summary.active_one_to_one_sessions} active 1-to-1 pairs`}
            tone="sky"
            icon={<PhoneCall className="h-4 w-4" />}
          />
          <KpiCard
            label="In Group Rooms"
            value={summary.users_in_topic_rooms}
            sub={`Pending requests: ${summary.pending_connection_requests}`}
            tone="purple"
            icon={<Globe className="h-4 w-4" />}
          />
          <KpiCard
            label="Live Modes (V / A / T)"
            value={`${summary.video_active} / ${summary.voice_active} / ${summary.text_active}`}
            sub="Video · Voice · Text queue/calls"
            tone="amber"
            icon={<Video className="h-4 w-4" />}
          />
        </div>
      )}

      {/* Online Users Directory */}
      <div className="admin-surface rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Currently Online Users ({filteredUsers.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter handle, email, country..."
              className="admin-input rounded-xl px-3 py-1.5 text-xs"
            />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | "registered" | "anonymous")}
              className="admin-input rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Actors</option>
              <option value="registered">Registered Only</option>
              <option value="anonymous">Anonymous Guests</option>
            </select>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 py-8 text-center">
            No authenticated WebSocket users online right now.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-[#090e1a] text-slate-700 dark:text-slate-200 uppercase text-[11px] tracking-wider">
                <tr className="border-b border-slate-200 dark:border-slate-700/80">
                  <th className="py-2.5 px-3 font-bold">User / Guest</th>
                  <th className="py-2.5 px-3 font-bold">Type</th>
                  <th className="py-2.5 px-3 font-bold">Connection Status</th>
                  <th className="py-2.5 px-3 font-bold">Mode / Page</th>
                  <th className="py-2.5 px-3 font-bold">Online Duration</th>
                  <th className="py-2.5 px-3 font-bold">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u.actor_key} className="hover:bg-slate-50 dark:hover:bg-[#162138] transition">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" />
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {u.display_name}{" "}
                            <span className="text-slate-600 dark:text-slate-300 font-semibold">({u.country_code})</span>
                          </p>
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{u.email || u.public_id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 capitalize font-medium text-slate-800 dark:text-slate-200">{u.actor_type}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          u.connection_status === "connected_1to1"
                            ? "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                            : u.connection_status === "in_topic_room"
                              ? "border-indigo-500/35 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                              : "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {u.connection_status === "connected_1to1"
                          ? "In 1-to-1 Match"
                          : u.connection_status === "in_topic_room"
                            ? `Room #${u.room_slug}`
                            : u.connection_status === "queuing_or_active"
                              ? `Active (${u.mode})`
                              : "Online"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-200">
                      {u.mode.toUpperCase()} · {u.current_page}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatDuration(u.online_seconds)}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-600 dark:text-slate-300">
                      {formatDateTime(u.last_active_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Live 1-to-1 Sessions & Active Group Rooms */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="admin-surface rounded-3xl p-5 space-y-3">
          <h3 className="text-sm font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <MessageSquare className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Active 1-to-1 Connections ({data?.active_connections.length || 0})</span>
          </h3>
          {(data?.active_connections || []).length === 0 ? (
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 py-4">
              No active 1-to-1 conversations right now.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data?.active_connections.map((conn) => (
                <div
                  key={conn.session_id}
                  className="admin-subcard rounded-2xl p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      <span className="text-sky-700 dark:text-sky-300">[{conn.mode.toUpperCase()}]</span>{" "}
                      {conn.participants.map((p) => p.alias).join(" ↔ ")}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                      Live duration: {formatDuration(conn.duration_seconds)} · Started {formatDateTime(conn.started_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === conn.session_id}
                    onClick={() => endLiveSession(conn.session_id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 disabled:opacity-50 transition"
                  >
                    <ShieldOff className="h-3 w-3" /> End Session
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-surface rounded-3xl p-5 space-y-3">
          <h3 className="text-sm font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <Globe className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Active Group Topic Rooms</span>
          </h3>
          <div className="space-y-2.5">
            {(data?.active_rooms || []).map((rm) => {
              const pct = Math.min(100, Math.round((rm.online_count / Math.max(1, rm.max_capacity)) * 100));
              return (
                <div key={rm.id} className="admin-subcard rounded-2xl p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {rm.name}{" "}
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">({rm.language_code.toUpperCase()})</span>
                    </span>
                    <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {rm.online_count} / {rm.max_capacity} live
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-sky-400 rounded-full"
                      style={{ width: `${Math.max(rm.online_count > 0 ? 6 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
