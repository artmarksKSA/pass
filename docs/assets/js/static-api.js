/*
 * Static API for the published demo (GitHub Pages).
 *
 * The repository ships a small Node server for local development. On GitHub Pages
 * there is no server, so this script answers the same four endpoints from the
 * browser's localStorage: the artist submits an application, the admin reviews it,
 * and the public profile renders the approved artist. Nothing leaves the device.
 */
(function () {
  'use strict';

  const script = document.currentScript;
  const scriptUrl = script && script.src ? new URL(script.src) : null;
  const siteBasePath = scriptUrl ? scriptUrl.pathname.replace(/assets\/js\/[^/]*$/, '') : '/';
  const siteRoot = scriptUrl ? scriptUrl.origin + siteBasePath : `${location.origin}/`;
  window.__SITE_BASE__ = siteBasePath;

  const STORE_KEY = 'basamat.artist-registry.v1';
  const seed = window.__SEED__ && Array.isArray(window.__SEED__.applications) ? window.__SEED__ : { applications: [], artists: [] };
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);

  function assetUrl(value) {
    return typeof value === 'string' && value.startsWith('/assets/') ? `${siteRoot}${value.slice(1)}` : value;
  }

  function fileUrl(file) {
    if (!file || typeof file.url !== 'string') return '';
    if (file.url.startsWith('data:')) return file.url;
    return assetUrl(file.url);
  }

  function loadState() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (stored && Array.isArray(stored.applications) && Array.isArray(stored.artists)) return stored;
    } catch {
      /* Storage can be unavailable in private modes; the demo still works in memory. */
    }
    return { applications: clone(seed.applications || []), artists: clone(seed.artists || []) };
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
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

  function dashboard() {
    return {
      ok: true,
      mode: 'static',
      applications: state.applications.map((application) => ({
        ...clone(application),
        profile: { ...clone(application.profile), image: application.profile.image ? { ...application.profile.image, url: fileUrl(application.profile.image) } : null },
        works: application.works.map((work) => ({ ...clone(work), file: work.file ? { ...work.file, url: fileUrl(work.file) } : work.file })),
        certificates: application.certificates.map((certificate) => ({ ...clone(certificate), file: certificate.file ? { ...certificate.file, url: fileUrl(certificate.file) } : certificate.file }))
      })),
      artists: state.artists.map((artist) => ({
        ...clone(artist),
        profile: { ...clone(artist.profile), image: artist.profile.image ? { ...artist.profile.image, url: fileUrl(artist.profile.image) } : null },
        works: artist.works.map((work) => ({ ...clone(work), file: work.file ? { ...work.file, url: fileUrl(work.file) } : work.file })),
        certificates: artist.certificates.map((certificate) => ({ ...clone(certificate), file: certificate.file ? { ...certificate.file, url: fileUrl(certificate.file) } : certificate.file }))
      }))
    };
  }

  function publicProfile(id) {
    const artist = state.artists.find((entry) => entry.id === id || entry.cardNumber === id);
    if (!artist || !artist.active) return null;
    return {
      id: artist.id,
      cardNumber: artist.cardNumber,
      displayName: artist.profile.displayName,
      city: artist.profile.city,
      specialty: artist.profile.specialty,
      bio: artist.profile.bio,
      imageUrl: artist.profile.image ? fileUrl(artist.profile.image) : '',
      socials: artist.profile.portfolioUrl ? [{ label: { ar: 'موقع الفنان', en: 'Artist website' }, url: artist.profile.portfolioUrl }] : [],
      works: artist.works.filter((work) => work.public).map((work) => ({
        id: work.id,
        title: work.title,
        year: work.year,
        medium: work.medium,
        description: work.description,
        imageUrl: work.file ? fileUrl(work.file) : ''
      })),
      certificates: artist.certificates.filter((certificate) => certificate.public).map((certificate) => ({
        id: certificate.id,
        title: certificate.title,
        issuer: certificate.issuer,
        year: certificate.year,
        fileUrl: certificate.file ? fileUrl(certificate.file) : ''
      }))
    };
  }

  function localized(value, fallback = '') {
    if (typeof value === 'string') return { ar: value.trim(), en: value.trim() };
    if (value && typeof value === 'object') return { ar: String(value.ar || '').trim(), en: String(value.en || '').trim() };
    return { ar: fallback, en: fallback };
  }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('تعذر قراءة الملف المرفق.'));
      reader.readAsDataURL(file);
    });
  }

  async function buildApplication(form) {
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
    for (const [index, item] of (payload.works || []).entries()) {
      works.push({
        id: uuid(),
        title: localized(item.title),
        year: String(item.year || '').trim(),
        medium: localized(item.medium),
        description: localized(item.description),
        file: await takeFile(item.fileField, 'work'),
        public: false
      });
      void index;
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
    const sequence = state.applications.filter((entry) => entry.id.startsWith(`REQ-${year}-`)).length + 1;
    const application = {
      id: `REQ-${year}-${String(sequence).padStart(4, '0')}`,
      submittedAt: new Date().toISOString(),
      status: 'pending',
      profile: {
        displayName: localized(profile.displayName),
        city: localized(profile.city),
        specialty: localized(profile.specialty),
        bio: localized(profile.bio),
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
    state.applications.unshift(application);
    saveState();
    return application;
  }

  function reviewApplication(id, body) {
    const application = state.applications.find((entry) => entry.id === id);
    if (!application) return null;
    const action = String(body.action || '');
    application.reviewNote = String(body.reviewNote || '').slice(0, 600);
    if (action === 'save_note') return { application: clone(application), artist: null };
    if (['in_review', 'needs_info', 'rejected'].includes(action)) {
      application.status = action;
      saveState();
      return { application: clone(application), artist: null };
    }
    if (action !== 'approve') return null;

    const approvedAt = new Date().toISOString();
    const year = new Date(approvedAt).getUTCFullYear();
    let artist = application.artistId ? state.artists.find((entry) => entry.id === application.artistId) : null;
    if (!artist) {
      const sequence = state.artists.filter((entry) => entry.id.startsWith(`AM-ARTIST-${year}-`)).length + 1;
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
      state.artists.push(artist);
      application.artistId = artist.id;
    }
    const suffix = artist.id.slice(-4);
    artist.cardNumber = String(body.cardNumber || application.cardNumber || artist.cardNumber || `BM-${year}-${suffix}`).trim().slice(0, 40);
    artist.active = true;
    artist.approvedAt = approvedAt;
    artist.applicationId = application.id;
    artist.profile = {
      displayName: clone(application.profile.displayName),
      city: clone(application.profile.city),
      specialty: clone(application.profile.specialty),
      bio: clone(application.profile.bio),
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
    saveState();
    return { application: clone(application), artist: clone(artist) };
  }

  const nativeFetch = window.fetch.bind(window);

  window.fetch = async function fetchWithStaticApi(input, init) {
    const rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
    if (!rawUrl.startsWith('/api/')) return nativeFetch(input, init);
    const url = new URL(rawUrl, location.origin);
    const path = url.pathname;

    try {
      if (path === '/api/admin/dashboard') return jsonResponse(200, dashboard());
      if (path === '/api/public-profile') {
        const artist = publicProfile(url.searchParams.get('id') || '');
        return artist
          ? jsonResponse(200, { ok: true, artist })
          : jsonResponse(404, { ok: false, error: 'لا يوجد ملف عام بهذا الرقم، أو أن البطاقة موقوفة.' });
      }
      if (path === '/api/applications' && (!init || !init.method || init.method === 'POST')) {
        const body = init && init.body;
        if (!body || typeof body.entries !== 'function') return jsonResponse(400, { ok: false, error: 'تعذر قراءة بيانات الطلب.' });
        const application = await buildApplication(body);
        return jsonResponse(201, { ok: true, applicationId: application.id });
      }
      const review = path.match(/^\/api\/admin\/applications\/([^/]+)$/);
      if (review) {
        const body = init && init.body ? JSON.parse(init.body) : {};
        const result = reviewApplication(decodeURIComponent(review[1]), body || {});
        return result ? jsonResponse(200, { ok: true, ...result }) : jsonResponse(404, { ok: false, error: 'الطلب غير موجود.' });
      }
      const artist = path.match(/^\/api\/admin\/artists\/([^/]+)$/);
      if (artist) {
        const body = init && init.body ? JSON.parse(init.body) : {};
        const entry = state.artists.find((item) => item.id === decodeURIComponent(artist[1]));
        if (!entry) return jsonResponse(404, { ok: false, error: 'ملف الفنان غير موجود.' });
        entry.active = Boolean(body.active);
        saveState();
        return jsonResponse(200, { ok: true, artist: clone(entry) });
      }
      return jsonResponse(404, { ok: false, error: 'واجهة API غير موجودة.' });
    } catch (error) {
      return jsonResponse(400, { ok: false, error: error instanceof Error ? error.message : 'تعذر حفظ الطلب.' });
    }
  };
})();
