from __future__ import annotations

import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.actors import ActorContext
from apps.accounts.authentication import IsRegisteredUser
from apps.accounts.mfa import build_otpauth_uri, generate_totp_secret, verify_totp_code
from apps.accounts.models import (
    AnonymousSession,
    User,
    UserConsent,
    UserPreferences,
    UserProfile,
)
from apps.accounts.serializers import (
    AgeConsentSerializer,
    AnonymousSessionCreateSerializer,
    ChangePasswordSerializer,
    GoogleLoginSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PreferencesSerializer,
    ProfileSerializer,
    RegisterSerializer,
)
from apps.community.services import (
    apply_referral_on_register_sync,
    increment_achievement_sync,
    qualify_referral_on_verify_sync,
)
from apps.core.models import CURATED_INTERESTS
from apps.core.redis_client import get_sync_redis
from apps.core.security import (
    RedisRateLimiter,
    generate_opaque_token,
    get_client_ip,
    hash_ip,
    hash_token,
)
from apps.accounts.models import SecurityEvent, UserVerification
from apps.analytics.events import record_activity_sync
from apps.analytics.presence import record_presence_sync, remove_presence_sync
from apps.moderation.models import AdminRole, AuditLog, UserBan
from apps.notifications.models import Notification
from apps.notifications.services import notify_user_with_preferences


def _record_security_event(
    *,
    user=None,
    anonymous_session=None,
    event_type: str,
    summary: str,
    ip_hash: str = "",
    severity: str = "info",
) -> None:
    SecurityEvent.objects.create(
        user=user,
        anonymous_session=anonymous_session,
        event_type=event_type,
        severity=severity,
        ip_hash=ip_hash,
        summary=summary[:220],
    )


def _is_ip_banned_sync(ip_hash: str) -> bool:
    now = timezone.now()
    return (
        UserBan.objects.filter(ip_hash=ip_hash, is_active=True)
        .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
        .exists()
    )


def _issue_jwt_pair(user: User) -> dict:
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "token_type": "Bearer",
        "expires_in_seconds": int(settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"].total_seconds()),
    }


def _actor_snapshot(actor: ActorContext) -> dict:
    profile = actor.get_profile()
    prefs = actor.get_preferences()
    entitlement = actor.get_premium_entitlement()
    is_banned = actor.user and not actor.user.is_active
    trust = {
        "tier": "standard",
        "badge_label": "Anonymous / Unverified",
        "email_verified": False,
        "phone_verified": False,
        "phone_last4": "",
        "suspicious_flagged": False,
        "trust_disclaimer": "Indicates verified reachable contact channel(s) only — NOT government identity verification.",
    }
    unread_notifications = 0
    if actor.user is not None:
        verif, _ = UserVerification.objects.get_or_create(user=actor.user)
        trust = verif.get_trust_summary()
        unread_notifications = Notification.objects.filter(user=actor.user, is_read=False).count()

    return {
        "actor_type": "anonymous" if actor.is_anonymous else "registered",
        "public_id": (
            actor.anonymous_session.public_id
            if actor.is_anonymous
            else f"usr_{str(actor.user.id)[:8]}"
        ),
        "email": actor.user.email if actor.user else None,
        "is_verified": actor.user.is_verified if actor.user else False,
        "is_staff": actor.user.is_staff if actor.user else False,
        "age_eligible": actor.has_valid_age_consent(),
        "is_banned": bool(is_banned),
        "is_premium": entitlement is not None,
        "trust": trust,
        "notification_unread_count": unread_notifications,
        "curated_interests": [{"code": c, "label": l} for c, l in CURATED_INTERESTS],
        "entitlement": {
            "can_filter_gender": bool(entitlement and entitlement.can_filter_gender),
            "can_filter_country": bool(entitlement and entitlement.can_filter_country),
            "can_filter_region": bool(entitlement and entitlement.can_filter_region),
            "has_priority_matching": bool(entitlement and entitlement.has_priority_matching),
            "is_ad_free": bool(entitlement and entitlement.is_ad_free),
            "has_premium_badge": bool(entitlement and entitlement.has_premium_badge),
            "valid_until": entitlement.valid_until.isoformat() if entitlement else None,
        },
        "profile": ProfileSerializer(profile).data,
        "preferences": PreferencesSerializer(prefs).data,
    }


class AnonymousSessionCreateView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        if _is_ip_banned_sync(ip_hash):
            return Response(
                {"detail": "Access temporarily restricted due to an active safety ban."},
                status=status.HTTP_403_FORBIDDEN,
            )
        allowed, _ = RedisRateLimiter.check_sync(f"anon_create:{ip_hash}", limit=80, window_seconds=300)
        if not allowed:
            return Response(
                {"detail": "Too many temporary sessions created. Please wait a few minutes."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        serializer = AnonymousSessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        raw_token = generate_opaque_token("anon_")
        public_id = f"gst_{secrets.token_hex(6)}"
        device_fp = data.get("device_fingerprint", "")
        session = AnonymousSession.objects.create(
            public_id=public_id,
            token_hash=hash_token(raw_token),
            ip_hash=ip_hash,
            device_hash=hash_token(device_fp) if device_fp else "",
            country_code=data["country_code"].upper()[:2],
            language_code=data["language_code"].lower()[:8],
            expires_at=AnonymousSession.default_expiry(),
        )
        UserProfile.objects.create(
            anonymous_session=session,
            display_name=f"Guest-{public_id[-4:].upper()}",
            country_code=session.country_code,
            language_code=session.language_code,
        )
        UserPreferences.objects.create(
            anonymous_session=session,
            preferred_language_code=session.language_code,
        )

        actor = ActorContext(
            actor_key=f"a:{session.id}",
            is_anonymous=True,
            user=None,
            anonymous_session=session,
            public_alias=f"Guest-{public_id[-4:].upper()}",
        )
        return Response(
            {
                "anonymous_token": raw_token,
                "expires_at": session.expires_at.isoformat(),
                "actor": _actor_snapshot(actor),
            },
            status=status.HTTP_201_CREATED,
        )


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        if _is_ip_banned_sync(ip_hash):
            return Response(
                {"detail": "Registration unavailable due to an active safety restriction."},
                status=status.HTTP_403_FORBIDDEN,
            )
        allowed, _ = RedisRateLimiter.check_sync(f"register:{ip_hash}", limit=50, window_seconds=300)
        if not allowed:
            return Response(
                {"detail": "Too many registration attempts. Please try again shortly."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        verify_token = generate_opaque_token("vrf_")
        user = User.objects.create_user(
            email=data["email"],
            password=data["password"],
            display_handle=data.get("display_handle") or data["email"].split("@")[0][:24],
            email_verification_token_hash=hash_token(verify_token),
        )
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        UserProfile.objects.create(
            user=user,
            display_name=user.display_handle or "Member",
            country_code=data["country_code"].upper()[:2],
            language_code=data["language_code"].lower()[:8],
        )
        UserPreferences.objects.create(user=user, preferred_language_code=data["language_code"].lower()[:8])

        # Preserve already-verified 18+ eligibility from the caller's active anonymous session when present
        raw_anon = request.headers.get("X-Anonymous-Token", "").strip()
        if raw_anon:
            anon_sess = AnonymousSession.objects.filter(token_hash=hash_token(raw_anon)).first()
            if anon_sess and anon_sess.is_valid():
                anon_consent = UserConsent.objects.filter(anonymous_session=anon_sess).order_by("-consented_at").first()
                if anon_consent and anon_consent.is_valid_adult():
                    UserConsent.objects.create(
                        user=user,
                        birth_year=anon_consent.birth_year,
                        age_attested=True,
                        terms_version=anon_consent.terms_version,
                        privacy_version=anon_consent.privacy_version,
                        dpdp_consent=True,
                        ip_hash=ip_hash,
                        expires_at=anon_consent.expires_at,
                    )

        send_mail(
            subject="Verify your Spokemint account",
            message=f"Welcome to Spokemint! Verify your email with token: {verify_token}",
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=True,
        )

        AuditLog.objects.create(
            actor_user=user,
            actor_role="user",
            action="user.registered",
            target_type="User",
            target_id=str(user.id),
            ip_hash=ip_hash,
        )
        UserVerification.objects.get_or_create(user=user)
        _record_security_event(
            user=user,
            event_type="registered",
            summary="Account registered.",
            ip_hash=ip_hash,
        )
        actor = ActorContext.from_principal(user)
        record_activity_sync(
            event_type="user.registered",
            category="auth",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            summary="New registered user signed up.",
            metadata={"country_code": data["country_code"].upper()[:2]},
        )
        if data.get("referral_code"):
            apply_referral_on_register_sync(user, data.get("referral_code", ""), ip_hash)

        payload = {
            "tokens": _issue_jwt_pair(user),
            "actor": _actor_snapshot(actor),
            "verification_sent": True,
        }
        if settings.DEBUG:
            payload["debug_verification_token"] = verify_token
        return Response(payload, status=status.HTTP_201_CREATED)


class VerifyEmailView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(f"verify_email:{ip_hash}", limit=20, window_seconds=900)
        if not allowed:
            return Response(
                {"detail": "Too many verification attempts. Please wait 15 minutes."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        raw_token = str(request.data.get("token", "")).strip()
        if not raw_token:
            return Response({"detail": "Verification token required."}, status=status.HTTP_400_BAD_REQUEST)
        user = User.objects.filter(email_verification_token_hash=hash_token(raw_token)).first()
        if not user:
            return Response({"detail": "Invalid or expired verification token."}, status=status.HTTP_400_BAD_REQUEST)
        user.is_verified = True
        user.email_verification_token_hash = ""
        user.save(update_fields=["is_verified", "email_verification_token_hash"])
        UserVerification.objects.get_or_create(user=user)
        _record_security_event(
            user=user,
            event_type="email_verified",
            summary="Email contact verified.",
            ip_hash=hash_ip(get_client_ip(request)),
        )
        record_activity_sync(
            event_type="user.email_verified",
            category="auth",
            actor_key=f"u:{user.id}",
            actor_label=user.display_handle or user.email.split("@")[0],
            summary="User verified email address.",
        )
        increment_achievement_sync(f"u:{user.id}", "safety_champion", 1, user=user)
        qualify_referral_on_verify_sync(user)
        notify_user_with_preferences(
            user=user,
            pref_key="security_alerts",
            title="Email contact verified",
            body="Your Spokemint email verification badge is now active.",
            category="security",
        )
        return Response({"verified": True})


class ResendEmailVerificationView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        user: User = request.user
        if user.is_verified:
            return Response({"already_verified": True, "detail": "Email is already verified."})
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(
            f"resend_verify:{user.id}:{ip_hash}", limit=3, window_seconds=900
        )
        if not allowed:
            return Response(
                {"detail": "Please wait 15 minutes before requesting another verification email."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        verify_token = generate_opaque_token("vrf_")
        user.email_verification_token_hash = hash_token(verify_token)
        user.save(update_fields=["email_verification_token_hash"])
        send_mail(
            subject="Verify your Spokemint account",
            message=f"Verify your email with token: {verify_token}",
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=True,
        )
        payload = {"sent": True}
        if settings.DEBUG:
            payload["debug_verification_token"] = verify_token
        return Response(payload)


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        if _is_ip_banned_sync(ip_hash):
            return Response(
                {"detail": "Login restricted due to an active network safety ban."},
                status=status.HTTP_403_FORBIDDEN,
            )
        allowed, _ = RedisRateLimiter.check_sync(f"login:{ip_hash}", limit=60, window_seconds=300)
        if not allowed:
            return Response(
                {"detail": "Too many login attempts. Please wait a few minutes."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_ident = (
            serializer.validated_data.get("email") or serializer.validated_data.get("username") or ""
        ).strip().lower()
        password = serializer.validated_data["password"]

        if "@" in raw_ident:
            user = User.objects.filter(email__iexact=raw_ident, deleted_at__isnull=True).first()
        else:
            candidates = list(User.objects.filter(display_handle__iexact=raw_ident, deleted_at__isnull=True)[:2])
            user = candidates[0] if len(candidates) == 1 else None
        if not user or not user.check_password(password):
            return Response({"detail": "Invalid email/username or password."}, status=status.HTTP_401_UNAUTHORIZED)
        has_active_ban = (
            UserBan.objects.filter(Q(user=user) | Q(target_key=f"u:{user.id}"), is_active=True)
            .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))
            .exists()
        )
        if not user.is_active or has_active_ban:
            return Response({"detail": "Account is suspended or disabled."}, status=status.HTTP_403_FORBIDDEN)

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        actor = ActorContext.from_principal(user)
        record_presence_sync(actor.actor_key, mode="idle")
        _record_security_event(
            user=user,
            event_type="login",
            summary="Signed in with email/password.",
            ip_hash=ip_hash,
        )
        record_activity_sync(
            event_type="user.login",
            category="auth",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            summary="Signed in with email and password.",
        )
        return Response({"tokens": _issue_jwt_pair(user), "actor": _actor_snapshot(actor)})


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        remove_presence_sync(actor.actor_key)
        if getattr(request.user, "is_anonymous_session", False):
            session = request.user.anonymous_session
            session.is_active = False
            session.revoked_at = timezone.now()
            session.save(update_fields=["is_active", "revoked_at"])
            record_activity_sync(
                event_type="user.logout",
                category="auth",
                actor_key=actor.actor_key,
                actor_label=actor.public_alias,
                summary="Anonymous session signed out.",
            )
            return Response({"logged_out": True})

        refresh_raw = request.data.get("refresh")
        if refresh_raw:
            try:
                token = RefreshToken(refresh_raw)
                token.blacklist()
            except Exception:
                pass
        record_activity_sync(
            event_type="user.logout",
            category="auth",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            summary="Registered user logged out.",
        )
        return Response({"logged_out": True})


class GoogleSignInView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        if _is_ip_banned_sync(ip_hash):
            return Response(
                {"detail": "Login restricted due to an active network safety ban."},
                status=status.HTTP_403_FORBIDDEN,
            )
        allowed, _ = RedisRateLimiter.check_sync(f"login:{ip_hash}", limit=60, window_seconds=300)
        if not allowed:
            return Response(
                {"detail": "Too many login attempts. Please wait a few minutes."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        if not settings.GOOGLE_OAUTH_CLIENT_ID:
            return Response(
                {"detail": "Google Sign-In is not configured on this server (missing GOOGLE_OAUTH_CLIENT_ID)."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = GoogleLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_id_token = serializer.validated_data["id_token"]

        try:
            from google.auth.transport import requests as google_requests
            from google.oauth2 import id_token as google_id_token

            idinfo = google_id_token.verify_oauth2_token(
                raw_id_token,
                google_requests.Request(),
                settings.GOOGLE_OAUTH_CLIENT_ID,
            )
        except Exception:
            return Response({"detail": "Invalid Google ID token."}, status=status.HTTP_401_UNAUTHORIZED)

        sub = idinfo.get("sub")
        email = (idinfo.get("email") or "").strip().lower()
        if not sub or not email or not idinfo.get("email_verified", False):
            return Response({"detail": "Verified Google email required."}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(google_sub=sub).first() or User.objects.filter(email__iexact=email).first()
        if user is None:
            user = User.objects.create_user(
                email=email,
                google_sub=sub,
                display_handle=(idinfo.get("name") or email.split("@")[0])[:40],
                is_verified=True,
            )
            UserProfile.objects.create(user=user, display_name=user.display_handle or "Member")
            UserPreferences.objects.create(user=user)
        elif not user.google_sub:
            user.google_sub = sub
            user.is_verified = True
            user.save(update_fields=["google_sub", "is_verified"])

        if user.deleted_at is not None or not user.is_active:
            return Response({"detail": "Account disabled."}, status=status.HTTP_403_FORBIDDEN)

        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        actor = ActorContext.from_principal(user)
        record_presence_sync(actor.actor_key, mode="idle")
        _record_security_event(
            user=user,
            event_type="login",
            summary="Signed in with Google.",
            ip_hash=ip_hash,
        )
        record_activity_sync(
            event_type="user.login",
            category="auth",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            summary="Signed in with Google OAuth.",
        )
        return Response({"tokens": _issue_jwt_pair(user), "actor": _actor_snapshot(actor)})


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = User.objects.filter(email__iexact=email, is_active=True, deleted_at__isnull=True).first()
        debug_token = None
        if user:
            raw_token = generate_opaque_token("rst_")
            user.password_reset_token_hash = hash_token(raw_token)
            user.password_reset_expires_at = timezone.now() + timedelta(minutes=30)
            user.save(update_fields=["password_reset_token_hash", "password_reset_expires_at"])
            send_mail(
                subject="Reset your Spokemint password",
                message=f"Use this one-time password reset token (valid 30 min): {raw_token}",
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
            if settings.DEBUG:
                debug_token = raw_token
        resp = {"detail": "If an account exists for that email, reset instructions were sent."}
        if debug_token:
            resp["debug_reset_token"] = debug_token
        return Response(resp)


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(f"pwd_reset_confirm:{ip_hash}", limit=15, window_seconds=900)
        if not allowed:
            return Response(
                {"detail": "Too many password reset attempts. Please try again later."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token_hash = hash_token(serializer.validated_data["token"])
        user = User.objects.filter(
            password_reset_token_hash=token_hash,
            password_reset_expires_at__gt=timezone.now(),
        ).first()
        if not user:
            return Response({"detail": "Invalid or expired reset token."}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(serializer.validated_data["new_password"])
        user.password_reset_token_hash = ""
        user.password_reset_expires_at = None
        user.save(update_fields=["password", "password_reset_token_hash", "password_reset_expires_at"])
        _record_security_event(
            user=user,
            event_type="password_reset",
            severity="warning",
            summary="Password was reset via one-time recovery token.",
            ip_hash=hash_ip(get_client_ip(request)),
        )
        record_activity_sync(
            event_type="user.password_reset",
            category="auth",
            actor_key=f"u:{user.id}",
            actor_label=user.display_handle or user.email.split("@")[0],
            summary="Password reset completed via recovery token.",
        )
        notify_user_with_preferences(
            user=user,
            pref_key="security_alerts",
            title="Password reset completed",
            body="Your Spokemint password was changed using a recovery token.",
            category="security",
        )
        return Response({"password_reset": True})


class AgeConsentView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = AgeConsentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        actor = ActorContext.from_principal(request.user)
        data = serializer.validated_data

        consent = UserConsent.objects.create(
            user=actor.user,
            anonymous_session=actor.anonymous_session,
            birth_year=data["birth_year"],
            age_attested=True,
            terms_version=settings.CURRENT_TERMS_VERSION,
            privacy_version=settings.CURRENT_PRIVACY_VERSION,
            dpdp_consent=True,
            ip_hash=hash_ip(get_client_ip(request)),
            expires_at=timezone.now() + timedelta(days=settings.AGE_CONSENT_TTL_DAYS),
        )
        return Response(
            {
                "age_eligible": True,
                "eligibility_token_id": str(consent.eligibility_token_id),
                "expires_at": consent.expires_at.isoformat(),
                "actor": _actor_snapshot(actor),
            }
        )


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        return Response(_actor_snapshot(actor))

    def patch(self, request):
        actor = ActorContext.from_principal(request.user)
        profile = actor.get_profile()
        serializer = ProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        record_activity_sync(
            event_type="user.profile_updated",
            category="profile",
            actor_key=actor.actor_key,
            actor_label=profile.display_name or actor.public_alias,
            summary="Updated profile details.",
            metadata={"fields": sorted(list(serializer.validated_data.keys()))},
        )
        return Response(_actor_snapshot(actor))


class PreferencesView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        return Response(PreferencesSerializer(actor.get_preferences()).data)

    def patch(self, request):
        actor = ActorContext.from_principal(request.user)
        prefs = actor.get_preferences()
        serializer = PreferencesSerializer(prefs, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        entitlement = actor.get_premium_entitlement()
        validated = serializer.validated_data
        if validated.get("preferred_gender", "anyone") != "anyone" and not (
            entitlement and entitlement.can_filter_gender
        ):
            return Response(
                {"detail": "Gender matching filters require an active Spokemint Premium subscription."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if validated.get("preferred_country_code", "any") != "any" and not (
            entitlement and entitlement.can_filter_country
        ):
            return Response(
                {"detail": "Country matching filters require an active Spokemint Premium subscription."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if validated.get("preferred_region", "any") != "any" and not (
            entitlement and entitlement.can_filter_region
        ):
            return Response(
                {"detail": "Region matching filters require an active Spokemint Premium subscription."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer.save()
        return Response(_actor_snapshot(actor))


class AccountDeleteView(APIView):
    permission_classes = [IsRegisteredUser]

    def delete(self, request):
        user: User = request.user
        ip_hash = hash_ip(get_client_ip(request))
        AuditLog.objects.create(
            actor_user=user,
            actor_role="user",
            action="user.account_deleted",
            target_type="User",
            target_id=str(user.id),
            ip_hash=ip_hash,
            metadata_json={"retention_days": settings.RETENTION_SESSION_DAYS},
        )
        record_activity_sync(
            event_type="user.deleted",
            category="auth",
            actor_key=f"u:{user.id}",
            actor_label=user.display_handle or "Member",
            summary="Registered user deleted own account.",
        )
        for token in OutstandingToken.objects.filter(user=user):
            try:
                RefreshToken(token.token).blacklist()
            except Exception:
                pass

        user.email = f"deleted+{user.id}@deleted.spokemint.invalid"
        user.display_handle = "Deleted User"
        user.google_sub = None
        user.is_active = False
        user.deleted_at = timezone.now()
        user.set_unusable_password()
        user.save()
        UserProfile.objects.filter(user=user).update(display_name="Deleted", interests=[])
        return Response(
            {
                "deleted": True,
                "safety_metadata_retention_days": settings.RETENTION_SESSION_DAYS,
                "message": (
                    "Your account profile and credentials were deleted. Safety, block, and moderation "
                    f"records are retained for {settings.RETENTION_SESSION_DAYS} days per applicable law."
                ),
            }
        )


class SessionsListView(APIView):
    permission_classes = [IsRegisteredUser]

    def get(self, request):
        tokens = OutstandingToken.objects.filter(user=request.user).order_by("-created_at")[:10]
        return Response(
            {
                "sessions": [
                    {
                        "jti": t.jti,
                        "created_at": t.created_at.isoformat(),
                        "expires_at": t.expires_at.isoformat(),
                    }
                    for t in tokens
                ]
            }
        )


class SessionRevokeAllView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        revoked = 0
        for token in OutstandingToken.objects.filter(user=request.user):
            try:
                RefreshToken(token.token).blacklist()
                revoked += 1
            except Exception:
                pass
        _record_security_event(
            user=request.user,
            event_type="sessions_revoked",
            severity="warning",
            summary=f"Revoked {revoked} active refresh session(s).",
            ip_hash=hash_ip(get_client_ip(request)),
        )
        notify_user_with_preferences(
            user=request.user,
            pref_key="security_alerts",
            title="Active sessions revoked",
            body="All previous refresh tokens for your account were signed out.",
            category="security",
        )
        return Response({"revoked_tokens": revoked})


class ChangePasswordView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user: User = request.user
        if not user.check_password(serializer.validated_data["current_password"]):
            return Response({"detail": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password"])
        _record_security_event(
            user=user,
            event_type="password_changed",
            severity="warning",
            summary="Account password changed from Security Center.",
            ip_hash=hash_ip(get_client_ip(request)),
        )
        record_activity_sync(
            event_type="user.password_changed",
            category="auth",
            actor_key=f"u:{user.id}",
            actor_label=user.display_handle or user.email.split("@")[0],
            summary="User changed account password.",
        )
        notify_user_with_preferences(
            user=user,
            pref_key="security_alerts",
            title="Password updated",
            body="Your Spokemint password was changed successfully.",
            category="security",
        )
        return Response({"changed": True})


class PhoneOTPRequestView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(f"phone_otp:{request.user.id}:{ip_hash}", limit=5, window_seconds=3600)
        if not allowed:
            return Response({"detail": "Too many phone OTP requests. Try again later."}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        raw_phone = "".join(ch for ch in str(request.data.get("phone_number", "")) if ch.isdigit())
        if len(raw_phone) < 8 or len(raw_phone) > 15:
            return Response({"detail": "Provide a valid phone number (8 to 15 digits with country code)."}, status=status.HTTP_400_BAD_REQUEST)

        import json
        otp = f"{secrets.randbelow(900000) + 100000}"
        r = get_sync_redis()
        r.set(
            f"phone_otp:{request.user.id}",
            json.dumps({"otp_hash": hash_token(otp), "phone_hash": hash_ip(raw_phone), "last4": raw_phone[-4:]}),
            ex=600,
        )
        # In local development/staging without an external SMS gateway, expose debug_otp only under DEBUG=True
        if not settings.DEBUG:
            return Response(
                {
                    "sent": False,
                    "detail": "SMS OTP provider is not configured on this server yet. Contact administrators to enable SMS gateway.",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"sent": True, "last4": raw_phone[-4:], "debug_otp": otp})


class PhoneOTPVerifyView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        import json

        ip_hash = hash_ip(get_client_ip(request))
        allowed, _ = RedisRateLimiter.check_sync(
            f"phone_otp_verify:{request.user.id}:{ip_hash}", limit=10, window_seconds=600
        )
        if not allowed:
            return Response(
                {"detail": "Too many OTP verification attempts. Request a new code later."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        otp = str(request.data.get("otp", "")).strip()
        if not otp:
            return Response({"detail": "6-digit verification code is required."}, status=status.HTTP_400_BAD_REQUEST)
        r = get_sync_redis()
        otp_key = f"phone_otp:{request.user.id}"
        raw = r.get(otp_key)
        if not raw:
            return Response({"detail": "OTP expired or not requested."}, status=status.HTTP_400_BAD_REQUEST)
        data = json.loads(raw)
        if data.get("otp_hash") != hash_token(otp):
            attempts = int(data.get("failed_attempts", 0)) + 1
            if attempts >= 5:
                r.delete(otp_key)
                return Response(
                    {"detail": "Maximum verification attempts exceeded. Please request a new OTP."},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            data["failed_attempts"] = attempts
            ttl = max(30, int(r.ttl(otp_key) or 300))
            r.set(otp_key, json.dumps(data), ex=ttl)
            return Response({"detail": "Incorrect OTP code."}, status=status.HTTP_400_BAD_REQUEST)

        r.delete(otp_key)
        verif, _ = UserVerification.objects.get_or_create(user=request.user)
        verif.phone_hash = data["phone_hash"]
        verif.phone_last4 = data["last4"]
        verif.phone_verified = True
        verif.phone_verified_at = timezone.now()
        verif.save()
        _record_security_event(
            user=request.user,
            event_type="phone_verified",
            summary=f"Optional phone contact verified (ending in {data['last4']}).",
            ip_hash=hash_ip(get_client_ip(request)),
        )
        record_activity_sync(
            event_type="user.phone_verified",
            category="auth",
            actor_key=f"u:{request.user.id}",
            actor_label=request.user.display_handle or request.user.email.split("@")[0],
            summary="Phone contact verified via OTP.",
        )
        increment_achievement_sync(f"u:{request.user.id}", "safety_champion", 1, user=request.user)
        qualify_referral_on_verify_sync(request.user)
        return Response({"verified": True, "trust": verif.get_trust_summary()})


class SecurityCenterView(APIView):
    permission_classes = [IsRegisteredUser]

    def get(self, request):
        verif, _ = UserVerification.objects.get_or_create(user=request.user)
        events = SecurityEvent.objects.filter(user=request.user)[:20]
        return Response(
            {
                "trust": verif.get_trust_summary(),
                "events": [
                    {
                        "id": str(ev.id),
                        "event_type": ev.event_type,
                        "severity": ev.severity,
                        "summary": ev.summary,
                        "created_at": ev.created_at.isoformat(),
                    }
                    for ev in events
                ],
            }
        )


class WebSocketTicketView(APIView):
    """Issue a short-lived (35s) single-use opaque ticket for secure WebSocket handshakes."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        import json

        actor = ActorContext.from_principal(request.user)
        ticket = generate_opaque_token("wst_")
        r = get_sync_redis()
        payload = {
            "actor_type": "anonymous" if actor.is_anonymous else "registered",
            "id": str(actor.anonymous_session.id if actor.is_anonymous else actor.user.id),
        }
        r.set(f"ws_ticket:{hash_token(ticket)}", json.dumps(payload), ex=35)
        return Response({"ticket": ticket, "expires_in_seconds": 35})


class AdminMFASetupView(APIView):
    """Provision or enable RFC 6238 TOTP MFA for staff AdminRole holders."""

    permission_classes = [IsRegisteredUser]

    def post(self, request):
        role_obj = AdminRole.objects.filter(user=request.user, is_active=True).first()
        if not role_obj and not request.user.is_staff:
            return Response({"detail": "Staff privileges required."}, status=status.HTTP_403_FORBIDDEN)
        if not role_obj:
            role_obj = AdminRole.objects.create(
                user=request.user,
                role="super_admin" if request.user.is_superuser else "support_agent",
            )
        if not role_obj.mfa_secret:
            role_obj.mfa_secret = generate_totp_secret()
            role_obj.save(update_fields=["mfa_secret"])

        code = str(request.data.get("code", "")).strip()
        if code:
            if not verify_totp_code(role_obj.mfa_secret, code):
                return Response({"detail": "Invalid TOTP verification code."}, status=status.HTTP_400_BAD_REQUEST)
            role_obj.mfa_enabled = True
            role_obj.save(update_fields=["mfa_enabled"])
            get_sync_redis().set(f"admin_mfa_ok:{request.user.id}", "1", ex=43200)
            return Response({"mfa_enabled": True})

        return Response(
            {
                "mfa_enabled": role_obj.mfa_enabled,
                "secret": role_obj.mfa_secret,
                "otpauth_uri": build_otpauth_uri(request.user.email, role_obj.mfa_secret),
            }
        )


class AdminMFAVerifyView(APIView):
    """Verify 6-digit TOTP code for staff sessions when AdminRole.mfa_enabled is True."""

    permission_classes = [IsRegisteredUser]

    def post(self, request):
        role_obj = AdminRole.objects.filter(user=request.user, is_active=True).first()
        if not role_obj or not role_obj.mfa_secret:
            return Response({"detail": "MFA not configured for this staff account."}, status=status.HTTP_400_BAD_REQUEST)
        allowed, _ = RedisRateLimiter.check_sync(f"admin_mfa_try:{request.user.id}", limit=6, window_seconds=300)
        if not allowed:
            return Response(
                {"detail": "Too many MFA attempts. Wait 5 minutes before trying again."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        code = str(request.data.get("code", "")).strip()
        if not verify_totp_code(role_obj.mfa_secret, code):
            return Response({"detail": "Invalid TOTP code."}, status=status.HTTP_401_UNAUTHORIZED)
        get_sync_redis().set(f"admin_mfa_ok:{request.user.id}", "1", ex=43200)
        return Response({"mfa_verified": True, "expires_in_seconds": 43200})
