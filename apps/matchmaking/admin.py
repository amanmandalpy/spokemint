from django.contrib import admin
from apps.matchmaking.models import MatchQueue


@admin.register(MatchQueue)
class MatchQueueAdmin(admin.ModelAdmin):
    list_display = ("actor_key", "mode", "is_premium", "status", "enqueued_at", "expires_at")
    list_filter = ("mode", "status", "is_premium")
