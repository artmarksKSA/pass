/*
 * Static fallback for published pages without a backend.
 *
 * Every /api/... request is sent to the origin first. When there is no JSON API,
 * submissions and reviews are handled in the browser and saved to localStorage.
 * The local registry starts empty, and nothing leaves the device.
 */
(function () {
  'use strict';

  const script = document.currentScript;
  const scriptUrl = script && script.src ? new URL(script.src) : null;
  const siteBasePath = scriptUrl ? scriptUrl.pathname.replace(/assets\/js\/[^/]*$/, '') : '/';
  const siteRoot = scriptUrl ? `${scriptUrl.origin}${siteBasePath}` : `${location.origin}/`;
  window.__SITE_BASE__ = siteBasePath;

  const STORE_KEY = 'basamat.artist-registry.v1';
  const MAX_OPTIONAL_ITEMS_PER_TYPE = 500;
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

  function dateKey(value) {
    if (value == null || value === '') return '';
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }

  function nextArtistCardNumber(current) {
    let highest = 0;
    for (const entry of [...(current.artists || []), ...(current.applications || [])]) {
      const match = String(entry?.cardNumber || '').trim().match(/^AM-AP-(\d+)$/i);
      if (match) highest = Math.max(highest, Number(match[1]));
    }
    return `AM-AP-${String(highest + 1).padStart(4, '0')}`;
  }

  function isArtistExpired(artist) {
    const expiry = dateKey(artist?.expiresAt)
      || (dateKey(artist?.approvedAt) ? dateKey(addOneCalendarYear(artist.approvedAt)) : '');
    return Boolean(expiry && expiry <= new Date().toISOString().slice(0, 10));
  }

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

  const LEGACY_SAMPLE_CLEANUP_VERSION = 1;
  const LEGACY_SAMPLE_ARTIST_ID = 'AM-ARTIST-2026-0001';
  const LEGACY_SAMPLE_APPLICATION_ID = 'REQ-DEMO-001';

  function removeLegacySample(current) {
    if (Number(current.legacySampleCleanupVersion) >= LEGACY_SAMPLE_CLEANUP_VERSION) return false;
    current.artists = current.artists.filter((artist) => artist.id !== LEGACY_SAMPLE_ARTIST_ID);
    current.applications = current.applications.filter((application) => application.id !== LEGACY_SAMPLE_APPLICATION_ID
      && application.artistId !== LEGACY_SAMPLE_ARTIST_ID);
    current.artistEdits = current.artistEdits.filter((edit) => edit.artistId !== LEGACY_SAMPLE_ARTIST_ID
      && edit.requestId !== LEGACY_SAMPLE_ARTIST_ID && edit.requestId !== LEGACY_SAMPLE_APPLICATION_ID);
    delete current.artistEditTokens[LEGACY_SAMPLE_ARTIST_ID];
    delete current.artistEditTokens[LEGACY_SAMPLE_APPLICATION_ID];
    current.legacySampleCleanupVersion = LEGACY_SAMPLE_CLEANUP_VERSION;
    return true;
  }

  function emptyState() {
    return { applications: [], artists: [], artistEdits: [], artistEditTokens: {}, legacySampleCleanupVersion: LEGACY_SAMPLE_CLEANUP_VERSION };
  }

  function state() {
    if (!statePromise) {
      statePromise = Promise.resolve().then(() => {
        try {
          const stored = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
          if (stored && Array.isArray(stored.applications) && Array.isArray(stored.artists)) {
            const current = {
              ...stored,
              artistEdits: Array.isArray(stored.artistEdits) ? stored.artistEdits : [],
              artistEditTokens: stored.artistEditTokens && typeof stored.artistEditTokens === 'object' ? stored.artistEditTokens : {}
            };
            if (removeLegacySample(current)) save(current);
            return current;
          }
        } catch {
          /* Storage can be unavailable in private modes; local submissions still work in memory. */
        }
        return emptyState();
      });
    }
    return statePromise;
  }

  function save(current) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(current));
    } catch {
      /* Quota exceeded: keep this browser-local state in memory for this visit. */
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
    if (!artist || !artist.active || isArtistExpired(artist)) return null;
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
    const publicInterviews = (Array.isArray(artist.interviews) ? artist.interviews : []).filter(isPublishedEditItem);
    const publicReleases = (Array.isArray(artist.releases) ? artist.releases : []).filter(isPublishedEditItem);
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
        achievements: publicCertificates.length + publicInterviews.length + publicReleases.length,
        certificates: publicCertificates.length,
        interviews: publicInterviews.length,
        releases: publicReleases.length,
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
      })),
      interviews: publicInterviews.map((interview) => ({ id: interview.id, title: interview.title, url: interview.url })),
      releases: publicReleases.map((release) => ({ id: release.id, type: release.type, title: release.title, description: release.description, url: release.url || '' }))
    };
  }

  function safeCount(value) {
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : 0;
  }

  function cleanInterviewUrl(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 2048) return '';
    try {
      const url = new URL(value.trim());
      return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : '';
    } catch {
      return '';
    }
  }

  function cleanReleaseUrl(value) {
    if (value == null || value === '') return '';
    if (typeof value !== 'string' || value.trim().length > 2048) return null;
    if (!value.trim()) return '';
    try {
      const url = new URL(value.trim());
      return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  function cleanSocials(value) {
    const allowed = new Set(['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website', 'store', 'whatsapp', 'email']);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      const platform = String(item?.platform || '').trim().toLowerCase();
      if (!item || !allowed.has(platform)) return [];
      const raw = String(item.url || '').trim();
      if (platform === 'email') {
        const email = raw.replace(/^mailto:/i, '').trim().toLowerCase();
        if (email.length > 140 || !/^[a-z0-9][a-z0-9._%+-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)) return [];
        return [{ platform, url: `mailto:${email}` }];
      }
      try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return [];
        if (platform === 'whatsapp' && (url.hostname !== 'wa.me' || !/^\/\d{7,15}\/?$/.test(url.pathname) || url.search || url.hash)) return [];
        return [{ platform, url: url.href }];
      } catch {
        return [];
      }
    }).slice(0, 12);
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
    const interviewInputs = payload.interviews == null ? [] : payload.interviews;
    if (!Array.isArray(interviewInputs) || interviewInputs.length > 500) throw new Error('يمكن إرفاق 500 مقابلة كحد أقصى.');
    const interviews = interviewInputs.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`تحقق من بيانات المقابلة ${index + 1}.`);
      const title = localized(item.title);
      if (title.ar.length > 180 || title.en.length > 180 || (!title.ar && !title.en)) throw new Error('عنوان المقابلة مطلوب ويجب ألا يتجاوز 180 حرفًا.');
      const url = cleanInterviewUrl(item.url);
      if (!url) throw new Error('أدخل رابط مقابلة صحيحًا يبدأ بـ https://.');
      return { id: uuid(), title, url, public: false };
    });
    const releaseInputs = payload.releases == null ? [] : payload.releases;
    if (!Array.isArray(releaseInputs) || releaseInputs.length > 500) throw new Error('يمكن إضافة 500 إصدار كحد أقصى.');
    const releases = releaseInputs.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`تحقق من بيانات الإصدار ${index + 1}.`);
      const type = localized(item.type);
      const title = localized(item.title);
      const description = localized(item.description);
      const url = cleanReleaseUrl(item.url);
      if ((!type.ar && !type.en) || type.ar.length > 60 || type.en.length > 60
        || (!title.ar && !title.en) || title.ar.length > 120 || title.en.length > 120) {
        throw new Error('اكتب نوع الإصدار واسمه، بحد أقصى 60 و120 حرفًا على الترتيب.');
      }
      if ((!description.ar && !description.en) || description.ar.length > 300 || description.en.length > 300) {
        throw new Error('اكتب وصفًا مختصرًا للإصدار، بحد أقصى 300 حرف.');
      }
      if (url === null) throw new Error('أدخل رابط إصدار صحيحًا يبدأ بـ https://.');
      return { id: uuid(), type, title, description, url, public: false };
    });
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
      interviews,
      releases,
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
    if (action === 'publish_interviews') {
      const publishInterviewIds = body.publishInterviewIds;
      if (application.status !== 'approved' || !Array.isArray(publishInterviewIds)
        || publishInterviewIds.some((itemId) => typeof itemId !== 'string')
        || new Set(publishInterviewIds).size !== publishInterviewIds.length) return null;
      const known = new Set((application.interviews || []).map((interview) => interview.id));
      if (publishInterviewIds.some((itemId) => !known.has(itemId))) return null;
      const artist = current.artists.find((entry) => entry.id === application.artistId);
      if (!artist) return null;
      const selected = new Set(publishInterviewIds);
      (application.interviews || []).forEach((interview) => { interview.public = selected.has(interview.id); });
      artist.interviews = (artist.interviews || []).map((interview) => ({
        ...interview, public: selected.has(interview.id)
      }));
      save(current);
      return { application: clone(application), artist: clone(artist) };
    }
    application.reviewNote = String(body.reviewNote || '').slice(0, 600);
    if (action === 'needs_info') application.completionMessage = String(body.completionMessage || '').slice(0, 600);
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
        certificates: [],
        interviews: [],
        releases: []
      };
      current.artists.push(artist);
      application.artistId = artist.id;
    }
    artist.cardNumber = String(body.cardNumber || application.cardNumber || artist.cardNumber || nextArtistCardNumber(current)).trim().slice(0, 40);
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
    const defaultInterviewIds = (application.interviews || []).map((interview) => interview.id);
    const selectedInterviews = new Set(Object.prototype.hasOwnProperty.call(body, 'publishInterviewIds')
      ? (Array.isArray(body.publishInterviewIds) ? body.publishInterviewIds : [])
      : defaultInterviewIds);
    application.works.forEach((work) => { work.public = selectedWorks.has(work.id); });
    application.certificates.forEach((certificate) => { certificate.public = selectedCertificates.has(certificate.id); });
    (application.interviews || []).forEach((interview) => { interview.public = selectedInterviews.has(interview.id); });
    (application.releases || []).forEach((release) => { release.public = true; });
    artist.works = clone(application.works);
    artist.certificates = clone(application.certificates);
    artist.interviews = clone(application.interviews || []);
    artist.releases = clone(application.releases || []);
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
    const interviews = Array.isArray(resolved.artist.interviews) ? resolved.artist.interviews : [];
    const releases = Array.isArray(resolved.artist.releases) ? resolved.artist.releases : [];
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
      counts: { works: works.length, certificates: certificates.length, interviews: interviews.length, releases: releases.length },
      limits: {
        maxNewInterviews: Math.max(0, MAX_OPTIONAL_ITEMS_PER_TYPE - interviews.length),
        maxNewReleases: Math.max(0, MAX_OPTIONAL_ITEMS_PER_TYPE - releases.length)
      },
      pendingEdit: pendingEdit ? { changeId: pendingEdit.changeId, status: pendingEdit.status, submittedAt: pendingEdit.submittedAt } : null
    };
  }

  function startArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const changeId = String(body.changeId || '');
    const worksCount = Number(body.worksCount);
    const certificatesCount = Number(body.certificatesCount);
    const interviewsCount = Number(body.interviewsCount ?? 0);
    const releasesCount = Number(body.releasesCount ?? 0);
    const rawProfile = body.profile || {};
    const exhibitionCount = Number(rawProfile.exhibitionCount);
    const profile = { exhibitionCount };
    if (!/^[A-Za-z0-9-]{8,80}$/.test(changeId)
      || !Number.isSafeInteger(worksCount) || worksCount < 0
      || !Number.isSafeInteger(certificatesCount) || certificatesCount < 0
      || !Number.isSafeInteger(interviewsCount) || interviewsCount < 0 || interviewsCount > MAX_OPTIONAL_ITEMS_PER_TYPE
      || !Number.isSafeInteger(releasesCount) || releasesCount < 0 || releasesCount > MAX_OPTIONAL_ITEMS_PER_TYPE
      || !Number.isSafeInteger(exhibitionCount) || exhibitionCount < 0 || exhibitionCount > 9999) {
      return { ok: false, error: 'بيانات التعديل أو عدد الأعمال والشهادات غير صالح.' };
    }
    const works = resolved.artist.works || [];
    const certificates = resolved.artist.certificates || [];
    const interviews = resolved.artist.interviews || [];
    const releases = resolved.artist.releases || [];
    if (!Number.isSafeInteger(works.length + worksCount)
      || !Number.isSafeInteger(certificates.length + certificatesCount)
      || interviews.length + interviewsCount > MAX_OPTIONAL_ITEMS_PER_TYPE
      || releases.length + releasesCount > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return { ok: false, error: 'تجاوز عدد المشاركات الإعلامية أو الإصدارات الحد المسموح.' };
    }
    current.artistEdits ||= [];
    const same = current.artistEdits.find((edit) => edit.changeId === changeId);
    if (same) {
      if (same.requestId === resolved.requestId && same.status === 'uploading'
        && JSON.stringify(same.profile) === JSON.stringify(profile)
        && same.expectedWorks === worksCount && same.expectedCertificates === certificatesCount
        && (same.expectedInterviews || 0) === interviewsCount && (same.expectedReleases || 0) === releasesCount) {
        return { ok: true, changeId, duplicate: true, expectedWorks: worksCount, expectedCertificates: certificatesCount, expectedInterviews: interviewsCount, expectedReleases: releasesCount };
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
      baseWorks: works.length, baseCertificates: certificates.length, baseInterviews: interviews.length, baseReleases: releases.length,
      baseExhibitionCount: safeCount(resolved.artist.profile.exhibitionCount),
      expectedWorks: worksCount, expectedCertificates: certificatesCount, expectedInterviews: interviewsCount, expectedReleases: releasesCount,
      works: [], certificates: [], interviews: [], releases: [], reviewNote: ''
    });
    save(current);
    return { ok: true, requestId: resolved.requestId, changeId, expectedWorks: worksCount, expectedCertificates: certificatesCount, expectedInterviews: interviewsCount, expectedReleases: releasesCount };
  }

  function appendArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    const kind = body.kind;
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    if (!['works', 'certificates', 'interviews', 'releases'].includes(kind) || !Array.isArray(body.items) || !body.items.length || body.items.length > 4) {
      return { ok: false, error: 'حجم دفعة التعديل غير صالح.' };
    }
    const edit = current.artistEdits.find((item) => item.changeId === body.changeId && item.requestId === resolved.requestId && item.status === 'uploading');
    if (!edit) return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const expected = kind === 'works' ? edit.expectedWorks : kind === 'certificates' ? edit.expectedCertificates
      : kind === 'interviews' ? edit.expectedInterviews : edit.expectedReleases || 0;
    const target = kind === 'works' ? edit.works : kind === 'certificates' ? edit.certificates
      : kind === 'interviews' ? edit.interviews : (edit.releases ||= []);
    const existingOrders = new Set(target.map((item) => item.index));
    const incoming = new Set();
    const normalized = [];
    for (const item of body.items) {
      const index = Number(item?.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expected || incoming.has(index)) return { ok: false, error: 'ترتيب الملف غير صالح أو مكرر.' };
      incoming.add(index);
      const title = localized(item.title);
      if (!title.ar && !title.en) return { ok: false, error: 'عنوان العنصر مطلوب.' };
      if (kind === 'interviews') {
        const url = cleanInterviewUrl(item.url);
        if (!url || title.ar.length > 180 || title.en.length > 180) return { ok: false, error: 'بيانات المقابلة أو رابطها غير صالح.' };
        normalized.push({ index, id: uuid(), title, url, public: false });
        continue;
      }
      if (kind === 'releases') {
        const type = localized(item.type);
        const description = localized(item.description);
        const url = cleanReleaseUrl(item.url);
        if ((!type.ar && !type.en) || type.ar.length > 60 || type.en.length > 60
          || (!title.ar && !title.en) || title.ar.length > 120 || title.en.length > 120
          || (!description.ar && !description.en) || description.ar.length > 300 || description.en.length > 300 || url === null) {
          return { ok: false, error: 'بيانات الإصدار أو رابطه غير صالحة.' };
        }
        normalized.push({ index, id: uuid(), type, title, description, url, public: false });
        continue;
      }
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

  function cancelArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = (current.artistEdits || []).find((item) => item.changeId === body.changeId && item.requestId === resolved.requestId);
    if (!edit || !['pending', 'cancelled'].includes(edit.status)) return { ok: false, error: 'artist-edit-cancel-unavailable' };
    edit.status = 'cancelled';
    save(current);
    return { ok: true, requestId: resolved.requestId, changeId: body.changeId, status: 'cancelled' };
  }

  function completeArtistEdit(current, body) {
    const resolved = validArtistEditor(current, body.requestId, body.token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = current.artistEdits.find((item) => item.changeId === body.changeId && item.requestId === resolved.requestId && item.status === 'uploading');
    if (!edit) return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const complete = (items, expected) => {
      if (!Array.isArray(items) || !Number.isSafeInteger(expected) || expected < 0 || items.length !== expected) return false;
      const orders = new Set();
      for (const item of items) {
        const index = item?.index;
        if (!Number.isSafeInteger(index) || index < 0 || index >= expected || orders.has(index)) return false;
        orders.add(index);
      }
      return orders.size === expected;
    };
    if (!complete(edit.works, edit.expectedWorks) || !complete(edit.certificates, edit.expectedCertificates)
      || !complete(edit.interviews || [], edit.expectedInterviews || 0)
      || !complete(edit.releases || [], edit.expectedReleases || 0)) return { ok: false, error: 'لم يكتمل رفع كل العناصر.' };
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
      expectedInterviews: edit.expectedInterviews || 0, expectedReleases: edit.expectedReleases || 0,
      savedWorks: edit.works.length, savedCertificates: edit.certificates.length,
      savedInterviews: (edit.interviews || []).length, savedReleases: (edit.releases || []).length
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
    const ownInterviewIds = new Set((edit.interviews || []).map((interview) => interview.id));
    const ownReleaseIds = new Set((edit.releases || []).map((release) => release.id));
    if (body.publishInterviewIds !== undefined && !Array.isArray(body.publishInterviewIds)) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    const requestedInterviewIds = body.publishInterviewIds !== undefined
      ? body.publishInterviewIds
      : (edit.status === 'approving' ? (edit.publishInterviewIds || []) : []);
    if (!Array.isArray(requestedInterviewIds) || !requestedInterviewIds.every((id) => typeof id === 'string')
      || new Set(requestedInterviewIds).size !== requestedInterviewIds.length
      || requestedInterviewIds.some((id) => !ownInterviewIds.has(id))) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    const selectedInterviews = new Set(requestedInterviewIds);
    if (artist.works.filter((work) => !ownWorkIds.has(work.id)).length !== edit.baseWorks
      || artist.certificates.filter((certificate) => !ownCertificateIds.has(certificate.id)).length !== edit.baseCertificates
      || (artist.interviews || []).filter((interview) => !ownInterviewIds.has(interview.id)).length !== (edit.baseInterviews || 0)
      || (artist.releases || []).filter((release) => !ownReleaseIds.has(release.id)).length !== (edit.baseReleases || 0)) {
      return { ok: false, error: 'تغير عدد الأعمال أو الشهادات أو المقابلات أو الإصدارات منذ إرسال التعديل.' };
    }
    edit.publishInterviewIds = [...selectedInterviews];
    (edit.interviews || []).forEach((interview) => { interview.public = selectedInterviews.has(interview.id); });
    edit.status = 'approving';
    save(current);
    const newWorks = edit.works.slice().sort((a, b) => a.index - b.index).map(({ index, ...work }) => ({
      ...clone(work), public: true, sourceEditId: changeId
    }));
    const newCertificates = edit.certificates.slice().sort((a, b) => a.index - b.index).map(({ index, ...certificate }) => ({
      ...clone(certificate), public: true, sourceEditId: changeId
    }));
    const newInterviews = (edit.interviews || []).slice().sort((a, b) => a.index - b.index).map(({ index, ...interview }) => ({
      ...clone(interview), public: selectedInterviews.has(interview.id), sourceEditId: changeId
    }));
    const newReleases = (edit.releases || []).slice().sort((a, b) => a.index - b.index).map(({ index, ...release }) => ({
      ...clone(release), public: true, sourceEditId: changeId
    }));
    const artistWorkIds = new Set(artist.works.map((work) => work.id));
    const artistCertificateIds = new Set(artist.certificates.map((certificate) => certificate.id));
    const artistInterviewIds = new Set((artist.interviews || []).map((interview) => interview.id));
    const artistReleaseIds = new Set((artist.releases || []).map((release) => release.id));
    newWorks.forEach((work) => { if (!artistWorkIds.has(work.id)) artist.works.push(clone(work)); });
    newCertificates.forEach((certificate) => { if (!artistCertificateIds.has(certificate.id)) artist.certificates.push(clone(certificate)); });
    artist.interviews ||= [];
    newInterviews.forEach((interview) => { if (!artistInterviewIds.has(interview.id)) artist.interviews.push(clone(interview)); });
    artist.releases ||= [];
    newReleases.forEach((release) => { if (!artistReleaseIds.has(release.id)) artist.releases.push(clone(release)); });
    artist.profile.exhibitionCount = edit.profile.exhibitionCount;
    if (application) {
      const appWorkIds = new Set(application.works.map((work) => work.id));
      const appCertificateIds = new Set(application.certificates.map((certificate) => certificate.id));
      const appInterviewIds = new Set((application.interviews || []).map((interview) => interview.id));
      application.profile.exhibitionCount = edit.profile.exhibitionCount;
      newWorks.forEach((work) => { if (!appWorkIds.has(work.id)) application.works.push(clone(work)); });
      newCertificates.forEach((certificate) => { if (!appCertificateIds.has(certificate.id)) application.certificates.push(clone(certificate)); });
      application.interviews ||= [];
      newInterviews.forEach((interview) => { if (!appInterviewIds.has(interview.id)) application.interviews.push(clone(interview)); });
      const appReleaseIds = new Set((application.releases || []).map((release) => release.id));
      application.releases ||= [];
      newReleases.forEach((release) => { if (!appReleaseIds.has(release.id)) application.releases.push(clone(release)); });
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
    if (path === '/api/application-drafts' || path === '/api/application-draft-files') {
      return jsonResponse(503, { ok: false, error: 'application-draft-service-unavailable' });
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
      if (body.action === 'artist-edit-cancel') result = cancelArtistEdit(current, body);
      else if (body.action === 'artist-edit-start') result = startArtistEdit(current, body);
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

  void state();
})();
