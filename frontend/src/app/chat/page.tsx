"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  Ban,
  Camera,
  CameraOff,
  Captions,
  Eye,
  EyeOff,
  Flag,
  Globe,
  Languages,
  Lightbulb,
  Maximize2,
  Mic,
  MicOff,
  MessageSquare,
  PhoneOff,
  PictureInPicture2,
  RefreshCw,
  Send,
  ShieldCheck,
  SkipForward,
  Smile,
  Sparkles,
  Star,
  UserPlus,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useSpokemint } from "@/components/SpokemintProvider";
import { AgeGateModal } from "@/components/AgeGateModal";
import { ReportModal } from "@/components/ReportModal";
import { SUPPORTED_LANGUAGES } from "@/i18n/translations";
import { apiFetch, getAuthenticatedWebSocketUrl } from "@/services/api";

const QUICK_EMOJIS = ["👋", "😊", "😂", "🔥", "❤️", "👍", "🎉", "🌍", "🎧", "☕"];

interface ChatMsg {
  id: string;
  sender: "me" | "peer" | "system";
  body: string;
  sentAt: number;
  delivered?: boolean;
  reaction?: string;
  translated?: string;
  translating?: boolean;
  translationNote?: string;
}

interface MatchFoundPayload {
  session_id: string;
  mode: "text" | "voice" | "video";
  discovery_mode?: string;
  peer: {
    alias: string;
    avatar_key?: string;
    bio?: string;
    country: string;
    language: string;
    declared_gender: string;
    verified_contact?: boolean;
    allows_friend_requests?: boolean;
    is_premium: boolean;
    shared_interests: string[];
  };
  rtc: {
    provider: string;
    room_id: string;
    role: "caller" | "callee";
    ice_servers: RTCIceServer[];
    livekit_url?: string;
    livekit_token?: string;
  };
  icebreakers: string[];
}

function ChatWorkspaceInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { actor, setActor, refreshActor, setOnlineCount, bootstrap, t, lang } = useSpokemint();

  const initialMode = (params.get("mode") as "text" | "voice" | "video") || "video";
  const initialDiscovery =
    (params.get("discovery") as "random" | "shared_interests" | "language_exchange") || "random";
  const initialLang = params.get("lang") || "any";
  const initialGender = (params.get("gender") as "anyone" | "female" | "male") || "anyone";
  const initialInterests = (params.get("interests") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const [mode, setMode] = useState<"text" | "voice" | "video">(initialMode);
  const [discoveryMode, setDiscoveryMode] = useState<"random" | "shared_interests" | "language_exchange">(
    initialDiscovery
  );
  const [selectedInterests, setSelectedInterests] = useState<string[]>(initialInterests);
  const [matchLang, setMatchLang] = useState<string>(initialLang);
  const [matchCountry, setMatchCountry] = useState<string>("any");
  const [matchRegion, setMatchRegion] = useState<string>("any");
  const [wsStatus, setWsStatus] = useState<"connecting" | "connected" | "reconnecting" | "disconnected">(
    "connecting"
  );
  const [matchState, setMatchState] = useState<"idle" | "searching" | "matched" | "ended">("idle");
  const [matchInfo, setMatchInfo] = useState<MatchFoundPayload | null>(null);
  const [lastEndedSessionId, setLastEndedSessionId] = useState<string | null>(null);
  const [lastPeerAllowsFriends, setLastPeerAllowsFriends] = useState(false);

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [icebreakers, setIcebreakers] = useState<string[]>([]);
  const [starterCategory, setStarterCategory] = useState("opening");
  const [starterOpen, setStarterOpen] = useState(false);
  const [warningText, setWarningText] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);

  // Translation & Opt-in Speech Captions
  const [autoTranslateIncoming, setAutoTranslateIncoming] = useState(false);
  const [targetLang, setTargetLang] = useState<string>(lang || "en");
  const [captionsModalOpen, setCaptionsModalOpen] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [liveCaptionText, setLiveCaptionText] = useState("");

  // Post-chat Friend Request & Experience Feedback
  const [friendStatus, setFriendStatus] = useState("");
  const [fbSubmitted, setFbSubmitted] = useState(false);
  const [fbScores, setFbScores] = useState({
    connection_quality: 5,
    match_relevance: 5,
    ease_of_use: 5,
    safety_experience: 5,
  });
  const [fbComment, setFbComment] = useState("");

  // Media, Call Quality & Reconnection
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [safeBlur, setSafeBlur] = useState(true);
  const [qualityTier, setQualityTier] = useState<"auto" | "hd" | "sd" | "low">("auto");
  const [rtcQuality, setRtcQuality] = useState<{ label: string; statusCode: string; rttMs: number | null }>({
    label: "Ready",
    statusCode: "good",
    rttMs: null,
  });
  const [peerReconnectingBanner, setPeerReconnectingBanner] = useState<string>("");
  const [audioBars, setAudioBars] = useState<number[]>([20, 35, 25, 45, 30]);
  const [mediaError, setMediaError] = useState("");
  const [peerMediaState, setPeerMediaState] = useState<{ micMuted: boolean; camOff: boolean }>({
    micMuted: false,
    camOff: false,
  });
  const [escConfirm, setEscConfirm] = useState(false);
  const [autoMatchNext, setAutoMatchNext] = useState(true);
  const [remoteVideoReady, setRemoteVideoReady] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [iceStatus, setIceStatus] = useState<string>("idle");

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const statsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const metricReportTickRef = useRef(0);
  const audioMeterIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const autoRequeueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const matchInfoRef = useRef<MatchFoundPayload | null>(null);
  matchInfoRef.current = matchInfo;
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const activeSessionIdRef = useRef<string | null>(null);
  const matchStateRef = useRef(matchState);
  matchStateRef.current = matchState;
  const autoMatchNextRef = useRef(autoMatchNext);
  autoMatchNextRef.current = autoMatchNext;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const discoveryRef = useRef(discoveryMode);
  discoveryRef.current = discoveryMode;
  const matchLangRef = useRef(matchLang);
  matchLangRef.current = matchLang;
  const interestsRef = useRef(selectedInterests);
  interestsRef.current = selectedInterests;
  const matchCountryRef = useRef(matchCountry);
  matchCountryRef.current = matchCountry;
  const matchRegionRef = useRef(matchRegion);
  matchRegionRef.current = matchRegion;
  const actorRef = useRef(actor);
  actorRef.current = actor;
  const autoTranslateRef = useRef(autoTranslateIncoming);
  autoTranslateRef.current = autoTranslateIncoming;
  const targetLangRef = useRef(targetLang);
  targetLangRef.current = targetLang;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const facingRef = useRef(facingMode);
  facingRef.current = facingMode;
  const qualityTierRef = useRef(qualityTier);
  qualityTierRef.current = qualityTier;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    setTargetLang(lang);
  }, [lang]);

  useEffect(() => {
    const m = params.get("mode");
    if ((m === "text" || m === "voice" || m === "video") && matchStateRef.current !== "matched" && matchStateRef.current !== "searching") {
      setMode(m);
    }
  }, [params]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, peerTyping, matchState]);

  const attachRemoteMedia = useCallback(async (stream: MediaStream, activeMode: "text" | "voice" | "video") => {
    remoteStreamRef.current = stream;
    if (activeMode === "video" && remoteVideoRef.current) {
      const vid = remoteVideoRef.current;
      if (vid.srcObject !== stream) vid.srcObject = stream;
      try {
        vid.muted = false;
        await vid.play();
        setAutoplayBlocked(false);
      } catch {
        try {
          vid.muted = true;
          await vid.play();
          setAutoplayBlocked(true);
        } catch {
          setAutoplayBlocked(true);
        }
      }
      if (stream.getVideoTracks().length > 0) {
        setRemoteVideoReady(true);
      }
    } else if (activeMode === "voice" && remoteAudioRef.current) {
      const aud = remoteAudioRef.current;
      if (aud.srcObject !== stream) aud.srcObject = stream;
      try {
        await aud.play();
        setAutoplayBlocked(false);
      } catch {
        setAutoplayBlocked(true);
      }
    }
  }, []);

  useEffect(() => {
    const stream = remoteStreamRef.current;
    if (!stream || matchState !== "matched") return;
    attachRemoteMedia(stream, mode);
  }, [matchState, mode, attachRemoteMedia]);

  const playChime = useCallback((freq = 660) => {
    if (!soundEnabledRef.current || typeof window === "undefined") return;
    try {
      const ctx = new window.AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.19);
    } catch {
      // Ignore browser autoplay guards
    }
  }, []);

  const cleanupPeerConnection = useCallback((preservePending = false) => {
    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    if (audioMeterIntervalRef.current) {
      clearInterval(audioMeterIntervalRef.current);
      audioMeterIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (!preservePending) {
      pendingOfferRef.current = null;
      pendingCandidatesRef.current = [];
    }
    remoteStreamRef.current = null;
    setRemoteVideoReady(false);
    setAutoplayBlocked(false);
    setIceStatus("idle");
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
  }, []);

  const stopLocalMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
  }, []);

  const startVoiceLevelMeter = useCallback((stream: MediaStream) => {
    if (typeof window === "undefined") return;
    try {
      const ctx = new window.AudioContext();
      ctx.resume().catch(() => {});
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      audioMeterIntervalRef.current = setInterval(() => {
        analyser.getByteFrequencyData(data);
        setAudioBars([
          Math.max(15, Math.min(100, data[1] || 18)),
          Math.max(20, Math.min(100, data[2] || 22)),
          Math.max(24, Math.min(100, data[3] || 26)),
          Math.max(20, Math.min(100, data[4] || 22)),
          Math.max(15, Math.min(100, data[5] || 18)),
        ]);
      }, 150);
    } catch {
      // Ignore AudioContext restriction
    }
  }, []);

  const ensureMediaPermission = useCallback(
    async (targetMode: "text" | "voice" | "video", facing: "user" | "environment" = "user") => {
      setMediaError("");
      if (targetMode === "text") return null;
      try {
        const constraints: MediaStreamConstraints =
          targetMode === "voice"
            ? { audio: true, video: false }
            : { audio: true, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        localStreamRef.current = stream;
        if (localVideoRef.current && targetMode === "video") {
          localVideoRef.current.srcObject = stream;
        }
        if (targetMode === "voice") {
          startVoiceLevelMeter(stream);
        }
        setMicMuted(false);
        setCamOff(false);
        return stream;
      } catch {
        setMediaError(
          `Permission denied or hardware unavailable for ${targetMode} call. Check browser camera/microphone permissions.`
        );
        return null;
      }
    },
    [startVoiceLevelMeter]
  );

  const applyVideoQualityTier = useCallback(async (tier: "auto" | "hd" | "sd" | "low") => {
    setQualityTier(tier);
    if (!pcRef.current) return;
    const videoSender = pcRef.current.getSenders().find((s) => s.track?.kind === "video");
    if (!videoSender) return;
    try {
      const p = videoSender.getParameters();
      if (!p.encodings || p.encodings.length === 0) p.encodings = [{}];
      if (tier === "hd") {
        p.encodings[0].maxBitrate = 1_500_000;
        p.encodings[0].scaleResolutionDownBy = 1.0;
      } else if (tier === "sd") {
        p.encodings[0].maxBitrate = 600_000;
        p.encodings[0].scaleResolutionDownBy = 1.5;
      } else if (tier === "low") {
        p.encodings[0].maxBitrate = 220_000;
        p.encodings[0].scaleResolutionDownBy = 2.0;
      } else {
        delete p.encodings[0].maxBitrate;
        p.encodings[0].scaleResolutionDownBy = 1.0;
      }
      await videoSender.setParameters(p);
    } catch {
      // Browser may restrict runtime encoding tweaks on synthetic tracks
    }
  }, []);

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    while (pendingCandidatesRef.current.length > 0) {
      const cand = pendingCandidatesRef.current.shift();
      if (cand) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
    }
  }, []);

  const translateMsg = useCallback(async (msgId: string, body: string, targetOverride?: string) => {
    const dest = targetOverride || targetLangRef.current;
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, translating: true, translationNote: "" } : m)));
    try {
      const res = await apiFetch<{
        available: boolean;
        translated_text?: string;
        detected_language?: string;
        detail?: string;
      }>("/chat/translate/", {
        method: "POST",
        body: JSON.stringify({ body, target_lang: dest }),
      });
      const det = (res.detected_language || "en").toUpperCase();
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                translating: false,
                translated:
                  res.translated_text && res.translated_text !== body ? res.translated_text : undefined,
                translationNote: !res.available
                  ? res.detail || `Detected: ${det}`
                  : res.translated_text === body
                  ? `Detected: ${det} (Matches ${dest.toUpperCase()})`
                  : `Detected ${det} → ${dest.toUpperCase()} · Translated`,
              }
            : m
        )
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Translation provider unavailable.";
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, translating: false, translationNote: reason } : m))
      );
    }
  }, []);

  const startWebRTC = useCallback(
    async (match: MatchFoundPayload) => {
      if (match.mode === "text") return;
      // Preserve any early rtc.offer / ICE candidates that arrived just before match.found finished
      cleanupPeerConnection(true);

      let stream = localStreamRef.current;
      const tracksLive = Boolean(stream && stream.getTracks().length > 0 && stream.getTracks().every((t) => t.readyState === "live"));
      const hasMatchingKind =
        match.mode === "voice"
          ? Boolean(stream && stream.getAudioTracks().length > 0 && stream.getVideoTracks().length === 0)
          : Boolean(stream && stream.getVideoTracks().length > 0);
      if (!tracksLive || !hasMatchingKind) {
        stream = await ensureMediaPermission(match.mode, facingRef.current);
      }

      const pc = new RTCPeerConnection({ iceServers: match.rtc.ice_servers || [] });
      pcRef.current = pc;
      setIceStatus("checking");

      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream!));
      }

      pc.ontrack = (event) => {
        const streamObj = event.streams?.[0] ?? remoteStreamRef.current ?? new MediaStream();
        if (!streamObj.getTracks().some((t) => t.id === event.track.id)) {
          streamObj.addTrack(event.track);
        }
        attachRemoteMedia(streamObj, match.mode);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "rtc.ice_candidate",
              candidate: event.candidate.toJSON(),
            })
          );
        }
      };

      pc.oniceconnectionstatechange = async () => {
        const ice = pc.iceConnectionState;
        setIceStatus(ice);
        if (ice === "connected" || ice === "completed") {
          setRtcQuality((q) => ({ ...q, label: "Connected", statusCode: "good" }));
        } else if (ice === "disconnected") {
          setRtcQuality((q) => ({ ...q, label: "Reconnecting", statusCode: "reconnecting" }));
        } else if (ice === "failed" && wsRef.current?.readyState === WebSocket.OPEN) {
          setRtcQuality((q) => ({ ...q, label: "Weak / NAT retry", statusCode: "weak" }));
          try {
            pc.restartIce();
            if (match.rtc.role === "caller") {
              const offer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(offer);
              wsRef.current.send(JSON.stringify({ type: "rtc.offer", sdp: offer }));
            } else {
              wsRef.current.send(JSON.stringify({ type: "rtc.reconnect" }));
            }
          } catch {
            // Best-effort ICE restart
          }
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          setRtcQuality((q) => ({ ...q, label: "Connected", statusCode: "good" }));
        } else if (state === "connecting" || state === "disconnected") {
          setRtcQuality((q) => ({ ...q, label: "Reconnecting", statusCode: "reconnecting" }));
        }
      };

      metricReportTickRef.current = 0;
      statsIntervalRef.current = setInterval(async () => {
        if (!pcRef.current) return;
        try {
          const stats = await pcRef.current.getStats();
          let rttMs: number | null = null;
          let jitterMs = 0;
          let packetLossPct = 0;
          let bitrateKbps: number | null = null;
          let turnRelayUsed = false;

          stats.forEach((report) => {
            if (report.type === "candidate-pair" && report.state === "succeeded") {
              if (typeof report.currentRoundTripTime === "number") {
                rttMs = Math.round(report.currentRoundTripTime * 1000);
              }
              if (typeof report.availableOutgoingBitrate === "number") {
                bitrateKbps = Math.round(report.availableOutgoingBitrate / 1000);
              }
            }
            if (report.type === "local-candidate" && report.candidateType === "relay") {
              turnRelayUsed = true;
            }
            if (report.type === "inbound-rtp") {
              if (typeof report.jitter === "number") {
                jitterMs = Math.max(jitterMs, Math.round(report.jitter * 1000));
              }
              const lost = Number(report.packetsLost || 0);
              const rec = Number(report.packetsReceived || 0);
              if (lost + rec > 0) {
                packetLossPct = Math.round((lost / (lost + rec)) * 1000) / 10;
              }
            }
          });

          let statusCode = "good";
          let label = "Good connection";
          if (pcRef.current.connectionState === "disconnected" || pcRef.current.connectionState === "connecting") {
            statusCode = "reconnecting";
            label = "Reconnecting";
          } else if ((rttMs !== null && rttMs > 280) || packetLossPct > 4) {
            statusCode = "weak";
            label = "Weak connection";
          } else if (rttMs !== null && rttMs < 130 && packetLossPct < 1) {
            statusCode = "excellent";
            label = "Excellent connection";
          }
          setRtcQuality({ label, statusCode, rttMs });

          metricReportTickRef.current += 1;
          if (metricReportTickRef.current % 5 === 0 && activeSessionIdRef.current) {
            apiFetch("/chat/quality-metrics/", {
              method: "POST",
              body: JSON.stringify({
                session_id: activeSessionIdRef.current,
                rtt_ms: rttMs,
                packet_loss_pct: packetLossPct,
                jitter_ms: jitterMs,
                bitrate_kbps: bitrateKbps,
                turn_relay_used: turnRelayUsed,
                video_quality_tier: qualityTierRef.current,
                connection_status: statusCode,
              }),
            }).catch(() => {});
          }
        } catch {
          // Ignore transient stats read issues
        }
      }, 3000);

      if (match.rtc.role === "caller") {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: match.mode === "video",
        });
        await pc.setLocalDescription(offer);
        wsRef.current?.send(JSON.stringify({ type: "rtc.offer", sdp: offer }));
      } else if (pendingOfferRef.current) {
        const queuedOffer = pendingOfferRef.current;
        pendingOfferRef.current = null;
        await pc.setRemoteDescription(new RTCSessionDescription(queuedOffer));
        await flushPendingCandidates(pc);
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        wsRef.current?.send(JSON.stringify({ type: "rtc.answer", sdp: ans }));
      }
    },
    [cleanupPeerConnection, ensureMediaPermission, flushPendingCandidates]
  );

  const startWebRTCRef = useRef(startWebRTC);
  startWebRTCRef.current = startWebRTC;

  // Stable WebSocket connection keyed strictly to actorPublicId + recovery support
  const actorPublicId = actor?.public_id || "";
  const recoveryEnabled = actor?.preferences?.allow_reconnection !== false;

  useEffect(() => {
    if (!actorPublicId) return;
    let cancelled = false;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    async function connect() {
      if (cancelled) return;
      const wsUrl = await getAuthenticatedWebSocketUrl(recoveryEnabled);
      if (!wsUrl || cancelled) return;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        retryAttempt = 0;
        setWsStatus("connected");
        // Attempt graceful session recovery if connection momentarily dropped while matched
        if (matchStateRef.current === "matched" && activeSessionIdRef.current) {
          ws.send(JSON.stringify({ type: "session.resume", session_id: activeSessionIdRef.current }));
        }
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "presence.ping" }));
          }
        }, 20000);
      };

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (cancelled) return;
        if (retryAttempt < 5) {
          setWsStatus("reconnecting");
          const delayMs = Math.min(8000, 800 * Math.pow(2, retryAttempt));
          retryAttempt += 1;
          reconnectTimer = setTimeout(connect, delayMs);
        } else {
          setWsStatus("disconnected");
        }
      };

      ws.onmessage = async (evt) => {
        const data = JSON.parse(evt.data);
        switch (data.type) {
          case "presence.stats":
            setOnlineCount(data.online_total ?? 0);
            break;
          case "queue.joined":
            setMatchState("searching");
            break;
          case "queue.left":
            setMatchState("idle");
            break;
          case "match.found": {
            const payload = data as MatchFoundPayload;
            seenMsgIdsRef.current.clear();
            activeSessionIdRef.current = payload.session_id;
            setLastEndedSessionId(payload.session_id);
            setLastPeerAllowsFriends(Boolean(payload.peer.allows_friend_requests));
            setFriendStatus("");
            setFbSubmitted(false);
            setPeerReconnectingBanner("");
            setPeerMediaState({ micMuted: false, camOff: false });
            setMatchInfo(payload);
            setMatchState("matched");
            setIcebreakers(payload.icebreakers || []);
            setMessages([
              {
                id: `sys-${Date.now()}`,
                sender: "system",
                body: `Connected with ${payload.peer.alias} (${payload.peer.country}). ${tRef.current.chat.ephemeralNotice}`,
                sentAt: Date.now(),
              },
            ]);
            setWarningText("");
            setSafeBlur(true);
            setTimeout(() => setSafeBlur(false), 1500);
            playChime(740);
            await startWebRTCRef.current(payload);
            break;
          }
          case "chat.message": {
            const mid = data.message_id || `${Date.now()}`;
            if (seenMsgIdsRef.current.has(mid)) break;
            seenMsgIdsRef.current.add(mid);
            setMessages((prev) => [
              ...prev,
              {
                id: mid,
                sender: "peer",
                body: data.body,
                sentAt: data.sent_at || Date.now(),
              },
            ]);
            setPeerTyping(false);
            playChime(520);
            if (autoTranslateRef.current) {
              translateMsg(mid, data.body, targetLangRef.current);
            }
            break;
          }
          case "chat.delivered":
            setMessages((prev) =>
              prev.map((m) =>
                m.id === data.client_msg_id ? { ...m, id: data.message_id || m.id, delivered: true } : m
              )
            );
            break;
          case "chat.typing":
            setPeerTyping(Boolean(data.is_typing));
            break;
          case "chat.reaction":
            setMessages((prev) =>
              prev.map((m) => (m.id === data.target_msg_id ? { ...m, reaction: data.emoji } : m))
            );
            break;
          case "chat.moderation_warning":
            setWarningText(data.message || "Message blocked by safety rules.");
            break;
          case "session.peer_reconnecting":
            setPeerReconnectingBanner(
              `Partner connection interrupted — waiting up to ${data.timeout_seconds || 15}s to resume cleanly...`
            );
            break;
          case "session.resumed":
            setPeerReconnectingBanner("");
            setMessages((prev) => [
              ...prev,
              {
                id: `res-${Date.now()}`,
                sender: "system",
                body: "Connection recovered! Both participants are back in this session.",
                sentAt: Date.now(),
              },
            ]);
            if (pcRef.current && matchInfoRef.current?.rtc.role === "caller") {
              try {
                pcRef.current.restartIce();
                const offer = await pcRef.current.createOffer({ iceRestart: true });
                await pcRef.current.setLocalDescription(offer);
                ws.send(JSON.stringify({ type: "rtc.offer", sdp: offer }));
              } catch {
                // Best-effort ICE recovery on WebSocket resume
              }
            }
            break;
          case "session.peer_left":
          case "session.ended": {
            setPeerReconnectingBanner("");
            setPeerMediaState({ micMuted: false, camOff: false });
            cleanupPeerConnection(false);
            activeSessionIdRef.current = null;
            setPeerTyping(false);
            const peerLeft = data.type === "session.peer_left";
            if (peerLeft && autoMatchNextRef.current && ws.readyState === WebSocket.OPEN) {
              setMatchState("searching");
              setMessages([
                {
                  id: `end-${Date.now()}`,
                  sender: "system",
                  body: `${tRef.current.chat.peerLeft} Finding the next available online partner automatically...`,
                  sentAt: Date.now(),
                },
              ]);
              if (autoRequeueTimerRef.current) clearTimeout(autoRequeueTimerRef.current);
              autoRequeueTimerRef.current = setTimeout(() => {
                if (!cancelled && ws.readyState === WebSocket.OPEN && autoMatchNextRef.current) {
                  ws.send(
                    JSON.stringify({
                      type: "queue.join",
                      mode: modeRef.current,
                      discovery_mode: discoveryRef.current,
                      language: matchLangRef.current,
                      country: actorRef.current?.entitlement?.can_filter_country ? matchCountryRef.current : "any",
                      region: actorRef.current?.entitlement?.can_filter_region ? matchRegionRef.current : "any",
                      gender_filter: initialGender,
                      interests: interestsRef.current,
                      force_fresh: true,
                    })
                  );
                }
              }, 350);
            } else {
              setMatchState("ended");
              setMessages((prev) => [
                ...prev,
                {
                  id: `end-${Date.now()}`,
                  sender: "system",
                  body: peerLeft ? tRef.current.chat.peerLeft : "Session ended.",
                  sentAt: Date.now(),
                },
              ]);
            }
            break;
          }
          case "rtc.offer":
            if (data.sdp) {
              if (!pcRef.current) {
                pendingOfferRef.current = data.sdp;
              } else {
                await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
                await flushPendingCandidates(pcRef.current);
                const ans = await pcRef.current.createAnswer();
                await pcRef.current.setLocalDescription(ans);
                ws.send(JSON.stringify({ type: "rtc.answer", sdp: ans }));
              }
            }
            break;
          case "rtc.answer":
            if (pcRef.current && data.sdp) {
              await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
              await flushPendingCandidates(pcRef.current);
            }
            break;
          case "rtc.ice_candidate":
            if (data.candidate) {
              if (pcRef.current && pcRef.current.remoteDescription) {
                await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
              } else {
                pendingCandidatesRef.current.push(data.candidate);
              }
            }
            break;
          case "rtc.media_state":
            setPeerMediaState({
              micMuted: Boolean(data.mic_muted),
              camOff: Boolean(data.cam_off),
            });
            break;
          case "rtc.reconnect":
            if (pcRef.current) {
              try {
                pcRef.current.restartIce();
                const offer = await pcRef.current.createOffer({ iceRestart: true });
                await pcRef.current.setLocalDescription(offer);
                ws.send(JSON.stringify({ type: "rtc.offer", sdp: offer }));
              } catch {
                // Best-effort ICE restart
              }
            }
            break;
          case "error":
            setWarningText(data.message || "Action failed.");
            break;
        }
      };
    }

    connect();
    return () => {
      cancelled = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (autoRequeueTimerRef.current) clearTimeout(autoRequeueTimerRef.current);
      wsRef.current?.close();
      cleanupPeerConnection();
      stopLocalMedia();
    };
  }, [
    actorPublicId,
    recoveryEnabled,
    refreshActor,
    setOnlineCount,
    cleanupPeerConnection,
    stopLocalMedia,
    playChime,
    flushPendingCandidates,
    translateMsg,
  ]);

  // Opt-in browser Web Speech Live Captions (never active without explicit consent click)
  useEffect(() => {
    if (!captionsEnabled || matchState !== "matched" || mode === "text" || typeof window === "undefined") {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setLiveCaptionText("Live Speech Captions are not supported in this browser engine.");
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = lang || "en-US";
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rec.onresult = (event: any) => {
        const idx = event.results.length - 1;
        if (idx >= 0) {
          setLiveCaptionText(event.results[idx][0].transcript);
        }
      };
      rec.start();
      recognitionRef.current = rec;
    } catch {
      setLiveCaptionText("Speech caption listener paused.");
    }
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, [captionsEnabled, matchState, mode, lang]);

  const loadStarterCategory = async (category: string, refresh = false) => {
    setStarterCategory(category);
    const shared = (matchInfo?.peer.shared_interests || selectedInterests).join(",");
    try {
      const res = await apiFetch<{ suggestions: string[] }>(
        `/chat/icebreakers/?category=${encodeURIComponent(category)}&lang=${lang}&interests=${encodeURIComponent(shared)}&refresh=${refresh ? 1 : 0}`
      );
      setIcebreakers(res.suggestions || []);
    } catch {}
  };

  const joinQueue = useCallback(async () => {
    setWarningText("");
    setFriendStatus("");
    setFbSubmitted(false);
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWarningText("Still connecting to live matchmaking socket — please wait a second and try again.");
      return;
    }
    if (mode !== "text") {
      const cur = localStreamRef.current;
      const hasLiveTrack = Boolean(
        cur && cur.getTracks().length > 0 && cur.getTracks().every((tr) => tr.readyState === "live")
      );
      const hasMatchingKind =
        mode === "voice"
          ? Boolean(cur && cur.getAudioTracks().length > 0 && cur.getVideoTracks().length === 0)
          : Boolean(cur && cur.getVideoTracks().length > 0);
      if (!hasLiveTrack || !hasMatchingKind) {
        const stream = await ensureMediaPermission(mode, facingMode);
        if (!stream) return;
      }
    }
    setMessages([]);
    setMatchInfo(null);
    wsRef.current.send(
      JSON.stringify({
        type: "queue.join",
        mode,
        discovery_mode: discoveryMode,
        language: matchLang,
        country: actor?.entitlement?.can_filter_country ? matchCountry : "any",
        region: actor?.entitlement?.can_filter_region ? matchRegion : "any",
        gender_filter: initialGender,
        interests: selectedInterests,
        force_fresh: true,
      })
    );
    setMatchState("searching");
  }, [
    mode,
    discoveryMode,
    ensureMediaPermission,
    facingMode,
    matchLang,
    initialGender,
    selectedInterests,
    actor,
    matchCountry,
    matchRegion,
  ]);

  const handleNext = useCallback(async () => {
    cleanupPeerConnection();
    wsRef.current?.send(
      JSON.stringify({
        type: "chat.next",
        auto_requeue: true,
        mode,
        discovery_mode: discoveryMode,
        language: matchLang,
        country: actor?.entitlement?.can_filter_country ? matchCountry : "any",
        region: actor?.entitlement?.can_filter_region ? matchRegion : "any",
        gender_filter: initialGender,
        interests: selectedInterests,
      })
    );
    setMessages([]);
    setMatchInfo(null);
    setMatchState("searching");
    setEscConfirm(false);
  }, [
    cleanupPeerConnection,
    mode,
    discoveryMode,
    matchLang,
    initialGender,
    selectedInterests,
    actor,
    matchCountry,
    matchRegion,
  ]);

  const handleEnd = useCallback(() => {
    if (autoRequeueTimerRef.current) {
      clearTimeout(autoRequeueTimerRef.current);
      autoRequeueTimerRef.current = null;
    }
    cleanupPeerConnection(false);
    if (matchState === "searching") {
      wsRef.current?.send(JSON.stringify({ type: "queue.leave" }));
      setMatchState("idle");
      return;
    }
    if (autoMatchNext && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "chat.end",
          auto_requeue: true,
          mode,
          discovery_mode: discoveryMode,
          language: matchLang,
          country: actor?.entitlement?.can_filter_country ? matchCountry : "any",
          region: actor?.entitlement?.can_filter_region ? matchRegion : "any",
          gender_filter: initialGender,
          interests: selectedInterests,
        })
      );
      setMatchInfo(null);
      setMessages([
        {
          id: `auto-${Date.now()}`,
          sender: "system",
          body: "Ended current chat — automatically finding another online user... (Click Cancel Search to stop)",
          sentAt: Date.now(),
        },
      ]);
      setMatchState("searching");
    } else {
      wsRef.current?.send(JSON.stringify({ type: "chat.end" }));
      setMatchState("ended");
    }
  }, [
    cleanupPeerConnection,
    matchState,
    autoMatchNext,
    mode,
    discoveryMode,
    matchLang,
    actor,
    matchCountry,
    matchRegion,
    initialGender,
    selectedInterests,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && matchState === "matched") {
        if (escConfirm) {
          handleNext();
        } else {
          setEscConfirm(true);
          setTimeout(() => setEscConfirm(false), 1800);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [escConfirm, handleNext, matchState]);

  const sendMessage = (textToSend?: string) => {
    const body = (textToSend ?? draft).trim();
    if (!body || matchState !== "matched") return;
    const clientMsgId = `cm_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`;
    setMessages((prev) => [
      ...prev,
      { id: clientMsgId, sender: "me", body, sentAt: Date.now(), delivered: false },
    ]);
    wsRef.current?.send(
      JSON.stringify({ type: "chat.message", client_msg_id: clientMsgId, body })
    );
    if (!textToSend) setDraft("");
    setEmojiOpen(false);
    wsRef.current?.send(JSON.stringify({ type: "chat.typing", is_typing: false }));
  };

  const toggleMic = () => {
    const audioTracks = localStreamRef.current?.getAudioTracks() || [];
    const nextMuted = !micMuted;
    audioTracks.forEach((tr) => (tr.enabled = !nextMuted));
    setMicMuted(nextMuted);
    wsRef.current?.send(JSON.stringify({ type: "rtc.media_state", mic_muted: nextMuted, cam_off: camOff }));
  };

  const toggleCamera = () => {
    const videoTracks = localStreamRef.current?.getVideoTracks() || [];
    const nextOff = !camOff;
    videoTracks.forEach((tr) => (tr.enabled = !nextOff));
    setCamOff(nextOff);
    wsRef.current?.send(JSON.stringify({ type: "rtc.media_state", mic_muted: micMuted, cam_off: nextOff }));
  };

  const flipCamera = async () => {
    const nextFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);
    const stream = await ensureMediaPermission("video", nextFacing);
    if (stream && pcRef.current) {
      const newVideoTrack = stream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === "video");
      if (sender && newVideoTrack) {
        await sender.replaceTrack(newVideoTrack);
      }
    }
  };

  const handleBlock = async () => {
    if (!matchInfo) return;
    await apiFetch("/moderation/block/", {
      method: "POST",
      body: JSON.stringify({ session_id: matchInfo.session_id, reason: "Blocked by user" }),
    }).catch(() => {});
    cleanupPeerConnection();
    setMatchState("ended");
    setMessages((prev) => [
      ...prev,
      { id: `blk-${Date.now()}`, sender: "system", body: "Participant blocked. You will not be matched again.", sentAt: Date.now() },
    ]);
  };

  const sendPostChatFriendRequest = async () => {
    if (!lastEndedSessionId) return;
    try {
      await apiFetch("/community/friends/request/", {
        method: "POST",
        body: JSON.stringify({ session_id: lastEndedSessionId }),
      });
      setFriendStatus("Friend request sent cleanly (no personal contact info shared).");
    } catch (err) {
      setFriendStatus(err instanceof Error ? err.message : "Unable to send friend request.");
    }
  };

  const submitExperienceFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastEndedSessionId) return;
    await apiFetch("/chat/feedback/", {
      method: "POST",
      body: JSON.stringify({
        session_id: lastEndedSessionId,
        ...fbScores,
        comment: fbComment,
      }),
    }).catch(() => {});
    setFbSubmitted(true);
  };

  const togglePiP = async () => {
    if (remoteVideoRef.current && document.pictureInPictureEnabled) {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await remoteVideoRef.current.requestPictureInPicture();
      }
    }
  };

  const toggleFullscreen = async () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await stageRef.current.requestFullscreen();
    }
  };

  const qualityBadgeColor =
    rtcQuality.statusCode === "excellent"
      ? "text-emerald-400"
      : rtcQuality.statusCode === "good"
      ? "text-sky-400"
      : rtcQuality.statusCode === "weak"
      ? "text-amber-400"
      : "text-rose-400";

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="sr-only">Spokemint Live Random Chat Workspace</h1>
      <AgeGateModal
        open={Boolean(actor && !actor.age_eligible)}
        onApproved={(updatedActor) => setActor(updatedActor)}
        onLeave={() => router.push("/")}
      />

      <ReportModal
        open={reportOpen}
        sessionId={matchInfo?.session_id || null}
        onClose={() => setReportOpen(false)}
        onSubmitted={() => {
          setReportOpen(false);
          cleanupPeerConnection();
          setMatchState("ended");
          setMessages((prev) => [
            ...prev,
            {
              id: `rep-${Date.now()}`,
              sender: "system",
              body: "Report submitted and participant blocked. Moderators have been notified.",
              sentAt: Date.now(),
            },
          ]);
        }}
      />

      {captionsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="glass-panel max-w-md rounded-3xl p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <Captions className="h-5 w-5 text-sky-400" />
              <span>Optional Live Speech Captions</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Live speech captions use your browser&apos;s Speech Recognition API locally/via browser speech service
              to display temporary text captions on screen. <strong>Spokemint never records or archives audio by default.</strong>
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCaptionsModalOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setCaptionsEnabled(true);
                  setCaptionsModalOpen(false);
                  await apiFetch("/auth/preferences/", {
                    method: "PATCH",
                    body: JSON.stringify({ speech_captions_consent: true }),
                  }).catch(() => {});
                }}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white"
              >
                I Consent · Enable Captions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOP CONTROL BAR */}
      <div className="glass-panel rounded-2xl p-3 sm:p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["text", "voice", "video"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={matchState === "searching" || matchState === "matched"}
              onClick={() => {
                if (m !== mode) {
                  stopLocalMedia();
                }
                setMode(m);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize transition disabled:opacity-50 ${
                mode === m
                  ? "bg-gradient-to-r from-sky-500 to-purple-600 text-white"
                  : "border border-slate-300 dark:border-slate-700"
              }`}
            >
              {m}
            </button>
          ))}

          <select
            aria-label="Discovery strategy"
            disabled={matchState === "searching" || matchState === "matched"}
            value={discoveryMode}
            onChange={(e) => setDiscoveryMode(e.target.value as typeof discoveryMode)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="random">Random Discovery</option>
            <option value="shared_interests">Shared Interests</option>
            <option value="language_exchange">Language Exchange</option>
          </select>

          <select
            aria-label="Match language preference"
            disabled={matchState === "searching" || matchState === "matched"}
            value={matchLang}
            onChange={(e) => setMatchLang(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
          >
            <option value="any">Any Language</option>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeName}
              </option>
            ))}
          </select>

          <span
            className={`ml-1 inline-flex items-center gap-1.5 text-xs font-semibold ${
              wsStatus === "connected" ? "text-emerald-400" : "text-amber-400"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-current" />
            {wsStatus}
          </span>

          {actor?.entitlement?.can_filter_country && (
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-sky-400" />
              <select
                aria-label="Country preference"
                disabled={matchState === "searching" || matchState === "matched"}
                value={matchCountry}
                onChange={(e) => setMatchCountry(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
              >
                <option value="any">Any Country</option>
                {(bootstrap?.countries || []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Region preference"
                disabled={matchState === "searching" || matchState === "matched"}
                value={matchRegion}
                onChange={(e) => setMatchRegion(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
              >
                <option value="any">Any Region</option>
                {(bootstrap?.regions || []).map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoMatchNext((v) => !v)}
            aria-label="Toggle automatic next user on end"
            className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              autoMatchNext
                ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300"
                : "border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400"
            }`}
            title="Automatically match the next online user when a chat/call ends"
          >
            {autoMatchNext ? "Auto-Next: ON" : "Auto-Next: OFF"}
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label="Toggle notification chimes"
            className="rounded-xl border border-slate-300 dark:border-slate-700 p-2 text-xs"
            title="Toggle chimes"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {matchState === "idle" || matchState === "ended" ? (
            <button
              type="button"
              disabled={wsStatus !== "connected"}
              onClick={joinQueue}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-sky-500/20 disabled:opacity-50 cursor-pointer"
            >
              {mode === "text" ? (
                <MessageSquare className="h-3.5 w-3.5" />
              ) : mode === "voice" ? (
                <Mic className="h-3.5 w-3.5" />
              ) : (
                <Video className="h-3.5 w-3.5" />
              )}
              <span>
                {matchState === "ended"
                  ? mode === "text"
                    ? "Find New Text Match"
                    : mode === "voice"
                    ? "Find New Voice Call"
                    : "Find New Video Call"
                  : mode === "text"
                  ? "Start Text Chat"
                  : mode === "voice"
                  ? "Start Voice Call"
                  : "Start Video Call"}
              </span>
            </button>
          ) : matchState === "searching" ? (
            <button
              type="button"
              onClick={handleEnd}
              className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-400"
            >
              {t.chat.cancelSearch}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2 text-xs font-bold text-white"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>{escConfirm ? "Press Esc again" : t.chat.next}</span>
              </button>
              <button
                type="button"
                onClick={handleEnd}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/60 bg-rose-500/15 hover:bg-rose-600 text-rose-500 dark:text-rose-200 hover:text-white px-3.5 py-2 text-xs font-bold transition cursor-pointer"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>
                  {mode === "text" ? "End Text" : mode === "voice" ? "End Voice" : "End Video"}
                </span>
              </button>
              <button
                type="button"
                onClick={handleBlock}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 px-3 py-2 text-xs font-semibold text-amber-400 hover:bg-amber-500/10"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>{t.chat.block}</span>
              </button>
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600/90 hover:bg-rose-500 px-3 py-2 text-xs font-semibold text-white"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{t.chat.report}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Topic selector chips while idle */}
      {(matchState === "idle" || matchState === "ended") && (bootstrap?.interests || []).length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1">Interests:</span>
          {(bootstrap?.interests || []).map((tag) => {
            const on = selectedInterests.includes(tag.code);
            return (
              <button
                key={tag.code}
                type="button"
                onClick={() =>
                  setSelectedInterests((prev) =>
                    prev.includes(tag.code) ? prev.filter((x) => x !== tag.code) : prev.length < 8 ? [...prev, tag.code] : prev
                  )
                }
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  on
                    ? "bg-sky-500 text-white"
                    : "border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                }`}
              >
                #{tag.label}
              </button>
            );
          })}
        </div>
      )}

      {peerReconnectingBanner && (
        <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
          {peerReconnectingBanner}
        </div>
      )}

      {mediaError && (
        <div role="alert" className="mb-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-400">
          {mediaError}
        </div>
      )}

      {/* MAIN STAGE GRID */}
      <div className={`grid gap-4 ${mode === "text" ? "lg:grid-cols-1" : "lg:grid-cols-12"}`}>
        {mode !== "text" && (
          <div
            ref={stageRef}
            className="lg:col-span-7 relative rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden min-h-[380px] sm:min-h-[480px] flex flex-col items-center justify-center text-white"
          >
            <audio ref={remoteAudioRef} autoPlay playsInline />

            {mode === "video" ? (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className={`absolute inset-0 h-full w-full object-cover transition duration-500 ${
                    safeBlur && matchState === "matched" ? "blur-xl scale-105" : ""
                  }`}
                />
                {matchState === "matched" && !remoteVideoReady && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-slate-950/75 backdrop-blur-sm space-y-3">
                    <div className="h-10 w-10 rounded-full border-3 border-sky-400/30 border-t-sky-400 animate-spin" />
                    <p className="text-sm font-bold text-white">
                      {iceStatus === "failed"
                        ? "Direct P2P video blocked on this network"
                        : `Connecting partner video... (${iceStatus})`}
                    </p>
                    <p className="text-[11px] text-slate-300 max-w-xs">
                      {iceStatus === "failed"
                        ? "Strict cellular/firewall NAT detected. Configure TURN_URLS in backend .env for 4G/5G relay or tap Retry below."
                        : "Waiting for partner camera stream & WebRTC ICE negotiation..."}
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!pcRef.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
                        try {
                          pcRef.current.restartIce();
                          if (matchInfoRef.current?.rtc.role === "caller") {
                            const offer = await pcRef.current.createOffer({ iceRestart: true });
                            await pcRef.current.setLocalDescription(offer);
                            wsRef.current.send(JSON.stringify({ type: "rtc.offer", sdp: offer }));
                          } else {
                            wsRef.current.send(JSON.stringify({ type: "rtc.reconnect" }));
                          }
                        } catch {}
                      }}
                      className="rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-1.5 text-xs font-bold text-white"
                    >
                      Retry Video
                    </button>
                  </div>
                )}
                {autoplayBlocked && matchState === "matched" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (remoteVideoRef.current) {
                        remoteVideoRef.current.muted = false;
                        await remoteVideoRef.current.play().catch(() => {});
                      }
                      if (remoteAudioRef.current) {
                        remoteAudioRef.current.muted = false;
                        await remoteAudioRef.current.play().catch(() => {});
                      }
                      setAutoplayBlocked(false);
                    }}
                    className="absolute top-4 left-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-lg animate-pulse"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Tap to Unmute Partner
                  </button>
                )}
                {matchState !== "matched" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#070d20] to-[#111738]">
                    {matchState === "searching" ? (
                      <div className="space-y-3">
                        <div className="mx-auto h-16 w-16 rounded-full border-4 border-sky-400/30 border-t-sky-400 animate-spin" />
                        <p className="text-base font-bold">{t.chat.searchingTitle}</p>
                        <p className="text-xs text-slate-400">
                          Mode: {mode.toUpperCase()} · {discoveryMode.replace("_", " ")}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3 max-w-sm">
                        <Video className="mx-auto h-12 w-12 text-sky-400" />
                        <p className="text-lg font-bold">{t.chat.readyTitle}</p>
                        <p className="text-xs text-slate-400">
                          Click Start Video Call to grant camera/mic permission and connect with a verified 18+ peer.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <div className="absolute bottom-20 right-4 z-10 w-32 sm:w-44 aspect-video rounded-2xl overflow-hidden border border-white/20 bg-slate-900 shadow-2xl">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`h-full w-full object-cover scale-x-[-1] ${camOff ? "hidden" : ""}`}
                  />
                  {camOff && (
                    <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                      Camera Off
                    </div>
                  )}
                </div>
                {matchState === "matched" && (peerMediaState.micMuted || peerMediaState.camOff) && (
                  <div className="absolute top-4 right-4 z-20 flex flex-wrap gap-1.5">
                    {peerMediaState.micMuted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/85 border border-rose-400/40 px-2.5 py-1 text-[11px] font-semibold text-rose-300">
                        <MicOff className="h-3 w-3" /> Partner Muted
                      </span>
                    )}
                    {peerMediaState.camOff && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/85 border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                        <CameraOff className="h-3 w-3" /> Partner Camera Off
                      </span>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center space-y-5 bg-gradient-to-br from-[#070d20] to-[#181236] w-full h-full">
                <div className="flex items-end gap-2 h-16">
                  {audioBars.map((h, i) => (
                    <div
                      key={i}
                      style={{ height: `${matchState === "matched" && !micMuted ? h : 22}%` }}
                      className="w-2.5 rounded-full bg-gradient-to-t from-teal-400 via-sky-400 to-purple-500 transition-all duration-150"
                    />
                  ))}
                </div>
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-tr from-sky-500/30 to-purple-500/40 border border-sky-400/40">
                  <Mic className="h-10 w-10 text-sky-300" />
                </div>
                <div>
                  <h2 className="text-xl font-bold">
                    {matchState === "matched"
                      ? `${t.chat.connectedWith} ${matchInfo?.peer.alias}`
                      : matchState === "searching"
                      ? t.chat.searchingTitle
                      : t.chat.readyTitle}
                  </h2>
                  <p className={`text-xs mt-1 ${qualityBadgeColor}`}>
                    {matchState === "matched" ? `${rtcQuality.label} (ICE: ${iceStatus})` : rtcQuality.label}
                  </p>
                  {matchState === "matched" && peerMediaState.micMuted && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                      <MicOff className="h-3 w-3" /> Partner Microphone Muted
                    </p>
                  )}
                </div>
                {autoplayBlocked && matchState === "matched" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (remoteAudioRef.current) {
                        remoteAudioRef.current.muted = false;
                        await remoteAudioRef.current.play().catch(() => {});
                      }
                      setAutoplayBlocked(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg animate-pulse"
                  >
                    <Volume2 className="h-4 w-4" /> Tap to Hear Partner Voice
                  </button>
                )}
                {matchState === "matched" && iceStatus !== "connected" && iceStatus !== "completed" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!pcRef.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
                      try {
                        pcRef.current.restartIce();
                        if (matchInfoRef.current?.rtc.role === "caller") {
                          const offer = await pcRef.current.createOffer({ iceRestart: true });
                          await pcRef.current.setLocalDescription(offer);
                          wsRef.current.send(JSON.stringify({ type: "rtc.offer", sdp: offer }));
                        } else {
                          wsRef.current.send(JSON.stringify({ type: "rtc.reconnect" }));
                        }
                      } catch {}
                    }}
                    className="rounded-xl border border-sky-400/50 bg-sky-500/20 px-3.5 py-1.5 text-xs font-bold text-sky-300"
                  >
                    Retry Voice Audio
                  </button>
                )}
              </div>
            )}

            {captionsEnabled && liveCaptionText && (
              <div className="absolute bottom-20 left-4 max-w-md rounded-xl bg-slate-950/85 border border-white/15 px-3 py-1.5 text-xs text-white">
                {liveCaptionText}
              </div>
            )}

            {/* Media Control Dock */}
            <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 rounded-full bg-slate-900/85 backdrop-blur-md px-3 py-1.5 text-[11px] border border-white/10">
                <Activity className={`h-3.5 w-3.5 ${qualityBadgeColor}`} />
                <span className={qualityBadgeColor}>{rtcQuality.label}</span>
                {mode === "video" && (
                  <select
                    aria-label="Adaptive video quality"
                    value={qualityTier}
                    onChange={(e) => applyVideoQualityTier(e.target.value as typeof qualityTier)}
                    className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 border border-white/10"
                  >
                    <option value="auto">Auto Quality</option>
                    <option value="hd">HD 720p</option>
                    <option value="sd">SD 480p</option>
                    <option value="low">Data Saver</option>
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => (captionsEnabled ? setCaptionsEnabled(false) : setCaptionsModalOpen(true))}
                  aria-label="Toggle speech captions"
                  className={`rounded-full p-2.5 backdrop-blur-md border ${
                    captionsEnabled ? "bg-sky-600 border-sky-400" : "bg-slate-900/80 border-white/15"
                  }`}
                  title="Live Speech Captions (Opt-in)"
                >
                  <Captions className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
                  className={`rounded-full p-2.5 backdrop-blur-md border ${
                    micMuted ? "bg-rose-600 border-rose-500" : "bg-slate-900/80 border-white/15"
                  }`}
                  title="Mute / Unmute"
                >
                  {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                {mode === "video" && (
                  <>
                    <button
                      type="button"
                      onClick={toggleCamera}
                      aria-label={camOff ? "Turn camera on" : "Turn camera off"}
                      className={`rounded-full p-2.5 backdrop-blur-md border ${
                        camOff ? "bg-rose-600 border-rose-500" : "bg-slate-900/80 border-white/15"
                      }`}
                      title="Camera On/Off"
                    >
                      {camOff ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={flipCamera}
                      aria-label="Switch front or rear camera"
                      className="rounded-full bg-slate-900/80 border border-white/15 p-2.5 backdrop-blur-md"
                      title="Switch Front/Rear Camera"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSafeBlur((v) => !v)}
                      aria-label="Toggle privacy blur"
                      className="rounded-full bg-slate-900/80 border border-white/15 p-2.5 backdrop-blur-md"
                      title="Toggle Safe Blur"
                    >
                      {safeBlur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={togglePiP}
                      aria-label="Toggle picture in picture"
                      className="hidden sm:inline-flex rounded-full bg-slate-900/80 border border-white/15 p-2.5 backdrop-blur-md"
                      title="Picture in Picture"
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      aria-label="Toggle fullscreen"
                      className="rounded-full bg-slate-900/80 border border-white/15 p-2.5 backdrop-blur-md"
                      title="Fullscreen"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </button>
                  </>
                )}
                {matchState === "matched" && (
                  <>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-1 rounded-full bg-sky-500 hover:bg-sky-400 px-3 py-2 text-[11px] font-bold text-white shadow-lg"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Next</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleEnd}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-600 hover:bg-rose-500 px-3 py-2 text-[11px] font-bold text-white shadow-lg"
                    >
                      <PhoneOff className="h-3.5 w-3.5" />
                      <span>{mode === "voice" ? "End Voice" : "End Video"}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TEXT CHAT PANEL */}
        <div
          className={`${
            mode === "text" ? "max-w-4xl mx-auto w-full" : "lg:col-span-5"
          } glass-panel rounded-3xl flex flex-col h-[540px] overflow-hidden relative`}
        >
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-sky-400" />
              <span className="text-sm font-bold">
                {matchState === "matched" && matchInfo
                  ? `${t.chat.connectedWith} ${matchInfo.peer.alias} (${matchInfo.peer.country})`
                  : matchState === "searching"
                  ? t.chat.searchingTitle
                  : t.chat.readyTitle}
              </span>
              {matchInfo?.peer.verified_contact && (
                <span title="Peer verified reachable contact email/phone (Not government ID verification)">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                </span>
              )}
              {matchInfo?.peer.is_premium && <Sparkles className="h-3.5 w-3.5 text-amber-400" />}
            </div>

            {/* Translation & Starter Controls */}
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  const nextOn = !autoTranslateIncoming;
                  setAutoTranslateIncoming(nextOn);
                  if (nextOn) {
                    messages
                      .filter((m) => m.sender === "peer" && !m.translated)
                      .slice(-8)
                      .forEach((m) => translateMsg(m.id, m.body, targetLang));
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-semibold ${
                  autoTranslateIncoming
                    ? "border-sky-400 bg-sky-500/15 text-sky-400"
                    : "border-slate-300 dark:border-slate-700 text-slate-400"
                }`}
                title="Auto-translate incoming text"
              >
                <Languages className="h-3 w-3" />
                <span>{autoTranslateIncoming ? "Translate ON" : "Translate"}</span>
              </button>
              <select
                aria-label="Translation target language"
                value={targetLang}
                onChange={(e) => {
                  const nextLang = e.target.value;
                  setTargetLang(nextLang);
                  if (autoTranslateIncoming) {
                    messages
                      .filter((m) => m.sender === "peer")
                      .slice(-8)
                      .forEach((m) => translateMsg(m.id, m.body, nextLang));
                  }
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px]"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code.toUpperCase()}
                  </option>
                ))}
              </select>
              {matchState === "matched" && (
                <button
                  type="button"
                  onClick={() => setStarterOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-purple-400/40 bg-purple-500/10 px-2 py-1 text-purple-400 font-semibold"
                  title="AI Conversation Starter Suggestions"
                >
                  <Lightbulb className="h-3 w-3" />
                  <span>Ideas</span>
                </button>
              )}
            </div>
          </div>

          {matchState === "matched" && matchInfo?.peer.bio && (
            <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-1.5 text-[11px] text-slate-400">
              Bio: {matchInfo.peer.bio}
            </div>
          )}

          {/* Categorized AI Conversation Starter Drawer */}
          {starterOpen && matchState === "matched" && (
            <div className="border-b border-slate-200 dark:border-slate-800 p-3 bg-slate-100/80 dark:bg-slate-900/40 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <select
                  aria-label="Starter topic category"
                  value={starterCategory}
                  onChange={(e) => loadStarterCategory(e.target.value, false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-slate-100"
                >
                  <option value="opening">Opening Icebreakers</option>
                  <option value="travel">Travel Questions</option>
                  <option value="gaming">Gaming & Esports</option>
                  <option value="language_learning">Language Learning</option>
                  <option value="music">Music & Audio</option>
                  <option value="technology">Technology</option>
                  <option value="entertainment">Movies & Shows</option>
                  <option value="follow_ups">Follow-up Questions</option>
                </select>
                <button
                  type="button"
                  onClick={() => loadStarterCategory(starterCategory, true)}
                  className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
              </div>
              <div className="flex flex-col gap-1.5">
                {icebreakers.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      setDraft(prompt);
                      setStarterOpen(false);
                    }}
                    className="text-left rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400">
                Optional suggestion: clicking inserts text into your draft box — nothing sends automatically.
              </p>
            </div>
          )}

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 && matchState !== "ended" && (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 space-y-2">
                <p>{t.chat.ephemeralNotice}</p>
                {matchState === "searching" && (
                  <p className="text-sky-400 animate-pulse">{t.chat.searchingTitle}</p>
                )}
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.sender === "me"
                    ? "items-end"
                    : m.sender === "peer"
                    ? "items-start"
                    : "items-center"
                }`}
              >
                {m.sender === "system" ? (
                  <span className="rounded-full bg-slate-200/60 dark:bg-slate-800/80 px-3 py-1 text-[11px] text-slate-500 dark:text-slate-400 text-center">
                    {m.body}
                  </span>
                ) : (
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                      m.sender === "me"
                        ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white"
                        : "bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    }`}
                  >
                    <p className="break-words">{m.body}</p>
                    {m.translating && (
                      <p className="mt-1 text-[11px] opacity-70 animate-pulse">Translating...</p>
                    )}
                    {m.translated && (
                      <p className="mt-1 border-t border-white/15 pt-1 text-xs opacity-85">
                        {m.translated}
                      </p>
                    )}
                    {m.translationNote && (
                      <p className={`mt-1 text-[10px] ${m.sender === "me" ? "text-amber-200" : "text-amber-700 dark:text-amber-300"}`}>
                        {m.translationNote}
                      </p>
                    )}
                    <div className="mt-1 flex items-center justify-end gap-2 text-[10px] opacity-70">
                      {m.reaction && <span>{m.reaction}</span>}
                      <span>{new Date(m.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                      {m.sender === "me" && <span>{m.delivered ? "✓✓" : "✓"}</span>}
                    </div>
                    {m.sender === "peer" && (
                      <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                        {["❤️", "😂", "👍"].map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              wsRef.current?.send(
                                JSON.stringify({ type: "chat.reaction", target_msg_id: m.id, emoji: em })
                              );
                              setMessages((prev) =>
                                prev.map((x) => (x.id === m.id ? { ...x, reaction: em } : x))
                              );
                            }}
                            className="hover:scale-125 transition"
                          >
                            {em}
                          </button>
                        ))}
                        <button
                          type="button"
                          aria-label="Translate message"
                          onClick={() => translateMsg(m.id, m.body)}
                          className="ml-1 inline-flex items-center gap-0.5 opacity-70 hover:opacity-100"
                          title="Translate"
                        >
                          <Languages className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            {peerTyping && (
              <div className="text-xs italic text-sky-400">
                {matchInfo?.peer.alias} {t.chat.typing}
              </div>
            )}

            {/* Post-Chat Consented Reconnect & Quick Experience Feedback */}
            {matchState !== "matched" && lastEndedSessionId && (
              <div className="rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-900/70 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">Post-Chat Reconnect & Feedback</span>
                  {actor?.actor_type === "registered" && lastPeerAllowsFriends && (
                    <button
                      type="button"
                      onClick={sendPostChatFriendRequest}
                      className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 font-bold text-white"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Add Friend
                    </button>
                  )}
                </div>
                {friendStatus && <p className="text-emerald-400 font-medium">{friendStatus}</p>}
                {fbSubmitted ? (
                  <p className="text-emerald-400 font-semibold">Thank you! Your session rating helps improve quality and safety.</p>
                ) : (
                  <form onSubmit={submitExperienceFeedback} className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["connection_quality", "Connection"],
                          ["match_relevance", "Relevance"],
                          ["ease_of_use", "Ease of Use"],
                          ["safety_experience", "Safety"],
                        ] as const
                      ).map(([field, label]) => (
                        <label key={field} className="flex items-center justify-between gap-1 rounded-lg bg-white/80 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 px-2 py-1">
                          <span>{label}</span>
                          <select
                            value={fbScores[field]}
                            onChange={(e) => setFbScores((s) => ({ ...s, [field]: Number(e.target.value) }))}
                            className="bg-transparent font-bold text-amber-500 dark:text-amber-400"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n} className="bg-white dark:bg-slate-900">
                                {n} ★
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Optional feedback..."
                        value={fbComment}
                        onChange={(e) => setFbComment(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 font-bold text-white"
                      >
                        <Star className="h-3 w-3" /> Rate
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {warningText && (
            <div role="alert" className="mx-4 mb-2 rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
              {warningText}
            </div>
          )}

          {emojiOpen && (
            <div className="mx-4 mb-2 flex flex-wrap gap-1.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-xl">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setDraft((d) => `${d}${em}`)}
                  className="rounded-lg px-2 py-1 text-base hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="border-t border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
          >
            <button
              type="button"
              disabled={matchState !== "matched"}
              aria-label="Open emoji picker"
              onClick={() => setEmojiOpen((v) => !v)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 p-2.5 disabled:opacity-40"
            >
              <Smile className="h-4 w-4 text-amber-400" />
            </button>
            <input
              type="text"
              disabled={matchState !== "matched"}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                wsRef.current?.send(
                  JSON.stringify({ type: "chat.typing", is_typing: Boolean(e.target.value.trim()) })
                );
              }}
              placeholder={t.chat.typePlaceholder}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={matchState !== "matched" || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">{t.chat.send}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm">Loading Spokemint studio...</div>}>
      <ChatWorkspaceInner />
    </Suspense>
  );
}
