from __future__ import annotations

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.accounts.authentication import IsRegisteredUser
from apps.accounts.models import User
from apps.analytics.events import record_activity_sync
from apps.chat.models import ChatSession
from apps.community.models import (
    CommunityRoom,
    FriendRequest,
    Friendship,
    Referral,
    ReferralReward,
)
from apps.community.services import (
    are_actors_blocked_sync,
    get_actor_achievements_sync,
    get_or_create_referral_profile_sync,
    increment_achievement_sync,
)
from apps.core.redis_client import get_sync_redis
from apps.core.security import RedisRateLimiter
from apps.matchmaking.engine import actor_group_name
from apps.notifications.services import notify_user_with_preferences


def _resolve_actor_user(actor_key: str) -> User | None:
    if actor_key.startswith("u:"):
        return User.objects.filter(id=actor_key.split(":", 1)[1], is_active=True, deleted_at__isnull=True).first()
    return None


def _get_recent_peers_sync(actor: ActorContext) -> list[dict]:
    sessions = list(
        ChatSession.objects.filter(participants__actor_key=actor.actor_key)
        .prefetch_related("participants")
        .order_by("-started_at")[:15]
    )
    if not sessions:
        return []

    from apps.moderation.models import BlockedUser

    peer_by_session: list[tuple[ChatSession, object]] = []
    candidate_keys: set[str] = set()
    for s in sessions:
        peer = next((p for p in s.participants.all() if p.actor_key != actor.actor_key), None)
        if peer and peer.actor_key not in candidate_keys:
            candidate_keys.add(peer.actor_key)
            peer_by_session.append((s, peer))

    if not candidate_keys:
        return []

    blocked_keys = set(
        BlockedUser.objects.filter(blocker_key=actor.actor_key, blocked_key__in=candidate_keys).values_list(
            "blocked_key", flat=True
        )
    ) | set(
        BlockedUser.objects.filter(blocked_key=actor.actor_key, blocker_key__in=candidate_keys).values_list(
            "blocker_key", flat=True
        )
    )

    user_ids = [k.split(":", 1)[1] for k in candidate_keys if k.startswith("u:") and k not in blocked_keys]
    users_map = {
        f"u:{u.id}": u
        for u in User.objects.filter(id__in=user_ids, is_active=True, deleted_at__isnull=True).select_related(
            "preferences"
        )
    }

    recent = []
    for s, peer in peer_by_session:
        if peer.actor_key in blocked_keys:
            continue
        peer_user = users_map.get(peer.actor_key)
        allows_requests = True
        if peer_user and hasattr(peer_user, "preferences"):
            allows_requests = bool(peer_user.preferences.allow_friend_requests)
        elif not peer_user:
            allows_requests = False  # Anonymous sessions do not expose persistent friend endpoints by default
        recent.append(
            {
                "session_id": str(s.id),
                "peer_alias": peer.public_alias,
                "mode": s.mode,
                "connected_at": s.started_at.isoformat(),
                "can_add_friend": bool(peer_user and allows_requests),
            }
        )
    return recent[:10]


class FriendsDashboardView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        if actor.is_anonymous:
            return Response(
                {
                    "friends": [],
                    "incoming_requests": [],
                    "outgoing_requests": [],
                    "recent_connections": _get_recent_peers_sync(actor),
                    "requires_account_for_friends": True,
                }
            )

        friends_qs = Friendship.objects.filter(
            Q(user_a_key=actor.actor_key) | Q(user_b_key=actor.actor_key)
        ).order_by("-created_at")
        r = get_sync_redis()
        friends = []
        for f in friends_qs:
            peer_key = f.user_b_key if f.user_a_key == actor.actor_key else f.user_a_key
            if are_actors_blocked_sync(actor.actor_key, peer_key):
                continue
            peer_alias = f.alias_b if f.user_a_key == actor.actor_key else f.alias_a
            peer_online = bool(r.zscore("presence:online", peer_key))
            friends.append(
                {
                    "friendship_id": str(f.id),
                    "peer_alias": peer_alias,
                    "is_online": peer_online,
                    "connected_since": f.created_at.isoformat(),
                }
            )

        incoming = FriendRequest.objects.filter(to_key=actor.actor_key, status="pending").order_by("-created_at")
        outgoing = FriendRequest.objects.filter(from_key=actor.actor_key, status="pending").order_by("-created_at")

        return Response(
            {
                "requires_account_for_friends": False,
                "allow_friend_requests": actor.get_preferences().allow_friend_requests,
                "friends": friends,
                "incoming_requests": [
                    {
                        "id": str(req.id),
                        "from_alias": req.from_alias,
                        "session_id": str(req.session_id) if req.session_id else None,
                        "created_at": req.created_at.isoformat(),
                    }
                    for req in incoming
                ],
                "outgoing_requests": [
                    {
                        "id": str(req.id),
                        "to_alias": req.to_alias,
                        "created_at": req.created_at.isoformat(),
                    }
                    for req in outgoing
                ],
                "recent_connections": _get_recent_peers_sync(actor),
            }
        )


class SendFriendRequestView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        allowed, _ = RedisRateLimiter.check_sync(f"freq:{actor.actor_key}", limit=15, window_seconds=900)
        if not allowed:
            return Response({"detail": "Too many friend requests sent recently."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        session_id = request.data.get("session_id")
        if not session_id:
            return Response({"detail": "session_id from an actual conversation is required."}, status=status.HTTP_400_BAD_REQUEST)

        session = ChatSession.objects.filter(id=session_id).first()
        if not session:
            return Response({"detail": "Conversation session not found."}, status=status.HTTP_404_NOT_FOUND)
        parts = list(session.participants.all())
        if not any(p.actor_key == actor.actor_key for p in parts):
            return Response({"detail": "You were not part of this session."}, status=status.HTTP_403_FORBIDDEN)
        peer = next((p for p in parts if p.actor_key != actor.actor_key), None)
        if not peer:
            return Response({"detail": "Peer not found."}, status=status.HTTP_404_NOT_FOUND)

        if are_actors_blocked_sync(actor.actor_key, peer.actor_key):
            return Response({"detail": "Cannot send request due to block status."}, status=status.HTTP_403_FORBIDDEN)

        peer_user = _resolve_actor_user(peer.actor_key)
        if not peer_user:
            return Response(
                {"detail": "Only registered Spokemint members can accept friend invitations."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if hasattr(peer_user, "preferences") and not peer_user.preferences.allow_friend_requests:
            return Response(
                {"detail": "This participant has disabled incoming friend requests."},
                status=status.HTTP_403_FORBIDDEN,
            )

        pair_key, a_key, b_key = Friendship.canonical_pair(actor.actor_key, peer.actor_key)
        if Friendship.objects.filter(pair_key=pair_key).exists():
            return Response({"already_friends": True, "detail": "You are already connected as friends."})

        if FriendRequest.objects.filter(from_key=actor.actor_key, to_key=peer.actor_key, status="pending").exists():
            return Response({"pending": True, "detail": "Friend request already pending."})

        # Check mutual instant match: if peer already sent us a pending request, auto-accept both cleanly
        reverse_req = FriendRequest.objects.filter(
            from_key=peer.actor_key, to_key=actor.actor_key, status="pending"
        ).first()
        if reverse_req:
            reverse_req.status = "accepted"
            reverse_req.responded_at = timezone.now()
            reverse_req.save(update_fields=["status", "responded_at"])
            alias_map = {actor.actor_key: actor.public_alias, peer.actor_key: peer.public_alias}
            Friendship.objects.get_or_create(
                pair_key=pair_key,
                defaults={
                    "user_a_key": a_key,
                    "user_b_key": b_key,
                    "alias_a": alias_map[a_key],
                    "alias_b": alias_map[b_key],
                    "created_from_session": session,
                },
            )
            increment_achievement_sync(actor.actor_key, "friendly_communicator", 1, user=actor.user)
            increment_achievement_sync(peer.actor_key, "friendly_communicator", 1, user=peer_user)
            notify_user_with_preferences(
                user=peer_user,
                pref_key="accepted_connections",
                title="Connection accepted!",
                body=f"{actor.public_alias} accepted your Spokemint friend connection.",
                category="friends",
            )
            record_activity_sync(
                event_type="connection.request_accepted",
                category="connection",
                actor_key=actor.actor_key,
                actor_label=actor.public_alias,
                target_key=peer.actor_key,
                summary="Mutual friend connection established.",
            )
            return Response({"accepted": True, "mutual": True})

        freq = FriendRequest.objects.create(
            from_key=actor.actor_key,
            to_key=peer.actor_key,
            from_user=actor.user,
            to_user=peer_user,
            from_alias=actor.public_alias,
            to_alias=peer.public_alias,
            session=session,
            status="pending",
        )
        notify_user_with_preferences(
            user=peer_user,
            pref_key="friend_requests",
            title="New friend request",
            body=f"{actor.public_alias} wants to reconnect on Spokemint.",
            category="friends",
            data={"request_id": str(freq.id)},
        )
        record_activity_sync(
            event_type="connection.request_sent",
            category="connection",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            target_key=peer.actor_key,
            summary="Sent friend connection request.",
        )
        return Response({"sent": True, "request_id": str(freq.id)}, status=status.HTTP_201_CREATED)


class RespondFriendRequestView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request, request_id):
        actor = ActorContext.from_principal(request.user)
        action = str(request.data.get("action", "")).strip().lower()
        if action not in ("accept", "decline"):
            return Response({"detail": "Action must be accept or decline."}, status=status.HTTP_400_BAD_REQUEST)

        freq = FriendRequest.objects.filter(id=request_id, to_key=actor.actor_key, status="pending").first()
        if not freq:
            return Response({"detail": "Friend request not found."}, status=status.HTTP_404_NOT_FOUND)

        if are_actors_blocked_sync(actor.actor_key, freq.from_key):
            freq.status = "declined"
            freq.responded_at = timezone.now()
            freq.save(update_fields=["status", "responded_at"])
            return Response({"detail": "Blocked user cannot connect."}, status=status.HTTP_403_FORBIDDEN)

        freq.status = "accepted" if action == "accept" else "declined"
        freq.responded_at = timezone.now()
        freq.save(update_fields=["status", "responded_at"])

        if action == "accept":
            pair_key, a_key, b_key = Friendship.canonical_pair(actor.actor_key, freq.from_key)
            alias_map = {actor.actor_key: actor.public_alias, freq.from_key: freq.from_alias}
            Friendship.objects.get_or_create(
                pair_key=pair_key,
                defaults={
                    "user_a_key": a_key,
                    "user_b_key": b_key,
                    "alias_a": alias_map[a_key],
                    "alias_b": alias_map[b_key],
                    "created_from_session": freq.session,
                },
            )
            increment_achievement_sync(actor.actor_key, "friendly_communicator", 1, user=actor.user)
            if freq.from_user:
                increment_achievement_sync(freq.from_key, "friendly_communicator", 1, user=freq.from_user)
                notify_user_with_preferences(
                    user=freq.from_user,
                    pref_key="accepted_connections",
                    title="Friend request accepted",
                    body=f"{actor.public_alias} accepted your friend request.",
                    category="friends",
                )
        record_activity_sync(
            event_type="connection.request_accepted" if action == "accept" else "connection.request_declined",
            category="connection",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            target_key=freq.from_key,
            summary=f"Friend request {freq.status}.",
        )
        return Response({"status": freq.status})


class RemoveFriendshipView(APIView):
    permission_classes = [IsRegisteredUser]

    def delete(self, request, friendship_id):
        actor = ActorContext.from_principal(request.user)
        deleted, _ = Friendship.objects.filter(
            id=friendship_id
        ).filter(Q(user_a_key=actor.actor_key) | Q(user_b_key=actor.actor_key)).delete()
        if not deleted:
            return Response({"detail": "Friendship not found."}, status=status.HTTP_404_NOT_FOUND)
        record_activity_sync(
            event_type="connection.removed",
            category="connection",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            summary="Removed a friend connection.",
        )
        return Response({"removed": True})


class ReconnectInviteFriendView(APIView):
    """Push a real-time WebSocket chat invitation to a mutually accepted online friend."""

    permission_classes = [IsRegisteredUser]

    def post(self, request, friendship_id):
        actor = ActorContext.from_principal(request.user)
        f = (
            Friendship.objects.filter(id=friendship_id)
            .filter(Q(user_a_key=actor.actor_key) | Q(user_b_key=actor.actor_key))
            .first()
        )
        if not f:
            return Response({"detail": "Friendship not found."}, status=status.HTTP_404_NOT_FOUND)
        peer_key = f.user_b_key if f.user_a_key == actor.actor_key else f.user_a_key
        if are_actors_blocked_sync(actor.actor_key, peer_key):
            return Response({"detail": "Blocked contact cannot be reconnected."}, status=status.HTTP_403_FORBIDDEN)

        peer_user = _resolve_actor_user(peer_key)
        if not peer_user:
            return Response({"detail": "Peer account unavailable."}, status=status.HTTP_404_NOT_FOUND)
        if hasattr(peer_user, "preferences") and not peer_user.preferences.allow_reconnection:
            return Response(
                {"detail": "This friend currently has direct reconnect invites paused."},
                status=status.HTTP_403_FORBIDDEN,
            )

        mode = str(request.data.get("mode", "text")).lower()
        if mode not in ("text", "voice", "video"):
            mode = "text"

        notify_user_with_preferences(
            user=peer_user,
            pref_key="accepted_connections",
            title=f"{actor.public_alias} invited you to reconnect",
            body=f"Your friend {actor.public_alias} wants to start a {mode} conversation.",
            category="friends",
            data={"from_alias": actor.public_alias, "mode": mode},
        )
        channel_layer = get_channel_layer()
        if channel_layer:
            async_to_sync(channel_layer.group_send)(
                actor_group_name(peer_key),
                {
                    "type": "spokemint.push",
                    "payload": {
                        "type": "friend.reconnect_invite",
                        "from_alias": actor.public_alias,
                        "mode": mode,
                        "friendship_id": str(f.id),
                    },
                },
            )
        return Response({"invited": True, "mode": mode})


class AchievementsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        badges = get_actor_achievements_sync(actor)
        unlocked_count = sum(1 for b in badges if b["unlocked"])
        challenges = [
            {
                "id": "ch_lang",
                "title": "Practice with a new language speaker",
                "description": "Try Language Exchange or enable Real-Time Translation once today.",
                "completed": any(b["badge_code"] == "language_explorer" and b["progress"] > 0 for b in badges),
            },
            {
                "id": "ch_feedback",
                "title": "Share honest safety & connection feedback",
                "description": "Rate a conversation session to help improve global call quality.",
                "completed": any(b["badge_code"] == "helpful_reviewer" and b["progress"] > 0 for b in badges),
            },
        ]
        return Response(
            {
                "unlocked_count": unlocked_count,
                "total_count": len(badges),
                "achievements": badges,
                "daily_challenges": challenges,
            }
        )


class ReferralDashboardView(APIView):
    permission_classes = [IsRegisteredUser]

    def get(self, request):
        profile = get_or_create_referral_profile_sync(request.user)
        referrals = Referral.objects.filter(referrer=request.user)[:20]
        rewards = ReferralReward.objects.filter(user=request.user, revoked=False)[:20]
        return Response(
            {
                "code": profile.code,
                "share_path": f"/auth?tab=register&ref={profile.code}",
                "matching_credits": profile.matching_credits,
                "total_invites": profile.total_invites,
                "qualified_invites": profile.qualified_invites,
                "referrals": [
                    {
                        "id": str(r.id),
                        "referred_handle": r.referred_user.display_handle or "Member",
                        "status": r.status,
                        "fraud_reason": r.fraud_reason,
                        "created_at": r.created_at.isoformat(),
                    }
                    for r in referrals
                ],
                "rewards": [
                    {
                        "id": str(rw.id),
                        "reward_type": rw.reward_type,
                        "amount": rw.amount,
                        "description": rw.description,
                        "granted_at": rw.granted_at.isoformat(),
                    }
                    for rw in rewards
                ],
            }
        )


class CommunityRoomsListView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        q = str(request.query_params.get("q", "")).strip()
        category = str(request.query_params.get("category", "")).strip()
        lang = str(request.query_params.get("lang", "")).strip().lower()

        qs = CommunityRoom.objects.filter(is_active=True)
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(description__icontains=q))
        if category:
            qs = qs.filter(category=category)
        if lang:
            qs = qs.filter(language_code=lang)

        r = get_sync_redis()
        rooms = []
        for rm in qs[:30]:
            occupancy = int(r.scard(f"room:online:{rm.slug}") or 0)
            rooms.append(
                {
                    "id": str(rm.id),
                    "slug": rm.slug,
                    "name": rm.name,
                    "category": rm.category,
                    "description": rm.description,
                    "language_code": rm.language_code,
                    "max_capacity": rm.max_capacity,
                    "online_count": occupancy,
                    "moderation_level": rm.moderation_level,
                }
            )
        return Response({"rooms": rooms})
