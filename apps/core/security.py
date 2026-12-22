from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from typing import Tuple

from django.conf import settings
from django.http import HttpRequest

from apps.core.redis_client import get_async_redis, get_sync_redis


def get_client_ip(request: HttpRequest) -> str:
    """Extract client IP while handling reverse proxies and Cloudflare headers."""
    cf_ip = request.META.get("HTTP_CF_CONNECTING_IP")
    if cf_ip:
        return cf_ip.strip()
    xff = request.META.get("HTTP_X_FORWARDED_FOR")
    if xff:
        return xff.split(",")[0].strip()
    return (request.META.get("REMOTE_ADDR") or "0.0.0.0").strip()


def hash_ip(ip_address: str) -> str:
    """One-way keyed HMAC hash so raw IPs are never stored in plain columns."""
    salt = settings.IP_HASH_SALT.encode("utf-8")
    return hmac.new(salt, ip_address.strip().encode("utf-8"), hashlib.sha256).hexdigest()


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_opaque_token(prefix: str = "") -> str:
    token = secrets.token_urlsafe(32)
    return f"{prefix}{token}" if prefix else token


class RedisRateLimiter:
    """Fixed/sliding hybrid rate limiter backed by Redis."""

    @staticmethod
    def check_sync(bucket: str, limit: int, window_seconds: int) -> Tuple[bool, int]:
        client = get_sync_redis()
        slot = int(time.time() // window_seconds)
        key = f"rl:{bucket}:{slot}"
        count = client.incr(key)
        if count == 1:
            client.expire(key, window_seconds + 2)
        remaining = max(0, limit - int(count))
        return int(count) <= limit, remaining

    @staticmethod
    async def check_async(bucket: str, limit: int, window_seconds: int) -> Tuple[bool, int]:
        client = get_async_redis()
        slot = int(time.time() // window_seconds)
        key = f"rl:{bucket}:{slot}"
        count = await client.incr(key)
        if count == 1:
            await client.expire(key, window_seconds + 2)
        remaining = max(0, limit - int(count))
        return int(count) <= limit, remaining
