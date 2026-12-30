from __future__ import annotations

from django.utils import timezone
from rest_framework import exceptions, permissions
from rest_framework.authentication import BaseAuthentication
from rest_framework_simplejwt.authentication import JWTAuthentication

from apps.accounts.models import AnonymousSession
from apps.core.security import hash_token


class AnonymousPrincipal:
    """DRF-compatible principal representing a valid temporary anonymous session."""

    is_authenticated = True
    is_anonymous_session = True
    is_staff = False
    is_superuser = False

    def __init__(self, anonymous_session: AnonymousSession):
        self.anonymous_session = anonymous_session
        self.id = anonymous_session.id
        self.pk = anonymous_session.id

    def __str__(self) -> str:
        return self.anonymous_session.public_id


class SpokemintJWTAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if user.deleted_at is not None or not user.is_active:
            raise exceptions.AuthenticationFailed("Account is inactive or deleted.")
        return user


class AnonymousSessionAuthentication(BaseAuthentication):
    header_name = "HTTP_X_ANONYMOUS_TOKEN"

    def authenticate(self, request):
        raw_token = request.META.get(self.header_name, "").strip()
        if not raw_token:
            auth_header = request.META.get("HTTP_AUTHORIZATION", "").strip()
            if auth_header.startswith("Anon "):
                raw_token = auth_header[5:].strip()
        if not raw_token:
            return None

        token_digest = hash_token(raw_token)
        session = (
            AnonymousSession.objects.filter(token_hash=token_digest, is_active=True)
            .select_related("profile", "preferences")
            .first()
        )
        if not session or not session.is_valid():
            raise exceptions.AuthenticationFailed("Invalid or expired anonymous session.")

        now = timezone.now()
        if (now - session.last_seen_at).total_seconds() >= 60:
            AnonymousSession.objects.filter(id=session.id).update(last_seen_at=now)
        return AnonymousPrincipal(session), session


class IsRegisteredUser(permissions.BasePermission):
    """Restrict endpoint exclusively to registered non-deleted users."""

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(
            user
            and getattr(user, "is_authenticated", False)
            and not getattr(user, "is_anonymous_session", False)
        )
