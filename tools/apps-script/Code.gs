/**
 * بصمات فن — استقبال طلبات الفنانين في Google Sheets
 *
 * طريقة التشغيل (مرة واحدة، داخل الشيت):
 *   1. Extensions ← Apps Script
 *   2. الصق محتوى هذا الملف كاملًا ثم احفظ (Ctrl+S)
 *   3. Deploy ← New deployment ← Web app
 *        Execute as: Me
 *        Who has access: Anyone
 *   4. Authorize، ثم انسخ Web app URL والصقه في assets/js/sheets-config.js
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
  return json_({ ok: true, service: 'basamat-artist-registry' });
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

function listRequests_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  try {
    return reply_(params, {
      ok: true,
      requests: readSheet_(TABS.requests, HEADERS.requests),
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
    const found = sheet.getRange('A:A').createTextFinder(requestId).findNext();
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
        certificates: []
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

/* Approval publishes the portrait and work images (anyone with the link);
   certificates and contact details stay private. */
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
  const lock = LockService.getScriptLock();
  lock.tryLock(30000);
  try {
    const body = JSON.parse(e.postData.contents);
    const requestId = String(body.requestId || '').trim();
    if (!requestId) return json_({ ok: false, error: 'رقم الطلب مفقود.' });

    const requests = sheet_(TABS.requests, HEADERS.requests);
    if (requests.getRange('A:A').createTextFinder(requestId).findNext()) {
      return json_({ ok: true, applicationId: requestId, duplicate: true });
    }

    const profile = body.profile || {};
    const contact = body.contact || {};
    const works = Array.isArray(body.works) ? body.works : [];
    const certificates = Array.isArray(body.certificates) ? body.certificates : [];
    const socials = Array.isArray(profile.socials) ? profile.socials : [];
    const folder = folder_();
    const portraitUrl = saveFile_(body.profileImage, requestId + '-portrait', folder);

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
        saveFile_(work.image, requestId + '-work-' + (index + 1), folder)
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
        saveFile_(certificate.file, requestId + '-cert-' + (index + 1), folder)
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

function saveFile_(file, baseName, folder) {
  if (!file || !file.base64) return '';
  const base64 = String(file.base64).replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(base64);
  const blob = Utilities.newBlob(bytes, String(file.type || 'application/octet-stream'), baseName + extension_(file));
  return folder.createFile(blob).getUrl();
}

function extension_(file) {
  const match = String(file.name || '').match(/\.[A-Za-z0-9]{1,5}$/);
  return match ? match[0] : '';
}
