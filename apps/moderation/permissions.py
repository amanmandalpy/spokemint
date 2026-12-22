from rest_framework import permissions
from apps.core.redis_client import get_sync_redis
from apps.moderation.models import AdminRole


def get_user_admin_role(user) -> str | None:
    if not user or not getattr(user, "is_authenticated", False):
        return None
    if getattr(user, "is_superuser", False):
        return "super_admin"
    role_obj = AdminRole.objects.filter(user=user, is_active=True).first()
    return role_obj.role if role_obj else None


class AdminRBACPermission(permissions.BasePermission):
    allowed_roles: tuple[str, ...] = ("super_admin",)
    message = "Staff role or MFA verification required."

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not user or getattr(user, "is_anonymous_session", False) or not user.is_authenticated:
            return False
        if not getattr(user, "is_staff", False) and not getattr(user, "is_superuser", False):
            return False
        role_obj = AdminRole.objects.filter(user=user, is_active=True).first()
        role = role_obj.role if role_obj else ("super_admin" if user.is_superuser else None)
        if not role:
            return False

        # Enforce TOTP MFA when explicitly enabled on the staff account
        if role_obj and role_obj.mfa_enabled:
            if not get_sync_redis().get(f"admin_mfa_ok:{user.id}"):
                self.message = "Admin MFA verification required (/api/v1/auth/admin-mfa/verify/)."
                return False

        if role == "super_admin":
            return True
        required = getattr(view, "required_roles", self.allowed_roles)
        return role in required
