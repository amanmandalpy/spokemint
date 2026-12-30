from __future__ import annotations

import asyncio
import json
import random
import time
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, Optional

from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.accounts.models import UserVerification
from apps.analytics.events import record_activity_async
from apps.analytics.presence import record_presence_async
from apps.chat.icebreakers import get_icebreakers
from apps.chat.models import ChatParticipant, ChatSession
from apps.community.models import ReferralProfile
from apps.community.services import increment_achievement_sync
from apps.core.models import Country
from apps.core.redis_client import get_async_redis
from apps.matchmaking.models import MatchQueue
from apps.moderation.models import BlockedUser, UserBan
from apps.rtc.services import get_rtc_session_payload
from apps.subscriptions.models import Subscription

QUEUE_TTL_SECONDS = 120
SKIP_COOLDOWN_SECONDS = 180
RECONNECT_GRACE_SECONDS = 15


def actor_group_name(actor_key: str) -> str:
    return f"actor_{actor_key.replace(':', '_')}"


@dataclass
class MatchOutcome:
    matched: bool
    session_id: Optional[str] = None
    mode: str = "text"
    caller_key: Optional[str] = None
    callee_key: Optional[str] = None
    caller_payload: Optional[dict[str, Any]] = None
    callee_payload: Optional[dict[str, Any]] = None


def _is_actor_banned_sync(actor: ActorContext) -> Optional[str]:
    now = timezone.now()
    ban = (
        UserBan.objects.filter(target_key=actor.actor_key, is_active=True)
        .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
        .first()
    )
    if ban:
        return ban.reason or "Your access is currently restricted pending moderation review."
    if actor.user and not actor.user.is_active:
        return "Account is suspended."
    return None


def _get_blocked_keys_sync(actor_key: str) -> set[str]:
    blocked_by_me = BlockedUser.objects.filter(blocker_key=actor_key).values_list("blocked_key", flat=True)
    blocked_me = BlockedUser.objects.filter(blocked_key=actor_key).values_list("blocker_key", flat=True)
    return set(blocked_by_me) | set(blocked_me)


def _get_region_for_country_sync(country_code: str) -> str:
    country = Country.objects.filter(code=country_code.upper()).first()
    return country.region if country else "asia"


def _build_ticket_sync(actor: ActorContext, overrides: dict[str, Any]) -> tuple[dict[str, Any], Optional[str]]:
    if not actor.has_valid_age_consent():
        return {}, "You must complete the 18+ eligibility check before joining matchmaking."

    ban_reason = _is_actor_banned_sync(actor)
    if ban_reason:
        return {}, ban_reason

    profile = actor.get_profile()
    prefs = actor.get_preferences()
    entitlement = actor.get_premium_entitlement()
    is_premium = entitlement is not None

    mode = str(overrides.get("mode") or prefs.preferred_mode or "video").lower()
    if mode not in ("text", "voice", "video"):
        mode = "video"

    discovery_mode = str(overrides.get("discovery_mode") or prefs.discovery_mode or "random").lower()
    if discovery_mode not in ("random", "shared_interests", "language_exchange"):
        discovery_mode = "random"

    pref_gender = str(overrides.get("gender_filter") or overrides.get("preferred_gender") or prefs.preferred_gender or "anyone").lower()
    pref_country = str(overrides.get("country") or overrides.get("preferred_country") or prefs.preferred_country_code or "any")
    pref_region = str(overrides.get("region") or overrides.get("preferred_region") or prefs.preferred_region or "any").lower()
    pref_language = str(overrides.get("language") or overrides.get("preferred_language") or prefs.preferred_language_code or "any").lower()

    if pref_country != "any":
        pref_country = pref_country.upper()[:2]

    # Server-side entitlement enforcement (never trust client flags)
    if pref_gender != "anyone" and not (entitlement and entitlement.can_filter_gender):
        pref_gender = "anyone"
    if pref_country != "any" and not (entitlement and entitlement.can_filter_country):
        pref_country = "any"
    if pref_region != "any" and not (entitlement and entitlement.can_filter_region):
        pref_region = "any"

    interests = overrides.get("interests")
    if not isinstance(interests, list):
        interests = profile.interests or []
    interests = [str(i).strip().lower().replace(" ", "_")[:24] for i in interests if str(i).strip()][:10]

    my_country = (profile.country_code or "US").upper()[:2]
    my_region = _get_region_for_country_sync(my_country)
    visible_country = (
        my_country
        if profile.country_visibility == "public"
        else (my_region.upper() if profile.country_visibility == "region_only" else "HIDDEN")
    )

    verified_contact = False
    has_referral_credit = False
    if actor.user is not None:
        verif, _ = UserVerification.objects.get_or_create(user=actor.user)
        verified_contact = bool(actor.user.is_verified or verif.phone_verified)
        ref_prof = ReferralProfile.objects.filter(user=actor.user, matching_credits__gt=0).only("matching_credits").first()
        has_referral_credit = bool(ref_prof and ref_prof.matching_credits > 0)

    now = time.time()
    ticket = {
        "actor_key": actor.actor_key,
        "public_alias": actor.public_alias,
        "public_id": (
            actor.anonymous_session.public_id
            if actor.is_anonymous
            else f"usr_{str(actor.user.id)[:8]}"
        ),
        "mode": mode,
        "discovery_mode": discovery_mode,
        "my_gender": profile.declared_gender,
        "my_country": my_country,
        "my_region": my_region,
        "visible_country": visible_country,
        "my_language": (profile.language_code or "en").lower()[:8],
        "preferred_languages": [l.lower()[:8] for l in (profile.preferred_languages or [])][:6],
        "language_visible": bool(prefs.language_visibility),
        "avatar_key": profile.avatar_key or "mint",
        "bio": "" if profile.profile_visibility == "minimal" else (profile.bio or "")[:160],
        "verified_contact": verified_contact,
        "allows_friend_requests": bool(not actor.is_anonymous and prefs.allow_friend_requests),
        "allows_reconnection": bool(prefs.allow_reconnection),
        "pref_gender": pref_gender,
        "pref_country": pref_country,
        "pref_region": pref_region,
        "pref_language": pref_language,
        "interests": interests,
        "is_premium": is_premium,
        "has_referral_credit": has_referral_credit,
        "show_premium_badge": bool(is_premium and profile.show_premium_badge),
        "enqueued_at": now,
        "expires_at": now + QUEUE_TTL_SECONDS,
    }
    return ticket, None


def _tickets_compatible(a: dict[str, Any], b: dict[str, Any]) -> bool:
    if a["actor_key"] == b["actor_key"]:
        return False
    if a["mode"] != b["mode"]:
        return False

    # Language check
    if a["pref_language"] != "any" and b["my_language"] != a["pref_language"]:
        return False
    if b["pref_language"] != "any" and a["my_language"] != b["pref_language"]:
        return False

    # Country check
    if a["pref_country"] != "any" and b["my_country"] != a["pref_country"]:
        return False
    if b["pref_country"] != "any" and a["my_country"] != b["pref_country"]:
        return False

    # Region check
    if a["pref_region"] != "any" and b["my_region"] != a["pref_region"]:
        return False
    if b["pref_region"] != "any" and a["my_region"] != b["pref_region"]:
        return False

    # Self-declared gender filter check
    if a["pref_gender"] != "anyone" and b["my_gender"] != a["pref_gender"]:
        return False
    if b["pref_gender"] != "anyone" and a["my_gender"] != b["pref_gender"]:
        return False

    return True


def _persist_match_sync(caller_ticket: dict[str, Any], callee_ticket: dict[str, Any]) -> ChatSession:
    def _parse_actor_fk(actor_key: str):
        kind, raw_id = actor_key.split(":", 1)
        return (uuid.UUID(raw_id), None) if kind == "u" else (None, uuid.UUID(raw_id))

    c_uid, c_aid = _parse_actor_fk(caller_ticket["actor_key"])
    e_uid, e_aid = _parse_actor_fk(callee_ticket["actor_key"])
    now = timezone.now()

    with transaction.atomic():
        room_id = f"spokemint_{uuid.uuid4().hex[:16]}"
        session = ChatSession.objects.create(
            mode=caller_ticket["mode"],
            status="active",
            rtc_provider=settings.RTC_PROVIDER,
            rtc_room_id=room_id,
        )
        ChatParticipant.objects.create(
            session=session,
            actor_key=caller_ticket["actor_key"],
            public_alias=caller_ticket["public_alias"],
            user_id=c_uid,
            anonymous_session_id=c_aid,
            role="caller",
        )
        ChatParticipant.objects.create(
            session=session,
            actor_key=callee_ticket["actor_key"],
            public_alias=callee_ticket["public_alias"],
            user_id=e_uid,
            anonymous_session_id=e_aid,
            role="callee",
        )
        MatchQueue.objects.filter(
            actor_key__in=[caller_ticket["actor_key"], callee_ticket["actor_key"]],
            status="queued",
        ).update(status="matched", matched_at=now)

        # Record first Premium usage or consume 1 referral priority credit upon match
        for t in (caller_ticket, callee_ticket):
            uid, aid = _parse_actor_fk(t["actor_key"])
            if t.get("is_premium"):
                qs = Subscription.objects.filter(status="active", first_used_at__isnull=True)
                if uid:
                    qs.filter(user_id=uid).update(first_used_at=now)
                elif aid:
                    qs.filter(anonymous_session_id=aid).update(first_used_at=now)
            elif uid and t.get("has_referral_credit"):
                ReferralProfile.objects.filter(user_id=uid, matching_credits__gt=0).update(
                    matching_credits=F("matching_credits") - 1
                )
    return session


def _create_queue_record_sync(actor: ActorContext, ticket: dict[str, Any]) -> str:
    MatchQueue.objects.filter(actor_key=actor.actor_key, status="queued").update(status="cancelled")
    q = MatchQueue.objects.create(
        actor_key=actor.actor_key,
        user=actor.user,
        anonymous_session=actor.anonymous_session,
        mode=ticket["mode"],
        preferences_json={
            "language": ticket["pref_language"],
            "country": ticket["pref_country"],
            "region": ticket["pref_region"],
            "gender": ticket["pref_gender"],
            "interests": ticket["interests"],
        },
        is_premium=ticket["is_premium"],
        status="queued",
        expires_at=timezone.now() + timedelta(seconds=QUEUE_TTL_SECONDS),
    )
    return str(q.id)


def _cancel_queue_by_id_sync(queue_id: str) -> None:
    MatchQueue.objects.filter(id=queue_id, status="queued").update(status="cancelled")


def _cancel_queue_record_sync(actor_key: str) -> None:
    MatchQueue.objects.filter(actor_key=actor_key, status="queued").update(status="cancelled")


def _end_session_sync(session_id: str, reason: str, actor_key: Optional[str] = None) -> list[str]:
    now = timezone.now()
    peer_keys: list[str] = []
    with transaction.atomic():
        session = ChatSession.objects.filter(id=session_id, status="active").first()
        if not session:
            return []
        session.status = "ended"
        session.ended_at = now
        session.end_reason = reason
        session.duration_seconds = max(0, int((now - session.started_at).total_seconds()))
        session.save(update_fields=["status", "ended_at", "end_reason", "duration_seconds"])

        participants = list(session.participants.all())
        for p in participants:
            if p.left_at is None:
                p.left_at = now
                if reason == "next_skip" and p.actor_key == actor_key:
                    p.skipped = True
                p.save(update_fields=["left_at", "skipped"])
            if p.actor_key != actor_key:
                peer_keys.append(p.actor_key)
    return peer_keys


class MatchmakingEngine:
    """High-concurrency Redis queue + distributed lock matchmaking service."""

    @staticmethod
    async def join_queue(actor: ActorContext, overrides: dict[str, Any] | None = None) -> tuple[MatchOutcome | None, Optional[str]]:
        ticket, err = await sync_to_async(_build_ticket_sync)(actor, overrides or {})
        if err:
            return None, err

        r = get_async_redis()
        actor_key = actor.actor_key
        mode = ticket["mode"]

        # Prevent duplicate active sessions (explicit fresh queue.join releases any stale session)
        existing_active = await r.get(f"mm:active:{actor_key}")
        if existing_active:
            if (overrides or {}).get("force_fresh"):
                await MatchmakingEngine.end_active_session(actor_key, reason="user_leave")
            else:
                return None, "You already have an active chat session. End or skip it before queuing again."

        queue_record_id = await sync_to_async(_create_queue_record_sync)(actor, ticket)

        lock_key = f"mm:lock:match:{mode}"
        lock_token = uuid.uuid4().hex
        acquired = False
        for _ in range(160):
            if await r.set(lock_key, lock_token, nx=True, px=5000):
                acquired = True
                break
            await asyncio.sleep(0.04)

        if not acquired:
            await sync_to_async(_cancel_queue_by_id_sync)(queue_record_id)
            return None, "Matchmaker busy, please retry in a moment."

        try:
            # Re-verify inside lock
            if await r.get(f"mm:active:{actor_key}"):
                await sync_to_async(_cancel_queue_by_id_sync)(queue_record_id)
                return None, "You already have an active chat session."

            queue_key = f"mm:queue:{mode}"
            now = time.time()
            blocked_keys = await sync_to_async(_get_blocked_keys_sync)(actor_key)

            best_candidate: Optional[dict[str, Any]] = None
            best_score: tuple[int, int, float] = (-1, -1, 0.0)

            # Scan paginated queue batches up to 600 candidates to avoid priority-tier starvation
            for start in (0, 150, 300, 450):
                candidate_ids = await r.zrange(queue_key, start, start + 149)
                if not candidate_ids:
                    break

                for cand_key in candidate_ids:
                    if cand_key == actor_key or cand_key in blocked_keys:
                        continue

                    raw_cand = await r.get(f"mm:ticket:{cand_key}")
                    if not raw_cand:
                        await r.zrem(queue_key, cand_key)
                        continue

                    cand_ticket = json.loads(raw_cand)
                    if cand_ticket.get("expires_at", 0) < now:
                        await r.zrem(queue_key, cand_key)
                        await r.delete(f"mm:ticket:{cand_key}")
                        continue

                    if await r.get(f"mm:active:{cand_key}"):
                        await r.zrem(queue_key, cand_key)
                        continue

                    if await r.get(f"mm:skip:{actor_key}:{cand_key}") or await r.get(
                        f"mm:skip:{cand_key}:{actor_key}"
                    ):
                        continue

                    if not _tickets_compatible(ticket, cand_ticket):
                        continue

                    shared_interests = len(set(ticket["interests"]) & set(cand_ticket.get("interests", [])))
                    lang_exchange_bonus = 0
                    if ticket["discovery_mode"] == "language_exchange" or cand_ticket.get("discovery_mode") == "language_exchange":
                        a_langs = set([ticket["my_language"], *ticket.get("preferred_languages", [])])
                        b_langs = set([cand_ticket["my_language"], *cand_ticket.get("preferred_languages", [])])
                        if (ticket["pref_language"] != "any" and cand_ticket["my_language"] == ticket["pref_language"]) or (
                            cand_ticket["my_language"] in a_langs and ticket["my_language"] in b_langs
                        ):
                            lang_exchange_bonus += 2
                        if "language_learning" in cand_ticket.get("interests", []):
                            lang_exchange_bonus += 1

                    interest_priority = shared_interests * 2 if ticket["discovery_mode"] == "shared_interests" else shared_interests
                    score = (
                        interest_priority + lang_exchange_bonus,
                        1 if cand_ticket.get("is_premium") else 0,
                        random.random(),
                    )
                    if score > best_score:
                        best_score = score
                        best_candidate = cand_ticket
                if best_candidate is not None or len(candidate_ids) < 150:
                    break

            if best_candidate is None:
                # Enqueue actor cleanly; Premium & Referral Priority Credit users receive priority offset
                priority_offset = -100000.0 if ticket["is_premium"] else (-50000.0 if ticket.get("has_referral_credit") else 0.0)
                await r.set(f"mm:ticket:{actor_key}", json.dumps(ticket), ex=QUEUE_TTL_SECONDS + 10)
                await r.zadd(queue_key, {actor_key: now + priority_offset})
                await r.incr("stats:match_attempts")
                return MatchOutcome(matched=False, mode=mode), None

            # Pair found: atomically remove candidate & self from queue and lock active sessions
            cand_key = best_candidate["actor_key"]
            await r.zrem(queue_key, cand_key, actor_key)
            await r.delete(f"mm:ticket:{cand_key}", f"mm:ticket:{actor_key}")

            session = await sync_to_async(_persist_match_sync)(ticket, best_candidate)
            session_id = str(session.id)

            await r.set(f"mm:active:{actor_key}", session_id, ex=3600)
            await r.set(f"mm:active:{cand_key}", session_id, ex=3600)
            await r.incr("stats:matches_total")
            await r.incr("stats:match_attempts")
            await record_presence_async(actor_key, mode=mode, extra={"session_id": session_id})
            await record_presence_async(cand_key, mode=best_candidate.get("mode", mode), extra={"session_id": session_id})
            await record_activity_async(
                event_type="connection.started",
                category="connection",
                actor_key=actor_key,
                actor_label=ticket["public_alias"],
                target_key=cand_key,
                summary=f"1-to-1 {mode} match connected.",
                metadata={"session_id": session_id, "mode": mode},
            )

            caller_rtc = get_rtc_session_payload(
                session_id=session_id,
                rtc_provider=session.rtc_provider,
                rtc_room_id=session.rtc_room_id,
                actor_public_id=ticket["public_id"],
                actor_alias=ticket["public_alias"],
                role="caller",
            )
            callee_rtc = get_rtc_session_payload(
                session_id=session_id,
                rtc_provider=session.rtc_provider,
                rtc_room_id=session.rtc_room_id,
                actor_public_id=best_candidate["public_id"],
                actor_alias=best_candidate["public_alias"],
                role="callee",
            )

            common_interests = sorted(set(ticket["interests"]) & set(best_candidate.get("interests", [])))
            icebreakers = get_icebreakers(ticket["my_language"], common_interests)

            caller_payload = {
                "type": "match.found",
                "session_id": session_id,
                "mode": mode,
                "discovery_mode": ticket["discovery_mode"],
                "peer": {
                    "alias": best_candidate["public_alias"],
                    "avatar_key": best_candidate.get("avatar_key", "mint"),
                    "bio": best_candidate.get("bio", ""),
                    "country": best_candidate.get("visible_country", best_candidate["my_country"]),
                    "language": best_candidate["my_language"] if best_candidate.get("language_visible", True) else "hidden",
                    "declared_gender": best_candidate["my_gender"],
                    "gender_verified": False,
                    "verified_contact": best_candidate.get("verified_contact", False),
                    "allows_friend_requests": best_candidate.get("allows_friend_requests", False),
                    "is_premium": best_candidate["show_premium_badge"],
                    "shared_interests": common_interests,
                },
                "rtc": caller_rtc,
                "icebreakers": icebreakers,
            }
            callee_payload = {
                "type": "match.found",
                "session_id": session_id,
                "mode": mode,
                "discovery_mode": best_candidate.get("discovery_mode", "random"),
                "peer": {
                    "alias": ticket["public_alias"],
                    "avatar_key": ticket.get("avatar_key", "mint"),
                    "bio": ticket.get("bio", ""),
                    "country": ticket.get("visible_country", ticket["my_country"]),
                    "language": ticket["my_language"] if ticket.get("language_visible", True) else "hidden",
                    "declared_gender": ticket["my_gender"],
                    "gender_verified": False,
                    "verified_contact": ticket.get("verified_contact", False),
                    "allows_friend_requests": ticket.get("allows_friend_requests", False),
                    "is_premium": ticket["show_premium_badge"],
                    "shared_interests": common_interests,
                },
                "rtc": callee_rtc,
                "icebreakers": get_icebreakers(best_candidate["my_language"], common_interests),
            }
            if common_interests:
                await sync_to_async(increment_achievement_sync)(
                    actor_key, "interest_discovery", 1, user=actor.user, anon=actor.anonymous_session
                )
            await sync_to_async(increment_achievement_sync)(
                actor_key, "global_explorer", 1, user=actor.user, anon=actor.anonymous_session
            )

            return (
                MatchOutcome(
                    matched=True,
                    session_id=session_id,
                    mode=mode,
                    caller_key=actor_key,
                    callee_key=cand_key,
                    caller_payload=caller_payload,
                    callee_payload=callee_payload,
                ),
                None,
            )
        finally:
            if await r.get(lock_key) == lock_token:
                await r.delete(lock_key)

    @staticmethod
    async def leave_queue(actor_key: str) -> None:
        r = get_async_redis()
        for mode in ("text", "voice", "video"):
            await r.zrem(f"mm:queue:{mode}", actor_key)
        await r.delete(f"mm:ticket:{actor_key}")
        await sync_to_async(_cancel_queue_record_sync)(actor_key)

    @staticmethod
    async def end_active_session(actor_key: str, reason: str = "user_leave") -> tuple[Optional[str], list[str]]:
        r = get_async_redis()
        session_id = await r.get(f"mm:active:{actor_key}")
        if not session_id:
            return None, []

        peer_keys = await sync_to_async(_end_session_sync)(session_id, reason, actor_key)
        await r.delete(f"mm:active:{actor_key}")
        await record_presence_async(actor_key, mode="idle", extra={"session_id": None})
        for pk in peer_keys:
            await r.delete(f"mm:active:{pk}")
            await record_presence_async(pk, mode="idle", extra={"session_id": None})
            if reason == "next_skip":
                await r.set(f"mm:skip:{actor_key}:{pk}", "1", ex=SKIP_COOLDOWN_SECONDS)
                await r.set(f"mm:skip:{pk}:{actor_key}", "1", ex=SKIP_COOLDOWN_SECONDS)
        await r.delete(f"mm:reconnect:{session_id}:{actor_key}")
        await r.delete(f"mm:hold_pending:{session_id}:{actor_key}")
        await record_activity_async(
            event_type="connection.ended",
            category="connection",
            actor_key=actor_key,
            summary=f"1-to-1 connection ended ({reason}).",
            metadata={"session_id": session_id, "reason": reason},
        )
        return session_id, peer_keys

    @staticmethod
    async def hold_for_reconnect(actor_key: str) -> tuple[Optional[str], list[str]]:
        """Module 19B: Temporarily hold active session for up to 15s while peer reconnects."""
        r = get_async_redis()
        session_id = await r.get(f"mm:active:{actor_key}")
        if not session_id:
            return None, []

        def _get_peers(sid: str, akey: str) -> list[str]:
            sess = ChatSession.objects.filter(id=sid, status="active").first()
            if not sess:
                return []
            return list(sess.participants.exclude(actor_key=akey).values_list("actor_key", flat=True))

        peer_keys = await sync_to_async(_get_peers)(session_id, actor_key)
        if not peer_keys:
            return None, []
        await r.set(f"mm:reconnect:{session_id}:{actor_key}", "1", ex=RECONNECT_GRACE_SECONDS)
        await r.set(f"mm:hold_pending:{session_id}:{actor_key}", "1", ex=RECONNECT_GRACE_SECONDS + 20)
        return session_id, peer_keys

    @staticmethod
    async def resume_session(actor_key: str, session_id: str) -> tuple[bool, list[str]]:
        r = get_async_redis()
        held = await r.get(f"mm:reconnect:{session_id}:{actor_key}")
        active = await r.get(f"mm:active:{actor_key}")
        if not held or active != session_id:
            return False, []
        await r.delete(f"mm:reconnect:{session_id}:{actor_key}")
        await r.delete(f"mm:hold_pending:{session_id}:{actor_key}")

        def _get_peers(sid: str, akey: str) -> list[str]:
            sess = ChatSession.objects.filter(id=sid, status="active").first()
            if not sess:
                return []
            return list(sess.participants.exclude(actor_key=akey).values_list("actor_key", flat=True))

        peer_keys = await sync_to_async(_get_peers)(session_id, actor_key)
        return bool(peer_keys), peer_keys
