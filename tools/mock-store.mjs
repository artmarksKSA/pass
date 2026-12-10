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

export function createMockStore(seed = seedData) {
  const state = clone(seed);

  function getApplication(id) {
    const application = state.applications.find((entry) => entry.id === id);
    return application ? clone(application) : null;
  }

  function getDashboard() {
    return { mode: 'mock', applications: clone(state.applications), artists: clone(state.artists) };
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
    artist.cardNumber = String(cardNumber || application.cardNumber || artist.cardNumber || `BM-${year}-${suffix}`).trim().slice(0, 40);
    artist.active = true;
    artist.approvedAt = approvedAt;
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
    return { application: clone(application), artist: clone(artist) };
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
    const publicWorks = (Array.isArray(artist.works) ? artist.works : []).filter((work) => work.public);
    const publicCertificates = (Array.isArray(artist.certificates) ? artist.certificates : []).filter((certificate) => certificate.public);
    const exhibitions = safeCount(artist.profile.exhibitionCount);
    return {
      id: artist.id,
      cardNumber: artist.cardNumber,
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
        year: certificate.year,
        fileUrl: toPublicFileUrl(certificate.file)
      }))
    };
  }

  function isPublicFile(id) {
    return state.artists.some((artist) => {
      if (!artist.active) return false;
      if (artist.profile.image?.id === id) return true;
      return [
        ...artist.works.filter((work) => work.public),
        ...artist.certificates.filter((certificate) => certificate.public)
      ].some((item) => item.file?.id === id);
    });
  }

  return {
    getApplication,
    getDashboard,
    addApplication,
    reviewApplication,
    setArtistActive,
    getPublicProfile,
    isPublicFile
  };
}

export const mockSeed = clone(seedData);
