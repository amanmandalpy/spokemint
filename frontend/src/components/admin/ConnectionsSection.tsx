"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, HeartHandshake, Lock, ShieldAlert, ShieldBan, ShieldOff, Users } from "lucide-react";
import { apiFetch } from "@/services/api";
import { KpiCard, TrendAreaChart } from "./AdminCharts";
import { ConnectionsResponse, formatDateTime, formatDuration } from "./types";

export function ConnectionsSection() {
  const [data, setData] = useState<ConnectionsResponse | null>(null);
  const [days, setDays] = useState(30);
  const [q, setQ] = useState("");
  const [subTab, setSubTab] = useState<"sessions" | "requests" | "friendships" | "blocks" | "reported">("sessions");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    const params = new URLSearchParams({ days: String(days) });
    if (q.trim()) params.set("q", q.trim());
    const res = await apiFetch<ConnectionsResponse>(`/admin-ops/connections/?${params.toString()}`);
    setData(res);
  }, [days, q]);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  const moderateSession = async (sessionId: string, action: "end_session" | "suspend_participant", targetKey = "") => {
    setBusyId(sessionId);
    try {
      await apiFetch(`/admin-ops/connections/${sessionId}/moderate/`, {
        method: "POST",
        body: JSON.stringify({
          action,
          target_key: targetKey,
          reason: action === "suspend_participant" ? "Suspended due to reported connection abuse" : "Moderated in Connection Management",
        }),
      });
      await loadConnections();
    } finally {
      setBusyId(null);
    }
  };

  const s = data?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">User Connection Management</h2>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
            1-to-1 sessions, friendships, request status pipelines, blocks, and reported connection investigations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter alias or actor key..."
            className="admin-input rounded-xl px-3 py-1.5 text-xs"
          />
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="admin-input rounded-xl px-3 py-1.5 text-xs font-semibold"
          >
            <option value={7}>7 Days</option>
            <option value={30}>30 Days</option>
            <option value={90}>90 Days</option>
          </select>
        </div>
      </div>

      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5">
        <Lock className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
        <span>
          {data?.privacy_notice ||
            "Private chat message contents, voice audio, and video streams are ephemeral and never exposed in admin connection logs."}
        </span>
      </div>

      {s && (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard
            label="Total Connections"
            value={s.total_connections}
            sub={`${s.total_one_to_one_sessions} chats · ${s.total_friendships} friends`}
            tone="sky"
            icon={<HeartHandshake className="h-4 w-4" />}
          />
          <KpiCard
            label="Active 1-to-1"
            value={s.active_one_to_one_sessions}
            sub={`Avg duration: ${formatDuration(s.avg_duration_seconds)}`}
            tone="emerald"
            icon={<Users className="h-4 w-4" />}
          />
          <KpiCard
            label="Friend Requests (P / A / R)"
            value={`${s.pending_requests} / ${s.accepted_requests} / ${s.rejected_or_declined_requests}`}
            sub="Pending · Accepted · Declined"
            tone="purple"
            icon={<HeartHandshake className="h-4 w-4" />}
          />
          <KpiCard
            label="Blocked Pairs"
            value={s.total_blocks}
            sub="Prevented future matches"
            tone="amber"
            icon={<ShieldBan className="h-4 w-4" />}
          />
          <KpiCard
            label="Reported Connections"
            value={s.reported_connections_in_window}
            sub={`Last ${days} days`}
            tone="rose"
            icon={<AlertTriangle className="h-4 w-4" />}
          />
        </div>
      )}

      {data && (
        <TrendAreaChart
          title="Connection Volume Trends (14d)"
          subtitle="Daily 1-to-1 matches vs friend connection requests"
          data={data.trend_series}
          series={[
            { key: "chats", label: "1-to-1 Matches", color: "#0ea5e9" },
            { key: "friend_requests", label: "Friend Requests", color: "#10b981" },
          ]}
        />
      )}

      <div className="admin-surface rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["sessions", `1-to-1 History (${data?.sessions.length || 0})`],
              ["requests", `Friend Requests (${data?.friend_requests.length || 0})`],
              ["friendships", `Friendships (${data?.friendships.length || 0})`],
              ["blocks", `Blocked Users (${data?.blocked_users.length || 0})`],
              ["reported", `Reported Investigations (${data?.reported_connections.length || 0})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                subTab === id
                  ? "bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-sm"
                  : "admin-subcard text-slate-700 dark:text-slate-200 hover:border-sky-500/50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === "sessions" && (
          <div className="space-y-2.5 text-xs">
            {(data?.sessions || []).length === 0 ? (
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 py-6 text-center">No 1-to-1 sessions in range.</p>
            ) : (
              (data?.sessions || []).map((sess) => (
                <div
                  key={sess.id}
                  className="admin-subcard rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      <span className="text-sky-700 dark:text-sky-300">[{sess.mode.toUpperCase()}]</span>{" "}
                      {sess.participants.map((p) => p.alias).join(" ↔ ")} ·{" "}
                      <span
                        className={
                          sess.status === "active"
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-slate-600 dark:text-slate-300"
                        }
                      >
                        {sess.status.toUpperCase()}
                      </span>
                    </p>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                      Duration: {formatDuration(sess.duration_seconds)} · Reason: {sess.end_reason || "ongoing"} · Reports: {sess.reports_count}
                    </p>
                  </div>
                  {sess.status === "active" && (
                    <button
                      type="button"
                      disabled={busyId === sess.id}
                      onClick={() => moderateSession(sess.id, "end_session")}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/25"
                    >
                      <ShieldOff className="h-3 w-3" /> End Session
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {subTab === "requests" && (
          <div className="space-y-2 text-xs">
            {(data?.friend_requests || []).map((req) => (
              <div
                key={req.id}
                className="admin-subcard rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-slate-800 dark:text-slate-100"
              >
                <span>
                  <strong>{req.from_alias}</strong> → <strong>{req.to_alias}</strong>
                </span>
                <div className="flex items-center gap-3">
                  <span className="uppercase font-bold text-sky-700 dark:text-sky-300">{req.status}</span>
                  <span className="font-medium text-slate-600 dark:text-slate-300">{formatDateTime(req.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {subTab === "friendships" && (
          <div className="space-y-2 text-xs">
            {(data?.friendships || []).map((fr) => (
              <div
                key={fr.id}
                className="admin-subcard rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-slate-800 dark:text-slate-100"
              >
                <span>
                  <strong>{fr.alias_a}</strong> ↔ <strong>{fr.alias_b}</strong>
                </span>
                <span className="font-medium text-slate-600 dark:text-slate-300">Connected {formatDateTime(fr.created_at)}</span>
              </div>
            ))}
          </div>
        )}

        {subTab === "blocks" && (
          <div className="space-y-2 text-xs">
            {(data?.blocked_users || []).map((blk) => (
              <div
                key={blk.id}
                className="admin-subcard rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-slate-800 dark:text-slate-100"
              >
                <span>
                  <span className="font-mono font-semibold">{blk.blocker_key}</span> blocked{" "}
                  <span className="font-mono font-semibold">{blk.blocked_key}</span> ({blk.reason})
                </span>
                <span className="font-medium text-slate-600 dark:text-slate-300">{formatDateTime(blk.created_at)}</span>
              </div>
            ))}
          </div>
        )}

        {subTab === "reported" && (
          <div className="space-y-2.5 text-xs">
            {(data?.reported_connections || []).map((rc) => (
              <div
                key={rc.report_id}
                className="rounded-2xl border border-rose-500/40 bg-rose-500/12 p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-white">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                    <span>
                      [{rc.category.toUpperCase()}] Risk {rc.risk_score} · {rc.mode.toUpperCase()} · Status: {rc.status}
                    </span>
                  </p>
                  <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 mt-1">
                    Reporter: <span className="font-mono">{rc.reporter_key}</span> · Reported:{" "}
                    <span className="font-mono">{rc.reported_key}</span> · {formatDateTime(rc.created_at)}
                  </p>
                </div>
                {rc.session_id && (
                  <button
                    type="button"
                    disabled={busyId === rc.session_id}
                    onClick={() => moderateSession(rc.session_id!, "suspend_participant", rc.reported_key)}
                    className="rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-[11px] font-bold text-white transition"
                  >
                    Suspend Reported User (24h)
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
