const palettes = [
  ['#123B36', '#D89A62', '#F2E4C9'], ['#28536B', '#E2A18B', '#E9D8B4'],
  ['#5A3B58', '#D3A252', '#F3E6D6'], ['#356B62', '#E0B55B', '#E7D8C1'],
  ['#314A70', '#D78269', '#EEE0C4'], ['#755240', '#C8A75B', '#EADFCB'],
  ['#344D4B', '#B67D84', '#EEE5D2'], ['#2F5360', '#C58F54', '#E5D7C4'],
  ['#574A6E', '#D5A55A', '#F0E1C7'], ['#355A48', '#D4835D', '#EBDEC7'],
  ['#3F536E', '#D4AF62', '#F1E5D0'], ['#644B3B', '#9CB99C', '#EEE1C8'],
  ['#294B57', '#D17C6E', '#EEDDC0']
];

function svgData(markup) {
  return `data:image/svg+xml,${encodeURIComponent(markup)}`;
}

function artworkImage(index) {
  const [deep, accent, paper] = palettes[index % palettes.length];
  const seed = index + 1;
  const offsetX = 90 + ((seed * 83) % 570);
  const offsetY = 120 + ((seed * 117) % 680);
  const size = 115 + ((seed * 19) % 150);
  const curve = 160 + ((seed * 47) % 250);
  const number = String(seed).padStart(2, '0');
  return svgData(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000">
    <defs><linearGradient id="wash" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${deep}"/><stop offset="1" stop-color="${accent}"/></linearGradient></defs>
    <rect width="800" height="1000" fill="${paper}"/>
    <path d="M0 0h800v310c-160 ${curve}-300 65-440 210S130 690 0 770Z" fill="url(#wash)"/>
    <path d="M0 740c130-120 250-65 360-205s235-140 440-60v525H0Z" fill="${deep}" opacity=".9"/>
    <circle cx="${offsetX}" cy="${offsetY}" r="${size + 60}" fill="${accent}" opacity=".84"/>
    <circle cx="${800 - offsetX / 2}" cy="${1000 - offsetY / 2}" r="${size}" fill="${paper}" opacity=".72"/>
    <path d="M${offsetX - 130} ${offsetY + 180} Q400 ${offsetY - 220} ${offsetX + 190} ${offsetY + 110} T800 ${offsetY + 45}" fill="none" stroke="${paper}" stroke-width="20" opacity=".82"/>
    <path d="M0 ${offsetY + 250} Q280 ${offsetY + 20} 520 ${offsetY + 300} T800 ${offsetY + 210}" fill="none" stroke="${accent}" stroke-width="9" opacity=".9"/>
    <g fill="${paper}" opacity=".85"><circle cx="92" cy="108" r="8"/><circle cx="128" cy="108" r="8"/><circle cx="164" cy="108" r="8"/><circle cx="200" cy="108" r="8"/></g>
    <text x="700" y="930" text-anchor="end" fill="${paper}" font-family="sans-serif" font-size="52" font-weight="700">${number}</text>
  </svg>`);
}

const portrait = svgData(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000">
  <rect width="800" height="1000" fill="#DCEAE3"/>
  <circle cx="400" cy="340" r="174" fill="#D89A62"/>
  <path d="M226 335c15-166 102-249 208-249 116 0 203 92 201 254-38-44-76-70-128-83-82 41-173 67-281 78Z" fill="#123B36"/>
  <path d="M130 1000c16-244 119-372 270-372s254 128 270 372Z" fill="#28536B"/>
  <path d="M271 705c52 48 108 72 169 72s117-24 169-72" fill="none" stroke="#F2E4C9" stroke-width="20" stroke-linecap="round"/>
  <circle cx="342" cy="350" r="12" fill="#123B36"/><circle cx="458" cy="350" r="12" fill="#123B36"/>
  <path d="M352 432q48 40 96 0" fill="none" stroke="#123B36" stroke-width="13" stroke-linecap="round"/>
  <path d="M105 154h80M145 114v80M618 770h78M657 731v78" stroke="#D89A62" stroke-width="12" stroke-linecap="round"/>
</svg>`);

const works = [
  ['نافذة في الضوء', 'Window in Light', 'ألوان أكريليك', 'Acrylic on canvas', '2025', 'تكوين هادئ عن تبدّل الضوء في بداية النهار.', 'A quiet composition about the changing light at daybreak.'],
  ['حدائق معلّقة', 'Suspended Gardens', 'تقنيات مختلطة', 'Mixed media', '2025', 'طبقات نباتية تتقاطع بين الخيال والذاكرة.', 'Botanical layers crossing between imagination and memory.'],
  ['ذاكرة الرمل', 'Memory of Sand', 'أحبار طبيعية', 'Natural inks', '2024', 'أثر الخطوط التي تتركها الريح على سطح الرمل.', 'Traces left by wind as it moves across the sand.'],
  ['موجة زرقاء', 'Blue Tide', 'ألوان مائية', 'Watercolor', '2024', 'حركة الماء في لحظة سكون قبل المدّ.', 'The movement of water in a quiet moment before the tide.'],
  ['أشجار تنام', 'Sleeping Trees', 'حبر وورق', 'Ink on paper', '2024', 'غابة متخيّلة تستريح تحت سماء ليلية.', 'An imagined forest resting beneath a night sky.'],
  ['مدينة من ورق', 'Paper City', 'كولاج ورقي', 'Paper collage', '2023', 'بيوت وأزقّة صغيرة في مدينة مصنوعة يدويًا.', 'Small houses and lanes in a hand-built paper city.'],
  ['بين نجمتين', 'Between Two Stars', 'فن رقمي', 'Digital art', '2023', 'مساحة لونية تستكشف المسافة والاتصال.', 'A field of color exploring distance and connection.'],
  ['سكون أخضر', 'Green Stillness', 'زيت على قماش', 'Oil on canvas', '2023', 'دراسة في تدرّجات الأخضر وإيقاع الظلال.', 'A study of green tones and the rhythm of shadows.'],
  ['رقصة الدوائر', 'Circle Dance', 'طباعة يدوية', 'Hand printing', '2022', 'أشكال دائرية تتكرر بإيقاع بسيط.', 'Circular forms repeating in a gentle rhythm.'],
  ['خيط الضوء', 'Thread of Light', 'نسيج معاصر', 'Contemporary textile', '2022', 'خيوط متباينة ترسم خطًا من الضوء.', 'Contrasting threads tracing a fine line of light.'],
  ['حقل بعيد', 'Far Field', 'ألوان أكريليك', 'Acrylic on canvas', '2022', 'مشهد مفتوح بين الحقل والأفق.', 'An open scene between the field and the horizon.'],
  ['باب الورد', 'The Rose Door', 'كولاج وخامات', 'Collage and found materials', '2021', 'باب رمزي يفتح على حديقة متخيّلة.', 'A symbolic door opening into an imagined garden.'],
  ['أطياف الماء', 'Water Visions', 'ألوان مائية', 'Watercolor', '2021', 'انعكاسات ناعمة تتبدّل مع كل نظرة.', 'Soft reflections shifting with every glance.']
].map(([ar, en, mediumAr, mediumEn, year, descriptionAr, descriptionEn], index) => ({
  title: { ar, en },
  year,
  medium: { ar: mediumAr, en: mediumEn },
  description: { ar: descriptionAr, en: descriptionEn },
  imageUrl: artworkImage(index)
}));

export const demoArtist = {
  id: 'DEMO-ARTIST-13',
  cardNumber: 'DEMO-0013',
  approvedAt: '2026-09-10T09:00:00.000Z',
  expiresAt: '2027-09-10T09:00:00.000Z',
  displayName: { ar: 'سما المدى', en: 'Sama AlMada' },
  city: { ar: 'الرياض، السعودية', en: 'Riyadh, Saudi Arabia' },
  specialty: { ar: 'الرسم المعاصر والفن المختلط', en: 'Contemporary painting and mixed media' },
  bio: {
    ar: 'فنانة افتراضية تستكشف علاقة اللون بالذاكرة والمكان. تجمع أعمالها بين الرسم والخامات الورقية والتكوينات الرقمية في مشاهد مستوحاة من الطبيعة والمدينة.',
    en: 'A fictional artist exploring the relationship between color, memory, and place. Her work combines painting, paper textures, and digital compositions inspired by nature and the city.'
  },
  imageUrl: portrait,
  socials: [
    { platform: 'whatsapp', url: 'https://wa.me/00000000000' },
    { platform: 'email', url: 'mailto:studio@example.invalid' },
    { platform: 'instagram', url: 'https://example.org/demo-instagram' },
    { platform: 'behance', url: 'https://example.org/demo-portfolio' },
    { platform: 'website', url: 'https://example.org/demo-artist' },
    { platform: 'store', url: 'https://example.org/demo-store' }
  ],
  stats: { works: works.length, achievements: 10, certificates: 4, interviews: 3, releases: 3, exhibitions: 8 },
  works,
  certificates: [
    { title: { ar: 'أساسيات التكوين البصري', en: 'Visual Composition Foundations' }, issuer: { ar: 'معهد الفنون الافتراضي', en: 'Virtual Institute of Arts' }, year: '2025' },
    { title: { ar: 'ورشة تقنيات الألوان المائية', en: 'Watercolor Techniques Workshop' }, issuer: { ar: 'مرسم التجربة', en: 'The Studio Lab' }, year: '2024' },
    { title: { ar: 'مشاركة في معرض ملامح', en: 'Contours Exhibition Participation' }, issuer: { ar: 'مساحة لون الافتراضية', en: 'Virtual Color Space' }, year: '2023' },
    { title: { ar: 'مبادئ الفن الرقمي', en: 'Introduction to Digital Art' }, issuer: { ar: 'أكاديمية الإبداع الافتراضية', en: 'Virtual Creative Academy' }, year: '2022' }
  ],
  interviews: [
    { id: 'DEMO-MEDIA-01', title: { ar: 'حوار حول اللون والذاكرة', en: 'A Conversation on Color and Memory' }, url: 'https://example.org/demo/interview-1' },
    { id: 'DEMO-MEDIA-02', title: { ar: 'مساحة فنية: تجارب في الخامات', en: 'Art Space: Experiments with Materials' }, url: 'https://example.org/demo/interview-2' },
    { id: 'DEMO-MEDIA-03', title: { ar: 'لقاء افتراضي مع سما المدى', en: 'A Virtual Interview with Sama AlMada' }, url: 'https://example.org/demo/interview-3' }
  ],
  releases: [
    { id: 'DEMO-RELEASE-01', type: { ar: 'كتاب فني', en: 'Art book' }, title: { ar: 'دفتر الضوء', en: 'The Light Notebook' }, description: { ar: 'مختارات افتراضية من اسكتشات الفنانة ودراسات اللون.', en: 'A fictional selection of sketches and color studies.' }, url: 'https://example.org/demo/release-1' },
    { id: 'DEMO-RELEASE-02', type: { ar: 'ورشة', en: 'Workshop' }, title: { ar: 'ارسم بذاكرتك', en: 'Drawing from Memory' }, description: { ar: 'ورشة تعليمية افتراضية حول تحويل الذكريات إلى تكوينات بصرية.', en: 'A fictional workshop about turning memories into visual compositions.' }, url: 'https://example.org/demo/release-2' },
    { id: 'DEMO-RELEASE-03', type: { ar: 'مجموعة فنية', en: 'Art collection' }, title: { ar: 'بين الرمل والماء', en: 'Between Sand and Water' }, description: { ar: 'مجموعة رقمية تجريبية عن تضاد الملمس والسيولة.', en: 'A fictional digital collection exploring texture and fluidity.' }, url: 'https://example.org/demo/release-3' }
  ]
};
