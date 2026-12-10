import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
const sheets = new Map();
const driveFiles = [];
const sharedDriveFiles = new Set();
const scriptProperties = new Map();
const translationCache = new Map();
let translationCalls = 0;
let uploadFolder = null;

class MockRange {
  constructor(sheet, row, column, rowCount = 1, columnCount = 1) {
    this.sheet = sheet;
    this.row = row;
    this.column = column;
    this.rowCount = rowCount;
    this.columnCount = columnCount;
  }

  getDisplayValues() {
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) => {
        const value = this.sheet.rows[this.row + rowOffset - 1]?.[this.column + columnOffset - 1];
        return value == null ? '' : String(value);
      }));
  }

  getValue() {
    return this.sheet.rows[this.row - 1]?.[this.column - 1] ?? '';
  }

  getDisplayValue() {
    const value = this.getValue();
    return value == null ? '' : String(value);
  }

  setValue(value) {
    this.sheet.ensureRow(this.row);
    this.sheet.rows[this.row - 1][this.column - 1] = value;
    return this;
  }

  setValues(values) {
    values.forEach((row, rowOffset) => {
      this.sheet.ensureRow(this.row + rowOffset);
      row.forEach((value, columnOffset) => {
        this.sheet.rows[this.row + rowOffset - 1][this.column + columnOffset - 1] = value;
      });
    });
    return this;
  }

  setFontWeight() { return this; }
  setBackground() { return this; }

  createTextFinder(value) {
    return new MockTextFinder(this.sheet, this.column, String(value));
  }
}

class MockTextFinder {
  constructor(sheet, column, value) {
    this.sheet = sheet;
    this.column = column;
    this.value = value;
  }

  matchEntireCell() { return this; }

  findNext() {
    const index = this.sheet.rows.findIndex((row) => String(row[this.column - 1] ?? '') === this.value);
    return index < 0 ? null : { getRow: () => index + 1 };
  }
}

class MockSheet {
  constructor(name) {
    this.name = name;
    this.rows = [];
  }

  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map((row) => row.length)); }
  setFrozenRows() {}

  ensureRow(rowNumber) {
    while (this.rows.length < rowNumber) this.rows.push([]);
  }

  appendRow(values) {
    this.rows.push([...values]);
  }

  getRange(...args) {
    if (typeof args[0] === 'string') {
      assert.equal(args[0], 'A:A');
      return new MockRange(this, 1, 1, Math.max(1, this.getLastRow()), 1);
    }
    return new MockRange(this, args[0], args[1], args[2] || 1, args[3] || 1);
  }
}

const workbook = {
  getSheetByName(name) { return sheets.get(name) || null; },
  insertSheet(name) {
    const sheet = new MockSheet(name);
    sheets.set(name, sheet);
    return sheet;
  }
};

const context = {
  SpreadsheetApp: { getActiveSpreadsheet: () => workbook, flush() {} },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (key) => key === 'ADMIN_KEY' ? 'test-admin-key' : (scriptProperties.get(key) ?? null),
      setProperty(key, value) { scriptProperties.set(key, String(value)); return this; }
    })
  },
  CacheService: {
    getScriptCache: () => ({
      get: (key) => translationCache.has(key) ? translationCache.get(key) : null,
      put: (key, value) => { translationCache.set(key, String(value)); }
    })
  },
  LanguageApp: {
    translate: (text, source, target) => { translationCalls += 1; return `${target}:${text}`; }
  },
  DriveApp: {
    getFoldersByName() { return { hasNext: () => Boolean(uploadFolder), next: () => uploadFolder }; },
    createFolder() {
      uploadFolder = {
        createFile(blob) {
          const id = `mock-file-${driveFiles.length + 1}`;
          driveFiles.push({ id, blob });
          return { getUrl: () => `https://drive.google.com/file/d/${id}/view` };
        }
      };
      return uploadFolder;
    },
    getFileById(id) { return { setSharing() { sharedDriveFiles.add(id); } }; },
    Access: { ANYONE_WITH_LINK: 'anyone' },
    Permission: { VIEW: 'view' }
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF-8' },
    base64Decode: (value) => Buffer.from(value, 'base64'),
    computeDigest: (_algorithm, value) => createHash('sha256').update(String(value)).digest(),
    base64EncodeWebSafe: (value) => Buffer.from(value).toString('base64url'),
    newBlob: (bytes, type, name) => ({ bytes, type, name })
  },
  ContentService: {
    MimeType: { JSON: 'application/json', JAVASCRIPT: 'application/javascript' },
    createTextOutput(text) {
      return {
        text,
        mimeType: '',
        setMimeType(mimeType) { this.mimeType = mimeType; return this; }
      };
    }
  }
};

vm.runInNewContext(source, context, { filename: 'Code.gs' });

function post(body) {
  const response = context.doPost({ postData: { contents: JSON.stringify(body) } });
  return JSON.parse(response.text);
}

function getJsonp(params, callback) {
  const response = context.doGet({ parameter: { ...params, callback } });
  assert.equal(response.mimeType, 'application/javascript');
  const prefix = `${callback}(`;
  assert.ok(response.text.startsWith(prefix));
  assert.ok(response.text.endsWith(');'));
  return JSON.parse(response.text.slice(prefix.length, -2));
}

const capabilities = getJsonp({ action: 'capabilities' }, 'capabilitiesCallback');
assert.deepEqual(capabilities, {
  ok: true,
  uploadProtocol: 2,
  maxItemsPerType: 500,
  maxItemsPerChunk: 4
});
const translationInput = 'نبذة عن فنان';
const translated = getJsonp({
  action: 'translate', source: 'ar', target: 'en', texts: JSON.stringify([translationInput, ''])
}, 'translationCallback');
assert.deepEqual(translated, { ok: true, source: 'ar', target: 'en', translations: [`en:${translationInput}`, ''] });
assert.equal(translationCalls, 1, 'the Apps Script translation route should translate non-empty strings only');
const cachedTranslation = getJsonp({
  action: 'translate', source: 'ar', target: 'en', texts: JSON.stringify([translationInput])
}, 'cachedTranslationCallback');
assert.deepEqual(cachedTranslation.translations, [`en:${translationInput}`]);
assert.equal(translationCalls, 1, 'repeated translation requests should use script cache');
assert.equal(getJsonp({
  action: 'translate', source: 'ar', target: 'ar', texts: JSON.stringify([translationInput])
}, 'invalidTranslationLanguageCallback').error, 'translation-language-invalid');
assert.equal(getJsonp({
  action: 'translate', source: 'ar', target: 'en', texts: JSON.stringify(['x'.repeat(1201)])
}, 'longTranslationCallback').error, 'translation-text-too-long');
scriptProperties.set('TRANSLATION_DAY', new Date().toISOString().slice(0, 10));
scriptProperties.set('TRANSLATION_COUNT', '3000');
assert.equal(getJsonp({
  action: 'translate', source: 'ar', target: 'en', texts: JSON.stringify(['كلمة جديدة'])
}, 'translationQuotaCallback').error, 'translation-daily-limit');
assert.equal(translationCalls, 1, 'the daily translation limit should reject uncached text without calling LanguageApp');
assert.equal(getJsonp({ action: 'status', requestId: 'REQ-2026-MISSING00000001' }, 'missingCallback').status, 'missing');

const requestId = 'REQ-2026-TEST000000000001';
const started = post({
  action: 'start',
  requestId,
  submittedAt: '2026-12-09T10:00:00.000Z',
  profile: { displayName: { ar: 'فنانة اختبار', en: 'Test Artist' }, exhibitionCount: 400 },
  contact: { email: 'artist@example.invalid', phone: '+48 123 456 789' },
  worksCount: 500,
  certificatesCount: 500,
  profileImage: null
});
assert.equal(started.ok, true);
assert.equal(started.uploadProtocol, 2);

function makeWork(index) {
  return {
    index,
    title: { ar: `عمل ${index + 1}`, en: `Work ${index + 1}` },
    year: '2025',
    medium: { ar: 'رسم', en: 'Drawing' },
    description: { ar: '', en: '' },
    image: { name: `work-${index + 1}.png`, type: 'image/png', base64: 'aGk=' }
  };
}

function makeCertificate(index) {
  return {
    index,
    title: { ar: `شهادة ${index + 1}`, en: `Certificate ${index + 1}` },
    issuer: { ar: 'جهة اختبار', en: 'Test Body' },
    year: '2025',
    file: { name: `certificate-${index + 1}.pdf`, type: 'application/pdf', base64: 'JVBERi0xLjQ=' }
  };
}

const firstWorkBatch = [0, 1, 2, 3].map(makeWork);
assert.equal(post({ action: 'append', requestId, kind: 'works', items: firstWorkBatch }).ok, true);
assert.equal(post({ action: 'append', requestId, kind: 'works', items: firstWorkBatch }).ok, true, 'replayed batches should be idempotent');
for (let offset = 4; offset < 500; offset += 4) {
  assert.equal(post({ action: 'append', requestId, kind: 'works', items: Array.from({ length: 4 }, (_, index) => makeWork(offset + index)) }).ok, true);
}
for (let offset = 0; offset < 500; offset += 4) {
  assert.equal(post({ action: 'append', requestId, kind: 'certificates', items: Array.from({ length: 4 }, (_, index) => makeCertificate(offset + index)) }).ok, true);
}
assert.equal(driveFiles.length, 1000, 'replaying a batch must not duplicate Drive files');

const completed = post({ action: 'complete', requestId });
assert.equal(completed.ok, true);
const status = getJsonp({ action: 'status', requestId }, 'statusCallback');
assert.equal(status.status, 'complete');
assert.equal(status.expectedWorks, 500);
assert.equal(status.expectedCertificates, 500);
assert.equal(status.savedWorks, 500);
assert.equal(status.savedCertificates, 500);
assert.equal(status.requestId, requestId);

const pendingId = 'REQ-2026-PENDING000000001';
assert.equal(post({
  action: 'start', requestId: pendingId, worksCount: 1, certificatesCount: 0,
  profile: {}, contact: {}, profileImage: null
}).ok, true);
const pendingStatus = getJsonp({ action: 'status', requestId: pendingId }, 'pendingCallback');
assert.equal(pendingStatus.status, 'uploading');
assert.equal(pendingStatus.savedWorks, 0);
assert.equal(post({
  action: 'append', requestId: pendingId, kind: 'works',
  items: [0, 1, 2, 3, 4].map(makeWork)
}).ok, false, 'the Apps Script endpoint should enforce the advertised 4-file batch size');
const adminList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'adminCallback');
assert.equal(adminList.ok, true);
assert.equal(adminList.requests.some((row) => row['رقم الطلب'] === requestId), true);
assert.equal(adminList.requests.find((row) => row['رقم الطلب'] === requestId)['عدد المعارض'], '400');
assert.equal(adminList.requests.some((row) => row['رقم الطلب'] === pendingId), false, 'unfinished uploads must stay out of the admin queue');
assert.equal(post({ action: 'complete', requestId: pendingId }).ok, false, 'an incomplete request cannot be finalized');
const approval = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'معتمد', cardNumber: 'BM-2026-0001'
}, 'approvalCallback');
assert.equal(approval.ok, true);
const publicProfiles = getJsonp({ action: 'profiles' }, 'publicProfilesCallback');
const publicArtist = publicProfiles.artists.find((artist) => artist.id === requestId);
assert.ok(publicArtist, 'approved artists should appear in the public profile list');
assert.equal(publicArtist.stats.certificates, 500);
assert.equal(publicArtist.certificates.length, publicArtist.stats.certificates, 'the visible certificate list should match the public counter');
assert.deepEqual(publicArtist.certificates[0], {
  title: { ar: 'شهادة 1', en: 'Certificate 1' },
  issuer: { ar: 'جهة اختبار', en: 'Test Body' },
  year: '2025'
});
assert.equal('fileUrl' in publicArtist.certificates[0], false, 'uploaded certificate documents should stay private by default');
assert.equal(sharedDriveFiles.has('mock-file-1'), true, 'approved artwork images remain publicly readable');
assert.equal(sharedDriveFiles.has('mock-file-501'), false, 'certificate documents must not be shared automatically');
console.log('OK Apps Script accepts 500 works and 500 certificates, exposes certificate details that match the public counter without sharing uploaded certificate files, verifies completion, resumes duplicate batches, and hides unfinished uploads');
