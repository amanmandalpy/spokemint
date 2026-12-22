from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models


class ChatSession(models.Model):
    MODE_CHOICES = [("text", "Text"), ("voice", "Voice"), ("video", "Video")]
    STATUS_CHOICES = [("active", "Active"), ("ended", "Ended")]
    END_REASON_CHOICES = [
        ("user_leave", "User Ended"),
        ("next_skip", "Skipped to Next"),
        ("disconnect", "Connection Lost"),
        ("moderation", "Moderation / Report"),
        ("error", "Technical Error"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mode = models.CharField(max_length=12, choices=MODE_CHOICES, db_index=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="active", db_index=True)
    rtc_provider = models.CharField(max_length=24, default="webrtc_p2p")
    rtc_room_id = models.CharField(max_length=80, blank=True)
    started_at = models.DateTimeField(auto_now_add=True, db_index=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    end_reason = models.CharField(max_length=24, choices=END_REASON_CHOICES, blank=True)
    duration_seconds = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-started_at"]
        indexes = [
            models.Index(fields=["status", "mode"], name="idx_sess_status_mode"),
        ]


class ChatParticipant(models.Model):
    ROLE_CHOICES = [("caller", "Caller"), ("callee", "Callee")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(ChatSession, on_delete=models.CASCADE, related_name="participants")
    actor_key = models.CharField(max_length=64, db_index=True)
    public_alias = models.CharField(max_length=48, default="Guest")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="chat_participations",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="chat_participations",
    )
    role = models.CharField(max_length=16, choices=ROLE_CHOICES)
    joined_at = models.DateTimeField(auto_now_add=True)
    left_at = models.DateTimeField(null=True, blank=True)
    skipped = models.BooleanField(default=False)

    class Meta:
        unique_together = [("session", "actor_key")]


class Message(models.Model):
    """
    Optional persisted message table. By default settings.PERSIST_MESSAGES is False,
    keeping all private conversations strictly ephemeral in memory/WebSocket transit.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(ChatSession, on_delete=models.CASCADE, related_name="messages")
    sender_key = models.CharField(max_length=64)
    body = models.TextField(max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        ordering = ["created_at"]


class CallQualityMetric(models.Model):
    QUALITY_CHOICES = [
        ("excellent", "Excellent Connection"),
        ("good", "Good Connection"),
        ("weak", "Weak Connection"),
        ("reconnecting", "Reconnecting"),
    ]
    TIER_CHOICES = [("auto", "Auto"), ("hd", "HD"), ("sd", "SD"), ("low", "Low Data")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        ChatSession,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="quality_metrics",
    )
    actor_key = models.CharField(max_length=64, db_index=True)
    rtt_ms = models.PositiveIntegerField(null=True, blank=True)
    packet_loss_pct = models.FloatField(default=0.0)
    jitter_ms = models.FloatField(default=0.0)
    bitrate_kbps = models.PositiveIntegerField(null=True, blank=True)
    audio_interruptions = models.PositiveSmallIntegerField(default=0)
    turn_relay_used = models.BooleanField(default=False)
    video_quality_tier = models.CharField(max_length=12, choices=TIER_CHOICES, default="auto")
    connection_status = models.CharField(max_length=16, choices=QUALITY_CHOICES, default="good")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["connection_status", "created_at"], name="idx_cqm_stat_created"),
        ]


class UserFeedback(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        ChatSession,
        on_delete=models.CASCADE,
        related_name="feedbacks",
    )
    actor_key = models.CharField(max_length=64, db_index=True)
    connection_quality = models.PositiveSmallIntegerField(default=5)
    match_relevance = models.PositiveSmallIntegerField(default=5)
    ease_of_use = models.PositiveSmallIntegerField(default=5)
    safety_experience = models.PositiveSmallIntegerField(default=5)
    comment = models.CharField(max_length=320, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        unique_together = [("session", "actor_key")]
