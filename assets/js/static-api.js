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
          if (stored && Array.isArray(stored.applications) && Array.isArray(stored.artists)) return stored;
        } catch {
          /* Storage can be unavailable in private modes; the demo still works in memory. */
        }
        return { applications: clone(seed.applications || []), artists: clone(seed.artists || []) };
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
      artists: current.artists.map(decorate)
    };
  }

  function publicProfile(current, id) {
    const artist = current.artists.find((entry) => entry.id === id || entry.cardNumber === id);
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

    const approvedAt = new Date().toISOString();
    const year = new Date(approvedAt).getUTCFullYear();
    let artist = application.artistId ? current.artists.find((entry) => entry.id === application.artistId) : null;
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
    save(current);
    return { application: clone(application), artist: clone(artist) };
  }

  async function serveLocal(url, init) {
    const current = await state();
    const path = url.pathname;
    if (path === '/api/admin/dashboard') return jsonResponse(200, dashboard(current));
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
    const applicationMatch = path.match(/^\/api\/admin\/applications\/([^/]+)$/);
    if (applicationMatch) {
      const body = init && init.body ? JSON.parse(init.body) : {};
      const result = review(current, decodeURIComponent(applicationMatch[1]), body || {});
      return result ? jsonResponse(200, { ok: true, ...result }) : jsonResponse(404, { ok: false, error: 'الطلب غير موجود.' });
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
