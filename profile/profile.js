import { pickText } from '../assets/js/i18n.js';
import { artistExpiryDate, formatArtistExpiry } from '../assets/js/artist-validity.js?v=20261209ak';
import { countMissingBilingualFields, translateMissingBilingualFields } from '../assets/js/translation.js?v=20261209am';
import { mountBarcode } from '../assets/js/barcode.js';
import { loadPublishedArtist } from '../assets/js/sheets-public.js?v=20261209bd';

const siteBaseUrl = new URL('../', import.meta.url);
const artistPortraitFallbackUrl = new URL('assets/icons/artist-at-work.svg?v=20261209bc', siteBaseUrl).href;
const profileParams = new URLSearchParams(location.search);
const isAdMode = profileParams.get('mode') === 'ad';
if (isAdMode) document.body.classList.add('profile-ad-mode');
const state = document.querySelector('#profile-state');
const mount = document.querySelector('#profile-content');
const toast = document.querySelector('#profile-toast');
const requestedId = (profileParams.get('id') || '').trim();
const languageButtons = [...document.querySelectorAll('[data-profile-lang]')];
let toastTimer = 0;
let artistCache = null;
let errorCache = null;
let hasRendered = false;
let translationSequence = 0;
let pendingProfileTranslation = null;
let currentLang = readInitialLanguage();
let profileStatsObserver = null;
let profileStatsAnimationFrame = 0;
const WORKS_PER_PAGE = 5;
const CERTIFICATES_PER_PAGE = 5;
const INTERVIEWS_PER_PAGE = 5;
const RELEASES_PER_PAGE = 5;
const profilePageIndex = { works: 0, certificates: 0, interviews: 0, releases: 0 };
let activeCollection = '';
let activeSection = '';
const expanded = { bio: false };
const expandedDescriptions = new Set();

// Arabic number agreement depends on the last two digits, not just 1 and 2.
function arabicCount(count, { zero, one, two, few, many, other }) {
  if (count === 0) return zero;
  if (count === 1) return one;
  if (count === 2) return two;
  const lastTwo = count % 100;
  return `${count} ${lastTwo >= 3 && lastTwo <= 10 ? few : lastTwo >= 11 && lastTwo <= 99 ? many : other}`;
}

const strings = {
  ar: {
    brandName: 'بصمات فن',
    docTitle: 'مساحة الفنان',
    profileTitle: 'مساحة الفنان',
    profileArchiveKicker: 'الأرشيف الفني',
    profileSections: 'أقسام الملف الفني',
    profileSectionsHint: 'اختر ملفًا لعرض محتواه',
    archiveNavigation: 'التنقل بين أقسام الملف الفني',
    profileSectionsIntro: 'استكشف أعمال الفنان وحضوره الفني من خلال ملفات الأرشيف.',
    worksTab: 'الأعمال',
    certificatesTab: 'الشهادات',
    interviewsTab: 'الحضور الإعلامي',
    releasesTab: 'الإصدارات',
    skip: 'انتقل إلى مساحة الفنان',
    languageLabel: 'اللغة',
    loading: 'يتم تجهيز مساحة الفنان…',
    activeCard: 'بطاقة فعّالة',
    cardNumber: 'رقم البطاقة',
    validUntil: 'Ext.',
    validityLabel: 'Ext.',
    validityUnknown: 'غير محدد',
    defaultSpecialty: 'فنان',
    unknownLocation: 'الموقع غير محدد',
    worksKicker: 'المعرض الفني',
    worksTitle: 'أعمال مختارة',
    worksCount: (count) => arabicCount(count, { zero: 'لا توجد أعمال', one: 'عمل واحد', two: 'عملان', few: 'أعمال', many: 'عملًا', other: 'عمل' }),
    certificatesKicker: 'الإنجازات',
    certificatesTitle: 'الشهادات والاعتمادات',
    profileStatsTitle: 'ملخص الملف الفني',
    worksStat: 'الأعمال',
    achievementsStat: 'الإنجازات',
    certificatesStat: 'الشهادات',
    interviewsStat: 'الحضور الإعلامي',
    releasesStat: 'الإصدارات',
    exhibitionsStat: 'المعارض',
    interviewsKicker: 'مشاركة إعلامية',
    interviewsTitle: 'الحضور الإعلامي',
    interviewLink: 'فتح الرابط',
    interviewsCount: (count) => arabicCount(count, { zero: 'لا توجد مشاركات إعلامية', one: 'مشاركة إعلامية واحدة', two: 'مشاركتان إعلاميتان', few: 'مشاركات إعلامية', many: 'مشاركة إعلامية', other: 'مشاركة إعلامية' }),
    interviewsPagination: 'صفحات الحضور الإعلامي',
    previousInterviews: 'صفحة المشاركات الإعلامية السابقة',
    nextInterviews: 'صفحة المشاركات الإعلامية التالية',
    releasesKicker: 'إصدارات الفنان',
    releasesTitle: 'الإصدارات والبرامج',
    releasesCount: (count) => arabicCount(count, { zero: 'لا توجد إصدارات', one: 'إصدار واحد', two: 'إصداران', few: 'إصدارات', many: 'إصدارًا', other: 'إصدار' }),
    releasesPagination: 'صفحات الإصدارات',
    previousReleases: 'صفحة الإصدارات السابقة',
    nextReleases: 'صفحة الإصدارات التالية',
    releaseLink: 'عرض الإصدار',
    certificateCol: 'الشهادة',
    issuerCol: 'الجهة',
    yearCol: 'السنة',
    certificatesCount: (count) => arabicCount(count, { zero: 'لا توجد شهادات', one: 'شهادة واحدة', two: 'شهادتان', few: 'شهادات', many: 'شهادة', other: 'شهادة' }),
    translationLoading: 'جارٍ ترجمة المعلومات الناقصة…',
    translationPending: 'جارٍ التحميل…',
    translationUnavailable: 'تعذرت الترجمة الآن؛ يُعرض النص المتاح كما هو.',
    share: 'مشاركة مساحة الفنان',
    home: 'الصفحة الرئيسية',
    previousPage: 'السابق',
    nextPage: 'التالي',
    profileHome: 'العودة إلى الملف الرئيسي',
    previousWorks: 'صفحة الأعمال السابقة',
    nextWorks: 'صفحة الأعمال التالية',
    previousCertificates: 'صفحة الشهادات السابقة',
    nextCertificates: 'صفحة الشهادات التالية',
    worksPagination: 'صفحات الأعمال',
    certificatesPagination: 'صفحات الشهادات',
    pageCount: (current, total) => `الصفحة ${current} من ${total}`,
    readMore: 'اقرأ المزيد',
    readLess: 'عرض أقل',
    showMoreWorks: (count) => `عرض باقي الأعمال (${count})`,
    showMoreCertificates: (count) => `عرض باقي الشهادات (${count})`,
    showMoreInterviews: (count) => `عرض باقي المشاركات الإعلامية (${count})`,
    showMoreReleases: (count) => `عرض باقي الإصدارات (${count})`,
    portraitAlt: 'صورة الفنان أو شعاره',
    workAlt: (title) => `صورة العمل ${title}`,
    openWorkPreview: 'فتح معاينة كاملة للعمل',
    closeWorkPreview: 'إغلاق المعاينة',
    previewDialogLabel: 'معاينة كاملة للعمل',
    previewUnavailable: 'تعذر تحميل المعاينة.',
    defaultWorkTitle: 'عمل فني',
    defaultCertificateTitle: 'شهادة',
    defaultMedium: 'عمل فني',
    unknownIssuer: 'جهة الإصدار غير محددة',
    artistWebsite: 'موقع الفنان',
    socialFallback: 'رابط الفنان',
    socialLinksLabel: 'روابط التواصل',
    socialWhatsapp: 'واتساب',
    socialEmail: 'البريد الإلكتروني العام',
    socialInstagram: 'إنستغرام',
    socialX: 'إكس',
    socialFacebook: 'فيسبوك',
    socialLinkedin: 'لينكدإن',
    socialYoutube: 'يوتيوب',
    socialTiktok: 'تيك توك',
    socialBehance: 'بيهانس',
    socialSnapchat: 'سناب شات',
    socialWebsite: 'موقع الفنان',
    socialStore: 'المتجر الإلكتروني',
    socialsKicker: 'روابط التواصل',
    platformLabel: 'المنصة',
    galleryLabel: 'الجالري',
    platformAria: 'المنصة — artmarks.net',
    galleryAria: 'الجالري — artmarksgallary.shop',
    demoNoticeTitle: 'عرض تجريبي',
    demoNoticeText: 'هذا ملف افتراضي؛ الفنان والأعمال والشهادات والروابط المعروضة أمثلة خيالية وليست سجلات حقيقية.',
    socialsEmpty: 'لا توجد روابط تواصل مضافة.',
    viewCertificate: 'عرض الشهادة',
    copySuccess: 'نُسخ رابط الملف.',
    copyFail: 'تعذر مشاركة الرابط؛ انسخه من شريط العنوان.',
    errorKicker: 'تعذر فتح الملف',
    coverIssue: 'بطاقة فنان',
    portfolioRibbon: 'بورتفوليو',
    thanks: 'شكرًا',
    thanksNote: 'على وقتكم واهتمامكم.',
    errorHeading: 'هذا الرابط غير متاح',
    notFound: 'لا يوجد ملف منشور بهذا الرقم.',
    errorFallback: 'تعذر الاتصال بالخادم.'
  },
  en: {
    brandName: 'Basamat Fann',
    docTitle: 'Artist Profile',
    profileTitle: 'Artist Profile',
    profileArchiveKicker: 'THE ARTIST ARCHIVE',
    profileSections: 'Inside the portfolio',
    profileSectionsHint: 'Choose a folder to explore',
    profileSectionsIntro: 'Explore the artist’s work and creative presence through the archive.',
    archiveNavigation: 'Navigate artist profile sections',
    worksTab: 'Artworks',
    certificatesTab: 'Certificates',
    interviewsTab: 'Media',
    releasesTab: 'Releases',
    skip: 'Skip to the artist profile',
    languageLabel: 'Language',
    loading: 'Preparing the artist profile…',
    activeCard: 'Active card',
    cardNumber: 'Card number',
    validUntil: 'Ext.',
    validityLabel: 'Ext.',
    validityUnknown: 'Not set',
    defaultSpecialty: 'Artist',
    unknownLocation: 'Location not specified',
    worksKicker: 'Art gallery',
    worksTitle: 'Selected works',
    worksCount: (count) => (count === 1 ? '1 work' : `${count} works`),
    certificatesKicker: 'Achievements',
    certificatesTitle: 'Certificates & credentials',
    profileStatsTitle: 'Profile at a glance',
    worksStat: 'Artworks',
    achievementsStat: 'Achievements',
    certificatesStat: 'Certificates',
    interviewsStat: 'Media presence',
    releasesStat: 'Releases',
    exhibitionsStat: 'Exhibitions',
    interviewsKicker: 'Media feature',
    interviewsTitle: 'Media presence',
    interviewLink: 'Open media link',
    interviewsCount: (count) => (count === 1 ? '1 media appearance' : `${count} media appearances`),
    interviewsPagination: 'Media appearance pages',
    previousInterviews: 'Previous media appearances page',
    nextInterviews: 'Next media appearances page',
    releasesKicker: 'Artist releases',
    releasesTitle: 'Artist releases and programs',
    releasesCount: (count) => (count === 1 ? '1 release' : `${count} releases`),
    releasesPagination: 'Release pages',
    previousReleases: 'Previous releases page',
    nextReleases: 'Next releases page',
    releaseLink: 'View release',
    certificateCol: 'Certificate',
    issuerCol: 'Issuer',
    yearCol: 'Year',
    certificatesCount: (count) => (count === 1 ? '1 certificate' : `${count} certificates`),
    translationLoading: 'Translating missing information…',
    translationPending: 'Loading…',
    translationUnavailable: 'Translation is unavailable right now; available text is shown as-is.',
    share: 'Share artist profile',
    home: 'Home',
    previousPage: 'Previous',
    nextPage: 'Next',
    profileHome: 'Back to profile',
    showMoreWorks: (count) => `View remaining works (${count})`,
    showMoreCertificates: (count) => `View remaining certificates (${count})`,
    showMoreInterviews: (count) => `View remaining media appearances (${count})`,
    showMoreReleases: (count) => `View remaining releases (${count})`,
    previousWorks: 'Previous artworks page',
    nextWorks: 'Next artworks page',
    previousCertificates: 'Previous certificates page',
    nextCertificates: 'Next certificates page',
    worksPagination: 'Artwork pages',
    certificatesPagination: 'Certificate pages',
    pageCount: (current, total) => `Page ${current} of ${total}`,
    readMore: 'Read more',
    readLess: 'Show less',
    portraitAlt: 'Artist photo or logo',
    workAlt: (title) => `Artwork image: ${title}`,
    openWorkPreview: 'Open full artwork preview',
    closeWorkPreview: 'Close preview',
    previewDialogLabel: 'Full artwork preview',
    previewUnavailable: 'Could not load the preview.',
    defaultWorkTitle: 'Artwork',
    defaultCertificateTitle: 'Certificate',
    defaultMedium: 'Artwork',
    unknownIssuer: 'Issuer not specified',
    artistWebsite: 'Artist website',
    socialFallback: 'Artist link',
    socialLinksLabel: 'Contact links',
    socialWhatsapp: 'WhatsApp',
    socialEmail: 'Public email',
    socialInstagram: 'Instagram',
    socialX: 'X',
    socialFacebook: 'Facebook',
    socialLinkedin: 'LinkedIn',
    socialYoutube: 'YouTube',
    socialTiktok: 'TikTok',
    socialBehance: 'Behance',
    socialSnapchat: 'Snapchat',
    socialWebsite: 'Artist website',
    socialStore: 'Online store',
    socialsKicker: 'Contact links',
    platformLabel: 'Platform',
    galleryLabel: 'Gallery',
    platformAria: 'Platform — artmarks.net',
    galleryAria: 'Gallery — artmarksgallary.shop',
    demoNoticeTitle: 'Demo profile',
    demoNoticeText: 'This is a fictional sample. The artist, artworks, certificates, and links are examples—not real records.',
    socialsEmpty: 'No social links added.',
    viewCertificate: 'View certificate',
    copySuccess: 'Profile link copied.',
    copyFail: 'Could not share the link; copy it from the address bar.',
    errorKicker: 'Profile unavailable',
    coverIssue: 'Artist card',
    portfolioRibbon: 'PORTFOLIO',
    thanks: 'Thank you',
    thanksNote: 'For your time and interest.',
    errorHeading: 'This link is not available',
    notFound: 'No published profile with this number.',
    errorFallback: 'Could not reach the server.'
  }
};

function t(key, ...args) {
  const value = strings[currentLang][key];
  return typeof value === 'function' ? value(...args) : value;
}

function readInitialLanguage() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'ar' || fromUrl === 'en') return fromUrl;
  try {
    const stored = localStorage.getItem('basamat-lang');
    if (stored === 'ar' || stored === 'en') return stored;
  } catch {
    /* Storage can be unavailable in private modes; Arabic remains the default. */
  }
  return 'ar';
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function safeProfileCount(value, fallback = 0) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : fallback;
}

function externalHttpsUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function mediaUrl(value) {
  if (typeof value !== 'string') return '';
  if (value.startsWith('data:')) return value;
  if (value.startsWith('/assets/icons/') || value.startsWith('/api/public/media/')) {
    return new URL(value.slice(1), siteBaseUrl).href;
  }
  if (/^https:\/\/drive\.google\.com\/thumbnail\?/.test(value)) return value;
  return '';
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
}

function applyStaticTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const value = strings[currentLang][element.dataset.i18n];
    if (value != null) element.textContent = value;
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    const value = strings[currentLang][element.dataset.i18nAriaLabel];
    if (value != null) element.setAttribute('aria-label', value);
  });
}

function updateLanguageButtons() {
  const year = String(new Date().getFullYear());
  const footerYear = document.querySelector('[data-footer-year]');
  if (footerYear) footerYear.textContent = year;

  languageButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.profileLang === currentLang));
  });
}

function updateCoverValidity(artist) {
  const label = document.querySelector('[data-validity-label]');
  const dateLabel = document.querySelector('[data-validity-date]');
  if (!label || !dateLabel) return;
  const expiry = artistExpiryDate(artist);
  if (!expiry) {
    label.textContent = t('validityLabel');
    dateLabel.textContent = t('validityUnknown');
    dateLabel.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    dateLabel.removeAttribute('datetime');
    return;
  }
  label.textContent = t('validUntil');
  dateLabel.dateTime = expiry.toISOString();
  dateLabel.dir = 'ltr';
  dateLabel.textContent = formatArtistExpiry(expiry) || t('validityUnknown');
}

function updateUrl() {
  try {
    const url = new URL(location.href);
    url.searchParams.set('lang', currentLang);
    history.replaceState(null, '', url);
  } catch {
    /* The language still applies when the address cannot be updated. */
  }
}

function setLanguage(lang) {
  const requestId = ++translationSequence;
  currentLang = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('docTitle');
  updateLanguageButtons();
  applyStaticTranslations();
  if (artistCache) {
    renderProfileForLanguage(artistCache, lang, requestId);
  } else if (errorCache) showError(errorCache);
  else if (state && !state.hidden) state.textContent = t('loading');
  updateUrl();
  try {
    localStorage.setItem('basamat-lang', lang);
  } catch {
    /* The choice still applies for this page view. */
  }
}

// Hide only values that are actually eligible for an in-flight translation.
// Artist names remain as supplied and are deliberately never auto-translated.
function pickProfileText(value, lang) {
  if (pendingProfileTranslation?.lang === lang && value && typeof value === 'object' && !Array.isArray(value)) {
    const sourceLang = lang === 'ar' ? 'en' : 'ar';
    const source = typeof value[sourceLang] === 'string' ? value[sourceLang].trim() : '';
    const target = typeof value[lang] === 'string' ? value[lang].trim() : '';
    const hasSourceScript = sourceLang === 'ar' ? /[\u0600-\u06FF]/u.test(source) : /[A-Za-z\u00C0-\u024F]/u.test(source);
    if (source && source.length <= 1200 && hasSourceScript && (!target || target === source)) {
      return t('translationPending');
    }
  }
  return pickText(value, lang);
}

const publicTranslationOptions = { skipKeys: ['displayName'], translateDuplicatedSource: true };
function renderProfileForLanguage(artist, lang, requestId) {
  const needsTranslation = countMissingBilingualFields(artist, lang, publicTranslationOptions) > 0;
  pendingProfileTranslation = needsTranslation ? { lang, requestId } : null;
  renderProfile(artist);
  if (needsTranslation) void translateProfileContent(artist, lang, requestId);
}

async function translateProfileContent(artist, lang, requestId) {
  // Translation only changes the in-memory public view, never the sheet.
  showToast(t('translationLoading'));
  let result;
  try {
    result = await translateMissingBilingualFields(artist, lang, publicTranslationOptions);
  } catch {
    result = { translatedCount: 0, failedCount: 1 };
  }
  if (requestId !== translationSequence || currentLang !== lang || artistCache !== artist) return;
  pendingProfileTranslation = null;
  // Even complete or partial failure must replace placeholders with available text.
  renderProfile(artist);
  if (result.failedCount) showToast(t('translationUnavailable'));
  else if (toast.textContent === t('translationLoading')) {
    clearTimeout(toastTimer);
    toast.classList.remove('is-visible');
    toast.textContent = '';
  }
}

function renderArtworkDialog() {
  return `<dialog class="artwork-preview-dialog" data-artwork-dialog aria-label="${escapeHtml(t('previewDialogLabel'))}">
    <div class="artwork-preview-content">
      <button class="artwork-preview-close" type="button" data-close-artwork-preview aria-label="${escapeHtml(t('closeWorkPreview'))}"><span aria-hidden="true">×</span></button>
      <img class="artwork-preview-image" data-artwork-preview-image alt="" />
      <p class="artwork-preview-caption" data-artwork-preview-caption></p>
    </div>
  </dialog>`;
}

function renderWork(work, index) {
  const imageUrl = mediaUrl(work.imageUrl);
  const title = pickProfileText(work.title, currentLang) || t('defaultWorkTitle');
  const medium = pickProfileText(work.medium, currentLang) || t('defaultMedium');
  const description = pickProfileText(work.description, currentLang);
  const previewCaption = [[title, medium, work.year].filter(Boolean).join(' · '), description].filter(Boolean).join('\n');
  const number = String(index + 1).padStart(2, '0');
  const layout = index % 3;
  const noteLabel = [t('worksKicker'), t('worksTab'), t('worksTab')][layout];
  const editorialNote = `<span class="work-editorial-note" aria-hidden="true"><span>${escapeHtml(noteLabel)}</span><span dir="ltr">${number}</span></span>`;
  const artworkImage = `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(t('workAlt', title))}" loading="lazy" />`;
  const artworkContent = layout === 1 ? `<span class="work-image-frame">${editorialNote}${artworkImage}</span>` : artworkImage;
  const media = imageUrl
    ? `<figure class="work-media"><a class="work-preview-trigger" href="${escapeHtml(imageUrl)}" target="_blank" rel="noopener noreferrer" data-work-preview data-preview-src="${escapeHtml(imageUrl)}" data-preview-alt="${escapeHtml(t('workAlt', title))}" data-preview-caption="${escapeHtml(previewCaption)}" aria-label="${escapeHtml(`${t('openWorkPreview')}: ${title}`)}" title="${escapeHtml(t('openWorkPreview'))}">${artworkContent}</a></figure>`
    : `<span class="work-media public-file-placeholder" aria-hidden="true">${escapeHtml(t('defaultWorkTitle'))}</span>`;
  const descriptionIsLong = description.length > 160;
  const descriptionIsOpen = expandedDescriptions.has(index);
  const descriptionBody = description
    ? `<p dir="auto" class="work-description${descriptionIsLong && !descriptionIsOpen ? ' is-clamped' : ''}">${escapeHtml(description)}</p>${descriptionIsLong ? `<button class="read-more" type="button" data-expand-description="${index}">${escapeHtml(descriptionIsOpen ? t('readLess') : t('readMore'))}</button>` : ''}`
    : '';
  return `<article class="public-work public-work--${index % 3 + 1}">${layout === 1 ? '' : editorialNote}${media}<div class="public-work-copy"><span class="work-index" aria-hidden="true">${number}</span><h3>${escapeHtml(title)}</h3><p class="work-meta">${escapeHtml(medium)}${work.year ? ` · ${escapeHtml(work.year)}` : ''}</p>${descriptionBody}</div></article>`;
}

function renderInterview(interview) {
  const url = externalHttpsUrl(interview.url);
  if (!url) return '';
  const title = pickProfileText(interview.title, currentLang) || t('interviewsTitle');
  return `<article class="public-interview"><div><span class="section-kicker">${escapeHtml(t('interviewsKicker'))}</span><h3>${escapeHtml(title)}</h3></div><a class="certificate-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('interviewLink'))} <span aria-hidden="true">↗</span></a></article>`;
}

function renderRelease(release) {
  const url = externalHttpsUrl(release.url);
  const type = pickProfileText(release.type, currentLang);
  const title = pickProfileText(release.title, currentLang) || t('releasesTitle');
  const description = pickProfileText(release.description, currentLang);
  const link = url
    ? `<a class="certificate-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('releaseLink'))} <span aria-hidden="true">↗</span></a>`
    : '';
  return `<article class="public-release"><div class="public-release-copy">${type ? `<span class="section-kicker">${escapeHtml(type)}</span>` : ''}<h3>${escapeHtml(title)}</h3>${description ? `<p dir="auto">${escapeHtml(description)}</p>` : ''}</div>${link}</article>`;
}

function renderCertificate(certificate) {
  const fileUrl = mediaUrl(certificate.fileUrl);
  const fileLink = fileUrl
    ? `<a class="certificate-link" href="${escapeHtml(fileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('viewCertificate'))}</a>`
    : '';
  const title = pickProfileText(certificate.title, currentLang) || t('defaultCertificateTitle');
  const issuer = pickProfileText(certificate.issuer, currentLang) || t('unknownIssuer');
  return `<div class="certificate-row" role="row"><strong role="cell">${escapeHtml(title)}</strong><span role="cell">${escapeHtml(issuer)}</span><span role="cell" class="certificate-year">${escapeHtml(certificate.year || '')}</span><span role="cell" class="certificate-cell-link">${fileLink}</span></div>`;
}


const socialIcons = {
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.6 3H21l-7.4 8.5L22.3 21h-6.9l-5.4-6.4L3.9 21H.5l8-9.1L-.2 3h7.1l4.9 5.8L17.6 3Zm-1.2 16h1.9L6.4 4.9H4.4L16.4 19Z"/></svg>',
  twitter: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.6 3H21l-7.4 8.5L22.3 21h-6.9l-5.4-6.4L3.9 21H.5l8-9.1L-.2 3h7.1l4.9 5.8L17.6 3Zm-1.2 16h1.9L6.4 4.9H4.4L16.4 19Z"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.9 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM3.2 9h3.4v11.5H3.2V9Zm6 0h3.3v1.6h.1c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.3 2.4 4.3 5.4v6.4h-3.4v-5.7c0-1.4 0-3.1-1.9-3.1s-2.2 1.5-2.2 3v5.8H9.2V9Z"/></svg>',
  youtube: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23 12s0-3.6-.5-5.2c-.3-.9-1-1.6-1.9-1.9C19 4.4 12 4.4 12 4.4s-7 0-8.6.5c-.9.3-1.6 1-1.9 1.9C1 8.4 1 12 1 12s0 3.6.5 5.2c.3.9 1 1.6 1.9 1.9 1.6.5 8.6.5 8.6.5s7 0 8.6-.5c.9-.3 1.6-1 1.9-1.9.5-1.6.5-5.2.5-5.2ZM9.8 15.5v-7l6 3.5-6 3.5Z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3c.4 2.1 1.7 3.5 3.9 3.7v3c-1.5 0-2.8-.4-3.9-1.2v6.6c0 3.4-2.4 5.6-5.5 5.6A5.3 5.3 0 0 1 5.7 15c0-3 2.3-5.2 5.5-5.2.3 0 .7 0 1 .1v3.1a2.4 2.4 0 0 0-1-.2 2.2 2.2 0 0 0-2.3 2.2c0 1.3 1 2.2 2.3 2.2 1.4 0 2.4-1 2.4-2.6V3h3Z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8.5V6.8c0-.8.5-1 1-1h2.4V2.2H14c-2.9 0-4 2.1-4 4.3v2H7.5V12H10v9.8h4V12h2.9l.4-3.5H14Z"/></svg>',
  behance: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.6 11.4c1-.5 1.6-1.4 1.6-2.6 0-2.3-1.8-3.1-3.9-3.1H2v12.6h5.5c2.2 0 4.3-1 4.3-3.5 0-1.6-.8-2.9-2.2-3.4ZM4.8 8h2.3c.9 0 1.6.3 1.6 1.3 0 .9-.6 1.3-1.5 1.3h-2.4V8Zm2.6 8H4.8v-3.2h2.7c1.1 0 1.8.5 1.8 1.7 0 1.1-.8 1.5-1.9 1.5ZM21.9 13c0-2.8-1.6-5-4.5-5-2.8 0-4.7 2.1-4.7 4.9 0 2.9 1.8 4.8 4.7 4.8 2.2 0 3.7-1 4.3-3h-2.4c-.3.9-1 1.2-1.9 1.2-1.3 0-2.1-.8-2.2-2.1h6.7V13Zm-6.7-1c.2-1.1.9-1.8 2.1-1.8 1.3 0 1.9.8 2 1.8h-4.1ZM18.6 6.2h-4.4v1.5h4.4V6.2Z"/></svg>',
  snapchat: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5c3.2 0 5.4 2.3 5.4 5.6 0 .7 0 1.4-.1 2 .4.2.8.1 1.2-.1.5-.2 1.1 0 1.2.4.2.5-.2.9-.8 1.2-.6.3-1.4.5-1.6 1.2-.1.4 0 .9.4 1.5.7 1.2 1.9 2.2 3.3 2.4-.1.7-1.1 1.1-2.3 1.3-.2.3-.3.8-.5 1-.9-.1-1.8-.3-2.7 0-.9.2-1.6.9-2.5.9s-1.6-.7-2.5-.9c-.9-.3-1.8-.1-2.7 0-.2-.2-.3-.7-.5-1-1.2-.2-2.2-.6-2.3-1.3 1.4-.2 2.6-1.2 3.3-2.4.4-.6.5-1.1.4-1.5-.2-.7-1-.9-1.6-1.2-.6-.3-1-.7-.8-1.2.1-.4.7-.6 1.2-.4.4.2.8.3 1.2.1-.1-.6-.1-1.3-.1-2 0-3.3 2.2-5.6 5.4-5.6Z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 11.8a8.2 8.2 0 0 1-12.2 7.1L3 20l1.2-4.8a8.2 8.2 0 1 1 16 0Z"/><path d="M8.7 7.1c-.4-.2-.8-.1-1.1.2-.5.5-.8 1.1-.8 1.9 0 2.2 2.4 4.6 2.8 5 .4.4 2.8 2.8 5 2.8.8 0 1.4-.3 1.9-.8.3-.3.4-.7.2-1.1l-.9-1.5c-.2-.3-.5-.4-.8-.3l-1.3.5a9.4 9.4 0 0 1-3.7-3.7l.5-1.3c.1-.3 0-.6-.3-.8L8.7 7.1Z"/></svg>',
  email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>',
  store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h16l-1 12H5L4 9Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/><path d="M9 13v.01M15 13v.01"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 13.5a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.6 1.6"/><path d="M13.5 10.5a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.6-1.6"/></svg>'
};

function socialIcon(platform) {
  return socialIcons[platform] || socialIcons.link;
}

function socialLabel(platform) {
  const key = `social${String(platform).charAt(0).toUpperCase()}${String(platform).slice(1)}`;
  return t(key) || t('socialFallback');
}

function safeSocialHref(item) {
  const platform = String(item?.platform || '').trim().toLowerCase();
  const value = String(item?.url || '').trim();
  if (platform === 'email') {
    const email = value.replace(/^mailto:/i, '').trim();
    return /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)
      ? `mailto:${email.toLowerCase()}` : '';
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return '';
    if (platform === 'whatsapp' && (url.hostname !== 'wa.me' || !/^\/\d{7,15}\/?$/.test(url.pathname) || url.search || url.hash)) return '';
    return url.href;
  } catch {
    return '';
  }
}

function renderSocials(socials) {
  if (!Array.isArray(socials)) return '';
  const allowed = socials.map((item) => ({ ...item, href: safeSocialHref(item) })).filter((item) => item.href);
  if (!allowed.length) return '';
  return `<div class="social-links" aria-label="${escapeHtml(t('socialLinksLabel'))}">${allowed.map((item) => {
    const externalAttrs = item.href.startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : '';
    const label = socialLabel(item.platform);
    return `<a class="social-link" href="${escapeHtml(item.href)}"${externalAttrs} aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><span class="social-icon">${socialIcon(item.platform)}</span></a>`;
  }).join('')}</div>`;
}

function collectionItems(artist, kind) {
  if (kind === 'interviews') {
    return (Array.isArray(artist?.interviews) ? artist.interviews : [])
      .filter((interview) => externalHttpsUrl(interview.url));
  }
  return Array.isArray(artist?.[kind]) ? artist[kind] : [];
}

// Only offer sections that have public content, just like the archive folders.
function renderArchiveNavigation(artist, selected) {
  if (!selected) return '';
  const kinds = ['works', 'certificates', 'interviews', 'releases'];
  const available = kinds.filter((kind) => collectionItems(artist, kind).some((item) => item && item.public !== false));
  if (available.length < 2 || !available.includes(selected)) return '';
  const buttons = available.map((kind, index) => `<span class="archive-nav-item"><button type="button" data-archive-nav="${kind}"${kind === selected ? ' aria-current="page"' : ''}>${escapeHtml(t(`${kind}Tab`))}</button>${index < available.length - 1 ? '<span class="archive-nav-separator" aria-hidden="true">|</span>' : ''}</span>`).join('');
  return `<nav class="archive-quick-nav" data-archive-quick-nav aria-label="${escapeHtml(t('archiveNavigation'))}">${buttons}</nav>`;
}

function renderMoreButton(kind, count, pageSize) {
  if (count <= pageSize) return '';
  const key = `showMore${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
  return `<button class="profile-more-button" type="button" data-open-collection="${kind}">${escapeHtml(t(key, count - pageSize))}<span aria-hidden="true">↗</span></button>`;
}

function renderPagination(kind, count, pageSize) {
  const totalPages = Math.ceil(count / pageSize);
  if (totalPages < 2) return '';
  const currentPage = profilePageIndex[kind] + 1;
  const ariaLabel = t(`${kind}Pagination`);
  const previousLabel = t(`previous${kind.charAt(0).toUpperCase()}${kind.slice(1)}`);
  const nextLabel = t(`next${kind.charAt(0).toUpperCase()}${kind.slice(1)}`);
  const previousArrow = currentLang === 'ar' ? '→' : '←';
  const nextArrow = currentLang === 'ar' ? '←' : '→';
  const number = new Intl.NumberFormat(currentLang === 'ar' ? 'ar' : 'en');
  return `<nav class="profile-pagination" aria-label="${escapeHtml(ariaLabel)}">
    <div class="profile-pagination-controls">
      <button class="profile-page-button" type="button" data-profile-page="${kind}" data-page-step="-1" aria-label="${escapeHtml(previousLabel)}" ${profilePageIndex[kind] === 0 ? 'disabled' : ''}><span aria-hidden="true">${previousArrow}</span><span>${escapeHtml(t('previousPage'))}</span></button>
      <span class="profile-page-count" aria-live="polite" aria-atomic="true">${escapeHtml(t('pageCount', number.format(currentPage), number.format(totalPages)))}</span>
      <button class="profile-page-button" type="button" data-profile-page="${kind}" data-page-step="1" aria-label="${escapeHtml(nextLabel)}" ${profilePageIndex[kind] >= totalPages - 1 ? 'disabled' : ''}><span>${escapeHtml(t('nextPage'))}</span><span aria-hidden="true">${nextArrow}</span></button>
    </div>
    <button class="profile-page-button profile-page-home" type="button" data-profile-home>${escapeHtml(t('profileHome'))}</button>
  </nav>`;
}

function stopProfileStatsAnimation() {
  profileStatsObserver?.disconnect();
  profileStatsObserver = null;
  if (profileStatsAnimationFrame) {
    cancelAnimationFrame(profileStatsAnimationFrame);
    profileStatsAnimationFrame = 0;
  }
}

function animateProfileStats() {
  stopProfileStatsAnimation();

  const section = mount.querySelector('.profile-stats');
  const counters = section ? [...section.querySelectorAll('[data-profile-stat]')] : [];
  if (!counters.length || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    || typeof IntersectionObserver !== 'function') return;

  const formatter = new Intl.NumberFormat(currentLang === 'ar' ? 'ar' : 'en');
  const targets = counters.map((element) => ({ element, value: safeProfileCount(element.dataset.targetCount) }));
  let visible = false;

  const observer = new IntersectionObserver((entries) => {
    if (profileStatsObserver !== observer) return;
    const entry = entries.find((item) => item.target === section);
    if (!entry) return;
    if (!entry.isIntersecting) {
      visible = false;
      if (profileStatsAnimationFrame) cancelAnimationFrame(profileStatsAnimationFrame);
      profileStatsAnimationFrame = 0;
      targets.forEach(({ element, value }) => { element.textContent = formatter.format(value); });
      return;
    }
    // Wait until the figures themselves are in view, not merely the section's edge.
    if (visible || entry.intersectionRatio < 0.5) return;
    visible = true;
    targets.forEach(({ element }) => { element.textContent = formatter.format(0); });
    let start = null;
    const duration = 2400;
    const update = (now) => {
      if (start === null) start = now;
      const progress = Math.min((now - start) / duration, 1);
      targets.forEach(({ element, value }) => {
        element.textContent = formatter.format(Math.round(value * progress));
      });
      if (progress < 1) {
        profileStatsAnimationFrame = requestAnimationFrame(update);
        return;
      }
      profileStatsAnimationFrame = 0;
      targets.forEach(({ element, value }) => { element.textContent = formatter.format(value); });
    };
    profileStatsAnimationFrame = requestAnimationFrame(update);
  }, { threshold: [0, 0.5] });

  profileStatsObserver = observer;
  observer.observe(section);
}

function renderCollection(artist, kind) {
  const pageSizes = {
    works: WORKS_PER_PAGE,
    certificates: CERTIFICATES_PER_PAGE,
    interviews: INTERVIEWS_PER_PAGE,
    releases: RELEASES_PER_PAGE
  };
  const titleKeys = {
    works: 'worksTitle',
    certificates: 'certificatesTitle',
    interviews: 'interviewsTitle',
    releases: 'releasesTitle'
  };
  const kickerKeys = {
    works: 'worksKicker',
    certificates: 'certificatesKicker',
    interviews: 'interviewsKicker',
    releases: 'releasesKicker'
  };
  const countKeys = {
    works: 'worksCount',
    certificates: 'certificatesCount',
    interviews: 'interviewsCount',
    releases: 'releasesCount'
  };
  const pageSize = pageSizes[kind];
  const items = collectionItems(artist, kind);
  if (!pageSize || !items.length) {
    activeCollection = '';
    renderProfile(artist);
    return;
  }
  const totalPages = Math.ceil(items.length / pageSize);
  profilePageIndex[kind] = Math.max(0, Math.min(totalPages - 1, profilePageIndex[kind]));
  const start = profilePageIndex[kind] * pageSize;
  const shown = items.slice(start, start + pageSize);
  const heading = t(titleKeys[kind]);
  const artistName = pickText(artist.displayName, currentLang) || t('defaultSpecialty');
  let collectionContent = '';
  if (kind === 'works') {
    collectionContent = `<div class="public-work-list">${shown.map((work, index) => renderWork(work, start + index)).join('')}</div>`;
  } else if (kind === 'certificates') {
    collectionContent = `<div class="certificate-table" role="table"><div class="certificate-row certificate-head" role="row"><span role="columnheader">${escapeHtml(t('certificateCol'))}</span><span role="columnheader">${escapeHtml(t('issuerCol'))}</span><span role="columnheader">${escapeHtml(t('yearCol'))}</span><span role="columnheader"></span></div>${shown.map(renderCertificate).join('')}</div>`;
  } else if (kind === 'interviews') {
    collectionContent = `<div class="public-interview-list">${shown.map(renderInterview).join('')}</div>`;
  } else {
    collectionContent = `<div class="public-release-list">${shown.map(renderRelease).join('')}</div>`;
  }

  document.body.classList.add('is-collection-view');
  updateCoverValidity(artist);
  document.title = `${heading} | ${artistName} | ${t('profileTitle')}`;
  stopProfileStatsAnimation();
  mount.innerHTML = `<section class="profile-collection-view" aria-labelledby="profile-collection-title"><header class="profile-collection-heading"><span class="section-kicker">${escapeHtml(t(kickerKeys[kind]))}</span><h1 id="profile-collection-title" data-profile-collection-title tabindex="-1">${escapeHtml(heading)}</h1><span class="section-total">${escapeHtml(t(countKeys[kind], items.length))}</span></header>${collectionContent}${renderPagination(kind, items.length, pageSize)}${renderArchiveNavigation(artist, kind)}</section>${kind === 'works' ? renderArtworkDialog() : ''}`;
  mount.hidden = false;
  state.hidden = true;
  hasRendered = true;
}

function renderProfile(artist) {
  if (activeCollection) {
    renderCollection(artist, activeCollection);
    return;
  }
  document.body.classList.remove('is-collection-view');
  const lang = currentLang;
  const works = (Array.isArray(artist.works) ? artist.works : []).filter((item) => item?.public !== false);
  const certificates = (Array.isArray(artist.certificates) ? artist.certificates : []).filter((item) => item?.public !== false);
  const interviews = (Array.isArray(artist.interviews) ? artist.interviews : [])
    .filter((interview) => interview?.public !== false && externalHttpsUrl(interview.url));
  const releases = (Array.isArray(artist.releases) ? artist.releases : []).filter((item) => item?.public !== false);
  const stats = artist.stats && typeof artist.stats === 'object' ? artist.stats : {};
  const worksCount = safeProfileCount(stats.works, works.length);
  const certificatesCount = certificates.length;
  const interviewsCount = interviews.length;
  const releasesCount = releases.length;
  const achievementsCount = certificatesCount + interviewsCount + releasesCount;
  const exhibitionsCount = safeProfileCount(stats.exhibitions, safeProfileCount(artist.exhibitionCount));
  const formatCount = (count) => new Intl.NumberFormat(lang === 'ar' ? 'ar' : 'en').format(count);
  const displayName = pickText(artist.displayName, lang) || t('defaultSpecialty');
  const specialty = pickProfileText(artist.specialty, lang) || t('defaultSpecialty');
  const city = pickProfileText(artist.city, lang) || t('unknownLocation');
  const bio = pickProfileText(artist.bio, lang);
  const worksShown = works.slice(0, WORKS_PER_PAGE);
  const certificatesShown = certificates.slice(0, CERTIFICATES_PER_PAGE);
  const interviewsShown = interviews.slice(0, INTERVIEWS_PER_PAGE);
  const releasesShown = releases.slice(0, RELEASES_PER_PAGE);
  const portraitUrl = mediaUrl(artist.imageUrl);
  const portrait = portraitUrl
    ? `<img src="${escapeHtml(portraitUrl)}" alt="${escapeHtml(t('portraitAlt'))}" fetchpriority="high" />`
    : `<div class="artist-portrait-placeholder" aria-hidden="true"><img src="${escapeHtml(artistPortraitFallbackUrl)}" alt="" data-artist-icon-fallback /></div>`;
  const socials = Array.isArray(artist.socials)
    ? artist.socials.filter((item) => {
      if (!item || typeof item.url !== 'string') return false;
      return String(item.platform || '').trim().toLowerCase() === 'email'
        ? /^mailto:/i.test(item.url)
        : /^https:\/\//i.test(item.url);
    })
    : [];
  const socialLinks = renderSocials(socials);
  const socialMount = document.querySelector('[data-profile-social-links]');
  if (socialMount) socialMount.innerHTML = socialLinks || `<span class="profile-footer-social-empty">${escapeHtml(t('socialsEmpty'))}</span>`;
  const sectionContent = {
    works: `<section class="profile-section" aria-labelledby="works-heading"><div class="profile-section-heading"><div><span class="section-kicker">${escapeHtml(t('worksKicker'))}</span><h2 id="works-heading">${escapeHtml(t('worksTitle'))}</h2></div><span class="section-total">${escapeHtml(t('worksCount', works.length))}</span></div><div class="public-work-list">${worksShown.map((work, index) => renderWork(work, index)).join('')}</div>${renderMoreButton('works', works.length, WORKS_PER_PAGE)}</section>`,
    certificates: `<section class="profile-section" aria-labelledby="certificates-heading"><div class="profile-section-heading"><div><span class="section-kicker">${escapeHtml(t('certificatesKicker'))}</span><h2 id="certificates-heading">${escapeHtml(t('certificatesTitle'))}</h2></div><span class="section-total">${escapeHtml(t('certificatesCount', certificates.length))}</span></div><div class="certificate-table" role="table"><div class="certificate-row certificate-head" role="row"><span role="columnheader">${escapeHtml(t('certificateCol'))}</span><span role="columnheader">${escapeHtml(t('issuerCol'))}</span><span role="columnheader">${escapeHtml(t('yearCol'))}</span><span role="columnheader"></span></div>${certificatesShown.map(renderCertificate).join('')}</div>${renderMoreButton('certificates', certificates.length, CERTIFICATES_PER_PAGE)}</section>`,
    interviews: `<section class="profile-section profile-interviews" aria-labelledby="interviews-heading"><div class="profile-section-heading"><div><span class="section-kicker">${escapeHtml(t('interviewsKicker'))}</span><h2 id="interviews-heading">${escapeHtml(t('interviewsTitle'))}</h2></div><span class="section-total">${escapeHtml(t('interviewsCount', interviewsCount))}</span></div><div class="public-interview-list">${interviewsShown.map(renderInterview).join('')}</div>${renderMoreButton('interviews', interviewsCount, INTERVIEWS_PER_PAGE)}</section>`,
    releases: `<section class="profile-section profile-releases" aria-labelledby="releases-heading"><div class="profile-section-heading"><div><span class="section-kicker">${escapeHtml(t('releasesKicker'))}</span><h2 id="releases-heading">${escapeHtml(t('releasesTitle'))}</h2></div><span class="section-total">${escapeHtml(t('releasesCount', releasesCount))}</span></div><div class="public-release-list">${releasesShown.map(renderRelease).join('')}</div>${renderMoreButton('releases', releasesCount, RELEASES_PER_PAGE)}</section>`
  };
  const profileSections = [
    { kind: 'works', title: t('worksTab'), count: works.length, content: sectionContent.works },
    { kind: 'certificates', title: t('certificatesTab'), count: certificates.length, content: sectionContent.certificates },
    { kind: 'interviews', title: t('interviewsTab'), count: interviewsCount, content: sectionContent.interviews },
    { kind: 'releases', title: t('releasesTab'), count: releasesCount, content: sectionContent.releases }
  ].filter((section) => section.count > 0);
  if (activeSection && !profileSections.some((section) => section.kind === activeSection)) activeSection = '';
  const profileFolders = profileSections.map((section, index) => {
    const selected = section.kind === activeSection;
    const count = formatCount(section.count);
    const panelId = `profile-panel-${section.kind}`;
    return `<div class="profile-folder${selected ? ' is-open' : ''}">
      <button class="profile-tab${selected ? ' is-active' : ''}" type="button" id="profile-tab-${section.kind}" aria-expanded="${selected}" aria-controls="${panelId}" aria-label="${escapeHtml(`${section.title} (${count})`)}" data-profile-tab="${section.kind}"><span class="profile-tab-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><span class="profile-tab-label">${escapeHtml(section.title)}</span><span class="profile-tab-count" aria-hidden="true">${escapeHtml(count)}</span></button>
      <div class="profile-tab-panel" id="${panelId}" role="region" aria-labelledby="profile-tab-${section.kind}" tabindex="0"${selected ? '' : ' hidden'}>${selected ? `${section.content}${renderArchiveNavigation(artist, section.kind)}` : ''}</div>
    </div>`;
  }).join('');
  const profileArchive = profileSections.length ? `<section class="profile-archive" aria-labelledby="profile-sections-heading">
          <div class="profile-archive-heading">
            <div><span class="section-kicker">${escapeHtml(t('profileArchiveKicker'))}</span><h2 id="profile-sections-heading">${escapeHtml(t('profileSections'))}</h2></div>
            <p class="profile-archive-intro">${escapeHtml(t('profileSectionsIntro'))}</p>
            <p class="profile-archive-hint">${escapeHtml(t('profileSectionsHint'))}<span class="profile-archive-arrow" aria-hidden="true">→</span></p>
          </div>
          <div class="profile-archive-layout">
            <div class="profile-tabs" role="group" aria-labelledby="profile-sections-heading">${profileFolders}</div>
          </div>
        </section>` : '';
  document.title = `${displayName} | ${t('profileTitle')}`;
  const entrance = hasRendered ? '' : ' data-enter';
  const mediaEntrance = hasRendered ? '' : ' data-enter-media';
  mount.innerHTML = `
    <div class="profile-layout">
      <section class="artist-hero" aria-labelledby="artist-name">
        <figure class="artist-portrait"${mediaEntrance}>${portrait}</figure>
        <div class="artist-hero-copy"${entrance}>
          <h1 class="profile-name" id="artist-name" tabindex="-1">${escapeHtml(displayName)}</h1>
          ${bio ? `<p dir="auto" class="profile-bio${bio.length > 260 && !expanded.bio ? ' is-clamped' : ''}">${escapeHtml(bio)}</p>${bio.length > 260 ? `<button class="read-more" type="button" data-expand="bio">${escapeHtml(expanded.bio ? t('readLess') : t('readMore'))}</button>` : ''}` : ''}
          <p class="profile-specialty">${escapeHtml(specialty)}</p>
          <div class="profile-meta"><span>${escapeHtml(city)}</span><span>${escapeHtml(t('cardNumber'))}</span><strong dir="ltr">${escapeHtml(artist.cardNumber || '—')}</strong></div>
          <div class="profile-actions"><button class="button button-primary" type="button" data-share-profile>${escapeHtml(t('share'))} <span aria-hidden="true">↗</span></button></div>
        </div>
      </section>
      <div class="profile-content-column">
        ${profileArchive}
        <section class="profile-stats" aria-labelledby="profile-stats-heading"><h2 class="profile-stats-title" id="profile-stats-heading">${escapeHtml(t('profileStatsTitle'))}</h2><div class="profile-stats-grid"><div class="profile-stat"><strong class="profile-stat-count" data-profile-stat data-target-count="${worksCount}">${escapeHtml(formatCount(worksCount))}</strong><span>${escapeHtml(t('worksStat'))}</span></div><div class="profile-stat"><strong class="profile-stat-count" data-profile-stat data-target-count="${achievementsCount}">${escapeHtml(formatCount(achievementsCount))}</strong><span>${escapeHtml(t('achievementsStat'))}</span></div><div class="profile-stat"><strong class="profile-stat-count" data-profile-stat data-target-count="${certificatesCount}">${escapeHtml(formatCount(certificatesCount))}</strong><span>${escapeHtml(t('certificatesStat'))}</span></div><div class="profile-stat"><strong class="profile-stat-count" data-profile-stat data-target-count="${interviewsCount}">${escapeHtml(formatCount(interviewsCount))}</strong><span>${escapeHtml(t('interviewsStat'))}</span></div><div class="profile-stat"><strong class="profile-stat-count" data-profile-stat data-target-count="${releasesCount}">${escapeHtml(formatCount(releasesCount))}</strong><span>${escapeHtml(t('releasesStat'))}</span></div><div class="profile-stat"><strong class="profile-stat-count" data-profile-stat data-target-count="${exhibitionsCount}">${escapeHtml(formatCount(exhibitionsCount))}</strong><span>${escapeHtml(t('exhibitionsStat'))}</span></div></div></section>
        <section class="profile-thanks" aria-labelledby="thanks-heading"><p>${escapeHtml(t('thanksNote'))}</p><h2 id="thanks-heading">${escapeHtml(t('thanks'))}</h2></section>
      </div>
    </div>
    ${renderArtworkDialog()}`;
  mount.hidden = false;
  state.hidden = true;
  hasRendered = true;
  animateProfileStats();
  mountBarcode(document.querySelector('[data-profile-barcode]'), artist.cardNumber || '', { height: 44 });
  const cardLabel = document.querySelector('[data-profile-card-number]');
  if (cardLabel) cardLabel.textContent = artist.cardNumber || '';
  updateCoverValidity(artist);
}

function showError(message) {
  errorCache = message;
  stopProfileStatsAnimation();
  state.hidden = true;
  mount.hidden = false;
  mount.innerHTML = `<section class="profile-error"><span class="section-kicker">${escapeHtml(t('errorKicker'))}</span><h1>${escapeHtml(t('errorHeading'))}</h1><p>${escapeHtml(message)}</p></section>`;
}

document.addEventListener('click', (event) => {
  const previewTrigger = event.target.closest('[data-work-preview]');
  if (previewTrigger) {
    const dialog = mount.querySelector('[data-artwork-dialog]');
    const image = dialog?.querySelector('[data-artwork-preview-image]');
    const caption = dialog?.querySelector('[data-artwork-preview-caption]');
    if (dialog && image && caption && typeof dialog.showModal === 'function') {
      image.hidden = false;
      image.src = previewTrigger.dataset.previewSrc || '';
      image.alt = previewTrigger.dataset.previewAlt || '';
      caption.textContent = previewTrigger.dataset.previewCaption || '';
      try {
        dialog.showModal();
        event.preventDefault();
      } catch {
        /* Keep the image link's new-tab fallback if native dialogs are unavailable. */
      }
    }
    return;
  }
  const closePreview = event.target.closest('[data-close-artwork-preview]');
  if (closePreview) {
    closePreview.closest('[data-artwork-dialog]')?.close();
    return;
  }
  const backdrop = event.target.closest('[data-artwork-dialog]');
  if (backdrop && event.target === backdrop) {
    backdrop.close();
    return;
  }
  const quickNav = event.target.closest('[data-archive-nav]');
  if (quickNav) {
    if (!artistCache) return;
    const kind = quickNav.dataset.archiveNav;
    if (!['works', 'certificates', 'interviews', 'releases'].includes(kind)
      || !collectionItems(artistCache, kind).some((item) => item && item.public !== false)
      || kind === (activeCollection || activeSection)) return;
    activeCollection = '';
    activeSection = kind;
    renderProfile(artistCache);
    // The archive presentation layer rearranges panels on the next frame.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const panel = mount.querySelector(`#profile-panel-${kind}:not([hidden])`);
      if (!panel) return;
      panel.scrollIntoView({ block: 'start', behavior: 'auto' });
      panel.focus({ preventScroll: true });
    }));
    return;
  }
  const profileTab = event.target.closest('[data-profile-tab]');
  if (profileTab) {
    if (!artistCache) return;
    const requestedSection = profileTab.dataset.profileTab;
    activeSection = activeSection === requestedSection ? '' : requestedSection;
    renderProfile(artistCache);
    mount.querySelector(`[data-profile-tab="${requestedSection}"]`)?.focus({ preventScroll: true });
    return;
  }
  const pageButton = event.target.closest('[data-profile-page][data-page-step]');
  if (pageButton) {
    if (!artistCache) return;
    const kind = pageButton.dataset.profilePage;
    const step = Number(pageButton.dataset.pageStep);
    const pageSizes = { works: WORKS_PER_PAGE, certificates: CERTIFICATES_PER_PAGE, interviews: INTERVIEWS_PER_PAGE, releases: RELEASES_PER_PAGE };
    const pageSize = pageSizes[kind] || WORKS_PER_PAGE;
    const items = collectionItems(artistCache, kind);
    const finalPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
    profilePageIndex[kind] = Math.max(0, Math.min(finalPage, profilePageIndex[kind] + step));
    renderProfile(artistCache);
    const focusTarget = mount.querySelector(`[data-profile-page="${kind}"][data-page-step="${step}"]:not(:disabled)`)
      || mount.querySelector(`[data-profile-page="${kind}"][data-page-step="${-step}"]:not(:disabled)`);
    focusTarget?.focus({ preventScroll: true });
    return;
  }
  const openCollection = event.target.closest('[data-open-collection]');
  if (openCollection) {
    const kind = openCollection.dataset.openCollection;
    const items = collectionItems(artistCache, kind);
    if (!artistCache || items.length <= 0) return;
    activeCollection = kind;
    profilePageIndex[kind] = 0;
    renderProfile(artistCache);
    mount.querySelector('[data-profile-collection-title]')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  if (event.target.closest('[data-profile-home]')) {
    activeCollection = '';
    renderProfile(artistCache);
    mount.querySelector('#artist-name')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  const expand = event.target.closest('[data-expand]');
  if (expand) {
    expanded[expand.dataset.expand] = !expanded[expand.dataset.expand];
    if (artistCache) renderProfile(artistCache);
    return;
  }
  const description = event.target.closest('[data-expand-description]');
  if (description) {
    const index = Number(description.dataset.expandDescription);
    if (expandedDescriptions.has(index)) expandedDescriptions.delete(index);
    else expandedDescriptions.add(index);
    if (artistCache) renderProfile(artistCache);
  }
});

mount.addEventListener('keydown', (event) => {
  const currentTab = event.target.closest('[data-profile-tab]');
  if (!currentTab || !artistCache) return;
  const tabs = [...mount.querySelectorAll('[data-profile-tab]')];
  const currentIndex = tabs.indexOf(currentTab);
  if (currentIndex < 0) return;
  let nextIndex = null;
  if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % tabs.length;
  else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.length - 1;
  if (nextIndex === null) return;
  event.preventDefault();
  activeSection = tabs[nextIndex].dataset.profileTab;
  renderProfile(artistCache);
  const nextTab = mount.querySelector(`[data-profile-tab="${activeSection}"]`);
  nextTab?.focus({ preventScroll: true });
  nextTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-share-profile]');
  if (!button) return;
  try {
    if (navigator.share) await navigator.share({ title: document.title, url: location.href });
    else {
      await navigator.clipboard.writeText(location.href);
      showToast(t('copySuccess'));
    }
  } catch (error) {
    if (error?.name !== 'AbortError') showToast(t('copyFail'));
  }
});

languageButtons.forEach((button) => {
  button.addEventListener('click', () => setLanguage(button.dataset.profileLang));
});

async function loadProfile() {
  errorCache = null;
  if (!requestedId) {
    showError(t('notFound'));
    return;
  }
  state.hidden = false;
  state.textContent = t('loading');
  /* Resolve approved artists from Sheets first, then use the local registry. */
  try {
    const published = await loadPublishedArtist(requestedId);
    if (published) {
      artistCache = published;
      renderProfileForLanguage(published, currentLang, ++translationSequence);
      return;
    }
  } catch {
    /* fall through to the local registry */
  }
  try {
    const response = await fetch(`/api/public-profile?id=${encodeURIComponent(requestedId)}`, { headers: { Accept: 'application/json' } });
    const result = await response.json();
    if (!response.ok || !result?.ok || !result.artist) {
      throw new Error(response.status === 404 ? t('notFound') : (result?.error || t('notFound')));
    }
    artistCache = result.artist;
    renderProfileForLanguage(artistCache, currentLang, ++translationSequence);
  } catch (error) {
    showError(error instanceof Error ? error.message : t('errorFallback'));
  }
}

/* Keep the second layout's note aligned to the actual, uncropped artwork. */
mount.addEventListener('load', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) return;
  const frame = image.closest('.work-image-frame');
  if (!frame) return;
  frame.style.setProperty('--artwork-natural-width', `${image.naturalWidth}px`);
  frame.style.setProperty('--artwork-height-width', `${70 * image.naturalWidth / image.naturalHeight}vh`);
}, true);

/* Drive thumbnails can fail when a file is still private; never leave a
   broken image on a printed card's page. */
mount.addEventListener('error', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  if (image.matches('[data-artwork-preview-image]')) {
    image.hidden = true;
    const caption = image.closest('[data-artwork-dialog]')?.querySelector('[data-artwork-preview-caption]');
    if (caption) caption.textContent = t('previewUnavailable');
    return;
  }
  if (image.matches('[data-artist-icon-fallback]')) {
    image.closest('.artist-portrait-placeholder')?.remove();
    return;
  }
  if (image.closest('.artist-portrait')) {
    const holder = document.createElement('div');
    holder.className = 'artist-portrait-placeholder';
    holder.setAttribute('aria-hidden', 'true');
    const fallbackIcon = document.createElement('img');
    fallbackIcon.src = artistPortraitFallbackUrl;
    fallbackIcon.alt = '';
    fallbackIcon.dataset.artistIconFallback = 'true';
    holder.append(fallbackIcon);
    image.replaceWith(holder);
    return;
  }
  const figure = image.closest('.work-media');
  if (figure) {
    const placeholder = document.createElement('span');
    placeholder.className = 'public-file-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.textContent = t('defaultWorkTitle');
    figure.replaceWith(placeholder);
  }
}, true);

setLanguage(currentLang);
loadProfile();
