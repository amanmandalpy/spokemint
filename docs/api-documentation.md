# Spokemint API & WebSocket Documentation

Base REST prefix: `/api/v1/`  
WebSocket endpoint: `wss://<host>/ws/chat/?token=<jwt_or_anon_token>`

## 1. Authentication & Anonymous Sessions (`/api/v1/auth/`)
- `POST /auth/anonymous/` — Issue signed temporary anonymous session token + safe public ID (no internal DB UUID exposed).
- `POST /auth/register/` — Email + password registration with validation and verification token dispatch.
- `POST /auth/login/` — Email + password login returning short-lived JWT access (15m) and rotating refresh token (7d).
- `POST /auth/refresh/` — Rotate refresh token and issue new access token.
- `POST /auth/logout/` — Revoke refresh token / current session.
- `POST /auth/google/` — Verify Google ID token server-side (`google-auth`) and issue JWT pair.
- `POST /auth/verify-email/` — Verify email confirmation token.
- `POST /auth/password-reset/` & `POST /auth/password-reset/confirm/` — Password reset flow.
- `POST /auth/age-consent/` — Server-side 18+ eligibility check (birth year assertion + terms/privacy/DPDP consent logging) returning signed eligibility status.
- `GET/PATCH /auth/me/` — Profile, preferences, entitlement summary, active sessions.
- `DELETE /auth/me/delete/` — Account & profile deletion with DPDP-compliant 30-day safety metadata retention disclosure.
- `GET /auth/sessions/` & `POST /auth/sessions/revoke/` — Session management & revocation.

## 2. Reference, Preferences & Live Stats (`/api/v1/core/` & `/api/v1/analytics/`)
- `GET /core/bootstrap/` — Public config: supported languages (9), active countries/regions, FAQ items, platform notices, live connected counts (from Redis presence, zero hardcoded counts).
- `GET/PATCH /auth/preferences/` — Update mode, language, country, region, self-declared gender, gender filter (enforcing Premium entitlement).

## 3. Matchmaking & Chat (`/api/v1/matchmaking/` & `/api/v1/chat/`)
- `POST /matchmaking/join/` — HTTP fallback/bootstrap to join queue; primary real-time flow uses WebSocket `queue.join`.
- `POST /matchmaking/leave/` — Leave queue.
- `GET /chat/active/` — Fetch active session state & icebreakers if reconnecting.
- `POST /chat/translate/` — Optional translation adapter (`body`, `target_lang`) using configured provider or honest unavailability error if unconfigured.

## 4. WebRTC Signaling & Media Credentials (`/api/v1/rtc/`)
- `GET /rtc/session/<session_id>/credentials/` — Returns server-generated `iceServers` (STUN + time-limited HMAC `coturn` TURN credentials) and optional LiveKit room JWT when `RTC_PROVIDER=livekit`. Never exposes TURN/LiveKit secrets.

## 5. Safety, Reporting, Blocking & Moderation (`/api/v1/moderation/`)
- `POST /moderation/report/` — Submit report (`nudity`, `harassment`, `hate_speech`, `threats`, `suspected_minor`, `spam`, `scams`, `inappropriate`, `other`), auto-block reporter/reported pair, generate moderation case, escalate `suspected_minor` immediately.
- `POST /moderation/block/` — Immediately block peer from matching again.
- `GET /moderation/blocks/` & `DELETE /moderation/blocks/<blocked_key>/` — Manage blocked users.
- `POST /moderation/appeals/` — Submit ban appeal for human moderator review.
- `POST /moderation/moderate-text/` — Real-time spam/scam/hate/threat risk classifier (used before message dispatch / scoring).

## 6. Subscriptions & Razorpay Payments (`/api/v1/subscriptions/` & `/api/v1/payments/`)
- `GET /subscriptions/plans/` — Returns Free, Weekly, Monthly, Yearly plans and feature comparison.
- `GET /subscriptions/status/` — Current entitlement & active subscription.
- `POST /payments/razorpay/order/` — Creates server-side Razorpay order after explicit user plan confirmation.
- `POST /payments/razorpay/verify/` — Verifies Razorpay HMAC signature server-side and activates entitlement + restore code.
- `POST /payments/razorpay/webhook/` — Verifies `X-Razorpay-Signature` header (`RAZORPAY_WEBHOOK_SECRET`) idempotently for payment capture / refund events.
- `POST /payments/restore/` — Restores remaining subscription entitlement using hashed restore key.
- `GET /payments/history/` — Payment history list.
- `POST /payments/refund-request/` — Requests refund within 7-day unused window.

## 7. Admin Operations Portal (`/api/v1/admin-ops/`)
Protected by Django staff + `AdminRole` RBAC (`super_admin`, `moderator`, `support_agent`, `finance_admin`):
- `GET /admin-ops/overview/` — Live metrics (registered users, active anon sessions, online users, active video/voice/text rooms, total matches, match success rate, avg connection time, pending reports, active bans, active subscriptions, revenue, DB/Redis health).
- `GET /admin-ops/moderation/cases/` & `POST /admin-ops/moderation/cases/<id>/resolve/` — Human moderation actions (dismiss, temporary ban, permanent ban).
- `GET /admin-ops/bans/` & `POST /admin-ops/bans/<id>/appeal-review/`
- `GET /admin-ops/users/`, `GET /admin-ops/anonymous-sessions/`
- `GET /admin-ops/subscriptions/`, `GET /admin-ops/payments/`
- `GET/POST /admin-ops/countries/`, `GET/POST /admin-ops/languages/`, `GET/PATCH /admin-ops/settings/`, `GET/POST/PATCH/DELETE /admin-ops/faqs/`
- `GET /admin-ops/audit-logs/`, `GET /admin-ops/security-events/`

## 8. WebSocket Protocol (`/ws/chat/`)
Client → Server events:
- `presence.ping`
- `queue.join` (`{mode, language, country, region, gender_filter, interests}`)
- `queue.leave`
- `chat.message` (`{client_msg_id, body}`)
- `chat.typing` (`{is_typing}`)
- `chat.reaction` (`{target_msg_id, emoji}`)
- `chat.next`
- `chat.end`
- `rtc.offer`, `rtc.answer`, `rtc.ice_candidate`, `rtc.media_state`, `rtc.reconnect`

Server → Client events:
- `presence.stats` (`{online_total, text_active, voice_active, video_active}`)
- `queue.joined`, `queue.left`, `queue.expired`
- `match.found` (`{session_id, mode, peer: {label, country, language, declared_gender, is_premium}, rtc: {...}, icebreakers: [...]}`)
- `chat.message`, `chat.delivered`, `chat.typing`, `chat.reaction`, `chat.moderation_warning`
- `session.peer_left`, `session.ended`, `session.reconnected`
- `rtc.offer`, `rtc.answer`, `rtc.ice_candidate`, `rtc.media_state`, `rtc.reconnect`
- `error` (`{code, message}`)
