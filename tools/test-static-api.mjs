import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/js/static-api.js', import.meta.url), 'utf8');
const seed = await readFile(new URL('../data/demo-registry.json', import.meta.url), 'utf8');
const storage = new Map();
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
  Date,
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
const initialDashboard = await get('/api/admin/dashboard').then((response) => response.json());
assert.equal(initialDashboard.artists?.[0]?.id, artistId);
const generated = await post('/api/admin/artist-edit-link', { requestId: artistId });
const link = await generated.json();
assert.equal(generated.status, 200, JSON.stringify(link));
assert.equal(link.ok, true);
const invalidEditor = await get(`/api/artist-editor?requestId=${encodeURIComponent(artistId)}&token=wrong`);
assert.equal(invalidEditor.status, 403);

const editorResponse = await get(`/api/artist-editor?requestId=${encodeURIComponent(link.requestId)}&token=${encodeURIComponent(link.token)}`);
const editor = await editorResponse.json();
assert.equal(editor.ok, true);
assert.equal(editor.profile.exhibitionCount, 4);
assert.equal(editor.profile.socials.length, 4);
assert.equal(editor.counts.works, 7);
assert.equal(editor.limits.maxNewWorks, 493);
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
  profile: proposedProfile, worksCount: 1, certificatesCount: 1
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
const beforeApproval = await get(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(beforeApproval.artist.displayName.en, 'Demo Artist');
assert.equal(beforeApproval.artist.expiresAt, '2027-12-01T12:00:00.000Z');
assert.equal(beforeApproval.artist.stats.exhibitions, 4);
assert.equal(beforeApproval.artist.works.length, 7);
assert.equal((await post('/api/artist-edits', {
  action: 'artist-edit-complete', requestId: link.requestId, token: link.token, changeId
}).then((response) => response.json())).status, 'pending');
const dashboard = await get('/api/admin/dashboard').then((response) => response.json());
assert.equal(dashboard.pendingEdits.length, 1);
assert.equal(dashboard.pendingEdits[0].works[0].file.url.startsWith('data:image/png;base64,'), true);
assert.equal(dashboard.pendingEdits[0].certificates[0].file.url.startsWith('data:application/pdf;base64,'), true);
const approved = await patch(`/api/admin/artist-edits/${encodeURIComponent(changeId)}`, { decision: 'approve' }).then((response) => response.json());
assert.equal(approved.ok, true);
const afterApproval = await get(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(afterApproval.artist.expiresAt, beforeApproval.artist.expiresAt, 'approved artist edits must not renew the validity term');
assert.equal(afterApproval.artist.displayName.en, 'Demo Artist', 'artist-edit proposals cannot change identity fields');
assert.equal(afterApproval.artist.stats.works, 8);
assert.equal(afterApproval.artist.stats.certificates, 8);
assert.equal(afterApproval.artist.stats.exhibitions, 6);
assert.equal(afterApproval.artist.works.length, 8);
assert.equal(afterApproval.artist.works.at(-1).title.en, 'Added Work');
assert.equal(afterApproval.artist.certificates.length, 8);
assert.equal(afterApproval.artist.certificates.at(-1).title.en, 'Added Certificate');
assert.equal('fileUrl' in afterApproval.artist.certificates.at(-1), false);
assert.deepEqual(afterApproval.artist.socials, editor.profile.socials, 'artist-edit proposals cannot change social links');
assert.equal((await get('/api/admin/dashboard').then((response) => response.json())).pendingEdits.length, 0);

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
  baseWorks: 8,
  baseCertificates: 8,
  expectedWorks: 1,
  expectedCertificates: 0,
  works: [{ index: 0, ...structuredClone(recoveryWork) }],
  certificates: [],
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
assert.equal(privateDuringRecovery.artist.works.length, 8, 'staged static works remain hidden until a retry completes');
const interruptedDashboard = await recoveryGet('/api/admin/dashboard').then((response) => response.json());
assert.equal(interruptedDashboard.pendingEdits.some((edit) => edit.changeId === recoveryChangeId && edit.status === 'approving'), true);
const recoveryApproval = await recoveryPatch(`/api/admin/artist-edits/${encodeURIComponent(recoveryChangeId)}`, { decision: 'approve' }).then((response) => response.json());
assert.equal(recoveryApproval.ok, true, JSON.stringify(recoveryApproval));
const publicAfterRecovery = await recoveryGet(`/api/public-profile?id=${encodeURIComponent(artistId)}`).then((response) => response.json());
assert.equal(publicAfterRecovery.artist.stats.exhibitions, 7);
assert.equal(publicAfterRecovery.artist.works.length, 9, 'the retry should expose exactly one recovery work');
assert.equal(publicAfterRecovery.artist.works.at(-1).id, recoveryWorkId);

console.log('OK static browser fallback preserves private data and resumes interrupted approvals without exposing or duplicating staged work');
