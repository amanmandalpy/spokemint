# Spokemint Security, Privacy & Age Safety Guide

## 1. Threat Model & Defense Controls
- **Authentication:** Short-lived JWT access tokens (`15 min`) + rotating refresh tokens (`7 days`) with token blacklisting on logout/revocation. Anonymous sessions use cryptographically random 256-bit tokens hashed with SHA-256 in the database; internal UUIDs are never exposed to strangers in chat or WebRTC signaling.
- **Transport & Web Security:** HTTPS/TLS enforced in Nginx/Cloudflare (`HSTS`), `Secure`/`HttpOnly`/`SameSite=Lax` cookies, CSRF protection on cookie/admin endpoints, strict CORS origin allowlist, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, Content Security Policy (CSP), and ORM parameterized queries preventing SQL injection.
- **Secret Hygiene:** All signing keys (`DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY`), `TURN_SECRET`, `LIVEKIT_API_SECRET`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` stay strictly server-side in environment variables.
- **WebRTC Security:** Time-limited HMAC TURN credentials (`TTL <= 600s`); DTLS-SRTP encrypted peer/LiveKit media; zero server-side recording of video or audio streams; camera/microphone accessed solely after explicit user permission.
- **Abuse & Rate Limiting:** Redis sliding-window rate limits on anonymous token issuance, login/registration attempts, matchmaking queue joins, WebSocket chat messages, and report endpoints; IP-hash tracking for ban evasion detection.

## 2. Age Safety (18+ Only) & Human-in-the-Loop Moderation
- **Age Assurance Flow:** Before entering any matchmaking queue, users must pass a server-backed eligibility check confirming birth year (must indicate 18+ years old) and scrolling/accepting the 18+ Safety & Terms pledge. A mere unverified checkbox is never treated as reliable verification; high-risk or suspected-minor signals trigger immediate restriction.
- **Suspected Minor Escalation:** Reporting any user under `suspected_minor` immediately terminates the active session, blocks future matching, raises a `critical` moderation ticket, places an immediate protective restriction pending human moderator verification, and logs an audit entry.
- **Automated Risk Signals + Human Review:** Text abuse, scam URLs, hate speech, and threat detectors score messages/reports automatically, warn or rate-limit obvious spam, and route serious enforcement (permanent bans) to human moderators (`ModerationCase.requires_human_review = True`). No user receives an irreversible permanent ban solely from unverified AI output.

## 3. Indian DPDP Act & Data Minimization
- **Minimal Collection:** Only data required for service operation, payment compliance, and safety enforcement is stored. Ephemeral messaging does not write private chat text to disk by default.
- **Purpose & Retention Disclosure:** Privacy notice explicitly documents data categories, purposes (matching, safety, billing), and retention periods (`AnonymousSession`: 7 days; `ChatSession` metadata: 30 days; `UserReport` / `ModerationCase`: 90 days; billing/tax logs per statutory obligation).
- **User Rights:** Explicit consent logging (`UserConsent`), self-service account deletion endpoint (`DELETE /api/v1/auth/me/delete/`) and web page (`/account-deletion`), and transparent 30-day safety metadata retention notice.
