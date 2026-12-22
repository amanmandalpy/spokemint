from datetime import timedelta
import pytest
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import AnonymousSession, User, UserConsent, UserPreferences, UserProfile
from apps.core.redis_client import reset_redis_for_tests
from apps.core.security import generate_opaque_token, hash_ip, hash_token
from apps.subscriptions.models import PremiumEntitlement, Subscription


@pytest.fixture(autouse=True)
def _reset_redis_state():
    reset_redis_for_tests()
    yield
    reset_redis_for_tests()


@pytest.fixture
def seeded_db(db):
    call_command("seed_initial_data")
    return True


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def make_anon(seeded_db):
    def _create(country="IN", language="en", gender="unspecified", age_consent=True):
        raw_token = generate_opaque_token("anon_")
        public_id = f"gst_{raw_token[-12:]}"
        session = AnonymousSession.objects.create(
            public_id=public_id,
            token_hash=hash_token(raw_token),
            ip_hash=hash_ip("127.0.0.1"),
            country_code=country,
            language_code=language,
            expires_at=timezone.now() + timedelta(hours=24),
        )
        UserProfile.objects.create(
            anonymous_session=session,
            display_name=f"Guest-{public_id[-4:]}",
            declared_gender=gender,
            country_code=country,
            language_code=language,
        )
        UserPreferences.objects.create(
            anonymous_session=session,
            preferred_language_code=language,
        )
        if age_consent:
            UserConsent.objects.create(
                anonymous_session=session,
                birth_year=1998,
                age_attested=True,
                terms_version="2026.12",
                privacy_version="2026.12",
                dpdp_consent=True,
                expires_at=timezone.now() + timedelta(days=30),
            )
        return session, raw_token

    return _create


@pytest.fixture
def make_user(seeded_db):
    def _create(email="alice@example.com", password="StrongPassword!2026", country="US", language="en", gender="female", age_consent=True, is_staff=False):
        user = User.objects.create_user(
            email=email,
            password=password,
            display_handle=email.split("@")[0],
            is_verified=True,
            is_staff=is_staff,
        )
        UserProfile.objects.create(
            user=user,
            display_name=user.display_handle,
            declared_gender=gender,
            country_code=country,
            language_code=language,
        )
        UserPreferences.objects.create(user=user, preferred_language_code=language)
        if age_consent:
            UserConsent.objects.create(
                user=user,
                birth_year=1996,
                age_attested=True,
                terms_version="2026.12",
                privacy_version="2026.12",
                dpdp_consent=True,
                expires_at=timezone.now() + timedelta(days=30),
            )
        return user

    return _create


@pytest.fixture
def grant_premium():
    def _grant(*, user=None, anonymous_session=None, plan_code="monthly"):
        now = timezone.now()
        exp = now + timedelta(days=30)
        sub = Subscription.objects.create(
            user=user,
            anonymous_session=anonymous_session,
            plan_code=plan_code,
            status="active",
            starts_at=now,
            expires_at=exp,
        )
        ent = PremiumEntitlement.objects.create(
            subscription=sub,
            user=user,
            anonymous_session=anonymous_session,
            can_filter_gender=True,
            can_filter_country=True,
            can_filter_region=True,
            has_priority_matching=True,
            is_ad_free=True,
            has_premium_badge=True,
            valid_until=exp,
        )
        return sub, ent

    return _grant
