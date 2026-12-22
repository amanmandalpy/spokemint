from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.accounts.authentication import IsRegisteredUser
from apps.notifications.models import DevicePushToken, Notification


class NotificationListView(APIView):
    permission_classes = [IsRegisteredUser]

    def get(self, request):
        rows = Notification.objects.filter(user=request.user)[:30]
        return Response(
            {
                "notifications": [
                    {
                        "id": str(n.id),
                        "title": n.title,
                        "body": n.body,
                        "category": n.category,
                        "is_read": n.is_read,
                        "created_at": n.created_at.isoformat(),
                    }
                    for n in rows
                ]
            }
        )


class NotificationReadView(APIView):
    permission_classes = [IsRegisteredUser]

    def post(self, request):
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"marked_read": True})


class RegisterFCMTokenView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        token = str(request.data.get("fcm_token", "")).strip()
        platform = str(request.data.get("platform", "android")).strip()[:20]
        if not token:
            return Response({"detail": "fcm_token is required."}, status=status.HTTP_400_BAD_REQUEST)
        actor = ActorContext.from_principal(request.user)
        DevicePushToken.objects.update_or_create(
            fcm_token=token,
            defaults={
                "user": actor.user,
                "anonymous_session": actor.anonymous_session,
                "platform": platform,
                "is_active": True,
            },
        )
        return Response({"registered": True})
