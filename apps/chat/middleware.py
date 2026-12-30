from __future__ import annotations

import json
import re
from urllib.parse import parse_qs, urlparse

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from channels.security.websocket import WebsocketDenier
from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from django.db.models import Q
from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.authentication import AnonymousPrincipal
from apps.accounts.models import AnonymousSession, User
from apps.core.redis_client import get_async_redis
from apps.core.security import extract_ip_from_headers, hash_ip, hash_token


def _extract_ws_ip(scope) -> str:
    headers = dict(scope.get("headers") or [])
    cf_ip = headers.get(b"cf-connecting-ip", b"").decode("latin1").strip()
    xff = headers.get(b"x-forwarded-for", b"").decode("latin1").strip()
    client = scope.get("client")
    remote = str(client[0]) if client and len(client) >= 1 else "0.0.0.0"
    return extract_ip_from_headers(remote, cf_ip=cf_ip, xff=xff)


@database_sync_to_async
def _is_ip_or_actor_banned(ip_hash_val: str, actor_key: str) -> bool:
    from apps.moderation.models import UserBan

    now = timezone.now()
    return (
        UserBan.objects.filter(is_active=True)
        .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
        .filter(Q(ip_hash=ip_hash_val) | Q(target_key=actor_key))
        .exists()
    )


@database_sync_to_async
def _lookup_user(user_id: str):
    return User.objects.filter(id=user_id, is_active=True, deleted_at__isnull=True).first()


@database_sync_to_async
def _lookup_anon_by_id(session_id: str):
    session = AnonymousSession.objects.filter(id=session_id, is_active=True).first()
    if session and session.is_valid():
        now = timezone.now()
        if (now - session.last_seen_at).total_seconds() >= 60:
            AnonymousSession.objects.filter(id=session.id).update(last_seen_at=now)
        return session
    return None


@database_sync_to_async
def _lookup_anon_by_raw(raw_token: str):
    session = AnonymousSession.objects.filter(
        token_hash=hash_token(raw_token),
        is_active=True,
    ).first()
    if session and session.is_valid():
        now = timezone.now()
        if (now - session.last_seen_at).total_seconds() >= 60:
            AnonymousSession.objects.filter(id=session.id).update(last_seen_at=now)
        return session
    return None


async def _authenticate_ws_scope(scope):
    params = parse_qs(scope.get("query_string", b"").decode("utf-8", errors="ignore"))
    ticket = (params.get("ticket") or [""])[0].strip()
    jwt_token = (params.get("token") or [""])[0].strip()
    anon_token = (params.get("anon_token") or [""])[0].strip()

    ip_hash_val = hash_ip(_extract_ws_ip(scope))
    principal = None
    actor_key = None

    # Preferred: single-use opaque ticket (avoids long-lived JWTs in WS query logs)
    if ticket:
        r = get_async_redis()
        redis_key = f"ws_ticket:{hash_token(ticket)}"
        raw_payload = await r.get(redis_key)
        if raw_payload:
            await r.delete(redis_key)
            try:
                data = json.loads(raw_payload)
                if data.get("actor_type") == "registered":
                    user = await _lookup_user(data["id"])
                    if user:
                        principal = user
                        actor_key = f"u:{user.id}"
                elif data.get("actor_type") == "anonymous":
                    session = await _lookup_anon_by_id(data["id"])
                    if session:
                        principal = AnonymousPrincipal(session)
                        actor_key = f"a:{session.id}"
            except Exception:
                return AnonymousUser()

    # Fallback: JWT / anonymous token (retained for mobile clients & WS tests)
    if principal is None and jwt_token:
        try:
            validated = AccessToken(jwt_token)
            user = await _lookup_user(str(validated["user_id"]))
            if user:
                principal = user
                actor_key = f"u:{user.id}"
        except Exception:
            return AnonymousUser()

    if principal is None and anon_token:
        session = await _lookup_anon_by_raw(anon_token)
        if session:
            principal = AnonymousPrincipal(session)
            actor_key = f"a:{session.id}"

    if principal is None or actor_key is None:
        return AnonymousUser()

    if await _is_ip_or_actor_banned(ip_hash_val, actor_key):
        return AnonymousUser()

    return principal


class SpokemintOriginValidator:
    """
    Validate browser WebSocket Origin headers against CORS_ALLOWED_ORIGINS to stop CSWSH,
    while permitting native/non-browser clients without an Origin header.
    """

    def __init__(self, application):
        self.application = application

    async def __call__(self, scope, receive, send):
        if scope["type"] != "websocket":
            return await self.application(scope, receive, send)

        origin_header = None
        for name, value in scope.get("headers", []):
            if name == b"origin":
                origin_header = value.decode("latin1").strip().lower()
                break

        if origin_header is not None:
            allowed = {o.rstrip("/").lower() for o in settings.CORS_ALLOWED_ORIGINS}
            parsed = urlparse(origin_header)
            normalized = f"{parsed.scheme}://{parsed.netloc}".lower()
            is_allowed = normalized in allowed
            if not is_allowed and getattr(settings, "ALLOW_LAN_AND_TUNNEL_ORIGINS", False):
                for pattern in getattr(settings, "CORS_ALLOWED_ORIGIN_REGEXES", []):
                    if re.match(pattern, normalized):
                        is_allowed = True
                        break
            if not is_allowed:
                denier = WebsocketDenier()
                return await denier(scope, receive, send)

        return await self.application(scope, receive, send)


class WebSocketAuthMiddleware(BaseMiddleware):
    async def __call__(self, scope, receive, send):
        scope["user"] = await _authenticate_ws_scope(scope)
        return await super().__call__(scope, receive, send)
