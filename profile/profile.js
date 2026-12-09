import { pickText } from '../assets/js/i18n.js';

const state = document.querySelector('#profile-state');
const mount = document.querySelector('#profile-content');
const toast = document.querySelector('#profile-toast');
const requestedId = new URLSearchParams(location.search).get('id') || 'AM-ARTIST-2026-0001';
const languageButtons = [...document.querySelectorAll('[data-profile-lang]')];
let toastTimer = 0;
let artistCache = null;
let errorCache = null;
let hasRendered = false;
let currentLang = readInitialLanguage();

const strings = {
  ar: {
    brandName: 'بصمات فن',
    docTitle: 'مساحة الفنان',
    profileTitle: 'مساحة الفنان',
    skip: 'انتقل إلى مساحة الفنان',
    languageLabel: 'اللغة',
    loading: 'يتم تجهيز مساحة الفنان…',
    activeCard: 'بطاقة فعّالة',
    cardNumber: 'رقم البطاقة',
    defaultSpecialty: 'فنان',
    unknownLocation: 'الموقع غير محدد',
    worksKicker: 'المعرض الفني',
    worksTitle: 'أعمال مختارة',
    worksCount: (count) => (count === 1 ? 'عمل واحد' : count === 2 ? 'عملان' : `${count} أعمال`),
    certificatesKicker: 'الإنجازات',
    certificatesTitle: 'الشهادات والاعتمادات',
    certificatesCount: (count) => (count === 1 ? 'شهادة واحدة' : count === 2 ? 'شهادتان' : `${count} شهادات`),
    privacyTitle: 'اعتماد وخصوصية',
    privacyText: 'هذا الملف والملفات الظاهرة فيه منشورة بعد مراجعة الإدارة. لا يعرض الملف بيانات الاتصال الخاصة بالفنان.',
    share: 'مشاركة مساحة الفنان',
    portraitAlt: 'صورة الفنان أو شعاره',
    workAlt: (title) => `صورة العمل ${title}`,
    defaultWorkTitle: 'عمل فني',
    defaultMedium: 'عمل فني',
    unknownIssuer: 'جهة الإصدار غير محددة',
    emptyWorks: 'لا توجد أعمال منشورة حتى الآن.',
    emptyCertificates: 'لا توجد شهادات منشورة.',
    artistWebsite: 'موقع الفنان',
    socialFallback: 'رابط الفنان',
    socialLinksLabel: 'روابط الفنان',
    viewCertificate: 'عرض الشهادة',
    copySuccess: 'نُسخ رابط الملف.',
    copyFail: 'تعذر مشاركة الرابط؛ انسخه من شريط العنوان.',
    errorKicker: 'تعذر فتح الملف',
    errorHeading: 'هذا الرابط غير متاح',
    notFound: 'لا يوجد ملف منشور بهذا الرقم.',
    errorFallback: 'تعذر الاتصال بالخادم.'
  },
  en: {
    brandName: 'Basamat Fann',
    docTitle: 'Artist Profile',
    profileTitle: 'Artist Profile',
    skip: 'Skip to the artist profile',
    languageLabel: 'Language',
    loading: 'Preparing the artist profile…',
    activeCard: 'Active card',
    cardNumber: 'Card number',
    defaultSpecialty: 'Artist',
    unknownLocation: 'Location not specified',
    worksKicker: 'Art gallery',
    worksTitle: 'Selected works',
    worksCount: (count) => (count === 1 ? '1 work' : `${count} works`),
    certificatesKicker: 'Achievements',
    certificatesTitle: 'Certificates & credentials',
    certificatesCount: (count) => (count === 1 ? '1 certificate' : `${count} certificates`),
    privacyTitle: 'Verification & privacy',
    privacyText: 'This profile and its visible files are published after admin review. The profile does not show the artist’s private contact details.',
    share: 'Share artist profile',
    portraitAlt: 'Artist photo or logo',
    workAlt: (title) => `Artwork image: ${title}`,
    defaultWorkTitle: 'Artwork',
    defaultMedium: 'Artwork',
    unknownIssuer: 'Issuer not specified',
    emptyWorks: 'No published works yet.',
    emptyCertificates: 'No published certificates.',
    artistWebsite: 'Artist website',
    socialFallback: 'Artist link',
    socialLinksLabel: 'Artist links',
    viewCertificate: 'View certificate',
    copySuccess: 'Profile link copied.',
    copyFail: 'Could not share the link; copy it from the address bar.',
    errorKicker: 'Profile unavailable',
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

function mediaUrl(value) {
  if (typeof value !== 'string') return '';
  if (value.startsWith('data:') || value.includes('/assets/demo/') || value.startsWith('/api/public/media/')) return value;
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
  const footerYear = document.querySelector('[data-footer-year]');
if (footerYear) footerYear.textContent = String(new Date().getFullYear());

languageButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.profileLang === currentLang));
  });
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
  currentLang = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('docTitle');
  updateLanguageButtons();
  applyStaticTranslations();
  if (artistCache) renderProfile(artistCache);
  else if (errorCache) showError(errorCache);
  else if (state && !state.hidden) state.textContent = t('loading');
  updateUrl();
  try {
    localStorage.setItem('basamat-lang', lang);
  } catch {
    /* The choice still applies for this page view. */
  }
}

function renderWork(work) {
  const imageUrl = mediaUrl(work.imageUrl);
  const title = pickText(work.title, currentLang) || t('defaultWorkTitle');
  const medium = pickText(work.medium, currentLang) || t('defaultMedium');
  const description = pickText(work.description, currentLang);
  const media = imageUrl
    ? `<span class="work-media"><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(t('workAlt', title))}" loading="lazy" /></span>`
    : `<span class="public-file-placeholder" aria-hidden="true">${escapeHtml(t('defaultWorkTitle'))}</span>`;
  return `<article class="public-work">${media}<div class="public-work-copy"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(medium)} · ${escapeHtml(work.year || '')}</p>${description ? `<p class="work-description">${escapeHtml(description)}</p>` : ''}</div></article>`;
}

function renderCertificate(certificate) {
  const fileUrl = mediaUrl(certificate.fileUrl);
  const fileLink = fileUrl
    ? `<a class="certificate-link" href="${escapeHtml(fileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('viewCertificate'))}</a>`
    : '';
  const title = pickText(certificate.title, currentLang) || t('defaultWorkTitle');
  const issuer = pickText(certificate.issuer, currentLang) || t('unknownIssuer');
  return `<article class="certificate-item"><span class="certificate-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2Z"/><path d="M14 3.75v4h4M8.5 13h7M8.5 16.5h5"/></svg></span><div class="certificate-copy"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(issuer)} · ${escapeHtml(certificate.year || '')}</span></div>${fileLink}</article>`;
}

function renderSocials(socials) {
  if (!Array.isArray(socials)) return '';
  const allowed = socials.filter((item) => item && typeof item.url === 'string' && /^https:\/\//i.test(item.url));
  if (!allowed.length) return '';
  return `<div class="social-links" aria-label="${escapeHtml(t('socialLinksLabel'))}">${allowed.map((item) => `<a class="social-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(pickText(item.label, currentLang) || t('artistWebsite'))} ↗</a>`).join('')}</div>`;
}

function renderProfile(artist) {
  const lang = currentLang;
  const works = Array.isArray(artist.works) ? artist.works : [];
  const certificates = Array.isArray(artist.certificates) ? artist.certificates : [];
  const displayName = pickText(artist.displayName, lang) || t('defaultSpecialty');
  const specialty = pickText(artist.specialty, lang) || t('defaultSpecialty');
  const city = pickText(artist.city, lang) || t('unknownLocation');
  const bio = pickText(artist.bio, lang);
  const portraitUrl = mediaUrl(artist.imageUrl);
  const portrait = portraitUrl
    ? `<img src="${escapeHtml(portraitUrl)}" alt="${escapeHtml(t('portraitAlt'))}" fetchpriority="high" />`
    : `<div class="artist-portrait-placeholder" aria-hidden="true"><img src="../assets/brand/basamat-mark.png" alt="" /></div>`;
  document.title = `${displayName} | ${t('profileTitle')}`;
  const entrance = hasRendered ? '' : ' data-enter';
  const mediaEntrance = hasRendered ? '' : ' data-enter-media';
  mount.innerHTML = `
    <div class="profile-layout">
      <section class="artist-hero" aria-labelledby="artist-name">
        <figure class="artist-portrait"${mediaEntrance}>${portrait}</figure>
        <div class="artist-hero-copy"${entrance}>
          <div class="profile-brandline"><span class="active-mark">${escapeHtml(t('activeCard'))}</span></div>
          <h1 class="profile-name" id="artist-name">${escapeHtml(displayName)}</h1>
          ${bio ? `<p class="profile-bio">${escapeHtml(bio)}</p>` : ''}
          <p class="profile-specialty">${escapeHtml(specialty)}</p>
          <span class="profile-location"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/></svg><span>${escapeHtml(city)}</span></span>
          <div class="profile-card-number"><span>${escapeHtml(t('cardNumber'))}</span><strong dir="ltr">${escapeHtml(artist.cardNumber || '—')}</strong></div>
          ${renderSocials(artist.socials)}
          <div class="profile-actions"><button class="button button-primary" type="button" data-share-profile>${escapeHtml(t('share'))} <span aria-hidden="true">↗</span></button></div>
        </div>
      </section>
      <div class="profile-content-column">
        <section class="profile-section" aria-labelledby="works-heading"><div class="profile-section-heading"><div><span class="section-kicker">${escapeHtml(t('worksKicker'))}</span><h2 id="works-heading">${escapeHtml(t('worksTitle'))}</h2></div><span class="section-total">${escapeHtml(t('worksCount', works.length))}</span></div><div class="public-work-list">${works.length ? works.map(renderWork).join('') : `<p class="empty-message">${escapeHtml(t('emptyWorks'))}</p>`}</div></section>
        <div class="profile-lower-grid">
          <section class="profile-section" aria-labelledby="certificates-heading"><div class="profile-section-heading"><div><span class="section-kicker">${escapeHtml(t('certificatesKicker'))}</span><h2 id="certificates-heading">${escapeHtml(t('certificatesTitle'))}</h2></div><span class="section-total">${escapeHtml(t('certificatesCount', certificates.length))}</span></div><div class="certificate-list">${certificates.length ? certificates.map(renderCertificate).join('') : `<p class="empty-message">${escapeHtml(t('emptyCertificates'))}</p>`}</div></section>
          <aside class="profile-source-note" aria-label="${escapeHtml(t('privacyTitle'))}"><span class="privacy-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 19 6v5c0 4.8-3 8-7 10-4-2-7-5.2-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/></svg></span><div><strong>${escapeHtml(t('privacyTitle'))}</strong><p>${escapeHtml(t('privacyText'))}</p></div></aside>
        </div>
      </div>
    </div>`;
  mount.hidden = false;
  state.hidden = true;
  hasRendered = true;
}

function showError(message) {
  errorCache = message;
  state.hidden = true;
  mount.hidden = false;
  mount.innerHTML = `<section class="profile-error"><span class="section-kicker">${escapeHtml(t('errorKicker'))}</span><h1>${escapeHtml(t('errorHeading'))}</h1><p>${escapeHtml(message)}</p></section>`;
}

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
  state.hidden = false;
  state.textContent = t('loading');
  errorCache = null;
  try {
    const response = await fetch(`/api/public-profile?id=${encodeURIComponent(requestedId)}`, { headers: { Accept: 'application/json' } });
    const result = await response.json();
    if (!response.ok || !result?.ok || !result.artist) {
      throw new Error(response.status === 404 ? t('notFound') : (result?.error || t('notFound')));
    }
    artistCache = result.artist;
    renderProfile(artistCache);
  } catch (error) {
    showError(error instanceof Error ? error.message : t('errorFallback'));
  }
}

setLanguage(currentLang);
loadProfile();
