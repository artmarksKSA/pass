/*
 * Static fallback for the published demo (GitHub Pages).
 *
 * The repository ships a small Node server for local development. On GitHub Pages
 * there is no server, so every /api/... request is first sent to the origin: when
 * the origin answers with JSON (the development server, or any real backend) that
 * answer is used as-is. When it answers with a page or nothing at all, the request
 * is served from the browser's localStorage instead, so submitting, reviewing and
 * publishing a demo artist still work. Nothing leaves the device.
 */
(function () {
  'use strict';

  const script = document.currentScript;
  const scriptUrl = script && script.src ? new URL(script.src) : null;
  const siteBasePath = scriptUrl ? scriptUrl.pathname.replace(/assets\/js\/[^/]*$/, '') : '/';
  const siteRoot = scriptUrl ? `${scriptUrl.origin}${siteBasePath}` : `${location.origin}/`;
  window.__SITE_BASE__ = siteBasePath;

  const STORE_KEY = 'basamat.artist-registry.v1';
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const addOneCalendarYear = (value) => {
    const source = new Date(value);
    if (Number.isNaN(source.getTime())) return '';
    const year = source.getUTCFullYear() + 1;
    const month = source.getUTCMonth();
    const day = source.getUTCDate();
    const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(
      year, month, Math.min(day, lastDayOfTargetMonth),
      source.getUTCHours(), source.getUTCMinutes(), source.getUTCSeconds(), source.getUTCMilliseconds()
    )).toISOString();
  };

  const nativeFetch = window.fetch.bind(window);
  let statePromise = null;

  function assetUrl(value) {
    return typeof value === 'string' && value.startsWith('/assets/') ? `${siteRoot}${value.slice(1)}` : value;
  }

  function fileUrl(file) {
    if (!file || typeof file.url !== 'string') return '';
    if (file.url.startsWith('data:')) return file.url;
    return assetUrl(file.url);
  }

  function loadSeed() {
    if (!scriptUrl) return Promise.resolve({ applications: [], artists: [] });
    return nativeFetch(new URL('../../data/demo-registry.json', scriptUrl), { headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : { applications: [], artists: [] }))
      .catch(() => ({ applications: [], artists: [] }));
  }

  function state() {
    if (!statePromise) {
      statePromise = loadSeed().then((seed) => {
        try {
          const stored = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
          if (stored && Array.isArray(stored.applications) && Array.isArray(stored.artists)) {
            return {
              ...stored,
              artistEdits: Array.isArray(stored.artistEdits) ? stored.artistEdits : [],
              artistEditTokens: stored.artistEditTokens && typeof stored.artistEditTokens === 'object' ? stored.artistEditTokens : {}
            };
          }
        } catch {
          /* Storage can be unavailable in private modes; the demo still works in memory. */
        }
        return { applications: clone(seed.applications || []), artists: clone(seed.artists || []), artistEdits: [], artistEditTokens: {} };
      });
    }
    return statePromise;
  }

  function save(current) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(current));
    } catch {
      /* Quota exceeded: keep the demo running in memory for this visit. */
    }
  }

  function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  function dashboard(current) {
    const decorate = (entry) => ({
      ...clone(entry),
      profile: { ...clone(entry.profile), image: entry.profile.image ? { ...entry.profile.image, url: fileUrl(entry.profile.image) } : null },
      works: entry.works.map((work) => ({ ...clone(work), file: work.file ? { ...work.file, url: fileUrl(work.file) } : work.file })),
      certificates: entry.certificates.map((certificate) => ({ ...clone(certificate), file: certificate.file ? { ...certificate.file, url: fileUrl(certificate.file) } : certificate.file }))
    });
    return {
      ok: true,
      mode: 'static',
      applications: current.applications.map(decorate),
      artists: current.artists.map(decorate),
      pendingEdits: clone((current.artistEdits || []).filter((edit) => ['pending', 'approving'].includes(edit.status)))
    };
  }

  function publicProfile(current, id) {
    const artist = current.artists.find((entry) => entry.id === id || entry.cardNumber === id);
    if (!artist || !artist.active) return null;
    const approvedEditIds = new Set((current.artistEdits || [])
      .filter((edit) => edit.status === 'approved').map((edit) => edit.changeId));
    const isPublishedEditItem = (item) => item.public
      && (!item.sourceEditId || approvedEditIds.has(item.sourceEditId));
    const interruptedEdit = (current.artistEdits || []).find((edit) => edit.artistId === artist.id && edit.status === 'approving');
    const exhibitionCount = interruptedEdit?.baseExhibitionCount == null
      ? artist.profile.exhibitionCount
      : interruptedEdit.baseExhibitionCount;
    const publicWorks = artist.works.filter(isPublishedEditItem);
    const publicCertificates = artist.certificates.filter(isPublishedEditItem);
    return {
      id: artist.id,
      cardNumber: artist.cardNumber,
      approvedAt: artist.approvedAt || '',
      expiresAt: artist.expiresAt || (artist.approvedAt ? addOneCalendarYear(artist.approvedAt) : ''),
      displayName: artist.profile.displayName,
      city: artist.profile.city,
      specialty: artist.profile.specialty,
      bio: artist.profile.bio,
      imageUrl: artist.profile.image ? fileUrl(artist.profile.image) : '',
      socials: cleanSocials(artist.profile.socials).length
        ? cleanSocials(artist.profile.socials)
        : (artist.profile.portfolioUrl ? [{ platform: 'website', url: artist.profile.portfolioUrl }] : []),
      stats: {
        works: publicWorks.length,
        achievements: publicCertificates.length,
        certificates: publicCertificates.length,
        exhibitions: safeCount(exhibitionCount)
      },
      works: publicWorks.map((work) => ({
        id: work.id,
        title: work.title,
        year: work.year,
        medium: work.medium,
        description: work.description,
        imageUrl: work.file ? fileUrl(work.file) : ''
      })),
      certificates: publicCertificates.map((certificate) => ({
        id: certificate.id,
        title: certificate.title,
        issuer: certificate.issuer,
        year: certificate.year
      }))
    };
  }

  function safeCount(value) {
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : 0;
  }

  function cleanSocials(value) {
    const allowed = new Set(['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website']);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      if (!item || !allowed.has(String(item.platform || '').toLowerCase())) return [];
      try {
        const url = new URL(String(item.url || '').trim());
        if (url.protocol !== 'https:') return [];
        return [{ platform: String(item.platform).toLowerCase(), url: url.href }];
      } catch {
        return [];
      }
    }).slice(0, 10);
  }

  function localized(value) {
    if (typeof value === 'string') return { ar: value.trim(), en: value.trim() };
    if (value && typeof value === 'object') return { ar: String(value.ar || '').trim(), en: String(value.en || '').trim() };
    return { ar: '', en: '' };
  }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('تعذر قراءة الملف المرفق.'));
      reader.readAsDataURL(file);
    });
  }

  async function addApplication(current, form) {
    const raw = form.get('payload');
    const payload = typeof raw === 'string' ? JSON.parse(raw) : null;
    if (!payload || typeof payload !== 'object') throw new Error('بيانات الطلب غير مكتملة.');
    const files = new Map();
    for (const [field, value] of form.entries()) {
      if (typeof value !== 'string') files.set(field, value);
    }
    const takeFile = async (field, kind) => {
      const file = files.get(field);
      if (!file) throw new Error('اختر ملفًا لكل عمل أو شهادة أضفتها.');
      if (kind !== 'certificate' && !file.type.startsWith('image/')) throw new Error('يجب أن يكون الملف صورة.');
      return { id: uuid(), name: file.name, type: file.type, size: file.size, url: await readFile(file) };
    };

    const profile = payload.profile || {};
    const contact = payload.contact || {};
    const image = profile.imageField ? await takeFile(profile.imageField, 'profile') : null;
    const works = [];
    for (const item of payload.works || []) {
      works.push({
        id: uuid(),
        title: localized(item.title),
        year: String(item.year || '').trim(),
        medium: localized(item.medium),
        description: localized(item.description),
        file: await takeFile(item.fileField, 'work'),
        public: false
      });
    }
    const certificates = [];
    for (const item of payload.certificates || []) {
      certificates.push({
        id: uuid(),
        title: localized(item.title),
        issuer: localized(item.issuer),
        year: String(item.year || '').trim(),
        file: await takeFile(item.fileField, 'certificate'),
        public: false
      });
    }
    if (!works.length) throw new Error('أرفق عملًا واحدًا على الأقل.');

    const year = new Date().getUTCFullYear();
    const sequence = current.applications.filter((entry) => entry.id.startsWith(`REQ-${year}-`)).length + 1;
    const application = {
      id: `REQ-${year}-${String(sequence).padStart(4, '0')}`,
      submittedAt: new Date().toISOString(),
      status: 'pending',
      profile: {
        displayName: localized(profile.displayName),
        city: localized(profile.city),
        specialty: localized(profile.specialty),
        bio: localized(profile.bio),
        exhibitionCount: safeCount(profile.exhibitionCount),
        socials: cleanSocials(profile.socials),
        portfolioUrl: String(profile.portfolioUrl || '').trim(),
        image
      },
      contact: {
        email: String(contact.email || '').trim().toLowerCase(),
        phone: String(contact.phone || '').trim()
      },
      works,
      certificates,
      reviewNote: '',
      artistId: null,
      cardNumber: ''
    };
    current.applications.unshift(application);
    save(current);
    return application;
  }

  function review(current, id, body) {
    const application = current.applications.find((entry) => entry.id === id);
    if (!application) return null;
    const action = String(body.action || '');
    application.reviewNote = String(body.reviewNote || '').slice(0, 600);
    if (action === 'save_note') return { application: clone(application), artist: null };
    if (['in_review', 'needs_info', 'rejected'].includes(action)) {
      application.status = action;
      save(current);
      return { application: clone(application), artist: null };
    }
    if (action !== 'approve') return null;

    let artist = application.artistId ? current.artists.find((entry) => entry.id === application.artistId) : null;
    const approvedAt = application.approvedAt || artist?.approvedAt || new Date().toISOString();
    const expiresAt = application.expiresAt || artist?.expiresAt || addOneCalendarYear(approvedAt);
    const year = new Date(approvedAt).getUTCFullYear();
    if (!artist) {
      const sequence = current.artists.filter((entry) => entry.id.startsWith(`AM-ARTIST-${year}-`)).length + 1;
      artist = {
        id: `AM-ARTIST-${year}-${String(sequence).padStart(4, '0')}`,
        cardNumber: '',
        active: true,
        approvedAt,
        applicationId: application.id,
        profile: {},
        works: [],
        certificates: []
      };
      current.artists.push(artist);
      application.artistId = artist.id;
    }
    artist.cardNumber = String(body.cardNumber || application.cardNumber || artist.cardNumber || `BM-${year}-${artist.id.slice(-4)}`).trim().slice(0, 40);
    artist.active = true;
    artist.approvedAt = approvedAt;
    artist.expiresAt = expiresAt;
    artist.applicationId = application.id;
    artist.profile = {
      displayName: clone(application.profile.displayName),
      city: clone(application.profile.city),
      specialty: clone(application.profile.specialty),
      bio: clone(application.profile.bio),
      exhibitionCount: safeCount(application.profile.exhibitionCount),
      socials: cleanSocials(application.profile.socials),
      portfolioUrl: application.profile.portfolioUrl,
      image: application.profile.image ? clone(application.profile.image) : null
    };
    const selectedWorks = new Set(Array.isArray(body.publishWorkIds) ? body.publishWorkIds : []);
    const selectedCertificates = new Set(Array.isArray(body.publishCertificateIds) ? body.publishCertificateIds : []);
    application.works.forEach((work) => { work.public = selectedWorks.has(work.id); });
    application.certificates.forEach((certificate) => { certificate.public = selectedCertificates.has(certificate.id); });
    artist.works = clone(application.works);
    artist.certificates = clone(application.certificates);
    application.status = 'approved';
    application.cardNumber = artist.cardNumber;
    application.approvedAt = approvedAt;
    application.expiresAt = expiresAt;
    save(current);
    return { application: clone(application), artist: clone(artist) };
  }

  function resolveArtist(current, requestId) {
    const id = String(requestId || '');
    let application = current.applications.find((entry) => entry.id === id || entry.artistId === id) || null;
    let artist = application?.artistId
      ? current.artists.find((entry) => entry.id === application.artistId) || null
      : current.artists.find((entry) => entry.id === id || entry.cardNumber === id) || null;
    if (!application && artist?.applicationId) application = current.applications.find((entry) => entry.id === artist.applicationId) || null;
    return { application, artist, requestId: application?.id || artist?.applicationId || artist?.id || '' };
  }

  function validArtistEditor(current, requestId, token) {
    const resolved = resolveArtist(current, requestId);
    if (!resolved.artist || !resolved.artist.active || (resolved.application && resolved.application.status !== 'approved')) return null;
    if (current.artistEditTokens?.[resolved.requestId] !== String(token || '')) return null;
    return resolved;
  }

  function createArtistEditLink(current, requestId) {
    const resolved = resolveArtist(current, requestId);
    if (!resolved.artist || !resolved.artist.active || (resolved.application && resolved.application.status !== 'approved')) {
      return { ok: false, error: 'artist-not-approved' };
    }
    const token = uuid().replace(/-/g, '') + uuid().replace(/-/g, '');
    current.artistEditTokens ||= {};
    current.artistEditTokens[resolved.requestId] = token;
    save(current);
    return { ok: true, requestId: resolved.requestId, token };
  }

  function artistEditor(current, requestId, token) {
    const resolved = validArtistEditor(current, requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const works = Array.isArray(resolved.artist.works) ? resolved.artist.works : [];
    const certificates = Array.isArray(resolved.artist.certificates) ? resolved.artist.certificates : [];
    const pendingEdit = (current.artistEdits || []).find((edit) => edit.requestId === resolved.requestId
      && ['uploading', 'pending', 'approving'].includes(edit.status));
    return {
      ok: true,
      requestId: resolved.requestId,
      cardNumber: resolved.artist.cardNumber || '',
      profile: {
        displayName: clone(resolved.artist.profile.displayName || { ar: '', en: '' }),
        city: clone(resolved.artist.profile.city || { ar: '', en: '' }),
        specialty: clone(resolved.artist.profile.specialty || { ar: '', en: '' }),
        bio: clone(resolved.artist.profile.bio || { ar: '', en: '' }),
        exhibitionCount: safeCount(resolved.artist.profile.exhibitionCount),
        socials: cleanSocials(resolved.artist.profile.socials)
      },
      counts: { works: works.length, certificates: certificates.length },
      limits: { maxItemsPerType: 500, maxNewWorks: Math.max(0, 500 - works.length), maxNewCertificates: Math.max(0, 500 - certificates.length) },
      pendingEdit: pendingEdit ? { changeId: pendingEdit.changeId, status: pendingEdit.status, submittedAt: pendingEdit.submittedAt } : null
    };
  }

  function startArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const changeId = String(body.changeId || '');
    const worksCount = Number(body.worksCount);
    const certificatesCount = Number(body.certificatesCount);
    const rawProfile = body.profile || {};
    const exhibitionCount = Number(rawProfile.exhibitionCount);
    const profile = { exhibitionCount };
    if (!/^[A-Za-z0-9-]{8,80}$/.test(changeId)
      || !Number.isSafeInteger(worksCount) || worksCount < 0 || worksCount > 500
      || !Number.isSafeInteger(certificatesCount) || certificatesCount < 0 || certificatesCount > 500
      || !Number.isSafeInteger(exhibitionCount) || exhibitionCount < 0 || exhibitionCount > 9999) {
      return { ok: false, error: 'بيانات التعديل أو عدد الأعمال والشهادات غير صالح.' };
    }
    const works = resolved.artist.works || [];
    const certificates = resolved.artist.certificates || [];
    if (works.length + worksCount > 500 || certificates.length + certificatesCount > 500) {
      return { ok: false, error: 'يمكن أن يحتوي الملف على 500 عمل و500 شهادة كحد أقصى.' };
    }
    current.artistEdits ||= [];
    const same = current.artistEdits.find((edit) => edit.changeId === changeId);
    if (same) {
      if (same.requestId === resolved.requestId && same.status === 'uploading'
        && JSON.stringify(same.profile) === JSON.stringify(profile)
        && same.expectedWorks === worksCount && same.expectedCertificates === certificatesCount) {
        return { ok: true, changeId, duplicate: true, expectedWorks: worksCount, expectedCertificates: certificatesCount };
      }
      return { ok: false, error: 'رقم التعديل مستخدم؛ أعد الإرسال بمعرّف جديد.' };
    }
    const active = current.artistEdits.find((edit) => edit.requestId === resolved.requestId
      && ['uploading', 'pending', 'approving'].includes(edit.status));
    if (active && active.status !== 'uploading') return { ok: false, error: 'يوجد تعديل آخر بانتظار مراجعة الإدارة.' };
    if (active) active.status = 'cancelled';
    current.artistEdits.push({
      id: changeId, changeId, requestId: resolved.requestId, artistId: resolved.artist.id,
      status: 'uploading', submittedAt: new Date().toISOString(), profile,
      baseWorks: works.length, baseCertificates: certificates.length,
      baseExhibitionCount: safeCount(resolved.artist.profile.exhibitionCount),
      expectedWorks: worksCount, expectedCertificates: certificatesCount,
      works: [], certificates: [], reviewNote: ''
    });
    save(current);
    return { ok: true, requestId: resolved.requestId, changeId, expectedWorks: worksCount, expectedCertificates: certificatesCount };
  }

  function appendArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    const kind = body.kind;
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    if (!['works', 'certificates'].includes(kind) || !Array.isArray(body.items) || !body.items.length || body.items.length > 4) {
      return { ok: false, error: 'حجم دفعة التعديل غير صالح.' };
    }
    const edit = current.artistEdits.find((item) => item.changeId === body.changeId && item.requestId === resolved.requestId && item.status === 'uploading');
    if (!edit) return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const expected = kind === 'works' ? edit.expectedWorks : edit.expectedCertificates;
    const target = kind === 'works' ? edit.works : edit.certificates;
    const existingOrders = new Set(target.map((item) => item.index));
    const incoming = new Set();
    const normalized = [];
    for (const item of body.items) {
      const index = Number(item?.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expected || incoming.has(index)) return { ok: false, error: 'ترتيب الملف غير صالح أو مكرر.' };
      incoming.add(index);
      const title = localized(item.title);
      const year = Number(item.year);
      const file = kind === 'works' ? item.image : item.file;
      const fileType = String(file?.type || '').split(';')[0];
      const imageOnly = ['image/jpeg', 'image/png', 'image/webp'].includes(fileType);
      if ((!title.ar && !title.en) || !Number.isSafeInteger(year) || year < 1900 || year > 2100
        || !file || typeof file.base64 !== 'string' || file.base64.length > 4 * Math.ceil(5 * 1024 * 1024 / 3)
        || (kind === 'works' && !imageOnly)
        || (kind === 'certificates' && ![...['image/jpeg', 'image/png', 'image/webp'], 'application/pdf'].includes(fileType))) {
        return { ok: false, error: 'بيانات الملف المرفق غير صالحة.' };
      }
      const storedFile = {
        id: uuid(),
        name: String(file.name || 'ملف').slice(0, 120),
        type: fileType,
        size: Math.floor(file.base64.length * 3 / 4),
        url: `data:${fileType};base64,${file.base64}`
      };
      if (kind === 'works') {
        const medium = localized(item.medium);
        if (!medium.ar && !medium.en) return { ok: false, error: 'الخامة أو التقنية مطلوبة للعمل.' };
        normalized.push({ index, id: uuid(), title, year: String(year), medium, description: localized(item.description), image: storedFile, file: storedFile, public: false });
      } else {
        const issuer = localized(item.issuer);
        if (!issuer.ar && !issuer.en) return { ok: false, error: 'جهة إصدار الشهادة مطلوبة.' };
        normalized.push({ index, id: uuid(), title, issuer, year: String(year), file: storedFile, public: false });
      }
    }
    normalized.forEach((item) => {
      if (existingOrders.has(item.index)) return;
      target.push(item);
      existingOrders.add(item.index);
    });
    save(current);
    return { ok: true, requestId: resolved.requestId, changeId: body.changeId, kind, saved: body.items.length };
  }

  function completeArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = current.artistEdits.find((item) => item.changeId === body.changeId && item.requestId === resolved.requestId && item.status === 'uploading');
    if (!edit) return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const complete = (items, expected) => items.length === expected
      && new Set(items.map((item) => item.index)).size === expected
      && Array.from({ length: expected }, (_, index) => items.some((item) => item.index === index));
    if (!complete(edit.works, edit.expectedWorks) || !complete(edit.certificates, edit.expectedCertificates)) return { ok: false, error: 'لم يكتمل رفع كل الملفات.' };
    edit.status = 'pending';
    save(current);
    return { ok: true, requestId: resolved.requestId, changeId: body.changeId, status: 'pending' };
  }

  function artistEditStatus(current, requestId, token, changeId) {
    const resolved = validArtistEditor(current, requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = current.artistEdits.find((item) => item.changeId === changeId && item.requestId === resolved.requestId);
    if (!edit) return { ok: true, requestId: resolved.requestId, changeId, status: 'missing' };
    return {
      ok: true, requestId: resolved.requestId, changeId, status: edit.status,
      expectedWorks: edit.expectedWorks, expectedCertificates: edit.expectedCertificates,
      savedWorks: edit.works.length, savedCertificates: edit.certificates.length
    };
  }

  function reviewArtistEdit(current, changeId, body) {
    const edit = current.artistEdits.find((item) => item.changeId === changeId);
    if (!edit || !['pending', 'approving'].includes(edit.status)
      || !['approve', 'reject'].includes(body.decision)
      || (body.decision === 'reject' && edit.status !== 'pending')) {
      return { ok: false, error: 'طلب التعديل غير موجود أو ليس بانتظار الموافقة.' };
    }
    edit.reviewNote = String(body.note || '').slice(0, 600);
    if (body.decision === 'reject') {
      edit.status = 'rejected';
      save(current);
      return { ok: true, changeId, requestId: edit.requestId, status: 'rejected' };
    }
    const artist = current.artists.find((item) => item.id === edit.artistId);
    const application = current.applications.find((item) => item.id === edit.requestId);
    if (!artist || (application && application.status !== 'approved')) return { ok: false, error: 'ملف الفنان غير معتمد أو غير موجود.' };
    const ownWorkIds = new Set(edit.works.map((work) => work.id));
    const ownCertificateIds = new Set(edit.certificates.map((certificate) => certificate.id));
    if (artist.works.filter((work) => !ownWorkIds.has(work.id)).length !== edit.baseWorks
      || artist.certificates.filter((certificate) => !ownCertificateIds.has(certificate.id)).length !== edit.baseCertificates) {
      return { ok: false, error: 'تغير عدد الأعمال أو الشهادات منذ إرسال التعديل.' };
    }
    edit.status = 'approving';
    save(current);
    const newWorks = edit.works.slice().sort((a, b) => a.index - b.index).map(({ index, ...work }) => ({
      ...clone(work), public: true, sourceEditId: changeId
    }));
    const newCertificates = edit.certificates.slice().sort((a, b) => a.index - b.index).map(({ index, ...certificate }) => ({
      ...clone(certificate), public: true, sourceEditId: changeId
    }));
    const artistWorkIds = new Set(artist.works.map((work) => work.id));
    const artistCertificateIds = new Set(artist.certificates.map((certificate) => certificate.id));
    newWorks.forEach((work) => { if (!artistWorkIds.has(work.id)) artist.works.push(clone(work)); });
    newCertificates.forEach((certificate) => { if (!artistCertificateIds.has(certificate.id)) artist.certificates.push(clone(certificate)); });
    artist.profile.exhibitionCount = edit.profile.exhibitionCount;
    if (application) {
      const appWorkIds = new Set(application.works.map((work) => work.id));
      const appCertificateIds = new Set(application.certificates.map((certificate) => certificate.id));
      application.profile.exhibitionCount = edit.profile.exhibitionCount;
      newWorks.forEach((work) => { if (!appWorkIds.has(work.id)) application.works.push(clone(work)); });
      newCertificates.forEach((certificate) => { if (!appCertificateIds.has(certificate.id)) application.certificates.push(clone(certificate)); });
    }
    edit.status = 'approved';
    save(current);
    return { ok: true, changeId, requestId: edit.requestId, status: 'approved' };
  }

  async function serveLocal(url, init) {
    const current = await state();
    const path = url.pathname;
    if (path === '/api/admin/dashboard') return jsonResponse(200, dashboard(current));
    if (path === '/api/artist-editor') {
      const result = artistEditor(current, url.searchParams.get('requestId') || '', url.searchParams.get('token') || '');
      return jsonResponse(result.ok ? 200 : 403, result);
    }
    if (path === '/api/artist-edit-status') {
      const result = artistEditStatus(current, url.searchParams.get('requestId') || '', url.searchParams.get('token') || '', url.searchParams.get('changeId') || '');
      return jsonResponse(result.ok ? 200 : 403, result);
    }
    if (path === '/api/public-profile') {
      const artist = publicProfile(current, url.searchParams.get('id') || '');
      return artist
        ? jsonResponse(200, { ok: true, artist })
        : jsonResponse(404, { ok: false, error: 'لا يوجد ملف عام بهذا الرقم، أو أن البطاقة موقوفة.' });
    }
    if (path === '/api/applications' && (!init || !init.method || init.method === 'POST')) {
      const body = init && init.body;
      if (!body || typeof body.entries !== 'function') return jsonResponse(400, { ok: false, error: 'تعذر قراءة بيانات الطلب.' });
      const application = await addApplication(current, body);
      return jsonResponse(201, { ok: true, applicationId: application.id });
    }
    if (path === '/api/admin/artist-edit-link' && init?.method === 'POST') {
      const body = JSON.parse(init.body || '{}');
      const result = createArtistEditLink(current, String(body.requestId || ''));
      return jsonResponse(result.ok ? 200 : 400, result);
    }
    if (path === '/api/artist-edits' && init?.method === 'POST') {
      const body = JSON.parse(init.body || '{}');
      let result;
      if (body.action === 'artist-edit-start') result = startArtistEdit(current, body);
      else if (body.action === 'artist-edit-append') result = appendArtistEdit(current, body);
      else if (body.action === 'artist-edit-complete') result = completeArtistEdit(current, body);
      else return jsonResponse(400, { ok: false, error: 'إجراء التعديل غير معروف.' });
      return jsonResponse(result.ok ? 200 : 400, result);
    }
    const applicationMatch = path.match(/^\/api\/admin\/applications\/([^/]+)$/);
    if (applicationMatch) {
      const body = init && init.body ? JSON.parse(init.body) : {};
      const result = review(current, decodeURIComponent(applicationMatch[1]), body || {});
      return result ? jsonResponse(200, { ok: true, ...result }) : jsonResponse(404, { ok: false, error: 'الطلب غير موجود.' });
    }
    const editReviewMatch = path.match(/^\/api\/admin\/artist-edits\/([^/]+)$/);
    if (editReviewMatch && init?.method === 'PATCH') {
      const body = JSON.parse(init.body || '{}');
      const result = reviewArtistEdit(current, decodeURIComponent(editReviewMatch[1]), body || {});
      return jsonResponse(result.ok ? 200 : 400, result);
    }
    const artistMatch = path.match(/^\/api\/admin\/artists\/([^/]+)$/);
    if (artistMatch) {
      const body = init && init.body ? JSON.parse(init.body) : {};
      const artist = current.artists.find((entry) => entry.id === decodeURIComponent(artistMatch[1]));
      if (!artist) return jsonResponse(404, { ok: false, error: 'ملف الفنان غير موجود.' });
      artist.active = Boolean(body.active);
      save(current);
      return jsonResponse(200, { ok: true, artist: clone(artist) });
    }
    return jsonResponse(404, { ok: false, error: 'واجهة API غير موجودة.' });
  }

  // A development server always answers on a port; GitHub Pages never does.
  const hostedWithoutServer = location.port === '';

  window.fetch = async function fetchWithStaticFallback(input, init) {
    const rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
    if (!rawUrl.startsWith('/api/')) return nativeFetch(input, init);
    if (hostedWithoutServer) return serveLocal(new URL(rawUrl, location.origin), init);
    try {
      const response = await nativeFetch(input, init);
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) return response;
    } catch {
      /* No server behind this origin: answer from the browser instead. */
    }
    const url = new URL(rawUrl, location.origin);
    try {
      return await serveLocal(url, init);
    } catch (error) {
      return jsonResponse(400, { ok: false, error: error instanceof Error ? error.message : 'تعذر حفظ الطلب.' });
    }
  };
})();
