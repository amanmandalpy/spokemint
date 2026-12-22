import json
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.core.security import RedisRateLimiter, get_client_ip, hash_ip, hash_token
from apps.moderation.models import AuditLog
from apps.payments.models import Payment
from apps.payments.razorpay_service import (
    activate_payment_and_entitlement,
    create_razorpay_order_for_actor,
    is_razorpay_configured,
    verify_razorpay_payment_signature,
    verify_razorpay_webhook_signature,
)
from apps.subscriptions.models import PremiumEntitlement, Subscription


class CreateRazorpayOrderView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if not request.data.get("confirmed"):
            return Response(
                {"detail": "Explicit user confirmation is required before initiating payment."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        plan_code = str(request.data.get("plan_code", "")).strip().lower()
        if plan_code not in ("weekly", "monthly", "yearly"):
            return Response({"detail": "Invalid paid plan code."}, status=status.HTTP_400_BAD_REQUEST)

        if not is_razorpay_configured():
            return Response(
                {
                    "configured": False,
                    "detail": (
                        "Razorpay payment gateway is not configured on this server. "
                        "Provide RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env."
                    ),
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        actor = ActorContext.from_principal(request.user)
        try:
            order_info = create_razorpay_order_for_actor(actor, plan_code)
            return Response(order_info, status=status.HTTP_201_CREATED)
        except Exception as exc:
            return Response(
                {"detail": f"Unable to create Razorpay order: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )


class VerifyRazorpayPaymentView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        order_id = str(request.data.get("razorpay_order_id", "")).strip()
        payment_id = str(request.data.get("razorpay_payment_id", "")).strip()
        signature = str(request.data.get("razorpay_signature", "")).strip()
        if not (order_id and payment_id and signature):
            return Response({"detail": "Missing Razorpay verification fields."}, status=status.HTTP_400_BAD_REQUEST)

        actor = ActorContext.from_principal(request.user)
        qs = Payment.objects.filter(order_id=order_id).select_related("subscription")
        if actor.user:
            payment = qs.filter(user=actor.user).first()
        else:
            payment = qs.filter(anonymous_session=actor.anonymous_session).first()
        if not payment:
            return Response({"detail": "Order not found for your account."}, status=status.HTTP_404_NOT_FOUND)

        if not verify_razorpay_payment_signature(order_id, payment_id, signature):
            payment.status = "failed"
            payment.save(update_fields=["status"])
            return Response({"detail": "Invalid payment signature."}, status=status.HTTP_400_BAD_REQUEST)

        restore_code = activate_payment_and_entitlement(
            payment=payment,
            razorpay_payment_id=payment_id,
            signature_verified=True,
        )
        AuditLog.objects.create(
            actor_user=payment.user,
            actor_role="user",
            action="payment.verified",
            target_type="Subscription",
            target_id=str(payment.subscription_id),
            ip_hash=hash_ip(get_client_ip(request)),
            metadata_json={"order_id": order_id, "plan": payment.subscription.plan_code},
        )
        return Response(
            {
                "verified": True,
                "subscription_status": "active",
                "plan_code": payment.subscription.plan_code,
                "restore_code": restore_code,
            }
        )


class RazorpayWebhookView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        signature = request.META.get("HTTP_X_RAZORPAY_SIGNATURE", "")
        if not verify_razorpay_webhook_signature(request.body, signature):
            return Response({"detail": "Invalid webhook signature."}, status=status.HTTP_400_BAD_REQUEST)

        payload = json.loads(request.body.decode("utf-8"))
        event = payload.get("event", "")
        entity = payload.get("payload", {}).get("payment", {}).get("entity", {})

        if event == "payment.captured":
            order_id = entity.get("order_id", "")
            payment_id = entity.get("id", "")
            payment = Payment.objects.filter(order_id=order_id).first()
            if payment and payment_id and not (payment.status == "captured" and payment.webhook_verified):
                activate_payment_and_entitlement(
                    payment=payment,
                    razorpay_payment_id=payment_id,
                    webhook_verified=True,
                    raw_event={"webhook": payload},
                )
        elif event == "refund.processed":
            refund_entity = payload.get("payload", {}).get("refund", {}).get("entity", {})
            pay_id = refund_entity.get("payment_id", "")
            payment = Payment.objects.filter(payment_id=pay_id).select_related("subscription").first()
            if payment:
                payment.status = "refunded"
                payment.refund_id = refund_entity.get("id", "")
                payment.refund_status = "processed"
                payment.save()
                sub = payment.subscription
                sub.status = "refunded"
                sub.save(update_fields=["status"])
                PremiumEntitlement.objects.filter(subscription=sub).update(valid_until=timezone.now())

        return Response({"received": True})


class RestorePurchaseView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(
            f"restore:{actor.actor_key}:{ip_hash}", limit=8, window_seconds=900
        )
        if not allowed:
            return Response(
                {"detail": "Too many purchase restore attempts. Please wait 15 minutes."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        restore_code = str(request.data.get("restore_code", "")).strip()
        if not restore_code:
            return Response({"detail": "Restore code required."}, status=status.HTTP_400_BAD_REQUEST)

        sub = Subscription.objects.filter(
            restore_hash=hash_token(restore_code),
            status="active",
            expires_at__gt=timezone.now(),
        ).first()
        if not sub:
            return Response({"detail": "No active subscription matches that restore code."}, status=status.HTTP_404_NOT_FOUND)

        sub.user = actor.user
        sub.anonymous_session = actor.anonymous_session
        sub.save(update_fields=["user", "anonymous_session"])
        PremiumEntitlement.objects.filter(subscription=sub).update(
            user=actor.user,
            anonymous_session=actor.anonymous_session,
        )
        return Response(
            {
                "restored": True,
                "plan_code": sub.plan_code,
                "valid_until": sub.expires_at.isoformat(),
            }
        )


class PaymentHistoryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        qs = Payment.objects.filter(user=actor.user) if actor.user else Payment.objects.filter(anonymous_session=actor.anonymous_session)
        rows = qs.select_related("subscription").order_by("-created_at")[:25]
        return Response(
            {
                "payments": [
                    {
                        "id": str(p.id),
                        "order_id": p.order_id,
                        "payment_id": p.payment_id,
                        "plan_code": p.subscription.plan_code,
                        "amount_paise": p.amount_paise,
                        "currency": p.currency,
                        "status": p.status,
                        "refund_status": p.refund_status,
                        "created_at": p.created_at.isoformat(),
                    }
                    for p in rows
                ]
            }
        )


class RefundRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        order_id = str(request.data.get("order_id", "")).strip()
        qs = Payment.objects.filter(order_id=order_id, status="captured").select_related("subscription")
        if actor.user:
            payment = qs.filter(Q(user=actor.user) | Q(subscription__user=actor.user)).first()
        else:
            payment = qs.filter(
                Q(anonymous_session=actor.anonymous_session)
                | Q(subscription__anonymous_session=actor.anonymous_session)
            ).first()
        if not payment:
            return Response({"detail": "Captured payment order not found."}, status=status.HTTP_404_NOT_FOUND)

        if timezone.now() - payment.created_at > timedelta(days=7):
            return Response({"detail": "Refund window (7 days) has expired."}, status=status.HTTP_400_BAD_REQUEST)

        if payment.subscription.first_used_at is not None:
            return Response(
                {"detail": "Premium session already used; purchase is non-refundable per terms."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payment.status = "refund_requested"
        payment.refund_status = "pending_review"
        payment.save(update_fields=["status", "refund_status"])
        return Response({"refund_requested": True, "order_id": payment.order_id, "refund_status": "pending_review"})
