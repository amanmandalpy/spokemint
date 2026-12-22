export type LangCode = "en" | "hi" | "es" | "pt" | "fr" | "de" | "ar" | "ja" | "ko" | "zh" | "bn" | "id" | "ru";

export interface LangMeta {
  code: LangCode;
  label: string;
  nativeName: string;
  rtl: boolean;
}

export const SUPPORTED_LANGUAGES: LangMeta[] = [
  { code: "en", label: "English", nativeName: "English", rtl: false },
  { code: "hi", label: "Hindi", nativeName: "हिंदी", rtl: false },
  { code: "es", label: "Spanish", nativeName: "Español", rtl: false },
  { code: "pt", label: "Portuguese", nativeName: "Português", rtl: false },
  { code: "fr", label: "French", nativeName: "Français", rtl: false },
  { code: "de", label: "German", nativeName: "Deutsch", rtl: false },
  { code: "ar", label: "Arabic", nativeName: "العربية", rtl: true },
  { code: "ja", label: "Japanese", nativeName: "日本語", rtl: false },
  { code: "ko", label: "Korean", nativeName: "한국어", rtl: false },
  { code: "zh", label: "Chinese", nativeName: "中文", rtl: false },
  { code: "bn", label: "Bengali", nativeName: "বাংলা", rtl: false },
  { code: "id", label: "Indonesian", nativeName: "Bahasa Indonesia", rtl: false },
  { code: "ru", label: "Russian", nativeName: "Русский", rtl: false },
];

export interface TranslationBundle {
  nav: {
    chat: string;
    howItWorks: string;
    features: string;
    safety: string;
    premium: string;
    account: string;
    signIn: string;
    onlineNow: string;
  };
  hero: {
    badge: string;
    title: string;
    subtitle: string;
    textChat: string;
    voiceChat: string;
    videoChat: string;
    startChatting: string;
    anonNotice: string;
    adultNotice: string;
    languageLabel: string;
    genderFilterLabel: string;
    anyone: string;
    female: string;
    male: string;
    interestsLabel: string;
  };
  sections: {
    howTitle: string;
    howSubtitle: string;
    featuresTitle: string;
    safetyTitle: string;
    premiumTitle: string;
    faqTitle: string;
    mobileTitle: string;
  };
  chat: {
    readyTitle: string;
    searchingTitle: string;
    connectedWith: string;
    next: string;
    endChat: string;
    report: string;
    block: string;
    send: string;
    typePlaceholder: string;
    typing: string;
    cancelSearch: string;
    peerLeft: string;
    ephemeralNotice: string;
    ageGateTitle: string;
    ageGateButton: string;
    leaveButton: string;
  };
}

const en: TranslationBundle = {
  nav: {
    chat: "Live Chat",
    howItWorks: "How It Works",
    features: "Features",
    safety: "Safety & 18+",
    premium: "Premium",
    account: "Account",
    signIn: "Sign In",
    onlineNow: "online now",
  },
  hero: {
    badge: "Real-Time Global Conversations · WebRTC Encrypted",
    title: "Meet New People Around The World",
    subtitle:
      "Instant random text, HD voice, and real-time video conversations with adults across 150+ countries. Anonymous by default, protected by human-reviewed safety.",
    textChat: "Text Chat",
    voiceChat: "Voice Chat",
    videoChat: "Video Chat",
    startChatting: "Start Chatting",
    anonNotice: "Anonymous & Ephemeral — No mandatory signup, zero chat recording",
    adultNotice: "18+ Adults Only · Server-checked age eligibility & 1-click reporting",
    languageLabel: "Match Language",
    genderFilterLabel: "Partner Preference (Self-declared)",
    anyone: "Anyone",
    female: "Female",
    male: "Male",
    interestsLabel: "Topic Interests",
  },
  sections: {
    howTitle: "How Spokemint Connects You in Seconds",
    howSubtitle: "Three thoughtful steps designed for comfort, speed, and control.",
    featuresTitle: "Built for Authentic Human Connection",
    safetyTitle: "Safety, Privacy & DPDP Protection First",
    premiumTitle: "Optional Spokemint Premium Filters",
    faqTitle: "Frequently Asked Questions",
    mobileTitle: "Take Spokemint Everywhere on Android",
  },
  chat: {
    readyTitle: "Ready to Meet Someone New?",
    searchingTitle: "Finding a compatible partner...",
    connectedWith: "Connected with",
    next: "Next",
    endChat: "End Chat",
    report: "Report",
    block: "Block",
    send: "Send",
    typePlaceholder: "Write a respectful message...",
    typing: "is typing...",
    cancelSearch: "Cancel Search",
    peerLeft: "Your partner disconnected.",
    ephemeralNotice: "Ephemeral session: messages and calls are not stored or recorded.",
    ageGateTitle: "18+ Age Eligibility & Safety Agreement",
    ageGateButton: "Confirm 18+ & Continue",
    leaveButton: "Leave",
  },
};

const hi: TranslationBundle = {
  nav: {
    chat: "लाइव चैट",
    howItWorks: "कैसे काम करता है",
    features: "फीचर्स",
    safety: "सुरक्षा व 18+",
    premium: "प्रीमियम",
    account: "खाता",
    signIn: "साइन इन",
    onlineNow: "अभी ऑनलाइन",
  },
  hero: {
    badge: "रियल-टाइम ग्लोबल बातचीत · एन्क्रिप्टेड WebRTC",
    title: "दुनिया भर के नए लोगों से मिलें",
    subtitle:
      "150+ देशों के वयस्कों के साथ तुरंत रैंडम टेक्स्ट, HD वॉइस और रियल-टाइम वीडियो बातचीत। बिना अनिवार्य साइनअप के, सुरक्षित और मॉडरेटेड।",
    textChat: "टेक्स्ट चैट",
    voiceChat: "वॉइस चैट",
    videoChat: "वीडियो चैट",
    startChatting: "चैट शुरू करें",
    anonNotice: "अनाम और अस्थायी — कोई अनिवार्य साइनअप नहीं, कोई कॉल रिकॉर्डिंग नहीं",
    adultNotice: "केवल 18+ वयस्कों के लिए · आयु पात्रता जांच व 1-क्लिक रिपोर्ट",
    languageLabel: "पसंदीदा भाषा",
    genderFilterLabel: "पार्टनर पसंद (स्व-घोषित)",
    anyone: "कोई भी",
    female: "महिला",
    male: "पुरुष",
    interestsLabel: "रुचियाँ",
  },
  sections: {
    howTitle: "Spokemint कुछ सेकंड में कैसे जोड़ता है",
    howSubtitle: "आराम, गति और नियंत्रण के लिए तीन आसान चरण।",
    featuresTitle: "वास्तविक मानवीय जुड़ाव के लिए निर्मित",
    safetyTitle: "सुरक्षा, गोपनीयता और DPDP संरक्षण सर्वोपरि",
    premiumTitle: "वैकल्पिक Spokemint प्रीमियम फ़िल्टर",
    faqTitle: "अक्सर पूछे जाने वाले प्रश्न",
    mobileTitle: "Android पर हर जगह Spokemint साथ रखें",
  },
  chat: {
    readyTitle: "किसी नए व्यक्ति से मिलने के लिए तैयार?",
    searchingTitle: "उपयुक्त पार्टनर खोजा जा रहा है...",
    connectedWith: "जुड़े हुए हैं:",
    next: "अगला",
    endChat: "चैट समाप्त करें",
    report: "रिपोर्ट",
    block: "ब्लॉक",
    send: "भेजें",
    typePlaceholder: "सम्मानजनक संदेश लिखें...",
    typing: "लिख रहे हैं...",
    cancelSearch: "खोज रद्द करें",
    peerLeft: "सामने वाला उपयोगकर्ता डिस्कनेक्ट हो गया।",
    ephemeralNotice: "अस्थायी सत्र: संदेश या कॉल रिकॉर्ड नहीं किए जाते।",
    ageGateTitle: "18+ आयु पात्रता एवं सुरक्षा सहमति",
    ageGateButton: "18+ पुष्टि करें व आगे बढ़ें",
    leaveButton: "बाहर निकलें",
  },
};

const es: TranslationBundle = {
  nav: {
    chat: "Chat en vivo",
    howItWorks: "Cómo funciona",
    features: "Funciones",
    safety: "Seguridad 18+",
    premium: "Premium",
    account: "Cuenta",
    signIn: "Iniciar sesión",
    onlineNow: "en línea ahora",
  },
  hero: {
    badge: "Conversaciones globales en tiempo real · WebRTC cifrado",
    title: "Conoce gente nueva en todo el mundo",
    subtitle:
      "Conversaciones aleatorias instantáneas de texto, voz HD y video en tiempo real con adultos de más de 150 países. Anónimo por defecto y moderado.",
    textChat: "Chat de texto",
    voiceChat: "Chat de voz",
    videoChat: "Videochat",
    startChatting: "Empezar a chatear",
    anonNotice: "Anónimo y efímero — Sin registro obligatorio, cero grabaciones",
    adultNotice: "Solo mayores de 18 · Verificación de edad y reporte en 1 clic",
    languageLabel: "Idioma preferido",
    genderFilterLabel: "Preferencia (Autodeclarada)",
    anyone: "Todos",
    female: "Mujer",
    male: "Hombre",
    interestsLabel: "Temas de interés",
  },
  sections: {
    howTitle: "Cómo te conecta Spokemint en segundos",
    howSubtitle: "Tres pasos diseñados para tu comodidad y seguridad.",
    featuresTitle: "Diseñado para conexiones reales",
    safetyTitle: "Seguridad, privacidad y control primero",
    premiumTitle: "Membresía opcional Spokemint Premium",
    faqTitle: "Preguntas frecuentes",
    mobileTitle: "Lleva Spokemint contigo en Android",
  },
  chat: {
    readyTitle: "¿Listo para conocer a alguien nuevo?",
    searchingTitle: "Buscando una persona compatible...",
    connectedWith: "Conectado con",
    next: "Siguiente",
    endChat: "Terminar",
    report: "Reportar",
    block: "Bloquear",
    send: "Enviar",
    typePlaceholder: "Escribe un mensaje respetuoso...",
    typing: "está escribiendo...",
    cancelSearch: "Cancelar búsqueda",
    peerLeft: "La otra persona se desconectó.",
    ephemeralNotice: "Sesión efímera: mensajes y llamadas no se almacenan ni graban.",
    ageGateTitle: "Verificación de edad +18 y acuerdo de seguridad",
    ageGateButton: "Confirmar +18 y continuar",
    leaveButton: "Salir",
  },
};

const pt: TranslationBundle = {
  nav: {
    chat: "Chat ao vivo",
    howItWorks: "Como funciona",
    features: "Recursos",
    safety: "Segurança 18+",
    premium: "Premium",
    account: "Conta",
    signIn: "Entrar",
    onlineNow: "online agora",
  },
  hero: {
    badge: "Conversas globais em tempo real · WebRTC criptografado",
    title: "Conheça Novas Pessoas Pelo Mundo",
    subtitle:
      "Conversas aleatórias instantâneas por texto, voz em HD e vídeo em tempo real. Anônimo por padrão e protegido por moderação humana.",
    textChat: "Chat de Texto",
    voiceChat: "Chat de Voz",
    videoChat: "Chat de Vídeo",
    startChatting: "Começar a Conversar",
    anonNotice: "Anônimo e efêmero — Sem cadastro obrigatório, zero gravações",
    adultNotice: "Apenas 18+ · Verificação de idade e denúncia em 1 clique",
    languageLabel: "Idioma da conversa",
    genderFilterLabel: "Preferência (Autodeclarada)",
    anyone: "Qualquer",
    female: "Feminino",
    male: "Masculino",
    interestsLabel: "Interesses",
  },
  sections: {
    howTitle: "Como o Spokemint conecta você em segundos",
    howSubtitle: "Três passos pensados para conforto, velocidade e controle.",
    featuresTitle: "Feito para conexões humanas reais",
    safetyTitle: "Segurança e privacidade em primeiro lugar",
    premiumTitle: "Filtros opcionais Spokemint Premium",
    faqTitle: "Perguntas frequentes",
    mobileTitle: "Leve o Spokemint no Android",
  },
  chat: {
    readyTitle: "Pronto para conhecer alguém novo?",
    searchingTitle: "Procurando um parceiro compatível...",
    connectedWith: "Conectado com",
    next: "Próximo",
    endChat: "Encerrar",
    report: "Denunciar",
    block: "Bloquear",
    send: "Enviar",
    typePlaceholder: "Escreva uma mensagem respeitosa...",
    typing: "está digitando...",
    cancelSearch: "Cancelar busca",
    peerLeft: "A outra pessoa desconectou.",
    ephemeralNotice: "Sessão efêmera: mensagens e chamadas não são gravadas.",
    ageGateTitle: "Verificação de idade 18+ e termo de segurança",
    ageGateButton: "Confirmar 18+ e continuar",
    leaveButton: "Sair",
  },
};

const fr: TranslationBundle = {
  nav: {
    chat: "Chat en direct",
    howItWorks: "Fonctionnement",
    features: "Fonctionnalités",
    safety: "Sécurité 18+",
    premium: "Premium",
    account: "Compte",
    signIn: "Connexion",
    onlineNow: "en ligne",
  },
  hero: {
    badge: "Conversations mondiales en temps réel · WebRTC chiffré",
    title: "Rencontrez de Nouvelles Personnes dans le Monde",
    subtitle:
      "Discussions aléatoires instantanées par texte, voix HD et vidéo en temps réel. Anonyme par défaut et protégé par modération active.",
    textChat: "Chat Texte",
    voiceChat: "Chat Vocal",
    videoChat: "Chat Vidéo",
    startChatting: "Commencer à Discuter",
    anonNotice: "Anonyme et éphémère — Sans inscription obligatoire, zéro enregistrement",
    adultNotice: "Réservé aux 18+ · Contrôle d'âge et signalement en 1 clic",
    languageLabel: "Langue souhaitée",
    genderFilterLabel: "Préférence (Autodéclarée)",
    anyone: "Tous",
    female: "Femme",
    male: "Homme",
    interestsLabel: "Centres d'intérêt",
  },
  sections: {
    howTitle: "Comment Spokemint vous connecte en quelques secondes",
    howSubtitle: "Trois étapes simples conçues pour la sérénité et la rapidité.",
    featuresTitle: "Conçu pour des échanges authentiques",
    safetyTitle: "Sécurité et confidentialité avant tout",
    premiumTitle: "Filtres optionnels Spokemint Premium",
    faqTitle: "Questions fréquentes",
    mobileTitle: "Emportez Spokemint partout sur Android",
  },
  chat: {
    readyTitle: "Prêt à rencontrer quelqu'un ?",
    searchingTitle: "Recherche d'un partenaire compatible...",
    connectedWith: "Connecté avec",
    next: "Suivant",
    endChat: "Terminer",
    report: "Signaler",
    block: "Bloquer",
    send: "Envoyer",
    typePlaceholder: "Écrivez un message respectueux...",
    typing: "écrit...",
    cancelSearch: "Annuler la recherche",
    peerLeft: "Votre partenaire s'est déconnecté.",
    ephemeralNotice: "Session éphémère : aucun message ou appel enregistré.",
    ageGateTitle: "Éligibilité 18+ et charte de sécurité",
    ageGateButton: "Confirmer 18+ et continuer",
    leaveButton: "Quitter",
  },
};

const de: TranslationBundle = {
  nav: {
    chat: "Live-Chat",
    howItWorks: "So funktioniert's",
    features: "Funktionen",
    safety: "Sicherheit 18+",
    premium: "Premium",
    account: "Konto",
    signIn: "Anmelden",
    onlineNow: "gerade online",
  },
  hero: {
    badge: "Globale Echtzeit-Gespräche · WebRTC-verschlüsselt",
    title: "Lerne Neue Menschen Weltweit Kennen",
    subtitle:
      "Sofortige zufällige Text-, HD-Sprach- und Echtzeit-Videochats mit Erwachsenen weltweit. Standardmäßig anonym und moderiert.",
    textChat: "Text-Chat",
    voiceChat: "Sprach-Chat",
    videoChat: "Video-Chat",
    startChatting: "Jetzt Chatten",
    anonNotice: "Anonym & flüchtig — Keine Pflichtanmeldung, keine Aufzeichnung",
    adultNotice: "Nur ab 18 Jahren · Altersprüfung & 1-Klick-Meldefunktion",
    languageLabel: "Chat-Sprache",
    genderFilterLabel: "Präferenz (Selbstangabe)",
    anyone: "Alle",
    female: "Weiblich",
    male: "Männlich",
    interestsLabel: "Interessen",
  },
  sections: {
    howTitle: "So verbindet dich Spokemint in Sekunden",
    howSubtitle: "Drei durchdachte Schritte für Komfort, Tempo und Kontrolle.",
    featuresTitle: "Für echte menschliche Begegnungen gebaut",
    safetyTitle: "Sicherheit und Datenschutz an erster Stelle",
    premiumTitle: "Optionale Spokemint Premium-Filter",
    faqTitle: "Häufig gestellte Fragen",
    mobileTitle: "Spokemint unterwegs auf Android",
  },
  chat: {
    readyTitle: "Bereit für ein neues Gespräch?",
    searchingTitle: "Suche passenden Gesprächspartner...",
    connectedWith: "Verbunden mit",
    next: "Weiter",
    endChat: "Beenden",
    report: "Melden",
    block: "Blockieren",
    send: "Senden",
    typePlaceholder: "Schreibe eine freundliche Nachricht...",
    typing: "schreibt...",
    cancelSearch: "Suche abbrechen",
    peerLeft: "Dein Gesprächspartner hat getrennt.",
    ephemeralNotice: "Flüchtige Sitzung: Nachrichten und Anrufe werden nicht gespeichert.",
    ageGateTitle: "18+ Altersprüfung & Sicherheitsregeln",
    ageGateButton: "18+ bestätigen & fortfahren",
    leaveButton: "Verlassen",
  },
};

const ar: TranslationBundle = {
  nav: {
    chat: "دردشة مباشرة",
    howItWorks: "كيف يعمل",
    features: "المزايا",
    safety: "الأمان +18",
    premium: "بريميوم",
    account: "الحساب",
    signIn: "تسجيل الدخول",
    onlineNow: "متصل الآن",
  },
  hero: {
    badge: "محادثات عالمية فورية · اتصال WebRTC مشفر",
    title: "تعرّف على أشخاص جدد حول العالم",
    subtitle:
      "محادثات عشوائية فورية بالنص والصوت عالي الدقة والفيديو المباشر مع بالغين من أكثر من 150 دولة. خصوصية افتراضية وإشراف آمن.",
    textChat: "دردشة نصية",
    voiceChat: "دردشة صوتية",
    videoChat: "دردشة فيديو",
    startChatting: "ابدأ الدردشة الآن",
    anonNotice: "مجهول ومؤقت — بدون تسجيل إلزامي وبدون حفظ المكالمات",
    adultNotice: "للبالغين +18 فقط · تحقق من العمر وإبلاغ بنقرة واحدة",
    languageLabel: "لغة المطابقة",
    genderFilterLabel: "تفضيل الشريك (معلن ذاتيًا)",
    anyone: "الجميع",
    female: "أنثى",
    male: "ذكر",
    interestsLabel: "الاهتمامات",
  },
  sections: {
    howTitle: "كيف يوصلك Spokemint خلال ثوانٍ",
    howSubtitle: "ثلاث خطوات بسيطة مصممة للراحة والأمان.",
    featuresTitle: "مصمم لتواصل إنساني حقيقي",
    safetyTitle: "الأمان والخصوصية أولوية قصوى",
    premiumTitle: "باقات Spokemint بريميوم الاختيارية",
    faqTitle: "الأسئلة الشائعة",
    mobileTitle: "استخدم Spokemint على أندرويد في كل مكان",
  },
  chat: {
    readyTitle: "هل أنت مستعد للقاء شخص جديد؟",
    searchingTitle: "جارٍ البحث عن شريك متوافق...",
    connectedWith: "متصل مع",
    next: "التالي",
    endChat: "إنهاء",
    report: "إبلاغ",
    block: "حظر",
    send: "إرسال",
    typePlaceholder: "اكتب رسالة محترمة...",
    typing: "يكتب الآن...",
    cancelSearch: "إلغاء البحث",
    peerLeft: "غادر الطرف الآخر المحادثة.",
    ephemeralNotice: "جلسة مؤقتة: لا يتم حفظ الرسائل أو تسجيل المكالمات.",
    ageGateTitle: "التحقق من العمر +18 واتفاقية الأمان",
    ageGateButton: "تأكيد +18 والمتابعة",
    leaveButton: "مغادرة",
  },
};

const ja: TranslationBundle = {
  nav: {
    chat: "ライブチャット",
    howItWorks: "使い方",
    features: "機能",
    safety: "安全・18+",
    premium: "プレミアム",
    account: "アカウント",
    signIn: "ログイン",
    onlineNow: "オンライン",
  },
  hero: {
    badge: "リアルタイム海外交流 · WebRTC暗号化通話",
    title: "世界中の新しい人と出会おう",
    subtitle:
      "登録不要ですぐに始められる匿名テキスト・HD音声・リアルタイムビデオチャット。18歳以上限定・安心のモデレーション。",
    textChat: "テキストチャット",
    voiceChat: "ボイスチャット",
    videoChat: "ビデオチャット",
    startChatting: "チャットを始める",
    anonNotice: "匿名・履歴非保存 — 登録不要・録音録画なし",
    adultNotice: "18歳以上限定 · 年齢確認とワンクリック通報対応",
    languageLabel: "言語設定",
    genderFilterLabel: "希望相手 (自己申告)",
    anyone: "指定なし",
    female: "女性",
    male: "男性",
    interestsLabel: "興味・トピック",
  },
  sections: {
    howTitle: "Spokemint の3ステップマッチング",
    howSubtitle: "快適さと安全性を重視したスムーズな接続体験。",
    featuresTitle: "リアルなつながりのための設計",
    safetyTitle: "プライバシーと安全保護を最優先",
    premiumTitle: "オプション Spokemint プレミアム",
    faqTitle: "よくある質問",
    mobileTitle: "Android版 Spokemint",
  },
  chat: {
    readyTitle: "新しい出会いを始めましょう",
    searchingTitle: "相手を探しています...",
    connectedWith: "接続中:",
    next: "次へ",
    endChat: "終了",
    report: "通報",
    block: "ブロック",
    send: "送信",
    typePlaceholder: "丁寧なメッセージを入力...",
    typing: "入力中...",
    cancelSearch: "検索を中止",
    peerLeft: "相手が切断しました。",
    ephemeralNotice: "一時セッション：メッセージや通話は保存・録音されません。",
    ageGateTitle: "18歳以上確認および安全規約",
    ageGateButton: "18歳以上を確認して続行",
    leaveButton: "退出",
  },
};

const ko: TranslationBundle = {
  nav: {
    chat: "라이브 채팅",
    howItWorks: "이용 방법",
    features: "기능",
    safety: "안전 18+",
    premium: "프리미엄",
    account: "계정",
    signIn: "로그인",
    onlineNow: "접속 중",
  },
  hero: {
    badge: "실시간 글로벌 대화 · WebRTC 암호화",
    title: "전 세계의 새로운 사람들을 만나보세요",
    subtitle:
      "가입 없이 바로 시작하는 익명 텍스트, HD 음성, 실시간 화상 채팅. 성인 전용 및 실시간 안전 모니터링을 제공합니다.",
    textChat: "텍스트 채팅",
    voiceChat: "음성 채팅",
    videoChat: "화상 채팅",
    startChatting: "채팅 시작하기",
    anonNotice: "익명 및 휘발성 — 필수 가입 없음, 통화 녹화 없음",
    adultNotice: "18세 이상 전용 · 연령 확인 및 원클릭 신고",
    languageLabel: "선호 언어",
    genderFilterLabel: "상대 선택 (자기 신고)",
    anyone: "무관",
    female: "여성",
    male: "남성",
    interestsLabel: "관심 주제",
  },
  sections: {
    howTitle: "Spokemint 빠른 연결 방법",
    howSubtitle: "편안함과 안전을 위한 3단계 매칭.",
    featuresTitle: "진정성 있는 소통을 위한 설계",
    safetyTitle: "안전 및 개인정보 보호 최우선",
    premiumTitle: "선택형 Spokemint 프리미엄 필터",
    faqTitle: "자주 묻는 질문",
    mobileTitle: "Android용 Spokemint 앱",
  },
  chat: {
    readyTitle: "새로운 대화를 시작할까요?",
    searchingTitle: "호환되는 상대를 찾는 중...",
    connectedWith: "연결됨:",
    next: "다음",
    endChat: "종료",
    report: "신고",
    block: "차단",
    send: "전송",
    typePlaceholder: "예의 바른 메시지를 입력하세요...",
    typing: "입력 중...",
    cancelSearch: "검색 취소",
    peerLeft: "상대방이 연결을 종료했습니다.",
    ephemeralNotice: "임시 세션: 메시지와 통화는 저장되거나 녹화되지 않습니다.",
    ageGateTitle: "18세 이상 확인 및 안전 동의",
    ageGateButton: "18세 이상 확인 후 계속",
    leaveButton: "나가기",
  },
};

const zh: TranslationBundle = {
  nav: {
    chat: "实时聊天",
    howItWorks: "使用方式",
    features: "核心功能",
    safety: "安全 18+",
    premium: "高级会员",
    account: "账户",
    signIn: "登录",
    onlineNow: "当前在线",
  },
  hero: {
    badge: "实时全球对话 · WebRTC 加密",
    title: "结识来自世界各地的新朋友",
    subtitle: "与全球 150 多个国家的成年人进行即时随机文字、高清语音和实时视频对话。默认匿名，严格安全审核。",
    textChat: "文字聊天",
    voiceChat: "语音通话",
    videoChat: "视频聊天",
    startChatting: "开始聊天",
    anonNotice: "匿名临时对话 — 无需强制注册，不录制通话",
    adultNotice: "仅限 18 岁及以上成人 · 一键举报与屏蔽",
    languageLabel: "匹配语言",
    genderFilterLabel: "对方偏好 (自主声明)",
    anyone: "不限",
    female: "女性",
    male: "男性",
    interestsLabel: "兴趣话题",
  },
  sections: {
    howTitle: "Spokemint 如何快速为您连接",
    howSubtitle: "专为舒适、极速与安全控制打造的三个步骤。",
    featuresTitle: "专为真诚沟通而构建",
    safetyTitle: "安全、隐私与数据保护优先",
    premiumTitle: "可选 Spokemint 高级筛选",
    faqTitle: "常见问题",
    mobileTitle: "随身携带 Android 版 Spokemint",
  },
  chat: {
    readyTitle: "准备好认识新朋友了吗？",
    searchingTitle: "正在寻找匹配伙伴...",
    connectedWith: "已连接：",
    next: "下一个",
    endChat: "结束对话",
    report: "举报",
    block: "屏蔽",
    send: "发送",
    typePlaceholder: "输入友善礼貌的消息...",
    typing: "正在输入...",
    cancelSearch: "取消匹配",
    peerLeft: "对方已断开连接。",
    ephemeralNotice: "临时会话：消息和通话默认不会被存储或录制。",
    ageGateTitle: "18+ 年龄确认与安全协议",
    ageGateButton: "确认已满 18 岁并继续",
    leaveButton: "离开",
  },
};

const bn: TranslationBundle = {
  nav: {
    chat: "লাইভ চ্যাট",
    howItWorks: "কিভাবে কাজ করে",
    features: "বৈশিষ্ট্য",
    safety: "নিরাপত্তা ১৮+",
    premium: "প্রিমিয়াম",
    account: "অ্যাকাউন্ট",
    signIn: "সাইন ইন",
    onlineNow: "এখন অনলাইনে",
  },
  hero: {
    badge: "রিয়েল-টাইম গ্লোবাল চ্যাট · WebRTC এনক্রিপ্টেড",
    title: "বিশ্বজুড়ে নতুন মানুষের সাথে পরিচিত হন",
    subtitle: "১৫০+ দেশের প্রাপ্তবয়স্কদের সাথে তাৎক্ষণিক টেক্সট, এইচডি ভয়েস এবং লাইভ ভিডিও কথোপকথন।",
    textChat: "টেক্সট চ্যাট",
    voiceChat: "ভয়েস চ্যাট",
    videoChat: "ভিডিও চ্যাট",
    startChatting: "চ্যাট শুরু করুন",
    anonNotice: "বেনামী ও ক্ষণস্থায়ী — কোনো বাধ্যতামূলক সাইনআপ নয়",
    adultNotice: "শুধুমাত্র ১৮+ প্রাপ্তবয়স্কদের জন্য · ১-ক্লিক রিপোর্ট সুরক্ষা",
    languageLabel: "ভাষা পছন্দ",
    genderFilterLabel: "সঙ্গী পছন্দ (স্ব-ঘোষিত)",
    anyone: "যে কেউ",
    female: "মহিলা",
    male: "পুরুষ",
    interestsLabel: "আগ্রহের বিষয়",
  },
  sections: {
    howTitle: "Spokemint যেভাবে সংযুক্ত করে",
    howSubtitle: "নিরাপদ এবং দ্রুত সংযোগের তিনটি সহজ ধাপ।",
    featuresTitle: "আন্তরিক যোগাযোগের জন্য নির্মিত",
    safetyTitle: "নিরাপত্তা ও গোপনীয়তা প্রথম",
    premiumTitle: "ঐচ্ছিক Spokemint প্রিমিয়াম ফিল্টার",
    faqTitle: "সচরাচর জিজ্ঞাসিত প্রশ্ন",
    mobileTitle: "Android-এ Spokemint ব্যবহার করুন",
  },
  chat: {
    readyTitle: "নতুন কারো সাথে কথা বলতে প্রস্তুত?",
    searchingTitle: "উপযুক্ত সঙ্গী খোঁজা হচ্ছে...",
    connectedWith: "সংযুক্ত হয়েছেন:",
    next: "পরবর্তী",
    endChat: "শেষ করুন",
    report: "রিপোর্ট",
    block: "ব্লক",
    send: "পাঠান",
    typePlaceholder: "ভদ্রভাবে বার্তা লিখুন...",
    typing: "লিখছেন...",
    cancelSearch: "খোঁজা বাতিল",
    peerLeft: "অপর প্রান্তের ব্যক্তি সংযোগ বিচ্ছিন্ন করেছেন।",
    ephemeralNotice: "ক্ষণস্থায়ী সেশন: বার্তা বা কল সংরক্ষণ বা রেকর্ড করা হয় না।",
    ageGateTitle: "১৮+ বয়স যাচাই এবং নিরাপত্তা চুক্তি",
    ageGateButton: "১৮+ নিশ্চিত করুন এবং চালিয়ে যান",
    leaveButton: "প্রস্থান",
  },
};

const idLang: TranslationBundle = {
  nav: {
    chat: "Obrolan Langsung",
    howItWorks: "Cara Kerja",
    features: "Fitur",
    safety: "Keamanan 18+",
    premium: "Premium",
    account: "Akun",
    signIn: "Masuk",
    onlineNow: "sedang online",
  },
  hero: {
    badge: "Percakapan Global Real-Time · Enkripsi WebRTC",
    title: "Temui Orang Baru Di Seluruh Dunia",
    subtitle: "Obrolan teks acak, suara HD, dan video langsung dengan pengguna dewasa di 150+ negara.",
    textChat: "Chat Teks",
    voiceChat: "Panggilan Suara",
    videoChat: "Video Chat",
    startChatting: "Mulai Mengobrol",
    anonNotice: "Anonim & Sementara — Tanpa pendaftaran wajib atau rekaman",
    adultNotice: "Khusus Dewasa 18+ · Verifikasi usia & laporkan 1 klik",
    languageLabel: "Bahasa Cocok",
    genderFilterLabel: "Preferensi Partner",
    anyone: "Siapa Saja",
    female: "Perempuan",
    male: "Laki-laki",
    interestsLabel: "Topik Minat",
  },
  sections: {
    howTitle: "Cara Spokemint Menghubungkanmu",
    howSubtitle: "Tiga langkah nyaman, cepat, dan aman.",
    featuresTitle: "Dirancang untuk Koneksi Manusia Asli",
    safetyTitle: "Keamanan & Privasi Utama",
    premiumTitle: "Filter Spokemint Premium Opsional",
    faqTitle: "Pertanyaan Umum",
    mobileTitle: "Gunakan Spokemint di Android",
  },
  chat: {
    readyTitle: "Siap Bertemu Orang Baru?",
    searchingTitle: "Mencari partner yang cocok...",
    connectedWith: "Terhubung dengan",
    next: "Berikutnya",
    endChat: "Akhiri",
    report: "Laporkan",
    block: "Blokir",
    send: "Kirim",
    typePlaceholder: "Tulis pesan yang sopan...",
    typing: "sedang mengetik...",
    cancelSearch: "Batalkan Pencarian",
    peerLeft: "Partner Anda terputus.",
    ephemeralNotice: "Sesi sementara: pesan dan panggilan tidak disimpan atau direkam.",
    ageGateTitle: "Verifikasi Usia 18+ & Persetujuan Keamanan",
    ageGateButton: "Konfirmasi 18+ & Lanjutkan",
    leaveButton: "Keluar",
  },
};

const ru: TranslationBundle = {
  nav: {
    chat: "Онлайн-чат",
    howItWorks: "Как это работает",
    features: "Функции",
    safety: "Безопасность 18+",
    premium: "Премиум",
    account: "Аккаунт",
    signIn: "Войти",
    onlineNow: "сейчас онлайн",
  },
  hero: {
    badge: "Живое общение по всему миру · WebRTC",
    title: "Знакомьтесь с новыми людьми со всего мира",
    subtitle: "Случайный текстовый чат, HD-аудио и видеозвонки со взрослыми из 150+ стран. Анонимно и без записи.",
    textChat: "Текстовый чат",
    voiceChat: "Голосовой чат",
    videoChat: "Видеочат",
    startChatting: "Начать общение",
    anonNotice: "Анонимно и без сохранения переписки или записи звонков",
    adultNotice: "Только 18+ · Подтверждение возраста и быстрая жалоба",
    languageLabel: "Язык собеседника",
    genderFilterLabel: "Предпочтение (указано пользователем)",
    anyone: "Любой",
    female: "Женский",
    male: "Мужской",
    interestsLabel: "Темы и интересы",
  },
  sections: {
    howTitle: "Как Spokemint подбирает собеседников",
    howSubtitle: "Три простых шага для комфортного и безопасного общения.",
    featuresTitle: "Создано для искреннего общения",
    safetyTitle: "Безопасность и защита данных на первом месте",
    premiumTitle: "Дополнительные фильтры Spokemint Premium",
    faqTitle: "Частые вопросы",
    mobileTitle: "Spokemint на Android",
  },
  chat: {
    readyTitle: "Готовы к новому знакомству?",
    searchingTitle: "Поиск подходящего собеседника...",
    connectedWith: "Собеседник:",
    next: "Далее",
    endChat: "Завершить",
    report: "Пожаловаться",
    block: "Заблокировать",
    send: "Отправить",
    typePlaceholder: "Напишите уважительное сообщение...",
    typing: "печатает...",
    cancelSearch: "Отменить поиск",
    peerLeft: "Собеседник отключился.",
    ephemeralNotice: "Временная сессия: сообщения и звонки не сохраняются и не записываются.",
    ageGateTitle: "Подтверждение 18+ и правила безопасности",
    ageGateButton: "Мне есть 18+ — продолжить",
    leaveButton: "Выйти",
  },
};

export const TRANSLATIONS: Record<LangCode, TranslationBundle> = {
  en,
  hi,
  es,
  pt,
  fr,
  de,
  ar,
  ja,
  ko,
  zh,
  bn,
  id: idLang,
  ru,
};
