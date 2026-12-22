from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models


class MatchQueue(models.Model):
    STATUS_CHOICES = [
        ("queued", "Queued"),
        ("matched", "Matched"),
        ("cancelled", "Cancelled"),
        ("expired", "Expired"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor_key = models.CharField(max_length=64, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="queue_entries",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="queue_entries",
    )
    mode = models.CharField(max_length=12, db_index=True)
    preferences_json = models.JSONField(default=dict, blank=True)
    is_premium = models.BooleanField(default=False)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="queued", db_index=True)
    enqueued_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(db_index=True)
    matched_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-enqueued_at"]
