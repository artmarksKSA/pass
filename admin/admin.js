import { artistEditComparisons } from '../assets/js/artist-edit-comparison.js?v=20261209b';
import { pickText } from '../assets/js/i18n.js';
import { countMissingBilingualFields, translateMissingBilingualFields } from '../assets/js/translation.js?v=20261209am';
import { createArtistEditLink, mapPendingArtistEdits, readApplicationDrafts, readSheet, reviewArtistEdit, setArtistAccountActive, writeSheet, mapSheetData, driveThumb } from '../assets/js/sheets-admin.js?v=20261209ap';

const listMount = document.querySelector('#application-list');
const detailMount = document.querySelector('#application-detail');
const cardsMount = document.querySelector('#artist-cards');
const draftRecoveryCount = document.querySelector('#tab-draft-count');
const draftRecoveryMount = document.querySelector('#draft-recovery-list');
const draftRecoveryStatus = document.querySelector('#draft-recovery-status');
const artistEditsNotice = document.querySelector('#artist-edits-notice');
const artistEditsMount = document.querySelector('#artist-edits-list');
const artistEditCount = document.querySelector('#artist-edit-count');
const statusMount = document.querySelector('#dashboard-status');
const gate = document.querySelector('#admin-gate');
const gateForm = document.querySelector('#gate-form');
const gateError = document.querySelector('#gate-error');
const adminKeyInput = document.querySelector('#admin-key');
const rememberKeyInput = document.querySelector('#admin-remember');
const dashboardMain = document.querySelector('#dashboard-main');
const modeBadge = document.querySelector('#mode-badge');
const signOutButton = document.querySelector('#sign-out');
const KEY_SESSION = 'basamat.admin.key';
const KEY_PERSISTENT = 'basamat.admin.key.persistent';
const searchInput = document.querySelector('#application-search');
const filterInput = document.querySelector('#status-filter');
const state = { applications: [], artists: [], pendingEdits: [], drafts: [], draftsLoaded: false, draftsLoading: false, selectedId: null, selectedEditId: null, query: '', filter: 'all', activeTab: 'applications', contentLang: 'ar', mode: 'sheets' };
const statusLabels = { pending: 'جديد', in_review: 'قيد المراجعة', needs_info: 'بحاجة لاستكمال', approving: 'جارٍ اعتماد الملفات', approved: 'معتمد', rejected: 'معتذر عنه' };
const contentLabels = {
  ar: {
    request: 'طلب فنان', artist: 'فنان', work: 'عمل فني', certificate: 'شهادة', interview: 'مقابلة', release: 'إصدار', issuer: 'جهة الإصدار غير محددة',
    translating: 'جارٍ ترجمة المعلومات الناقصة…', translationReview: 'أُضيفت ترجمة آلية؛ راجعها قبل اعتماد الملف.',
    translationUnavailable: 'تعذرت بعض الترجمات؛ عُرض النص المتاح كما هو.'
  },
  en: {
    request: 'Artist request', artist: 'Artist', work: 'Artwork', certificate: 'Certificate', interview: 'Interview', release: 'Release', issuer: 'Issuer not specified',
    translating: 'Translating missing information…', translationReview: 'Automatic translations were added; review them before approving the profile.',
    translationUnavailable: 'Some translations are unavailable; the original text is shown as-is.'
  }
};
let toastTimer = 0;
let contentTranslationSequence = 0;
let draftRecoverySequence = 0;

function pick(value) {
  return pickText(value, state.contentLang);
}

function contentLabel(key) {
  return contentLabels[state.contentLang][key];
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function announce(message, isError = false) {
  statusMount.textContent = message;
  statusMount.classList.toggle('is-error', isError);
}

function publicUrl(id) {
  return `${location.origin}${window.__SITE_BASE__}profile/?id=${encodeURIComponent(id)}`;
}

function safeFileUrl(file) {
  if (!file || typeof file.url !== 'string') return '';
  const url = file.url;
  const trusted = url.startsWith('data:')
    || url.startsWith('/assets/icons/')
    || url.startsWith('/api/admin/media/')
    || /^https:\/\/drive\.google\.com\//.test(url);
  return trusted ? url : '';
}

/* Sheet files live in Drive; the thumbnail endpoint answers only for files the
   signed-in admin can see, so every image keeps a text fallback. */
function thumbnailMarkup(item, kind) {
  const fileUrl = safeFileUrl(item.file || item.image);
  const thumb = driveThumb(item.file || item.image, 640) || fileUrl;
  const isImage = (item.file || item.image)?.driveId ? true
    : (item.file?.type?.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(item.file?.name || ''));
  const label = kind === 'work' ? 'عمل' : 'شهادة';
  return fileUrl && isImage && thumb
    ? `<img class="review-thumb" src="${escapeHtml(thumb)}" alt="" loading="lazy" data-thumb-fallback="${label}" />`
    : `<span class="review-thumb" aria-hidden="true">${label}</span>`;
}

function hydrateThumbnails(container) {
  container.querySelectorAll('img[data-thumb-fallback]').forEach((image) => {
    image.addEventListener('error', () => {
      const fallback = document.createElement('span');
      fallback.className = 'review-thumb';
      fallback.setAttribute('aria-hidden', 'true');
      fallback.textContent = image.dataset.thumbFallback || 'ملف';
      image.replaceWith(fallback);
    }, { once: true });
  });
}

function syncPublicationStatuses(container = detailMount) {
  container.querySelectorAll('[data-publish-file]').forEach((input) => {
    const status = input.closest('.publish-toggle')?.querySelector('[data-publish-status]');
    if (!status) return;
    const savedPublic = input.dataset.savedPublic === 'true';
    const publicationMode = input.dataset.publicationMode || 'saved';
    if (publicationMode === 'approval') {
      status.textContent = `بعد اعتماد الطلب: ${input.checked ? 'نعم — تُنشر' : 'لا — تبقى خاصة'}`;
    } else if (publicationMode === 'edit') {
      status.textContent = `بعد اعتماد التعديل: ${input.checked ? 'نعم — تُنشر' : 'لا — تبقى خاصة'}`;
    } else if (input.checked === savedPublic) {
      status.textContent = `حالة النشر: ${savedPublic ? 'نعم — منشورة للعامة' : 'لا — خاصة'}`;
    } else {
      status.textContent = `بعد الحفظ: ${input.checked ? 'نعم — ستُنشر للعامة' : 'لا — ستبقى خاصة'}`;
    }
  });
}

function storedKey() {
  try {
    return sessionStorage.getItem(KEY_SESSION) || localStorage.getItem(KEY_PERSISTENT) || '';
  } catch {
    return '';
  }
}

function rememberKey(key, persistent) {
  try {
    if (persistent) localStorage.setItem(KEY_PERSISTENT, key);
    else sessionStorage.setItem(KEY_SESSION, key);
  } catch {
    /* Private mode: the key still works for this page view. */
  }
}

function forgetKey() {
  try {
    sessionStorage.removeItem(KEY_SESSION);
    localStorage.removeItem(KEY_PERSISTENT);
  } catch {
    /* Nothing to clear. */
  }
}

function gateMessage(error) {
  if (error === 'admin-key-missing') return 'لم يُضبط مفتاح الإدارة بعد. أضف ADMIN_KEY في Script Properties داخل مشروع Apps Script.';
  if (error === 'admin-key-invalid') return 'المفتاح غير صحيح. تأكد منه ثم أعد المحاولة.';
  if (error === 'sheets-not-configured') return 'رابط الشيت غير مضبوط في الموقع (assets/js/sheets-config.js).';
  if (error === 'sheets-timeout') return 'استغرق الاتصال وقتًا طويلًا. أعد المحاولة أو استأنف الاعتماد من تفاصيل الطلب؛ تقدّم الملفات محفوظ.';
  if (error === 'sheets-network') return 'تعذر الوصول إلى الشيت. تحقق من الاتصال ثم أعد المحاولة.';
  if (error === 'sheets-script-invalid') return 'سكربت الشيت لم يُحدَّث بعد. الصق آخر نسخة من Code.gs وأعد نشرها، ثم أعد المحاولة.';
  if (error === 'approval-protocol-not-deployed') return 'نسخة Apps Script المنشورة لا تدعم الاعتماد التدريجي بعد. الصق آخر نسخة من Code.gs وانشر إصدارًا جديدًا، ثم أعد المحاولة.';
  if (error === 'approval-progress-limit') return 'تجاوز الاعتماد عدد الدفعات المتوقع. حدّث اللوحة واستأنف الاعتماد من تفاصيل الطلب.';
  return 'تعذر الاتصال بالشيت. أعد المحاولة.';
}

function showGate(message = '') {
  if (gate) gate.hidden = false;
  if (dashboardMain) dashboardMain.hidden = true;
  if (signOutButton) signOutButton.hidden = true;
  if (modeBadge) {
    modeBadge.textContent = 'غير متصل';
    modeBadge.classList.remove('is-live');
  }
  if (gateError) gateError.textContent = message;
}

function hideGate() {
  if (gate) gate.hidden = true;
  if (dashboardMain) dashboardMain.hidden = false;
  if (signOutButton) signOutButton.hidden = state.mode === 'mock' || state.mode === 'static';
  if (modeBadge) {
    modeBadge.textContent = state.mode === 'mock' || state.mode === 'static' ? 'وضع المعاينة' : 'متصل بالشيت';
    modeBadge.classList.toggle('is-live', state.mode === 'sheets');
  }
}

function makeQr(mount, url, label) {
  if (!mount || typeof window.qrcode !== 'function') {
    if (mount) mount.textContent = 'تعذر تجهيز الرمز';
    return;
  }
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    mount.innerHTML = qr.createSvgTag(5, 1);
    const svg = mount.querySelector('svg');
    if (svg) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', label);
      svg.setAttribute('focusable', 'false');
    }
  } catch {
    mount.textContent = 'تعذر تجهيز الرمز';
  }
}

function statusPill(status) {
  return `<span class="status-pill ${escapeHtml(status)}">${escapeHtml(statusLabels[status] || 'غير محدد')}</span>`;
}

function updateSummary() {
  const pending = state.applications.filter((app) => app.status === 'pending').length;
  const review = state.applications.filter((app) => ['in_review', 'needs_info', 'approving'].includes(app.status)).length;
  const active = state.artists.filter((artist) => artist.active).length;
  document.querySelector('#count-pending').textContent = String(pending);
  document.querySelector('#count-review').textContent = String(review);
  document.querySelector('#count-artists').textContent = String(state.artists.length);
  document.querySelector('#count-active').textContent = String(active);
  document.querySelector('#tab-application-count').textContent = String(state.applications.length);
  document.querySelector('#tab-card-count').textContent = String(state.artists.length);
}

function renderArtistEditsNotice() {
  if (!artistEditsNotice || !artistEditsMount) return;
  const edits = Array.isArray(state.pendingEdits) ? state.pendingEdits : [];
  artistEditCount.textContent = String(edits.length);
  artistEditsNotice.hidden = edits.length === 0;
  artistEditsMount.innerHTML = edits.map((edit) => {
    const app = state.applications.find((entry) => entry.id === edit.requestId);
    const artistName = pick(app?.profile?.displayName || edit.profile?.displayName) || contentLabel('artist');
    const additions = [
      edit.works?.length ? `${edit.works.length} عمل جديد` : '',
      edit.certificates?.length ? `${edit.certificates.length} شهادة جديدة` : '',
      edit.interviews?.length ? `${edit.interviews.length} مقابلة جديدة` : '',
      edit.releases?.length ? `${edit.releases.length} إصدار جديد` : '',
      artistEditComparisons(edit.profile, state.contentLang).hasCorrections ? 'تصحيح بيانات محفوظة' : '',
      Number(edit.currentExhibitionCount ?? edit.baseExhibitionCount ?? app?.profile?.exhibitionCount ?? 0) !== Number(edit.profile?.exhibitionCount ?? 0) ? 'تحديث عدد المعارض' : ''
    ].filter(Boolean).join(' · ') || 'تحديث الملف';
    const reviewState = edit.correctionRecoveryRequired ? 'تعذر تأكيد الاعتماد — يلزم التحقق'
      : edit.status === 'approving' ? 'اعتماد غير مكتمل — أعد المحاولة' : 'بانتظار المراجعة';
    return `<article class="artist-edit-notice-item"><div><strong>${escapeHtml(artistName)}</strong><span dir="ltr">${escapeHtml(edit.requestId || '')}</span><small>${escapeHtml(reviewState)} · ${escapeHtml(additions)}${edit.submittedAt ? ` · ${escapeHtml(edit.submittedAt)}` : ''}</small></div><button class="button button-secondary" type="button" data-open-artist-edit="${escapeHtml(edit.changeId || edit.id)}">مراجعة التعديل</button></article>`;
  }).join('');
}

function filteredApplications() {
  const query = state.query.trim().toLocaleLowerCase('ar');
  return state.applications.filter((app) => {
    if (state.filter !== 'all' && app.status !== state.filter) return false;
    if (!query) return true;
    const searchable = [
      app.id,
      pickText(app.profile?.displayName, 'ar'), pickText(app.profile?.displayName, 'en'),
      pickText(app.profile?.city, 'ar'), pickText(app.profile?.city, 'en'),
      pickText(app.profile?.specialty, 'ar'), pickText(app.profile?.specialty, 'en'),
      app.contact?.email
    ].filter(Boolean).join(' ').toLocaleLowerCase('ar');
    return searchable.includes(query);
  });
}

function renderList() {
  const applications = filteredApplications();
  document.querySelector('#result-count').textContent = `${applications.length} طلب`;
  listMount.innerHTML = applications.map((app) => `
    <button class="application-list-item${app.id === state.selectedId ? ' is-selected' : ''}" type="button" data-select-application="${escapeHtml(app.id)}" aria-pressed="${app.id === state.selectedId}">
      <span class="application-list-top"><strong>${escapeHtml(pick(app.profile?.displayName) || contentLabel('request'))}</strong>${statusPill(app.status)}</span>
      <span class="application-list-meta"><span>${escapeHtml(pick(app.profile?.specialty) || '—')}</span><span>${escapeHtml(pick(app.profile?.city) || '—')}</span><span dir="ltr">${escapeHtml(app.id)}</span>${app.submittedAt ? `<span>${escapeHtml(app.submittedAt)}</span>` : ''}</span>
    </button>`).join('');
  if (state.selectedId && !applications.some((app) => app.id === state.selectedId)) {
    state.selectedId = null;
    renderDetail(null);
  } else if (state.selectedId) {
    renderDetail(state.applications.find((app) => app.id === state.selectedId));
  }
}

const socialNames = { instagram: 'إنستغرام', x: 'إكس', facebook: 'فيسبوك', linkedin: 'لينكدإن', youtube: 'يوتيوب', tiktok: 'تيك توك', behance: 'بيهانس', snapchat: 'سناب شات', website: 'الموقع', store: 'المتجر الإلكتروني', whatsapp: 'واتساب العام', email: 'البريد العام' };

function renderSocials(socials) {
  const list = (Array.isArray(socials) ? socials : []).filter((item) => item?.url);
  if (!list.length) return renderField('روابط الفنان العامة', '—');
  return `<div class="detail-value detail-socials"><span>روابط الفنان العامة</span><div class="detail-social-links">${list.map((item) => {
    const externalAttrs = String(item.url).startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${escapeHtml(item.url)}"${externalAttrs}>${escapeHtml(socialNames[item.platform] || item.platform)}</a>`;
  }).join('')}</div></div>`;
}

function renderField(label, value, direction = '') {
  return `<div class="detail-value"><span>${escapeHtml(label)}</span><strong${direction ? ` dir="${direction}"` : ''}>${escapeHtml(value || '—')}</strong></div>`;
}

function safeInterviewUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function renderReviewItem(item, kind, index, { publishable = true, defaultPublic = false, publicationMode = 'saved' } = {}) {
  const fileUrl = safeFileUrl(item.file || item.image);
  const interviewUrl = kind === 'interview' ? safeInterviewUrl(item.url) : '';
  const releaseUrl = kind === 'release' ? safeInterviewUrl(item.url) : '';
  const thumbnail = kind === 'interview'
    ? '<span class="review-thumb" aria-hidden="true">مقابلة</span>'
    : kind === 'release'
      ? '<span class="review-thumb" aria-hidden="true">إصدار</span>'
      : thumbnailMarkup(item, kind);
  const detail = kind === 'work'
    ? `${pick(item.medium) || contentLabel('work')} · ${item.year || ''}`
    : kind === 'certificate'
      ? `${pick(item.issuer) || contentLabel('issuer')} · ${item.year || ''}`
      : kind === 'release'
        ? [pick(item.type), pick(item.description)].filter(Boolean).join(' · ')
        : interviewUrl;
  const savedPublic = item.public === true;
  const checked = savedPublic || (defaultPublic && !savedPublic);
  const checkboxId = `publish-${kind}-${index}`;
  const targetUrl = interviewUrl || releaseUrl || fileUrl;
  const linkLabel = kind === 'interview' ? 'فتح المقابلة' : kind === 'release' ? 'فتح الإصدار' : 'فتح الملف';
  const link = targetUrl ? `<a class="review-file-link" href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer">${linkLabel}</a>` : '';
  const toggle = publishable
    ? `<label class="publish-toggle" for="${checkboxId}"><input id="${checkboxId}" type="checkbox" data-publish-file data-saved-public="${savedPublic}" data-default-public="${defaultPublic}" data-publication-mode="${publicationMode}" ${checked ? 'checked' : ''} /><span>إظهار في الملف العام</span><small class="publish-status" data-publish-status></small></label>`
    : '';
  const contentKey = kind === 'work' ? 'work' : kind === 'interview' ? 'interview' : kind === 'release' ? 'release' : 'certificate';
  return `<article class="review-item" data-review-item data-item-kind="${kind}" data-item-id="${escapeHtml(item.id)}">${thumbnail}<div class="review-copy"><strong>${escapeHtml(pick(item.title) || contentLabel(contentKey))}</strong><span>${escapeHtml(detail)}</span>${toggle}</div>${link}</article>`;
}

function renderEditComparison(label, currentValue, proposedValue) {
  return `<div class="artist-edit-compare"><span>${escapeHtml(label)}</span><div><small>المنشور حاليًا</small><strong>${escapeHtml(currentValue || '—')}</strong></div><div><small>المقترح</small><strong>${escapeHtml(proposedValue || '—')}</strong></div></div>`;
}

function renderArtistEditReview(edit, app) {
  const current = app?.profile || {};
  const proposed = edit.profile || {};
  const correctionReview = artistEditComparisons(proposed, state.contentLang);
  const correctionMarkup = correctionReview.comparisons.map((item) => renderEditComparison(item.label, item.before, item.after)).join('');
  const correctionTitle = state.contentLang === 'en' ? 'Changes to existing information' : 'تعديلات البيانات والعناصر المحفوظة';
  const correctionNotReady = state.contentLang === 'en' ? 'Approval of existing-item corrections is not available yet.' : 'اعتماد تصحيحات البيانات المحفوظة غير متاح بعد.';
  const recoveryNeeded = state.contentLang === 'en'
    ? 'Approval could not be confirmed. Do not retry or reject it; contact the administrator to verify the spreadsheet.'
    : 'تعذر تأكيد نتيجة الاعتماد. لا تُعد المحاولة ولا ترفض الطلب؛ تواصل مع المسؤول للتحقق من جدول البيانات.';
  const socialCorrection = Object.prototype.hasOwnProperty.call(proposed.profileChanges?.fields || {}, 'روابط التواصل');
  const correctionBlocked = correctionReview.hasCorrections && (!edit.correctionApprovalSupported || edit.correctionRecoveryRequired || (socialCorrection && !edit.socialCorrectionApprovalSupported));
  const editWorks = Array.isArray(edit.works) ? edit.works : [];
  const editCertificates = Array.isArray(edit.certificates) ? edit.certificates : [];
  const editInterviews = Array.isArray(edit.interviews) ? edit.interviews : [];
  const editReleases = Array.isArray(edit.releases) ? edit.releases : [];
  const workMarkup = editWorks.length
    ? editWorks.map((item, index) => renderReviewItem(item, 'work', `edit-${index}`, { publishable: false })).join('')
    : '<p class="empty-review">لا توجد أعمال جديدة ضمن هذا التعديل.</p>';
  const certificateMarkup = editCertificates.length
    ? editCertificates.map((item, index) => renderReviewItem(item, 'certificate', `edit-${index}`, { publishable: false })).join('')
    : '<p class="empty-review">لا توجد شهادات جديدة ضمن هذا التعديل.</p>';
  const interviewMarkup = editInterviews.length
    ? editInterviews.map((item, index) => renderReviewItem(item, 'interview', `edit-${index}`, { publishable: true, publicationMode: 'edit' })).join('')
    : '<p class="empty-review">لا توجد مقابلات جديدة ضمن هذا التعديل.</p>';
  const releaseMarkup = editReleases.length
    ? editReleases.map((item, index) => renderReviewItem(item, 'release', `edit-${index}`, { publishable: false })).join('')
    : '<p class="empty-review">لا توجد إصدارات جديدة ضمن هذا التعديل.</p>';
  const approvalInterrupted = edit.status === 'approving';
  const reviewActions = `<button class="button button-primary" type="button" ${correctionBlocked ? 'disabled' : ''} data-review-artist-edit="approve" data-change-id="${escapeHtml(edit.changeId || edit.id)}">${approvalInterrupted ? 'إعادة محاولة الاعتماد' : 'اعتماد التعديلات'}</button>${approvalInterrupted ? '' : `<button class="button button-danger" type="button" data-review-artist-edit="reject" data-change-id="${escapeHtml(edit.changeId || edit.id)}">رفض التعديل</button>`}`;
  return `<section class="artist-edit-review" aria-labelledby="artist-edit-review-title" data-current-edit="${escapeHtml(edit.changeId || edit.id)}">
    <header class="artist-edit-review-heading"><div><span class="eyebrow">${approvalInterrupted ? 'اعتماد غير مكتمل' : 'مقترح غير منشور'}</span><h3 id="artist-edit-review-title">مراجعة تعديل الفنان</h3><p>${edit.correctionRecoveryRequired ? escapeHtml(recoveryNeeded) : approvalInterrupted ? 'توقّف الاعتماد قبل اكتماله. أعد المحاولة؛ ستظل الإضافات خاصة حتى يكتمل الاعتماد.' : 'لن تتغير بيانات الملف العام أو تُنشر الإضافات قبل اعتمادك.'}</p></div><span class="edit-id" dir="ltr">${escapeHtml(edit.changeId || edit.id)}</span></header>
    <div class="artist-edit-profile-changes">
      ${renderEditComparison('عدد المعارض', String(edit.currentExhibitionCount ?? edit.baseExhibitionCount ?? current.exhibitionCount ?? 0), String(proposed.exhibitionCount ?? 0))}
    </div>
    ${correctionReview.hasCorrections ? `<div class="detail-section"><h4>${escapeHtml(correctionTitle)}</h4><div class="artist-edit-profile-changes">${correctionMarkup}</div>${correctionBlocked && !edit.correctionRecoveryRequired ? `<p class="edit-private-note">${escapeHtml(correctionNotReady)}</p>` : ''}</div>` : ''}
    <div class="detail-section"><h4>الأعمال الجديدة (${editWorks.length})</h4><div class="review-items">${workMarkup}</div></div>
    <div class="detail-section"><h4>الشهادات الجديدة (${editCertificates.length})</h4><div class="review-items">${certificateMarkup}</div><p class="edit-private-note">ستظهر بيانات الشهادات الوصفية بعد الاعتماد، أما الملفات المرفوعة فتبقى خاصة ولا تُنشر تلقائيًا.</p></div>
    <div class="detail-section"><h4>المقابلات الجديدة (${editInterviews.length})</h4><div class="review-items">${interviewMarkup}</div><p class="edit-private-note">تبقى المقابلات خاصة حتى الاعتماد؛ حدّد المقابلات التي تريد إظهارها في الملف العام.</p></div>
    <div class="detail-section"><h4>الإصدارات الجديدة (${editReleases.length})</h4><div class="review-items">${releaseMarkup}</div><p class="edit-private-note">ستظهر جميع الإصدارات الجديدة في الملف العام عند اعتماد التعديل.</p></div>
    <label class="card-number-field"><span>ملاحظة داخلية (اختياري)</span><textarea data-artist-edit-note rows="2" maxlength="600" placeholder="لا تظهر للفنان أو للجمهور">${escapeHtml(edit.reviewNote || '')}</textarea></label>
    <div class="review-actions">${reviewActions}</div>
  </section>`;
}

function renderArtistEditLinkPanel(requestId) {
  return `<section class="artist-edit-link-panel" aria-label="رابط تعديل الفنان"><div><span class="eyebrow">دخول الفنان</span><h3>رابط إرسال التعديلات</h3><p>أنشئ الرابط ثم انسخه وأرسله للفنان يدويًا. إنشاء رابط جديد يُبطل الرابط السابق.</p><button class="button button-secondary" type="button" data-create-artist-edit-link data-request-id="${escapeHtml(requestId)}">إنشاء رابط الفنان</button></div><div class="artist-edit-link-result" data-artist-edit-link-result hidden><label><span>الرابط الخاص — لا تنشره للعامة</span><input type="url" readonly dir="ltr" data-artist-edit-link-value /></label><button class="button button-secondary" type="button" data-copy-artist-edit-link>نسخ الرابط</button></div></section>`;
}

function renderIssuedCard(artist) {
  /* Printed cards carry the card number, so the QR opens the number. */
  const url = publicUrl(artist.cardNumber || artist.id);
  return `<section class="issued-card-panel" aria-labelledby="issued-title"><div class="issued-card-copy"><span class="eyebrow">تم إنشاء الملف</span><h3 id="issued-title">رابط البطاقة جاهز</h3><p>امسح الرمز أو افتح الرابط للاطلاع على الملف العام.</p><div class="issued-card-id"><span>رقم الفنان</span><strong dir="ltr">${escapeHtml(artist.id)}</strong><span>رقم البطاقة</span><strong dir="ltr">${escapeHtml(artist.cardNumber || '—')}</strong></div><div class="issued-card-links"><a class="button button-secondary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">فتح الملف</a><button class="button button-secondary" type="button" data-copy-url="${escapeHtml(url)}">نسخ الرابط</button><button class="button button-secondary" type="button" data-download-qr="${escapeHtml(artist.id)}">تنزيل QR</button></div></div><div class="qr-code" data-qr-for="${escapeHtml(artist.id)}"></div></section>`;
}

function renderDetail(app) {
  if (!app) {
    detailMount.innerHTML = '<div class="detail-empty"><h2>اختر طلبًا</h2><p>ستظهر تفاصيل الفنان وملفاته هنا.</p></div>';
    return;
  }
  const artist = app.artistId ? state.artists.find((entry) => entry.id === app.artistId) : null;
  /* A sheet request that was approved is an issued card too, even before a
     local profile exists: the public page resolves it by card number. */
  const issued = artist || (app.status === 'approved' && app.cardNumber
    ? { id: app.id, cardNumber: app.cardNumber, profile: app.profile }
    : null);
  const profileUrl = issued ? publicUrl(issued.cardNumber || issued.id) : '';
  const profileImageUrl = safeFileUrl(app.profile?.image);
  const profileImageSrc = driveThumb(app.profile?.image, 480) || profileImageUrl;
  const profileImageThumb = profileImageUrl
    ? `<div class="artist-image-review-row"><img class="artist-image-review" src="${escapeHtml(profileImageSrc)}" alt="" data-thumb-fallback="صورة" /><p>صورة الفنان أو شعاره — تظهر أول شيء عند مسح البطاقة.</p></div>`
    : '';
  const workItems = Array.isArray(app.works) ? app.works : [];
  const certificateItems = Array.isArray(app.certificates) ? app.certificates : [];
  const interviewItems = Array.isArray(app.interviews) ? app.interviews : [];
  const releaseItems = Array.isArray(app.releases) ? app.releases : [];
  const pendingEditsForApp = state.pendingEdits.filter((edit) => edit.requestId === app.id);
  const pendingEdit = pendingEditsForApp.find((edit) => edit.changeId === state.selectedEditId)
    || pendingEditsForApp[0];
  const publishedExhibitionCount = pendingEdit?.currentExhibitionCount
    ?? pendingEdit?.baseExhibitionCount
    ?? app.profile?.exhibitionCount
    ?? 0;
  const isApprovalInProgress = app.status === 'approving';
  const approvalProgress = app.approvalProgress || {};
  const processedFiles = Math.max(0, Number(approvalProgress.processedFiles) || 0);
  const totalFiles = Math.max(0, Number(approvalProgress.totalFiles) || 0);
  const failedFiles = Math.max(0, Number(approvalProgress.failedFiles) || 0);
  const progressPercent = totalFiles ? Math.min(100, Math.round((processedFiles / totalFiles) * 100)) : 0;
  const approvalProgressMarkup = isApprovalInProgress
    ? `<aside class="approval-progress" role="status"><strong>اعتماد البطاقة قيد التنفيذ</strong><p>${totalFiles ? `تمت معالجة صلاحيات ${processedFiles} من ${totalFiles} ملفًا عامًا.` : 'جارٍ تجهيز البطاقة وملفاتها.'}${failedFiles ? ` تعذّر تحديث صلاحيات ${failedFiles} ملف حتى الآن.` : ''}</p><progress max="100" value="${progressPercent}" aria-label="تقدم نشر الملفات"></progress><small>يمكنك استئناف الاعتماد لاحقًا؛ لن تُعاد معالجة الملفات المكتملة.</small></aside>`
    : '';
  const reviewActions = isApprovalInProgress
    ? '<button class="button button-primary" type="button" data-review-action="approve">استئناف اعتماد البطاقة</button>'
    : artist || app.status === 'approved'
      ? '<button class="button button-secondary" type="button" data-save-note>حفظ رقم البطاقة والملاحظة</button>'
      : '<button class="button button-secondary" type="button" data-review-action="in_review">بدء المراجعة</button><button class="button button-secondary" type="button" data-review-action="needs_info">طلب استكمال</button><button class="button button-primary" type="button" data-review-action="approve">اعتماد وإنشاء بطاقة</button><button class="button button-danger" type="button" data-review-action="rejected">اعتذار</button>';
  detailMount.innerHTML = `<article class="detail-content" data-current-application="${escapeHtml(app.id)}">
    <header class="detail-top"><div><span class="eyebrow">تفاصيل الطلب</span><h2>${escapeHtml(pick(app.profile?.displayName) || contentLabel('request'))}</h2><span class="detail-id" dir="ltr">${escapeHtml(app.id)}</span></div>${statusPill(app.status)}</header>
    ${approvalProgressMarkup}
    <section class="detail-section"><h3>معلومات الفنان</h3>${profileImageThumb}<div class="detail-grid">${app.submittedAt ? renderField('تاريخ الطلب', app.submittedAt) : ''}${renderField('الاسم الفني', pick(app.profile?.displayName))}${renderField('التخصص', pick(app.profile?.specialty))}${renderField('المدينة', pick(app.profile?.city))}${renderField('عدد المعارض', String(publishedExhibitionCount))}${renderField('البريد — خاص', app.contact?.email, 'ltr')}${renderField('الجوال — خاص', app.contact?.phone, 'ltr')}${renderSocials(app.profile?.socials)}</div>${pick(app.profile?.bio) ? `<p class="detail-copy">${escapeHtml(pick(app.profile?.bio))}</p>` : ''}</section>
    <section class="detail-section"><h3>الأعمال المرفوعة (${workItems.length})</h3><div class="review-items">${workItems.length ? workItems.map((item, index) => renderReviewItem(item, 'work', index, { publishable: app.status !== 'approved' && app.source !== 'sheet', publicationMode: 'approval' })).join('') : '<p class="empty-review">لا توجد أعمال مرفقة.</p>'}</div></section>
    <section class="detail-section"><h3>الشهادات والمستندات (${certificateItems.length})</h3><div class="review-items">${certificateItems.length ? certificateItems.map((item, index) => renderReviewItem(item, 'certificate', index, { publishable: app.status !== 'approved' && app.source !== 'sheet', publicationMode: 'approval' })).join('') : '<p class="empty-review">لم يرفق الفنان شهادات.</p>'}</div></section>
    <section class="detail-section" data-application-interviews><h3>المقابلات (${interviewItems.length})</h3><div class="review-items">${interviewItems.length ? interviewItems.map((item, index) => renderReviewItem(item, 'interview', index, { publishable: !isApprovalInProgress, defaultPublic: app.status !== 'approved' && !isApprovalInProgress, publicationMode: app.status === 'approved' ? 'saved' : 'approval' })).join('') : '<p class="empty-review">لا توجد مقابلات مرفقة.</p>'}</div>${app.status === 'approved' && interviewItems.length ? '<div class="interview-publication-actions"><button class="button button-secondary" type="button" data-save-interviews>حفظ حالة نشر المقابلات</button></div>' : ''}</section>
    <section class="detail-section"><h3>إصدارات الفنان (${releaseItems.length})</h3><div class="review-items">${releaseItems.length ? releaseItems.map((item, index) => renderReviewItem(item, 'release', index, { publishable: false })).join('') : '<p class="empty-review">لا توجد إصدارات مرفقة.</p>'}</div>${releaseItems.length ? `<p class="edit-private-note">${app.status === 'approved' ? 'الإصدارات ظاهرة في الملف العام.' : 'ستظهر جميع الإصدارات في الملف العام عند اعتماد الطلب.'}</p>` : ''}</section>
    ${issued ? renderIssuedCard(issued) : ''}
    ${pendingEdit ? renderArtistEditReview(pendingEdit, app) : ''}
    ${issued ? renderArtistEditLinkPanel(app.id) : ''}
    <section class="review-form"><h3>قرار المراجعة</h3><label class="card-number-field"><span>رقم البطاقة المطبوعة (اختياري)</span><input data-card-number maxlength="40" value="${escapeHtml(artist?.cardNumber || app.cardNumber || '')}" placeholder="يُنشأ تلقائيًا عند الاعتماد" ${artist || isApprovalInProgress ? 'disabled' : ''} /></label><label class="card-number-field"><span>تفاصيل الاستكمال المرسلة للفنان (مطلوبة عند طلب الاستكمال)</span><textarea data-completion-message rows="3" maxlength="600" placeholder="اكتب بوضوح ما يحتاج الفنان إلى إضافته أو تصحيحه" ${isApprovalInProgress ? 'disabled' : ''}>${escapeHtml(app.completionMessage || '')}</textarea><small class="review-field-hint">تُرسل هذه الرسالة إلى بريد الطلب عند الضغط على «طلب استكمال»؛ لا تضع فيها ملاحظات داخلية أو بيانات سرية.</small></label><label class="card-number-field"><span>ملاحظة داخلية</span><textarea data-review-note rows="2" maxlength="600" placeholder="لا تظهر للفنان أو للجمهور" ${isApprovalInProgress ? 'disabled' : ''}>${escapeHtml(app.reviewNote || '')}</textarea></label><div class="review-actions">${reviewActions}</div></section>
    ${issued ? `<div class="profile-link-box"><span>رابط المسح</span><a href="${escapeHtml(profileUrl)}" target="_blank" rel="noopener noreferrer" dir="ltr">${escapeHtml(profileUrl)}</a></div>` : ''}
  </article>`;
  hydrateThumbnails(detailMount);
  syncPublicationStatuses(detailMount);
  detailMount.querySelectorAll('[data-qr-for]').forEach((mount) => makeQr(mount, profileUrl, `رمز QR لملف ${pick(app.profile?.displayName) || ''}`));
}

function renderCards() {
  cardsMount.innerHTML = state.artists.map((artist) => {
    const active = artist.active !== false;
    const url = publicUrl(artist.cardNumber || artist.id);
    const requestId = artist.source === 'sheet' ? artist.id : (artist.applicationId || artist.id);
    return `<article class="artist-card"><div><span class="eyebrow">${active ? 'حساب نشط' : 'حساب معطل'}</span><h3>${escapeHtml(pick(artist.profile?.displayName) || contentLabel('artist'))}</h3><p>${escapeHtml(pick(artist.profile?.specialty) || '')} · ${escapeHtml(pick(artist.profile?.city) || '')}</p><p dir="ltr">${escapeHtml(artist.cardNumber || artist.id)}</p><span class="card-state${active ? '' : ' is-inactive'}">${active ? 'الملف ظاهر للعامة' : 'الملف مخفي ودخول الفنان متوقف'}</span><div class="artist-card-actions"><a class="button button-secondary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">فتح الملف</a><button class="button button-secondary" type="button" data-copy-url="${escapeHtml(url)}">نسخ الرابط</button><button class="button button-secondary" type="button" data-download-qr="${escapeHtml(artist.id)}">تنزيل QR</button>${active ? `<button class="button button-secondary" type="button" data-create-artist-edit-link data-request-id="${escapeHtml(requestId)}">إنشاء رابط تعديل</button>` : ''}<button class="button ${active ? 'button-danger' : 'button-primary'}" type="button" data-toggle-artist="${escapeHtml(artist.id)}" data-artist-source="${escapeHtml(artist.source || '')}" data-next-active="${active ? 'false' : 'true'}">${active ? 'تعطيل الحساب' : 'إعادة تفعيل الحساب'}</button></div><div class="artist-edit-link-result" data-artist-edit-link-result hidden><label><span>الرابط الخاص — أرسله يدويًا</span><input type="url" readonly dir="ltr" data-artist-edit-link-value /></label><button class="button button-secondary" type="button" data-copy-artist-edit-link>نسخ الرابط</button></div></div><div class="qr-code" data-qr-for="${escapeHtml(artist.id)}"></div></article>`;
  }).join('') || '<p class="empty-review">لا توجد بطاقات صادرة بعد.</p>';
  cardsMount.querySelectorAll('[data-qr-for]').forEach((mount) => {
    const artist = state.artists.find((entry) => entry.id === mount.dataset.qrFor);
    if (artist) makeQr(mount, publicUrl(artist.cardNumber || artist.id), `رمز QR لملف ${pick(artist.profile?.displayName) || ''}`);
  });
}

function captureDetailFormState() {
  const cardNumber = detailMount.querySelector('[data-card-number]')?.value ?? '';
  const note = detailMount.querySelector('[data-review-note]')?.value ?? '';
  const completionMessage = detailMount.querySelector('[data-completion-message]')?.value ?? '';
  const publish = new Map();
  detailMount.querySelectorAll('[data-publish-file]').forEach((input) => {
    const item = input.closest('[data-review-item]');
    if (item) publish.set(item.dataset.itemId, input.checked);
  });
  return { cardNumber, note, completionMessage, publish };
}

function restoreDetailFormState(saved) {
  if (!saved) return;
  const cardNumber = detailMount.querySelector('[data-card-number]');
  if (cardNumber) cardNumber.value = saved.cardNumber;
  const note = detailMount.querySelector('[data-review-note]');
  if (note) note.value = saved.note;
  const completionMessage = detailMount.querySelector('[data-completion-message]');
  if (completionMessage) completionMessage.value = saved.completionMessage;
  detailMount.querySelectorAll('[data-publish-file]').forEach((input) => {
    const item = input.closest('[data-review-item]');
    if (item && saved.publish.has(item.dataset.itemId)) input.checked = saved.publish.get(item.dataset.itemId);
  });
}

function setContentLanguage(lang) {
  if (state.contentLang === lang) return;
  const saved = state.selectedId ? captureDetailFormState() : null;
  state.contentLang = lang;
  const requestId = ++contentTranslationSequence;
  document.querySelectorAll('[data-content-lang]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.contentLang === lang));
  });
  renderArtistEditsNotice();
  renderList();
  restoreDetailFormState(saved);
  syncPublicationStatuses(detailMount);
  renderCards();
  void translateAdminContent(lang, requestId);
}

async function translateAdminContent(lang, requestId) {
  const content = { applications: state.applications, artists: state.artists, pendingEdits: state.pendingEdits };
  const options = { skipKeys: ['displayName'] };
  if (!countMissingBilingualFields(content, lang, options)) return;
  announce(contentLabel('translating'));
  const result = await translateMissingBilingualFields(content, lang, options);
  if (requestId !== contentTranslationSequence || state.contentLang !== lang) return;
  const saved = state.selectedId ? captureDetailFormState() : null;
  renderArtistEditsNotice();
  renderList();
  restoreDetailFormState(saved);
  syncPublicationStatuses(detailMount);
  renderCards();
  announce(result.failedCount ? contentLabel('translationUnavailable') : contentLabel('translationReview'));
}

async function localRegistry() {
  try {
    const response = await fetch('/api/admin/dashboard', { headers: { Accept: 'application/json' } });
    const result = await response.json();
    if (!response.ok || !result?.ok) return { artists: [] };
    return { artists: result.artists || [] };
  } catch {
    return { artists: [] };
  }
}

async function liveArtists(applications = []) {
  const { artists: localArtists } = await localRegistry();
  const knownIds = new Set(localArtists.flatMap((artist) => [artist.id, artist.cardNumber].filter(Boolean)));
  const sheetArtists = applications
    .filter((app) => app.source === 'sheet' && app.status === 'approved' && app.cardNumber)
    .filter((app) => !knownIds.has(app.id) && !knownIds.has(app.cardNumber))
    .map((app) => ({
      id: app.id,
      cardNumber: app.cardNumber,
      active: app.accountActive !== false,
      source: 'sheet',
      profile: app.profile
    }));
  return [...localArtists, ...sheetArtists];
}

function sheetBanner(payload) {
  const title = document.querySelector('#sheet-banner-title');
  const copy = document.querySelector('#sheet-banner-copy');
  if (!title || !copy) return;
  const time = payload?.generatedAt ? new Date(payload.generatedAt) : new Date();
  const clock = Number.isNaN(time.getTime()) ? '' : time.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
  title.textContent = state.mode === 'mock' || state.mode === 'static' ? 'معاينة محلية.' : 'متصل بالشيت.';
  copy.textContent = state.mode === 'mock' || state.mode === 'static'
    ? 'الطلبات والتعديلات هنا تجريبية وتُحفظ في الذاكرة أو هذا المتصفح فقط.'
    : `${state.applications.length} طلبًا في السجل${clock ? ` · آخر قراءة ${clock}` : ''}.`;
}

function safeDraftRecoveryUrl(draft) {
  const id = String(draft?.id || '').trim().toUpperCase();
  if (!/^DRAFT-[A-F0-9]{32}$/.test(id)) return '';
  try {
    const url = new URL(String(draft?.recoveryLink || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password
      || url.origin !== window.location.origin || !/\/apply\/?$/.test(url.pathname)) return '';
    const params = new URLSearchParams(url.hash.replace(/^#/, ''));
    const token = params.get('token') || '';
    if (params.get('draftId') !== id || !/^[A-F0-9]{64}$/i.test(token)) return '';
    return url.href;
  } catch {
    return '';
  }
}

function recoveryDateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('ar', { year: 'numeric', month: 'short', day: 'numeric' });
}

function setDraftRecoveryMessage(message, isError = false) {
  if (!draftRecoveryStatus) return;
  draftRecoveryStatus.textContent = message;
  draftRecoveryStatus.classList.toggle('is-error', isError);
}

function renderDraftRecoveryList() {
  if (!draftRecoveryMount) return;
  if (!state.drafts.length) {
    draftRecoveryMount.innerHTML = state.draftsLoaded
      ? '<p class="empty-review">لا توجد مسودات نشطة ذات روابط استعادة صالحة.</p>'
      : '';
    return;
  }
  draftRecoveryMount.innerHTML = state.drafts.map((draft) => {
    const link = safeDraftRecoveryUrl(draft);
    if (!link) return '';
    const status = draft.status || 'غير محدد';
    return `<article class="draft-recovery-card">
      <div class="draft-recovery-card-heading"><div><span>معرف المسودة</span><strong dir="ltr">${escapeHtml(draft.id)}</strong></div><span class="status-pill">${escapeHtml(status)}</span></div>
      <dl class="draft-recovery-dates"><div><dt>تاريخ الإنشاء</dt><dd>${escapeHtml(recoveryDateLabel(draft.createdAt))}</dd></div><div><dt>آخر تحديث</dt><dd>${escapeHtml(recoveryDateLabel(draft.updatedAt))}</dd></div><div><dt>تنتهي الصلاحية</dt><dd>${escapeHtml(recoveryDateLabel(draft.expiresAt))}</dd></div></dl>
      <label class="draft-recovery-link-field"><span>رابط الاستعادة السري — لا تشاركه</span><input type="url" data-draft-recovery-link readonly dir="ltr" autocomplete="off" value="${escapeHtml(link)}" /></label>
      <div class="draft-recovery-actions"><button class="button button-secondary" type="button" data-copy-draft-link>نسخ الرابط</button><a class="button button-secondary" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">فتح رابط الاستعادة ↗</a></div>
    </article>`;
  }).join('');
}

function adminDraftErrorMessage(error) {
  if (error === 'application-draft-service-unavailable') {
    return 'تعذّر الوصول إلى خدمة استعادة المسودات من الشيت. أعد المحاولة، وإذا استمر الخطأ فراجع مسؤول النظام.';
  }
  return gateMessage(error);
}

async function loadApplicationDrafts({ force = false } = {}) {
  if (state.draftsLoading || (state.draftsLoaded && !force)) return;
  const sequence = ++draftRecoverySequence;
  state.draftsLoading = true;
  state.draftsLoaded = false;
  state.drafts = [];
  if (draftRecoveryCount) draftRecoveryCount.textContent = '…';
  renderDraftRecoveryList();
  setDraftRecoveryMessage('جارٍ قراءة روابط الاستعادة السرية من تبويب المسودات…');

  if (!window.SHEETS_WEB_APP_URL) {
    state.draftsLoading = false;
    state.draftsLoaded = true;
    if (draftRecoveryCount) draftRecoveryCount.textContent = '0';
    setDraftRecoveryMessage('المعاينة المحلية لا تتصل بشيت Google، لذلك لا تعرض روابط استعادة حقيقية.');
    renderDraftRecoveryList();
    return;
  }

  const key = storedKey();
  if (!key) {
    state.draftsLoading = false;
    if (draftRecoveryCount) draftRecoveryCount.textContent = '—';
    showGate();
    return;
  }

  try {
    const payload = await readApplicationDrafts({ key });
    if (sequence !== draftRecoverySequence) return;
    if (!payload?.ok) {
      const error = payload?.error || 'sheets-error';
      if (error === 'admin-key-invalid' || error === 'admin-key-missing') {
        forgetKey();
        showGate(gateMessage(error));
        return;
      }
      throw new Error(error);
    }
    const now = Date.now();
    state.drafts = (Array.isArray(payload.drafts) ? payload.drafts : [])
      .map((draft) => ({
        id: String(draft?.id || '').trim().toUpperCase(),
        status: String(draft?.status || '').trim(),
        createdAt: draft?.createdAt || '',
        updatedAt: draft?.updatedAt || '',
        expiresAt: draft?.expiresAt || '',
        recoveryLink: String(draft?.recoveryLink || '').trim()
      }))
      .filter((draft) => {
        const expiry = Date.parse(draft.expiresAt);
        return Number.isFinite(expiry) && expiry > now && Boolean(safeDraftRecoveryUrl(draft));
      });
    state.draftsLoaded = true;
    if (draftRecoveryCount) draftRecoveryCount.textContent = String(state.drafts.length);
    setDraftRecoveryMessage(state.drafts.length
      ? `تم تحميل ${state.drafts.length} رابط استعادة نشطًا من الشيت. أرسله فقط للفنان المقصود.`
      : 'لا توجد مسودات نشطة ذات روابط استعادة صالحة.');
  } catch (error) {
    if (sequence !== draftRecoverySequence) return;
    state.drafts = [];
    const message = adminDraftErrorMessage(error instanceof Error ? error.message : '');
    setDraftRecoveryMessage(message, true);
  } finally {
    if (sequence === draftRecoverySequence) {
      state.draftsLoading = false;
      if (draftRecoveryCount) draftRecoveryCount.textContent = state.draftsLoaded ? String(state.drafts.length) : '—';
      renderDraftRecoveryList();
    }
  }
}

async function copyDraftRecoveryLink(button) {
  const input = button.closest('.draft-recovery-card')?.querySelector('[data-draft-recovery-link]');
  if (!input?.value) return;
  try {
    await navigator.clipboard.writeText(input.value);
    setDraftRecoveryMessage('نُسخ رابط الاستعادة. أرسله للفنان المقصود فقط.');
  } catch {
    input.focus();
    input.select();
    setDraftRecoveryMessage('حُدد الرابط للنسخ اليدوي. أرسله للفنان المقصود فقط.');
  }
}

async function loadDashboard({ keepSelection = true, preloaded = null } = {}) {
  const key = storedKey();
  const localMode = !window.SHEETS_WEB_APP_URL;
  if (!key && !localMode) {
    showGate();
    return;
  }
  announce(preloaded ? 'جارٍ تجهيز اللوحة…' : localMode ? 'جارٍ تجهيز بيانات المعاينة…' : 'جارٍ قراءة الطلبات من الشيت…');
  try {
    const payload = preloaded || await readSheet({ key });
    if (!payload?.ok) {
      const error = payload?.error || 'sheets-error';
      if (error === 'admin-key-invalid' || error === 'admin-key-missing') {
        forgetKey();
        showGate(gateMessage(error));
        announce('', false);
        return;
      }
      throw new Error(error);
    }
    if (payload.mode === 'mock' || payload.mode === 'static') {
      state.mode = payload.mode;
      state.applications = (Array.isArray(payload.applications) ? payload.applications : [])
        .map((app) => ({ ...app, source: app.source || payload.mode }));
      state.artists = (Array.isArray(payload.artists) ? payload.artists : [])
        .map((artist) => ({ ...artist, source: artist.source || payload.mode }));
      state.pendingEdits = Array.isArray(payload.pendingEdits) ? payload.pendingEdits : [];
    } else {
      state.mode = 'sheets';
      state.applications = mapSheetData(payload);
      state.artists = await liveArtists(state.applications);
      state.pendingEdits = mapPendingArtistEdits(payload);
    }
    if (!keepSelection) state.selectedId = null;
    if (state.selectedId && !state.applications.some((app) => app.id === state.selectedId)) state.selectedId = null;
    if (state.selectedEditId && !state.pendingEdits.some((edit) => (edit.changeId || edit.id) === state.selectedEditId)) state.selectedEditId = null;
    updateSummary();
    renderArtistEditsNotice();
    renderList();
    renderCards();
    sheetBanner(payload);
    hideGate();
    announce(state.mode === 'mock' || state.mode === 'static'
      ? 'تم تحديث بيانات المعاينة.'
      : `تم تحديث ${state.applications.length} طلبًا من الشيت.`);
    if (state.activeTab === 'drafts') await loadApplicationDrafts({ force: true });
  } catch (error) {
    showGate(gateMessage(error instanceof Error ? error.message : ''));
    announce(error instanceof Error ? error.message : 'تعذر الاتصال بالشيت.', true);
  }
}

async function unlock(event) {
  event.preventDefault();
  if (!gateForm) return;
  const key = adminKeyInput?.value.trim() || '';
  if (!key) {
    gateError.textContent = 'اكتب مفتاح الإدارة أولًا.';
    adminKeyInput?.focus();
    return;
  }
  const submit = gateForm.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  gateError.textContent = '';
  try {
    const payload = await readSheet({ key });
    if (!payload?.ok) {
      gateError.textContent = gateMessage(payload?.error || 'sheets-error');
      return;
    }
    rememberKey(key, rememberKeyInput?.checked === true);
    if (adminKeyInput) adminKeyInput.value = '';
    hideGate();
    await loadDashboard({ keepSelection: false, preloaded: payload });
  } catch (error) {
    gateError.textContent = gateMessage(error instanceof Error ? error.message : '');
  } finally {
    if (submit) submit.disabled = false;
  }
}

function signOut() {
  forgetKey();
  draftRecoverySequence += 1;
  state.applications = [];
  state.artists = [];
  state.drafts = [];
  state.draftsLoaded = false;
  state.draftsLoading = false;
  state.selectedId = null;
  if (draftRecoveryCount) draftRecoveryCount.textContent = '—';
  renderDraftRecoveryList();
  showGate();
  updateSummary();
  renderList();
  renderCards();
  announce('تم تسجيل الخروج. الطلبات وروابط الاستعادة السرية لا تظهر الآن.');
}

function setTab(tab) {
  if (!['applications', 'cards', 'drafts'].includes(tab)) return;
  state.activeTab = tab;
  for (const [key, viewId, tabId] of [
    ['applications', '#applications-view', '#tab-applications'],
    ['cards', '#cards-view', '#tab-cards'],
    ['drafts', '#drafts-view', '#tab-drafts']
  ]) {
    const active = tab === key;
    document.querySelector(viewId).hidden = !active;
    document.querySelector(tabId).classList.toggle('is-active', active);
    document.querySelector(tabId).setAttribute('aria-selected', String(active));
  }
  if (tab === 'drafts' && !state.draftsLoaded && !state.draftsLoading) void loadApplicationDrafts();
}

async function apiPatch(path, payload) {
  const response = await fetch(path, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) throw new Error(result?.error || 'تعذر حفظ التغيير.');
  return result;
}

function upsertArtist(artist) {
  if (!artist?.id) return;
  const index = state.artists.findIndex((entry) => entry.id === artist.id);
  const next = {
    ...(index >= 0 ? state.artists[index] : {}),
    ...artist,
    source: artist.source || state.artists[index]?.source || 'mock'
  };
  if (index >= 0) state.artists[index] = next;
  else state.artists.push(next);
}

function syncReviewedApplication(app, result, { action = '', note, completionMessage, publishInterviewIds = [] } = {}) {
  const source = app.source;
  if (result?.application && typeof result.application === 'object') {
    Object.assign(app, result.application);
  }
  app.source = source;
  if (action) app.status = action === 'approve' ? 'approved' : action;
  if (note !== undefined) app.reviewNote = note;
  if (completionMessage !== undefined) app.completionMessage = completionMessage;
  if (result?.cardNumber) app.cardNumber = result.cardNumber;
  if (result?.approvedAt) app.approvedAt = result.approvedAt;
  if (result?.expiresAt) app.expiresAt = result.expiresAt;

  if (action === 'approve') {
    app.approvalProgress = null;
    const selectedIds = new Set(Array.isArray(result?.publishInterviewIds) ? result.publishInterviewIds : publishInterviewIds);
    if (source === 'sheet') {
      app.works = (app.works || []).map((item) => ({ ...item, public: true }));
      app.interviews = (app.interviews || []).map((item) => ({ ...item, public: selectedIds.has(item.id) }));
      app.releases = (app.releases || []).map((item) => ({ ...item, public: true }));
    }
    app.artistId = result?.artist?.id || app.artistId || (source === 'sheet' ? app.id : null);
  }

  if (result?.artist) {
    upsertArtist({ ...result.artist, source: result.artist.source || source });
  } else if (action === 'approve' && source === 'sheet' && app.cardNumber) {
    upsertArtist({
      id: app.id,
      cardNumber: app.cardNumber,
      active: app.accountActive !== false,
      applicationId: app.id,
      profile: app.profile,
      source: 'sheet'
    });
  }

  updateSummary();
  renderArtistEditsNotice();
  renderList();
  renderCards();
}

function adminErrorMessage(error) {
  const message = error instanceof Error ? error.message : '';
  if (message === 'approval-protocol-not-deployed' || message === 'approval-progress-limit') return gateMessage(message);
  if (message === 'sheets-timeout') return 'استغرق الاتصال وقتًا طويلًا. إذا كان الإجراء اعتمادًا، حدّث اللوحة واستأنفه من تفاصيل الطلب؛ أما بقية التغييرات فتحقق منها قبل الإعادة.';
  if (message === 'sheets-network' || message === 'sheets-script-invalid') return gateMessage(message);
  return message || 'تعذر حفظ القرار.';
}

function updateApprovalProgressView(app, progress) {
  const wasApproving = app.status === 'approving';
  app.status = 'approving';
  app.approvalProgress = {
    processedFiles: Math.max(0, Number(progress.processedFiles) || 0),
    totalFiles: Math.max(0, Number(progress.totalFiles) || 0),
    failedFiles: Math.max(0, Number(progress.failedFiles) || 0)
  };
  if (!wasApproving && state.filter !== 'all' && state.filter !== 'approving') {
    state.filter = 'all';
    filterInput.value = 'all';
    renderList();
  }
  updateSummary();
  const listItem = listMount.querySelector(`[data-select-application="${CSS.escape(app.id)}"]`);
  const statusPills = [listItem?.querySelector('.status-pill'), detailMount.querySelector('.detail-top .status-pill')];
  statusPills.forEach((pill) => {
    if (!pill) return;
    pill.className = 'status-pill approving';
    pill.textContent = statusLabels.approving;
  });
  let banner = detailMount.querySelector('.approval-progress');
  if (!banner) {
    banner = document.createElement('aside');
    banner.className = 'approval-progress';
    banner.setAttribute('role', 'status');
    banner.innerHTML = '<strong></strong><p></p><progress max="100" value="0" aria-label="تقدم نشر الملفات"></progress><small></small>';
    detailMount.querySelector('.detail-top')?.insertAdjacentElement('afterend', banner);
  }
  const { processedFiles, totalFiles, failedFiles } = app.approvalProgress;
  const progressBar = banner.querySelector('progress');
  banner.querySelector('strong').textContent = 'اعتماد البطاقة قيد التنفيذ';
  banner.querySelector('p').textContent = `${totalFiles ? `تمت معالجة صلاحيات ${processedFiles} من ${totalFiles} ملفًا عامًا.` : 'جارٍ تجهيز البطاقة وملفاتها.'}${failedFiles ? ` تعذّر تحديث صلاحيات ${failedFiles} ملف حتى الآن.` : ''}`;
  progressBar.value = totalFiles ? Math.min(100, Math.round((processedFiles / totalFiles) * 100)) : 0;
  banner.querySelector('small').textContent = 'يمكنك استئناف الاعتماد لاحقًا؛ لن تُعاد معالجة الملفات المكتملة.';
  detailMount.querySelectorAll('.review-form button').forEach((button) => { button.disabled = true; });
}

async function reviewApplication(action) {
  const id = state.selectedId;
  const app = state.applications.find((entry) => entry.id === id);
  if (!app) return;
  const form = detailMount.querySelector('.review-form');
  const payload = {
    action,
    reviewNote: form.querySelector('[data-review-note]').value.trim(),
    completionMessage: form.querySelector('[data-completion-message]').value.trim()
  };
  if (action === 'needs_info' && !payload.completionMessage) {
    announce('اكتب بوضوح ما يحتاج الفنان إلى استكماله قبل إرسال الطلب.', true);
    form.querySelector('[data-completion-message]').focus();
    return;
  }
  if (action === 'approve') {
    payload.cardNumber = form.querySelector('[data-card-number]').value.trim();
    payload.publishWorkIds = [...detailMount.querySelectorAll('[data-item-kind="work"] [data-publish-file]:checked')].map((input) => input.closest('[data-review-item]').dataset.itemId);
    payload.publishCertificateIds = [...detailMount.querySelectorAll('[data-item-kind="certificate"] [data-publish-file]:checked')].map((input) => input.closest('[data-review-item]').dataset.itemId);
    const interviewItems = [...detailMount.querySelectorAll('[data-item-kind="interview"]')];
    payload.publishInterviewIds = interviewItems.filter((item) => item.querySelector('[data-publish-file]')?.checked)
      .map((item) => item.dataset.itemId);
    payload.publishInterviewSelection = interviewItems.map((item) => item.querySelector('[data-publish-file]')?.checked ? '1' : '0').join('');
  }
  const buttons = form.querySelectorAll('button');
  buttons.forEach((button) => { button.disabled = true; });
  try {
    let result;
    if (app.source === 'sheet') {
      result = await writeSheet({
        key: storedKey(),
        requestId: id,
        status: action,
        note: payload.reviewNote,
        completionMessage: payload.completionMessage,
        cardNumber: payload.cardNumber,
        publishInterviewIds: payload.publishInterviewIds || [],
        publishInterviewSelection: payload.publishInterviewSelection || '',
        onProgress: action === 'approve' ? (progress) => {
          if (progress.complete) return;
          updateApprovalProgressView(app, progress);
          const completed = Number(progress.processedFiles) || 0;
          const total = Number(progress.totalFiles) || 0;
          const failures = Number(progress.failedFiles) || 0;
          announce(`جارٍ اعتماد الملف: تمت معالجة صلاحيات ${completed} من ${total} ملفًا.${failures ? ` تعذّر تحديث ${failures} ملف حتى الآن.` : ''} يمكنك استئناف العملية لاحقًا إذا انقطع الاتصال.`);
        } : null
      });
      if (!result?.ok) throw new Error(result?.error || 'تعذر حفظ قرار المراجعة.');
    } else {
      result = await apiPatch(`/api/admin/applications/${encodeURIComponent(id)}`, payload);
    }
    syncReviewedApplication(app, result, {
      action,
      note: payload.reviewNote,
      completionMessage: payload.completionMessage,
      publishInterviewIds: payload.publishInterviewIds || []
    });
    const failures = Number(result?.failedFiles) || 0;
    if (action === 'approve' && failures) {
      announce(`اكتمل اعتماد الفنان، لكن تعذّر تحديث صلاحيات ${failures} ملف في Drive؛ راجعها يدويًا.`, true);
    } else if (action === 'needs_info' && app.source !== 'sheet') {
      announce('سُجل طلب الاستكمال في المعاينة فقط؛ لم يُرسل أي بريد للفنان.', true);
    } else if (action === 'needs_info' && result?.notificationSent === true && result?.notificationAlreadySent === true) {
      announce('حُفظ طلب الاستكمال؛ كانت الرسالة نفسها قد أُرسلت سابقًا ولم نكرر إرسالها.');
    } else if (action === 'needs_info' && result?.notificationSent === true) {
      announce('حُفظ طلب الاستكمال وقبلت خدمة البريد إرسال الرسالة إلى الفنان.');
    } else if (action === 'needs_info') {
      announce('حُفظ طلب الاستكمال، لكن تعذّر إرسال البريد. راجع بريد الطلب وصلاحيات MailApp ثم أعد المحاولة.', true);
    } else {
      announce(action === 'approve'
        ? 'تم الاعتماد؛ رقم البطاقة والرابط ورمز QR جاهزة.'
        : 'تم حفظ قرار المراجعة.');
    }
  } catch (error) {
    announce(adminErrorMessage(error), true);
    if (action === 'approve' && app.status === 'approving') {
      renderList();
      renderCards();
    } else {
      buttons.forEach((button) => { if (button.isConnected) button.disabled = false; });
    }
  }
}

async function saveReviewNote() {
  const id = state.selectedId;
  const app = state.applications.find((entry) => entry.id === id);
  if (!app) return;
  const note = detailMount.querySelector('[data-review-note]')?.value.trim() || '';
  const cardNumber = detailMount.querySelector('[data-card-number]')?.value.trim() || '';
  const button = detailMount.querySelector('[data-save-note]');
  if (button) button.disabled = true;
  try {
    let result;
    if (app.source === 'sheet') {
      result = await writeSheet({ key: storedKey(), requestId: id, note, cardNumber, saveNote: true });
      if (!result?.ok) throw new Error(result?.error || 'تعذر حفظ الملاحظة.');
    } else {
      result = await apiPatch(`/api/admin/applications/${encodeURIComponent(id)}`, { action: 'save_note', reviewNote: note });
    }
    syncReviewedApplication(app, result, { note });
    announce('تم حفظ الملاحظة الداخلية.');
  } catch (error) {
    announce(adminErrorMessage(error), true);
    if (button?.isConnected) button.disabled = false;
  }
}

async function saveInterviewPublication() {
  const id = state.selectedId;
  const app = state.applications.find((entry) => entry.id === id);
  const section = detailMount.querySelector('[data-application-interviews]');
  if (!app || app.status !== 'approved' || !section) return;
  const items = [...section.querySelectorAll('[data-review-item]')];
  const publishInterviewIds = items.filter((item) => item.querySelector('[data-publish-file]')?.checked)
    .map((item) => item.dataset.itemId);
  const publishInterviewSelection = items.map((item) => item.querySelector('[data-publish-file]')?.checked ? '1' : '0').join('');
  const button = section.querySelector('[data-save-interviews]');
  if (button) button.disabled = true;
  try {
    let result;
    if (app.source === 'sheet') {
      result = await writeSheet({
        key: storedKey(), requestId: id, publishInterviewIds, publishInterviewSelection,
        saveInterviewPublication: true
      });
      if (!result?.ok) throw new Error(result?.error || 'تعذر حفظ حالة نشر المقابلات.');
    } else {
      result = await apiPatch(`/api/admin/applications/${encodeURIComponent(id)}`, {
        action: 'publish_interviews', publishInterviewIds
      });
    }
    const selected = new Set(Array.isArray(result?.publishInterviewIds) ? result.publishInterviewIds : publishInterviewIds);
    app.interviews = (app.interviews || []).map((item) => ({ ...item, public: selected.has(item.id) }));
    syncReviewedApplication(app, result);
    announce('تم حفظ حالة نشر المقابلات.');
  } catch (error) {
    announce(adminErrorMessage(error), true);
    if (button?.isConnected) button.disabled = false;
  }
}

async function toggleArtist(button) {
  const id = button.dataset.toggleArtist;
  const active = button.dataset.nextActive === 'true';
  const confirmation = active
    ? 'إعادة تفعيل الحساب؟ سيظهر الملف للعامة وتُعاد مشاركة صور الأعمال المنشورة.'
    : 'تعطيل الحساب؟ سيُخفى الملف عن العامة ويُمنع الفنان من الدخول، وتُوقف مشاركة صور الأعمال. ستبقى البيانات محفوظة ويمكن إعادة التفعيل.';
  if (!window.confirm(confirmation)) return;
  button.disabled = true;
  try {
    const result = button.dataset.artistSource === 'sheet'
      ? await setArtistAccountActive({ key: storedKey(), requestId: id, active })
      : await apiPatch(`/api/admin/artists/${encodeURIComponent(id)}`, { active });
    await loadDashboard();
    if (Number(result?.mediaFailures) > 0) {
      announce(`تغيرت حالة الحساب، لكن تعذر تحديث صلاحيات ${result.mediaFailures} ملف في Drive؛ راجعها يدويًا.`, true);
    } else {
      announce(active
        ? 'أُعيد تفعيل الحساب وإظهار ملف الفنان للعامة.'
        : 'عُطّل الحساب وأُخفي ملف الفنان ومُنِع دخوله؛ البيانات محفوظة.');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'sheets-script-invalid' || message === 'artist-account-control-not-deployed') {
      announce('تعطيل الحساب غير متاح في نسخة Apps Script المنشورة بعد. انسخ آخر Code.gs وانشر إصدارًا جديدًا ثم أعد المحاولة.', true);
    } else if (['sheets-network', 'sheets-timeout', 'admin-key-invalid', 'admin-key-missing'].includes(message)) {
      announce(gateMessage(message), true);
    } else if (message === 'artist-account-disabled') {
      announce('الحساب معطّل بالفعل. حدّث اللوحة ثم أعد المحاولة.', true);
    } else {
      announce(message || 'تعذر تحديث حالة الحساب.', true);
    }
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

async function copyUrl(url) {
  try {
    await navigator.clipboard.writeText(url);
    announce('تم نسخ رابط الملف.');
  } catch {
    announce('تعذر النسخ تلقائيًا؛ افتح الرابط وانسخه يدويًا.', true);
  }
}

async function createArtistEditLinkFromButton(button) {
  const requestId = button.dataset.requestId;
  if (!requestId) return;
  button.disabled = true;
  try {
    const result = await createArtistEditLink({ key: storedKey(), requestId });
    if (!result?.ok || !result.token) throw new Error(result?.error || 'تعذر إنشاء رابط الفنان.');
    const link = new URL('../apply/', window.location.href);
    link.searchParams.set('edit', result.requestId || requestId);
    link.searchParams.set('token', result.token);
    const panel = button.closest('.artist-edit-link-panel') || button.closest('.artist-card');
    const resultMount = panel?.querySelector('[data-artist-edit-link-result]');
    const input = resultMount?.querySelector('[data-artist-edit-link-value]');
    if (!resultMount || !input) throw new Error('تعذر عرض الرابط؛ أعد المحاولة.');
    input.value = link.toString();
    resultMount.hidden = false;
    announce('تم إنشاء رابط الدخول. انسخه وأرسله للفنان يدويًا؛ لم يُرسل تلقائيًا.');
  } catch (error) {
    announce(error instanceof Error ? error.message : 'تعذر إنشاء رابط الفنان.', true);
  } finally {
    button.disabled = false;
  }
}

async function copyArtistEditLink(button) {
  const input = button.closest('.artist-edit-link-result')?.querySelector('[data-artist-edit-link-value]');
  if (!input?.value) return;
  try {
    await navigator.clipboard.writeText(input.value);
    announce('تم نسخ رابط الفنان. أرسله يدويًا إلى الفنان المقصود.');
  } catch {
    input.focus();
    input.select();
    announce('حدّد الرابط الظاهر وانسخه يدويًا.');
  }
}

async function reviewPendingArtistEdit(button) {
  const changeId = button.dataset.changeId;
  const decision = button.dataset.reviewArtistEdit;
  const section = button.closest('[data-current-edit]');
  if (!changeId || !['approve', 'reject'].includes(decision) || !section) return;
  if (decision === 'reject' && !window.confirm('هل تريد رفض هذا التعديل؟ ستبقى بيانات الملف العام كما هي.')) return;
  const buttons = section.querySelectorAll('button');
  const initialDisabled = [...buttons].map((item) => item.disabled);
  const edit = state.pendingEdits.find((item) => (item.changeId || item.id) === changeId);
  const reviewsCorrections = artistEditComparisons(edit?.profile, state.contentLang).hasCorrections;
  buttons.forEach((item) => { item.disabled = true; });
  try {
    const result = await reviewArtistEdit({
      key: storedKey(),
      changeId,
      decision,
      correctionReviewVersion: reviewsCorrections ? (Object.prototype.hasOwnProperty.call(edit?.profile?.profileChanges?.fields || {}, 'روابط التواصل') ? 2 : 1) : undefined,
      note: section.querySelector('[data-artist-edit-note]')?.value.trim() || '',
      publishInterviewIds: [...section.querySelectorAll('[data-item-kind="interview"] [data-publish-file]:checked')]
        .map((input) => input.closest('[data-review-item]').dataset.itemId)
    });
    if (!result?.ok) throw new Error(result?.error || 'تعذر حفظ قرار التعديل.');
    await loadDashboard();
    announce(decision === 'approve'
      ? 'اعتُمد التعديل ونُشرت بياناته. بقيت ملفات الشهادات خاصة.'
      : 'رُفض التعديل؛ لم تتغير البيانات المنشورة.');
  } catch (error) {
    if (reviewsCorrections && decision === 'approve') {
      // A lost network response can hide a committed or in-flight operation.
      // Keep controls disabled until the administrator reloads the dashboard.
      announce('تعذر تأكيد نتيجة الاعتماد. حدّث اللوحة للتحقق، ولا تُعد المحاولة قبل ظهور الحالة.', true);
    } else {
      announce(error instanceof Error ? error.message : 'تعذر حفظ قرار التعديل.', true);
      buttons.forEach((item, index) => { item.disabled = initialDisabled[index]; });
    }
  }
}

function openArtistEdit(changeId) {
  const edit = state.pendingEdits.find((item) => (item.changeId || item.id) === changeId);
  if (!edit) return;
  state.selectedId = edit.requestId;
  state.selectedEditId = changeId;
  state.filter = 'all';
  filterInput.value = 'all';
  setTab('applications');
  renderList();
  detailMount.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function downloadQr(id) {
  const mount = document.querySelector(`[data-qr-for="${CSS.escape(id)}"]`);
  const svg = mount?.querySelector('svg');
  if (!svg) {
    announce('أنشئ رمز QR أولًا بفتح بطاقة الفنان.', true);
    return;
  }
  const source = new XMLSerializer().serializeToString(svg);
  const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const link = document.createElement('a');
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = `${id}-QR.svg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  announce('تم تنزيل رمز QR بصيغة SVG.');
}

document.querySelectorAll('[data-footer-year]').forEach((node) => { node.textContent = String(new Date().getFullYear()); });
document.querySelector('#tab-applications').addEventListener('click', () => setTab('applications'));
document.querySelector('#tab-cards').addEventListener('click', () => setTab('cards'));
document.querySelector('#tab-drafts').addEventListener('click', () => setTab('drafts'));
document.querySelector('#refresh-drafts-button').addEventListener('click', () => { void loadApplicationDrafts({ force: true }); });
document.querySelectorAll('[data-content-lang]').forEach((button) => {
  button.addEventListener('click', () => setContentLanguage(button.dataset.contentLang));
});
document.querySelector('#refresh-button').addEventListener('click', () => loadDashboard());
gateForm?.addEventListener('submit', unlock);
signOutButton?.addEventListener('click', signOut);
searchInput.addEventListener('input', () => { state.query = searchInput.value; renderList(); });
filterInput.addEventListener('change', () => { state.filter = filterInput.value; renderList(); });

document.addEventListener('change', (event) => {
  if (event.target.closest?.('[data-publish-file]')) syncPublicationStatuses(detailMount);
});

document.addEventListener('click', (event) => {
  const copyDraftLink = event.target.closest('[data-copy-draft-link]');
  if (copyDraftLink) {
    void copyDraftRecoveryLink(copyDraftLink);
    return;
  }
  const openEdit = event.target.closest('[data-open-artist-edit]');
  if (openEdit) {
    openArtistEdit(openEdit.dataset.openArtistEdit);
    return;
  }
  const createEditLink = event.target.closest('[data-create-artist-edit-link]');
  if (createEditLink) {
    createArtistEditLinkFromButton(createEditLink);
    return;
  }
  const copyEditLink = event.target.closest('[data-copy-artist-edit-link]');
  if (copyEditLink) {
    copyArtistEditLink(copyEditLink);
    return;
  }
  const reviewEdit = event.target.closest('[data-review-artist-edit]');
  if (reviewEdit) {
    reviewPendingArtistEdit(reviewEdit);
    return;
  }
  const select = event.target.closest('[data-select-application]');
  if (select) {
    state.selectedId = select.dataset.selectApplication;
    renderList();
    return;
  }
  const action = event.target.closest('[data-review-action]');
  if (action) {
    reviewApplication(action.dataset.reviewAction);
    return;
  }
  const saveNote = event.target.closest('[data-save-note]');
  if (saveNote) {
    saveReviewNote();
    return;
  }
  const saveInterviews = event.target.closest('[data-save-interviews]');
  if (saveInterviews) {
    saveInterviewPublication();
    return;
  }
  const toggle = event.target.closest('[data-toggle-artist]');
  if (toggle) {
    toggleArtist(toggle);
    return;
  }
  const copy = event.target.closest('[data-copy-url]');
  if (copy) {
    copyUrl(copy.dataset.copyUrl);
    return;
  }
  const download = event.target.closest('[data-download-qr]');
  if (download) downloadQr(download.dataset.downloadQr);
});

if (storedKey() || !window.SHEETS_WEB_APP_URL) loadDashboard({ keepSelection: false });
else showGate();
