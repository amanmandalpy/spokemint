from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.chat.models import ChatParticipant, ChatSession
from apps.rtc.services import get_rtc_session_payload


class SessionRTCCredentialsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, session_id):
        actor = ActorContext.from_principal(request.user)
        session = ChatSession.objects.filter(id=session_id, status="active").first()
        if not session:
            return Response({"detail": "Active session not found."}, status=status.HTTP_404_NOT_FOUND)

        participant = ChatParticipant.objects.filter(
            session=session, actor_key=actor.actor_key
        ).first()
        if not participant:
            return Response({"detail": "Not a participant in this session."}, status=status.HTTP_403_FORBIDDEN)

        public_id = (
            actor.anonymous_session.public_id
            if actor.is_anonymous
            else f"usr_{str(actor.user.id)[:8]}"
        )
        return Response(
            get_rtc_session_payload(
                session_id=str(session.id),
                rtc_provider=session.rtc_provider,
                rtc_room_id=session.rtc_room_id,
                actor_public_id=public_id,
                actor_alias=actor.public_alias,
                role=participant.role,
            )
        )
