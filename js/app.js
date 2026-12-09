const main = document.querySelector('#main');
const dialog = document.querySelector('#detail-dialog');
const dialogContent = document.querySelector('#dialog-content');
const toast = document.querySelector('#toast');
let activeArtist = null;
let lastFocusedElement = null;
let toastTimer = 0;

const icons = {
  arrow: '<path d="M19 12H5m7 7-7-7 7-7"/>',
  arrowUp: '<path d="M7 17 17 7M7 7h10v10"/>',
  award: '<circle cx="12" cy="8" r="5"/><path d="m8.2 12-1 9 4.8-2.8 4.8 2.8-1-9"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  external: '<path d="M14 3h7v7M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  location: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  nfc: '<path d="M6 8a6 6 0 0 1 0 8M3 5a10 10 0 0 1 0 14M10 10a3 3 0 0 1 0 4"/><path d="M13 7h8v10h-8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/>',
  work: '<path d="M3 7h18M5 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2M5 7l1.2 13h11.6L19 7"/><path d="M9 11v5m6-5v5"/>',
  rotate: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.9-2L20 12M4 12l2.5 5a7 7 0 0 0 11.9-2"/>',
  verified: '<path d="M12 3 14.7 5l3.3.2.8 3.2L21 11l-1.4 3-.8 3.2-3.3.2L12 19l-3.5-1.6-3.3-.2-.8-3.2L3 11l1.4-2.6.8-3.2L8.5 5 12 3Z"/><path d="m9 11 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18m0-18a15 15 0 0 0 0 18"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/>'
};

function icon(name, className = '') {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.spark}</svg>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function asset(path) {
  if (typeof path !== 'string' || !path.startsWith('assets/')) return '';
  return new URL(`../${path}`, import.meta.url).href;
}

function formatNumber(value) {
  return new Intl.NumberFormat('ar', { maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat('ar-EG-u-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

function verifyUrl(artist) {
  const url = new URL('../verify/', import.meta.url);
  url.searchParams.set('id', artist.id);
  return url.href;
}

function cardUrl(artist) {
  const url = new URL('../card/', import.meta.url);
  url.searchParams.set('id', artist.id);
  return url.href;
}

function safeExternalUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function stateLabel(status) {
  const labels = {
    active: 'فعّال',
    review: 'قيد المراجعة',
    expired: 'منتهٍ',
    suspended: 'موقوف',
    cancelled: 'ملغى'
  };
  return labels[status] || 'حالة غير محددة';
}

function stateClass(status) {
  return ['active', 'review', 'expired', 'suspended', 'cancelled'].includes(status) ? status : 'review';
}

function sourceLabel(source) {
  return source === 'marks' || source === 'verified' ? 'موثّق من بصمات فن' : 'مُدخل من الفنان';
}

function sourceNote(source) {
  const isArtist = source !== 'marks' && source !== 'verified';
  return `<span class="source-note${isArtist ? ' is-artist' : ''}">${escapeHtml(isArtist ? 'مُدخل من الفنان' : 'موثّق')}</span>`;
}

function workCertification(work) {
  return work.certification === 'verified'
    ? { label: 'موثّق بشهادة', className: '' }
    : { label: 'مسجّل فقط', className: 'is-registered' };
}

function workStatus(status) {
  const map = {
    available: { label: 'متاح للاقتناء', className: '' },
    acquired: { label: 'مقتنى', className: 'status-acquired' },
    exhibited: { label: 'معروض', className: 'status-exhibited' },
    missing: { label: 'مفقود / مسروق', className: 'status-acquired' }
  };
  return map[status] || { label: 'مسجل في الملف', className: '' };
}

function certificateKindLabel(kind) {
  const map = { authenticity: 'أصالة', acquisition: 'اقتناء', appreciation: 'شكر وتقدير' };
  return map[kind] || 'شهادة';
}

function renderHero(artist) {
  const passport = artist.passport || {};
  const status = stateClass(passport.status);
  const portrait = asset(artist.portrait);
  const validity = passport.validUntilLabel || passport.validUntil || '—';
  const passportMessage = passport.status === 'active'
    ? `جواز الفنان ${stateLabel(passport.status)}`
    : `جواز الفنان ${stateLabel(passport.status)}`;

  return `
    <section class="hero-section" id="home" aria-labelledby="hero-title">
      <div class="container hero-grid">
        <div class="hero-copy">
          <div class="eyebrow">جواز الفنان <span dir="ltr">· ARTIST PASSPORT</span></div>
          <h1 class="hero-title" id="hero-title"><span class="artist-name">${escapeHtml(artist.displayName)}</span></h1>
          <div class="hero-role">
            <span>${escapeHtml(artist.role || 'فنان')}</span>
            <span class="role-divider" aria-hidden="true"></span>
            <span>${icon('location')} ${escapeHtml(artist.location || '—')}</span>
          </div>
          <p>ملف فني يجمع السيرة والأعمال والشهادات في مكان واحد؛ وكل معلومة تحمل مصدرها بوضوح، لتبقى بصمة الفنان متصلة بأثره.</p>
          <div class="hero-id-line">
            <span class="passport-state status-${status}">${escapeHtml(passportMessage)}</span>
            <span class="hero-passport-id">رقم الجواز <b dir="ltr">${escapeHtml(passport.number || artist.id)}</b></span>
          </div>
          <div class="hero-actions">
            <a class="button button-primary" href="#works">تصفّح الأعمال ${icon('arrow')}</a>
            <button class="button button-outline" type="button" data-share-profile>${icon('share')} شارك الملف</button>
          </div>
          <div class="hero-footnote">${icon('nfc')} معاينة بطاقة NFC · رمز QR يفتح هذا الملف مباشرة</div>
        </div>

        <div class="pass-stage" aria-label="معاينة بطاقة جواز الفنان">
          <div class="pass-card" id="pass-card">
            <div class="pass-face pass-front">
              <img class="card-watermark" src="${asset('assets/brand/basamat-mark.png')}" alt="" />
              <div class="card-topline">
                <div class="card-wordmark">
                  <img src="${asset('assets/brand/basamat-mark.png')}" alt="" />
                  <div class="card-wordmark-copy"><strong>بصمات فن</strong><span>ARTIST PASSPORT</span></div>
                </div>
                <span class="nfc-mark" aria-label="NFC">${icon('nfc')}</span>
              </div>
              <div class="card-number-block">
                <div class="card-number-label">ARTIST PASSPORT · DIGITAL ID</div>
                <div class="card-number" dir="ltr">${escapeHtml(passport.number || artist.id)}</div>
              </div>
              <div class="card-identity">
                <div class="card-artist">
                  <img class="card-avatar" src="${portrait}" alt="صورة ${escapeHtml(artist.displayName)}" />
                  <div class="card-artist-copy">
                    <span class="card-artist-label">الاسم الفني</span>
                    <strong>${escapeHtml(artist.displayName)}</strong>
                    <span>${escapeHtml(artist.role || 'فنان')}</span>
                  </div>
                </div>
                <div class="card-validity"><span>MEMBER SINCE</span><strong dir="ltr">${escapeHtml((passport.issuedAt || '2026').slice(0, 4))}</strong></div>
              </div>
              <div class="card-bottomline"><span>${escapeHtml(stateLabel(passport.status))} · صالح حتى ${escapeHtml(validity)}</span><span class="member-number">ID · ${escapeHtml((passport.number || artist.id).slice(-5))}</span></div>
            </div>
            <div class="pass-face pass-back">
              <div class="pass-back-copy">
                <span class="back-eyebrow">ART MARKS · VERIFY</span>
                <h3>امسح الرمز لفتح الملف الفني</h3>
                <p>الأعمال، السيرة، وسجل الشهادات في صفحة واحدة.</p>
                <span class="back-url" dir="ltr">/verify/?id=${escapeHtml(artist.id)}</span>
              </div>
              <div class="qr-shell" id="passport-qr" role="img" aria-label="رمز QR يفتح ملف الفنان"></div>
            </div>
          </div>
          <div class="card-controls">
            <div class="card-control-actions">
              <button class="flip-button" id="flip-card" type="button" aria-label="إظهار الوجه الخلفي للبطاقة">${icon('rotate')} اقلب البطاقة</button>
              <a class="flip-button" href="${escapeHtml(cardUrl(artist))}" target="_blank" rel="noopener noreferrer">${icon('print')} معاينة للطباعة</a>
            </div>
            <span class="card-caption">معاينة تصميمية · ليست ملف إنتاج</span>
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderStats(artist) {
  const works = Array.isArray(artist.works) ? artist.works : [];
  const certified = works.filter((work) => work.certification === 'verified').length;
  const exhibitions = Array.isArray(artist.exhibitions) ? artist.exhibitions.length : 0;
  const certificates = Array.isArray(artist.certificates) ? artist.certificates.length : 0;
  const stats = [
    { icon: 'work', value: works.length, label: 'أعمال في الملف' },
    { icon: 'verified', value: certified, label: 'عمل موثّق بشهادة' },
    { icon: 'globe', value: exhibitions, label: 'مشاركة ومعرض' },
    { icon: 'file', value: certificates, label: 'شهادة في المكتبة' }
  ];
  return `
    <section class="stats-wrap" aria-label="ملخص الملف الفني">
      <div class="container"><div class="stats-grid">
        ${stats.map((item) => `<div class="stat-item"><span class="stat-icon">${icon(item.icon)}</span><span class="stat-copy"><strong>${formatNumber(item.value)}</strong><span>${escapeHtml(item.label)}</span></span></div>`).join('')}
      </div></div>
    </section>
  `;
}

function renderWorks(artist) {
  const works = Array.isArray(artist.works) ? artist.works : [];
  const verified = works.filter((work) => work.certification === 'verified').length;
  const registered = works.length - verified;
  const cards = works.map((work, index) => {
    const badge = workCertification(work);
    const status = workStatus(work.status);
    const number = String(index + 1).padStart(2, '0');
    const image = asset(work.image);
    return `
      <article class="work-card${index === 0 ? ' is-featured' : ''}" data-work-card data-certification="${escapeHtml(work.certification)}">
        <button class="work-image-button" type="button" data-work-open="${escapeHtml(work.id)}" aria-label="عرض تفاصيل العمل ${escapeHtml(work.title)}">
          <img src="${image}" alt="عمل فني بعنوان ${escapeHtml(work.title)}" loading="lazy" />
          <span class="source-pill ${badge.className}">${escapeHtml(badge.label)}</span>
          <span class="work-image-index" dir="ltr">${number} / ${escapeHtml(work.id)}</span>
        </button>
        <div class="work-info">
          <div class="work-title-row"><h3 class="work-title">${escapeHtml(work.title)}</h3><span class="work-year" dir="ltr">${escapeHtml(work.year)}</span></div>
          <p class="work-medium">${escapeHtml(work.medium)} · ${escapeHtml(work.dimensions)}</p>
          <div class="work-info-bottom">
            <span class="work-status ${status.className}">${escapeHtml(status.label)}</span>
            <button class="detail-link" type="button" data-work-open="${escapeHtml(work.id)}">تفاصيل العمل ${icon('arrow')}</button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  return `
    <section class="section works-section" id="works" aria-labelledby="works-title">
      <div class="container">
        <div class="section-head works-heading">
          <div><span class="section-kicker">مختارات من الملف</span><h2 class="section-title" id="works-title">أعمال تحمل بصمة</h2><p class="section-description">كل بطاقة توضّح حالة العمل ومصدر بياناته؛ وشهادة الأصالة مستقلة عن صلاحية جواز الفنان.</p></div>
          <span class="section-count"><strong>${formatNumber(works.length)}</strong> أعمال منشورة</span>
        </div>
        <div class="works-toolbar">
          <div class="works-filters" role="group" aria-label="تصفية الأعمال">
            <button class="filter-button is-active" type="button" data-filter="all" aria-pressed="true">الكل <span class="filter-count">${formatNumber(works.length)}</span></button>
            <button class="filter-button" type="button" data-filter="verified" aria-pressed="false">موثّق بشهادة <span class="filter-count">${formatNumber(verified)}</span></button>
            <button class="filter-button" type="button" data-filter="registered" aria-pressed="false">مسجّل فقط <span class="filter-count">${formatNumber(registered)}</span></button>
          </div>
          <label class="search-field">${icon('search')}<input id="work-search" type="search" placeholder="ابحث باسم العمل أو رقمه" autocomplete="off" aria-label="ابحث في الأعمال" /></label>
        </div>
        <div class="works-grid" id="works-grid">${cards}</div>
      </div>
    </section>
  `;
}

function renderPrinciple() {
  return `
    <section class="principle-wrap" aria-label="مبدأ التوثيق">
      <div class="container"><div class="principle-band">
        <span class="principle-mark">${icon('verified')}</span>
        <div class="principle-copy"><span>مبدأ التوثيق</span><p>المحفظة تعرض الفنان وأعماله؛ أمّا أصالة كل عمل فتثبتها شهادته المستقلة.</p></div>
        <span class="principle-number" dir="ltr">ART MARKS · 01</span>
      </div></div>
    </section>
  `;
}

function renderTimeline(artist) {
  const exhibitions = Array.isArray(artist.exhibitions) ? [...artist.exhibitions].sort((a, b) => Number(b.year) - Number(a.year)) : [];
  const timeline = exhibitions.map((item) => `
    <li class="timeline-item">
      <span class="timeline-dot" aria-hidden="true"></span>
      <span class="timeline-item-copy"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.role || 'مشاركة')} · ${escapeHtml(item.city || '')} ${sourceNote(item.source)}</span></span>
      <span class="timeline-year" dir="ltr">${escapeHtml(item.year)}</span>
    </li>
  `).join('');
  const awards = (artist.awards || []).map((award) => `
    <div class="award-chip"><span class="award-icon">${icon('award')}</span><span class="award-copy"><strong>${escapeHtml(award.title)}</strong><span>${escapeHtml(award.event)} · ${escapeHtml(award.year)} ${sourceNote(award.source)}</span></span></div>
  `).join('');
  return `
    <section class="profile-section" id="profile" aria-labelledby="profile-title">
      <div class="container">
        <div class="section-head">
          <div><span class="section-kicker">السيرة والمصدر</span><h2 class="section-title" id="profile-title">عن الفنان</h2></div>
          <span class="section-count">${icon('shield')} بيانات عامة فقط</span>
        </div>
        <div class="profile-grid">
          <article class="surface-card about-card">
            <span class="section-kicker">رؤية فنية</span>
            <h3>ذاكرة المكان،<br />كما يراها الفنان.</h3>
            <p>${escapeHtml(artist.bio || 'لم تُضف نبذة فنية بعد.')}</p>
            <div class="specialty-list">${(artist.specialties || []).map((tag) => `<span class="specialty-chip">${escapeHtml(tag)}</span>`).join('')}</div>
          </article>
          <aside class="surface-card passport-record" aria-label="بيانات جواز الفنان">
            <div class="record-top">
              <div class="record-label"><span>ARTIST PASSPORT · جواز الفنان</span><strong>${escapeHtml(stateLabel(artist.passport?.status))}</strong></div>
              <img class="record-stamp" src="${asset('assets/brand/basamat-mark.png')}" alt="" />
            </div>
            <div class="record-number" dir="ltr">${escapeHtml(artist.passport?.number || artist.id)}</div>
            <div class="record-divider"></div>
            <div class="record-bottom">
              <div class="record-data"><span>الاسم الفني</span><strong>${escapeHtml(artist.displayName)}</strong></div>
              <div class="record-data"><span>صالح حتى</span><strong dir="ltr">${escapeHtml(artist.passport?.validUntilLabel || artist.passport?.validUntil || '—')}</strong></div>
              <div class="record-data"><span>المجال</span><strong>${escapeHtml(artist.role || 'فنان')}</strong></div>
              <div class="record-data"><span>مكان الملف</span><strong>${escapeHtml(artist.location || '—')}</strong></div>
            </div>
            <div class="record-foot"><span>حالة الجواز لا تغيّر حالة شهادة العمل</span><span>AM · PASS</span></div>
          </aside>
        </div>
        <div class="surface-card timeline-card" id="exhibitions">
          <div class="timeline-head"><div><span class="section-kicker">المشاركات</span><h3>معارض ومحطات</h3></div><span class="timeline-caption">يظهر مصدر كل مشاركة كي لا يختلط الإدخال الشخصي بالتوثيق.</span></div>
          ${timeline ? `<ol class="timeline-list">${timeline}</ol>` : '<p class="dialog-message">لا توجد مشاركات منشورة حتى الآن.</p>'}
          ${(awards && awards.length) ? `<div class="awards-row">${awards}</div>` : ''}
        </div>
      </div>
    </section>
  `;
}

function renderCertificates(artist) {
  const certificates = Array.isArray(artist.certificates) ? artist.certificates : [];
  const cards = certificates.map((certificate) => {
    const kind = certificateKindLabel(certificate.kind);
    const status = certificate.status === 'active' ? 'موثّقة' : certificate.status === 'cancelled' ? 'ملغاة' : 'قيد المراجعة';
    return `
      <button class="certificate-card" type="button" data-certificate-open="${escapeHtml(certificate.id)}" aria-label="عرض ${escapeHtml(certificate.title)} رقم ${escapeHtml(certificate.id)}">
        <span class="certificate-art">
          <img class="certificate-mark" src="${asset('assets/brand/basamat-mark.png')}" alt="" />
          <span class="certificate-art-copy"><span>ART MARKS · ${escapeHtml(kind.toUpperCase())}</span><strong>${escapeHtml(certificate.title)}</strong></span>
          <span class="certificate-number" dir="ltr">${escapeHtml(certificate.id)}</span>
        </span>
        <span class="certificate-meta">
          <span class="certificate-meta-top"><strong>${escapeHtml(certificate.title)}</strong><span class="certificate-status">${escapeHtml(status)}</span></span>
          <span class="certificate-meta-bottom"><span>${escapeHtml(certificate.issuer)} · ${formatDate(certificate.issuedAt)}</span>${icon('chevron')}</span>
        </span>
      </button>
    `;
  }).join('');
  return `
    <section class="section certificates-section" id="certificates" aria-labelledby="certificates-title">
      <div class="container">
        <div class="section-head">
          <div><span class="section-kicker">سجل مستقل</span><h2 class="section-title" id="certificates-title">مكتبة الشهادات</h2><p class="section-description">الأصالة والاقتناء والشكر والتقدير في مكتبة واحدة، مع رقم واضح لكل وثيقة.</p></div>
          <span class="section-count"><strong>${formatNumber(certificates.length)}</strong> وثائق منشورة</span>
        </div>
        ${cards ? `<div class="certificate-grid">${cards}</div>` : '<div class="no-results"><strong>لا توجد شهادات منشورة</strong><span>ستظهر الشهادات هنا بعد اعتمادها.</span></div>'}
        <div class="cert-note">${icon('lock')} <span>في شهادة الاقتناء، يظل اسم المقتني مخفيًا افتراضيًا. وحالة الشهادة منفصلة عن حالة جواز الفنان وسجل العمل.</span></div>
      </div>
    </section>
  `;
}

function renderContact(artist) {
  const storeUrl = safeExternalUrl(artist.storeUrl);
  const socials = Array.isArray(artist.socials) ? artist.socials.filter((social) => safeExternalUrl(social.url)) : [];
  const socialLine = socials.length
    ? `تابع حسابات الفنان: ${socials.map((social) => `<a href="${escapeHtml(safeExternalUrl(social.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(social.name || social.handle)}</a>`).join(' · ')}`
    : 'تُضاف حسابات التواصل بعد اعتماد روابطها للنشر.';
  return `
    <section class="contact-section" id="contact" aria-labelledby="contact-title">
      <div class="container"><div class="contact-panel">
        <div class="contact-panel-copy"><span class="section-kicker">الختام</span><h2 id="contact-title">اترك للأثر طريقًا يصل إليك.</h2><p>${escapeHtml(artist.displayName)} · ${escapeHtml(artist.role || 'فنان')}<br />${socialLine}</p></div>
        <div class="contact-actions">
          ${storeUrl ? `<a class="button button-primary" href="${escapeHtml(storeUrl)}" target="_blank" rel="noopener noreferrer">زيارة المتجر ${icon('external')}</a>` : ''}
          <button class="button button-outline" type="button" data-share-profile>${icon('share')} مشاركة الملف</button>
        </div>
      </div></div>
    </section>
  `;
}

function passportNotice(artist) {
  const status = artist.passport?.status;
  if (!status || status === 'active') return '';
  const text = status === 'expired'
    ? 'انتهت صلاحية جواز الفنان. يبقى سجل الأعمال محفوظًا، وتُعرض حالة كل شهادة بصورة مستقلة.'
    : status === 'cancelled'
      ? 'هذا الجواز ملغى ولا يُعتد برقمه. لا يعني ذلك إلغاء شهادة عمل؛ تُعرض حالة كل وثيقة على حدة.'
      : status === 'suspended'
        ? 'جواز الفنان موقوف مؤقتًا. راجع حالة كل عمل وشهادة بشكل مستقل.'
        : 'ملف الفنان قيد المراجعة؛ لا يصدر رقم نهائي قبل الاعتماد.';
  return `<div class="container"><div class="cert-note passport-notice" role="status">${icon('clock')}<span>${escapeHtml(text)}</span></div></div>`;
}

function renderNotFound(id) {
  const back = location.pathname.includes('/verify/') ? '../' : './';
  main.innerHTML = `
    <section class="not-found-section"><div class="container not-found-card">
      <span class="principle-mark">${icon('search')}</span><span class="section-kicker">ملف غير موجود</span>
      <h1>لم نعثر على جواز بهذا الرقم.</h1><p>تحقق من رقم الفنان ثم أعد فتح الرابط. لا تعرض الصفحة بيانات خاصة أو سجلات غير منشورة.</p>
      <div class="not-found-id" dir="ltr">${escapeHtml(id || '—')}</div><a class="button button-primary" href="${back}">العودة إلى الملف التجريبي ${icon('arrow')}</a>
    </div></section>`;
}

function renderApp(data, artist) {
  activeArtist = artist;
  const demoNote = data.demo === true
    ? `<div class="container"><div class="demo-inline" role="note">${icon('spark')} <span>معاينة تجريبية — الأرقام والشهادات والحالات في هذه الصفحة أمثلة وليست إثباتًا رسميًا أو سجلًا معتمدًا.</span></div></div>`
    : '';
  main.innerHTML = `
    ${renderHero(artist)}
    ${renderStats(artist)}
    ${demoNote}
    ${passportNotice(artist)}
    ${renderWorks(artist)}
    ${renderPrinciple()}
    ${renderTimeline(artist)}
    ${renderCertificates(artist)}
    ${renderContact(artist)}
  `;
  document.title = `${artist.displayName} | جواز الفنان — بصمات فن`;
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content = `الملف الفني التجريبي للفنان ${artist.displayName} — السيرة والأعمال والشهادات في جواز الفنان من بصمات فن.`;
  document.querySelectorAll('#current-year').forEach((node) => { node.textContent = new Date().getFullYear(); });
  initializeInteractions(artist);
}

function renderWorkDialog(work, artist) {
  const badge = workCertification(work);
  const status = workStatus(work.status);
  const verifiedSource = work.source === 'marks';
  const exhibitions = Array.isArray(work.exhibitions) && work.exhibitions.length
    ? `<ul class="dialog-works-list">${work.exhibitions.map((name) => `<li><strong>${escapeHtml(name)}</strong><span>${sourceNote(verifiedSource ? 'verified' : 'artist')}</span></li>`).join('')}</ul>`
    : '<div class="dialog-source-box"><strong>سجل العرض</strong><p>لا توجد مشاركات منشورة لهذا العمل.</p></div>';
  return `
    <button class="dialog-close" type="button" data-dialog-close aria-label="إغلاق النافذة">${icon('close')}</button>
    <span class="dialog-kicker">تفاصيل العمل · ${escapeHtml(sourceLabel(work.source))}</span>
    <h2 class="dialog-title" id="dialog-title">${escapeHtml(work.title)}</h2>
    <div class="work-dialog-grid">
      <div><img class="dialog-art" src="${asset(work.image)}" alt="عمل فني بعنوان ${escapeHtml(work.title)}" /><p class="dialog-art-copy">${escapeHtml(work.description || '')}</p></div>
      <div class="dialog-info">
        <div class="dialog-status-row"><span class="source-pill ${badge.className}">${escapeHtml(badge.label)}</span><span class="source-note${verifiedSource ? '' : ' is-artist'}">${escapeHtml(sourceLabel(work.source))}</span></div>
        <div class="dialog-field-grid">
          <div class="dialog-field"><span>رقم العمل</span><strong dir="ltr">${escapeHtml(work.id)}</strong></div>
          <div class="dialog-field"><span>السنة</span><strong dir="ltr">${escapeHtml(work.year)}</strong></div>
          <div class="dialog-field"><span>الخامة</span><strong>${escapeHtml(work.medium)}</strong></div>
          <div class="dialog-field"><span>الأبعاد</span><strong>${escapeHtml(work.dimensions)}</strong></div>
          <div class="dialog-field"><span>حالة العمل</span><strong>${escapeHtml(status.label)}</strong></div>
          <div class="dialog-field"><span>حالة جواز الفنان</span><strong>${escapeHtml(stateLabel(artist.passport?.status))}</strong></div>
        </div>
        ${work.certificateNumber ? `<div class="dialog-source-box"><strong>شهادة مرتبطة بالعمل</strong><p>رقم الشهادة <b dir="ltr">${escapeHtml(work.certificateNumber)}</b> · ${escapeHtml(verifiedSource ? 'موثّقة ضمن سجل بصمات فن التجريبي' : 'مدخلة في الملف الفني')}.</p></div>` : '<div class="dialog-source-box"><strong>مسجّل فقط</strong><p>هذا العمل مسجل في الملف الفني، ولم تُعرض له شهادة أصالة. تسجيل العمل لا يعني إصدار شهادة.</p></div>'}
        <div class="dialog-source-box"><strong>الاستخدام والنشر</strong><p>${escapeHtml(work.usage || 'لا توجد تفاصيل منشورة.')}</p></div>
        <div><span class="dialog-kicker">المشاركات</span>${exhibitions}</div>
      </div>
    </div>
    <p class="dialog-message">ملاحظة: إثبات أصالة العمل يرتبط بشهادته وحدها؛ صلاحية جواز الفنان معلومة منفصلة.</p>
  `;
}

function renderCertificateDialog(certificate, artist) {
  const work = (artist.works || []).find((item) => item.id === certificate.workId);
  const isCancelled = certificate.status === 'cancelled';
  const body = certificate.kind === 'authenticity'
    ? `تشهد هذه المعاينة بارتباط شهادة الأصالة بالعمل «${work?.title || 'عمل فني'}» ضمن سجل النموذج.`
    : certificate.kind === 'acquisition'
      ? `تسجل هذه المعاينة انتقال ملكية العمل «${work?.title || 'عمل فني'}». اسم المقتني مخفي احترامًا للخصوصية.`
      : `تقدير لمشاركة الفنان ${artist.displayName} في ${certificate.issuer || 'فعالية فنية'}.`;
  return `
    <button class="dialog-close" type="button" data-dialog-close aria-label="إغلاق النافذة">${icon('close')}</button>
    <span class="dialog-kicker">مكتبة الشهادات · سجل مستقل</span>
    <h2 class="dialog-title" id="dialog-title">${escapeHtml(certificate.title)}</h2>
    <div class="certificate-preview">
      <img src="${asset('assets/brand/basamat-mark.png')}" alt="" />
      <span class="certificate-org">مؤسسة بصمات فن · ART MARKS</span>
      <h3>${escapeHtml(certificate.title)}</h3>
      <p>${escapeHtml(body)}</p>
      <span class="certificate-preview-number" dir="ltr">${escapeHtml(certificate.id)}</span>
      <span class="certificate-seal">${icon(isCancelled ? 'close' : 'verified')}</span>
    </div>
    <div class="dialog-field-grid" style="margin-top: 15px">
      <div class="dialog-field"><span>الفنان</span><strong>${escapeHtml(artist.displayName)}</strong></div>
      <div class="dialog-field"><span>الجهة المصدرة</span><strong>${escapeHtml(certificate.issuer || 'بصمات فن')}</strong></div>
      <div class="dialog-field"><span>تاريخ الإصدار</span><strong>${formatDate(certificate.issuedAt)}</strong></div>
      <div class="dialog-field"><span>حالة الشهادة</span><strong>${escapeHtml(isCancelled ? 'ملغاة' : 'موثّقة في المثال')}</strong></div>
    </div>
    <p class="dialog-message">هذه معاينة واجهة فقط وليست وثيقة قابلة للاعتماد. شهادة العمل مستقلة عن حالة جواز الفنان.</p>
    <div class="dialog-actions"><button class="button button-outline" type="button" data-dialog-close>إغلاق</button><button class="button button-primary" type="button" data-print-certificate>${icon('print')} طباعة المعاينة</button></div>
  `;
}

function openDialog(content) {
  if (!dialog || !dialogContent) return;
  lastFocusedElement = document.activeElement;
  dialogContent.innerHTML = content;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  dialog.querySelector('[data-dialog-close]')?.focus();
}

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2800);
}

async function copyText(text, successMessage = 'تم نسخ الرابط') {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      showToast(successMessage);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (copied) showToast(successMessage);
    else showToast(`انسخ الرابط من شريط العنوان: ${text}`);
    return copied;
  } catch {
    showToast(`انسخ الرابط من شريط العنوان: ${text}`);
    return false;
  }
}

async function shareProfile(artist) {
  const url = verifyUrl(artist);
  const title = `جواز الفنان · ${artist.displayName}`;
  if (navigator.share) {
    try {
      await navigator.share({ title, text: `الملف الفني لـ ${artist.displayName}`, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  await copyText(url, 'تم نسخ رابط جواز الفنان');
}

function renderQr(artist) {
  const mount = document.querySelector('#passport-qr');
  if (!mount) return;
  const url = verifyUrl(artist);
  if (typeof window.qrcode !== 'function') {
    mount.innerHTML = `<span class="qr-fallback" aria-hidden="true">${icon('verified')}</span>`;
    return;
  }
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    mount.innerHTML = qr.createSvgTag(4, 2);
    const svg = mount.querySelector('svg');
    if (svg) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', `رمز QR يفتح ملف ${artist.displayName}`);
      svg.setAttribute('focusable', 'false');
    }
  } catch {
    mount.innerHTML = `<span class="qr-fallback" aria-hidden="true">${icon('verified')}</span>`;
  }
}

function applyWorkFilters() {
  const grid = document.querySelector('#works-grid');
  if (!grid) return;
  const selected = document.querySelector('.filter-button.is-active')?.dataset.filter || 'all';
  const query = (document.querySelector('#work-search')?.value || '').trim().toLocaleLowerCase('ar');
  const cards = [...grid.querySelectorAll('[data-work-card]')];
  let visible = 0;
  cards.forEach((card) => {
    const workId = card.querySelector('[data-work-open]')?.dataset.workOpen;
    const work = (activeArtist.works || []).find((item) => item.id === workId);
    const text = `${work?.title || ''} ${work?.medium || ''} ${work?.id || ''} ${work?.certificateNumber || ''}`.toLocaleLowerCase('ar');
    const certificationMatch = selected === 'all' || work?.certification === (selected === 'verified' ? 'verified' : 'registered');
    const queryMatch = !query || text.includes(query);
    const isVisible = certificationMatch && queryMatch;
    card.hidden = !isVisible;
    if (isVisible) visible += 1;
  });
  let empty = grid.querySelector('.no-results');
  if (!visible && !empty) {
    empty = document.createElement('div');
    empty.className = 'no-results';
    empty.innerHTML = '<strong>لا توجد أعمال مطابقة</strong><span>جرّب عبارة أخرى أو غيّر مرشح الأعمال.</span>';
    grid.append(empty);
  } else if (visible && empty) {
    empty.remove();
  }
}

function initializeInteractions(artist) {
  const menuToggle = document.querySelector('#menu-toggle');
  const nav = document.querySelector('#primary-navigation');
  if (menuToggle && nav) {
    menuToggle.addEventListener('click', () => {
      const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
      menuToggle.setAttribute('aria-expanded', String(!expanded));
      menuToggle.setAttribute('aria-label', expanded ? 'فتح القائمة' : 'إغلاق القائمة');
      nav.classList.toggle('is-open', !expanded);
    });
    nav.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'فتح القائمة');
      nav.classList.remove('is-open');
    }));
  }

  const flipButton = document.querySelector('#flip-card');
  const passCard = document.querySelector('#pass-card');
  flipButton?.addEventListener('click', () => {
    const flipped = passCard?.classList.toggle('is-flipped') || false;
    flipButton.setAttribute('aria-label', flipped ? 'إظهار الوجه الأمامي للبطاقة' : 'إظهار الوجه الخلفي للبطاقة');
    flipButton.innerHTML = `${icon('rotate')} ${flipped ? 'أظهر الوجه الأمامي' : 'اقلب البطاقة'}`;
  });
  renderQr(artist);

  document.querySelectorAll('[data-share-profile]').forEach((button) => button.addEventListener('click', () => shareProfile(artist)));
  document.querySelectorAll('[data-filter]').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    applyWorkFilters();
  }));
  document.querySelector('#work-search')?.addEventListener('input', applyWorkFilters);

  main.addEventListener('click', (event) => {
    const workButton = event.target.closest('[data-work-open]');
    if (workButton) {
      const work = (artist.works || []).find((item) => item.id === workButton.dataset.workOpen);
      if (work) openDialog(renderWorkDialog(work, artist));
      return;
    }
    const certificateButton = event.target.closest('[data-certificate-open]');
    if (certificateButton) {
      const certificate = (artist.certificates || []).find((item) => item.id === certificateButton.dataset.certificateOpen);
      if (certificate) openDialog(renderCertificateDialog(certificate, artist));
    }
  });

  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-dialog-close]')) dialog.close();
    if (event.target.closest('[data-print-certificate]')) window.print();
  });
  dialog?.addEventListener('close', () => {
    if (lastFocusedElement?.isConnected) lastFocusedElement.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav?.classList.contains('is-open')) {
      nav.classList.remove('is-open');
      menuToggle?.setAttribute('aria-expanded', 'false');
      menuToggle?.setAttribute('aria-label', 'فتح القائمة');
    }
  });

  const workId = new URLSearchParams(location.search).get('work');
  if (workId) {
    const work = (artist.works || []).find((item) => item.id === workId);
    if (work) window.setTimeout(() => openDialog(renderWorkDialog(work, artist)), 250);
  }
}

async function bootstrap() {
  try {
    const dataUrl = new URL('../data/public.json', import.meta.url);
    const response = await fetch(dataUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load public profile data (${response.status}).`);
    const data = await response.json();
    const requestedId = new URLSearchParams(location.search).get('id');
    const artist = (data.artists || []).find((item) => item.id === requestedId || item.slug === requestedId) || (!requestedId ? data.artists?.[0] : null);
    if (!artist) {
      renderNotFound(requestedId);
      return;
    }
    renderApp(data, artist);
  } catch (error) {
    console.error(error);
    main.innerHTML = `<section class="not-found-section"><div class="container not-found-card"><span class="section-kicker">تعذر فتح الملف</span><h1>حدث خطأ أثناء تحميل البيانات.</h1><p>تأكد من تشغيل الموقع عبر خادم محلي بدل فتح الملف مباشرة.</p></div></section>`;
  }
}

bootstrap();
