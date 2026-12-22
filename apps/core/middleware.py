import logging
import time
import uuid
from django.utils.deprecation import MiddlewareMixin

logger = logging.getLogger("spokemint.http")


class SecurityHeadersMiddleware(MiddlewareMixin):
    """Attach baseline hardening and CSP headers across API and HTML responses."""

    def process_response(self, request, response):
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.setdefault("Permissions-Policy", "geolocation=(), interest-cohort=()")
        response.setdefault("X-Frame-Options", "DENY")
        response.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self' https://checkout.razorpay.com https://accounts.google.com; "
            "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://accounts.google.com; "
            "connect-src 'self' ws: wss: https://api.razorpay.com https://lumberjack.razorpay.com; "
            "img-src 'self' data: https:; "
            "style-src 'self' 'unsafe-inline';",
        )
        return response


class StructuredRequestLogMiddleware(MiddlewareMixin):
    """Log HTTP request timings and request correlation ID without secrets or PII."""

    def process_request(self, request):
        request._spokemint_start_ts = time.perf_counter()
        request.request_id = request.META.get("HTTP_X_REQUEST_ID") or uuid.uuid4().hex[:12]

    def process_response(self, request, response):
        start = getattr(request, "_spokemint_start_ts", None)
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2) if start else 0.0
        req_id = getattr(request, "request_id", "-")
        response["X-Request-ID"] = req_id
        if not request.path.startswith("/static/"):
            logger.info(
                "req_id=%s method=%s path=%s status=%s duration_ms=%s",
                req_id,
                request.method,
                request.path,
                response.status_code,
                elapsed_ms,
            )
        return response
