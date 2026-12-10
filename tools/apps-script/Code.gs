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
    'صورة الفنان', 'عدد الأعمال', 'عدد الشهادات', 'ملاحظات الإدارة'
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

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON)
    .setHeaders({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
}

/* Browsers ask before a cross-origin POST; answer so the simple request passes. */
function doOptions() {
  return ContentService.createTextOutput('')
    .setMimeType(ContentService.MimeType.JSON)
    .setHeaders({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
}

function doGet() {
  return json_({ ok: true, service: 'basamat-artist-registry' });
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
      ''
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
  }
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
