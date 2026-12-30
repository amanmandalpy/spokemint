"""
Django settings for Spokemint platform.
Supports PostgreSQL + Redis + LiveKit/WebRTC in production and zero-dependency
SQLite + FakeRedis fallback in local dev/test when external daemons are absent.
"""

from __future__ import annotations

import os
import socket
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlparse

import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env")


def _env_bool(name: str, default: bool = False) -> bool:
    val = os.environ.get(name)
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


def _redis_is_reachable(redis_url: str) -> bool:
    if not redis_url:
        return False
    try:
        parsed = urlparse(redis_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 6379
        with socket.create_connection((host, port), timeout=0.35):
            return True
    except OSError:
        return False


from django.core.exceptions import ImproperlyConfigured

_DEV_SECRET_FALLBACK = "dev-only-insecure-spokemint-secret-change-in-production-6f8a2b1c9d4e7f"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", _DEV_SECRET_FALLBACK)
DEBUG = _env_bool("DJANGO_DEBUG", True)

if not DEBUG and SECRET_KEY == _DEV_SECRET_FALLBACK:
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set to a strong secret when DJANGO_DEBUG=False.")

ALLOWED_HOSTS = _env_list(
    "DJANGO_ALLOWED_HOSTS",
    "localhost,127.0.0.1,testserver,spokemint.chat,www.spokemint.chat,api.spokemint.chat",
)
TRUSTED_PROXY_IPS = _env_list(
    "TRUSTED_PROXY_IPS",
    "127.0.0.1,::1",
)
ALLOW_LAN_AND_TUNNEL_ORIGINS = _env_bool("ALLOW_LAN_AND_TUNNEL_ORIGINS", DEBUG)
if ALLOW_LAN_AND_TUNNEL_ORIGINS:
    for _host in (".trycloudflare.com", ".ngrok-free.app", ".ngrok.io"):
        if _host not in ALLOWED_HOSTS:
            ALLOWED_HOSTS.append(_host)
    if "*" not in ALLOWED_HOSTS and DEBUG:
        # Permit LAN IP access (e.g. 192.168.x.x) during local multi-device testing when DEBUG=True
        ALLOWED_HOSTS.append("*")

INSTALLED_APPS = [
    "jazzmin",
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "channels",
    "apps.core",
    "apps.accounts",
    "apps.matchmaking",
    "apps.chat",
    "apps.rtc",
    "apps.moderation",
    "apps.subscriptions",
    "apps.payments",
    "apps.notifications",
    "apps.analytics",
    "apps.community",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "apps.core.middleware.SecurityHeadersMiddleware",
    "apps.core.middleware.StructuredRequestLogMiddleware",
]

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# Database
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if DATABASE_URL:
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=int(os.environ.get("DB_CONN_MAX_AGE", "60")),
            conn_health_checks=True,
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
            "OPTIONS": {"timeout": 20},
        }
    }

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Redis & Channels
REDIS_URL = os.environ.get("REDIS_URL", "redis://127.0.0.1:6379/0").strip()
USE_FAKEREDIS_FALLBACK = _env_bool("USE_FAKEREDIS_FALLBACK", True)
FORCE_IN_MEMORY_CHANNELS = _env_bool("FORCE_IN_MEMORY_CHANNELS", False)
REDIS_LIVE = (not FORCE_IN_MEMORY_CHANNELS) and _redis_is_reachable(REDIS_URL)

if REDIS_LIVE:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [REDIS_URL]},
        }
    }
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": REDIS_URL,
        }
    }
else:
    CHANNEL_LAYERS = {
        "default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}
    }
    CACHES = {
        "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
    }

# Celery
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL", REDIS_URL)
CELERY_RESULT_BACKEND = os.environ.get("CELERY_RESULT_BACKEND", REDIS_URL)
CELERY_TASK_ALWAYS_EAGER = not REDIS_LIVE
CELERY_TASK_TIME_LIMIT = 120
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"

# CORS & CSRF
CORS_ALLOWED_ORIGINS = _env_list(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080,https://spokemint.chat,https://www.spokemint.chat",
)
CORS_ALLOWED_ORIGIN_REGEXES = (
    [
        r"^https://[a-z0-9-]+\.trycloudflare\.com$",
        r"^https://[a-z0-9-]+\.ngrok-free\.app$",
        r"^http://192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$",
        r"^http://10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$",
    ]
    if ALLOW_LAN_AND_TUNNEL_ORIGINS
    else []
)
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = [
    "accept",
    "authorization",
    "content-type",
    "origin",
    "x-anonymous-token",
    "x-csrftoken",
    "x-requested-with",
]

CSRF_TRUSTED_ORIGINS = _env_list(
    "CSRF_TRUSTED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080,https://*.trycloudflare.com,https://*.ngrok-free.app,https://spokemint.chat,https://www.spokemint.chat",
)

# Production TLS cookies when DEBUG is False
if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = _env_bool("SECURE_SSL_REDIRECT", True)
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
X_FRAME_OPTIONS = "DENY"

# REST Framework & JWT
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "apps.accounts.authentication.SpokemintJWTAuthentication",
        "apps.accounts.authentication.AnonymousSessionAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_THROTTLE_CLASSES": (
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "anon": "600/min",
        "user": "1200/min",
        "auth": "60/min",
        "report": "25/hour",
        "matchmaking": "120/min",
    },
    "DEFAULT_RENDERER_CLASSES": (
        ("rest_framework.renderers.JSONRenderer",)
        if not DEBUG
        else (
            "rest_framework.renderers.JSONRenderer",
            "rest_framework.renderers.BrowsableAPIRenderer",
        )
    ),
    "EXCEPTION_HANDLER": "apps.core.exceptions.spokemint_exception_handler",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=int(os.environ.get("JWT_ACCESS_TOKEN_MINUTES", "15"))),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=int(os.environ.get("JWT_REFRESH_TOKEN_DAYS", "7"))),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "SIGNING_KEY": os.environ.get("JWT_SIGNING_KEY", SECRET_KEY),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
}

# Platform Security, Privacy & Integrations
_DEV_SALT_FALLBACK = "spokemint-dev-ip-salt-replace-in-prod"
IP_HASH_SALT = os.environ.get("IP_HASH_SALT", _DEV_SALT_FALLBACK)
if not DEBUG and IP_HASH_SALT == _DEV_SALT_FALLBACK:
    raise ImproperlyConfigured("IP_HASH_SALT must be configured when DJANGO_DEBUG=False.")
ANONYMOUS_SESSION_TTL_HOURS = int(os.environ.get("ANONYMOUS_SESSION_TTL_HOURS", "24"))
AGE_CONSENT_TTL_DAYS = int(os.environ.get("AGE_CONSENT_TTL_DAYS", "30"))
CURRENT_TERMS_VERSION = "2026.12"
CURRENT_PRIVACY_VERSION = "2026.12"

EPHEMERAL_CHAT_DEFAULT = _env_bool("EPHEMERAL_CHAT_DEFAULT", True)
PERSIST_MESSAGES = _env_bool("PERSIST_MESSAGES", False)
RETENTION_SESSION_DAYS = int(os.environ.get("RETENTION_SESSION_DAYS", "30"))
RETENTION_REPORT_DAYS = int(os.environ.get("RETENTION_REPORT_DAYS", "90"))

# WebRTC / TURN / LiveKit
RTC_PROVIDER = os.environ.get("RTC_PROVIDER", "webrtc_p2p")
STUN_URLS = _env_list(
    "STUN_URLS",
    "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302,stun:stun.cloudflare.com:3478",
)
TURN_URLS = _env_list("TURN_URLS", "")
TURN_SECRET = os.environ.get("TURN_SECRET", "")
TURN_USERNAME = os.environ.get("TURN_USERNAME", "")
TURN_PASSWORD = os.environ.get("TURN_PASSWORD", "")
TURN_TTL_SECONDS = int(os.environ.get("TURN_TTL_SECONDS", "600"))
LIVEKIT_URL = os.environ.get("LIVEKIT_URL", "")
LIVEKIT_API_KEY = os.environ.get("LIVEKIT_API_KEY", "")
LIVEKIT_API_SECRET = os.environ.get("LIVEKIT_API_SECRET", "")

# Razorpay & Google OAuth & Translation & FCM
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")
RAZORPAY_WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
GOOGLE_OAUTH_CLIENT_ID = os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "")
TRANSLATION_PROVIDER = os.environ.get("TRANSLATION_PROVIDER", "auto")
LIBRETRANSLATE_URL = os.environ.get("LIBRETRANSLATE_URL", "")
LIBRETRANSLATE_API_KEY = os.environ.get("LIBRETRANSLATE_API_KEY", "")
DEEPL_API_KEY = os.environ.get("DEEPL_API_KEY", "")
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "none")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")
FCM_SERVER_KEY = os.environ.get("FCM_SERVER_KEY", "")
FIREBASE_CREDENTIALS_PATH = os.environ.get("FIREBASE_CREDENTIALS_PATH", "").strip()
EMAIL_BACKEND = os.environ.get("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "no-reply@spokemint.chat")

# Jazzmin Admin Branding & Executive Theme
JAZZMIN_SETTINGS = {
    "site_title": "Spokemint Admin",
    "site_header": "Spokemint Operations",
    "site_brand": "Spokemint Control",
    "site_logo": "core/spokemint_logo.svg",
    "login_logo": "core/spokemint_logo.svg",
    "site_icon": "core/spokemint_logo.svg",
    "site_logo_classes": "",
    "welcome_sign": "Spokemint Trust, Safety & Platform Control",
    "copyright": "Spokemint Platform",
    "custom_css": "core/admin_theme.css",
    "topmenu_links": [
        {"name": "Command Center", "url": "/admin-portal", "new_window": False},
        {"name": "Live Site", "url": "/", "new_window": False},
    ],
    "icons": {
        "auth": "fas fa-users-cog",
        "auth.Group": "fas fa-user-shield",
        "accounts": "fas fa-id-badge",
        "accounts.User": "fas fa-user-check",
        "accounts.AnonymousSession": "fas fa-user-secret",
        "analytics": "fas fa-chart-line",
        "chat": "fas fa-comments",
        "community": "fas fa-globe",
        "core": "fas fa-cogs",
        "matchmaking": "fas fa-random",
        "moderation": "fas fa-shield-alt",
        "notifications": "fas fa-bell",
        "rtc": "fas fa-video",
        "subscriptions": "fas fa-crown",
        "token_blacklist": "fas fa-ban",
    },
    "show_ui_builder": False,
}

JAZZMIN_UI_TWEAKS = {
    "navbar": "navbar-dark",
    "no_navbar_border": False,
    "navbar_fixed": True,
    "sidebar_fixed": True,
    "sidebar": "sidebar-dark-info",
    "accent": "accent-info",
    "sidebar_nav_flat_style": True,
    "theme": "default",
    "button_classes": {
        "primary": "btn-primary",
        "secondary": "btn-secondary",
        "info": "btn-info",
        "warning": "btn-warning",
        "danger": "btn-danger",
        "success": "btn-success",
    },
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "structured": {
            "format": "[%(asctime)s] %(levelname)s %(name)s: %(message)s",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "structured",
        }
    },
    "root": {"handlers": ["console"], "level": "INFO"},
    "loggers": {
        "spokemint": {"handlers": ["console"], "level": "INFO", "propagate": False},
    },
}

SENTRY_DSN = os.environ.get("SENTRY_DSN", "").strip()
if SENTRY_DSN:
    try:
        import sentry_sdk
        from sentry_sdk.integrations.django import DjangoIntegration

        sentry_sdk.init(
            dsn=SENTRY_DSN,
            integrations=[DjangoIntegration()],
            send_default_pii=False,
            traces_sample_rate=float(os.environ.get("SENTRY_TRACES_SAMPLE_RATE", "0.1")),
        )
    except ImportError:
        pass
