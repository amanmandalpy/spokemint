import os
from celery import Celery
from celery.schedules import crontab

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("spokemint")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

app.conf.beat_schedule = {
    "cleanup-expired-match-queues": {
        "task": "apps.matchmaking.tasks.cleanup_expired_queues",
        "schedule": 30.0,
    },
    "prune-expired-anonymous-sessions": {
        "task": "apps.accounts.tasks.prune_expired_sessions",
        "schedule": crontab(minute="*/30"),
    },
    "expire-lapsed-subscriptions": {
        "task": "apps.subscriptions.tasks.expire_lapsed_subscriptions",
        "schedule": crontab(minute="*/15"),
    },
    "enforce-dpdp-retention-policies": {
        "task": "apps.moderation.tasks.enforce_retention_policies",
        "schedule": crontab(hour=3, minute=15),
    },
}
