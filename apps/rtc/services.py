from __future__ import annotations

import base64
import hashlib
import hmac
import time
from typing import Any

import jwt
from django.conf import settings


def generate_turn_credentials(session_id: str, actor_alias: str) -> list[dict[str, Any]]:
    """
    Build WebRTC ICE servers list.
    When TURN_URLS and TURN_SECRET are configured, generates time-limited coturn HMAC
    credentials so TURN_SECRET is never exposed to clients.
    """
    servers: list[dict[str, Any]] = []
    if settings.STUN_URLS:
        servers.append({"urls": settings.STUN_URLS})

    if settings.TURN_URLS and settings.TURN_SECRET:
        expiry = int(time.time()) + int(settings.TURN_TTL_SECONDS)
        username = f"{expiry}:{session_id}:{actor_alias[:16]}"
        digest = hmac.new(
            settings.TURN_SECRET.encode("utf-8"),
            username.encode("utf-8"),
            hashlib.sha1,
        ).digest()
        credential = base64.b64encode(digest).decode("ascii")
        servers.append(
            {
                "urls": settings.TURN_URLS,
                "username": username,
                "credential": credential,
            }
        )
    elif settings.TURN_URLS and settings.TURN_USERNAME and settings.TURN_PASSWORD:
        servers.append(
            {
                "urls": settings.TURN_URLS,
                "username": settings.TURN_USERNAME,
                "credential": settings.TURN_PASSWORD,
            }
        )
    return servers


def build_livekit_token(room_name: str, participant_identity: str, participant_name: str) -> str | None:
    """
    Issue a LiveKit-compatible HS256 JWT without exposing LIVEKIT_API_SECRET to clients.
    Returns None if LiveKit credentials are not configured.
    """
    if not (settings.LIVEKIT_API_KEY and settings.LIVEKIT_API_SECRET and settings.LIVEKIT_URL):
        return None
    now = int(time.time())
    payload = {
        "iss": settings.LIVEKIT_API_KEY,
        "sub": participant_identity,
        "nbf": now - 5,
        "exp": now + 3600,
        "name": participant_name,
        "video": {
            "roomJoin": True,
            "room": room_name,
            "canPublish": True,
            "canSubscribe": True,
            "canPublishData": True,
        },
    }
    return jwt.encode(payload, settings.LIVEKIT_API_SECRET, algorithm="HS256")


def get_rtc_session_payload(
    *,
    session_id: str,
    rtc_provider: str,
    rtc_room_id: str,
    actor_public_id: str,
    actor_alias: str,
    role: str,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "provider": rtc_provider,
        "room_id": rtc_room_id,
        "role": role,
        "ice_servers": generate_turn_credentials(session_id, actor_alias),
    }
    if rtc_provider == "livekit":
        lk_token = build_livekit_token(rtc_room_id, actor_public_id, actor_alias)
        if lk_token:
            payload["livekit_url"] = settings.LIVEKIT_URL
            payload["livekit_token"] = lk_token
        else:
            # Honest automatic downgrade to built-in P2P signaling if LiveKit keys aren't set
            payload["provider"] = "webrtc_p2p"
    return payload
