from django.contrib import admin
from apps.payments.models import Payment


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("order_id", "payment_id", "amount_paise", "currency", "status", "signature_verified", "webhook_verified", "created_at")
    list_filter = ("status", "signature_verified", "webhook_verified")
    search_fields = ("order_id", "payment_id")
