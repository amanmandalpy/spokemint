from __future__ import annotations

import json
import pytest
from channels.testing import WebsocketCommunicator
from django.utils import timezone

from config.asgi import application
from apps.accounts.actors import ActorContext
from apps.accounts.models import User
from apps.chat.models import ChatParticipant, ChatSession, Message
from apps.community.models import CommunityRoom, FriendRequest, Friendship
from apps.moderation.models import AdminRole, BlockedUser, ModerationCase, UserReport


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_admin_overview_periods_live_users_and_websocket_stream(make_user, api_client):
    from asgiref.sync import sync_to_async

    admin = await sync_to_async(make_user)(email="superops@spokemint.test", is_staff=True)
    admin.is_superuser = True
    await sync_to_async(admin.save)(update_fields=["is_superuser"])
    await sync_to_async(AdminRole.objects.create)(user=admin, role="super_admin")

    alice = await sync_to_async(make_user)(email="live_alice@spokemint.test", country="IN", language="hi")
    bob = await sync_to_async(make_user)(email="live_bob@spokemint.test", country="US", language="en")

    # Verify LoginView updates User.last_login & records activity
    login_a = await sync_to_async(api_client.post)(
        "/api/v1/auth/login/",
        {"email": "live_alice@spokemint.test", "password": "StrongPassword!2026"},
        format="json",
    )
    assert login_a.status_code == 200
    await sync_to_async(alice.refresh_from_db)()
    assert alice.last_login is not None

    # Regular user must be rejected from /ws/admin-live/
    await sync_to_async(api_client.force_authenticate)(user=alice)
    alice_ws_tk = (await sync_to_async(api_client.post)("/api/v1/auth/ws-ticket/", {}, format="json")).json()["ticket"]
    unauth_admin_ws = WebsocketCommunicator(
        application,
        f"/ws/admin-live/?ticket={alice_ws_tk}",
        headers=[(b"origin", b"http://127.0.0.1:3000")],
    )
    ok_unauth, close_code = await unauth_admin_ws.connect()
    assert ok_unauth is False and close_code == 4403

    # Connect Alice & Bob to live chat & match them into a 1-to-1 session
    alice_chat_tk = (await sync_to_async(api_client.post)("/api/v1/auth/ws-ticket/", {}, format="json")).json()["ticket"]
    await sync_to_async(api_client.force_authenticate)(user=bob)
    bob_chat_tk = (await sync_to_async(api_client.post)("/api/v1/auth/ws-ticket/", {}, format="json")).json()["ticket"]

    c_alice = WebsocketCommunicator(application, f"/ws/chat/?ticket={alice_chat_tk}", headers=[(b"origin", b"http://127.0.0.1:3000")])
    c_bob = WebsocketCommunicator(application, f"/ws/chat/?ticket={bob_chat_tk}", headers=[(b"origin", b"http://127.0.0.1:3000")])
    assert (await c_alice.connect())[0] is True
    assert (await c_bob.connect())[0] is True

    await c_alice.send_json_to({"type": "queue.join", "mode": "text", "language": "any", "force_fresh": True})
    await c_bob.send_json_to({"type": "queue.join", "mode": "text", "language": "any", "force_fresh": True})
    for _ in range(10):
        msg = await c_bob.receive_json_from()
        if msg.get("type") == "match.found":
            break

    # Connect Admin to /ws/admin-live/ and verify live snapshot
    await sync_to_async(api_client.force_authenticate)(user=admin)
    admin_ws_tk = (await sync_to_async(api_client.post)("/api/v1/auth/ws-ticket/", {}, format="json")).json()["ticket"]
    admin_ws = WebsocketCommunicator(application, f"/ws/admin-live/?ticket={admin_ws_tk}", headers=[(b"origin", b"http://127.0.0.1:3000")])
    ok_admin, _ = await admin_ws.connect()
    assert ok_admin is True
    snap = await admin_ws.receive_json_from()
    assert snap["type"] == "admin.live_snapshot"
    assert snap["online_count"] >= 2
    assert snap["active_one_to_one_connections"] >= 1

    # Overview periods (daily, weekly, monthly, yearly)
    for period in ("daily", "weekly", "monthly", "yearly"):
        ov = await sync_to_async(api_client.get)(f"/api/v1/admin-ops/overview/?period={period}")
        assert ov.status_code == 200
        assert ov.data["period"] == period
        assert ov.data["metrics"]["registered_users"] >= 3
        assert ov.data["metrics"]["online_users"] >= 2
        assert len(ov.data["growth_series"]) > 0

    # Live users REST snapshot
    lv = await sync_to_async(api_client.get)("/api/v1/admin-ops/live-users/")
    assert lv.status_code == 200
    assert lv.data["summary"]["online_registered"] >= 2
    assert lv.data["summary"]["active_one_to_one_sessions"] >= 1
    assert any(u["email"] == "live_alice@spokemint.test" for u in lv.data["live_users"])

    await admin_ws.disconnect()
    await c_alice.disconnect()
    await c_bob.disconnect()


@pytest.mark.django_db
def test_admin_users_search_lifecycle_suspend_restore_csv_and_delete(make_user, api_client):
    admin = make_user(email="usermgr@spokemint.test", is_staff=True)
    admin.is_superuser = True
    admin.save(update_fields=["is_superuser"])
    AdminRole.objects.create(user=admin, role="super_admin")

    target = make_user(email="target_user@spokemint.test", country="IN", language="hi")
    today_str = timezone.localtime(timezone.now()).strftime("%Y-%m-%d")

    api_client.force_authenticate(user=admin)
    search_resp = api_client.get(f"/api/v1/admin-ops/users/?q=target_user&status=verified&date_from={today_str}")
    assert search_resp.status_code == 200
    assert search_resp.data["total"] == 1
    assert search_resp.data["users"][0]["email"] == "target_user@spokemint.test"

    detail_resp = api_client.get(f"/api/v1/admin-ops/users/{target.id}/")
    assert detail_resp.status_code == 200
    assert detail_resp.data["user"]["profile"]["country_code"] == "IN"
    assert "connection_stats" in detail_resp.data["user"]

    # Suspend requires valid reason
    bad_susp = api_client.post(f"/api/v1/admin-ops/users/{target.id}/action/", {"action": "suspend", "reason": "x"}, format="json")
    assert bad_susp.status_code == 400

    susp = api_client.post(
        f"/api/v1/admin-ops/users/{target.id}/action/",
        {"action": "suspend", "reason": "Automated abuse verification check", "duration_hours": 24},
        format="json",
    )
    assert susp.status_code == 200
    assert susp.data["is_active"] is False

    # Verify suspended account is blocked on login
    guest_client = api_client.__class__()
    blocked_login = guest_client.post(
        "/api/v1/auth/login/",
        {"email": "target_user@spokemint.test", "password": "StrongPassword!2026"},
        format="json",
    )
    assert blocked_login.status_code == 403

    # Restore account lifts ban and permits login again
    rest = api_client.post(f"/api/v1/admin-ops/users/{target.id}/action/", {"action": "restore"}, format="json")
    assert rest.status_code == 200
    assert rest.data["is_active"] is True
    ok_login = guest_client.post(
        "/api/v1/auth/login/",
        {"email": "target_user@spokemint.test", "password": "StrongPassword!2026"},
        format="json",
    )
    assert ok_login.status_code == 200

    # Export CSV
    csv_resp = api_client.get("/api/v1/admin-ops/users/?export=csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp["Content-Type"]
    assert "target_user@spokemint.test" in csv_resp.content.decode("utf-8")

    # Delete requires confirm=true
    no_conf = api_client.delete(f"/api/v1/admin-ops/users/{target.id}/", {}, format="json")
    assert no_conf.status_code == 400
    del_ok = api_client.delete(
        f"/api/v1/admin-ops/users/{target.id}/",
        {"confirm": True, "reason": "Verified test deletion"},
        format="json",
    )
    assert del_ok.status_code == 200
    target.refresh_from_db()
    assert target.deleted_at is not None and target.is_active is False


@pytest.mark.django_db
def test_admin_connections_privacy_and_moderation(make_user, api_client):
    mod = make_user(email="connmod@spokemint.test", is_staff=True)
    AdminRole.objects.create(user=mod, role="moderator")

    u1 = make_user(email="conn_u1@spokemint.test")
    u2 = make_user(email="conn_u2@spokemint.test")
    ak1 = ActorContext.from_principal(u1).actor_key
    ak2 = ActorContext.from_principal(u2).actor_key

    sess = ChatSession.objects.create(mode="video", status="active")
    ChatParticipant.objects.create(session=sess, actor_key=ak1, user=u1, role="caller", public_alias="U1")
    ChatParticipant.objects.create(session=sess, actor_key=ak2, user=u2, role="callee", public_alias="U2")
    secret_text = "ULTRA_SECRET_PRIVATE_CHAT_BODY_NEVER_SHOW"
    Message.objects.create(session=sess, sender_key=ak1, body=secret_text)

    FriendRequest.objects.create(from_key=ak1, to_key=ak2, from_user=u1, to_user=u2, from_alias="U1", to_alias="U2", status="pending")
    pair_key, a_k, b_k = Friendship.canonical_pair(ak1, ak2)
    Friendship.objects.create(pair_key=pair_key, user_a_key=a_k, user_b_key=b_k, alias_a="U1", alias_b="U2")
    BlockedUser.objects.create(blocker_key=ak1, blocked_key=ak2, blocker_user=u1, blocked_user=u2, reason="spam")
    rep = UserReport.objects.create(session=sess, reporter_key=ak1, reported_key=ak2, category="harassment", risk_score=65)
    ModerationCase.objects.create(report=rep, target_key=ak2, target_user=u2, priority="medium", status="open")

    api_client.force_authenticate(user=mod)
    conn_resp = api_client.get("/api/v1/admin-ops/connections/?days=30")
    assert conn_resp.status_code == 200
    serialized = json.dumps(conn_resp.data)
    assert secret_text not in serialized
    assert conn_resp.data["summary"]["active_one_to_one_sessions"] == 1
    assert conn_resp.data["summary"]["pending_requests"] == 1
    assert conn_resp.data["summary"]["total_friendships"] == 1
    assert conn_resp.data["summary"]["total_blocks"] == 1

    end_resp = api_client.post(
        f"/api/v1/admin-ops/connections/{sess.id}/moderate/",
        {"action": "end_session", "reason": "Investigated harassment report"},
        format="json",
    )
    assert end_resp.status_code == 200
    sess.refresh_from_db()
    assert sess.status == "ended" and sess.end_reason == "moderation"


@pytest.mark.django_db
def test_website_telemetry_analytics_activity_feed_and_rbac(make_user, api_client):
    finance = make_user(email="financeonly@spokemint.test", is_staff=True)
    AdminRole.objects.create(user=finance, role="finance_admin")
    regular = make_user(email="plainuser@spokemint.test")

    # Public telemetry hits (desktop search visit + single-hit mobile social bounce)
    h1 = api_client.post(
        "/api/v1/core/telemetry/visit/",
        {"visit_key": "vk_desktop_1", "path": "/", "referrer": "https://www.google.com/search?q=spokemint", "duration_delta_s": 0, "is_pageview": True},
        format="json",
        HTTP_USER_AGENT="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36",
        HTTP_CF_IPCOUNTRY="IN",
    )
    assert h1.status_code == 202
    h2 = api_client.post(
        "/api/v1/core/telemetry/visit/",
        {"visit_key": "vk_desktop_1", "path": "/chat", "referrer": "", "duration_delta_s": 42, "is_pageview": True},
        format="json",
        HTTP_USER_AGENT="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36",
    )
    assert h2.status_code == 202
    h3 = api_client.post(
        "/api/v1/core/telemetry/visit/",
        {"visit_key": "vk_mobile_bounce", "path": "/about", "referrer": "https://x.com/spokemint", "duration_delta_s": 2, "is_pageview": True},
        format="json",
        HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1",
        HTTP_CF_IPCOUNTRY="US",
    )
    assert h3.status_code == 202

    # Regular user is forbidden from admin portal endpoints
    api_client.force_authenticate(user=regular)
    assert api_client.get("/api/v1/admin-ops/live-users/").status_code == 403
    assert api_client.get("/api/v1/admin-ops/website-analytics/").status_code == 403
    assert api_client.get("/api/v1/admin-ops/activities/").status_code == 403

    # Finance admin can view analytics & overview, but is blocked from user suspension
    api_client.force_authenticate(user=finance)
    assert api_client.post(f"/api/v1/admin-ops/users/{regular.id}/action/", {"action": "suspend", "reason": "test"}, format="json").status_code == 403

    wa = api_client.get("/api/v1/admin-ops/website-analytics/?days=30")
    assert wa.status_code == 200
    assert wa.data["summary"]["total_visits"] == 2
    assert wa.data["summary"]["total_page_views"] == 3
    assert wa.data["summary"]["bounce_rate_pct"] == 50.0
    assert any(d["label"] == "desktop" for d in wa.data["devices"])
    assert any(b["label"] == "Chrome" for b in wa.data["browsers"])
    assert any(s["label"] == "search" for s in wa.data["traffic_sources"])

    # Activity feed + CSV
    api_client.force_authenticate(user=regular)
    api_client.patch("/api/v1/auth/me/", {"bio": "Hello world"}, format="json")
    api_client.force_authenticate(user=finance)
    act = api_client.get("/api/v1/admin-ops/activities/?category=profile")
    assert act.status_code == 200
    assert any(ev["event_type"] == "user.profile_updated" for ev in act.data["events"])
    act_csv = api_client.get("/api/v1/admin-ops/activities/?export=csv")
    assert act_csv.status_code == 200 and "text/csv" in act_csv["Content-Type"]
