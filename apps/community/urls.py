from django.urls import path
from apps.community.views import (
    AchievementsView,
    CommunityRoomsListView,
    FriendsDashboardView,
    ReconnectInviteFriendView,
    ReferralDashboardView,
    RemoveFriendshipView,
    RespondFriendRequestView,
    SendFriendRequestView,
)

urlpatterns = [
    path("friends/", FriendsDashboardView.as_view(), name="community-friends"),
    path("friends/request/", SendFriendRequestView.as_view(), name="community-friend-request"),
    path("friends/requests/<uuid:request_id>/respond/", RespondFriendRequestView.as_view(), name="community-friend-respond"),
    path("friends/<uuid:friendship_id>/", RemoveFriendshipView.as_view(), name="community-friend-remove"),
    path("friends/<uuid:friendship_id>/invite/", ReconnectInviteFriendView.as_view(), name="community-friend-invite"),
    path("achievements/", AchievementsView.as_view(), name="community-achievements"),
    path("referrals/", ReferralDashboardView.as_view(), name="community-referrals"),
    path("rooms/", CommunityRoomsListView.as_view(), name="community-rooms"),
]
