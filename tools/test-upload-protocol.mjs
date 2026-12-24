import assert from 'node:assert/strict';
import { saveApplicationDraftInChunks, submitApplicationInChunks, submitArtistEditInChunks } from '../assets/js/sheets-submit.js';

let state;
let failNextBatch = false;
let publicSocialsProtocol = 1;
let artistExistingEditProtocol = 0;
let artistSocialEditProtocol = 0;
const postedPayloads = [];
const jsonpWindow = {
  SHEETS_WEB_APP_URL: 'https://example.test/macros/s/test/exec',
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  addEventListener() {},
  removeEventListener() {}
};

globalThis.window = jsonpWindow;
globalThis.document = {
  head: {
    append(script) {
      const params = new URL(script.src).searchParams;
      const callback = params.get('callback');
      queueMicrotask(() => {
        const payload = params.get('action') === 'capabilities'
          ? { ok: true, uploadProtocol: 3, maxItemsPerChunk: 4, interviewProtocol: 1, releaseProtocol: 1, publicSocialsProtocol, artistExistingEditProtocol, artistSocialEditProtocol, applicationDrafts: 1 }
          : {
            ok: true,
            requestId: params.get('requestId'),
            applicationId: params.get('requestId'),
            status: state.status,
            expectedWorks: state.expectedWorks,
            expectedCertificates: state.expectedCertificates,
            expectedInterviews: state.expectedInterviews,
            expectedReleases: state.expectedReleases,
            savedWorks: state.works.size,
            savedCertificates: state.certificates.size,
            savedInterviews: state.interviews.size,
            savedReleases: state.releases.size
          };
        jsonpWindow[callback](payload);
      });
    }
  },
  createElement(tag) {
    assert.equal(tag, 'script');
    let src = '';
    return {
      addEventListener() {},
      remove() {},
      set src(value) { src = value; },
      get src() { return src; }
    };
  }
};

globalThis.FileReader = class {
  async readAsDataURL(blob) {
    try {
      const bytes = Buffer.from(await blob.arrayBuffer());
      this.result = `data:${blob.type};base64,${bytes.toString('base64')}`;
      this.onload?.();
    } catch (error) {
      this.onerror?.(error);
    }
  }
};

function emptyState() {
  return {
    requestId: '',
    status: 'missing',
    expectedWorks: 0,
    expectedCertificates: 0,
    expectedInterviews: 0,
    expectedReleases: 0,
    works: new Set(),
    certificates: new Set(),
    interviews: new Set(),
    releases: new Set()
  };
}

function receive(payload) {
  postedPayloads.push(payload);
  if (['start', 'artist-edit-start'].includes(payload.action)) {
    state.requestId = payload.requestId;
    state.expectedWorks = payload.worksCount;
    state.expectedCertificates = payload.certificatesCount;
    state.expectedInterviews = payload.interviewsCount;
    state.expectedReleases = payload.releasesCount;
    state.status = 'uploading';
    return { ok: true, applicationId: payload.requestId };
  }
  if (['append', 'artist-edit-append'].includes(payload.action)) {
    if (failNextBatch) {
      failNextBatch = false;
      return { ok: false, error: 'simulated-batch-loss' };
    }
    const saved = payload.kind === 'works' ? state.works : payload.kind === 'certificates' ? state.certificates
      : payload.kind === 'interviews' ? state.interviews : state.releases;
    for (const item of payload.items) saved.add(item.index);
    return { ok: true, applicationId: payload.requestId };
  }
  if (['complete', 'artist-edit-complete'].includes(payload.action)) {
    if (state.works.size !== state.expectedWorks || state.certificates.size !== state.expectedCertificates
      || state.interviews.size !== state.expectedInterviews || state.releases.size !== state.expectedReleases) {
      return { ok: false, error: 'incomplete' };
    }
    state.status = payload.action === 'artist-edit-complete' ? 'pending' : 'complete';
    return { ok: true, applicationId: payload.requestId };
  }
  throw new Error(`Unexpected Apps Script action: ${payload.action}`);
}

globalThis.fetch = async (_url, options = {}) => {
  if (options.method !== 'POST') throw new Error('Unexpected fetch method');
  if (options.mode !== 'no-cors') throw new TypeError('Simulated Apps Script CORS response');
  const payload = JSON.parse(options.body);
  const result = receive(payload);
  return {
    ok: false,
    type: 'opaque',
    async text() { throw new TypeError('Opaque response body is unavailable'); },
    result
  };
};

function makeItems(kind, count) {
  return Array.from({ length: count }, (_, index) => kind === 'works'
    ? { title: { ar: `عمل ${index + 1}`, en: `Work ${index + 1}` }, year: '2025', fileField: `work-${index}` }
    : kind === 'certificates'
      ? { title: { ar: `شهادة ${index + 1}`, en: `Certificate ${index + 1}` }, issuer: { ar: 'جهة', en: 'Issuer' }, year: '2025', fileField: `certificate-${index}` }
      : kind === 'interviews'
        ? { title: { ar: `مقابلة ${index + 1}`, en: `Interview ${index + 1}` }, url: `https://example.org/interviews/${index + 1}` }
        : { type: { ar: 'برنامج فني', en: 'Art program' }, title: { ar: `إصدار ${index + 1}`, en: `Release ${index + 1}` }, description: { ar: 'وصف الإصدار', en: 'Release description' }, url: `https://example.org/releases/${index + 1}` });
}

function makeFiles(count, type) {
  return Array.from({ length: count }, () => new Blob(['mock attachment'], { type }));
}

try {
  state = emptyState();
  postedPayloads.length = 0;
  const progress = [];
  const works = makeItems('works', 501);
  const certificates = makeItems('certificates', 501);
  const interviews = makeItems('interviews', 500);
  const releases = makeItems('releases', 500);
  const file = new Blob(['mock portrait'], { type: 'image/png' });
  const result = await submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-0123456789ABCDEF',
    payload: { profile: { displayName: { ar: 'فنانة اختبار', en: 'Test Artist' } }, contact: {}, works, certificates, interviews, releases },
    profileImage: file,
    workFiles: makeFiles(501, 'image/png'),
    certificateFiles: makeFiles(501, 'application/pdf'),
    onProgress: (update) => progress.push(update)
  });

  const appendPayloads = postedPayloads.filter((payload) => payload.action === 'append');
  assert.equal(appendPayloads.length, 502, 'categories above 500 should still be sent in 4-item batches');
  assert.ok(appendPayloads.every((payload) => payload.items.length >= 1 && payload.items.length <= 4));
  assert.equal(appendPayloads.reduce((count, payload) => count + payload.items.length, 0), 2002);
  assert.equal(appendPayloads.filter((payload) => payload.kind === 'interviews').length, 125);
  assert.equal(appendPayloads.filter((payload) => payload.kind === 'interviews').every((payload) => payload.items.every((item) => !item.image && !item.file && item.url.startsWith('https://'))), true, 'interview chunks carry only HTTPS links and text, not files');
  assert.equal(appendPayloads.filter((payload) => payload.kind === 'releases').length, 125);
  assert.equal(appendPayloads.filter((payload) => payload.kind === 'releases').every((payload) => payload.items.every((item) => !item.image && !item.file && item.url.startsWith('https://') && item.type && item.description)), true, 'release batches carry bilingual metadata and no uploaded files');
  assert.equal(appendPayloads.filter((payload) => ['works', 'certificates'].includes(payload.kind)).some((payload) => payload.items.some((item) => !item.image?.base64 && !item.file?.base64)), false);
  assert.equal(result.verified, true, 'the completed upload should be confirmed by the read-only status endpoint');
  assert.equal(state.status, 'complete');
  assert.equal(state.works.size, 501);
  assert.equal(state.certificates.size, 501);
  assert.equal(state.interviews.size, 500);
  assert.equal(state.releases.size, 500);
  assert.equal(progress.at(-1).completed, 2003);
  assert.equal(progress.at(-1).total, 2003);
  await assert.rejects(submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-OPTIONAL-LIMIT-01',
    payload: { profile: {}, contact: {}, works: makeItems('works', 1), certificates: [], interviews: makeItems('interviews', 501) },
    workFiles: makeFiles(1, 'image/png'), certificateFiles: []
  }), /application-item-limit/, 'the 500-item cap remains scoped to interviews, not artworks or certificates');

  // A FileReader failure can be a browser-specific API failure rather than an
  // inaccessible file. The arrayBuffer fallback must preserve exact bytes.
  const normalReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsDataURL() { queueMicrotask(() => this.onerror?.()); }
  };
  state = emptyState();
  postedPayloads.length = 0;
  const fallbackPdf = new Blob(['fallback-pdf'], { type: 'application/pdf' });
  await submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-FILEREADER-FALLBACK',
    payload: { profile: {}, contact: {}, works: makeItems('works', 1), certificates: makeItems('certificates', 1) },
    workFiles: makeFiles(1, 'image/png'), certificateFiles: [fallbackPdf]
  });
  const fallbackBatch = postedPayloads.find((payload) => payload.action === 'append' && payload.kind === 'certificates');
  assert.equal(fallbackBatch.items[0].file.base64, Buffer.from('fallback-pdf').toString('base64'));
  globalThis.FileReader = normalReader;

  // Simulate a genuinely inaccessible file in a later batch. No partial batch
  // or completion is sent; the precise file is reported, and a replacement
  // can resume earlier batches with the same ID without duplicating orders.
  state = emptyState();
  postedPayloads.length = 0;
  const inaccessible = new Blob(['unavailable'], { type: 'application/pdf' });
  inaccessible.arrayBuffer = async () => { throw new Error('file unavailable'); };
  const retryFiles = makeFiles(5, 'application/pdf');
  retryFiles[4] = inaccessible;
  const retryRequest = {
    requestId: 'REQ-FILE-READ-RETRY',
    payload: { profile: {}, contact: {}, works: makeItems('works', 1), certificates: makeItems('certificates', 5) },
    workFiles: makeFiles(1, 'image/png'), certificateFiles: retryFiles
  };
  await assert.rejects(submitApplicationInChunks('https://example.test/macros/s/test/exec', retryRequest), (error) => {
    assert.equal(error.message, 'file-read-failed');
    assert.equal(error.attachment, inaccessible);
    return true;
  });
  assert.equal(state.certificates.size, 4);
  assert.equal(postedPayloads.some((payload) => payload.action === 'complete'), false);
  retryFiles[4] = new Blob(['replacement'], { type: 'application/pdf' });
  const resumedFileRead = await submitApplicationInChunks('https://example.test/macros/s/test/exec', retryRequest);
  assert.equal(resumedFileRead.verified, true);
  assert.equal(state.certificates.size, 5);
  const replacementBatch = postedPayloads.filter((payload) => payload.action === 'append' && payload.kind === 'certificates').at(-1);
  assert.equal(replacementBatch.items[0].file.base64, Buffer.from('replacement').toString('base64'));

  // Draft errors carry the same attachment identity; an error never claims
  // that an incomplete draft is saved or sent.
  const normalFetch = globalThis.fetch;
  const draftActions = [];
  globalThis.fetch = async (_url, options = {}) => {
    const body = JSON.parse(options.body);
    draftActions.push(body.action);
    return { ok: true, async text() { return JSON.stringify({ ok: true }); } };
  };
  await assert.rejects(saveApplicationDraftInChunks('https://example.test/macros/s/test/exec', {
    draftId: `DRAFT-${'A'.repeat(32)}`, token: 'B'.repeat(64),
    data: { profile: {}, works: [], certificates: [{}] },
    workFiles: [], certificateFiles: [inaccessible]
  }), (error) => error.message === 'file-read-failed' && error.attachment === inaccessible);
  assert.deepEqual(draftActions, ['application-draft-start']);
  globalThis.fetch = normalFetch;

  state = emptyState();
  postedPayloads.length = 0;
  publicSocialsProtocol = 0;
  await assert.rejects(submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-PUBLIC-SOCIALS-OLD',
    payload: {
      profile: { socials: [{ platform: 'email', url: 'mailto:public@example.org' }] },
      contact: {}, works: makeItems('works', 1), certificates: []
    },
    workFiles: makeFiles(1, 'image/png'), certificateFiles: []
  }), /sheets-public-socials-outdated/, 'public contact links must not be silently dropped by an outdated Apps Script deployment');
  await assert.rejects(saveApplicationDraftInChunks('https://example.test/macros/s/test/exec', {
    draftId: `DRAFT-${'A'.repeat(32)}`,
    token: 'B'.repeat(64),
    data: {
      profile: { socials: [{ platform: 'whatsapp', url: 'https://wa.me/48123456789' }] },
      works: [], certificates: []
    },
    workFiles: [], certificateFiles: []
  }), /sheets-public-socials-outdated/, 'drafts must also retain public links rather than silently losing them');
  assert.equal(postedPayloads.length, 0, 'the app must stop before uploading when the endpoint lacks the public-socials protocol');
  publicSocialsProtocol = 1;

  state = emptyState();
  postedPayloads.length = 0;
  const correctionRequest = { requestId: 'REQ-EDIT-SAFE', token: 'token', changeId: 'EDIT-SAFE-01', profile: { exhibitionCount: 1 },
    profileChanges: { revision: 'revision', fields: { 'النبذة (عربي)': 'جديد' } }, works: [], certificates: [], workFiles: [], certificateFiles: [] };
  await assert.rejects(submitArtistEditInChunks('https://example.test/macros/s/test/exec', correctionRequest), /artist-existing-edit-unavailable/,
    'outdated deployments must not silently discard profile corrections');
  assert.equal(postedPayloads.length, 0);
  await assert.rejects(submitArtistEditInChunks('', correctionRequest), /artist-existing-edit-unavailable/,
    'mock fallback must not silently discard profile corrections');
  artistExistingEditProtocol = 1;
  const correctionResult = await submitArtistEditInChunks('https://example.test/macros/s/test/exec', correctionRequest);
  assert.equal(correctionResult.verified, true);
  assert.deepEqual(postedPayloads.find((item) => item.action === 'artist-edit-start').profileChanges, correctionRequest.profileChanges);
  state = emptyState(); postedPayloads.length = 0;
  const socialRequest = { ...correctionRequest, changeId: 'EDIT-SOCIAL-01', profileChanges: {
    revision: 'revision', socialRevision: 'social-revision', fields: { 'روابط التواصل': 'website: https://example.org/' }
  } };
  await assert.rejects(submitArtistEditInChunks('https://example.test/macros/s/test/exec', socialRequest), /artist-existing-edit-unavailable/,
    'social corrections must not reach older servers that ignore social revisions');
  assert.equal(postedPayloads.length, 0);
  artistSocialEditProtocol = 1;
  assert.equal((await submitArtistEditInChunks('https://example.test/macros/s/test/exec', socialRequest)).verified, true);
  assert.deepEqual(postedPayloads.find((item) => item.action === 'artist-edit-start').profileChanges, socialRequest.profileChanges);
  artistSocialEditProtocol = 0;
  artistExistingEditProtocol = 0;
  state = emptyState();
  postedPayloads.length = 0;
  const editResult = await submitArtistEditInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-EDIT-CAPACITY-01', token: 'test-edit-token', changeId: 'EDIT-CAPACITY-OVER-500',
    profile: { exhibitionCount: 3 },
    works: makeItems('works', 501), certificates: makeItems('certificates', 501),
    workFiles: makeFiles(501, 'image/png'), certificateFiles: makeFiles(501, 'application/pdf')
  });
  const editAppendPayloads = postedPayloads.filter((payload) => payload.action === 'artist-edit-append');
  assert.equal(editAppendPayloads.length, 252, 'artist edits should also upload more than 500 works and certificates in 4-item batches');
  assert.ok(editAppendPayloads.every((payload) => payload.items.length >= 1 && payload.items.length <= 4));
  assert.equal(editAppendPayloads.filter((payload) => payload.kind === 'works').reduce((count, payload) => count + payload.items.length, 0), 501);
  assert.equal(editAppendPayloads.filter((payload) => payload.kind === 'certificates').reduce((count, payload) => count + payload.items.length, 0), 501);
  assert.equal(editResult.verified, true);
  assert.equal(state.status, 'pending');
  console.log('OK application and artist-edit uploads handle over 500 works and certificates in verified 4-item batches while preserving optional-item limits');

  state = emptyState();
  failNextBatch = true;
  const smallWorks = makeItems('works', 5);
  await assert.rejects(submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-FAIL000000000001',
    payload: { profile: {}, contact: {}, works: smallWorks, certificates: [] },
    profileImage: null,
    workFiles: makeFiles(5, 'image/png'),
    certificateFiles: []
  }), /sheets-upload-incomplete/);
  assert.equal(state.status, 'uploading', 'a lost batch must not be presented as a successful submission');
  const retried = await submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-FAIL000000000001',
    payload: { profile: {}, contact: {}, works: smallWorks, certificates: [] },
    profileImage: null,
    workFiles: makeFiles(5, 'image/png'),
    certificateFiles: []
  });
  assert.equal(retried.verified, true, 'a retry with the same ID should resume and complete missing batches');
  assert.equal(state.works.size, 5);
  console.log('OK incomplete uploads are detected and safely resumed on retry');
} finally {
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.FileReader;
  delete globalThis.fetch;
}
