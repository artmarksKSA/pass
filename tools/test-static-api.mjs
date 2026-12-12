import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/js/static-api.js', import.meta.url), 'utf8');
const seed = await readFile(new URL('../data/demo-registry.json', import.meta.url), 'utf8');
const storage = new Map();
const fixedNow = '2026-12-09T12:00:00.000Z';
class TestDate extends Date {
  constructor(...args) { super(...(args.length ? args : [fixedNow])); }
  static now() { return Date.parse(fixedNow); }
}
const location = new URL('https://preview.example/apply/');
const document = { currentScript: { src: 'https://preview.example/assets/js/static-api.js?v=test' } };
const nativeFetch = async (input) => {
  const url = new URL(typeof input === 'string' ? input : (input.url || input.toString()));
  if (url.pathname === '/data/demo-registry.json') {
    return new Response(seed, { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
};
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

const artistId = 'AM-ARTIST-2026-0001';
const legacyStoredState = JSON.parse(seed);
legacyStoredState.artists[0].cardNumber = 'BM-2026-0001';
const autoCardRequestId = 'REQ-2026-AUTO-CARD';
legacyStoredState.applications.push({
  id: autoCardRequestId, submittedAt: fixedNow, status: 'pending',
  profile: {
    displayName: { ar: 'فنان جديد', en: 'New Artist' }, city: { ar: 'وارسو', en: 'Warsaw' },
    specialty: { ar: 'رسم', en: 'Drawing' }, bio: { ar: '', en: '' }, exhibitionCount: 1,
    socials: [], portfolioUrl: '', image: null
  },
  contact: { email: 'new-artist@example.invalid', phone: '' },
  works: [], certificates: [], interviews: [], releases: [], reviewNote: '', artistId: null, cardNumber: ''
});
const legacyDemoProfile = legacyStoredState.artists[0].profile;
legacyDemoProfile.bio = { ar: 'نبذة قديمة', en: 'Old sample bio' };
legacyDemoProfile.image.url = '/assets/demo/artist-portrait.svg';
legacyDemoProfile.socials.push(
  { platform: 'facebook', url: 'https://facebook.com/demo.artist' },
  { platform: 'linkedin', url: 'https://linkedin.com/in/demo-artist' },
  { platform: 'youtube', url: 'https://youtube.com/@demoartist' },
  { platform: 'tiktok', url: 'https://tiktok.com/@demoartist' },
  { platform: 'behance', url: 'https://behance.net/demoartist' },
  { platform: 'snapchat', url: 'https://snapchat.com/add/demoartist' }
);
storage.set('basamat.artist-registry.v1', JSON.stringify(legacyStoredState));
const initialDashboard = await get('/api/admin/dashboard').then((response) => response.json());
assert.equal(initialDashboard.artists?.[0]?.id, artistId);
assert.equal(initialDashboard.artists[0].cardNumber, 'AM-AP-0001', 'old browser storage should migrate the demo card to the new public ID');
assert.equal(initialDashboard.artists[0].profile.socials.length, 4, 'old browser storage should migrate the sample to four links');
assert.equal(initialDashboard.artists[0].profile.image.url.endsWith('?v=20261209bb'), true, 'old browser storage should pick up the updated artist icon');
const migratedStoredState = JSON.parse(storage.get('basamat.artist-registry.v1'));
assert.equal(migratedStoredState.artists[0].cardNumber, 'AM-AP-0001', 'the card ID migration should persist to browser storage');
assert.equal(migratedStoredState.artists[0].profile.socials.length, 4, 'the sample migration should persist without clearing other browser data');
assert.deepEqual(migratedStoredState.artists[0].profile.bio, JSON.parse(seed).artists[0].profile.bio);
const autoCardApproval = await patch(`/api/admin/applications/${encodeURIComponent(autoCardRequestId)}`, { action: 'approve' }).then((response) => response.json());
assert.equal(autoCardApproval.ok, true);
assert.equal(autoCardApproval.artist.cardNumber, 'AM-AP-0002', 'the static API should generate the next serial after the demo card');
assert.equal((await get('/api/public-profile?id=AM-AP-0002')).status, 200, 'the generated static card ID should resolve to its profile');
const generated = await post('/api/admin/artist-edit-link', { requestId: artistId });
const link = await generated.json();
assert.equal(generated.status, 200, JSON.stringify(link));
assert.equal(link.ok, true);
const invalidEditor = await get(`/api/artist-editor?requestId=${encodeURIComponent(artistId)}&token=wrong`);
assert.equal(invalidEditor.status, 403);

const editorResponse = await get(`/api/artist-editor?requestId=${encodeURIComponent(link.requestId)}&token=${encodeURIComponent(link.token)}`);
const editor = await editorResponse.json();
assert.equal(editor.ok, true);
assert.equal(editor.profile.exhibitionCount, 10);
assert.equal(editor.profile.socials.length, 4, 'the sample profile should show exactly four contact links');
assert.deepEqual(editor.profile.socials.map((item) => item.platform), ['instagram', 'x', 'website', 'store']);
assert.equal(editor.profile.socials.some((item) => item.platform === 'store'), true, 'the static fallback should preserve an artist online-store link');
assert.equal(editor.counts.works, 10);
assert.equal(editor.limits.maxNewWorks, 490);
assert.equal(editor.counts.interviews, 10, 'private and public links count against the edit limit');
assert.equal(editor.limits.maxNewInterviews, 490);
assert.equal(editor.counts.releases, 10);
assert.equal(editor.limits.maxNewReleases, 490);
assert.equal('contact' in editor, false);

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
assert.equal(beforeApproval.artist.displayName.en, 'Demo Artist');
assert.equal(beforeApproval.artist.expiresAt, '2027-12-01T12:00:00.000Z');
assert.equal(beforeApproval.artist.stats.exhibitions, 10);
assert.equal(beforeApproval.artist.works.length, 10);
assert.equal(beforeApproval.artist.interviews.length, 10, 'unapproved interview additions stay hidden');
assert.equal(beforeApproval.artist.releases.length, 10, 'unapproved release additions stay hidden');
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
assert.equal(afterApproval.artist.displayName.en, 'Demo Artist', 'artist-edit proposals cannot change identity fields');
assert.equal(afterApproval.artist.stats.works, 11);
assert.equal(afterApproval.artist.stats.certificates, 11);
assert.equal(afterApproval.artist.stats.exhibitions, 6);
assert.equal(afterApproval.artist.stats.interviews, 11);
assert.equal(afterApproval.artist.releases.length, 11, 'all approved artist-edit releases become public');
assert.equal(afterApproval.artist.releases.at(-1).type.en, 'Book');
assert.equal(afterApproval.artist.releases.at(-1).title.en, 'Colors from Nature');
assert.equal(afterApproval.artist.stats.releases, 11);
assert.equal(afterApproval.artist.stats.achievements, 33, 'published interviews and releases count as achievements');
assert.equal(afterApproval.artist.works.length, 11);
assert.equal(afterApproval.artist.works.at(-1).title.en, 'Added Work');
assert.equal(afterApproval.artist.certificates.length, 11);
assert.equal(afterApproval.artist.certificates.at(-1).title.en, 'Added Certificate');
assert.equal(afterApproval.artist.interviews.length, 11, 'only one of the two new links becomes public');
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
assert.equal(afterEmptySelection.artist.interviews.length, 11, 'an empty edit selection must preserve all already public interviews');
assert.equal(afterEmptySelection.artist.interviews.some((item) => item.title.en === 'Unpublished Interview'), false);
assert.equal(afterEmptySelection.artist.stats.interviews, 11);
assert.equal(afterEmptySelection.artist.releases.length, 11, 'subsequent edit approvals preserve existing public releases');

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
  baseWorks: 11,
  baseCertificates: 11,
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
assert.equal(privateDuringRecovery.artist.works.length, 11, 'staged static works remain hidden until a retry completes');
const interruptedDashboard = await recoveryGet('/api/admin/dashboard').then((response) => response.json());
assert.equal(interruptedDashboard.pendingEdits.some((edit) => edit.changeId === recoveryChangeId && edit.status === 'approving'), true);
const recoveryApproval = await recoveryPatch(`/api/admin/artist-edits/${encodeURIComponent(recoveryChangeId)}`, { decision: 'approve' }).then((response) => response.json());
assert.equal(recoveryApproval.ok, true, JSON.stringify(recoveryApproval));
const publicAfterRecovery = await recoveryGet(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(publicAfterRecovery.artist.stats.exhibitions, 7);
assert.equal(publicAfterRecovery.artist.works.length, 12, 'the retry should expose exactly one recovery work');
assert.equal(publicAfterRecovery.artist.works.at(-1).id, recoveryWorkId);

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
