from __future__ import annotations

import asyncio
import time
import uuid
from datetime import timedelta
from urllib.parse import parse_qs

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.conf import settings
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.analytics.consumers import build_live_admin_snapshot_sync
from apps.analytics.events import push_admin_live_payload_async
from apps.analytics.presence import (
    get_live_presence_stats_async,
    record_presence_async,
    remove_presence_async,
)
from apps.chat.models import ChatParticipant, ChatSession, Message
from apps.core.redis_client import get_async_redis
from apps.core.security import RedisRateLimiter
from apps.matchmaking.engine import RECONNECT_GRACE_SECONDS, MatchmakingEngine, actor_group_name
from apps.moderation.safety import analyze_text_safety, record_safety_strike_async


def _verify_session_peer_sync(session_id: str, actor_key: str) -> list[str]:
    session = ChatSession.objects.filter(id=session_id, status="active").first()
    if not session:
        return []
    participants = list(ChatParticipant.objects.filter(session=session).values_list("actor_key", flat=True))
    if actor_key not in participants:
        return []
    return [pk for pk in participants if pk != actor_key]


def _maybe_persist_message_sync(session_id: str, sender_key: str, body: str) -> None:
    if not settings.PERSIST_MESSAGES:
        return
    Message.objects.create(
        session_id=session_id,
        sender_key=sender_key,
        body=body,
        expires_at=timezone.now() + timedelta(hours=24),
    )


class SpokemintChatConsumer(AsyncJsonWebsocketConsumer):
    """
    Unified real-time WebSocket consumer handling:
    - Live presence telemetry
    - Matchmaking queue join / leave / match push
    - Ephemeral text messaging, typing indicators, emoji reactions, spam guard
    - WebRTC SDP offer/answer/ICE signaling & media state sync
    """

    async def connect(self):
        user = self.scope.get("user")
        if not user or not getattr(user, "is_authenticated", False):
            await self.close(code=4401)
            return

        self.actor = await sync_to_async(ActorContext.from_principal)(user)
        self.actor_key = self.actor.actor_key
        self.actor_group = actor_group_name(self.actor_key)
        self.current_mode = "idle"
        qs = parse_qs(self.scope.get("query_string", b"").decode("utf-8"))
        self.recovery_enabled = qs.get("recovery", ["0"])[0] == "1"

        await self.channel_layer.group_add(self.actor_group, self.channel_name)
        await self.channel_layer.group_add("presence_watchers", self.channel_name)
        await self.accept()

        await record_presence_async(self.actor_key, mode="idle")
        stats = await get_live_presence_stats_async()
        await self.channel_layer.group_send(
            "presence_watchers",
            {"type": "spokemint.push", "payload": {"type": "presence.stats", **stats}},
        )
        await push_admin_live_payload_async(await sync_to_async(build_live_admin_snapshot_sync)())

    async def disconnect(self, close_code):
        if not hasattr(self, "actor_key"):
            return
        await MatchmakingEngine.leave_queue(self.actor_key)

        if self.recovery_enabled:
            hold_sid, hold_peers = await MatchmakingEngine.hold_for_reconnect(self.actor_key)
            if hold_sid and hold_peers:
                for pk in hold_peers:
                    await self.channel_layer.group_send(
                        actor_group_name(pk),
                        {
                            "type": "spokemint.push",
                            "payload": {
                                "type": "session.peer_reconnecting",
                                "session_id": hold_sid,
                                "timeout_seconds": RECONNECT_GRACE_SECONDS,
                            },
                        },
                    )
                actor_key = self.actor_key
                channel_layer = self.channel_layer

                async def _finalize_if_dropped():
                    await asyncio.sleep(RECONNECT_GRACE_SECONDS + 1)
                    r = get_async_redis()
                    if await r.get(f"mm:active:{actor_key}") == hold_sid:
                        # Clean up if peer has not resumed via session.resume within grace window
                        still_pending = await r.get(f"mm:hold_pending:{hold_sid}:{actor_key}")
                        if still_pending:
                            await r.delete(f"mm:hold_pending:{hold_sid}:{actor_key}")
                            sid, peers = await MatchmakingEngine.end_active_session(actor_key, reason="disconnect")
                            for pk in peers:
                                await channel_layer.group_send(
                                    actor_group_name(pk),
                                    {
                                        "type": "spokemint.push",
                                        "payload": {
                                            "type": "session.peer_left",
                                            "session_id": sid,
                                            "reason": "disconnect_timeout",
                                        },
                                    },
                                )

                asyncio.create_task(_finalize_if_dropped())
            else:
                await self._end_disconnect_immediately()
        else:
            await self._end_disconnect_immediately()

        await remove_presence_async(self.actor_key)
        await self.channel_layer.group_discard(self.actor_group, self.channel_name)
        await self.channel_layer.group_discard("presence_watchers", self.channel_name)

        stats = await get_live_presence_stats_async()
        await self.channel_layer.group_send(
            "presence_watchers",
            {"type": "spokemint.push", "payload": {"type": "presence.stats", **stats}},
        )
        await push_admin_live_payload_async(await sync_to_async(build_live_admin_snapshot_sync)())

    async def _end_disconnect_immediately(self):
        session_id, peer_keys = await MatchmakingEngine.end_active_session(
            self.actor_key, reason="disconnect"
        )
        for pk in peer_keys:
            await self.channel_layer.group_send(
                actor_group_name(pk),
                {
                    "type": "spokemint.push",
                    "payload": {
                        "type": "session.peer_left",
                        "session_id": session_id,
                        "reason": "disconnect",
                    },
                },
            )

    async def spokemint_push(self, event):
        await self.send_json(event["payload"])

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict):
            return
        event_type = content.get("type", "")

        if event_type == "presence.ping":
            await record_presence_async(self.actor_key, mode=self.current_mode)
            stats = await get_live_presence_stats_async()
            await self.send_json({"type": "presence.stats", **stats})
            return

        if event_type == "session.resume":
            sid = str(content.get("session_id", "")).strip()
            ok, peer_keys = await MatchmakingEngine.resume_session(self.actor_key, sid)
            if ok:
                await self.send_json({"type": "session.resumed", "session_id": sid})
                for pk in peer_keys:
                    await self.channel_layer.group_send(
                        actor_group_name(pk),
                        {"type": "spokemint.push", "payload": {"type": "session.resumed", "session_id": sid}},
                    )
            else:
                await self.send_json(
                    {"type": "session.ended", "session_id": sid, "reason": "reconnect_expired"}
                )
            return

        if event_type == "queue.join":
            allowed, _ = await RedisRateLimiter.check_async(
                f"ws_queue:{self.actor_key}", limit=30, window_seconds=60
            )
            if not allowed:
                await self.send_json(
                    {"type": "error", "code": "rate_limited", "message": "Too many queue requests."}
                )
                return

            mode = str(content.get("mode") or "video").lower()
            if mode in ("text", "voice", "video"):
                self.current_mode = mode
                await record_presence_async(self.actor_key, mode=mode)

            if content.get("force_fresh"):
                r = get_async_redis()
                existing_sid = await r.get(f"mm:active:{self.actor_key}")
                if existing_sid:
                    ended_sid, ended_peers = await MatchmakingEngine.end_active_session(
                        self.actor_key, reason="user_leave"
                    )
                    for pk in ended_peers:
                        await self.channel_layer.group_send(
                            actor_group_name(pk),
                            {
                                "type": "spokemint.push",
                                "payload": {
                                    "type": "session.peer_left",
                                    "session_id": ended_sid,
                                    "reason": "user_leave",
                                },
                            },
                        )

            outcome, err = await MatchmakingEngine.join_queue(self.actor, content)
            if err:
                await self.send_json({"type": "error", "code": "queue_rejected", "message": err})
                return

            if outcome and outcome.matched:
                await self.send_json(outcome.caller_payload)
                if outcome.callee_key and outcome.callee_payload:
                    await self.channel_layer.group_send(
                        actor_group_name(outcome.callee_key),
                        {"type": "spokemint.push", "payload": outcome.callee_payload},
                    )
            else:
                await self.send_json({"type": "queue.joined", "mode": mode})
            return

        if event_type == "queue.leave":
            await MatchmakingEngine.leave_queue(self.actor_key)
            self.current_mode = "idle"
            await record_presence_async(self.actor_key, mode="idle")
            await self.send_json({"type": "queue.left"})
            return

        if event_type in ("chat.next", "chat.end"):
            await MatchmakingEngine.leave_queue(self.actor_key)
            reason = "next_skip" if event_type == "chat.next" else "user_leave"
            session_id, peer_keys = await MatchmakingEngine.end_active_session(
                self.actor_key, reason=reason
            )
            for pk in peer_keys:
                await self.channel_layer.group_send(
                    actor_group_name(pk),
                    {
                        "type": "spokemint.push",
                        "payload": {
                            "type": "session.peer_left",
                            "session_id": session_id,
                            "reason": reason,
                        },
                    },
                )
            await self.send_json(
                {"type": "session.ended", "session_id": session_id, "reason": reason}
            )
            if content.get("auto_requeue"):
                outcome, err = await MatchmakingEngine.join_queue(self.actor, content)
                if err:
                    await self.send_json({"type": "error", "code": "queue_rejected", "message": err})
                elif outcome and outcome.matched:
                    await self.send_json(outcome.caller_payload)
                    if outcome.callee_key and outcome.callee_payload:
                        await self.channel_layer.group_send(
                            actor_group_name(outcome.callee_key),
                            {"type": "spokemint.push", "payload": outcome.callee_payload},
                        )
                else:
                    await self.send_json({"type": "queue.joined", "mode": content.get("mode", self.current_mode)})
            return

        if event_type == "chat.message":
            await self._handle_chat_message(content)
            return

        if event_type == "chat.typing":
            await self._relay_to_active_peer(
                {
                    "type": "chat.typing",
                    "is_typing": bool(content.get("is_typing", False)),
                }
            )
            return

        if event_type == "chat.reaction":
            emoji = str(content.get("emoji", ""))[:8]
            target_msg_id = str(content.get("target_msg_id", ""))[:64]
            if emoji and target_msg_id:
                await self._relay_to_active_peer(
                    {
                        "type": "chat.reaction",
                        "target_msg_id": target_msg_id,
                        "emoji": emoji,
                    }
                )
            return

        if event_type in (
            "rtc.offer",
            "rtc.answer",
            "rtc.ice_candidate",
            "rtc.media_state",
            "rtc.reconnect",
        ):
            if event_type == "rtc.reconnect":
                await get_async_redis().incr("stats:connection_failures")
            payload = dict(content)
            payload["type"] = event_type
            await self._relay_to_active_peer(payload)
            return

    async def _handle_chat_message(self, content: dict) -> None:
        allowed, _ = await RedisRateLimiter.check_async(
            f"ws_msg:{self.actor_key}", limit=35, window_seconds=30
        )
        if not allowed:
            await self.send_json(
                {
                    "type": "chat.moderation_warning",
                    "message": "You are sending messages too quickly. Please pause briefly.",
                }
            )
            return

        body = str(content.get("body", "")).strip()
        if not body or len(body) > 1500:
            return

        assessment = analyze_text_safety(body)
        strikes = await record_safety_strike_async(self.actor_key, assessment)
        if assessment.should_block_message:
            await self.send_json(
                {
                    "type": "chat.moderation_warning",
                    "flags": assessment.flags,
                    "strikes_24h": strikes,
                    "message": assessment.reason,
                }
            )
            return

        r = get_async_redis()
        session_id = await r.get(f"mm:active:{self.actor_key}")
        if not session_id:
            await self.send_json(
                {"type": "error", "code": "no_active_session", "message": "Not in an active chat."}
            )
            return

        peer_keys = await sync_to_async(_verify_session_peer_sync)(session_id, self.actor_key)
        if not peer_keys:
            return

        msg_id = str(uuid.uuid4())
        client_msg_id = str(content.get("client_msg_id", ""))[:64]
        ts = int(time.time() * 1000)

        await sync_to_async(_maybe_persist_message_sync)(session_id, self.actor_key, body)

        for pk in peer_keys:
            await self.channel_layer.group_send(
                actor_group_name(pk),
                {
                    "type": "spokemint.push",
                    "payload": {
                        "type": "chat.message",
                        "session_id": session_id,
                        "message_id": msg_id,
                        "body": body,
                        "sent_at": ts,
                        "sender": "peer",
                    },
                },
            )
        await self.send_json(
            {
                "type": "chat.delivered",
                "session_id": session_id,
                "message_id": msg_id,
                "client_msg_id": client_msg_id,
                "sent_at": ts,
            }
        )

    async def _relay_to_active_peer(self, payload: dict) -> None:
        r = get_async_redis()
        session_id = await r.get(f"mm:active:{self.actor_key}")
        if not session_id:
            return
        peer_keys = await sync_to_async(_verify_session_peer_sync)(session_id, self.actor_key)
        payload["session_id"] = session_id
        for pk in peer_keys:
            await self.channel_layer.group_send(
                actor_group_name(pk),
                {"type": "spokemint.push", "payload": payload},
            )
