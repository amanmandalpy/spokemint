from __future__ import annotations

import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("Email address is required.")
        email = self.normalize_email(email)
        user = self.model(email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_verified", True)
        if not password:
            raise ValueError("Superusers must have a password.")
        return self.create_user(email=email, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, db_index=True)
    display_handle = models.CharField(max_length=40, blank=True)
    is_verified = models.BooleanField(default=False)
    email_verification_token_hash = models.CharField(max_length=64, blank=True)
    password_reset_token_hash = models.CharField(max_length=64, blank=True)
    password_reset_expires_at = models.DateTimeField(null=True, blank=True)
    google_sub = models.CharField(max_length=128, null=True, blank=True, unique=True)
    is_staff = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True, db_index=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    objects = UserManager()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.email


class AnonymousSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    public_id = models.CharField(max_length=48, unique=True, db_index=True)
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    ip_hash = models.CharField(max_length=64, db_index=True)
    device_hash = models.CharField(max_length=64, blank=True)
    country_code = models.CharField(max_length=2, default="US")
    language_code = models.CharField(max_length=8, default="en")
    is_active = models.BooleanField(default=True, db_index=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @classmethod
    def default_expiry(cls):
        return timezone.now() + timedelta(hours=settings.ANONYMOUS_SESSION_TTL_HOURS)

    def is_valid(self) -> bool:
        return (
            self.is_active
            and self.revoked_at is None
            and self.expires_at > timezone.now()
        )

    def __str__(self) -> str:
        return self.public_id


class UserProfile(models.Model):
    DECLARED_GENDER_CHOICES = [
        ("unspecified", "Prefer not to say"),
        ("female", "Female (Self-declared)"),
        ("male", "Male (Self-declared)"),
        ("non_binary", "Non-binary (Self-declared)"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    anonymous_session = models.OneToOneField(
        AnonymousSession,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    display_name = models.CharField(max_length=48, default="Guest")
    bio = models.CharField(max_length=240, blank=True, default="")
    avatar_key = models.CharField(max_length=24, default="mint")
    declared_gender = models.CharField(
        max_length=16, choices=DECLARED_GENDER_CHOICES, default="unspecified"
    )
    country_code = models.CharField(max_length=2, default="US")
    language_code = models.CharField(max_length=8, default="en")
    preferred_languages = models.JSONField(default=list, blank=True)
    interests = models.JSONField(default=list, blank=True)
    avatar_color = models.CharField(max_length=16, default="#38BDF8")
    country_visibility = models.CharField(
        max_length=16,
        choices=[("public", "Show Country"), ("region_only", "Region Only"), ("hidden", "Hidden")],
        default="public",
    )
    profile_visibility = models.CharField(
        max_length=20,
        choices=[("everyone", "Standard Matches"), ("friends_only", "Friends Only"), ("minimal", "Minimal Alias")],
        default="everyone",
    )
    show_premium_badge = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(user__isnull=False, anonymous_session__isnull=True)
                    | models.Q(user__isnull=True, anonymous_session__isnull=False)
                ),
                name="profile_exactly_one_actor",
            )
        ]

    def __str__(self) -> str:
        return self.display_name


class UserPreferences(models.Model):
    MODE_CHOICES = [("text", "Text"), ("voice", "Voice"), ("video", "Video")]
    GENDER_FILTER_CHOICES = [("anyone", "Anyone"), ("female", "Female"), ("male", "Male")]
    DISCOVERY_CHOICES = [
        ("random", "Random Discovery"),
        ("shared_interests", "Shared Interests"),
        ("language_exchange", "Language Exchange"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="preferences",
    )
    anonymous_session = models.OneToOneField(
        AnonymousSession,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="preferences",
    )
    preferred_mode = models.CharField(max_length=10, choices=MODE_CHOICES, default="video")
    discovery_mode = models.CharField(max_length=24, choices=DISCOVERY_CHOICES, default="random")
    preferred_gender = models.CharField(
        max_length=10, choices=GENDER_FILTER_CHOICES, default="anyone"
    )
    preferred_country_code = models.CharField(max_length=8, default="any")
    preferred_region = models.CharField(max_length=32, default="any")
    preferred_language_code = models.CharField(max_length=8, default="any")
    safe_video_blur = models.BooleanField(default=True)
    auto_translate = models.BooleanField(default=False)
    sound_effects = models.BooleanField(default=True)
    allow_friend_requests = models.BooleanField(default=True)
    allow_reconnection = models.BooleanField(default=True)
    language_visibility = models.BooleanField(default=True)
    speech_captions_consent = models.BooleanField(default=False)
    image_safety_consent = models.BooleanField(default=False)
    notification_prefs_json = models.JSONField(default=dict, blank=True)
    theme_preference = models.CharField(max_length=24, default="dark")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(user__isnull=False, anonymous_session__isnull=True)
                    | models.Q(user__isnull=True, anonymous_session__isnull=False)
                ),
                name="prefs_exactly_one_actor",
            )
        ]


class UserConsent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="consents",
    )
    anonymous_session = models.ForeignKey(
        AnonymousSession,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="consents",
    )
    birth_year = models.PositiveSmallIntegerField()
    age_attested = models.BooleanField(default=False)
    eligibility_token_id = models.UUIDField(default=uuid.uuid4, editable=False)
    terms_version = models.CharField(max_length=32)
    privacy_version = models.CharField(max_length=32)
    dpdp_consent = models.BooleanField(default=False)
    ip_hash = models.CharField(max_length=64, blank=True)
    consented_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ["-consented_at"]

    def is_valid_adult(self) -> bool:
        now = timezone.now()
        return (
            self.age_attested
            and self.dpdp_consent
            and (now.year - self.birth_year) >= 18
            and self.expires_at > now
        )


class UserVerification(models.Model):
    """
    Privacy-friendly contact verification record.
    Stores only keyed HMAC hashes & last-4 digits — never plaintext phone numbers or ID documents.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="verification",
    )
    phone_hash = models.CharField(max_length=64, blank=True, db_index=True)
    phone_last4 = models.CharField(max_length=4, blank=True)
    phone_verified = models.BooleanField(default=False)
    phone_verified_at = models.DateTimeField(null=True, blank=True)
    trust_flag_score = models.PositiveSmallIntegerField(default=0)
    suspicious_flagged = models.BooleanField(default=False, db_index=True)
    suspicious_reason = models.CharField(max_length=180, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def get_trust_summary(self) -> dict:
        email_ok = bool(self.user.is_verified)
        phone_ok = bool(self.phone_verified)
        if email_ok and phone_ok:
            tier = "dual_verified"
            label = "Email & Phone Verified"
        elif email_ok or phone_ok:
            tier = "contact_verified"
            label = "Email Verified" if email_ok else "Phone Verified"
        else:
            tier = "standard"
            label = "Unverified Contact"
        return {
            "tier": tier,
            "badge_label": label,
            "email_verified": email_ok,
            "phone_verified": phone_ok,
            "phone_last4": self.phone_last4 or "",
            "suspicious_flagged": self.suspicious_flagged,
            "trust_disclaimer": "Indicates verified reachable contact channel(s) only — NOT government identity verification.",
        }


class SecurityEvent(models.Model):
    SEVERITY_CHOICES = [("info", "Info"), ("warning", "Warning"), ("critical", "Critical")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="security_events",
    )
    anonymous_session = models.ForeignKey(
        AnonymousSession,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="security_events",
    )
    event_type = models.CharField(max_length=48, db_index=True)
    severity = models.CharField(max_length=16, choices=SEVERITY_CHOICES, default="info")
    ip_hash = models.CharField(max_length=64, blank=True)
    summary = models.CharField(max_length=220)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "created_at"], name="idx_sec_user_created"),
        ]
