from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.chat.icebreakers import TOPIC_SUGGESTIONS, get_icebreakers
from apps.chat.models import CallQualityMetric, ChatParticipant, ChatSession, UserFeedback
from apps.chat.translation import translate_text
from apps.community.services import increment_achievement_sync
from apps.core.redis_client import get_sync_redis


class ActiveSessionView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        r = get_sync_redis()
        session_id = r.get(f"mm:active:{actor.actor_key}")
        if not session_id:
            return Response({"active": False, "session": None})

        session = ChatSession.objects.filter(id=session_id, status="active").first()
        if not session:
            r.delete(f"mm:active:{actor.actor_key}")
            return Response({"active": False, "session": None})

        peer = session.participants.exclude(actor_key=actor.actor_key).first()
        return Response(
            {
                "active": True,
                "session": {
                    "id": str(session.id),
                    "mode": session.mode,
                    "rtc_provider": session.rtc_provider,
                    "rtc_room_id": session.rtc_room_id,
                    "started_at": session.started_at.isoformat(),
                    "peer_alias": peer.public_alias if peer else "Partner",
                    "icebreakers": get_icebreakers(actor.get_profile().language_code),
                },
            }
        )


class TranslateMessageView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        body = str(request.data.get("body", "")).strip()
        target_lang = str(request.data.get("target_lang", "en")).strip().lower()[:8]
        source_lang = str(request.data.get("source_lang", "auto")).strip().lower()[:8]
        if not body:
            return Response({"detail": "Message text required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            result = translate_text(body, target_lang=target_lang, source_lang=source_lang)
        except Exception:
            return Response(
                {"available": False, "detail": "Translation provider temporarily unreachable."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if result.get("available"):
            increment_achievement_sync(
                actor.actor_key, "language_explorer", 1, user=actor.user, anon=actor.anonymous_session
            )
            return Response(result, status=status.HTTP_200_OK)
        if result.get("provider") == "mymemory_fallback":
            return Response(result, status=status.HTTP_200_OK)
        return Response(result, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class IcebreakersView(APIView):
    """Module 3: Explicit user-triggered AI/curated conversation starter suggestions."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        category = str(request.query_params.get("category", "opening")).strip().lower()
        lang = str(request.query_params.get("lang") or actor.get_profile().language_code or "en").lower()
        raw_interests = str(request.query_params.get("interests", "")).strip()
        shared = [s.strip().lower() for s in raw_interests.split(",") if s.strip()]
        refresh = str(request.query_params.get("refresh", "")).lower() in ("1", "true", "yes")

        suggestions = get_icebreakers(lang, shared_interests=shared, category=category, refresh=refresh)
        return Response(
            {
                "category": category,
                "language": lang,
                "categories": ["opening", *list(TOPIC_SUGGESTIONS.keys())],
                "suggestions": suggestions,
                "auto_send_enabled": False,
            }
        )


class CallQualityMetricView(APIView):
    """Module 10: Persist sampled WebRTC network & call quality diagnostics cleanly."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        session_id = request.data.get("session_id")
        session = None
        if session_id:
            session = ChatSession.objects.filter(id=session_id).first()
            if session and not ChatParticipant.objects.filter(session=session, actor_key=actor.actor_key).exists():
                return Response({"detail": "Not a session participant."}, status=status.HTTP_403_FORBIDDEN)

        def _safe_num(raw, cast, min_val, max_val, field_name):
            if raw is None or raw == "":
                return None
            try:
                val = cast(raw)
                return max(min_val, min(max_val, val))
            except (TypeError, ValueError):
                raise ValueError(f"Invalid numeric value for {field_name}.")

        try:
            rtt_ms = _safe_num(request.data.get("rtt_ms"), int, 0, 60000, "rtt_ms")
            packet_loss = _safe_num(request.data.get("packet_loss_pct"), float, 0.0, 100.0, "packet_loss_pct")
            jitter_ms = _safe_num(request.data.get("jitter_ms"), float, 0.0, 10000.0, "jitter_ms")
            bitrate_kbps = _safe_num(request.data.get("bitrate_kbps"), int, 0, 50000, "bitrate_kbps")
            interruptions = _safe_num(
                request.data.get("audio_interruptions"), int, 0, 1000, "audio_interruptions"
            )
        except ValueError as ve:
            return Response({"detail": str(ve)}, status=status.HTTP_400_BAD_REQUEST)

        packet_loss = 0.0 if packet_loss is None else packet_loss
        jitter_ms = 0.0 if jitter_ms is None else jitter_ms
        interruptions = 0 if interruptions is None else interruptions
        turn_used = bool(request.data.get("turn_relay_used", False))
        tier = str(request.data.get("video_quality_tier", "auto")).lower()
        if tier not in ("auto", "hd", "sd", "low"):
            tier = "auto"

        conn_status = str(request.data.get("connection_status", "good")).lower()
        if conn_status not in ("excellent", "good", "weak", "reconnecting"):
            conn_status = "good"

        metric = CallQualityMetric.objects.create(
            session=session,
            actor_key=actor.actor_key,
            rtt_ms=rtt_ms,
            packet_loss_pct=packet_loss,
            jitter_ms=jitter_ms,
            bitrate_kbps=bitrate_kbps,
            audio_interruptions=interruptions,
            turn_relay_used=turn_used,
            video_quality_tier=tier,
            connection_status=conn_status,
        )
        return Response({"recorded": True, "id": str(metric.id)}, status=status.HTTP_201_CREATED)


class SessionFeedbackView(APIView):
    """Module 19A: Post-conversation experience rating (connection, relevance, ease, safety)."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        session_id = request.data.get("session_id")
        if not session_id:
            return Response({"detail": "session_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        session = ChatSession.objects.filter(id=session_id).first()
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        if not ChatParticipant.objects.filter(session=session, actor_key=actor.actor_key).exists():
            return Response({"detail": "You were not part of this session."}, status=status.HTTP_403_FORBIDDEN)

        def _clamp(val, default=5):
            try:
                return max(1, min(5, int(val)))
            except (TypeError, ValueError):
                return default

        fb, created = UserFeedback.objects.update_or_create(
            session=session,
            actor_key=actor.actor_key,
            defaults={
                "connection_quality": _clamp(request.data.get("connection_quality")),
                "match_relevance": _clamp(request.data.get("match_relevance")),
                "ease_of_use": _clamp(request.data.get("ease_of_use")),
                "safety_experience": _clamp(request.data.get("safety_experience")),
                "comment": str(request.data.get("comment", "")).strip()[:320],
            },
        )
        if created:
            increment_achievement_sync(
                actor.actor_key, "helpful_reviewer", 1, user=actor.user, anon=actor.anonymous_session
            )
        return Response({"saved": True, "feedback_id": str(fb.id)}, status=status.HTTP_201_CREATED)
