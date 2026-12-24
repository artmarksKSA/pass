import { randomUUID } from 'node:crypto';
import { isArtistExpired } from '../assets/js/artist-validity.js';

const seedData = { applications: [], artists: [] };
const clone = (value) => structuredClone(value);
const reviewStatuses = new Set(['in_review', 'needs_info', 'rejected']);
const MAX_OPTIONAL_ITEMS_PER_TYPE = 500;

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

function nextArtistCardNumber(artists, applications) {
  let highest = 0;
  for (const entry of [...artists, ...applications]) {
    const match = String(entry?.cardNumber || '').trim().match(/^AM-AP-(\d+)$/i);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `AM-AP-${String(highest + 1).padStart(4, '0')}`;
}

function cleanSocials(value) {
  const allowed = new Set(['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website', 'store', 'whatsapp', 'email']);
  if (!Array.isArray(value)) return [];
  const socials = [];
  for (const item of value) {
    const platform = String(item?.platform || '').trim().toLowerCase();
    if (!item || !allowed.has(platform)) continue;
    const raw = String(item.url || '').trim();
    if (platform === 'email') {
      const email = raw.replace(/^mailto:/i, '').trim().toLowerCase();
      if (email.length <= 140 && /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)) {
        socials.push({ platform, url: `mailto:${email}` });
      }
      continue;
    }
    const url = cleanPortfolioUrl(raw);
    if (!url) continue;
    if (platform === 'whatsapp') {
      try {
        const parsed = new URL(url);
        if (parsed.hostname !== 'wa.me' || !/^\/\d{7,15}\/?$/.test(parsed.pathname) || parsed.search || parsed.hash) continue;
      } catch {
        continue;
      }
    }
    socials.push({ platform, url });
  }
  return socials.slice(0, 12);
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

  const applicationDrafts = new Map();

  function applicationDraftCredentials(draftId, token) {
    const id = String(draftId || '').trim();
    const secret = String(token || '').trim();
    if (!/^DRAFT-[A-F0-9]{32}$/.test(id) || !/^[A-Fa-f0-9]{64}$/.test(secret)) return null;
    const draft = applicationDrafts.get(id);
    if (!draft || draft.token !== secret) return null;
    if (Date.parse(draft.expiresAt || '') <= Date.now()) {
      applicationDrafts.delete(id);
      return null;
    }
    return draft;
  }

  function startApplicationDraft({ draftId, token, data }) {
    const id = String(draftId || '').trim();
    const secret = String(token || '').trim();
    if (!/^DRAFT-[A-F0-9]{32}$/.test(id) || !/^[A-Fa-f0-9]{64}$/.test(secret)) {
      return { ok: false, error: 'application-draft-link-invalid' };
    }
    const email = String(data?.contact?.email || '')
      .replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
      .trim().toLowerCase();
    const emailParts = email.split('@');
    const local = emailParts.length === 2 ? emailParts[0] : '';
    const domain = emailParts.length === 2 ? emailParts[1] : '';
    const validEmail = email.length <= 140 && local.length > 0 && local.length <= 64
      && /^[a-z0-9.!#$%&'*+\/?=^_`{|}~%-]+$/.test(local)
      && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..')
      && domain.split('.').length >= 2
      && domain.split('.').every((label) => label.length <= 63
        && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
    if (!validEmail) return { ok: false, error: 'application-draft-email-invalid' };
    if (!Array.isArray(data.works) || !Array.isArray(data.certificates)
      || !Array.isArray(data.interviews) || !Array.isArray(data.releases)
      || data.interviews.length > MAX_OPTIONAL_ITEMS_PER_TYPE || data.releases.length > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return { ok: false, error: 'application-draft-data-invalid' };
    }
    const cleanData = clone(data);
    cleanData.contact.email = email;
    const existing = applicationDrafts.get(id);
    if (existing && existing.token !== secret) return { ok: false, error: 'application-draft-link-invalid' };
    if (existing && Date.parse(existing.expiresAt || '') <= Date.now()) {
      applicationDrafts.delete(id);
      return { ok: false, error: 'application-draft-expired' };
    }
    const saved = existing?.saved ? clone(existing.saved) : null;
    const expiresAt = existing?.expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    applicationDrafts.set(id, {
      token: secret,
      status: 'saving',
      data: cleanData,
      files: {
        profile: null,
        works: Array(data.works.length).fill(null),
        certificates: Array(data.certificates.length).fill(null)
      },
      saved,
      expiresAt,
      emailSent: false
    });
    return { ok: true, draftId: id, status: 'saving' };
  }

  function appendApplicationDraftFiles({ draftId, token, kind, items }) {
    const draft = applicationDraftCredentials(draftId, token);
    if (!draft) return { ok: false, error: 'application-draft-link-invalid' };
    if (draft.status !== 'saving') return { ok: false, error: 'application-draft-not-saving' };
    if (!['profile', 'works', 'certificates'].includes(kind) || !Array.isArray(items) || !items.length || items.length > 4) {
      return { ok: false, error: 'application-draft-batch-invalid' };
    }
    const seen = new Set();
    for (const item of items) {
      const index = Number(item?.index);
      const max = kind === 'profile' ? 1 : draft.files[kind].length;
      if (!Number.isSafeInteger(index) || index < 0 || index >= max || seen.has(index)) {
        return { ok: false, error: 'application-draft-file-index-invalid' };
      }
      seen.add(index);
      const existing = kind === 'profile' ? draft.files.profile : draft.files[kind][index];
      if (existing) continue;
      const upload = item.file;
      const mime = String(upload?.type || '').split(';')[0].toLowerCase();
      const base64 = String(upload?.base64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!upload || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0
        || !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mime)
        || (kind !== 'certificates' && !mime.startsWith('image/'))) {
        return { ok: false, error: 'application-draft-file-invalid' };
      }
      const size = Buffer.from(base64, 'base64').length;
      if (!size || size > 5 * 1024 * 1024) return { ok: false, error: 'application-draft-file-invalid' };
    }
    items.forEach((item) => {
      const index = Number(item.index);
      if (kind === 'profile' ? draft.files.profile : draft.files[kind][index]) return;
      const file = {
        name: String(item.file.name || 'attachment').slice(0, 120),
        type: String(item.file.type || '').split(';')[0].toLowerCase(),
        size: Buffer.from(String(item.file.base64 || ''), 'base64').length,
        base64: String(item.file.base64 || '')
      };
      if (kind === 'profile') draft.files.profile = file;
      else draft.files[kind][index] = file;
    });
    return { ok: true, draftId, kind, saved: items.length };
  }

  function draftFileCount(files) {
    return [files.profile, ...files.works, ...files.certificates].filter(Boolean).length;
  }

  function completeApplicationDraft({ draftId, token }) {
    const draft = applicationDraftCredentials(draftId, token);
    if (!draft) return { ok: false, error: 'application-draft-link-invalid' };
    if (draft.status === 'saved') return getApplicationDraftStatus({ draftId, token });
    if (draft.status !== 'saving') return { ok: false, error: 'application-draft-not-saving' };
    const updatedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const fileCount = draftFileCount(draft.files);
    draft.status = 'saved';
    draft.expiresAt = expiresAt;
    draft.emailSent = false;
    draft.saved = { data: clone(draft.data), files: clone(draft.files), updatedAt, expiresAt, fileCount };
    return { ok: true, draftId, status: 'saved', updatedAt, expiresAt, fileCount, emailSent: false };
  }

  function getApplicationDraftStatus({ draftId, token }) {
    const draft = applicationDraftCredentials(draftId, token);
    if (!draft) return { ok: false, error: 'application-draft-link-invalid' };
    const saved = draft.saved;
    return {
      ok: true,
      draftId,
      status: draft.status,
      updatedAt: saved?.updatedAt || '',
      expiresAt: saved?.expiresAt || draft.expiresAt,
      fileCount: saved?.fileCount || 0,
      emailSent: false
    };
  }

  function getApplicationDraft({ draftId, token }) {
    const draft = applicationDraftCredentials(draftId, token);
    if (!draft) return { ok: false, error: 'application-draft-link-invalid' };
    const saved = draft.saved;
    if (!saved) return { ok: false, error: 'application-draft-not-ready' };
    const publicRef = (file) => file ? { name: file.name, type: file.type, size: file.size } : null;
    return {
      ok: true,
      draftId,
      status: 'saved',
      data: clone(saved.data),
      files: {
        profile: publicRef(saved.files.profile),
        works: saved.files.works.map(publicRef),
        certificates: saved.files.certificates.map(publicRef)
      },
      updatedAt: saved.updatedAt,
      expiresAt: saved.expiresAt,
      fileCount: saved.fileCount,
      emailSent: false
    };
  }

  function getApplicationDraftFiles({ draftId, token, kind, indices }) {
    const draft = applicationDraftCredentials(draftId, token);
    if (!draft) return { ok: false, error: 'application-draft-link-invalid' };
    const saved = draft.saved;
    if (!saved) return { ok: false, error: 'application-draft-not-ready' };
    if (!['profile', 'works', 'certificates'].includes(kind) || !Array.isArray(indices) || !indices.length || indices.length > 2) {
      return { ok: false, error: 'application-draft-file-index-invalid' };
    }
    const files = indices.map((rawIndex) => {
      const index = Number(rawIndex);
      const ref = kind === 'profile' ? (index === 0 ? saved.files.profile : null) : saved.files[kind][index];
      return ref ? { index, ...clone(ref) } : { index, missing: true };
    });
    return { ok: true, draftId, files };
  }

  function deleteApplicationDraft({ draftId, token }) {
    const draft = applicationDraftCredentials(draftId, token);
    if (!draft) return { ok: false, error: 'application-draft-link-invalid' };
    applicationDrafts.delete(String(draftId));
    return { ok: true, draftId, status: 'deleted' };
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

  function addApplication({ profile, contact, works, certificates, interviews = [], releases = [], submittedAt = new Date().toISOString() }) {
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
      interviews: (Array.isArray(interviews) ? interviews : []).map((item) => ({ ...clone(item), public: false })),
      releases: (Array.isArray(releases) ? releases : []).map((item) => ({ ...clone(item), public: false })),
      reviewNote: '',
      artistId: null,
      cardNumber: ''
    };
    state.applications.unshift(application);
    return clone(application);
  }

  function reviewApplication(id, { action, reviewNote = '', completionMessage = '', cardNumber = '', publishWorkIds = [], publishCertificateIds = [], publishInterviewIds } = {}) {
    const application = state.applications.find((entry) => entry.id === id);
    if (!application) return null;
    if (action === 'publish_interviews') {
      if (application.status !== 'approved' || !Array.isArray(publishInterviewIds)) return null;
      const selected = new Set(publishInterviewIds);
      const known = new Set((application.interviews || []).map((interview) => interview.id));
      if (selected.size !== publishInterviewIds.length || publishInterviewIds.some((interviewId) => !known.has(interviewId))) return null;
      const artist = state.artists.find((entry) => entry.id === application.artistId);
      if (!artist) return null;
      (application.interviews || []).forEach((interview) => { interview.public = selected.has(interview.id); });
      artist.interviews = (artist.interviews || []).map((interview) => ({
        ...interview, public: selected.has(interview.id)
      }));
      return { application: clone(application), artist: clone(artist) };
    }
    application.reviewNote = String(reviewNote).slice(0, 600);
    if (action === 'needs_info') application.completionMessage = String(completionMessage).slice(0, 600);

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
        certificates: [],
        interviews: [],
        releases: []
      };
      state.artists.push(artist);
      application.artistId = artist.id;
    }

    artist.cardNumber = String(cardNumber || application.cardNumber || artist.cardNumber
      || nextArtistCardNumber(state.artists, state.applications)).trim().slice(0, 40);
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
    const selectedInterviews = new Set(Array.isArray(publishInterviewIds)
      ? publishInterviewIds
      : (application.interviews || []).map((interview) => interview.id));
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
    const interviews = Array.isArray(resolved.artist.interviews) ? resolved.artist.interviews : [];
    const releases = Array.isArray(resolved.artist.releases) ? resolved.artist.releases : [];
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
      counts: { works: works.length, certificates: certificates.length, interviews: interviews.length, releases: releases.length },
      limits: {
        maxNewInterviews: Math.max(0, MAX_OPTIONAL_ITEMS_PER_TYPE - interviews.length),
        maxNewReleases: Math.max(0, MAX_OPTIONAL_ITEMS_PER_TYPE - releases.length)
      },
      pendingEdit: pendingEdit ? {
        changeId: pendingEdit.changeId,
        status: pendingEdit.status,
        submittedAt: pendingEdit.submittedAt
      } : null
    };
  }

  function startArtistEdit({ requestId, token, changeId, profile, worksCount, certificatesCount, interviewsCount = 0, releasesCount = 0 }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    if (!/^[A-Za-z0-9-]{8,80}$/.test(String(changeId || ''))) return { ok: false, error: 'artist-edit-change-invalid' };
    const expectedWorks = Number(worksCount);
    const expectedCertificates = Number(certificatesCount);
    const expectedInterviews = Number(interviewsCount);
    const expectedReleases = Number(releasesCount);
    const cleanedProfile = cleanArtistEditProfile(profile);
    if (!cleanedProfile || !Number.isSafeInteger(expectedWorks) || expectedWorks < 0
      || !Number.isSafeInteger(expectedCertificates) || expectedCertificates < 0
      || !Number.isSafeInteger(expectedInterviews) || expectedInterviews < 0 || expectedInterviews > MAX_OPTIONAL_ITEMS_PER_TYPE
      || !Number.isSafeInteger(expectedReleases) || expectedReleases < 0 || expectedReleases > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return { ok: false, error: 'بيانات التعديل أو عدد الأعمال والشهادات غير صالح.' };
    }
    const currentWorks = Array.isArray(resolved.artist.works) ? resolved.artist.works.length : 0;
    const currentCertificates = Array.isArray(resolved.artist.certificates) ? resolved.artist.certificates.length : 0;
    const currentInterviews = (Array.isArray(resolved.artist.interviews) ? resolved.artist.interviews : []).length;
    const currentReleases = (Array.isArray(resolved.artist.releases) ? resolved.artist.releases : []).length;
    if (!Number.isSafeInteger(currentWorks + expectedWorks)
      || !Number.isSafeInteger(currentCertificates + expectedCertificates)
      || currentInterviews + expectedInterviews > MAX_OPTIONAL_ITEMS_PER_TYPE
      || currentReleases + expectedReleases > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return { ok: false, error: 'تجاوز عدد المشاركات الإعلامية أو الإصدارات الحد المسموح.' };
    }
    const sameEdit = artistEdits.find((edit) => edit.changeId === changeId);
    if (sameEdit) {
      if (sameEdit.requestId === resolved.requestId && sameEdit.status === 'uploading'
        && JSON.stringify(sameEdit.profile) === JSON.stringify(cleanedProfile)
        && sameEdit.expectedWorks === expectedWorks && sameEdit.expectedCertificates === expectedCertificates
        && sameEdit.expectedInterviews === expectedInterviews && (sameEdit.expectedReleases || 0) === expectedReleases) {
        return { ok: true, changeId, duplicate: true, expectedWorks, expectedCertificates, expectedInterviews, expectedReleases };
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
      baseInterviews: currentInterviews,
      baseReleases: currentReleases,
      baseExhibitionCount: safeCount(resolved.artist.profile.exhibitionCount),
      expectedWorks,
      expectedCertificates,
      expectedInterviews,
      expectedReleases,
      works: [],
      certificates: [],
      interviews: [],
      releases: [],
      reviewNote: ''
    });
    return { ok: true, requestId: resolved.requestId, changeId, expectedWorks, expectedCertificates, expectedInterviews, expectedReleases };
  }

  function appendArtistEditItems({ requestId, token, changeId, kind, items }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    if (!['works', 'certificates', 'interviews', 'releases'].includes(kind) || !Array.isArray(items) || !items.length || items.length > 4) {
      return { ok: false, error: 'حجم دفعة التعديل غير صالح.' };
    }
    const edit = artistEdits.find((entry) => entry.changeId === changeId && entry.requestId === resolved.requestId);
    if (!edit || edit.status !== 'uploading') return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const expected = kind === 'works' ? edit.expectedWorks : kind === 'certificates' ? edit.expectedCertificates
      : kind === 'interviews' ? edit.expectedInterviews : edit.expectedReleases || 0;
    const target = kind === 'works' ? edit.works : kind === 'certificates' ? edit.certificates
      : kind === 'interviews' ? edit.interviews : (edit.releases ||= []);
    const existingOrders = new Set(target.map((item) => item.index));
    const incoming = new Set();
    const normalized = [];
    for (const item of items) {
      const index = Number(item?.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expected || incoming.has(index)) {
        return { ok: false, error: 'ترتيب الملف غير صالح أو مكرر.' };
      }
      incoming.add(index);
      const title = cleanLocalized(item.title, kind === 'interviews' ? 180 : 120);
      if (!title.ar && !title.en) return { ok: false, error: 'عنوان العنصر مطلوب.' };
      if (kind === 'interviews') {
        const url = cleanInterviewUrl(item.url);
        if (!url) return { ok: false, error: 'أدخل رابط مقابلة صحيحًا يبدأ بـ https://.' };
        normalized.push({ index, id: randomUUID(), title, url, public: false });
        continue;
      }
      if (kind === 'releases') {
        const type = cleanLocalized(item.type, 60);
        const description = cleanLocalized(item.description, 300);
        const url = cleanReleaseUrl(item.url);
        if ((!type.ar && !type.en) || (!description.ar && !description.en) || url === null) {
          return { ok: false, error: 'بيانات الإصدار أو رابطه غير صالحة.' };
        }
        normalized.push({ index, id: randomUUID(), type, title, description, url, public: false });
        continue;
      }
      const year = Number(item.year);
      if (!Number.isSafeInteger(year) || year < 1900 || year > 2100) {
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

  function cancelArtistEdit({ requestId, token, changeId }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = artistEdits.find((entry) => entry.changeId === changeId && entry.requestId === resolved.requestId);
    if (!edit || !['pending', 'cancelled'].includes(edit.status)) return { ok: false, error: 'artist-edit-cancel-unavailable' };
    edit.status = 'cancelled';
    return { ok: true, requestId: resolved.requestId, changeId, status: 'cancelled' };
  }

  function completeArtistEdit({ requestId, token, changeId }) {
    const resolved = validArtistEditToken(requestId, token);
    if (!resolved) return { ok: false, error: 'artist-edit-link-invalid' };
    const edit = artistEdits.find((entry) => entry.changeId === changeId && entry.requestId === resolved.requestId);
    if (!edit || edit.status !== 'uploading') return { ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' };
    const isComplete = (items, expected) => {
      if (!Array.isArray(items) || !Number.isSafeInteger(expected) || expected < 0 || items.length !== expected) return false;
      const orders = new Set();
      for (const item of items) {
        const index = item?.index;
        if (!Number.isSafeInteger(index) || index < 0 || index >= expected || orders.has(index)) return false;
        orders.add(index);
      }
      return orders.size === expected;
    };
    if (!isComplete(edit.works, edit.expectedWorks) || !isComplete(edit.certificates, edit.expectedCertificates)
      || !isComplete(edit.interviews || [], edit.expectedInterviews || 0)
      || !isComplete(edit.releases || [], edit.expectedReleases || 0)) {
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
      savedCertificates: edit.certificates.length,
      expectedInterviews: edit.expectedInterviews || 0,
      savedInterviews: (edit.interviews || []).length,
      expectedReleases: edit.expectedReleases || 0,
      savedReleases: (edit.releases || []).length
    };
  }

  function reviewArtistEdit(changeId, { decision, note = '', publishInterviewIds } = {}) {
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
    const ownInterviewIds = new Set((edit.interviews || []).map((interview) => interview.id));
    const ownReleaseIds = new Set((edit.releases || []).map((release) => release.id));
    if (publishInterviewIds !== undefined && !Array.isArray(publishInterviewIds)) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    const publishableInterviewIds = publishInterviewIds !== undefined
      ? publishInterviewIds
      : (edit.status === 'approving' ? (edit.publishInterviewIds || []) : []);
    if (!Array.isArray(publishableInterviewIds)
      || !publishableInterviewIds.every((id) => typeof id === 'string')
      || new Set(publishableInterviewIds).size !== publishableInterviewIds.length
      || publishableInterviewIds.some((id) => !ownInterviewIds.has(id))) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    const selectedInterviews = new Set(publishableInterviewIds);
    const baseWorks = artist.works.filter((work) => !ownWorkIds.has(work.id)).length;
    const baseCertificates = artist.certificates.filter((certificate) => !ownCertificateIds.has(certificate.id)).length;
    const baseInterviews = (artist.interviews || []).filter((interview) => !ownInterviewIds.has(interview.id)).length;
    const baseReleases = (artist.releases || []).filter((release) => !ownReleaseIds.has(release.id)).length;
    if (baseWorks !== edit.baseWorks || baseCertificates !== edit.baseCertificates || baseInterviews !== (edit.baseInterviews || 0)
      || baseReleases !== (edit.baseReleases || 0)) {
      return { ok: false, error: 'تغير عدد الأعمال أو الشهادات أو المقابلات أو الإصدارات منذ إرسال التعديل؛ أعد المراجعة.' };
    }
    edit.publishInterviewIds = [...selectedInterviews];
    (edit.interviews || []).forEach((interview) => { interview.public = selectedInterviews.has(interview.id); });
    edit.status = 'approving';
    const newWorks = edit.works.slice().sort((a, b) => a.index - b.index).map((work) => ({
      ...clone(work), public: true, sourceEditId: changeId
    }));
    const newCertificates = edit.certificates.slice().sort((a, b) => a.index - b.index).map((certificate) => ({
      ...clone(certificate), public: true, sourceEditId: changeId
    }));
    const newInterviews = (edit.interviews || []).slice().sort((a, b) => a.index - b.index).map((interview) => ({
      ...clone(interview), public: selectedInterviews.has(interview.id), sourceEditId: changeId
    }));
    const newReleases = (edit.releases || []).slice().sort((a, b) => a.index - b.index).map((release) => ({
      ...clone(release), public: true, sourceEditId: changeId
    }));
    const artistWorkIds = new Set(artist.works.map((work) => work.id));
    const artistCertificateIds = new Set(artist.certificates.map((certificate) => certificate.id));
    const artistInterviewIds = new Set((artist.interviews || []).map((interview) => interview.id));
    const artistReleaseIds = new Set((artist.releases || []).map((release) => release.id));
    newWorks.forEach(({ index, ...work }) => {
      if (!artistWorkIds.has(work.id)) artist.works.push(work);
    });
    newCertificates.forEach(({ index, ...certificate }) => {
      if (!artistCertificateIds.has(certificate.id)) artist.certificates.push(certificate);
    });
    artist.interviews ||= [];
    newInterviews.forEach(({ index, ...interview }) => {
      if (!artistInterviewIds.has(interview.id)) artist.interviews.push(interview);
    });
    artist.releases ||= [];
    newReleases.forEach(({ index, ...release }) => {
      if (!artistReleaseIds.has(release.id)) artist.releases.push(release);
    });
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
    if (!artist || !artist.active || isArtistExpired(artist)) return null;
    const toPublicFileUrl = (file) => {
      if (!file) return '';
      if (typeof file.url === 'string' && file.url.startsWith('/assets/icons/')) return file.url;
      return file.id ? `/api/public/media/${encodeURIComponent(file.id)}` : '';
    };
    const publicWorks = (Array.isArray(artist.works) ? artist.works : []).filter(isPublishedEditItem);
    const publicCertificates = (Array.isArray(artist.certificates) ? artist.certificates : []).filter(isPublishedEditItem);
    const publicInterviews = (Array.isArray(artist.interviews) ? artist.interviews : []).filter(isPublishedEditItem);
    const publicReleases = (Array.isArray(artist.releases) ? artist.releases : []).filter(isPublishedEditItem);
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
        achievements: publicCertificates.length + publicInterviews.length + publicReleases.length,
        certificates: publicCertificates.length,
        interviews: publicInterviews.length,
        releases: publicReleases.length,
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
      })),
      interviews: publicInterviews.map((interview) => ({
        id: interview.id,
        title: interview.title,
        url: interview.url
      })),
      releases: publicReleases.map((release) => ({
        id: release.id,
        type: release.type,
        title: release.title,
        description: release.description,
        url: release.url || ''
      }))
    };
  }

  function isPublicFile(id) {
    return state.artists.some((artist) => {
      if (!artist.active || isArtistExpired(artist)) return false;
      if (artist.profile.image?.id === id) return true;
      return artist.works.filter(isPublishedEditItem).some((item) => item.file?.id === id);
    });
  }

  return {
    getApplication,
    getApplicationDraft,
    getApplicationDraftFiles,
    getApplicationDraftStatus,
    startApplicationDraft,
    appendApplicationDraftFiles,
    completeApplicationDraft,
    deleteApplicationDraft,
    getDashboard,
    addApplication,
    reviewApplication,
    createArtistEditLink,
    getArtistEditor,
    startArtistEdit,
    appendArtistEditItems,
    completeArtistEdit,
    cancelArtistEdit,
    getArtistEditStatus,
    reviewArtistEdit,
    setArtistActive,
    getPublicProfile,
    isPublicFile
  };
}

export const mockSeed = clone(seedData);
