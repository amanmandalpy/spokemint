from __future__ import annotations

from datetime import timedelta
import csv
import re
from django.db import connection
from django.db.models import Avg, Count, Sum
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import AnonymousSession, User
from apps.analytics.presence import get_live_presence_stats_sync
from apps.chat.models import CallQualityMetric, ChatSession
from apps.community.models import CommunityRoom, Referral, ReferralReward
from apps.core.models import ContactSubmission, Country, FAQItem, Language, PlatformSetting, SupportTicket
from apps.core.redis_client import get_sync_redis
from apps.matchmaking.models import MatchQueue
from apps.moderation.models import AuditLog, ModerationCase, UserBan, UserReport
from apps.moderation.permissions import AdminRBACPermission, get_user_admin_role
from apps.notifications.services import notify_user_with_preferences
from apps.payments.models import Payment
from apps.subscriptions.models import Subscription


def _paginate_qs(request, qs, default_limit: int = 50):
    try:
        limit = max(1, min(100, int(request.query_params.get("limit", default_limit))))
        offset = max(0, int(request.query_params.get("offset", 0)))
    except ValueError:
        limit, offset = default_limit, 0
    total = qs.count()
    return qs[offset : offset + limit], total, limit, offset


def _csv_safe(val) -> str:
    """Neutralize spreadsheet formula injection characters in CSV exports."""
    text = str(val)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _active_mode_counts() -> dict[str, int]:
    rows = ChatSession.objects.filter(status="active").values("mode").annotate(cnt=Count("id"))
    counts = {"text": 0, "voice": 0, "video": 0}
    for row in rows:
        counts[row["mode"]] = int(row["cnt"])
    return counts


class AdminOverviewView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent", "finance_admin")

    def get(self, request):
        now = timezone.now()
        r = get_sync_redis()
        presence = get_live_presence_stats_sync()

        total_matches = ChatSession.objects.count()
        match_attempts = int(r.get("stats:match_attempts") or total_matches or 0)
        connection_failures = int(r.get("stats:connection_failures") or 0)
        success_rate = round((total_matches / match_attempts) * 100, 1) if match_attempts > 0 else 100.0
        avg_dur = ChatSession.objects.filter(status="ended").aggregate(avg=Avg("duration_seconds"))["avg"] or 0
        revenue_paise = Payment.objects.filter(status="captured").aggregate(total=Sum("amount_paise"))["total"] or 0
        mode_counts = _active_mode_counts()

        db_ok = True
        try:
            with connection.cursor() as cur:
                cur.execute("SELECT 1")
        except Exception:
            db_ok = False
        try:
            redis_ok = bool(r.ping())
        except Exception:
            redis_ok = False

        return Response(
            {
                "role": get_user_admin_role(request.user),
                "metrics": {
                    "registered_users": User.objects.filter(deleted_at__isnull=True).count(),
                    "active_anonymous_sessions": AnonymousSession.objects.filter(
                        is_active=True, expires_at__gt=now
                    ).count(),
                    "online_users": presence["online_total"],
                    "active_video_calls": mode_counts["video"],
                    "active_voice_calls": mode_counts["voice"],
                    "active_text_chats": mode_counts["text"],
                    "total_matches": total_matches,
                    "match_success_rate_pct": success_rate,
                    "connection_failures": connection_failures,
                    "avg_connection_seconds": round(float(avg_dur), 1),
                    "reports_pending": ModerationCase.objects.filter(status__in=["open", "in_review"]).count(),
                    "banned_users": UserBan.objects.filter(is_active=True).count(),
                    "active_premium_subscriptions": Subscription.objects.filter(
                        status="active", expires_at__gt=now
                    ).count(),
                    "revenue_paise": int(revenue_paise),
                    "open_support_tickets": ContactSubmission.objects.filter(status="open").count(),
                    "server_health": {
                        "database": "healthy" if db_ok else "error",
                        "redis": "healthy" if redis_ok else "error",
                    },
                },
            }
        )


class AdminModerationCasesView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def get(self, request):
        status_filter = request.query_params.get("status")
        qs = ModerationCase.objects.select_related("report").all()
        if status_filter:
            qs = qs.filter(status=status_filter)
        cases, total, limit, offset = _paginate_qs(request, qs)
        return Response(
            {
                "total": total,
                "limit": limit,
                "offset": offset,
                "cases": [
                    {
                        "id": str(c.id),
                        "target_key": c.target_key,
                        "priority": c.priority,
                        "status": c.status,
                        "category": c.report.category if c.report else "system",
                        "explanation": c.report.explanation if c.report else "",
                        "risk_score": c.report.risk_score if c.report else 0,
                        "requires_human_review": c.requires_human_review,
                        "created_at": c.created_at.isoformat(),
                    }
                    for c in cases
                ],
            }
        )


class AdminResolveModerationCaseView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def post(self, request, case_id):
        case = ModerationCase.objects.filter(id=case_id).first()
        if not case:
            return Response({"detail": "Moderation case not found."}, status=status.HTTP_404_NOT_FOUND)

        action = str(request.data.get("action", "")).strip()
        notes = str(request.data.get("notes", "")).strip()
        try:
            duration_hours = max(1, min(8760, int(request.data.get("duration_hours", 24))))
        except (TypeError, ValueError):
            return Response({"detail": "duration_hours must be an integer."}, status=status.HTTP_400_BAD_REQUEST)
        if action not in ("dismiss", "temp_ban", "perm_ban"):
            return Response({"detail": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)

        case.assigned_moderator = request.user
        case.reviewer_notes = notes
        case.resolved_at = timezone.now()

        if action == "dismiss":
            case.status = "dismissed"
            UserBan.objects.filter(case=case, is_active=True).update(is_active=False)
            if case.report:
                case.report.status = "dismissed"
                case.report.save(update_fields=["status"])
        else:
            case.status = "action_taken"
            if case.report:
                case.report.status = "resolved"
                case.report.save(update_fields=["status"])
            ban_type = "permanent" if action == "perm_ban" else "temporary"
            expires_at = None if ban_type == "permanent" else timezone.now() + timedelta(hours=duration_hours)
            UserBan.objects.create(
                target_key=case.target_key,
                user=case.target_user,
                anonymous_session=case.target_anonymous_session,
                ip_hash=case.target_anonymous_session.ip_hash if case.target_anonymous_session else "",
                ban_type=ban_type,
                reason=notes or f"Human moderation decision ({action})",
                case=case,
                issued_by=request.user,
                expires_at=expires_at,
                is_active=True,
            )
            if ban_type == "permanent" and case.target_user:
                case.target_user.is_active = False
                case.target_user.save(update_fields=["is_active"])
            if case.target_anonymous_session:
                case.target_anonymous_session.is_active = False
                case.target_anonymous_session.revoked_at = timezone.now()
                case.target_anonymous_session.save(update_fields=["is_active", "revoked_at"])

        case.save()
        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=get_user_admin_role(request.user) or "moderator",
            action=f"admin.case_{action}",
            target_type="ModerationCase",
            target_id=str(case.id),
            metadata_json={"notes": notes},
        )
        return Response({"resolved": True, "status": case.status})


class AdminBansView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def get(self, request):
        bans, total, limit, offset = _paginate_qs(request, UserBan.objects.all())
        return Response(
            {
                "total": total,
                "limit": limit,
                "offset": offset,
                "bans": [
                    {
                        "id": str(b.id),
                        "target_key": b.target_key,
                        "ban_type": b.ban_type,
                        "reason": b.reason,
                        "is_active": b.is_active,
                        "appeal_status": b.appeal_status,
                        "appeal_text": b.appeal_text,
                        "starts_at": b.starts_at.isoformat(),
                        "expires_at": b.expires_at.isoformat() if b.expires_at else None,
                    }
                    for b in bans
                ],
            }
        )


class AdminAppealReviewView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def post(self, request, ban_id):
        ban = UserBan.objects.filter(id=ban_id).first()
        if not ban:
            return Response({"detail": "Ban record not found."}, status=status.HTTP_404_NOT_FOUND)
        decision = str(request.data.get("decision", "")).strip()
        if decision not in ("approve", "reject"):
            return Response({"detail": "Decision must be approve or reject."}, status=status.HTTP_400_BAD_REQUEST)

        ban.appeal_status = "approved" if decision == "approve" else "rejected"
        ban.appeal_reviewed_by = request.user
        ban.appeal_reviewed_at = timezone.now()
        if decision == "approve":
            ban.is_active = False
            if ban.user:
                ban.user.is_active = True
                ban.user.save(update_fields=["is_active"])
        ban.save()
        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=get_user_admin_role(request.user) or "moderator",
            action=f"admin.appeal_{decision}",
            target_type="UserBan",
            target_id=str(ban.id),
        )
        return Response({"appeal_status": ban.appeal_status, "is_active": ban.is_active})


class AdminUsersView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent")

    def get(self, request):
        users, total, limit, offset = _paginate_qs(
            request, User.objects.filter(deleted_at__isnull=True).order_by("-created_at")
        )
        return Response(
            {
                "total": total,
                "limit": limit,
                "offset": offset,
                "users": [
                    {
                        "id": str(u.id),
                        "email": u.email,
                        "display_handle": u.display_handle,
                        "is_verified": u.is_verified,
                        "is_active": u.is_active,
                        "is_staff": u.is_staff,
                        "created_at": u.created_at.isoformat(),
                    }
                    for u in users
                ],
            }
        )


class AdminToggleUserActiveView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def post(self, request, user_id):
        user = User.objects.filter(id=user_id, deleted_at__isnull=True).first()
        if not user:
            return Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        if user.id == request.user.id:
            return Response({"detail": "Cannot deactivate your own active admin account."}, status=status.HTTP_400_BAD_REQUEST)
        user.is_active = not user.is_active
        user.save(update_fields=["is_active"])
        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=get_user_admin_role(request.user) or "moderator",
            action="admin.user_toggled",
            target_type="User",
            target_id=str(user.id),
            metadata_json={"is_active": user.is_active},
        )
        return Response({"id": str(user.id), "is_active": user.is_active})


class AdminAnonymousSessionsView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent")

    def get(self, request):
        sessions, total, limit, offset = _paginate_qs(
            request, AnonymousSession.objects.order_by("-created_at")
        )
        return Response(
            {
                "total": total,
                "sessions": [
                    {
                        "id": str(s.id),
                        "public_id": s.public_id,
                        "country_code": s.country_code,
                        "language_code": s.language_code,
                        "is_active": s.is_active,
                        "last_seen_at": s.last_seen_at.isoformat(),
                        "expires_at": s.expires_at.isoformat(),
                    }
                    for s in sessions
                ],
            }
        )


class AdminRevokeAnonymousSessionView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def post(self, request, session_id):
        session = AnonymousSession.objects.filter(id=session_id).first()
        if not session:
            return Response({"detail": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
        session.is_active = False
        session.revoked_at = timezone.now()
        session.save(update_fields=["is_active", "revoked_at"])
        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=get_user_admin_role(request.user) or "moderator",
            action="admin.anon_session_revoked",
            target_type="AnonymousSession",
            target_id=str(session.id),
        )
        return Response({"revoked": True, "id": str(session.id)})


class AdminSubscriptionsAndPaymentsView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "finance_admin", "support_agent")

    def get(self, request):
        payments, total, limit, offset = _paginate_qs(
            request, Payment.objects.select_related("subscription").order_by("-created_at")
        )
        return Response(
            {
                "total": total,
                "payments": [
                    {
                        "id": str(p.id),
                        "order_id": p.order_id,
                        "payment_id": p.payment_id,
                        "plan_code": p.subscription.plan_code,
                        "amount_paise": p.amount_paise,
                        "status": p.status,
                        "signature_verified": p.signature_verified,
                        "webhook_verified": p.webhook_verified,
                        "refund_status": p.refund_status,
                        "created_at": p.created_at.isoformat(),
                    }
                    for p in payments
                ],
            }
        )


class AdminSettingsAndFAQView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "support_agent")

    def get(self, request):
        return Response(
            {
                "settings": list(PlatformSetting.objects.values("key", "value_json", "description")),
                "countries": list(Country.objects.values("code", "name", "region", "is_active")),
                "languages": list(Language.objects.values("code", "name", "native_name", "is_rtl", "is_active")),
                "faqs": list(FAQItem.objects.values("id", "language_code", "question", "answer", "sort_order", "is_published")),
                "contact_tickets": list(
                    ContactSubmission.objects.values("id", "email", "category", "subject", "status", "created_at")[:25]
                ),
            }
        )

    ALLOWED_SETTING_KEYS = {
        "system_notice",
        "safety_banner",
        "maintenance_mode",
        "max_anonymous_session_hours",
        "feature_flags",
        "premium_banner",
    }

    def patch(self, request):
        key = str(request.data.get("key", "")).strip()
        value_json = request.data.get("value_json")
        if not key or value_json is None:
            return Response({"detail": "key and value_json required."}, status=status.HTTP_400_BAD_REQUEST)
        if not re.fullmatch(r"[a-z0-9_]{2,64}", key) or key not in self.ALLOWED_SETTING_KEYS:
            return Response({"detail": "Unsupported platform setting key."}, status=status.HTTP_400_BAD_REQUEST)
        setting, _ = PlatformSetting.objects.update_or_create(
            key=key,
            defaults={"value_json": value_json, "updated_by": request.user},
        )
        AuditLog.objects.create(
            actor_user=request.user,
            actor_role=get_user_admin_role(request.user) or "super_admin",
            action="admin.setting_updated",
            target_type="PlatformSetting",
            target_id=key,
        )
        return Response({"updated": True, "key": setting.key, "value_json": setting.value_json})


class AdminFAQManageView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "support_agent")

    def post(self, request):
        q = str(request.data.get("question", "")).strip()[:255]
        a = str(request.data.get("answer", "")).strip()
        lang = str(request.data.get("language_code", "en")).strip().lower()[:8]
        if not q or not a:
            return Response({"detail": "question and answer required."}, status=status.HTTP_400_BAD_REQUEST)
        item = FAQItem.objects.create(question=q, answer=a, language_code=lang, is_published=True)
        return Response({"created": True, "id": str(item.id)}, status=status.HTTP_201_CREATED)

    def delete(self, request, faq_id):
        deleted, _ = FAQItem.objects.filter(id=faq_id).delete()
        if not deleted:
            return Response({"detail": "FAQ not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"deleted": True})


class AdminAuditLogsView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator")

    def get(self, request):
        logs, total, limit, offset = _paginate_qs(request, AuditLog.objects.all(), default_limit=100)
        return Response(
            {
                "total": total,
                "audit_logs": [
                    {
                        "id": str(l.id),
                        "actor_role": l.actor_role,
                        "action": l.action,
                        "target_type": l.target_type,
                        "target_id": l.target_id,
                        "metadata": l.metadata_json,
                        "created_at": l.created_at.isoformat(),
                    }
                    for l in logs
                ],
            }
        )


class AdminAnalyticsView(APIView):
    """Module 9: Full 5-pillar platform analytics (User, Matchmaking, Communication, Business, Safety) + CSV export."""

    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent", "finance_admin")

    def get(self, request):
        try:
            days = max(1, min(365, int(request.query_params.get("days", 30))))
        except ValueError:
            days = 30
        country_filter = str(request.query_params.get("country", "")).strip().upper()[:2]
        since = timezone.now() - timedelta(days=days)
        now = timezone.now()
        r = get_sync_redis()

        # 1. User Analytics
        users_qs = User.objects.filter(deleted_at__isnull=True)
        if country_filter:
            users_qs = users_qs.filter(profile__country_code=country_filter)
        new_regs = users_qs.filter(created_at__gte=since).count()
        returning_users = users_qs.filter(last_login__gte=since).count()
        country_dist = list(
            users_qs.values("profile__country_code")
            .annotate(count=Count("id"))
            .order_by("-count")[:12]
        )
        lang_dist = list(
            users_qs.values("profile__language_code")
            .annotate(count=Count("id"))
            .order_by("-count")[:12]
        )

        # 2. Matchmaking Analytics
        q_qs = MatchQueue.objects.filter(enqueued_at__gte=since)
        attempts = q_qs.count() or int(r.get("stats:match_attempts") or 0)
        sess_qs = ChatSession.objects.filter(started_at__gte=since)
        successful = sess_qs.count()
        failed_or_expired = q_qs.filter(status__in=["expired", "cancelled"]).count()
        skipped_count = sess_qs.filter(end_reason="next_skip").count()
        disconnect_count = sess_qs.filter(end_reason="disconnect").count()
        avg_match_dur = sess_qs.filter(status="ended").aggregate(avg=Avg("duration_seconds"))["avg"] or 0

        # 3. Communication & Call Quality Diagnostics
        cqm_qs = CallQualityMetric.objects.filter(created_at__gte=since)
        cqm_agg = cqm_qs.aggregate(
            avg_rtt=Avg("rtt_ms"),
            avg_loss=Avg("packet_loss_pct"),
            avg_jitter=Avg("jitter_ms"),
            avg_bitrate=Avg("bitrate_kbps"),
        )
        quality_breakdown = {
            row["connection_status"]: row["cnt"]
            for row in cqm_qs.values("connection_status").annotate(cnt=Count("id"))
        }
        conn_failures = int(r.get("stats:connection_failures") or 0)

        # 4. Business Analytics
        pay_qs = Payment.objects.filter(created_at__gte=since)
        revenue_paise = pay_qs.filter(status="captured").aggregate(s=Sum("amount_paise"))["s"] or 0
        failed_payments = pay_qs.filter(status="failed").count()
        refunded_count = pay_qs.filter(status__in=["refunded", "refund_requested"]).count()
        active_subs = Subscription.objects.filter(status="active", expires_at__gt=now).count()
        renewals_enabled = Subscription.objects.filter(status="active", auto_renew=True).count()
        premium_users = active_subs
        free_users = max(0, users_qs.count() - premium_users)

        # 5. Safety Analytics
        rep_qs = UserReport.objects.filter(created_at__gte=since)
        cases_qs = ModerationCase.objects.filter(created_at__gte=since)
        repeat_offenders = (
            UserReport.objects.values("reported_key")
            .annotate(cnt=Count("id"))
            .filter(cnt__gte=2)
            .count()
        )
        appeals_total = UserBan.objects.exclude(appeal_status="none").count()
        appeals_approved = UserBan.objects.filter(appeal_status="approved").count()

        payload = {
            "window_days": days,
            "country_filter": country_filter or "ALL",
            "user_analytics": {
                "total_registered_users": users_qs.count(),
                "active_anonymous_sessions": AnonymousSession.objects.filter(is_active=True, expires_at__gt=now).count(),
                "online_now": get_live_presence_stats_sync()["online_total"],
                "new_registrations": new_regs,
                "returning_users": returning_users,
                "country_distribution": [
                    {"country": row["profile__country_code"] or "US", "count": row["count"]}
                    for row in country_dist
                ],
                "language_distribution": [
                    {"language": row["profile__language_code"] or "en", "count": row["count"]}
                    for row in lang_dist
                ],
            },
            "matchmaking_analytics": {
                "total_attempts": attempts,
                "successful_matches": successful,
                "failed_or_cancelled": failed_or_expired,
                "skipped_matches": skipped_count,
                "disconnect_rate_pct": round((disconnect_count / successful) * 100, 1) if successful else 0.0,
                "average_duration_seconds": round(float(avg_match_dur), 1),
            },
            "communication_analytics": {
                **(lambda mc: {
                    "active_text_chats": mc["text"],
                    "active_voice_calls": mc["voice"],
                    "active_video_calls": mc["video"],
                })(_active_mode_counts()),
                "network_reconnect_failures": conn_failures,
                "quality_samples_count": cqm_qs.count(),
                "avg_rtt_ms": round(float(cqm_agg["avg_rtt"] or 0), 1),
                "avg_packet_loss_pct": round(float(cqm_agg["avg_loss"] or 0), 2),
                "avg_jitter_ms": round(float(cqm_agg["avg_jitter"] or 0), 1),
                "avg_bitrate_kbps": round(float(cqm_agg["avg_bitrate"] or 0), 0),
                "quality_breakdown": quality_breakdown,
            },
            "business_analytics": {
                "free_users": free_users,
                "premium_users": premium_users,
                "active_subscriptions": active_subs,
                "auto_renew_enabled": renewals_enabled,
                "payment_failures": failed_payments,
                "revenue_paise": int(revenue_paise),
                "refunds_or_requests": refunded_count,
            },
            "safety_analytics": {
                "total_reports": rep_qs.count(),
                "pending_reports": cases_qs.filter(status__in=["open", "in_review"]).count(),
                "resolved_reports": cases_qs.filter(status__in=["action_taken", "dismissed"]).count(),
                "suspended_or_banned": UserBan.objects.filter(is_active=True).count(),
                "repeat_offenders_detected": repeat_offenders,
                "appeals_submitted": appeals_total,
                "appeals_approved": appeals_approved,
            },
        }

        if request.query_params.get("export") == "csv":
            resp = HttpResponse(content_type="text/csv")
            resp["Content-Disposition"] = f'attachment; filename="spokemint-analytics-{days}d.csv"'
            writer = csv.writer(resp)
            writer.writerow(["Section", "Metric", "Value"])
            for section in (
                "user_analytics",
                "matchmaking_analytics",
                "communication_analytics",
                "business_analytics",
                "safety_analytics",
            ):
                for k, v in payload[section].items():
                    if not isinstance(v, (list, dict)):
                        writer.writerow([_csv_safe(section), _csv_safe(k), _csv_safe(v)])
            return resp

        return Response(payload)


class AdminSupportTicketsView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "support_agent", "moderator")

    def get(self, request):
        tickets, total, limit, offset = _paginate_qs(request, SupportTicket.objects.all())
        return Response(
            {
                "total": total,
                "tickets": [
                    {
                        "id": str(tk.id),
                        "ticket_code": tk.ticket_code,
                        "email": tk.email,
                        "category": tk.category,
                        "subject": tk.subject,
                        "message": tk.message,
                        "status": tk.status,
                        "admin_response": tk.admin_response,
                        "created_at": tk.created_at.isoformat(),
                    }
                    for tk in tickets
                ],
            }
        )

    def post(self, request, ticket_id):
        tk = SupportTicket.objects.filter(id=ticket_id).first()
        if not tk:
            return Response({"detail": "Ticket not found."}, status=status.HTTP_404_NOT_FOUND)
        reply = str(request.data.get("admin_response", "")).strip()[:2500]
        new_status = str(request.data.get("status", "resolved")).strip().lower()
        if new_status not in ("open", "in_progress", "resolved", "closed"):
            new_status = "resolved"
        tk.admin_response = reply
        tk.status = new_status
        tk.responded_by = request.user
        tk.responded_at = timezone.now()
        tk.save()
        if tk.user:
            notify_user_with_preferences(
                user=tk.user,
                pref_key="announcements",
                title=f"Support ticket {tk.ticket_code} updated",
                body=f"Status: {tk.status}. {reply[:100]}",
                category="support",
            )
        return Response({"updated": True, "status": tk.status})


class AdminReferralsView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "finance_admin", "moderator")

    def get(self, request):
        refs, total, limit, offset = _paginate_qs(
            request, Referral.objects.select_related("referrer", "referred_user").all()
        )
        return Response(
            {
                "total": total,
                "referrals": [
                    {
                        "id": str(rf.id),
                        "referrer_email": rf.referrer.email,
                        "referred_email": rf.referred_user.email,
                        "code_used": rf.code_used,
                        "status": rf.status,
                        "fraud_reason": rf.fraud_reason,
                        "created_at": rf.created_at.isoformat(),
                    }
                    for rf in refs
                ],
            }
        )

    def post(self, request, referral_id):
        rf = Referral.objects.filter(id=referral_id).first()
        if not rf:
            return Response({"detail": "Referral not found."}, status=status.HTTP_404_NOT_FOUND)
        rf.status = "flagged_fraud"
        rf.fraud_reason = str(request.data.get("reason", "Flagged manually by Admin"))[:160]
        rf.save(update_fields=["status", "fraud_reason"])
        ReferralReward.objects.filter(referral=rf).update(revoked=True)
        return Response({"flagged": True, "status": rf.status})


class AdminCommunityRoomsView(APIView):
    permission_classes = [AdminRBACPermission]
    required_roles = ("super_admin", "moderator", "support_agent")

    def get(self, request):
        rooms = list(
            CommunityRoom.objects.values(
                "id", "slug", "name", "category", "language_code", "max_capacity", "moderation_level", "is_active"
            )
        )
        return Response({"rooms": rooms})

    def post(self, request, room_id):
        rm = CommunityRoom.objects.filter(id=room_id).first()
        if not rm:
            return Response({"detail": "Room not found."}, status=status.HTTP_404_NOT_FOUND)
        rm.is_active = not rm.is_active
        rm.save(update_fields=["is_active"])
        return Response({"id": str(rm.id), "is_active": rm.is_active})
