from __future__ import annotations

import time
from typing import Dict

from apps.core.redis_client import get_async_redis, get_sync_redis

PRESENCE_ONLINE_KEY = "presence:online"
PRESENCE_MODE_KEY = "presence:mode:"
PRESENCE_TTL_SECONDS = 45


def record_presence_sync(actor_key: str, mode: str = "idle") -> None:
    r = get_sync_redis()
    now = time.time()
    cutoff = now - PRESENCE_TTL_SECONDS
    r.zadd(PRESENCE_ONLINE_KEY, {actor_key: now})
    r.zremrangebyscore(PRESENCE_ONLINE_KEY, 0, cutoff)
    for m in ("text", "voice", "video"):
        r.zrem(f"{PRESENCE_MODE_KEY}{m}", actor_key)
    if mode in ("text", "voice", "video"):
        r.zadd(f"{PRESENCE_MODE_KEY}{mode}", {actor_key: now})
        r.zremrangebyscore(f"{PRESENCE_MODE_KEY}{mode}", 0, cutoff)


async def record_presence_async(actor_key: str, mode: str = "idle") -> None:
    r = get_async_redis()
    now = time.time()
    cutoff = now - PRESENCE_TTL_SECONDS
    await r.zadd(PRESENCE_ONLINE_KEY, {actor_key: now})
    await r.zremrangebyscore(PRESENCE_ONLINE_KEY, 0, cutoff)
    for m in ("text", "voice", "video"):
        await r.zrem(f"{PRESENCE_MODE_KEY}{m}", actor_key)
    if mode in ("text", "voice", "video"):
        await r.zadd(f"{PRESENCE_MODE_KEY}{mode}", {actor_key: now})
        await r.zremrangebyscore(f"{PRESENCE_MODE_KEY}{mode}", 0, cutoff)


async def remove_presence_async(actor_key: str) -> None:
    r = get_async_redis()
    await r.zrem(PRESENCE_ONLINE_KEY, actor_key)
    for m in ("text", "voice", "video"):
        await r.zrem(f"{PRESENCE_MODE_KEY}{m}", actor_key)


def get_live_presence_stats_sync() -> Dict[str, int]:
    r = get_sync_redis()
    now = time.time()
    cutoff = now - PRESENCE_TTL_SECONDS
    r.zremrangebyscore(PRESENCE_ONLINE_KEY, 0, cutoff)
    online_total = int(r.zcard(PRESENCE_ONLINE_KEY) or 0)
    counts = {}
    for m in ("text", "voice", "video"):
        key = f"{PRESENCE_MODE_KEY}{m}"
        r.zremrangebyscore(key, 0, cutoff)
        counts[f"{m}_active"] = int(r.zcard(key) or 0)
    return {
        "online_total": online_total,
        "text_active": counts["text_active"],
        "voice_active": counts["voice_active"],
        "video_active": counts["video_active"],
    }


async def get_live_presence_stats_async() -> Dict[str, int]:
    r = get_async_redis()
    now = time.time()
    cutoff = now - PRESENCE_TTL_SECONDS
    await r.zremrangebyscore(PRESENCE_ONLINE_KEY, 0, cutoff)
    online_total = int(await r.zcard(PRESENCE_ONLINE_KEY) or 0)
    counts = {}
    for m in ("text", "voice", "video"):
        key = f"{PRESENCE_MODE_KEY}{m}"
        await r.zremrangebyscore(key, 0, cutoff)
        counts[f"{m}_active"] = int(await r.zcard(key) or 0)
    return {
        "online_total": online_total,
        "text_active": counts["text_active"],
        "voice_active": counts["voice_active"],
        "video_active": counts["video_active"],
    }
