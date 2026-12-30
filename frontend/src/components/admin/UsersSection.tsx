"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Eye, Search, ShieldBan, ShieldCheck, Trash2, UserCheck, UserMinus, X } from "lucide-react";
import { apiFetch } from "@/services/api";
import {
  AdminUserDetail,
  AdminUserSummary,
  downloadAdminCsv,
  formatDateTime,
} from "./types";

export function UsersSection({
  anonSessions,
  onRevokeAnon,
  onGlobalRefresh,
}: {
  anonSessions: Array<{ id: string; public_id: string; country_code: string; language_code?: string; is_active: boolean; last_seen_at?: string }>;
  onRevokeAnon: (id: string) => Promise<void>;
  onGlobalRefresh: () => Promise<void>;
}) {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionReason, setActionReason] = useState("");
  const [suspendHours, setSuspendHours] = useState(72);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");

  const buildQuery = useCallback(
    (forCsv = false) => {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (statusFilter !== "all") p.set("status", statusFilter);
      if (dateFrom) p.set("date_from", dateFrom);
      if (dateTo) p.set("date_to", dateTo);
      if (forCsv) {
        p.set("export", "csv");
      } else {
        p.set("limit", String(limit));
        p.set("offset", String(offset));
      }
      return p.toString();
    },
    [q, statusFilter, dateFrom, dateTo, offset]
  );

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ total: number; users: AdminUserSummary[] }>(`/admin-ops/users/?${buildQuery(false)}`);
      setUsers(res.users || []);
      setTotal(res.total || 0);
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openUserDetail = async (userId: string) => {
    setDetailLoading(true);
    setActionMsg("");
    setActionErr("");
    setActionReason("");
    setDeleteConfirmText("");
    try {
      const detail = await apiFetch<AdminUserDetail>(`/admin-ops/users/${userId}/`);
      setSelectedDetail(detail);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "Unable to load user profile.");
    } finally {
      setDetailLoading(false);
    }
  };

  const runUserAction = async (userId: string, action: "activate" | "deactivate" | "suspend" | "perm_ban" | "restore") => {
    setActionErr("");
    setActionMsg("");
    if ((action === "suspend" || action === "perm_ban") && actionReason.trim().length < 3) {
      setActionErr("Please enter a reason (min 3 characters) before suspending or banning.");
      return;
    }
    try {
      await apiFetch(`/admin-ops/users/${userId}/action/`, {
        method: "POST",
        body: JSON.stringify({
          action,
          reason: actionReason.trim() || undefined,
          duration_hours: suspendHours,
        }),
      });
      setActionMsg(`Action '${action}' applied.`);
      await Promise.all([fetchUsers(), openUserDetail(userId), onGlobalRefresh()]);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "Action failed.");
    }
  };

  const deleteUserAccount = async (userId: string) => {
    setActionErr("");
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      setActionErr("Type DELETE cleanly to confirm permanent account removal.");
      return;
    }
    try {
      await apiFetch(`/admin-ops/users/${userId}/`, {
        method: "DELETE",
        body: JSON.stringify({
          confirm: true,
          reason: actionReason.trim() || "Deleted via Admin User Management",
        }),
      });
      setSelectedDetail(null);
      await Promise.all([fetchUsers(), onGlobalRefresh()]);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "Deletion failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="admin-surface rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Registered Users Management ({total})</h2>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
              Search, filter by date or account state, inspect activity & connections, suspend/restore, export CSV, or delete.
            </p>
          </div>
          <button
            type="button"
            onClick={() => downloadAdminCsv(`/admin-ops/users/?${buildQuery(true)}`, "spokemint-registered-users.csv")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>

        {/* Search & Filters */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 absolute start-3 top-2.5" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setOffset(0);
                setQ(e.target.value);
              }}
              placeholder="Search name, handle, email, or UUID..."
              className="admin-input w-full rounded-xl ps-8 pe-3 py-2 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setOffset(0);
              setStatusFilter(e.target.value);
            }}
            className="admin-input rounded-xl px-3 py-2 text-xs font-semibold"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Suspended / Inactive</option>
            <option value="banned">Banned</option>
            <option value="verified">Email Verified</option>
            <option value="unverified">Unverified</option>
            <option value="staff">Staff / Admins</option>
          </select>
          <input
            type="date"
            aria-label="Joined from date"
            value={dateFrom}
            onChange={(e) => {
              setOffset(0);
              setDateFrom(e.target.value);
            }}
            className="admin-input rounded-xl px-3 py-2 text-xs"
          />
          <input
            type="date"
            aria-label="Joined to date"
            value={dateTo}
            onChange={(e) => {
              setOffset(0);
              setDateTo(e.target.value);
            }}
            className="admin-input rounded-xl px-3 py-2 text-xs"
          />
        </div>

        {/* Paginated Users Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700/70">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 dark:bg-[#090e1a] text-slate-700 dark:text-slate-200 uppercase text-[11px] tracking-wider">
              <tr className="border-b border-slate-200 dark:border-slate-700/80">
                <th className="py-2.5 px-3 font-bold">User</th>
                <th className="py-2.5 px-3 font-bold">Status & Verification</th>
                <th className="py-2.5 px-3 font-bold">Connections</th>
                <th className="py-2.5 px-3 font-bold">Joined / Last Login</th>
                <th className="py-2.5 px-3 font-bold text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center font-medium text-slate-600 dark:text-slate-300">
                    Loading registered users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center font-medium text-slate-600 dark:text-slate-300">
                    No users match the selected filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-[#162138] transition">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                            u.is_online ? "bg-emerald-500 dark:bg-emerald-400" : "bg-slate-400 dark:bg-slate-500"
                          }`}
                          title={u.is_online ? "Online" : "Offline"}
                        />
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {u.display_name || u.display_handle}{" "}
                            <span className="font-semibold text-slate-600 dark:text-slate-300">({u.country_code})</span>
                          </p>
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                            u.is_banned
                              ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : u.is_active
                                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          }`}
                        >
                          {u.is_banned ? "Banned" : u.is_active ? "Active" : "Suspended"}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                            u.is_verified
                              ? "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                              : "border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {u.is_verified ? "Email Verified" : "Unverified"}
                        </span>
                        {u.is_staff && (
                          <span className="rounded-full border border-indigo-500/35 bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                            Staff
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-200">
                      <span>{u.sessions_count} chats</span> · <span>{u.friends_count} friends</span> ·{" "}
                      <span className={u.reports_received > 0 ? "text-rose-600 dark:text-rose-400 font-bold" : ""}>
                        {u.reports_received} reports
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <p>Joined: {formatDateTime(u.created_at)}</p>
                      <p>Last Login: {formatDateTime(u.last_login)}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openUserDetail(u.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition"
                      >
                        <Eye className="h-3 w-3" /> Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700/80 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span>
            Showing {total === 0 ? 0 : offset + 1}–{Math.min(total, offset + limit)} of {total}
          </span>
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

      {/* Anonymous Sessions Quick Control */}
      <div className="admin-surface rounded-3xl p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
          Recent Anonymous Guest Sessions ({anonSessions.length})
        </h3>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {anonSessions.slice(0, 12).map((s) => (
            <div
              key={s.id}
              className="admin-subcard flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
            >
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {s.public_id} ({s.country_code})
                </p>
                <p className={`text-[11px] font-semibold ${s.is_active ? "text-emerald-700 dark:text-emerald-300" : "text-slate-600 dark:text-slate-300"}`}>
                  {s.is_active ? "Active" : "Revoked"}
                </p>
              </div>
              {s.is_active && (
                <button
                  type="button"
                  onClick={() => onRevokeAnon(s.id)}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* User Inspector Modal */}
      {(detailLoading || selectedDetail) && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="admin-surface w-full max-w-3xl rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            {detailLoading && !selectedDetail ? (
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 py-10 text-center">
                Loading user profile & activity history...
              </p>
            ) : selectedDetail && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
                      <span>{selectedDetail.user.profile.display_name || selectedDetail.user.display_handle}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          selectedDetail.user.is_active
                            ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {selectedDetail.user.is_active ? "ACTIVE" : "SUSPENDED"}
                      </span>
                    </h3>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                      {selectedDetail.user.email} · ID: <span className="font-mono">{selectedDetail.user.id}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDetail(null)}
                    aria-label="Close user inspector"
                    className="admin-subcard rounded-xl p-1.5 text-slate-700 dark:text-slate-200 hover:border-sky-500/60"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {actionErr && (
                  <p className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {actionErr}
                  </p>
                )}
                {actionMsg && (
                  <p className="rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {actionMsg}
                  </p>
                )}

                {/* Profile, Trust, Subscription & Connection Stats */}
                <div className="grid gap-3 md:grid-cols-3 text-xs text-slate-700 dark:text-slate-200">
                  <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
                    <p className="font-extrabold text-sky-700 dark:text-sky-300">Profile & Dates</p>
                    <p>Country / Lang: {selectedDetail.user.profile.country_code} / {selectedDetail.user.profile.language_code.toUpperCase()}</p>
                    <p>Joined: {formatDateTime(selectedDetail.user.created_at)}</p>
                    <p>Last Login: {formatDateTime(selectedDetail.user.last_login)}</p>
                    <p>Bio: {selectedDetail.user.profile.bio || "—"}</p>
                  </div>
                  <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
                    <p className="font-extrabold text-indigo-700 dark:text-indigo-300">Verification & Plan</p>
                    <p>Email Verified: <strong>{selectedDetail.user.is_verified ? "Yes" : "No"}</strong></p>
                    <p>Phone Verified: <strong>{selectedDetail.user.trust.phone_verified ? "Yes" : "No"}</strong></p>
                    <p>Subscription: <strong className="uppercase">{selectedDetail.user.subscription.plan_code}</strong> ({selectedDetail.user.subscription.status})</p>
                    <p>Active Bans: <strong>{selectedDetail.user.active_bans.length}</strong></p>
                  </div>
                  <div className="admin-subcard rounded-2xl p-3.5 space-y-1">
                    <p className="font-extrabold text-emerald-700 dark:text-emerald-300">Connection Statistics</p>
                    <p>1-to-1 Chats: <strong>{selectedDetail.user.connection_stats.total_chats}</strong></p>
                    <p>Friends: <strong>{selectedDetail.user.connection_stats.friends_count}</strong></p>
                    <p>Pending Req: <strong>{selectedDetail.user.connection_stats.pending_requests}</strong></p>
                    <p>Reports Received: <strong className="text-rose-600 dark:text-rose-400">{selectedDetail.user.connection_stats.reports_against}</strong></p>
                  </div>
                </div>

                {/* Moderation & Lifecycle Controls */}
                <div className="admin-subcard rounded-2xl p-4 space-y-3 text-xs">
                  <p className="font-extrabold text-slate-900 dark:text-white">Account Lifecycle & Moderation Actions</p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder="Moderation reason / audit note..."
                      className="admin-input flex-1 min-w-[200px] rounded-xl px-3 py-1.5"
                    />
                    <select
                      value={suspendHours}
                      onChange={(e) => setSuspendHours(Number(e.target.value))}
                      className="admin-input rounded-xl px-2.5 py-1.5 font-semibold"
                    >
                      <option value={24}>24h Suspend</option>
                      <option value={72}>72h Suspend</option>
                      <option value={168}>7d Suspend</option>
                      <option value={720}>30d Suspend</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!selectedDetail.user.is_active ? (
                      <button
                        type="button"
                        onClick={() => runUserAction(selectedDetail.user.id, "restore")}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 font-bold text-white transition"
                      >
                        <UserCheck className="h-3.5 w-3.5" /> Restore Suspended Account
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => runUserAction(selectedDetail.user.id, "deactivate")}
                          className="admin-subcard inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold text-slate-800 dark:text-slate-100 hover:border-slate-500"
                        >
                          <UserMinus className="h-3.5 w-3.5" /> Deactivate
                        </button>
                        <button
                          type="button"
                          onClick={() => runUserAction(selectedDetail.user.id, "suspend")}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/20 text-amber-800 dark:text-amber-300 px-3 py-1.5 font-bold hover:bg-amber-500/30 transition"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> Suspend ({suspendHours}h)
                        </button>
                        <button
                          type="button"
                          onClick={() => runUserAction(selectedDetail.user.id, "perm_ban")}
                          className="inline-flex items-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1.5 font-bold text-white transition"
                        >
                          <ShieldBan className="h-3.5 w-3.5" /> Permanent Ban
                        </button>
                      </>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="Type DELETE to permanently erase account"
                      className="admin-input flex-1 min-w-[210px] rounded-xl px-3 py-1.5 !border-rose-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => deleteUserAccount(selectedDetail.user.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-700 hover:bg-rose-600 px-3.5 py-1.5 font-bold text-white transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete Account
                    </button>
                  </div>
                </div>

                {/* Individual User Activity History */}
                <div className="space-y-2 text-xs">
                  <h4 className="font-extrabold text-slate-900 dark:text-white">
                    Individual Activity History ({selectedDetail.activity_history.length})
                  </h4>
                  <div className="max-h-52 overflow-y-auto space-y-1.5">
                    {selectedDetail.activity_history.length === 0 ? (
                      <p className="font-medium text-slate-600 dark:text-slate-300">No recorded activity events yet for this user.</p>
                    ) : (
                      selectedDetail.activity_history.map((ev) => (
                        <div
                          key={ev.id}
                          className="admin-subcard flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-slate-800 dark:text-slate-100"
                        >
                          <span>
                            <strong className="text-sky-700 dark:text-sky-300">[{ev.event_type}]</strong> {ev.summary}
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {formatDateTime(ev.created_at)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
