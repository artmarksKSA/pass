import assert from 'node:assert/strict';
import { submitApplicationInChunks } from '../assets/js/sheets-submit.js';

let state;
let failNextBatch = false;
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
          ? { ok: true, uploadProtocol: 2, maxItemsPerType: 500, maxItemsPerChunk: 4 }
          : {
            ok: true,
            requestId: params.get('requestId'),
            applicationId: params.get('requestId'),
            status: state.status,
            expectedWorks: state.expectedWorks,
            expectedCertificates: state.expectedCertificates,
            savedWorks: state.works.size,
            savedCertificates: state.certificates.size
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
    works: new Set(),
    certificates: new Set()
  };
}

function receive(payload) {
  postedPayloads.push(payload);
  if (payload.action === 'start') {
    state.requestId = payload.requestId;
    state.expectedWorks = payload.worksCount;
    state.expectedCertificates = payload.certificatesCount;
    state.status = 'uploading';
    return { ok: true, applicationId: payload.requestId };
  }
  if (payload.action === 'append') {
    if (failNextBatch) {
      failNextBatch = false;
      return { ok: false, error: 'simulated-batch-loss' };
    }
    const saved = payload.kind === 'works' ? state.works : state.certificates;
    for (const item of payload.items) saved.add(item.index);
    return { ok: true, applicationId: payload.requestId };
  }
  if (payload.action === 'complete') {
    if (state.works.size !== state.expectedWorks || state.certificates.size !== state.expectedCertificates) {
      return { ok: false, error: 'incomplete' };
    }
    state.status = 'complete';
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
    : { title: { ar: `شهادة ${index + 1}`, en: `Certificate ${index + 1}` }, issuer: { ar: 'جهة', en: 'Issuer' }, year: '2025', fileField: `certificate-${index}` });
}

function makeFiles(count, type) {
  return Array.from({ length: count }, () => new Blob(['mock attachment'], { type }));
}

try {
  state = emptyState();
  postedPayloads.length = 0;
  const progress = [];
  const works = makeItems('works', 500);
  const certificates = makeItems('certificates', 500);
  const file = new Blob(['mock portrait'], { type: 'image/png' });
  const result = await submitApplicationInChunks('https://example.test/macros/s/test/exec', {
    requestId: 'REQ-2026-0123456789ABCDEF',
    payload: { profile: { displayName: { ar: 'فنانة اختبار', en: 'Test Artist' } }, contact: {}, works, certificates },
    profileImage: file,
    workFiles: makeFiles(500, 'image/png'),
    certificateFiles: makeFiles(500, 'application/pdf'),
    onProgress: (update) => progress.push(update)
  });

  const appendPayloads = postedPayloads.filter((payload) => payload.action === 'append');
  assert.equal(appendPayloads.length, 250, '500 works and 500 certificates should be sent in 4-item batches');
  assert.ok(appendPayloads.every((payload) => payload.items.length >= 1 && payload.items.length <= 4));
  assert.equal(appendPayloads.reduce((count, payload) => count + payload.items.length, 0), 1000);
  assert.equal(appendPayloads.some((payload) => payload.items.some((item) => !item.image?.base64 && !item.file?.base64)), false);
  assert.equal(result.verified, true, 'the completed upload should be confirmed by the read-only status endpoint');
  assert.equal(state.status, 'complete');
  assert.equal(state.works.size, 500);
  assert.equal(state.certificates.size, 500);
  assert.equal(progress.at(-1).completed, 1001);
  assert.equal(progress.at(-1).total, 1001);
  console.log('OK Apps Script upload protocol handles 500 works and 500 certificates in verified 4-file batches');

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
