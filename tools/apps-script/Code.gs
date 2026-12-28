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
 *   4. Authorize صلاحيات Sheets وDrive والبريد (MailApp) والترجمة (LanguageApp) عند الحاجة؛ تحقق من uploadProtocol: 3 وinterviewProtocol: 1 وreleaseProtocol: 1 وpublicSocialsProtocol: 1 وapprovalProtocol: 1.
 *   5. Project Settings ← Script Properties ← أضف ADMIN_KEY = مفتاح الإدارة
 *      (بدونه ترفض لوحة الإدارة قراءة الطلبات). ARTIST_ACCESS_URL وAPPLICATION_DRAFT_URL اختياريان.
 *   6. المسودات معطّلة افتراضيًا. بعد نشر النسخة المعتمدة والتأكد من صلاحيات Sheets وDrive وMailApp، اضبط APPLICATION_DRAFTS_ENABLED=1 لتفعيلها؛ دون ذلك تبقى قراءاتها وكتابتها مرفوضة.
 *      عند تفعيلها، action=capabilities يعيد applicationDrafts: 1.
 *
 * تُنشأ تلقائيًا عند الحاجة تبويبات الطلبات والأعمال والشهادات والمقابلات والإصدارات وتعديلات الفنانين، وأعمال وشهادات ومقابلات وإصدارات التعديل، ومسودات الطلبات.
 * المرفقات المنشورة تُحفظ في مجلد Drive باسم "بصمات فن — مرفقات الطلبات"؛ وعند تفعيل المسودات تُحفظ ملفاتها في مجلد خاص منفصل.
 * عمود "رابط الاستعادة (سري)" في تبويب المسودات يحتوي رمز دخول كاملًا؛ احصر مشاركة الشيت على الإدارة، ويُحذف الرابط عند حذف المسودة أو انتهاء صلاحيتها.
 */

const TABS = {
  requests: 'الطلبات',
  works: 'الأعمال',
  certificates: 'الشهادات',
  interviews: 'المقابلات',
  releases: 'الإصدارات',
  edits: 'تعديلات الفنانين',
  editWorks: 'أعمال التعديل',
  editCertificates: 'شهادات التعديل',
  editInterviews: 'مقابلات التعديل',
  editReleases: 'إصدارات التعديل',
  drafts: 'مسودات الطلبات'
};

const HEADERS = {
  requests: [
    'رقم الطلب', 'التاريخ', 'الحالة', 'الاسم (عربي)', 'الاسم (إنجليزي)',
    'المدينة (عربي)', 'المدينة (إنجليزي)', 'التخصص (عربي)', 'التخصص (إنجليزي)',
    'النبذة (عربي)', 'النبذة (إنجليزي)', 'البريد', 'الجوال', 'روابط التواصل',
    'صورة الفنان', 'عدد الأعمال', 'عدد الشهادات', 'ملاحظات الإدارة', 'رقم البطاقة', 'عدد المعارض',
    'تاريخ الاعتماد', 'تاريخ انتهاء الصلاحية', 'عدد المقابلات', 'عدد الإصدارات', 'حالة الحساب', 'رسالة استكمال للفنان'
  ],
  works: [
    'رقم الطلب', 'ترتيب العمل', 'العنوان (عربي)', 'العنوان (إنجليزي)', 'السنة',
    'الوسيط (عربي)', 'الوسيط (إنجليزي)', 'الوصف (عربي)', 'الوصف (إنجليزي)', 'رابط الصورة', 'مصدر التعديل'
  ],
  certificates: [
    'رقم الطلب', 'ترتيب الشهادة', 'العنوان (عربي)', 'العنوان (إنجليزي)',
    'الجهة (عربي)', 'الجهة (إنجليزي)', 'السنة', 'رابط الملف', 'مصدر التعديل'
  ],
  interviews: [
    'رقم الطلب', 'ترتيب المقابلة', 'معرف المقابلة', 'العنوان (عربي)', 'العنوان (إنجليزي)',
    'الرابط', 'النشر للعامة', 'مصدر التعديل'
  ],
  releases: [
    'رقم الطلب', 'ترتيب الإصدار', 'معرف الإصدار', 'النوع (عربي)', 'النوع (إنجليزي)',
    'العنوان (عربي)', 'العنوان (إنجليزي)', 'الوصف (عربي)', 'الوصف (إنجليزي)',
    'الرابط', 'النشر للعامة', 'مصدر التعديل'
  ],
  edits: [
    'رقم التعديل', 'رقم الطلب', 'تاريخ الإرسال', 'الحالة', 'بيانات الملف المقترحة',
    'عدد الأعمال الحالية', 'عدد الشهادات الحالية', 'عدد الأعمال الجديدة', 'عدد الشهادات الجديدة', 'ملاحظات الإدارة', 'عدد المعارض قبل التعديل',
    'عدد المقابلات الحالية', 'عدد المقابلات الجديدة', 'اختيار نشر المقابلات',
    'عدد الإصدارات الحالية', 'عدد الإصدارات الجديدة'
  ],
  editWorks: [
    'رقم التعديل', 'رقم الطلب', 'ترتيب العمل', 'العنوان (عربي)', 'العنوان (إنجليزي)', 'السنة',
    'الوسيط (عربي)', 'الوسيط (إنجليزي)', 'الوصف (عربي)', 'الوصف (إنجليزي)', 'رابط الصورة'
  ],
  editCertificates: [
    'رقم التعديل', 'رقم الطلب', 'ترتيب الشهادة', 'العنوان (عربي)', 'العنوان (إنجليزي)',
    'الجهة (عربي)', 'الجهة (إنجليزي)', 'السنة', 'رابط الملف'
  ],
  editInterviews: [
    'رقم التعديل', 'رقم الطلب', 'ترتيب المقابلة', 'العنوان (عربي)', 'العنوان (إنجليزي)', 'الرابط'
  ],
  editReleases: [
    'رقم التعديل', 'رقم الطلب', 'ترتيب الإصدار', 'النوع (عربي)', 'النوع (إنجليزي)',
    'العنوان (عربي)', 'العنوان (إنجليزي)', 'الوصف (عربي)', 'الوصف (إنجليزي)', 'الرابط'
  ],
  drafts: [
    'معرف المسودة', 'البريد الإلكتروني', 'بصمة رمز الاستعادة', 'تاريخ الإنشاء', 'آخر تحديث',
    'تاريخ الانتهاء', 'الحالة', 'مجلد المسودة', 'ملف البيانات', 'مجلد مرحلي',
    'ملف البيانات المرحلي', 'عدد الملفات', 'آخر بريد مرسل', 'تاريخ آخر بريد', 'رابط الاستعادة (سري)'
  ]
};

const FOLDER_NAME = 'بصمات فن — مرفقات الطلبات';
const UPLOAD_IN_PROGRESS_STATUS = 'جارٍ الرفع';
const REQUEST_COMPLETION_IN_PROGRESS_STATUS = 'جارٍ استكمال';
const REQUEST_APPROVAL_IN_PROGRESS_STATUS = 'جارٍ الاعتماد';
const REQUEST_APPROVAL_PROPERTY_PREFIX = 'REQUEST_APPROVAL_';
const REQUEST_APPROVAL_CACHE_PREFIX = 'request-approval-files:';
const REQUEST_APPROVAL_PROTOCOL = 1;
const REQUEST_APPROVAL_FILES_PER_STEP = 8;
const REQUEST_APPROVAL_CACHE_SECONDS = 21600;
const MAX_OPTIONAL_ITEMS_PER_TYPE = 500;
const MAX_ITEMS_PER_BATCH = 4;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_FILE_BYTES / 3);
const MAX_TRANSLATION_TEXTS_PER_REQUEST = 20;
const MAX_TRANSLATION_TEXT_CHARS = 1200;
const MAX_TRANSLATION_REQUEST_CHARS = 2500;
const MAX_DAILY_TRANSLATIONS = 3000;
const TRANSLATION_CACHE_SECONDS = 21600;
const APPLICATION_DRAFT_FOLDER_NAME = 'بصمات فن — مسودات الطلبات';
const APPLICATION_DRAFTS_ENABLED_PROPERTY = 'APPLICATION_DRAFTS_ENABLED';
const APPLICATION_DRAFT_URL_PROPERTY = 'APPLICATION_DRAFT_URL';
const APPLICATION_COMPLETION_EMAIL_PROPERTY_PREFIX = 'APPLICATION_COMPLETION_EMAIL_';
const DEFAULT_APPLICATION_DRAFT_URL = 'https://artmarksksa.github.io/pass/apply/';
const APPLICATION_DRAFT_TTL_DAYS = 30;
const APPLICATION_DRAFT_TERMINAL_STATUSES = new Set(['منتهي', 'محذوف']);
const APPLICATION_DRAFT_EMAIL_RATE_WINDOW_SECONDS = 21600;
const APPLICATION_DRAFT_EMAIL_MAX_PER_ADDRESS = 5;
const APPLICATION_DRAFT_EMAIL_MAX_PER_DAY = 60;
const APPLICATION_DRAFT_METADATA_MAX_CHARS = 5000000;
const APPLICATION_DRAFT_FILES_PER_DOWNLOAD = 2;
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/* مفتاح الإدارة: يُقرأ من Script Properties (المفتاح ADMIN_KEY).
   لا تضع مفتاحًا فعليًا في هذا الملف — المستودع عام. */
const ADMIN_KEY_PROPERTY = 'ADMIN_KEY';
const ADMIN_KEY_FALLBACK = '';
const ARTIST_EDIT_TOKEN_PROPERTY_PREFIX = 'ARTIST_EDIT_TOKEN_HASH_';
const ARTIST_ACCESS_VERSION_PROPERTY_PREFIX = 'ARTIST_ACCESS_VERSION_';
const ARTIST_ACCESS_URL_PROPERTY = 'ARTIST_ACCESS_URL';
const DEFAULT_ARTIST_ACCESS_URL = 'https://artmarksksa.github.io/pass/artist-access/';
const ARTIST_LOGIN_LINK_TTL_SECONDS = 600;
const ARTIST_LOGIN_SESSION_TTL_SECONDS = 3600;
const ARTIST_LOGIN_COOLDOWN_SECONDS = 60;
const ARTIST_LOGIN_RATE_WINDOW_SECONDS = 21600;
const ARTIST_LOGIN_MAX_EMAIL_REQUESTS = 5;
const ARTIST_LOGIN_MAX_GLOBAL_REQUESTS = 60;

function adminKey_() {
  const stored = PropertiesService.getScriptProperties().getProperty(ADMIN_KEY_PROPERTY);
  return String(stored || ADMIN_KEY_FALLBACK || '').trim();
}

function applicationDraftsEnabled_() {
  return PropertiesService.getScriptProperties().getProperty(APPLICATION_DRAFTS_ENABLED_PROPERTY) === '1';
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

// Experimental only: not advertised to the website while end-to-end recovery
// and real deployment permissions remain unverified.
function artistCorrectionExperimentEnabled_() {
  return PropertiesService.getScriptProperties().getProperty('ARTIST_EXISTING_EDIT_EXPERIMENTAL') === '1';
}
function artistCorrectionConsistentRead_(params, handler) {
  if (!artistCorrectionExperimentEnabled_()) return handler(params);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply_(params, { ok: false, error: 'artist-edit-service-busy' });
  try { return handler(params); } finally { lock.releaseLock(); }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action === 'list') return artistCorrectionConsistentRead_(params, listRequests_);
  if (params.action === 'admin-drafts') return listApplicationDraftsForAdmin_(params);
  if (params.action === 'update') return updateRequest_(params);
  if (params.action === 'approval-start') return startRequestApproval_(params);
  if (params.action === 'approval-step') return stepRequestApproval_(params);
  if (params.action === 'publish-interviews') return updateInterviewPublication_(params);
  if (params.action === 'profiles') return artistCorrectionConsistentRead_(params, publicProfiles_);
  if (params.action === 'artist-edit-link') return createArtistEditLink_(params);
  if (params.action === 'artist-account-status') return setArtistAccountActive_(params);
  if (params.action === 'artist-login-redeem') return redeemArtistLogin_(params);
  if (params.action === 'artist-editor') return artistCorrectionConsistentRead_(params, artistEditor_);
  if (params.action === 'artist-edit-status') return artistEditStatus_(params);
  if (params.action === 'review-artist-edit') return reviewArtistEdit_(params);
  if (params.action === 'application-completion') return applicationCompletion_(params);
  if (['application-draft-status', 'application-draft-load', 'application-draft-files'].includes(params.action)
    && !applicationDraftsEnabled_()) {
    return reply_(params, { ok: false, error: 'application-draft-service-unavailable' });
  }
  if (params.action === 'application-draft-status') return applicationDraftStatus_(params);
  if (params.action === 'application-draft-load') return loadApplicationDraft_(params);
  if (params.action === 'application-draft-files') return loadApplicationDraftFiles_(params);
  if (params.action === 'capabilities') return reply_(params, {
    ok: true,
    uploadProtocol: 3,
    maxItemsPerChunk: MAX_ITEMS_PER_BATCH,
    interviewProtocol: 1,
    releaseProtocol: 1,
    publicSocialsProtocol: 1,
    artistLogin: 1,
    artistEditSessions: 1,
    artistEditCancelProtocol: 1,
    artistExistingEditProtocol: artistCorrectionExperimentEnabled_() ? 1 : 0,
    artistSocialEditProtocol: artistCorrectionExperimentEnabled_() ? 1 : 0,
    applicationCompletion: 1,
    approvalProtocol: REQUEST_APPROVAL_PROTOCOL,
    applicationDrafts: applicationDraftsEnabled_() ? 1 : 0
  });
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
    if (!found) return reply_(params, {
      ok: true, requestId, status: 'missing', expectedInterviews: 0, expectedReleases: 0,
      savedWorks: 0, savedCertificates: 0, savedInterviews: 0, savedReleases: 0
    });
    const row = found.getRow();
    const currentStatus = requests.getRange(row, 3).getDisplayValue();
    const expectedWorks = Number(requests.getRange(row, 16).getValue()) || 0;
    const expectedCertificates = Number(requests.getRange(row, 17).getValue()) || 0;
    const expectedInterviews = Number(requests.getRange(row, 23).getValue()) || 0;
    const expectedReleases = Number(requests.getRange(row, 24).getValue()) || 0;
    const savedWorks = countItemsForRequest_(TABS.works, HEADERS.works, requestId);
    const savedCertificates = countItemsForRequest_(TABS.certificates, HEADERS.certificates, requestId);
    const savedInterviews = countItemsForRequest_(TABS.interviews, HEADERS.interviews, requestId);
    const savedReleases = countItemsForRequest_(TABS.releases, HEADERS.releases, requestId);
    return reply_(params, {
      ok: true,
      requestId,
      status: [UPLOAD_IN_PROGRESS_STATUS, REQUEST_COMPLETION_IN_PROGRESS_STATUS].includes(currentStatus) ? 'uploading' : 'complete',
      applicationId: requestId,
      expectedWorks,
      expectedCertificates,
      expectedInterviews,
      expectedReleases,
      savedWorks,
      savedCertificates,
      savedInterviews,
      savedReleases
    });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function applicationCompletionSecret_() {
  const properties = PropertiesService.getScriptProperties();
  let secret = properties.getProperty('APPLICATION_COMPLETION_SECRET') || '';
  if (!secret) {
    secret = newArtistAccessToken_();
    properties.setProperty('APPLICATION_COMPLETION_SECRET', secret);
  }
  return secret;
}

function applicationCompletionToken_(requestId, message) {
  return editTokenHash_(applicationCompletionSecret_() + '\n' + String(requestId || '').trim()
    + '\n' + String(message || '').trim());
}

function validApplicationCompletionToken_(requestId, token, message) {
  const supplied = String(token || '').trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(supplied)) return false;
  return supplied === applicationCompletionToken_(requestId, message);
}

function applicationCompletion_(params) {
  const requestId = String(params.requestId || '').trim();
  const token = String(params.requestToken || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(requestId) || !token) {
    return reply_(params, { ok: false, error: 'application-completion-link-invalid' });
  }
  try {
    const sheet = sheet_(TABS.requests, HEADERS.requests);
    const found = sheet.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: false, error: 'application-completion-link-invalid' });
    const row = found.getRow();
    const status = sheet.getRange(row, 3).getDisplayValue();
    const messageColumn = HEADERS.requests.indexOf('رسالة استكمال للفنان') + 1;
    const message = messageColumn > 0 ? sheet.getRange(row, messageColumn).getDisplayValue() : '';
    if (!validApplicationCompletionToken_(requestId, token, message)) {
      return reply_(params, { ok: false, error: 'application-completion-link-invalid' });
    }
    if (status === 'جديد') return reply_(params, { ok: true, requestId, status: 'complete' });
    if (!['بحاجة لاستكمال', REQUEST_COMPLETION_IN_PROGRESS_STATUS].includes(status)) {
      return reply_(params, { ok: false, error: 'application-completion-not-available' });
    }
    const request = readSheet_(TABS.requests, HEADERS.requests).find((item) => item['رقم الطلب'] === requestId);
    if (!request) return reply_(params, { ok: false, error: 'application-completion-link-invalid' });
    const works = readSheet_(TABS.works, HEADERS.works)
      .filter((item) => item['رقم الطلب'] === requestId)
      .sort((a, b) => (Number(a['ترتيب العمل']) || 0) - (Number(b['ترتيب العمل']) || 0));
    const certificates = readSheet_(TABS.certificates, HEADERS.certificates)
      .filter((item) => item['رقم الطلب'] === requestId)
      .sort((a, b) => (Number(a['ترتيب الشهادة']) || 0) - (Number(b['ترتيب الشهادة']) || 0));
    const interviews = readSheet_(TABS.interviews, HEADERS.interviews)
      .filter((item) => item['رقم الطلب'] === requestId)
      .sort((a, b) => (Number(a['ترتيب المقابلة']) || 0) - (Number(b['ترتيب المقابلة']) || 0));
    const releases = readSheet_(TABS.releases, HEADERS.releases)
      .filter((item) => item['رقم الطلب'] === requestId)
      .sort((a, b) => (Number(a['ترتيب الإصدار']) || 0) - (Number(b['ترتيب الإصدار']) || 0));
    return reply_(params, {
      ok: true,
      requestId,
      status: status === REQUEST_COMPLETION_IN_PROGRESS_STATUS ? 'uploading' : 'needs_info',
      completionMessage: String(message || ''),
      data: {
        profile: {
          displayName: bilingual_(request['الاسم (عربي)'], request['الاسم (إنجليزي)']),
          city: bilingual_(request['المدينة (عربي)'], request['المدينة (إنجليزي)']),
          specialty: bilingual_(request['التخصص (عربي)'], request['التخصص (إنجليزي)']),
          bio: bilingual_(request['النبذة (عربي)'], request['النبذة (إنجليزي)']),
          exhibitionCount: safeCount_(request['عدد المعارض']),
          socials: parseSocials_(request['روابط التواصل']),
          imageAvailable: Boolean(request['صورة الفنان'])
        },
        contact: { email: request['البريد'] || '', phone: request['الجوال'] || '' },
        works: works.map((item) => ({
          title: bilingual_(item['العنوان (عربي)'], item['العنوان (إنجليزي)']),
          year: String(item['السنة'] || ''),
          medium: bilingual_(item['الوسيط (عربي)'], item['الوسيط (إنجليزي)']),
          description: bilingual_(item['الوصف (عربي)'], item['الوصف (إنجليزي)']),
          fileAvailable: Boolean(item['رابط الصورة'])
        })),
        certificates: certificates.map((item) => ({
          title: bilingual_(item['العنوان (عربي)'], item['العنوان (إنجليزي)']),
          issuer: bilingual_(item['الجهة (عربي)'], item['الجهة (إنجليزي)']),
          year: String(item['السنة'] || ''),
          fileAvailable: Boolean(item['رابط الملف'])
        })),
        interviews: interviews.map((item) => ({
          title: bilingual_(item['العنوان (عربي)'], item['العنوان (إنجليزي)']),
          url: String(item['الرابط'] || '')
        })),
        releases: releases.map((item) => ({
          type: bilingual_(item['النوع (عربي)'], item['النوع (إنجليزي)']),
          title: bilingual_(item['العنوان (عربي)'], item['العنوان (إنجليزي)']),
          description: bilingual_(item['الوصف (عربي)'], item['الوصف (إنجليزي)']),
          url: String(item['الرابط'] || '')
        }))
      }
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
    const requests = readSheet_(TABS.requests, HEADERS.requests)
      .filter((row) => ![UPLOAD_IN_PROGRESS_STATUS, REQUEST_COMPLETION_IN_PROGRESS_STATUS].includes(row['الحالة']))
      .map((row) => row['الحالة'] === REQUEST_APPROVAL_IN_PROGRESS_STATUS
        ? Object.assign({}, row, { 'تقدم الاعتماد': requestApprovalProgress_(row['رقم الطلب']) })
        : row);
    const reviewableStatuses = new Set(['بانتظار الموافقة', 'جارٍ الاعتماد']);
    const edits = readSheet_(TABS.edits, HEADERS.edits)
      .filter((row) => reviewableStatuses.has(row['الحالة']))
      .map((row) => Object.assign({}, row, {
        'تعذر تأكيد الاعتماد': row['الحالة'] === 'جارٍ الاعتماد'
          && Boolean(PropertiesService.getScriptProperties().getProperty('ARTIST_CORRECTION_COMMIT_' + row['رقم التعديل']))
      }));
    const editIds = new Set(edits.map((row) => row['رقم التعديل']));
    const approvedEditIds = approvedEditIds_();
    return reply_(params, {
      ok: true,
      artistExistingEditProtocol: artistCorrectionExperimentEnabled_() ? 1 : 0,
    artistSocialEditProtocol: artistCorrectionExperimentEnabled_() ? 1 : 0,
      requests,
      works: readSheet_(TABS.works, HEADERS.works).filter((row) => editItemIsVisible_(row, approvedEditIds)),
      certificates: readSheet_(TABS.certificates, HEADERS.certificates).filter((row) => editItemIsVisible_(row, approvedEditIds)),
      interviews: readSheet_(TABS.interviews, HEADERS.interviews).filter((row) => editItemIsVisible_(row, approvedEditIds)),
      releases: readSheet_(TABS.releases, HEADERS.releases).filter((row) => editItemIsVisible_(row, approvedEditIds)),
      edits,
      editWorks: readSheet_(TABS.editWorks, HEADERS.editWorks).filter((row) => editIds.has(row['رقم التعديل'])),
      editCertificates: readSheet_(TABS.editCertificates, HEADERS.editCertificates).filter((row) => editIds.has(row['رقم التعديل'])),
      editInterviews: readSheet_(TABS.editInterviews, HEADERS.editInterviews).filter((row) => editIds.has(row['رقم التعديل'])),
      editReleases: readSheet_(TABS.editReleases, HEADERS.editReleases).filter((row) => editIds.has(row['رقم التعديل'])),
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function listApplicationDraftsForAdmin_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  if (!applicationDraftsEnabled_()) {
    return reply_(params, { ok: false, error: 'application-draft-service-unavailable' });
  }

  try {
    const drafts = sheet_(TABS.drafts, HEADERS.drafts);
    const lastRow = drafts.getLastRow();
    if (lastRow < 2) return reply_(params, { ok: true, drafts: [], generatedAt: new Date().toISOString() });
    const rows = drafts.getRange(2, 1, lastRow - 1, HEADERS.drafts.length).getValues();
    const index = Object.fromEntries(HEADERS.drafts.map((header, column) => [header, column]));
    const now = Date.now();
    const asIsoDate = (value) => {
      if (!value) return '';
      const date = value instanceof Date ? value : new Date(value);
      return Number.isNaN(date.getTime()) ? '' : date.toISOString();
    };
    const activeDrafts = rows.map((row) => {
      const id = String(row[index['معرف المسودة']] || '').trim().toUpperCase();
      const status = String(row[index['الحالة']] || '').trim();
      const recoveryLink = String(row[index['رابط الاستعادة (سري)']] || '').trim();
      const expiresAtValue = row[index['تاريخ الانتهاء']];
      const expiresAt = expiresAtValue instanceof Date
        ? expiresAtValue.getTime()
        : new Date(expiresAtValue).getTime();
      if (!validApplicationDraftId_(id) || APPLICATION_DRAFT_TERMINAL_STATUSES.has(status) || !recoveryLink
        || !Number.isFinite(expiresAt) || expiresAt <= now) return null;
      return {
        id,
        status,
        createdAt: asIsoDate(row[index['تاريخ الإنشاء']]),
        updatedAt: asIsoDate(row[index['آخر تحديث']]),
        expiresAt: asIsoDate(expiresAtValue),
        recoveryLink
      };
    }).filter(Boolean);
    return reply_(params, { ok: true, drafts: activeDrafts, generatedAt: new Date().toISOString() });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function updateInterviewPublication_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const requestId = String(params.requestId || '').trim();
  if (!requestId) return reply_(params, { ok: false, error: 'رقم الطلب مفقود.' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply_(params, { ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestRow = findRequestRowNumber_(requestId);
    if (!requestRow || sheet_(TABS.requests, HEADERS.requests).getRange(requestRow, 3).getDisplayValue() !== 'معتمد') {
      return reply_(params, { ok: false, error: 'لا يمكن تغيير نشر المقابلات قبل اعتماد البطاقة.' });
    }
    const selection = selectedInterviewIdsForRequest_(requestId, params);
    if (!selection.ok) return reply_(params, { ok: false, error: selection.error });
    setInterviewPublication_(requestId, selection.ids);
    SpreadsheetApp.flush();
    return reply_(params, { ok: true, requestId, publishInterviewIds: selection.ids });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function requestApprovalProperty_(requestId) {
  return REQUEST_APPROVAL_PROPERTY_PREFIX + String(requestId || '').trim();
}

function requestApprovalCacheKey_(requestId) {
  return REQUEST_APPROVAL_CACHE_PREFIX + String(requestId || '').trim();
}

function readRequestApprovalJob_(requestId) {
  const raw = PropertiesService.getScriptProperties().getProperty(requestApprovalProperty_(requestId));
  if (!raw) return null;
  try {
    const job = JSON.parse(raw);
    if (!job || job.version !== REQUEST_APPROVAL_PROTOCOL || job.requestId !== requestId) return null;
    job.processedFiles = Math.max(0, Number(job.processedFiles) || 0);
    job.totalFiles = Math.max(0, Number(job.totalFiles) || 0);
    job.failedFiles = Math.max(0, Number(job.failedFiles) || 0);
    return job;
  } catch (error) {
    return null;
  }
}

function saveRequestApprovalJob_(job) {
  PropertiesService.getScriptProperties().setProperty(requestApprovalProperty_(job.requestId), JSON.stringify(job));
}

function clearRequestApprovalJob_(requestId) {
  PropertiesService.getScriptProperties().deleteProperty(requestApprovalProperty_(requestId));
  try {
    CacheService.getScriptCache().remove(requestApprovalCacheKey_(requestId));
  } catch (error) {
    /* Cached file IDs are only an optimization; the sheet remains authoritative. */
  }
}

function cacheRequestApprovalFileIds_(requestId, fileIds) {
  try {
    CacheService.getScriptCache().put(
      requestApprovalCacheKey_(requestId),
      JSON.stringify(fileIds),
      REQUEST_APPROVAL_CACHE_SECONDS
    );
  } catch (error) {
    /* The next step can rebuild this list from the request and artwork sheets. */
  }
}

function requestApprovalFileHash_(fileIds) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    fileIds.join('\\n'),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

/* Only the portrait and artwork images become link-readable on approval.
   Certificates stay private, and an inactive account does not publish media. */
function requestPublicMediaFileIds_(requestId, requestSheet, requestRow) {
  const values = requestSheet.getRange(requestRow, 1, 1, HEADERS.requests.length).getDisplayValues()[0];
  const accountStatusIndex = HEADERS.requests.indexOf('حالة الحساب');
  if (!requestAccountIsActive_({ 'حالة الحساب': values[accountStatusIndex] })) return [];
  const imageIndex = HEADERS.requests.indexOf('صورة الفنان');
  const urls = [values[imageIndex]];
  readSheet_(TABS.works, HEADERS.works)
    .filter((work) => work['رقم الطلب'] === requestId)
    .forEach((work) => urls.push(work['رابط الصورة']));
  return [...new Set(urls.map((url) => driveId_(url)).filter(Boolean))];
}

function requestApprovalFileIds_(job, requestSheet, requestRow) {
  let fileIds = null;
  try {
    const cached = CacheService.getScriptCache().get(requestApprovalCacheKey_(job.requestId));
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(id))) {
        fileIds = parsed;
      }
    }
  } catch (error) {
    fileIds = null;
  }
  if (!fileIds) fileIds = requestPublicMediaFileIds_(job.requestId, requestSheet, requestRow);
  const fileHash = requestApprovalFileHash_(fileIds);
  if (job.filesHash !== fileHash || job.totalFiles !== fileIds.length) {
    /* If the portfolio changed mid-approval, restart the idempotent sharing pass. */
    job.filesHash = fileHash;
    job.processedFiles = 0;
    job.failedFiles = 0;
    job.totalFiles = fileIds.length;
    saveRequestApprovalJob_(job);
  }
  cacheRequestApprovalFileIds_(job.requestId, fileIds);
  return fileIds;
}

function requestApprovalProgressPayload_(job) {
  return {
    ok: true,
    approvalProtocol: REQUEST_APPROVAL_PROTOCOL,
    requestId: job.requestId,
    status: REQUEST_APPROVAL_IN_PROGRESS_STATUS,
    complete: false,
    processedFiles: Math.min(job.processedFiles, job.totalFiles),
    totalFiles: job.totalFiles,
    failedFiles: job.failedFiles
  };
}

function requestApprovalCompletedPayload_(requestId, requestSheet, requestRow, job) {
  const values = requestSheet.getRange(requestRow, 1, 1, HEADERS.requests.length).getDisplayValues()[0];
  return {
    ok: true,
    approvalProtocol: REQUEST_APPROVAL_PROTOCOL,
    requestId,
    applicationId: requestId,
    status: 'معتمد',
    complete: true,
    processedFiles: job ? job.processedFiles : 0,
    totalFiles: job ? job.totalFiles : 0,
    failedFiles: job ? job.failedFiles : 0,
    cardNumber: String(values[HEADERS.requests.indexOf('رقم البطاقة')] || ''),
    approvedAt: normalizeIsoTimestamp_(values[HEADERS.requests.indexOf('تاريخ الاعتماد')]),
    expiresAt: normalizeIsoTimestamp_(values[HEADERS.requests.indexOf('تاريخ انتهاء الصلاحية')])
  };
}

function startRequestApproval_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const requestId = String(params.requestId || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(requestId)) return reply_(params, { ok: false, error: 'رقم الطلب غير صالح.' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_(params, { ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestSheet = sheet_(TABS.requests, HEADERS.requests);
    const found = requestSheet.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: false, error: 'الطلب غير موجود في الشيت.' });
    const requestRow = found.getRow();
    const currentStatus = requestSheet.getRange(requestRow, 3).getDisplayValue();
    let job = readRequestApprovalJob_(requestId);
    if (currentStatus === 'معتمد') {
      const result = requestApprovalCompletedPayload_(requestId, requestSheet, requestRow, job);
      clearRequestApprovalJob_(requestId);
      return reply_(params, result);
    }
    if (job && currentStatus === REQUEST_APPROVAL_IN_PROGRESS_STATUS) {
      return reply_(params, requestApprovalProgressPayload_(job));
    }
    if (job) clearRequestApprovalJob_(requestId);

    const selection = selectedInterviewIdsForRequest_(requestId, params);
    if (!selection.ok) return reply_(params, { ok: false, error: selection.error });
    let interviewSelection = 'ALL';
    if (Object.prototype.hasOwnProperty.call(params, 'publishInterviewSelection')) {
      interviewSelection = String(params.publishInterviewSelection || '');
    } else if (Object.prototype.hasOwnProperty.call(params, 'publishInterviewIds')) {
      const selectedIds = new Set(selection.ids);
      const rows = visibleItemsForRequest_('interviews', requestId).slice()
        .sort((a, b) => (Number(a['ترتيب المقابلة']) || 0) - (Number(b['ترتيب المقابلة']) || 0));
      interviewSelection = rows.map((row) => selectedIds.has(String(row['معرف المقابلة'] || '')) ? '1' : '0').join('');
    }

    const now = new Date().toISOString();
    const fileIds = requestPublicMediaFileIds_(requestId, requestSheet, requestRow);
    job = {
      version: REQUEST_APPROVAL_PROTOCOL,
      requestId,
      processedFiles: 0,
      totalFiles: fileIds.length,
      failedFiles: 0,
      filesHash: requestApprovalFileHash_(fileIds),
      cardNumber: cleanEditText_(params.cardNumber, 40),
      note: cleanEditText_(params.note, 600),
      interviewSelection,
      startedAt: now
    };
    cacheRequestApprovalFileIds_(requestId, fileIds);
    saveRequestApprovalJob_(job);
    requestSheet.getRange(requestRow, 3).setValue(REQUEST_APPROVAL_IN_PROGRESS_STATUS);
    requestSheet.getRange(requestRow, 18).setValue(job.note);
    SpreadsheetApp.flush();
    return reply_(params, requestApprovalProgressPayload_(job));
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function stepRequestApproval_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const requestId = String(params.requestId || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(requestId)) return reply_(params, { ok: false, error: 'رقم الطلب غير صالح.' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_(params, { ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestSheet = sheet_(TABS.requests, HEADERS.requests);
    const found = requestSheet.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: false, error: 'الطلب غير موجود في الشيت.' });
    const requestRow = found.getRow();
    let job = readRequestApprovalJob_(requestId);
    const currentStatus = requestSheet.getRange(requestRow, 3).getDisplayValue();
    if (currentStatus === 'معتمد') {
      const result = requestApprovalCompletedPayload_(requestId, requestSheet, requestRow, job);
      clearRequestApprovalJob_(requestId);
      return reply_(params, result);
    }
    if (currentStatus !== REQUEST_APPROVAL_IN_PROGRESS_STATUS || !job) {
      return reply_(params, { ok: false, error: 'لا توجد عملية اعتماد قابلة للاستئناف لهذا الطلب.' });
    }

    const fileIds = requestApprovalFileIds_(job, requestSheet, requestRow);
    const batch = fileIds.slice(job.processedFiles, job.processedFiles + REQUEST_APPROVAL_FILES_PER_STEP);
    batch.forEach((fileId) => {
      if (!setDriveFileAccessById_(fileId, true)) job.failedFiles += 1;
    });
    job.processedFiles += batch.length;
    saveRequestApprovalJob_(job);
    if (job.processedFiles < job.totalFiles) {
      return reply_(params, requestApprovalProgressPayload_(job));
    }

    let selectionParams = {};
    if (job.interviewSelection !== 'ALL') {
      const interviewRows = visibleItemsForRequest_('interviews', requestId).slice()
        .sort((a, b) => (Number(a['ترتيب المقابلة']) || 0) - (Number(b['ترتيب المقابلة']) || 0));
      selectionParams = {
        publishInterviewSelection: String(job.interviewSelection || '')
          .slice(0, interviewRows.length)
          .padEnd(interviewRows.length, '0')
      };
    }
    const selection = selectedInterviewIdsForRequest_(requestId, selectionParams);
    if (!selection.ok) return reply_(params, { ok: false, error: selection.error });
    setInterviewPublication_(requestId, selection.ids);
    publishRequestReleases_(requestId);

    let cardNumber = job.cardNumber;
    if (!cardNumber) {
      cardNumber = String(requestSheet.getRange(requestRow, 19).getDisplayValue() || '').trim();
    }
    if (!cardNumber) cardNumber = nextCardNumber_(requestSheet);
    const approvedAt = new Date().toISOString();
    const expiresAt = addOneCalendarYear_(approvedAt);
    requestSheet.getRange(requestRow, 19).setValue(cardNumber);
    requestSheet.getRange(requestRow, 21).setValue(approvedAt);
    requestSheet.getRange(requestRow, 22).setValue(new Date(expiresAt));
    requestSheet.getRange(requestRow, 18).setValue(job.note);
    requestSheet.getRange(requestRow, 3).setValue('معتمد');
    SpreadsheetApp.flush();
    const result = requestApprovalCompletedPayload_(requestId, requestSheet, requestRow, job);
    result.publishInterviewIds = selection.ids;
    clearRequestApprovalJob_(requestId);
    return reply_(params, result);
  } catch (error) {
    return reply_(params, { ok: false, approvalProtocol: REQUEST_APPROVAL_PROTOCOL, requestId, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function requestApprovalProgress_(requestId) {
  const job = readRequestApprovalJob_(String(requestId || '').trim());
  if (!job) return { processedFiles: 0, totalFiles: 0, failedFiles: 0 };
  return {
    processedFiles: Math.min(job.processedFiles, job.totalFiles),
    totalFiles: job.totalFiles,
    failedFiles: job.failedFiles
  };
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
    const previousStatus = sheet.getRange(row, 3).getDisplayValue();
    const status = String(params.status || '').trim();
    const completionMessage = cleanEditText_(params.completionMessage, 600);
    const completionMessageColumn = HEADERS.requests.indexOf('رسالة استكمال للفنان') + 1;
    if (status === 'بحاجة لاستكمال' && !completionMessage) {
      return reply_(params, { ok: false, error: 'اكتب للفنان ما يحتاج إلى استكماله قبل إرسال الطلب.' });
    }
    if (status === 'معتمد' && previousStatus === REQUEST_APPROVAL_IN_PROGRESS_STATUS) {
      return reply_(params, { ok: false, error: 'الاعتماد قيد التنفيذ ويمكن استئنافه من لوحة الإدارة.' });
    }
    const publishInterviews = String(params.publishInterviews || '') === 'true';
    let publishInterviewIds = [];
    if (publishInterviews) {
      const selection = selectedInterviewIdsForRequest_(requestId, params);
      if (!selection.ok) return reply_(params, { ok: false, error: selection.error });
      publishInterviewIds = selection.ids;
      /* Set the choices before approval: the public feed also requires the
         request itself to be approved. */
      if (status === 'معتمد') setInterviewPublication_(requestId, publishInterviewIds);
    }
    if (status) sheet.getRange(row, 3).setValue(status);
    sheet.getRange(row, 18).setValue(cleanEditText_(params.note, 600));
    if (status === 'بحاجة لاستكمال' && completionMessageColumn > 0) {
      sheet.getRange(row, completionMessageColumn).setValue(completionMessage);
    }
    let cardNumber = String(params.cardNumber || '').trim();
    let approvedAt = '';
    let expiresAt = '';
    if (status === 'معتمد') {
      /* Keep the original approval date on repeated note saves; start a one-year
         validity period only when the request first moves into approved status. */
      const savedApproval = normalizeIsoTimestamp_(sheet.getRange(row, 21).getValue());
      const savedExpiry = normalizeIsoTimestamp_(sheet.getRange(row, 22).getValue());
      if (previousStatus !== 'معتمد') {
        approvedAt = new Date().toISOString();
        expiresAt = addOneCalendarYear_(approvedAt);
        sheet.getRange(row, 21).setValue(approvedAt);
        sheet.getRange(row, 22).setValue(new Date(expiresAt));
      } else if (savedApproval) {
        approvedAt = savedApproval;
        expiresAt = savedExpiry || addOneCalendarYear_(approvedAt);
        if (!savedExpiry) sheet.getRange(row, 22).setValue(new Date(expiresAt));
      }
      /* approving issues the card: number + public files + public profile */
      if (!cardNumber) cardNumber = nextCardNumber_(sheet);
      sheet.getRange(row, 19).setValue(cardNumber);
      publishRequestFiles_(requestId, sheet, row);
      publishRequestReleases_(requestId);
    } else if (cardNumber) {
      sheet.getRange(row, 19).setValue(cardNumber);
    }
    SpreadsheetApp.flush();
    const result = { ok: true, applicationId: requestId, row, cardNumber, approvedAt, expiresAt };
    if (status === 'بحاجة لاستكمال') {
      const email = cleanApplicationDraftEmail_(sheet.getRange(row, 12).getDisplayValue());
      if (!email) {
        result.notificationSent = false;
        result.notificationError = 'artist-email-missing';
      } else {
        const artistName = sheet.getRange(row, 4).getDisplayValue()
          || sheet.getRange(row, 5).getDisplayValue();
        const notification = sendApplicationCompletionEmailOnce_(email, requestId, artistName, completionMessage);
        result.notificationSent = notification.sent;
        result.notificationAlreadySent = notification.alreadySent ? true : undefined;
        result.notificationError = notification.error || '';
      }
    }
    return reply_(params, result);
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

/* ---------- public profiles (no key: approved artists only) ---------- */

function publicProfiles_(params) {
  try {
    const today = todayDateKey_();
    const requests = readSheet_(TABS.requests, HEADERS.requests)
      .filter((row) => row['الحالة'] === 'معتمد'
        && requestAccountIsActive_(row)
        && !requestIsExpired_(row, today));
    const editRows = readSheet_(TABS.edits, HEADERS.edits);
    const approvedIds = new Set(editRows.filter((edit) => edit['الحالة'] === 'معتمد')
      .map((edit) => edit['رقم التعديل']));
    const interruptedExhibitions = new Map();
    editRows.filter((edit) => edit['الحالة'] === 'جارٍ الاعتماد').forEach((edit) => {
      const rawCount = String(edit['عدد المعارض قبل التعديل'] || '').trim();
      const count = Number(rawCount);
      if (rawCount && Number.isSafeInteger(count) && count >= 0 && count <= 9999) {
        interruptedExhibitions.set(edit['رقم الطلب'], count);
      }
    });
    const works = readSheet_(TABS.works, HEADERS.works).filter((row) => editItemIsVisible_(row, approvedIds));
    const worksByRequest = works.reduce((map, row) => {
      const id = row['رقم الطلب'];
      if (!id) return map;
      (map[id] = map[id] || []).push(row);
      return map;
    }, {});
    const certificates = readSheet_(TABS.certificates, HEADERS.certificates).filter((row) => editItemIsVisible_(row, approvedIds));
    const interviews = readSheet_(TABS.interviews, HEADERS.interviews)
      .filter((row) => row['النشر للعامة'] === 'نعم' && editItemIsVisible_(row, approvedIds));
    const releases = readSheet_(TABS.releases, HEADERS.releases)
      .filter((row) => row['النشر للعامة'] === 'نعم' && editItemIsVisible_(row, approvedIds));
    const releasesByRequest = releases.reduce((map, row) => {
      const id = row['رقم الطلب'];
      if (!id) return map;
      (map[id] = map[id] || []).push(row);
      return map;
    }, {});
    const interviewsByRequest = interviews.reduce((map, row) => {
      const id = row['رقم الطلب'];
      if (!id) return map;
      (map[id] = map[id] || []).push(row);
      return map;
    }, {});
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
        approvedAt: normalizeIsoTimestamp_(row['تاريخ الاعتماد']),
        expiresAt: normalizeIsoTimestamp_(row['تاريخ انتهاء الصلاحية'])
          || (row['تاريخ الاعتماد'] ? addOneCalendarYear_(row['تاريخ الاعتماد']) : ''),
        displayName: bilingual_(row['الاسم (عربي)'], row['الاسم (إنجليزي)']),
        city: bilingual_(row['المدينة (عربي)'], row['المدينة (إنجليزي)']),
        specialty: bilingual_(row['التخصص (عربي)'], row['التخصص (إنجليزي)']),
        bio: bilingual_(row['النبذة (عربي)'], row['النبذة (إنجليزي)']),
        imageUrl: driveThumb_(row['صورة الفنان'], 1200),
        socials: parseSocials_(row['روابط التواصل']),
        stats: {
          works: (worksByRequest[id] || []).length,
          achievements: (certificatesByRequest[id] || []).length + (interviewsByRequest[id] || []).length + (releasesByRequest[id] || []).length,
          certificates: (certificatesByRequest[id] || []).length,
          interviews: (interviewsByRequest[id] || []).length,
          releases: (releasesByRequest[id] || []).length,
          exhibitions: interruptedExhibitions.has(id)
            ? interruptedExhibitions.get(id)
            : safeCount_(row['عدد المعارض'])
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
        })),
        interviews: (interviewsByRequest[id] || []).map((interview) => ({
          id: String(interview['معرف المقابلة'] || ''),
          title: bilingual_(interview['العنوان (عربي)'], interview['العنوان (إنجليزي)']),
          url: String(interview['الرابط'] || '')
        })),
        releases: (releasesByRequest[id] || []).map((release) => ({
          id: String(release['معرف الإصدار'] || ''),
          type: bilingual_(release['النوع (عربي)'], release['النوع (إنجليزي)']),
          title: bilingual_(release['العنوان (عربي)'], release['العنوان (إنجليزي)']),
          description: bilingual_(release['الوصف (عربي)'], release['الوصف (إنجليزي)']),
          url: cleanReleaseUrl_(release['الرابط']) || ''
        }))
      };
    });
    return reply_(params, { ok: true, artists });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function editTokenProperty_(requestId) {
  return ARTIST_EDIT_TOKEN_PROPERTY_PREFIX + requestId;
}

function editTokenHash_(token) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(token || ''),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

function newArtistAccessToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}

function artistLoginLinkCacheKey_(token) {
  return 'artist-login-link:' + editTokenHash_(token);
}

function artistEditSessionCacheKey_(token) {
  return 'artist-edit-session:' + editTokenHash_(token);
}

function artistAccessVersionProperty_(requestId) {
  return ARTIST_ACCESS_VERSION_PROPERTY_PREFIX + String(requestId || '').trim();
}

function artistAccessVersion_(requestId) {
  return Number(PropertiesService.getScriptProperties().getProperty(artistAccessVersionProperty_(requestId))) || 0;
}

function bumpArtistAccessVersion_(requestId) {
  const next = artistAccessVersion_(requestId) + 1;
  PropertiesService.getScriptProperties().setProperty(artistAccessVersionProperty_(requestId), String(next));
  return next;
}

function requestAccountIsActive_(request) {
  return String(request && request['حالة الحساب'] || '').trim() !== 'معطل';
}

function artistAccessUrl_() {
  const configured = String(PropertiesService.getScriptProperties().getProperty(ARTIST_ACCESS_URL_PROPERTY)
    || DEFAULT_ARTIST_ACCESS_URL).trim();
  if (!configured.startsWith('https://') || /[\s?#]/.test(configured)) return DEFAULT_ARTIST_ACCESS_URL;
  return configured.replace(/\/+$/g, '') + '/';
}

/* Run from the Apps Script editor as the deployment owner to prompt for and verify MailApp consent. */
function authorizeArtistLoginMail() {
  const remainingRecipients = MailApp.getRemainingDailyQuota();
  console.log('Artist sign-in mail authorization succeeded; remaining recipients: ' + remainingRecipients);
  return remainingRecipients;
}

function logArtistLoginFailure_(stage, error) {
  const detail = String(error && error.message ? error.message : error || 'Unknown error')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email redacted]')
    .replace(/\b[A-Fa-f0-9]{64}\b/g, '[token redacted]')
    .slice(0, 400);
  try {
    if (typeof console !== 'undefined' && console && typeof console.error === 'function') {
      console.error('artist-login-' + stage + '-failed: ' + detail);
    }
  } catch (ignored) {
    /* Keep mail failures indistinguishable to unauthenticated callers. */
  }
}

function requestArtistLogin_(body) {
  const email = String(body.email || '').trim().toLowerCase();
  if (email.length > 140 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json_({ ok: true });

  const emailHash = editTokenHash_(email);
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: true });

  let login = null;
  try {
    const cooldownKey = 'artist-login-cooldown:' + emailHash;
    const emailRateKey = 'artist-login-window:' + emailHash;
    if (cache.get(cooldownKey)) return json_({ ok: true });

    const emailCount = Number(cache.get(emailRateKey)) || 0;
    const properties = PropertiesService.getScriptProperties();
    const today = new Date().toISOString().slice(0, 10);
    const savedDay = properties.getProperty('ARTIST_LOGIN_DAY') || '';
    const globalCount = savedDay === today
      ? (Number(properties.getProperty('ARTIST_LOGIN_DAY_COUNT')) || 0)
      : 0;
    cache.put(cooldownKey, '1', ARTIST_LOGIN_COOLDOWN_SECONDS);
    if (emailCount >= ARTIST_LOGIN_MAX_EMAIL_REQUESTS || globalCount >= ARTIST_LOGIN_MAX_GLOBAL_REQUESTS) {
      return json_({ ok: true });
    }
    cache.put(emailRateKey, String(emailCount + 1), ARTIST_LOGIN_RATE_WINDOW_SECONDS);
    properties.setProperty('ARTIST_LOGIN_DAY', today);
    properties.setProperty('ARTIST_LOGIN_DAY_COUNT', String(globalCount + 1));

    const approvedRequests = readSheet_(TABS.requests, HEADERS.requests)
      .filter((request) => request['الحالة'] === 'معتمد'
        && requestAccountIsActive_(request)
        && String(request['البريد'] || '').trim().toLowerCase() === email);
    if (!approvedRequests.length) return json_({ ok: true });

    const selectedRequests = approvedRequests.slice(0, 100);
    const requestIds = selectedRequests.map((request) => request['رقم الطلب']);
    const versions = Object.fromEntries(selectedRequests.map((request) => [
      request['رقم الطلب'], artistAccessVersion_(request['رقم الطلب'])
    ]));
    const token = newArtistAccessToken_();
    const cacheKey = artistLoginLinkCacheKey_(token);
    cache.put(cacheKey, JSON.stringify({ requestIds, emailHash, versions }), ARTIST_LOGIN_LINK_TTL_SECONDS);
    login = { token, cacheKey };
  } catch (error) {
    logArtistLoginFailure_('request', error);
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }

  if (!login) return json_({ ok: true });
  const link = artistAccessUrl_() + '#token=' + encodeURIComponent(login.token);
  const subject = 'رابط دخول مؤقت إلى ملفك الفني — بصمات فن';
  const bodyText = [
    'طلبتَ رابطًا للعودة إلى ملفك الفني في بصمات فن.',
    'افتح الرابط التالي خلال 10 دقائق لاختيار ملفك وإرسال التعديلات:',
    link,
    '',
    'إذا لم تطلب هذا الرابط، فتجاهل هذه الرسالة. لن يتغير ملفك المنشور إلا بعد مراجعة الإدارة وموافقتها.'
  ].join('\n');
  const htmlBody = '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">'
    + '<p>طلبتَ رابطًا للعودة إلى ملفك الفني في بصمات فن.</p>'
    + '<p><a href="' + link + '">افتح رابط الدخول المؤقت</a> خلال 10 دقائق لاختيار ملفك وإرسال التعديلات.</p>'
    + '<p>إذا لم تطلب هذا الرابط، فتجاهل هذه الرسالة. لن يتغير ملفك المنشور إلا بعد مراجعة الإدارة وموافقتها.</p>'
    + '</div>';
  try {
    MailApp.sendEmail({ to: email, subject, body: bodyText, htmlBody });
  } catch (error) {
    cache.remove(login.cacheKey);
    cache.remove('artist-login-cooldown:' + emailHash);
    logArtistLoginFailure_('send', error);
    return json_({ ok: true });
  }
  return json_({ ok: true });
}

// Fixed, non-identifying diagnostics are private to Apps Script execution logs.
function rejectArtistLogin_(params, reason) {
  const allowed = ['invalid-format', 'link-missing', 'link-data-invalid', 'profile-unavailable'];
  if (allowed.includes(reason)) {
    try { console.log('artist-login-rejected: ' + reason); } catch (ignored) { /* Do not block sign-in. */ }
  }
  return reply_(params, { ok: false, error: 'artist-login-link-invalid' });
}

function redeemArtistLogin_(params) {
  const token = String(params.token || '').trim();
  if (!/^[A-Fa-f0-9]{64}$/.test(token)) return rejectArtistLogin_(params, 'invalid-format');
  const cache = CacheService.getScriptCache();
  const cacheKey = artistLoginLinkCacheKey_(token);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_(params, { ok: false, error: 'artist-login-unavailable' });
  let sessionKey = '';
  try {
    const raw = cache.get(cacheKey) || '';
    if (!raw) return rejectArtistLogin_(params, 'link-missing');
    let linkData;
    try { linkData = JSON.parse(raw); } catch (error) { return rejectArtistLogin_(params, 'link-data-invalid'); }
    const requestIds = Array.isArray(linkData.requestIds) ? linkData.requestIds.slice(0, 100) : [];
    const emailHash = String(linkData.emailHash || '');
    const versions = linkData.versions && typeof linkData.versions === 'object' ? linkData.versions : {};
    if (!requestIds.length || !emailHash) return rejectArtistLogin_(params, 'link-data-invalid');
    const records = readSheet_(TABS.requests, HEADERS.requests);
    const byId = new Map(records.map((request) => [request['رقم الطلب'], request]));
    const approvedRequests = requestIds.map((id) => byId.get(id)).filter((request) => request
      && request['الحالة'] === 'معتمد' && requestAccountIsActive_(request)
      && Object.prototype.hasOwnProperty.call(versions, request['رقم الطلب'])
      && Number(versions[request['رقم الطلب']]) === artistAccessVersion_(request['رقم الطلب'])
      && editTokenHash_(String(request['البريد'] || '').trim().toLowerCase()) === emailHash);
    if (!approvedRequests.length) return rejectArtistLogin_(params, 'profile-unavailable');
    const sessionToken = newArtistAccessToken_();
    const approvedIds = approvedRequests.map((request) => request['رقم الطلب']);
    const approvedVersions = Object.fromEntries(approvedIds.map((id) => [id, artistAccessVersion_(id)]));
    sessionKey = artistEditSessionCacheKey_(sessionToken);
    cache.put(sessionKey, JSON.stringify({ requestIds: approvedIds, emailHash, versions: approvedVersions }), ARTIST_LOGIN_SESSION_TTL_SECONDS);
    // Consume the single-use link only once validation and session creation succeed.
    // The lock covers both operations so concurrent redemptions cannot both succeed.
    cache.remove(cacheKey);
    return reply_(params, { ok: true, sessionToken, profiles: approvedRequests.map((request) => ({
      requestId: request['رقم الطلب'], cardNumber: request['رقم البطاقة'] || '',
      displayName: bilingual_(request['الاسم (عربي)'], request['الاسم (إنجليزي)'])
    })) });
  } catch (error) {
    if (sessionKey) { try { cache.remove(sessionKey); } catch (ignored) { /* TTL limits any orphaned session. */ } }
    logArtistLoginFailure_('redeem', error);
    return reply_(params, { ok: false, error: 'artist-login-unavailable' });
  } finally {
    lock.releaseLock();
  }
}

function findRequestRecord_(requestId) {
  return readSheet_(TABS.requests, HEADERS.requests)
    .find((row) => row['رقم الطلب'] === requestId) || null;
}

function findRequestRowNumber_(requestId) {
  const requests = sheet_(TABS.requests, HEADERS.requests);
  const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
  return found ? found.getRow() : 0;
}

function approvedEditIds_() {
  return new Set(readSheet_(TABS.edits, HEADERS.edits)
    .filter((edit) => edit['الحالة'] === 'معتمد')
    .map((edit) => edit['رقم التعديل']));
}

function editItemIsVisible_(item, approvedIds) {
  const source = String(item['مصدر التعديل'] || '');
  if (!source) return true;
  return approvedIds.has(source.split(':')[0]);
}

function visibleItemsForRequest_(kind, requestId) {
  const tab = kind === 'works' ? TABS.works : kind === 'certificates' ? TABS.certificates
    : kind === 'interviews' ? TABS.interviews : TABS.releases;
  const headers = kind === 'works' ? HEADERS.works : kind === 'certificates' ? HEADERS.certificates
    : kind === 'interviews' ? HEADERS.interviews : HEADERS.releases;
  const rows = readSheet_(tab, headers);
  const approvedIds = approvedEditIds_();
  return rows.filter((item) => item['رقم الطلب'] === requestId && editItemIsVisible_(item, approvedIds));
}

function interviewId_(requestId, zeroBasedIndex) {
  return String(requestId) + '-INTERVIEW-' + String(Number(zeroBasedIndex) + 1).padStart(3, '0');
}

function releaseId_(requestId, zeroBasedIndex) {
  return String(requestId) + '-RELEASE-' + String(Number(zeroBasedIndex) + 1).padStart(3, '0');
}

function selectedInterviewIdsForRequest_(requestId, params) {
  const rows = visibleItemsForRequest_('interviews', requestId).slice()
    .sort((a, b) => (Number(a['ترتيب المقابلة']) || 0) - (Number(b['ترتيب المقابلة']) || 0));
  if (Object.prototype.hasOwnProperty.call(params, 'publishInterviewSelection')) {
    const selection = String(params.publishInterviewSelection || '');
    if (!/^[01]*$/.test(selection) || selection.length > MAX_OPTIONAL_ITEMS_PER_TYPE || selection.length > rows.length) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    return { ok: true, ids: rows.filter((_row, index) => selection.charAt(index) === '1')
      .map((row) => String(row['معرف المقابلة'] || '')) };
  }
  if (!Object.prototype.hasOwnProperty.call(params, 'publishInterviewIds')) {
    return { ok: true, ids: rows.map((row) => String(row['معرف المقابلة'] || '')).filter(Boolean) };
  }
  let selectedIds = [];
  try { selectedIds = JSON.parse(String(params.publishInterviewIds || '[]')); } catch (error) {
    return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
  }
  if (!Array.isArray(selectedIds) || !selectedIds.every((id) => typeof id === 'string')
    || new Set(selectedIds).size !== selectedIds.length) {
    return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
  }
  const knownIds = new Set(rows.map((row) => String(row['معرف المقابلة'] || '')));
  if (selectedIds.some((id) => !knownIds.has(id))) {
    return { ok: false, error: 'إحدى المقابلات المحددة لا تتبع هذا الطلب.' };
  }
  return { ok: true, ids: selectedIds };
}

function publishRequestReleases_(requestId) {
  const sheet = sheet_(TABS.releases, HEADERS.releases);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const requestIndex = HEADERS.releases.indexOf('رقم الطلب');
  const publicIndex = HEADERS.releases.indexOf('النشر للعامة');
  const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.releases.length).getDisplayValues();
  rows.forEach((row, index) => {
    if (row[requestIndex] === requestId) sheet.getRange(index + 2, publicIndex + 1).setValue('نعم');
  });
}

function setInterviewPublication_(requestId, selectedIds) {
  const sheet = sheet_(TABS.interviews, HEADERS.interviews);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    if (selectedIds.length) throw new Error('إحدى المقابلات المحددة لا تتبع هذا الطلب.');
    return;
  }
  const headers = HEADERS.interviews;
  const requestIndex = headers.indexOf('رقم الطلب');
  const idIndex = headers.indexOf('معرف المقابلة');
  const publicIndex = headers.indexOf('النشر للعامة');
  const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getDisplayValues();
  const ownedIds = new Set(rows.filter((row) => row[requestIndex] === requestId).map((row) => row[idIndex]));
  if (new Set(selectedIds).size !== selectedIds.length || selectedIds.some((id) => !ownedIds.has(id))) {
    throw new Error('إحدى المقابلات المحددة لا تتبع هذا الطلب.');
  }
  const selected = new Set(selectedIds);
  sheet.getRange(2, publicIndex + 1, lastRow - 1, 1).setValues(rows.map((row) => [
    row[requestIndex] === requestId ? (selected.has(row[idIndex]) ? 'نعم' : 'لا') : row[publicIndex]
  ]));
}

function validateArtistEditToken_(requestId, token) {
  const id = String(requestId || '').trim();
  const secret = String(token || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(id) || !/^[A-Fa-f0-9]{64}$/.test(secret)) {
    return { ok: false, error: 'artist-edit-link-invalid' };
  }
  const request = findRequestRecord_(id);
  if (!request || request['الحالة'] !== 'معتمد' || !requestAccountIsActive_(request)) {
    return { ok: false, error: 'artist-edit-link-invalid' };
  }

  const expectedHash = PropertiesService.getScriptProperties().getProperty(editTokenProperty_(id)) || '';
  if (expectedHash && editTokenHash_(secret) === expectedHash) return { ok: true, request };

  let session = null;
  try {
    session = JSON.parse(CacheService.getScriptCache().get(artistEditSessionCacheKey_(secret)) || 'null');
  } catch (error) {
    session = null;
  }
  const sessionRequestIds = session && Array.isArray(session.requestIds) ? session.requestIds : [];
  const currentEmailHash = editTokenHash_(String(request['البريد'] || '').trim().toLowerCase());
  const sessionVersions = session && session.versions && typeof session.versions === 'object' ? session.versions : {};
  if (!sessionRequestIds.includes(id) || !session.emailHash || session.emailHash !== currentEmailHash
    || !Object.prototype.hasOwnProperty.call(sessionVersions, id)
    || Number(sessionVersions[id]) !== artistAccessVersion_(id)) {
    return { ok: false, error: 'artist-edit-link-invalid' };
  }
  return { ok: true, request };
}

function createArtistEditLink_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const requestId = String(params.requestId || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(requestId)) return reply_(params, { ok: false, error: 'artist-not-approved' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply_(params, { ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const request = findRequestRecord_(requestId);
    if (!request || request['الحالة'] !== 'معتمد') return reply_(params, { ok: false, error: 'artist-not-approved' });
    if (!requestAccountIsActive_(request)) return reply_(params, { ok: false, error: 'artist-account-disabled' });
    const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    PropertiesService.getScriptProperties().setProperty(editTokenProperty_(requestId), editTokenHash_(token));
    return reply_(params, { ok: true, requestId, token });
  } finally {
    lock.releaseLock();
  }
}

function setArtistAccountActive_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const requestId = String(params.requestId || '').trim();
  const activeValue = String(params.active || '').trim();
  if (!/^[A-Za-z0-9-]{1,80}$/.test(requestId) || !['true', 'false'].includes(activeValue)) {
    return reply_(params, { ok: false, error: 'artist-account-state-invalid' });
  }
  const active = activeValue === 'true';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply_(params, { ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: false, error: 'artist-not-approved' });
    const row = found.getRow();
    const request = findRequestRecord_(requestId);
    if (!request || request['الحالة'] !== 'معتمد') {
      return reply_(params, { ok: false, error: 'artist-not-approved' });
    }
    const wasActive = requestAccountIsActive_(request);
    const stateColumn = HEADERS.requests.indexOf('حالة الحساب') + 1;
    if (stateColumn < 1) return reply_(params, { ok: false, error: 'artist-account-state-unavailable' });

    if (wasActive !== active) {
      if (active) {
        const media = setRequestPublicMedia_(requestId, true);
        requests.getRange(row, stateColumn).setValue('نشط');
        SpreadsheetApp.flush();
        return reply_(params, {
          ok: true, requestId, active: true, changed: true,
          mediaFilesAttempted: media.attempted, mediaFailures: media.failures
        });
      }
      requests.getRange(row, stateColumn).setValue('معطل');
      bumpArtistAccessVersion_(requestId);
      PropertiesService.getScriptProperties().deleteProperty(editTokenProperty_(requestId));
      SpreadsheetApp.flush();
    }

    const media = setRequestPublicMedia_(requestId, active);
    return reply_(params, {
      ok: true, requestId, active, changed: wasActive !== active,
      mediaFilesAttempted: media.attempted, mediaFailures: media.failures
    });
  } catch (error) {
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function setRequestPublicMedia_(requestId, publicAccess) {
  const request = findRequestRecord_(requestId);
  if (!request) return { attempted: 0, failures: 0 };
  const approvedIds = approvedEditIds_();
  const urls = [request['صورة الفنان']].concat(
    readSheet_(TABS.works, HEADERS.works)
      .filter((work) => work['رقم الطلب'] === requestId && editItemIsVisible_(work, approvedIds))
      .map((work) => work['رابط الصورة'])
  );
  const uniqueUrls = [...new Set(urls.map((url) => String(url || '').trim()).filter(Boolean))];
  let attempted = 0;
  let failures = 0;
  uniqueUrls.forEach((url) => {
    if (!driveId_(url)) return;
    attempted += 1;
    if (!setDriveFileAccess_(url, publicAccess)) failures += 1;
  });
  return { attempted, failures };
}

// Orders are only usable as edit targets when unique and well-formed. Keep a
// revision of the whole row for later concurrency checks, including file data;
// neither the private file URL nor the row itself is returned to the browser.
function artistItemReferences_(kind, rows) {
  const orderHeader = { works: 'ترتيب العمل', certificates: 'ترتيب الشهادة', interviews: 'ترتيب المقابلة', releases: 'ترتيب الإصدار' }[kind];
  if (!orderHeader || !HEADERS[kind]) throw new Error('artist-edit-item-kind-invalid');
  const counts = new Map();
  rows.forEach((row) => { const order = String(row[orderHeader] || '').trim(); counts.set(order, (counts.get(order) || 0) + 1); });
  return rows.map((row) => {
    const order = String(row[orderHeader] || '').trim();
    const editable = /^[1-9][0-9]*$/.test(order) && Number.isSafeInteger(Number(order)) && counts.get(order) === 1;
    const snapshot = HEADERS[kind].map((header) => String(row[header] == null ? '' : row[header]));
    return { order, editable, revision: editable ? editTokenHash_(JSON.stringify([kind, snapshot])) : '' };
  });
}

// Build a private field-level proposal without touching published data. Legacy
// items can have incomplete fields, so validate only values actually changed.
const ARTIST_ITEM_EDIT_FIELDS = {
    works: { 'العنوان (عربي)': 120, 'العنوان (إنجليزي)': 120, 'السنة': 4, 'الوسيط (عربي)': 120, 'الوسيط (إنجليزي)': 120, 'الوصف (عربي)': 500, 'الوصف (إنجليزي)': 500 },
    certificates: { 'العنوان (عربي)': 120, 'العنوان (إنجليزي)': 120, 'الجهة (عربي)': 120, 'الجهة (إنجليزي)': 120, 'السنة': 4 },
    interviews: { 'العنوان (عربي)': 180, 'العنوان (إنجليزي)': 180, 'الرابط': 2048 },
    releases: { 'النوع (عربي)': 60, 'النوع (إنجليزي)': 60, 'العنوان (عربي)': 120, 'العنوان (إنجليزي)': 120, 'الوصف (عربي)': 300, 'الوصف (إنجليزي)': 300, 'الرابط': 2048 }
  };

function planArtistExistingChanges_(kind, rows, changes) {
  if (!Object.prototype.hasOwnProperty.call(ARTIST_ITEM_EDIT_FIELDS, kind) || !Array.isArray(changes)) throw new Error('artist-edit-item-invalid');
  const targets = new Map();
  artistItemReferences_(kind, rows).forEach((ref, index) => { if (ref.editable) targets.set(ref.order, { ref, row: rows[index] }); });
  const seen = new Set();
  return changes.map((change) => {
    if (!change || typeof change !== 'object' || Array.isArray(change)
      || Object.keys(change).some((key) => !['order', 'revision', 'fields'].includes(key))
      || typeof change.order !== 'string' || typeof change.revision !== 'string'
      || !change.fields || typeof change.fields !== 'object' || Array.isArray(change.fields)) throw new Error('artist-edit-item-invalid');
    const target = targets.get(change.order);
    if (!target || seen.has(change.order) || target.ref.revision !== change.revision) throw new Error('artist-edit-item-conflict');
    seen.add(change.order);
    const fields = {};
    Object.keys(change.fields).forEach((header) => {
      const value = change.fields[header];
      if (!Object.prototype.hasOwnProperty.call(ARTIST_ITEM_EDIT_FIELDS[kind], header) || typeof value !== 'string'
        || value.length > ARTIST_ITEM_EDIT_FIELDS[kind][header] || cleanEditText_(value, ARTIST_ITEM_EDIT_FIELDS[kind][header]) !== value) throw new Error('artist-edit-item-invalid');
      if (header === 'السنة' && value && cleanEditYear_(value) !== value) throw new Error('artist-edit-item-invalid');
      if (header === 'الرابط' && (kind === 'interviews' ? !cleanInterviewUrl_(value) : cleanReleaseUrl_(value) === null)) throw new Error('artist-edit-item-invalid');
      const before = String(target.row[header] == null ? '' : target.row[header]);
      if (value !== before) fields[header] = { before, after: value };
    });
    if (!Object.keys(fields).length) throw new Error('artist-edit-item-unchanged');
    return { order: change.order, revision: change.revision, fields };
  });
}

const ARTIST_PROFILE_EDIT_FIELDS = {
  'الاسم (عربي)': 100, 'الاسم (إنجليزي)': 100, 'المدينة (عربي)': 70, 'المدينة (إنجليزي)': 70,
  'التخصص (عربي)': 100, 'التخصص (إنجليزي)': 100, 'النبذة (عربي)': 900, 'النبذة (إنجليزي)': 900,
  'روابط التواصل': 4000, 'صورة الفنان': 500
};
function artistProfileRevision_(request) {
  return editTokenHash_(JSON.stringify(Object.keys(ARTIST_PROFILE_EDIT_FIELDS).filter((key) => key !== 'روابط التواصل').map((key) => String(request[key] == null ? '' : request[key]))));
}
function planArtistProfileChanges_(request, change) {
  if (!change || typeof change !== 'object' || Array.isArray(change)
    || Object.keys(change).some((key) => !['revision', 'socialRevision', 'fields'].includes(key))
    || typeof change.revision !== 'string' || !change.fields || typeof change.fields !== 'object' || Array.isArray(change.fields)) throw new Error('artist-edit-profile-invalid');
  if (change.revision !== artistProfileRevision_(request)) throw new Error('artist-edit-profile-conflict');
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(change.fields, 'روابط التواصل')) {
    if (!artistCorrectionExperimentEnabled_() || !socialLinksEditable_(request['روابط التواصل'])
      || change.socialRevision !== editTokenHash_(String(request['روابط التواصل'] || ''))) throw new Error('artist-edit-profile-conflict');
  }
  Object.keys(change.fields).forEach((header) => {
    const value = change.fields[header];
    if (!Object.prototype.hasOwnProperty.call(ARTIST_PROFILE_EDIT_FIELDS, header) || typeof value !== 'string'
      || value.length > ARTIST_PROFILE_EDIT_FIELDS[header] || cleanEditText_(value, ARTIST_PROFILE_EDIT_FIELDS[header]) !== value) throw new Error('artist-edit-profile-invalid');
    if (header === 'روابط التواصل' && !socialLinksEditable_(value)) throw new Error('artist-edit-profile-invalid');
    const before = String(request[header] == null ? '' : request[header]);
    if (before !== value) fields[header] = { before, after: value };
  });
  if (!Object.keys(fields).length) throw new Error('artist-edit-profile-unchanged');
  return { revision: change.revision, ...(fields['روابط التواصل'] ? { socialRevision: change.socialRevision } : {}), fields };
}

// Revalidate a stored proposal under the script lock immediately before a future
// approval. The proposal is never trusted as a sheet-write instruction: only
// the same field whitelist used at submission is accepted, and all old values
// and whole-row revisions must still match. This function makes no writes.
function validateStoredArtistCorrections_(request, rowsByKind, proposal) {
  if (!request || !request['رقم الطلب'] || !rowsByKind || !proposal || typeof proposal !== 'object' || Array.isArray(proposal)) {
    throw new Error('artist-edit-correction-invalid');
  }
  const toInput = (saved) => {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !saved.fields
      || typeof saved.fields !== 'object' || Array.isArray(saved.fields)) throw new Error('artist-edit-correction-invalid');
    const fields = {};
    Object.keys(saved.fields).forEach((header) => {
      const pair = saved.fields[header];
      if (!pair || typeof pair !== 'object' || Array.isArray(pair)
        || Object.keys(pair).length !== 2 || typeof pair.before !== 'string' || typeof pair.after !== 'string') {
        throw new Error('artist-edit-correction-invalid');
      }
      fields[header] = pair.after;
    });
    return fields;
  };
  const sameFields = (saved, validated) => {
    const headers = Object.keys(saved.fields);
    return headers.length === Object.keys(validated.fields).length
      && headers.every((header) => validated.fields[header]
        && saved.fields[header].before === validated.fields[header].before
        && saved.fields[header].after === validated.fields[header].after);
  };
  let profileChanges = null;
  if (Object.prototype.hasOwnProperty.call(proposal, 'profileChanges')) {
    const saved = proposal.profileChanges;
    if (Object.keys(saved || {}).some((key) => !['revision', 'socialRevision', 'fields'].includes(key))) throw new Error('artist-edit-correction-invalid');
    profileChanges = planArtistProfileChanges_(request, { revision: saved?.revision, socialRevision: saved?.socialRevision, fields: toInput(saved) });
    if (!sameFields(saved, profileChanges)) throw new Error('artist-edit-profile-conflict');
  }
  const itemChanges = {};
  if (Object.prototype.hasOwnProperty.call(proposal, 'existingItemChanges')) {
    const savedItems = proposal.existingItemChanges;
    if (!savedItems || typeof savedItems !== 'object' || Array.isArray(savedItems)
      || Object.keys(savedItems).some((kind) => !['works', 'certificates', 'interviews', 'releases'].includes(kind))) throw new Error('artist-edit-correction-invalid');
    ['works', 'certificates', 'interviews', 'releases'].forEach((kind) => {
      const rows = rowsByKind[kind];
      const savedList = savedItems[kind];
      if (!Array.isArray(rows) || !Array.isArray(savedList)
        || rows.some((row) => row['رقم الطلب'] !== request['رقم الطلب'])) throw new Error('artist-edit-correction-invalid');
      const inputs = savedList.map((saved) => {
        if (!saved || Object.keys(saved).some((key) => !['order', 'revision', 'fields'].includes(key))) throw new Error('artist-edit-correction-invalid');
        return { order: saved.order, revision: saved.revision, fields: toInput(saved) };
      });
      itemChanges[kind] = planArtistExistingChanges_(kind, rows, inputs);
      if (savedList.some((saved, index) => !sameFields(saved, itemChanges[kind][index]))) throw new Error('artist-edit-item-conflict');
    });
  }
  return { profileChanges, existingItemChanges: itemChanges };
}

// During recovery a crash may have left a mixture of old and proposed cells.
// Reconstruct the pre-approval baseline in memory only. Every edited cell must
// still be either the exact old or exact proposed value, and the reconstructed
// whole-row revisions must match; unrelated concurrent changes remain conflicts.
function validateInterruptedArtistCorrections_(request, rowsByKind, proposal) {
  if (!request || !rowsByKind || !proposal || typeof proposal !== 'object' || Array.isArray(proposal)) {
    throw new Error('artist-edit-correction-invalid');
  }
  const baseRequest = Object.assign({}, request);
  const baseRows = {};
  const checkAndRestore = (row, fields, whitelist) => {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('artist-edit-correction-invalid');
    Object.keys(fields).forEach((header) => {
      const pair = fields[header];
      if (!Object.prototype.hasOwnProperty.call(whitelist, header) || !pair || typeof pair !== 'object'
        || typeof pair.before !== 'string' || typeof pair.after !== 'string') throw new Error('artist-edit-correction-invalid');
      const actual = String(row[header] == null ? '' : row[header]);
      if (actual !== pair.before && actual !== pair.after) throw new Error('artist-edit-correction-conflict');
      row[header] = pair.before;
    });
  };
  if (Object.prototype.hasOwnProperty.call(proposal, 'profileChanges')) {
    if (!proposal.profileChanges || typeof proposal.profileChanges !== 'object') throw new Error('artist-edit-correction-invalid');
    checkAndRestore(baseRequest, proposal.profileChanges.fields, ARTIST_PROFILE_EDIT_FIELDS);
  }
  const kinds = { works: 'ترتيب العمل', certificates: 'ترتيب الشهادة', interviews: 'ترتيب المقابلة', releases: 'ترتيب الإصدار' };
  for (const [kind, orderHeader] of Object.entries(kinds)) {
    if (!Array.isArray(rowsByKind[kind])) throw new Error('artist-edit-correction-invalid');
    baseRows[kind] = rowsByKind[kind].map((row) => Object.assign({}, row));
    const changes = proposal.existingItemChanges && proposal.existingItemChanges[kind];
    if (changes === undefined) continue;
    if (!Array.isArray(changes)) throw new Error('artist-edit-correction-invalid');
    changes.forEach((change) => {
      if (!change || typeof change !== 'object' || typeof change.order !== 'string') throw new Error('artist-edit-correction-invalid');
      const matches = baseRows[kind].filter((row) => row['رقم الطلب'] === request['رقم الطلب'] && String(row[orderHeader] || '').trim() === change.order);
      if (matches.length !== 1) throw new Error('artist-edit-correction-conflict');
      checkAndRestore(matches[0], change.fields, ARTIST_ITEM_EDIT_FIELDS[kind]);
    });
  }
  return validateStoredArtistCorrections_(baseRequest, baseRows, proposal);
}

// Build a single all-or-nothing Sheets values batch for the final publication
// transition. Callers must resolve and revalidate row numbers while holding the
// script lock. RAW is essential: artist text beginning with '=' must remain
// text, never a spreadsheet formula. This function makes no writes.
function artistCorrectionCommitBatch_(validated, requestRow, editRow, itemRows, counts) {
  const rowValid = (row) => Number.isSafeInteger(row) && row >= 2;
  if (!validated || typeof validated !== 'object' || !rowValid(requestRow) || !rowValid(editRow)
    || !itemRows || typeof itemRows !== 'object') throw new Error('artist-edit-correction-invalid');
  const data = [];
  const written = new Set();
  const columnName = (index) => {
    let number = index + 1;
    let name = '';
    while (number > 0) { number -= 1; name = String.fromCharCode(65 + number % 26) + name; number = Math.floor(number / 26); }
    return name;
  };
  const add = (tab, headers, row, header, value) => {
    const column = headers.indexOf(header);
    if (!rowValid(row) || column < 0 || typeof value !== 'string') throw new Error('artist-edit-correction-invalid');
    const range = "'" + String(tab).replace(/'/g, "''") + "'!" + columnName(column) + row;
    if (written.has(range)) throw new Error('artist-edit-correction-invalid');
    written.add(range);
    data.push({ range, values: [[value]] });
  };
  const profile = validated.profileChanges;
  if (profile) {
    if (!profile.fields || typeof profile.fields !== 'object') throw new Error('artist-edit-correction-invalid');
    Object.keys(profile.fields).forEach((header) => {
      if (!Object.prototype.hasOwnProperty.call(ARTIST_PROFILE_EDIT_FIELDS, header)) throw new Error('artist-edit-correction-invalid');
      add(TABS.requests, HEADERS.requests, requestRow, header, profile.fields[header]?.after);
    });
  }
  const kinds = ['works', 'certificates', 'interviews', 'releases'];
  const changes = validated.existingItemChanges || {};
  if (Object.keys(changes).some((kind) => !kinds.includes(kind))) throw new Error('artist-edit-correction-invalid');
  kinds.forEach((kind) => {
    const items = changes[kind] || [];
    if (!Array.isArray(items)) throw new Error('artist-edit-correction-invalid');
    items.forEach((item) => {
      if (!item || typeof item.order !== 'string' || !item.fields || typeof item.fields !== 'object') throw new Error('artist-edit-correction-invalid');
      const row = itemRows[kind] && Object.prototype.hasOwnProperty.call(itemRows[kind], item.order) ? itemRows[kind][item.order] : 0;
      Object.keys(item.fields).forEach((header) => {
        if (!Object.prototype.hasOwnProperty.call(ARTIST_ITEM_EDIT_FIELDS[kind], header)) throw new Error('artist-edit-correction-invalid');
        add(TABS[kind], HEADERS[kind], row, header, item.fields[header]?.after);
      });
    });
  });
  if (!data.length) throw new Error('artist-edit-correction-invalid');
  if (counts) {
    const headers = ['عدد الأعمال', 'عدد الشهادات', 'عدد المعارض', 'عدد المقابلات', 'عدد الإصدارات'];
    if (Object.keys(counts).length !== headers.length) throw new Error('artist-edit-correction-invalid');
    headers.forEach((header) => {
      const value = counts[header];
      if (!Number.isSafeInteger(value) || value < 0) throw new Error('artist-edit-correction-invalid');
      add(TABS.requests, HEADERS.requests, requestRow, header, String(value));
    });
  }
  add(TABS.edits, HEADERS.edits, editRow, 'الحالة', 'معتمد');
  return { valueInputOption: 'RAW', data };
}

// Resolve exact physical target rows, excluding other artists and staged or
// rejected additions. Call with the script lock held, after setting the review
// status to approving; no published cells are changed here.
function prepareArtistCorrectionCommit_(requestId, changeId, requestRow, editRow, proposal, counts) {
  const requestSheet = sheet_(TABS.requests, HEADERS.requests);
  const editSheet = sheet_(TABS.edits, HEADERS.edits);
  const requestValues = requestSheet.getRange(requestRow, 1, 1, HEADERS.requests.length).getDisplayValues()[0];
  const editValues = editSheet.getRange(editRow, 1, 1, HEADERS.edits.length).getDisplayValues()[0];
  const asRecord = (headers, values) => headers.reduce((record, header, index) => {
    record[header] = String(values[index] == null ? '' : values[index]).trim();
    return record;
  }, {});
  const request = asRecord(HEADERS.requests, requestValues);
  const edit = asRecord(HEADERS.edits, editValues);
  if (request['رقم الطلب'] !== requestId || request['الحالة'] !== 'معتمد'
    || edit['رقم الطلب'] !== requestId || edit['رقم التعديل'] !== changeId || edit['الحالة'] !== 'جارٍ الاعتماد') {
    throw new Error('artist-edit-correction-conflict');
  }
  // Re-read the saved proposal, not a browser-supplied copy, before building
  // the commit. A changed proposal must be reviewed again.
  if (edit['بيانات الملف المقترحة'] !== JSON.stringify(proposal)) throw new Error('artist-edit-correction-conflict');
  const approvedIds = approvedEditIds_();
  const kinds = { works: 'ترتيب العمل', certificates: 'ترتيب الشهادة', interviews: 'ترتيب المقابلة', releases: 'ترتيب الإصدار' };
  const rowsByKind = {};
  const itemRows = {};
  for (const [kind, orderHeader] of Object.entries(kinds)) {
    const itemSheet = sheet_(TABS[kind], HEADERS[kind]);
    const count = Math.max(0, itemSheet.getLastRow() - 1);
    const values = count ? itemSheet.getRange(2, 1, count, HEADERS[kind].length).getDisplayValues() : [];
    rowsByKind[kind] = [];
    itemRows[kind] = Object.create(null);
    values.forEach((raw, index) => {
      const row = asRecord(HEADERS[kind], raw);
      if (row['رقم الطلب'] !== requestId || !editItemIsVisible_(row, approvedIds)) return;
      rowsByKind[kind].push(row);
      const order = String(row[orderHeader] || '').trim();
      // Never guess a target if legacy data has a duplicate order.
      if (Object.prototype.hasOwnProperty.call(itemRows[kind], order)) itemRows[kind][order] = 0;
      else itemRows[kind][order] = index + 2;
    });
  }
  const validated = validateStoredArtistCorrections_(request, rowsByKind, proposal);
  return artistCorrectionCommitBatch_(validated, requestRow, editRow, itemRows, counts);
}

// Publish the already-validated cell changes and approval marker in one Sheets
// API batch. Only a structured, definitive client rejection is safe to retry;
// a lost or unexpected response remains UNKNOWN because Google may have
// committed. Never log the OAuth token.
function commitArtistCorrectionBatch_(batch) {
  if (!batch || batch.valueInputOption !== 'RAW' || !Array.isArray(batch.data) || !batch.data.length) {
    throw new Error('artist-edit-correction-invalid');
  }
  const spreadsheetId = String(spreadsheet_().getId() || '');
  if (!/^[A-Za-z0-9_-]+$/.test(spreadsheetId)) throw new Error('artist-edit-correction-invalid');
  let response;
  try {
    response = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + spreadsheetId + '/values:batchUpdate', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: JSON.stringify(batch),
      muteHttpExceptions: true,
      followRedirects: false
    });
  } catch (ignored) {
    throw new Error('artist-edit-commit-unknown');
  }
  // A structured, definitive rejection from the Sheets API means this atomic
  // batch was not applied. Do not classify timeouts, 5xx, malformed replies,
  // redirects, or unexpected status bodies as safe to retry.
  const rejections = { 400: 'INVALID_ARGUMENT', 401: 'UNAUTHENTICATED', 403: 'PERMISSION_DENIED', 404: 'NOT_FOUND' };
  try {
    const status = Number(response.getResponseCode());
    const result = JSON.parse(response.getContentText());
    if (rejections[status] && result.error && Number(result.error.code) === status
      && result.error.status === rejections[status]) {
      throw new Error('artist-edit-commit-rejected');
    }
    if (status !== 200 || String(result.spreadsheetId || '') !== spreadsheetId
      || Number(result.totalUpdatedCells) !== batch.data.length) throw new Error('uncertain');
  } catch (error) {
    if (error && error.message === 'artist-edit-commit-rejected') throw error;
    throw new Error('artist-edit-commit-unknown');
  }
  return { ok: true };
}

// After a timeout, distinguish an atomically committed batch from one that
// did not commit. Do not guess on mixed data, a changed original, or an
// unexpected status. No cells are changed by this inspection.
function artistCorrectionCommitOutcome_(request, rowsByKind, proposal, status) {
  try {
    validateInterruptedArtistCorrections_(request, rowsByKind, proposal);
    let allBefore = true;
    let allAfter = true;
    let count = 0;
    const check = (row, fields) => {
      Object.keys(fields).forEach((header) => {
        const current = String(row[header] == null ? '' : row[header]);
        allBefore = allBefore && current === fields[header].before;
        allAfter = allAfter && current === fields[header].after;
        count += 1;
      });
    };
    if (proposal.profileChanges) check(request, proposal.profileChanges.fields);
    const kinds = { works: 'ترتيب العمل', certificates: 'ترتيب الشهادة', interviews: 'ترتيب المقابلة', releases: 'ترتيب الإصدار' };
    for (const [kind, header] of Object.entries(kinds)) {
      const items = proposal.existingItemChanges && proposal.existingItemChanges[kind] || [];
      items.forEach((item) => {
        const matches = rowsByKind[kind].filter((row) => row['رقم الطلب'] === request['رقم الطلب'] && String(row[header] || '').trim() === item.order);
        if (matches.length !== 1) throw new Error('artist-edit-correction-conflict');
        check(matches[0], item.fields);
      });
    }
    if (!count) return 'conflict';
    if (status === 'معتمد' && allAfter) return 'committed';
    if (status === 'جارٍ الاعتماد' && allBefore) return 'not-committed';
    return 'conflict';
  } catch (ignored) {
    return 'conflict';
  }
}

// Inspect persisted state after an uncertain atomic request. The caller holds
// the same lock as approval and must not blindly write a status on failure.
function artistCorrectionOutcomeFromSheets_(requestId, changeId, proposal) {
  const request = findRequestRecord_(requestId);
  const edit = readSheet_(TABS.edits, HEADERS.edits).find((row) => row['رقم التعديل'] === changeId && row['رقم الطلب'] === requestId);
  if (!request || !edit || edit['بيانات الملف المقترحة'] !== JSON.stringify(proposal)) return 'conflict';
  const rows = {};
  for (const kind of ['works', 'certificates', 'interviews', 'releases']) rows[kind] = visibleItemsForRequest_(kind, requestId);
  return artistCorrectionCommitOutcome_(request, rows, proposal, edit['الحالة']);
}

function artistEditor_(params) {
  const auth = validateArtistEditToken_(params.requestId, params.token);
  if (!auth.ok) return reply_(params, auth);
  const request = auth.request;
  const works = visibleItemsForRequest_('works', request['رقم الطلب']);
  const certificates = visibleItemsForRequest_('certificates', request['رقم الطلب']);
  const interviews = visibleItemsForRequest_('interviews', request['رقم الطلب']);
  const releases = visibleItemsForRequest_('releases', request['رقم الطلب']);
  const refs = { works: artistItemReferences_('works', works), certificates: artistItemReferences_('certificates', certificates),
    interviews: artistItemReferences_('interviews', interviews), releases: artistItemReferences_('releases', releases) };
  const pendingEdit = readSheet_(TABS.edits, HEADERS.edits).find((edit) => edit['رقم الطلب'] === request['رقم الطلب']
    && ['جارٍ الرفع', 'بانتظار الموافقة', 'جارٍ الاعتماد'].includes(edit['الحالة'])) || null;
  const pendingExhibitions = String(pendingEdit?.['عدد المعارض قبل التعديل'] || '').trim();
  const exhibitionCount = pendingEdit?.['الحالة'] === 'جارٍ الاعتماد' && pendingExhibitions
    ? safeCount_(pendingExhibitions)
    : safeCount_(request['عدد المعارض']);
  return reply_(params, {
    ok: true,
    requestId: request['رقم الطلب'],
    cardNumber: request['رقم البطاقة'] || '',
    profileRevision: artistProfileRevision_(request),
    socialRevision: editTokenHash_(String(request['روابط التواصل'] || '')),
    socialLinksEditable: socialLinksEditable_(request['روابط التواصل']),
    profile: {
      displayName: bilingual_(request['الاسم (عربي)'], request['الاسم (إنجليزي)']),
      city: bilingual_(request['المدينة (عربي)'], request['المدينة (إنجليزي)']),
      specialty: bilingual_(request['التخصص (عربي)'], request['التخصص (إنجليزي)']),
      bio: bilingual_(request['النبذة (عربي)'], request['النبذة (إنجليزي)']),
      exhibitionCount,
      imageAvailable: Boolean(request['صورة الفنان']),
      socials: parseSocials_(request['روابط التواصل'])
    },
    // Authenticated only: preserve originals on the server, never expose Drive URLs.
    existingItems: {
      works: works.map((row, index) => ({ ...refs.works[index], title: bilingual_(row['العنوان (عربي)'], row['العنوان (إنجليزي)']),
        year: String(row['السنة'] || ''), medium: bilingual_(row['الوسيط (عربي)'], row['الوسيط (إنجليزي)']),
        description: bilingual_(row['الوصف (عربي)'], row['الوصف (إنجليزي)']), fileAvailable: Boolean(row['رابط الصورة']) })),
      certificates: certificates.map((row, index) => ({ ...refs.certificates[index], title: bilingual_(row['العنوان (عربي)'], row['العنوان (إنجليزي)']),
        issuer: bilingual_(row['الجهة (عربي)'], row['الجهة (إنجليزي)']), year: String(row['السنة'] || ''), fileAvailable: Boolean(row['رابط الملف']) })),
      interviews: interviews.map((row, index) => ({ ...refs.interviews[index], id: String(row['معرف المقابلة'] || ''),
        title: bilingual_(row['العنوان (عربي)'], row['العنوان (إنجليزي)']), url: String(row['الرابط'] || ''), public: row['النشر للعامة'] === 'نعم' })),
      releases: releases.map((row, index) => ({ ...refs.releases[index], id: String(row['معرف الإصدار'] || ''),
        type: bilingual_(row['النوع (عربي)'], row['النوع (إنجليزي)']), title: bilingual_(row['العنوان (عربي)'], row['العنوان (إنجليزي)']),
        description: bilingual_(row['الوصف (عربي)'], row['الوصف (إنجليزي)']), url: String(row['الرابط'] || ''), public: row['النشر للعامة'] === 'نعم' }))
    },
    counts: { works: works.length, certificates: certificates.length, interviews: interviews.length, releases: releases.length },
    limits: {
      maxNewInterviews: Math.max(0, MAX_OPTIONAL_ITEMS_PER_TYPE - interviews.length),
      maxNewReleases: Math.max(0, MAX_OPTIONAL_ITEMS_PER_TYPE - releases.length)
    },
    pendingEdit: pendingEdit ? {
      changeId: pendingEdit['رقم التعديل'],
      status: pendingEdit['الحالة'],
      submittedAt: pendingEdit['تاريخ الإرسال']
    } : null
  });
}

function artistEditStatus_(params) {
  const auth = validateArtistEditToken_(params.requestId, params.token);
  if (!auth.ok) return reply_(params, auth);
  const changeId = String(params.changeId || '').trim();
  if (!/^[A-Za-z0-9-]{8,80}$/.test(changeId)) return reply_(params, { ok: false, error: 'artist-edit-change-invalid' });
  const edit = readSheet_(TABS.edits, HEADERS.edits).find((row) => row['رقم التعديل'] === changeId
    && row['رقم الطلب'] === auth.request['رقم الطلب']);
  if (!edit) return reply_(params, { ok: true, requestId: auth.request['رقم الطلب'], changeId, status: 'missing' });
  return reply_(params, {
    ok: true,
    requestId: auth.request['رقم الطلب'],
    changeId,
    status: edit['الحالة'],
    expectedWorks: Number(edit['عدد الأعمال الجديدة']) || 0,
    expectedCertificates: Number(edit['عدد الشهادات الجديدة']) || 0,
    expectedInterviews: Number(edit['عدد المقابلات الجديدة']) || 0,
    expectedReleases: Number(edit['عدد الإصدارات الجديدة']) || 0,
    savedWorks: readSheet_(TABS.editWorks, HEADERS.editWorks).filter((item) => item['رقم التعديل'] === changeId).length,
    savedCertificates: readSheet_(TABS.editCertificates, HEADERS.editCertificates).filter((item) => item['رقم التعديل'] === changeId).length,
    savedInterviews: readSheet_(TABS.editInterviews, HEADERS.editInterviews).filter((item) => item['رقم التعديل'] === changeId).length,
    savedReleases: readSheet_(TABS.editReleases, HEADERS.editReleases).filter((item) => item['رقم التعديل'] === changeId).length
  });
}

function cleanEditText_(value, maxLength) {
  return String(value == null ? '' : value).trim()
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, maxLength);
}

function cleanEditBilingual_(value, maxLength) {
  if (typeof value === 'string') {
    const text = cleanEditText_(value, maxLength);
    return { ar: text, en: text };
  }
  const pair = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return { ar: cleanEditText_(pair.ar, maxLength), en: cleanEditText_(pair.en, maxLength) };
}

function cleanInterviewUrl_(value) {
  const text = cleanEditText_(value, 2048);
  if (!text || !/^https:\/\//i.test(text)) return '';
  try {
    if (typeof URL !== 'undefined') {
      const url = new URL(text);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return '';
      return url.href;
    }
  } catch (error) {
    return '';
  }
  const match = text.match(/^https:\/\/([^/?#@]+)(?:[/?#][^\s]*)?$/i);
  return match && match[1] ? text : '';
}

function cleanInterviewItem_(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const title = cleanEditBilingual_(item.title, 180);
  const url = cleanInterviewUrl_(item.url);
  if ((!title.ar && !title.en) || !url) return null;
  return { title, url };
}

function cleanReleaseUrl_(value) {
  const text = cleanEditText_(value, 2048);
  if (!text) return '';
  if (!/^https:\/\//i.test(text)) return null;
  try {
    if (typeof URL !== 'undefined') {
      const url = new URL(text);
      if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
      return url.href;
    }
  } catch (error) {
    return null;
  }
  const match = text.match(/^https:\/\/([^/?#@]+)(?:[/?#][^\s]*)?$/i);
  return match && match[1] ? text : null;
}

function cleanReleaseItem_(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const type = cleanEditBilingual_(item.type, 60);
  const title = cleanEditBilingual_(item.title, 120);
  const description = cleanEditBilingual_(item.description, 300);
  const url = cleanReleaseUrl_(item.url);
  if ((!type.ar && !type.en) || (!title.ar && !title.en) || (!description.ar && !description.en) || url === null) return null;
  return { type, title, description, url };
}

function cleanArtistEditProfile_(value) {
  const profile = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const exhibitionCount = Number(profile.exhibitionCount);
  if (!Number.isSafeInteger(exhibitionCount) || exhibitionCount < 0 || exhibitionCount > 9999) return null;
  return { exhibitionCount };
}

// The artist may withdraw a proposal only while it is waiting for review.
// The same script lock serializes this with admin approval. An approving or
// uncertain commit must never be cancelled here; uploaded rows are retained.
function cancelArtistEdit_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'artist-edit-service-busy' });
  try {
    const requestId = String(body.requestId || '').trim();
    const changeId = String(body.changeId || '').trim();
    const auth = validateArtistEditToken_(requestId, body.token);
    if (!auth.ok) return json_(auth);
    if (!/^[A-Za-z0-9-]{8,80}$/.test(changeId)) return json_({ ok: false, error: 'artist-edit-change-invalid' });
    const sheet = sheet_(TABS.edits, HEADERS.edits);
    const match = sheet.getRange('A:A').createTextFinder(changeId).matchEntireCell(true).findNext();
    if (!match) return json_({ ok: false, error: 'artist-edit-cancel-unavailable' });
    const row = match.getRow();
    if (sheet.getRange(row, 2).getDisplayValue() !== requestId) return json_({ ok: false, error: 'artist-edit-cancel-unavailable' });
    const status = sheet.getRange(row, 4).getDisplayValue();
    if (status === 'ملغي') return json_({ ok: true, requestId, changeId, status: 'cancelled' });
    if (status !== 'بانتظار الموافقة'
      || PropertiesService.getScriptProperties().getProperty('ARTIST_CORRECTION_COMMIT_' + changeId)) {
      return json_({ ok: false, error: 'artist-edit-cancel-unavailable' });
    }
    sheet.getRange(row, 4).setValue('ملغي');
    SpreadsheetApp.flush();
    return json_({ ok: true, requestId, changeId, status: 'cancelled' });
  } catch (error) {
    return json_({ ok: false, error: 'artist-edit-cancel-unavailable' });
  } finally {
    lock.releaseLock();
  }
}

function startArtistEdit_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    const changeId = String(body.changeId || '').trim();
    const auth = validateArtistEditToken_(requestId, body.token);
    if (!auth.ok) return json_(auth);
    if (!/^[A-Za-z0-9-]{8,80}$/.test(changeId)) return json_({ ok: false, error: 'artist-edit-change-invalid' });
    const expectedWorks = Number(body.worksCount ?? 0);
    const expectedCertificates = Number(body.certificatesCount ?? 0);
    const expectedInterviews = Number(body.interviewsCount ?? 0);
    const expectedReleases = Number(body.releasesCount ?? 0);
    if (!Number.isSafeInteger(expectedWorks) || expectedWorks < 0
      || !Number.isSafeInteger(expectedCertificates) || expectedCertificates < 0
      || !Number.isSafeInteger(expectedInterviews) || expectedInterviews < 0 || expectedInterviews > MAX_OPTIONAL_ITEMS_PER_TYPE
      || !Number.isSafeInteger(expectedReleases) || expectedReleases < 0 || expectedReleases > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return json_({ ok: false, error: 'حجم قائمة الأعمال أو الشهادات أو المقابلات أو الإصدارات غير صالح.' });
    }
    const profile = cleanArtistEditProfile_(body.profile);
    if (!profile) return json_({ ok: false, error: 'بيانات الملف أو عدد المعارض غير صالح.' });
    const currentWorks = visibleItemsForRequest_('works', requestId);
    const currentCertificates = visibleItemsForRequest_('certificates', requestId);
    const currentInterviews = visibleItemsForRequest_('interviews', requestId);
    const currentReleases = visibleItemsForRequest_('releases', requestId);
    if (body.profileChanges !== undefined) profile.profileChanges = planArtistProfileChanges_(auth.request, body.profileChanges);
    // Staging only. Approval is deliberately blocked below until review and
    // recoverable application of old-item changes are implemented.
    if (body.existingItemChanges !== undefined) {
      const changes = body.existingItemChanges;
      if (!changes || typeof changes !== 'object' || Array.isArray(changes)
        || Object.keys(changes).some((kind) => !['works', 'certificates', 'interviews', 'releases'].includes(kind))) throw new Error('artist-edit-item-invalid');
      const current = { works: currentWorks, certificates: currentCertificates, interviews: currentInterviews, releases: currentReleases };
      const plans = {};
      ['works', 'certificates', 'interviews', 'releases'].forEach((kind) => {
        plans[kind] = planArtistExistingChanges_(kind, current[kind], changes[kind] === undefined ? [] : changes[kind]);
      });
      if (Object.keys(plans).some((kind) => plans[kind].length)) profile.existingItemChanges = plans;
    }
    const currentExhibitionCount = safeCount_(auth.request['عدد المعارض']);
    if (!Number.isSafeInteger(currentWorks.length + expectedWorks)
      || !Number.isSafeInteger(currentCertificates.length + expectedCertificates)
      || currentInterviews.length + expectedInterviews > MAX_OPTIONAL_ITEMS_PER_TYPE
      || currentReleases.length + expectedReleases > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return json_({ ok: false, error: 'تجاوز عدد المشاركات الإعلامية أو الإصدارات الحد المسموح.' });
    }

    const edits = sheet_(TABS.edits, HEADERS.edits);
    const existing = readSheet_(TABS.edits, HEADERS.edits);
    const proposalJson = JSON.stringify(profile);
    if (proposalJson.length > 45000) throw new Error('artist-edit-proposal-too-large');
    const sameChange = existing.find((edit) => edit['رقم التعديل'] === changeId);
    if (sameChange) {
      if (sameChange['رقم الطلب'] === requestId && sameChange['الحالة'] === 'جارٍ الرفع'
        && sameChange['بيانات الملف المقترحة'] === proposalJson
        && Number(sameChange['عدد الأعمال الجديدة']) === expectedWorks
        && Number(sameChange['عدد الشهادات الجديدة']) === expectedCertificates
        && Number(sameChange['عدد المقابلات الجديدة'] || 0) === expectedInterviews
        && Number(sameChange['عدد الإصدارات الجديدة'] || 0) === expectedReleases) {
        return json_({ ok: true, changeId, duplicate: true, expectedWorks, expectedCertificates, expectedInterviews, expectedReleases });
      }
      return json_({ ok: false, error: 'رقم التعديل مستخدم أو أن بيانات المحاولة اختلفت؛ أعد الإرسال بمعرّف جديد.' });
    }
    const activeEdit = existing.find((edit) => edit['رقم الطلب'] === requestId
      && ['جارٍ الرفع', 'بانتظار الموافقة', 'جارٍ الاعتماد'].includes(edit['الحالة']));
    if (activeEdit && activeEdit['الحالة'] !== 'جارٍ الرفع') {
      return json_({ ok: false, error: 'يوجد تعديل آخر بانتظار مراجعة الإدارة.' });
    }
    if (activeEdit && activeEdit['الحالة'] === 'جارٍ الرفع') {
      /* A previous browser session may have stopped mid-upload. Keep its staged
         rows private, mark it cancelled, and let the artist restart cleanly. */
      const oldRow = edits.getRange('A:A').createTextFinder(activeEdit['رقم التعديل']).matchEntireCell(true).findNext();
      if (oldRow) {
        edits.getRange(oldRow.getRow(), 4).setValue('ملغي');
        edits.getRange(oldRow.getRow(), 10).setValue('استُبدلت محاولة رفع غير مكتملة.');
      }
    }

    edits.appendRow([
      changeId, requestId, new Date(), 'جارٍ الرفع', proposalJson,
      currentWorks.length, currentCertificates.length, expectedWorks, expectedCertificates, '', currentExhibitionCount,
      currentInterviews.length, expectedInterviews, '', currentReleases.length, expectedReleases
    ]);
    SpreadsheetApp.flush();
    return json_({ ok: true, requestId, changeId, expectedWorks, expectedCertificates, expectedInterviews, expectedReleases });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function cleanEditYear_(value) {
  const year = Number(value);
  if (!Number.isSafeInteger(year) || year < 1900 || year > 2100) return '';
  return String(year);
}

function cleanArtistEditItem_(item, kind) {
  const isWork = kind === 'works';
  const title = cleanEditBilingual_(item.title, kind === 'interviews' ? 180 : 120);
  if (!title.ar && !title.en) return null;
  if (kind === 'interviews') {
    const url = cleanInterviewUrl_(item.url);
    return url ? { title, url } : null;
  }
  if (kind === 'releases') {
    const type = cleanEditBilingual_(item.type, 60);
    const description = cleanEditBilingual_(item.description, 300);
    const url = cleanReleaseUrl_(item.url);
    if ((!type.ar && !type.en) || (!description.ar && !description.en) || url === null) return null;
    return { type, title, description, url };
  }
  const year = cleanEditYear_(item.year);
  if (!year) return null;
  if (isWork) {
    const medium = cleanEditBilingual_(item.medium, 120);
    if (!medium.ar && !medium.en) return null;
    return {
      title,
      year,
      medium,
      description: cleanEditBilingual_(item.description, 500)
    };
  }
  const issuer = cleanEditBilingual_(item.issuer, 120);
  if (!issuer.ar && !issuer.en) return null;
  return { title, year, issuer };
}

function appendArtistEditItems_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    const changeId = String(body.changeId || '').trim();
    const kind = String(body.kind || '');
    const items = Array.isArray(body.items) ? body.items : [];
    const auth = validateArtistEditToken_(requestId, body.token);
    if (!auth.ok) return json_(auth);
    if (!/^[A-Za-z0-9-]{8,80}$/.test(changeId) || !['profile', 'works', 'certificates', 'interviews', 'releases'].includes(kind)) {
      return json_({ ok: false, error: 'بيانات دفعة التعديل غير صالحة.' });
    }
    if (!items.length || items.length > MAX_ITEMS_PER_BATCH) return json_({ ok: false, error: 'حجم دفعة الرفع غير صالح.' });
    const edits = sheet_(TABS.edits, HEADERS.edits);
    const foundEdit = edits.getRange('A:A').createTextFinder(changeId).matchEntireCell(true).findNext();
    if (!foundEdit) return json_({ ok: false, error: 'طلب التعديل غير موجود.' });
    const editRow = foundEdit.getRow();
    if (edits.getRange(editRow, 2).getDisplayValue() !== requestId
      || edits.getRange(editRow, 4).getDisplayValue() !== 'جارٍ الرفع') {
      return json_({ ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' });
    }
    if (kind === 'profile') { if (!items[0]?.file) return json_({ ok: false, error: 'الصورة الشخصية مفقودة.' }); const proposal = JSON.parse(edits.getRange(editRow, 5).getDisplayValue() || '{}'); proposal.profileChanges = proposal.profileChanges || {}; proposal.profileChanges.fields = proposal.profileChanges.fields || {}; const previousImage = proposal.profileChanges.fields['صورة الفنان']; proposal.profileChanges.fields['صورة الفنان'] = { before: previousImage?.before || '', after: saveFile_(items[0].file, changeId + '-portrait', folder_(), true) }; edits.getRange(editRow, 5).setValue(JSON.stringify(proposal)); return json_({ ok: true, uploaded: 1 }); } const targetTab = kind === 'works' ? TABS.editWorks : kind === 'certificates' ? TABS.editCertificates
      : kind === 'interviews' ? TABS.editInterviews : TABS.editReleases;
    const targetHeaders = kind === 'works' ? HEADERS.editWorks : kind === 'certificates' ? HEADERS.editCertificates
      : kind === 'interviews' ? HEADERS.editInterviews : HEADERS.editReleases;
    const expectedColumn = kind === 'works' ? 8 : kind === 'certificates' ? 9 : kind === 'interviews' ? 13 : 16;
    const expectedCount = Number(edits.getRange(editRow, expectedColumn).getValue()) || 0;
    const targetSheet = sheet_(targetTab, targetHeaders);
    const orderHeader = kind === 'works' ? 'ترتيب العمل' : kind === 'certificates' ? 'ترتيب الشهادة'
      : kind === 'interviews' ? 'ترتيب المقابلة' : 'ترتيب الإصدار';
    const existingOrders = new Set(readSheet_(targetTab, targetHeaders)
      .filter((row) => row['رقم التعديل'] === changeId)
      .map((row) => Number(row[orderHeader])));
    const incomingOrders = new Set();
    const normalizedItems = new Map();
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return json_({ ok: false, error: 'عنصر ملف غير صالح.' });
      const index = Number(item.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expectedCount) return json_({ ok: false, error: 'ترتيب أحد الملفات غير صالح.' });
      if (incomingOrders.has(index)) return json_({ ok: false, error: 'ترتيب ملف مكرر في دفعة الرفع.' });
      incomingOrders.add(index);
      const normalized = cleanArtistEditItem_(item, kind);
      if (!normalized) return json_({ ok: false, error: 'أكمل عنوان الملف وسنته وبياناته المطلوبة.' });
      normalizedItems.set(index, normalized);
      if (!['interviews', 'releases'].includes(kind) && !existingOrders.has(index + 1)) {
        const file = kind === 'works' ? item.image : item.file;
        if (!file || !file.base64) return json_({ ok: false, error: 'تعذر قراءة أحد الملفات في دفعة الرفع.' });
      }
    }

    const folder = ['works', 'certificates'].includes(kind) ? folder_() : null;
    items.forEach((item) => {
      const index = Number(item.index);
      if (existingOrders.has(index + 1)) return;
      const normalized = normalizedItems.get(index);
      if (kind === 'interviews') {
        targetSheet.appendRow([changeId, requestId, index + 1, normalized.title.ar, normalized.title.en, normalized.url]);
      } else if (kind === 'releases') {
        targetSheet.appendRow([
          changeId, requestId, index + 1,
          normalized.type.ar, normalized.type.en,
          normalized.title.ar, normalized.title.en,
          normalized.description.ar, normalized.description.en, normalized.url
        ]);
      } else if (kind === 'works') {
        const image = saveFile_(item.image, changeId + '-work-' + (index + 1), folder, true);
        targetSheet.appendRow([
          changeId, requestId, index + 1,
          normalized.title.ar, normalized.title.en, normalized.year,
          normalized.medium.ar, normalized.medium.en,
          normalized.description.ar, normalized.description.en, image
        ]);
      } else {
        const file = saveFile_(item.file, changeId + '-cert-' + (index + 1), folder, false);
        targetSheet.appendRow([
          changeId, requestId, index + 1,
          normalized.title.ar, normalized.title.en,
          normalized.issuer.ar, normalized.issuer.en,
          normalized.year, file
        ]);
      }
      existingOrders.add(index + 1);
    });
    SpreadsheetApp.flush();
    return json_({ ok: true, requestId, changeId, kind, saved: items.length });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function editOrdersComplete_(sheetName, headers, changeId, orderHeader, expected) {
  const orders = readSheet_(sheetName, headers)
    .filter((item) => item['رقم التعديل'] === changeId)
    .map((item) => Number(item[orderHeader]));
  if (orders.length !== expected) return false;
  const unique = new Set(orders);
  return unique.size === expected
    && orders.every((order) => Number.isSafeInteger(order) && order >= 1 && order <= expected);
}

function completeArtistEdit_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    const changeId = String(body.changeId || '').trim();
    const auth = validateArtistEditToken_(requestId, body.token);
    if (!auth.ok) return json_(auth);
    const edits = sheet_(TABS.edits, HEADERS.edits);
    const found = edits.getRange('A:A').createTextFinder(changeId).matchEntireCell(true).findNext();
    if (!found) return json_({ ok: false, error: 'طلب التعديل غير موجود.' });
    const row = found.getRow();
    if (edits.getRange(row, 2).getDisplayValue() !== requestId
      || edits.getRange(row, 4).getDisplayValue() !== 'جارٍ الرفع') {
      return json_({ ok: false, error: 'طلب التعديل ليس في حالة رفع الملفات.' });
    }
    if (edits.getRange(row, 5).getDisplayValue().includes('__profile_image_pending__')) return json_({ ok: false, error: 'لم يكتمل رفع الصورة الشخصية.' }); const expectedWorks = Number(edits.getRange(row, 8).getValue()) || 0;
    const expectedCertificates = Number(edits.getRange(row, 9).getValue()) || 0;
    const expectedInterviews = Number(edits.getRange(row, 13).getValue()) || 0;
    const expectedReleases = Number(edits.getRange(row, 16).getValue()) || 0;
    const savedWorks = readSheet_(TABS.editWorks, HEADERS.editWorks).filter((item) => item['رقم التعديل'] === changeId).length;
    const savedCertificates = readSheet_(TABS.editCertificates, HEADERS.editCertificates).filter((item) => item['رقم التعديل'] === changeId).length;
    const savedInterviews = readSheet_(TABS.editInterviews, HEADERS.editInterviews).filter((item) => item['رقم التعديل'] === changeId).length;
    const savedReleases = readSheet_(TABS.editReleases, HEADERS.editReleases).filter((item) => item['رقم التعديل'] === changeId).length;
    const completeWorks = editOrdersComplete_(TABS.editWorks, HEADERS.editWorks, changeId, 'ترتيب العمل', expectedWorks);
    const completeCertificates = editOrdersComplete_(TABS.editCertificates, HEADERS.editCertificates, changeId, 'ترتيب الشهادة', expectedCertificates);
    const completeInterviews = editOrdersComplete_(TABS.editInterviews, HEADERS.editInterviews, changeId, 'ترتيب المقابلة', expectedInterviews);
    const completeReleases = editOrdersComplete_(TABS.editReleases, HEADERS.editReleases, changeId, 'ترتيب الإصدار', expectedReleases);
    if (!completeWorks || !completeCertificates || !completeInterviews || !completeReleases) {
      return json_({ ok: false, error: `لم يكتمل رفع التعديل (${savedWorks}/${expectedWorks} عمل، ${savedCertificates}/${expectedCertificates} شهادة، ${savedInterviews}/${expectedInterviews} مقابلة، ${savedReleases}/${expectedReleases} إصدار).` });
    }
    edits.getRange(row, 4).setValue('بانتظار الموافقة');
    SpreadsheetApp.flush();
    return json_({ ok: true, requestId, changeId, status: 'pending', savedWorks, savedCertificates, savedInterviews, savedReleases });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function artistEditInterviewSelection_(changeId, params, editValues, status) {
  const staged = readSheet_(TABS.editInterviews, HEADERS.editInterviews)
    .filter((row) => row['رقم التعديل'] === changeId)
    .sort((a, b) => (Number(a['ترتيب المقابلة']) || 0) - (Number(b['ترتيب المقابلة']) || 0));
  const count = staged.length;
  const normalize = (value) => {
    const selection = String(value || '');
    if (!/^[01]*$/.test(selection) || selection.length > count || selection.length > MAX_OPTIONAL_ITEMS_PER_TYPE) return null;
    return selection.padEnd(count, '0');
  };
  if (Object.prototype.hasOwnProperty.call(params, 'publishInterviewSelection')) {
    const selection = normalize(params.publishInterviewSelection);
    return selection === null
      ? { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' }
      : { ok: true, value: selection };
  }
  if (Object.prototype.hasOwnProperty.call(params, 'publishInterviewIds')) {
    let ids;
    try { ids = JSON.parse(String(params.publishInterviewIds || '[]')); } catch (error) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string') || new Set(ids).size !== ids.length) {
      return { ok: false, error: 'قائمة المقابلات المراد نشرها غير صالحة.' };
    }
    const known = new Map(staged.map((row, index) => [
      String(changeId) + '-interview-' + String(Number(row['ترتيب المقابلة']) || index + 1), index
    ]));
    if (ids.some((id) => !known.has(id))) return { ok: false, error: 'إحدى المقابلات المحددة لا تتبع هذا التعديل.' };
    const bits = Array(count).fill('0');
    ids.forEach((id) => { bits[known.get(id)] = '1'; });
    return { ok: true, value: bits.join('') };
  }
  if (status === 'جارٍ الاعتماد') {
    const saved = normalize(editValues[HEADERS.edits.indexOf('اختيار نشر المقابلات')]);
    if (saved !== null) return { ok: true, value: saved };
  }
  return { ok: true, value: '0'.repeat(count) };
}

function setInterviewPublicationForSource_(requestId, source, isPublic) {
  const sheet = sheet_(TABS.interviews, HEADERS.interviews);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const requestIndex = HEADERS.interviews.indexOf('رقم الطلب');
  const publicIndex = HEADERS.interviews.indexOf('النشر للعامة');
  const sourceIndex = HEADERS.interviews.indexOf('مصدر التعديل');
  const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.interviews.length).getDisplayValues();
  rows.forEach((row, index) => {
    if (row[requestIndex] === requestId && row[sourceIndex] === source) {
      sheet.getRange(index + 2, publicIndex + 1).setValue(isPublic ? 'نعم' : 'لا');
    }
  });
}

function reviewArtistEdit_(params) {
  const expected = adminKey_();
  if (!expected) return reply_(params, { ok: false, error: 'admin-key-missing' });
  if (String(params.key || '') !== expected) return reply_(params, { ok: false, error: 'admin-key-invalid' });
  const changeId = String(params.changeId || '').trim();
  const decision = String(params.decision || '').trim();
  if (!changeId || !['approve', 'reject'].includes(decision)) return reply_(params, { ok: false, error: 'قرار التعديل غير صالح.' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply_(params, { ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  let snapshot = null;
  let requestSheet = null;
  let requestRow = 0;
  let editSheet = null;
  let editRow = 0;
  let approvalStarted = false;
  let correctionCommitAttempted = false;
  let storedProposal = null;
  let correctionRequestId = '';
  try {
    editSheet = sheet_(TABS.edits, HEADERS.edits);
    const found = editSheet.getRange('A:A').createTextFinder(changeId).matchEntireCell(true).findNext();
    if (!found) return reply_(params, { ok: false, error: 'طلب التعديل غير موجود.' });
    editRow = found.getRow();
    const editValues = editSheet.getRange(editRow, 1, 1, HEADERS.edits.length).getDisplayValues()[0];
    const status = String(editValues[3] || '');
    if (decision === 'reject') {
      if (status !== 'بانتظار الموافقة') return reply_(params, { ok: false, error: 'طلب التعديل ليس بانتظار الموافقة.' });
      editSheet.getRange(editRow, 4).setValue('مرفوض');
      editSheet.getRange(editRow, 10).setValue(cleanEditText_(params.note, 600));
      SpreadsheetApp.flush();
      return reply_(params, { ok: true, changeId, status: 'rejected' });
    }
    storedProposal = JSON.parse(editValues[HEADERS.edits.indexOf('بيانات الملف المقترحة')] || '{}');
    const hasCorrections = Boolean(storedProposal.existingItemChanges || storedProposal.profileChanges);
    correctionRequestId = String(editValues[1] || '');
    if (status === 'معتمد' && hasCorrections && artistCorrectionExperimentEnabled_()) {
      const outcome = artistCorrectionOutcomeFromSheets_(correctionRequestId, changeId, storedProposal);
      return reply_(params, outcome === 'committed'
        ? { ok: true, changeId, requestId: correctionRequestId, status: 'approved' }
        : { ok: false, error: 'artist-edit-correction-conflict' });
    }
    if (!['بانتظار الموافقة', 'جارٍ الاعتماد'].includes(status)) {
      return reply_(params, { ok: false, error: 'طلب التعديل ليس بانتظار الموافقة.' });
    }
    if (hasCorrections && !artistCorrectionExperimentEnabled_()) return reply_(params, { ok: false, error: 'artist-edit-corrections-not-ready' });
    const hasSocialCorrection = Boolean(storedProposal.profileChanges?.fields && Object.prototype.hasOwnProperty.call(storedProposal.profileChanges.fields, 'روابط التواصل'));
    if (hasCorrections && String(params.correctionReviewVersion || '') !== (hasSocialCorrection ? '2' : '1')) {
      // An old dashboard cannot show the before/after fields and must never
      // silently approve corrections the administrator has not reviewed.
      return reply_(params, { ok: false, error: 'artist-edit-review-outdated' });
    }
    const correctionAttemptKey = 'ARTIST_CORRECTION_COMMIT_' + changeId;
    if (hasCorrections && PropertiesService.getScriptProperties().getProperty(correctionAttemptKey)) {
      // A prior request may still be executing remotely. Retrying could later
      // overwrite a newer approval; keep it blocked for administrative review.
      return reply_(params, { ok: false, error: 'artist-edit-commit-unknown' });
    }
    const interviewSelection = artistEditInterviewSelection_(changeId, params, editValues, status);
    if (!interviewSelection.ok) return reply_(params, { ok: false, error: interviewSelection.error });
    editValues[HEADERS.edits.indexOf('اختيار نشر المقابلات')] = interviewSelection.value;
    editSheet.getRange(editRow, HEADERS.edits.indexOf('اختيار نشر المقابلات') + 1).setValue(interviewSelection.value);

    const requestId = String(editValues[1] || '');
    requestSheet = sheet_(TABS.requests, HEADERS.requests);
    requestRow = findRequestRowNumber_(requestId);
    if (!requestRow || requestSheet.getRange(requestRow, 3).getDisplayValue() !== 'معتمد') {
      return reply_(params, { ok: false, error: 'ملف الفنان غير معتمد أو غير موجود.' });
    }
    const liveSnapshot = {
      works: requestSheet.getRange(requestRow, 16).getValue(),
      certificates: requestSheet.getRange(requestRow, 17).getValue(),
      exhibitions: requestSheet.getRange(requestRow, 20).getValue(),
      interviews: requestSheet.getRange(requestRow, 23).getValue(),
      releases: requestSheet.getRange(requestRow, 24).getValue()
    };
    const savedCount = (value) => {
      const count = Number(String(value == null ? '' : value).trim());
      return Number.isSafeInteger(count) && count >= 0 ? count : null;
    };
    snapshot = status === 'جارٍ الاعتماد' ? {
      works: savedCount(editValues[5]) ?? liveSnapshot.works,
      certificates: savedCount(editValues[6]) ?? liveSnapshot.certificates,
      exhibitions: savedCount(editValues[10]) ?? liveSnapshot.exhibitions,
      interviews: savedCount(editValues[11]) ?? liveSnapshot.interviews,
      releases: savedCount(editValues[14]) ?? liveSnapshot.releases
    } : liveSnapshot;
    approvalStarted = true;
    editSheet.getRange(editRow, 4).setValue('جارٍ الاعتماد');
    editSheet.getRange(editRow, 10).setValue(cleanEditText_(params.note, 600));
    SpreadsheetApp.flush();
    if (hasCorrections) prepareArtistCorrectionCommit_(requestId, changeId, requestRow, editRow, storedProposal);
    const counts = applyArtistEdit_(changeId, requestId, requestRow, editValues, requestSheet, hasCorrections);
    if (hasCorrections) {
      const batch = prepareArtistCorrectionCommit_(requestId, changeId, requestRow, editRow, storedProposal, counts);
      // Write a durable marker before sending. Even if execution is terminated
      // at the worst point, another request cannot issue an unsafe duplicate.
      PropertiesService.getScriptProperties().setProperty(correctionAttemptKey, '1');
      correctionCommitAttempted = true;
      commitArtistCorrectionBatch_(batch);
      try { PropertiesService.getScriptProperties().deleteProperty(correctionAttemptKey); } catch (ignored) { /* Approved status remains authoritative. */ }
    } else {
      editSheet.getRange(editRow, 4).setValue('معتمد');
      SpreadsheetApp.flush();
    }
    return reply_(params, { ok: true, changeId, requestId, status: 'approved' });
  } catch (error) {
    if (correctionCommitAttempted && error && error.message === 'artist-edit-commit-rejected') {
      // Only an explicit Sheets API rejection proves no remote write is still
      // possible. Clear the marker before the ordinary rollback; if this
      // fails, retain the conservative unknown state instead.
      try {
        PropertiesService.getScriptProperties().deleteProperty('ARTIST_CORRECTION_COMMIT_' + changeId);
        correctionCommitAttempted = false;
      } catch (ignored) { /* Preserve the durable marker. */ }
    }
    if (correctionCommitAttempted) {
      // A timeout is ambiguous, even if a read still shows the old values: a
      // remote request might complete later. Never undo or reset its status.
      try {
        if (artistCorrectionOutcomeFromSheets_(correctionRequestId, changeId, storedProposal) === 'committed') {
          return reply_(params, { ok: true, changeId, requestId: correctionRequestId, status: 'approved' });
        }
      } catch (ignored) { /* Keep the saved state for a later safe retry. */ }
      return reply_(params, { ok: false, error: 'artist-edit-commit-unknown' });
    }
    if (approvalStarted && editSheet && editRow) {
      try {
        /* Keep staged rows private while rolling back any partial profile writes. */
        editSheet.getRange(editRow, 4).setValue('جارٍ الاعتماد');
        SpreadsheetApp.flush();
        if (snapshot && requestSheet && requestRow) {
          requestSheet.getRange(requestRow, 16).setValue(snapshot.works);
          requestSheet.getRange(requestRow, 17).setValue(snapshot.certificates);
          requestSheet.getRange(requestRow, 20).setValue(snapshot.exhibitions);
          requestSheet.getRange(requestRow, 23).setValue(snapshot.interviews);
          requestSheet.getRange(requestRow, 24).setValue(snapshot.releases);
          SpreadsheetApp.flush();
        }
        editSheet.getRange(editRow, 4).setValue('بانتظار الموافقة');
        SpreadsheetApp.flush();
      } catch (recoveryError) {
        /* Keep it visible as recoverable: the admin UI offers an approval retry. */
        try {
          editSheet.getRange(editRow, 4).setValue('جارٍ الاعتماد');
          SpreadsheetApp.flush();
        } catch (statusError) {
          /* If Sheets is unavailable, a later dashboard read will reveal the saved state. */
        }
      }
    }
    return reply_(params, { ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function applyArtistEdit_(changeId, requestId, requestRow, editValues, requestSheet, deferCounts) {
  const edit = HEADERS.edits.reduce((record, header, index) => {
    record[header] = String(editValues[index] || '').trim();
    return record;
  }, {});
  const proposal = JSON.parse(edit['بيانات الملف المقترحة'] || '{}');
  const profile = cleanArtistEditProfile_(proposal);
  if (!profile) throw new Error('بيانات الملف المقترحة غير صالحة.');
  const accountIsActive = requestAccountIsActive_(findRequestRecord_(requestId));

  const workBase = Number(edit['عدد الأعمال الحالية']) || 0;
  const certificateBase = Number(edit['عدد الشهادات الحالية']) || 0;
  const interviewBase = Number(edit['عدد المقابلات الحالية']) || 0;
  const releaseBase = Number(edit['عدد الإصدارات الحالية']) || 0;
  const expectedInterviews = Number(edit['عدد المقابلات الجديدة']) || 0;
  const expectedReleases = Number(edit['عدد الإصدارات الجديدة']) || 0;
  const publishInterviewSelection = String(edit['اختيار نشر المقابلات'] || '');
  if (!/^[01]*$/.test(publishInterviewSelection) || publishInterviewSelection.length > expectedInterviews) {
    throw new Error('قائمة المقابلات المحددة للنشر غير صالحة.');
  }
  if (visibleItemsForRequest_('works', requestId).length !== workBase
    || visibleItemsForRequest_('certificates', requestId).length !== certificateBase
    || visibleItemsForRequest_('interviews', requestId).length !== interviewBase
    || visibleItemsForRequest_('releases', requestId).length !== releaseBase) {
    throw new Error('تغير عدد الأعمال أو الشهادات أو المقابلات أو الإصدارات منذ إرسال التعديل؛ أعد المراجعة قبل الاعتماد.');
  }
  const existingWorks = readSheet_(TABS.works, HEADERS.works).filter((row) => row['رقم الطلب'] === requestId);
  const existingCertificates = readSheet_(TABS.certificates, HEADERS.certificates).filter((row) => row['رقم الطلب'] === requestId);
  const existingInterviews = readSheet_(TABS.interviews, HEADERS.interviews).filter((row) => row['رقم الطلب'] === requestId);
  const existingReleases = readSheet_(TABS.releases, HEADERS.releases).filter((row) => row['رقم الطلب'] === requestId);
  const workMarkers = new Set(existingWorks.map((row) => row['مصدر التعديل']).filter(Boolean));
  const certificateMarkers = new Set(existingCertificates.map((row) => row['مصدر التعديل']).filter(Boolean));
  const interviewMarkers = new Set(existingInterviews.map((row) => row['مصدر التعديل']).filter(Boolean));
  const releaseMarkers = new Set(existingReleases.map((row) => row['مصدر التعديل']).filter(Boolean));
  const interviewBaseOrder = existingInterviews.reduce((max, row) => {
    if (String(row['مصدر التعديل'] || '').startsWith(changeId + ':')) return max;
    return Math.max(max, Number(row['ترتيب المقابلة']) || 0);
  }, 0);
  const releaseBaseOrder = existingReleases.reduce((max, row) => {
    if (String(row['مصدر التعديل'] || '').startsWith(changeId + ':')) return max;
    return Math.max(max, Number(row['ترتيب الإصدار']) || 0);
  }, 0);
  const proposedWorks = readSheet_(TABS.editWorks, HEADERS.editWorks)
    .filter((row) => row['رقم التعديل'] === changeId)
    .sort((a, b) => Number(a['ترتيب العمل']) - Number(b['ترتيب العمل']));
  const proposedCertificates = readSheet_(TABS.editCertificates, HEADERS.editCertificates)
    .filter((row) => row['رقم التعديل'] === changeId)
    .sort((a, b) => Number(a['ترتيب الشهادة']) - Number(b['ترتيب الشهادة']));
  const proposedInterviews = readSheet_(TABS.editInterviews, HEADERS.editInterviews)
    .filter((row) => row['رقم التعديل'] === changeId)
    .sort((a, b) => Number(a['ترتيب المقابلة']) - Number(b['ترتيب المقابلة']));
  const proposedReleases = readSheet_(TABS.editReleases, HEADERS.editReleases)
    .filter((row) => row['رقم التعديل'] === changeId)
    .sort((a, b) => Number(a['ترتيب الإصدار']) - Number(b['ترتيب الإصدار']));
  if (!editOrdersComplete_(TABS.editInterviews, HEADERS.editInterviews, changeId, 'ترتيب المقابلة', expectedInterviews)) {
    throw new Error('لم يكتمل رفع روابط المقابلات المقترحة.');
  }
  if (!editOrdersComplete_(TABS.editReleases, HEADERS.editReleases, changeId, 'ترتيب الإصدار', expectedReleases)) {
    throw new Error('لم يكتمل رفع الإصدارات المقترحة.');
  }

  const worksSheet = sheet_(TABS.works, HEADERS.works);
  proposedWorks.forEach((work) => {
    const index = Number(work['ترتيب العمل']) || 0;
    const marker = changeId + ':' + index;
    if (!workMarkers.has(marker)) {
      worksSheet.appendRow([
        requestId, workBase + index,
        work['العنوان (عربي)'], work['العنوان (إنجليزي)'], work['السنة'],
        work['الوسيط (عربي)'], work['الوسيط (إنجليزي)'],
        work['الوصف (عربي)'], work['الوصف (إنجليزي)'], work['رابط الصورة'], marker
      ]);
      workMarkers.add(marker);
    }
    /* Also retry sharing if a previous admin approval stopped mid-flight. */
    if (accountIsActive) shareDriveFile_(work['رابط الصورة']);
  });

  const certificatesSheet = sheet_(TABS.certificates, HEADERS.certificates);
  proposedCertificates.forEach((certificate) => {
    const index = Number(certificate['ترتيب الشهادة']) || 0;
    const marker = changeId + ':' + index;
    if (certificateMarkers.has(marker)) return;
    certificatesSheet.appendRow([
      requestId, certificateBase + index,
      certificate['العنوان (عربي)'], certificate['العنوان (إنجليزي)'],
      certificate['الجهة (عربي)'], certificate['الجهة (إنجليزي)'],
      certificate['السنة'], certificate['رابط الملف'], marker
    ]);
    certificateMarkers.add(marker);
  });

  const interviewsSheet = sheet_(TABS.interviews, HEADERS.interviews);
  proposedInterviews.forEach((interview) => {
    const index = Number(interview['ترتيب المقابلة']) || 0;
    const marker = changeId + ':' + index;
    const isPublic = publishInterviewSelection.charAt(index - 1) === '1';
    if (interviewMarkers.has(marker)) {
      setInterviewPublicationForSource_(requestId, marker, isPublic);
      return;
    }
    interviewsSheet.appendRow([
      requestId, interviewBaseOrder + index, interviewId_(requestId, interviewBaseOrder + index - 1),
      interview['العنوان (عربي)'], interview['العنوان (إنجليزي)'], interview['الرابط'], isPublic ? 'نعم' : 'لا', marker
    ]);
    interviewMarkers.add(marker);
  });

  const releasesSheet = sheet_(TABS.releases, HEADERS.releases);
  proposedReleases.forEach((release) => {
    const index = Number(release['ترتيب الإصدار']) || 0;
    const marker = changeId + ':' + index;
    if (releaseMarkers.has(marker)) return;
    const absoluteOrder = releaseBaseOrder + index;
    releasesSheet.appendRow([
      requestId, absoluteOrder, releaseId_(requestId, absoluteOrder - 1),
      release['النوع (عربي)'], release['النوع (إنجليزي)'],
      release['العنوان (عربي)'], release['العنوان (إنجليزي)'],
      release['الوصف (عربي)'], release['الوصف (إنجليزي)'],
      release['الرابط'], 'نعم', marker
    ]);
    releaseMarkers.add(marker);
  });

  const counts = {
    'عدد الأعمال': workBase + proposedWorks.length,
    'عدد الشهادات': certificateBase + proposedCertificates.length,
    'عدد المعارض': profile.exhibitionCount,
    'عدد المقابلات': interviewBase + proposedInterviews.length,
    'عدد الإصدارات': releaseBase + proposedReleases.length
  };
  // For corrections, counts and the approval status must become visible in
  // the same atomic batch. A timeout must not leak an unapproved count.
  if (!deferCounts) {
    Object.keys(counts).forEach((header) => requestSheet.getRange(requestRow, HEADERS.requests.indexOf(header) + 1).setValue(counts[header]));
  }
  SpreadsheetApp.flush();
  return counts;
}

function bilingual_(arabic, english) {
  return { ar: String(arabic || '').trim(), en: String(english || '').trim() };
}

function safeCount_(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : 0;
}

function normalizeIsoTimestamp_(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function todayDateKey_() {
  const spreadsheet = spreadsheet_();
  const timeZone = spreadsheet && typeof spreadsheet.getSpreadsheetTimeZone === 'function'
    ? spreadsheet.getSpreadsheetTimeZone() : 'UTC';
  return Utilities.formatDate(new Date(), timeZone || 'UTC', 'yyyy-MM-dd');
}

function expiryDateKey_(value) {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) return Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
  const text = String(value).trim();
  if (ISO_DATE_PATTERN.test(text)) {
    const date = new Date(text + 'T00:00:00.000Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : '';
  }
  const normalized = normalizeIsoTimestamp_(text);
  return normalized ? normalized.slice(0, 10) : '';
}

function requestIsExpired_(row, today) {
  const explicitExpiry = expiryDateKey_(row['تاريخ انتهاء الصلاحية']);
  const expiry = explicitExpiry || (row['تاريخ الاعتماد'] ? addOneCalendarYear_(row['تاريخ الاعتماد']).slice(0, 10) : '');
  return Boolean(expiry && expiry <= today);
}

function addOneCalendarYear_(value) {
  const normalized = normalizeIsoTimestamp_(value);
  if (!normalized) return '';
  const source = new Date(normalized);
  const year = source.getUTCFullYear() + 1;
  const month = source.getUTCMonth();
  const day = source.getUTCDate();
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    year,
    month,
    Math.min(day, lastDayOfTargetMonth),
    source.getUTCHours(),
    source.getUTCMinutes(),
    source.getUTCSeconds(),
    source.getUTCMilliseconds()
  )).toISOString();
}

function cleanPublicSocials_(value) {
  const allowed = new Set(['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website', 'store', 'whatsapp', 'email']);
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap((item) => {
    const platform = String(item && item.platform || '').trim().toLowerCase();
    if (!item || !allowed.has(platform)) return [];
    const raw = cleanEditText_(item.url, 240);
    if (platform === 'email') {
      const email = cleanApplicationDraftEmail_(raw.replace(/^mailto:/i, ''));
      return email ? [{ platform, url: 'mailto:' + email }] : [];
    }
    const url = cleanInterviewUrl_(raw);
    if (!url) return [];
    if (platform === 'whatsapp' && !/^https:\/\/wa\.me\/\d{7,15}\/?$/i.test(url)) return [];
    return [{ platform, url }];
  });
}

// Refuse to replace ambiguous legacy content: never silently drop unknown,
// duplicate or invalid rows when the artist edits a known platform.
function socialLinksEditable_(value) {
  const text = String(value || '').trim();
  if (!text) return true;
  const lines = text.split(/\r?\n/);
  if (lines.length > 12) return false;
  const rows = lines.map((line) => {
    const at = line.indexOf(':');
    return at < 1 ? null : { platform: line.slice(0, at).trim().toLowerCase(), url: line.slice(at + 1).trim() };
  });
  if (rows.some((row) => !row || !row.url || row.url.length > 240 || cleanEditText_(row.url, 240) !== row.url)
    || new Set(rows.map((row) => row.platform)).size !== rows.length) return false;
  return cleanPublicSocials_(rows).length === rows.length;
}

function parseSocials_(value) {
  const parsed = String(value || '').split(/\r?\n/).map((line) => {
    const separator = line.indexOf(':');
    if (separator < 0) return { platform: line.trim(), url: '' };
    return {
      platform: line.slice(0, separator).trim().toLowerCase(),
      url: line.slice(separator + 1).trim()
    };
  }).filter((item) => item.url);
  return cleanPublicSocials_(parsed);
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
   Public profiles include certificate details and only explicitly supplied
   public social/contact links; application email and private mobile stay hidden. */
function publishRequestFiles_(requestId, sheet, row) {
  const values = sheet.getRange(row, 1, 1, HEADERS.requests.length).getDisplayValues()[0];
  const accountStatusIndex = HEADERS.requests.indexOf('حالة الحساب');
  if (!requestAccountIsActive_({ 'حالة الحساب': values[accountStatusIndex] })) return;
  shareDriveFile_(values[14]);
  readSheet_(TABS.works, HEADERS.works)
    .filter((work) => work['رقم الطلب'] === requestId)
    .forEach((work) => shareDriveFile_(work['رابط الصورة']));
}

function shareDriveFile_(url) {
  return setDriveFileAccess_(url, true);
}

function setDriveFileAccess_(url, publicAccess) {
  return setDriveFileAccessById_(driveId_(url), publicAccess);
}

function setDriveFileAccessById_(id, publicAccess) {
  if (!id) return true;
  try {
    DriveApp.getFileById(id).setSharing(
      publicAccess ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE,
      publicAccess ? DriveApp.Permission.VIEW : DriveApp.Permission.NONE
    );
    return true;
  } catch (error) {
    /* The caller reports permission failures; the sheet itself remains authoritative. */
    return false;
  }
}

function nextCardNumber_(sheet) {
  const lastRow = sheet.getLastRow();
  let highest = 0;
  if (lastRow > 1) {
    sheet.getRange(2, 19, lastRow - 1, 1).getDisplayValues().forEach(([value]) => {
      const match = String(value || '').trim().match(/^AM-AP-(\d+)$/i);
      if (match) highest = Math.max(highest, parseInt(match[1], 10));
    });
  }
  return 'AM-AP-' + String(highest + 1).padStart(4, '0');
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
  if (body.action === 'artist-login-request') return requestArtistLogin_(body);
  if (String(body.action || '').startsWith('application-draft-') && !applicationDraftsEnabled_()) {
    return json_({ ok: false, error: 'application-draft-service-unavailable' });
  }
  if (body.action === 'application-draft-start') return startApplicationDraft_(body);
  if (body.action === 'application-draft-append') return appendApplicationDraftFiles_(body);
  if (body.action === 'application-draft-complete') return completeApplicationDraft_(body);
  if (body.action === 'application-draft-delete') return deleteApplicationDraft_(body);
  if (body.action === 'start') return startApplication_(body);
  if (body.action === 'append') return appendApplicationItems_(body);
  if (body.action === 'complete') return completeApplication_(body);
  if (body.action === 'artist-edit-cancel') return cancelArtistEdit_(body);
  if (body.action === 'artist-edit-start') return startArtistEdit_(body);
  if (body.action === 'artist-edit-append') return appendArtistEditItems_(body);
  if (body.action === 'artist-edit-complete') return completeArtistEdit_(body);
  return submitLegacyApplication_(body);
}

function validApplicationDraftId_(value) {
  return /^DRAFT-[A-F0-9]{32}$/.test(String(value || '').trim());
}

function validApplicationDraftToken_(value) {
  return /^[A-Fa-f0-9]{64}$/.test(String(value || '').trim());
}

function cleanApplicationDraftEmail_(value) {
  const email = cleanEditText_(String(value || '')
    .replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, ''), 140)
    .toLowerCase();
  const parts = email.split('@');
  if (parts.length !== 2 || email.length > 140) return '';
  const [local, domain] = parts;
  if (!local || local.length > 64 || !/^[a-z0-9.!#$%&'*+\/?=^_`{|}~%-]+$/.test(local)
    || /\s/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return '';
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some((label) => label.length > 63
    || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) return '';
  return email;
}

function cleanApplicationDraftData_(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const profile = value.profile && typeof value.profile === 'object' && !Array.isArray(value.profile) ? value.profile : {};
  const contact = value.contact && typeof value.contact === 'object' && !Array.isArray(value.contact) ? value.contact : {};
  const socials = cleanPublicSocials_(profile.socials);
  const cleanItems = (items, fields) => {
    if (!Array.isArray(items)) return null;
    return items.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const cleaned = {};
      fields.forEach(([name, maxLength, localized]) => {
        cleaned[name] = localized ? cleanEditBilingual_(item[name], maxLength) : cleanEditText_(item[name], maxLength);
      });
      return cleaned;
    });
  };
  const works = cleanItems(value.works, [['title', 100, true], ['year', 4, false], ['medium', 100, true], ['description', 300, true]]);
  const certificates = cleanItems(value.certificates, [['title', 100, true], ['issuer', 100, true], ['year', 4, false]]);
  const interviews = cleanItems(value.interviews, [['title', 180, true], ['url', 2048, false]]);
  const releases = cleanItems(value.releases, [['type', 60, true], ['title', 120, true], ['description', 300, true], ['url', 2048, false]]);
  if (!works || !certificates || !interviews || !releases
    || interviews.length > MAX_OPTIONAL_ITEMS_PER_TYPE || releases.length > MAX_OPTIONAL_ITEMS_PER_TYPE
    || works.some((item) => !item) || certificates.some((item) => !item)
    || interviews.some((item) => !item) || releases.some((item) => !item)) return null;
  const exhibitionCount = Number(profile.exhibitionCount);
  return {
    language: value.language === 'en' ? 'en' : 'ar',
    profile: {
      displayName: cleanEditBilingual_(profile.displayName, 90),
      city: cleanEditBilingual_(profile.city, 70),
      specialty: cleanEditBilingual_(profile.specialty, 100),
      bio: cleanEditBilingual_(profile.bio, 900),
      exhibitionCount: Number.isSafeInteger(exhibitionCount) && exhibitionCount >= 0 && exhibitionCount <= 9999 ? exhibitionCount : 0,
      socials
    },
    contact: {
      email: cleanApplicationDraftEmail_(contact.email),
      phone: cleanEditText_(contact.phone, 30)
    },
    works,
    certificates,
    interviews,
    releases
  };
}

function applicationDraftFolder_() {
  const existing = DriveApp.getFoldersByName(APPLICATION_DRAFT_FOLDER_NAME);
  return existing.hasNext() ? existing.next() : DriveApp.createFolder(APPLICATION_DRAFT_FOLDER_NAME);
}

function createApplicationDraftStage_() {
  const root = applicationDraftFolder_();
  const folder = root.createFolder('draft-' + Utilities.getUuid());
  const fileRefs = {
    profile: null,
    works: [],
    certificates: []
  };
  return { folder, fileRefs };
}

function applicationDraftRow_(draftId) {
  if (!validApplicationDraftId_(draftId)) return null;
  const drafts = sheet_(TABS.drafts, HEADERS.drafts);
  const found = drafts.getRange('A:A').createTextFinder(String(draftId).trim()).matchEntireCell(true).findNext();
  return found ? { sheet: drafts, row: found.getRow() } : null;
}

function applicationDraftMetadata_(fileId) {
  if (!fileId) throw new Error('application-draft-metadata-missing');
  const raw = DriveApp.getFileById(String(fileId)).getBlob().getDataAsString('UTF-8');
  const metadata = JSON.parse(raw);
  if (!metadata || metadata.schemaVersion !== 1 || !metadata.data || !metadata.files) {
    throw new Error('application-draft-metadata-invalid');
  }
  return metadata;
}

function applicationDraftExpiresAt_(date = new Date()) {
  return new Date(date.getTime() + APPLICATION_DRAFT_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function trashApplicationDraftFolder_(folderId) {
  if (!folderId) return;
  try { DriveApp.getFolderById(String(folderId)).setTrashed(true); } catch (error) { /* Best-effort cleanup. */ }
}

function expireApplicationDraftRow_(sheet, row) {
  const folderId = sheet.getRange(row, 8).getDisplayValue();
  const stageFolderId = sheet.getRange(row, 10).getDisplayValue();
  const tokenHash = sheet.getRange(row, 3).getDisplayValue();
  trashApplicationDraftFolder_(folderId);
  if (stageFolderId !== folderId) trashApplicationDraftFolder_(stageFolderId);
  sheet.getRange(row, 2, 1, 13).setValues([[
    '', tokenHash, sheet.getRange(row, 4).getValue(), '', '', 'منتهي', '', '', '', '', 0, '', ''
  ]]);
  sheet.getRange(row, HEADERS.drafts.indexOf('رابط الاستعادة (سري)') + 1).clearContent();
}

function cleanupExpiredApplicationDrafts_() {
  const drafts = sheet_(TABS.drafts, HEADERS.drafts);
  const lastRow = drafts.getLastRow();
  if (lastRow < 2) return 0;
  const now = Date.now();
  let expired = 0;
  for (let row = 2; row <= lastRow; row += 1) {
    const draftId = drafts.getRange(row, 1).getDisplayValue();
    const status = drafts.getRange(row, 7).getDisplayValue();
    if (!validApplicationDraftId_(draftId) || APPLICATION_DRAFT_TERMINAL_STATUSES.has(status)) continue;
    const expiry = new Date(drafts.getRange(row, 6).getValue()).getTime();
    if (!Number.isFinite(expiry) || expiry > now) continue;
    expireApplicationDraftRow_(drafts, row);
    expired += 1;
  }
  if (expired) SpreadsheetApp.flush();
  return expired;
}

function cleanupExpiredApplicationDrafts() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return 0;
  try { return cleanupExpiredApplicationDrafts_(); } finally { lock.releaseLock(); }
}

function ensureApplicationDraftCleanupTrigger_() {
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('APPLICATION_DRAFT_CLEANUP_TRIGGER') === '1') return;
  try {
    const exists = ScriptApp.getProjectTriggers().some((trigger) => trigger.getHandlerFunction() === 'cleanupExpiredApplicationDrafts');
    if (!exists) ScriptApp.newTrigger('cleanupExpiredApplicationDrafts').timeBased().everyDays(1).create();
    properties.setProperty('APPLICATION_DRAFT_CLEANUP_TRIGGER', '1');
  } catch (error) {
    /* Expiry is still enforced on each draft request if triggers are unavailable. */
  }
}

function authorizedApplicationDraft_(draftId, token) {
  if (!validApplicationDraftId_(draftId) || !validApplicationDraftToken_(token)) {
    return { ok: false, error: 'application-draft-link-invalid' };
  }
  const found = applicationDraftRow_(draftId);
  if (!found) return { ok: false, error: 'application-draft-link-invalid' };
  const { sheet, row } = found;
  const status = sheet.getRange(row, 7).getDisplayValue();
  const savedHash = sheet.getRange(row, 3).getDisplayValue();
  if (!savedHash || savedHash !== editTokenHash_(token)) return { ok: false, error: 'application-draft-link-invalid' };
  if (status === 'منتهي') return { ok: false, error: 'application-draft-expired' };
  if (APPLICATION_DRAFT_TERMINAL_STATUSES.has(status)) return { ok: false, error: 'application-draft-link-invalid' };
  const expiresAt = new Date(sheet.getRange(row, 6).getValue()).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    expireApplicationDraftRow_(sheet, row);
    return { ok: false, error: 'application-draft-expired' };
  }
  return { ok: true, sheet, row, status };
}

function applicationFormUrl_() {
  const configured = String(PropertiesService.getScriptProperties().getProperty(APPLICATION_DRAFT_URL_PROPERTY)
    || DEFAULT_APPLICATION_DRAFT_URL).trim();
  if (!configured.startsWith('https://') || /[\s?#]/.test(configured)) return DEFAULT_APPLICATION_DRAFT_URL;
  return configured.replace(/\/+$/g, '') + '/';
}

function applicationDraftResumeUrl_() {
  return applicationFormUrl_();
}

function applicationDraftRecoveryLink_(draftId, token) {
  return applicationDraftResumeUrl_() + '#draftId=' + encodeURIComponent(draftId)
    + '&token=' + encodeURIComponent(token);
}

function applicationCompletionUrl_(requestId, message) {
  const id = String(requestId || '').trim();
  const token = applicationCompletionToken_(id, message);
  return applicationFormUrl_() + '?request=' + encodeURIComponent(id)
    + '&requestToken=' + encodeURIComponent(token);
}

function escapeEmailHtml_(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function sendApplicationCompletionEmailOnce_(email, requestId, artistName, message) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { sent: false, error: 'email-send-busy' };
  try {
    const property = APPLICATION_COMPLETION_EMAIL_PROPERTY_PREFIX + editTokenHash_(requestId);
    const mailHash = editTokenHash_(email + '\n' + message);
    const properties = PropertiesService.getScriptProperties();
    if (properties.getProperty(property) === mailHash) return { sent: true, alreadySent: true };
    try {
      sendApplicationCompletionEmail_(email, requestId, artistName, message);
    } catch (error) {
      return { sent: false, error: 'email-send-failed' };
    }
    try { properties.setProperty(property, mailHash); } catch (ignored) { /* MailApp accepted the message; report the accepted send. */ }
    return { sent: true };
  } finally {
    lock.releaseLock();
  }
}

function sendApplicationCompletionEmail_(email, requestId, artistName, message) {
  const link = applicationCompletionUrl_(requestId, message);
  const safeName = escapeEmailHtml_(artistName || 'الفنان/ة');
  const safeMessage = escapeEmailHtml_(message).replace(/\r?\n/g, '<br>');
  const subject = 'يلزم استكمال طلبك — بصمات فن';
  const bodyText = [
    'مرحبًا ' + (artistName || 'بك') + '،',
    '',
    'راجع فريق بصمات فن طلبك رقم ' + requestId + '، ونحتاج استكمال المعلومات التالية:',
    '',
    message,
    '',
    'لإكمال البيانات، افتح صفحة التقديم عبر الاتصال الآمن HTTPS. سيظهر رقم طلبك كمرجع:',
    link,
    '',
    'إذا لم تتقدم بهذا الطلب، فتجاهل هذه الرسالة. أدخل بياناتك فقط في صفحة التقديم الرسمية عبر الرابط أعلاه.'
  ].join('\n');
  const htmlBody = '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">'
    + '<p>مرحبًا ' + safeName + '،</p>'
    + '<p>راجع فريق بصمات فن طلبك رقم <strong dir="ltr">' + escapeEmailHtml_(requestId) + '</strong>، ونحتاج استكمال المعلومات التالية:</p>'
    + '<p>' + safeMessage + '</p>'
    + '<p><a href="' + escapeEmailHtml_(link) + '">افتح صفحة التقديم الآمنة لاستكمال البيانات</a></p>'
    + '<p>رقم الطلب المرجعي: <strong dir="ltr">' + escapeEmailHtml_(requestId) + '</strong></p>'
    + '<p>إذا لم تتقدم بهذا الطلب، فتجاهل هذه الرسالة.</p></div>';
  MailApp.sendEmail({ to: email, subject, body: bodyText, htmlBody });
}

function sendApplicationDraftEmail_(email, draftId, token, language) {
  const link = applicationDraftRecoveryLink_(draftId, token);
  if (language === 'en') {
    const htmlLink = link.replace(/&/g, '&amp;');
    MailApp.sendEmail({
      to: email,
      subject: 'Your Basamat Fann application draft',
      body: [
        'You asked to save your artist application and return later.',
        'Open this private link to restore your details and uploaded files:',
        link,
        '',
        'Your draft link expires 30 days after the latest save. The Drive folder is moved to Trash; final removal may depend on Google or Workspace account policy.',
        'Anyone with this link can access it, so keep it private.',
        'If you did not request this, you can ignore this email.'
      ].join('\n'),
      htmlBody: '<div style="font-family:Arial,sans-serif;line-height:1.8">'
        + '<p>You asked to save your artist application and return later.</p>'
        + '<p><a href="' + htmlLink + '">Restore your private application draft</a></p>'
        + '<p>Your draft link expires 30 days after the latest save. The Drive folder is moved to Trash; final removal may depend on Google or Workspace account policy.</p>'
        + '<p>Anyone with this link can access it, so keep it private.</p>'
        + '<p>If you did not request this, you can ignore this email.</p></div>'
    });
    return;
  }
  const htmlLink = link.replace(/&/g, '&amp;');
  MailApp.sendEmail({
    to: email,
    subject: 'رابط استعادة مسودة طلبك — بصمات فن',
    body: [
      'حفظتَ مسودة طلبك للعودة إليها لاحقًا.',
      'استخدم الرابط الخاص التالي لاستعادة بياناتك وملفاتك:',
      link,
      '',
      'تنتهي صلاحية رابط المسودة بعد 30 يومًا من آخر حفظ. يُنقل مجلد Drive إلى المهملات؛ وقد تعتمد الإزالة النهائية على سياسة Google أو مشرف Workspace.',
      'كل من يملك هذا الرابط يستطيع فتح المسودة؛ احتفظ به سرًا.',
      'إذا لم تطلب حفظ المسودة، فتجاهل هذه الرسالة.'
    ].join('\n'),
    htmlBody: '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">'
      + '<p>حفظتَ مسودة طلبك للعودة إليها لاحقًا.</p>'
      + '<p><a href="' + htmlLink + '">استعد مسودة طلبك عبر الرابط الخاص</a></p>'
      + '<p>تنتهي صلاحية رابط المسودة بعد 30 يومًا من آخر حفظ. يُنقل مجلد Drive إلى المهملات؛ وقد تعتمد الإزالة النهائية على سياسة Google أو مشرف Workspace.</p>'
      + '<p>كل من يملك هذا الرابط يستطيع فتح المسودة؛ احتفظ به سرًا.</p>'
      + '<p>إذا لم تطلب حفظ المسودة، فتجاهل هذه الرسالة.</p></div>'
  });
}

function startApplicationDraft_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    cleanupExpiredApplicationDrafts_();
    const draftId = String(body.draftId || '').trim().toUpperCase();
    const token = String(body.token || '').trim();
    if (!validApplicationDraftId_(draftId) || !validApplicationDraftToken_(token)) {
      return json_({ ok: false, error: 'application-draft-link-invalid' });
    }
    const submittedEmail = body.data && body.data.contact ? body.data.contact.email : '';
    if (!cleanApplicationDraftEmail_(submittedEmail)) {
      return json_({ ok: false, error: 'application-draft-email-invalid' });
    }
    const data = cleanApplicationDraftData_(body.data);
    if (!data) return json_({ ok: false, error: 'application-draft-data-invalid' });
    const metadataJson = JSON.stringify({
      schemaVersion: 1,
      draftId,
      data,
      files: { profile: null, works: Array(data.works.length).fill(null), certificates: Array(data.certificates.length).fill(null) }
    });
    if (metadataJson.length > APPLICATION_DRAFT_METADATA_MAX_CHARS) {
      return json_({ ok: false, error: 'application-draft-too-large' });
    }

    const drafts = sheet_(TABS.drafts, HEADERS.drafts);
    const found = applicationDraftRow_(draftId);
    const now = new Date();
    let row;
    let contactEmail;
    let createdAt;
    let updatedAt;
    let expiry;
    if (found) {
      const auth = authorizedApplicationDraft_(draftId, token);
      if (!auth.ok) return json_(auth);
      row = found.row;
      contactEmail = found.sheet.getRange(row, 2).getDisplayValue() || data.contact.email;
      createdAt = found.sheet.getRange(row, 4).getValue() || now;
      updatedAt = found.sheet.getRange(row, 5).getValue() || now;
      expiry = found.sheet.getRange(row, 6).getValue();
      const previousStage = found.sheet.getRange(row, 10).getDisplayValue();
      if (previousStage) trashApplicationDraftFolder_(previousStage);
    } else {
      row = drafts.getLastRow() + 1;
      contactEmail = data.contact.email;
      createdAt = now;
      updatedAt = now;
      expiry = applicationDraftExpiresAt_(now);
    }

    const folder = createApplicationDraftStage_().folder;
    const metadataFile = folder.createFile(Utilities.newBlob(metadataJson, 'application/json', 'draft.json'));
    const existingFolderId = found ? found.sheet.getRange(row, 8).getDisplayValue() : '';
    const existingMetadataId = found ? found.sheet.getRange(row, 9).getDisplayValue() : '';
    const lastEmail = found ? found.sheet.getRange(row, 13).getDisplayValue() : '';
    const lastEmailAt = found ? found.sheet.getRange(row, 14).getValue() : '';
    drafts.getRange(row, 1, 1, HEADERS.drafts.length).setValues([[
      draftId,
      contactEmail,
      editTokenHash_(token),
      createdAt,
      updatedAt,
      expiry,
      'جارٍ الحفظ',
      existingFolderId,
      existingMetadataId,
      folder.getId(),
      metadataFile.getId(),
      0,
      lastEmail,
      lastEmailAt,
      applicationDraftRecoveryLink_(draftId, token)
    ]]);
    SpreadsheetApp.flush();
    ensureApplicationDraftCleanupTrigger_();
    return json_({ ok: true, draftId, status: 'saving' });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function appendApplicationDraftFiles_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const draftId = String(body.draftId || '').trim().toUpperCase();
    const token = String(body.token || '').trim();
    const auth = authorizedApplicationDraft_(draftId, token);
    if (!auth.ok) return json_(auth);
    if (auth.status !== 'جارٍ الحفظ') return json_({ ok: false, error: 'application-draft-not-saving' });
    const kind = String(body.kind || '');
    const items = Array.isArray(body.items) ? body.items : [];
    if (!['profile', 'works', 'certificates'].includes(kind) || !items.length || items.length > MAX_ITEMS_PER_BATCH) {
      return json_({ ok: false, error: 'application-draft-batch-invalid' });
    }
    const stageFolderId = auth.sheet.getRange(auth.row, 10).getDisplayValue();
    const metadataFileId = auth.sheet.getRange(auth.row, 11).getDisplayValue();
    if (!stageFolderId || !metadataFileId) return json_({ ok: false, error: 'application-draft-stage-missing' });
    const metadata = applicationDraftMetadata_(metadataFileId);
    const refs = kind === 'profile' ? null : metadata.files[kind];
    const seen = new Set();
    for (const item of items) {
      const index = Number(item?.index);
      const maxIndex = kind === 'profile' ? 1 : Array.isArray(refs) ? refs.length : -1;
      if (!Number.isSafeInteger(index) || index < 0 || index >= maxIndex || seen.has(index)) {
        return json_({ ok: false, error: 'application-draft-file-index-invalid' });
      }
      seen.add(index);
      const existing = kind === 'profile' ? metadata.files.profile : refs[index];
      if (existing) continue;
      if (!item.file || typeof item.file !== 'object' || Array.isArray(item.file)) {
        return json_({ ok: false, error: 'application-draft-file-missing' });
      }
    }

    const folder = DriveApp.getFolderById(stageFolderId);
    for (const item of items) {
      const index = Number(item.index);
      const existing = kind === 'profile' ? metadata.files.profile : metadata.files[kind][index];
      if (existing) continue;
      const inputFile = item.file;
      const fileName = cleanApplicationDraftFilename_(inputFile.name, kind, index);
      const imageOnly = kind !== 'certificates';
      const savedFile = createValidatedUploadFile_(inputFile, fileName, folder, imageOnly);
      const ref = {
        id: savedFile.getId(),
        name: fileName,
        type: String(inputFile.type || '').split(';')[0].trim().toLowerCase(),
        size: savedFile.getBlob().getBytes().length
      };
      if (kind === 'profile') metadata.files.profile = ref;
      else metadata.files[kind][index] = ref;
    }
    const serialized = JSON.stringify(metadata);
    if (serialized.length > APPLICATION_DRAFT_METADATA_MAX_CHARS) return json_({ ok: false, error: 'application-draft-too-large' });
    DriveApp.getFileById(metadataFileId).setContent(serialized);
    SpreadsheetApp.flush();
    return json_({ ok: true, draftId, kind, saved: items.length });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function applicationDraftFileCount_(metadata) {
  const list = [metadata.files?.profile, ...(metadata.files?.works || []), ...(metadata.files?.certificates || [])];
  return list.reduce((count, file) => count + (file ? 1 : 0), 0);
}

function reserveApplicationDraftEmail_(email) {
  const normalized = cleanApplicationDraftEmail_(email);
  if (!normalized) return false;
  const emailHash = editTokenHash_(normalized);
  const cache = CacheService.getScriptCache();
  const emailRateKey = 'application-draft-email-window:' + emailHash;
  const emailCount = Number(cache.get(emailRateKey)) || 0;
  const properties = PropertiesService.getScriptProperties();
  const today = new Date().toISOString().slice(0, 10);
  const savedDay = properties.getProperty('APPLICATION_DRAFT_EMAIL_DAY') || '';
  const globalCount = savedDay === today
    ? (Number(properties.getProperty('APPLICATION_DRAFT_EMAIL_DAY_COUNT')) || 0)
    : 0;
  if (emailCount >= APPLICATION_DRAFT_EMAIL_MAX_PER_ADDRESS || globalCount >= APPLICATION_DRAFT_EMAIL_MAX_PER_DAY) return false;
  cache.put(emailRateKey, String(emailCount + 1), APPLICATION_DRAFT_EMAIL_RATE_WINDOW_SECONDS);
  properties.setProperty('APPLICATION_DRAFT_EMAIL_DAY', today);
  properties.setProperty('APPLICATION_DRAFT_EMAIL_DAY_COUNT', String(globalCount + 1));
  return true;
}

function completeApplicationDraft_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const draftId = String(body.draftId || '').trim().toUpperCase();
    const token = String(body.token || '').trim();
    const auth = authorizedApplicationDraft_(draftId, token);
    if (!auth.ok) return json_(auth);
    if (auth.status === 'محفوظ') return reply_(body, applicationDraftStatusValue_(auth));
    if (auth.status !== 'جارٍ الحفظ') return json_({ ok: false, error: 'application-draft-not-saving' });
    const stageFolderId = auth.sheet.getRange(auth.row, 10).getDisplayValue();
    const stageMetadataId = auth.sheet.getRange(auth.row, 11).getDisplayValue();
    if (!stageFolderId || !stageMetadataId) return json_({ ok: false, error: 'application-draft-stage-missing' });
    const metadata = applicationDraftMetadata_(stageMetadataId);
    if (metadata.files.works.length !== metadata.data.works.length
      || metadata.files.certificates.length !== metadata.data.certificates.length) {
      return json_({ ok: false, error: 'application-draft-file-index-invalid' });
    }
    const now = new Date();
    const expiry = applicationDraftExpiresAt_(now);
    const oldFolderId = auth.sheet.getRange(auth.row, 8).getDisplayValue();
    const email = cleanApplicationDraftEmail_(metadata.data.contact.email);
    if (!email) return json_({ ok: false, error: 'application-draft-email-invalid' });
    const lastEmailedEmail = auth.sheet.getRange(auth.row, 13).getDisplayValue();
    const lastEmailedAt = auth.sheet.getRange(auth.row, 14).getValue();
    auth.sheet.getRange(auth.row, 2).setValue(email);
    auth.sheet.getRange(auth.row, 5).setValue(now);
    auth.sheet.getRange(auth.row, 6).setValue(expiry);
    auth.sheet.getRange(auth.row, 7).setValue('محفوظ');
    auth.sheet.getRange(auth.row, 8).setValue(stageFolderId);
    auth.sheet.getRange(auth.row, 9).setValue(stageMetadataId);
    auth.sheet.getRange(auth.row, 10).setValue('');
    auth.sheet.getRange(auth.row, 11).setValue('');
    auth.sheet.getRange(auth.row, 12).setValue(applicationDraftFileCount_(metadata));
    SpreadsheetApp.flush();
    if (oldFolderId && oldFolderId !== stageFolderId) trashApplicationDraftFolder_(oldFolderId);

    let savedEmail = lastEmailedEmail;
    let savedEmailAt = lastEmailedAt;
    if (email && email !== lastEmailedEmail && reserveApplicationDraftEmail_(email)) {
      try {
        sendApplicationDraftEmail_(email, draftId, token, metadata.data.language);
        savedEmail = email;
        savedEmailAt = now;
        auth.sheet.getRange(auth.row, 13).setValue(savedEmail);
        auth.sheet.getRange(auth.row, 14).setValue(savedEmailAt);
        SpreadsheetApp.flush();
      } catch (error) {
        /* The secure link is also offered on screen for copying. */
      }
    }
    return json_({
      ok: true,
      draftId,
      status: 'saved',
      updatedAt: now.toISOString(),
      expiresAt: expiry.toISOString(),
      fileCount: applicationDraftFileCount_(metadata),
      emailSent: savedEmail === email
    });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function applicationDraftHasSavedVersion_(auth) {
  return Boolean(auth.sheet.getRange(auth.row, 8).getDisplayValue()
    && auth.sheet.getRange(auth.row, 9).getDisplayValue());
}

function applicationDraftStatusValue_(auth) {
  const sheet = auth.sheet;
  const email = sheet.getRange(auth.row, 2).getDisplayValue();
  const lastEmailedEmail = sheet.getRange(auth.row, 13).getDisplayValue();
  const hasSavedVersion = applicationDraftHasSavedVersion_(auth);
  return {
    ok: true,
    draftId: sheet.getRange(auth.row, 1).getDisplayValue(),
    status: hasSavedVersion ? 'saved' : auth.status === 'جارٍ الحفظ' ? 'saving' : 'missing',
    updatedAt: normalizeIsoTimestamp_(sheet.getRange(auth.row, 5).getValue()),
    expiresAt: normalizeIsoTimestamp_(sheet.getRange(auth.row, 6).getValue()),
    fileCount: Number(sheet.getRange(auth.row, 12).getValue()) || 0,
    emailSent: Boolean(email && lastEmailedEmail === email)
  };
}

function applicationDraftStatus_(params) {
  cleanupExpiredApplicationDrafts();
  const auth = authorizedApplicationDraft_(params.draftId, params.token);
  if (!auth.ok) return reply_(params, auth);
  return reply_(params, applicationDraftStatusValue_(auth));
}

function publicApplicationDraft_(auth) {
  const metadataFileId = auth.sheet.getRange(auth.row, 9).getDisplayValue();
  const metadata = applicationDraftMetadata_(metadataFileId);
  const publicFile = (file) => file ? { name: file.name, type: file.type, size: file.size } : null;
  return {
    ok: true,
    draftId: auth.sheet.getRange(auth.row, 1).getDisplayValue(),
    status: 'saved',
    data: metadata.data,
    files: {
      profile: publicFile(metadata.files.profile),
      works: metadata.files.works.map(publicFile),
      certificates: metadata.files.certificates.map(publicFile)
    },
    ...applicationDraftStatusValue_(auth)
  };
}

function loadApplicationDraft_(params) {
  cleanupExpiredApplicationDrafts();
  const auth = authorizedApplicationDraft_(params.draftId, params.token);
  if (!auth.ok) return reply_(params, auth);
  const savedVersionAvailable = applicationDraftHasSavedVersion_(auth);
  if (!savedVersionAvailable) return reply_(params, { ok: false, error: 'application-draft-not-ready' });
  try { return reply_(params, publicApplicationDraft_({ ...auth, status: 'محفوظ' })); }
  catch (error) { return reply_(params, { ok: false, error: 'application-draft-unavailable' }); }
}

function loadApplicationDraftFiles_(params) {
  cleanupExpiredApplicationDrafts();
  const auth = authorizedApplicationDraft_(params.draftId, params.token);
  if (!auth.ok) return reply_(params, auth);
  const savedVersionAvailable = applicationDraftHasSavedVersion_(auth);
  if (!savedVersionAvailable) return reply_(params, { ok: false, error: 'application-draft-not-ready' });
  let indices;
  try { indices = JSON.parse(String(params.indices || '[]')); } catch (error) { indices = null; }
  const kind = String(params.kind || '');
  if (!Array.isArray(indices) || !indices.length || indices.length > APPLICATION_DRAFT_FILES_PER_DOWNLOAD
    || !indices.every((index) => Number.isSafeInteger(Number(index)) && Number(index) >= 0)
    || !['profile', 'works', 'certificates'].includes(kind)) {
    return reply_(params, { ok: false, error: 'application-draft-file-index-invalid' });
  }
  try {
    const metadata = applicationDraftMetadata_(auth.sheet.getRange(auth.row, 9).getDisplayValue());
    const files = indices.map((rawIndex) => {
      const index = Number(rawIndex);
      const ref = kind === 'profile' ? (index === 0 ? metadata.files.profile : null) : metadata.files[kind][index];
      if (!ref) return { index, missing: true };
      const blob = DriveApp.getFileById(ref.id).getBlob();
      return {
        index,
        name: ref.name,
        type: ref.type,
        size: ref.size,
        base64: Utilities.base64Encode(blob.getBytes())
      };
    });
    return reply_(params, { ok: true, draftId: String(params.draftId), files });
  } catch (error) {
    return reply_(params, { ok: false, error: 'application-draft-file-unavailable' });
  }
}

function deleteApplicationDraft_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const auth = authorizedApplicationDraft_(body.draftId, body.token);
    if (!auth.ok) return json_(auth);
    const folderId = auth.sheet.getRange(auth.row, 8).getDisplayValue();
    const stageFolderId = auth.sheet.getRange(auth.row, 10).getDisplayValue();
    trashApplicationDraftFolder_(folderId);
    if (stageFolderId !== folderId) trashApplicationDraftFolder_(stageFolderId);
    auth.sheet.getRange(auth.row, 2, 1, 13).setValues([[
      '', '', auth.sheet.getRange(auth.row, 4).getValue(), '', '', 'محذوف', '', '', '', '', 0, '', ''
    ]]);
    auth.sheet.getRange(auth.row, HEADERS.drafts.indexOf('رابط الاستعادة (سري)') + 1).clearContent();
    SpreadsheetApp.flush();
    return json_({ ok: true, draftId: String(body.draftId), status: 'deleted' });
  } catch (error) {
    return json_({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    lock.releaseLock();
  }
}

function cleanApplicationDraftFilename_(value, kind, index) {
  const raw = cleanEditText_(value, 120).replaceAll('\\', '-').replaceAll('/', '-').replace(/[<>:\"|?*]/g, '_');
  if (raw) return raw;
  return 'draft-' + kind + '-' + (Number(index) + 1);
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
    const interviews = Array.isArray(body.interviews) ? body.interviews : [];
    const releases = Array.isArray(body.releases) ? body.releases : [];
    if (works.length < 1 || works.length > MAX_ITEMS_PER_BATCH || certificates.length > MAX_ITEMS_PER_BATCH
      || interviews.length > MAX_ITEMS_PER_BATCH || releases.length > MAX_ITEMS_PER_BATCH) {
      return json_({ ok: false, error: 'المسار القديم يدعم حتى 4 عناصر من كل نوع؛ استخدم بروتوكول الرفع الجديد للقوائم الأكبر.' });
    }
    const normalizedInterviews = interviews.map(cleanInterviewItem_);
    if (normalizedInterviews.some((item) => !item)) return json_({ ok: false, error: 'بيانات المقابلة أو رابط HTTPS غير صالح.' });
    const normalizedReleases = releases.map(cleanReleaseItem_);
    if (normalizedReleases.some((item) => !item)) return json_({ ok: false, error: 'بيانات الإصدار أو رابطه غير صالح.' });
    const socials = cleanPublicSocials_(profile.socials);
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
      safeCount_(profile.exhibitionCount),
      '', '', interviews.length, releases.length, 'نشط', ''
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
    const interviewsSheet = sheet_(TABS.interviews, HEADERS.interviews);
    normalizedInterviews.forEach((interview, index) => {
      interviewsSheet.appendRow([requestId, index + 1, interviewId_(requestId, index), interview.title.ar, interview.title.en, interview.url, '', '']);
    });
    const releasesSheet = sheet_(TABS.releases, HEADERS.releases);
    normalizedReleases.forEach((release, index) => {
      releasesSheet.appendRow([
        requestId, index + 1, releaseId_(requestId, index),
        release.type.ar, release.type.en, release.title.ar, release.title.en,
        release.description.ar, release.description.en, release.url, '', ''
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

function startApplicationCompletion_(body, requests, requestRow, requestId, counts) {
  const previousStatus = requests.getRange(requestRow, 3).getDisplayValue();
  const messageColumn = HEADERS.requests.indexOf('رسالة استكمال للفنان') + 1;
  const message = messageColumn > 0 ? requests.getRange(requestRow, messageColumn).getDisplayValue() : '';
  if (!validApplicationCompletionToken_(requestId, body.completionToken, message)) {
    return json_({ ok: false, error: 'application-completion-link-invalid' });
  }
  if (previousStatus === 'جديد') {
    return json_({ ok: true, applicationId: requestId, complete: true, duplicate: true });
  }
  if (!['بحاجة لاستكمال', REQUEST_COMPLETION_IN_PROGRESS_STATUS].includes(previousStatus)) {
    return json_({ ok: false, error: 'application-completion-not-available' });
  }
  const savedCounts = [
    countItemsForRequest_(TABS.works, HEADERS.works, requestId),
    countItemsForRequest_(TABS.certificates, HEADERS.certificates, requestId),
    countItemsForRequest_(TABS.interviews, HEADERS.interviews, requestId),
    countItemsForRequest_(TABS.releases, HEADERS.releases, requestId)
  ];
  if (counts.some((count, index) => count < savedCounts[index])) {
    return json_({ ok: false, error: 'application-completion-cannot-remove-items' });
  }

  const profile = body.profile || {};
  const contact = body.contact || {};
  const email = cleanApplicationDraftEmail_(contact.email);
  if (!email) return json_({ ok: false, error: 'application-completion-email-invalid' });
  const socials = cleanPublicSocials_(profile.socials);
  const originalPortraitUrl = requests.getRange(requestRow, 15).getDisplayValue();
  const portraitUrl = body.profileImage
    ? saveFile_(body.profileImage, requestId + '-portrait-completion', folder_(), true)
    : originalPortraitUrl;
  requests.getRange(requestRow, 3).setValue(REQUEST_COMPLETION_IN_PROGRESS_STATUS);
  requests.getRange(requestRow, 4, 1, 11).setValues([[
    text_(profile.displayName, 'ar'), text_(profile.displayName, 'en'),
    text_(profile.city, 'ar'), text_(profile.city, 'en'),
    text_(profile.specialty, 'ar'), text_(profile.specialty, 'en'),
    text_(profile.bio, 'ar'), text_(profile.bio, 'en'),
    email, String(contact.phone || '').trim(),
    socials.map((item) => `${item.platform}: ${item.url}`).join('\n')
  ]]);
  requests.getRange(requestRow, 15).setValue(portraitUrl);
  requests.getRange(requestRow, 16, 1, 2).setValues([[counts[0], counts[1]]]);
  requests.getRange(requestRow, 20).setValue(safeCount_(profile.exhibitionCount));
  requests.getRange(requestRow, 23, 1, 2).setValues([[counts[2], counts[3]]]);
  SpreadsheetApp.flush();
  return json_({
    ok: true, applicationId: requestId, uploadProtocol: 3,
    completion: true, duplicate: previousStatus === REQUEST_COMPLETION_IN_PROGRESS_STATUS
  });
}

function startApplication_(body) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'الخادم مشغول؛ أعد المحاولة بعد قليل.' });
  try {
    const requestId = String(body.requestId || '').trim();
    const worksCount = Number(body.worksCount);
    const certificatesCount = Number(body.certificatesCount);
    const interviewsCount = Number(body.interviewsCount ?? 0);
    const releasesCount = Number(body.releasesCount ?? 0);
    if (!requestId) return json_({ ok: false, error: 'رقم الطلب مفقود.' });
    if (!Number.isSafeInteger(worksCount) || worksCount < 1) {
      return json_({ ok: false, error: 'أرفق عملًا واحدًا على الأقل.' });
    }
    if (!Number.isSafeInteger(certificatesCount) || certificatesCount < 0) {
      return json_({ ok: false, error: 'عدد الشهادات غير صالح.' });
    }
    if (!Number.isSafeInteger(interviewsCount) || interviewsCount < 0 || interviewsCount > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return json_({ ok: false, error: 'عدد المقابلات يجب أن يكون بين 0 و500.' });
    }
    if (!Number.isSafeInteger(releasesCount) || releasesCount < 0 || releasesCount > MAX_OPTIONAL_ITEMS_PER_TYPE) {
      return json_({ ok: false, error: 'عدد الإصدارات يجب أن يكون بين 0 و500.' });
    }

    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    const counts = [worksCount, certificatesCount, interviewsCount, releasesCount];
    if (found && body.completionToken) {
      return startApplicationCompletion_(body, requests, found.getRow(), requestId, counts);
    }
    if (found) {
      const existingStatus = requests.getRange(found.getRow(), 3).getDisplayValue();
      return json_({
        ok: existingStatus === UPLOAD_IN_PROGRESS_STATUS,
        applicationId: requestId,
        duplicate: true,
        error: existingStatus === UPLOAD_IN_PROGRESS_STATUS ? '' : 'رقم الطلب مستخدم.'
      });
    }
    if (body.completionToken) return json_({ ok: false, error: 'application-completion-link-invalid' });

    const profile = body.profile || {};
    const contact = body.contact || {};
    const socials = cleanPublicSocials_(profile.socials);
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
      safeCount_(profile.exhibitionCount),
      '', '', interviewsCount, releasesCount, 'نشط', ''
    ]);
    SpreadsheetApp.flush();
    return json_({ ok: true, applicationId: requestId, uploadProtocol: 3 });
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
    if (!['works', 'certificates', 'interviews', 'releases'].includes(kind)) return json_({ ok: false, error: 'نوع الملفات غير صالح.' });
    if (!items.length || items.length > MAX_ITEMS_PER_BATCH) return json_({ ok: false, error: 'حجم دفعة الرفع غير صالح.' });

    const requests = sheet_(TABS.requests, HEADERS.requests);
    const found = requests.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) return json_({ ok: false, error: 'الطلب غير موجود.' });
    const requestRow = found.getRow();
    const requestStatus = requests.getRange(requestRow, 3).getDisplayValue();
    const isCompletion = requestStatus === REQUEST_COMPLETION_IN_PROGRESS_STATUS;
    if (requestStatus !== UPLOAD_IN_PROGRESS_STATUS && !isCompletion) {
      return json_({ ok: false, error: 'الطلب ليس في حالة رفع الملفات.' });
    }
    const messageColumn = HEADERS.requests.indexOf('رسالة استكمال للفنان') + 1;
    const completionMessage = messageColumn > 0 ? requests.getRange(requestRow, messageColumn).getDisplayValue() : '';
    if (isCompletion && !validApplicationCompletionToken_(requestId, body.completionToken, completionMessage)) {
      return json_({ ok: false, error: 'application-completion-link-invalid' });
    }
    if (!isCompletion && body.completionToken) return json_({ ok: false, error: 'application-completion-not-available' });
    const expectedColumn = kind === 'works' ? 16 : kind === 'certificates' ? 17 : kind === 'interviews' ? 23 : 24;
    const expectedCount = Number(requests.getRange(requestRow, expectedColumn).getValue()) || 0;
    const itemSheet = sheet_(TABS[kind], HEADERS[kind]);
    const orderHeader = kind === 'works' ? 'ترتيب العمل' : kind === 'certificates' ? 'ترتيب الشهادة'
      : kind === 'interviews' ? 'ترتيب المقابلة' : 'ترتيب الإصدار';
    const itemLastRow = itemSheet.getLastRow();
    const itemRows = itemLastRow > 1
      ? itemSheet.getRange(2, 1, itemLastRow - 1, HEADERS[kind].length).getDisplayValues()
      : [];
    const existingRowsByOrder = new Map();
    itemRows.forEach((row, index) => {
      if (String(row[0] || '').trim() === requestId) existingRowsByOrder.set(Number(row[1]), index + 2);
    });
    const existingOrders = new Set(existingRowsByOrder.keys());
    const incomingOrders = new Set();
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return json_({ ok: false, error: 'عنصر ملف غير صالح.' });
      const index = Number(item.index);
      if (!Number.isSafeInteger(index) || index < 0 || index >= expectedCount) return json_({ ok: false, error: 'ترتيب أحد العناصر غير صالح.' });
      if (incomingOrders.has(index)) return json_({ ok: false, error: 'ترتيب عنصر مكرر في دفعة الرفع.' });
      incomingOrders.add(index);
      if (kind === 'interviews') {
        if (!cleanInterviewItem_(item)) return json_({ ok: false, error: 'أدخل عنوان المقابلة ورابط HTTPS صحيحًا.' });
      } else if (kind === 'releases') {
        if (!cleanReleaseItem_(item)) return json_({ ok: false, error: 'تحقق من نوع الإصدار واسمه ووصفه ورابطه.' });
      } else if (!existingOrders.has(index + 1)) {
        const file = kind === 'works' ? item.image : item.file;
        if (!file || !file.base64) return json_({ ok: false, error: 'تعذر قراءة أحد الملفات في دفعة الرفع.' });
      }
    }

    const folder = ['works', 'certificates'].includes(kind) ? folder_() : null;
    items.forEach((item) => {
      const index = Number(item.index);
      const existingRow = existingRowsByOrder.get(index + 1);
      if (existingRow && !isCompletion) return;
      if (kind === 'interviews') {
        const interview = cleanInterviewItem_(item);
        if (existingRow) {
          itemSheet.getRange(existingRow, 4, 1, 3).setValues([[interview.title.ar, interview.title.en, interview.url]]);
        } else {
          itemSheet.appendRow([requestId, index + 1, interviewId_(requestId, index), interview.title.ar, interview.title.en, interview.url, '', '']);
        }
      } else if (kind === 'releases') {
        const release = cleanReleaseItem_(item);
        if (existingRow) {
          itemSheet.getRange(existingRow, 4, 1, 7).setValues([[
            release.type.ar, release.type.en, release.title.ar, release.title.en,
            release.description.ar, release.description.en, release.url
          ]]);
        } else {
          itemSheet.appendRow([
            requestId, index + 1, releaseId_(requestId, index),
            release.type.ar, release.type.en, release.title.ar, release.title.en,
            release.description.ar, release.description.en, release.url, 'لا', ''
          ]);
        }
      } else if (kind === 'works') {
        const itemDetails = [
          text_(item.title, 'ar'), text_(item.title, 'en'), String(item.year || ''),
          text_(item.medium, 'ar'), text_(item.medium, 'en'),
          text_(item.description, 'ar'), text_(item.description, 'en')
        ];
        if (existingRow) {
          itemSheet.getRange(existingRow, 3, 1, 7).setValues([itemDetails]);
          if (item.image?.base64) {
            const imageUrl = saveFile_(item.image, requestId + '-work-' + (index + 1) + '-completion', folder, true);
            itemSheet.getRange(existingRow, 10).setValue(imageUrl);
          }
        } else {
          const imageUrl = saveFile_(item.image, requestId + '-work-' + (index + 1), folder, true);
          itemSheet.appendRow([requestId, index + 1, ...itemDetails, imageUrl]);
        }
      } else {
        const itemDetails = [
          text_(item.title, 'ar'), text_(item.title, 'en'),
          text_(item.issuer, 'ar'), text_(item.issuer, 'en'), String(item.year || '')
        ];
        if (existingRow) {
          itemSheet.getRange(existingRow, 3, 1, 5).setValues([itemDetails]);
          if (item.file?.base64) {
            const fileUrl = saveFile_(item.file, requestId + '-cert-' + (index + 1) + '-completion', folder, false);
            itemSheet.getRange(existingRow, 8).setValue(fileUrl);
          }
        } else {
          const fileUrl = saveFile_(item.file, requestId + '-cert-' + (index + 1), folder, false);
          itemSheet.appendRow([requestId, index + 1, ...itemDetails, fileUrl]);
        }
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
    const isCompletion = status === REQUEST_COMPLETION_IN_PROGRESS_STATUS;
    if (status !== UPLOAD_IN_PROGRESS_STATUS && !isCompletion) {
      return json_({ ok: false, error: 'الطلب ليس في حالة رفع الملفات.' });
    }
    if (isCompletion) {
      const messageColumn = HEADERS.requests.indexOf('رسالة استكمال للفنان') + 1;
      const message = messageColumn > 0 ? requests.getRange(requestRow, messageColumn).getDisplayValue() : '';
      if (!validApplicationCompletionToken_(requestId, body.completionToken, message)) {
        return json_({ ok: false, error: 'application-completion-link-invalid' });
      }
    } else if (body.completionToken) {
      return json_({ ok: false, error: 'application-completion-not-available' });
    }

    const expectedWorks = Number(requests.getRange(requestRow, 16).getValue()) || 0;
    const expectedCertificates = Number(requests.getRange(requestRow, 17).getValue()) || 0;
    const expectedInterviews = Number(requests.getRange(requestRow, 23).getValue()) || 0;
    const expectedReleases = Number(requests.getRange(requestRow, 24).getValue()) || 0;
    const actualWorks = readSheet_(TABS.works, HEADERS.works).filter((row) => row['رقم الطلب'] === requestId).length;
    const actualCertificates = readSheet_(TABS.certificates, HEADERS.certificates).filter((row) => row['رقم الطلب'] === requestId).length;
    const actualInterviews = readSheet_(TABS.interviews, HEADERS.interviews).filter((row) => row['رقم الطلب'] === requestId).length;
    const actualReleases = readSheet_(TABS.releases, HEADERS.releases).filter((row) => row['رقم الطلب'] === requestId).length;
    if (actualWorks !== expectedWorks || actualCertificates !== expectedCertificates
      || actualInterviews !== expectedInterviews || actualReleases !== expectedReleases) {
      return json_({ ok: false, error: `لم يكتمل رفع الملفات (${actualWorks}/${expectedWorks} عمل، ${actualCertificates}/${expectedCertificates} شهادة، ${actualInterviews}/${expectedInterviews} مقابلة، ${actualReleases}/${expectedReleases} إصدار).` });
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
  } else {
    /* أعمدة أُضيفت لاحقًا (مثل رقم البطاقة): يُكتب العنوان الناقص فقط. */
    const existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getDisplayValues()[0];
    headers.forEach((header, index) => {
      if (!String(existing[index] || '').trim()) sheet.getRange(1, index + 1).setValue(header).setFontWeight('bold').setBackground('#F2EDE2');
    });
  }
  if (name === TABS.requests) ensureExpiryDateFormatting_(sheet);
  return sheet;
}

function ensureExpiryDateFormatting_(sheet) {
  const expiryColumn = HEADERS.requests.indexOf('تاريخ انتهاء الصلاحية') + 1;
  if (expiryColumn < 1) return;
  const formula = '=AND($V2<>"",IF(ISNUMBER($V2),INT($V2),IFERROR(DATE(VALUE(LEFT($V2,4)),VALUE(MID($V2,6,2)),VALUE(MID($V2,9,2))),DATE(9999,1,1)))<=TODAY())';
  const maxRows = sheet.getMaxRows();
  const rules = sheet.getConditionalFormatRules();
  const isExpiryRule = (rule) => {
    const condition = rule.getBooleanCondition();
    if (!condition || condition.getCriteriaType() !== SpreadsheetApp.BooleanCriteria.CUSTOM_FORMULA) return false;
    const values = condition.getCriteriaValues();
    return String(values[0] || '') === formula;
  };
  const alreadyCoversExpiryColumn = rules.some((rule) => isExpiryRule(rule)
    && rule.getRanges().some((range) => range.getSheet() === sheet
      && range.getRow() <= 2 && range.getLastRow() >= maxRows
      && range.getColumn() <= expiryColumn && range.getLastColumn() >= expiryColumn));
  if (alreadyCoversExpiryColumn) return;

  const expiryRange = sheet.getRange(2, expiryColumn, Math.max(1, maxRows - 1), 1);
  expiryRange.setNumberFormat('yyyy-mm-dd');
  const retainedRules = rules.filter((rule) => !isExpiryRule(rule));
  retainedRules.push(SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(formula)
    .setBackground('#F4CCCC')
    .setFontColor('#9C0006')
    .setRanges([expiryRange])
    .build());
  sheet.setConditionalFormatRules(retainedRules);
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

function createValidatedUploadFile_(file, fileName, folder, imagesOnly) {
  if (!file || typeof file !== 'object' || Array.isArray(file)) throw new Error('بيانات الملف غير صالحة.');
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
  const blob = Utilities.newBlob(bytes, type, String(fileName || 'attachment').slice(0, 120));
  return folder.createFile(blob);
}

function saveFile_(file, baseName, folder, imagesOnly) {
  if (!file) return '';
  const type = String(file.type || '').split(';')[0].trim().toLowerCase();
  const fallbackExtensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
  const name = String(baseName || 'attachment') + (extension_(file) || fallbackExtensions[type] || '');
  return createValidatedUploadFile_(file, name, folder, imagesOnly).getUrl();
}

function extension_(file) {
  const match = String(file.name || '').match(/\.[A-Za-z0-9]{1,5}$/);
  return match ? match[0] : '';
}
