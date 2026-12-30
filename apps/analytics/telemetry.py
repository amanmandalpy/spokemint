from __future__ import annotations

import hashlib
import re
from urllib.parse import urlparse

from django.conf import settings
from django.utils import timezone

from apps.accounts.actors import ActorContext
from apps.analytics.models import PageViewEvent, VisitSession
from apps.analytics.presence import record_presence_sync

FEATURE_PATH_MAP = {
    "": "home",
    "/": "home",
    "/chat": "live_chat",
    "/rooms": "topic_rooms",
    "/explore": "explore",
    "/friends": "friends",
    "/premium": "premium",
    "/auth": "authentication",
    "/account": "account_center",
    "/safety-guide": "safety",
    "/status": "system_status",
    "/text-chat": "text_landing",
    "/voice-chat": "voice_landing",
    "/video-chat": "video_landing",
}


def parse_user_agent(ua: str) -> tuple[str, str, str]:
    """Extract normalized (device_type, browser, os) cleanly without heavy external libraries."""
    raw = (ua or "")[:500]
    low = raw.lower()

    if any(k in low for k in ("ipad", "tablet", "playbook", "silk")) or (
        "android" in low and "mobile" not in low
    ):
        device = "tablet"
    elif any(k in low for k in ("mobi", "iphone", "ipod", "android", "windows phone")):
        device = "mobile"
    else:
        device = "desktop"

    if "edg/" in low or "edge/" in low:
        browser = "Edge"
    elif "opr/" in low or "opera" in low:
        browser = "Opera"
    elif "firefox/" in low or "fxios" in low:
        browser = "Firefox"
    elif "chrome/" in low or "crios/" in low:
        browser = "Chrome"
    elif "safari/" in low and "chrome" not in low:
        browser = "Safari"
    elif "spokemintandroid" in low or "okhttp" in low:
        browser = "Spokemint Android"
    else:
        browser = "Other"

    if "android" in low:
        os_name = "Android"
    elif "iphone" in low or "ipad" in low or "ipod" in low:
        os_name = "iOS"
    elif "windows" in low:
        os_name = "Windows"
    elif "mac os x" in low or "macintosh" in low:
        os_name = "macOS"
    elif "linux" in low:
        os_name = "Linux"
    else:
        os_name = "Other"

    return device, browser, os_name


def normalize_referrer(referrer: str, site_hosts: tuple[str, ...] = ("spokemint.chat", "127.0.0.1", "localhost")) -> str:
    ref = (referrer or "").strip()
    if not ref:
        return "direct"
    if ref.startswith("referral:"):
        return "referral"
    try:
        host = (urlparse(ref).hostname or "").lower()
    except Exception:
        return "other"
    if not host:
        return "direct"
    if any(host == h or host.endswith(f".{h}") for h in site_hosts):
        return "internal"
    if any(s in host for s in ("google.", "bing.", "duckduckgo.", "yahoo.", "baidu.", "yandex.")):
        return "search"
    if any(s in host for s in ("t.co", "twitter.", "x.com", "instagram.", "facebook.", "reddit.", "youtube.", "linkedin.", "whatsapp", "telegram")):
        return "social"
    return host[:60]


def normalize_path(path: str) -> str:
    clean = (path or "/").split("?")[0].split("#")[0].strip() or "/"
    if not clean.startswith("/"):
        clean = f"/{clean}"
    if len(clean) > 1 and clean.endswith("/"):
        clean = clean.rstrip("/")
    return clean[:120]


def resolve_feature_tag(path: str) -> str:
    return FEATURE_PATH_MAP.get(path, "info_pages")


def make_visitor_hash(ip_hash: str, ua: str) -> str:
    seed = f"{settings.SECRET_KEY}:{ip_hash}:{ua[:120]}".encode("utf-8")
    return hashlib.sha256(seed).hexdigest()


def record_visit_hit(
    *,
    visit_key: str,
    ip_hash: str,
    user_agent: str,
    path: str,
    referrer: str,
    country_code: str,
    duration_delta_s: int,
    user=None,
    is_pageview: bool = True,
) -> VisitSession | None:
    clean_key = re.sub(r"[^a-zA-Z0-9_-]", "", (visit_key or ""))[:64]
    if not clean_key:
        return None
    norm_path = normalize_path(path)
    if norm_path.startswith("/admin") or norm_path.startswith("/api"):
        return None

    device, browser, os_name = parse_user_agent(user_agent)
    visitor_hash = make_visitor_hash(ip_hash, user_agent)
    ref_source = normalize_referrer(referrer)
    clean_country = (country_code or "ZZ").upper()[:2] or "ZZ"

    actor_key = ""
    if user is not None and getattr(user, "is_authenticated", False):
        try:
            actor_key = ActorContext.from_principal(user).actor_key
            record_presence_sync(actor_key, mode="idle", extra={"current_page": norm_path})
        except Exception:
            actor_key = ""

    now = timezone.now()
    existing = VisitSession.objects.filter(visit_key=clean_key).first()
    delta = max(0, min(600, int(duration_delta_s or 0)))

    if existing is None:
        prior_exists = VisitSession.objects.filter(visitor_hash=visitor_hash).exists()
        is_interactive = norm_path in ("/chat", "/rooms", "/friends")
        visit = VisitSession.objects.create(
            visit_key=clean_key,
            visitor_hash=visitor_hash,
            actor_key=actor_key,
            first_path=norm_path,
            last_path=norm_path,
            referrer_source=ref_source if ref_source != "internal" else "direct",
            device_type=device,
            browser=browser,
            os=os_name,
            country_code=clean_country,
            page_views_count=1 if is_pageview else 0,
            duration_seconds=delta,
            is_returning=prior_exists,
            is_bounced=not is_interactive and delta < 10,
            last_seen_at=now,
        )
    else:
        visit = existing
        update_fields = ["last_seen_at", "last_path", "duration_seconds", "is_bounced"]
        visit.last_seen_at = now
        visit.last_path = norm_path
        visit.duration_seconds = min(86400, visit.duration_seconds + delta)
        if is_pageview:
            visit.page_views_count += 1
            update_fields.append("page_views_count")
        if actor_key and not visit.actor_key:
            visit.actor_key = actor_key
            update_fields.append("actor_key")
        if visit.page_views_count > 1 or visit.duration_seconds >= 10 or norm_path in ("/chat", "/rooms"):
            visit.is_bounced = False
        visit.save(update_fields=update_fields)

    if is_pageview:
        PageViewEvent.objects.create(
            visit_session=visit,
            path=norm_path,
            feature_tag=resolve_feature_tag(norm_path),
        )
    return visit
