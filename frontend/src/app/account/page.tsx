"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  CheckCircle2,
  Copy,
  Gift,
  HelpCircle,
  KeyRound,
  Lock,
  LogOut,
  Phone,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useSpokemint } from "@/components/SpokemintProvider";
import { apiFetch, clearCredentials } from "@/services/api";

const AVATAR_PRESETS = ["mint", "orbit", "spark", "wave", "atlas", "nova"];

export default function AccountPage() {
  const router = useRouter();
  const { actor, setActor, refreshActor, bootstrap, setThemeAccent } = useSpokemint();
  const [tab, setTab] = useState<"profile" | "security" | "growth" | "support">("profile");

  // Profile & Privacy controls
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarKey, setAvatarKey] = useState("mint");
  const [declaredGender, setDeclaredGender] = useState("unspecified");
  const [countryCode, setCountryCode] = useState("US");
  const [countryVisibility, setCountryVisibility] = useState<"public" | "region_only" | "hidden">("public");
  const [profileVisibility, setProfileVisibility] = useState<"everyone" | "friends_only" | "minimal">("everyone");
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [prefMode, setPrefMode] = useState<"text" | "voice" | "video">("video");
  const [discoveryMode, setDiscoveryMode] = useState<"random" | "shared_interests" | "language_exchange">("random");
  const [safeBlur, setSafeBlur] = useState(true);
  const [soundEffects, setSoundEffects] = useState(true);
  const [allowFriends, setAllowFriends] = useState(true);
  const [allowReconnect, setAllowReconnect] = useState(true);
  const [langVisible, setLangVisible] = useState(true);
  const [imageSafetyConsent, setImageSafetyConsent] = useState(false);
  const [themePref, setThemePref] = useState("dark");

  // Security Center, Phone Verification & Password Change
  const [phoneNum, setPhoneNum] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [secEvents, setSecEvents] = useState<Array<{ id: string; event_type: string; summary: string; severity: string; created_at: string }>>([]);

  // Growth: Achievements & Referrals
  const [achievements, setAchievements] = useState<{
    unlocked_count: number;
    total_count: number;
    achievements: Array<{ badge_code: string; title: string; description: string; progress: number; target: number; unlocked: boolean }>;
    daily_challenges: Array<{ id: string; title: string; description: string; completed: boolean }>;
  } | null>(null);
  const [referralData, setReferralData] = useState<{
    code: string;
    share_path: string;
    matching_credits: number;
    total_invites: number;
    qualified_invites: number;
    referrals: Array<{ id: string; referred_handle: string; status: string; fraud_reason: string }>;
  } | null>(null);

  // Support Tickets, Blocks, Payments & Appeals
  const [tickets, setTickets] = useState<Array<{ id: string; ticket_code: string; category: string; subject: string; status: string; admin_response: string }>>([]);
  const [tkCat, setTkCat] = useState("general");
  const [tkSubject, setTkSubject] = useState("");
  const [tkMsg, setTkMsg] = useState("");
  const [blocks, setBlocks] = useState<Array<{ id: string; reason: string; created_at: string }>>([]);
  const [payments, setPayments] = useState<Array<{ id: string; order_id: string; plan_code: string; amount_paise: number; status: string }>>([]);
  const [sessions, setSessions] = useState<Array<{ jti: string; created_at: string; expires_at: string }>>([]);
  const [appealText, setAppealText] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!actor) return;
    setDisplayName(actor.profile.display_name);
    setBio(actor.profile.bio || "");
    setAvatarKey(actor.profile.avatar_key || "mint");
    setDeclaredGender(actor.profile.declared_gender);
    setCountryCode(actor.profile.country_code);
    setCountryVisibility(actor.profile.country_visibility || "public");
    setProfileVisibility(actor.profile.profile_visibility || "everyone");
    setSelectedInterests(actor.profile.interests || []);
    setPrefMode(actor.preferences.preferred_mode);
    setDiscoveryMode(actor.preferences.discovery_mode || "random");
    setSafeBlur(actor.preferences.safe_video_blur);
    setSoundEffects(actor.preferences.sound_effects);
    setAllowFriends(actor.preferences.allow_friend_requests !== false);
    setAllowReconnect(actor.preferences.allow_reconnection !== false);
    setLangVisible(actor.preferences.language_visibility !== false);
    setImageSafetyConsent(Boolean(actor.preferences.image_safety_consent));
    setThemePref(actor.preferences.theme_preference || "dark");
  }, [actor]);

  useEffect(() => {
    apiFetch<{ blocks: typeof blocks }>("/moderation/blocks/").then((d) => setBlocks(d.blocks)).catch(() => {});
    apiFetch<{ payments: typeof payments }>("/payments/history/").then((d) => setPayments(d.payments)).catch(() => {});
    apiFetch<NonNullable<typeof achievements>>("/community/achievements/").then(setAchievements).catch(() => {});
    apiFetch<{ tickets: typeof tickets }>("/core/support-tickets/").then((d) => setTickets(d.tickets || [])).catch(() => {});

    if (actor?.actor_type === "registered") {
      apiFetch<{ sessions: typeof sessions }>("/auth/sessions/").then((d) => setSessions(d.sessions)).catch(() => {});
      apiFetch<{ events: typeof secEvents }>("/auth/security-events/").then((d) => setSecEvents(d.events || [])).catch(() => {});
      apiFetch<NonNullable<typeof referralData>>("/community/referrals/").then(setReferralData).catch(() => {});
    }
  }, [actor?.actor_type]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const updated = await apiFetch<typeof actor>("/auth/me/", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: displayName,
          bio,
          avatar_key: avatarKey,
          declared_gender: declaredGender,
          country_code: countryCode,
          country_visibility: countryVisibility,
          profile_visibility: profileVisibility,
          interests: selectedInterests,
        }),
      });
      setActor(updated);
      setMsg("Profile & visibility settings saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save profile.");
    }
  };

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const updated = await apiFetch<typeof actor>("/auth/preferences/", {
        method: "PATCH",
        body: JSON.stringify({
          preferred_mode: prefMode,
          discovery_mode: discoveryMode,
          safe_video_blur: safeBlur,
          sound_effects: soundEffects,
          allow_friend_requests: allowFriends,
          allow_reconnection: allowReconnect,
          language_visibility: langVisible,
          image_safety_consent: imageSafetyConsent,
          theme_preference: themePref,
        }),
      });
      setActor(updated);
      setThemeAccent(themePref);
      setMsg("Preferences & theme updated.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update preferences.");
    }
  };

  const requestPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<{ sent: boolean; last4: string; debug_otp?: string }>("/auth/phone/request-otp/", {
        method: "POST",
        body: JSON.stringify({ phone_number: phoneNum }),
      });
      setOtpSent(true);
      setMsg(res.debug_otp ? `OTP generated (dev debug: ${res.debug_otp})` : `OTP sent to phone ending in ${res.last4}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Phone OTP request failed.");
    }
  };

  const verifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await apiFetch("/auth/phone/verify-otp/", {
        method: "POST",
        body: JSON.stringify({ otp: otpInput }),
      });
      setOtpSent(false);
      setOtpInput("");
      await refreshActor();
      setMsg("Optional phone contact verified!");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Incorrect OTP.");
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await apiFetch("/auth/password/change/", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setMsg("Password changed securely.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not change password.");
    }
  };

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<{ ticket_code: string }>("/core/support-tickets/", {
        method: "POST",
        body: JSON.stringify({ category: tkCat, subject: tkSubject, message: tkMsg, email: actor?.email || "guest@spokemint.chat" }),
      });
      setTkSubject("");
      setTkMsg("");
      setMsg(`Support ticket ${res.ticket_code} submitted!`);
      const fresh = await apiFetch<{ tickets: typeof tickets }>("/core/support-tickets/");
      setTickets(fresh.tickets || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to submit ticket.");
    }
  };

  const requestRefund = async (orderId: string) => {
    setErr("");
    setMsg("");
    try {
      await apiFetch("/payments/refund-request/", { method: "POST", body: JSON.stringify({ order_id: orderId }) });
      setPayments((prev) => prev.map((p) => (p.order_id === orderId ? { ...p, status: "refund_requested" } : p)));
      setMsg("Refund request submitted for Finance review.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Unable to request refund.");
    }
  };

  const revokeAllSessions = async () => {
    await apiFetch("/auth/sessions/revoke/", { method: "POST" });
    setSessions([]);
    setMsg("All refresh tokens revoked.");
  };

  const submitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await apiFetch("/moderation/appeals/", { method: "POST", body: JSON.stringify({ appeal_text: appealText }) });
      setAppealText("");
      setMsg("Appeal submitted to human moderation team.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not submit appeal.");
    }
  };

  const unblock = async (id: string) => {
    await apiFetch(`/moderation/blocks/${id}/`, { method: "DELETE" });
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const logout = async () => {
    await apiFetch("/auth/logout/", { method: "POST" }).catch(() => {});
    clearCredentials();
    await refreshActor();
    router.push("/");
  };

  const deleteAccount = async () => {
    if (!window.confirm("Delete your registered account? Safety metadata is retained 30 days per DPDP law.")) return;
    await apiFetch("/auth/me/delete/", { method: "DELETE" });
    clearCredentials();
    await refreshActor();
    router.push("/");
  };

  const inviteUrl =
    typeof window !== "undefined" && referralData?.share_path
      ? `${window.location.origin}${referralData.share_path}`
      : "";

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold flex items-center gap-2">
            <UserCheck className="h-7 w-7 text-sky-400" />
            <span>Account, Trust & Growth Center</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {actor?.actor_type === "registered" ? `Registered (${actor.email})` : `Anonymous (${actor?.public_id})`} · Trust: {actor?.trust?.badge_label || "Guest"}
          </p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "profile" as const, label: "Profile & Privacy" },
          { id: "security" as const, label: "Security & Verification" },
          { id: "growth" as const, label: "Badges & Referrals" },
          { id: "support" as const, label: "Support, Blocks & Billing" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${
              tab === item.id ? "bg-sky-500 text-white" : "border border-slate-300 dark:border-slate-700 text-slate-400"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {err && <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">{err}</div>}
      {msg && <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-400">{msg}</div>}

      {tab === "profile" && (
        <div className="space-y-6">
          <form onSubmit={saveProfile} className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-bold">Profile Personalization & Visibility</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Display Name</label>
                <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Country Visibility</label>
                <select value={countryVisibility} onChange={(e) => setCountryVisibility(e.target.value as typeof countryVisibility)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  <option value="public">Show Country Code</option>
                  <option value="region_only">Region Only (Privacy)</option>
                  <option value="hidden">Hide Country</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Profile Visibility</label>
                <select value={profileVisibility} onChange={(e) => setProfileVisibility(e.target.value as typeof profileVisibility)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  <option value="everyone">Show Alias & Bio in Match</option>
                  <option value="friends_only">Friends Only</option>
                  <option value="minimal">Minimal (Hide Bio)</option>
                </select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Country</label>
                <select value={countryCode} onChange={(e) => setCountryCode(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  {(bootstrap?.countries || [{ code: "US", name: "United States" }, { code: "IN", name: "India" }]).map((c) => (
                    <option key={c.code} value={c.code}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Self-Declared Gender (Unverified)</label>
                <select value={declaredGender} onChange={(e) => setDeclaredGender(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  <option value="unspecified">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="non_binary">Non-binary</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Short Biography (Max 240 chars)</label>
              <textarea rows={2} maxLength={240} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Share hobbies or languages you enjoy practicing..." className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
            </div>
            <div>
              <span className="block text-xs font-semibold mb-1.5">Avatar Style</span>
              <div className="flex flex-wrap gap-2">
                {AVATAR_PRESETS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setAvatarKey(av)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize border ${avatarKey === av ? "border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-400" : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"}`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="block text-xs font-semibold mb-1.5">Interests (up to 10)</span>
              <div className="flex flex-wrap gap-1.5">
                {(bootstrap?.interests || []).map((tag) => {
                  const on = selectedInterests.includes(tag.code);
                  return (
                    <button
                      key={tag.code}
                      type="button"
                      onClick={() =>
                        setSelectedInterests((prev) =>
                          prev.includes(tag.code) ? prev.filter((x) => x !== tag.code) : prev.length < 10 ? [...prev, tag.code] : prev
                        )
                      }
                      className={`rounded-full px-3 py-1 text-xs ${on ? "bg-sky-500 text-white" : "border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"}`}
                    >
                      #{tag.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-5 py-2.5 text-xs font-bold text-white">Save Profile</button>
            </div>
          </form>

          <form onSubmit={savePreferences} className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2"><Sliders className="h-5 w-5 text-sky-400" /><span>Privacy, Matchmaking & Theme Preferences</span></h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Default Mode</label>
                <select value={prefMode} onChange={(e) => setPrefMode(e.target.value as typeof prefMode)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  <option value="video">Video</option>
                  <option value="voice">Voice</option>
                  <option value="text">Text</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Discovery Mode</label>
                <select value={discoveryMode} onChange={(e) => setDiscoveryMode(e.target.value as typeof discoveryMode)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  <option value="random">Random Discovery</option>
                  <option value="shared_interests">Shared Interests</option>
                  <option value="language_exchange">Language Exchange</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Theme Customization</label>
                <select value={themePref} onChange={(e) => setThemePref(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                  <option value="dark">Deep Navy (Default)</option>
                  <option value="light">Crisp Light</option>
                  <option value="midnight_emerald">Midnight Emerald</option>
                  <option value="royal_plum">Royal Plum</option>
                </select>
              </div>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              <label className="flex items-center gap-2"><input type="checkbox" checked={safeBlur} onChange={(e) => setSafeBlur(e.target.checked)} className="accent-sky-500" /><span>Start video with Safe Blur shield</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={soundEffects} onChange={(e) => setSoundEffects(e.target.checked)} className="accent-sky-500" /><span>Enable match notification chimes</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={allowFriends} onChange={(e) => setAllowFriends(e.target.checked)} className="accent-sky-500" /><span>Allow incoming Friend Requests</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={allowReconnect} onChange={(e) => setAllowReconnect(e.target.checked)} className="accent-sky-500" /><span>Allow 15s Reconnection Recovery on Wi-Fi drops</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={langVisible} onChange={(e) => setLangVisible(e.target.checked)} className="accent-sky-500" /><span>Show my language to matched partners</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={imageSafetyConsent} onChange={(e) => setImageSafetyConsent(e.target.checked)} className="accent-sky-500" /><span>Consent to optional on-device frame safety checks</span></label>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2 text-xs font-bold">Save Preferences</button>
            </div>
          </form>
        </div>
      )}

      {tab === "security" && (
        <div className="space-y-6">
          <div className="glass-panel rounded-3xl p-6 space-y-3">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <span>Contact Verification & Trust Summary</span>
            </h2>
            <p className="text-xs text-slate-400">
              {actor?.trust?.trust_disclaimer || "Verifies reachable contact channels only — NOT government ID verification."}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2">
                <span>Email Verified</span>
                <div className="flex items-center gap-2">
                  <span className={actor?.trust?.email_verified ? "text-emerald-600 dark:text-emerald-400 font-bold" : "text-amber-600 dark:text-amber-400"}>
                    {actor?.trust?.email_verified ? "Verified ✓" : "Unverified"}
                  </span>
                  {actor?.actor_type === "registered" && !actor?.trust?.email_verified && (
                    <button
                      type="button"
                      onClick={async () => {
                        setErr("");
                        setMsg("");
                        try {
                          const res = await apiFetch<{ debug_verification_token?: string }>("/auth/verify-email/resend/", {
                            method: "POST",
                            body: JSON.stringify({}),
                          });
                          setMsg(
                            res.debug_verification_token
                              ? `Verification token re-sent (dev debug: ${res.debug_verification_token})`
                              : "Verification instructions sent to your inbox."
                          );
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : "Could not resend verification email.");
                        }
                      }}
                      className="rounded-lg bg-sky-500/15 px-2 py-1 text-[11px] font-bold text-sky-600 dark:text-sky-400"
                    >
                      Resend
                    </button>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between">
                <span>Phone Verified (Optional)</span>
                <span className={actor?.trust?.phone_verified ? "text-emerald-500 dark:text-emerald-400 font-bold" : "text-slate-500 dark:text-slate-400"}>
                  {actor?.trust?.phone_verified ? `Verified (••${actor.trust.phone_last4})` : "Not Added"}
                </span>
              </div>
            </div>
            {actor?.actor_type === "registered" && (
              <div className="pt-2">
                {!otpSent ? (
                  <form onSubmit={requestPhoneOtp} className="flex flex-wrap gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Phone className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
                      <input type="tel" required placeholder="+919876543210" value={phoneNum} onChange={(e) => setPhoneNum(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs" />
                    </div>
                    <button type="submit" className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white">Send Phone OTP</button>
                  </form>
                ) : (
                  <form onSubmit={verifyPhoneOtp} className="flex flex-wrap gap-2">
                    <input type="text" required placeholder="Enter 6-digit OTP" value={otpInput} onChange={(e) => setOtpInput(e.target.value)} className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
                    <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white">Verify Phone OTP</button>
                  </form>
                )}
              </div>
            )}
          </div>

          {actor?.actor_type === "registered" && (
            <>
              <form onSubmit={changePassword} className="glass-panel rounded-3xl p-6 space-y-3">
                <h2 className="text-base font-bold flex items-center gap-2"><Lock className="h-4 w-4 text-sky-400" /><span>Change Password</span></h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input type="password" required placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
                  <input type="password" required minLength={10} placeholder="New strong password (10+ chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
                </div>
                <button type="submit" className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white">Update Password</button>
              </form>

              <div className="glass-panel rounded-3xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold flex items-center gap-2"><KeyRound className="h-4 w-4 text-sky-400" /><span>Active Refresh Sessions ({sessions.length})</span></h2>
                  <button type="button" onClick={revokeAllSessions} className="text-xs font-semibold text-rose-500 dark:text-rose-400 hover:underline">Revoke All Sessions</button>
                </div>
                <ul className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {sessions.slice(0, 6).map((s) => (
                    <li key={s.jti}>Token {s.jti.slice(0, 12)}… · Expires {new Date(s.expires_at).toLocaleDateString()}</li>
                  ))}
                </ul>
              </div>

              <div className="glass-panel rounded-3xl p-6 space-y-3">
                <h2 className="text-base font-bold">Recent Security Events ({secEvents.length})</h2>
                <div className="space-y-2 text-xs">
                  {secEvents.slice(0, 8).map((ev) => (
                    <div key={ev.id} className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between">
                      <span><strong className="uppercase text-sky-500 dark:text-sky-400">{ev.event_type}</strong> · {ev.summary}</span>
                      <span className="text-slate-500">{new Date(ev.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-rose-500/30 bg-rose-500/5 p-6 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-rose-400">Delete Account</h3>
                  <p className="text-xs text-slate-400">Permanently erase credentials and profile data.</p>
                </div>
                <button type="button" onClick={deleteAccount} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white">
                  <Trash2 className="h-4 w-4" /> Delete Account
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "growth" && (
        <div className="space-y-6">
          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-400" />
              <span>Respectful Achievements ({achievements?.unlocked_count || 0}/{achievements?.total_count || 0})</span>
            </h2>
            <p className="text-xs text-slate-400">Earned via respectful chats, language exploration, safety setup, and helpful feedback — never spam or excessive screen time.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(achievements?.achievements || []).map((b) => (
                <div key={b.badge_code} className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${b.unlocked ? "border-emerald-500/40 bg-emerald-500/10" : "border-slate-200 dark:border-slate-800"}`}>
                  <div className="flex items-center justify-between font-bold">
                    <span>{b.title}</span>
                    {b.unlocked ? <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-400" /> : <span className="text-slate-500 dark:text-slate-400">{b.progress}/{b.target}</span>}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{b.description}</p>
                </div>
              ))}
            </div>
            {(achievements?.daily_challenges || []).length > 0 && (
              <div className="pt-2 space-y-2">
                <h3 className="text-xs font-bold uppercase text-sky-500 dark:text-sky-400">Optional Daily Positive Challenges</h3>
                {achievements?.daily_challenges.map((c) => (
                  <div key={c.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs">
                    <div><p className="font-bold">{c.title}</p><p className="text-slate-600 dark:text-slate-400">{c.description}</p></div>
                    <span className={c.completed ? "text-emerald-500 dark:text-emerald-400 font-bold" : "text-slate-500"}>{c.completed ? "Done" : "Optional"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2"><Gift className="h-5 w-5 text-purple-400" /><span>Referral & Invitation Program</span></h2>
            {actor?.actor_type !== "registered" ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Sign in to generate your unique anti-fraud protected referral code.</p>
            ) : referralData ? (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4">
                  <div>
                    <p className="text-[11px] uppercase font-semibold text-sky-600 dark:text-sky-300">Your Referral Code</p>
                    <p className="text-xl font-extrabold">{referralData.code}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">Priority Credits: <strong>{referralData.matching_credits}</strong> · Qualified: <strong>{referralData.qualified_invites}</strong>/{referralData.total_invites}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteUrl);
                      setMsg("Referral link copied!");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-bold text-white"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Invite Link
                  </button>
                </div>
                {referralData.referrals.length > 0 && (
                  <div className="space-y-1.5">
                    {referralData.referrals.map((r) => (
                      <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between">
                        <span>{r.referred_handle}</span>
                        <span className="uppercase font-semibold text-sky-500 dark:text-sky-400">{r.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {tab === "support" && (
        <div className="space-y-6">
          <form onSubmit={submitTicket} className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2"><HelpCircle className="h-5 w-5 text-sky-400" /><span>Customer Support Tickets</span></h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <select value={tkCat} onChange={(e) => setTkCat(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs">
                <option value="general">General Help</option>
                <option value="technical">Call / Connection Issue</option>
                <option value="safety">Safety & Moderation</option>
                <option value="billing">Billing & Refunds</option>
                <option value="privacy">Privacy & DPDP</option>
              </select>
              <input type="text" required placeholder="Subject" value={tkSubject} onChange={(e) => setTkSubject(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
            </div>
            <textarea rows={3} required placeholder="Describe your issue (min 10 chars)..." value={tkMsg} onChange={(e) => setTkMsg(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white">Submit Ticket</button>
            {tickets.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                {tickets.map((tk) => (
                  <div key={tk.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                    <div className="flex items-center justify-between font-bold">
                      <span>{tk.ticket_code} · {tk.subject}</span>
                      <span className="uppercase text-sky-500 dark:text-sky-400">{tk.status}</span>
                    </div>
                    {tk.admin_response && <p className="text-emerald-500 dark:text-emerald-400">Reply: {tk.admin_response}</p>}
                  </div>
                ))}
              </div>
            )}
          </form>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="glass-panel rounded-3xl p-6 space-y-3">
              <h2 className="text-base font-bold flex items-center gap-2"><Shield className="h-4 w-4 text-amber-400" /><span>Blocked Participants ({blocks.length})</span></h2>
              {blocks.length === 0 ? <p className="text-xs text-slate-400">No blocked users.</p> : (
                <ul className="space-y-2 text-xs">
                  {blocks.map((b) => (
                    <li key={b.id} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2">
                      <span>{b.reason}</span>
                      <button type="button" onClick={() => unblock(b.id)} className="text-sky-500 dark:text-sky-400 hover:underline">Unblock</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="glass-panel rounded-3xl p-6 space-y-3">
              <h2 className="text-base font-bold">Payment History ({payments.length})</h2>
              {payments.length === 0 ? <p className="text-xs text-slate-400">No payments recorded.</p> : (
                <ul className="space-y-2 text-xs">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2">
                      <span>{p.plan_code.toUpperCase()} · ₹{(p.amount_paise / 100).toFixed(0)}</span>
                      <div className="flex items-center gap-2">
                        <span className="uppercase font-semibold text-sky-500 dark:text-sky-400">{p.status}</span>
                        {p.status === "captured" && (
                          <button type="button" onClick={() => requestRefund(p.order_id)} className="text-rose-500 dark:text-rose-400 hover:underline">Refund</button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <form onSubmit={submitAppeal} className="glass-panel rounded-3xl p-6 space-y-3">
            <h2 className="text-base font-bold">Moderation Ban Appeal</h2>
            <textarea rows={2} placeholder="Explain clearly (min 10 chars)..." value={appealText} onChange={(e) => setAppealText(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Submit Appeal for Human Review</button>
          </form>
        </div>
      )}
    </div>
  );
}
