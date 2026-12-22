from __future__ import annotations

import threading
from typing import Any

import fakeredis
import fakeredis.aioredis
import redis
import redis.asyncio as aioredis
from django.conf import settings

_lock = threading.Lock()
_fake_server: fakeredis.FakeServer | None = None
_sync_client: Any = None
_async_client: Any = None


def _get_fake_server() -> fakeredis.FakeServer:
    global _fake_server
    if _fake_server is None:
        _fake_server = fakeredis.FakeServer()
    return _fake_server


def get_sync_redis():
    """Return a live Redis client, or a shared in-process FakeRedis when configured."""
    global _sync_client
    with _lock:
        if settings.REDIS_LIVE:
            if _sync_client is None:
                _sync_client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
            return _sync_client

        if not settings.USE_FAKEREDIS_FALLBACK:
            raise RuntimeError("Redis is unreachable and USE_FAKEREDIS_FALLBACK is False.")

        if _sync_client is None:
            _sync_client = fakeredis.FakeRedis(server=_get_fake_server(), decode_responses=True)
        return _sync_client


def get_async_redis():
    """Return an async Redis client sharing the same FakeServer in dev/test fallback mode."""
    global _async_client
    with _lock:
        if settings.REDIS_LIVE:
            if _async_client is None:
                _async_client = aioredis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
            return _async_client

        if not settings.USE_FAKEREDIS_FALLBACK:
            raise RuntimeError("Redis is unreachable and USE_FAKEREDIS_FALLBACK is False.")

        if _async_client is None:
            _async_client = fakeredis.aioredis.FakeRedis(
                server=_get_fake_server(),
                decode_responses=True,
            )
        return _async_client


def reset_redis_for_tests() -> None:
    """Clear in-memory FakeRedis state cleanly between automated tests."""
    global _fake_server, _sync_client, _async_client
    with _lock:
        if not settings.REDIS_LIVE:
            _fake_server = fakeredis.FakeServer()
            _sync_client = None
            _async_client = None
