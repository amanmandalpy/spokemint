from __future__ import annotations

import hashlib
import unicodedata
import requests
from django.conf import settings

from apps.core.redis_client import get_sync_redis

SUPPORTED_TRANSLATION_LANGS = {
    "en", "hi", "es", "pt", "fr", "de", "ar", "ja", "ko", "zh", "bn", "id", "ru",
}


def detect_language_script(text: str) -> str:
    """
    Lightweight, zero-external-API language & script detector covering the 13 launch languages.
    Detects non-Latin scripts deterministically and uses high-signal lexical tokens for Latin scripts.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        return "en"

    counts = {"hi": 0, "ar": 0, "ja": 0, "ko": 0, "zh": 0, "bn": 0, "ru": 0}
    for ch in cleaned:
        cp = ord(ch)
        if 0x0900 <= cp <= 0x097F:
            counts["hi"] += 1
        elif 0x0600 <= cp <= 0x06FF or 0x0750 <= cp <= 0x077F:
            counts["ar"] += 1
        elif 0x0980 <= cp <= 0x09FF:
            counts["bn"] += 1
        elif 0x3040 <= cp <= 0x30FF or 0x31F0 <= cp <= 0x31FF:
            counts["ja"] += 1
        elif 0xAC00 <= cp <= 0xD7AF or 0x1100 <= cp <= 0x11FF:
            counts["ko"] += 1
        elif 0x4E00 <= cp <= 0x9FFF:
            counts["zh"] += 1
        elif 0x0400 <= cp <= 0x04FF:
            counts["ru"] += 1

    # Japanese kanji mix uses ja if any kana exists
    if counts["ja"] > 0:
        return "ja"
    best_script = max(counts, key=lambda k: counts[k])
    if counts[best_script] >= 2:
        return best_script

    lower = f" {cleaned.lower()} "
    latin_clues = {
        "es": (" hola ", " gracias ", " como estas", " por favor ", " que tal", " amigos ", " buenos "),
        "pt": (" olá ", " obrigado ", " tudo bem", " você ", " boa noite", " bom dia"),
        "fr": (" bonjour ", " merci ", " salut ", " comment ", " s'il vous ", " je suis "),
        "de": (" hallo ", " danke ", " guten ", " wie geht", " bitte ", " ich bin "),
        "id": (" halo ", " terima kasih", " apa kabar", " selamat ", " saya ", " kamu "),
    }
    for code, cues in latin_clues.items():
        if any(cue in lower for cue in cues) or any(
            unicodedata.category(c) == "Mn" and code in ("es", "pt", "fr") for c in cleaned
        ):
            if any(cue in lower for cue in cues):
                return code
    return "en"


def translate_text(text: str, target_lang: str, source_lang: str = "auto") -> dict:
    """
    Privacy-safe translation service with Redis 24h caching (anonymous hash keys only).
    Calls configured provider (LibreTranslate or DeepL) server-side; returns honest
    graceful fallback notice when no external translation provider is configured.
    """
    target = (target_lang or "en").strip().lower()[:8]
    if target not in SUPPORTED_TRANSLATION_LANGS:
        target = "en"

    cleaned = (text or "").strip()
    if not any(ch.isalpha() for ch in cleaned):
        return {
            "available": True,
            "same_language": True,
            "detected_language": target,
            "target_language": target,
            "translated_text": text,
            "cached": False,
            "provider": "same_language",
        }

    detected = detect_language_script(text) if source_lang in ("", "auto") else source_lang.lower()[:8]
    if detected == target:
        return {
            "available": True,
            "same_language": True,
            "detected_language": detected,
            "target_language": target,
            "translated_text": text,
            "cached": False,
            "provider": "same_language",
        }

    digest = hashlib.sha256(text[:1000].encode("utf-8")).hexdigest()
    cache_key = f"tr:{detected}:{target}:{digest}"
    r = get_sync_redis()
    cached_val = r.get(cache_key)
    if cached_val:
        return {
            "available": True,
            "same_language": False,
            "detected_language": detected,
            "target_language": target,
            "translated_text": cached_val,
            "cached": True,
            "provider": settings.TRANSLATION_PROVIDER,
        }

    provider = (settings.TRANSLATION_PROVIDER or "auto").strip().lower()

    if provider in ("libretranslate", "auto") and settings.LIBRETRANSLATE_URL:
        payload = {"q": text[:1000], "source": "auto", "target": target, "format": "text"}
        if settings.LIBRETRANSLATE_API_KEY:
            payload["api_key"] = settings.LIBRETRANSLATE_API_KEY
        resp = requests.post(
            f"{settings.LIBRETRANSLATE_URL.rstrip('/')}/translate",
            json=payload,
            timeout=6,
        )
        resp.raise_for_status()
        translated = resp.json().get("translatedText", "")
        if translated:
            r.set(cache_key, translated, ex=86400)
        return {
            "available": True,
            "same_language": False,
            "detected_language": detected,
            "target_language": target,
            "translated_text": translated,
            "cached": False,
            "provider": "libretranslate",
        }

    if provider in ("deepl", "auto") and settings.DEEPL_API_KEY:
        resp = requests.post(
            "https://api-free.deepl.com/v2/translate",
            headers={"Authorization": f"DeepL-Auth-Key {settings.DEEPL_API_KEY}"},
            data={"text": text[:1000], "target_lang": target.upper()},
            timeout=6,
        )
        resp.raise_for_status()
        items = resp.json().get("translations", [])
        translated = items[0].get("text", "") if items else ""
        if translated:
            r.set(cache_key, translated, ex=86400)
        return {
            "available": True,
            "same_language": False,
            "detected_language": detected,
            "target_language": target,
            "translated_text": translated,
            "cached": False,
            "provider": "deepl",
        }

    if provider in ("mymemory", "auto"):
        lang_map = {"zh": "zh-CN"}
        src_pair = lang_map.get(detected, detected)
        dst_pair = lang_map.get(target, target)
        try:
            resp = requests.get(
                "https://api.mymemory.translated.net/get",
                params={"q": text[:500], "langpair": f"{src_pair}|{dst_pair}"},
                timeout=6,
            )
            if resp.status_code == 200:
                data = resp.json()
                translated = str(data.get("responseData", {}).get("translatedText", "")).strip()
                resp_status = int(data.get("responseStatus") or 200)
                if translated and resp_status == 200:
                    r.set(cache_key, translated, ex=86400)
                    return {
                        "available": True,
                        "same_language": False,
                        "detected_language": detected,
                        "target_language": target,
                        "translated_text": translated,
                        "cached": False,
                        "provider": "mymemory",
                    }
        except requests.RequestException:
            pass
        return {
            "available": False,
            "fallback_used": True,
            "detected_language": detected,
            "target_language": target,
            "translated_text": text,
            "provider": "mymemory_fallback",
            "detail": f"Detected '{detected}' message; instant provider rate-limited or unavailable for this snippet.",
        }

    return {
        "available": False,
        "fallback_used": True,
        "detected_language": detected,
        "target_language": target,
        "provider": "unconfigured",
        "detail": (
            f"Detected '{detected}' message cleanly, but live external translation is disabled until "
            "TRANSLATION_PROVIDER=libretranslate (with LIBRETRANSLATE_URL), deepl (with DEEPL_API_KEY), or auto/mymemory is enabled."
        ),
    }
