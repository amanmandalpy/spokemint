import pytest
from channels.testing import WebsocketCommunicator
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.actors import ActorContext
from apps.chat.models import ChatSession, Message
from apps.matchmaking.engine import MatchmakingEngine
from config.asgi import application


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_matchmaking_prevents_self_duplicate_and_respects_filters(
    make_anon, grant_premium
):
    from asgiref.sync import sync_to_async

    s1, _ = await sync_to_async(make_anon)(country="IN", language="hi", gender="male")
    s2, _ = await sync_to_async(make_anon)(country="US", language="en", gender="female")
    s3, _ = await sync_to_async(make_anon)(country="IN", language="hi", gender="female")

    await sync_to_async(grant_premium)(anonymous_session=s1)

    a1 = await sync_to_async(ActorContext.from_principal)(
        type("P", (), {"anonymous_session": s1})()
    )
    a2 = await sync_to_async(ActorContext.from_principal)(
        type("P", (), {"anonymous_session": s2})()
    )
    a3 = await sync_to_async(ActorContext.from_principal)(
        type("P", (), {"anonymous_session": s3})()
    )

    # Actor 1 joins video asking for country IN + female
    o1, err1 = await MatchmakingEngine.join_queue(
        a1, {"mode": "video", "country": "IN", "gender_filter": "female"}
    )
    assert err1 is None
    assert o1.matched is False

    # Same actor re-joining must not self-match
    o1_self, _ = await MatchmakingEngine.join_queue(a1, {"mode": "video"})
    assert o1_self.matched is False

    # Actor 2 (US, female) shouldn't match Actor 1 (requested IN)
    o2, _ = await MatchmakingEngine.join_queue(a2, {"mode": "video"})
    assert o2.matched is False

    # Actor 3 (IN, female) in text mode shouldn't match video queue
    o3_text, _ = await MatchmakingEngine.join_queue(a3, {"mode": "text"})
    assert o3_text.matched is False
    await MatchmakingEngine.leave_queue(a3.actor_key)

    # Actor 3 in video mode matches Actor 1!
    o3_video, err3 = await MatchmakingEngine.join_queue(a3, {"mode": "video"})
    assert err3 is None
    assert o3_video.matched is True
    assert {o3_video.caller_key, o3_video.callee_key} == {a1.actor_key, a3.actor_key}

    # Duplicate active session prevented
    o_dup, err_dup = await MatchmakingEngine.join_queue(a1, {"mode": "video"})
    assert o_dup is None
    assert "active chat session" in err_dup.lower()

    # Next skip ends session and adds skip cooldown so immediate re-join doesn't re-match same pair
    await MatchmakingEngine.end_active_session(a1.actor_key, reason="next_skip")
    o1_again, _ = await MatchmakingEngine.join_queue(a1, {"mode": "video"})
    o3_again, _ = await MatchmakingEngine.join_queue(a3, {"mode": "video"})
    assert o1_again.matched is False
    assert o3_again.matched is False


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_websocket_matchmaking_ephemeral_chat_and_webrtc_signaling(make_user, make_anon):
    from asgiref.sync import sync_to_async

    u1 = await sync_to_async(make_user)(email="ws1@spokemint.test", language="en")
    _, anon_tok = await sync_to_async(make_anon)(language="en")
    jwt_tok = str(AccessToken.for_user(u1))

    c1 = WebsocketCommunicator(application, f"/ws/chat/?token={jwt_tok}")
    c2 = WebsocketCommunicator(application, f"/ws/chat/?anon_token={anon_tok}")

    ok1, _ = await c1.connect()
    ok2, _ = await c2.connect()
    assert ok1 and ok2

    # Consume initial presence frames
    p1 = await c1.receive_json_from()
    assert p1["type"] == "presence.stats"
    p2 = await c2.receive_json_from()
    assert p2["type"] == "presence.stats"
    # Consume broadcast presence update on c1 when c2 connected
    p1_b = await c1.receive_json_from()
    assert p1_b["online_total"] >= 2

    await c1.send_json_to({"type": "queue.join", "mode": "video"})
    q1 = await c1.receive_json_from()
    assert q1["type"] == "queue.joined"

    await c2.send_json_to({"type": "queue.join", "mode": "video"})
    m2 = await c2.receive_json_from()
    m1 = await c1.receive_json_from()
    assert m1["type"] == "match.found"
    assert m2["type"] == "match.found"
    assert m1["session_id"] == m2["session_id"]
    assert len(m1["rtc"]["ice_servers"]) >= 1

    # Ephemeral text chat + delivery ack
    await c1.send_json_to({"type": "chat.message", "client_msg_id": "cm1", "body": "Hello from Spokemint!"})
    ack1 = await c1.receive_json_from()
    msg2 = await c2.receive_json_from()
    assert ack1["type"] == "chat.delivered"
    assert msg2["type"] == "chat.message"
    assert msg2["body"] == "Hello from Spokemint!"
    assert await sync_to_async(Message.objects.count)() == 0

    # Scam/phishing URL blocked by automated safety guard
    await c1.send_json_to({"type": "chat.message", "client_msg_id": "cm2", "body": "Visit https://scam.example"})
    warn1 = await c1.receive_json_from()
    assert warn1["type"] == "chat.moderation_warning"

    # Real WebRTC SDP offer relayed only between session peers
    await c1.send_json_to({"type": "rtc.offer", "sdp": {"type": "offer", "sdp": "v=0\r\n..."}})
    offer2 = await c2.receive_json_from()
    assert offer2["type"] == "rtc.offer"
    assert offer2["sdp"]["type"] == "offer"

    # Next / skip cleanly ends session and notifies peer
    await c1.send_json_to({"type": "chat.next"})
    end1 = await c1.receive_json_from()
    left2 = await c2.receive_json_from()
    assert end1["type"] == "session.ended"
    assert left2["type"] == "session.peer_left"

    session = await sync_to_async(ChatSession.objects.get)(id=m1["session_id"])
    assert session.status == "ended"
    assert session.end_reason == "next_skip"

    await c1.disconnect()
    await c2.disconnect()
