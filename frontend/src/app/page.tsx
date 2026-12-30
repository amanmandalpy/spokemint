"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Globe2,
  Lock,
  MessageSquare,
  Mic,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Video,
  Zap,
} from "lucide-react";
import { useSpokemint } from "@/components/SpokemintProvider";
import { SUPPORTED_LANGUAGES } from "@/i18n/translations";
import { apiFetch } from "@/services/api";

const TOPIC_PRESETS = ["Languages", "Tech", "Music", "Travel", "Cinema", "Fitness", "Gaming", "Design"];

interface PlanCard {
  code: string;
  name: string;
  duration_days: number;
  amount_paise: number;
  display_price_inr: string;
  display_price_usd: string;
  badge: string | null;
  features: string[];
}

export default function HomePage() {
  const router = useRouter();
  const { t, lang, bootstrap, onlineCount, actor } = useSpokemint();

  const [mode, setMode] = useState<"text" | "voice" | "video">("video");
  const [discoveryMode, setDiscoveryMode] = useState<"random" | "shared_interests" | "language_exchange">("random");
  const [matchLang, setMatchLang] = useState<string>("any");
  const [genderFilter, setGenderFilter] = useState<"anyone" | "female" | "male">("anyone");
  const [selectedInterests, setSelectedInterests] = useState<string[]>(["language_learning", "travel"]);
  const [plans, setPlans] = useState<PlanCard[]>([]);
  const [openFaq, setOpenFaq] = useState<number>(0);

  // Optional local camera/mic readiness preview (strictly user-initiated)
  const [previewActive, setPreviewActive] = useState(false);
  const [micPreviewActive, setMicPreviewActive] = useState(false);
  const [micBars, setMicBars] = useState<number[]>([22, 38, 28, 46, 30, 40, 24]);
  const [previewError, setPreviewError] = useState("");
  const previewVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = React.useRef<MediaStream | null>(null);
  const micTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const micAudioCtxRef = React.useRef<AudioContext | null>(null);

  const stopAllPreviews = React.useCallback(() => {
    if (micTimerRef.current) {
      clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    previewStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    previewStreamRef.current = null;
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setPreviewActive(false);
    setMicPreviewActive(false);
    setMicBars([22, 38, 28, 46, 30, 40, 24]);
    setPreviewError("");
  }, []);

  useEffect(() => {
    apiFetch<{ plans: PlanCard[] }>("/subscriptions/plans/", { skipAuth: true })
      .then((res) => setPlans(res.plans || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      stopAllPreviews();
    };
  }, [stopAllPreviews]);

  const toggleInterest = (tag: string) => {
    setSelectedInterests((prev) =>
      prev.includes(tag) ? prev.filter((i) => i !== tag) : prev.length < 8 ? [...prev, tag] : prev
    );
  };

  const curatedList = bootstrap?.interests || TOPIC_PRESETS.map((x) => ({ code: x.toLowerCase(), label: x }));

  const toggleVideoPreview = async () => {
    setPreviewError("");
    if (previewActive) {
      stopAllPreviews();
      return;
    }
    stopAllPreviews();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      previewStreamRef.current = stream;
      setPreviewActive(true);
      setTimeout(() => {
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setPreviewError("Camera permission was declined or no camera was detected.");
    }
  };

  const toggleMicPreview = async () => {
    setPreviewError("");
    if (micPreviewActive) {
      stopAllPreviews();
      return;
    }
    stopAllPreviews();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      previewStreamRef.current = stream;
      setMicPreviewActive(true);
      const ctx = new window.AudioContext();
      micAudioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      micTimerRef.current = setInterval(() => {
        analyser.getByteFrequencyData(data);
        setMicBars([
          Math.max(16, Math.min(100, data[1] || 20)),
          Math.max(22, Math.min(100, data[2] || 30)),
          Math.max(26, Math.min(100, data[3] || 38)),
          Math.max(22, Math.min(100, data[4] || 32)),
          Math.max(28, Math.min(100, data[5] || 40)),
          Math.max(20, Math.min(100, data[6] || 26)),
          Math.max(16, Math.min(100, data[7] || 18)),
        ]);
      }, 140);
    } catch {
      setPreviewError("Microphone permission was declined or no microphone was detected.");
    }
  };

  const handleStartChat = () => {
    const params = new URLSearchParams({
      mode,
      discovery: discoveryMode,
      lang: matchLang,
      gender: actor?.entitlement?.can_filter_gender ? genderFilter : "anyone",
      interests: selectedInterests.join(","),
    });
    router.push(`/chat?${params.toString()}`);
  };

  const faqs = bootstrap?.faqs || [];

  return (
    <div className="relative overflow-hidden">
      {/* HERO SECTION */}
      <section className="mx-auto max-w-7xl px-4 pt-12 pb-20 sm:px-6 lg:px-8 lg:pt-16">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-4 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300">
              <Zap className="h-3.5 w-3.5 text-sky-400" />
              <span>{t.hero.badge}</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-6xl leading-[1.08]">
              {t.hero.title}
            </h1>

            <p className="max-w-2xl text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.hero.subtitle}
            </p>

            {/* Mode & Quick Preference Studio */}
            <div className="glass-panel rounded-3xl p-5 sm:p-6 shadow-2xl shadow-indigo-950/20 space-y-5">
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { id: "text" as const, label: t.hero.textChat, icon: MessageSquare, sub: "Instant" },
                  { id: "voice" as const, label: t.hero.voiceChat, icon: Mic, sub: "HD Audio" },
                  { id: "video" as const, label: t.hero.videoChat, icon: Video, sub: "WebRTC" },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMode(item.id);
                        stopAllPreviews();
                      }}
                      className={`flex flex-col items-center gap-1 rounded-2xl border p-3.5 text-center transition-all cursor-pointer ${
                        active
                          ? "border-sky-400 bg-gradient-to-br from-sky-500/20 via-indigo-500/15 to-purple-500/20 text-slate-900 dark:text-white shadow-lg shadow-sky-500/15"
                          : "border-slate-200 dark:border-slate-800 hover:border-slate-400/50 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <Icon className={`h-5 w-5 ${active ? "text-sky-400" : ""}`} />
                      <span className="text-xs sm:text-sm font-bold">{item.label}</span>
                      <span className="text-[10px] opacity-70">{item.sub}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {t.hero.languageLabel}
                  </label>
                  <select
                    value={matchLang}
                    onChange={(e) => setMatchLang(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/90 px-3 py-2.5 text-sm font-medium"
                  >
                    <option value="any">Global (Any Language)</option>
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeName} ({l.label})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {t.hero.genderFilterLabel}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["anyone", "female", "male"] as const).map((g) => {
                      const locked = g !== "anyone" && !actor?.entitlement?.can_filter_gender;
                      const active = genderFilter === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            if (locked) {
                              router.push("/premium");
                              return;
                            }
                            setGenderFilter(g);
                          }}
                          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${
                            active
                              ? "border-purple-400 bg-purple-500/20 text-purple-600 dark:text-purple-200"
                              : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {locked && <Lock className="h-3 w-3 text-amber-400" />}
                          <span>{t.hero[g]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Discovery Strategy & {t.hero.interestsLabel}
                  </span>
                  <span className="text-[11px] text-slate-400">Optional boost</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 mb-3">
                  {[
                    { id: "random" as const, label: "Random Discovery" },
                    { id: "shared_interests" as const, label: "Shared Interests" },
                    { id: "language_exchange" as const, label: "Language Exchange" },
                  ].map((dm) => (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => setDiscoveryMode(dm.id)}
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                        discoveryMode === dm.id
                          ? "border-emerald-400 bg-emerald-500/15 text-emerald-400"
                          : "border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {dm.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {curatedList.map((tag) => {
                    const selected = selectedInterests.includes(tag.code);
                    return (
                      <button
                        key={tag.code}
                        type="button"
                        onClick={() => toggleInterest(tag.code)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          selected
                            ? "bg-sky-500 text-white shadow-sm shadow-sky-500/30"
                            : "bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-300/70 dark:hover:bg-slate-700"
                        }`}
                      >
                        #{tag.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleStartChat}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 px-6 py-4 text-base font-bold text-white shadow-xl shadow-indigo-500/25 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
                >
                  <span>
                    {lang === "en"
                      ? mode === "text"
                        ? "Start Text Chat"
                        : mode === "voice"
                        ? "Start Voice Call"
                        : "Start Video Call"
                      : `${t.hero.startChatting} · ${
                          mode === "text"
                            ? t.hero.textChat
                            : mode === "voice"
                            ? t.hero.voiceChat
                            : t.hero.videoChat
                        }`}
                  </span>
                  <ArrowRight className="h-5 w-5" />
                </button>
                <Link
                  href="/premium"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 px-5 py-4 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800/60 transition"
                >
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <span>Country & Filters</span>
                </Link>
              </div>

              <div className="flex flex-col gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-1">
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{t.hero.anonNotice}</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{t.hero.adultNotice}</span>
                </p>
              </div>
            </div>
          </motion.div>

          {/* RIGHT INTERACTIVE LIVE PREVIEW & MOBILE SHOWCASE */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="relative rounded-[2rem] border border-slate-200 dark:border-slate-700/70 bg-gradient-to-br from-slate-900 via-[#0d152d] to-[#131130] p-5 text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-semibold text-slate-200">
                    {mode === "text"
                      ? `Spokemint Text Studio · ${onlineCount} live`
                      : mode === "voice"
                      ? `Spokemint HD Voice Studio · ${onlineCount} live`
                      : `Spokemint WebRTC Video Studio · ${onlineCount} live`}
                  </span>
                </div>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-sky-300">
                  {mode === "text"
                    ? "Ephemeral WS Relay"
                    : mode === "voice"
                    ? "WebRTC Opus Audio"
                    : "DTLS-SRTP Encrypted"}
                </span>
              </div>

              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-slate-950/90 border border-white/10 flex flex-col items-center justify-center p-6 text-center">
                {mode === "text" ? (
                  <div className="w-full space-y-3 pb-14">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/20 border border-sky-400/30">
                      <MessageSquare className="h-6 w-6 text-sky-300" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">No Camera or Mic Needed for Text Chat</p>
                      <p className="mt-1 text-xs text-slate-400">
                        Jump straight into ephemeral text chats with 13-language detection and topic icebreakers.
                      </p>
                    </div>
                    <div className="mx-auto max-w-xs space-y-1.5 rounded-xl border border-white/10 bg-slate-900/70 p-2.5 text-left text-[11px]">
                      <div className="inline-block rounded-lg bg-slate-800 px-2.5 py-1 text-slate-200">
                        Hola! Ready for language exchange?
                      </div>
                      <div className="flex justify-end">
                        <span className="inline-block rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 px-2.5 py-1 text-white">
                          Hi! Let&apos;s practice together 👋
                        </span>
                      </div>
                    </div>
                  </div>
                ) : mode === "voice" ? (
                  <div className="space-y-4 pb-12">
                    <div className="mx-auto flex items-end justify-center gap-1.5 h-14">
                      {micBars.map((bar, idx) => (
                        <div
                          key={idx}
                          style={{ height: `${micPreviewActive ? bar : 26}%` }}
                          className="w-2 rounded-full bg-gradient-to-t from-sky-400 via-indigo-400 to-purple-400 transition-all duration-150"
                        />
                      ))}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">
                        {micPreviewActive ? "Microphone Active — Speak to Test Level" : "Microphone Stays Off Until You Consent"}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Audio-only HD WebRTC calling. Camera is never requested in Voice mode.
                      </p>
                    </div>
                  </div>
                ) : previewActive ? (
                  <video
                    ref={previewVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-full w-full object-cover rounded-xl scale-x-[-1]"
                  />
                ) : (
                  <div className="space-y-4 pb-12">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-sky-500/30 to-purple-500/30 border border-sky-400/30">
                      <Video className="h-8 w-8 text-sky-300" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">Camera & Mic Stay Off Until You Consent</p>
                      <p className="mt-1 text-xs text-slate-400">
                        Hardware never turns on automatically. You can optionally check your local video preview below.
                      </p>
                    </div>
                  </div>
                )}

                {/* Floating mode-aware studio footer */}
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 rounded-xl bg-slate-900/85 backdrop-blur-md border border-white/10 px-3.5 py-2.5 text-left">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      {mode === "text"
                        ? "Instant Icebreakers & Translation"
                        : mode === "voice"
                        ? "HD Audio Quality Monitor Ready"
                        : "Safe Blur Shield Ready"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {mode === "text"
                        ? "13 languages · Ephemeral relay · 1-tap Next"
                        : mode === "voice"
                        ? "13 languages · Opus HD audio · 1-tap Next"
                        : "13 languages · Safe blur shield · 1-tap Next"}
                    </p>
                  </div>
                  {mode === "text" ? (
                    <button
                      type="button"
                      onClick={handleStartChat}
                      className="shrink-0 rounded-lg bg-sky-500/20 border border-sky-400/40 px-3 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/30 transition"
                    >
                      Launch Text Chat
                    </button>
                  ) : mode === "voice" ? (
                    <button
                      type="button"
                      onClick={toggleMicPreview}
                      className="shrink-0 rounded-lg bg-purple-500/20 border border-purple-400/40 px-3 py-1.5 text-[11px] font-semibold text-purple-200 hover:bg-purple-500/30 transition"
                    >
                      {micPreviewActive ? "Stop Mic Test" : "Test Microphone"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={toggleVideoPreview}
                      className="shrink-0 rounded-lg bg-sky-500/20 border border-sky-400/40 px-3 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/30 transition"
                    >
                      {previewActive ? "Stop Preview" : "Test Camera"}
                    </button>
                  )}
                </div>
              </div>
              {previewError && <p className="mt-2 text-xs text-rose-400">{previewError}</p>}
            </div>
          </motion.div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="border-t border-slate-200/70 dark:border-slate-800/70 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-extrabold sm:text-4xl">{t.sections.howTitle}</h2>
            <p className="mt-3 text-slate-600 dark:text-slate-400">{t.sections.howSubtitle}</p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Confirm 18+ & Choose Mode",
                desc: "Complete our birth-year eligibility & safety pledge once, then pick Text, Voice, or Video plus language and topic tags.",
              },
              {
                step: "02",
                title: "Atomic Redis Matchmaking",
                desc: "Our distributed Redis engine pairs you in milliseconds with a compatible adult online—never duplicates or blocked peers.",
              },
              {
                step: "03",
                title: "Converse Safely or Tap Next",
                desc: "Chat live with WebRTC encryption, reactions, and icebreakers. Tap Next anytime or Report/Block in one click.",
              },
            ].map((card) => (
              <div key={card.step} className="glass-panel rounded-3xl p-6 space-y-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-purple-600 text-sm font-bold text-white">
                  {card.step}
                </span>
                <h3 className="text-lg font-bold">{card.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES & SAFETY */}
      <section id="features" className="py-20 bg-slate-100/60 dark:bg-[#080d1d]/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-3xl font-extrabold sm:text-4xl">{t.sections.featuresTitle}</h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Video,
                title: "Real WebRTC & LiveKit Ready",
                desc: "Peer-to-peer DTLS-SRTP media with TURN NAT traversal, network recovery, Picture-in-Picture, and live bitrate stats.",
              },
              {
                icon: ShieldCheck,
                title: "Ephemeral & Human Moderated",
                desc: "Messages are ephemeral by default with zero audio/video recording. Automated link/threat checks feed human moderators.",
              },
              {
                icon: Globe2,
                title: "13 Languages & Arabic RTL",
                desc: "Full interface localization and translation tools across English, Hindi, Spanish, Portuguese, French, German, Arabic (RTL), Japanese, Korean, Chinese, Bengali, Indonesian, and Russian.",
              },
              {
                icon: Lock,
                title: "Privacy & Indian DPDP Design",
                desc: "Hashed IP telemetry, short-lived JWTs, opaque anonymous session tokens, and instant account deletion.",
              },
              {
                icon: Smartphone,
                title: "Native Kotlin Android App",
                desc: "Seamless native Android app sharing the exact same real-time matchmaking, WebRTC rooms, Keystore encryption, and Razorpay passes.",
              },
              {
                icon: Sparkles,
                title: "Icebreakers & Safe Blur",
                desc: "Optional 1.5s video start blur shield, emoji reactions, topic tags, and localized conversation starters.",
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="glass-panel rounded-3xl p-6 space-y-3 hover:-translate-y-0.5 transition">
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-bold">{feat.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* PREMIUM SECTION */}
      <section id="premium" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-extrabold sm:text-4xl">{t.sections.premiumTitle}</h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              Free forever for random global chats. Optional Razorpay passes unlock priority lanes, country/region filters, and self-declared gender preferences.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => (
              <div
                key={p.code}
                className={`glass-panel rounded-3xl p-6 flex flex-col justify-between ${
                  p.code === "monthly" ? "ring-2 ring-sky-400 shadow-2xl shadow-sky-500/15" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-bold">{p.name}</h3>
                    {p.badge && (
                      <span className="rounded-full bg-purple-500/20 px-2.5 py-0.5 text-[11px] font-bold text-purple-400">
                        {p.badge}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2 mb-5">
                    <span className="text-3xl font-extrabold">{p.display_price_inr}</span>
                    <span className="text-xs text-slate-400">({p.display_price_usd})</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 mb-6">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={p.code === "free" ? "/chat" : `/premium?plan=${p.code}`}
                  className={`w-full rounded-2xl px-4 py-3 text-center text-xs font-bold transition ${
                    p.code === "monthly"
                      ? "bg-gradient-to-r from-sky-500 to-purple-600 text-white"
                      : "border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {p.code === "free" ? "Start Free" : `Choose ${p.name}`}
                </Link>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400 max-w-3xl mx-auto">
            Transparency notice: Gender tags are self-declared and unverified. Country, region, and gender preferences prioritize matching when compatible users are online and never guarantee a specific demographic match.
          </p>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section className="border-t border-slate-200/70 dark:border-slate-800/70 py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-extrabold text-center mb-10">{t.sections.faqTitle}</h2>
          <div className="space-y-3">
            {faqs.map((item, idx) => (
              <div key={item.id} className="glass-panel rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left font-semibold text-sm sm:text-base"
                >
                  <span>{item.question}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${openFaq === idx ? "rotate-180" : ""}`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="px-5 pb-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.answer}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
