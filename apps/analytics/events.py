from __future__ import annotations

import logging
from typing import Any

from asgiref.sync import async_to_sync, sync_to_async
from channels.layers import get_channel_layer

from apps.analytics.models import PlatformActivityEvent

logger = logging.getLogger("spokemint.analytics")
ADMIN_LIVE_GROUP = "admin_live_watchers"


def serialize_activity_event(ev: PlatformActivityEvent) -> dict[str, Any]:
    return {
        "id": str(ev.id),
        "event_type": ev.event_type,
        "category": ev.category,
        "actor_key": ev.actor_key,
        "actor_label": ev.actor_label or ev.actor_key or "system",
        "target_key": ev.target_key,
        "summary": ev.summary,
        "metadata": ev.metadata_json or {},
        "created_at": ev.created_at.isoformat(),
    }


def push_admin_live_payload_sync(payload: dict[str, Any]) -> None:
    try:
        layer = get_channel_layer()
        if layer is not None:
            async_to_sync(layer.group_send)(ADMIN_LIVE_GROUP, {"type": "admin.push", "payload": payload})
    except Exception:
        logger.debug("Skipped live admin WS push (sync).", exc_info=True)


async def push_admin_live_payload_async(payload: dict[str, Any]) -> None:
    try:
        layer = get_channel_layer()
        if layer is not None:
            await layer.group_send(ADMIN_LIVE_GROUP, {"type": "admin.push", "payload": payload})
    except Exception:
        logger.debug("Skipped live admin WS push (async).", exc_info=True)


def record_activity_sync(
    *,
    event_type: str,
    category: str,
    summary: str,
    actor_key: str = "",
    actor_label: str = "",
    target_key: str = "",
    metadata: dict[str, Any] | None = None,
    broadcast: bool = True,
) -> PlatformActivityEvent:
    ev = PlatformActivityEvent.objects.create(
        event_type=event_type[:64],
        category=category[:24],
        actor_key=actor_key[:64],
        actor_label=actor_label[:80],
        target_key=target_key[:64],
        summary=summary[:240],
        metadata_json=metadata or {},
    )
    if broadcast:
        push_admin_live_payload_sync(
            {
                "type": "admin.activity",
                "event": serialize_activity_event(ev),
            }
        )
    return ev


async def record_activity_async(
    *,
    event_type: str,
    category: str,
    summary: str,
    actor_key: str = "",
    actor_label: str = "",
    target_key: str = "",
    metadata: dict[str, Any] | None = None,
    broadcast: bool = True,
) -> PlatformActivityEvent:
    def _create() -> PlatformActivityEvent:
        return PlatformActivityEvent.objects.create(
            event_type=event_type[:64],
            category=category[:24],
            actor_key=actor_key[:64],
            actor_label=actor_label[:80],
            target_key=target_key[:64],
            summary=summary[:240],
            metadata_json=metadata or {},
        )

    ev = await sync_to_async(_create)()
    if broadcast:
        await push_admin_live_payload_async(
            {
                "type": "admin.activity",
                "event": serialize_activity_event(ev),
            }
        )
    return ev
