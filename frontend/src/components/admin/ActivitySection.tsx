"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Download, Radio, Search } from "lucide-react";
import { apiFetch } from "@/services/api";
import { ActivityEventItem, downloadAdminCsv, formatDateTime } from "./types";

const CATEGORIES = [
  ["all", "All Events"],
  ["auth", "Auth & Registrations"],
  ["profile", "Profile Updates"],
  ["connection", "Connections"],
  ["room", "Topic Rooms"],
  ["moderation", "Reports & Blocks"],
  ["billing", "Billing"],
  ["admin", "Admin Actions"],
] as const;

export function ActivitySection({
  liveIncoming,
  wsConnected,
}: {
  liveIncoming: ActivityEventItem[];
  wsConnected: boolean;
}) {
  const [events, setEvents] = useState<ActivityEventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [category, setCategory] = useState("all");
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [streamPaused, setStreamPaused] = useState(false);
  const limit = 30;

  const buildQuery = useCallback(
    (forCsv = false) => {
      const p = new URLSearchParams();
      if (category !== "all") p.set("category", category);
      if (q.trim()) p.set("q", q.trim());
      if (dateFrom) p.set("date_from", dateFrom);
      if (dateTo) p.set("date_to", dateTo);
      if (forCsv) p.set("export", "csv");
      else {
        p.set("limit", String(limit));
        p.set("offset", String(offset));
      }
      return p.toString();
    },
    [category, q, dateFrom, dateTo, offset]
  );

  const fetchFeed = useCallback(async () => {
    const res = await apiFetch<{
      total: number;
      category_counts: Record<string, number>;
      events: ActivityEventItem[];
    }>(`/admin-ops/activities/?${buildQuery(false)}`);
    setEvents(res.events || []);
    setTotal(res.total || 0);
    setCategoryCounts(res.category_counts || {});
  }, [buildQuery]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // Merge newly streamed WS activity events at the top when unpaused on page 1
  const displayed = React.useMemo(() => {
    if (streamPaused || offset > 0) return events;
    const seen = new Set(events.map((e) => e.id));
    const filteredIncoming = liveIncoming.filter((ev) => {
      if (seen.has(ev.id)) return false;
      if (category !== "all" && ev.category !== category) return false;
      if (q.trim()) {
        const needle = q.trim().toLowerCase();
        return (
          ev.actor_label.toLowerCase().includes(needle) ||
          ev.summary.toLowerCase().includes(needle) ||
          ev.event_type.toLowerCase().includes(needle)
        );
      }
      return true;
    });
    return [...filteredIncoming, ...events].slice(0, limit);
  }, [events, liveIncoming, streamPaused, offset, category, q]);

  const badgeColor = (cat: string) => {
    switch (cat) {
      case "auth":
        return "border border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300";
      case "profile":
        return "border border-indigo-500/35 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300";
      case "connection":
        return "border border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
      case "moderation":
        return "border border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300";
      case "admin":
        return "border border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300";
      default:
        return "border border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200";
    }
  };

  return (
    <div className="space-y-5">
      <div className="admin-surface rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
              <Activity className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <span>Real-Time Activity Monitoring ({total})</span>
            </h2>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
              Registrations, logins, logouts, profile updates, connections, disconnections, verifications, reports, and admin actions.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStreamPaused((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                wsConnected && !streamPaused
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "admin-subcard text-slate-700 dark:text-slate-200"
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${wsConnected && !streamPaused ? "animate-pulse" : ""}`} />
              {streamPaused ? "Paused" : wsConnected ? "Live Stream On" : "Auto Sync"}
            </button>
            <button
              type="button"
              onClick={() => downloadAdminCsv(`/admin-ops/activities/?${buildQuery(true)}`, "spokemint-activity-feed.csv")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setOffset(0);
                setCategory(id);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                category === id
                  ? "bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-sm"
                  : "admin-subcard text-slate-700 dark:text-slate-200 hover:border-sky-500/50"
              }`}
            >
              {label} {id !== "all" && categoryCounts[id] ? `(${categoryCounts[id]})` : ""}
            </button>
          ))}
        </div>

        {/* Search & Date Filters */}
        <div className="grid gap-2.5 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 absolute start-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setOffset(0);
                setQ(e.target.value);
              }}
              placeholder="Filter by user handle, key, or event..."
              className="admin-input w-full rounded-xl ps-8 pe-3 py-2 text-xs"
            />
          </div>
          <input
            type="date"
            aria-label="Activity from date"
            value={dateFrom}
            onChange={(e) => {
              setOffset(0);
              setDateFrom(e.target.value);
            }}
            className="admin-input rounded-xl px-3 py-2 text-xs"
          />
          <input
            type="date"
            aria-label="Activity to date"
            value={dateTo}
            onChange={(e) => {
              setOffset(0);
              setDateTo(e.target.value);
            }}
            className="admin-input rounded-xl px-3 py-2 text-xs"
          />
        </div>

        {/* Event Stream List */}
        <div className="space-y-2">
          {displayed.length === 0 ? (
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 py-8 text-center">
              No matching activity events recorded yet.
            </p>
          ) : (
            displayed.map((ev) => (
              <div
                key={ev.id}
                className="admin-subcard rounded-2xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeColor(ev.category)}`}>
                    {ev.category}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300">{ev.event_type}</span>
                  <strong className="text-slate-900 dark:text-white">{ev.actor_label}</strong>
                  <span className="font-medium text-slate-700 dark:text-slate-200">{ev.summary}</span>
                </div>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                  {formatDateTime(ev.created_at)}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-700/80 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span>Showing {displayed.length} events (total {total})</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - limit))}
              className="admin-subcard rounded-lg px-3 py-1 font-bold text-slate-800 dark:text-slate-100 disabled:opacity-45"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset(offset + limit)}
              className="admin-subcard rounded-lg px-3 py-1 font-bold text-slate-800 dark:text-slate-100 disabled:opacity-45"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
