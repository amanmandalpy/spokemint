from django.urls import path
from apps.subscriptions.views import PlansListView, SubscriptionStatusView

urlpatterns = [
    path("plans/", PlansListView.as_view(), name="subscriptions-plans"),
    path("status/", SubscriptionStatusView.as_view(), name="subscriptions-status"),
]
