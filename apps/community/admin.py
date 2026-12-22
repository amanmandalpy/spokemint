from django.contrib import admin
from apps.community.models import (
    CommunityRoom,
    FriendRequest,
    Friendship,
    Referral,
    ReferralProfile,
    ReferralReward,
    RoomMembership,
    UserAchievement,
)

admin.site.register(FriendRequest)
admin.site.register(Friendship)
admin.site.register(UserAchievement)
admin.site.register(ReferralProfile)
admin.site.register(Referral)
admin.site.register(ReferralReward)
admin.site.register(CommunityRoom)
admin.site.register(RoomMembership)
