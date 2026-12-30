const RAW_ENV_API = (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, "");
const RAW_ENV_WS = (process.env.NEXT_PUBLIC_WS_BASE_URL || "").trim().replace(/\/+$/, "");

function isLoopbackUrl(url: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url) || /^wss?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url);
}

export function getApiBase(): string {
  if (typeof window === "undefined") {
    return RAW_ENV_API || "http://127.0.0.1:8000/api/v1";
  }
  if (RAW_ENV_API && !isLoopbackUrl(RAW_ENV_API)) {
    return RAW_ENV_API;
  }
  if (window.location.port === "3000") {
    let backendPort = "8010";
    if (RAW_ENV_API) {
      try {
        const parsed = new URL(RAW_ENV_API);
        if (parsed.port) backendPort = parsed.port;
      } catch {
        // Use 8010 default
      }
    }
    return `${window.location.protocol}//${window.location.hostname}:${backendPort}/api/v1`;
  }
  return `${window.location.origin}/api/v1`;
}

export function getWsBase(): string {
  if (typeof window === "undefined") {
    return RAW_ENV_WS || "ws://127.0.0.1:8000/ws";
  }
  if (RAW_ENV_WS && !isLoopbackUrl(RAW_ENV_WS)) {
    return RAW_ENV_WS;
  }
  const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
  if (window.location.port === "3000") {
    let backendPort = "8010";
    if (RAW_ENV_WS) {
      try {
        const parsed = new URL(RAW_ENV_WS);
        if (parsed.port) backendPort = parsed.port;
      } catch {
        // Use 8010 default
      }
    }
    return `${wsProto}//${window.location.hostname}:${backendPort}/ws`;
  }
  return `${wsProto}//${window.location.host}/ws`;
}

export const API_BASE = RAW_ENV_API || "http://127.0.0.1:8000/api/v1";
export const WS_BASE = RAW_ENV_WS || "ws://127.0.0.1:8000/ws";

export interface ActorSnapshot {
  actor_type: "anonymous" | "registered";
  public_id: string;
  email: string | null;
  is_verified: boolean;
  is_staff: boolean;
  age_eligible: boolean;
  is_banned: boolean;
  is_premium: boolean;
  notification_unread_count?: number;
  curated_interests?: Array<{ code: string; label: string }>;
  trust?: {
    tier: string;
    badge_label: string;
    email_verified: boolean;
    phone_verified: boolean;
    phone_last4: string;
    suspicious_flagged: boolean;
    trust_disclaimer: string;
  };
  entitlement: {
    can_filter_gender: boolean;
    can_filter_country: boolean;
    can_filter_region: boolean;
    has_priority_matching: boolean;
    is_ad_free: boolean;
    has_premium_badge: boolean;
    valid_until: string | null;
  };
  profile: {
    display_name: string;
    bio?: string;
    avatar_key?: string;
    declared_gender: "unspecified" | "female" | "male" | "non_binary";
    country_code: string;
    language_code: string;
    preferred_languages?: string[];
    interests: string[];
    avatar_color: string;
    country_visibility?: "public" | "region_only" | "hidden";
    profile_visibility?: "everyone" | "friends_only" | "minimal";
    show_premium_badge: boolean;
  };
  preferences: {
    preferred_mode: "text" | "voice" | "video";
    discovery_mode?: "random" | "shared_interests" | "language_exchange";
    preferred_gender: "anyone" | "female" | "male";
    preferred_country_code: string;
    preferred_region: string;
    preferred_language_code: string;
    safe_video_blur: boolean;
    auto_translate: boolean;
    sound_effects: boolean;
    allow_friend_requests?: boolean;
    allow_reconnection?: boolean;
    language_visibility?: boolean;
    speech_captions_consent?: boolean;
    image_safety_consent?: boolean;
    notification_prefs_json?: Record<string, boolean>;
    theme_preference?: string;
  };
}

export interface BootstrapData {
  brand: string;
  presence: {
    online_total: number;
    text_active: number;
    voice_active: number;
    video_active: number;
  };
  languages: Array<{ code: string; name: string; native_name: string; is_rtl: boolean }>;
  countries: Array<{ code: string; name: string; region: string }>;
  interests?: Array<{ code: string; label: string }>;
  regions: Array<{ code: string; label: string }>;
  faqs: Array<{ id: string; question: string; answer: string; sort_order: number }>;
  policies: {
    terms_version: string;
    privacy_version: string;
    minimum_age: number;
    ephemeral_chat_default: boolean;
    retention_session_days: number;
    retention_report_days: number;
  };
  integrations?: {
    google_oauth_enabled: boolean;
    google_oauth_client_id?: string | null;
    razorpay_enabled: boolean;
    translation_enabled: boolean;
    ai_starters_llm_enabled?: boolean;
    livekit_enabled?: boolean;
  };
}

export interface StoredCredentials {
  jwtAccess?: string;
  jwtRefresh?: string;
  anonToken?: string;
}

const STORAGE_KEY = "spokemint_credentials_v1";

export function loadCredentials(): StoredCredentials {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredCredentials) : {};
  } catch {
    return {};
  }
}

export function saveCredentials(creds: StoredCredentials) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
}

export function clearCredentials() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      options.signal.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal, cache: "no-store" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("Request timed out. Please check your internet connection.", 408);
    }
    throw new ApiError("Unable to reach Spokemint server. Check your internet connection.", 0);
  } finally {
    clearTimeout(timer);
  }
}

async function parseErrorResponse(res: Response): Promise<never> {
  const errBody = await res.json().catch(() => ({}));
  throw new ApiError(
    errBody?.error?.message || errBody?.detail || `HTTP ${res.status}`,
    res.status
  );
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const creds = loadCredentials();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  if (!options.skipAuth) {
    if (creds.jwtAccess) {
      headers["Authorization"] = `Bearer ${creds.jwtAccess}`;
    } else if (creds.anonToken) {
      headers["X-Anonymous-Token"] = creds.anonToken;
    }
  }

  const apiBase = getApiBase();
  const res = await fetchWithTimeout(`${apiBase}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && creds.jwtRefresh && !options.skipAuth && path !== "/auth/refresh/") {
    const refRes = await fetchWithTimeout(`${apiBase}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: creds.jwtRefresh }),
      timeoutMs: options.timeoutMs,
    });
    if (refRes.ok) {
      const refData = await refRes.json();
      saveCredentials({ ...creds, jwtAccess: refData.access, jwtRefresh: refData.refresh || creds.jwtRefresh });
      headers["Authorization"] = `Bearer ${refData.access}`;
      const retry = await fetchWithTimeout(`${apiBase}${path}`, { ...options, headers });
      if (!retry.ok) {
        await parseErrorResponse(retry);
      }
      return (await retry.json()) as T;
    }
  }

  if (!res.ok) {
    await parseErrorResponse(res);
  }
  return (await res.json()) as T;
}

export async function ensureActorSession(
  countryCode = "US",
  languageCode = "en"
): Promise<{ actor: ActorSnapshot; creds: StoredCredentials }> {
  const existing = loadCredentials();
  if (existing.jwtAccess || existing.anonToken) {
    try {
      const actor = await apiFetch<ActorSnapshot>("/auth/me/");
      return { actor, creds: existing };
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearCredentials();
      } else {
        throw err;
      }
    }
  }

  const created = await apiFetch<{ anonymous_token: string; actor: ActorSnapshot }>(
    "/auth/anonymous/",
    {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ country_code: countryCode, language_code: languageCode }),
    }
  );
  const nextCreds: StoredCredentials = { anonToken: created.anonymous_token };
  saveCredentials(nextCreds);
  return { actor: created.actor, creds: nextCreds };
}

export async function getAuthenticatedWebSocketUrl(recovery = false): Promise<string | null> {
  const suffix = recovery ? "&recovery=1" : "";
  try {
    const { ticket } = await apiFetch<{ ticket: string }>("/auth/ws-ticket/", {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (ticket) {
      return `${getWsBase()}/chat/?ticket=${encodeURIComponent(ticket)}${suffix}`;
    }
  } catch {
    // Fall back only if ticket exchange endpoint is unreachable
  }
  const fb = buildWebSocketUrl();
  return fb ? `${fb}${suffix}` : null;
}

export async function getAuthenticatedRoomWebSocketUrl(slug: string): Promise<string | null> {
  try {
    const { ticket } = await apiFetch<{ ticket: string }>("/auth/ws-ticket/", {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (ticket) {
      return `${getWsBase()}/room/${encodeURIComponent(slug)}/?ticket=${encodeURIComponent(ticket)}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildWebSocketUrl(): string | null {
  const creds = loadCredentials();
  const wsBase = getWsBase();
  if (creds.jwtAccess) {
    return `${wsBase}/chat/?token=${encodeURIComponent(creds.jwtAccess)}`;
  }
  if (creds.anonToken) {
    return `${wsBase}/chat/?anon_token=${encodeURIComponent(creds.anonToken)}`;
  }
  return null;
}
