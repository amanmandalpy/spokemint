from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.core.security import RedisRateLimiter
from apps.matchmaking.engine import MatchmakingEngine, actor_group_name


class JoinMatchmakingView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        allowed, _ = RedisRateLimiter.check_sync(f"mm_join:{actor.actor_key}", limit=30, window_seconds=60)
        if not allowed:
            return Response(
                {"detail": "Too many match requests. Slow down slightly."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        outcome, err = async_to_sync(MatchmakingEngine.join_queue)(actor, request.data)
        if err:
            return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)

        if outcome and outcome.matched:
            channel_layer = get_channel_layer()
            if channel_layer and outcome.callee_key and outcome.callee_payload:
                async_to_sync(channel_layer.group_send)(
                    actor_group_name(outcome.callee_key),
                    {"type": "spokemint.push", "payload": outcome.callee_payload},
                )
            return Response({"status": "matched", "match": outcome.caller_payload})

        return Response({"status": "queued", "mode": outcome.mode if outcome else "video"})


class LeaveMatchmakingView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        async_to_sync(MatchmakingEngine.leave_queue)(actor.actor_key)
        return Response({"status": "left"})


class MatchmakingRecommendationsView(APIView):
    """Module 15 & Priority 4: Live topic/language discovery suggestions based on queue & interests."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        from collections import Counter
        from apps.core.models import CURATED_INTERESTS, Language
        from apps.core.redis_client import get_sync_redis
        from apps.matchmaking.models import MatchQueue

        recent = MatchQueue.objects.order_by("-enqueued_at")[:50]
        interest_counts: Counter[str] = Counter()
        lang_counts: Counter[str] = Counter()
        for entry in recent:
            prefs = entry.preferences_json or {}
            for tag in prefs.get("interests", []):
                interest_counts[str(tag).lower()] += 1
            lang = str(prefs.get("language", "any")).lower()
            if lang and lang != "any":
                lang_counts[lang] += 1

        r = get_sync_redis()
        live_queues = {
            m: int(r.zcard(f"mm:queue:{m}") or 0) for m in ("text", "voice", "video")
        }
        curated_map = dict(CURATED_INTERESTS)
        suggested_interests = [
            {
                "code": code,
                "label": curated_map.get(code, code.replace("_", " ").title()),
                "recent_demand": count,
            }
            for code, count in interest_counts.most_common(6)
        ]
        if not suggested_interests:
            suggested_interests = [
                {"code": code, "label": label, "recent_demand": 0}
                for code, label in CURATED_INTERESTS[:6]
            ]

        langs = list(Language.objects.filter(is_active=True).values("code", "name", "native_name"))
        return Response(
            {
                "live_queues": live_queues,
                "suggested_interests": suggested_interests,
                "active_languages": langs,
                "top_requested_languages": [
                    {"code": c, "count": cnt} for c, cnt in lang_counts.most_common(5)
                ],
            }
        )
