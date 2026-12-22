from celery import shared_task
from django.utils import timezone
from apps.accounts.models import AnonymousSession


@shared_task(name="apps.accounts.tasks.prune_expired_sessions")
def prune_expired_sessions() -> int:
    expired = AnonymousSession.objects.filter(expires_at__lt=timezone.now(), is_active=True)
    count = expired.update(is_active=False)
    return count
