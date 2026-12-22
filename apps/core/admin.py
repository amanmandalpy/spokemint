from django.contrib import admin
from apps.core.models import ContactSubmission, Country, FAQItem, Language, PlatformSetting, SiteContent


@admin.register(Country)
class CountryAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "region", "is_active")
    list_filter = ("region", "is_active")
    search_fields = ("code", "name")


@admin.register(Language)
class LanguageAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "native_name", "is_rtl", "is_active")
    list_filter = ("is_rtl", "is_active")


@admin.register(PlatformSetting)
class PlatformSettingAdmin(admin.ModelAdmin):
    list_display = ("key", "updated_at", "updated_by")
    search_fields = ("key",)


@admin.register(FAQItem)
class FAQItemAdmin(admin.ModelAdmin):
    list_display = ("question", "language_code", "sort_order", "is_published")
    list_filter = ("language_code", "is_published")
    search_fields = ("question", "answer")


@admin.register(SiteContent)
class SiteContentAdmin(admin.ModelAdmin):
    list_display = ("slug", "language_code", "title", "is_published", "updated_at")
    list_filter = ("language_code", "is_published")


@admin.register(ContactSubmission)
class ContactSubmissionAdmin(admin.ModelAdmin):
    list_display = ("subject", "category", "email", "status", "created_at")
    list_filter = ("category", "status")
