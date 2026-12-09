/*
 * Public demo profile, mirroring data/demo-registry.json.
 * The scanned page falls back to it when the mock API is unreachable
 * (a static host, or a preview proxy that cannot reach /api).
 */
export const demoProfile = {
  "id": "AM-ARTIST-2026-0001",
  "cardNumber": "BM-2026-0001",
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
    "ar": "ملف تجريبي يوضح ما قد يظهر بعد مسح البطاقة. كل البيانات والأعمال والشهادة في هذه المعاينة غير حقيقية.",
    "en": "A demo profile showing what may appear after scanning the card. All data, works, and the certificate in this preview are fictional."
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
    }
  ],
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
      "id": "DEMO-WORK-02",
      "title": {
        "ar": "أثر المكان",
        "en": "Trace of Place"
      },
      "year": "2024",
      "medium": {
        "ar": "تجربة لونية تجريبية",
        "en": "Experimental color study"
      },
      "description": {
        "ar": "عمل توضيحي آخر في معرض الفنان.",
        "en": "Another illustrative work in the artist gallery."
      },
      "imageUrl": "/assets/demo/work-02.svg"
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
    }
  ]
};
