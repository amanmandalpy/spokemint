from __future__ import annotations

import json
import sys
import types
from unittest.mock import patch

import pytest
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.db import connection
from rest_framework.test import APIClient

from apps.accounts.models import SecurityEvent, User
from apps.analytics.views import _csv_safe
from apps.chat.models import ChatParticipant, ChatSession
from apps.core.security import extract_ip_from_headers, get_client_ip
from apps.moderation.models import AdminRole, ModerationCase


@pytest.mark.django_db
def test_ip_spoofing_blocked_when_remote_addr_untrusted(rf):
    req = rf.get(
        "/api/v1/core/bootstrap/",
        REMOTE_ADDR="198.51.100.22",
        HTTP_CF_CONNECTING_IP="203.0.113.99",
        HTTP_X_FORWARDED_FOR="192.0.2.55",
    )
    assert get_client_ip(req) == "198.51.100.22"

    # Trusted proxy (127.0.0.1 reverse proxy / gateway) IS allowed to pass client IP
    trusted_req = rf.get(
        "/api/v1/core/bootstrap/",
        REMOTE_ADDR="127.0.0.1",
        HTTP_X_FORWARDED_FOR="203.0.113.77, 127.0.0.1",
    )
    assert get_client_ip(trusted_req) == "203.0.113.77"
    assert extract_ip_from_headers("127.0.0.1", cf_ip="not-an-ip", xff="203.0.113.45") == "203.0.113.45"


@pytest.mark.django_db
def test_phone_otp_verify_brute_force_lockout(make_user, api_client):
    user = make_user(email="otpuser@example.com")
    api_client.force_authenticate(user=user)

    with override_settings(DEBUG=True):
        req_resp = api_client.post(
            "/api/v1/auth/phone/request-otp/",
            {"phone_number": "+919876543210"},
            format="json",
        )
    assert req_resp.status_code == 200
    real_otp = req_resp.data["debug_otp"]

    for idx in range(5):
        bad = api_client.post("/api/v1/auth/phone/verify-otp/", {"otp": "000000"}, format="json")
        expected_code = 429 if idx == 4 else 400
        assert bad.status_code == expected_code

    # Even submitting the real OTP after lockout must fail because the token was purged
    after_lock = api_client.post("/api/v1/auth/phone/verify-otp/", {"otp": real_otp}, format="json")
    assert after_lock.status_code == 400


@pytest.mark.django_db
def test_verify_email_and_password_reset_rate_limited(api_client):
    for _ in range(20):
        resp = api_client.post("/api/v1/auth/verify-email/", {"token": "vrf_invalid"}, format="json")
        assert resp.status_code == 400
    throttled = api_client.post("/api/v1/auth/verify-email/", {"token": "vrf_invalid"}, format="json")
    assert throttled.status_code == 429

    for _ in range(15):
        resp = api_client.post(
            "/api/v1/auth/password-reset/confirm/",
            {"token": "rst_invalid", "new_password": "StrongPassword!999"},
            format="json",
        )
        assert resp.status_code == 400
    throttled_reset = api_client.post(
        "/api/v1/auth/password-reset/confirm/",
        {"token": "rst_invalid", "new_password": "StrongPassword!999"},
        format="json",
    )
    assert throttled_reset.status_code == 429


@pytest.mark.django_db
def test_google_sign_in_no_nameerror_and_logs_correct_summary(seeded_db, api_client):
    fake_google_id_token = types.SimpleNamespace(
        verify_oauth2_token=lambda tok, req, cid: {
            "sub": "google-sub-12345",
            "email": "googleuser@example.com",
            "email_verified": True,
            "name": "Google User",
        }
    )
    fake_google_requests = types.SimpleNamespace(Request=lambda: object())
    fake_google_mod = types.ModuleType("google")
    fake_oauth2_mod = types.ModuleType("google.oauth2")
    fake_auth_mod = types.ModuleType("google.auth")
    fake_transport_mod = types.ModuleType("google.auth.transport")
    fake_oauth2_mod.id_token = fake_google_id_token
    fake_transport_mod.requests = fake_google_requests
    fake_google_mod.oauth2 = fake_oauth2_mod
    fake_google_mod.auth = fake_auth_mod

    with override_settings(GOOGLE_OAUTH_CLIENT_ID="test-client-id.apps.googleusercontent.com"):
        with patch.dict(
            sys.modules,
            {
                "google": fake_google_mod,
                "google.oauth2": fake_oauth2_mod,
                "google.oauth2.id_token": fake_google_id_token,
                "google.auth": fake_auth_mod,
                "google.auth.transport": fake_transport_mod,
                "google.auth.transport.requests": fake_google_requests,
            },
        ):
            resp = api_client.post(
                "/api/v1/auth/google/",
                {"id_token": "mock.jwt.token"},
                format="json",
            )
    assert resp.status_code == 200
    assert resp.data["actor"]["email"] == "googleuser@example.com"
    ev = SecurityEvent.objects.filter(user__email="googleuser@example.com", event_type="login").first()
    assert ev is not None
    assert ev.summary == "Signed in with Google."


@pytest.mark.django_db
def test_admin_moderation_invalid_duration_and_setting_allowlist(make_user, api_client):
    admin = make_user(email="ops@spokemint.chat", is_staff=True)
    AdminRole.objects.create(user=admin, role="super_admin", is_active=True)
    case = ModerationCase.objects.create(target_key="a:fake", priority="high", status="open")
    api_client.force_authenticate(user=admin)

    bad_dur = api_client.post(
        f"/api/v1/admin-ops/moderation/cases/{case.id}/resolve/",
        {"action": "temp_ban", "duration_hours": "not-an-int"},
        format="json",
    )
    assert bad_dur.status_code == 400

    bad_setting = api_client.patch(
        "/api/v1/admin-ops/settings/",
        {"key": "arbitrary_unlisted_key", "value_json": {"hack": True}},
        format="json",
    )
    assert bad_setting.status_code == 400

    ok_setting = api_client.patch(
        "/api/v1/admin-ops/settings/",
        {"key": "system_notice", "value_json": {"text": "Scheduled maintenance check"}},
        format="json",
    )
    assert ok_setting.status_code == 200
    assert _csv_safe("=CMD|'/C calc'!A0") == "'=CMD|'/C calc'!A0"
    assert _csv_safe("+1234") == "'+1234"
    assert _csv_safe("safe_metric") == "safe_metric"


@pytest.mark.django_db
def test_recent_peers_dashboard_avoids_n_plus_one_queries(make_user, api_client):
    me = make_user(email="me_sync@example.com")
    peers = [make_user(email=f"peer_{i}@example.com") for i in range(8)]
    for peer in peers:
        s = ChatSession.objects.create(mode="text", status="ended")
        ChatParticipant.objects.create(session=s, actor_key=f"u:{me.id}", user=me, role="caller", public_alias="Me")
        ChatParticipant.objects.create(
            session=s, actor_key=f"u:{peer.id}", user=peer, role="callee", public_alias=peer.display_handle
        )

    api_client.force_authenticate(user=me)
    with CaptureQueriesContext(connection) as ctx:
        resp = api_client.get("/api/v1/community/friends/")
    assert resp.status_code == 200
    assert len(resp.data["recent_connections"]) == 8
    # Bounded query count regardless of number of recent peers (eliminates per-session N+1 loop)
    assert len(ctx) <= 10


@pytest.mark.django_db
def test_web_and_android_client_state_synchronization(seeded_db):
    web_client = APIClient()
    android_client = APIClient()

    reg = web_client.post(
        "/api/v1/auth/register/",
        {
            "email": "crosssync@example.com",
            "password": "VeryStrongPassword!2026",
            "display_handle": "WebOrigin",
            "country_code": "IN",
            "language_code": "hi",
        },
        format="json",
    )
    assert reg.status_code == 201
    web_access = reg.data["tokens"]["access"]
    web_client.credentials(HTTP_AUTHORIZATION=f"Bearer {web_access}")

    patch_resp = web_client.patch(
        "/api/v1/auth/me/",
        {"display_name": "SyncedHandle", "interests": ["music", "technology"], "bio": "Updated from Web"},
        format="json",
    )
    assert patch_resp.status_code == 200
    pref_resp = web_client.patch(
        "/api/v1/auth/preferences/",
        {"preferred_mode": "voice", "theme_preference": "royal_plum"},
        format="json",
    )
    assert pref_resp.status_code == 200

    # Android logs into the same backend account independently and fetches /auth/me/
    login_resp = android_client.post(
        "/api/v1/auth/login/",
        {"email": "crosssync@example.com", "password": "VeryStrongPassword!2026"},
        format="json",
    )
    assert login_resp.status_code == 200
    android_access = login_resp.data["tokens"]["access"]
    android_client.credentials(HTTP_AUTHORIZATION=f"Bearer {android_access}")
    me_resp = android_client.get("/api/v1/auth/me/")
    assert me_resp.status_code == 200
    assert me_resp.data["profile"]["display_name"] == "SyncedHandle"
    assert me_resp.data["profile"]["bio"] == "Updated from Web"
    assert set(me_resp.data["profile"]["interests"]) == {"music", "technology"}
    assert me_resp.data["preferences"]["preferred_mode"] == "voice"
    assert me_resp.data["preferences"]["theme_preference"] == "royal_plum"
