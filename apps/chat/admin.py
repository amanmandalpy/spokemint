from django.contrib import admin
from apps.chat.models import ChatParticipant, ChatSession, Message


@admin.register(ChatSession)
class ChatSessionAdmin(admin.ModelAdmin):
    list_display = ("id", "mode", "status", "rtc_provider", "started_at", "duration_seconds", "end_reason")
    list_filter = ("mode", "status", "rtc_provider")


@admin.register(ChatParticipant)
class ChatParticipantAdmin(admin.ModelAdmin):
    list_display = ("session", "public_alias", "role", "joined_at", "skipped")


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ("session", "sender_key", "created_at", "expires_at")
