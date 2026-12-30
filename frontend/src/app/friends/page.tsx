"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  MessageSquare,
  Mic,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { useSpokemint } from "@/components/SpokemintProvider";
import { apiFetch } from "@/services/api";

interface FriendsPayload {
  requires_account_for_friends: boolean;
  allow_friend_requests?: boolean;
  friends: Array<{
    friendship_id: string;
    peer_alias: string;
    is_online: boolean;
    connected_since: string;
  }>;
  incoming_requests: Array<{
    id: string;
    from_alias: string;
    session_id: string | null;
    created_at: string;
  }>;
  outgoing_requests: Array<{
    id: string;
    to_alias: string;
    created_at: string;
  }>;
  recent_connections: Array<{
    session_id: string;
    peer_alias: string;
    mode: string;
    connected_at: string;
    can_add_friend: boolean;
  }>;
}

export default function FriendsPage() {
  const router = useRouter();
  const { actor } = useSpokemint();
  const [data, setData] = useState<FriendsPayload | null>(null);
  const [blocks, setBlocks] = useState<Array<{ id: string; reason: string; created_at: string }>>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [err, setErr] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [fr, bl] = await Promise.all([
        apiFetch<FriendsPayload>("/community/friends/"),
        apiFetch<{ blocks: typeof blocks }>("/moderation/blocks/").catch(() => ({ blocks: [] })),
      ]);
      setData(fr);
      setBlocks(bl.blocks || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load friends center.");
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const respond = async (id: string, action: "accept" | "decline") => {
    setErr("");
    try {
      await apiFetch(`/community/friends/requests/${id}/respond/`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      setStatusMsg(action === "accept" ? "Friend request accepted." : "Request declined.");
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update friend request.");
    }
  };

  const inviteFriend = async (friendshipId: string, mode: "text" | "voice" | "video") => {
    setErr("");
    setStatusMsg("");
    try {
      await apiFetch(`/community/friends/${friendshipId}/invite/`, {
        method: "POST",
        body: JSON.stringify({ mode }),
      });
      setStatusMsg(`Sent a mutual ${mode} reconnect invitation!`);
      router.push(`/chat?mode=${mode}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Unable to send invite.");
    }
  };

  const sendRequestFromRecent = async (sessionId: string) => {
    setErr("");
    setStatusMsg("");
    try {
      await apiFetch("/community/friends/request/", {
        method: "POST",
        body: JSON.stringify({ session_id: sessionId }),
      });
      setStatusMsg("Friend request sent cleanly (no personal contact info shared).");
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Request failed.");
    }
  };

  const removeFriend = async (friendshipId: string) => {
    setErr("");
    try {
      await apiFetch(`/community/friends/${friendshipId}/`, { method: "DELETE" });
      setStatusMsg("Connection removed.");
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Unable to remove connection.");
    }
  };

  const unblock = async (blockId: string) => {
    setErr("");
    try {
      await apiFetch(`/moderation/blocks/${blockId}/`, { method: "DELETE" });
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Unable to unblock user.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold flex items-center gap-2.5">
            <Users className="h-7 w-7 text-purple-400" />
            <span>Friends & Consented Reconnect</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Mutual consent only · Zero email or phone exposure · Blocked users are strictly excluded.
          </p>
        </div>
        <Link href="/account" className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">
          Friend Privacy Controls
        </Link>
      </div>

      {err && <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">{err}</div>}
      {statusMsg && <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-400">{statusMsg}</div>}

      {actor?.actor_type === "anonymous" && (
        <div className="glass-panel rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4 border border-sky-400/30">
          <div>
            <h2 className="text-sm font-bold">Optional Registered Account Required for Persistent Friends</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Anonymous guests can browse recent chat connections privately; sign in to save accepted friendships across visits.
            </p>
          </div>
          <Link href="/auth?tab=register" className="rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2 text-xs font-bold text-white">
            Create Free Account
          </Link>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Friends List */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold">Friends ({data?.friends.length || 0})</h2>
          {!data || data.friends.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">No accepted connections yet. Send a friend request after a positive chat.</p>
          ) : (
            <div className="space-y-3">
              {data.friends.map((f) => (
                <div key={f.friendship_id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <span className={`h-2 w-2 rounded-full ${f.is_online ? "bg-emerald-400" : "bg-slate-500"}`} />
                      <span>{f.peer_alias}</span>
                    </div>
                    <p className="text-[11px] text-slate-400">Connected {new Date(f.connected_since).toLocaleDateString()}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => inviteFriend(f.friendship_id, "text")}
                      aria-label={`Invite ${f.peer_alias} to text chat`}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 hover:text-sky-400"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => inviteFriend(f.friendship_id, "voice")}
                      aria-label={`Invite ${f.peer_alias} to voice call`}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 hover:text-sky-400"
                    >
                      <Mic className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => inviteFriend(f.friendship_id, "video")}
                      aria-label={`Invite ${f.peer_alias} to video call`}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 hover:text-sky-400"
                    >
                      <Video className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFriend(f.friendship_id)}
                      aria-label={`Remove ${f.peer_alias}`}
                      className="rounded-lg border border-rose-500/30 p-1.5 text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pending Requests */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold">Pending Requests ({data?.incoming_requests.length || 0})</h2>
          {!data || (data.incoming_requests.length === 0 && data.outgoing_requests.length === 0) ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">No pending requests.</p>
          ) : (
            <div className="space-y-3">
              {data.incoming_requests.map((r) => (
                <div key={r.id} className="rounded-2xl border border-sky-400/30 bg-sky-500/5 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">{r.from_alias}</p>
                    <p className="text-[11px] text-slate-400">Wants to connect safely on Spokemint</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => respond(r.id, "accept")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => respond(r.id, "decline")}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs"
                    >
                      <X className="h-3.5 w-3.5" /> Decline
                    </button>
                  </div>
                </div>
              ))}
              {data.outgoing_requests.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs">
                  <span>Pending request to <strong>{r.to_alias}</strong></span>
                  <span className="text-amber-400 uppercase font-semibold">Pending</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Consented Connections */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold">Recent Connections ({data?.recent_connections.length || 0})</h2>
          {!data || data.recent_connections.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">No recent session history yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {data.recent_connections.map((rc) => (
                <div key={rc.session_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-sm">{rc.peer_alias}</p>
                    <p className="text-[11px] text-slate-400 uppercase">{rc.mode} · {new Date(rc.connected_at).toLocaleString()}</p>
                  </div>
                  {rc.can_add_friend && actor?.actor_type === "registered" ? (
                    <button
                      type="button"
                      onClick={() => sendRequestFromRecent(rc.session_id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-sky-500/15 border border-sky-400/30 px-3 py-1.5 font-semibold text-sky-400"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Add Friend
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">Ephemeral peer</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Blocked Accounts */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Shield className="h-5 w-5 text-amber-400" />
            <span>Blocked Accounts ({blocks.length})</span>
          </h2>
          {blocks.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">No blocked users.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {blocks.map((b) => (
                <div key={b.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                  <span>{b.reason || "Blocked participant"}</span>
                  <button type="button" onClick={() => unblock(b.id)} className="text-sky-400 hover:underline font-semibold">
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
