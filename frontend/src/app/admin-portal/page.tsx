"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CreditCard,
  HeartHandshake,
  LayoutDashboard,
  Menu,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { apiFetch, getWsBase } from "@/services/api";
import { ActivitySection } from "@/components/admin/ActivitySection";
import { ConnectionsSection } from "@/components/admin/ConnectionsSection";
import { LiveMonitorSection } from "@/components/admin/LiveMonitorSection";
import {
  BillingSupportSection,
  ModerationSection,
  SettingsCmsSection,
} from "@/components/admin/OperationsSection";
import { OverviewSection } from "@/components/admin/OverviewSection";
import {
  ActivityEventItem,
  AdminSectionId,
  canAccessAdminSection,
  LiveUsersResponse,
  OverviewResponse,
} from "@/components/admin/types";
import { UsersSection } from "@/components/admin/UsersSection";
import { WebsiteAnalyticsSection } from "@/components/admin/WebsiteAnalyticsSection";

const NAV_ITEMS: Array<{ id: AdminSectionId; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "live", label: "Live Users", icon: <Radio className="h-4 w-4" /> },
  { id: "users", label: "Registered Users", icon: <Users className="h-4 w-4" /> },
  { id: "connections", label: "Connections", icon: <HeartHandshake className="h-4 w-4" /> },
  { id: "activity", label: "Live Activity", icon: <Activity className="h-4 w-4" /> },
  { id: "analytics", label: "Web & RTC Analytics", icon: <BarChart3 className="h-4 w-4" /> },
  { id: "moderation", label: "Moderation & Bans", icon: <ShieldAlert className="h-4 w-4" /> },
  { id: "billing", label: "Billing & Support", icon: <CreditCard className="h-4 w-4" /> },
  { id: "settings", label: "CMS & Audit Logs", icon: <Settings className="h-4 w-4" /> },
];

export default function AdminPortalPage() {
  const [section, setSection] = useState<AdminSectionId>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "yearly">("daily");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [liveData, setLiveData] = useState<LiveUsersResponse | null>(null);
  const [liveActivities, setLiveActivities] = useState<ActivityEventItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);

  const [cases, setCases] = useState<Array<{ id: string; target_key: string; priority: string; status: string; category: string; explanation: string; risk_score: number }>>([]);
  const [bans, setBans] = useState<Array<{ id: string; target_key: string; ban_type: string; reason: string; is_active: boolean; appeal_status: string; appeal_text: string }>>([]);
  const [anonSessions, setAnonSessions] = useState<Array<{ id: string; public_id: string; country_code: string; is_active: boolean }>>([]);
  const [payments, setPayments] = useState<Array<{ id: string; order_id: string; plan_code: string; amount_paise: number; status: string }>>([]);
  const [faqs, setFaqs] = useState<Array<{ id: string; language_code: string; question: string; answer: string }>>([]);
  const [platformSettings, setPlatformSettings] = useState<Array<{ key: string; value_json: Record<string, unknown>; description: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actor_role: string; action: string; target_type: string; created_at: string }>>([]);
  const [supportTickets, setSupportTickets] = useState<Array<{ id: string; ticket_code: string; email: string; category: string; subject: string; message: string; status: string; admin_response: string }>>([]);
  const [referrals, setReferrals] = useState<Array<{ id: string; referrer_email: string; referred_email: string; code_used: string; status: string }>>([]);
  const [adminRooms, setAdminRooms] = useState<Array<{ id: string; slug: string; name: string; language_code: string; is_active: boolean }>>([]);

  const [mfaCode, setMfaCode] = useState("");
  const [mfaSecret, setMfaSecret] = useState("");
  const [err, setErr] = useState("");
  const wsRef = useRef<WebSocket | null>(null);

  const loadLiveUsers = useCallback(async () => {
    try {
      const res = await apiFetch<LiveUsersResponse>("/admin-ops/live-users/");
      setLiveData(res);
    } catch {
      // Finance role does not access live PII roster; safely ignored
    }
  }, []);

  const loadData = useCallback(async () => {
    setErr("");
    try {
      const ov = await apiFetch<OverviewResponse>(`/admin-ops/overview/?period=${period}`);
      setOverview(ov);

      const [lv, cs, bn, an, py, st, au, tk, rf, rm] = await Promise.all([
        apiFetch<LiveUsersResponse>("/admin-ops/live-users/").catch(() => null),
        apiFetch<{ cases: typeof cases }>("/admin-ops/moderation/cases/").catch(() => ({ cases: [] })),
        apiFetch<{ bans: typeof bans }>("/admin-ops/bans/").catch(() => ({ bans: [] })),
        apiFetch<{ sessions: typeof anonSessions }>("/admin-ops/anonymous-sessions/").catch(() => ({ sessions: [] })),
        apiFetch<{ payments: typeof payments }>("/admin-ops/payments/").catch(() => ({ payments: [] })),
        apiFetch<{ faqs: typeof faqs; settings: typeof platformSettings }>("/admin-ops/settings/").catch(() => ({
          faqs: [],
          settings: [],
        })),
        apiFetch<{ audit_logs: typeof auditLogs }>("/admin-ops/audit-logs/").catch(() => ({ audit_logs: [] })),
        apiFetch<{ tickets: typeof supportTickets }>("/admin-ops/support-tickets/").catch(() => ({ tickets: [] })),
        apiFetch<{ referrals: typeof referrals }>("/admin-ops/referrals/").catch(() => ({ referrals: [] })),
        apiFetch<{ rooms: typeof adminRooms }>("/admin-ops/rooms/").catch(() => ({ rooms: [] })),
      ]);
      if (lv) setLiveData(lv);
      setCases(cs.cases || []);
      setBans(bn.bans || []);
      setAnonSessions(an.sessions || []);
      setPayments(py.payments || []);
      setFaqs(st.faqs || []);
      setPlatformSettings(st.settings || []);
      setAuditLogs(au.audit_logs || []);
      setSupportTickets(tk.tickets || []);
      setReferrals(rf.referrals || []);
      setAdminRooms(rm.rooms || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Staff role required to access Admin Portal.");
    }
  }, [period]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Authenticated real-time Admin Operations WebSocket stream (/ws/admin-live/)
  const hasOverview = Boolean(overview);
  useEffect(() => {
    if (!hasOverview) return;
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connectAdminWs = async () => {
      if (!active) return;
      try {
        const tRes = await apiFetch<{ ticket: string }>("/auth/ws-ticket/", { method: "POST" });
        if (!active || !tRes.ticket) return;
        const ws = new WebSocket(`${getWsBase()}/admin-live/?ticket=${encodeURIComponent(tRes.ticket)}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (active) setWsConnected(true);
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.type === "admin.activity" && msg.event) {
              setLiveActivities((prev) => [msg.event as ActivityEventItem, ...prev].slice(0, 60));
            } else if (msg.type === "admin.live_snapshot") {
              setOverview((prev) =>
                prev
                  ? {
                      ...prev,
                      metrics: {
                        ...prev.metrics,
                        online_users: msg.presence?.online_total ?? prev.metrics.online_users,
                        active_text_chats: msg.presence?.text_active ?? prev.metrics.active_text_chats,
                        active_voice_calls: msg.presence?.voice_active ?? prev.metrics.active_voice_calls,
                        active_video_calls: msg.presence?.video_active ?? prev.metrics.active_video_calls,
                        pending_connection_requests:
                          msg.pending_friend_requests ?? prev.metrics.pending_connection_requests,
                      },
                    }
                  : prev
              );
              if (Array.isArray(msg.recent_activities)) {
                setLiveActivities((prev) => (prev.length === 0 ? msg.recent_activities : prev));
              }
              loadLiveUsers();
            }
          } catch {
            // Ignore malformed JSON frames
          }
        };
        ws.onclose = () => {
          if (!active) return;
          setWsConnected(false);
          retryTimer = setTimeout(connectAdminWs, 5000);
        };
      } catch {
        if (active) {
          setWsConnected(false);
          retryTimer = setTimeout(connectAdminWs, 8000);
        }
      }
    };

    connectAdminWs();
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, [hasOverview, loadLiveUsers]);

  const verifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/auth/admin-mfa/verify/", {
      method: "POST",
      body: JSON.stringify({ code: mfaCode }),
    });
    setMfaCode("");
    await loadData();
  };

  const revokeAnon = async (id: string) => {
    await apiFetch(`/admin-ops/anonymous-sessions/${id}/revoke/`, { method: "POST" });
    await loadData();
  };

  if (err) {
    return (
      <div className="admin-workspace py-16 px-4">
        <div className="admin-surface mx-auto max-w-md rounded-3xl p-8 text-center space-y-4">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-600 dark:text-amber-300">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Spokemint Staff Operations Portal</h1>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{err}</p>
          {err.includes("MFA") && (
            <form onSubmit={verifyMfa} className="space-y-3">
              <input
                type="text"
                placeholder="Enter 6-digit TOTP MFA code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="admin-input w-full rounded-xl px-3 py-2 text-sm text-center"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 py-2.5 text-xs font-bold text-white shadow-md shadow-sky-600/20 hover:opacity-95 transition"
              >
                Verify Staff MFA
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => canAccessAdminSection(overview?.role, item.id));

  return (
    <div className="admin-workspace">
      <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6 space-y-5">
        {/* Top Ops Header Bar */}
        <div className="admin-surface relative overflow-hidden rounded-3xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-400" />
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle admin sidebar"
              className="lg:hidden rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 p-2 text-slate-800 dark:text-slate-100"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/25">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Spokemint Admin Command Center
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">RBAC Role:</span>
                <span className="inline-flex items-center rounded-full border border-sky-500/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                  {overview?.role || "..."}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold ${
                wsConnected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${wsConnected ? "bg-emerald-500 dark:bg-emerald-400 animate-pulse" : "bg-amber-500 dark:bg-amber-400"}`} />
              {wsConnected ? "Real-Time WS" : "Sync Ready"}
            </span>
            <span className="admin-subcard rounded-full px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              DB: <span className="text-emerald-600 dark:text-emerald-400">{overview?.metrics.server_health.database || "..."}</span> · Redis:{" "}
              <span className="text-sky-600 dark:text-sky-400">{overview?.metrics.server_health.redis || "..."}</span>
            </span>
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ secret?: string }>("/auth/admin-mfa/setup/", { method: "POST" });
                if (res.secret) setMfaSecret(res.secret);
              }}
              className="admin-subcard inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 transition"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <span>TOTP MFA</span>
            </button>
          </div>
        </div>

        {/* Mobile horizontal quick-tabs for 1-tap navigation */}
        <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                section === item.id
                  ? "bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/25"
                  : "admin-surface text-slate-700 dark:text-slate-200"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {mfaSecret && (
          <div className="rounded-2xl border border-sky-500/45 bg-sky-500/15 px-4 py-3 text-xs font-medium text-sky-900 dark:text-sky-100">
            TOTP Secret (add to authenticator app): <strong className="font-mono select-all">{mfaSecret}</strong>
          </div>
        )}

        {/* Responsive Sidebar + Main Content Workspace */}
        <div className="grid gap-5 lg:grid-cols-[240px_1fr] items-start">
          <aside
            className={`admin-surface rounded-3xl p-3 space-y-1.5 lg:sticky lg:top-20 ${
              mobileNavOpen ? "block" : "hidden lg:block"
            }`}
          >
            {visibleNav.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition text-left ${
                    active
                      ? "bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/25"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-950 dark:hover:text-white"
                  }`}
                >
                  <span className={active ? "text-white" : "text-sky-600 dark:text-sky-400"}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>

          <main className="min-w-0">
          {section === "overview" && overview && (
            <OverviewSection overview={overview} period={period} onChangePeriod={setPeriod} />
          )}
          {section === "live" && (
            <LiveMonitorSection data={liveData} wsConnected={wsConnected} onRefresh={loadLiveUsers} />
          )}
          {section === "users" && (
            <UsersSection anonSessions={anonSessions} onRevokeAnon={revokeAnon} onGlobalRefresh={loadData} />
          )}
          {section === "connections" && <ConnectionsSection />}
          {section === "activity" && <ActivitySection liveIncoming={liveActivities} wsConnected={wsConnected} />}
          {section === "analytics" && <WebsiteAnalyticsSection />}
          {section === "moderation" && <ModerationSection cases={cases} bans={bans} onReload={loadData} />}
          {section === "billing" && (
            <BillingSupportSection
              payments={payments}
              supportTickets={supportTickets}
              referrals={referrals}
              adminRooms={adminRooms}
              onReload={loadData}
            />
          )}
          {section === "settings" && (
            <SettingsCmsSection
              faqs={faqs}
              platformSettings={platformSettings}
              auditLogs={auditLogs}
              onReload={loadData}
            />
          )}
        </main>
      </div>
      </div>
    </div>
  );
}
