import hashlib
import hmac
import time
import pytest
from channels.testing import WebsocketCommunicator
from django.test import override_settings
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.accounts.mfa import _hotp
from apps.core.security import hash_ip
from apps.matchmaking.engine import MatchmakingEngine
from apps.moderation.models import AdminRole, UserBan
from config.asgi import application


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_ws_single_use_ticket_and_cswsh_origin_validator(api_client, make_user):
    from asgiref.sync import sync_to_async

    user = await sync_to_async(make_user)(email="wssec@spokemint.test")
    await sync_to_async(api_client.force_authenticate)(user=user)
    resp = await sync_to_async(api_client.post)("/api/v1/auth/ws-ticket/", {}, format="json")
    assert resp.status_code == 200
    ticket = resp.json()["ticket"]
    assert ticket.startswith("wst_")

    # CSWSH: untrusted browser Origin must be denied
    bad_origin = WebsocketCommunicator(
        application,
        f"/ws/chat/?ticket={ticket}",
        headers=[(b"origin", b"https://evil.attacker.example")],
    )
    ok_bad, _ = await bad_origin.connect()
    assert ok_bad is False

    # Allowed origin connects cleanly with single-use ticket
    good_conn = WebsocketCommunicator(
        application,
        f"/ws/chat/?ticket={ticket}",
        headers=[(b"origin", b"http://127.0.0.1:3000")],
    )
    ok_good, _ = await good_conn.connect()
    assert ok_good is True
    await good_conn.disconnect()

    # Reusing the exact same ticket must fail (4401)
    replay_conn = WebsocketCommunicator(
        application,
        f"/ws/chat/?ticket={ticket}",
        headers=[(b"origin", b"http://127.0.0.1:3000")],
    )
    ok_replay, _ = await replay_conn.connect()
    assert ok_replay is False


@pytest.mark.django_db
def test_ip_ban_blocks_new_anonymous_session_and_login(api_client, make_user):
    make_user(email="bannedip@spokemint.test")
    ip_h = hash_ip("127.0.0.1")
    UserBan.objects.create(
        target_key="u:ipban",
        ip_hash=ip_h,
        ban_type="temporary",
        reason="Active network ban",
        expires_at=timezone.now() + timezone.timedelta(hours=4),
        is_active=True,
    )
    anon_resp = api_client.post("/api/v1/auth/anonymous/", {}, format="json")
    assert anon_resp.status_code == 403

    login_resp = api_client.post(
        "/api/v1/auth/login/",
        {"email": "bannedip@spokemint.test", "password": "StrongPassword!2026"},
        format="json",
    )
    assert login_resp.status_code == 403


@pytest.mark.django_db
def test_payment_verify_idor_protection_and_restore_rate_limit(
    api_client, make_user, monkeypatch
):
    owner = make_user(email="owner@spokemint.test")
    attacker = make_user(email="attacker@spokemint.test")

    class FakeOrderAPI:
        def create(self, data):
            return {"id": "order_idor_1", "amount": data["amount"], "currency": "INR"}

    class FakeClient:
        def __init__(self, auth=None):
            self.order = FakeOrderAPI()

    monkeypatch.setattr("apps.payments.razorpay_service.razorpay.Client", FakeClient)

    secret = "rzp_idor_secret"
    with override_settings(RAZORPAY_KEY_ID="rzp_test", RAZORPAY_KEY_SECRET=secret):
        api_client.force_authenticate(user=owner)
        order = api_client.post(
            "/api/v1/payments/razorpay/order/",
            {"plan_code": "weekly", "confirmed": True},
            format="json",
        )
        assert order.status_code == 201
        order_id = order.json()["order_id"]

        sig = hmac.new(
            secret.encode("utf-8"),
            f"{order_id}|pay_idor_1".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        # Attacker attempting to verify owner's order must fail (404)
        api_client.force_authenticate(user=attacker)
        idor_resp = api_client.post(
            "/api/v1/payments/razorpay/verify/",
            {"razorpay_order_id": order_id, "razorpay_payment_id": "pay_idor_1", "razorpay_signature": sig},
            format="json",
        )
        assert idor_resp.status_code == 404

        # Rate limit brute-force attempts on restore code
        for _ in range(8):
            r = api_client.post("/api/v1/payments/restore/", {"restore_code": "SPM-000000-000000"}, format="json")
            assert r.status_code == 404
        blocked = api_client.post("/api/v1/payments/restore/", {"restore_code": "SPM-000000-000000"}, format="json")
        assert blocked.status_code == 429


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_premium_first_used_at_set_on_match_prevents_unused_refund(
    api_client, make_user, make_anon, grant_premium
):
    from asgiref.sync import sync_to_async
    from apps.payments.models import Payment

    u1 = await sync_to_async(make_user)(email="premuse@spokemint.test", language="en")
    s2, _ = await sync_to_async(make_anon)(language="en")
    sub, _ = await sync_to_async(grant_premium)(user=u1)
    await sync_to_async(Payment.objects.create)(
        user=u1,
        subscription=sub,
        order_id="order_used_1",
        payment_id="pay_used_1",
        amount_paise=39900,
        status="captured",
        signature_verified=True,
    )

    a1 = await sync_to_async(ActorContext.from_principal)(u1)
    a2 = await sync_to_async(ActorContext.from_principal)(type("P", (), {"anonymous_session": s2})())

    await MatchmakingEngine.join_queue(a1, {"mode": "text"})
    outcome, _ = await MatchmakingEngine.join_queue(a2, {"mode": "text"})
    assert outcome.matched is True

    await sync_to_async(sub.refresh_from_db)()
    assert sub.first_used_at is not None

    await sync_to_async(api_client.force_authenticate)(user=u1)
    refund = await sync_to_async(api_client.post)(
        "/api/v1/payments/refund-request/",
        {"order_id": "order_used_1"},
        format="json",
    )
    assert refund.status_code == 400


@pytest.mark.django_db
def test_admin_totp_mfa_and_contact_and_expanded_ops(api_client, make_user, make_anon):
    admin = make_user(email="secadmin@spokemint.test", is_staff=True)
    AdminRole.objects.create(user=admin, role="super_admin")
    target = make_user(email="targetuser@spokemint.test")
    anon, _ = make_anon()

    # Contact form works without auth
    c_resp = api_client.post(
        "/api/v1/core/contact/",
        {
            "email": "user@spokemint.test",
            "category": "safety",
            "subject": "Safety question",
            "message": "Testing contact ticket creation cleanly.",
        },
        format="json",
    )
    assert c_resp.status_code == 201

    api_client.force_authenticate(user=admin)
    setup = api_client.post("/api/v1/auth/admin-mfa/setup/", {}, format="json")
    assert setup.status_code == 200
    secret = setup.json()["secret"]

    code = _hotp(secret, int(time.time() // 30))
    enable = api_client.post("/api/v1/auth/admin-mfa/setup/", {"code": code}, format="json")
    assert enable.status_code == 200
    assert enable.json()["mfa_enabled"] is True

    # Staff can toggle users, revoke anon sessions, and create/delete FAQs
    tog = api_client.post(f"/api/v1/admin-ops/users/{target.id}/toggle-active/", {}, format="json")
    assert tog.status_code == 200
    assert tog.json()["is_active"] is False

    rev = api_client.post(f"/api/v1/admin-ops/anonymous-sessions/{anon.id}/revoke/", {}, format="json")
    assert rev.status_code == 200
    assert rev.json()["revoked"] is True

    faq = api_client.post(
        "/api/v1/admin-ops/faqs/",
        {"question": "New FAQ?", "answer": "Yes, works cleanly."},
        format="json",
    )
    assert faq.status_code == 201
    faq_id = faq.json()["id"]
    assert api_client.delete(f"/api/v1/admin-ops/faqs/{faq_id}/").status_code == 200
