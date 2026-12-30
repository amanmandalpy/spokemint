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


@pytest.mark.django_db
def test_call_quality_metrics_rejects_malformed_numbers_and_bootstrap_oauth(make_user, api_client):
    user = make_user(email="qm_tester@example.com")
    api_client.force_authenticate(user=user)

    bad = api_client.post(
        "/api/v1/chat/quality-metrics/",
        {"rtt_ms": "not-an-int", "packet_loss_pct": "1.2", "connection_status": "weak"},
        format="json",
    )
    assert bad.status_code == 400

    good = api_client.post(
        "/api/v1/chat/quality-metrics/",
        {"rtt_ms": "48", "packet_loss_pct": "0.5", "connection_status": "excellent"},
        format="json",
    )
    assert good.status_code == 201
    assert good.data["recorded"] is True

    with override_settings(GOOGLE_OAUTH_CLIENT_ID="pub-client-id-123.apps.googleusercontent.com"):
        boot = api_client.get("/api/v1/core/bootstrap/?lang=en")
    assert boot.status_code == 200
    assert boot.data["integrations"]["google_oauth_enabled"] is True
    assert boot.data["integrations"]["google_oauth_client_id"] == "pub-client-id-123.apps.googleusercontent.com"


@pytest.mark.django_db
def test_resend_email_verification_rate_limited_and_fcm_v1_graceful_fallback(make_user, api_client):
    from apps.notifications.services import _send_fcm_v1

    user = make_user(email="unverified_resend@example.com")
    user.is_verified = False
    user.save(update_fields=["is_verified"])
    api_client.force_authenticate(user=user)

    with override_settings(DEBUG=True):
        for _ in range(3):
            ok = api_client.post("/api/v1/auth/verify-email/resend/", {}, format="json")
            assert ok.status_code == 200
            assert "debug_verification_token" in ok.data
        limited = api_client.post("/api/v1/auth/verify-email/resend/", {}, format="json")
        assert limited.status_code == 429

    # Missing FIREBASE_CREDENTIALS_PATH must gracefully skip instead of raising
    with override_settings(FIREBASE_CREDENTIALS_PATH=""):
        _send_fcm_v1(["fcm_tok_1"], "Title", "Body", {})


@pytest.mark.django_db
def test_admin_refund_review_and_room_mute_moderation(make_user, api_client):
    from django.utils import timezone
    from datetime import timedelta
    from apps.accounts.actors import ActorContext
    from apps.core.security import hash_token
    from apps.community.consumers import _check_room_post_allowed_sync
    from apps.community.models import CommunityRoom, RoomMembership
    from apps.payments.models import Payment
    from apps.subscriptions.models import PremiumEntitlement, Subscription

    admin = make_user(email="finance_mod@example.com", is_staff=True)
    admin.is_superuser = True
    admin.save(update_fields=["is_superuser"])
    AdminRole.objects.create(user=admin, role="super_admin")

    buyer = make_user(email="buyer_refund@example.com")
    sub = Subscription.objects.create(
        user=buyer,
        plan_code="monthly",
        status="active",
        restore_hash=hash_token("SPM-TEST-RESTORE-1"),
        starts_at=timezone.now(),
        expires_at=timezone.now() + timedelta(days=30),
    )
    ent = PremiumEntitlement.objects.create(
        user=buyer,
        subscription=sub,
        can_filter_gender=True,
        can_filter_country=True,
        can_filter_region=True,
        valid_until=timezone.now() + timedelta(days=30),
    )
    pay = Payment.objects.create(
        user=buyer,
        subscription=sub,
        order_id="order_test_refund_1",
        amount_paise=49900,
        currency="INR",
        status="refund_requested",
        refund_status="requested",
    )

    api_client.force_authenticate(user=admin)
    rev = api_client.post(
        f"/api/v1/admin-ops/payments/{pay.id}/refund-review/",
        {"decision": "approve"},
        format="json",
    )
    assert rev.status_code == 200
    assert rev.data["status"] == "refunded"
    pay.refresh_from_db()
    sub.refresh_from_db()
    ent.refresh_from_db()
    assert pay.status == "refunded"
    assert sub.status == "refunded"
    assert ent.valid_until <= timezone.now()

    room = CommunityRoom.objects.create(slug="test-mod-room", name="Test Mod Room", category="technology", description="desc")
    mem_user = make_user(email="noisy_member@example.com")
    actor_key = ActorContext.from_principal(mem_user).actor_key
    RoomMembership.objects.create(room=room, actor_key=actor_key, public_alias="Noisy")

    mod_resp = api_client.post(
        f"/api/v1/admin-ops/rooms/{room.id}/moderate/",
        {"actor_key": actor_key, "mute_minutes": 10},
        format="json",
    )
    assert mod_resp.status_code == 200
    err = _check_room_post_allowed_sync(str(room.id), actor_key)
    assert err is not None and "muted" in err.lower()


@pytest.mark.django_db
def test_referral_matching_credit_consumed_and_builds_priority_ticket(make_user):
    from apps.accounts.actors import ActorContext
    from apps.community.models import ReferralProfile
    from apps.matchmaking.engine import _build_ticket_sync, _persist_match_sync

    alice = make_user(email="ref_alice@example.com")
    bob = make_user(email="ref_bob@example.com")
    ref = ReferralProfile.objects.create(user=alice, code="ALICEREF1", matching_credits=2)

    a_actor = ActorContext.from_principal(alice)
    b_actor = ActorContext.from_principal(bob)
    a_ticket, a_err = _build_ticket_sync(a_actor, {"mode": "voice"})
    b_ticket, b_err = _build_ticket_sync(b_actor, {"mode": "voice"})
    assert a_err is None and b_err is None
    assert a_ticket["has_referral_credit"] is True
    assert b_ticket["has_referral_credit"] is False

    session = _persist_match_sync(a_ticket, b_ticket)
    assert session.mode == "voice"
    ref.refresh_from_db()
    assert ref.matching_credits == 1

