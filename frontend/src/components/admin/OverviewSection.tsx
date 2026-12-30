"use client";

import React from "react";
import {
  Activity,
  Clock,
  CreditCard,
  Eye,
  HeartHandshake,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
} from "lucide-react";
import { KpiCard, TrendAreaChart } from "./AdminCharts";
import { formatDuration, OverviewResponse } from "./types";

export function OverviewSection({
  overview,
  period,
  onChangePeriod,
}: {
  overview: OverviewResponse;
  period: "daily" | "weekly" | "monthly" | "yearly";
  onChangePeriod: (p: "daily" | "weekly" | "monthly" | "yearly") => void;
}) {
  const m = overview.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Platform Command Overview</h2>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
            Live session, user growth, connection, and safety metrics backed by PostgreSQL/SQLite + Redis Channels.
          </p>
        </div>
        <div className="admin-surface inline-flex rounded-xl p-1 gap-0.5">
          {(["daily", "weekly", "monthly", "yearly"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChangePeriod(p)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold capitalize transition ${
                period === p
                  ? "bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-sm"
                  : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <KpiCard
          label="Total Registered Users"
          value={m.registered_users}
          sub={`Active accounts: ${m.total_active_users} · Active anon: ${m.active_anonymous_sessions}`}
          tone="sky"
          icon={<Users className="h-4 w-4" />}
        />
        <KpiCard
          label="Online / Offline Now"
          value={`${m.online_users} / ${m.offline_users}`}
          sub={`Reg online: ${m.online_registered_users} · Offline reg: ${m.offline_users}`}
          tone="emerald"
          icon={<Wifi className="h-4 w-4" />}
        />
        <KpiCard
          label="New Users (D / W / M)"
          value={`${m.new_users_today} / ${m.new_users_week} / ${m.new_users_month}`}
          sub="Today · 7 days · 30 days"
          tone="purple"
          icon={<UserPlus className="h-4 w-4" />}
        />
        <KpiCard
          label="User Connections"
          value={m.total_user_connections}
          sub={`Active now: ${m.active_connections} · Pending reqs: ${m.pending_connection_requests}`}
          tone="sky"
          icon={<HeartHandshake className="h-4 w-4" />}
        />
        <KpiCard
          label="Website Visits & Views"
          value={m.total_website_visits}
          sub={`${m.total_page_views} page views · Avg ${formatDuration(m.avg_website_session_seconds)}`}
          tone="amber"
          icon={<Eye className="h-4 w-4" />}
        />
      </div>

      {/* Secondary Operations & Health Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Total Sessions"
          value={m.total_sessions}
          sub={`${m.total_matches} chat matches (${m.match_success_rate_pct}% rate)`}
          tone="slate"
          icon={<Activity className="h-4 w-4" />}
        />
        <KpiCard
          label="Avg Chat Duration"
          value={formatDuration(m.avg_connection_seconds)}
          sub={`Live V/A/T: ${m.active_video_calls}/${m.active_voice_calls}/${m.active_text_chats}`}
          tone="emerald"
          icon={<Clock className="h-4 w-4" />}
        />
        <KpiCard
          label="Active Friendships"
          value={m.total_friendships}
          sub={`Pending friend requests: ${m.pending_connection_requests}`}
          tone="purple"
          icon={<UserCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Pending Reports & Bans"
          value={`${m.reports_pending} / ${m.banned_users}`}
          sub={`Open contact tickets: ${m.open_support_tickets}`}
          tone="rose"
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <KpiCard
          label="Premium Revenue (INR)"
          value={`₹${(m.revenue_paise / 100).toFixed(0)}`}
          sub={`Active passes: ${m.active_premium_subscriptions} · RTC fails: ${m.connection_failures}`}
          tone="emerald"
          icon={<CreditCard className="h-4 w-4" />}
        />
      </div>

      {/* Interactive Time-Series Charts */}
      <div className="grid gap-5 lg:grid-cols-2">
        <TrendAreaChart
          title={`User Growth & Connections (${period})`}
          subtitle="Real registered user signups vs 1-to-1 connection sessions"
          data={overview.growth_series}
          series={[
            { key: "new_users", label: "New Users", color: "#0ea5e9" },
            { key: "connections", label: "Connections", color: "#8b5cf6" },
          ]}
        />
        <TrendAreaChart
          title={`Website Activity & Visits (${period})`}
          subtitle="Tracked visit sessions vs platform events"
          data={overview.growth_series}
          series={[
            { key: "visits", label: "Website Visits", color: "#10b981" },
            { key: "activities", label: "Platform Events", color: "#f59e0b" },
          ]}
        />
      </div>
    </div>
  );
}
