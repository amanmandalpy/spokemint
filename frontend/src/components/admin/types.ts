import { getApiBase, loadCredentials } from "@/services/api";

export type AdminSectionId =
  | "overview"
  | "live"
  | "users"
  | "connections"
  | "activity"
  | "analytics"
  | "moderation"
  | "billing"
  | "settings";

export interface OverviewResponse {
  role: string;
  period: "daily" | "weekly" | "monthly" | "yearly";
  growth_series: Array<{
    label: string;
    new_users: number;
    connections: number;
    visits: number;
    activities: number;
  }>;
  metrics: {
    registered_users: number;
    total_active_users: number;
    active_anonymous_sessions: number;
    online_users: number;
    online_registered_users: number;
    offline_users: number;
    new_users_today: number;
    new_users_week: number;
    new_users_month: number;
    total_user_connections: number;
    total_friendships: number;
    active_connections: number;
    pending_connection_requests: number;
    total_website_visits: number;
    total_page_views: number;
    total_sessions: number;
    avg_website_session_seconds: number;
    active_video_calls: number;
    active_voice_calls: number;
    active_text_chats: number;
    total_matches: number;
    match_success_rate_pct: number;
    connection_failures: number;
    avg_connection_seconds: number;
    reports_pending: number;
    banned_users: number;
    active_premium_subscriptions: number;
    revenue_paise: number;
    open_support_tickets: number;
    server_health: { database: string; redis: string };
  };
}

export interface LiveUsersResponse {
  summary: {
    online_total: number;
    online_registered: number;
    online_anonymous: number;
    offline_registered: number;
    active_one_to_one_sessions: number;
    users_in_one_to_one: number;
    users_in_topic_rooms: number;
    pending_connection_requests: number;
    text_active: number;
    voice_active: number;
    video_active: number;
  };
  live_users: Array<{
    actor_key: string;
    actor_type: "registered" | "anonymous";
    public_id: string;
    display_name: string;
    email: string | null;
    country_code: string;
    mode: string;
    connection_status: string;
    active_session_id: string | null;
    room_slug: string | null;
    current_page: string;
    online_seconds: number;
    last_active_at: string;
  }>;
  active_connections: Array<{
    session_id: string;
    mode: string;
    rtc_provider: string;
    started_at: string;
    duration_seconds: number;
    participants: Array<{ actor_key: string; alias: string; role: string }>;
  }>;
  active_rooms: Array<{
    id: string;
    slug: string;
    name: string;
    language_code: string;
    online_count: number;
    max_capacity: number;
  }>;
}

export interface AdminUserSummary {
  id: string;
  actor_key: string;
  email: string;
  display_handle: string;
  display_name: string;
  country_code: string;
  language_code: string;
  is_verified: boolean;
  phone_verified: boolean;
  is_active: boolean;
  is_banned: boolean;
  is_staff: boolean;
  is_online: boolean;
  last_login: string | null;
  created_at: string;
  sessions_count: number;
  friends_count: number;
  reports_received: number;
}

export interface AdminUserDetail {
  user: {
    id: string;
    email: string;
    display_handle: string;
    is_verified: boolean;
    is_active: boolean;
    is_staff: boolean;
    is_superuser: boolean;
    is_online: boolean;
    created_at: string;
    last_login: string | null;
    updated_at: string;
    profile: {
      display_name: string;
      bio: string;
      country_code: string;
      language_code: string;
      declared_gender: string;
      interests: string[];
    };
    trust: {
      tier: string;
      badge_label?: string;
      email_verified: boolean;
      phone_verified: boolean;
      phone_last4?: string;
      suspicious_flagged?: boolean;
    };
    subscription: {
      plan_code: string;
      status: string;
      expires_at: string | null;
    };
    active_bans: Array<{
      id: string;
      ban_type: string;
      reason: string;
      starts_at: string;
      expires_at: string | null;
    }>;
    connection_stats: {
      total_chats: number;
      friends_count: number;
      pending_requests: number;
      blocks_count: number;
      reports_against: number;
    };
  };
  activity_history: ActivityEventItem[];
  security_events: Array<{
    id: string;
    event_type: string;
    severity: string;
    summary: string;
    created_at: string;
  }>;
}

export interface ActivityEventItem {
  id: string;
  event_type: string;
  category: string;
  actor_key: string;
  actor_label: string;
  target_key: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ConnectionsResponse {
  window_days: number;
  summary: {
    total_connections: number;
    total_one_to_one_sessions: number;
    active_one_to_one_sessions: number;
    total_friendships: number;
    pending_requests: number;
    accepted_requests: number;
    rejected_or_declined_requests: number;
    total_blocks: number;
    reported_connections_in_window: number;
    avg_duration_seconds: number;
  };
  trend_series: Array<{ label: string; chats: number; friend_requests: number }>;
  sessions: Array<{
    id: string;
    mode: string;
    status: string;
    end_reason: string;
    duration_seconds: number;
    started_at: string;
    ended_at: string | null;
    reports_count: number;
    participants: Array<{ actor_key: string; alias: string; role: string }>;
  }>;
  friend_requests: Array<{
    id: string;
    from_key: string;
    from_alias: string;
    to_key: string;
    to_alias: string;
    status: string;
    created_at: string;
    responded_at: string | null;
  }>;
  friendships: Array<{
    id: string;
    user_a_key: string;
    alias_a: string;
    user_b_key: string;
    alias_b: string;
    created_at: string;
  }>;
  blocked_users: Array<{
    id: string;
    blocker_key: string;
    blocked_key: string;
    reason: string;
    created_at: string;
  }>;
  reported_connections: Array<{
    report_id: string;
    session_id: string | null;
    mode: string;
    reporter_key: string;
    reported_key: string;
    category: string;
    risk_score: number;
    status: string;
    case_id: string | null;
    created_at: string;
  }>;
  privacy_notice: string;
}

export interface WebsiteAnalyticsResponse {
  window_days: number;
  summary: {
    daily_visitors: number;
    monthly_visitors: number;
    unique_visitors: number;
    total_visits: number;
    total_page_views: number;
    returning_visitors: number;
    new_visitors: number;
    avg_session_duration_seconds: number;
    bounce_rate_pct: number;
  };
  daily_series: Array<{ label: string; visitors: number; page_views: number }>;
  top_pages: Array<{ path: string; views: number }>;
  popular_features: Array<{ feature: string; uses: number }>;
  chat_mode_usage: { text: number; voice: number; video: number };
  devices: Array<{ label: string; count: number; pct: number }>;
  browsers: Array<{ label: string; count: number; pct: number }>;
  operating_systems: Array<{ label: string; count: number; pct: number }>;
  countries: Array<{ label: string; count: number; pct: number }>;
  traffic_sources: Array<{ label: string; count: number; pct: number }>;
}

export interface PlatformAnalyticsPayload {
  window_days: number;
  user_analytics: {
    total_registered_users: number;
    active_anonymous_sessions: number;
    online_now: number;
    new_registrations: number;
    returning_users: number;
    country_distribution: Array<{ country: string; count: number }>;
    language_distribution: Array<{ language: string; count: number }>;
  };
  matchmaking_analytics: {
    total_attempts: number;
    successful_matches: number;
    failed_or_cancelled: number;
    skipped_matches: number;
    disconnect_rate_pct: number;
    average_duration_seconds: number;
  };
  communication_analytics: {
    active_text_chats: number;
    active_voice_calls: number;
    active_video_calls: number;
    network_reconnect_failures: number;
    quality_samples_count: number;
    avg_rtt_ms: number;
    avg_packet_loss_pct: number;
    avg_jitter_ms: number;
    avg_bitrate_kbps: number;
  };
  business_analytics: {
    free_users: number;
    premium_users: number;
    active_subscriptions: number;
    auto_renew_enabled: number;
    payment_failures: number;
    revenue_paise: number;
    refunds_or_requests: number;
  };
  safety_analytics: {
    total_reports: number;
    pending_reports: number;
    resolved_reports: number;
    suspended_or_banned: number;
    repeat_offenders_detected: number;
    appeals_submitted: number;
    appeals_approved: number;
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export async function downloadAdminCsv(pathWithQuery: string, filename: string): Promise<void> {
  const creds = loadCredentials();
  const res = await fetch(`${getApiBase()}${pathWithQuery}`, {
    headers: creds.jwtAccess ? { Authorization: `Bearer ${creds.jwtAccess}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Export failed (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function canAccessAdminSection(role: string | undefined, section: AdminSectionId): boolean {
  const r = role || "support_agent";
  if (r === "super_admin") return true;
  if (section === "overview" || section === "activity" || section === "analytics") return true;
  if (r === "moderator") return ["live", "users", "connections", "moderation"].includes(section);
  if (r === "support_agent") return ["live", "users", "connections", "billing", "settings"].includes(section);
  if (r === "finance_admin") return section === "billing";
  return false;
}
