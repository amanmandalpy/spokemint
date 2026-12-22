from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models
from django.utils import timezone


class Subscription(models.Model):
    PLAN_CHOICES = [
        ("free", "Free"),
        ("weekly", "Weekly Premium"),
        ("monthly", "Monthly Premium"),
        ("yearly", "Yearly Premium"),
    ]
    STATUS_CHOICES = [
        ("pending", "Pending Payment"),
        ("active", "Active"),
        ("expired", "Expired"),
        ("cancelled", "Cancelled"),
        ("refunded", "Refunded"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="subscriptions",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="subscriptions",
    )
    plan_code = models.CharField(max_length=16, choices=PLAN_CHOICES, default="free")
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    provider = models.CharField(max_length=24, default="razorpay")
    starts_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    auto_renew = models.BooleanField(default=False)
    restore_hash = models.CharField(max_length=64, unique=True, null=True, blank=True, db_index=True)
    first_used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "status", "expires_at"], name="idx_sub_user_stat_exp"),
            models.Index(fields=["anonymous_session", "status", "expires_at"], name="idx_sub_anon_stat_exp"),
        ]

    def is_currently_active(self) -> bool:
        return (
            self.status == "active"
            and self.expires_at is not None
            and self.expires_at > timezone.now()
        )


class PremiumEntitlement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subscription = models.OneToOneField(
        Subscription,
        on_delete=models.CASCADE,
        related_name="entitlement",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="entitlements",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="entitlements",
    )
    can_filter_gender = models.BooleanField(default=True)
    can_filter_country = models.BooleanField(default=True)
    can_filter_region = models.BooleanField(default=True)
    has_priority_matching = models.BooleanField(default=True)
    is_ad_free = models.BooleanField(default=True)
    has_premium_badge = models.BooleanField(default=True)
    valid_until = models.DateTimeField(db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
