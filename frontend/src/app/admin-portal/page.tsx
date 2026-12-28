"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Download, ShieldAlert, ShieldCheck } from "lucide-react";
import { apiFetch, getApiBase, loadCredentials } from "@/services/api";

interface OverviewResponse {
  role: string;
  metrics: {
    registered_users: number;
    active_anonymous_sessions: number;
    online_users: number;
    active_video_calls: number;
    active_voice_calls: number;
    active_text_chats: number;
    total_matches: number;
    match_success_rate_pct: number;
    connection_failures: number;
    avg_connection_seconds: number;
    reports_pending: number;
    banned_users: number;
    active_premium_subscriptions: number;
    revenue_paise: number;
    open_support_tickets: number;
    server_health: { database: string; redis: string };
  };
}

interface AnalyticsPayload {
  window_days: number;
  country_filter: string;
  user_analytics: {
    total_registered_users: number;
    active_anonymous_sessions: number;
    online_now: number;
    new_registrations: number;
    returning_users: number;
    country_distribution: Array<{ country: string; count: number }>;
    language_distribution: Array<{ language: string; count: number }>;
  };
  matchmaking_analytics: {
    total_attempts: number;
    successful_matches: number;
    failed_or_cancelled: number;
    skipped_matches: number;
    disconnect_rate_pct: number;
    average_duration_seconds: number;
  };
  communication_analytics: {
    active_text_chats: number;
    active_voice_calls: number;
    active_video_calls: number;
    network_reconnect_failures: number;
    quality_samples_count: number;
    avg_rtt_ms: number;
    avg_packet_loss_pct: number;
    avg_jitter_ms: number;
    avg_bitrate_kbps: number;
    quality_breakdown: Record<string, number>;
  };
  business_analytics: {
    free_users: number;
    premium_users: number;
    active_subscriptions: number;
    auto_renew_enabled: number;
    payment_failures: number;
    revenue_paise: number;
    refunds_or_requests: number;
  };
  safety_analytics: {
    total_reports: number;
    pending_reports: number;
    resolved_reports: number;
    suspended_or_banned: number;
    repeat_offenders_detected: number;
    appeals_submitted: number;
    appeals_approved: number;
  };
}

export default function AdminPortalPage() {
  const [tab, setTab] = useState<"cases" | "analytics" | "support" | "bans" | "users" | "payments" | "cms" | "audit">("cases");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [supportTickets, setSupportTickets] = useState<Array<{ id: string; ticket_code: string; email: string; category: string; subject: string; message: string; status: string; admin_response: string }>>([]);
  const [referrals, setReferrals] = useState<Array<{ id: string; referrer_email: string; referred_email: string; code_used: string; status: string }>>([]);
  const [adminRooms, setAdminRooms] = useState<Array<{ id: string; slug: string; name: string; language_code: string; is_active: boolean }>>([]);
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});
  const [cases, setCases] = useState<Array<{ id: string; target_key: string; priority: string; status: string; category: string; explanation: string; risk_score: number }>>([]);
  const [bans, setBans] = useState<Array<{ id: string; target_key: string; ban_type: string; reason: string; is_active: boolean; appeal_status: string; appeal_text: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; email: string; display_handle: string; is_active: boolean; is_verified: boolean }>>([]);
  const [anonSessions, setAnonSessions] = useState<Array<{ id: string; public_id: string; country_code: string; is_active: boolean }>>([]);
  const [payments, setPayments] = useState<Array<{ id: string; order_id: string; plan_code: string; amount_paise: number; status: string }>>([]);
  const [faqs, setFaqs] = useState<Array<{ id: string; language_code: string; question: string; answer: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actor_role: string; action: string; target_type: string; created_at: string }>>([]);
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaSecret, setMfaSecret] = useState("");
  const [err, setErr] = useState("");

  const loadData = useCallback(async () => {
    setErr("");
    try {
      const [ov, cs, bn, us, an, py, st, au, ana, tk, rf, rm] = await Promise.all([
        apiFetch<OverviewResponse>("/admin-ops/overview/"),
        apiFetch<{ cases: typeof cases }>("/admin-ops/moderation/cases/").catch(() => ({ cases: [] })),
        apiFetch<{ bans: typeof bans }>("/admin-ops/bans/").catch(() => ({ bans: [] })),
        apiFetch<{ users: typeof users }>("/admin-ops/users/").catch(() => ({ users: [] })),
        apiFetch<{ sessions: typeof anonSessions }>("/admin-ops/anonymous-sessions/").catch(() => ({ sessions: [] })),
        apiFetch<{ payments: typeof payments }>("/admin-ops/payments/").catch(() => ({ payments: [] })),
        apiFetch<{ faqs: typeof faqs }>("/admin-ops/settings/").catch(() => ({ faqs: [] })),
        apiFetch<{ audit_logs: typeof auditLogs }>("/admin-ops/audit-logs/").catch(() => ({ audit_logs: [] })),
        apiFetch<AnalyticsPayload>(`/admin-ops/analytics/?days=${analyticsDays}`).catch(() => null),
        apiFetch<{ tickets: typeof supportTickets }>("/admin-ops/support-tickets/").catch(() => ({ tickets: [] })),
        apiFetch<{ referrals: typeof referrals }>("/admin-ops/referrals/").catch(() => ({ referrals: [] })),
        apiFetch<{ rooms: typeof adminRooms }>("/admin-ops/rooms/").catch(() => ({ rooms: [] })),
      ]);
      setOverview(ov);
      setCases(cs.cases || []);
      setBans(bn.bans || []);
      setUsers(us.users || []);
      setAnonSessions(an.sessions || []);
      setPayments(py.payments || []);
      setFaqs(st.faqs || []);
      setAuditLogs(au.audit_logs || []);
      setAnalytics(ana);
      setSupportTickets(tk.tickets || []);
      setReferrals(rf.referrals || []);
      setAdminRooms(rm.rooms || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Staff role required to access Admin Portal.");
    }
  }, [analyticsDays]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resolveCase = async (id: string, action: "dismiss" | "temp_ban" | "perm_ban") => {
    await apiFetch(`/admin-ops/moderation/cases/${id}/resolve/`, {
      method: "POST",
      body: JSON.stringify({ action, duration_hours: 24, notes: `Actioned via Ops Portal (${action})` }),
    });
    await loadData();
  };

  const reviewAppeal = async (banId: string, decision: "approve" | "reject") => {
    await apiFetch(`/admin-ops/bans/${banId}/appeal-review/`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    });
    await loadData();
  };

  const toggleUser = async (userId: string) => {
    await apiFetch(`/admin-ops/users/${userId}/toggle-active/`, { method: "POST" });
    await loadData();
  };

  const revokeAnon = async (id: string) => {
    await apiFetch(`/admin-ops/anonymous-sessions/${id}/revoke/`, { method: "POST" });
    await loadData();
  };

  const createFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/admin-ops/faqs/", {
      method: "POST",
      body: JSON.stringify({ question: faqQuestion, answer: faqAnswer, language_code: "en" }),
    });
    setFaqQuestion("");
    setFaqAnswer("");
    await loadData();
  };

  const verifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/auth/admin-mfa/verify/", {
      method: "POST",
      body: JSON.stringify({ code: mfaCode }),
    });
    setMfaCode("");
    await loadData();
  };

  if (err) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="text-xl font-bold">Spokemint Staff Operations Portal</h1>
        <p className="text-sm text-slate-400">{err}</p>
        {err.includes("MFA") && (
          <form onSubmit={verifyMfa} className="space-y-3">
            <input
              type="text"
              placeholder="Enter 6-digit TOTP MFA code"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-center"
            />
            <button type="submit" className="w-full rounded-xl bg-sky-500 py-2 text-xs font-bold text-white">
              Verify Staff MFA
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2">
            <Activity className="h-6 w-6 text-sky-400" />
            <span>Spokemint Trust & Operations Console</span>
          </h1>
          <p className="text-xs text-slate-400">Active Role: {overview?.role}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const res = await apiFetch<{ secret?: string }>("/auth/admin-mfa/setup/", { method: "POST" });
              if (res.secret) setMfaSecret(res.secret);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
            <span>Setup TOTP MFA</span>
          </button>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
            DB: {overview?.metrics.server_health.database} · Redis: {overview?.metrics.server_health.redis}
          </span>
        </div>
      </div>

      {mfaSecret && (
        <div className="rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4 text-xs">
          TOTP Secret (add to authenticator app): <strong className="font-mono">{mfaSecret}</strong>
        </div>
      )}

      {overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["Online Users", overview.metrics.online_users],
            ["Registered Users", overview.metrics.registered_users],
            ["Active Anon", overview.metrics.active_anonymous_sessions],
            ["Total Matches", overview.metrics.total_matches],
            ["RTC Failures", overview.metrics.connection_failures],
            ["Pending Reports", overview.metrics.reports_pending],
            ["Active Bans", overview.metrics.banned_users],
            ["Active Premium", overview.metrics.active_premium_subscriptions],
            ["Revenue (INR)", `₹${(overview.metrics.revenue_paise / 100).toFixed(0)}`],
            ["Support Tickets", overview.metrics.open_support_tickets],
          ].map(([label, val]) => (
            <div key={String(label)} className="glass-panel rounded-2xl p-4">
              <p className="text-xs text-slate-400">{label}</p>
              <p className="text-2xl font-extrabold mt-1">{val}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["cases", "Moderation Queue"],
            ["analytics", "Smart Analytics"],
            ["support", "Support & Referrals"],
            ["bans", "Bans & Appeals"],
            ["users", "Users & Sessions"],
            ["payments", "Payments"],
            ["cms", "FAQ & CMS"],
            ["audit", "Audit Logs"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === id ? "bg-sky-500 text-white" : "glass-panel"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "analytics" && analytics && (
        <div className="glass-panel rounded-3xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">5-Pillar Platform & RTC Diagnostics ({analytics.window_days}d)</h2>
            <div className="flex items-center gap-2">
              <select
                value={analyticsDays}
                onChange={(e) => setAnalyticsDays(Number(e.target.value))}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs"
              >
                <option value={7}>Last 7 Days</option>
                <option value={30}>Last 30 Days</option>
                <option value={90}>Last 90 Days</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  const creds = loadCredentials();
                  const res = await fetch(`${getApiBase()}/admin-ops/analytics/?days=${analyticsDays}&export=csv`, {
                    headers: creds.jwtAccess ? { Authorization: `Bearer ${creds.jwtAccess}` } : {},
                  });
                  if (!res.ok) {
                    setErr(`Analytics export failed (HTTP ${res.status}).`);
                    return;
                  }
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `spokemint-analytics-${analyticsDays}d.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-bold text-white"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 text-xs">
            <div className="rounded-2xl border border-slate-800 p-4 space-y-1.5">
              <h3 className="font-bold text-sky-400">User Analytics</h3>
              <p>Total Registered: <strong>{analytics.user_analytics.total_registered_users}</strong></p>
              <p>New Registrations ({analyticsDays}d): <strong>{analytics.user_analytics.new_registrations}</strong></p>
              <p>Returning Users: <strong>{analytics.user_analytics.returning_users}</strong></p>
              <p>Active Anon: <strong>{analytics.user_analytics.active_anonymous_sessions}</strong></p>
            </div>
            <div className="rounded-2xl border border-slate-800 p-4 space-y-1.5">
              <h3 className="font-bold text-purple-400">Matchmaking Analytics</h3>
              <p>Attempts: <strong>{analytics.matchmaking_analytics.total_attempts}</strong></p>
              <p>Successful Matches: <strong>{analytics.matchmaking_analytics.successful_matches}</strong></p>
              <p>Skipped: <strong>{analytics.matchmaking_analytics.skipped_matches}</strong> · Disconnect Rate: <strong>{analytics.matchmaking_analytics.disconnect_rate_pct}%</strong></p>
              <p>Avg Duration: <strong>{analytics.matchmaking_analytics.average_duration_seconds}s</strong></p>
            </div>
            <div className="rounded-2xl border border-slate-800 p-4 space-y-1.5">
              <h3 className="font-bold text-emerald-400">WebRTC & Communication Quality</h3>
              <p>Active Calls (V/A/T): <strong>{analytics.communication_analytics.active_video_calls}/{analytics.communication_analytics.active_voice_calls}/{analytics.communication_analytics.active_text_chats}</strong></p>
              <p>Avg RTT Latency: <strong>{analytics.communication_analytics.avg_rtt_ms} ms</strong></p>
              <p>Avg Packet Loss: <strong>{analytics.communication_analytics.avg_packet_loss_pct}%</strong> · Jitter: <strong>{analytics.communication_analytics.avg_jitter_ms} ms</strong></p>
              <p>Samples Collected: <strong>{analytics.communication_analytics.quality_samples_count}</strong></p>
            </div>
            <div className="rounded-2xl border border-slate-800 p-4 space-y-1.5">
              <h3 className="font-bold text-amber-400">Business & Revenue</h3>
              <p>Free Users: <strong>{analytics.business_analytics.free_users}</strong> · Premium: <strong>{analytics.business_analytics.premium_users}</strong></p>
              <p>Revenue: <strong>₹{(analytics.business_analytics.revenue_paise / 100).toFixed(0)}</strong></p>
              <p>Renewals Active: <strong>{analytics.business_analytics.auto_renew_enabled}</strong> · Refunds: <strong>{analytics.business_analytics.refunds_or_requests}</strong></p>
            </div>
            <div className="rounded-2xl border border-slate-800 p-4 space-y-1.5 md:col-span-2">
              <h3 className="font-bold text-rose-400">Safety & Repeat-Offender Signals</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                <p>Reports: <strong>{analytics.safety_analytics.total_reports}</strong></p>
                <p>Pending: <strong>{analytics.safety_analytics.pending_reports}</strong></p>
                <p>Resolved: <strong>{analytics.safety_analytics.resolved_reports}</strong></p>
                <p>Active Bans: <strong>{analytics.safety_analytics.suspended_or_banned}</strong></p>
                <p>Repeat Offenders: <strong>{analytics.safety_analytics.repeat_offenders_detected}</strong></p>
                <p>Appeals Approved: <strong>{analytics.safety_analytics.appeals_approved}/{analytics.safety_analytics.appeals_submitted}</strong></p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-2xl border border-slate-800 p-4 space-y-2">
              <h4 className="font-bold">Top Countries</h4>
              {analytics.user_analytics.country_distribution.map((row) => (
                <div key={row.country} className="space-y-1">
                  <div className="flex justify-between"><span>{row.country}</span><span>{row.count}</span></div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-sky-500" style={{ width: `${Math.min(100, row.count * 12)}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="rounded-2xl border border-slate-800 p-4 space-y-2">
              <h4 className="font-bold">Top Languages</h4>
              {analytics.user_analytics.language_distribution.map((row) => (
                <div key={row.language} className="space-y-1">
                  <div className="flex justify-between"><span>{row.language.toUpperCase()}</span><span>{row.count}</span></div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-purple-500" style={{ width: `${Math.min(100, row.count * 12)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "support" && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h2 className="text-lg font-bold">Support Tickets ({supportTickets.length})</h2>
            {supportTickets.map((tk) => (
              <div key={tk.id} className="rounded-2xl border border-slate-800 p-3.5 text-xs space-y-2">
                <div className="flex justify-between font-bold">
                  <span>{tk.ticket_code} · {tk.subject}</span>
                  <span className="text-sky-400 uppercase">{tk.status}</span>
                </div>
                <p className="text-slate-400">{tk.message}</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Admin response..."
                    value={ticketReply[tk.id] ?? tk.admin_response ?? ""}
                    onChange={(e) => setTicketReply((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/support-tickets/${tk.id}/reply/`, {
                        method: "POST",
                        body: JSON.stringify({ admin_response: ticketReply[tk.id] || "Resolved by support.", status: "resolved" }),
                      });
                      await loadData();
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-bold">Referrals Audit ({referrals.length}) & Topic Rooms ({adminRooms.length})</h2>
            <div className="space-y-2">
              {referrals.map((rf) => (
                <div key={rf.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 text-xs flex items-center justify-between">
                  <div>
                    <p className="font-bold">{rf.code_used} · {rf.status}</p>
                    <p className="text-slate-500 dark:text-slate-400">{rf.referrer_email} → {rf.referred_email}</p>
                  </div>
                  {rf.status !== "flagged_fraud" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/admin-ops/referrals/${rf.id}/flag/`, {
                          method: "POST",
                          body: JSON.stringify({ reason: "Flagged in Ops Console" }),
                        });
                        await loadData();
                      }}
                      className="text-rose-500 dark:text-rose-400 hover:underline font-semibold"
                    >
                      Flag Fraud
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-bold uppercase text-sky-500 dark:text-sky-400">Community Topic Rooms</h3>
              {adminRooms.map((rm) => (
                <div key={rm.id} className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs flex items-center justify-between">
                  <span>{rm.name} ({rm.language_code.toUpperCase()}) · {rm.is_active ? "Active" : "Paused"}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/rooms/${rm.id}/toggle/`, { method: "POST" });
                      await loadData();
                    }}
                    className="text-sky-500 dark:text-sky-400 hover:underline font-semibold"
                  >
                    {rm.is_active ? "Pause" : "Activate"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "cases" && (
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold">Human Moderation Queue ({cases.length})</h2>
          {cases.length === 0 ? (
            <p className="text-xs text-slate-400">No moderation cases in queue.</p>
          ) : (
            cases.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 p-4">
                <div>
                  <p className="text-sm font-bold">[{c.priority.toUpperCase()}] {c.category} · Risk {c.risk_score}</p>
                  <p className="text-xs text-slate-400">{c.explanation || "No explanation attached"}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Status: {c.status}</p>
                </div>
                {c.status === "open" && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => resolveCase(c.id, "dismiss")} className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold">Dismiss</button>
                    <button type="button" onClick={() => resolveCase(c.id, "temp_ban")} className="rounded-xl bg-amber-500/20 text-amber-300 px-3 py-1.5 text-xs font-semibold">24h Temp Ban</button>
                    <button type="button" onClick={() => resolveCase(c.id, "perm_ban")} className="rounded-xl bg-rose-600 text-white px-3 py-1.5 text-xs font-semibold">Perm Ban</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === "bans" && (
        <div className="glass-panel rounded-3xl p-6 space-y-3">
          <h2 className="text-lg font-bold">Bans & Appeals ({bans.length})</h2>
          {bans.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 p-4 text-xs">
              <div>
                <p className="font-bold">{b.ban_type.toUpperCase()} · Active: {String(b.is_active)} · Appeal: {b.appeal_status}</p>
                <p className="text-slate-400">{b.reason}</p>
                {b.appeal_text && <p className="text-sky-300 mt-1">Appeal: {b.appeal_text}</p>}
              </div>
              {b.appeal_status === "pending" && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => reviewAppeal(b.id, "approve")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white font-semibold">Approve & Lift</button>
                  <button type="button" onClick={() => reviewAppeal(b.id, "reject")} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white font-semibold">Reject</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "users" && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h2 className="text-base font-bold">Registered Users ({users.length})</h2>
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between rounded-xl border border-slate-800 px-3 py-2 text-xs">
                <span>{u.email} ({u.is_active ? "active" : "disabled"})</span>
                <button type="button" onClick={() => toggleUser(u.id)} className="text-sky-400 hover:underline">Toggle</button>
              </div>
            ))}
          </div>
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h2 className="text-base font-bold">Anonymous Sessions ({anonSessions.length})</h2>
            {anonSessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-800 px-3 py-2 text-xs">
                <span>{s.public_id} ({s.country_code}) · {s.is_active ? "active" : "revoked"}</span>
                {s.is_active && (
                  <button type="button" onClick={() => revokeAnon(s.id)} className="text-rose-400 hover:underline">Revoke</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "payments" && (
        <div className="glass-panel rounded-3xl p-6 space-y-3">
          <h2 className="text-lg font-bold">Payments ({payments.length})</h2>
          {payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-800 px-4 py-2.5 text-xs">
              <span>{p.order_id} · {p.plan_code.toUpperCase()}</span>
              <span>₹{(p.amount_paise / 100).toFixed(0)} · {p.status}</span>
            </div>
          ))}
        </div>
      )}

      {tab === "cms" && (
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold">FAQ Management ({faqs.length})</h2>
          <form onSubmit={createFaq} className="grid gap-3 sm:grid-cols-3">
            <input required placeholder="Question" value={faqQuestion} onChange={(e) => setFaqQuestion(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
            <input required placeholder="Answer" value={faqAnswer} onChange={(e) => setFaqAnswer(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white">Add FAQ</button>
          </form>
          {faqs.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-xl border border-slate-800 px-3 py-2 text-xs">
              <span>[{f.language_code}] {f.question}</span>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/admin-ops/faqs/${f.id}/`, { method: "DELETE" });
                  await loadData();
                }}
                className="text-rose-400"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === "audit" && (
        <div className="glass-panel rounded-3xl p-6 space-y-2">
          <h2 className="text-lg font-bold">Audit Logs ({auditLogs.length})</h2>
          {auditLogs.map((l) => (
            <div key={l.id} className="flex justify-between rounded-xl border border-slate-800 px-3 py-2 text-xs">
              <span>[{l.actor_role}] {l.action} → {l.target_type}</span>
              <span className="text-slate-500">{new Date(l.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
