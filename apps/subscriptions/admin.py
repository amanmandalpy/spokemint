from django.contrib import admin
from apps.subscriptions.models import PremiumEntitlement, Subscription


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = ("plan_code", "status", "provider", "starts_at", "expires_at")
    list_filter = ("plan_code", "status")


@admin.register(PremiumEntitlement)
class PremiumEntitlementAdmin(admin.ModelAdmin):
    list_display = ("subscription", "can_filter_gender", "can_filter_country", "valid_until")
