from __future__ import annotations

import json
import time
from typing import Any, Dict

from apps.core.redis_client import get_async_redis, get_sync_redis

PRESENCE_ONLINE_KEY = "presence:online"
PRESENCE_MODE_KEY = "presence:mode:"
PRESENCE_META_KEY = "presence:meta"
PRESENCE_TTL_SECONDS = 45


def _merge_meta(existing_raw: str | bytes | None, actor_key: str, mode: str, now: float, extra: dict[str, Any] | None) -> dict[str, Any]:
    meta: dict[str, Any] = {}
    if existing_raw:
        try:
            meta = json.loads(existing_raw)
        except Exception:
            meta = {}
    meta.setdefault("actor_key", actor_key)
    meta.setdefault("connected_at", now)
    meta["mode"] = mode
    meta["last_seen"] = now
    if extra:
        for k, v in extra.items():
            if v is None:
                meta.pop(k, None)
            else:
                meta[k] = v
    return meta


def record_presence_sync(actor_key: str, mode: str = "idle", extra: dict[str, Any] | None = None) -> None:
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
    meta = _merge_meta(r.hget(PRESENCE_META_KEY, actor_key), actor_key, mode, now, extra)
    r.hset(PRESENCE_META_KEY, actor_key, json.dumps(meta))


async def record_presence_async(actor_key: str, mode: str = "idle", extra: dict[str, Any] | None = None) -> None:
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
    existing = await r.hget(PRESENCE_META_KEY, actor_key)
    meta = _merge_meta(existing, actor_key, mode, now, extra)
    await r.hset(PRESENCE_META_KEY, actor_key, json.dumps(meta))


def remove_presence_sync(actor_key: str) -> None:
    r = get_sync_redis()
    r.zrem(PRESENCE_ONLINE_KEY, actor_key)
    r.hdel(PRESENCE_META_KEY, actor_key)
    for m in ("text", "voice", "video"):
        r.zrem(f"{PRESENCE_MODE_KEY}{m}", actor_key)


async def remove_presence_async(actor_key: str) -> None:
    r = get_async_redis()
    await r.zrem(PRESENCE_ONLINE_KEY, actor_key)
    await r.hdel(PRESENCE_META_KEY, actor_key)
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


def get_online_actors_snapshot_sync() -> list[dict[str, Any]]:
    """Return every currently online authenticated actor with server-tracked heartbeat metadata."""
    r = get_sync_redis()
    now = time.time()
    cutoff = now - PRESENCE_TTL_SECONDS
    r.zremrangebyscore(PRESENCE_ONLINE_KEY, 0, cutoff)
    online_pairs = r.zrevrange(PRESENCE_ONLINE_KEY, 0, 500, withscores=True) or []
    online_keys = [
        (k.decode("utf-8") if isinstance(k, bytes) else str(k), float(score))
        for k, score in online_pairs
    ]
    if not online_keys:
        return []
    key_list = [k for k, _ in online_keys]
    raw_metas = r.hmget(PRESENCE_META_KEY, key_list)
    active_sessions_raw = r.mget([f"mm:active:{k}" for k in key_list])

    results: list[dict[str, Any]] = []
    for idx, (actor_key, last_score) in enumerate(online_keys):
        meta: dict[str, Any] = {}
        raw = raw_metas[idx] if raw_metas and idx < len(raw_metas) else None
        if raw:
            try:
                meta = json.loads(raw)
            except Exception:
                meta = {}
        active_sid = active_sessions_raw[idx] if active_sessions_raw and idx < len(active_sessions_raw) else None
        if isinstance(active_sid, bytes):
            active_sid = active_sid.decode("utf-8")
        connected_at = float(meta.get("connected_at") or last_score)
        results.append(
            {
                "actor_key": actor_key,
                "mode": meta.get("mode", "idle"),
                "current_page": meta.get("current_page", "/"),
                "room_slug": meta.get("room_slug"),
                "active_session_id": active_sid or meta.get("session_id"),
                "connected_at": connected_at,
                "last_seen": last_score,
                "online_seconds": max(0, int(now - connected_at)),
            }
        )
    return results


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
