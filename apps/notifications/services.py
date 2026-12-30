import json
import logging
from pathlib import Path

import requests
from django.conf import settings
from apps.notifications.models import DevicePushToken, Notification

logger = logging.getLogger("spokemint.notifications")


def _send_fcm_v1(tokens: list[str], title: str, body: str, data: dict) -> None:
    """Deliver push notifications via Firebase Cloud Messaging HTTP v1 (OAuth2 service account)."""
    creds_path = getattr(settings, "FIREBASE_CREDENTIALS_PATH", "")
    if not creds_path or not Path(creds_path).is_file():
        return
    try:
        from google.auth.transport.requests import Request as GoogleAuthRequest
        from google.oauth2 import service_account

        info = json.loads(Path(creds_path).read_text(encoding="utf-8"))
        project_id = info.get("project_id")
        if not project_id:
            return
        credentials = service_account.Credentials.from_service_account_info(
            info, scopes=["https://www.googleapis.com/auth/firebase.messaging"]
        )
        credentials.refresh(GoogleAuthRequest())
        endpoint = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"
        headers = {
            "Authorization": f"Bearer {credentials.token}",
            "Content-Type": "application/json",
        }
        str_data = {str(k): str(v) for k, v in (data or {}).items()}
        for tok in tokens:
            requests.post(
                endpoint,
                headers=headers,
                json={
                    "message": {
                        "token": tok,
                        "notification": {"title": title, "body": body},
                        "data": str_data,
                    }
                },
                timeout=5,
            )
    except Exception as exc:
        logger.warning("FCM HTTP v1 delivery skipped/failed: %s", exc)


def send_push_and_store(*, user, title: str, body: str, category: str = "system", data: dict | None = None) -> None:
    if user is not None:
        Notification.objects.create(
            user=user,
            title=title,
            body=body,
            category=category,
            data_json=data or {},
        )
    if user is None:
        return

    tokens = list(DevicePushToken.objects.filter(user=user, is_active=True).values_list("fcm_token", flat=True))
    if not tokens:
        return
    _send_fcm_v1(tokens, title, body, data or {})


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
