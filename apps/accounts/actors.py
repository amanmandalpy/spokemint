from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from django.utils import timezone

from apps.accounts.models import AnonymousSession, User, UserConsent, UserPreferences, UserProfile


@dataclass
class ActorContext:
    actor_key: str
    is_anonymous: bool
    user: Optional[User]
    anonymous_session: Optional[AnonymousSession]
    public_alias: str

    @classmethod
    def from_principal(cls, principal) -> "ActorContext":
        if isinstance(principal, User):
            profile = getattr(principal, "profile", None)
            alias = profile.display_name if profile else (principal.display_handle or "Member")
            return cls(
                actor_key=f"u:{principal.id}",
                is_anonymous=False,
                user=principal,
                anonymous_session=None,
                public_alias=alias,
            )
        session = getattr(principal, "anonymous_session", None)
        if session is not None:
            profile = getattr(session, "profile", None)
            alias = profile.display_name if profile else f"Guest-{session.public_id[-4:].upper()}"
            return cls(
                actor_key=f"a:{session.id}",
                is_anonymous=True,
                user=None,
                anonymous_session=session,
                public_alias=alias,
            )
        raise ValueError("Unsupported principal")

    def get_profile(self) -> UserProfile:
        if self.user is not None:
            profile, _ = UserProfile.objects.get_or_create(
                user=self.user,
                defaults={
                    "display_name": self.user.display_handle or "Member",
                    "country_code": "US",
                    "language_code": "en",
                },
            )
            return profile
        profile, _ = UserProfile.objects.get_or_create(
            anonymous_session=self.anonymous_session,
            defaults={
                "display_name": f"Guest-{self.anonymous_session.public_id[-4:].upper()}",
                "country_code": self.anonymous_session.country_code,
                "language_code": self.anonymous_session.language_code,
            },
        )
        return profile

    def get_preferences(self) -> UserPreferences:
        if self.user is not None:
            prefs, _ = UserPreferences.objects.get_or_create(user=self.user)
            return prefs
        prefs, _ = UserPreferences.objects.get_or_create(anonymous_session=self.anonymous_session)
        return prefs

    def has_valid_age_consent(self) -> bool:
        qs = UserConsent.objects.filter(
            age_attested=True,
            dpdp_consent=True,
            expires_at__gt=timezone.now(),
        )
        if self.user is not None:
            consent = qs.filter(user=self.user).order_by("-consented_at").first()
        else:
            consent = qs.filter(anonymous_session=self.anonymous_session).order_by("-consented_at").first()
        return bool(consent and consent.is_valid_adult())

    def get_premium_entitlement(self):
        from apps.subscriptions.models import PremiumEntitlement

        now = timezone.now()
        qs = PremiumEntitlement.objects.filter(valid_until__gt=now)
        if self.user is not None:
            return qs.filter(user=self.user).order_by("-valid_until").first()
        return qs.filter(anonymous_session=self.anonymous_session).order_by("-valid_until").first()

    def is_premium(self) -> bool:
        return self.get_premium_entitlement() is not None
