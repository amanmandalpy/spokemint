# Spokemint Technical Architecture (`spokemint.chat`)

## 1. High-Level System Overview

Spokemint is a modular, horizontally scalable real-time communication platform composed of four primary layers:

1. **Client Layer**
   - **Web Application (`frontend/`):** Next.js (App Router) + React + TypeScript + Tailwind CSS + Framer Motion. Supports SSR/SSG for SEO public pages, full 13-language localization (with Arabic RTL), and real-time WebSocket + WebRTC communication.
2. **Edge & Transport Layer (`infrastructure/`)**
   - **Cloudflare:** DNS, DDoS mitigation, WAF rate rules, SSL termination at edge, CDN caching for public static/marketing assets (strictly bypassing `/api/`, `/ws/`, and private chat sessions).
   - **Nginx:** Reverse proxy terminating TLS (in self-hosted setups), routing HTTP traffic to Django/Next.js and upgrading `/ws/` connections to Django Channels ASGI workers (`daphne`/`uvicorn`), plus security headers (`CSP`, `HSTS`, `X-Frame-Options`).
3. **Application & Real-Time Layer (`config/`, `apps/`)**
   - **Django 5.2 + DRF:** REST APIs, JWT authentication (`SimpleJWT` short-lived access + rotating refresh tokens), anonymous signed session tokens, Razorpay payment verification & webhooks, moderation workflow, RBAC admin portal.
   - **Django Channels (ASGI):** Authenticatable WebSocket gateway handling:
     - Live presence heartbeat & real-time online user count broadcasts
     - Matchmaking lifecycle (`queue.join`, `queue.leave`, `match.found`, `session.next`, `session.end`)
     - Ephemeral text chat (`chat.message`, `chat.delivered`, `chat.typing`, `chat.reaction`)
     - WebRTC signaling (`rtc.offer`, `rtc.answer`, `rtc.ice_candidate`, `rtc.media_state`, `rtc.reconnect`)
   - **Celery Workers & Beat:** Asynchronous email verification, expired queue/session cleanup, DPDP retention pruning, moderation risk aggregation, and analytics rollups.
4. **Data & Media Layer**
   - **PostgreSQL 16/18:** Relational system of record (UUID primary keys, indexed constraints, connection pooling via `CONN_MAX_AGE` / PgBouncer).
   - **Redis:** Matchmaking priority sorted sets, distributed `SET NX PX` matching locks, skip-cooldown sets, real-time presence keys, sliding-window rate limits, Celery broker, and Channels layer.
   - **WebRTC Media Plane (`rtc/`):**
     - **Configurable Provider:** `livekit` (server-signed LiveKit room JWTs when `LIVEKIT_URL`/`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` are configured) or `webrtc_p2p` (direct peer-to-peer WebRTC via Django Channels signaling + HMAC time-limited `coturn` TURN/STUN credentials).

---

## 2. Matchmaking Engine Design (`apps/matchmaking`)

The matchmaking engine operates atomically using Redis so concurrent users are matched safely without race conditions, self-matches, or duplicate sessions:

1. **Eligibility & Pre-Flight:**
   - Caller must hold a valid verified User JWT or AnonymousSession token AND a valid server-issued **18+ Age Assurance Consent** record, and must NOT have an active ban.
   - Duplicate check: `active_session:<actor_key>` is verified so one identity cannot join two rooms simultaneously.
2. **Queue Entry:**
   - Ticket stored in `mm:ticket:<actor_key>` hash (`mode`, `gender_declared`, `gender_filter`, `country`, `region`, `language`, `interests`, `is_premium`, `enqueued_at`, `expires_at`).
   - Actor added to mode-specific Redis sorted set `mm:queue:<mode>` (score = priority-adjusted timestamp: Premium priority matching gives an early queue weight while preserving fairness).
3. **Atomic Matching Algorithm:**
   - Acquires per-mode or candidate distributed lock (`mm:lock:<candidate_key>`) using `SET NX PX` with owner verification token.
   - Filters candidates in `mm:queue:<mode>`:
     - `candidate != self`
     - Mutual compatibility: mode matches; language matches (or `'any'`); country/region filter matches if specified; self-declared gender matches filter if specified (with explicit preference relaxation after configurable wait window if requested, never guaranteeing matches).
     - Neither actor has blocked the other (`BlockedUser` / Redis cache `blocks:<actor_key>`).
     - Not in recent skip cooldown (`mm:skip:<actor_key>:<candidate_key>`, TTL 180s).
   - On match: atomically removes both from `mm:queue:<mode>`, creates `ChatSession` + two `ChatParticipant` rows, assigns `rtc_room_id` + `rtc_provider` credentials, sets `active_session:<actor>`, and pushes `match.found` WebSocket events to both channel groups.
4. **Skip (`Next`) & Disconnect:**
   - Calling `Next` marks current `ChatSession` ended (`skip`), writes symmetric 180s skip-cooldown keys in Redis, notifies peer (`session.peer_left`), clears `active_session`, and optionally re-enqueues the actor cleanly.
   - Unexpected WebSocket disconnect starts a short grace period (15s) for transient browser network recovery before closing the session and notifying the peer.

---

## 3. Ephemeral Messaging & Privacy-by-Design

- **Default Ephemeral Mode:** Text chat payloads are relayed via Redis/Channels directly between active participants and are **not stored in PostgreSQL** by default (`EPHEMERAL_CHAT_DEFAULT=True`).
- **Audio/Video Privacy:** Media streams flow Peer-to-Peer / via LiveKit SFU / TURN relay without server recording.
- **Minimal Safety Metadata:** Only non-content session metadata (timestamps, mode, actor references, report category) is retained for moderation/abuse defense and automatically pruned per configurable DPDP retention policies (`RETENTION_SESSION_DAYS=30`, `RETENTION_REPORT_DAYS=90`).
