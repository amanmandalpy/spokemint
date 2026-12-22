from django.urls import path
from apps.chat.views import (
    ActiveSessionView,
    CallQualityMetricView,
    IcebreakersView,
    SessionFeedbackView,
    TranslateMessageView,
)

urlpatterns = [
    path("active/", ActiveSessionView.as_view(), name="chat-active"),
    path("translate/", TranslateMessageView.as_view(), name="chat-translate"),
    path("icebreakers/", IcebreakersView.as_view(), name="chat-icebreakers"),
    path("quality-metrics/", CallQualityMetricView.as_view(), name="chat-quality-metrics"),
    path("feedback/", SessionFeedbackView.as_view(), name="chat-feedback"),
]
