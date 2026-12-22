from __future__ import annotations

from unittest.mock import patch
import pytest
from channels.testing import WebsocketCommunicator
from django.core.management import call_command
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.actors import ActorContext
from apps.accounts.models import UserConsent
from apps.chat.translation import detect_language_script
from apps.community.models import Friendship, ReferralProfile
from apps.core.models import SupportTicket
from apps.matchmaking.engine import MatchmakingEngine
from config.asgi import application


@pytest.mark.django_db
def test_translation_script_detection_provider_fallback_and_cache(make_user, settings):
    user = make_user(email="tr_tester@spokemint.test")
    client = APIClient()
    client.force_authenticate(user=user)

    assert detect_language_script("नमस्ते दोस्त, कैसे हो?") == "hi"
    assert detect_language_script("مرحبا صديقي") == "ar"
    assert detect_language_script("こんにちは世界") == "ja"
    assert detect_language_script("안녕하세요") == "ko"
    assert detect_language_script("Привет друг") == "ru"

    # Unconfigured provider returns honest 503 with accurate language detection
    settings.TRANSLATION_PROVIDER = "none"
    res_unconf = client.post("/api/v1/chat/translate/", {"body": "नमस्ते दोस्त", "target_lang": "en"}, format="json")
    assert res_unconf.status_code == 503
    assert res_unconf.data["detected_language"] == "hi"
    assert res_unconf.data["fallback_used"] is True

    # Configured provider translates and caches via Redis without repeating outbound call
    settings.TRANSLATION_PROVIDER = "libretranslate"
    settings.LIBRETRANSLATE_URL = "https://libre.example"
    with patch("apps.chat.translation.requests.post") as mock_post:
        mock_post.return_value.status_code = 200
        mock_post.return_value.json.return_value = {"translatedText": "Hello friend"}
        r1 = client.post("/api/v1/chat/translate/", {"body": "नमस्ते दोस्त", "target_lang": "en"}, format="json")
        r2 = client.post("/api/v1/chat/translate/", {"body": "नमस्ते दोस्त", "target_lang": "en"}, format="json")
        assert r1.status_code == 200 and r1.data["translated_text"] == "Hello friend"
        assert r2.status_code == 200 and r2.data["cached"] is True
        assert mock_post.call_count == 1

    # Auto provider seamlessly uses MyMemory when LibreTranslate/DeepL keys are absent
    settings.TRANSLATION_PROVIDER = "auto"
    settings.LIBRETRANSLATE_URL = ""
    settings.DEEPL_API_KEY = ""
    with patch("apps.chat.translation.requests.get") as mock_get:
        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "responseStatus": 200,
            "responseData": {"translatedText": "हैलो दोस्त"},
        }
        r_auto = client.post("/api/v1/chat/translate/", {"body": "Hello friend", "target_lang": "hi"}, format="json")
        assert r_auto.status_code == 200
        assert r_auto.data["provider"] == "mymemory"
        assert r_auto.data["translated_text"] == "हैलो दोस्त"


@pytest.mark.django_db
def test_ai_starters_categories_and_discovery_privacy(make_user):
    from django.utils import timezone
    from datetime import timedelta

    u1 = make_user(email="disc1@spokemint.test", language="en")
    u2 = make_user(email="disc2@spokemint.test", language="es")

    for u in (u1, u2):
        UserConsent.objects.create(
            user=u,
            birth_year=1996,
            age_attested=True,
            dpdp_consent=True,
            terms_version="2026.12",
            privacy_version="2026.12",
            expires_at=timezone.now() + timedelta(days=30),
        )

    c1 = APIClient()
    c1.force_authenticate(user=u1)
    # Icebreakers never auto-send and respect category & shared interests
    ice = c1.get("/api/v1/chat/icebreakers/?category=travel&interests=travel,music&refresh=1")
    assert ice.status_code == 200
    assert ice.data["auto_send_enabled"] is False
    assert len(ice.data["suggestions"]) >= 3

    # Privacy controls hide country & pause friend requests
    patch_prof = c1.patch(
        "/api/v1/auth/me/",
        {
            "country_code": "IN",
            "country_visibility": "hidden",
            "bio": "Love languages and travel",
            "avatar_key": "orbit",
            "interests": ["travel", "language_learning"],
        },
        format="json",
    )
    assert patch_prof.status_code == 200
    assert patch_prof.data["profile"]["country_visibility"] == "hidden"

    c2 = APIClient()
    c2.force_authenticate(user=u2)
    c2.patch("/api/v1/auth/me/", {"interests": ["travel", "language_learning"], "language_code": "es"}, format="json")

    from asgiref.sync import async_to_sync

    async_to_sync(MatchmakingEngine.join_queue)(
        ActorContext.from_principal(u1), {"mode": "text", "language": "any", "discovery_mode": "language_exchange"}
    )
    outcome, err = async_to_sync(MatchmakingEngine.join_queue)(
        ActorContext.from_principal(u2), {"mode": "text", "language": "any", "discovery_mode": "language_exchange"}
    )
    assert err is None and outcome and outcome.matched is True
    # u1 joined first (callee), u2 joined second (caller) -> caller_payload['peer'] is u1
    assert outcome.caller_payload["peer"]["country"] == "HIDDEN"
    assert "travel" in outcome.caller_payload["peer"]["shared_interests"]


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_reconnect_recovery_and_topic_room_ws(make_user):
    from asgiref.sync import sync_to_async
    from datetime import timedelta
    from django.utils import timezone

    await sync_to_async(call_command)("seed_initial_data")

    u1 = await sync_to_async(make_user)(email="rec1@spokemint.test", language="en")
    u2 = await sync_to_async(make_user)(email="rec2@spokemint.test", language="en")
    for u in (u1, u2):
        await sync_to_async(UserConsent.objects.create)(
            user=u,
            birth_year=1995,
            age_attested=True,
            dpdp_consent=True,
            terms_version="2026.12",
            privacy_version="2026.12",
            expires_at=timezone.now() + timedelta(days=30),
        )

    t1 = str(AccessToken.for_user(u1))
    t2 = str(AccessToken.for_user(u2))

    # Connect with recovery=1
    w1 = WebsocketCommunicator(application, f"/ws/chat/?token={t1}&recovery=1")
    w2 = WebsocketCommunicator(application, f"/ws/chat/?token={t2}&recovery=1")
    ok1, _ = await w1.connect()
    ok2, _ = await w2.connect()
    assert ok1 and ok2

    await w1.receive_json_from()  # presence
    await w2.receive_json_from()  # presence
    await w1.receive_json_from()  # presence broadcast

    await w1.send_json_to({"type": "queue.join", "mode": "text"})
    await w1.receive_json_from()
    await w2.send_json_to({"type": "queue.join", "mode": "text"})
    m2 = await w2.receive_json_from()
    m1 = await w1.receive_json_from()
    assert m1["type"] == "match.found"
    sid = m1["session_id"]

    # Peer 1 drops unexpectedly -> Peer 2 receives peer_reconnecting grace notice
    async def _recv_event(comm):
        while True:
            msg = await comm.receive_json_from()
            if msg.get("type") != "presence.stats":
                return msg

    await w1.disconnect()
    rc2 = await _recv_event(w2)
    assert rc2["type"] == "session.peer_reconnecting"
    assert rc2["session_id"] == sid

    # Peer 1 reconnects and resumes same session!
    w1_resumed = WebsocketCommunicator(application, f"/ws/chat/?token={t1}&recovery=1")
    ok1r, _ = await w1_resumed.connect()
    assert ok1r
    await w1_resumed.receive_json_from()  # presence
    await w1_resumed.send_json_to({"type": "session.resume", "session_id": sid})
    r1_msg = await _recv_event(w1_resumed)
    r2_msg = await _recv_event(w2)
    assert r1_msg["type"] == "session.resumed"
    assert r2_msg["type"] == "session.resumed"
    await w1_resumed.send_json_to({"type": "chat.end"})
    await w1_resumed.disconnect()
    await w2.disconnect()

    # Community Topic Room WebSocket test
    rm_ws = WebsocketCommunicator(application, f"/ws/room/tech-discussions/?token={t1}")
    rm_ok, _ = await rm_ws.connect()
    assert rm_ok
    pres = await rm_ws.receive_json_from()
    assert pres["type"] == "room.presence"
    await rm_ws.send_json_to({"type": "room.message", "body": "Hello builders!"})
    msg = await rm_ws.receive_json_from()
    assert msg["type"] == "room.message" and msg["body"] == "Hello builders!"
    await rm_ws.disconnect()


@pytest.mark.django_db
def test_friends_achievements_referrals_verification_feedback_support_and_analytics(make_user, settings):
    from apps.moderation.models import AdminRole
    settings.DEBUG = True
    referrer = make_user(email="ref_owner@spokemint.test")
    c_ref = APIClient()
    c_ref.force_authenticate(user=referrer)

    # Get referrer code
    rdash = c_ref.get("/api/v1/community/referrals/")
    assert rdash.status_code == 200
    ref_code = rdash.data["code"]

    # New user registers using ref_code
    c_anon = APIClient()
    reg = c_anon.post(
        "/api/v1/auth/register/",
        {
            "email": "referred_friend@spokemint.test",
            "password": "SuperStrongPass!9876",
            "display_handle": "FriendOne",
            "referral_code": ref_code,
        },
        format="json",
        REMOTE_ADDR="203.0.113.55",
    )
    assert reg.status_code == 201
    verify_tok = reg.data["debug_verification_token"]

    # Before email verification, referrer still has 0 qualified invites
    assert ReferralProfile.objects.get(user=referrer).qualified_invites == 0

    # Verify referred user's email -> qualifies referral & awards +5 matching credits!
    ver = c_anon.post("/api/v1/auth/verify-email/", {"token": verify_tok}, format="json")
    assert ver.status_code == 200
    prof = ReferralProfile.objects.get(user=referrer)
    assert prof.qualified_invites == 1
    assert prof.matching_credits == 5

    # Phone OTP optional verification + clear disclaimer
    otp_req = c_ref.post("/api/v1/auth/phone/request-otp/", {"phone_number": "+919876543210"}, format="json")
    assert otp_req.status_code == 200
    otp_ver = c_ref.post("/api/v1/auth/phone/verify-otp/", {"otp": otp_req.data["debug_otp"]}, format="json")
    assert otp_ver.status_code == 200
    assert otp_ver.data["trust"]["phone_verified"] is True
    assert "not government identity verification" in otp_ver.data["trust"]["trust_disclaimer"].lower()

    # Password change + Security center timeline
    ch_pw = c_ref.post(
        "/api/v1/auth/password/change/",
        {"current_password": "StrongPassword!2026", "new_password": "EvenStrongerPass!999"},
        format="json",
    )
    assert ch_pw.status_code == 200
    sec = c_ref.get("/api/v1/auth/security-events/")
    assert sec.status_code == 200
    assert any(e["event_type"] == "password_changed" for e in sec.data["events"])

    # Matchmaker session -> Friends mutual request -> Quality metric -> Feedback
    from apps.accounts.models import User
    from asgiref.sync import async_to_sync
    from django.utils import timezone
    from datetime import timedelta

    referred_user = User.objects.get(email="referred_friend@spokemint.test")
    for u in (referrer, referred_user):
        UserConsent.objects.create(
            user=u,
            birth_year=1994,
            age_attested=True,
            dpdp_consent=True,
            terms_version="2026.12",
            privacy_version="2026.12",
            expires_at=timezone.now() + timedelta(days=30),
        )
    async_to_sync(MatchmakingEngine.join_queue)(ActorContext.from_principal(referrer), {"mode": "video"})
    match, _ = async_to_sync(MatchmakingEngine.join_queue)(ActorContext.from_principal(referred_user), {"mode": "video"})
    sid = match.session_id

    c_friend = APIClient()
    c_friend.force_authenticate(user=referred_user)

    # Quality metric + feedback
    qm = c_ref.post(
        "/api/v1/chat/quality-metrics/",
        {"session_id": sid, "rtt_ms": 42, "packet_loss_pct": 0.2, "connection_status": "excellent"},
        format="json",
    )
    assert qm.status_code == 201

    fb = c_ref.post(
        "/api/v1/chat/feedback/",
        {"session_id": sid, "connection_quality": 5, "match_relevance": 5, "ease_of_use": 5, "safety_experience": 5},
        format="json",
    )
    assert fb.status_code == 201

    # Mutual friend request -> accept -> invite
    fr = c_ref.post("/api/v1/community/friends/request/", {"session_id": sid}, format="json")
    assert fr.status_code == 201
    req_id = fr.data["request_id"]
    acc = c_friend.post(f"/api/v1/community/friends/requests/{req_id}/respond/", {"action": "accept"}, format="json")
    assert acc.status_code == 200 and acc.data["status"] == "accepted"
    assert Friendship.objects.count() == 1

    # Support ticket submission & status page
    st_pub = APIClient().get("/api/v1/core/status/")
    assert st_pub.status_code == 200 and st_pub.data["overall_status"] == "operational"
    tk_res = c_ref.post(
        "/api/v1/core/support-tickets/",
        {"category": "technical", "subject": "Audio test", "message": "Checking headset routing in video mode."},
        format="json",
    )
    assert tk_res.status_code == 201
    assert SupportTicket.objects.filter(ticket_code=tk_res.data["ticket_code"]).exists()

    # Smart Admin Analytics + CSV Export
    admin_user = make_user(email="ops_analytics@spokemint.test", is_staff=True)
    AdminRole.objects.create(user=admin_user, role="super_admin")
    c_admin = APIClient()
    c_admin.force_authenticate(user=admin_user)
    ana = c_admin.get("/api/v1/admin-ops/analytics/?days=30")
    assert ana.status_code == 200
    assert "user_analytics" in ana.data and "communication_analytics" in ana.data
    csv_res = c_admin.get("/api/v1/admin-ops/analytics/?days=30&export=csv")
    assert csv_res.status_code == 200 and "text/csv" in csv_res["Content-Type"]
