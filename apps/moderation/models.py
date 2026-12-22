from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models


class BlockedUser(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    blocker_key = models.CharField(max_length=64, db_index=True)
    blocked_key = models.CharField(max_length=64, db_index=True)
    blocker_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="blocks_initiated",
    )
    blocked_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="blocks_received",
    )
    reason = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("blocker_key", "blocked_key")]
        ordering = ["-created_at"]


class UserReport(models.Model):
    CATEGORY_CHOICES = [
        ("nudity", "Nudity or explicit content"),
        ("harassment", "Harassment or bullying"),
        ("hate_speech", "Hate speech"),
        ("threats", "Threats or violence"),
        ("suspected_minor", "Suspected underage user (<18)"),
        ("spam", "Spam or automated bot"),
        ("scams", "Scams, fraud, or phishing"),
        ("inappropriate", "Inappropriate behaviour"),
        ("other", "Other"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        "chat.ChatSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reports",
    )
    reporter_key = models.CharField(max_length=64, db_index=True)
    reported_key = models.CharField(max_length=64, db_index=True)
    category = models.CharField(max_length=32, choices=CATEGORY_CHOICES, db_index=True)
    explanation = models.TextField(blank=True, max_length=1000)
    metadata_json = models.JSONField(default=dict, blank=True)
    risk_score = models.PositiveSmallIntegerField(default=0)
    status = models.CharField(max_length=24, default="pending", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["reported_key", "created_at"], name="idx_rep_key_created"),
        ]


class ModerationCase(models.Model):
    PRIORITY_CHOICES = [
        ("low", "Low"),
        ("medium", "Medium"),
        ("high", "High"),
        ("critical", "Critical (Immediate Escalation)"),
    ]
    STATUS_CHOICES = [
        ("open", "Open"),
        ("in_review", "In Review"),
        ("action_taken", "Action Taken"),
        ("dismissed", "Dismissed"),
        ("appealed", "Appealed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    report = models.OneToOneField(
        UserReport,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="moderation_case",
    )
    target_key = models.CharField(max_length=64, db_index=True)
    target_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="moderation_cases",
    )
    target_anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="moderation_cases",
    )
    priority = models.CharField(max_length=16, choices=PRIORITY_CHOICES, default="medium", db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="open", db_index=True)
    assigned_moderator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_cases",
    )
    ai_signals_json = models.JSONField(default=dict, blank=True)
    requires_human_review = models.BooleanField(default=True)
    reviewer_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "priority", "created_at"], name="idx_case_status_prio"),
        ]


class UserBan(models.Model):
    BAN_TYPE_CHOICES = [
        ("temporary", "Temporary Ban"),
        ("permanent", "Permanent Ban"),
    ]
    APPEAL_STATUS_CHOICES = [
        ("none", "No Appeal"),
        ("pending", "Pending Review"),
        ("approved", "Approved / Lifted"),
        ("rejected", "Rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    target_key = models.CharField(max_length=64, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="bans",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="bans",
    )
    ip_hash = models.CharField(max_length=64, blank=True, db_index=True)
    ban_type = models.CharField(max_length=16, choices=BAN_TYPE_CHOICES, default="temporary")
    reason = models.TextField()
    case = models.ForeignKey(
        ModerationCase,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="bans",
    )
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="issued_bans",
    )
    starts_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    appeal_status = models.CharField(
        max_length=16, choices=APPEAL_STATUS_CHOICES, default="none", db_index=True
    )
    appeal_text = models.TextField(blank=True)
    appeal_reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_appeals",
    )
    appeal_reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-starts_at"]
        indexes = [
            models.Index(fields=["target_key", "is_active", "expires_at"], name="idx_ban_target_active"),
            models.Index(fields=["ip_hash", "is_active"], name="idx_ban_ip_active"),
        ]


class AdminRole(models.Model):
    ROLE_CHOICES = [
        ("super_admin", "Super Admin"),
        ("moderator", "Moderator"),
        ("support_agent", "Support Agent"),
        ("finance_admin", "Finance Admin"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="admin_role",
    )
    role = models.CharField(max_length=24, choices=ROLE_CHOICES, db_index=True)
    is_active = models.BooleanField(default=True)
    mfa_enabled = models.BooleanField(default=False)
    mfa_secret = models.CharField(max_length=64, blank=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="role_assignments_made",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.user.email} ({self.role})"


class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_logs",
    )
    actor_role = models.CharField(max_length=32, default="system")
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=48)
    target_id = models.CharField(max_length=64, blank=True)
    ip_hash = models.CharField(max_length=64, blank=True)
    metadata_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
