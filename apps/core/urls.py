from django.urls import path
from apps.core.views import (
    BootstrapView,
    ContactSubmitView,
    HealthCheckView,
    PublicStatusView,
    SupportTicketsView,
    VisitTelemetryView,
)

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="core-health"),
    path("status/", PublicStatusView.as_view(), name="core-status"),
    path("bootstrap/", BootstrapView.as_view(), name="core-bootstrap"),
    path("contact/", ContactSubmitView.as_view(), name="core-contact"),
    path("support-tickets/", SupportTicketsView.as_view(), name="core-support-tickets"),
    path("telemetry/visit/", VisitTelemetryView.as_view(), name="core-telemetry-visit"),
]
