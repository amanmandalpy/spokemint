from django.contrib import admin
from apps.accounts.models import (
    AnonymousSession,
    User,
    UserConsent,
    UserPreferences,
    UserProfile,
)


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ("email", "display_handle", "is_verified", "is_staff", "is_active", "created_at")
    list_filter = ("is_verified", "is_staff", "is_active")
    search_fields = ("email", "display_handle")


@admin.register(AnonymousSession)
class AnonymousSessionAdmin(admin.ModelAdmin):
    list_display = ("public_id", "country_code", "language_code", "is_active", "expires_at")
    list_filter = ("is_active", "country_code")
    search_fields = ("public_id",)


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = ("display_name", "declared_gender", "country_code", "language_code")


@admin.register(UserPreferences)
class UserPreferencesAdmin(admin.ModelAdmin):
    list_display = ("preferred_mode", "preferred_gender", "preferred_country_code", "preferred_language_code")


@admin.register(UserConsent)
class UserConsentAdmin(admin.ModelAdmin):
    list_display = ("eligibility_token_id", "birth_year", "age_attested", "terms_version", "consented_at")
