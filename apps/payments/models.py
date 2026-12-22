from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models


class Payment(models.Model):
    STATUS_CHOICES = [
        ("created", "Order Created"),
        ("authorized", "Authorized"),
        ("captured", "Captured"),
        ("failed", "Failed"),
        ("refund_requested", "Refund Requested"),
        ("refunded", "Refunded"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="payments",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="payments",
    )
    subscription = models.ForeignKey(
        "subscriptions.Subscription",
        on_delete=models.CASCADE,
        related_name="payments",
    )
    provider = models.CharField(max_length=24, default="razorpay")
    order_id = models.CharField(max_length=80, unique=True, db_index=True)
    payment_id = models.CharField(max_length=80, unique=True, null=True, blank=True, db_index=True)
    amount_paise = models.PositiveIntegerField()
    currency = models.CharField(max_length=8, default="INR")
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default="created", db_index=True)
    signature_verified = models.BooleanField(default=False)
    webhook_verified = models.BooleanField(default=False)
    refund_id = models.CharField(max_length=80, blank=True)
    refund_status = models.CharField(max_length=32, blank=True)
    raw_event_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
