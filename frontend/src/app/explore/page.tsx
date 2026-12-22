"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Compass, Globe, Languages, MessageSquare, Sparkles } from "lucide-react";
import { apiFetch } from "@/services/api";
import { useSpokemint } from "@/components/SpokemintProvider";

interface RecommendationsResp {
  live_queues: { text: number; voice: number; video: number };
  suggested_interests: Array<{ code: string; label: string; recent_demand: number }>;
  active_languages: Array<{ code: string; name: string; native_name: string }>;
}

export default function ExplorePage() {
  const { bootstrap } = useSpokemint();
  const [search, setSearch] = useState("");
  const [recs, setRecs] = useState<RecommendationsResp | null>(null);
  const [rooms, setRooms] = useState<Array<{ id: string; slug: string; name: string; description: string; language_code: string }>>([]);

  useEffect(() => {
    apiFetch<RecommendationsResp>("/matchmaking/recommendations/", { skipAuth: true })
      .then(setRecs)
      .catch(() => {});
    apiFetch<{ rooms: typeof rooms }>("/community/rooms/", { skipAuth: true })
      .then((d) => setRooms(d.rooms || []))
      .catch(() => {});
  }, []);

  const allInterests = bootstrap?.interests || recs?.suggested_interests || [];
  const filteredInterests = allInterests.filter(
    (i) => i.label.toLowerCase().includes(search.toLowerCase()) || i.code.includes(search.toLowerCase())
  );
  const allLangs = recs?.active_languages || bootstrap?.languages || [];
  const filteredLangs = allLangs.filter(
    (l) => l.name.toLowerCase().includes(search.toLowerCase()) || l.native_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 space-y-10">
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-400">
          <Compass className="h-3.5 w-3.5" /> Safe Discovery · No Stranger Profiles Exposed
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold">Explore Interests, Languages & Topic Rooms</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Pick a topic, language exchange focus, or moderated lounge to match cleanly with consenting 18+ peers.
        </p>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search topics, languages, or rooms (e.g. Spanish, Gaming, Hindi)..."
          className="w-full max-w-md rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm"
        />
      </div>

      {/* Live Queue Snapshot */}
      {recs && (
        <div className="grid gap-4 sm:grid-cols-3">
          {(["text", "voice", "video"] as const).map((m) => (
            <Link
              key={m}
              href={`/chat?mode=${m}`}
              className="glass-panel rounded-2xl p-5 flex items-center justify-between hover:border-sky-400/50 transition"
            >
              <div>
                <p className="text-xs uppercase font-bold text-slate-400">{m} queue now</p>
                <p className="text-2xl font-extrabold mt-1">{recs.live_queues[m] ?? 0} waiting</p>
              </div>
              <span className="rounded-xl bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-400">Join {m}</span>
            </Link>
          ))}
        </div>
      )}

      {/* Interests */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-purple-400" />
          <span>Explore Conversation Interests</span>
        </h2>
        <div className="grid gap-2.5 sm:grid-cols-3 md:grid-cols-5">
          {filteredInterests.map((item) => (
            <Link
              key={item.code}
              href={`/chat?mode=text&discovery=shared_interests&interests=${item.code}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm font-semibold hover:border-sky-400 transition flex items-center justify-between"
            >
              <span>#{item.label}</span>
              <span className="text-[11px] text-sky-400">Match →</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Languages */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Languages className="h-5 w-5 text-sky-400" />
          <span>Language Exchange Discovery</span>
        </h2>
        <div className="grid gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {filteredLangs.map((lang) => (
            <Link
              key={lang.code}
              href={`/chat?mode=voice&discovery=language_exchange&lang=${lang.code}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm hover:border-emerald-400 transition"
            >
              <p className="font-bold">{lang.native_name}</p>
              <p className="text-xs text-slate-400">{lang.name} Exchange →</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Public Topic Rooms */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-emerald-400" />
            <span>Community Topic Rooms</span>
          </h2>
          <Link href="/rooms" className="text-xs font-bold text-sky-400 hover:underline">
            View All Rooms →
          </Link>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {rooms.slice(0, 6).map((rm) => (
            <Link
              key={rm.id}
              href={`/rooms?slug=${rm.slug}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 hover:border-sky-400 transition"
            >
              <div className="flex items-center justify-between font-bold text-sm">
                <span>{rm.name}</span>
                <span className="inline-flex items-center gap-1 text-[11px] uppercase text-sky-400">
                  <Globe className="h-3 w-3" /> {rm.language_code}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">{rm.description}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
