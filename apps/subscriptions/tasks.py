from celery import shared_task
from django.utils import timezone
from apps.subscriptions.models import Subscription


@shared_task(name="apps.subscriptions.tasks.expire_lapsed_subscriptions")
def expire_lapsed_subscriptions() -> int:
    lapsed = Subscription.objects.filter(status="active", expires_at__lt=timezone.now())
    return lapsed.update(status="expired")
