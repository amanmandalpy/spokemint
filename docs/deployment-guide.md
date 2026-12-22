# Spokemint Production Deployment Guide

## 1. Infrastructure Components (`docker-compose.yml`)
- **`nginx`:** TLS reverse proxy & static asset handler (`/` → Next.js frontend, `/api/`, `/admin/`, `/ws/` → Django Daphne ASGI, `/api/v1/core/health/` health check).
- **`backend_api`:** Gunicorn / Uvicorn workers serving Django REST & Admin.
- **`backend_ws`:** Daphne ASGI workers handling `/ws/` WebSocket connections backed by `channels-redis`.
- **`celery_worker` & `celery_beat`:** Background cleanup (expired queues, DPDP retention pruning, analytics).
- **`frontend`:** Next.js production server (`next build && next start`).
- **`postgres`:** PostgreSQL 16+ with persistent volume and automated `pg_dump` backup script (`infrastructure/deployment/backup-db.sh`).
- **`redis`:** Redis 7+ (`appendonly yes`) for matchmaking queues, distributed locks, presence, rate limiting, and Channels pub/sub.
- **`coturn`:** TURN/STUN server (`infrastructure/docker/coturn/turnserver.conf`) using shared HMAC `use-auth-secret` for NAT traversal.
- **`livekit` (optional/recommended at scale):** Production WebRTC SFU configured via `RTC_PROVIDER=livekit`.

## 2. Step-by-Step Deployment
1. Copy `.env.example` to `.env` and set strong random secrets (`DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD`, `TURN_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, optional `LIVEKIT_*` & `GOOGLE_OAUTH_CLIENT_ID`).
2. Configure DNS in Cloudflare (proxied HTTPS for web/API, DNS-only or WebSocket-enabled proxy for `wss://` and TURN UDP/TCP ports `3478`, `5349`, `49152-65535`).
3. Provision TLS certificates (`infrastructure/nginx/ssl/` via Certbot or Cloudflare Origin CA).
4. Start stack:
   ```bash
   docker compose up -d --build
   docker compose exec backend_api python manage.py migrate
   docker compose exec backend_api python manage.py seed_initial_data
   docker compose exec backend_api python manage.py createsuperuser
   ```
5. Verify health checks:
   - `GET /api/v1/core/health/` returns `200 OK` (`database: ok`, `redis: ok`).
   - Schedule `infrastructure/deployment/backup-db.sh` via cron/systemd timer for daily encrypted PostgreSQL snapshots.
