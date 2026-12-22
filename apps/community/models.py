from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models


class FriendRequest(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("accepted", "Accepted"),
        ("declined", "Declined"),
        ("cancelled", "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    from_key = models.CharField(max_length=64, db_index=True)
    to_key = models.CharField(max_length=64, db_index=True)
    from_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="sent_friend_requests",
    )
    to_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="received_friend_requests",
    )
    from_alias = models.CharField(max_length=48, default="Member")
    to_alias = models.CharField(max_length=48, default="Member")
    session = models.ForeignKey(
        "chat.ChatSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="friend_requests",
    )
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["to_key", "status"], name="idx_freq_to_stat"),
        ]


class Friendship(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    pair_key = models.CharField(max_length=140, unique=True, db_index=True)
    user_a_key = models.CharField(max_length=64, db_index=True)
    user_b_key = models.CharField(max_length=64, db_index=True)
    alias_a = models.CharField(max_length=48, default="Member")
    alias_b = models.CharField(max_length=48, default="Member")
    created_from_session = models.ForeignKey(
        "chat.ChatSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="friendships",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @staticmethod
    def canonical_pair(key1: str, key2: str) -> tuple[str, str, str]:
        a, b = sorted([key1, key2])
        return f"{a}|{b}", a, b


class UserAchievement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor_key = models.CharField(max_length=64, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="achievements",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="achievements",
    )
    badge_code = models.CharField(max_length=40, db_index=True)
    title = models.CharField(max_length=80)
    description = models.CharField(max_length=200)
    progress = models.PositiveIntegerField(default=0)
    target = models.PositiveIntegerField(default=1)
    unlocked_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("actor_key", "badge_code")]
        ordering = ["-unlocked_at", "badge_code"]


class ReferralProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referral_profile",
    )
    code = models.CharField(max_length=24, unique=True, db_index=True)
    matching_credits = models.PositiveIntegerField(default=0)
    total_invites = models.PositiveIntegerField(default=0)
    qualified_invites = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class Referral(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending Verification"),
        ("qualified", "Qualified"),
        ("flagged_fraud", "Flagged Fraud/Duplicate"),
        ("rewarded", "Rewarded"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    referrer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referrals_sent",
    )
    referred_user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referred_by_record",
    )
    code_used = models.CharField(max_length=24, db_index=True)
    referred_ip_hash = models.CharField(max_length=64, blank=True, db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending", db_index=True)
    fraud_reason = models.CharField(max_length=160, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    qualified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class ReferralReward(models.Model):
    REWARD_TYPES = [
        ("matching_credits", "Priority Matching Credits"),
        ("premium_trial_days", "Premium Trial Access Days"),
        ("badge", "Ambassador Achievement Badge"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    referral = models.ForeignKey(Referral, on_delete=models.CASCADE, related_name="rewards")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="referral_rewards")
    reward_type = models.CharField(max_length=32, choices=REWARD_TYPES)
    amount = models.PositiveIntegerField(default=1)
    description = models.CharField(max_length=160)
    revoked = models.BooleanField(default=False)
    granted_at = models.DateTimeField(auto_now_add=True)


class CommunityRoom(models.Model):
    CATEGORY_CHOICES = [
        ("english_learning", "English Learning"),
        ("hindi_conversations", "Hindi Conversations"),
        ("technology", "Technology Discussions"),
        ("gaming", "Gaming"),
        ("travel", "Travel"),
        ("music", "Music"),
        ("movies", "Movies"),
        ("education", "Education"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=64, unique=True)
    name = models.CharField(max_length=80)
    category = models.CharField(max_length=32, choices=CATEGORY_CHOICES, db_index=True)
    description = models.CharField(max_length=240)
    language_code = models.CharField(max_length=8, default="en")
    max_capacity = models.PositiveSmallIntegerField(default=25)
    moderation_level = models.CharField(max_length=16, default="standard")
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]


class RoomMembership(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    room = models.ForeignKey(CommunityRoom, on_delete=models.CASCADE, related_name="memberships")
    actor_key = models.CharField(max_length=64, db_index=True)
    public_alias = models.CharField(max_length=48, default="Guest")
    is_banned = models.BooleanField(default=False)
    muted_until = models.DateTimeField(null=True, blank=True)
    joined_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("room", "actor_key")]
