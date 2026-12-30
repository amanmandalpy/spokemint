"use client";

import React, { useState } from "react";
import { apiFetch } from "@/services/api";
import { formatDateTime } from "./types";

export function ModerationSection({
  cases,
  bans,
  onReload,
}: {
  cases: Array<{ id: string; target_key: string; priority: string; status: string; category: string; explanation: string; risk_score: number; created_at?: string }>;
  bans: Array<{ id: string; target_key: string; ban_type: string; reason: string; is_active: boolean; appeal_status: string; appeal_text: string }>;
  onReload: () => Promise<void>;
}) {
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});

  const resolveCase = async (id: string, action: "dismiss" | "temp_ban" | "perm_ban") => {
    await apiFetch(`/admin-ops/moderation/cases/${id}/resolve/`, {
      method: "POST",
      body: JSON.stringify({
        action,
        duration_hours: 24,
        notes: notesMap[id] || `Actioned via Ops Console (${action})`,
      }),
    });
    await onReload();
  };

  const reviewAppeal = async (banId: string, decision: "approve" | "reject") => {
    await apiFetch(`/admin-ops/bans/${banId}/appeal-review/`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    });
    await onReload();
  };

  return (
    <div className="space-y-6">
      <div className="admin-surface rounded-3xl p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Human Moderation Queue ({cases.length})</h2>
        {cases.length === 0 ? (
          <div className="admin-subcard rounded-2xl px-4 py-6 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              No moderation cases in queue. All clear.
            </p>
          </div>
        ) : (
          cases.map((c) => (
            <div key={c.id} className="admin-subcard rounded-2xl p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  [{c.priority.toUpperCase()}] {c.category} · Risk {c.risk_score}
                </p>
                <span className="rounded-full border border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                  {c.status}
                </span>
              </div>
              <p className="font-medium text-slate-700 dark:text-slate-200">{c.explanation || "No explanation attached"}</p>
              <p className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">Target: {c.target_key}</p>
              {c.status === "open" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Reviewer notes..."
                    value={notesMap[c.id] || ""}
                    onChange={(e) => setNotesMap((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    className="admin-input flex-1 min-w-[180px] rounded-xl px-3 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => resolveCase(c.id, "dismiss")}
                    className="admin-subcard rounded-xl px-3 py-1.5 font-bold text-slate-800 dark:text-slate-100 hover:border-sky-500/60"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveCase(c.id, "temp_ban")}
                    className="rounded-xl border border-amber-500/40 bg-amber-500/20 text-amber-800 dark:text-amber-300 px-3 py-1.5 font-bold hover:bg-amber-500/30 transition"
                  >
                    24h Temp Ban
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveCase(c.id, "perm_ban")}
                    className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 font-bold transition"
                  >
                    Perm Ban
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="admin-surface rounded-3xl p-6 space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Bans & Appeals ({bans.length})</h2>
        {bans.length === 0 ? (
          <div className="admin-subcard rounded-2xl px-4 py-6 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No ban records found.</p>
          </div>
        ) : (
          bans.map((b) => (
            <div
              key={b.id}
              className="admin-subcard flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
            >
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {b.ban_type.toUpperCase()} · Active: {String(b.is_active)} · Appeal: {b.appeal_status}
                </p>
                <p className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">{b.reason}</p>
                {b.appeal_text && (
                  <p className="text-sky-700 dark:text-sky-300 font-medium mt-1">Appeal: {b.appeal_text}</p>
                )}
              </div>
              {b.appeal_status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => reviewAppeal(b.id, "approve")}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-white font-bold transition"
                  >
                    Approve & Lift
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewAppeal(b.id, "reject")}
                    className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-white font-bold transition"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function BillingSupportSection({
  payments,
  supportTickets,
  referrals,
  adminRooms,
  onReload,
}: {
  payments: Array<{ id: string; order_id: string; plan_code: string; amount_paise: number; status: string }>;
  supportTickets: Array<{ id: string; ticket_code: string; email: string; category: string; subject: string; message: string; status: string; admin_response: string }>;
  referrals: Array<{ id: string; referrer_email: string; referred_email: string; code_used: string; status: string }>;
  adminRooms: Array<{ id: string; slug: string; name: string; language_code: string; is_active: boolean }>;
  onReload: () => Promise<void>;
}) {
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});
  const [roomTargetAlias, setRoomTargetAlias] = useState<Record<string, string>>({});

  return (
    <div className="space-y-6">
      {/* Payments & Refund Approvals */}
      <div className="admin-surface rounded-3xl p-6 space-y-3">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Payments & Refunds ({payments.length})</h2>
        {payments.length === 0 ? (
          <div className="admin-subcard rounded-2xl px-4 py-5 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No Razorpay payment orders recorded yet.</p>
          </div>
        ) : (
          payments.map((p) => (
            <div
              key={p.id}
              className="admin-subcard flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-xs text-slate-800 dark:text-slate-100"
            >
              <span>
                <strong>{p.order_id}</strong> · {p.plan_code.toUpperCase()} · ₹{(p.amount_paise / 100).toFixed(0)} ·{" "}
                <span className="uppercase font-bold text-sky-700 dark:text-sky-300">{p.status}</span>
              </span>
              {p.status === "refund_requested" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/payments/${p.id}/refund-review/`, {
                        method: "POST",
                        body: JSON.stringify({ decision: "approve" }),
                      });
                      await onReload();
                    }}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 font-bold text-white"
                  >
                    Approve Refund
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/payments/${p.id}/refund-review/`, {
                        method: "POST",
                        body: JSON.stringify({ decision: "reject" }),
                      });
                      await onReload();
                    }}
                    className="rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 py-1 font-bold text-rose-700 dark:text-rose-300"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Support, Referrals & Topic Room Moderation */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="admin-surface rounded-3xl p-6 space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Support Tickets ({supportTickets.length})</h2>
          {supportTickets.length === 0 ? (
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No support tickets submitted.</p>
          ) : (
            supportTickets.map((tk) => (
              <div key={tk.id} className="admin-subcard rounded-2xl p-3.5 text-xs space-y-2">
                <div className="flex justify-between gap-2 font-bold">
                  <span className="text-slate-900 dark:text-white">{tk.ticket_code} · {tk.subject}</span>
                  <span className="text-sky-700 dark:text-sky-300 uppercase shrink-0">{tk.status}</span>
                </div>
                <p className="font-medium text-slate-700 dark:text-slate-200">{tk.message}</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Admin response..."
                    value={ticketReply[tk.id] ?? tk.admin_response ?? ""}
                    onChange={(e) => setTicketReply((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                    className="admin-input flex-1 rounded-lg px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/support-tickets/${tk.id}/reply/`, {
                        method: "POST",
                        body: JSON.stringify({ admin_response: ticketReply[tk.id] || "Resolved by support.", status: "resolved" }),
                      });
                      await onReload();
                    }}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 font-bold text-white transition"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="admin-surface rounded-3xl p-6 space-y-4">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Referrals Audit ({referrals.length}) & Topic Rooms ({adminRooms.length})
          </h2>
          <div className="space-y-2">
            {referrals.map((rf) => (
              <div
                key={rf.id}
                className="admin-subcard rounded-2xl p-3 text-xs flex items-center justify-between"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{rf.code_used} · {rf.status}</p>
                  <p className="font-medium text-slate-600 dark:text-slate-300">{rf.referrer_email} → {rf.referred_email}</p>
                </div>
                {rf.status !== "flagged_fraud" && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/referrals/${rf.id}/flag/`, {
                        method: "POST",
                        body: JSON.stringify({ reason: "Flagged in Ops Console" }),
                      });
                      await onReload();
                    }}
                    className="text-rose-600 dark:text-rose-300 hover:underline font-bold"
                  >
                    Flag Fraud
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-700/80 space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              Community Topic Rooms
            </h3>
            {adminRooms.map((rm) => (
              <div key={rm.id} className="admin-subcard rounded-xl p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {rm.name} ({rm.language_code.toUpperCase()}) ·{" "}
                    <span className={rm.is_active ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}>
                      {rm.is_active ? "Active" : "Paused"}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/admin-ops/rooms/${rm.id}/toggle/`, { method: "POST" });
                      await onReload();
                    }}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition"
                  >
                    {rm.is_active ? "Pause" : "Activate"}
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Member alias or actor key..."
                    value={roomTargetAlias[rm.id] || ""}
                    onChange={(e) => setRoomTargetAlias((prev) => ({ ...prev, [rm.id]: e.target.value }))}
                    className="admin-input flex-1 rounded-lg px-2.5 py-1"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const val = (roomTargetAlias[rm.id] || "").trim();
                      if (!val) return;
                      await apiFetch(`/admin-ops/rooms/${rm.id}/moderate/`, {
                        method: "POST",
                        body: JSON.stringify(val.includes(":") ? { actor_key: val, mute_minutes: 30 } : { public_alias: val, mute_minutes: 30 }),
                      });
                      setRoomTargetAlias((prev) => ({ ...prev, [rm.id]: "" }));
                      await onReload();
                    }}
                    className="rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-500/25 transition"
                  >
                    Mute 30m
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsCmsSection({
  faqs,
  platformSettings,
  auditLogs,
  onReload,
}: {
  faqs: Array<{ id: string; language_code: string; question: string; answer: string }>;
  platformSettings: Array<{ key: string; value_json: Record<string, unknown>; description: string }>;
  auditLogs: Array<{ id: string; actor_role: string; action: string; target_type: string; created_at: string }>;
  onReload: () => Promise<void>;
}) {
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [faqLang, setFaqLang] = useState("en");
  const [noticeDraft, setNoticeDraft] = useState(() => {
    const existing = platformSettings.find((s) => s.key === "system_notice")?.value_json?.text;
    return typeof existing === "string" ? existing : "";
  });
  const [saveMsg, setSaveMsg] = useState("");

  const createFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/admin-ops/faqs/", {
      method: "POST",
      body: JSON.stringify({ question: faqQuestion, answer: faqAnswer, language_code: faqLang }),
    });
    setFaqQuestion("");
    setFaqAnswer("");
    await onReload();
  };

  const saveNoticeSetting = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg("");
    await apiFetch("/admin-ops/settings/", {
      method: "PATCH",
      body: JSON.stringify({ key: "system_notice", value_json: { text: noticeDraft } }),
    });
    setSaveMsg("Platform banner notice updated.");
    await onReload();
  };

  return (
    <div className="space-y-6">
      <div className="admin-surface rounded-3xl p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Platform System Notice & Operational Settings</h2>
        <form onSubmit={saveNoticeSetting} className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            placeholder="System advisory banner shown on public Status / portal..."
            value={noticeDraft}
            onChange={(e) => setNoticeDraft(e.target.value)}
            className="admin-input flex-1 min-w-[240px] rounded-xl px-3 py-2"
          />
          <button
            type="submit"
            className="rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 px-4 py-2 font-bold text-white shadow-sm hover:opacity-95 transition"
          >
            Save Setting
          </button>
        </form>
        {saveMsg && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{saveMsg}</p>}
      </div>

      <div className="admin-surface rounded-3xl p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">FAQ Content Management ({faqs.length})</h2>
        <form onSubmit={createFaq} className="grid gap-3 sm:grid-cols-4">
          <input
            required
            placeholder="Question"
            value={faqQuestion}
            onChange={(e) => setFaqQuestion(e.target.value)}
            className="admin-input rounded-xl px-3 py-2 text-xs"
          />
          <input
            required
            placeholder="Answer"
            value={faqAnswer}
            onChange={(e) => setFaqAnswer(e.target.value)}
            className="admin-input sm:col-span-2 rounded-xl px-3 py-2 text-xs"
          />
          <div className="flex gap-2">
            <select
              value={faqLang}
              onChange={(e) => setFaqLang(e.target.value)}
              className="admin-input rounded-xl px-2.5 py-2 text-xs font-semibold"
            >
              <option value="en">EN</option>
              <option value="hi">HI</option>
              <option value="es">ES</option>
              <option value="ar">AR</option>
            </select>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 transition"
            >
              Add FAQ
            </button>
          </div>
        </form>
        <div className="space-y-2">
          {faqs.map((f) => (
            <div
              key={f.id}
              className="admin-subcard flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs"
            >
              <span className="font-medium text-slate-800 dark:text-slate-100">
                <strong className="text-sky-700 dark:text-sky-300">[{f.language_code.toUpperCase()}]</strong> {f.question}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/admin-ops/faqs/${f.id}/`, { method: "DELETE" });
                  await onReload();
                }}
                className="rounded-lg border border-rose-500/40 bg-rose-500/12 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="admin-surface rounded-3xl p-6 space-y-2.5">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Security & Governance Audit Logs ({auditLogs.length})</h2>
        {auditLogs.length === 0 ? (
          <div className="admin-subcard rounded-2xl px-4 py-5 text-center">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No admin governance audit logs recorded yet.</p>
          </div>
        ) : (
          auditLogs.map((l) => (
            <div
              key={l.id}
              className="admin-subcard flex flex-wrap justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
            >
              <span className="font-medium text-slate-800 dark:text-slate-100">
                <strong className="text-sky-700 dark:text-sky-300">[{l.actor_role}]</strong> {l.action} → {l.target_type}
              </span>
              <span className="font-semibold text-slate-600 dark:text-slate-300">{formatDateTime(l.created_at)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
