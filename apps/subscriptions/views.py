from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.actors import ActorContext
from apps.subscriptions.plans import PLAN_DISCLAIMERS, PLANS


class PlansListView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(
            {
                "plans": list(PLANS.values()),
                "disclaimers": PLAN_DISCLAIMERS,
            }
        )


class SubscriptionStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        actor = ActorContext.from_principal(request.user)
        entitlement = actor.get_premium_entitlement()
        if not entitlement:
            return Response(
                {
                    "is_premium": False,
                    "plan_code": "free",
                    "valid_until": None,
                    "entitlement": {
                        "can_filter_gender": False,
                        "can_filter_country": False,
                        "can_filter_region": False,
                        "has_priority_matching": False,
                        "is_ad_free": False,
                        "has_premium_badge": False,
                    },
                }
            )
        sub = entitlement.subscription
        return Response(
            {
                "is_premium": True,
                "plan_code": sub.plan_code,
                "status": sub.status,
                "valid_until": entitlement.valid_until.isoformat(),
                "auto_renew": sub.auto_renew,
                "entitlement": {
                    "can_filter_gender": entitlement.can_filter_gender,
                    "can_filter_country": entitlement.can_filter_country,
                    "can_filter_region": entitlement.can_filter_region,
                    "has_priority_matching": entitlement.has_priority_matching,
                    "is_ad_free": entitlement.is_ad_free,
                    "has_premium_badge": entitlement.has_premium_badge,
                },
            }
        )
