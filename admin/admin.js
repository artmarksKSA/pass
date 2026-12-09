import { pickText } from '../assets/js/i18n.js';

const listMount = document.querySelector('#application-list');
const detailMount = document.querySelector('#application-detail');
const cardsMount = document.querySelector('#artist-cards');
const statusMount = document.querySelector('#dashboard-status');
const searchInput = document.querySelector('#application-search');
const filterInput = document.querySelector('#status-filter');
const state = { applications: [], artists: [], selectedId: null, query: '', filter: 'all', activeTab: 'applications', contentLang: 'ar' };
const statusLabels = { pending: 'جديد', in_review: 'قيد المراجعة', needs_info: 'بحاجة لاستكمال', approved: 'معتمد', rejected: 'معتذر عنه' };
const contentLabels = {
  ar: { request: 'طلب فنان', artist: 'فنان', work: 'عمل فني', certificate: 'شهادة', issuer: 'جهة الإصدار غير محددة' },
  en: { request: 'Artist request', artist: 'Artist', work: 'Artwork', certificate: 'Certificate', issuer: 'Issuer not specified' }
};
let toastTimer = 0;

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
  return file.url.startsWith('data:') || file.url.includes('/assets/demo/') || file.url.startsWith('/api/admin/media/') ? file.url : '';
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
  const review = state.applications.filter((app) => ['in_review', 'needs_info'].includes(app.status)).length;
  const active = state.artists.filter((artist) => artist.active).length;
  document.querySelector('#count-pending').textContent = String(pending);
  document.querySelector('#count-review').textContent = String(review);
  document.querySelector('#count-artists').textContent = String(state.artists.length);
  document.querySelector('#count-active').textContent = String(active);
  document.querySelector('#tab-application-count').textContent = String(state.applications.length);
  document.querySelector('#tab-card-count').textContent = String(state.artists.length);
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
      <span class="application-list-meta"><span>${escapeHtml(pick(app.profile?.specialty) || '—')}</span><span>${escapeHtml(pick(app.profile?.city) || '—')}</span><span dir="ltr">${escapeHtml(app.id)}</span></span>
    </button>`).join('');
  if (state.selectedId && !applications.some((app) => app.id === state.selectedId)) {
    state.selectedId = null;
    renderDetail(null);
  } else if (state.selectedId) {
    renderDetail(state.applications.find((app) => app.id === state.selectedId));
  }
}

const socialNames = { instagram: 'إنستغرام', x: 'إكس', facebook: 'فيسبوك', linkedin: 'لينكدإن', youtube: 'يوتيوب', tiktok: 'تيك توك', behance: 'بيهانس', snapchat: 'سناب شات', website: 'الموقع' };

function renderSocials(socials) {
  const list = (Array.isArray(socials) ? socials : []).filter((item) => item?.url);
  if (!list.length) return renderField('روابط الفنان', '—');
  return `<div class="detail-value detail-socials"><span>روابط الفنان</span><div class="detail-social-links">${list.map((item) => `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(socialNames[item.platform] || item.platform)}</a>`).join('')}</div></div>`;
}

function renderField(label, value, direction = '') {
  return `<div class="detail-value"><span>${escapeHtml(label)}</span><strong${direction ? ` dir="${direction}"` : ''}>${escapeHtml(value || '—')}</strong></div>`;
}

function renderReviewItem(item, kind, index) {
  const fileUrl = safeFileUrl(item.file);
  const isImage = item.file?.type?.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(item.file?.name || '');
  const thumbnail = fileUrl && isImage
    ? `<img class="review-thumb" src="${escapeHtml(fileUrl)}" alt="" loading="lazy" />`
    : `<span class="review-thumb" aria-hidden="true">${kind === 'work' ? 'عمل' : 'PDF'}</span>`;
  const detail = kind === 'work'
    ? `${pick(item.medium) || contentLabel('work')} · ${item.year || ''}`
    : `${pick(item.issuer) || contentLabel('issuer')} · ${item.year || ''}`;
  const checked = item.public === true;
  const checkboxId = `publish-${kind}-${index}`;
  const link = fileUrl ? `<a class="review-file-link" href="${escapeHtml(fileUrl)}" target="_blank" rel="noopener noreferrer">فتح الملف</a>` : '';
  return `<article class="review-item" data-review-item data-item-kind="${kind}" data-item-id="${escapeHtml(item.id)}">${thumbnail}<div class="review-copy"><strong>${escapeHtml(pick(item.title) || contentLabel(kind === 'work' ? 'work' : 'certificate'))}</strong><span>${escapeHtml(detail)}</span><label class="publish-toggle" for="${checkboxId}"><input id="${checkboxId}" type="checkbox" data-publish-file ${checked ? 'checked' : ''} /><span>إظهار في الملف العام</span></label></div>${link}</article>`;
}

function renderIssuedCard(artist) {
  const url = publicUrl(artist.id);
  return `<section class="issued-card-panel" aria-labelledby="issued-title"><div class="issued-card-copy"><span class="eyebrow">تم إنشاء الملف</span><h3 id="issued-title">رابط البطاقة جاهز</h3><p>امسح الرمز أو افتح الرابط للاطلاع على الملف العام.</p><div class="issued-card-id"><span>رقم الفنان</span><strong dir="ltr">${escapeHtml(artist.id)}</strong><span>رقم البطاقة</span><strong dir="ltr">${escapeHtml(artist.cardNumber || '—')}</strong></div><div class="issued-card-links"><a class="button button-secondary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">فتح الملف</a><button class="button button-secondary" type="button" data-copy-url="${escapeHtml(url)}">نسخ الرابط</button><button class="button button-secondary" type="button" data-download-qr="${escapeHtml(artist.id)}">تنزيل QR</button></div></div><div class="qr-code" data-qr-for="${escapeHtml(artist.id)}"></div></section>`;
}

function renderDetail(app) {
  if (!app) {
    detailMount.innerHTML = '<div class="detail-empty"><h2>اختر طلبًا</h2><p>ستظهر تفاصيل الفنان وملفاته هنا.</p></div>';
    return;
  }
  const artist = app.artistId ? state.artists.find((entry) => entry.id === app.artistId) : null;
  const profileUrl = artist ? publicUrl(artist.id) : '';
  const profileImageUrl = safeFileUrl(app.profile?.image);
  const profileImageThumb = profileImageUrl
    ? `<div class="artist-image-review-row"><img class="artist-image-review" src="${escapeHtml(profileImageUrl)}" alt="" /><p>صورة الفنان أو شعاره — تظهر أول شيء عند مسح البطاقة.</p></div>`
    : '';
  const workItems = Array.isArray(app.works) ? app.works : [];
  const certificateItems = Array.isArray(app.certificates) ? app.certificates : [];
  detailMount.innerHTML = `<article class="detail-content" data-current-application="${escapeHtml(app.id)}">
    <header class="detail-top"><div><span class="eyebrow">تفاصيل الطلب</span><h2>${escapeHtml(pick(app.profile?.displayName) || contentLabel('request'))}</h2><span class="detail-id" dir="ltr">${escapeHtml(app.id)}</span></div>${statusPill(app.status)}</header>
    <section class="detail-section"><h3>معلومات الفنان</h3>${profileImageThumb}<div class="detail-grid">${renderField('الاسم الفني', pick(app.profile?.displayName))}${renderField('التخصص', pick(app.profile?.specialty))}${renderField('المدينة', pick(app.profile?.city))}${renderField('البريد — خاص', app.contact?.email, 'ltr')}${renderField('الجوال — خاص', app.contact?.phone, 'ltr')}${renderSocials(app.profile?.socials)}</div>${pick(app.profile?.bio) ? `<p class="detail-copy">${escapeHtml(pick(app.profile?.bio))}</p>` : ''}</section>
    <section class="detail-section"><h3>الأعمال المرفوعة (${workItems.length})</h3><div class="review-items">${workItems.length ? workItems.map((item, index) => renderReviewItem(item, 'work', index)).join('') : '<p class="empty-review">لا توجد أعمال مرفقة.</p>'}</div></section>
    <section class="detail-section"><h3>الشهادات والمستندات (${certificateItems.length})</h3><div class="review-items">${certificateItems.length ? certificateItems.map((item, index) => renderReviewItem(item, 'certificate', index)).join('') : '<p class="empty-review">لم يرفق الفنان شهادات.</p>'}</div></section>
    ${artist ? renderIssuedCard(artist) : ''}
    <section class="review-form"><h3>قرار المراجعة</h3><label class="card-number-field"><span>رقم البطاقة المطبوعة (اختياري)</span><input data-card-number maxlength="40" value="${escapeHtml(artist?.cardNumber || app.cardNumber || '')}" placeholder="يُنشأ تلقائيًا عند الاعتماد" ${artist ? 'disabled' : ''} /></label><label class="card-number-field"><span>ملاحظة داخلية</span><textarea data-review-note rows="2" maxlength="600" placeholder="لا تظهر للفنان أو للجمهور">${escapeHtml(app.reviewNote || '')}</textarea></label><div class="review-actions">${artist ? `<button class="button button-secondary" type="button" data-save-note>حفظ الملاحظة</button>` : `<button class="button button-secondary" type="button" data-review-action="in_review">بدء المراجعة</button><button class="button button-secondary" type="button" data-review-action="needs_info">طلب استكمال</button><button class="button button-primary" type="button" data-review-action="approve">اعتماد وإنشاء بطاقة</button><button class="button button-danger" type="button" data-review-action="rejected">اعتذار</button>`}</div></section>
    ${artist ? `<div class="profile-link-box"><span>رابط المسح</span><a href="${escapeHtml(profileUrl)}" target="_blank" rel="noopener noreferrer" dir="ltr">${escapeHtml(profileUrl)}</a></div>` : ''}
  </article>`;
  detailMount.querySelectorAll('[data-qr-for]').forEach((mount) => makeQr(mount, profileUrl, `رمز QR لملف ${pick(app.profile?.displayName) || ''}`));
}

function renderCards() {
  cardsMount.innerHTML = state.artists.map((artist) => {
    const url = publicUrl(artist.id);
    return `<article class="artist-card"><div><span class="eyebrow">${artist.active ? 'بطاقة فعّالة' : 'بطاقة موقوفة'}</span><h3>${escapeHtml(pick(artist.profile?.displayName) || contentLabel('artist'))}</h3><p>${escapeHtml(pick(artist.profile?.specialty) || '')} · ${escapeHtml(pick(artist.profile?.city) || '')}</p><p dir="ltr">${escapeHtml(artist.cardNumber || artist.id)}</p><span class="card-state${artist.active ? '' : ' is-inactive'}">${artist.active ? 'الرابط يعمل' : 'الملف مخفي مؤقتًا'}</span><div class="artist-card-actions"><a class="button button-secondary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">فتح الملف</a><button class="button button-secondary" type="button" data-copy-url="${escapeHtml(url)}">نسخ الرابط</button><button class="button button-secondary" type="button" data-download-qr="${escapeHtml(artist.id)}">تنزيل QR</button><button class="button ${artist.active ? 'button-danger' : 'button-primary'}" type="button" data-toggle-artist="${escapeHtml(artist.id)}" data-next-active="${artist.active ? 'false' : 'true'}">${artist.active ? 'إيقاف البطاقة' : 'إعادة التفعيل'}</button></div></div><div class="qr-code" data-qr-for="${escapeHtml(artist.id)}"></div></article>`;
  }).join('') || '<p class="empty-review">لا توجد بطاقات صادرة بعد.</p>';
  cardsMount.querySelectorAll('[data-qr-for]').forEach((mount) => {
    const artist = state.artists.find((entry) => entry.id === mount.dataset.qrFor);
    if (artist) makeQr(mount, publicUrl(artist.id), `رمز QR لملف ${pick(artist.profile?.displayName) || ''}`);
  });
}

function captureDetailFormState() {
  const cardNumber = detailMount.querySelector('[data-card-number]')?.value ?? '';
  const note = detailMount.querySelector('[data-review-note]')?.value ?? '';
  const publish = new Map();
  detailMount.querySelectorAll('[data-publish-file]').forEach((input) => {
    const item = input.closest('[data-review-item]');
    if (item) publish.set(item.dataset.itemId, input.checked);
  });
  return { cardNumber, note, publish };
}

function restoreDetailFormState(saved) {
  if (!saved) return;
  const cardNumber = detailMount.querySelector('[data-card-number]');
  if (cardNumber) cardNumber.value = saved.cardNumber;
  const note = detailMount.querySelector('[data-review-note]');
  if (note) note.value = saved.note;
  detailMount.querySelectorAll('[data-publish-file]').forEach((input) => {
    const item = input.closest('[data-review-item]');
    if (item && saved.publish.has(item.dataset.itemId)) input.checked = saved.publish.get(item.dataset.itemId);
  });
}

function setContentLanguage(lang) {
  if (state.contentLang === lang) return;
  const saved = state.selectedId ? captureDetailFormState() : null;
  state.contentLang = lang;
  document.querySelectorAll('[data-content-lang]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.contentLang === lang));
  });
  renderList();
  restoreDetailFormState(saved);
  renderCards();
}

async function loadDashboard({ keepSelection = true } = {}) {
  announce('جارٍ تحديث لوحة المعاينة…');
  try {
    const response = await fetch('/api/admin/dashboard', { headers: { Accept: 'application/json' } });
    const result = await response.json();
    if (!response.ok || !result?.ok) throw new Error(result?.error || 'تعذر تحميل لوحة الإدارة.');
    state.applications = result.applications || [];
    state.artists = result.artists || [];
    if (!keepSelection) state.selectedId = null;
    if (state.selectedId && !state.applications.some((app) => app.id === state.selectedId)) state.selectedId = null;
    updateSummary();
    renderList();
    renderCards();
    announce('بيانات تجريبية — لا يوجد اتصال حي بالشيت.');
  } catch (error) {
    announce(error instanceof Error ? error.message : 'تعذر الاتصال بالخادم.', true);
  }
}

function setTab(tab) {
  state.activeTab = tab;
  const apps = tab === 'applications';
  document.querySelector('#applications-view').hidden = !apps;
  document.querySelector('#cards-view').hidden = apps;
  document.querySelector('#tab-applications').classList.toggle('is-active', apps);
  document.querySelector('#tab-applications').setAttribute('aria-selected', String(apps));
  document.querySelector('#tab-cards').classList.toggle('is-active', !apps);
  document.querySelector('#tab-cards').setAttribute('aria-selected', String(!apps));
}

async function apiPatch(path, payload) {
  const response = await fetch(path, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) throw new Error(result?.error || 'تعذر حفظ التغيير.');
  return result;
}

async function reviewApplication(action) {
  const id = state.selectedId;
  const app = state.applications.find((entry) => entry.id === id);
  if (!app) return;
  const form = detailMount.querySelector('.review-form');
  const payload = {
    action,
    reviewNote: form.querySelector('[data-review-note]').value.trim()
  };
  if (action === 'approve') {
    payload.cardNumber = form.querySelector('[data-card-number]').value.trim();
    payload.publishWorkIds = [...detailMount.querySelectorAll('[data-item-kind="work"] [data-publish-file]:checked')].map((input) => input.closest('[data-review-item]').dataset.itemId);
    payload.publishCertificateIds = [...detailMount.querySelectorAll('[data-item-kind="certificate"] [data-publish-file]:checked')].map((input) => input.closest('[data-review-item]').dataset.itemId);
  }
  const buttons = form.querySelectorAll('button');
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const result = await apiPatch(`/api/admin/applications/${encodeURIComponent(id)}`, payload);
    if (result.artist?.id) state.selectedId = id;
    await loadDashboard();
    announce(action === 'approve' ? 'تم اعتماد الطلب وإنشاء ملف QR تجريبي.' : 'تم حفظ قرار المراجعة.');
  } catch (error) {
    announce(error instanceof Error ? error.message : 'تعذر حفظ القرار.', true);
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function saveReviewNote() {
  const id = state.selectedId;
  const note = detailMount.querySelector('[data-review-note]')?.value.trim() || '';
  try {
    await apiPatch(`/api/admin/applications/${encodeURIComponent(id)}`, { action: 'save_note', reviewNote: note });
    await loadDashboard();
    announce('تم حفظ الملاحظة الداخلية.');
  } catch (error) {
    announce(error instanceof Error ? error.message : 'تعذر حفظ الملاحظة.', true);
  }
}

async function toggleArtist(button) {
  const id = button.dataset.toggleArtist;
  try {
    await apiPatch(`/api/admin/artists/${encodeURIComponent(id)}`, { active: button.dataset.nextActive === 'true' });
    await loadDashboard();
    announce(button.dataset.nextActive === 'true' ? 'تمت إعادة تفعيل البطاقة.' : 'تم إيقاف البطاقة وإخفاء ملفها العام.');
  } catch (error) {
    announce(error instanceof Error ? error.message : 'تعذر تحديث البطاقة.', true);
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
document.querySelectorAll('[data-content-lang]').forEach((button) => {
  button.addEventListener('click', () => setContentLanguage(button.dataset.contentLang));
});
document.querySelector('#refresh-button').addEventListener('click', () => loadDashboard());
searchInput.addEventListener('input', () => { state.query = searchInput.value; renderList(); });
filterInput.addEventListener('change', () => { state.filter = filterInput.value; renderList(); });

document.addEventListener('click', (event) => {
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

loadDashboard({ keepSelection: false });
