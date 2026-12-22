from django.contrib import admin
from apps.moderation.models import (
    AdminRole,
    AuditLog,
    BlockedUser,
    ModerationCase,
    UserBan,
    UserReport,
)


@admin.register(AdminRole)
class AdminRoleAdmin(admin.ModelAdmin):
    list_display = ("user", "role", "is_active", "created_at")
    list_filter = ("role", "is_active")


@admin.register(UserReport)
class UserReportAdmin(admin.ModelAdmin):
    list_display = ("category", "risk_score", "status", "created_at")
    list_filter = ("category", "status")


@admin.register(ModerationCase)
class ModerationCaseAdmin(admin.ModelAdmin):
    list_display = ("id", "priority", "status", "requires_human_review", "assigned_moderator", "created_at")
    list_filter = ("priority", "status")


@admin.register(UserBan)
class UserBanAdmin(admin.ModelAdmin):
    list_display = ("target_key", "ban_type", "is_active", "appeal_status", "starts_at", "expires_at")
    list_filter = ("ban_type", "is_active", "appeal_status")


@admin.register(BlockedUser)
class BlockedUserAdmin(admin.ModelAdmin):
    list_display = ("blocker_key", "blocked_key", "reason", "created_at")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("action", "actor_role", "target_type", "target_id", "created_at")
    list_filter = ("actor_role", "action")
