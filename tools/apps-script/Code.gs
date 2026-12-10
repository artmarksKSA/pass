/**
 * بصمات فن — استقبال طلبات الفنانين في Google Sheets
 *
 * طريقة التشغيل (مرة واحدة، داخل الشيت):
 *   1. Extensions ← Apps Script
 *   2. الصق محتوى هذا الملف كاملًا ثم احفظ (Ctrl+S)
 *   3. Deploy ← Manage deployments ← Edit deployment الحالي ← New version ← Deploy
 *      (لأول نشر: New deployment ← Web app؛ وإذا تغيّر الرابط حدّث sheets-config.js)
 *        Execute as: Me
 *        Who has access: Anyone
 *   4. Authorize، ووافق على صلاحية LanguageApp إذا طلبها Google؛ تأكد أن action=capabilities يعيد uploadProtocol: 2
 *   5. Project Settings ← Script Properties ← أضف ADMIN_KEY = مفتاح الإدارة
 *      (بدونه ترفض لوحة الإدارة قراءة الطلبات)
 *
 * الشيت يحتاج ثلاث تبويبات: الطلبات، الأعمال، الشهادات (تُنشأ تلقائيًا إن لم توجد).
 * المرفقات تُحفظ في مجلد Drive باسم "بصمات فن — مرفقات الطلبات".
 */

const TABS = {
  requests: 'الطلبات',
  works: 'الأعمال',
  certificates: 'الشهادات'
};

const HEADERS = {
  requests: [
    'رقم الطلب', 'التاريخ', 'الحالة', 'الاسم (عربي)', 'الاسم (إنجليزي)',
    'المدينة (عربي)', 'المدينة (إنجليزي)', 'التخصص (عربي)', 'التخصص (إنجليزي)',
    'النبذة (عربي)', 'النبذة (إنجليزي)', 'البريد', 'الجوال', 'روابط التواصل',
    'صورة الفنان', 'عدد الأعمال', 'عدد الشهادات', 'ملاحظات الإدارة', 'رقم البطاقة', 'عدد المعارض'
  ],
  works: [
    'رقم الطلب', 'ترتيب العمل', 'العنوان (عربي)', 'العنوان (إنجليزي)', 'السنة',
    'الوسيط (عربي)', 'الوسيط (إنجليزي)', 'الوصف (عربي)', 'الوصف (إنجليزي)', 'رابط الصورة'
  ],
  certificates: [
    'رقم الطلب', 'ترتيب الشهادة', 'العنوان (عربي)', 'العنوان (إنجليزي)',
    'الجهة (عربي)', 'الجهة (إنجليزي)', 'السنة', 'رابط الملف'
  ]
};

const FOLDER_NAME = 'بصمات فن — مرفقات الطلبات';
const UPLOAD_IN_PROGRESS_STATUS = 'جارٍ الرفع';
const MAX_ITEMS_PER_TYPE = 500;
const MAX_ITEMS_PER_BATCH = 4;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_FILE_BYTES / 3);
const MAX_TRANSLATION_TEXTS_PER_REQUEST = 20;
const MAX_TRANSLATION_TEXT_CHARS = 1200;
const MAX_TRANSLATION_REQUEST_CHARS = 2500;
const MAX_DAILY_TRANSLATIONS = 3000;
const TRANSLATION_CACHE_SECONDS = 21600;
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

/* مفتاح الإدارة: يُقرأ من Script Properties (المفتاح ADMIN_KEY).
   لا تضع مفتاحًا فعليًا في هذا الملف — المستودع عام. */
const ADMIN_KEY_PROPERTY = 'ADMIN_KEY';
const ADMIN_KEY_FALLBACK = '';

function adminKey_() {
  const stored = PropertiesService.getScriptProperties().getProperty(ADMIN_KEY_PROPERTY);
  return String(stored || ADMIN_KEY_FALLBACK || '').trim();
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action === 'list') return listRequests_(params);
  if (params.action === 'update') return updateRequest_(params);
  if (params.action === 'profiles') return publicProfiles_(params);
  if (params.action === 'capabilities') return reply_(params, { ok: true, uploadProtocol: 2, maxItemsPerType: MAX_ITEMS_PER_TYPE, maxItemsPerChunk: MAX_ITEMS_PER_BATCH });
  if (params.action === 'status') return uploadStatus_(params);
  if (params.action === 'translate') return translateTexts_(params);
  return json_({ ok: true, service: 'basamat-artist-registry' });
}

/* Read-only upload verification: this exposes counts and state only, never artist data. */
function uploadStatus_(params) {
  const requestId = String(params.requestId || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(requestId)) return reply_(params, { ok: false, error: 'رقم الطلب غير صالح.' });
  try {
    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: true, requestId, status: 'missing', savedWorks: 0, savedCertificates: 0 });
    const row = found.getRow();
    const currentStatus = requests.getRange(row, 3).getDisplayValue();
    const expectedWorks = Number(requests.getRange(row, 16).getValue()) || 0;
    const expectedCertificates = Number(requests.getRange(row, 17).getValue()) || 0;
    const savedWorks = countItemsForRequest_(TABS.works, HEADERS.works, requestId);
    const savedCertificates = countItemsForRequest_(TABS.certificates, HEADERS.certificates, requestId);
    return reply_(params, {
      ok: true,
      requestId,
      status: currentStatus === UPLOAD_IN_PROGRESS_STATUS ? 'uploading' : 'complete',
      applicationId: requestId,
      expectedWorks,
      expectedCertificates,
      savedWorks,
      savedCertificates
    });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function countItemsForRequest_(name, headers, requestId) {
  const sheet = sheet_(name, headers);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  return sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues()
    .reduce((count, [id]) => count + (String(id || '').trim() === requestId ? 1 : 0), 0);
}

/* الرد يُغلّف كـ JSONP عند طلب callback: المتصفح يقرأه من نطاق آخر
   دون الحاجة إلى ترويسات CORS (لا يضيفها Apps Script على GET). */
function reply_(params, value) {
  const payload = JSON.stringify(value);
  const callback = String(params.callback || '').replace(/[^A-Za-z0-9_.]/g, '');
  if (!callback) {
    return ContentService.createTextOutput(payload).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(callback + '(' + payload + ');')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function translateTexts_(params) {
  const source = String(params.source || 'ar');
  const target = String(params.target || 'en');
  if (!['ar', 'en'].includes(source) || !['ar', 'en'].includes(target) || source === target) {
    return reply_(params, { ok: false, error: 'translation-language-invalid' });
  }

  let texts;
  try {
    texts = JSON.parse(String(params.texts || '[]'));
  } catch (error) {
    return reply_(params, { ok: false, error: 'translation-payload-invalid' });
  }
  if (!Array.isArray(texts) || !texts.length || texts.length > MAX_TRANSLATION_TEXTS_PER_REQUEST) {
    return reply_(params, { ok: false, error: 'translation-batch-invalid' });
  }

  const normalized = texts.map((value) => String(value == null ? '' : value).trim());
  const totalCharacters = normalized.reduce((total, text) => total + text.length, 0);
  if (normalized.some((text) => text.length > MAX_TRANSLATION_TEXT_CHARS)
    || totalCharacters > MAX_TRANSLATION_REQUEST_CHARS) {
    return reply_(params, { ok: false, error: 'translation-text-too-long' });
  }

  try {
    const cache = CacheService.getScriptCache();
    const translations = new Array(normalized.length);
    const missing = [];
    normalized.forEach((text, index) => {
      if (!text) {
        translations[index] = '';
        return;
      }
      const key = translationCacheKey_(text, source, target);
      const cached = cache.get(key);
      if (cached !== null && cached !== undefined) translations[index] = cached;
      else missing.push({ index, text, key });
    });

    if (!reserveTranslationQuota_(missing.length)) {
      return reply_(params, { ok: false, error: 'translation-daily-limit' });
    }
    missing.forEach(({ index, text, key }) => {
      const translated = String(LanguageApp.translate(text, source, target) || text);
      translations[index] = translated;
      cache.put(key, translated, TRANSLATION_CACHE_SECONDS);
    });
    return reply_(params, { ok: true, source, target, translations });
  } catch (error) {
    return reply_(params, { ok: false, error: 'translation-unavailable' });
  }
}

function translationCacheKey_(text, source, target) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    source + '\\n' + target + '\\n' + text,
    Utilities.Charset.UTF_8
  );
  return 'translation-v1:' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

function reserveTranslationQuota_(count) {
  if (!count) return true;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return false;
  try {
    const properties = PropertiesService.getScriptProperties();
    const today = new Date().toISOString().slice(0, 10);
    const savedDay = properties.getProperty('TRANSLATION_DAY') || '';
    let used = Number(properties.getProperty('TRANSLATION_COUNT')) || 0;
    if (savedDay !== today) {
      used = 0;
      properties.setProperty('TRANSLATION_DAY', today);
      properties.setProperty('TRANSLATION_COUNT', '0');
    }
    if (used + count > MAX_DAILY_TRANSLATIONS) return false;
    properties.setProperty('TRANSLATION_COUNT', String(used + count));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function listRequests_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  try {
    return reply_(params, {
      ok: true,
      requests: readSheet_(TABS.requests, HEADERS.requests)
        .filter((row) => row['الحالة'] !== UPLOAD_IN_PROGRESS_STATUS),
      works: readSheet_(TABS.works, HEADERS.works),
      certificates: readSheet_(TABS.certificates, HEADERS.certificates),
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function updateRequest_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const requestId = String(params.requestId || '').trim();
  if (!requestId) return reply_(params, { ok: false, error: 'رقم الطلب مفقود.' });
  try {
    const sheet = sheet_(TABS.requests, HEADERS.requests);
    const found = sheet.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: false, error: 'الطلب غير موجود في الشيت.' });
    const row = found.getRow();
    const status = String(params.status || '').trim();
    if (status) sheet.getRange(row, 3).setValue(status);
    sheet.getRange(row, 18).setValue(String(params.note || ''));
    let cardNumber = String(params.cardNumber || '').trim();
    if (status === 'معتمد') {
      /* approving issues the card: number + public files + public profile */
      if (!cardNumber) cardNumber = nextCardNumber_(sheet);
      sheet.getRange(row, 19).setValue(cardNumber);
      publishRequestFiles_(requestId, sheet, row);
    } else if (cardNumber) {
      sheet.getRange(row, 19).setValue(cardNumber);
    }
    SpreadsheetApp.flush();
    return reply_(params, { ok: true, applicationId: requestId, row, cardNumber });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

/* ---------- public profiles (no key: approved artists only) ---------- */

function publicProfiles_(params) {
  try {
    const requests = readSheet_(TABS.requests, HEADERS.requests)
      .filter((row) => row['الحالة'] === 'معتمد');
    const works = readSheet_(TABS.works, HEADERS.works);
    const worksByRequest = works.reduce((map, row) => {
      const id = row['رقم الطلب'];
      if (!id) return map;
      (map[id] = map[id] || []).push(row);
      return map;
    }, {});
    const certificates = readSheet_(TABS.certificates, HEADERS.certificates);
    const certificatesByRequest = certificates.reduce((map, row) => {
      const id = row['رقم الطلب'];
      if (!id) return map;
      (map[id] = map[id] || []).push(row);
      return map;
    }, {});
    const artists = requests.map((row) => {
      const id = row['رقم الطلب'];
      return {
        id,
        cardNumber: row['رقم البطاقة'] || '',
        displayName: bilingual_(row['الاسم (عربي)'], row['الاسم (إنجليزي)']),
        city: bilingual_(row['المدينة (عربي)'], row['المدينة (إنجليزي)']),
        specialty: bilingual_(row['التخصص (عربي)'], row['التخصص (إنجليزي)']),
        bio: bilingual_(row['النبذة (عربي)'], row['النبذة (إنجليزي)']),
        imageUrl: driveThumb_(row['صورة الفنان'], 1200),
        socials: parseSocials_(row['روابط التواصل']),
        stats: {
          works: (worksByRequest[id] || []).length,
          achievements: (certificatesByRequest[id] || []).length,
          certificates: (certificatesByRequest[id] || []).length,
          exhibitions: safeCount_(row['عدد المعارض'])
        },
        works: (worksByRequest[id] || []).map((work) => ({
          title: bilingual_(work['العنوان (عربي)'], work['العنوان (إنجليزي)']),
          year: String(work['السنة'] || ''),
          medium: bilingual_(work['الوسيط (عربي)'], work['الوسيط (إنجليزي)']),
          description: bilingual_(work['الوصف (عربي)'], work['الوصف (إنجليزي)']),
          imageUrl: driveThumb_(work['رابط الصورة'], 1400)
        })),
        certificates: (certificatesByRequest[id] || []).map((certificate) => ({
          title: bilingual_(certificate['العنوان (عربي)'], certificate['العنوان (إنجليزي)']),
          issuer: bilingual_(certificate['الجهة (عربي)'], certificate['الجهة (إنجليزي)']),
          year: String(certificate['السنة'] || '')
        }))
      };
    });
    return reply_(params, { ok: true, artists });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function bilingual_(arabic, english) {
  return { ar: String(arabic || '').trim(), en: String(english || '').trim() };
}

function safeCount_(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : 0;
}

function parseSocials_(value) {
  return String(value || '').split(/\r?\n/).map((line) => {
    const separator = line.indexOf(':');
    if (separator < 0) return { platform: line.trim(), url: '' };
    return {
      platform: line.slice(0, separator).trim().toLowerCase(),
      url: line.slice(separator + 1).trim()
    };
  }).filter((item) => item.url);
}

function driveId_(url) {
  const match = String(url || '').match(/\/file\/d\/([A-Za-z0-9_-]+)/)
    || String(url || '').match(/[?&]id=([A-Za-z0-9_-]+)/);
  return match ? match[1] : '';
}

function driveThumb_(url, size) {
  const id = driveId_(url);
  return id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w' + size : '';
}

/* Approval publishes the portrait and work images (anyone with the link).
   Public profiles include certificate details, but uploaded certificate files
   and contact details remain private. */
function publishRequestFiles_(requestId, sheet, row) {
  const values = sheet.getRange(row, 1, 1, HEADERS.requests.length).getDisplayValues()[0];
  shareDriveFile_(values[14]);
  readSheet_(TABS.works, HEADERS.works)
    .filter((work) => work['رقم الطلب'] === requestId)
    .forEach((work) => shareDriveFile_(work['رابط الصورة']));
}

function shareDriveFile_(url) {
  const id = driveId_(url);
  if (!id) return;
  try {
    DriveApp.getFileById(id).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (error) {
    /* the file may have been removed; the link simply stays private */
  }
}

function nextCardNumber_(sheet) {
  const lastRow = sheet.getLastRow();
  let highest = 0;
  if (lastRow > 1) {
    sheet.getRange(2, 19, lastRow - 1, 1).getDisplayValues().forEach(([value]) => {
      const digits = String(value || '').match(/(\d+)\s*$/);
      if (digits) highest = Math.max(highest, parseInt(digits[1], 10));
    });
  }
  return 'BM-2026-' + String(highest + 1).padStart(4, '0');
}

function readSheet_(name, headers) {
  const sheet = sheet_(name, headers);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getDisplayValues();
  return rows
    .filter((row) => row.some((cell) => String(cell).trim() !== ''))
    .map((row) => headers.reduce((record, header, index) => {
      record[header] = String(row[index] || '').trim();
      return record;
    }, {}));
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (error) {
    return json_({ ok: false, error: 'تعذر قراءة بيانات الطلب.' });
  }
  if (body.action === 'start') return startApplication_(body);
  if (body.action === 'append') return appendApplicationItems_(body);
  if (body.action === 'complete') return completeApplication_(body);
  return submitLegacyApplication_(body);
}

/* Backward-compatible receiver for older clients that still send one payload. */
function submitLegacyApplication_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    if (!requestId) return json_({ ok: false, error: 'رقم الطلب مفقود.' });

    const requests = sheet_(TABS.requests, HEADERS.requests);
    if (requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext()) {
      return json_({ ok: true, applicationId: requestId, duplicate: true });
    }

    const profile = body.profile || {};
    const contact = body.contact || {};
    const works = Array.isArray(body.works) ? body.works : [];
    const certificates = Array.isArray(body.certificates) ? body.certificates : [];
    if (works.length < 1 || works.length > MAX_ITEMS_PER_BATCH || certificates.length > MAX_ITEMS_PER_BATCH) {
      return json_({ ok: false, error: 'المسار القديم يدعم حتى 4 أعمال و4 شهادات؛ استخدم بروتوكول الرفع الجديد للقوائم الأكبر.' });
    }
    const socials = Array.isArray(profile.socials) ? profile.socials : [];
    const folder = folder_();
    const portraitUrl = saveFile_(body.profileImage, requestId + '-portrait', folder, true);

    requests.appendRow([
      requestId,
      new Date(),
      'جديد',
      text_(profile.displayName, 'ar'),
      text_(profile.displayName, 'en'),
      text_(profile.city, 'ar'),
      text_(profile.city, 'en'),
      text_(profile.specialty, 'ar'),
      text_(profile.specialty, 'en'),
      text_(profile.bio, 'ar'),
      text_(profile.bio, 'en'),
      String(contact.email || ''),
      String(contact.phone || ''),
      socials.map((item) => `${item.platform}: ${item.url}`).join('\n'),
      portraitUrl,
      works.length,
      certificates.length,
      '',
      '',
      safeCount_(profile.exhibitionCount)
    ]);

    const worksSheet = sheet_(TABS.works, HEADERS.works);
    works.forEach((work, index) => {
      worksSheet.appendRow([
        requestId,
        index + 1,
        text_(work.title, 'ar'),
        text_(work.title, 'en'),
        String(work.year || ''),
        text_(work.medium, 'ar'),
        text_(work.medium, 'en'),
        text_(work.description, 'ar'),
        text_(work.description, 'en'),
        saveFile_(work.image, requestId + '-work-' + (index + 1), folder, true)
      ]);
    });

    const certificatesSheet = sheet_(TABS.certificates, HEADERS.certificates);
    certificates.forEach((certificate, index) => {
      certificatesSheet.appendRow([
        requestId,
        index + 1,
        text_(certificate.title, 'ar'),
        text_(certificate.title, 'en'),
        text_(certificate.issuer, 'ar'),
        text_(certificate.issuer, 'en'),
        String(certificate.year || ''),
        saveFile_(certificate.file, requestId + '-cert-' + (index + 1), folder, false)
      ]);
    });

    SpreadsheetApp.flush();
    return json_({ ok: true, applicationId: requestId });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function startApplication_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    const worksCount = Number(body.worksCount);
    const certificatesCount = Number(body.certificatesCount);
    if (!requestId) return json_({ ok: false, error: 'رقم الطلب مفقود.' });
    if (!Number.isSafeInteger(worksCount) || worksCount < 1 || worksCount > MAX_ITEMS_PER_TYPE) {
      return json_({ ok: false, error: 'عدد الأعمال يجب أن يكون بين 1 و500.' });
    }
    if (!Number.isSafeInteger(certificatesCount) || certificatesCount < 0 || certificatesCount > MAX_ITEMS_PER_TYPE) {
      return json_({ ok: false, error: 'عدد الشهادات يجب أن يكون بين 0 و500.' });
    }

    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (found) {
      const existingStatus = requests.getRange(found.getRow(), 3).getDisplayValue();
      return json_({
        ok: existingStatus === UPLOAD_IN_PROGRESS_STATUS,
        applicationId: requestId,
        duplicate: true,
        error: existingStatus === UPLOAD_IN_PROGRESS_STATUS ? '' : 'رقم الطلب مستخدم.'
      });
    }

    const profile = body.profile || {};
    const contact = body.contact || {};
    const socials = Array.isArray(profile.socials) ? profile.socials : [];
    const folder = folder_();
    const portraitUrl = saveFile_(body.profileImage, requestId + '-portrait', folder, true);
    const submittedAt = new Date(body.submittedAt || Date.now());
    requests.appendRow([
      requestId,
      Number.isNaN(submittedAt.getTime()) ? new Date() : submittedAt,
      UPLOAD_IN_PROGRESS_STATUS,
      text_(profile.displayName, 'ar'),
      text_(profile.displayName, 'en'),
      text_(profile.city, 'ar'),
      text_(profile.city, 'en'),
      text_(profile.specialty, 'ar'),
      text_(profile.specialty, 'en'),
      text_(profile.bio, 'ar'),
      text_(profile.bio, 'en'),
      String(contact.email || ''),
      String(contact.phone || ''),
      socials.map((item) => `${item.platform}: ${item.url}`).join('\n'),
      portraitUrl,
      worksCount,
      certificatesCount,
      '',
      '',
      safeCount_(profile.exhibitionCount)
    ]);
    SpreadsheetApp.flush();
    return json_({ ok: true, applicationId: requestId, uploadProtocol: 2 });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function appendApplicationItems_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    const kind = String(body.kind || '');
    const items = Array.isArray(body.items) ? body.items : [];
    if (!requestId) return json_({ ok: false, error: 'رقم الطلب مفقود.' });
    if (!['works', 'certificates'].includes(kind)) return json_({ ok: false, error: 'نوع الملفات غير صالح.' });
    if (!items.length || items.length > MAX_ITEMS_PER_BATCH) return json_({ ok: false, error: 'حجم دفعة الرفع غير صالح.' });

    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return json_({ ok: false, error: 'الطلب غير موجود.' });
    const requestRow = found.getRow();
    if (requests.getRange(requestRow, 3).getDisplayValue() !== UPLOAD_IN_PROGRESS_STATUS) {
      return json_({ ok: false, error: 'الطلب ليس في حالة رفع الملفات.' });
    }
    const expectedCount = Number(requests.getRange(requestRow, kind === 'works' ? 16 : 17).getValue()) || 0;
    const itemSheet = sheet_(TABS[kind], HEADERS[kind]);
    const orderHeader = kind === 'works' ? 'ترتيب العمل' : 'ترتيب الشهادة';
    const existingOrders = new Set(readSheet_(TABS[kind], HEADERS[kind])
      .filter((row) => row['رقم الطلب'] === requestId)
      .map((row) => Number(row[orderHeader])));
    const incomingOrders = new Set();
    for (const item of items) {
      if (!item || typeof item !== 'object') return json_({ ok: false, error: 'عنصر ملف غير صالح.' });
      const index = Number(item.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expectedCount) return json_({ ok: false, error: 'ترتيب أحد الملفات غير صالح.' });
      if (incomingOrders.has(index)) return json_({ ok: false, error: 'ترتيب ملف مكرر في دفعة الرفع.' });
      incomingOrders.add(index);
      if (!existingOrders.has(index + 1)) {
        const file = kind === 'works' ? item.image : item.file;
        if (!file || !file.base64) return json_({ ok: false, error: 'تعذر قراءة أحد الملفات في دفعة الرفع.' });
      }
    }

    const folder = folder_();
    items.forEach((item) => {
      const index = Number(item.index);
      if (existingOrders.has(index + 1)) return;
      if (kind === 'works') {
        const imageUrl = saveFile_(item.image, requestId + '-work-' + (index + 1), folder, true);
        itemSheet.appendRow([
          requestId, index + 1,
          text_(item.title, 'ar'), text_(item.title, 'en'), String(item.year || ''),
          text_(item.medium, 'ar'), text_(item.medium, 'en'),
          text_(item.description, 'ar'), text_(item.description, 'en'), imageUrl
        ]);
      } else {
        const fileUrl = saveFile_(item.file, requestId + '-cert-' + (index + 1), folder, false);
        itemSheet.appendRow([
          requestId, index + 1,
          text_(item.title, 'ar'), text_(item.title, 'en'),
          text_(item.issuer, 'ar'), text_(item.issuer, 'en'),
          String(item.year || ''), fileUrl
        ]);
      }
      existingOrders.add(index + 1);
    });
    SpreadsheetApp.flush();
    return json_({ ok: true, applicationId: requestId, kind, saved: items.length });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function completeApplication_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    if (!requestId) return json_({ ok: false, error: 'رقم الطلب مفقود.' });
    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return json_({ ok: false, error: 'الطلب غير موجود.' });
    const requestRow = found.getRow();
    const status = requests.getRange(requestRow, 3).getDisplayValue();
    if (status === 'جديد') return json_({ ok: true, applicationId: requestId, duplicate: true });
    if (status !== UPLOAD_IN_PROGRESS_STATUS) return json_({ ok: false, error: 'الطلب ليس في حالة رفع الملفات.' });

    const expectedWorks = Number(requests.getRange(requestRow, 16).getValue()) || 0;
    const expectedCertificates = Number(requests.getRange(requestRow, 17).getValue()) || 0;
    const actualWorks = readSheet_(TABS.works, HEADERS.works).filter((row) => row['رقم الطلب'] === requestId).length;
    const actualCertificates = readSheet_(TABS.certificates, HEADERS.certificates).filter((row) => row['رقم الطلب'] === requestId).length;
    if (actualWorks !== expectedWorks || actualCertificates !== expectedCertificates) {
      return json_({ ok: false, error: `لم يكتمل رفع الملفات (${actualWorks}/${expectedWorks} عمل، ${actualCertificates}/${expectedCertificates} شهادة).` });
    }
    requests.getRange(requestRow, 3).setValue('جديد');
    SpreadsheetApp.flush();
    return json_({ ok: true, applicationId: requestId });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function text_(value, lang) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return String(value[lang] || value.ar || value.en || '');
}

function sheet_(name, headers) {
  const spreadsheet = spreadsheet_();
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#F2EDE2');
    sheet.setFrozenRows(1);
    return sheet;
  }
  /* أعمدة أُضيفت لاحقًا (مثل رقم البطاقة): يُكتب العنوان الناقص فقط. */
  const existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getDisplayValues()[0];
  headers.forEach((header, index) => {
    if (!String(existing[index] || '').trim()) sheet.getRange(1, index + 1).setValue(header).setFontWeight('bold').setBackground('#F2EDE2');
  });
  return sheet;
}

/* Works whether the script is bound to the sheet (Extensions ← Apps Script)
   or created as a standalone project: fall back to the known sheet ID. */
function spreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  return SpreadsheetApp.openById('1JMGttZolRdVWM9mGG0L6Mqm-MLCPJgTChJOqmXhROGI');
}

function folder_() {
  const existing = DriveApp.getFoldersByName(FOLDER_NAME);
  return existing.hasNext() ? existing.next() : DriveApp.createFolder(FOLDER_NAME);
}

function saveFile_(file, baseName, folder, imagesOnly) {
  if (!file) return '';
  if (typeof file !== 'object' || Array.isArray(file)) throw new Error('بيانات الملف غير صالحة.');
  const type = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_UPLOAD_TYPES.has(type) || (imagesOnly && !type.startsWith('image/'))) {
    throw new Error(imagesOnly ? 'يجب أن يكون الملف صورة مدعومة.' : 'صيغة الملف غير مدعومة.');
  }
  const base64 = String(file.base64 || '').replace(/^data:[^;]+;base64,/, '');
  if (!base64 || base64.length > MAX_BASE64_LENGTH || base64.length % 4 !== 0
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new Error('حجم الملف أو ترميزه غير صالح.');
  }
  let bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (error) {
    throw new Error('تعذر فك ترميز الملف.');
  }
  if (!bytes.length || bytes.length > MAX_FILE_BYTES) throw new Error('يجب ألا يتجاوز الملف 5 MB.');
  const fallbackExtensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
  const blob = Utilities.newBlob(bytes, type, baseName + (extension_(file) || fallbackExtensions[type]));
  return folder.createFile(blob).getUrl();
}

function extension_(file) {
  const match = String(file.name || '').match(/\.[A-Za-z0-9]{1,5}$/);
  return match ? match[0] : '';
}
