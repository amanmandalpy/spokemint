import hashlib
import hmac
import json
import pytest
from django.test import override_settings

from apps.moderation.models import AdminRole
from apps.subscriptions.models import Subscription


@pytest.mark.django_db
def test_razorpay_unconfigured_fails_honestly_and_requires_confirmation(api_client, make_user):
    user = make_user(email="pay@spokemint.test")
    api_client.force_authenticate(user=user)

    # Without explicit confirmation
    no_conf = api_client.post("/api/v1/payments/razorpay/order/", {"plan_code": "monthly"}, format="json")
    assert no_conf.status_code == 400

    # Without Razorpay secrets configured
    with override_settings(RAZORPAY_KEY_ID="", RAZORPAY_KEY_SECRET=""):
        unconf = api_client.post(
            "/api/v1/payments/razorpay/order/",
            {"plan_code": "monthly", "confirmed": True},
            format="json",
        )
        assert unconf.status_code == 503
        assert unconf.json()["configured"] is False


@pytest.mark.django_db
def test_razorpay_order_signature_webhook_restore_and_refund_flow(
    api_client, make_user, make_anon, monkeypatch
):
    user = make_user(email="buyer@spokemint.test")
    super_admin = make_user(email="admin@spokemint.test", is_staff=True)
    AdminRole.objects.create(user=super_admin, role="super_admin")

    class FakeRazorpayOrderAPI:
        def create(self, data):
            return {"id": "order_test_123", "amount": data["amount"], "currency": "INR"}

    class FakeRazorpayClient:
        def __init__(self, auth=None):
            self.order = FakeRazorpayOrderAPI()

    monkeypatch.setattr("apps.payments.razorpay_service.razorpay.Client", FakeRazorpayClient)

    secret = "test_rzp_secret_123"
    wh_secret = "test_rzp_wh_secret_456"

    with override_settings(
        RAZORPAY_KEY_ID="rzp_test_key",
        RAZORPAY_KEY_SECRET=secret,
        RAZORPAY_WEBHOOK_SECRET=wh_secret,
    ):
        api_client.force_authenticate(user=user)
        order_resp = api_client.post(
            "/api/v1/payments/razorpay/order/",
            {"plan_code": "monthly", "confirmed": True},
            format="json",
        )
        assert order_resp.status_code == 201
        order_id = order_resp.json()["order_id"]

        # Tampered signature must fail
        bad_verify = api_client.post(
            "/api/v1/payments/razorpay/verify/",
            {
                "razorpay_order_id": order_id,
                "razorpay_payment_id": "pay_test_999",
                "razorpay_signature": "bad_sig",
            },
            format="json",
        )
        assert bad_verify.status_code == 400

        # Valid HMAC signature activates entitlement and issues restore code
        good_sig = hmac.new(
            secret.encode("utf-8"),
            f"{order_id}|pay_test_999".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        good_verify = api_client.post(
            "/api/v1/payments/razorpay/verify/",
            {
                "razorpay_order_id": order_id,
                "razorpay_payment_id": "pay_test_999",
                "razorpay_signature": good_sig,
            },
            format="json",
        )
        assert good_verify.status_code == 200
        restore_code = good_verify.json()["restore_code"]
        assert restore_code.startswith("SPM-")

        # Restore purchase to a fresh anonymous session
        _, anon_tok = make_anon()
        api_client.force_authenticate(user=None)
        api_client.credentials(HTTP_X_ANONYMOUS_TOKEN=anon_tok)
        rest = api_client.post(
            "/api/v1/payments/restore/",
            {"restore_code": restore_code},
            format="json",
        )
        assert rest.status_code == 200
        assert rest.json()["restored"] is True

        # Refund allowed when unused within 7 days
        refund_ok = api_client.post(
            "/api/v1/payments/refund-request/",
            {"order_id": order_id},
            format="json",
        )
        assert refund_ok.status_code == 200
        assert refund_ok.json()["refund_status"] == "pending_review"

        # Webhook refund.processed revokes entitlement
        wh_body = json.dumps(
            {
                "event": "refund.processed",
                "payload": {"refund": {"entity": {"id": "rfnd_1", "payment_id": "pay_test_999"}}},
            }
        ).encode("utf-8")
        wh_sig = hmac.new(wh_secret.encode("utf-8"), wh_body, hashlib.sha256).hexdigest()
        api_client.credentials()
        wh_resp = api_client.post(
            "/api/v1/payments/razorpay/webhook/",
            data=wh_body,
            content_type="application/json",
            HTTP_X_RAZORPAY_SIGNATURE=wh_sig,
        )
        assert wh_resp.status_code == 200
        assert Subscription.objects.get(plan_code="monthly").status == "refunded"

        # Admin overview check
        api_client.force_authenticate(user=super_admin)
        ov = api_client.get("/api/v1/admin-ops/overview/")
        assert ov.status_code == 200
        assert ov.json()["metrics"]["server_health"]["database"] == "healthy"
        assert ov.json()["metrics"]["server_health"]["redis"] == "healthy"
