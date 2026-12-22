from django.urls import path
from apps.notifications.views import NotificationListView, NotificationReadView, RegisterFCMTokenView

urlpatterns = [
    path("", NotificationListView.as_view(), name="notifications-list"),
    path("read/", NotificationReadView.as_view(), name="notifications-read"),
    path("fcm-register/", RegisterFCMTokenView.as_view(), name="notifications-fcm-register"),
]
