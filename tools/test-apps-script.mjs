import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { addOneCalendarYear } from '../assets/js/artist-validity.js';

const source = await readFile(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
const sheets = new Map();
const driveFiles = [];
const driveFilesById = new Map();
const driveFolders = new Map();
const driveFoldersByName = new Map();
const sharedDriveFiles = new Set();
const driveShareOperations = [];
const scriptProperties = new Map();
const translationCache = new Map();
const projectTriggers = [];
let translationCalls = 0;
let driveFolderSequence = 0;
let uuidSequence = 0;
let failAfterNextAppendOnSheet = '';
let failAfterNextEditStatusValue = '';
const sentEmails = [];
const appLogs = [];
let failMailSend = false;
let failNextLoginSheetRead = false;
let failNextLoginSessionPut = false;
let mockCorrectionCommit = null;

class MockRange {
  constructor(sheet, row, column, rowCount = 1, columnCount = 1) {
    this.sheet = sheet;
    this.row = row;
    this.column = column;
    this.rowCount = rowCount;
    this.columnCount = columnCount;
  }

  getDisplayValues() {
    if (failNextLoginSheetRead && this.sheet.name === 'الطلبات') {
      failNextLoginSheetRead = false;
      throw new Error('simulated transient login sheet error');
    }
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) => {
        const value = this.sheet.rows[this.row + rowOffset - 1]?.[this.column + columnOffset - 1];
        return value == null ? '' : String(value);
      }));
  }

  getValues() {
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) =>
        this.sheet.rows[this.row + rowOffset - 1]?.[this.column + columnOffset - 1] ?? ''));
  }

  getValue() {
    return this.sheet.rows[this.row - 1]?.[this.column - 1] ?? '';
  }

  getDisplayValue() {
    const value = this.getValue();
    return value == null ? '' : String(value);
  }

  getSheet() { return this.sheet; }
  getRow() { return this.row; }
  getLastRow() { return this.row + this.rowCount - 1; }
  getColumn() { return this.column; }
  getLastColumn() { return this.column + this.columnCount - 1; }

  setValue(value) {
    this.sheet.ensureRow(this.row);
    this.sheet.rows[this.row - 1][this.column - 1] = value;
    if (this.sheet.name === 'تعديلات الفنانين' && this.column === 4
      && String(value) === failAfterNextEditStatusValue) {
      failAfterNextEditStatusValue = '';
      throw new Error('simulated failure after the edit status was saved');
    }
    return this;
  }

  clearContent() {
    this.sheet.ensureRow(this.row);
    this.sheet.rows[this.row - 1][this.column - 1] = '';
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
  setFontColor() { return this; }
  setNumberFormat(format) {
    this.sheet.numberFormats.push({ row: this.row, column: this.column, rowCount: this.rowCount, columnCount: this.columnCount, format });
    return this;
  }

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
    this.conditionalFormatRules = [];
    this.numberFormats = [];
  }

  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map((row) => row.length)); }
  getMaxRows() { return 1000; }
  getConditionalFormatRules() { return [...this.conditionalFormatRules]; }
  setConditionalFormatRules(rules) { this.conditionalFormatRules = [...rules]; }
  setFrozenRows() {}

  ensureRow(rowNumber) {
    while (this.rows.length < rowNumber) this.rows.push([]);
  }

  appendRow(values) {
    this.rows.push([...values]);
    if (failAfterNextAppendOnSheet === this.name) {
      failAfterNextAppendOnSheet = '';
      throw new Error('simulated failure after the row was saved');
    }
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
  getId: () => 'mock-sheet-id',
  getSheetByName(name) { return sheets.get(name) || null; },
  getSpreadsheetTimeZone: () => 'UTC',
  insertSheet(name) {
    const sheet = new MockSheet(name);
    sheets.set(name, sheet);
    return sheet;
  }
};

function conditionalRuleBuilder() {
  const rule = { formula: '', background: '', fontColor: '', ranges: [] };
  return {
    whenFormulaSatisfied(formula) { rule.formula = formula; return this; },
    setBackground(color) { rule.background = color; return this; },
    setFontColor(color) { rule.fontColor = color; return this; },
    setRanges(ranges) { rule.ranges = ranges; return this; },
    build() {
      return {
        ...rule,
        getBooleanCondition: () => ({
          getCriteriaType: () => 'CUSTOM_FORMULA',
          getCriteriaValues: () => [rule.formula]
        }),
        getRanges: () => rule.ranges
      };
    }
  };
}

function mockDriveBytes(blob) {
  const value = blob?.bytes ?? blob ?? '';
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value);
  return Buffer.from(String(value), 'utf8');
}

function mockCreateDriveFile(blob, folder) {
  const id = `mock-file-${driveFiles.length + 1}`;
  const stored = { id, blob, folderId: folder.id, trashed: false };
  driveFiles.push(stored);
  driveFilesById.set(id, stored);
  return {
    getId: () => id,
    getUrl: () => `https://drive.google.com/file/d/${id}/view`,
    getBlob() {
      return {
        getDataAsString: () => mockDriveBytes(stored.blob).toString('utf8'),
        getBytes: () => mockDriveBytes(stored.blob)
      };
    },
    setContent(value) {
      stored.blob = { ...stored.blob, bytes: String(value) };
      return this;
    },
    setTrashed(value) { stored.trashed = Boolean(value); return this; },
    setSharing(access) {
      driveShareOperations.push({ id, access });
      if (access === 'private') sharedDriveFiles.delete(id);
      else sharedDriveFiles.add(id);
      return this;
    }
  };
}

function mockCreateDriveFolder(name, parent = null) {
  const id = `mock-folder-${++driveFolderSequence}`;
  const folder = {
    id,
    name: String(name || 'folder'),
    parentId: parent?.id || '',
    trashed: false,
    createFolder(childName) { return mockCreateDriveFolder(childName, this); },
    createFile(blob) { return mockCreateDriveFile(blob, this); },
    getId: () => id,
    setTrashed(value) { this.trashed = Boolean(value); return this; }
  };
  driveFolders.set(id, folder);
  if (!driveFoldersByName.has(folder.name)) driveFoldersByName.set(folder.name, folder);
  return folder;
}

const context = {
  URL,
  console: {
    log: (...parts) => appLogs.push(parts.map(String).join(' ')),
    error: (...parts) => appLogs.push(parts.map(String).join(' '))
  },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => workbook,
    BooleanCriteria: { CUSTOM_FORMULA: 'CUSTOM_FORMULA' },
    newConditionalFormatRule: conditionalRuleBuilder,
    flush() {}
  },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (key) => key === 'ADMIN_KEY' ? 'test-admin-key' : (scriptProperties.get(key) ?? null),
      setProperty(key, value) { scriptProperties.set(key, String(value)); return this; },
      deleteProperty(key) { scriptProperties.delete(key); return this; }
    })
  },
  CacheService: {
    getScriptCache: () => ({
      get: (key) => translationCache.has(key) ? translationCache.get(key) : null,
      put: (key, value) => {
        if (failNextLoginSessionPut && String(key).startsWith('artist-edit-session:')) { failNextLoginSessionPut = false; throw new Error('simulated login session cache error'); }
        translationCache.set(key, String(value));
      },
      remove: (key) => { translationCache.delete(key); }
    })
  },
  MailApp: {
    getRemainingDailyQuota: () => 37,
    sendEmail: (message) => {
      if (failMailSend) throw new Error('simulated mail delivery failure');
      sentEmails.push(message);
    }
  },
  LanguageApp: {
    translate: (text, source, target) => { translationCalls += 1; return `${target}:${text}`; }
  },
  DriveApp: {
    getFoldersByName(name) {
      const folder = driveFoldersByName.get(String(name));
      return { hasNext: () => Boolean(folder), next: () => folder };
    },
    createFolder(name) { return mockCreateDriveFolder(name); },
    getFolderById(id) {
      const folder = driveFolders.get(String(id));
      if (!folder) throw new Error('mock folder not found');
      return folder;
    },
    getFileById(id) {
      const stored = driveFilesById.get(String(id));
      if (!stored) throw new Error('mock file not found');
      return {
        getId: () => stored.id,
        getUrl: () => `https://drive.google.com/file/d/${stored.id}/view`,
        getBlob() {
          return {
            getDataAsString: () => mockDriveBytes(stored.blob).toString('utf8'),
            getBytes: () => mockDriveBytes(stored.blob)
          };
        },
        setContent(value) { stored.blob = { ...stored.blob, bytes: String(value) }; return this; },
        setTrashed(value) { stored.trashed = Boolean(value); return this; },
        setSharing(access) {
          driveShareOperations.push({ id: stored.id, access });
          if (access === 'private') sharedDriveFiles.delete(stored.id);
          else sharedDriveFiles.add(stored.id);
          return this;
        }
      };
    },
    Access: { ANYONE_WITH_LINK: 'anyone', PRIVATE: 'private' },
    Permission: { VIEW: 'view', NONE: 'none' }
  },
  UrlFetchApp: { fetch: (url, options) => { if (!mockCorrectionCommit) throw new Error('unexpected external call'); return mockCorrectionCommit(url, options); } },
  ScriptApp: {
    getOAuthToken: () => 'test-oauth-token',
    getProjectTriggers: () => [...projectTriggers],
    newTrigger(handler) {
      return {
        timeBased() { return this; },
        everyDays() { return this; },
        create() {
          const trigger = { getHandlerFunction: () => handler };
          projectTriggers.push(trigger);
          return trigger;
        }
      };
    }
  },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF-8' },
    base64Decode: (value) => Buffer.from(value, 'base64'),
    getUuid: () => `00000000-0000-4000-8000-${String(++uuidSequence).padStart(12, '0')}`,
    formatDate: (date) => date.toISOString().slice(0, 10),
    computeDigest: (_algorithm, value) => createHash('sha256').update(String(value)).digest(),
    base64Encode: (value) => Buffer.from(value).toString('base64'),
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

assert.deepEqual(JSON.parse(JSON.stringify(context.cleanPublicSocials_([
  { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
  { platform: 'whatsapp', url: 'https://wa.me/48123456789?text=hello' },
  { platform: 'whatsapp', url: 'https://wa.me/123456' },
  { platform: 'email', url: 'mailto:Public@example.org' },
  { platform: 'email', url: 'mailto:not-an-email' },
  { platform: 'website', url: 'http://example.org/insecure' }
]))), [
  { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
  { platform: 'email', url: 'mailto:public@example.org' }
], 'Apps Script should retain only valid public email and WhatsApp links');

const capabilities = getJsonp({ action: 'capabilities' }, 'capabilitiesCallback');
assert.deepEqual(capabilities, {
  ok: true,
  uploadProtocol: 3,
  maxItemsPerChunk: 4,
  interviewProtocol: 1,
  releaseProtocol: 1,
  publicSocialsProtocol: 1,
  artistLogin: 1,
  artistEditSessions: 1,
  artistEditCancelProtocol: 1,
  artistExistingEditProtocol: 0,
  artistSocialEditProtocol: 0,
  applicationCompletion: 1,
  approvalProtocol: 1,
  applicationDrafts: 0
});
assert.equal(context.authorizeArtistLoginMail(), 37,
  'the Apps Script editor helper should exercise MailApp authorization without sending an email');
assert.match(appLogs.at(-1), /remaining recipients: 37/);
assert.equal(sentEmails.length, 0, 'the MailApp authorization check must not send a message');
const disabledDraftId = `DRAFT-${'D'.repeat(32)}`;
const disabledDraftToken = 'E'.repeat(64);
assert.equal(post({ action: 'application-draft-start', draftId: disabledDraftId, token: disabledDraftToken }).error,
  'application-draft-service-unavailable', 'draft writes must stay disabled until the service is approved and explicitly enabled');
assert.equal(getJsonp({ action: 'application-draft-status', draftId: disabledDraftId, token: disabledDraftToken }, 'disabledDraftCallback').error,
  'application-draft-service-unavailable', 'draft reads must stay disabled while the feature is off');
assert.equal(getJsonp({ action: 'admin-drafts', key: 'wrong-admin-key' }, 'unauthorizedAdminDraftsCallback').error,
  'admin-key-invalid', 'recovery links must never be returned without the administrator key');
assert.equal(getJsonp({ action: 'admin-drafts', key: 'test-admin-key' }, 'disabledAdminDraftsCallback').error,
  'application-draft-service-unavailable', 'the admin recovery list must respect the explicit draft-service switch');
scriptProperties.set('APPLICATION_DRAFTS_ENABLED', '1');
assert.deepEqual(getJsonp({ action: 'admin-drafts', key: 'test-admin-key' }, 'emptyAdminDraftsCallback').drafts, [],
  'an authorized admin can query the active-drafts tab without exposing any unrelated records');
assert.equal(getJsonp({ action: 'capabilities' }, 'enabledCapabilitiesCallback').applicationDrafts, 1,
  'the draft service should advertise itself only after explicit opt-in');
for (let index = 0; index < 5; index += 1) {
  assert.equal(context.reserveApplicationDraftEmail_('rate-limit@example.org'), true, 'the per-email recovery-email quota should allow up to five sends per window');
}
assert.equal(context.reserveApplicationDraftEmail_('rate-limit@example.org'), false,
  'the per-email recovery-email limit must prevent email abuse');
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
const legacyRequestsSheet = sheets.get('الطلبات');
legacyRequestsSheet.rows[0] = legacyRequestsSheet.rows[0].slice(0, -1);
getJsonp({ action: 'list', key: 'test-admin-key' }, 'legacyHeaderMigrationCallback');
assert.equal(legacyRequestsSheet.rows[0][24], 'حالة الحساب', 'the account-state header should remain in its existing column');
assert.equal(legacyRequestsSheet.rows[0][25], 'رسالة استكمال للفنان', 'the completion-message header should migrate onto an existing 25-column request sheet without moving earlier columns');
assert.equal(context.requestAccountIsActive_({ 'حالة الحساب': '' }), true, 'legacy rows with an empty account-state cell remain active');

const requestId = 'REQ-2026-TEST000000000001';
const started = post({
  action: 'start',
  requestId,
  submittedAt: '2026-12-09T10:00:00.000Z',
  profile: {
    displayName: { ar: 'فنانة اختبار', en: 'Test Artist' }, exhibitionCount: 400,
    socials: [
      { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
      { platform: 'email', url: 'mailto:public@example.org' },
      { platform: 'store', url: 'https://example.org/shop' }
    ]
  },
  contact: { email: 'artist@example.invalid', phone: '+48 123 456 789' },
  worksCount: 501,
  certificatesCount: 501,
  interviewsCount: 2,
  releasesCount: 2,
  profileImage: null
});
assert.equal(started.ok, true);
assert.equal(started.uploadProtocol, 3);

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

function makeInterview(index) {
  return {
    index,
    title: { ar: `مقابلة ${index + 1}`, en: `Interview ${index + 1}` },
    url: `https://example.org/interviews/${index + 1}`
  };
}

function makeRelease(index) {
  return {
    index,
    type: { ar: 'برنامج فني', en: 'Art program' },
    title: { ar: `إصدار ${index + 1}`, en: `Release ${index + 1}` },
    description: { ar: `وصف الإصدار ${index + 1}`, en: `Description ${index + 1}` },
    url: index === 1 ? '' : `https://example.org/releases/${index + 1}`
  };
}

const firstWorkBatch = [0, 1, 2, 3].map(makeWork);
assert.equal(post({ action: 'append', requestId, kind: 'works', items: firstWorkBatch }).ok, true);
assert.equal(post({ action: 'append', requestId, kind: 'works', items: firstWorkBatch }).ok, true, 'replayed batches should be idempotent');
for (let offset = 4; offset < 501; offset += 4) {
  const count = Math.min(4, 501 - offset);
  assert.equal(post({ action: 'append', requestId, kind: 'works', items: Array.from({ length: count }, (_, index) => makeWork(offset + index)) }).ok, true);
}
for (let offset = 0; offset < 501; offset += 4) {
  const count = Math.min(4, 501 - offset);
  assert.equal(post({ action: 'append', requestId, kind: 'certificates', items: Array.from({ length: count }, (_, index) => makeCertificate(offset + index)) }).ok, true);
}
assert.equal(post({
  action: 'append', requestId, kind: 'interviews', items: [makeInterview(0), makeInterview(1)]
}).ok, true, 'interview links should be staged without uploading files');
assert.equal(post({
  action: 'append', requestId, kind: 'interviews', items: [{ ...makeInterview(1), url: 'http://example.org/not-secure' }]
}).ok, false, 'interviews must use valid HTTPS URLs');
assert.equal(post({
  action: 'append', requestId, kind: 'releases', items: [makeRelease(0), makeRelease(1)]
}).ok, true, 'releases should be staged without file uploads');
assert.equal(post({
  action: 'append', requestId, kind: 'releases', items: [{ ...makeRelease(0), url: 'http://example.org/not-secure' }]
}).ok, false, 'release links must be HTTPS when supplied');
assert.equal(driveFiles.length, 1002, 'replaying a batch must not duplicate Drive files and metadata-only items must not create files');

const completed = post({ action: 'complete', requestId });
assert.equal(completed.ok, true);
const status = getJsonp({ action: 'status', requestId }, 'statusCallback');
assert.equal(status.status, 'complete');
assert.equal(status.expectedWorks, 501);
assert.equal(status.expectedCertificates, 501);
assert.equal(status.savedWorks, 501);
assert.equal(status.savedCertificates, 501);
assert.equal(status.expectedInterviews, 2);
assert.equal(status.savedInterviews, 2);
assert.equal(status.expectedReleases, 2);
assert.equal(status.savedReleases, 2);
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

const progressiveApprovalId = 'REQ-2026-PROGRESS000001';
assert.equal(post({
  action: 'start', requestId: progressiveApprovalId, worksCount: 9, certificatesCount: 0,
  interviewsCount: 2, releasesCount: 1,
  profile: { socials: [
    { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
    { platform: 'email', url: 'mailto:public@example.org' }
  ] },
  contact: { email: 'private-progress@example.invalid', phone: '+48 123 456 789' },
  profileImage: null
}).ok, true);
for (let offset = 0; offset < 9; offset += 4) {
  assert.equal(post({
    action: 'append', requestId: progressiveApprovalId, kind: 'works',
    items: Array.from({ length: Math.min(4, 9 - offset) }, (_, index) => makeWork(offset + index))
  }).ok, true);
}
assert.equal(post({
  action: 'append', requestId: progressiveApprovalId, kind: 'interviews', items: [makeInterview(0), makeInterview(1)]
}).ok, true);
assert.equal(post({
  action: 'append', requestId: progressiveApprovalId, kind: 'releases', items: [makeRelease(0)]
}).ok, true);
assert.equal(post({ action: 'complete', requestId: progressiveApprovalId }).ok, true);
assert.equal(getJsonp({
  action: 'approval-start', key: 'wrong', requestId: progressiveApprovalId, publishInterviewSelection: '01'
}, 'wrongRequestApprovalCallback').error, 'admin-key-invalid', 'only the admin can start a progressive approval');
const shareOperationsBeforeProgress = driveShareOperations.length;
const approvalStarted = getJsonp({
  action: 'approval-start', key: 'test-admin-key', requestId: progressiveApprovalId,
  cardNumber: 'PROGRESS-TEST-CARD', note: 'مراجعة تجريبية', publishInterviewSelection: '01'
}, 'startProgressiveApprovalCallback');
assert.equal(approvalStarted.approvalProtocol, 1);
assert.equal(approvalStarted.complete, false);
assert.equal(approvalStarted.processedFiles, 0);
assert.equal(approvalStarted.totalFiles, 9, 'only the portrait and work images should enter the public Drive batch');
assert.equal(sheets.get('الطلبات').rows.find((row) => row[0] === progressiveApprovalId)[2], 'جارٍ الاعتماد');
assert.equal(getJsonp({
  action: 'update', key: 'test-admin-key', requestId: progressiveApprovalId, status: 'معتمد'
}, 'legacyConcurrentApprovalCallback').ok, false, 'a legacy client must not skip the resumable approval batches');
const progressList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'progressiveApprovalListCallback');
const progressRequestRow = progressList.requests.find((row) => row['رقم الطلب'] === progressiveApprovalId);
assert.deepEqual(progressRequestRow['تقدم الاعتماد'], { processedFiles: 0, totalFiles: 9, failedFiles: 0 });
assert.equal(getJsonp({
  action: 'approval-step', key: 'wrong', requestId: progressiveApprovalId
}, 'wrongRequestApprovalStepCallback').error, 'admin-key-invalid', 'each approval batch must verify the admin key');
const firstApprovalStep = getJsonp({
  action: 'approval-step', key: 'test-admin-key', requestId: progressiveApprovalId
}, 'firstProgressiveApprovalStepCallback');
assert.equal(firstApprovalStep.complete, false);
assert.equal(firstApprovalStep.processedFiles, 8, 'each approval request should share at most eight Drive files');
assert.equal(driveShareOperations.length - shareOperationsBeforeProgress, 8);
assert.equal(getJsonp({ action: 'profiles' }, 'profileBeforeProgressiveApprovalCompleteCallback').artists
  .some((artist) => artist.id === progressiveApprovalId), false, 'the public profile must stay hidden until all permission batches finish');
const resumedApproval = getJsonp({
  action: 'approval-start', key: 'test-admin-key', requestId: progressiveApprovalId,
  cardNumber: 'SHOULD-NOT-REPLACE-JOB', publishInterviewSelection: '10'
}, 'resumeProgressiveApprovalCallback');
assert.equal(resumedApproval.processedFiles, 8, 'restarting the workflow should resume from its saved cursor');
assert.equal(resumedApproval.totalFiles, 9);
assert.equal(driveShareOperations.length - shareOperationsBeforeProgress, 8, 'resuming must not repeat completed sharing calls');
const finalApprovalStep = getJsonp({
  action: 'approval-step', key: 'test-admin-key', requestId: progressiveApprovalId
}, 'finalProgressiveApprovalStepCallback');
assert.equal(finalApprovalStep.complete, true);
assert.equal(finalApprovalStep.status, 'معتمد');
assert.equal(finalApprovalStep.cardNumber, 'PROGRESS-TEST-CARD', 'resuming must preserve the card number and publication choices saved at start');
assert.equal(finalApprovalStep.failedFiles, 0);
assert.equal(driveShareOperations.length - shareOperationsBeforeProgress, 9);
const progressiveWorkIds = sheets.get('الأعمال').rows.filter((row) => row[0] === progressiveApprovalId)
  .map((row) => context.driveId_(row[9]));
assert.equal(progressiveWorkIds.every((id) => sharedDriveFiles.has(id)), true, 'every artwork image should retain public link viewing after approval');
const progressivePublicArtist = getJsonp({ action: 'profiles' }, 'profileAfterProgressiveApprovalCallback').artists
  .find((artist) => artist.id === progressiveApprovalId);
assert.ok(progressivePublicArtist, 'the profile should become public after all batches complete');
assert.deepEqual(progressivePublicArtist.socials, [
  { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
  { platform: 'email', url: 'mailto:public@example.org' }
], 'public contact links should appear only after the progressive approval finishes');
assert.equal('contact' in progressivePublicArtist, false);
assert.doesNotMatch(JSON.stringify(progressivePublicArtist), /private-progress@example\.invalid|\+48 123 456 789/,
  'the progressive approval must not publish the private email or mobile');
assert.deepEqual(progressivePublicArtist.interviews.map((interview) => interview.title.en), ['Interview 2'],
  'the interview choices saved when the job started must be applied on finalization');
assert.equal(progressivePublicArtist.releases.length, 1, 'request releases should be published on finalization');
const repeatedProgressiveStep = getJsonp({
  action: 'approval-step', key: 'test-admin-key', requestId: progressiveApprovalId
}, 'repeatedProgressiveApprovalStepCallback');
assert.equal(repeatedProgressiveStep.complete, true, 'a repeated final request should be idempotent');
assert.equal(driveShareOperations.length - shareOperationsBeforeProgress, 9);

const adminList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'adminCallback');
assert.equal(adminList.ok, true);
assert.equal(adminList.requests.some((row) => row['رقم الطلب'] === requestId), true);
assert.equal(adminList.requests.find((row) => row['رقم الطلب'] === requestId)['عدد المعارض'], '400');
assert.equal(adminList.requests.find((row) => row['رقم الطلب'] === requestId)['حالة الحساب'], 'نشط');
assert.equal(adminList.requests.some((row) => row['رقم الطلب'] === pendingId), false, 'unfinished uploads must stay out of the admin queue');
const stagedInterviews = adminList.interviews.filter((row) => row['رقم الطلب'] === requestId);
assert.equal(stagedInterviews.length, 2);
assert.equal(stagedInterviews.every((row) => row['النشر للعامة'] === ''), true, 'all interview records must remain private before review');
const stagedReleases = adminList.releases.filter((row) => row['رقم الطلب'] === requestId);
assert.equal(stagedReleases.length, 2);
assert.equal(stagedReleases.every((row) => row['النشر للعامة'] === 'لا'), true, 'all release records stay private before request approval');
const profilesBeforeRequestApproval = getJsonp({ action: 'profiles' }, 'profilesBeforeRequestApprovalCallback');
assert.equal(profilesBeforeRequestApproval.artists.some((artist) => artist.id === requestId), false,
  'public email and WhatsApp must stay hidden while the application is awaiting review');
assert.equal(post({ action: 'complete', requestId: pendingId }).ok, false, 'an incomplete request cannot be finalized');
const invalidInterviewApproval = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'معتمد', publishInterviews: 'true',
  publishInterviewSelection: '111'
}, 'invalidInterviewApprovalCallback');
assert.equal(invalidInterviewApproval.ok, false, 'the backend must reject selections that do not match this request');
assert.equal(sheets.get('الطلبات').rows.find((row) => row[0] === requestId)[2], 'جديد', 'invalid publication choices must not approve the request');
const approval = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'معتمد', cardNumber: 'BM-2026-0001',
  publishInterviews: 'true', publishInterviewSelection: '01'
}, 'approvalCallback');
assert.equal(approval.ok, true);
const publicProfiles = getJsonp({ action: 'profiles' }, 'publicProfilesCallback');
const publicArtist = publicProfiles.artists.find((artist) => artist.id === requestId);
assert.ok(publicArtist, 'approved artists should appear in the public profile list');
assert.deepEqual(publicArtist.socials, [
  { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
  { platform: 'email', url: 'mailto:public@example.org' },
  { platform: 'store', url: 'https://example.org/shop' }
], 'the Apps Script profile should publish only the explicitly provided public contact and social links after approval');
assert.equal('contact' in publicArtist, false, 'the public Apps Script profile must omit private application contact fields');
assert.doesNotMatch(JSON.stringify(publicArtist), /artist@example\.invalid|\+48 123 456 789/, 'the application email and private mobile must never be returned in the public profile');
assert.equal(publicArtist.expiresAt.slice(0, 10), addOneCalendarYear(publicArtist.approvedAt).slice(0, 10), 'the public profile should expire on the one-year approval anniversary');
const approvedRequestRow = sheets.get('الطلبات').rows.find((row) => row[0] === requestId);
assert.equal(approvedRequestRow[20], publicArtist.approvedAt, 'approval time should be stored in the request sheet');
assert.equal(new Date(approvedRequestRow[21]).toISOString().slice(0, 10), publicArtist.expiresAt.slice(0, 10), 'expiry should be stored as a date value in the request sheet');
const repeatedApproval = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'معتمد', cardNumber: 'BM-2026-0001'
}, 'repeatedApprovalCallback');
assert.equal(repeatedApproval.ok, true);
const profileAfterRepeatedApproval = getJsonp({ action: 'profiles' }, 'profileAfterRepeatedApprovalCallback').artists.find((artist) => artist.id === requestId);
assert.equal(profileAfterRepeatedApproval.approvedAt, publicArtist.approvedAt, 'repeated approval writes must not renew the validity period');
assert.equal(profileAfterRepeatedApproval.expiresAt, publicArtist.expiresAt, 'repeated approval writes must preserve the original expiry');
const requestsSheet = sheets.get('الطلبات');
const expiryRule = requestsSheet.getConditionalFormatRules()[0];
assert.ok(expiryRule, 'the request sheet should receive expiry-date conditional formatting');
assert.match(expiryRule.formula, /TODAY\(\)/, 'the expiry highlight should update against the current date');
assert.equal(expiryRule.background, '#F4CCCC');
assert.equal(expiryRule.fontColor, '#9C0006');
assert.equal(expiryRule.ranges[0].column, 22, 'only the expiry-date column should be highlighted');
assert.equal(requestsSheet.numberFormats.some((format) => format.column === 22 && format.format === 'yyyy-mm-dd'), true);
const approvedWorksCount = sheets.get('الأعمال').rows.filter((row) => row[0] === requestId).length;
approvedRequestRow[21] = '2000-01-01';
const hiddenAfterExpiry = getJsonp({ action: 'profiles' }, 'hiddenAfterExpiryCallback');
assert.equal(hiddenAfterExpiry.artists.some((artist) => artist.id === requestId), false, 'expired artists must disappear from the public feed');
assert.equal(approvedRequestRow[2], 'معتمد', 'expiration must not revoke approval or delete the request');
assert.equal(approvedRequestRow[18], 'BM-2026-0001', 'expiration must preserve the physical card number');
assert.equal(sheets.get('الأعمال').rows.filter((row) => row[0] === requestId).length, approvedWorksCount, 'expiration must retain all artist data');
approvedRequestRow[21] = '2099-12-31';
const renewedArtist = getJsonp({ action: 'profiles' }, 'renewedAfterExpiryCallback').artists.find((artist) => artist.id === requestId);
assert.ok(renewedArtist, 'a future date entered in the sheet should restore the public profile automatically');
assert.equal(renewedArtist.expiresAt.slice(0, 10), '2099-12-31');
approvedRequestRow[21] = publicArtist.expiresAt;
const restoredArtist = getJsonp({ action: 'profiles' }, 'restoredAfterExpiryTestCallback').artists.find((artist) => artist.id === requestId);
assert.ok(restoredArtist, 'the fixture expiry should be restored after testing manual renewal');
assert.equal(publicArtist.stats.works, 501);
assert.equal(publicArtist.works.length, 501, 'the public profile should expose every approved artwork beyond 500');
assert.equal(publicArtist.stats.certificates, 501);
assert.equal(publicArtist.stats.interviews, 1, 'only the explicitly selected interview should count publicly');
assert.equal(publicArtist.stats.releases, 2, 'all request releases should count after approval');
assert.equal(publicArtist.stats.achievements, 504, 'all certificates, interviews, and releases count toward achievements');
assert.equal(publicArtist.interviews.length, 1);
assert.equal(publicArtist.interviews[0].title.en, 'Interview 2');
assert.equal(publicArtist.releases.length, 2);
assert.equal(publicArtist.releases[0].title.en, 'Release 1');
assert.equal(publicArtist.releases[1].url, '', 'release URLs may be empty');
const defaultInterviewApproval = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'معتمد', cardNumber: 'BM-2026-0001', publishInterviews: 'true'
}, 'defaultInterviewApprovalCallback');
assert.equal(defaultInterviewApproval.ok, true);
const allPublicInterviews = getJsonp({ action: 'profiles' }, 'allPublicInterviewsCallback').artists
  .find((artist) => artist.id === requestId);
assert.equal(allPublicInterviews.interviews.length, 2, 'approval without an explicit interview selection should publish all interviews by default');
const savedInterviewPublication = getJsonp({
  action: 'publish-interviews', key: 'test-admin-key', requestId, publishInterviewSelection: '01'
}, 'savedInterviewPublicationCallback');
assert.equal(savedInterviewPublication.ok, true, 'an admin can change interview publication after approval');
const updatedInterviewPublication = getJsonp({ action: 'profiles' }, 'updatedInterviewPublicationCallback').artists
  .find((artist) => artist.id === requestId);
assert.equal(updatedInterviewPublication.interviews.length, 1, 'saved post-approval publication choices should filter the public profile');
assert.equal(updatedInterviewPublication.interviews[0].title.en, 'Interview 2');
const prematureInterviewPublication = getJsonp({
  action: 'publish-interviews', key: 'test-admin-key', requestId: pendingId, publishInterviewSelection: ''
}, 'prematureInterviewPublicationCallback');
assert.equal(prematureInterviewPublication.ok, false, 'post-approval publication changes must reject unapproved requests');
const requestEditorLink = getJsonp({ action: 'artist-edit-link', key: 'test-admin-key', requestId }, 'requestEditorLinkCallback');
const requestEditor = getJsonp({ action: 'artist-editor', requestId, token: requestEditorLink.token }, 'requestEditorCallback');
assert.equal(requestEditor.counts.interviews, 2, 'the artist editor counts published and private links toward the cap');
assert.equal(requestEditor.limits.maxNewInterviews, 498);
assert.equal(requestEditor.counts.releases, 2);
assert.equal(requestEditor.limits.maxNewReleases, 498);

const emptyInterviewSelectionRequestId = 'REQ-2026-EMPTYINT00000001';
assert.equal(post({
  action: 'start', requestId: emptyInterviewSelectionRequestId, worksCount: 1, certificatesCount: 0, interviewsCount: 2,
  profile: { displayName: { ar: 'فنانة اختيار فارغ', en: 'Empty Selection Artist' } }, contact: {}, profileImage: null
}).ok, true);
assert.equal(post({ action: 'append', requestId: emptyInterviewSelectionRequestId, kind: 'works', items: [makeWork(0)] }).ok, true);
assert.equal(post({ action: 'append', requestId: emptyInterviewSelectionRequestId, kind: 'interviews', items: [makeInterview(0), makeInterview(1)] }).ok, true);
assert.equal(post({ action: 'complete', requestId: emptyInterviewSelectionRequestId }).ok, true);
const emptySelectionApproval = getJsonp({
  action: 'update', key: 'test-admin-key', requestId: emptyInterviewSelectionRequestId, status: 'معتمد',
  publishInterviews: 'true', publishInterviewSelection: ''
}, 'emptyInterviewSelectionApprovalCallback');
assert.equal(emptySelectionApproval.ok, true, 'an explicit empty selection is valid and keeps all submitted interviews private');
assert.equal(emptySelectionApproval.cardNumber, 'AM-AP-0001', 'new cards should use the AM-AP serial, independent of legacy BM numbers');
const emptySelectionArtist = getJsonp({ action: 'profiles' }, 'emptySelectionProfilesCallback').artists
  .find((artist) => artist.id === emptyInterviewSelectionRequestId);
assert.equal(emptySelectionArtist.cardNumber, 'AM-AP-0001');
assert.equal(emptySelectionArtist.interviews.length, 0);
assert.equal(emptySelectionArtist.stats.interviews, 0);
assert.equal(emptySelectionArtist.stats.achievements, 0);
const unpublishedInterviewRows = getJsonp({ action: 'list', key: 'test-admin-key' }, 'emptySelectionListCallback')
  .interviews.filter((row) => row['رقم الطلب'] === emptyInterviewSelectionRequestId);
assert.equal(unpublishedInterviewRows.length, 2);
assert.equal(unpublishedInterviewRows.every((row) => row['النشر للعامة'] === 'لا'), true);

assert.equal(publicArtist.certificates.length, publicArtist.stats.certificates, 'the visible certificate list should match the public counter');
assert.deepEqual(publicArtist.certificates[0], {
  title: { ar: 'شهادة 1', en: 'Certificate 1' },
  issuer: { ar: 'جهة اختبار', en: 'Test Body' },
  year: '2025'
});
assert.equal('fileUrl' in publicArtist.certificates[0], false, 'uploaded certificate documents should stay private by default');
assert.equal(sharedDriveFiles.has('mock-file-1'), true, 'approved artwork images remain publicly readable');
assert.equal(sharedDriveFiles.has('mock-file-502'), false, 'certificate documents must not be shared automatically');

const editRequestId = 'REQ-2026-EDIT000000000001';
assert.equal(post({
  action: 'start', requestId: editRequestId, worksCount: 1, certificatesCount: 1,
  profile: {
    displayName: { ar: 'فنان تعديل', en: 'Artist Edit Test' },
    city: { ar: 'وارسو', en: 'Warsaw' },
    specialty: { ar: 'رسم', en: 'Drawing' },
    bio: { ar: 'نبذة أصلية', en: 'Original bio' },
    exhibitionCount: 2,
    socials: [{ platform: 'website', url: 'https://example.org/artist' }]
  },
  contact: { email: 'edit@example.invalid', phone: '+48 987 654 321' },
  profileImage: null
}).ok, true);
assert.equal(post({ action: 'append', requestId: editRequestId, kind: 'works', items: [makeWork(0)] }).ok, true);
assert.equal(post({ action: 'append', requestId: editRequestId, kind: 'certificates', items: [makeCertificate(0)] }).ok, true);
assert.equal(post({ action: 'complete', requestId: editRequestId }).ok, true);
const editRequestApproval = getJsonp({ action: 'update', key: 'test-admin-key', requestId: editRequestId, status: 'معتمد' }, 'editRequestApprovalCallback');
assert.equal(editRequestApproval.ok, true);
assert.equal(editRequestApproval.cardNumber, 'AM-AP-0002', 'the generated AM-AP serial should advance sequentially');
const wrongAdminLink = getJsonp({ action: 'artist-edit-link', key: 'wrong', requestId: editRequestId }, 'wrongAdminLinkCallback');
assert.equal(wrongAdminLink.error, 'admin-key-invalid', 'only the admin key can create an artist-edit link');
const editLink = getJsonp({ action: 'artist-edit-link', key: 'test-admin-key', requestId: editRequestId }, 'artistEditLinkCallback');
assert.equal(editLink.ok, true);
assert.match(editLink.token, /^[A-Fa-f0-9]{64}$/);
assert.notEqual(scriptProperties.get(`ARTIST_EDIT_TOKEN_HASH_${editRequestId}`), editLink.token, 'only a token hash, not the token itself, should be stored');
const invalidEditor = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: '0'.repeat(64) }, 'invalidArtistEditorCallback');
assert.equal(invalidEditor.error, 'artist-edit-link-invalid');
const editor = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, 'artistEditorCallback');
assert.equal(editor.ok, true);
assert.equal(invalidEditor.existingItems, undefined, 'unauthorized access must not reveal artist items');
assert.equal(editor.existingItems.works.length, 1);
assert.equal(editor.existingItems.works[0].fileAvailable, true);
assert.equal(editor.existingItems.works[0].editable, true);
assert.match(editor.existingItems.works[0].revision, /^[A-Za-z0-9_-]{43}$/);
assert.equal('imageUrl' in editor.existingItems.works[0], false);
assert.equal(editor.existingItems.certificates.length, 1);
assert.equal('fileUrl' in editor.existingItems.certificates[0], false);
assert.equal(requestEditor.existingItems.interviews.length, 2, 'private interviews belong in the authenticated editor');
assert.equal(requestEditor.existingItems.releases.length, 2);
const refRow = { 'ترتيب العمل': '1', 'العنوان (عربي)': 'عمل', 'رابط الصورة': 'private-url' };
const ref = context.artistItemReferences_('works', [refRow])[0];
assert.notEqual(ref.revision, context.artistItemReferences_('works', [{ ...refRow, 'الوصف (عربي)': 'تغيير' }])[0].revision);
assert.equal(Array.from(context.artistItemReferences_('works', [refRow, { ...refRow }, { 'ترتيب العمل': '' }])).every((item) => !item.editable && !item.revision), true);
assert.equal(editor.counts.works, 1);
assert.equal(editor.counts.interviews, 0);
assert.equal(editor.limits.maxNewInterviews, 500);
assert.deepEqual(post({ action: 'artist-login-request', email: 'unknown@example.invalid' }), { ok: true });
assert.equal(sentEmails.length, 0, 'unknown emails must not receive a sign-in message');
assert.deepEqual(post({ action: 'artist-login-request', email: ' EDIT@example.invalid ' }), { ok: true });
assert.equal(sentEmails.length, 1, 'a matching approved artist should receive one sign-in message');
assert.deepEqual(post({ action: 'artist-login-request', email: 'edit@example.invalid' }), { ok: true });
assert.equal(sentEmails.length, 1, 'per-email cooldown should prevent repeated sign-in mail');
failMailSend = true;
assert.deepEqual(post({ action: 'artist-login-request', email: 'artist@example.invalid' }), { ok: true },
  'mail failures must return the same generic response as unregistered emails');
failMailSend = false;
assert.equal(sentEmails.length, 1, 'a failed mail send must not leave a usable one-time login');
const failedArtistEmailHash = context.editTokenHash_('artist@example.invalid');
assert.equal(translationCache.has(`artist-login-cooldown:${failedArtistEmailHash}`), false,
  'a failed mail send should clear the short cooldown so the artist can retry');
assert.match(appLogs.at(-1), /artist-login-send-failed: simulated mail delivery failure/,
  'MailApp failures should be visible in Apps Script execution logs');
assert.equal(appLogs.at(-1).includes('artist@example.invalid'), false,
  'mail failure logs must not expose the recipient email');
scriptProperties.set('ARTIST_LOGIN_DAY', new Date().toISOString().slice(0, 10));
scriptProperties.set('ARTIST_LOGIN_DAY_COUNT', '60');
assert.deepEqual(post({ action: 'artist-login-request', email: 'another@example.invalid' }), { ok: true });
assert.equal(sentEmails.length, 1, 'the persistent daily mail limit should be enforced after cache eviction');
assert.match(sentEmails[0].body, /https:\/\/artmarksksa\.github\.io\/pass\/artist-access\/#token=[A-Fa-f0-9]{64}/,
  'email links should carry the secret in the fragment, not in the server-visible query string');
const loginToken = sentEmails[0].body.match(/#token=([A-Fa-f0-9]{64})/)[1];
assert.equal([...translationCache.keys()].some((key) => key.includes(loginToken)), false, 'the raw one-time token must not be a cache key');
assert.equal([...translationCache.values()].some((value) => value === loginToken), false, 'the raw one-time token must not be stored in cache');
failNextLoginSheetRead = true;
assert.equal(getJsonp({ action: 'artist-login-redeem', token: loginToken }, 'loginSheetFailureCallback').error,
  'artist-login-unavailable', 'temporary sheet failures must not be reported as invalid links');
assert.ok(translationCache.has(context.artistLoginLinkCacheKey_(loginToken)), 'the one-time link remains available after a sheet failure');
failNextLoginSessionPut = true;
assert.equal(getJsonp({ action: 'artist-login-redeem', token: loginToken }, 'loginCacheFailureCallback').error,
  'artist-login-unavailable', 'session storage failures must not be reported as invalid links');
assert.ok(translationCache.has(context.artistLoginLinkCacheKey_(loginToken)), 'a failed session write must not consume the link');
const redeemedLogin = getJsonp({ action: 'artist-login-redeem', token: loginToken }, 'artistLoginRedeemCallback');
assert.equal(redeemedLogin.ok, true);
assert.match(redeemedLogin.sessionToken, /^[A-Fa-f0-9]{64}$/);
assert.deepEqual(redeemedLogin.profiles.map((profile) => profile.requestId), [editRequestId]);
const sessionEditor = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: redeemedLogin.sessionToken }, 'sessionArtistEditorCallback');
assert.equal(sessionEditor.ok, true, 'the short-lived email session should authorize only its approved artist profile');
assert.equal(getJsonp({ action: 'artist-editor', requestId, token: redeemedLogin.sessionToken }, 'otherArtistSessionCallback').error,
  'artist-edit-link-invalid', 'an email session must not open an artist profile registered under another address');
assert.equal(getJsonp({ action: 'artist-login-redeem', token: loginToken }, 'reusedArtistLoginCallback').error,
  'artist-login-link-invalid', 'email sign-in links must be single-use');
assert.equal(appLogs.at(-1), 'artist-login-rejected: link-missing', 'rejected logins should be diagnosable without secrets');
assert.equal(appLogs.at(-1).includes(loginToken), false);
assert.equal(appLogs.at(-1).includes('edit@example.invalid'), false);
assert.equal(getJsonp({ action: 'artist-login-redeem', token: 'bad' }, 'invalidFormatLoginCallback').error, 'artist-login-link-invalid');
assert.equal(appLogs.at(-1), 'artist-login-rejected: invalid-format');

assert.equal(editor.counts.certificates, 1);
assert.equal('maxNewWorks' in editor.limits, false, 'works do not have a fixed remaining-item cap');
assert.equal('maxNewCertificates' in editor.limits, false, 'certificates do not have a fixed remaining-item cap');
assert.equal('contact' in editor, false, 'the artist editor must not expose contact details');
const fullProfile = {
  exhibitionCount: 7,
  displayName: { ar: 'اسم لا يسمح بتغييره', en: 'Name must stay unchanged' },
  socials: [{ platform: 'website', url: 'https://example.org/not-allowed' }]
};
const editChangeId = 'EDIT-APPS-SCRIPT-0001';
assert.equal(post({
  action: 'artist-edit-start', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId,
  profile: fullProfile, worksCount: 1, certificatesCount: 1, interviewsCount: 2, releasesCount: 1
}).ok, true);
const appendedEditWork = post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId, kind: 'works', items: [makeWork(0)]
});
assert.equal(appendedEditWork.ok, true, JSON.stringify(appendedEditWork));
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId, kind: 'certificates', items: [makeCertificate(0)]
}).ok, true);
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId, kind: 'interviews',
  items: [{ ...makeInterview(0), url: 'http://example.org/not-secure' }]
}).ok, false, 'artist edits must reject non-HTTPS interview links');
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId, kind: 'interviews',
  items: [makeInterview(0), makeInterview(1)]
}).ok, true);
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId, kind: 'releases',
  items: [{ ...makeRelease(0), url: 'http://example.org/not-secure' }]
}).ok, false, 'artist edits must reject non-HTTPS release URLs');
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId, kind: 'releases',
  items: [makeRelease(0)]
}).ok, true);
assert.equal(getJsonp({ action: 'profiles' }, 'profilesBeforeEditApprovalCallback').artists.find((artist) => artist.id === editRequestId).displayName.en, 'Artist Edit Test', 'staged profile changes stay unpublished');
assert.equal(post({ action: 'artist-edit-complete', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId }).ok, true);
const editStatus = getJsonp({ action: 'artist-edit-status', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: editChangeId }, 'artistEditStatusCallback');
assert.equal(editStatus.status, 'بانتظار الموافقة');
assert.equal(editStatus.savedWorks, 1);
const editsList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'artistEditsListCallback');
assert.equal(editsList.edits.length, 1, 'the admin list should include a pending artist edit');
assert.equal(editsList.edits[0]['عدد المعارض قبل التعديل'], '2', 'each proposal should persist its pre-approval exhibition count for recovery');
assert.equal(editsList.editWorks.length, 1);
assert.equal(editsList.editCertificates.length, 1);
assert.equal(editsList.editInterviews.length, 2);
assert.equal(editsList.editInterviews.every((item) => item['الرابط'].startsWith('https://')), true);
assert.equal(editsList.editReleases.length, 1);
assert.equal(editsList.editReleases[0]['العنوان (إنجليزي)'], 'Release 1');
const rejectedAdminDecision = getJsonp({ action: 'review-artist-edit', key: 'wrong', changeId: editChangeId, decision: 'approve' }, 'wrongEditReviewCallback');
assert.equal(rejectedAdminDecision.error, 'admin-key-invalid');
const approvedEdit = getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: editChangeId, decision: 'approve', note: 'تمت المراجعة', publishInterviewSelection: '10' }, 'approveArtistEditCallback');
assert.equal(approvedEdit.ok, true, JSON.stringify(approvedEdit));
const updatedArtist = getJsonp({ action: 'profiles' }, 'profilesAfterEditApprovalCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(updatedArtist.displayName.en, 'Artist Edit Test', 'artist-edit proposals must not change name or other identity fields');
assert.equal(updatedArtist.stats.exhibitions, 7);
assert.deepEqual(updatedArtist.socials, [{ platform: 'website', url: 'https://example.org/artist' }]);
assert.equal(updatedArtist.works.length, 2);
assert.equal(updatedArtist.certificates.length, 2, 'approved certificate details should be included in the public counter');
assert.equal(updatedArtist.interviews.length, 1, 'only the explicitly selected new interview should be published');
assert.equal(updatedArtist.stats.interviews, 1);
assert.equal(updatedArtist.releases.length, 1, 'all releases added in an approved artist edit become public');
assert.equal(updatedArtist.releases[0].type.en, 'Art program');
assert.equal(updatedArtist.releases[0].title.en, 'Release 1');
assert.equal(updatedArtist.stats.releases, 1);
assert.equal(updatedArtist.stats.achievements, 4, 'the profile achievement counter includes interviews and releases');
assert.equal(updatedArtist.interviews.some((item) => item.title.en === 'Interview 1'), true);
assert.equal(updatedArtist.interviews.some((item) => item.title.en === 'Interview 2'), false, 'unchecked artist-edit interviews remain private');
assert.equal('fileUrl' in updatedArtist.certificates[1], false, 'certificate file URLs must remain private');
const addedImageId = new URL(updatedArtist.works[1].imageUrl).searchParams.get('id');
const approvedEditList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'approvedEditListCallback');
const addedCertificateRow = approvedEditList.certificates.find((row) => row['مصدر التعديل'] === `${editChangeId}:1`);
const addedCertificateId = addedCertificateRow['رابط الملف'].match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1];
const addedReleaseRow = approvedEditList.releases.find((row) => row['مصدر التعديل'] === `${editChangeId}:1`);
assert.equal(addedReleaseRow?.['النشر للعامة'], 'نعم', 'approved release rows should be publicly marked');
assert.ok(addedImageId && sharedDriveFiles.has(addedImageId), 'the new artwork image should become public only after approval');
assert.equal(sharedDriveFiles.has(addedCertificateId), false, 'the approved certificate file should still remain private');

const emptyInterviewEditChangeId = 'EDIT-APPS-EMPTY-0001';
assert.equal(post({
  action: 'artist-edit-start', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: emptyInterviewEditChangeId,
  profile: { exhibitionCount: 7 }, worksCount: 0, certificatesCount: 0, interviewsCount: 1
}).ok, true);
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: redeemedLogin.sessionToken,
  changeId: emptyInterviewEditChangeId, kind: 'interviews',
  items: [{ ...makeInterview(0), title: { ar: 'مقابلة غير منشورة', en: 'Unpublished Edit Interview' } }]
}).ok, true);
assert.equal(post({
  action: 'artist-edit-complete', requestId: editRequestId, token: redeemedLogin.sessionToken, changeId: emptyInterviewEditChangeId
}).ok, true);
const emptyInterviewEditApproval = getJsonp({
  action: 'review-artist-edit', key: 'test-admin-key', changeId: emptyInterviewEditChangeId,
  decision: 'approve', publishInterviewSelection: ''
}, 'emptyInterviewEditApprovalCallback');
assert.equal(emptyInterviewEditApproval.ok, true, 'an empty artist-edit selection is valid');
const artistAfterEmptyInterviewEdit = getJsonp({ action: 'profiles' }, 'profilesAfterEmptyInterviewEditCallback').artists
  .find((artist) => artist.id === editRequestId);
assert.equal(artistAfterEmptyInterviewEdit.interviews.length, 1, 'an empty edit selection preserves prior public interviews only');
assert.equal(artistAfterEmptyInterviewEdit.stats.interviews, 1);
assert.equal(artistAfterEmptyInterviewEdit.interviews.some((item) => item.title.en === 'Unpublished Edit Interview'), false);
const emptyEditInterviewRow = getJsonp({ action: 'list', key: 'test-admin-key' }, 'emptyEditInterviewListCallback')
  .interviews.find((item) => item['مصدر التعديل'] === `${emptyInterviewEditChangeId}:1`);
assert.equal(emptyEditInterviewRow['النشر للعامة'], 'لا');

const interruptedChangeId = 'EDIT-APPS-RETRY-0001';
assert.equal(post({
  action: 'artist-edit-start', requestId: editRequestId, token: editLink.token, changeId: interruptedChangeId,
  profile: { exhibitionCount: 8 }, worksCount: 1, certificatesCount: 0, interviewsCount: 2, releasesCount: 1
}).ok, true);
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: editLink.token, changeId: interruptedChangeId,
  kind: 'works', items: [makeWork(0)]
}).ok, true);
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: editLink.token, changeId: interruptedChangeId,
  kind: 'interviews', items: [makeInterview(0), makeInterview(1)]
}).ok, true);
assert.equal(post({
  action: 'artist-edit-append', requestId: editRequestId, token: editLink.token, changeId: interruptedChangeId,
  kind: 'releases', items: [makeRelease(0)]
}).ok, true);
assert.equal(post({ action: 'artist-edit-complete', requestId: editRequestId, token: editLink.token, changeId: interruptedChangeId }).ok, true);
failAfterNextAppendOnSheet = 'الأعمال';
const failedApproval = getJsonp({
  action: 'review-artist-edit', key: 'test-admin-key', changeId: interruptedChangeId, decision: 'approve', publishInterviewSelection: '10'
}, 'interruptedArtistEditApprovalCallback');
assert.equal(failedApproval.ok, false, 'the simulated spreadsheet error should interrupt approval');
const recoveredStatus = getJsonp({
  action: 'artist-edit-status', requestId: editRequestId, token: editLink.token, changeId: interruptedChangeId
}, 'recoveredArtistEditStatusCallback');
assert.equal(recoveredStatus.status, 'بانتظار الموافقة', 'a failed approval should roll back to a reviewable state');
const afterFailureProfile = getJsonp({ action: 'profiles' }, 'profileAfterInterruptedApprovalCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(afterFailureProfile.stats.exhibitions, 7, 'failed approval must roll back the exhibition count');
assert.equal(afterFailureProfile.works.length, 2, 'partially saved work rows must stay private');

/* Simulate a hard Apps Script stop after it wrote the in-progress state. */
const editsSheetForRecovery = sheets.get('تعديلات الفنانين');
const interruptedRow = editsSheetForRecovery.rows.findIndex((row) => row[0] === interruptedChangeId) + 1;
assert.ok(interruptedRow > 0);
editsSheetForRecovery.getRange(interruptedRow, 4).setValue('جارٍ الاعتماد');
const requestSheetForRecovery = sheets.get('الطلبات');
const requestRowForRecovery = requestSheetForRecovery.rows.findIndex((row) => row[0] === editRequestId) + 1;
assert.ok(requestRowForRecovery > 0);
requestSheetForRecovery.getRange(requestRowForRecovery, 16).setValue(3);
requestSheetForRecovery.getRange(requestRowForRecovery, 17).setValue(2);
requestSheetForRecovery.getRange(requestRowForRecovery, 20).setValue(8);
const publicDuringInterruptedApproval = getJsonp({ action: 'profiles' }, 'publicDuringInterruptedApprovalCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(publicDuringInterruptedApproval.stats.exhibitions, 7, 'a partially written exhibition count must stay unpublished while approval is interrupted');
assert.equal(publicDuringInterruptedApproval.works.length, 2, 'the partially written work row must remain private until approval succeeds');
const editorDuringInterruptedApproval = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, 'editorDuringInterruptedApprovalCallback');
assert.equal(editorDuringInterruptedApproval.profile.exhibitionCount, 7, 'the private editor should show the persisted baseline during recovery');
const recoverableList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'recoverableArtistEditsCallback');
const recoverableEdit = recoverableList.edits.find((row) => row['رقم التعديل'] === interruptedChangeId);
assert.equal(recoverableEdit?.['الحالة'], 'جارٍ الاعتماد', 'the admin endpoint must return interrupted approvals');
assert.equal(recoverableList.editWorks.some((row) => row['رقم التعديل'] === interruptedChangeId), true);
assert.equal(recoverableEdit['اختيار نشر المقابلات'], '10', 'the compact publication choices must persist across an interrupted approval');
assert.equal(recoverableList.editInterviews.filter((row) => row['رقم التعديل'] === interruptedChangeId).length, 2);
assert.equal(recoverableList.editReleases.filter((row) => row['رقم التعديل'] === interruptedChangeId).length, 1);
failAfterNextEditStatusValue = 'معتمد';
const failedRetry = getJsonp({
  action: 'review-artist-edit', key: 'test-admin-key', changeId: interruptedChangeId, decision: 'approve'
}, 'failedRetryArtistEditApprovalCallback');
assert.equal(failedRetry.ok, false, 'a retry that fails after writing the profile must remain recoverable');
const rolledBackCounts = requestSheetForRecovery.getRange(requestRowForRecovery, 16, 1, 5).getValues()[0];
assert.equal(rolledBackCounts[0], 2, 'retry failure must restore the original work count');
assert.equal(rolledBackCounts[1], 2, 'retry failure must restore the original certificate count');
assert.equal(rolledBackCounts[4], 7, 'retry failure must restore the original exhibition count, not the interrupted values');
assert.equal(requestSheetForRecovery.getRange(requestRowForRecovery, 24).getValue(), 1, 'retry failure must restore the prior release count');
assert.equal(editsSheetForRecovery.getRange(interruptedRow, 4).getDisplayValue(), 'بانتظار الموافقة');
const stillPrivateAfterRetryFailure = getJsonp({ action: 'profiles' }, 'profileAfterFailedRetryCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(stillPrivateAfterRetryFailure.stats.exhibitions, 7);
assert.equal(stillPrivateAfterRetryFailure.works.length, 2);
const retriedApproval = getJsonp({
  action: 'review-artist-edit', key: 'test-admin-key', changeId: interruptedChangeId, decision: 'approve',
  publishInterviewSelection: recoverableEdit['اختيار نشر المقابلات']
}, 'retriedArtistEditApprovalCallback');
assert.equal(retriedApproval.ok, true, JSON.stringify(retriedApproval));
const afterRetryProfile = getJsonp({ action: 'profiles' }, 'profileAfterApprovalRetryCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(afterRetryProfile.stats.exhibitions, 8, 'retry should apply the proposed exhibition count');
assert.equal(afterRetryProfile.works.length, 3, 'retry should publish the staged work exactly once');
assert.equal(afterRetryProfile.releases.length, 2, 'retry should publish the staged release exactly once');
assert.equal(afterRetryProfile.stats.releases, 2);
assert.equal(afterRetryProfile.interviews.length, 2, 'recovery must restore the saved interview selection without publishing the unchecked item');
assert.equal(afterRetryProfile.stats.interviews, 2);
assert.equal(afterRetryProfile.interviews.filter((item) => item.title.en === 'Interview 1').length, 2);
assert.equal(afterRetryProfile.interviews.some((item) => item.title.en === 'Interview 2'), false);
const retryWorkRows = getJsonp({ action: 'list', key: 'test-admin-key' }, 'retryApprovalAdminListCallback').works
  .filter((row) => row['مصدر التعديل'] === `${interruptedChangeId}:1`);
assert.equal(retryWorkRows.length, 1, 'retry should not duplicate a row saved before the failure');
const retryReleaseRows = getJsonp({ action: 'list', key: 'test-admin-key' }, 'retryApprovalReleaseListCallback').releases
  .filter((row) => row['مصدر التعديل'] === `${interruptedChangeId}:1`);
assert.equal(retryReleaseRows.length, 1, 'retry should not duplicate a release row saved before the failure');

const rejectedChangeId = 'EDIT-APPS-SCRIPT-REJECT1';
assert.equal(post({
  action: 'artist-edit-start', requestId: editRequestId, token: editLink.token, changeId: rejectedChangeId,
  profile: { ...fullProfile, exhibitionCount: 12 }, worksCount: 0, certificatesCount: 0
}).ok, true);
assert.equal(post({ action: 'artist-edit-complete', requestId: editRequestId, token: editLink.token, changeId: rejectedChangeId }).ok, true);
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: rejectedChangeId, decision: 'reject' }, 'rejectArtistEditCallback').ok, true);
const afterReject = getJsonp({ action: 'profiles' }, 'profilesAfterRejectCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(afterReject.stats.exhibitions, 8, 'rejected edits must not modify published profile data');
assert.equal(afterReject.works.length, 3);

// Old items are staged only; an older dashboard cannot silently approve them.
const correctionEditor = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, 'correctionEditorCallback');
const oldWork = correctionEditor.existingItems.works[0];
const correctionId = 'EDIT-CORRECTION-TEST-01';
const profileCorrection = { revision: correctionEditor.profileRevision, fields: { 'النبذة (عربي)': 'نبذة مقترحة' } };
assert.match(profileCorrection.revision, /^[A-Za-z0-9_-]{43}$/);
const correctionBody = { action: 'artist-edit-start', requestId: editRequestId, token: editLink.token, changeId: correctionId,
  profile: { exhibitionCount: 8 }, profileChanges: profileCorrection, existingItemChanges: {
    works: [{ order: oldWork.order, revision: oldWork.revision, fields: { 'الوصف (عربي)': 'وصف مقترح' } }]
  }
};
assert.equal(post({ ...correctionBody, token: '0'.repeat(64) }).ok, false);
assert.equal(post(correctionBody).ok, true);
assert.equal(post(correctionBody).duplicate, true, 'retry must not duplicate a proposal');
assert.equal(post({ action: 'artist-edit-complete', requestId: editRequestId, token: editLink.token, changeId: correctionId }).ok, true);
const correctionList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'correctionListCallback');
const savedCorrection = JSON.parse(correctionList.edits.find((item) => item['رقم التعديل'] === correctionId)['بيانات الملف المقترحة']);
assert.equal(savedCorrection.existingItemChanges.works[0].fields['الوصف (عربي)'].after, 'وصف مقترح');
assert.equal(savedCorrection.profileChanges.fields['النبذة (عربي)'].after, 'نبذة مقترحة');
const originalRow = correctionList.requests.find((row) => row['رقم الطلب'] === editRequestId);
const oldRows = Object.fromEntries(['works', 'certificates', 'interviews', 'releases'].map((kind) => [kind, correctionList[kind].filter((row) => row['رقم الطلب'] === editRequestId)]));
const validatedCorrection = context.validateStoredArtistCorrections_(originalRow, oldRows, savedCorrection);
assert.equal(validatedCorrection.profileChanges.fields['النبذة (عربي)'].after, 'نبذة مقترحة');
assert.equal(validatedCorrection.existingItemChanges.works[0].fields['الوصف (عربي)'].after, 'وصف مقترح');
const commitBatch = context.artistCorrectionCommitBatch_(validatedCorrection, 10, 20, { works: { '1': 30 } });
assert.equal(commitBatch.valueInputOption, 'RAW', 'artist text must never be interpreted as a formula');
assert.equal(commitBatch.data.length, 3, 'profile, artwork and approval state must be part of the same batch');
assert.equal(commitBatch.data.find((item) => item.range === "'الطلبات'!J10").values[0][0], 'نبذة مقترحة');
assert.equal(commitBatch.data.find((item) => item.range === "'الأعمال'!H30").values[0][0], 'وصف مقترح');
assert.equal(commitBatch.data.find((item) => item.range === "'تعديلات الفنانين'!D20").values[0][0], 'معتمد');
assert.equal(commitBatch.data.some((item) => item.range.includes("'الأعمال'!J")), false, 'an existing file URL must never be overwritten');
assert.throws(() => context.artistCorrectionCommitBatch_(validatedCorrection, 10, 20, { works: {} }), /invalid/, 'missing row bindings must stop the entire commit');
const forgedBatch = JSON.parse(JSON.stringify(validatedCorrection));
forgedBatch.existingItemChanges.works[0].fields['رابط الصورة'] = { before: '', after: 'other' };
assert.throws(() => context.artistCorrectionCommitBatch_(forgedBatch, 10, 20, { works: { '1': 30 } }), /invalid/);
const formulaBatch = JSON.parse(JSON.stringify(validatedCorrection));
formulaBatch.existingItemChanges.works[0].fields['الوصف (عربي)'].after = '=1+1';
const formulaResult = context.artistCorrectionCommitBatch_(formulaBatch, 10, 20, { works: { '1': 30 } });
assert.equal(formulaResult.valueInputOption, 'RAW');
assert.equal(formulaResult.data.find((item) => item.range === "'الأعمال'!H30").values[0][0], '=1+1');
const requestSheetForCorrection = sheets.get('الطلبات');
const editsSheetForCorrection = sheets.get('تعديلات الفنانين');
const correctionRequestRow = requestSheetForCorrection.rows.findIndex((row) => row[0] === editRequestId) + 1;
const correctionEditRow = editsSheetForCorrection.rows.findIndex((row) => row[0] === correctionId) + 1;
const originalCorrectionStatus = editsSheetForCorrection.rows[correctionEditRow - 1][3];
editsSheetForCorrection.rows[correctionEditRow - 1][3] = 'جارٍ الاعتماد';
const preparedBatch = context.prepareArtistCorrectionCommit_(editRequestId, correctionId, correctionRequestRow, correctionEditRow, savedCorrection);
assert.equal(preparedBatch.valueInputOption, 'RAW');
assert.equal(preparedBatch.data.find((item) => item.range.startsWith("'الأعمال'!H")).values[0][0], 'وصف مقترح');
assert.equal(preparedBatch.data.find((item) => item.range.startsWith("'تعديلات الفنانين'!D")).values[0][0], 'معتمد');
let sentAtomicRequest = null;
mockCorrectionCommit = (url, options) => {
  sentAtomicRequest = { url, options };
  return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ spreadsheetId: 'mock-sheet-id', totalUpdatedCells: preparedBatch.data.length }) };
};
assert.equal(context.commitArtistCorrectionBatch_(preparedBatch).ok, true);
assert.equal(sentAtomicRequest.url, 'https://sheets.googleapis.com/v4/spreadsheets/mock-sheet-id/values:batchUpdate');
assert.equal(sentAtomicRequest.options.method, 'post');
assert.equal(sentAtomicRequest.options.followRedirects, false, 'the bearer credential must not be sent to redirected hosts');
assert.equal(JSON.parse(sentAtomicRequest.options.payload).valueInputOption, 'RAW');
assert.equal(JSON.parse(sentAtomicRequest.options.payload).data.length, preparedBatch.data.length);
mockCorrectionCommit = () => { throw new Error('simulated network loss after a possible commit'); };
assert.throws(() => context.commitArtistCorrectionBatch_(preparedBatch), /commit-unknown/, 'a lost response must never be mistaken for a definite failure');
for (const [status, reason] of [[400, 'INVALID_ARGUMENT'], [401, 'UNAUTHENTICATED'], [403, 'PERMISSION_DENIED'], [404, 'NOT_FOUND']]) {
  mockCorrectionCommit = () => ({ getResponseCode: () => status, getContentText: () => JSON.stringify({ error: { code: status, status: reason } }) });
  assert.throws(() => context.commitArtistCorrectionBatch_(preparedBatch), /commit-rejected/, 'a definite API rejection must not become an indefinite unknown');
}
mockCorrectionCommit = () => ({ getResponseCode: () => 403, getContentText: () => '{}' });
assert.throws(() => context.commitArtistCorrectionBatch_(preparedBatch), /commit-unknown/, 'unstructured failures must remain uncertain');
mockCorrectionCommit = () => ({ getResponseCode: () => 503, getContentText: () => '' });
assert.throws(() => context.commitArtistCorrectionBatch_(preparedBatch), /commit-unknown/);
mockCorrectionCommit = () => ({ getResponseCode: () => 200, getContentText: () => '{}' });
assert.throws(() => context.commitArtistCorrectionBatch_(preparedBatch), /commit-unknown/, 'unverifiable replies must remain uncertain');
// Simulate a response lost after an atomic write: all cells and the status
// were committed together, so recovery must report success, not roll back.
const atomicBackups = [];
mockCorrectionCommit = (_url, options) => {
  const batch = JSON.parse(options.payload);
  for (const entry of batch.data) {
    const match = entry.range.match(/^'([^']+)'!([A-Z]+)([0-9]+)$/);
    assert.ok(match, `unexpected test range: ${entry.range}`);
    const sheet = sheets.get(match[1]);
    const row = Number(match[3]) - 1;
    const column = [...match[2]].reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0) - 1;
    atomicBackups.push({ sheet, row, column, value: sheet.rows[row][column] });
    sheet.rows[row][column] = entry.values[0][0];
  }
  throw new Error('response lost after commit');
};
assert.throws(() => context.commitArtistCorrectionBatch_(preparedBatch), /commit-unknown/);
const afterLostResponse = getJsonp({ action: 'list', key: 'test-admin-key' }, 'afterLostCorrectionResponse');
const recoveredRequest = afterLostResponse.requests.find((row) => row['رقم الطلب'] === editRequestId);
const recoveredRows = Object.fromEntries(['works', 'certificates', 'interviews', 'releases'].map((kind) => [kind, afterLostResponse[kind].filter((row) => row['رقم الطلب'] === editRequestId)]));
const correctionRecoveredStatus = editsSheetForCorrection.rows[correctionEditRow - 1][3];
assert.equal(context.artistCorrectionCommitOutcome_(recoveredRequest, recoveredRows, savedCorrection, correctionRecoveredStatus), 'committed');
atomicBackups.forEach(({ sheet, row, column, value }) => { sheet.rows[row][column] = value; });
mockCorrectionCommit = null;

assert.throws(() => context.prepareArtistCorrectionCommit_('OTHER-ARTIST' , correctionId, correctionRequestRow, correctionEditRow, savedCorrection), /conflict/);
assert.throws(() => context.prepareArtistCorrectionCommit_(editRequestId, correctionId, correctionRequestRow, correctionEditRow, { ...savedCorrection, exhibitionCount: 999 }), /conflict/);
editsSheetForCorrection.rows[correctionEditRow - 1][3] = originalCorrectionStatus;


const conflictRows = { ...oldRows, works: oldRows.works.map((row, index) => index === 0 ? { ...row, 'رابط الصورة': 'new-file-by-admin' } : row) };
assert.throws(() => context.validateStoredArtistCorrections_(originalRow, conflictRows, savedCorrection), /conflict/,
  'a changed original image must invalidate the entire correction');
assert.throws(() => context.validateStoredArtistCorrections_({ ...originalRow, 'النبذة (عربي)': 'تعديل آخر' }, oldRows, savedCorrection), /conflict/);
const forgedCorrection = JSON.parse(JSON.stringify(savedCorrection));
forgedCorrection.existingItemChanges.works[0].fields['الوصف (عربي)'].before = 'not the original';
assert.throws(() => context.validateStoredArtistCorrections_(originalRow, oldRows, forgedCorrection), /conflict/);
const stolenRows = { ...oldRows, works: oldRows.works.map((row) => ({ ...row, 'رقم الطلب': 'OTHER-ARTIST' })) };
assert.throws(() => context.validateStoredArtistCorrections_(originalRow, stolenRows, savedCorrection), /invalid/);
const partialRequest = { ...originalRow, 'النبذة (عربي)': 'نبذة مقترحة' };
const partialRows = { ...oldRows, works: oldRows.works.map((row, index) => index === 0 ? { ...row, 'الوصف (عربي)': 'وصف مقترح' } : row) };
const restoredPlan = context.validateInterruptedArtistCorrections_(partialRequest, partialRows, savedCorrection);
assert.equal(restoredPlan.profileChanges.fields['النبذة (عربي)'].before, originalRow['النبذة (عربي)']);
assert.equal(restoredPlan.existingItemChanges.works[0].fields['الوصف (عربي)'].after, 'وصف مقترح');
assert.equal(partialRows.works[0]['الوصف (عربي)'], 'وصف مقترح', 'recovery planning must not mutate the published row');
const unexpectedRows = { ...oldRows, works: oldRows.works.map((row, index) => index === 0 ? { ...row, 'الوصف (عربي)': 'تغيير خارجي' } : row) };
assert.throws(() => context.validateInterruptedArtistCorrections_(partialRequest, unexpectedRows, savedCorrection), /conflict/);
const imageChangedDuringRecovery = { ...partialRows, works: partialRows.works.map((row, index) => index === 0 ? { ...row, 'رابط الصورة': 'other-image' } : row) };
assert.throws(() => context.validateInterruptedArtistCorrections_(partialRequest, imageChangedDuringRecovery, savedCorrection), /conflict/);
assert.throws(() => context.validateInterruptedArtistCorrections_(partialRequest, stolenRows, savedCorrection), /conflict|invalid/);
assert.equal(context.artistCorrectionCommitOutcome_(originalRow, oldRows, savedCorrection, 'جارٍ الاعتماد'), 'not-committed',
  'a lost response with old values and an in-progress marker may be retried');
assert.equal(context.artistCorrectionCommitOutcome_(partialRequest, partialRows, savedCorrection, 'معتمد'), 'committed',
  'a lost response after the entire batch was committed must not be retried as a failure');
assert.equal(context.artistCorrectionCommitOutcome_(partialRequest, oldRows, savedCorrection, 'جارٍ الاعتماد'), 'conflict',
  'a mixture of old and new values requires manual recovery');
assert.equal(context.artistCorrectionCommitOutcome_(originalRow, oldRows, savedCorrection, 'معتمد'), 'conflict',
  'the approved marker must not be trusted if correction cells are still old');
assert.equal(context.artistCorrectionCommitOutcome_(partialRequest, imageChangedDuringRecovery, savedCorrection, 'معتمد'), 'conflict',
  'concurrent image changes must prevent automatic reconciliation');
assert.equal(context.artistCorrectionCommitOutcome_(partialRequest, partialRows, savedCorrection, 'بانتظار الموافقة'), 'conflict');



assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: correctionId, decision: 'approve' }, 'correctionApproveCallback').error, 'artist-edit-corrections-not-ready');
const stagedPublic = getJsonp({ action: 'profiles' }, 'stagedCorrectionPublicCallback').artists.find((artist) => artist.id === editRequestId);
assert.equal(stagedPublic.works[0].description.ar, afterReject.works[0].description.ar, 'staging cannot change the published work');
assert.equal(stagedPublic.bio.ar, afterReject.bio.ar, 'staging cannot change the published artist profile');
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: correctionId, decision: 'reject' }, 'correctionRejectCallback').ok, true);
const originalProfile = { 'الاسم (عربي)': 'فنان', 'النبذة (عربي)': 'سابق' };
const originalProfileRevision = context.artistProfileRevision_(originalProfile);
assert.throws(() => context.planArtistProfileChanges_({ ...originalProfile, 'النبذة (عربي)': 'جديد' }, { revision: originalProfileRevision, fields: { 'النبذة (عربي)': 'اقتراح' } }), /conflict/);
assert.throws(() => context.planArtistProfileChanges_(originalProfile, { revision: originalProfileRevision, fields: { 'صورة الفنان': 'replace' } }), /invalid/);
assert.throws(() => context.planArtistProfileChanges_(originalProfile, { revision: originalProfileRevision, fields: { 'البريد': 'other@example.invalid' } }), /invalid/);
const change = { order: '1', revision: ref.revision, fields: { 'الوصف (عربي)': 'وصف' } };
assert.throws(() => context.planArtistExistingChanges_('works', [refRow, refRow], [change]), /conflict/);
assert.throws(() => context.planArtistExistingChanges_('works', [{ ...refRow, 'الوصف (عربي)': 'مختلف' }], [change]), /conflict/);
assert.throws(() => context.planArtistExistingChanges_('works', [refRow], [{ ...change, fields: { 'رابط الصورة': 'replace' } }]), /invalid/);
assert.throws(() => context.planArtistExistingChanges_('works', [refRow], [change, change]), /conflict/);
assert.equal(refRow['الوصف (عربي)'], undefined, 'planning cannot modify the original row');

// Exercise the gated approval path end to end in the in-memory Sheets mock.
// This gate is never advertised to the production UI while release checks remain.
assert.equal(getJsonp({ action: 'capabilities' }, 'correctionCapabilityOff').artistExistingEditProtocol, 0);
scriptProperties.set('ARTIST_EXISTING_EDIT_EXPERIMENTAL', '1');
assert.equal(getJsonp({ action: 'capabilities' }, 'correctionCapabilityOn').artistExistingEditProtocol, 1);
function stageOldWorkCorrection(id, description, addWork = false) {
  const current = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, `editor${id.replace(/-/g, '')}`);
  const work = current.existingItems.works[0];
  assert.equal(post({ action: 'artist-edit-start', requestId: editRequestId, token: editLink.token, changeId: id,
    profile: { exhibitionCount: 8 }, worksCount: addWork ? 1 : 0, existingItemChanges: { works: [{ order: work.order, revision: work.revision, fields: { 'الوصف (عربي)': description } }] }
  }).ok, true);
  if (addWork) assert.equal(post({ action: 'artist-edit-append', requestId: editRequestId, token: editLink.token, changeId: id, kind: 'works', items: [{ ...makeWork(0), title: { ar: 'عمل 5', en: 'Work 5' } }] }).ok, true);
  assert.equal(post({ action: 'artist-edit-complete', requestId: editRequestId, token: editLink.token, changeId: id }).ok, true);
}
const rejectedCorrectionId = 'EDIT-REJECTED-CORRECTION';
stageOldWorkCorrection(rejectedCorrectionId, 'تصحيح لم يطبق بعد');
mockCorrectionCommit = () => ({ getResponseCode: () => 403, getContentText: () => JSON.stringify({error: {code: 403, status: 'PERMISSION_DENIED'}}) });
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: rejectedCorrectionId, decision: 'approve', correctionReviewVersion: 1 }, 'definiteRejection').error, 'artist-edit-commit-rejected');
assert.equal(editsSheetForCorrection.rows.find((row) => row[0] === rejectedCorrectionId)[3], 'بانتظار الموافقة', 'a definite rejection returns the proposal to review');
assert.equal(scriptProperties.has('ARTIST_CORRECTION_COMMIT_' + rejectedCorrectionId), false, 'a definite rejection must not leave a permanent unknown marker');
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: rejectedCorrectionId, decision: 'reject' }, 'rejectAfterDefiniteFailure').ok, true);
const cancelEditId = 'EDIT-CANCEL-BY-ARTIST';
const visibleBeforeCancel = getJsonp({ action: 'profiles' }, 'beforeCancelProfile').artists.find((artist) => artist.id === editRequestId);
stageOldWorkCorrection(cancelEditId, 'طلب يمكن سحبه', true);
const cancelBody = { action: 'artist-edit-cancel', requestId: editRequestId, token: editLink.token, changeId: cancelEditId };
assert.equal(post({ ...cancelBody, token: '0'.repeat(64) }).ok, false, 'a different token cannot cancel an edit');
assert.equal(post({ ...cancelBody, requestId: 'OTHER-REQUEST' }).ok, false, 'another artist cannot cancel an edit');
scriptProperties.set('ARTIST_CORRECTION_COMMIT_' + cancelEditId, '1');
assert.equal(post(cancelBody).ok, false, 'an uncertain commit marker must block cancellation');
scriptProperties.delete('ARTIST_CORRECTION_COMMIT_' + cancelEditId);
const cancelRow = editsSheetForCorrection.rows.find((row) => row[0] === cancelEditId);
cancelRow[3] = 'جارٍ الاعتماد';
assert.equal(post(cancelBody).ok, false, 'an approval in progress cannot be cancelled');
cancelRow[3] = 'بانتظار الموافقة';
assert.equal(post(cancelBody).status, 'cancelled');
assert.equal(post(cancelBody).status, 'cancelled', 'a lost response can be retried safely');
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: cancelEditId, decision: 'approve', correctionReviewVersion: 1 }, 'cancelledCannotApprove').ok, false);
assert.notEqual(getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, 'editorAfterCancel').pendingEdit?.changeId, cancelEditId);
const canceledArchive = sheets.get('أعمال التعديل').rows.filter((row) => row[0] === cancelEditId);
assert.equal(canceledArchive.length, 1, 'withdrawing preserves staged attachment rows');
assert.deepEqual(getJsonp({ action: 'profiles' }, 'afterCancelProfile').artists.find((artist) => artist.id === editRequestId), visibleBeforeCancel, 'withdrawing must not change the published profile');
const unknownCorrectionId = 'EDIT-UNKNOWN-CORRECTION';
stageOldWorkCorrection(unknownCorrectionId, 'مقترح ينتظر التحقق');
const countColumns = [15, 16, 19, 22, 23];
const requestBeforeUnknown = requestsSheet.rows.find((row) => row[0] === editRequestId);
const countsBeforeUnknown = countColumns.map((index) => requestBeforeUnknown[index]);
let correctionCalls = 0;
mockCorrectionCommit = () => { correctionCalls += 1; throw new Error('connection lost before possible commit'); };
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: unknownCorrectionId, decision: 'approve' }, 'oldDashboardCorrectionApproval').error,
  'artist-edit-review-outdated', 'an old dashboard must not silently approve a correction it cannot show');
const uncertainApproval = getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: unknownCorrectionId, decision: 'approve', correctionReviewVersion: 1 }, 'uncertainCorrectionApproval');
assert.equal(uncertainApproval.error, 'artist-edit-commit-unknown');
assert.deepEqual(countColumns.map((index) => requestBeforeUnknown[index]), countsBeforeUnknown,
  'an uncertain approval must not publish counts or exhibition changes before its atomic commit');
assert.equal(editsSheetForCorrection.rows.find((row) => row[0] === unknownCorrectionId)[3], 'جارٍ الاعتماد');
const unknownAdminList = getJsonp({ action: 'list', key: 'test-admin-key' }, 'unknownCorrectionList');
assert.equal(unknownAdminList.artistExistingEditProtocol, 1);
assert.equal(unknownAdminList.edits.find((row) => row['رقم التعديل'] === unknownCorrectionId)['تعذر تأكيد الاعتماد'], true);
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: unknownCorrectionId, decision: 'approve', correctionReviewVersion: 1 }, 'blockedDuplicateCorrection').error, 'artist-edit-commit-unknown');
assert.equal(correctionCalls, 1, 'an uncertain prior request must not be sent a second time');
assert.equal(getJsonp({ action: 'profiles' }, 'uncertainPublicProfile').artists.find((artist) => artist.id === editRequestId).works[0].description.ar,
  afterReject.works[0].description.ar, 'before-commit failure must not publish the correction');
// Test-only cleanup after the mock proves that no remote request was sent.
editsSheetForCorrection.rows.find((row) => row[0] === unknownCorrectionId)[3] = 'مرفوض';
scriptProperties.delete('ARTIST_CORRECTION_COMMIT_' + unknownCorrectionId);
const lostResponseCorrectionId = 'EDIT-LOST-RESPONSE-CORRECTION';
stageOldWorkCorrection(lostResponseCorrectionId, 'وصف معتمد', true);
const beforeMixedApproval = getJsonp({ action: 'profiles' }, 'beforeMixedCorrectionApproval').artists.find((artist) => artist.id === editRequestId);
assert.equal(beforeMixedApproval.works.length, 3, 'new work remains private before approval');
const originalFileForCorrection = sheets.get('الأعمال').rows.find((row) => row[0] === editRequestId)[9];
mockCorrectionCommit = (_url, options) => {
  const batch = JSON.parse(options.payload);
  for (const entry of batch.data) {
    const match = entry.range.match(/^'([^']+)'!([A-Z]+)([0-9]+)$/);
    const sheet = sheets.get(match[1]);
    const row = Number(match[3]) - 1;
    const column = [...match[2]].reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0) - 1;
    sheet.rows[row][column] = entry.values[0][0];
  }
  throw new Error('response lost after commit');
};
const recoveredApproval = getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: lostResponseCorrectionId, decision: 'approve', correctionReviewVersion: 1 }, 'recoveredCorrectionApproval');
assert.equal(recoveredApproval.ok, true, 'an atomic commit with a lost response should be verified rather than rolled back');
const finalCorrectionPublic = getJsonp({ action: 'profiles' }, 'afterCorrectionPublic').artists.find((artist) => artist.id === editRequestId);
assert.equal(finalCorrectionPublic.works[0].description.ar, 'وصف معتمد');
assert.equal(finalCorrectionPublic.works.length, 4, 'the new work and correction become visible together');
assert.equal(Number(requestBeforeUnknown[15]), 4, 'the approved count is committed with the correction');
assert.equal(Number(requestBeforeUnknown[19]), 8, 'the exhibition count is committed with the correction');
assert.equal(finalCorrectionPublic.works.filter((item) => item.title.ar === 'عمل 5').length, 1, 'a mixed approval must not duplicate the new work');
assert.equal(sheets.get('الأعمال').rows.find((row) => row[0] === editRequestId)[9], originalFileForCorrection);
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: lostResponseCorrectionId, decision: 'approve' }, 'repeatedCorrectionApproval').ok, true,
  'repeated approval of a verified committed correction must be idempotent');
// Real review semantics exercised with fake Sheets: the previous dashboard
// cannot approve changes it cannot display, and approval writes links atomically.
assert.equal(getJsonp({ action: 'capabilities' }, 'socialCapability').artistSocialEditProtocol, 1);
assert.equal(context.socialLinksEditable_('instagram: https://example.org/a\ninstagram: https://example.org/b'), false);
assert.equal(context.socialLinksEditable_('legacy-network: https://example.org/'), false);
assert.equal(context.socialLinksEditable_('website: http://insecure.example.org'), false);
const socialEditor = getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, 'socialEditor');
assert.equal(socialEditor.socialLinksEditable, true);
const previousSocial = context.findRequestRecord_(editRequestId)['روابط التواصل'];
const newSocial = 'instagram: https://instagram.com/test-artist\nwebsite: https://example.org/artist';
assert.throws(() => context.planArtistProfileChanges_(context.findRequestRecord_(editRequestId), {
  revision: socialEditor.profileRevision, socialRevision: 'wrong', fields: { 'روابط التواصل': newSocial }
}), /conflict/);
const socialId = 'EDIT-SOCIAL-001';
assert.equal(post({ action: 'artist-edit-start', requestId: editRequestId, token: editLink.token, changeId: socialId,
  profile: { exhibitionCount: 8 }, profileChanges: { revision: socialEditor.profileRevision, socialRevision: socialEditor.socialRevision,
    fields: { 'روابط التواصل': newSocial } } }).ok, true);
assert.equal(post({ action: 'artist-edit-complete', requestId: editRequestId, token: editLink.token, changeId: socialId }).ok, true);
assert.equal(context.findRequestRecord_(editRequestId)['روابط التواصل'], previousSocial, 'public links must stay unchanged before review');
assert.equal(getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: socialId, decision: 'approve', correctionReviewVersion: 1 }, 'oldSocialDashboard').error,
  'artist-edit-review-outdated', 'old dashboards must not approve invisible social changes');
const approvedSocial = getJsonp({ action: 'review-artist-edit', key: 'test-admin-key', changeId: socialId, decision: 'approve', correctionReviewVersion: 2 }, 'approveSocial');
assert.equal(approvedSocial.ok, true, 'lost commit response is verified without retrying');
assert.equal(context.findRequestRecord_(editRequestId)['روابط التواصل'], newSocial);
assert.equal(context.visibleItemsForRequest_('works', editRequestId).length, 4, 'social edits must not duplicate works');
mockCorrectionCommit = null;
scriptProperties.delete('ARTIST_EXISTING_EDIT_EXPERIMENTAL');

const rotatedLink = getJsonp({ action: 'artist-edit-link', key: 'test-admin-key', requestId: editRequestId }, 'rotatedArtistEditLinkCallback');
assert.notEqual(rotatedLink.token, editLink.token);
assert.equal(getJsonp({ action: 'artist-editor', requestId: editRequestId, token: editLink.token }, 'expiredArtistEditLinkCallback').error, 'artist-edit-link-invalid', 'generating a replacement link should invalidate the old one');
const fullPortfolioLink = getJsonp({ action: 'artist-edit-link', key: 'test-admin-key', requestId }, 'fullPortfolioEditLinkCallback');
const fullPortfolioEditor = getJsonp({ action: 'artist-editor', requestId, token: fullPortfolioLink.token }, 'fullPortfolioEditorCallback');
assert.equal('maxNewWorks' in fullPortfolioEditor.limits, false, 'artist-editor responses do not advertise a fixed work-count ceiling');
const highCapacityEdit = post({
  action: 'artist-edit-start', requestId, token: fullPortfolioLink.token, changeId: 'EDIT-LARGE-CAPACITY-01',
  profile: fullPortfolioEditor.profile, worksCount: 501, certificatesCount: 501
});
assert.equal(highCapacityEdit.ok, true, 'Apps Script must accept artist edits adding more than 500 works and certificates');
assert.equal(highCapacityEdit.expectedWorks, 501);
assert.equal(highCapacityEdit.expectedCertificates, 501);

const toggleRequestRow = requestsSheet.rows.find((row) => row[0] === editRequestId);
assert.equal(toggleRequestRow[24], 'نشط', 'new accounts should be active by default in the request sheet');
const toggleEmailHash = context.editTokenHash_('edit@example.invalid');
scriptProperties.set('ARTIST_LOGIN_DAY', new Date().toISOString().slice(0, 10));
scriptProperties.set('ARTIST_LOGIN_DAY_COUNT', '0');
translationCache.delete('artist-login-cooldown:' + toggleEmailHash);
translationCache.delete('artist-login-window:' + toggleEmailHash);
const sentBeforeToggleLogin = sentEmails.length;
assert.deepEqual(post({ action: 'artist-login-request', email: 'edit@example.invalid' }), { ok: true });
assert.equal(sentEmails.length, sentBeforeToggleLogin + 1, 'an active artist should be able to request a sign-in link before deactivation');
const toggleLoginToken = sentEmails.at(-1).body.match(/#token=([A-Fa-f0-9]{64})/)[1];
const toggleMediaIds = sheets.get('الأعمال').rows.filter((row) => row[0] === editRequestId)
  .map((row) => context.driveId_(row[9])).filter(Boolean);
assert.ok(toggleMediaIds.length > 0);
assert.equal(toggleMediaIds.every((id) => sharedDriveFiles.has(id)), true, 'approved account artwork should be link-shared before disabling');
assert.equal(getJsonp({
  action: 'artist-account-status', key: 'wrong', requestId: editRequestId, active: 'false'
}, 'wrongArtistAccountStatusCallback').error, 'admin-key-invalid', 'only an admin can disable artist accounts');
assert.equal(getJsonp({
  action: 'artist-account-status', key: 'test-admin-key', requestId: editRequestId, active: 'paused'
}, 'invalidArtistAccountStatusCallback').error, 'artist-account-state-invalid');
const disabledAccount = getJsonp({
  action: 'artist-account-status', key: 'test-admin-key', requestId: editRequestId, active: 'false'
}, 'disabledArtistAccountCallback');
assert.equal(disabledAccount.ok, true);
assert.equal(disabledAccount.active, false);
assert.equal(toggleRequestRow[24], 'معطل');
assert.equal(getJsonp({ action: 'profiles' }, 'profilesWithoutDisabledAccountCallback').artists
  .some((artist) => artist.id === editRequestId), false, 'a disabled artist account must disappear from public profiles');
assert.equal(toggleMediaIds.some((id) => sharedDriveFiles.has(id)), false, 'account deactivation should revoke public Drive link sharing for artwork');
assert.equal(getJsonp({
  action: 'update', key: 'test-admin-key', requestId: editRequestId, status: 'معتمد', cardNumber: toggleRequestRow[18]
}, 'repeatApprovalWhileDisabledCallback').ok, true);
assert.equal(toggleMediaIds.some((id) => sharedDriveFiles.has(id)), false, 're-approving a disabled account must not republish its Drive media');
translationCache.delete('artist-login-cooldown:' + toggleEmailHash);
translationCache.delete('artist-login-window:' + toggleEmailHash);
const sentWhileDisabled = sentEmails.length;
assert.deepEqual(post({ action: 'artist-login-request', email: 'edit@example.invalid' }), { ok: true });
assert.equal(sentEmails.length, sentWhileDisabled, 'disabled artists must not receive new sign-in links');
assert.equal(getJsonp({
  action: 'artist-edit-link', key: 'test-admin-key', requestId: editRequestId
}, 'disabledArtistEditLinkCallback').error, 'artist-account-disabled', 'admins cannot create edit links for disabled accounts');
assert.equal(getJsonp({
  action: 'artist-editor', requestId: editRequestId, token: fullPortfolioLink.token
}, 'disabledArtistEditorCallback').error, 'artist-edit-link-invalid');
assert.equal(getJsonp({
  action: 'artist-editor', requestId: editRequestId, token: redeemedLogin.sessionToken
}, 'disabledArtistSessionCallback').error, 'artist-edit-link-invalid');
const reactivatedAccount = getJsonp({
  action: 'artist-account-status', key: 'test-admin-key', requestId: editRequestId, active: 'true'
}, 'reactivatedArtistAccountCallback');
assert.equal(reactivatedAccount.ok, true);
assert.equal(reactivatedAccount.active, true);
assert.equal(toggleRequestRow[24], 'نشط');
assert.equal(getJsonp({ action: 'profiles' }, 'profilesWithReactivatedAccountCallback').artists
  .some((artist) => artist.id === editRequestId), true, 'reactivating should restore public profile visibility');
assert.equal(toggleMediaIds.every((id) => sharedDriveFiles.has(id)), true, 'reactivating should restore link sharing for public artwork');
assert.equal(getJsonp({
  action: 'artist-editor', requestId: editRequestId, token: fullPortfolioLink.token
}, 'revokedDisabledArtistLinkAfterReactivationCallback').error, 'artist-edit-link-invalid', 'disabled links must not become valid again after reactivation');
assert.equal(getJsonp({
  action: 'artist-editor', requestId: editRequestId, token: redeemedLogin.sessionToken
}, 'revokedDisabledArtistSessionAfterReactivationCallback').error, 'artist-edit-link-invalid', 'pre-disable sign-in sessions must stay revoked after reactivation');
assert.equal(getJsonp({
  action: 'artist-login-redeem', token: toggleLoginToken
}, 'revokedDisabledArtistLoginCallback').error, 'artist-login-link-invalid', 'one-time login links created before deactivation must not revive after reactivation');

const applicationDraftId = `DRAFT-${'A'.repeat(32)}`;
const applicationDraftToken = 'B'.repeat(64);
const applicationDraftData = {
  language: 'ar',
  profile: {
    displayName: { ar: 'فنانة المسودة', en: 'Draft Artist' },
    city: { ar: 'وارسو', en: 'Warsaw' }, specialty: { ar: 'رسم', en: 'Drawing' },
    bio: { ar: 'نبذة للمسودة', en: 'A draft biography' }, exhibitionCount: 3,
    socials: [{ platform: 'website', url: 'https://example.org/draft-artist' }]
  },
  contact: { email: 'draft@example.org', phone: '+48 123 456 789' },
  works: [
    { title: { ar: 'عمل أول', en: 'First Work' }, year: '2025', medium: { ar: 'رسم', en: 'Drawing' }, description: { ar: '', en: '' } },
    { title: { ar: 'عمل ثانٍ', en: 'Second Work' }, year: '2024', medium: { ar: 'ألوان', en: 'Color' }, description: { ar: '', en: '' } }
  ],
  certificates: [{ title: { ar: 'شهادة', en: 'Certificate' }, issuer: { ar: 'جهة اختبار', en: 'Test Body' }, year: '2024' }],
  interviews: [],
  releases: []
};
const invalidApplicationDraftEmail = post({
  action: 'application-draft-start', draftId: applicationDraftId, token: applicationDraftToken,
  data: { ...applicationDraftData, contact: { ...applicationDraftData.contact, email: 'not-an-email' } }
});
assert.equal(invalidApplicationDraftEmail.error, 'application-draft-email-invalid', 'drafts must have a valid email for sending the recovery link');
const invalidApplicationDraftData = post({
  action: 'application-draft-start', draftId: `DRAFT-${'7'.repeat(32)}`, token: '8'.repeat(64),
  data: { ...applicationDraftData, works: null }
});
assert.equal(invalidApplicationDraftData.error, 'application-draft-data-invalid',
  'invalid draft fields must not be mislabeled as an invalid email when the email is valid');
const expandedEmailDraftId = `DRAFT-${'9'.repeat(32)}`;
const expandedEmailDraftToken = 'C'.repeat(64);
const expandedEmailDraft = post({
  action: 'application-draft-start', draftId: expandedEmailDraftId, token: expandedEmailDraftToken,
  data: { ...applicationDraftData, contact: { ...applicationDraftData.contact,
    email: `${String.fromCharCode(0x061c, 0x200f)}o'connor+studio@example.org${String.fromCharCode(0x200f, 0x061c)}` } }
});
assert.equal(expandedEmailDraft.ok, true, 'email normalization should accept valid punctuation and discard hidden direction marks used by mobile keyboards');
assert.equal(post({ action: 'application-draft-delete', draftId: expandedEmailDraftId, token: expandedEmailDraftToken }).status, 'deleted');
const applicationDraftStart = post({
  action: 'application-draft-start', draftId: applicationDraftId, token: applicationDraftToken, data: applicationDraftData
});
assert.equal(applicationDraftStart.ok, true, JSON.stringify(applicationDraftStart));
assert.equal(applicationDraftStart.status, 'saving');
assert.equal(projectTriggers.length, 1, 'the first draft should schedule daily retention cleanup');
const draftStatusBeforeComplete = getJsonp({
  action: 'application-draft-status', draftId: applicationDraftId, token: applicationDraftToken
}, 'draftStatusBeforeCompleteCallback');
assert.equal(draftStatusBeforeComplete.status, 'saving');
assert.equal(getJsonp({
  action: 'application-draft-load', draftId: applicationDraftId, token: 'C'.repeat(64)
}, 'invalidDraftTokenCallback').error, 'application-draft-link-invalid', 'draft data must not load without its secret token');
assert.equal(getJsonp({
  action: 'application-draft-load', draftId: applicationDraftId, token: applicationDraftToken
}, 'draftBeforeCompleteCallback').error, 'application-draft-not-ready');
const draftPng = { name: 'work.png', type: 'image/png', base64: 'iVBORw0KGgo=' };
const draftPdf = { name: 'certificate.pdf', type: 'application/pdf', base64: 'JVBERi0xLjQ=' };
const invalidDraftUpload = post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'profile', items: [{ index: 0, file: draftPdf }]
});
assert.equal(invalidDraftUpload.ok, false, 'profile portraits must not accept certificate PDFs');
assert.equal(post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'profile', items: [{ index: 0, file: { ...draftPng, name: 'portrait.png' } }]
}).ok, true);
assert.equal(post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'works', items: [{ index: 0, file: draftPng }, { index: 1, file: { ...draftPng, name: 'work-2.png' } }]
}).ok, true);
assert.equal(post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'certificates', items: [{ index: 0, file: draftPdf }]
}).ok, true);
const completedApplicationDraft = post({ action: 'application-draft-complete', draftId: applicationDraftId, token: applicationDraftToken });
assert.equal(completedApplicationDraft.ok, true, JSON.stringify(completedApplicationDraft));
assert.equal(completedApplicationDraft.status, 'saved');
assert.equal(completedApplicationDraft.fileCount, 4);
assert.equal(completedApplicationDraft.emailSent, true, 'a successful save should email the private recovery link');
assert.match(sentEmails.at(-1).body, new RegExp(`#draftId=${applicationDraftId}&token=${applicationDraftToken}`));
assert.equal(getJsonp({
  action: 'application-draft-status', draftId: applicationDraftId, token: applicationDraftToken
}, 'draftStatusAfterCompleteCallback').emailSent, true);
const loadedApplicationDraft = getJsonp({
  action: 'application-draft-load', draftId: applicationDraftId, token: applicationDraftToken
}, 'loadedDraftCallback');
assert.equal(loadedApplicationDraft.status, 'saved');
assert.equal(loadedApplicationDraft.data.works.length, 2);
assert.equal(loadedApplicationDraft.files.works[1].name, 'work-2.png');
assert.equal('base64' in loadedApplicationDraft.files.works[0], false, 'the draft metadata response should not include attachment contents');
const loadedDraftFileBatch = getJsonp({
  action: 'application-draft-files', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'works', indices: JSON.stringify([0, 1])
}, 'loadedDraftFilesCallback');
assert.deepEqual(loadedDraftFileBatch.files.map((file) => file.base64), ['iVBORw0KGgo=', 'iVBORw0KGgo=']);
const applicationDraftSheet = sheets.get('مسودات الطلبات');
const applicationDraftRow = applicationDraftSheet.rows.find((row) => row[0] === applicationDraftId);
assert.ok(applicationDraftRow);
const adminRecoveryLink = applicationDraftRow[14];
assert.equal(adminRecoveryLink, `https://artmarksksa.github.io/pass/apply/#draftId=${applicationDraftId}&token=${applicationDraftToken}`,
  'the private drafts sheet should keep an admin backup of the artist recovery link');
const authorizedAdminDrafts = getJsonp({ action: 'admin-drafts', key: 'test-admin-key' }, 'authorizedAdminDraftsCallback');
const listedAdminDraft = authorizedAdminDrafts.drafts.find((draft) => draft.id === applicationDraftId);
assert.ok(listedAdminDraft, 'the admin-only endpoint should read active recovery links from the actual drafts sheet');
assert.deepEqual(Object.keys(listedAdminDraft).sort(), ['createdAt', 'expiresAt', 'id', 'recoveryLink', 'status', 'updatedAt'].sort(),
  'the admin recovery endpoint should return only the fields needed to restore a draft');
assert.equal(listedAdminDraft.recoveryLink, adminRecoveryLink);
assert.equal(listedAdminDraft.status, 'محفوظ');
const savedDraftStatus = applicationDraftRow[6];
applicationDraftRow[6] = 'حالة مخصصة';
const adminDraftWithAlternateStatus = getJsonp({ action: 'admin-drafts', key: 'test-admin-key' }, 'adminDraftWithAlternateStatusCallback');
assert.equal(adminDraftWithAlternateStatus.drafts.some((draft) => draft.id === applicationDraftId), true,
  'the recovery tab should find links by the recovery-link column, not require a particular status label');
const restorableDraftWithAlternateStatus = getJsonp({
  action: 'application-draft-load', draftId: applicationDraftId, token: applicationDraftToken
}, 'restorableDraftWithAlternateStatusCallback');
assert.equal(restorableDraftWithAlternateStatus.status, 'saved',
  'a valid recovery link and committed snapshot should restore even when the sheet uses a different status label');
assert.equal(getJsonp({
  action: 'application-draft-status', draftId: applicationDraftId, token: applicationDraftToken
}, 'draftStatusWithAlternateStatusCallback').status, 'saved');
const alternateStatusFiles = getJsonp({
  action: 'application-draft-files', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'works', indices: JSON.stringify([0])
}, 'draftFilesWithAlternateStatusCallback');
assert.equal(alternateStatusFiles.files[0].base64, 'iVBORw0KGgo=');
applicationDraftRow[6] = savedDraftStatus;
const regularAdminListing = getJsonp({ action: 'list', key: 'test-admin-key' }, 'regularAdminListingCallback');
assert.equal(JSON.stringify(regularAdminListing).includes(applicationDraftToken), false,
  'recovery tokens must not be added to the general requests listing');
const firstSavedFolderId = applicationDraftRow[7];
const draftStoredFiles = driveFiles.filter((file) => file.folderId === firstSavedFolderId);
assert.equal(draftStoredFiles.length, 5, 'the saved draft folder should contain metadata and four private attachments');
assert.equal(draftStoredFiles.some((file) => sharedDriveFiles.has(file.id)), false, 'draft files must stay private in Drive');
assert.ok(applicationDraftRow[5].getTime() - applicationDraftRow[3].getTime() >= 30 * 24 * 60 * 60 * 1000 - 1000);

const updatedApplicationDraftData = {
  ...applicationDraftData,
  language: 'en',
  profile: { ...applicationDraftData.profile, city: { ar: 'كراكوف', en: 'Krakow' } }
};
assert.equal(post({
  action: 'application-draft-start', draftId: applicationDraftId, token: applicationDraftToken,
  data: updatedApplicationDraftData
}).ok, true, 'a saved draft should be updatable with the same private link');
const previousApplicationDraftDuringUpdate = getJsonp({
  action: 'application-draft-load', draftId: applicationDraftId, token: applicationDraftToken
}, 'previousDraftDuringUpdateCallback');
assert.equal(previousApplicationDraftDuringUpdate.status, 'saved');
assert.equal(previousApplicationDraftDuringUpdate.data.profile.city.en, 'Warsaw', 'an interrupted update should preserve the last completed save');
assert.equal(post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'profile', items: [{ index: 0, file: { ...draftPng, name: 'portrait.png' } }]
}).ok, true);
assert.equal(post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'works', items: [{ index: 0, file: draftPng }, { index: 1, file: { ...draftPng, name: 'work-2.png' } }]
}).ok, true);
assert.equal(post({
  action: 'application-draft-append', draftId: applicationDraftId, token: applicationDraftToken,
  kind: 'certificates', items: [{ index: 0, file: draftPdf }]
}).ok, true);
assert.equal(post({ action: 'application-draft-complete', draftId: applicationDraftId, token: applicationDraftToken }).status, 'saved');
const updatedApplicationDraft = getJsonp({
  action: 'application-draft-load', draftId: applicationDraftId, token: applicationDraftToken
}, 'updatedDraftCallback');
assert.equal(updatedApplicationDraft.data.profile.city.en, 'Krakow');
assert.equal(driveFolders.get(firstSavedFolderId).trashed, true, 'updating a draft should clean the replaced Drive folder');
const currentApplicationDraftRow = applicationDraftSheet.rows.find((row) => row[0] === applicationDraftId);
const currentSavedFolderId = currentApplicationDraftRow[7];
assert.equal(post({ action: 'application-draft-delete', draftId: applicationDraftId, token: applicationDraftToken }).status, 'deleted');
assert.equal(driveFolders.get(currentSavedFolderId).trashed, true, 'deleting a draft should remove its private Drive folder');
assert.equal(currentApplicationDraftRow[14], '', 'deleting a draft should clear its secret recovery link from the sheet');
assert.equal(getJsonp({
  action: 'application-draft-status', draftId: applicationDraftId, token: applicationDraftToken
}, 'deletedDraftCallback').error, 'application-draft-link-invalid');

const draftMailFailureId = `DRAFT-${'E'.repeat(32)}`;
const draftMailFailureToken = 'F'.repeat(64);
assert.equal(post({
  action: 'application-draft-start', draftId: draftMailFailureId, token: draftMailFailureToken, data: applicationDraftData
}).ok, true);
failMailSend = true;
const savedWithoutEmail = post({
  action: 'application-draft-complete', draftId: draftMailFailureId, token: draftMailFailureToken
});
assert.equal(savedWithoutEmail.ok, true, 'a recovery-email failure must not undo the completed draft save');
assert.equal(savedWithoutEmail.status, 'saved');
assert.equal(savedWithoutEmail.emailSent, false, 'draft email delivery status must be tested separately from completion-request mail');
const draftMailFailureRow = applicationDraftSheet.rows.find((row) => row[0] === draftMailFailureId);
assert.equal(draftMailFailureRow[14], `https://artmarksksa.github.io/pass/apply/#draftId=${draftMailFailureId}&token=${draftMailFailureToken}`,
  'admins should still have the recovery link when the artist email cannot be sent');
const draftSavedDespiteEmailFailure = getJsonp({
  action: 'application-draft-load', draftId: draftMailFailureId, token: draftMailFailureToken
}, 'draftSavedDespiteEmailFailureCallback');
assert.equal(draftSavedDespiteEmailFailure.status, 'saved');
assert.equal(draftSavedDespiteEmailFailure.data.contact.email, 'draft@example.org');
failMailSend = false;
assert.equal(post({
  action: 'application-draft-start', draftId: draftMailFailureId, token: draftMailFailureToken,
  data: applicationDraftData
}).ok, true, 'a saved draft may be updated to retry a failed recovery email');
const retriedDraftEmail = post({
  action: 'application-draft-complete', draftId: draftMailFailureId, token: draftMailFailureToken
});
assert.equal(retriedDraftEmail.emailSent, true, 'the independent draft recovery email should be retryable after MailApp recovers');
assert.match(sentEmails.at(-1).body, new RegExp(`#draftId=${draftMailFailureId}&token=${draftMailFailureToken}`));
assert.equal(post({ action: 'application-draft-delete', draftId: draftMailFailureId, token: draftMailFailureToken }).status, 'deleted');

const expiredDraftId = `DRAFT-${'C'.repeat(32)}`;
const expiredDraftToken = 'D'.repeat(64);
assert.equal(post({
  action: 'application-draft-start', draftId: expiredDraftId, token: expiredDraftToken, data: applicationDraftData
}).ok, true);
assert.equal(post({ action: 'application-draft-complete', draftId: expiredDraftId, token: expiredDraftToken }).status, 'saved');
const expiredDraftRow = applicationDraftSheet.rows.find((row) => row[0] === expiredDraftId);
const expiredFolderId = expiredDraftRow[7];
expiredDraftRow[5] = new Date(Date.now() - 1000);
expiredDraftRow[6] = 'استعادة متاحة';
assert.equal(getJsonp({
  action: 'application-draft-status', draftId: expiredDraftId, token: expiredDraftToken
}, 'expiredDraftCallback').error, 'application-draft-expired');
assert.equal(expiredDraftRow[6], 'منتهي');
assert.equal(expiredDraftRow[14], '', 'expired drafts should not retain usable recovery links in the sheet');
assert.equal(driveFolders.get(expiredFolderId).trashed, true, 'expired drafts should be automatically removed from Drive');
const adminDraftsAfterExpiry = getJsonp({ action: 'admin-drafts', key: 'test-admin-key' }, 'adminDraftsAfterExpiryCallback');
assert.equal(adminDraftsAfterExpiry.drafts.some((draft) => draft.id === expiredDraftId), false,
  'expired drafts must never be listed as usable admin recovery links');
assert.equal(projectTriggers.length, 1, 'draft updates must not install duplicate cleanup triggers');

const completionEmailCount = sentEmails.length;
const completionMessage = 'يرجى إرفاق توضيح النقص.\nأرسل صورة واضحة للمستند.';
const internalReviewNote = 'ملاحظة داخلية لا تُرسل للفنان.';
const requestRowBeforeCompletionMail = sheets.get('الطلبات').rows.find((row) => row[0] === requestId);
const missingCompletionMessage = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'بحاجة لاستكمال', note: internalReviewNote
}, 'missingCompletionMessageCallback');
assert.equal(missingCompletionMessage.ok, false, 'the admin must provide a public completion message before requesting more information');
assert.equal(requestRowBeforeCompletionMail[2], 'معتمد', 'a rejected empty completion request must not change the saved status');
assert.equal(sentEmails.length, completionEmailCount, 'an empty completion message must not send email');
const completionNotice = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'بحاجة لاستكمال',
  note: internalReviewNote, completionMessage
}, 'completionNoticeCallback');
assert.equal(completionNotice.ok, true);
assert.equal(completionNotice.notificationSent, true, 'the admin response should report a successful MailApp send');
assert.equal(completionNotice.notificationAlreadySent, undefined);
assert.equal(sentEmails.length, completionEmailCount + 1, 'requesting completion should send one email to the artist');
const completionEmail = sentEmails.at(-1);
assert.equal(completionEmail.to, 'artist@example.invalid');
const completionLinkText = completionEmail.body.split(/\r?\n/).find((line) => line.startsWith('https://'));
const completionLink = new URL(completionLinkText);
assert.equal(completionLink.protocol, 'https:');
assert.equal(completionLink.searchParams.get('request'), requestId);
const completionToken = completionLink.searchParams.get('requestToken');
assert.match(completionToken || '', /^[A-Za-z0-9_-]{43}$/);
const completionContext = getJsonp({ action: 'application-completion', requestId, requestToken: completionToken }, 'applicationCompletionContextCallback');
assert.equal(completionContext.ok, true);
assert.equal(completionContext.status, 'needs_info');
assert.equal(completionContext.completionMessage, completionMessage);
assert.equal(completionContext.data.contact.email, 'artist@example.invalid');
assert.equal(completionContext.data.works.length, 501);
assert.equal(completionContext.data.works[0].fileAvailable, true);
assert.equal(Object.hasOwn(completionContext.data, 'reviewNote'), false, 'completion links must not expose private admin notes');
assert.equal(getJsonp({ action: 'application-completion', requestId, requestToken: 'A'.repeat(43) }, 'invalidApplicationCompletionTokenCallback').error,
  'application-completion-link-invalid');
assert.equal(getJsonp({ action: 'application-completion', requestId }, 'missingApplicationCompletionTokenCallback').error,
  'application-completion-link-invalid');
assert.match(completionEmail.body, new RegExp(completionMessage.split('\\n')[0]));
assert.match(completionEmail.body, new RegExp(`#?request=${requestId}`));
assert.doesNotMatch(completionEmail.body, /ملاحظة داخلية لا تُرسل للفنان/,
  'private admin notes must not leak into the artist-facing email');
assert.match(completionEmail.htmlBody, /<a href="https:\/\/artmarksksa\.github\.io\/pass\/apply\/\?request=/,
  'the email should link directly to the existing HTTPS application page');
assert.equal(requestRowBeforeCompletionMail[25], completionMessage, 'the public completion message should be stored separately from internal notes');
const unauthenticatedCompletionStart = post({
  action: 'start', requestId, worksCount: 501, certificatesCount: 501, interviewsCount: 2, releasesCount: 2
});
assert.equal(unauthenticatedCompletionStart.ok, false, 'a request number alone must not authorize an application update');
const reducedCompletionStart = post({
  action: 'start', requestId, completionToken, worksCount: 500, certificatesCount: 501, interviewsCount: 2, releasesCount: 2
});
assert.equal(reducedCompletionStart.error, 'application-completion-cannot-remove-items', 'existing items must not be dropped during completion');
const completionStarted = post({
  action: 'start', requestId, completionToken,
  profile: {
    ...completionContext.data.profile,
    displayName: { ar: 'فنانة اختبار محدثة', en: 'Updated Test Artist' },
    city: { ar: 'وارسو', en: 'Warsaw' },
    exhibitionCount: 401
  },
  contact: completionContext.data.contact,
  worksCount: 502, certificatesCount: 501, interviewsCount: 2, releasesCount: 2, profileImage: null
});
assert.equal(completionStarted.ok, true);
assert.equal(completionStarted.completion, true);
assert.equal(requestRowBeforeCompletionMail[2], 'جارٍ استكمال');
assert.equal(getJsonp({ action: 'status', requestId }, 'completionUploadStatusCallback').status, 'uploading');
const oldCompletionWorkRow = sheets.get('الأعمال').rows.find((row) => row[0] === requestId && Number(row[1]) === 1);
const preservedCompletionWorkUrl = oldCompletionWorkRow[9];
const updatedCompletionWork = { ...makeWork(0), title: { ar: 'عمل مستكمل', en: 'Updated work' }, image: null };
const addedCompletionWork = makeWork(501);
assert.equal(post({
  action: 'append', requestId, kind: 'works', items: [updatedCompletionWork]
}).error, 'application-completion-link-invalid', 'completion uploads must revalidate the private link token');
assert.equal(post({
  action: 'append', requestId, kind: 'works', completionToken, items: [updatedCompletionWork, addedCompletionWork]
}).ok, true);
assert.equal(oldCompletionWorkRow[2], 'عمل مستكمل');
assert.equal(oldCompletionWorkRow[9], preservedCompletionWorkUrl, 'an existing attachment should be preserved when no replacement is selected');
assert.equal(post({
  action: 'append', requestId, kind: 'certificates', completionToken,
  items: [{ index: 0, title: { ar: 'شهادة محدثة', en: 'Updated certificate' }, issuer: { ar: 'جهة اختبار', en: 'Test body' }, year: '2024' }]
}).ok, true);
assert.equal(post({
  action: 'append', requestId, kind: 'interviews', completionToken,
  items: [{ ...makeInterview(0), title: { ar: 'ظهور محدث', en: 'Updated media appearance' } }]
}).ok, true);
assert.equal(post({
  action: 'append', requestId, kind: 'releases', completionToken,
  items: [{ ...makeRelease(0), title: { ar: 'إصدار محدث', en: 'Updated release' } }]
}).ok, true);
assert.equal(post({ action: 'complete', requestId }).error, 'application-completion-link-invalid', 'finalizing a completion must require the same private token');
const finalizedCompletion = post({ action: 'complete', requestId, completionToken });
assert.equal(finalizedCompletion.ok, true);
assert.equal(requestRowBeforeCompletionMail[2], 'جديد', 'the completed update should return the same request to review');
assert.equal(requestRowBeforeCompletionMail[3], 'فنانة اختبار محدثة');
assert.equal(requestRowBeforeCompletionMail[17], internalReviewNote, 'the completion flow must preserve the private admin note');
assert.equal(requestRowBeforeCompletionMail[25], completionMessage);
const completedLinkContext = getJsonp({
  action: 'application-completion', requestId, requestToken: completionToken
}, 'completedApplicationLinkCallback');
assert.equal(completedLinkContext.status, 'complete');
assert.equal(completedLinkContext.data, undefined);
const repeatedCompletionNotice = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'بحاجة لاستكمال',
  note: internalReviewNote, completionMessage
}, 'repeatedCompletionNoticeCallback');
assert.equal(repeatedCompletionNotice.notificationSent, true);
assert.equal(repeatedCompletionNotice.notificationAlreadySent, true, 'retrying the same successful request should not duplicate the email');
assert.equal(sentEmails.length, completionEmailCount + 1);
failMailSend = true;
const failedCompletionNotice = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'بحاجة لاستكمال',
  note: internalReviewNote, completionMessage: 'يرجى استكمال ملف آخر.'
}, 'failedCompletionNoticeCallback');
assert.equal(failedCompletionNotice.ok, true, 'a mail failure must not undo the saved review status');
assert.equal(failedCompletionNotice.notificationSent, false);
assert.equal(failedCompletionNotice.notificationError, 'email-send-failed');
assert.equal(requestRowBeforeCompletionMail[2], 'بحاجة لاستكمال');
failMailSend = false;
const retriedCompletionNotice = getJsonp({
  action: 'update', key: 'test-admin-key', requestId, status: 'بحاجة لاستكمال',
  note: internalReviewNote, completionMessage: 'يرجى استكمال ملف آخر.'
}, 'retriedCompletionNoticeCallback');
assert.equal(retriedCompletionNotice.notificationSent, true, 'an unsuccessful mail send should remain retryable');
assert.equal(sentEmails.length, completionEmailCount + 2);
console.log('OK Apps Script accepts large portfolios, sends safe completion notices with admin-visible mail status, protects draft recovery links, restores staged drafts/files, enforces retention, and preserves approval, sign-in, and privacy behavior');
