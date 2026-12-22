from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import List

SCAM_LINK_PATTERNS = [
    re.compile(r"https?://\S+", re.IGNORECASE),
    re.compile(r"\b(?:bit\.ly|tinyurl\.com|t\.me|wa\.me|telegram\.me)/\S+", re.IGNORECASE),
    re.compile(r"\b(?:whatsapp|telegram|cashapp|venmo|crypto|bitcoin|onlyfans)\b", re.IGNORECASE),
]

THREAT_PATTERNS = [
    re.compile(r"\b(?:kill you|i will hurt you|doxx|swat you|bomb threat)\b", re.IGNORECASE),
]

HATE_PATTERNS = [
    re.compile(r"\b(?:subhuman|racial slur|go die)\b", re.IGNORECASE),
]

HARASSMENT_PATTERNS = [
    re.compile(r"\b(?:send nudes|show boobs|shut up bitch|ugly loser|nobody wants you)\b", re.IGNORECASE),
]

SPAM_PATTERNS = [
    re.compile(r"(.)\1{9,}"),  # extreme repeated character spam
    re.compile(r"\b(?:free money|click my bio|dm me on insta|buy followers)\b", re.IGNORECASE),
]


@dataclass
class SafetyAssessment:
    risk_score: int
    flags: List[str] = field(default_factory=list)
    should_block_message: bool = False
    should_flag_for_human_review: bool = False
    reason: str = ""


def analyze_text_safety(text: str) -> SafetyAssessment:
    """
    Lightweight automated safety classifier for links, scams, spam, threats, and abuse.
    Note: Serious enforcement always requires human moderator review; automated checks
    only block obvious external spam/phishing links and surface risk signals.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        return SafetyAssessment(risk_score=0)

    flags: list[str] = []
    score = 0

    if any(p.search(cleaned) for p in THREAT_PATTERNS):
        flags.append("threat_signal")
        score += 65

    if any(p.search(cleaned) for p in HATE_PATTERNS):
        flags.append("hate_signal")
        score += 55

    if any(p.search(cleaned) for p in HARASSMENT_PATTERNS):
        flags.append("harassment_signal")
        score += 45

    if any(p.search(cleaned) for p in SCAM_LINK_PATTERNS):
        flags.append("external_link_or_scam")
        score += 45

    if any(p.search(cleaned) for p in SPAM_PATTERNS):
        flags.append("spam_pattern")
        score += 30

    should_block = (
        "external_link_or_scam" in flags
        or "threat_signal" in flags
        or "harassment_signal" in flags
        or score >= 60
    )
    reason = ""
    if "external_link_or_scam" in flags:
        reason = "External links, off-platform redirects, and solicitation messages are blocked for user safety."
    elif "threat_signal" in flags or "hate_signal" in flags or "harassment_signal" in flags:
        reason = "Message triggered Spokemint safety protection for abusive, harassing, or threatening language."
    elif should_block:
        reason = "Message triggered anti-spam protection."

    return SafetyAssessment(
        risk_score=min(100, score),
        flags=flags,
        should_block_message=should_block,
        should_flag_for_human_review=score >= 50,
        reason=reason,
    )


async def record_safety_strike_async(actor_key: str, assessment: SafetyAssessment) -> int:
    """
    Track transient safety strikes in Redis for repeat-offender risk signaling.
    Never applies automated permanent bans; surfaces elevated risk for moderator review.
    """
    if assessment.risk_score < 30:
        return 0
    from apps.core.redis_client import get_async_redis

    r = get_async_redis()
    strike_key = f"safety:strikes:24h:{actor_key}"
    strikes = int(await r.incr(strike_key))
    if strikes == 1:
        await r.expire(strike_key, 86400)
    return strikes
