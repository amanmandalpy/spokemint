from datetime import timedelta
from celery import shared_task
from django.conf import settings
from django.utils import timezone

from apps.chat.models import ChatSession, Message
from apps.moderation.models import UserReport


@shared_task(name="apps.moderation.tasks.enforce_retention_policies")
def enforce_retention_policies() -> dict:
    now = timezone.now()
    msg_deleted, _ = Message.objects.filter(expires_at__lt=now).delete()
    sess_cutoff = now - timedelta(days=settings.RETENTION_SESSION_DAYS)
    sess_deleted, _ = ChatSession.objects.filter(ended_at__lt=sess_cutoff).delete()
    rep_cutoff = now - timedelta(days=settings.RETENTION_REPORT_DAYS)
    rep_deleted, _ = UserReport.objects.filter(
        status__in=["dismissed", "resolved"], created_at__lt=rep_cutoff
    ).delete()
    return {
        "messages_pruned": msg_deleted,
        "sessions_pruned": sess_deleted,
        "reports_pruned": rep_deleted,
    }
