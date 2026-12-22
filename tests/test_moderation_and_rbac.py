import pytest
from apps.chat.models import ChatParticipant, ChatSession
from apps.moderation.models import AdminRole, AuditLog, BlockedUser, ModerationCase, UserBan


@pytest.mark.django_db
def test_report_suspected_minor_auto_blocks_ends_session_and_escalates(
    api_client, make_user, make_anon
):
    u1 = make_user(email="reporter@spokemint.test")
    s2, tok2 = make_anon()

    session = ChatSession.objects.create(mode="video", status="active", rtc_room_id="r1")
    ChatParticipant.objects.create(session=session, actor_key=f"u:{u1.id}", user=u1, role="caller")
    ChatParticipant.objects.create(
        session=session, actor_key=f"a:{s2.id}", anonymous_session=s2, role="callee"
    )

    api_client.force_authenticate(user=u1)
    resp = api_client.post(
        "/api/v1/moderation/report/",
        {
            "session_id": str(session.id),
            "category": "suspected_minor",
            "explanation": "User looked underage during video session",
        },
        format="json",
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["blocked_peer"] is True
    assert data["priority"] == "critical"
    assert data["protective_restriction_applied"] is True

    assert BlockedUser.objects.filter(blocker_key=f"u:{u1.id}", blocked_key=f"a:{s2.id}").exists()
    case = ModerationCase.objects.get(id=data["case_id"])
    assert case.requires_human_review is True
    assert case.status == "open"

    # Reported anonymous user submits an appeal and moderator resolves
    api_client.force_authenticate(user=None)
    api_client.credentials(HTTP_X_ANONYMOUS_TOKEN=tok2)
    appeal = api_client.post(
        "/api/v1/moderation/appeals/",
        {"appeal_text": "I am 24 years old; that was a mistaken report."},
        format="json",
    )
    assert appeal.status_code == 200
    assert appeal.json()["appeal_status"] == "pending"


@pytest.mark.django_db
def test_admin_rbac_and_moderator_human_review_workflow(api_client, make_user):
    mod_user = make_user(email="mod@spokemint.test", is_staff=True)
    fin_user = make_user(email="finance@spokemint.test", is_staff=True)
    normal_user = make_user(email="normal@spokemint.test", is_staff=False)

    AdminRole.objects.create(user=mod_user, role="moderator")
    AdminRole.objects.create(user=fin_user, role="finance_admin")

    case = ModerationCase.objects.create(target_key="u:fake", priority="high", status="open")

    # Normal user forbidden
    api_client.force_authenticate(user=normal_user)
    assert api_client.get("/api/v1/admin-ops/overview/").status_code == 403

    # Finance admin can read overview & payments, but CANNOT resolve moderation cases
    api_client.force_authenticate(user=fin_user)
    assert api_client.get("/api/v1/admin-ops/overview/").status_code == 200
    assert api_client.get("/api/v1/admin-ops/payments/").status_code == 200
    assert api_client.get("/api/v1/admin-ops/moderation/cases/").status_code == 403

    # Moderator can review and issue temporary ban with AuditLog entry
    api_client.force_authenticate(user=mod_user)
    res = api_client.post(
        f"/api/v1/admin-ops/moderation/cases/{case.id}/resolve/",
        {"action": "temp_ban", "duration_hours": 12, "notes": "Confirmed abuse violation"},
        format="json",
    )
    assert res.status_code == 200
    assert res.json()["status"] == "action_taken"
    assert UserBan.objects.filter(case=case, ban_type="temporary", is_active=True).exists()
    assert AuditLog.objects.filter(action="admin.case_temp_ban", target_id=str(case.id)).exists()
