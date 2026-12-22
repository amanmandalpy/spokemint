import asyncio
import pytest
from channels.testing import WebsocketCommunicator

from config.asgi import application


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_twenty_concurrent_users_matchmaking_and_chat(api_client):
    """
    Simulate 20 real concurrent testers on shared NAT / local server:
    - 20 anonymous session creations under shared IP (verify rate limit does not block <=20 users)
    - 20 adult 18+ consents
    - 20 WebSocket connections using single-use ws-tickets
    - Simultaneous queue.join pairing into 10 distinct non-overlapping sessions
    - Real-time message delivery across pairs and clean session teardown
    """
    from asgiref.sync import sync_to_async

    tokens: list[str] = []
    for i in range(20):
        resp = await sync_to_async(api_client.post)(
            "/api/v1/auth/anonymous/",
            {"country_code": "IN", "language_code": "en"},
            format="json",
        )
        assert resp.status_code == 201, f"User {i} blocked on shared IP creation: {resp.status_code} {resp.content}"
        raw_tok = resp.json()["anonymous_token"]
        tokens.append(raw_tok)

        await sync_to_async(api_client.credentials)(HTTP_X_ANONYMOUS_TOKEN=raw_tok)
        age_resp = await sync_to_async(api_client.post)(
            "/api/v1/auth/age-consent/",
            {
                "birth_year": 1998,
                "accepted_terms": True,
                "accepted_privacy": True,
                "dpdp_consent": True,
            },
            format="json",
        )
        assert age_resp.status_code == 200

    # Issue 20 single-use WS tickets
    ws_tickets: list[str] = []
    for raw_tok in tokens:
        await sync_to_async(api_client.credentials)(HTTP_X_ANONYMOUS_TOKEN=raw_tok)
        t_resp = await sync_to_async(api_client.post)("/api/v1/auth/ws-ticket/", {}, format="json")
        assert t_resp.status_code == 200
        ws_tickets.append(t_resp.json()["ticket"])

    conns = [
        WebsocketCommunicator(
            application,
            f"/ws/chat/?ticket={t}",
            headers=[(b"origin", b"http://127.0.0.1:3000")],
        )
        for t in ws_tickets
    ]

    connect_results = await asyncio.gather(*(c.connect() for c in conns))
    assert all(ok for ok, _ in connect_results), f"Failed WS connections: {connect_results}"

    async def _collect_until_match(conn):
        deadline = asyncio.get_event_loop().time() + 10.0
        while asyncio.get_event_loop().time() < deadline:
            remaining = max(0.1, deadline - asyncio.get_event_loop().time())
            evt = await asyncio.wait_for(conn.receive_json_from(), timeout=remaining)
            if evt.get("type") == "match.found":
                return evt
        raise AssertionError("Timed out waiting for match.found")

    # Join queue concurrently across all 20 users
    await asyncio.gather(*(c.send_json_to({"type": "queue.join", "mode": "text", "force_fresh": True}) for c in conns))
    matches = await asyncio.gather(*(_collect_until_match(c) for c in conns))

    session_counts: dict[str, int] = {}
    session_to_conns: dict[str, list[WebsocketCommunicator]] = {}
    for conn, m in zip(conns, matches):
        sid = m["session_id"]
        session_counts[sid] = session_counts.get(sid, 0) + 1
        session_to_conns.setdefault(sid, []).append(conn)

    assert len(session_counts) == 10, f"Expected 10 distinct sessions for 20 users, got {len(session_counts)}"
    assert all(cnt == 2 for cnt in session_counts.values()), f"Expected 2 users per session: {session_counts}"

    # Verify bidirectional messaging on a matched session pair
    first_pair = next(iter(session_to_conns.values()))
    sender_conn, receiver_conn = first_pair[0], first_pair[1]
    await sender_conn.send_json_to({"type": "chat.message", "body": "Hello from user load test!", "client_msg_id": "m1"})

    got_delivery = False
    got_peer_msg = False
    for _ in range(40):
        evt = await asyncio.wait_for(sender_conn.receive_json_from(), timeout=3.0)
        if evt.get("type") == "chat.delivered":
            got_delivery = True
            break
    for _ in range(40):
        evt = await asyncio.wait_for(receiver_conn.receive_json_from(), timeout=3.0)
        if evt.get("type") == "chat.message" and evt.get("body") == "Hello from user load test!":
            got_peer_msg = True
            break
    assert got_delivery and got_peer_msg

    # Clean disconnect for all 20 sockets
    await asyncio.gather(*(c.disconnect() for c in conns))
