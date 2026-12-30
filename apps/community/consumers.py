from __future__ import annotations

import time
import uuid

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.analytics.events import record_activity_async
from apps.analytics.presence import record_presence_async
from apps.community.models import CommunityRoom, RoomMembership
from apps.community.services import increment_achievement_sync
from apps.core.redis_client import get_async_redis
from apps.core.security import RedisRateLimiter
from apps.moderation.safety import analyze_text_safety, record_safety_strike_async


def _join_room_sync(slug: str, actor: ActorContext) -> tuple[CommunityRoom | None, str | None]:
    if not actor.has_valid_age_consent():
        return None, "Complete the 18+ age check before entering community rooms."
    room = CommunityRoom.objects.filter(slug=slug, is_active=True).first()
    if not room:
        return None, "Topic room not found or inactive."
    member, _ = RoomMembership.objects.get_or_create(
        room=room,
        actor_key=actor.actor_key,
        defaults={"public_alias": actor.public_alias},
    )
    if member.is_banned:
        return None, "You have been removed from this room by moderation."
    increment_achievement_sync(actor.actor_key, "global_explorer", 1, user=actor.user, anon=actor.anonymous_session)
    return room, None


def _check_room_post_allowed_sync(room_id: str, actor_key: str) -> str | None:
    member = RoomMembership.objects.filter(room_id=room_id, actor_key=actor_key).first()
    if not member or member.is_banned:
        return "You are restricted from posting in this topic room."
    if member.muted_until and member.muted_until > timezone.now():
        mins = max(1, int((member.muted_until - timezone.now()).total_seconds() // 60) + 1)
        return f"You are temporarily muted in this room for ~{mins} minute(s)."
    return None


class RoomChatConsumer(AsyncJsonWebsocketConsumer):
    """Moderated public text-only Topic Room consumer (no unrestricted public video broadcast)."""

    async def connect(self):
        user = self.scope.get("user")
        if not user or not getattr(user, "is_authenticated", False):
            await self.close(code=4401)
            return

        self.slug = self.scope["url_route"]["kwargs"]["slug"]
        self.actor = await sync_to_async(ActorContext.from_principal)(user)
        room, err = await sync_to_async(_join_room_sync)(self.slug, self.actor)
        if err or not room:
            await self.close(code=4403)
            return

        r = get_async_redis()
        occupancy = int(await r.scard(f"room:online:{self.slug}") or 0)
        if occupancy >= room.max_capacity:
            await self.close(code=4429)
            return

        self.room = room
        self.group_name = f"topic_room_{self.slug}"
        await r.sadd(f"room:online:{self.slug}", self.actor.actor_key)
        await r.expire(f"room:online:{self.slug}", 3600)
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await record_presence_async(self.actor.actor_key, mode="text", extra={"room_slug": self.slug})
        await record_activity_async(
            event_type="room.joined",
            category="room",
            actor_key=self.actor.actor_key,
            actor_label=self.actor.public_alias,
            summary=f"Joined Topic Room #{self.slug}.",
            metadata={"room_slug": self.slug},
        )

        count = int(await r.scard(f"room:online:{self.slug}") or 1)
        await self.channel_layer.group_send(
            self.group_name,
            {
                "type": "room.push",
                "payload": {
                    "type": "room.presence",
                    "online_count": count,
                    "joined_alias": self.actor.public_alias,
                },
            },
        )

    async def disconnect(self, close_code):
        if not hasattr(self, "group_name"):
            return
        r = get_async_redis()
        await r.srem(f"room:online:{self.slug}", self.actor.actor_key)
        count = int(await r.scard(f"room:online:{self.slug}") or 0)
        await self.channel_layer.group_discard(self.group_name, self.channel_name)
        await self.channel_layer.group_send(
            "topic_room_" + self.slug,
            {"type": "room.push", "payload": {"type": "room.presence", "online_count": count}},
        )
        await record_presence_async(self.actor.actor_key, mode="idle", extra={"room_slug": None})
        await record_activity_async(
            event_type="room.left",
            category="room",
            actor_key=self.actor.actor_key,
            actor_label=self.actor.public_alias,
            summary=f"Left Topic Room #{self.slug}.",
            metadata={"room_slug": self.slug},
        )

    async def room_push(self, event):
        await self.send_json(event["payload"])

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict) or content.get("type") != "room.message":
            return
        allowed, _ = await RedisRateLimiter.check_async(
            f"room_msg:{self.slug}:{self.actor.actor_key}", limit=20, window_seconds=30
        )
        if not allowed:
            await self.send_json(
                {"type": "room.warning", "message": "Please wait briefly before sending another room message."}
            )
            return

        body = str(content.get("body", "")).strip()[:800]
        if not body:
            return
        mute_err = await sync_to_async(_check_room_post_allowed_sync)(str(self.room.id), self.actor.actor_key)
        if mute_err:
            await self.send_json({"type": "room.warning", "message": mute_err})
            return
        assessment = analyze_text_safety(body)
        await record_safety_strike_async(self.actor.actor_key, assessment)
        if assessment.should_block_message:
            await self.send_json({"type": "room.warning", "message": assessment.reason})
            return

        await self.channel_layer.group_send(
            self.group_name,
            {
                "type": "room.push",
                "payload": {
                    "type": "room.message",
                    "message_id": str(uuid.uuid4()),
                    "sender_alias": self.actor.public_alias,
                    "sender_is_me_key": self.actor.actor_key,
                    "body": body,
                    "sent_at": int(time.time() * 1000),
                },
            },
        )
