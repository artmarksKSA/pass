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
    "ar": "هذا نموذج تعليمي تجريبي لجواز فني؛ جميع البيانات والأعمال والشهادات والمقابلات والإصدارات والروابط افتراضية. يوضح طريقة كتابة نبذة عن التجربة والخامات والمعارض، وإضافة وصف لكل عمل. أُضيفت قرابة عشرة أمثلة في كل قائمة لتجربة التصفح والترقيم والتنقل بين الصفحات.",
    "en": "This is an instructional sample artist passport. All personal details, works, certificates, interviews, releases, and links are fictional. It demonstrates a concise practice bio, item descriptions, and portfolio navigation; each list includes around ten sample entries so artists can preview the page and pagination."
  },
  "imageUrl": "/assets/demo/artist-portrait.svg",
  "socials": [
    {
      "platform": "instagram",
      "url": "https://instagram.com/demo.artist"
    },
    {
      "platform": "x",
      "url": "https://x.com/demoartist"
    },
    {
      "platform": "facebook",
      "url": "https://facebook.com/demo.artist"
    },
    {
      "platform": "linkedin",
      "url": "https://linkedin.com/in/demo-artist"
    },
    {
      "platform": "youtube",
      "url": "https://youtube.com/@demoartist"
    },
    {
      "platform": "tiktok",
      "url": "https://tiktok.com/@demoartist"
    },
    {
      "platform": "behance",
      "url": "https://behance.net/demoartist"
    },
    {
      "platform": "snapchat",
      "url": "https://snapchat.com/add/demoartist"
    },
    {
      "platform": "website",
      "url": "https://example.com/demo-artist"
    },
    {
      "platform": "store",
      "url": "https://example.com/store/demo-artist"
    }
  ],
  "stats": {
    "works": 10,
    "achievements": 30,
    "certificates": 10,
    "interviews": 10,
    "releases": 10,
    "exhibitions": 10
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
        "ar": "مثال على وصف واضح يذكر الفكرة والخامة من دون إطالة.",
        "en": "A concise example describing the idea and materials without overexplaining."
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-02",
      "title": {
        "ar": "سكون الرمل",
        "en": "Stillness of Sand"
      },
      "year": "2024",
      "medium": {
        "ar": "ألوان مائية وأصباغ طبيعية على ورق",
        "en": "Watercolor and natural pigments on paper"
      },
      "description": {
        "ar": "يستكشف العمل أثر الرياح على سطح الكثبان، ويجمع بين طبقات شفافة من اللون وخطوط دقيقة مستوحاة من حركة الرمل. يوضح هذا المثال كيف يمكن كتابة وصف يشرح الفكرة والخامة والتفاصيل البصرية التي تهم الزائر.",
        "en": "This work explores the marks wind leaves across dunes, combining transparent washes with fine lines inspired by shifting sand. It demonstrates how to describe an artwork by connecting its idea, materials, and visual details for the viewer."
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-03",
      "title": {
        "ar": "صدى المدينة",
        "en": "City Echo"
      },
      "year": "2024",
      "medium": {
        "ar": "طباعة حريرية متعددة الطبقات",
        "en": "Layered silkscreen print"
      },
      "description": {
        "ar": "تتكرر أشكال النوافذ لتصنع إيقاعًا بصريًا مستمدًا من شوارع المدينة.",
        "en": "Repeated window forms create a visual rhythm drawn from the city streets."
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-04",
      "title": {
        "ar": "حجر وماء",
        "en": "Stone and Water"
      },
      "year": "2023",
      "medium": {
        "ar": "تجميع خامات طبيعية",
        "en": "Natural material assemblage"
      },
      "description": {
        "ar": "تركيب تجريبي يوازن بين ملمس الحجر وانسيابية الماء.",
        "en": "An experimental arrangement balancing the texture of stone with the movement of water."
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-05",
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
        "ar": "لوحة عن لحظة الشروق واختلاف درجات الضوء على الأفق.",
        "en": "A painting about sunrise and the changing tones of light along the horizon."
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-06",
      "title": {
        "ar": "خريطة العودة",
        "en": "Map of Return"
      },
      "year": "2022",
      "medium": {
        "ar": "رسم رقمي ووسائط مختلطة",
        "en": "Digital drawing and mixed media"
      },
      "description": {
        "ar": "مسارات مرسومة تتحول إلى خريطة شخصية للذاكرة والمكان.",
        "en": "Drawn paths become a personal map of memory and place."
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-07",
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
        "ar": "تباين الحبر والفراغ يوثق مشهدًا ليليًا هادئًا.",
        "en": "The contrast between ink and empty space records a quiet night scene."
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-08",
      "title": {
        "ar": "حديقة معلّقة",
        "en": "Hanging Garden"
      },
      "year": "2021",
      "medium": {
        "ar": "أكريليك وألياف على قماش",
        "en": "Acrylic and fiber on canvas"
      },
      "description": {
        "ar": "تتداخل النباتات مع أشكال معمارية في مساحة متخيلة.",
        "en": "Plant forms intertwine with architecture in an imagined space."
      },
      "imageUrl": "/assets/demo/work-02.svg"
    },
    {
      "id": "DEMO-WORK-09",
      "title": {
        "ar": "ذاكرة النخيل",
        "en": "Memory of the Palms"
      },
      "year": "2021",
      "medium": {
        "ar": "كولاج ومواد معاد استخدامها",
        "en": "Collage and repurposed materials"
      },
      "description": {
        "ar": "تجمع القصاصات والألياف بين ملمس الخامة وذكريات المكان.",
        "en": "Paper fragments and fibers bring material texture together with memories of place."
      },
      "imageUrl": "/assets/demo/work-01.svg"
    },
    {
      "id": "DEMO-WORK-10",
      "title": {
        "ar": "ممرات زرقاء",
        "en": "Blue Passages"
      },
      "year": "2020",
      "medium": {
        "ar": "كولاج ورقي وألوان مائية",
        "en": "Paper collage and watercolor"
      },
      "description": {
        "ar": "تتجاور المساحات الزرقاء لتقود العين عبر مشهد مفتوح.",
        "en": "Blue forms sit side by side, leading the viewer through an open landscape."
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
    },
    {
      "id": "DEMO-CERT-02",
      "title": {
        "ar": "ورشة المواد الطبيعية",
        "en": "Natural Materials Workshop"
      },
      "issuer": {
        "ar": "بيت الفنانين — نموذج",
        "en": "Artists House — Sample"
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
        "ar": "صالة الندى الافتراضية",
        "en": "Al Nada Virtual Gallery"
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
        "ar": "مركز الفنون البصرية — نموذج",
        "en": "Visual Arts Center — Sample"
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
        "ar": "مرسم الشرق — مثال",
        "en": "Al Sharq Studio — Example"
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
        "ar": "مبادرة الفن الجديد — مثال",
        "en": "New Art Initiative — Example"
      },
      "year": "2023",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-07",
      "title": {
        "ar": "عضوية الجمعية الفنية",
        "en": "Arts Society Membership"
      },
      "issuer": {
        "ar": "الجمعية الفنية النموذجية",
        "en": "Sample Arts Society"
      },
      "year": "2022",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-08",
      "title": {
        "ar": "أساسيات التكوين البصري",
        "en": "Visual Composition Fundamentals"
      },
      "issuer": {
        "ar": "أكاديمية فنون افتراضية",
        "en": "Virtual Arts Academy"
      },
      "year": "2022",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-09",
      "title": {
        "ar": "ورشة توثيق الأعمال الفنية",
        "en": "Artwork Documentation Workshop"
      },
      "issuer": {
        "ar": "مركز الممارسات الفنية — نموذج",
        "en": "Art Practice Center — Sample"
      },
      "year": "2021",
      "fileUrl": "/assets/demo/certificate.svg"
    },
    {
      "id": "DEMO-CERT-10",
      "title": {
        "ar": "مشاركة في معرض مسارات",
        "en": "Paths Exhibition Participation"
      },
      "issuer": {
        "ar": "مساحة مسارات — مثال توضيحي",
        "en": "Paths Art Space — Illustrative Example"
      },
      "year": "2020",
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
    },
    {
      "id": "DEMO-INTERVIEW-02",
      "title": {
        "ar": "كيف تبدأ الفكرة الفنية؟",
        "en": "Where does an artistic idea begin?"
      },
      "url": "https://example.com/interviews/demo-artist-02"
    },
    {
      "id": "DEMO-INTERVIEW-03",
      "title": {
        "ar": "لغة اللون في التجربة المعاصرة",
        "en": "The language of color in contemporary practice"
      },
      "url": "https://example.com/interviews/demo-artist-03"
    },
    {
      "id": "DEMO-INTERVIEW-04",
      "title": {
        "ar": "من الرسم الأول إلى العمل المكتمل",
        "en": "From the first sketch to the finished work"
      },
      "url": "https://example.com/interviews/demo-artist-04"
    },
    {
      "id": "DEMO-INTERVIEW-05",
      "title": {
        "ar": "إحياء الخامات التقليدية برؤية جديدة",
        "en": "Revisiting traditional materials with a new perspective"
      },
      "url": "https://example.com/interviews/demo-artist-05"
    },
    {
      "id": "DEMO-INTERVIEW-06",
      "title": {
        "ar": "المرسم مساحة للبحث والتجريب",
        "en": "The studio as a place for research and experimentation"
      },
      "url": "https://example.com/interviews/demo-artist-06"
    },
    {
      "id": "DEMO-INTERVIEW-07",
      "title": {
        "ar": "الذاكرة والمكان في العمل الفني",
        "en": "Memory and place in an artwork"
      },
      "url": "https://example.com/interviews/demo-artist-07"
    },
    {
      "id": "DEMO-INTERVIEW-08",
      "title": {
        "ar": "الفن في المساحات العامة",
        "en": "Art in public spaces"
      },
      "url": "https://example.com/interviews/demo-artist-08"
    },
    {
      "id": "DEMO-INTERVIEW-09",
      "title": {
        "ar": "تجارب مع الطباعة والملمس",
        "en": "Experiments with printmaking and texture"
      },
      "url": "https://example.com/interviews/demo-artist-09"
    },
    {
      "id": "DEMO-INTERVIEW-10",
      "title": {
        "ar": "بناء هوية فنية خاصة",
        "en": "Building a personal artistic identity"
      },
      "url": "https://example.com/interviews/demo-artist-10"
    }
  ],
  "releases": [
    {
      "id": "DEMO-RELEASE-01",
      "type": {
        "ar": "برنامج فني",
        "en": "Art program"
      },
      "title": {
        "ar": "مختبر الألوان الطبيعية",
        "en": "Natural Color Lab"
      },
      "description": {
        "ar": "برنامج تجريبي لاكتشاف الألوان المستخرجة من المواد الطبيعية.",
        "en": "A sample program exploring colors made from natural materials."
      },
      "url": "https://example.com/releases/natural-color-lab"
    },
    {
      "id": "DEMO-RELEASE-02",
      "type": {
        "ar": "كتيّب فني",
        "en": "Artist booklet"
      },
      "title": {
        "ar": "دفتر الأفكار اليومية",
        "en": "A Sketchbook for Everyday Ideas"
      },
      "description": {
        "ar": "كتيّب توضيحي يجمع تمارين بسيطة لتسجيل الأفكار والملاحظات البصرية.",
        "en": "A sample booklet of simple exercises for recording ideas and visual observations."
      },
      "url": "https://example.com/releases/everyday-ideas"
    },
    {
      "id": "DEMO-RELEASE-03",
      "type": {
        "ar": "ورشة",
        "en": "Workshop"
      },
      "title": {
        "ar": "مدخل إلى الطباعة الفنية",
        "en": "An Introduction to Printmaking"
      },
      "description": {
        "ar": "ورشة تجريبية للتعرف على مراحل إعداد الطبعة الفنية.",
        "en": "A sample workshop introducing the stages of preparing an art print."
      },
      "url": "https://example.com/releases/printmaking-intro"
    },
    {
      "id": "DEMO-RELEASE-04",
      "type": {
        "ar": "منشور",
        "en": "Publication"
      },
      "title": {
        "ar": "مذكرات اللون",
        "en": "Notes on Color"
      },
      "description": {
        "ar": "منشور قصير يوثق اختبارات اللون والمزج في المرسم.",
        "en": "A short sample publication documenting color and mixing tests in the studio."
      },
      "url": "https://example.com/releases/notes-on-color"
    },
    {
      "id": "DEMO-RELEASE-05",
      "type": {
        "ar": "مرسم مفتوح",
        "en": "Open studio"
      },
      "title": {
        "ar": "استكشاف الملمس",
        "en": "Exploring Texture"
      },
      "description": {
        "ar": "لقاء تعليمي يعرض طرق بناء الملمس باستخدام خامات متنوعة.",
        "en": "An instructional session demonstrating how different materials can build texture."
      },
      "url": "https://example.com/releases/exploring-texture"
    },
    {
      "id": "DEMO-RELEASE-06",
      "type": {
        "ar": "دورة قصيرة",
        "en": "Short course"
      },
      "title": {
        "ar": "الوسائط المختلطة خطوة بخطوة",
        "en": "Mixed Media, Step by Step"
      },
      "description": {
        "ar": "دورة نموذجية تشرح دمج الورق والحبر والألوان في عمل واحد.",
        "en": "A sample course on combining paper, ink, and color in one artwork."
      },
      "url": "https://example.com/releases/mixed-media"
    },
    {
      "id": "DEMO-RELEASE-07",
      "type": {
        "ar": "مجلة فنية",
        "en": "Art zine"
      },
      "title": {
        "ar": "حكايات بصيغة صغيرة",
        "en": "Stories in a Small Format"
      },
      "description": {
        "ar": "مجلة مصغرة تجمع نصوصًا ورسومًا قصيرة من مشروع تجريبي.",
        "en": "A small zine of short texts and illustrations from a sample project."
      },
      "url": "https://example.com/releases/small-format-stories"
    },
    {
      "id": "DEMO-RELEASE-08",
      "type": {
        "ar": "مجموعة فنية",
        "en": "Art collection"
      },
      "title": {
        "ar": "ألوان مستوحاة من الطبيعة",
        "en": "Nature-Inspired Colors"
      },
      "description": {
        "ar": "مجموعة توضيحية من عينات لونية مستوحاة من النباتات والتربة.",
        "en": "A sample collection of colors inspired by plants and soil."
      },
      "url": "https://example.com/releases/nature-colors"
    },
    {
      "id": "DEMO-RELEASE-09",
      "type": {
        "ar": "دليل",
        "en": "Guide"
      },
      "title": {
        "ar": "إعداد ملف الأعمال الفنية",
        "en": "Preparing an Art Portfolio"
      },
      "description": {
        "ar": "دليل مبسط لاختيار الأعمال وكتابة بياناتها وتجهيز صورها.",
        "en": "A simple guide to selecting works, writing their details, and preparing images."
      },
      "url": "https://example.com/releases/portfolio-guide"
    },
    {
      "id": "DEMO-RELEASE-10",
      "type": {
        "ar": "مشروع مجتمعي",
        "en": "Community project"
      },
      "title": {
        "ar": "مساحة مشتركة للفن",
        "en": "A Shared Space for Art"
      },
      "description": {
        "ar": "مشروع افتراضي يشجع الفنانين على التعاون وتبادل الخبرات.",
        "en": "A fictional project encouraging artists to collaborate and share experience."
      },
      "url": "https://example.com/releases/shared-art-space"
    }
  ]
};
