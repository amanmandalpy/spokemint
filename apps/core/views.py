import json
import secrets
from django.conf import settings
from django.db import connection
from django.db.models import Avg, Count
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.accounts.authentication import AnonymousSessionAuthentication, SpokemintJWTAuthentication
from apps.analytics.presence import get_live_presence_stats_sync
from apps.analytics.telemetry import record_visit_hit
from apps.chat.models import ChatSession
from apps.core.models import (
    CURATED_INTERESTS,
    ContactSubmission,
    Country,
    FAQItem,
    Language,
    PlatformSetting,
    SupportTicket,
)
from apps.core.redis_client import get_sync_redis
from apps.core.security import RedisRateLimiter, get_client_ip, hash_ip


class HealthCheckView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        db_ok = False
        redis_ok = False
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                db_ok = True
        except Exception:
            db_ok = False

        try:
            redis_ok = bool(get_sync_redis().ping())
        except Exception:
            redis_ok = False

        http_status = status.HTTP_200_OK if (db_ok and redis_ok) else status.HTTP_503_SERVICE_UNAVAILABLE
        return Response(
            {
                "status": "ok" if (db_ok and redis_ok) else "degraded",
                "database": "ok" if db_ok else "error",
                "redis": "ok" if redis_ok else "error",
                "rtc_provider": settings.RTC_PROVIDER,
                "ephemeral_chat_default": settings.EPHEMERAL_CHAT_DEFAULT,
            },
            status=http_status,
        )


class BootstrapView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        lang = request.query_params.get("lang", "en").lower()
        languages = list(
            Language.objects.filter(is_active=True).values("code", "name", "native_name", "is_rtl")
        )
        countries = list(
            Country.objects.filter(is_active=True).values("code", "name", "region")
        )
        faqs = list(
            FAQItem.objects.filter(is_published=True, language_code=lang).values(
                "id", "question", "answer", "sort_order"
            )
        )
        if not faqs and lang != "en":
            faqs = list(
                FAQItem.objects.filter(is_published=True, language_code="en").values(
                    "id", "question", "answer", "sort_order"
                )
            )
        platform_settings = {
            row["key"]: row["value_json"]
            for row in PlatformSetting.objects.all().values("key", "value_json")
        }
        presence = get_live_presence_stats_sync()
        return Response(
            {
                "brand": "Spokemint",
                "presence": presence,
                "languages": languages,
                "countries": countries,
                "interests": [{"code": c, "label": l} for c, l in CURATED_INTERESTS],
                "regions": [
                    {"code": code, "label": label} for code, label in Country.REGION_CHOICES
                ],
                "faqs": faqs,
                "policies": {
                    "terms_version": settings.CURRENT_TERMS_VERSION,
                    "privacy_version": settings.CURRENT_PRIVACY_VERSION,
                    "minimum_age": 18,
                    "ephemeral_chat_default": settings.EPHEMERAL_CHAT_DEFAULT,
                    "retention_session_days": settings.RETENTION_SESSION_DAYS,
                    "retention_report_days": settings.RETENTION_REPORT_DAYS,
                },
                "integrations": {
                    "google_oauth_enabled": bool(settings.GOOGLE_OAUTH_CLIENT_ID),
                    "google_oauth_client_id": settings.GOOGLE_OAUTH_CLIENT_ID or None,
                    "razorpay_enabled": bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET),
                    "translation_enabled": bool(
                        settings.TRANSLATION_PROVIDER in ("auto", "mymemory")
                        or (settings.TRANSLATION_PROVIDER == "libretranslate" and settings.LIBRETRANSLATE_URL)
                        or (settings.TRANSLATION_PROVIDER == "deepl" and settings.DEEPL_API_KEY)
                    ),
                    "ai_starters_llm_enabled": bool(settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY),
                    "livekit_enabled": bool(settings.LIVEKIT_URL and settings.LIVEKIT_API_KEY),
                },
                "settings": platform_settings,
            }
        )


class ContactSubmitView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(f"contact:{ip_hash}", limit=5, window_seconds=900)
        if not allowed:
            return Response(
                {"detail": "Too many inquiries submitted. Please try again later."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        email = str(request.data.get("email", "")).strip()
        category = str(request.data.get("category", "general")).strip().lower()
        subject = str(request.data.get("subject", "")).strip()[:150]
        message = str(request.data.get("message", "")).strip()[:2000]
        valid_cats = {c[0] for c in ContactSubmission.CATEGORY_CHOICES}
        if "@" not in email or len(subject) < 3 or len(message) < 10 or category not in valid_cats:
            return Response(
                {"detail": "Please provide a valid email, category, subject, and message (min 10 chars)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ticket = ContactSubmission.objects.create(
            email=email,
            category=category,
            subject=subject,
            message=message,
            ip_hash=ip_hash,
        )
        return Response({"submitted": True, "ticket_id": str(ticket.id)}, status=status.HTTP_201_CREATED)


class PublicStatusView(APIView):
    """Module 19E: Real-time System Status telemetry from PostgreSQL/SQLite, Redis, Chat, and WebRTC."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        db_ok = False
        redis_ok = False
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                db_ok = True
        except Exception:
            db_ok = False

        r = get_sync_redis()
        try:
            redis_ok = bool(r.ping())
        except Exception:
            redis_ok = False

        presence = get_live_presence_stats_sync() if redis_ok else {
            "online_total": 0, "text_active": 0, "voice_active": 0, "video_active": 0
        }
        queue_waiting = 0
        connection_failures = 0
        if redis_ok:
            for m in ("text", "voice", "video"):
                queue_waiting += int(r.zcard(f"mm:queue:{m}") or 0)
            connection_failures = int(r.get("stats:connection_failures") or 0)

        avg_dur = ChatSession.objects.filter(status="ended").aggregate(avg=Avg("duration_seconds"))["avg"] or 0
        mode_counts = dict(
            ChatSession.objects.filter(status="active").values_list("mode").annotate(cnt=Count("id"))
        )
        notice = PlatformSetting.objects.filter(key="system_notice").first()

        overall = "operational" if (db_ok and redis_ok) else "degraded"
        return Response(
            {
                "overall_status": overall,
                "services": {
                    "website": "operational",
                    "database": "operational" if db_ok else "outage",
                    "redis_queues": "operational" if redis_ok else "outage",
                    "matchmaking": "operational" if (db_ok and redis_ok) else "degraded",
                    "text_chat": "operational" if redis_ok else "degraded",
                    "voice_video_rtc": "operational" if settings.STUN_URLS else "degraded",
                },
                "rtc_provider": settings.RTC_PROVIDER,
                "turn_configured": bool(settings.TURN_URLS and settings.TURN_SECRET),
                "telemetry": {
                    "online_users": presence["online_total"],
                    "queue_waiting": queue_waiting,
                    "active_text_chats": int(mode_counts.get("text", 0)),
                    "active_voice_calls": int(mode_counts.get("voice", 0)),
                    "active_video_calls": int(mode_counts.get("video", 0)),
                    "avg_session_seconds": round(float(avg_dur), 1),
                    "reconnect_events_recorded": connection_failures,
                },
                "advisory": notice.value_json if notice else None,
            }
        )


class SupportTicketsView(APIView):
    """Module 19F: Authenticated or guest Customer Support Ticket submission and status list."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        qs = SupportTicket.objects.filter(
            user=actor.user if actor.user else None,
            anonymous_session=actor.anonymous_session if actor.is_anonymous else None,
        )[:25]
        return Response(
            {
                "tickets": [
                    {
                        "id": str(tk.id),
                        "ticket_code": tk.ticket_code,
                        "category": tk.category,
                        "subject": tk.subject,
                        "message": tk.message,
                        "status": tk.status,
                        "admin_response": tk.admin_response,
                        "responded_at": tk.responded_at.isoformat() if tk.responded_at else None,
                        "created_at": tk.created_at.isoformat(),
                    }
                    for tk in qs
                ]
            }
        )

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(f"support_tk:{actor.actor_key}", limit=8, window_seconds=900)
        if not allowed:
            return Response({"detail": "Too many support tickets submitted recently."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        email = str(request.data.get("email") or (actor.user.email if actor.user else "")).strip()
        category = str(request.data.get("category", "general")).strip().lower()
        subject = str(request.data.get("subject", "")).strip()[:160]
        message = str(request.data.get("message", "")).strip()[:2500]
        valid_cats = {c[0] for c in SupportTicket.CATEGORY_CHOICES}
        if "@" not in email or len(subject) < 3 or len(message) < 10 or category not in valid_cats:
            return Response(
                {"detail": "Please supply a valid email, category, subject, and detailed message (min 10 chars)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        code = f"SUP-{secrets.token_hex(3).upper()}"
        tk = SupportTicket.objects.create(
            ticket_code=code,
            user=actor.user,
            anonymous_session=actor.anonymous_session,
            email=email,
            category=category,
            subject=subject,
            message=message,
            ip_hash=ip_hash,
        )
        return Response(
            {"created": True, "ticket_code": tk.ticket_code, "id": str(tk.id)},
            status=status.HTTP_201_CREATED,
        )


class VisitTelemetryView(APIView):
    """Privacy-first website visit & pageview telemetry collector for Admin Analytics."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(f"telemetry:{ip_hash}", limit=180, window_seconds=60)
        if not allowed:
            return Response({"recorded": False, "throttled": True}, status=status.HTTP_202_ACCEPTED)

        payload = {}
        if isinstance(request.data, dict) and request.data:
            payload = request.data
        else:
            try:
                raw_body = request.body.decode("utf-8", errors="ignore").strip()
                if raw_body:
                    loaded = json.loads(raw_body)
                    if isinstance(loaded, dict):
                        payload = loaded
            except Exception:
                payload = {}

        user = None
        for auth_cls in (SpokemintJWTAuthentication, AnonymousSessionAuthentication):
            try:
                res = auth_cls().authenticate(request)
                if res and res[0]:
                    user = res[0]
                    break
            except Exception:
                continue

        visit_key = str(payload.get("visit_key", "")).strip()
        if not visit_key:
            return Response({"recorded": False}, status=status.HTTP_400_BAD_REQUEST)

        path = str(payload.get("path", "/"))
        referrer = str(payload.get("referrer", ""))
        country = (
            request.META.get("HTTP_CF_IPCOUNTRY")
            or str(payload.get("country_code", ""))
            or "ZZ"
        )
        try:
            duration_delta_s = max(0, min(600, int(payload.get("duration_delta_s") or 0)))
        except (TypeError, ValueError):
            duration_delta_s = 0
        is_pageview = bool(payload.get("is_pageview", True))

        visit = record_visit_hit(
            visit_key=visit_key,
            ip_hash=ip_hash,
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
            path=path,
            referrer=referrer,
            country_code=country,
            duration_delta_s=duration_delta_s,
            user=user,
            is_pageview=is_pageview,
        )
        return Response({"recorded": bool(visit)}, status=status.HTTP_202_ACCEPTED)
