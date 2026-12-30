from __future__ import annotations

import uuid
from django.db import models
from django.utils import timezone


class PlatformActivityEvent(models.Model):
    """Unified immutable platform activity stream for real-time admin monitoring (no private chat content)."""

    CATEGORY_CHOICES = [
        ("auth", "Authentication"),
        ("profile", "Profile & Settings"),
        ("connection", "Connections & Matching"),
        ("room", "Community Rooms"),
        ("moderation", "Safety & Moderation"),
        ("billing", "Subscriptions & Billing"),
        ("admin", "Admin Action"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_type = models.CharField(max_length=64, db_index=True)
    category = models.CharField(max_length=24, choices=CATEGORY_CHOICES, db_index=True)
    actor_key = models.CharField(max_length=64, blank=True, db_index=True)
    actor_label = models.CharField(max_length=80, blank=True)
    target_key = models.CharField(max_length=64, blank=True, db_index=True)
    summary = models.CharField(max_length=240)
    metadata_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["category", "created_at"], name="idx_act_cat_created"),
            models.Index(fields=["event_type", "created_at"], name="idx_act_type_created"),
            models.Index(fields=["actor_key", "created_at"], name="idx_act_actor_created"),
        ]

    def __str__(self) -> str:
        return f"[{self.event_type}] {self.actor_label or self.actor_key}"


class VisitSession(models.Model):
    """Privacy-first website session telemetry (no raw IP PII; aggregated device/browser/OS/traffic analytics)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visit_key = models.CharField(max_length=64, unique=True, db_index=True)
    visitor_hash = models.CharField(max_length=64, db_index=True)
    actor_key = models.CharField(max_length=64, blank=True, db_index=True)
    first_path = models.CharField(max_length=120, default="/")
    last_path = models.CharField(max_length=120, default="/")
    referrer_source = models.CharField(max_length=64, default="direct", db_index=True)
    device_type = models.CharField(max_length=16, default="desktop", db_index=True)
    browser = models.CharField(max_length=32, default="Other", db_index=True)
    os = models.CharField(max_length=32, default="Other", db_index=True)
    country_code = models.CharField(max_length=4, default="ZZ", db_index=True)
    page_views_count = models.PositiveIntegerField(default=1)
    duration_seconds = models.PositiveIntegerField(default=0)
    is_returning = models.BooleanField(default=False, db_index=True)
    is_bounced = models.BooleanField(default=True, db_index=True)
    started_at = models.DateTimeField(auto_now_add=True, db_index=True)
    last_seen_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-started_at"]
        indexes = [
            models.Index(fields=["started_at", "country_code"], name="idx_vis_start_country"),
            models.Index(fields=["started_at", "is_returning"], name="idx_vis_start_ret"),
        ]


class PageViewEvent(models.Model):
    """Per-page navigation hit linked to VisitSession for top pages and feature popularity."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visit_session = models.ForeignKey(VisitSession, on_delete=models.CASCADE, related_name="page_views")
    path = models.CharField(max_length=120, db_index=True)
    feature_tag = models.CharField(max_length=32, default="general", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["path", "created_at"], name="idx_pv_path_created"),
            models.Index(fields=["feature_tag", "created_at"], name="idx_pv_feat_created"),
        ]
