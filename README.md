# Spokemint (`spokemint.chat`) — Real-Time Random Communication Platform

A production-oriented, privacy-first **Django + Django Channels + Redis + Next.js** platform for anonymous 18+ random text, voice, and video conversations.

---

## Project Structure (Django-First Architecture)

```text
spokemint/
├── manage.py                  # Django CLI & ASGI/WSGI entrypoint
├── pytest.ini                 # Pytest configuration (config.settings)
├── docker-compose.yml         # PostgreSQL, Redis, Daphne ASGI, Gunicorn, Celery, Next.js, Coturn, Nginx
├── .env.example               # Environment variable template (no hardcoded secrets)
├── config/                    # Django project configuration
│   ├── settings.py            # DB/Redis/FakeRedis dev fallback, JWT, CORS, Security, TURN/LiveKit
│   ├── urls.py                # Modular API v1 & Django Admin URL routing
│   ├── asgi.py                # HTTP + Channels WebSocket protocol router & Origin/Auth middleware
│   ├── wsgi.py                # Sync WSGI entrypoint for Gunicorn
│   └── celery.py              # Periodic queue cleanup, DPDP pruning, and subscription expiry jobs
├── apps/                      # Domain-driven Django applications
│   ├── accounts/              # Registered JWT auth, Anonymous session tokens, 18+ AgeConsent, TOTP MFA
│   ├── matchmaking/           # Redis sorted-set queues, distributed locking, 180s skip cooldowns
│   ├── chat/                  # Ephemeral WebSocket consumer, auto-translation, starters, call metrics
│   ├── rtc/                   # Peer-to-peer WebRTC signaling + HMAC TURN & optional LiveKit SFU tokens
│   ├── moderation/            # Reporting, instant blocking, risk classifier, bans, appeals, RBAC
│   ├── subscriptions/         # Free / Weekly / Monthly / Yearly plans & entitlement management
│   ├── payments/              # Razorpay server-side orders, HMAC signature verification, webhooks, refunds
│   ├── community/             # Mutual-consent friends, topic rooms, referral rewards, achievements
│   ├── notifications/         # In-app notification inbox & push token management
│   ├── analytics/             # Real-time online presence telemetry & Admin Ops metrics APIs
│   └── core/                  # Countries, languages, CMS pages, support tickets, health checks, rate limiter
├── requirements/              # base.txt, dev.txt, prod.txt
├── tests/                     # 19 automated pytest unit, integration, security & concurrency tests
├── frontend/                  # Next.js 15 App Router + TypeScript + Tailwind CSS + Framer Motion UI
├── infrastructure/            # Dockerfiles, Nginx TLS/CSP config, Coturn config, gateway.js, DB backup
└── docs/                      # Architecture, Database Schema, API/WS Reference, Security & Deployment
```

---

## Key Engineering Highlights (Interview Talking Points)

1. **Atomic Matchmaking (`apps/matchmaking/engine.py`):**
   - Uses Redis queues (`mm:queue:<mode>`), per-actor distributed locks (`SET NX PX` via `mm:lock:*`), self-match & duplicate-session guards (`mm:active:*`), 180-second mutual skip cooldowns, and `15s` reconnect hold (`mm:hold_pending:*`) so disconnected peers don't leave ghost session locks.
2. **Real-Time Transport (`apps/chat/consumers.py` + `config/asgi.py`):**
   - WebSockets authenticate via **single-use, short-lived `ws-ticket`** tokens (avoiding JWT leakage in URL logs) wrapped with a **CSWSH origin validator** (`SpokemintOriginValidator`).
   - Ephemeral messaging relays directly over Redis Channels without storing private chat history (`EPHEMERAL_CHAT_DEFAULT=True`).
3. **WebRTC Audio/Video & Security (`apps/rtc/`):**
   - Generates time-limited HMAC coturn TURN credentials and optional LiveKit JWTs strictly server-side. Never exposes API/TURN secrets to the client.
4. **Payments & Security (`apps/payments/`, `apps/moderation/`):**
   - Explicit confirmation check + server-side Razorpay HMAC signature and idempotent webhook verification.
   - Sliding-window Redis rate limiting, IP/device ban checks, human-reviewed moderation escalation, RBAC roles (`Super Admin`, `Moderator`, `Support Agent`, `Finance Admin`), and TOTP Admin MFA.

---

## Quick Local Setup & Commands

### 1. Django Backend + Tests (Ready to run via `.venv`)
```powershell
# Activate virtual environment
.\.venv\Scripts\Activate.ps1

# Apply migrations & seed countries/languages/plans/rooms
python manage.py migrate
python manage.py seed_initial_data

# Run full test suite (19 tests using SQLite + FakeRedis fallback when Redis is absent)
pytest -v

# Run ASGI server (HTTP + WebSockets + Django Admin)
python -m daphne -b 127.0.0.1 -p 8000 config.asgi:application
```

### 2. Next.js Frontend (`frontend/`)
*(Requires Node.js 20+ installed on `PATH`: `winget install OpenJS.NodeJS.LTS`)*
```powershell
cd frontend
npm install
npm run typecheck
npm run dev
```
Access:
- Frontend UI: `http://localhost:3000`
- Django API & Admin: `http://127.0.0.1:8000/admin/` and `http://127.0.0.1:8000/api/v1/core/health/`

### 3. Production Stack (Docker)
```bash
cp .env.example .env
docker compose up -d --build
```

---

## Architecture & Reference Docs
- [System Architecture](docs/architecture.md)
- [Database Schema](docs/database-schema.md)
- [API & WebSocket Reference](docs/api-documentation.md)
- [Security, DPDP & Age Safety](docs/security-guide.md)
- [Production Deployment](docs/deployment-guide.md)
