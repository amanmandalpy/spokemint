from celery import shared_task
from django.utils import timezone
from apps.matchmaking.models import MatchQueue


@shared_task(name="apps.matchmaking.tasks.cleanup_expired_queues")
def cleanup_expired_queues() -> int:
    expired = MatchQueue.objects.filter(status="queued", expires_at__lt=timezone.now())
    return expired.update(status="expired")
