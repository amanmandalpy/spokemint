"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquare, Search, Send, ShieldCheck, Users } from "lucide-react";
import { AgeGateModal } from "@/components/AgeGateModal";
import { useSpokemint } from "@/components/SpokemintProvider";
import { apiFetch, getAuthenticatedRoomWebSocketUrl } from "@/services/api";

interface RoomMeta {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  language_code: string;
  max_capacity: number;
  online_count: number;
  moderation_level: string;
}

interface RoomMsg {
  id: string;
  senderAlias: string;
  body: string;
  sentAt: number;
}

function RoomsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { actor, setActor } = useSpokemint();
  const [rooms, setRooms] = useState<RoomMeta[]>([]);
  const [query, setQuery] = useState("");
  const [activeRoom, setActiveRoom] = useState<RoomMeta | null>(null);
  const [messages, setMessages] = useState<RoomMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [onlineInRoom, setOnlineInRoom] = useState<number>(0);
  const [warning, setWarning] = useState("");
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const autoSelectedSlugRef = useRef(false);
  const roomScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = roomScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const loadRooms = useCallback(
    async (qStr = "") => {
      const res = await apiFetch<{ rooms: RoomMeta[] }>(`/community/rooms/?q=${encodeURIComponent(qStr)}`, {
        skipAuth: true,
      }).catch(() => ({ rooms: [] }));
      const fetched = res.rooms || [];
      setRooms(fetched);
      const targetSlug = params.get("slug");
      if (targetSlug && !autoSelectedSlugRef.current) {
        const found = fetched.find((r) => r.slug === targetSlug);
        if (found) {
          autoSelectedSlugRef.current = true;
          setActiveRoom(found);
        }
      }
    },
    [params]
  );

  useEffect(() => {
    loadRooms("");
  }, [loadRooms]);

  useEffect(() => {
    if (!activeRoom || !actor?.age_eligible) return;
    let cancelled = false;
    setMessages([]);
    setWarning("");

    async function joinWs() {
      const url = await getAuthenticatedRoomWebSocketUrl(activeRoom!.slug);
      if (!url || cancelled) return;
      const ws = new WebSocket(url);
      wsRef.current = ws;
      ws.onopen = () => !cancelled && setWsConnected(true);
      ws.onclose = () => !cancelled && setWsConnected(false);
      ws.onmessage = (evt) => {
        const d = JSON.parse(evt.data);
        if (d.type === "room.presence") {
          setOnlineInRoom(d.online_count ?? 1);
        } else if (d.type === "room.warning") {
          setWarning(d.message || "Blocked by room safety rules.");
        } else if (d.type === "room.message") {
          setMessages((prev) => [
            ...prev.slice(-60),
            { id: d.message_id, senderAlias: d.sender_alias, body: d.body, sentAt: d.sent_at },
          ]);
        }
      };
    }

    joinWs();
    return () => {
      cancelled = true;
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
    };
  }, [activeRoom, actor?.age_eligible]);

  const sendRoomMsg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !wsConnected) return;
    wsRef.current?.send(JSON.stringify({ type: "room.message", body: draft.trim() }));
    setDraft("");
    setWarning("");
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 space-y-8">
      <AgeGateModal
        open={Boolean(activeRoom && actor && !actor.age_eligible)}
        onApproved={(updated) => setActor(updated)}
        onLeave={() => setActiveRoom(null)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold flex items-center gap-2.5">
            <MessageSquare className="h-7 w-7 text-sky-400" />
            <span>Community Topic Rooms</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Safe, capacity-capped public text lounges moderated in real time. No unrestricted public video broadcasting.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                loadRooms(e.target.value);
              }}
              placeholder="Search topic rooms..."
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => router.push("/chat")}
            className="rounded-xl border border-sky-400/40 bg-sky-500/10 px-4 py-2 text-xs font-bold text-sky-400"
          >
            1:1 Random Chat
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 grid gap-3 content-start">
          {rooms.map((rm) => {
            const selected = activeRoom?.slug === rm.slug;
            return (
              <button
                key={rm.id}
                type="button"
                onClick={() => setActiveRoom(rm)}
                className={`text-left glass-panel rounded-2xl p-4 border transition ${
                  selected ? "border-sky-400 bg-sky-500/10" : "border-slate-200 dark:border-slate-800 hover:border-sky-400/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm">{rm.name}</span>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400 uppercase">
                    {rm.online_count} / {rm.max_capacity} · {rm.language_code}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{rm.description}</p>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7 glass-panel rounded-3xl flex flex-col h-[520px] overflow-hidden">
          {!activeRoom ? (
            <div className="m-auto max-w-sm p-8 text-center space-y-3">
              <Users className="mx-auto h-10 w-10 text-sky-400" />
              <h2 className="text-lg font-bold">Select a Topic Room to Join</h2>
              <p className="text-xs text-slate-400">
                Discuss tech, languages, travel, music, or gaming in moderated group rooms without exposing private contact details.
              </p>
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-sm">{activeRoom.name}</h2>
                  <p className="text-[11px] text-slate-400">
                    {onlineInRoom}/{activeRoom.max_capacity} active · {wsConnected ? "Connected" : "Connecting..."}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5" /> Safety Filtered
                </span>
              </div>
              <div ref={roomScrollRef} className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {messages.length === 0 && (
                  <p className="text-xs text-center text-slate-400 py-8">Say hello respectfully to start the conversation!</p>
                )}
                {messages.map((m) => (
                  <div key={m.id} className="rounded-xl bg-slate-200/70 dark:bg-slate-800/80 px-3.5 py-2 text-sm">
                    <div className="flex items-center justify-between text-[11px] text-sky-400 font-bold mb-0.5">
                      <span>{m.senderAlias}</span>
                      <span className="font-normal text-slate-500">
                        {new Date(m.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm break-words">{m.body}</p>
                  </div>
                ))}
              </div>
              {warning && (
                <div role="alert" className="mx-4 mb-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-400">
                  {warning}
                </div>
              )}
              <form onSubmit={sendRoomMsg} className="border-t border-slate-200 dark:border-slate-800 p-3 flex gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message #${activeRoom.slug}...`}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={!wsConnected || !draft.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" /> Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RoomsPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm">Loading topic rooms...</div>}>
      <RoomsInner />
    </Suspense>
  );
}
