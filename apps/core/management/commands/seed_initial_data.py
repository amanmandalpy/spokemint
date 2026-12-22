from django.core.management.base import BaseCommand
from apps.community.models import CommunityRoom
from apps.core.models import Country, FAQItem, Language, PlatformSetting, SiteContent

LANGUAGES = [
    ("en", "English", "English", False),
    ("hi", "Hindi", "हिंदी", False),
    ("es", "Spanish", "Español", False),
    ("pt", "Portuguese", "Português", False),
    ("fr", "French", "Français", False),
    ("de", "German", "Deutsch", False),
    ("ar", "Arabic", "العربية", True),
    ("ja", "Japanese", "日本語", False),
    ("ko", "Korean", "한국어", False),
    ("zh", "Chinese", "中文", False),
    ("bn", "Bengali", "বাংলা", False),
    ("id", "Indonesian", "Bahasa Indonesia", False),
    ("ru", "Russian", "Русский", False),
]

COMMUNITY_ROOMS = [
    ("english-learning", "English Learning Lounge", "english_learning", "Practice everyday English conversation respectfully with learners and native speakers.", "en"),
    ("hindi-conversations", "Hindi Conversations", "hindi_conversations", "Friendly Hindi and Hinglish conversations about culture, life, and music.", "hi"),
    ("tech-discussions", "Technology & AI Builders", "technology", "Discuss software, web apps, gadgets, startups, and engineering ideas.", "en"),
    ("gaming-squad", "Gaming & Esports Hub", "gaming", "Chat about PC, console, indie, and mobile games with fellow players.", "en"),
    ("world-travelers", "Global Travel Stories", "travel", "Share favorite destinations, travel tips, food, and cultural discoveries.", "en"),
    ("music-tastes", "Music & Playlist Exchange", "music", "Discover artists, concerts, instruments, and playlists across genres.", "en"),
    ("cinema-series", "Movies & Series Club", "movies", "Talk cinema, anime, documentaries, and weekend watchlists (no spoilers!).", "en"),
    ("study-education", "Study & Knowledge Exchange", "education", "Accountability, language study tips, careers, and lifelong learning.", "en"),
]

COUNTRIES = [
    ("IN", "India", "asia"),
    ("US", "United States", "north_america"),
    ("CA", "Canada", "north_america"),
    ("GB", "United Kingdom", "europe"),
    ("DE", "Germany", "europe"),
    ("FR", "France", "europe"),
    ("ES", "Spain", "europe"),
    ("IT", "Italy", "europe"),
    ("NL", "Netherlands", "europe"),
    ("BR", "Brazil", "south_america"),
    ("AR", "Argentina", "south_america"),
    ("MX", "Mexico", "north_america"),
    ("JP", "Japan", "asia"),
    ("KR", "South Korea", "asia"),
    ("SG", "Singapore", "asia"),
    ("ID", "Indonesia", "asia"),
    ("AE", "United Arab Emirates", "middle_east"),
    ("SA", "Saudi Arabia", "middle_east"),
    ("TR", "Turkey", "middle_east"),
    ("AU", "Australia", "oceania"),
    ("NG", "Nigeria", "africa"),
    ("ZA", "South Africa", "africa"),
]

FAQS_EN = [
    (
        "Is Spokemint free to use without registration?",
        "Yes. You can start an ephemeral anonymous text, voice, or video chat after completing our 18+ eligibility check—no mandatory signup required. Optional accounts unlock session history controls, saved preferences, and Premium filters.",
    ),
    (
        "Does Spokemint store my messages, video calls, or audio?",
        "No. Private text chats are ephemeral by default and are not stored in our database. Video and voice streams flow over encrypted WebRTC connections and are never recorded or archived by default.",
    ),
    (
        "How does the 18+ eligibility and safety system work?",
        "Spokemint is strictly for adults aged 18 and over. Before entering any queue, users must complete a birth-year eligibility attestation and agree to our community safety pledge. Anyone suspected of being underage can be reported in one click for immediate session termination and human review.",
    ),
    (
        "Are gender and country matching filters guaranteed?",
        "No. Self-declared gender tags are unverified user selections and are never represented as identity-verified. Country, region, and gender preferences prioritize compatible online participants when available, without guaranteeing a specific demographic match.",
    ),
    (
        "How do Premium memberships and Razorpay refunds work?",
        "Spokemint offers optional Weekly, Monthly, and Yearly Premium passes powered by Razorpay with server-side signature verification. Unused passes are eligible for refund requests within 7 days of purchase, and you can restore active passes using your restore key.",
    ),
    (
        "What happens when I click Report or Block?",
        "Clicking Block immediately terminates matching between you and that participant permanently. Submitting a Report also blocks the participant, attaches non-content session metadata to a moderation case, and routes serious issues to human moderators.",
    ),
]


class Command(BaseCommand):
    help = "Seed languages, countries, default platform settings, FAQs, and core CMS pages."

    def handle(self, *args, **options):
        for code, name, native_name, is_rtl in LANGUAGES:
            Language.objects.update_or_create(
                code=code,
                defaults={
                    "name": name,
                    "native_name": native_name,
                    "is_rtl": is_rtl,
                    "is_active": True,
                },
            )

        for code, name, region in COUNTRIES:
            Country.objects.update_or_create(
                code=code,
                defaults={"name": name, "region": region, "is_active": True},
            )

        for slug, name, category, desc, lang_code in COMMUNITY_ROOMS:
            CommunityRoom.objects.update_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "category": category,
                    "description": desc,
                    "language_code": lang_code,
                    "max_capacity": 25,
                    "is_active": True,
                },
            )

        defaults = {
            "minimum_age": {"value": 18},
            "ephemeral_chat_default": {"enabled": True},
            "match_queue_ttl_seconds": {"value": 120},
            "skip_cooldown_seconds": {"value": 180},
            "dpdp_retention": {"session_days": 30, "report_days": 90, "anon_hours": 24},
            "moderation_policy": {"require_human_review_for_permanent_ban": True},
        }
        for key, val in defaults.items():
            PlatformSetting.objects.get_or_create(key=key, defaults={"value_json": val})

        if not FAQItem.objects.filter(language_code="en").exists():
            for idx, (q, a) in enumerate(FAQS_EN):
                FAQItem.objects.create(
                    language_code="en",
                    question=q,
                    answer=a,
                    sort_order=idx + 1,
                    is_published=True,
                )

        SiteContent.objects.get_or_create(
            slug="about",
            language_code="en",
            defaults={
                "title": "About Spokemint",
                "body_markdown": "Spokemint connects adults worldwide for respectful, ephemeral text, voice, and video conversations built on strong safety and privacy principles.",
                "seo_description": "Learn about Spokemint's mission for safe, ephemeral international communication.",
            },
        )

        self.stdout.write(self.style.SUCCESS("Seeded Spokemint initial reference data cleanly."))
