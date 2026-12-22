from __future__ import annotations

import secrets
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.accounts.models import User
from apps.community.models import (
    Referral,
    ReferralProfile,
    ReferralReward,
    UserAchievement,
)
from apps.moderation.models import BlockedUser
from apps.notifications.services import notify_user_with_preferences

BADGE_CATALOG = {
    "language_explorer": {
        "title": "Language Explorer",
        "description": "Use language exchange or real-time translation tools across 3 sessions.",
        "target": 3,
    },
    "global_explorer": {
        "title": "Global Explorer",
        "description": "Engage in respectful international chats or community rooms 3 times.",
        "target": 3,
    },
    "friendly_communicator": {
        "title": "Friendly Communicator",
        "description": "Establish 2 mutual friend connections or completed chats.",
        "target": 2,
    },
    "interest_discovery": {
        "title": "Interest Discovery",
        "description": "Match or explore conversations tailored around shared interests 3 times.",
        "target": 3,
    },
    "helpful_reviewer": {
        "title": "Experience Contributor",
        "description": "Share post-chat connection & safety feedback twice.",
        "target": 2,
    },
    "safety_champion": {
        "title": "Verified & Safety Ready",
        "description": "Verify a contact channel and keep your safety center configured.",
        "target": 1,
    },
    "referral_starter": {
        "title": "Community Ambassador",
        "description": "Invite at least 1 genuine verified user who joins Spokemint cleanly.",
        "target": 1,
    },
}


def get_actor_achievements_sync(actor: ActorContext) -> list[dict]:
    existing = {
        row.badge_code: row
        for row in UserAchievement.objects.filter(actor_key=actor.actor_key)
    }
    results = []
    for code, meta in BADGE_CATALOG.items():
        row = existing.get(code)
        progress = min(row.progress, meta["target"]) if row else 0
        results.append(
            {
                "badge_code": code,
                "title": meta["title"],
                "description": meta["description"],
                "progress": progress,
                "target": meta["target"],
                "unlocked": bool(row and row.unlocked_at is not None),
                "unlocked_at": row.unlocked_at.isoformat() if row and row.unlocked_at else None,
            }
        )
    return results


def increment_achievement_sync(actor_key: str, badge_code: str, amount: int = 1, user=None, anon=None) -> dict | None:
    meta = BADGE_CATALOG.get(badge_code)
    if not meta:
        return None
    obj, _ = UserAchievement.objects.get_or_create(
        actor_key=actor_key,
        badge_code=badge_code,
        defaults={
            "user": user,
            "anonymous_session": anon,
            "title": meta["title"],
            "description": meta["description"],
            "target": meta["target"],
            "progress": 0,
        },
    )
    if obj.unlocked_at is not None:
        return None
    obj.progress = min(meta["target"], obj.progress + max(1, amount))
    if obj.progress >= meta["target"]:
        obj.unlocked_at = timezone.now()
    obj.save(update_fields=["progress", "unlocked_at", "updated_at"])
    return {"badge_code": badge_code, "title": obj.title, "unlocked": obj.unlocked_at is not None}


def get_or_create_referral_profile_sync(user: User) -> ReferralProfile:
    existing = ReferralProfile.objects.filter(user=user).first()
    if existing:
        return existing
    for _ in range(5):
        code = f"SPM-{secrets.token_hex(3).upper()}"
        if not ReferralProfile.objects.filter(code=code).exists():
            return ReferralProfile.objects.create(user=user, code=code)
    return ReferralProfile.objects.create(user=user, code=f"SPM-{secrets.token_hex(5).upper()}")


def apply_referral_on_register_sync(referred_user: User, raw_code: str, ip_hash: str) -> None:
    code = (raw_code or "").strip().upper()
    if not code:
        return
    ref_profile = ReferralProfile.objects.select_related("user").filter(code=code).first()
    if not ref_profile or ref_profile.user_id == referred_user.id:
        return
    if Referral.objects.filter(referred_user=referred_user).exists():
        return

    # Anti-fraud duplicate IP check
    duplicate_ip = False
    fraud_reason = ""
    if ip_hash:
        duplicate_ip = Referral.objects.filter(
            referrer=ref_profile.user, referred_ip_hash=ip_hash
        ).exists()
        if not duplicate_ip:
            from apps.moderation.models import AuditLog

            referrer_same_ip = AuditLog.objects.filter(
                actor_user=ref_profile.user, ip_hash=ip_hash, action="user.registered"
            ).exists()
            if referrer_same_ip:
                duplicate_ip = True
                fraud_reason = "Same registration IP hash as referrer"
        else:
            fraud_reason = "Duplicate referred IP hash for this referrer"

    with transaction.atomic():
        Referral.objects.create(
            referrer=ref_profile.user,
            referred_user=referred_user,
            code_used=code,
            referred_ip_hash=ip_hash or "",
            status="flagged_fraud" if duplicate_ip else "pending",
            fraud_reason=fraud_reason,
        )
        ref_profile.total_invites += 1
        ref_profile.save(update_fields=["total_invites"])


def qualify_referral_on_verify_sync(verified_user: User) -> None:
    ref = Referral.objects.select_related("referrer").filter(
        referred_user=verified_user, status="pending"
    ).first()
    if not ref:
        return
    now = timezone.now()
    with transaction.atomic():
        ref.status = "rewarded"
        ref.qualified_at = now
        ref.save(update_fields=["status", "qualified_at"])

        profile = get_or_create_referral_profile_sync(ref.referrer)
        profile.qualified_invites += 1
        profile.matching_credits += 5
        profile.save(update_fields=["qualified_invites", "matching_credits"])

        ReferralReward.objects.create(
            referral=ref,
            user=ref.referrer,
            reward_type="matching_credits",
            amount=5,
            description="5 Priority Matching Credits for verified community referral.",
        )
        increment_achievement_sync(
            f"u:{ref.referrer.id}", "referral_starter", 1, user=ref.referrer
        )
    notify_user_with_preferences(
        user=ref.referrer,
        pref_key="announcements",
        title="Referral reward unlocked!",
        body="A friend you invited verified their Spokemint account. +5 Priority Matching Credits added.",
        category="referral",
    )


def are_actors_blocked_sync(key_a: str, key_b: str) -> bool:
    return BlockedUser.objects.filter(
        Q(blocker_key=key_a, blocked_key=key_b) | Q(blocker_key=key_b, blocked_key=key_a)
    ).exists()
