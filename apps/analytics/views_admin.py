from __future__ import annotations

import csv
import uuid
from collections import Counter
from datetime import datetime, time as dt_time, timedelta

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db.models import Avg, Count, Q
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.actors import ActorContext
from apps.accounts.models import AnonymousSession, SecurityEvent, User, UserProfile, UserVerification
from apps.analytics.events import record_activity_sync, serialize_activity_event
from apps.analytics.models import PageViewEvent, PlatformActivityEvent, VisitSession
from apps.analytics.presence import get_live_presence_stats_sync, get_online_actors_snapshot_sync
from apps.chat.models import ChatParticipant, ChatSession
from apps.community.models import CommunityRoom, FriendRequest, Friendship
from apps.core.redis_client import get_sync_redis
from apps.matchmaking.engine import MatchmakingEngine, actor_group_name
from apps.moderation.models import AuditLog, BlockedUser, ModerationCase, UserBan, UserReport
from apps.moderation.permissions import AdminRBACPermission, get_user_admin_role
from apps.subscriptions.models import Subscription


def _csv_safe(val) -> str:
    text = str(val)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _paginate_list_or_qs(request, qs, default_limit: int = 25):
    try:
        limit = max(1, min(100, int(request.query_params.get("limit", default_limit))))
        offset = max(0, int(request.query_params.get("offset", 0)))
    except ValueError:
        limit, offset = default_limit, 0
    total = qs.count()
    return qs[offset : offset + limit], total, limit, offset


def _parse_date_bounds(request):
    df_raw = str(request.query_params.get("date_from", "")).strip()
    dt_raw = str(request.query_params.get("date_to", "")).strip()
    tz = timezone.get_current_timezone()
    start_dt = None
    end_dt = None
    if df_raw:
        d = parse_date(df_raw)
        if d:
            start_dt = timezone.make_aware(datetime.combine(d, dt_time.min), tz)
    if dt_raw:
        d = parse_date(dt_raw)
        if d:
            end_dt = timezone.make_aware(datetime.combine(d, dt_time.max), tz)
    return start_dt, end_dt


def _resolve_target_pair(actor_key: str):
    if ":" not in actor_key:
        return None, None
    kind, raw = actor_key.split(":", 1)
    try:
        uid = uuid.UUID(raw)
    except ValueError:
        return None, None
    if kind == "u":
        return User.objects.filter(id=uid).first(), None
    if kind == "a":
        return None, AnonymousSession.objects.filter(id=uid).first()
    return None, None


def build_time_series(period: str, now) -> tuple[str, list[dict]]:
    """Build cross-DB (SQLite + Postgres safe) time-series buckets for overview charts."""
    p = period.lower().strip()
    if p not in ("daily", "weekly", "monthly", "yearly"):
        p = "daily"
    local_now = timezone.localtime(now)

    buckets: list[tuple[str, datetime, datetime]] = []
    if p == "daily":
        start_base = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
        for i in range(13, -1, -1):
            b_start = start_base - timedelta(days=i)
            b_end = b_start + timedelta(days=1)
            buckets.append((b_start.strftime("%b %d"), b_start, b_end))
    elif p == "weekly":
        week_start = (local_now - timedelta(days=local_now.weekday())).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        for i in range(11, -1, -1):
            b_start = week_start - timedelta(weeks=i)
            b_end = b_start + timedelta(weeks=1)
            buckets.append((b_start.strftime("%b %d"), b_start, b_end))
    elif p == "monthly":
        yr, mo = local_now.year, local_now.month
        for i in range(11, -1, -1):
            m = mo - i
            y = yr
            while m <= 0:
                m += 12
                y -= 1
            b_start = local_now.replace(year=y, month=m, day=1, hour=0, minute=0, second=0, microsecond=0)
            nm = m + 1 if m < 12 else 1
            ny = y if m < 12 else y + 1
            b_end = b_start.replace(year=ny, month=nm, day=1)
            buckets.append((b_start.strftime("%b %y"), b_start, b_end))
    else:
        yr = local_now.year
        for i in range(4, -1, -1):
            y = yr - i
            b_start = local_now.replace(year=y, month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
            b_end = b_start.replace(year=y + 1)
            buckets.append((str(y), b_start, b_end))

    window_start = buckets[0][1]
    reg_times = list(User.objects.filter(deleted_at__isnull=True, created_at__gte=window_start).values_list("created_at", flat=True))
    conn_times = list(ChatSession.objects.filter(started_at__gte=window_start).values_list("started_at", flat=True))
    visit_times = list(VisitSession.objects.filter(started_at__gte=window_start).values_list("started_at", flat=True))
    act_times = list(PlatformActivityEvent.objects.filter(created_at__gte=window_start).values_list("created_at", flat=True))

    series = []
    for label, b_start, b_end in buckets:
        series.append(
            {
                "label": label,
                "new_users": sum(1 for t in reg_times if b_start <= t < b_end),
                "connections": sum(1 for t in conn_times if b_start <= t < b_end),
                "visits": sum(1 for t in visit_times if b_start <= t < b_end),
                "activities": sum(1 for t in act_times if b_start <= t < b_end),
            }
        )
    return p, series


class AdminLiveUsersView(APIView):
    """Real-time online/offline user and active connection monitoring."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent")

    def get(self, request):
        now = timezone.now()
        online_actors = get_online_actors_snapshot_sync()
        presence = get_live_presence_stats_sync()

        user_ids = []
        anon_ids = []
        for item in online_actors:
            k = item["actor_key"]
            if k.startswith("u:"):
                try:
                    user_ids.append(uuid.UUID(k.split(":", 1)[1]))
                except ValueError:
                    pass
            elif k.startswith("a:"):
                try:
                    anon_ids.append(uuid.UUID(k.split(":", 1)[1]))
                except ValueError:
                    pass

        users_map = {
            f"u:{u.id}": u
            for u in User.objects.filter(id__in=user_ids, deleted_at__isnull=True).select_related("profile")
        }
        anons_map = {
            f"a:{a.id}": a
            for a in AnonymousSession.objects.filter(id__in=anon_ids).select_related("profile")
        }

        live_users = []
        online_reg_count = 0
        online_anon_count = 0
        in_call_count = 0
        in_room_count = 0

        for item in online_actors:
            ak = item["actor_key"]
            is_anon = ak.startswith("a:")
            if is_anon:
                anon = anons_map.get(ak)
                online_anon_count += 1
                display_name = (
                    anon.profile.display_name
                    if anon and hasattr(anon, "profile")
                    else (anon.public_id if anon else ak)
                )
                country = anon.country_code if anon else "ZZ"
                public_id = anon.public_id if anon else ak
                email = None
            else:
                user = users_map.get(ak)
                if not user:
                    continue
                online_reg_count += 1
                display_name = (
                    user.profile.display_name
                    if hasattr(user, "profile") and user.profile
                    else (user.display_handle or "Member")
                )
                country = user.profile.country_code if hasattr(user, "profile") and user.profile else "US"
                public_id = f"usr_{str(user.id)[:8]}"
                email = user.email

            active_sid = item.get("active_session_id")
            room_slug = item.get("room_slug")
            if active_sid:
                conn_status = "connected_1to1"
                in_call_count += 1
            elif room_slug:
                conn_status = "in_topic_room"
                in_room_count += 1
            elif item.get("mode") in ("text", "voice", "video"):
                conn_status = "queuing_or_active"
            else:
                conn_status = "online_idle"

            live_users.append(
                {
                    "actor_key": ak,
                    "actor_type": "anonymous" if is_anon else "registered",
                    "public_id": public_id,
                    "display_name": display_name,
                    "email": email,
                    "country_code": country,
                    "mode": item.get("mode", "idle"),
                    "connection_status": conn_status,
                    "active_session_id": active_sid,
                    "room_slug": room_slug,
                    "current_page": item.get("current_page", "/"),
                    "online_seconds": item.get("online_seconds", 0),
                    "last_active_at": datetime.fromtimestamp(item["last_seen"], tz=now.tzinfo).isoformat(),
                }
            )

        active_db_sessions = list(
            ChatSession.objects.filter(status="active").prefetch_related("participants").order_by("-started_at")[:60]
        )
        active_connections = [
            {
                "session_id": str(s.id),
                "mode": s.mode,
                "rtc_provider": s.rtc_provider,
                "started_at": s.started_at.isoformat(),
                "duration_seconds": max(0, int((now - s.started_at).total_seconds())),
                "participants": [
                    {
                        "actor_key": p.actor_key,
                        "alias": p.public_alias,
                        "role": p.role,
                    }
                    for p in s.participants.all()
                ],
            }
            for s in active_db_sessions
        ]

        r = get_sync_redis()
        rooms = list(CommunityRoom.objects.filter(is_active=True))
        active_rooms = []
        for rm in rooms:
            occ = int(r.scard(f"room:online:{rm.slug}") or 0)
            active_rooms.append(
                {
                    "id": str(rm.id),
                    "slug": rm.slug,
                    "name": rm.name,
                    "language_code": rm.language_code,
                    "online_count": occ,
                    "max_capacity": rm.max_capacity,
                }
            )

        total_active_registered = User.objects.filter(deleted_at__isnull=True, is_active=True).count()
        offline_registered = max(0, total_active_registered - online_reg_count)
        pending_requests = FriendRequest.objects.filter(status="pending").count()

        return Response(
            {
                "summary": {
                    "online_total": presence["online_total"],
                    "online_registered": online_reg_count,
                    "online_anonymous": online_anon_count,
                    "offline_registered": offline_registered,
                    "active_one_to_one_sessions": len(active_connections),
                    "users_in_one_to_one": in_call_count,
                    "users_in_topic_rooms": in_room_count,
                    "pending_connection_requests": pending_requests,
                    "text_active": presence["text_active"],
                    "voice_active": presence["voice_active"],
                    "video_active": presence["video_active"],
                },
                "live_users": live_users,
                "active_connections": active_connections,
                "active_rooms": active_rooms,
            }
        )


class AdminUserDetailView(APIView):
    """View full user profile/activity or delete a registered account with confirmation."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent")

    def get(self, request, user_id):
        u = (
            User.objects.filter(id=user_id, deleted_at__isnull=True)
            .select_related("profile", "preferences", "verification")
            .first()
        )
        if not u:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        actor_key = f"u:{u.id}"
        online_now = bool(get_sync_redis().zscore("presence:online", actor_key))
        prof = getattr(u, "profile", None)
        verif = getattr(u, "verification", None)
        sub = Subscription.objects.filter(user=u, status="active").order_by("-expires_at").first()
        active_bans = UserBan.objects.filter(Q(user=u) | Q(target_key=actor_key), is_active=True)

        total_chats = ChatParticipant.objects.filter(actor_key=actor_key).count()
        friends_count = Friendship.objects.filter(Q(user_a_key=actor_key) | Q(user_b_key=actor_key)).count()
        pending_req = FriendRequest.objects.filter(Q(from_key=actor_key) | Q(to_key=actor_key), status="pending").count()
        blocks_count = BlockedUser.objects.filter(Q(blocker_key=actor_key) | Q(blocked_key=actor_key)).count()
        reports_against = UserReport.objects.filter(reported_key=actor_key).count()

        activities = [
            serialize_activity_event(ev)
            for ev in PlatformActivityEvent.objects.filter(Q(actor_key=actor_key) | Q(target_key=actor_key))[:40]
        ]
        sec_events = [
            {
                "id": str(ev.id),
                "event_type": ev.event_type,
                "severity": ev.severity,
                "summary": ev.summary,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in SecurityEvent.objects.filter(user=u)[:20]
        ]

        return Response(
            {
                "user": {
                    "id": str(u.id),
                    "email": u.email,
                    "display_handle": u.display_handle,
                    "is_verified": u.is_verified,
                    "is_active": u.is_active,
                    "is_staff": u.is_staff,
                    "is_superuser": u.is_superuser,
                    "is_online": online_now,
                    "created_at": u.created_at.isoformat(),
                    "last_login": u.last_login.isoformat() if u.last_login else None,
                    "updated_at": u.updated_at.isoformat(),
                    "profile": {
                        "display_name": prof.display_name if prof else u.display_handle,
                        "bio": prof.bio if prof else "",
                        "country_code": prof.country_code if prof else "US",
                        "language_code": prof.language_code if prof else "en",
                        "declared_gender": prof.declared_gender if prof else "unspecified",
                        "interests": prof.interests if prof else [],
                    },
                    "trust": verif.get_trust_summary() if verif else {"tier": "standard", "email_verified": u.is_verified, "phone_verified": False},
                    "subscription": {
                        "plan_code": sub.plan_code if sub else "free",
                        "status": sub.status if sub else "none",
                        "expires_at": sub.expires_at.isoformat() if (sub and sub.expires_at) else None,
                    },
                    "active_bans": [
                        {
                            "id": str(b.id),
                            "ban_type": b.ban_type,
                            "reason": b.reason,
                            "starts_at": b.starts_at.isoformat(),
                            "expires_at": b.expires_at.isoformat() if b.expires_at else None,
                        }
                        for b in active_bans
                    ],
                    "connection_stats": {
                        "total_chats": total_chats,
                        "friends_count": friends_count,
                        "pending_requests": pending_req,
                        "blocks_count": blocks_count,
                        "reports_against": reports_against,
                    },
                },
                "activity_history": activities,
                "security_events": sec_events,
            }
        )

    def delete(self, request, user_id):
        role = get_user_admin_role(request.user)
        if role not in ("super_admin", "moderator"):
            return Response({"detail": "Moderator or Super Admin required."}, status=status.HTTP_403_FORBIDDEN)
        if not bool(request.data.get("confirm")):
            return Response({"detail": "Explicit confirm=true required to delete an account."}, status=status.HTTP_400_BAD_REQUEST)

        u = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not u:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        if u.id == request.user.id or (u.is_superuser and role != "super_admin"):
            return Response({"detail": "Cannot delete your own or higher-privilege account."}, status=status.HTTP_400_BAD_REQUEST)

        reason = str(request.data.get("reason", "Deleted by administrator")).strip()[:200]
        old_email = u.email
        for token in OutstandingToken.objects.filter(user=u):
            try:
                RefreshToken(token.token).blacklist()
            except Exception:
                pass
        UserBan.objects.filter(user=u, is_active=True).update(is_active=False)
        u.email = f"deleted+{u.id}@deleted.spokemint.invalid"
        u.display_handle = "Deleted User"
        u.google_sub = None
        u.is_active = False
        u.is_staff = False
        u.deleted_at = timezone.now()
        u.set_unusable_password()
        u.save()
        UserProfile.objects.filter(user=u).update(display_name="Deleted", interests=[], bio="")

        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=role or "moderator",
            action="admin.user_deleted",
            target_type="User",
            target_id=str(u.id),
            metadata_json={"reason": reason, "former_email_domain": old_email.split("@")[-1] if "@" in old_email else ""},
        )
        record_activity_sync(
            event_type="admin.user_deleted",
            category="admin",
            actor_key=f"u:{request.user.id}",
            actor_label=request.user.display_handle or request.user.email,
            target_key=f"u:{u.id}",
            summary=f"Admin deleted user account ({reason}).",
        )
        return Response({"deleted": True, "id": str(u.id)})


class AdminUserActionView(APIView):
    """Suspend, ban with reason, activate, deactivate, or restore a registered user."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def post(self, request, user_id):
        u = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not u:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        if u.id == request.user.id:
            return Response({"detail": "Cannot modify your own active admin status here."}, status=status.HTTP_400_BAD_REQUEST)

        action = str(request.data.get("action", "")).strip().lower()
        reason = str(request.data.get("reason", "")).strip()[:400]
        if action not in ("activate", "deactivate", "suspend", "perm_ban", "restore"):
            return Response({"detail": "Unsupported user action."}, status=status.HTTP_400_BAD_REQUEST)

        role = get_user_admin_role(request.user) or "moderator"
        actor_key = f"u:{u.id}"

        if action in ("activate", "restore"):
            u.is_active = True
            u.save(update_fields=["is_active"])
            if action == "restore":
                UserBan.objects.filter(Q(user=u) | Q(target_key=actor_key), is_active=True).update(
                    is_active=False, appeal_status="approved", appeal_reviewed_by=request.user, appeal_reviewed_at=timezone.now()
                )
        elif action == "deactivate":
            u.is_active = False
            u.save(update_fields=["is_active"])
        elif action in ("suspend", "perm_ban"):
            if len(reason) < 3:
                return Response({"detail": "Provide a clear reason (min 3 chars) when suspending or banning."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                hours = max(1, min(8760, int(request.data.get("duration_hours", 72))))
            except (TypeError, ValueError):
                return Response({"detail": "duration_hours must be an integer."}, status=status.HTTP_400_BAD_REQUEST)
            ban_type = "permanent" if action == "perm_ban" else "temporary"
            expires_at = None if ban_type == "permanent" else timezone.now() + timedelta(hours=hours)
            u.is_active = False
            u.save(update_fields=["is_active"])
            UserBan.objects.create(
                target_key=actor_key,
                user=u,
                ban_type=ban_type,
                reason=reason,
                issued_by=request.user,
                expires_at=expires_at,
                is_active=True,
            )

        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=role,
            action=f"admin.user_{action}",
            target_type="User",
            target_id=str(u.id),
            metadata_json={"reason": reason, "is_active": u.is_active},
        )
        record_activity_sync(
            event_type=f"admin.user_{action}",
            category="admin",
            actor_key=f"u:{request.user.id}",
            actor_label=request.user.display_handle or request.user.email,
            target_key=actor_key,
            summary=f"Admin executed '{action}' on {u.display_handle or u.email}.",
            metadata={"reason": reason} if reason else {},
        )
        return Response({"id": str(u.id), "action": action, "is_active": u.is_active})


class AdminConnectionsView(APIView):
    """Privacy-safe overview & moderation management for 1-to-1 sessions, friend connections, and blocks."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent")

    def get(self, request):
        now = timezone.now()
        try:
            days = max(1, min(90, int(request.query_params.get("days", 30))))
        except ValueError:
            days = 30
        q = str(request.query_params.get("q", "")).strip()
        since = now - timedelta(days=days)

        total_1to1 = ChatSession.objects.count()
        active_1to1 = ChatSession.objects.filter(status="active").count()
        avg_dur = ChatSession.objects.filter(status="ended").aggregate(avg=Avg("duration_seconds"))["avg"] or 0

        pending_reqs = FriendRequest.objects.filter(status="pending").count()
        accepted_reqs = FriendRequest.objects.filter(status="accepted").count()
        declined_reqs = FriendRequest.objects.filter(status="declined").count()
        total_friendships = Friendship.objects.count()
        total_blocks = BlockedUser.objects.count()

        sessions_qs = ChatSession.objects.prefetch_related("participants").order_by("-started_at")
        if q:
            sessions_qs = sessions_qs.filter(
                Q(participants__public_alias__icontains=q) | Q(participants__actor_key__icontains=q)
            ).distinct()
        recent_sessions = list(sessions_qs[:40])

        req_qs = FriendRequest.objects.all()
        if q:
            req_qs = req_qs.filter(Q(from_alias__icontains=q) | Q(to_alias__icontains=q) | Q(from_key__icontains=q) | Q(to_key__icontains=q))
        recent_requests = list(req_qs[:40])

        fr_qs = Friendship.objects.all()
        if q:
            fr_qs = fr_qs.filter(Q(alias_a__icontains=q) | Q(alias_b__icontains=q))
        recent_friendships = list(fr_qs[:40])

        blk_qs = BlockedUser.objects.all()
        if q:
            blk_qs = blk_qs.filter(Q(blocker_key__icontains=q) | Q(blocked_key__icontains=q) | Q(reason__icontains=q))
        recent_blocks = list(blk_qs[:40])

        reported_sessions = list(
            UserReport.objects.select_related("session", "moderation_case").order_by("-created_at")[:30]
        )

        # Connection trends (daily buckets for last min(days, 14) days)
        trend_days = min(days, 14)
        local_now = timezone.localtime(now).replace(hour=0, minute=0, second=0, microsecond=0)
        trend_start = local_now - timedelta(days=trend_days - 1)
        chat_starts = list(ChatSession.objects.filter(started_at__gte=trend_start).values_list("started_at", flat=True))
        freq_starts = list(FriendRequest.objects.filter(created_at__gte=trend_start).values_list("created_at", flat=True))
        trend_series = []
        for i in range(trend_days - 1, -1, -1):
            b0 = local_now - timedelta(days=i)
            b1 = b0 + timedelta(days=1)
            trend_series.append(
                {
                    "label": b0.strftime("%b %d"),
                    "chats": sum(1 for t in chat_starts if b0 <= t < b1),
                    "friend_requests": sum(1 for t in freq_starts if b0 <= t < b1),
                }
            )

        # Batched report counts per session
        sess_ids = [s.id for s in recent_sessions]
        rep_counts = dict(
            UserReport.objects.filter(session_id__in=sess_ids).values("session_id").annotate(c=Count("id")).values_list("session_id", "c")
        )

        return Response(
            {
                "window_days": days,
                "summary": {
                    "total_connections": total_1to1 + total_friendships,
                    "total_one_to_one_sessions": total_1to1,
                    "active_one_to_one_sessions": active_1to1,
                    "total_friendships": total_friendships,
                    "pending_requests": pending_reqs,
                    "accepted_requests": accepted_reqs,
                    "rejected_or_declined_requests": declined_reqs,
                    "total_blocks": total_blocks,
                    "reported_connections_in_window": UserReport.objects.filter(created_at__gte=since).count(),
                    "avg_duration_seconds": round(float(avg_dur), 1),
                },
                "trend_series": trend_series,
                "sessions": [
                    {
                        "id": str(s.id),
                        "mode": s.mode,
                        "status": s.status,
                        "end_reason": s.end_reason,
                        "duration_seconds": s.duration_seconds
                        if s.status == "ended"
                        else max(0, int((now - s.started_at).total_seconds())),
                        "started_at": s.started_at.isoformat(),
                        "ended_at": s.ended_at.isoformat() if s.ended_at else None,
                        "reports_count": rep_counts.get(s.id, 0),
                        "participants": [
                            {"actor_key": p.actor_key, "alias": p.public_alias, "role": p.role}
                            for p in s.participants.all()
                        ],
                    }
                    for s in recent_sessions
                ],
                "friend_requests": [
                    {
                        "id": str(r.id),
                        "from_key": r.from_key,
                        "from_alias": r.from_alias,
                        "to_key": r.to_key,
                        "to_alias": r.to_alias,
                        "status": r.status,
                        "created_at": r.created_at.isoformat(),
                        "responded_at": r.responded_at.isoformat() if r.responded_at else None,
                    }
                    for r in recent_requests
                ],
                "friendships": [
                    {
                        "id": str(f.id),
                        "user_a_key": f.user_a_key,
                        "alias_a": f.alias_a,
                        "user_b_key": f.user_b_key,
                        "alias_b": f.alias_b,
                        "created_at": f.created_at.isoformat(),
                    }
                    for f in recent_friendships
                ],
                "blocked_users": [
                    {
                        "id": str(b.id),
                        "blocker_key": b.blocker_key,
                        "blocked_key": b.blocked_key,
                        "reason": b.reason or "user_blocked",
                        "created_at": b.created_at.isoformat(),
                    }
                    for b in recent_blocks
                ],
                "reported_connections": [
                    {
                        "report_id": str(rep.id),
                        "session_id": str(rep.session_id) if rep.session_id else None,
                        "mode": rep.session.mode if rep.session else "unknown",
                        "reporter_key": rep.reporter_key,
                        "reported_key": rep.reported_key,
                        "category": rep.category,
                        "risk_score": rep.risk_score,
                        "status": rep.status,
                        "case_id": str(rep.moderation_case.id) if hasattr(rep, "moderation_case") and rep.moderation_case else None,
                        "created_at": rep.created_at.isoformat(),
                    }
                    for rep in reported_sessions
                ],
                "privacy_notice": "Private chat message contents, audio streams, and video streams are ephemeral and never exposed in admin connection logs.",
            }
        )


class AdminModerateConnectionView(APIView):
    """End an abusive live session or suspend a participant directly from Connection Management."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def post(self, request, session_id):
        sess = ChatSession.objects.prefetch_related("participants").filter(id=session_id).first()
        if not sess:
            return Response({"detail": "Connection session not found."}, status=status.HTTP_404_NOT_FOUND)

        action = str(request.data.get("action", "")).strip().lower()
        reason = str(request.data.get("reason", "Moderated via Connection Operations")).strip()[:250]
        target_key = str(request.data.get("target_key", "")).strip()
        if action not in ("end_session", "suspend_participant"):
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)

        role = get_user_admin_role(request.user) or "moderator"
        channel_layer = get_channel_layer()

        if sess.status == "active":
            parts = list(sess.participants.all())
            for p in parts:
                ended_sid, peer_keys = async_to_sync(MatchmakingEngine.end_active_session)(p.actor_key, reason="moderation")
                if ended_sid and channel_layer:
                    for pk in [p.actor_key, *peer_keys]:
                        async_to_sync(channel_layer.group_send)(
                            actor_group_name(pk),
                            {"type": "spokemint.push", "payload": {"type": "session.peer_left", "session_id": ended_sid, "reason": "moderation"}},
                        )
            # Ensure session is marked ended cleanly even if Redis active keys expired
            sess.refresh_from_db()
            if sess.status == "active":
                now = timezone.now()
                sess.status = "ended"
                sess.ended_at = now
                sess.end_reason = "moderation"
                sess.duration_seconds = max(0, int((now - sess.started_at).total_seconds()))
                sess.save(update_fields=["status", "ended_at", "end_reason", "duration_seconds"])

        if action == "suspend_participant":
            if not target_key:
                return Response({"detail": "target_key required for suspend_participant."}, status=status.HTTP_400_BAD_REQUEST)
            t_user, t_anon = _resolve_target_pair(target_key)
            UserBan.objects.create(
                target_key=target_key,
                user=t_user,
                anonymous_session=t_anon,
                ip_hash=t_anon.ip_hash if t_anon else "",
                ban_type="temporary",
                reason=reason,
                issued_by=request.user,
                expires_at=timezone.now() + timedelta(hours=24),
                is_active=True,
            )
            if t_user:
                t_user.is_active = False
                t_user.save(update_fields=["is_active"])
            if t_anon:
                t_anon.is_active = False
                t_anon.revoked_at = timezone.now()
                t_anon.save(update_fields=["is_active", "revoked_at"])

        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=role,
            action=f"admin.connection_{action}",
            target_type="ChatSession",
            target_id=str(sess.id),
            metadata_json={"target_key": target_key, "reason": reason},
        )
        record_activity_sync(
            event_type=f"admin.connection_{action}",
            category="admin",
            actor_key=f"u:{request.user.id}",
            actor_label=request.user.display_handle or request.user.email,
            target_key=target_key or str(sess.id),
            summary=f"Admin moderated session ({action}).",
        )
        return Response({"moderated": True, "action": action, "session_status": "ended"})


class AdminActivityFeedView(APIView):
    """Filterable Real-Time & Historical Activity Monitoring feed with CSV export."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent", "finance_admin")

    def get(self, request):
        category = str(request.query_params.get("category", "")).strip().lower()
        event_type = str(request.query_params.get("event_type", "")).strip()
        q = str(request.query_params.get("q", "")).strip()
        start_dt, end_dt = _parse_date_bounds(request)

        qs = PlatformActivityEvent.objects.all()
        if category and category != "all":
            qs = qs.filter(category=category)
        if event_type and event_type != "all":
            qs = qs.filter(event_type=event_type)
        if q:
            qs = qs.filter(
                Q(actor_label__icontains=q)
                | Q(actor_key__icontains=q)
                | Q(summary__icontains=q)
                | Q(event_type__icontains=q)
            )
        if start_dt:
            qs = qs.filter(created_at__gte=start_dt)
        if end_dt:
            qs = qs.filter(created_at__lte=end_dt)

        if request.query_params.get("export") == "csv":
            resp = HttpResponse(content_type="text/csv")
            resp["Content-Disposition"] = 'attachment; filename="spokemint-activity-feed.csv"'
            writer = csv.writer(resp)
            writer.writerow(["Timestamp", "Category", "EventType", "ActorLabel", "ActorKey", "TargetKey", "Summary"])
            for ev in qs[:500]:
                writer.writerow([
                    _csv_safe(ev.created_at.isoformat()),
                    _csv_safe(ev.category),
                    _csv_safe(ev.event_type),
                    _csv_safe(ev.actor_label),
                    _csv_safe(ev.actor_key),
                    _csv_safe(ev.target_key),
                    _csv_safe(ev.summary),
                ])
            return resp

        page_items, total, limit, offset = _paginate_list_or_qs(request, qs, default_limit=40)
        cat_counts = {
            row["category"]: row["cnt"]
            for row in PlatformActivityEvent.objects.values("category").annotate(cnt=Count("id"))
        }
        return Response(
            {
                "total": total,
                "limit": limit,
                "offset": offset,
                "category_counts": cat_counts,
                "events": [serialize_activity_event(ev) for ev in page_items],
            }
        )


class AdminWebsiteAnalyticsView(APIView):
    """Comprehensive website traffic, visitor, feature popularity, device/browser/OS, geo & bounce analytics."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent", "finance_admin")

    def get(self, request):
        now = timezone.now()
        try:
            days = max(1, min(365, int(request.query_params.get("days", 30))))
        except ValueError:
            days = 30

        since = now - timedelta(days=days)
        today_start = timezone.localtime(now).replace(hour=0, minute=0, second=0, microsecond=0)
        month_start = now - timedelta(days=30)

        visits_qs = VisitSession.objects.filter(started_at__gte=since)
        pv_qs = PageViewEvent.objects.filter(created_at__gte=since)

        total_visits = visits_qs.count()
        unique_visitors = visits_qs.values("visitor_hash").distinct().count()
        daily_visitors = VisitSession.objects.filter(started_at__gte=today_start).values("visitor_hash").distinct().count()
        monthly_visitors = VisitSession.objects.filter(started_at__gte=month_start).values("visitor_hash").distinct().count()
        total_page_views = pv_qs.count()

        returning_visits = visits_qs.filter(is_returning=True).count()
        bounced_visits = visits_qs.filter(is_bounced=True).count()
        avg_dur = visits_qs.aggregate(avg=Avg("duration_seconds"))["avg"] or 0
        bounce_rate = round((bounced_visits / total_visits) * 100, 1) if total_visits else 0.0

        # Daily trend for min(days, 30) days
        trend_days = min(days, 30)
        local_today = today_start
        trend_origin = local_today - timedelta(days=trend_days - 1)
        vis_rows = list(VisitSession.objects.filter(started_at__gte=trend_origin).values_list("started_at", "visitor_hash"))
        pv_rows = list(PageViewEvent.objects.filter(created_at__gte=trend_origin).values_list("created_at", flat=True))

        daily_series = []
        for i in range(trend_days - 1, -1, -1):
            b0 = local_today - timedelta(days=i)
            b1 = b0 + timedelta(days=1)
            day_uniq = {vh for ts, vh in vis_rows if b0 <= ts < b1}
            daily_series.append(
                {
                    "label": b0.strftime("%b %d"),
                    "visitors": len(day_uniq),
                    "page_views": sum(1 for ts in pv_rows if b0 <= ts < b1),
                }
            )

        top_pages = [
            {"path": row["path"], "views": row["cnt"]}
            for row in pv_qs.values("path").annotate(cnt=Count("id")).order_by("-cnt")[:12]
        ]
        popular_features = [
            {"feature": row["feature_tag"], "uses": row["cnt"]}
            for row in pv_qs.values("feature_tag").annotate(cnt=Count("id")).order_by("-cnt")[:10]
        ]

        # Platform chat feature usage alongside web pages
        mode_usage = Counter(
            ChatSession.objects.filter(started_at__gte=since).values_list("mode", flat=True)
        )

        def _dist(field: str, limit: int = 8):
            rows = list(visits_qs.values(field).annotate(cnt=Count("id")).order_by("-cnt")[:limit])
            return [
                {
                    "label": row[field] or "Other",
                    "count": row["cnt"],
                    "pct": round((row["cnt"] / total_visits) * 100, 1) if total_visits else 0.0,
                }
                for row in rows
            ]

        payload = {
            "window_days": days,
            "summary": {
                "daily_visitors": daily_visitors,
                "monthly_visitors": monthly_visitors,
                "unique_visitors": unique_visitors,
                "total_visits": total_visits,
                "total_page_views": total_page_views,
                "returning_visitors": returning_visits,
                "new_visitors": max(0, total_visits - returning_visits),
                "avg_session_duration_seconds": round(float(avg_dur), 1),
                "bounce_rate_pct": bounce_rate,
            },
            "daily_series": daily_series,
            "top_pages": top_pages,
            "popular_features": popular_features,
            "chat_mode_usage": {
                "text": int(mode_usage.get("text", 0)),
                "voice": int(mode_usage.get("voice", 0)),
                "video": int(mode_usage.get("video", 0)),
            },
            "devices": _dist("device_type", 5),
            "browsers": _dist("browser", 8),
            "operating_systems": _dist("os", 8),
            "countries": _dist("country_code", 12),
            "traffic_sources": _dist("referrer_source", 10),
        }

        if request.query_params.get("export") == "csv":
            resp = HttpResponse(content_type="text/csv")
            resp["Content-Disposition"] = f'attachment; filename="spokemint-website-analytics-{days}d.csv"'
            writer = csv.writer(resp)
            writer.writerow(["Category", "Metric/Label", "Count/Value"])
            for k, v in payload["summary"].items():
                writer.writerow(["summary", _csv_safe(k), _csv_safe(v)])
            for section in ("top_pages", "devices", "browsers", "operating_systems", "countries", "traffic_sources"):
                for item in payload[section]:
                    lbl = item.get("path") or item.get("label") or ""
                    val = item.get("views") if "views" in item else item.get("count", 0)
                    writer.writerow([section, _csv_safe(lbl), _csv_safe(val)])
            return resp

        return Response(payload)
