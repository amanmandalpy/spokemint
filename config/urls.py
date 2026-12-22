from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/core/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/matchmaking/", include("apps.matchmaking.urls")),
    path("api/v1/chat/", include("apps.chat.urls")),
    path("api/v1/rtc/", include("apps.rtc.urls")),
    path("api/v1/moderation/", include("apps.moderation.urls")),
    path("api/v1/subscriptions/", include("apps.subscriptions.urls")),
    path("api/v1/payments/", include("apps.payments.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/admin-ops/", include("apps.analytics.urls")),
    path("api/v1/community/", include("apps.community.urls")),
]
