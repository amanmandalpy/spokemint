from __future__ import annotations

import hashlib
import hmac
import ipaddress
import secrets
import time
from typing import Tuple

from django.conf import settings
from django.http import HttpRequest

from apps.core.redis_client import get_async_redis, get_sync_redis


def _parse_ip(raw: str) -> str | None:
    candidate = (raw or "").strip()
    if not candidate:
        return None
    if candidate.startswith("[") and "]" in candidate:
        candidate = candidate[1 : candidate.index("]")]
    elif candidate.count(":") == 1 and "." in candidate:
        candidate = candidate.split(":", 1)[0]
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def _is_trusted_proxy(remote_ip: str) -> bool:
    trusted_entries = getattr(settings, "TRUSTED_PROXY_IPS", [])
    if not trusted_entries:
        return False
    if "*" in trusted_entries:
        return True
    try:
        addr = ipaddress.ip_address(remote_ip)
    except ValueError:
        return False
    for entry in trusted_entries:
        try:
            if "/" in entry:
                if addr in ipaddress.ip_network(entry, strict=False):
                    return True
            elif addr == ipaddress.ip_address(entry):
                return True
        except ValueError:
            continue
    return False


def extract_ip_from_headers(remote_addr: str, cf_ip: str = "", xff: str = "") -> str:
    """
    Extract client IP safely. Only trust Cloudflare/X-Forwarded-For headers when
    the direct TCP peer (remote_addr) is in settings.TRUSTED_PROXY_IPS.
    """
    direct_ip = _parse_ip(remote_addr) or "0.0.0.0"
    if _is_trusted_proxy(direct_ip):
        parsed_cf = _parse_ip(cf_ip)
        if parsed_cf:
            return parsed_cf
        if xff:
            for part in xff.split(","):
                parsed_xff = _parse_ip(part)
                if parsed_xff:
                    return parsed_xff
    return direct_ip


def get_client_ip(request: HttpRequest) -> str:
    """Extract client IP while validating trusted reverse proxies and Cloudflare headers."""
    return extract_ip_from_headers(
        request.META.get("REMOTE_ADDR") or "0.0.0.0",
        cf_ip=request.META.get("HTTP_CF_CONNECTING_IP") or "",
        xff=request.META.get("HTTP_X_FORWARDED_FOR") or "",
    )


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
