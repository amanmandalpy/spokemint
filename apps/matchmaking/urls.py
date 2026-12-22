from django.urls import path
from apps.matchmaking.views import (
    JoinMatchmakingView,
    LeaveMatchmakingView,
    MatchmakingRecommendationsView,
)

urlpatterns = [
    path("join/", JoinMatchmakingView.as_view(), name="matchmaking-join"),
    path("leave/", LeaveMatchmakingView.as_view(), name="matchmaking-leave"),
    path("recommendations/", MatchmakingRecommendationsView.as_view(), name="matchmaking-recommendations"),
]
