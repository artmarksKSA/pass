/*
 * Public demo profile, mirroring data/demo-registry.json.
 * The scanned page falls back to it when the mock API is unreachable
 * (a static host, or a preview proxy that cannot reach /api).
 */
export const demoProfile = {
  "id": "AM-ARTIST-2026-0001",
  "cardNumber": "BM-2026-0001",
  "approvedAt": "2026-12-01T12:00:00.000Z",
  "expiresAt": "2027-12-01T12:00:00.000Z",
  "displayName": {
    "ar": "فنان تجريبي",
    "en": "Demo Artist"
  },
  "city": {
    "ar": "جدة",
    "en": "Jeddah"
  },
  "specialty": {
    "ar": "فن تجريدي ومواد طبيعية",
    "en": "Abstract Art and Natural Materials"
  },
  "bio": {
    "ar": "ملف تجريبي يوضح ما قد يظهر بعد مسح البطاقة. كل البيانات والأعمال والشهادات في هذه المعاينة غير حقيقية. يكتب الفنان هنا نبذة أطول عن مسيرته ومواده وأفكاره، وعن المدارس التي أثرت فيه، والمعارض التي شارك فيها، والطريقة التي يختار بها موضوعاته. تُقصّ النبذة تلقائيًا إلى أربعة أسطر مع زر «اقرأ المزيد» حتى يبقى الغلاف خفيفًا وسهل التصفح، ويستطيع الزائر فتح النص كاملًا متى شاء.",
    "en": "A demo profile showing what may appear after scanning the card. All data, works, and certificates in this preview are fictional. The artist writes a longer note here about their practice, their materials, the ideas that shape it, the schools that influenced them, and the exhibitions they took part in. The note is clipped to four lines with a read-more link so the cover stays light and easy to scan, and the visitor can open the full text whenever they like."
  },
  "imageUrl": "/assets/demo/artist-portrait.svg",
  "socials": [
    {
      "platform": "instagram",
      "url": "https://instagram.com/demo.artist"
    },
    {
      "platform": "facebook",
      "url": "https://facebook.com/demo.artist"
    },
    {
      "platform": "x",
      "url": "https://x.com/demoartist"
    },
    {
      "platform": "tiktok",
      "url": "https://tiktok.com/@demoartist"
    },
    {
      "platform": "store",
      "url": "https://example.com/store/demo-artist"
    }
  ],
  "stats": {
    "works": 7,
    "achievements": 9,
    "certificates": 7,
    "interviews": 1,
    "releases": 1,
    "exhibitions": 4
  },
  "works": [
    {
      "id": "DEMO-WORK-01",
      "title": {
        "ar": "طبقات من الضوء",
        "en": "Layers of Light"
      },
      "year": "2025",
      "medium": {
        "ar": "تكوينات لونية تجريبية",
        "en": "Experimental color compositions"
      },
      "description": {
        "ar": "مثال على عرض عمل فني بعد اعتماد نشره.",
        "en": "An example of an artwork displayed after publication approval."
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-03",
      "title": {
        "ar": "سكون الرمل",
        "en": "Stillness of Sand"
      },
      "year": "2024",
      "medium": {
        "ar": "رسم بالأصباغ المائية",
        "en": "Watercolour on paper"
      },
      "description": {
        "ar": "عمل تجريبي يوضح كيف يُعرض وصف طويل للعمل: يظهر الوصف كاملًا هنا لأنه أقل من الحد المسموح، وتظهر الأعمال الأخرى بأرقام متسلسلة تحت بعضها مع خط رقيق بين كل عمل والذي يليه.",
        "en": "A demo work showing how a longer description reads on the page; each work keeps its number and a hairline separates it from the next."
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-04",
      "title": {
        "ar": "صدى المدينة",
        "en": "City Echo"
      },
      "year": "2024",
      "medium": {
        "ar": "طباعة حريرة",
        "en": "Silkscreen print"
      },
      "description": {
        "ar": "",
        "en": ""
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-05",
      "title": {
        "ar": "حجر وماء",
        "en": "Stone and Water"
      },
      "year": "2023",
      "medium": {
        "ar": "تجميع مواد طبيعية",
        "en": "Natural material assemblage"
      },
      "description": {
        "ar": "",
        "en": ""
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-06",
      "title": {
        "ar": "ضوء أول",
        "en": "First Light"
      },
      "year": "2023",
      "medium": {
        "ar": "زيت على قماش",
        "en": "Oil on canvas"
      },
      "description": {
        "ar": "",
        "en": ""
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-07",
      "title": {
        "ar": "خريطة العودة",
        "en": "Map of Return"
      },
      "year": "2022",
      "medium": {
        "ar": "غرافيك رقمي",
        "en": "Digital graphic"
      },
      "description": {
        "ar": "",
        "en": ""
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-08",
      "title": {
        "ar": "ليلة قصيرة",
        "en": "Short Night"
      },
      "year": "2022",
      "medium": {
        "ar": "حبر على ورق",
        "en": "Ink on paper"
      },
      "description": {
        "ar": "",
        "en": ""
      },
      "imageUrl": "/assets/demo/work-01.svg"
    }
  ],
  "certificates": [
    {
      "id": "DEMO-CERT-01",
      "title": {
        "ar": "شهادة مشاركة تجريبية",
        "en": "Demo Participation Certificate"
      },
      "issuer": {
        "ar": "بصمات فن — مثال توضيحي",
        "en": "Basamat Fann — Illustrative Example"
      },
      "year": "2025",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-02",
      "title": {
        "ar": "ورشة مواد طبيعية",
        "en": "Natural Materials Workshop"
      },
      "issuer": {
        "ar": "بيت الفنانين",
        "en": "Artists House"
      },
      "year": "2025",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-03",
      "title": {
        "ar": "معرض الربيع الجماعي",
        "en": "Spring Group Exhibition"
      },
      "issuer": {
        "ar": "جالري أثر",
        "en": "Athr Gallery"
      },
      "year": "2024",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-04",
      "title": {
        "ar": "برنامج الإقامة الفنية",
        "en": "Artist Residency Programme"
      },
      "issuer": {
        "ar": "مركز الفنون البصرية",
        "en": "Visual Arts Center"
      },
      "year": "2024",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-05",
      "title": {
        "ar": "دورة الطباعة الحريرية",
        "en": "Silkscreen Printing Course"
      },
      "issuer": {
        "ar": "مرسم الشرق",
        "en": "Al Sharq Studio"
      },
      "year": "2023",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-06",
      "title": {
        "ar": "جائزة الفنان الشاب",
        "en": "Young Artist Award"
      },
      "issuer": {
        "ar": "بينالي الفنون",
        "en": "Arts Biennale"
      },
      "year": "2023",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-07",
      "title": {
        "ar": "عضوية نقاد الفنون",
        "en": "Arts Critics Membership"
      },
      "issuer": {
        "ar": "الجمعية السعودية للفنون",
        "en": "Saudi Arts Society"
      },
      "year": "2022",
      "fileUrl": "/assets/demo/certificate.svg"
    }
  ],
  "interviews": [
    {
      "id": "DEMO-INTERVIEW-01",
      "title": {
        "ar": "حوار حول الفن والمواد الطبيعية",
        "en": "A conversation about art and natural materials"
      },
      "url": "https://example.com/interviews/demo-artist"
    }
  ],
  "releases": [
    {
      "id": "DEMO-RELEASE-01",
      "type": { "ar": "برنامج فني", "en": "Art program" },
      "title": { "ar": "مختبر الألوان الطبيعية", "en": "Natural Color Lab" },
      "description": { "ar": "برنامج تجريبي لاكتشاف الألوان المستخرجة من المواد الطبيعية.", "en": "A sample program exploring colors made from natural materials." },
      "url": "https://example.com/releases/natural-color-lab"
    }
  ]
};
