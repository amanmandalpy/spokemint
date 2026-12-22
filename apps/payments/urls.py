from django.urls import path
from apps.payments.views import (
    CreateRazorpayOrderView,
    PaymentHistoryView,
    RazorpayWebhookView,
    RefundRequestView,
    RestorePurchaseView,
    VerifyRazorpayPaymentView,
)

urlpatterns = [
    path("razorpay/order/", CreateRazorpayOrderView.as_view(), name="payments-razorpay-order"),
    path("razorpay/verify/", VerifyRazorpayPaymentView.as_view(), name="payments-razorpay-verify"),
    path("razorpay/webhook/", RazorpayWebhookView.as_view(), name="payments-razorpay-webhook"),
    path("restore/", RestorePurchaseView.as_view(), name="payments-restore"),
    path("history/", PaymentHistoryView.as_view(), name="payments-history"),
    path("refund-request/", RefundRequestView.as_view(), name="payments-refund"),
]
