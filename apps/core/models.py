from __future__ import annotations

import uuid
from django.conf import settings
from django.db import models


class Country(models.Model):
    REGION_CHOICES = [
        ("asia", "Asia"),
        ("europe", "Europe"),
        ("north_america", "North America"),
        ("south_america", "South America"),
        ("middle_east", "Middle East"),
        ("africa", "Africa"),
        ("oceania", "Oceania"),
    ]

    code = models.CharField(max_length=2, primary_key=True)
    name = models.CharField(max_length=100)
    region = models.CharField(max_length=32, choices=REGION_CHOICES, db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "Countries"

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class Language(models.Model):
    code = models.CharField(max_length=8, primary_key=True)
    name = models.CharField(max_length=64)
    native_name = models.CharField(max_length=64)
    is_rtl = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class PlatformSetting(models.Model):
    key = models.CharField(max_length=100, primary_key=True)
    value_json = models.JSONField(default=dict)
    description = models.TextField(blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="updated_settings",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["key"]

    def __str__(self) -> str:
        return self.key


class FAQItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    language_code = models.CharField(max_length=8, default="en", db_index=True)
    question = models.CharField(max_length=255)
    answer = models.TextField()
    sort_order = models.PositiveIntegerField(default=0)
    is_published = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["sort_order", "created_at"]

    def __str__(self) -> str:
        return f"[{self.language_code}] {self.question[:60]}"


class SiteContent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=100, db_index=True)
    language_code = models.CharField(max_length=8, default="en", db_index=True)
    title = models.CharField(max_length=180)
    body_markdown = models.TextField()
    seo_description = models.CharField(max_length=300, blank=True)
    is_published = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("slug", "language_code")]
        ordering = ["slug", "language_code"]

    def __str__(self) -> str:
        return f"{self.slug} ({self.language_code})"


class ContactSubmission(models.Model):
    CATEGORY_CHOICES = [
        ("general", "General Question"),
        ("safety", "Safety / Abuse Escalation"),
        ("billing", "Subscription / Billing"),
        ("privacy", "Privacy / DPDP Request"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField()
    category = models.CharField(max_length=24, choices=CATEGORY_CHOICES, default="general")
    subject = models.CharField(max_length=150)
    message = models.TextField(max_length=2000)
    ip_hash = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=20, default="open", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"[{self.category}] {self.subject}"


CURATED_INTERESTS = [
    ("music", "Music"),
    ("gaming", "Gaming"),
    ("technology", "Technology"),
    ("education", "Education"),
    ("travel", "Travel"),
    ("movies", "Movies"),
    ("sports", "Sports"),
    ("business", "Business"),
    ("fitness", "Fitness"),
    ("food", "Food"),
    ("culture", "Culture"),
    ("language_learning", "Language Learning"),
    ("photography", "Photography"),
    ("entertainment", "Entertainment"),
    ("science", "Science"),
]


class SupportTicket(models.Model):
    STATUS_CHOICES = [
        ("open", "Open"),
        ("in_progress", "In Progress"),
        ("resolved", "Resolved"),
        ("closed", "Closed"),
    ]
    CATEGORY_CHOICES = [
        ("general", "General Help"),
        ("safety", "Safety & Moderation"),
        ("billing", "Billing & Refunds"),
        ("privacy", "Privacy & DPDP"),
        ("technical", "Call / Connection Issue"),
        ("appeal", "Ban / Restriction Appeal"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ticket_code = models.CharField(max_length=24, unique=True, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="support_tickets",
    )
    anonymous_session = models.ForeignKey(
        "accounts.AnonymousSession",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="support_tickets",
    )
    email = models.EmailField()
    category = models.CharField(max_length=24, choices=CATEGORY_CHOICES, default="general")
    subject = models.CharField(max_length=160)
    message = models.TextField(max_length=2500)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="open", db_index=True)
    admin_response = models.TextField(max_length=2500, blank=True)
    responded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="handled_tickets",
    )
    responded_at = models.DateTimeField(null=True, blank=True)
    ip_hash = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="idx_ticket_stat_created"),
        ]

    def __str__(self) -> str:
        return f"{self.ticket_code} ({self.status})"
