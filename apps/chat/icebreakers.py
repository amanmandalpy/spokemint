from __future__ import annotations

import random
import requests
from django.conf import settings

ICEBREAKERS_BY_LANG = {
    "en": [
        "What's the best thing that happened to you this week?",
        "If you could teleport anywhere for coffee right now, where would you go?",
        "What song or show has been on repeat for you lately?",
    ],
    "hi": [
        "इस हफ्ते आपके साथ सबसे अच्छी चीज़ क्या हुई?",
        "अगर आप अभी दुनिया में कहीं भी घूमने जा सकते, तो कहाँ जाते?",
        "आजकल आप कौन-सा गाना या शो सबसे ज़्यादा देख रहे हैं?",
    ],
    "es": [
        "¿Qué fue lo mejor que te pasó esta semana?",
        "Si pudieras viajar a cualquier ciudad hoy, ¿cuál elegirías?",
        "¿Qué canción o serie has estado disfrutando últimamente?",
    ],
    "pt": [
        "Qual foi a melhor coisa que aconteceu na sua semana?",
        "Se você pudesse viajar para qualquer lugar hoje, para onde iria?",
        "Que música ou série você tem curtido ultimamente?",
    ],
    "fr": [
        "Quelle est la meilleure chose qui vous soit arrivée cette semaine ?",
        "Si vous pouviez voyager n'importe où aujourd'hui, où iriez-vous ?",
        "Quelle chanson ou série écoutez-vous en boucle ces jours-ci ?",
    ],
    "de": [
        "Was war das Beste, das dir diese Woche passiert ist?",
        "Wenn du heute überall hinreisen könntest, wohin würdest du fliegen?",
        "Welchen Song oder welche Serie feierst du gerade am meisten?",
    ],
    "ar": [
        "ما أفضل شيء حدث لك هذا الأسبوع؟",
        "لو استطعت السفر إلى أي مدينة الآن، أين ستذهب؟",
        "ما الأغنية أو المسلسل الذي تفضله هذه الأيام؟",
    ],
    "ja": [
        "今週いちばん良かった出来事は何ですか？",
        "今すぐ世界中どこでも行けるなら、どこに行きたいですか？",
        "最近よく聴いている曲や観ている作品はありますか？",
    ],
    "ko": [
        "이번 주에 있었던 가장 좋은 일은 무엇인가요?",
        "지금 당장 어디든 여행을 갈 수 있다면 어디로 가고 싶나요?",
        "요즘 자주 듣는 노래나 즐겨 보는 콘텐츠가 있나요?",
    ],
    "zh": [
        "这周发生在你身上最棒的事情是什么？",
        "如果现在可以瞬间移动到任何城市喝杯饮品，你会去哪里？",
        "最近有什么歌曲或电影让你一直单曲循环或回味？",
    ],
    "bn": [
        "এই সপ্তাহে আপনার সাথে সবচেয়ে ভালো কী ঘটেছে?",
        "এখনই বিশ্বের যেকোনো জায়গায় যেতে পারলে আপনি কোথায় যেতেন?",
        "সম্প্রতি কোন গান বা সিনেমা আপনার সবচেয়ে বেশি ভালো লেগেছে?",
    ],
    "id": [
        "Hal terbaik apa yang terjadi padamu minggu ini?",
        "Kalau bisa pergi ke kota mana saja hari ini, kamu ingin ke mana?",
        "Lagu atau film apa yang paling sering kamu putar akhir-akhir ini?",
    ],
    "ru": [
        "Какое самое приятное событие произошло с тобой на этой неделе?",
        "Если бы можно было прямо сейчас отправиться в любой город мира, куда бы ты поехал?",
        "Какую песню или фильм ты пересматриваешь или слушаешь чаще всего в последнее время?",
    ],
}

TOPIC_SUGGESTIONS = {
    "travel": [
        "What is the most memorable place you have ever visited?",
        "Do you prefer mountain retreats, historic cities, or coastal beaches?",
        "What is one local dish travelers must try in your country?",
    ],
    "gaming": [
        "What game have you sunk the most hours into without regretting a second?",
        "Co-op multiplayer or story-driven single-player campaigns?",
        "Which upcoming release or indie gem are you excited about?",
    ],
    "language_learning": [
        "What motivated you to start practicing a new language?",
        "What is a fun idiom or untranslatable phrase in your native language?",
        "Want to switch between English and your native language for 5 minutes?",
    ],
    "music": [
        "What artist or genre matches your mood today?",
        "Best live concert or acoustic performance you've ever heard?",
        "Do you play any instrument or curate playlists by vibe?",
    ],
    "technology": [
        "Which emerging technology excites or surprises you most this year?",
        "What app or workflow tool makes your daily life noticeably better?",
        "Are you building or learning anything technical right now?",
    ],
    "entertainment": [
        "What movie, series, or anime has an unforgettable plot twist for you?",
        "What comfort movie can you rewatch any weekend?",
        "Any hidden gem podcasts or documentaries worth recommending?",
    ],
    "follow_ups": [
        "That sounds fascinating — what got you started with that?",
        "Wait, tell me the story behind that! What happened next?",
        "How does your perspective on that compare with a year ago?",
    ],
}


def get_icebreakers(
    language_code: str,
    shared_interests: list[str] | None = None,
    category: str = "opening",
    refresh: bool = False,
) -> list[str]:
    lang = (language_code or "en").lower()[:8]
    pool: list[str] = []

    if shared_interests:
        for interest in shared_interests[:2]:
            label = interest.replace("_", " ").title()
            pool.append(f"You both like {label} — how did you first get into it?")
            for item in TOPIC_SUGGESTIONS.get(interest, []):
                if item not in pool:
                    pool.append(item)

    if category and category != "opening" and category in TOPIC_SUGGESTIONS:
        pool.extend(TOPIC_SUGGESTIONS[category])

    lang_defaults = list(ICEBREAKERS_BY_LANG.get(lang, ICEBREAKERS_BY_LANG["en"]))
    for p in lang_defaults:
        if p not in pool:
            pool.append(p)

    # Optional server-side LLM conversation starter generation when explicitly configured
    if refresh and settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY and category != "opening":
        try:
            topic_desc = ", ".join(shared_interests or [category])
            resp = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={
                    "model": "gpt-4o-mini",
                    "messages": [
                        {
                            "role": "system",
                            "content": "Generate 2 friendly, respectful 1-sentence icebreaker questions in the requested language. No private data.",
                        },
                        {"role": "user", "content": f"Language code: {lang}. Topic categories: {topic_desc}."},
                    ],
                    "max_tokens": 120,
                    "temperature": 0.8,
                },
                timeout=5,
            )
            if resp.ok:
                raw_txt = resp.json()["choices"][0]["message"]["content"]
                ai_lines = [ln.lstrip("-•0123456789. ").strip() for ln in raw_txt.splitlines() if len(ln.strip()) > 10]
                if ai_lines:
                    pool = ai_lines[:2] + pool
        except Exception:
            pass

    if refresh and len(pool) > 3:
        head = pool[:2] if shared_interests else []
        tail = [x for x in pool if x not in head]
        random.shuffle(tail)
        return (head + tail)[:4]

    return pool[:4]
