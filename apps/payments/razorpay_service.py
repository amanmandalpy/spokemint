from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta
from typing import Optional

import razorpay
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.core.security import hash_token
from apps.payments.models import Payment
from apps.subscriptions.models import PremiumEntitlement, Subscription
from apps.subscriptions.plans import PLANS


def is_razorpay_configured() -> bool:
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def get_razorpay_client() -> razorpay.Client:
    if not is_razorpay_configured():
        raise RuntimeError(
            "Razorpay credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."
        )
    return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))


def verify_razorpay_payment_signature(order_id: str, payment_id: str, signature: str) -> bool:
    if not settings.RAZORPAY_KEY_SECRET:
        return False
    body = f"{order_id}|{payment_id}".encode("utf-8")
    expected = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
        body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


def verify_razorpay_webhook_signature(raw_body: bytes, received_signature: str) -> bool:
    if not settings.RAZORPAY_WEBHOOK_SECRET or not received_signature:
        return False
    expected = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, received_signature.strip())


def create_razorpay_order_for_actor(actor: ActorContext, plan_code: str) -> dict:
    plan = PLANS.get(plan_code)
    if not plan or plan["amount_paise"] <= 0:
        raise ValueError("Invalid paid subscription plan.")

    client = get_razorpay_client()
    sub = Subscription.objects.create(
        user=actor.user,
        anonymous_session=actor.anonymous_session,
        plan_code=plan_code,
        status="pending",
        provider="razorpay",
    )
    order_payload = {
        "amount": plan["amount_paise"],
        "currency": plan["currency"],
        "receipt": f"spm_{str(sub.id)[:24]}",
        "notes": {
            "subscription_id": str(sub.id),
            "plan_code": plan_code,
        },
    }
    rz_order = client.order.create(data=order_payload)
    order_id = rz_order["id"]

    Payment.objects.create(
        user=actor.user,
        anonymous_session=actor.anonymous_session,
        subscription=sub,
        provider="razorpay",
        order_id=order_id,
        amount_paise=plan["amount_paise"],
        currency=plan["currency"],
        status="created",
        raw_event_json={"order": rz_order},
    )
    return {
        "order_id": order_id,
        "amount_paise": plan["amount_paise"],
        "currency": plan["currency"],
        "key_id": settings.RAZORPAY_KEY_ID,
        "subscription_id": str(sub.id),
        "plan": plan,
    }


def activate_payment_and_entitlement(
    *,
    payment: Payment,
    razorpay_payment_id: str,
    signature_verified: bool = False,
    webhook_verified: bool = False,
    raw_event: Optional[dict] = None,
) -> Optional[str]:
    """
    Idempotently activate subscription and entitlement after verified server-side confirmation.
    Returns a newly minted plain restore_code the first time the subscription is activated.
    """
    restore_code: Optional[str] = None
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(id=payment.id)
        sub = Subscription.objects.select_for_update().get(id=payment.subscription_id)

        payment.payment_id = razorpay_payment_id
        payment.status = "captured"
        payment.signature_verified = payment.signature_verified or signature_verified
        payment.webhook_verified = payment.webhook_verified or webhook_verified
        if raw_event:
            payment.raw_event_json = {**(payment.raw_event_json or {}), **raw_event}
        payment.save()

        plan = PLANS[sub.plan_code]
        now = timezone.now()
        if sub.status != "active":
            restore_code = f"SPM-{secrets.token_hex(3).upper()}-{secrets.token_hex(3).upper()}"
            sub.status = "active"
            sub.starts_at = now
            sub.expires_at = now + timedelta(days=plan["duration_days"])
            sub.restore_hash = hash_token(restore_code)
            sub.save()

        PremiumEntitlement.objects.update_or_create(
            subscription=sub,
            defaults={
                "user": sub.user,
                "anonymous_session": sub.anonymous_session,
                "can_filter_gender": True,
                "can_filter_country": True,
                "can_filter_region": True,
                "has_priority_matching": True,
                "is_ad_free": True,
                "has_premium_badge": True,
                "valid_until": sub.expires_at,
            },
        )
    return restore_code
