from datetime import timedelta
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.accounts.models import AnonymousSession, User
from apps.analytics.events import record_activity_sync
from apps.chat.models import ChatParticipant, ChatSession
from apps.core.security import RedisRateLimiter, get_client_ip, hash_ip
from apps.matchmaking.engine import MatchmakingEngine, actor_group_name
from apps.moderation.models import AuditLog, BlockedUser, ModerationCase, UserBan, UserReport
from apps.moderation.safety import analyze_text_safety


def _resolve_target_refs(target_key: str):
    kind, raw_id = target_key.split(":", 1)
    if kind == "u":
        return User.objects.filter(id=raw_id).first(), None
    return None, AnonymousSession.objects.filter(id=raw_id).first()


class SubmitReportView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        allowed, _ = RedisRateLimiter.check_sync(f"report:{actor.actor_key}", limit=20, window_seconds=3600)
        if not allowed:
            return Response(
                {"detail": "Report rate limit exceeded."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        session_id = request.data.get("session_id")
        category = str(request.data.get("category", "other")).strip().lower()
        explanation = str(request.data.get("explanation", "")).strip()[:1000]
        valid_categories = {c[0] for c in UserReport.CATEGORY_CHOICES}
        if category not in valid_categories:
            return Response({"detail": "Invalid report category."}, status=status.HTTP_400_BAD_REQUEST)

        session = None
        if session_id:
            session = ChatSession.objects.filter(id=session_id).first()
        if not session:
            # Fall back to most recent session where actor participated
            part = (
                ChatParticipant.objects.filter(actor_key=actor.actor_key)
                .select_related("session")
                .order_by("-joined_at")
                .first()
            )
            session = part.session if part else None

        if not session:
            return Response({"detail": "No matching chat session found to report."}, status=status.HTTP_404_NOT_FOUND)

        participants = list(session.participants.all())
        if not any(p.actor_key == actor.actor_key for p in participants):
            return Response({"detail": "You were not a participant in this session."}, status=status.HTTP_403_FORBIDDEN)

        peer = next((p for p in participants if p.actor_key != actor.actor_key), None)
        if not peer:
            return Response({"detail": "Target participant not found."}, status=status.HTTP_404_NOT_FOUND)

        reported_key = peer.actor_key
        target_user, target_anon = _resolve_target_refs(reported_key)

        # Immediately block future matches between reporter and reported
        BlockedUser.objects.get_or_create(
            blocker_key=actor.actor_key,
            blocked_key=reported_key,
            defaults={
                "blocker_user": actor.user,
                "blocked_user": target_user,
                "reason": f"report:{category}",
            },
        )

        # End active session if still live and notify peer
        if session.status == "active":
            ended_sid, peer_keys = async_to_sync(MatchmakingEngine.end_active_session)(
                actor.actor_key, reason="moderation"
            )
            channel_layer = get_channel_layer()
            if channel_layer and ended_sid:
                for pk in peer_keys:
                    async_to_sync(channel_layer.group_send)(
                        actor_group_name(pk),
                        {
                            "type": "spokemint.push",
                            "payload": {
                                "type": "session.peer_left",
                                "session_id": ended_sid,
                                "reason": "moderation",
                            },
                        },
                    )

        recent_reports = UserReport.objects.filter(
            reported_key=reported_key,
            created_at__gte=timezone.now() - timedelta(hours=24),
        ).count()
        text_risk = analyze_text_safety(explanation)
        base_risk = 95 if category == "suspected_minor" else (75 if category in ("threats", "nudity") else 45)
        risk_score = min(100, base_risk + recent_reports * 15 + (text_risk.risk_score // 4))

        priority = "medium"
        if category == "suspected_minor" or risk_score >= 90:
            priority = "critical"
        elif category in ("threats", "nudity", "hate_speech") or recent_reports >= 2:
            priority = "high"

        report = UserReport.objects.create(
            session=session,
            reporter_key=actor.actor_key,
            reported_key=reported_key,
            category=category,
            explanation=explanation,
            metadata_json={
                "mode": session.mode,
                "session_started_at": session.started_at.isoformat(),
                "recent_report_count_24h": recent_reports + 1,
                "no_media_recorded": True,
            },
            risk_score=risk_score,
        )

        case = ModerationCase.objects.create(
            report=report,
            target_key=reported_key,
            target_user=target_user,
            target_anonymous_session=target_anon,
            priority=priority,
            status="open",
            ai_signals_json={
                "recent_reports_24h": recent_reports + 1,
                "explanation_flags": text_risk.flags,
                "risk_score": risk_score,
            },
            requires_human_review=True,
        )

        protective_restriction = False
        if category == "suspected_minor":
            # Immediate temporary protective hold while awaiting mandatory human review
            UserBan.objects.create(
                target_key=reported_key,
                user=target_user,
                anonymous_session=target_anon,
                ip_hash=target_anon.ip_hash if target_anon else "",
                ban_type="temporary",
                reason="Protective hold pending urgent human review: suspected underage report.",
                case=case,
                expires_at=timezone.now() + timedelta(hours=24),
                is_active=True,
            )
            protective_restriction = True

        AuditLog.objects.create(
            actor_user=actor.user,
            actor_role="user",
            action="moderation.report_submitted",
            target_type="ModerationCase",
            target_id=str(case.id),
            ip_hash=hash_ip(get_client_ip(request)),
            metadata_json={"category": category, "priority": priority, "risk_score": risk_score},
        )
        record_activity_sync(
            event_type="moderation.report_submitted",
            category="moderation",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            target_key=reported_key,
            summary=f"Safety report submitted ({category}, priority {priority}).",
            metadata={"case_id": str(case.id), "category": category, "priority": priority},
        )

        return Response(
            {
                "reported": True,
                "blocked_peer": True,
                "case_id": str(case.id),
                "priority": priority,
                "protective_restriction_applied": protective_restriction,
            },
            status=status.HTTP_201_CREATED,
        )


class BlockPeerView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        session_id = request.data.get("session_id")
        session = ChatSession.objects.filter(id=session_id).first() if session_id else None
        if not session:
            part = (
                ChatParticipant.objects.filter(actor_key=actor.actor_key)
                .select_related("session")
                .order_by("-joined_at")
                .first()
            )
            session = part.session if part else None
        if not session:
            return Response({"detail": "No session found to block."}, status=status.HTTP_404_NOT_FOUND)

        participants = list(session.participants.all())
        if not any(p.actor_key == actor.actor_key for p in participants):
            return Response({"detail": "Not a participant."}, status=status.HTTP_403_FORBIDDEN)
        peer = next((p for p in participants if p.actor_key != actor.actor_key), None)
        if not peer:
            return Response({"detail": "Peer not found."}, status=status.HTTP_404_NOT_FOUND)

        target_user, _ = _resolve_target_refs(peer.actor_key)
        block, created = BlockedUser.objects.get_or_create(
            blocker_key=actor.actor_key,
            blocked_key=peer.actor_key,
            defaults={
                "blocker_user": actor.user,
                "blocked_user": target_user,
                "reason": str(request.data.get("reason", ""))[:120],
            },
        )

        if session.status == "active":
            ended_sid, peer_keys = async_to_sync(MatchmakingEngine.end_active_session)(
                actor.actor_key, reason="user_leave"
            )
            channel_layer = get_channel_layer()
            if channel_layer and ended_sid:
                for pk in peer_keys:
                    async_to_sync(channel_layer.group_send)(
                        actor_group_name(pk),
                        {
                            "type": "spokemint.push",
                            "payload": {
                                "type": "session.peer_left",
                                "session_id": ended_sid,
                                "reason": "user_leave",
                            },
                        },
                    )

        record_activity_sync(
            event_type="moderation.user_blocked",
            category="moderation",
            actor_key=actor.actor_key,
            actor_label=actor.public_alias,
            target_key=peer.actor_key,
            summary="User blocked recent conversation peer.",
        )

        return Response({"blocked": True, "block_id": str(block.id), "created": created})


class BlockedUsersListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        rows = BlockedUser.objects.filter(blocker_key=actor.actor_key).order_by("-created_at")
        return Response(
            {
                "blocks": [
                    {
                        "id": str(b.id),
                        "reason": b.reason or "User blocked",
                        "created_at": b.created_at.isoformat(),
                    }
                    for b in rows
                ]
            }
        )


class UnblockUserView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, block_id):
        actor = ActorContext.from_principal(request.user)
        deleted, _ = BlockedUser.objects.filter(id=block_id, blocker_key=actor.actor_key).delete()
        if not deleted:
            return Response({"detail": "Block entry not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"unblocked": True})


class SubmitAppealView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        actor = ActorContext.from_principal(request.user)
        appeal_text = str(request.data.get("appeal_text", "")).strip()[:1500]
        if len(appeal_text) < 10:
            return Response(
                {"detail": "Please provide a clear explanation (at least 10 characters)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ban = UserBan.objects.filter(target_key=actor.actor_key, is_active=True).order_by("-starts_at").first()
        if not ban:
            return Response({"detail": "No active restriction found for your account."}, status=status.HTTP_404_NOT_FOUND)

        ban.appeal_status = "pending"
        ban.appeal_text = appeal_text
        ban.save(update_fields=["appeal_status", "appeal_text"])
        if ban.case:
            ban.case.status = "appealed"
            ban.case.save(update_fields=["status"])

        return Response({"appeal_submitted": True, "ban_id": str(ban.id), "appeal_status": "pending"})


class ModerateTextView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        text = str(request.data.get("text", ""))
        result = analyze_text_safety(text)
        return Response(
            {
                "risk_score": result.risk_score,
                "flags": result.flags,
                "should_block": result.should_block_message,
                "requires_human_review": result.should_flag_for_human_review,
                "reason": result.reason,
            }
        )
