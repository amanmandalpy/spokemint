from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import serializers

from apps.accounts.models import User, UserPreferences, UserProfile


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=10, max_length=128)
    display_handle = serializers.CharField(max_length=40, required=False, allow_blank=True)
    country_code = serializers.CharField(max_length=2, required=False, default="US")
    language_code = serializers.CharField(max_length=8, required=False, default="en")
    referral_code = serializers.CharField(max_length=24, required=False, allow_blank=True)

    def validate_email(self, value: str) -> str:
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return normalized

    def validate_password(self, value: str) -> str:
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value


class LoginSerializer(serializers.Serializer):
    email = serializers.CharField(max_length=254, required=False, allow_blank=True)
    username = serializers.CharField(max_length=254, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        ident = (attrs.get("email") or attrs.get("username") or "").strip()
        if not ident:
            raise serializers.ValidationError({"email": "Email or username is required."})
        return attrs


class AnonymousSessionCreateSerializer(serializers.Serializer):
    country_code = serializers.CharField(max_length=2, required=False, default="US")
    language_code = serializers.CharField(max_length=8, required=False, default="en")
    device_fingerprint = serializers.CharField(max_length=128, required=False, allow_blank=True)


class AgeConsentSerializer(serializers.Serializer):
    birth_year = serializers.IntegerField(min_value=1900, max_value=2100)
    accepted_terms = serializers.BooleanField()
    accepted_privacy = serializers.BooleanField()
    dpdp_consent = serializers.BooleanField()

    def validate(self, attrs):
        current_year = timezone.now().year
        age = current_year - attrs["birth_year"]
        if age < 18:
            raise serializers.ValidationError(
                {"birth_year": "Spokemint is strictly restricted to adults aged 18 and older."}
            )
        if age > 120:
            raise serializers.ValidationError({"birth_year": "Please enter a valid birth year."})
        if not (attrs["accepted_terms"] and attrs["accepted_privacy"] and attrs["dpdp_consent"]):
            raise serializers.ValidationError(
                "You must acknowledge the 18+ safety terms, privacy policy, and DPDP data notice."
            )
        return attrs


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = (
            "display_name",
            "bio",
            "avatar_key",
            "declared_gender",
            "country_code",
            "language_code",
            "preferred_languages",
            "interests",
            "avatar_color",
            "country_visibility",
            "profile_visibility",
            "show_premium_badge",
        )

    def validate_avatar_key(self, value):
        allowed = {"mint", "orbit", "spark", "wave", "atlas", "nova"}
        cleaned = str(value or "mint").strip().lower()
        return cleaned if cleaned in allowed else "mint"

    def validate_preferred_languages(self, value):
        if not isinstance(value, list) or len(value) > 6:
            raise serializers.ValidationError("Select up to 6 preferred languages.")
        return [str(x).strip().lower()[:8] for x in value if str(x).strip()]

    def validate_interests(self, value):
        if not isinstance(value, list) or len(value) > 10:
            raise serializers.ValidationError("Provide up to 10 interest tags.")
        cleaned = [str(item).strip().lower().replace(" ", "_")[:24] for item in value if str(item).strip()]
        return cleaned


class PreferencesSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserPreferences
        fields = (
            "preferred_mode",
            "discovery_mode",
            "preferred_gender",
            "preferred_country_code",
            "preferred_region",
            "preferred_language_code",
            "safe_video_blur",
            "auto_translate",
            "sound_effects",
            "allow_friend_requests",
            "allow_reconnection",
            "language_visibility",
            "speech_captions_consent",
            "image_safety_consent",
            "notification_prefs_json",
            "theme_preference",
        )


class GoogleLoginSerializer(serializers.Serializer):
    id_token = serializers.CharField()


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, min_length=10, max_length=128)

    def validate_new_password(self, value: str) -> str:
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=10, max_length=128)

    def validate_new_password(self, value: str) -> str:
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value
