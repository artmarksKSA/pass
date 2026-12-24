import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/js/static-api.js', import.meta.url), 'utf8');
const storage = new Map();
const fixedNow = '2026-12-09T12:00:00.000Z';
class TestDate extends Date {
  constructor(...args) { super(...(args.length ? args : [fixedNow])); }
  static now() { return Date.parse(fixedNow); }
}
const location = new URL('https://preview.example/apply/');
const document = { currentScript: { src: 'https://preview.example/assets/js/static-api.js?v=test' } };
const nativeFetch = async () => new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
const window = { fetch: nativeFetch };
const localStorage = {
  getItem(key) { return storage.get(key) || null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); }
};
const context = {
  window,
  document,
  location,
  localStorage,
  URL,
  URLSearchParams,
  Response,
  crypto: globalThis.crypto,
  console,
  Date: TestDate,
  Math,
  JSON,
  Promise,
  FileReader: class {}
};
vm.runInNewContext(source, context, { filename: 'static-api.js' });

async function get(path) {
  return window.fetch(path, { headers: { Accept: 'application/json' } });
}

async function post(path, body) {
  return window.fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  });
}

async function patch(path, body) {
  return window.fetch(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  });
}

const retiredArtistId = 'AM-ARTIST-2026-0001';
const retiredApplicationId = 'REQ-DEMO-001';
const artistId = 'TEST-ARTIST-001';
const autoCardRequestId = 'REQ-2026-AUTO-CARD';
const autoCardRequest = {
  id: autoCardRequestId, submittedAt: fixedNow, status: 'pending',
  profile: {
    displayName: { ar: 'فنان جديد', en: 'New Artist' }, city: { ar: 'وارسو', en: 'Warsaw' },
    specialty: { ar: 'رسم', en: 'Drawing' }, bio: { ar: '', en: '' }, exhibitionCount: 1,
    socials: [
      { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
      { platform: 'email', url: 'mailto:public@example.org' }
    ], portfolioUrl: '', image: null
  },
  contact: { email: 'new-artist@example.invalid', phone: '+48 987 654 321' },
  works: [], certificates: [], interviews: [
    { id: 'AUTO-INTERVIEW-01', title: { ar: 'لقاء أول', en: 'First Interview' }, url: 'https://example.org/interviews/first', public: false },
    { id: 'AUTO-INTERVIEW-02', title: { ar: 'لقاء ثانٍ', en: 'Second Interview' }, url: 'https://example.org/interviews/second', public: false }
  ], releases: [], reviewNote: '', artistId: null, cardNumber: ''
};
const testArtist = {
  id: artistId,
  cardNumber: 'AM-AP-0001',
  active: true,
  approvedAt: '2026-12-01T12:00:00.000Z',
  expiresAt: '2027-12-01T12:00:00.000Z',
  profile: {
    displayName: { ar: 'فنان اختبار', en: 'Test Artist' },
    city: { ar: 'وارسو', en: 'Warsaw' },
    specialty: { ar: 'رسم', en: 'Drawing' },
    bio: { ar: 'نبذة للاختبار', en: 'A test biography' },
    exhibitionCount: 1,
    socials: [{ platform: 'website', url: 'https://example.org/test-artist' }],
    portfolioUrl: '',
    image: { id: 'test-artist-image', name: 'artist.svg', type: 'image/svg+xml', size: 0, url: '/assets/icons/artist-at-work.svg?v=20261209bc' }
  },
  works: [{
    id: 'TEST-WORK-01', title: { ar: 'عمل اختبار', en: 'Test Work' }, year: '2025',
    medium: { ar: 'رسم', en: 'Drawing' }, description: { ar: '', en: '' },
    file: { id: 'test-work-file', name: 'work.png', type: 'image/png', size: 9, url: 'data:image/png;base64,iVBORw0KGgo=' }, public: true
  }],
  certificates: [{
    id: 'TEST-CERT-01', title: { ar: 'شهادة اختبار', en: 'Test Certificate' },
    issuer: { ar: 'جهة اختبار', en: 'Test Body' }, year: '2025',
    file: { id: 'test-certificate-file', name: 'certificate.pdf', type: 'application/pdf', size: 9, url: 'data:application/pdf;base64,JVBERi0xLjQ=' }, public: true
  }],
  interviews: [{ id: 'TEST-INTERVIEW-01', title: { ar: 'لقاء اختبار', en: 'Test Interview' }, url: 'https://example.org/interviews/test', public: true }],
  releases: [{
    id: 'TEST-RELEASE-01', type: { ar: 'كتاب', en: 'Book' }, title: { ar: 'إصدار اختبار', en: 'Test Release' },
    description: { ar: 'وصف للاختبار', en: 'A test description' }, url: 'https://example.org/releases/test', public: true
  }]
};
const retiredSampleApplication = {
  id: retiredApplicationId, submittedAt: fixedNow, status: 'pending', artistId: retiredArtistId, cardNumber: '',
  profile: {
    displayName: { ar: '', en: '' }, city: { ar: '', en: '' }, specialty: { ar: '', en: '' },
    bio: { ar: '', en: '' }, exhibitionCount: 0, socials: [], portfolioUrl: '', image: null
  },
  contact: { email: '', phone: '' }, works: [], certificates: [], interviews: [], releases: [], reviewNote: ''
};
const retiredSampleArtist = {
  id: retiredArtistId, cardNumber: 'AM-AP-0001', active: true, applicationId: retiredApplicationId,
  approvedAt: fixedNow, expiresAt: '2099-12-31T00:00:00.000Z',
  profile: { displayName: { ar: '', en: '' }, city: { ar: '', en: '' }, specialty: { ar: '', en: '' }, bio: { ar: '', en: '' }, exhibitionCount: 0, socials: [], portfolioUrl: '', image: null },
  works: [], certificates: [], interviews: [], releases: []
};
const legacyStoredState = {
  applications: [retiredSampleApplication, autoCardRequest],
  artists: [retiredSampleArtist, testArtist],
  artistEdits: [{ id: 'EDIT-RETIRED-SAMPLE', changeId: 'EDIT-RETIRED-SAMPLE', requestId: retiredArtistId, artistId: retiredArtistId, status: 'pending' }],
  artistEditTokens: { [retiredArtistId]: 'retired-token', [retiredApplicationId]: 'retired-token' }
};
storage.set('basamat.artist-registry.v1', JSON.stringify(legacyStoredState));
const initialDashboard = await get('/api/admin/dashboard').then((response) => response.json());
const staticDraftFallback = await get('/api/application-drafts?draftId=DRAFT-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&token=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB');
assert.equal(staticDraftFallback.status, 503, 'the browser-storage fallback must not claim to support cross-device drafts');
assert.equal((await staticDraftFallback.json()).error, 'application-draft-service-unavailable');
assert.equal((await get('/api/application-draft-files?draftId=DRAFT-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&token=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB&kind=works&indices=%5B0%5D')).status, 503);
const staticDraftPost = await post('/api/application-drafts', { action: 'application-draft-start' });
assert.equal(staticDraftPost.status, 503, 'static hosting must reject writes instead of storing drafts only on one device');
assert.deepEqual(initialDashboard.artists.map((artist) => artist.id), [artistId], 'legacy cleanup must remove only the retired artist');
assert.deepEqual(initialDashboard.applications.map((application) => application.id), [autoCardRequestId], 'legacy cleanup must remove its linked request');
assert.equal(initialDashboard.pendingEdits.length, 0, 'artist edit records tied to the retired profile must be cleared');
assert.equal(initialDashboard.artists[0].cardNumber, 'AM-AP-0001', 'unrelated existing artist records must remain available');
assert.equal(initialDashboard.artists[0].profile.image.url.includes('/assets/icons/artist-at-work.svg?v=20261209bc'), true);
assert.equal((await get(`/api/public-profile?id=${encodeURIComponent(retiredArtistId)}`)).status, 404, 'the retired artist ID must no longer resolve');
const publicByCardNumber = await get('/api/public-profile?id=AM-AP-0001').then((response) => response.json());
assert.equal(publicByCardNumber.artist.id, artistId, 'an unrelated artist may continue using an existing card number');
const migratedStoredState = JSON.parse(storage.get('basamat.artist-registry.v1'));
assert.equal(migratedStoredState.legacySampleCleanupVersion, 1, 'legacy cleanup should run once and leave a migration marker');
assert.equal(migratedStoredState.artists.some((artist) => artist.id === retiredArtistId), false);
assert.equal(migratedStoredState.applications.some((application) => application.id === retiredApplicationId), false);
assert.equal(migratedStoredState.artistEdits.some((edit) => edit.artistId === retiredArtistId), false);
assert.equal(Object.hasOwn(migratedStoredState.artistEditTokens, retiredArtistId), false);
assert.equal(Object.hasOwn(migratedStoredState.artistEditTokens, retiredApplicationId), false);
assert.equal((await get(`/api/public-profile?id=${encodeURIComponent(autoCardRequestId)}`)).status, 404,
  'public email, WhatsApp, and profile data must remain unavailable while the local application is pending');
const autoCardApproval = await patch(`/api/admin/applications/${encodeURIComponent(autoCardRequestId)}`, { action: 'approve' }).then((response) => response.json());
assert.equal(autoCardApproval.ok, true);
assert.equal(autoCardApproval.artist.cardNumber, 'AM-AP-0002', 'the static API should increment from the remaining artist records');
assert.equal(autoCardApproval.artist.interviews.every((interview) => interview.public), true, 'the static API should publish interviews by default when approving a card');
assert.equal((await get('/api/public-profile?id=AM-AP-0002')).status, 200, 'the generated static card ID should resolve to its profile');
const autoProfileWithAllInterviews = await get('/api/public-profile?id=AM-AP-0002').then((response) => response.json());
assert.equal(autoProfileWithAllInterviews.artist.interviews.length, 2);
assert.deepEqual(autoProfileWithAllInterviews.artist.socials, [
  { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
  { platform: 'email', url: 'mailto:public@example.org' }
], 'the static registry should publish public contact links after review');
assert.equal('contact' in autoProfileWithAllInterviews.artist, false, 'the public static profile must not expose private application contact details');
assert.doesNotMatch(JSON.stringify(autoProfileWithAllInterviews.artist), /new-artist@example\.invalid|\+48 987 654 321/,
  'private email and mobile stay hidden from the public static profile');
const staticInterviewUpdate = await patch(`/api/admin/applications/${encodeURIComponent(autoCardRequestId)}`, {
  action: 'publish_interviews', publishInterviewIds: ['AUTO-INTERVIEW-02']
}).then((response) => response.json());
assert.equal(staticInterviewUpdate.ok, true, 'the static fallback should save publication changes after approval');
const autoProfileAfterInterviewUpdate = await get('/api/public-profile?id=AM-AP-0002').then((response) => response.json());
assert.deepEqual(autoProfileAfterInterviewUpdate.artist.interviews.map((interview) => interview.id), ['AUTO-INTERVIEW-02']);
const generated = await post('/api/admin/artist-edit-link', { requestId: artistId });
const link = await generated.json();
assert.equal(generated.status, 200, JSON.stringify(link));
assert.equal(link.ok, true);
const invalidEditor = await get(`/api/artist-editor?requestId=${encodeURIComponent(artistId)}&token=wrong`);
assert.equal(invalidEditor.status, 403);

const editorResponse = await get(`/api/artist-editor?requestId=${encodeURIComponent(link.requestId)}&token=${encodeURIComponent(link.token)}`);
const editor = await editorResponse.json();
assert.equal(editor.ok, true);
assert.equal(editor.profile.exhibitionCount, 1);
assert.deepEqual(editor.profile.socials, [{ platform: 'website', url: 'https://example.org/test-artist' }], 'the static fallback should preserve an unrelated artist profile');
assert.equal(editor.counts.works, 1);
assert.equal('maxNewWorks' in editor.limits, false, 'the static editor must not impose a fixed work-count ceiling');
assert.equal('maxNewCertificates' in editor.limits, false, 'the static editor must not impose a fixed certificate-count ceiling');
assert.equal(editor.counts.interviews, 1, 'private and public links count against the edit limit');
assert.equal(editor.limits.maxNewInterviews, 499);
assert.equal(editor.counts.releases, 1);
assert.equal(editor.limits.maxNewReleases, 499);
assert.equal('contact' in editor, false);
const highCapacityStart = await post('/api/artist-edits', {
  action: 'artist-edit-start', requestId: link.requestId, token: link.token,
  changeId: 'EDIT-STATIC-LARGE-CAPACITY', profile: { exhibitionCount: editor.profile.exhibitionCount },
  worksCount: 501, certificatesCount: 501
}).then((response) => response.json());
assert.equal(highCapacityStart.ok, true, 'the static editor backend must accept more than 500 works and certificates');

const changeId = 'EDIT-STATIC-00000001';
const proposedProfile = {
  ...editor.profile,
  displayName: { ar: 'فنان المعاينة بعد التحديث', en: 'Updated Static Artist' },
  exhibitionCount: 6,
  socials: [{ platform: 'website', url: 'https://example.org/updated' }]
};
const start = await post('/api/artist-edits', {
  action: 'artist-edit-start', requestId: link.requestId, token: link.token, changeId,
  profile: proposedProfile, worksCount: 1, certificatesCount: 1, interviewsCount: 2, releasesCount: 1
}).then((response) => response.json());
assert.equal(start.ok, true);
const workFile = { name: 'added.png', type: 'image/png', base64: 'iVBORw0KGgo=' };
const certificateFile = { name: 'private.pdf', type: 'application/pdf', base64: 'JVBERi0xLjQ=' };
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId, kind: 'works',
  items: [{ index: 0, title: { ar: 'عمل مضاف', en: 'Added Work' }, year: '2026', medium: { ar: 'رسم', en: 'Drawing' }, description: { ar: '', en: '' }, image: workFile }]
}).then((response) => response.json())).ok, true);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId, kind: 'certificates',
  items: [{ index: 0, title: { ar: 'شهادة مضافة', en: 'Added Certificate' }, issuer: { ar: 'جهة اختبار', en: 'Test Body' }, year: '2026', file: certificateFile }]
}).then((response) => response.json())).ok, true);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId, kind: 'interviews',
  items: [{ index: 0, title: { ar: 'مقابلة مضافة', en: 'Added Interview' }, url: 'https://example.org/interviews/added' },
    { index: 1, title: { ar: 'مقابلة خاصة', en: 'Private Interview' }, url: 'https://example.org/interviews/private' }]
}).then((response) => response.json())).ok, true);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId, kind: 'releases',
  items: [{ index: 0, type: { ar: 'كتاب', en: 'Book' }, title: { ar: 'ألوان من الطبيعة', en: 'Colors from Nature' },
    description: { ar: 'إصدار للفنان.', en: 'A new artist release.' }, url: 'https://example.org/releases/colors-from-nature' }]
}).then((response) => response.json())).ok, true);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId, kind: 'releases',
  items: [{ index: 0, type: { ar: 'كتاب', en: 'Book' }, title: { ar: 'رابط غير آمن', en: 'Insecure URL' },
    description: { ar: 'وصف', en: 'Description' }, url: 'http://example.org/insecure' }]
}).then((response) => response.json())).ok, false, 'the static fallback must reject non-HTTPS release links');
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId, kind: 'interviews',
  items: [{ index: 0, title: { ar: 'رابط غير آمن', en: 'Insecure URL' }, url: 'http://example.org/insecure' }]
}).then((response) => response.json())).ok, false, 'the local fallback must reject non-HTTPS interview links');
const beforeApproval = await get(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(beforeApproval.artist.displayName.en, 'Test Artist');
assert.equal(beforeApproval.artist.expiresAt, '2027-12-01T12:00:00.000Z');
assert.equal(beforeApproval.artist.stats.exhibitions, 1);
assert.equal(beforeApproval.artist.works.length, 1);
assert.equal(beforeApproval.artist.interviews.length, 1, 'unapproved interview additions stay hidden');
assert.equal(beforeApproval.artist.releases.length, 1, 'unapproved release additions stay hidden');
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-complete', requestId: link.requestId, token: link.token, changeId
}).then((response) => response.json())).status, 'pending');
const dashboard = await get('/api/admin/dashboard').then((response) => response.json());
assert.equal(dashboard.pendingEdits.length, 1);
assert.equal(dashboard.pendingEdits[0].works[0].file.url.startsWith('data:image/png;base64,'), true);
assert.equal(dashboard.pendingEdits[0].certificates[0].file.url.startsWith('data:application/pdf;base64,'), true);
assert.equal(dashboard.pendingEdits[0].interviews.length, 2);
assert.equal(dashboard.pendingEdits[0].interviews.every((item) => item.public === false), true);
assert.equal(dashboard.pendingEdits[0].releases.length, 1);
assert.equal(dashboard.pendingEdits[0].releases[0].title.en, 'Colors from Nature');
const approved = await patch(`/api/admin/artist-edits/${encodeURIComponent(changeId)}`, {
  decision: 'approve', publishInterviewIds: [dashboard.pendingEdits[0].interviews[0].id]
}).then((response) => response.json());
assert.equal(approved.ok, true);
const afterApproval = await get(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(afterApproval.artist.expiresAt, beforeApproval.artist.expiresAt, 'approved artist edits must not renew the validity term');
assert.equal(afterApproval.artist.displayName.en, 'Test Artist', 'artist-edit proposals cannot change identity fields');
assert.equal(afterApproval.artist.stats.works, 2);
assert.equal(afterApproval.artist.stats.certificates, 2);
assert.equal(afterApproval.artist.stats.exhibitions, 6);
assert.equal(afterApproval.artist.stats.interviews, 2);
assert.equal(afterApproval.artist.releases.length, 2, 'all approved artist-edit releases become public');
assert.equal(afterApproval.artist.releases.at(-1).type.en, 'Book');
assert.equal(afterApproval.artist.releases.at(-1).title.en, 'Colors from Nature');
assert.equal(afterApproval.artist.stats.releases, 2);
assert.equal(afterApproval.artist.stats.achievements, 6, 'published interviews and releases count as achievements');
assert.equal(afterApproval.artist.works.length, 2);
assert.equal(afterApproval.artist.works.at(-1).title.en, 'Added Work');
assert.equal(afterApproval.artist.certificates.length, 2);
assert.equal(afterApproval.artist.certificates.at(-1).title.en, 'Added Certificate');
assert.equal(afterApproval.artist.interviews.length, 2, 'only one of the two new links becomes public');
assert.equal(afterApproval.artist.interviews.some((item) => item.title.en === 'Added Interview'), true);
assert.equal(afterApproval.artist.interviews.some((item) => item.title.en === 'Private Interview'), false);
assert.equal('fileUrl' in afterApproval.artist.certificates.at(-1), false);
assert.deepEqual(afterApproval.artist.socials, editor.profile.socials, 'artist-edit proposals cannot change social links');
assert.equal((await get('/api/admin/dashboard').then((response) => response.json())).pendingEdits.length, 0);

const emptySelectionChangeId = 'EDIT-STATIC-EMPTY-PUBLISH';
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-start', requestId: link.requestId, token: link.token, changeId: emptySelectionChangeId,
  profile: { exhibitionCount: 6 }, worksCount: 0, certificatesCount: 0, interviewsCount: 1
}).then((response) => response.json())).ok, true);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-append', requestId: link.requestId, token: link.token, changeId: emptySelectionChangeId, kind: 'interviews',
  items: [{ index: 0, title: { ar: 'رابط غير منشور', en: 'Unpublished Interview' }, url: 'https://example.org/interviews/unpublished' }]
}).then((response) => response.json())).ok, true);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-complete', requestId: link.requestId, token: link.token, changeId: emptySelectionChangeId
}).then((response) => response.json())).ok, true);
const emptySelectionEdit = await patch(`/api/admin/artist-edits/${encodeURIComponent(emptySelectionChangeId)}`, {
  decision: 'approve', publishInterviewIds: []
}).then((response) => response.json());
assert.equal(emptySelectionEdit.ok, true, JSON.stringify(emptySelectionEdit));
const afterEmptySelection = await get(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(afterEmptySelection.artist.interviews.length, 2, 'an empty edit selection must preserve all already public interviews');
assert.equal(afterEmptySelection.artist.interviews.some((item) => item.title.en === 'Unpublished Interview'), false);
assert.equal(afterEmptySelection.artist.stats.interviews, 2);
assert.equal(afterEmptySelection.artist.releases.length, 2, 'subsequent edit approvals preserve existing public releases');

/* A browser interrupted after staging public rows must keep them hidden, then
   finish the same edit on retry without duplicating the item. */
const storedState = JSON.parse(storage.get('basamat.artist-registry.v1'));
const storedArtist = storedState.artists.find((entry) => entry.id === artistId);
const recoveryChangeId = 'EDIT-STATIC-RECOVERY-0001';
const recoveryWorkId = 'EDIT-STATIC-RECOVERY-WORK-01';
const recoveryFile = { id: 'recovery-file-01', name: 'recovery.png', type: 'image/png', size: 9, url: 'data:image/png;base64,iVBORw0KGgo=' };
const recoveryWork = {
  id: recoveryWorkId,
  title: { ar: 'عمل استعادة', en: 'Recovery Work' },
  year: '2026',
  medium: { ar: 'رسم', en: 'Drawing' },
  description: { ar: '', en: '' },
  image: recoveryFile,
  file: recoveryFile,
  public: true,
  sourceEditId: recoveryChangeId
};
storedArtist.profile.exhibitionCount = 7;
storedArtist.works.push(structuredClone(recoveryWork));
storedState.artistEdits.push({
  id: recoveryChangeId,
  changeId: recoveryChangeId,
  requestId: artistId,
  artistId,
  status: 'approving',
  profile: { exhibitionCount: 7 },
  baseExhibitionCount: 6,
  baseWorks: 2,
  baseCertificates: 2,
  baseInterviews: storedArtist.interviews.length,
  baseReleases: storedArtist.releases.length,
  expectedWorks: 1,
  expectedCertificates: 0,
  expectedInterviews: 0,
  expectedReleases: 0,
  works: [{ index: 0, ...structuredClone(recoveryWork) }],
  certificates: [],
  interviews: [],
  releases: [],
  reviewNote: ''
});
storage.set('basamat.artist-registry.v1', JSON.stringify(storedState));

const recoveryWindow = { fetch: nativeFetch };
vm.runInNewContext(source, { ...context, window: recoveryWindow }, { filename: 'static-api-recovery.js' });
const recoveryGet = async (path) => recoveryWindow.fetch(path, { headers: { Accept: 'application/json' } });
const recoveryPatch = async (path, body) => recoveryWindow.fetch(path, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify(body)
});
const privateDuringRecovery = await recoveryGet(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(privateDuringRecovery.artist.stats.exhibitions, 6, 'interrupted static approvals must preserve the previously published exhibition count');
assert.equal(privateDuringRecovery.artist.works.length, 2, 'staged static works remain hidden until a retry completes');
const interruptedDashboard = await recoveryGet('/api/admin/dashboard').then((response) => response.json());
assert.equal(interruptedDashboard.pendingEdits.some((edit) => edit.changeId === recoveryChangeId && edit.status === 'approving'), true);
const recoveryApproval = await recoveryPatch(`/api/admin/artist-edits/${encodeURIComponent(recoveryChangeId)}`, { decision: 'approve' }).then((response) => response.json());
assert.equal(recoveryApproval.ok, true, JSON.stringify(recoveryApproval));
const publicAfterRecovery = await recoveryGet(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(publicAfterRecovery.artist.stats.exhibitions, 7);
assert.equal(publicAfterRecovery.artist.works.length, 3, 'the retry should expose exactly one recovery work');
assert.equal(publicAfterRecovery.artist.works.at(-1).id, recoveryWorkId);

const cancelId = 'EDIT-STATIC-CANCEL01';
const recoveryPost = async (body) => recoveryWindow.fetch('/api/artist-edits', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
}).then((response) => response.json());
const cancelBody = { requestId: link.requestId, token: link.token, changeId: cancelId };
assert.equal((await recoveryPost({ ...cancelBody, action: 'artist-edit-start', profile: { exhibitionCount: 8 }, worksCount: 0, certificatesCount: 0 })).ok, true);
assert.equal((await recoveryPost({ ...cancelBody, action: 'artist-edit-cancel' })).ok, false);
assert.equal((await recoveryPost({ ...cancelBody, action: 'artist-edit-complete' })).ok, true);
assert.equal((await recoveryPost({ ...cancelBody, token: 'wrong', action: 'artist-edit-cancel' })).ok, false);
assert.equal((await recoveryPost({ ...cancelBody, action: 'artist-edit-cancel' })).status, 'cancelled');
assert.equal((await recoveryPost({ ...cancelBody, action: 'artist-edit-cancel' })).status, 'cancelled');
assert.equal((await recoveryPatch(`/api/admin/artist-edits/${cancelId}`, { decision: 'approve' }).then((response) => response.json())).ok, false);
assert.equal((await recoveryGet(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json())).artist.stats.exhibitions, 7);

const stateBeforeExpiry = JSON.parse(storage.get('basamat.artist-registry.v1'));
const artistBeforeExpiry = stateBeforeExpiry.artists.find((entry) => entry.id === artistId);
artistBeforeExpiry.expiresAt = '2000-01-01';
storage.set('basamat.artist-registry.v1', JSON.stringify(stateBeforeExpiry));
const expiredWindow = { fetch: nativeFetch };
vm.runInNewContext(source, { ...context, window: expiredWindow }, { filename: 'static-api-expiry.js' });
const expiredProfileResponse = await expiredWindow.fetch(`/api/public-profile?id=${encodeURIComponent(artistId)}`);
assert.equal(expiredProfileResponse.status, 404, 'the static fallback must hide an expired artist profile');
const retainedAfterExpiry = JSON.parse(storage.get('basamat.artist-registry.v1'));
assert.equal(retainedAfterExpiry.artists.find((entry) => entry.id === artistId).active, true, 'expiry must not deactivate or delete the artist record');
artistBeforeExpiry.expiresAt = '2099-12-31';
storage.set('basamat.artist-registry.v1', JSON.stringify(stateBeforeExpiry));
const renewedWindow = { fetch: nativeFetch };
vm.runInNewContext(source, { ...context, window: renewedWindow }, { filename: 'static-api-renewal.js' });
const renewedProfileResponse = await renewedWindow.fetch(`/api/public-profile?id=${encodeURIComponent(artistId)}`);
assert.equal(renewedProfileResponse.status, 200, 'a future expiry should republish the profile in the static fallback');
assert.equal((await renewedProfileResponse.json()).artist.expiresAt, '2099-12-31');

console.log('OK static browser fallback preserves private data, resumes interrupted approvals, and hides then restores expired artist profiles');
