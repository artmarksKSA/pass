import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const seedPath = fileURLToPath(new URL('../data/demo-registry.json', import.meta.url));
const seedData = JSON.parse(readFileSync(seedPath, 'utf8'));
const clone = (value) => structuredClone(value);
const reviewStatuses = new Set(['in_review', 'needs_info', 'rejected']);

function safeCount(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : 0;
}

function addOneCalendarYear(value) {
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
}

function cleanSocials(value) {
  const allowed = new Set(['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website']);
  if (!Array.isArray(value)) return [];
  const socials = [];
  for (const item of value) {
    if (!item || !allowed.has(item.platform)) continue;
    const url = cleanPortfolioUrl(item.url);
    if (url) socials.push({ platform: item.platform, url });
  }
  return socials;
}

function cleanPortfolioUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function cleanLocalized(value, maxLength) {
  if (typeof value === 'string') {
    const text = value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
    return { ar: text, en: text };
  }
  const pair = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    ar: String(pair.ar || '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength),
    en: String(pair.en || '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength)
  };
}

function cleanArtistEditProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const exhibitionCount = Number(value.exhibitionCount);
  if (!Number.isSafeInteger(exhibitionCount) || exhibitionCount < 0 || exhibitionCount > 9999) return null;
  return { exhibitionCount };
}

export function createMockStore(seed = seedData) {
  const state = clone(seed);
  const artistEditTokens = new Map();
  const artistEdits = [];

  function resolveArtist(requestId) {
    const id = String(requestId || '');
    let application = state.applications.find((entry) => entry.id === id || entry.artistId === id) || null;
    let artist = application?.artistId
      ? state.artists.find((entry) => entry.id === application.artistId) || null
      : state.artists.find((entry) => entry.id === id || entry.cardNumber === id) || null;
    if (!application && artist?.applicationId) {
      application = state.applications.find((entry) => entry.id === artist.applicationId) || null;
    }
    const canonicalRequestId = application?.id || artist?.applicationId || artist?.id || '';
    return { application, artist, requestId: canonicalRequestId };
  }

  function validArtistEditToken(requestId, token) {
    const resolved = resolveArtist(requestId);
    if (!resolved.artist || !resolved.artist.active) return null;
    if (resolved.application && resolved.application.status !== 'approved') return null;
    if (artistEditTokens.get(resolved.requestId) !== String(token || '')) return null;
    return resolved;
  }

  function getApplication(id) {
    const application = state.applications.find((entry) => entry.id === id);
    return application ? clone(application) : null;
  }

  function getDashboard() {
    return {
      mode: 'mock',
      applications: clone(state.applications),
      artists: clone(state.artists),
      pendingEdits: clone(artistEdits.filter((edit) => ['pending', 'approving'].includes(edit.status)))
    };
  }

  function isPublishedEditItem(item) {
    if (!item?.public) return false;
    if (!item.sourceEditId) return true;
    return artistEdits.some((edit) => edit.changeId === item.sourceEditId && edit.status === 'approved');
  }

  function addApplication({ profile, contact, works, certificates, submittedAt = new Date().toISOString() }) {
    const year = new Date(submittedAt).getUTCFullYear();
    const sequence = state.applications.filter((entry) => entry.id.startsWith(`REQ-${year}-`)).length + 1;
    const application = {
      id: `REQ-${year}-${String(sequence).padStart(4, '0')}`,
      submittedAt,
      status: 'pending',
      profile: {
        displayName: profile.displayName,
        city: profile.city,
        specialty: profile.specialty,
        bio: profile.bio,
        exhibitionCount: safeCount(profile.exhibitionCount),
        socials: cleanSocials(profile.socials),
        image: profile.image ? clone(profile.image) : null
      },
      contact: { email: contact.email, phone: contact.phone },
      works: clone(works),
      certificates: clone(certificates),
      reviewNote: '',
      artistId: null,
      cardNumber: ''
    };
    state.applications.unshift(application);
    return clone(application);
  }

  function reviewApplication(id, { action, reviewNote = '', cardNumber = '', publishWorkIds = [], publishCertificateIds = [] }) {
    const application = state.applications.find((entry) => entry.id === id);
    if (!application) return null;
    application.reviewNote = String(reviewNote).slice(0, 600);

    if (action === 'save_note') return { application: clone(application), artist: null };
    if (reviewStatuses.has(action)) {
      application.status = action;
      return { application: clone(application), artist: null };
    }
    if (action !== 'approve') return null;

    let artist = application.artistId ? state.artists.find((entry) => entry.id === application.artistId) : null;
    const approvedAt = application.approvedAt || artist?.approvedAt || new Date().toISOString();
    const expiresAt = application.expiresAt || artist?.expiresAt || addOneCalendarYear(approvedAt);
    const year = new Date(approvedAt).getUTCFullYear();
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
    artist.cardNumber = String(cardNumber || application.cardNumber || artist.cardNumber || `BM-${year}-${suffix}`).trim().slice(0, 40);
    artist.active = true;
    artist.approvedAt = approvedAt;
    artist.expiresAt = expiresAt;
    artist.applicationId = application.id;
    artist.profile = {
      displayName: application.profile.displayName,
      city: application.profile.city,
      specialty: application.profile.specialty,
      bio: application.profile.bio,
      exhibitionCount: safeCount(application.profile.exhibitionCount),
      socials: cleanSocials(application.profile.socials),
      image: application.profile.image ? clone(application.profile.image) : null
    };
    const selectedWorks = new Set(Array.isArray(publishWorkIds) ? publishWorkIds : []);
    const selectedCertificates = new Set(Array.isArray(publishCertificateIds) ? publishCertificateIds : []);
    application.works.forEach((work) => { work.public = selectedWorks.has(work.id); });
    application.certificates.forEach((certificate) => { certificate.public = selectedCertificates.has(certificate.id); });
    artist.works = clone(application.works);
    artist.certificates = clone(application.certificates);
    application.status = 'approved';
    application.cardNumber = artist.cardNumber;
    application.approvedAt = approvedAt;
    application.expiresAt = expiresAt;
    return { application: clone(application), artist: clone(artist) };
  }

  function createArtistEditLink(requestId) {
    const resolved = resolveArtist(requestId);
    if (!resolved.artist || !resolved.artist.active
      || (resolved.application && resolved.application.status !== 'approved')) {
      return { ok: false, error: 'artist-not-approved' };
    }
    const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
    artistEditTokens.set(resolved.requestId, token);
    return { ok: true, requestId: resolved.requestId, token };
  }

  function getArtistEditor(requestId, token) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const works = Array.isArray(resolved.artist.works) ? resolved.artist.works : [];
    const certificates = Array.isArray(resolved.artist.certificates) ? resolved.artist.certificates : [];
    const pendingEdit = artistEdits.find((edit) => edit.requestId === resolved.requestId
      && ['uploading', 'pending', 'approving'].includes(edit.status)) || null;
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
      limits: {
        maxItemsPerType: 500,
        maxNewWorks: Math.max(0, 500 - works.length),
        maxNewCertificates: Math.max(0, 500 - certificates.length)
      },
      pendingEdit: pendingEdit ? {
        changeId: pendingEdit.changeId,
        status: pendingEdit.status,
        submittedAt: pendingEdit.submittedAt
      } : null
    };
  }

  function startArtistEdit({ requestId, token, changeId, profile, worksCount, certificatesCount }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    if (!/^[A-Za-z0-9-]{8,80}$/.test(String(changeId || ''))) return { ok: false, error: 'artist-edit-change-invalid' };
    const expectedWorks = Number(worksCount);
    const expectedCertificates = Number(certificatesCount);
    const cleanedProfile = cleanArtistEditProfile(profile);
    if (!cleanedProfile || !Number.isSafeInteger(expectedWorks) || expectedWorks < 0 || expectedWorks > 500
      || !Number.isSafeInteger(expectedCertificates) || expectedCertificates < 0 || expectedCertificates > 500) {
      return { ok: false, error: 'بيانات التعديل أو عدد الأعمال والشهادات غير صالح.' };
    }
    const currentWorks = Array.isArray(resolved.artist.works) ? resolved.artist.works.length : 0;
    const currentCertificates = Array.isArray(resolved.artist.certificates) ? resolved.artist.certificates.length : 0;
    if (currentWorks + expectedWorks > 500 || currentCertificates + expectedCertificates > 500) {
      return { ok: false, error: 'يمكن أن يحتوي الملف على 500 عمل و500 شهادة كحد أقصى.' };
    }
    const sameEdit = artistEdits.find((edit) => edit.changeId === changeId);
    if (sameEdit) {
      if (sameEdit.requestId === resolved.requestId && sameEdit.status === 'uploading'
        && JSON.stringify(sameEdit.profile) === JSON.stringify(cleanedProfile)
        && sameEdit.expectedWorks === expectedWorks && sameEdit.expectedCertificates === expectedCertificates) {
        return { ok: true, changeId, duplicate: true, expectedWorks, expectedCertificates };
      }
      return { ok: false, error: 'رقم التعديل مستخدم أو أن بيانات المحاولة اختلفت؛ أعد الإرسال بمعرّف جديد.' };
    }
    const activeEdit = artistEdits.find((edit) => edit.requestId === resolved.requestId
      && ['uploading', 'pending', 'approving'].includes(edit.status));
    if (activeEdit && activeEdit.status !== 'uploading') return { ok: false, error: 'يوجد تعديل آخر بانتظار مراجعة الإدارة.' };
    if (activeEdit) {
      activeEdit.status = 'cancelled';
      activeEdit.reviewNote = 'استُبدلت محاولة رفع غير مكتملة.';
    }
    artistEdits.push({
      id: changeId,
      changeId,
      requestId: resolved.requestId,
      artistId: resolved.artist.id,
      status: 'uploading',
      submittedAt: new Date().toISOString(),
      profile: cleanedProfile,
      baseWorks: currentWorks,
      baseCertificates: currentCertificates,
      baseExhibitionCount: safeCount(resolved.artist.profile.exhibitionCount),
      expectedWorks,
      expectedCertificates,
      works: [],
      certificates: [],
      reviewNote: ''
    });
    return { ok: true, requestId: resolved.requestId, changeId, expectedWorks, expectedCertificates };
  }

  function appendArtistEditItems({ requestId, token, changeId, kind, items }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    if (!['works', 'certificates'].includes(kind) || !Array.isArray(items) || !items.length || items.length > 4) {
      return { ok: false, error: 'حجم دفعة التعديل غير صالح.' };
    }
    const edit = artistEdits.find((entry) => entry.changeId === changeId && entry.requestId === resolved.requestId);
    if (!edit || edit.status !== 'uploading') return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const expected = kind === 'works' ? edit.expectedWorks : edit.expectedCertificates;
    const target = kind === 'works' ? edit.works : edit.certificates;
    const existingOrders = new Set(target.map((item) => item.index));
    const incoming = new Set();
    const normalized = [];
    for (const item of items) {
      const index = Number(item?.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expected || incoming.has(index)) {
        return { ok: false, error: 'ترتيب الملف غير صالح أو مكرر.' };
      }
      incoming.add(index);
      const title = cleanLocalized(item.title, 120);
      const year = Number(item.year);
      if ((!title.ar && !title.en) || !Number.isSafeInteger(year) || year < 1900 || year > 2100) {
        return { ok: false, error: 'أكمل عنوان الملف وسنته.' };
      }
      const file = kind === 'works' ? item.image : item.file;
      if (!file || typeof file.url !== 'string') return { ok: false, error: 'تعذر حفظ ملف التعديل.' };
      if (kind === 'works') {
        const medium = cleanLocalized(item.medium, 120);
        if (!medium.ar && !medium.en) return { ok: false, error: 'الخامة أو التقنية مطلوبة للعمل.' };
        normalized.push({
          index,
          id: randomUUID(),
          title,
          year: String(year),
          medium,
          description: cleanLocalized(item.description, 500),
          file: clone(file),
          public: false
        });
      } else {
        const issuer = cleanLocalized(item.issuer, 120);
        if (!issuer.ar && !issuer.en) return { ok: false, error: 'جهة إصدار الشهادة مطلوبة.' };
        normalized.push({
          index,
          id: randomUUID(),
          title,
          issuer,
          year: String(year),
          file: clone(file),
          public: false
        });
      }
    }
    normalized.forEach((item) => {
      if (existingOrders.has(item.index)) return;
      target.push(item);
      existingOrders.add(item.index);
    });
    return { ok: true, requestId: resolved.requestId, changeId, kind, saved: items.length };
  }

  function completeArtistEdit({ requestId, token, changeId }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = artistEdits.find((entry) => entry.changeId === changeId && entry.requestId === resolved.requestId);
    if (!edit || edit.status !== 'uploading') return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const isComplete = (items, expected) => items.length === expected
      && new Set(items.map((item) => item.index)).size === expected
      && Array.from({ length: expected }, (_, index) => index).every((index) => items.some((item) => item.index === index));
    if (!isComplete(edit.works, edit.expectedWorks) || !isComplete(edit.certificates, edit.expectedCertificates)) {
      return { ok: false, error: 'لم يكتمل رفع كل الملفات.' };
    }
    edit.status = 'pending';
    return { ok: true, requestId: resolved.requestId, changeId, status: 'pending' };
  }

  function getArtistEditStatus(requestId, token, changeId) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = artistEdits.find((entry) => entry.changeId === changeId && entry.requestId === resolved.requestId);
    if (!edit) return { ok: true, requestId: resolved.requestId, changeId, status: 'missing' };
    return {
      ok: true,
      requestId: resolved.requestId,
      changeId,
      status: edit.status,
      expectedWorks: edit.expectedWorks,
      expectedCertificates: edit.expectedCertificates,
      savedWorks: edit.works.length,
      savedCertificates: edit.certificates.length
    };
  }

  function reviewArtistEdit(changeId, { decision, note = '' } = {}) {
    const edit = artistEdits.find((entry) => entry.changeId === changeId);
    if (!edit || !['pending', 'approving'].includes(edit.status)) return { ok: false, error: 'طلب التعديل غير موجود أو ليس بانتظار الموافقة.' };
    if (!['approve', 'reject'].includes(decision) || (decision === 'reject' && edit.status !== 'pending')) {
      return { ok: false, error: 'قرار التعديل غير صالح.' };
    }
    edit.reviewNote = String(note).slice(0, 600);
    if (decision === 'reject') {
      edit.status = 'rejected';
      return { ok: true, changeId, requestId: edit.requestId, status: 'rejected' };
    }
    const artist = state.artists.find((entry) => entry.id === edit.artistId);
    const application = state.applications.find((entry) => entry.id === edit.requestId) || null;
    if (!artist || (application && application.status !== 'approved')) return { ok: false, error: 'ملف الفنان غير معتمد أو غير موجود.' };
    const ownWorkIds = new Set(edit.works.map((work) => work.id));
    const ownCertificateIds = new Set(edit.certificates.map((certificate) => certificate.id));
    const baseWorks = artist.works.filter((work) => !ownWorkIds.has(work.id)).length;
    const baseCertificates = artist.certificates.filter((certificate) => !ownCertificateIds.has(certificate.id)).length;
    if (baseWorks !== edit.baseWorks || baseCertificates !== edit.baseCertificates) {
      return { ok: false, error: 'تغير عدد الأعمال أو الشهادات منذ إرسال التعديل؛ أعد المراجعة.' };
    }
    edit.status = 'approving';
    const newWorks = edit.works.slice().sort((a, b) => a.index - b.index).map((work) => ({
      ...clone(work), public: true, sourceEditId: changeId
    }));
    const newCertificates = edit.certificates.slice().sort((a, b) => a.index - b.index).map((certificate) => ({
      ...clone(certificate), public: true, sourceEditId: changeId
    }));
    const artistWorkIds = new Set(artist.works.map((work) => work.id));
    const artistCertificateIds = new Set(artist.certificates.map((certificate) => certificate.id));
    newWorks.forEach(({ index, ...work }) => {
      if (!artistWorkIds.has(work.id)) artist.works.push(work);
    });
    newCertificates.forEach(({ index, ...certificate }) => {
      if (!artistCertificateIds.has(certificate.id)) artist.certificates.push(certificate);
    });
    artist.profile.exhibitionCount = edit.profile.exhibitionCount;
    if (application) {
      const appWorkIds = new Set(application.works.map((work) => work.id));
      const appCertificateIds = new Set(application.certificates.map((certificate) => certificate.id));
      application.profile.exhibitionCount = edit.profile.exhibitionCount;
      newWorks.forEach((work) => { if (!appWorkIds.has(work.id)) application.works.push(clone(work)); });
      newCertificates.forEach((certificate) => { if (!appCertificateIds.has(certificate.id)) application.certificates.push(clone(certificate)); });
    }
    edit.status = 'approved';
    return { ok: true, changeId, requestId: edit.requestId, status: 'approved' };
  }

  function setArtistActive(id, active) {
    const artist = state.artists.find((entry) => entry.id === id);
    if (!artist) return null;
    artist.active = Boolean(active);
    return clone(artist);
  }

  function getPublicProfile(id) {
    const artist = state.artists.find((entry) => entry.id === id || entry.cardNumber === id);
    if (!artist || !artist.active) return null;
    const toPublicFileUrl = (file) => {
      if (!file) return '';
      if (typeof file.url === 'string' && file.url.startsWith('/assets/demo/')) return file.url;
      return file.id ? `/api/public/media/${encodeURIComponent(file.id)}` : '';
    };
    const publicWorks = (Array.isArray(artist.works) ? artist.works : []).filter(isPublishedEditItem);
    const publicCertificates = (Array.isArray(artist.certificates) ? artist.certificates : []).filter(isPublishedEditItem);
    const interruptedEdit = artistEdits.find((edit) => edit.artistId === artist.id && edit.status === 'approving');
    const exhibitions = safeCount(interruptedEdit?.baseExhibitionCount ?? artist.profile.exhibitionCount);
    return {
      id: artist.id,
      cardNumber: artist.cardNumber,
      approvedAt: artist.approvedAt || '',
      expiresAt: artist.expiresAt || (artist.approvedAt ? addOneCalendarYear(artist.approvedAt) : ''),
      displayName: artist.profile.displayName,
      city: artist.profile.city,
      specialty: artist.profile.specialty,
      bio: artist.profile.bio,
      imageUrl: artist.profile.image ? toPublicFileUrl(artist.profile.image) : '',
      socials: Array.isArray(artist.profile.socials) ? artist.profile.socials : [],
      stats: {
        works: publicWorks.length,
        achievements: publicCertificates.length,
        certificates: publicCertificates.length,
        exhibitions
      },
      works: publicWorks.map((work) => ({
        id: work.id,
        title: work.title,
        year: work.year,
        medium: work.medium,
        description: work.description,
        imageUrl: toPublicFileUrl(work.file)
      })),
      certificates: publicCertificates.map((certificate) => ({
        id: certificate.id,
        title: certificate.title,
        issuer: certificate.issuer,
        year: certificate.year
      }))
    };
  }

  function isPublicFile(id) {
    return state.artists.some((artist) => {
      if (!artist.active) return false;
      if (artist.profile.image?.id === id) return true;
      return artist.works.filter(isPublishedEditItem).some((item) => item.file?.id === id);
    });
  }

  return {
    getApplication,
    getDashboard,
    addApplication,
    reviewApplication,
    createArtistEditLink,
    getArtistEditor,
    startArtistEdit,
    appendArtistEditItems,
    completeArtistEdit,
    getArtistEditStatus,
    reviewArtistEdit,
    setArtistActive,
    getPublicProfile,
    isPublicFile
  };
}

export const mockSeed = clone(seedData);
