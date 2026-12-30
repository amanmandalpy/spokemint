import pytest
from django.core import mail
from django.utils import timezone
from apps.accounts.models import AnonymousSession, User
from apps.core.security import hash_token


@pytest.mark.django_db
def test_anonymous_session_creation_and_token_hashing(api_client, seeded_db):
    resp = api_client.post(
        "/api/v1/auth/anonymous/",
        {"country_code": "IN", "language_code": "hi"},
        format="json",
    )
    assert resp.status_code == 201
    data = resp.json()
    raw_token = data["anonymous_token"]
    assert raw_token.startswith("anon_")
    assert data["actor"]["actor_type"] == "anonymous"
    assert data["actor"]["public_id"].startswith("gst_")
    assert data["actor"]["age_eligible"] is False

    # DB must only store hashed token, never raw token
    session = AnonymousSession.objects.get(public_id=data["actor"]["public_id"])
    assert session.token_hash == hash_token(raw_token)
    assert str(session.id) not in data["actor"]["public_id"]

    # Security headers attached
    assert resp["X-Content-Type-Options"] == "nosniff"
    assert resp["X-Frame-Options"] == "DENY"


@pytest.mark.django_db
def test_age_gate_blocks_underage_and_approves_adult(api_client, make_anon):
    _, raw_token = make_anon(age_consent=False)
    api_client.credentials(HTTP_X_ANONYMOUS_TOKEN=raw_token)

    minor_year = timezone.now().year - 16
    resp_minor = api_client.post(
        "/api/v1/auth/age-consent/",
        {
            "birth_year": minor_year,
            "accepted_terms": True,
            "accepted_privacy": True,
            "dpdp_consent": True,
        },
        format="json",
    )
    assert resp_minor.status_code == 400

    adult_year = timezone.now().year - 23
    resp_adult = api_client.post(
        "/api/v1/auth/age-consent/",
        {
            "birth_year": adult_year,
            "accepted_terms": True,
            "accepted_privacy": True,
            "dpdp_consent": True,
        },
        format="json",
    )
    assert resp_adult.status_code == 200
    assert resp_adult.json()["age_eligible"] is True


@pytest.mark.django_db
def test_register_verify_login_preferences_and_account_deletion(api_client, seeded_db, grant_premium):
    reg = api_client.post(
        "/api/v1/auth/register/",
        {
            "email": "neha@spokemint.test",
            "password": "VeryStrongPass!987",
            "display_handle": "NehaK",
            "country_code": "IN",
            "language_code": "hi",
        },
        format="json",
    )
    assert reg.status_code == 201
    access = reg.json()["tokens"]["access"]
    refresh = reg.json()["tokens"]["refresh"]
    assert len(mail.outbox) == 1
    verify_tok = mail.outbox[0].body.split("token: ")[-1].strip()

    v_resp = api_client.post("/api/v1/auth/verify-email/", {"token": verify_tok}, format="json")
    assert v_resp.status_code == 200
    assert v_resp.json()["verified"] is True

    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    # Free tier cannot set gender/country filters
    free_pref = api_client.patch(
        "/api/v1/auth/preferences/",
        {"preferred_gender": "female"},
        format="json",
    )
    assert free_pref.status_code == 403

    user = User.objects.get(email="neha@spokemint.test")
    grant_premium(user=user)
    prem_pref = api_client.patch(
        "/api/v1/auth/preferences/",
        {"preferred_gender": "female", "preferred_country_code": "IN"},
        format="json",
    )
    assert prem_pref.status_code == 200
    assert prem_pref.json()["preferences"]["preferred_country_code"] == "IN"

    # Account deletion anonymizes PII and blacklists tokens
    del_resp = api_client.delete("/api/v1/auth/me/delete/")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True

    user.refresh_from_db()
    assert user.is_active is False
    assert user.deleted_at is not None
    assert "neha@spokemint.test" not in user.email

    # Refresh token must be rejected after deletion
    ref_resp = api_client.post("/api/v1/auth/refresh/", {"refresh": refresh}, format="json")
    assert ref_resp.status_code in (401, 403)


@pytest.mark.django_db
def test_register_transfers_valid_anon_adult_consent_and_surfaces_validation_errors(api_client, make_anon):
    _, anon_token = make_anon(age_consent=True)
    api_client.credentials(HTTP_X_ANONYMOUS_TOKEN=anon_token)
    reg = api_client.post(
        "/api/v1/auth/register/",
        {
            "email": "consent_carry@spokemint.test",
            "password": "StrongPassword!2026",
            "display_handle": "CarryUser",
            "country_code": "IN",
            "language_code": "en",
        },
        format="json",
    )
    assert reg.status_code == 201
    assert reg.json()["actor"]["actor_type"] == "registered"
    assert reg.json()["actor"]["age_eligible"] is True

    # Duplicate email returns specific error message, not generic "Request failed."
    api_client.credentials()
    dup = api_client.post(
        "/api/v1/auth/register/",
        {
            "email": "consent_carry@spokemint.test",
            "password": "StrongPassword!2026",
            "display_handle": "DupUser",
        },
        format="json",
    )
    assert dup.status_code == 400
    assert "already exists" in dup.json()["error"]["message"].lower()
