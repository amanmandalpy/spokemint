import requests
from django.conf import settings
from apps.notifications.models import DevicePushToken, Notification


def send_push_and_store(*, user, title: str, body: str, category: str = "system", data: dict | None = None) -> None:
    if user is not None:
        Notification.objects.create(
            user=user,
            title=title,
            body=body,
            category=category,
            data_json=data or {},
        )
    if not settings.FCM_SERVER_KEY or user is None:
        return

    tokens = list(DevicePushToken.objects.filter(user=user, is_active=True).values_list("fcm_token", flat=True))
    if not tokens:
        return
    try:
        requests.post(
            "https://fcm.googleapis.com/fcm/send",
            headers={
                "Authorization": f"key={settings.FCM_SERVER_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "registration_ids": tokens,
                "notification": {"title": title, "body": body},
                "data": data or {},
            },
            timeout=5,
        )
    except Exception:
        pass


def notify_user_with_preferences(
    *, user, pref_key: str, title: str, body: str, category: str = "system", data: dict | None = None
) -> None:
    """Create a notification only if user preferences permit that category (security alerts always send)."""
    if user is None:
        return
    prefs_obj = getattr(user, "preferences", None)
    pref_map = (prefs_obj.notification_prefs_json or {}) if prefs_obj else {}
    if pref_key != "security_alerts" and pref_map.get(pref_key) is False:
        return
    send_push_and_store(user=user, title=title, body=body, category=category, data=data)
