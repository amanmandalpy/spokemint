from __future__ import annotations

import asyncio
from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.analytics.events import ADMIN_LIVE_GROUP, serialize_activity_event
from apps.analytics.models import PlatformActivityEvent
from apps.analytics.presence import get_live_presence_stats_sync, get_online_actors_snapshot_sync
from apps.chat.models import ChatSession
from apps.community.models import FriendRequest
from apps.core.redis_client import get_sync_redis
from apps.moderation.models import AdminRole


def _verify_admin_ws_user_sync(user) -> tuple[bool, str | None]:
    if not user or getattr(user, "is_anonymous_session", False) or not getattr(user, "is_authenticated", False):
        return False, None
    if not getattr(user, "is_staff", False) and not getattr(user, "is_superuser", False):
        return False, None
    role_obj = AdminRole.objects.filter(user=user, is_active=True).first()
    role = role_obj.role if role_obj else ("super_admin" if user.is_superuser else None)
    if not role:
        return False, None
    if role_obj and role_obj.mfa_enabled:
        if not get_sync_redis().get(f"admin_mfa_ok:{user.id}"):
            return False, None
    return True, role


def build_live_admin_snapshot_sync() -> dict:
    presence = get_live_presence_stats_sync()
    online_actors = get_online_actors_snapshot_sync()
    active_sessions = ChatSession.objects.filter(status="active").count()
    pending_requests = FriendRequest.objects.filter(status="pending").count()
    recent_activities = [
        serialize_activity_event(ev) for ev in PlatformActivityEvent.objects.all()[:15]
    ]
    return {
        "type": "admin.live_snapshot",
        "presence": presence,
        "online_count": len(online_actors),
        "active_one_to_one_connections": active_sessions,
        "pending_friend_requests": pending_requests,
        "recent_activities": recent_activities,
    }


class AdminLiveConsumer(AsyncJsonWebsocketConsumer):
    """Real-time authenticated Admin Operations WebSocket stream (live users, connections, activity feed)."""

    async def connect(self):
        user = self.scope.get("user")
        ok, role = await sync_to_async(_verify_admin_ws_user_sync)(user)
        if not ok:
            await self.close(code=4403)
            return

        self.admin_role = role
        self.ticker_task = None
        await self.channel_layer.group_add(ADMIN_LIVE_GROUP, self.channel_name)
        await self.accept()

        snapshot = await sync_to_async(build_live_admin_snapshot_sync)()
        await self.send_json(snapshot)

        async def _periodic_push():
            try:
                while True:
                    await asyncio.sleep(5)
                    snap = await sync_to_async(build_live_admin_snapshot_sync)()
                    await self.send_json(snap)
            except asyncio.CancelledError:
                return
            except Exception:
                return

        self.ticker_task = asyncio.create_task(_periodic_push())

    async def disconnect(self, close_code):
        if getattr(self, "ticker_task", None):
            self.ticker_task.cancel()
        if hasattr(self, "admin_role"):
            await self.channel_layer.group_discard(ADMIN_LIVE_GROUP, self.channel_name)

    async def admin_push(self, event):
        await self.send_json(event["payload"])

    async def receive_json(self, content, **kwargs):
        if isinstance(content, dict) and content.get("type") == "admin.ping":
            snapshot = await sync_to_async(build_live_admin_snapshot_sync)()
            await self.send_json(snapshot)
