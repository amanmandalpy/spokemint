from django.urls import path
from apps.rtc.views import SessionRTCCredentialsView

urlpatterns = [
    path("session/<uuid:session_id>/credentials/", SessionRTCCredentialsView.as_view(), name="rtc-credentials"),
]
