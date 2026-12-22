from django.urls import path
from apps.moderation.views import (
    BlockedUsersListView,
    BlockPeerView,
    ModerateTextView,
    SubmitAppealView,
    SubmitReportView,
    UnblockUserView,
)

urlpatterns = [
    path("report/", SubmitReportView.as_view(), name="moderation-report"),
    path("block/", BlockPeerView.as_view(), name="moderation-block"),
    path("blocks/", BlockedUsersListView.as_view(), name="moderation-blocks"),
    path("blocks/<uuid:block_id>/", UnblockUserView.as_view(), name="moderation-unblock"),
    path("appeals/", SubmitAppealView.as_view(), name="moderation-appeal"),
    path("moderate-text/", ModerateTextView.as_view(), name="moderation-text-check"),
]
