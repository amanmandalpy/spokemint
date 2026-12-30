"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, Download, Eye, Globe, MonitorSmartphone, RefreshCw, TrendingUp, Users } from "lucide-react";
import { apiFetch } from "@/services/api";
import { KpiCard, MetricBarList, TrendAreaChart } from "./AdminCharts";
import {
  downloadAdminCsv,
  formatDuration,
  PlatformAnalyticsPayload,
  WebsiteAnalyticsResponse,
} from "./types";

export function WebsiteAnalyticsSection() {
  const [days, setDays] = useState(30);
  const [webStats, setWebStats] = useState<WebsiteAnalyticsResponse | null>(null);
  const [platStats, setPlatStats] = useState<PlatformAnalyticsPayload | null>(null);

  const loadAnalytics = useCallback(async () => {
    const [w, p] = await Promise.all([
      apiFetch<WebsiteAnalyticsResponse>(`/admin-ops/website-analytics/?days=${days}`),
      apiFetch<PlatformAnalyticsPayload>(`/admin-ops/analytics/?days=${days}`).catch(() => null),
    ]);
    setWebStats(w);
    setPlatStats(p);
  }, [days]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const ws = webStats?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Website & Platform Analytics</h2>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
            Visitors, page views, bounce rate, session duration, device/browser/OS stats, geography, traffic sources & RTC diagnostics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="admin-input rounded-xl px-3 py-1.5 text-xs font-semibold"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
            <option value={365}>Last 12 Months</option>
          </select>
          <button
            type="button"
            onClick={loadAnalytics}
            className="admin-subcard inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-sky-500/60"
          >
            <RefreshCw className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => downloadAdminCsv(`/admin-ops/website-analytics/?days=${days}&export=csv`, `spokemint-website-analytics-${days}d.csv`)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            <Download className="h-3.5 w-3.5" /> Web CSV
          </button>
          <button
            type="button"
            onClick={() => downloadAdminCsv(`/admin-ops/analytics/?days=${days}&export=csv`, `spokemint-platform-analytics-${days}d.csv`)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-500/12 px-3.5 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
          >
            <Download className="h-3.5 w-3.5" /> Platform CSV
          </button>
        </div>
      </div>

      {ws && (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard
            label="Daily / Monthly Visitors"
            value={`${ws.daily_visitors} / ${ws.monthly_visitors}`}
            sub="Unique visitors today vs last 30d"
            tone="sky"
            icon={<Users className="h-4 w-4" />}
          />
          <KpiCard
            label="Unique Visitors & Page Views"
            value={`${ws.unique_visitors} / ${ws.total_page_views}`}
            sub={`${ws.total_visits} total visit sessions (${days}d)`}
            tone="emerald"
            icon={<Eye className="h-4 w-4" />}
          />
          <KpiCard
            label="Returning vs New"
            value={`${ws.returning_visitors} / ${ws.new_visitors}`}
            sub="Returning visitor sessions vs new"
            tone="purple"
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <KpiCard
            label="Avg Session Duration"
            value={formatDuration(ws.avg_session_duration_seconds)}
            sub="Website dwell & active interaction"
            tone="amber"
            icon={<Clock className="h-4 w-4" />}
          />
          <KpiCard
            label="Bounce Rate"
            value={`${ws.bounce_rate_pct}%`}
            sub="Single-page visits under 10s"
            tone="rose"
            icon={<MonitorSmartphone className="h-4 w-4" />}
          />
        </div>
      )}

      {webStats && (
        <TrendAreaChart
          title={`Daily Unique Visitors & Page Views (${days}d)`}
          subtitle="Privacy-respecting VisitSession & PageViewEvent telemetry"
          data={webStats.daily_series}
          series={[
            { key: "visitors", label: "Unique Visitors", color: "#0ea5e9" },
            { key: "page_views", label: "Page Views", color: "#10b981" },
          ]}
        />
      )}

      {webStats && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <MetricBarList
            title="Most Visited Pages"
            items={webStats.top_pages.map((p) => ({ label: p.path, count: p.views }))}
            barColor="bg-gradient-to-r from-sky-500 to-cyan-400"
          />
          <MetricBarList
            title="Popular Features & Sections"
            items={webStats.popular_features.map((f) => ({ label: f.feature.replaceAll("_", " "), count: f.uses }))}
            barColor="bg-gradient-to-r from-indigo-500 to-violet-400"
          />
          <MetricBarList
            title="Traffic Sources"
            items={webStats.traffic_sources}
            barColor="bg-gradient-to-r from-emerald-500 to-teal-400"
          />
          <MetricBarList title="Device Breakdown" items={webStats.devices} barColor="bg-gradient-to-r from-amber-500 to-orange-400" />
          <MetricBarList title="Browser Statistics" items={webStats.browsers} barColor="bg-gradient-to-r from-sky-500 to-blue-500" />
          <MetricBarList title="Operating Systems" items={webStats.operating_systems} barColor="bg-gradient-to-r from-indigo-500 to-sky-400" />
        </div>
      )}

      {webStats && (
        <div className="grid gap-4 md:grid-cols-2">
          <MetricBarList
            title="Aggregated Visitor Geography"
            items={webStats.countries}
            barColor="bg-gradient-to-r from-emerald-500 to-cyan-400"
          />
          {platStats && (
            <MetricBarList
              title="Top Registered Languages"
              items={platStats.user_analytics.language_distribution.map((l) => ({
                label: l.language.toUpperCase(),
                count: l.count,
              }))}
              barColor="bg-gradient-to-r from-violet-500 to-indigo-400"
            />
          )}
        </div>
      )}

      {/* Existing Platform RTC, Matchmaking, Business & Safety Deep Diagnostics */}
      {platStats && (
        <div className="admin-surface rounded-3xl p-5 space-y-4">
          <h3 className="text-sm font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <Globe className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Matchmaking, WebRTC Call Quality, Business & Safety Diagnostics ({platStats.window_days}d)</span>
          </h3>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 text-xs text-slate-700 dark:text-slate-200">
            <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
              <p className="font-extrabold text-indigo-700 dark:text-indigo-300">Matchmaking</p>
              <p>Attempts: <strong className="text-slate-900 dark:text-white">{platStats.matchmaking_analytics.total_attempts}</strong></p>
              <p>Successful: <strong className="text-slate-900 dark:text-white">{platStats.matchmaking_analytics.successful_matches}</strong></p>
              <p>Skipped: <strong className="text-slate-900 dark:text-white">{platStats.matchmaking_analytics.skipped_matches}</strong></p>
              <p>Disconnect Rate: <strong className="text-slate-900 dark:text-white">{platStats.matchmaking_analytics.disconnect_rate_pct}%</strong></p>
            </div>
            <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
              <p className="font-extrabold text-emerald-700 dark:text-emerald-300">WebRTC Diagnostics</p>
              <p>Avg RTT: <strong className="text-slate-900 dark:text-white">{platStats.communication_analytics.avg_rtt_ms} ms</strong></p>
              <p>Packet Loss: <strong className="text-slate-900 dark:text-white">{platStats.communication_analytics.avg_packet_loss_pct}%</strong></p>
              <p>Jitter: <strong className="text-slate-900 dark:text-white">{platStats.communication_analytics.avg_jitter_ms} ms</strong></p>
              <p>Quality Samples: <strong className="text-slate-900 dark:text-white">{platStats.communication_analytics.quality_samples_count}</strong></p>
            </div>
            <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
              <p className="font-extrabold text-amber-700 dark:text-amber-300">Business & Revenue</p>
              <p>Free vs Premium: <strong className="text-slate-900 dark:text-white">{platStats.business_analytics.free_users} / {platStats.business_analytics.premium_users}</strong></p>
              <p>Revenue: <strong className="text-slate-900 dark:text-white">₹{(platStats.business_analytics.revenue_paise / 100).toFixed(0)}</strong></p>
              <p>Auto-Renew: <strong className="text-slate-900 dark:text-white">{platStats.business_analytics.auto_renew_enabled}</strong></p>
              <p>Failed Payments: <strong className="text-slate-900 dark:text-white">{platStats.business_analytics.payment_failures}</strong></p>
            </div>
            <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
              <p className="font-extrabold text-rose-700 dark:text-rose-300">Safety & Appeals</p>
              <p>Reports: <strong className="text-slate-900 dark:text-white">{platStats.safety_analytics.total_reports}</strong> (Pending: {platStats.safety_analytics.pending_reports})</p>
              <p>Active Bans: <strong className="text-slate-900 dark:text-white">{platStats.safety_analytics.suspended_or_banned}</strong></p>
              <p>Repeat Offenders: <strong className="text-slate-900 dark:text-white">{platStats.safety_analytics.repeat_offenders_detected}</strong></p>
              <p>Appeals Approved: <strong className="text-slate-900 dark:text-white">{platStats.safety_analytics.appeals_approved}/{platStats.safety_analytics.appeals_submitted}</strong></p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
