/*
 * Admin-only bridge to the registry sheet.
 *
 * Apps Script answers GET requests without CORS headers, so the dashboard reads
 * through JSONP: the key travels with the request and the script refuses to
 * answer without it. Nothing here is loaded on the public pages — only admin/.
 */

const CALLBACK_PREFIX = '__basamatSheet';
const STATUS_TO_KEY = {
  'جديد': 'pending',
  'قيد المراجعة': 'in_review',
  'بحاجة لاستكمال': 'needs_info',
  'جارٍ الاعتماد': 'approving',
  'معتمد': 'approved',
  'معتذر عنه': 'rejected'
};
const KEY_TO_STATUS = {
  ...Object.fromEntries(Object.entries(STATUS_TO_KEY).map(([label, key]) => [key, label])),
  /* The review button emits `approve`, while the stored status is `approved`. */
  approve: 'معتمد'
};

export function toSheetStatus(status) {
  const value = String(status ?? '').trim();
  return KEY_TO_STATUS[value] || value;
}

let callbackSequence = 0;

function scriptUrl() {
  const url = window.SHEETS_WEB_APP_URL;
  if (!url) throw new Error('sheets-not-configured');
  return new URL(url);
}

async function localAdminRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok && payload?.ok !== false) throw new Error(payload?.error || 'admin-api-unavailable');
  return payload || { ok: false, error: 'admin-api-unavailable' };
}

export function sheetRequest(params, { timeout = 25000 } = {}) {
  const callbackName = `${CALLBACK_PREFIX}${Date.now().toString(36)}${callbackSequence++}`;
  const url = scriptUrl();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  });
  url.searchParams.set('callback', callbackName);

  return new Promise((resolve, reject) => {
    const previous = window[callbackName];
    const script = document.createElement('script');
    let timer = 0;
    const onWindowError = () => {
      /* An older deployment answers with plain JSON, which is not valid
         JavaScript. Cross-origin script errors arrive without a filename, so
         any error while this request is in flight is treated as that case. */
      cleanup();
      reject(new Error('sheets-script-invalid'));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener('error', onWindowError);
      script.remove();
      if (previous === undefined) delete window[callbackName];
      else window[callbackName] = previous;
    };
    window[callbackName] = (payload) => {
      cleanup();
      resolve(payload);
    };
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('sheets-timeout'));
    }, timeout);
    window.addEventListener('error', onWindowError);
    script.addEventListener('error', () => {
      cleanup();
      reject(new Error('sheets-network'));
    });
    script.src = url.toString();
    document.head.append(script);
  });
}

export function readSheet({ key }) {
  if (!window.SHEETS_WEB_APP_URL) return localAdminRequest('/api/admin/dashboard');
  return sheetRequest({ action: 'list', key });
}

export function readApplicationDrafts({ key }) {
  if (!window.SHEETS_WEB_APP_URL) return Promise.resolve({ ok: true, mode: 'local', drafts: [] });
  return sheetRequest({ action: 'admin-drafts', key });
}

async function approveSheetRequest({ key, requestId, note, cardNumber, publishInterviewSelection, onProgress }) {
  const validate = (payload) => {
    if (!payload?.ok) throw new Error(payload?.error || 'تعذر بدء اعتماد الطلب.');
    if (payload.approvalProtocol !== 1) throw new Error('approval-protocol-not-deployed');
    return payload;
  };
  let result = validate(await sheetRequest({
    action: 'approval-start', key, requestId, note, cardNumber, publishInterviewSelection
  }));
  onProgress?.(result);
  let steps = 0;
  while (!result.complete) {
    if (steps >= 1000) throw new Error('approval-progress-limit');
    result = validate(await sheetRequest({ action: 'approval-step', key, requestId }));
    onProgress?.(result);
    steps += 1;
  }
  return result;
}

export function writeSheet({ key, requestId, status, note, completionMessage, cardNumber, publishWorkIds = [], publishCertificateIds = [], publishInterviewIds = [], publishInterviewSelection = '', saveNote = false, saveInterviewPublication = false, onProgress = null }) {
  if (!window.SHEETS_WEB_APP_URL) {
    return localAdminRequest(`/api/admin/applications/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: saveNote ? 'save_note' : saveInterviewPublication ? 'publish_interviews' : status,
        reviewNote: note,
        completionMessage: status === 'needs_info' ? completionMessage : undefined,
        cardNumber,
        publishWorkIds,
        publishCertificateIds,
        publishInterviewIds
      })
    });
  }
  if (saveInterviewPublication) {
    return sheetRequest({ action: 'publish-interviews', key, requestId, publishInterviewSelection });
  }
  if (saveNote) {
    return sheetRequest({ action: 'update', key, requestId, note, cardNumber });
  }
  if (status === 'approve') {
    return approveSheetRequest({ key, requestId, note, cardNumber, publishInterviewSelection, onProgress });
  }
  return sheetRequest({
    action: 'update',
    key,
    requestId,
    status: toSheetStatus(status),
    note,
    completionMessage: status === 'needs_info' ? completionMessage : undefined,
    cardNumber,
    publishInterviews: false,
    publishInterviewSelection
  });
}

export function createArtistEditLink({ key, requestId }) {
  if (!window.SHEETS_WEB_APP_URL) {
    return localAdminRequest('/api/admin/artist-edit-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId })
    });
  }
  return sheetRequest({ action: 'artist-edit-link', key, requestId });
}

export async function setArtistAccountActive({ key, requestId, active }) {
  if (typeof active !== 'boolean') throw new Error('حالة الحساب غير صالحة.');
  if (!window.SHEETS_WEB_APP_URL) {
    return localAdminRequest(`/api/admin/artists/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active })
    });
  }
  const result = await sheetRequest({
    action: 'artist-account-status', key, requestId, active: String(active)
  });
  if (result?.ok !== true || typeof result.active !== 'boolean') {
    throw new Error(result?.error || 'artist-account-control-not-deployed');
  }
  return result;
}

export function reviewArtistEdit({ key, changeId, decision, note, publishInterviewIds = [], correctionReviewVersion }) {
  if (!window.SHEETS_WEB_APP_URL) {
    return localAdminRequest(`/api/admin/artist-edits/${encodeURIComponent(changeId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, note, publishInterviewIds })
    });
  }
  const publishInterviewSelection = interviewSelectionFromIds(publishInterviewIds, changeId, true);
  return sheetRequest({ action: 'review-artist-edit', key, changeId, decision, note, publishInterviewSelection, correctionReviewVersion });
}

function interviewSelectionFromIds(ids, prefix, editSelection = false) {
  const selected = new Set(Array.isArray(ids) ? ids : []);
  const orders = [...selected].map((id) => {
    const value = String(id || '');
    const editPrefix = `${prefix}-interview-`;
    const orderText = editSelection
      ? (value.startsWith(editPrefix) ? value.slice(editPrefix.length) : '')
      : (value.match(/-INTERVIEW-(\d+)$/)?.[1] || '');
    return /^\d+$/.test(orderText) ? Number(orderText) : 0;
  });
  if (orders.some((order) => !Number.isSafeInteger(order) || order < 1 || order > 500)
    || new Set(orders).size !== orders.length) return '';
  const selectedOrders = new Set(orders);
  const length = Math.max(0, ...orders);
  return Array.from({ length }, (_, index) => selectedOrders.has(index + 1) ? '1' : '0').join('');
}

function bilingual(arabic, english) {
  return { ar: String(arabic || '').trim(), en: String(english || '').trim() };
}

function splitLines(value) {
  return String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function parseSocials(value) {
  return splitLines(value).map((line) => {
    const separator = line.indexOf(':');
    if (separator < 0) return { platform: line, url: '' };
    return {
      platform: line.slice(0, separator).trim().toLowerCase(),
      url: line.slice(separator + 1).trim()
    };
  }).filter((item) => item.url);
}

function driveFile(url, name) {
  if (!url) return null;
  const match = String(url).match(/\/file\/d\/([A-Za-z0-9_-]+)/) || String(url).match(/[?&]id=([A-Za-z0-9_-]+)/);
  return { url: String(url), name: name || '', type: '', driveId: match ? match[1] : '' };
}

function driveThumb(file, size = 480) {
  if (!file) return '';
  if (file.url.startsWith('data:')) return file.url;
  if (!file.driveId) return '';
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(file.driveId)}&sz=w${size}`;
}

function safeCount(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 && count <= 9999 ? count : 0;
}

/* Sheet rows become the same shape the dashboard already renders. */
export function mapPendingArtistEdits(data) {
  const edits = Array.isArray(data?.edits) ? data.edits : [];
  const works = Array.isArray(data?.editWorks) ? data.editWorks : [];
  const certificates = Array.isArray(data?.editCertificates) ? data.editCertificates : [];
  const interviews = Array.isArray(data?.editInterviews) ? data.editInterviews : [];
  const releases = Array.isArray(data?.editReleases) ? data.editReleases : [];
  const reviewableStatuses = new Set(['بانتظار الموافقة', 'جارٍ الاعتماد']);
  return edits.filter((edit) => reviewableStatuses.has(edit['الحالة'])).map((edit) => {
    const changeId = String(edit['رقم التعديل'] || '');
    let profile = {};
    try { profile = JSON.parse(edit['بيانات الملف المقترحة'] || '{}'); } catch { profile = {}; }
    const editWorks = works.filter((work) => work['رقم التعديل'] === changeId).map((work, index) => ({
      id: `${changeId}-work-${index + 1}`,
      title: bilingual(work['العنوان (عربي)'], work['العنوان (إنجليزي)']),
      year: String(work['السنة'] || ''),
      medium: bilingual(work['الوسيط (عربي)'], work['الوسيط (إنجليزي)']),
      description: bilingual(work['الوصف (عربي)'], work['الوصف (إنجليزي)']),
      image: driveFile(work['رابط الصورة'], work['العنوان (عربي)'] || `عمل ${index + 1}`)
    }));
    const editCertificates = certificates.filter((certificate) => certificate['رقم التعديل'] === changeId).map((certificate, index) => ({
      id: `${changeId}-certificate-${index + 1}`,
      title: bilingual(certificate['العنوان (عربي)'], certificate['العنوان (إنجليزي)']),
      issuer: bilingual(certificate['الجهة (عربي)'], certificate['الجهة (إنجليزي)']),
      year: String(certificate['السنة'] || ''),
      file: driveFile(certificate['رابط الملف'], certificate['العنوان (عربي)'] || `شهادة ${index + 1}`)
    }));
    const savedSelection = String(edit['اختيار نشر المقابلات'] || '');
    const publishSelection = /^[01]*$/.test(savedSelection) && savedSelection.length <= 500 ? savedSelection : '';
    const editInterviews = interviews.filter((interview) => interview['رقم التعديل'] === changeId)
      .slice().sort((a, b) => safeCount(a['ترتيب المقابلة']) - safeCount(b['ترتيب المقابلة']))
      .map((interview, index) => {
        const order = safeCount(interview['ترتيب المقابلة']) || index + 1;
        return {
          id: `${changeId}-interview-${order}`,
          title: bilingual(interview['العنوان (عربي)'], interview['العنوان (إنجليزي)']),
          url: String(interview['الرابط'] || ''),
          public: publishSelection.charAt(order - 1) === '1'
        };
      });
    const editReleases = releases.filter((release) => release['رقم التعديل'] === changeId)
      .slice().sort((a, b) => safeCount(a['ترتيب الإصدار']) - safeCount(b['ترتيب الإصدار']))
      .map((release, index) => {
        const order = safeCount(release['ترتيب الإصدار']) || index + 1;
        return {
          id: `${changeId}-release-${order}`,
          type: bilingual(release['النوع (عربي)'], release['النوع (إنجليزي)']),
          title: bilingual(release['العنوان (عربي)'], release['العنوان (إنجليزي)']),
          description: bilingual(release['الوصف (عربي)'], release['الوصف (إنجليزي)']),
          url: String(release['الرابط'] || '')
        };
      });
    const rawCurrentExhibitions = edit['عدد المعارض قبل التعديل'];
    const currentExhibitionCount = rawCurrentExhibitions == null || String(rawCurrentExhibitions).trim() === ''
      ? null
      : safeCount(rawCurrentExhibitions);
    return {
      id: changeId,
      changeId,
      requestId: String(edit['رقم الطلب'] || ''),
      status: edit['الحالة'] === 'جارٍ الاعتماد' ? 'approving' : 'pending',
      submittedAt: edit['تاريخ الإرسال'] || '',
      profile,
      correctionApprovalSupported: Number(data?.artistExistingEditProtocol) === 1,
      socialCorrectionApprovalSupported: Number(data?.artistSocialEditProtocol) === 1,
      correctionRecoveryRequired: edit['تعذر تأكيد الاعتماد'] === true,
      works: editWorks,
      certificates: editCertificates,
      interviews: editInterviews,
      releases: editReleases,
      currentExhibitionCount,
      currentCounts: {
        works: safeCount(edit['عدد الأعمال الحالية']),
        certificates: safeCount(edit['عدد الشهادات الحالية']),
        interviews: safeCount(edit['عدد المقابلات الحالية']),
        releases: safeCount(edit['عدد الإصدارات الحالية'])
      },
      reviewNote: edit['ملاحظات الإدارة'] || ''
    };
  });
}

export function mapSheetData(data) {
  const requests = Array.isArray(data?.requests) ? data.requests : [];
  const works = Array.isArray(data?.works) ? data.works : [];
  const certificates = Array.isArray(data?.certificates) ? data.certificates : [];
  const interviews = Array.isArray(data?.interviews) ? data.interviews : [];
  const releases = Array.isArray(data?.releases) ? data.releases : [];
  const byRequest = (rows) => rows.reduce((map, row) => {
    const id = row['رقم الطلب'];
    if (!id) return map;
    map[id] = map[id] || [];
    map[id].push(row);
    return map;
  }, {});

  const worksByRequest = byRequest(works);
  const certificatesByRequest = byRequest(certificates);
  const interviewsByRequest = byRequest(interviews);
  const releasesByRequest = byRequest(releases);

  return requests.map((row) => {
    const id = row['رقم الطلب'];
    const status = STATUS_TO_KEY[row['الحالة']] || 'pending';
    const socials = parseSocials(row['روابط التواصل']);
    const profileImage = driveFile(row['صورة الفنان'], 'صورة الفنان');
    const workItems = (worksByRequest[id] || []).map((work, index) => {
      const image = driveFile(work['رابط الصورة'], work['العنوان (عربي)'] || `عمل ${index + 1}`);
      return {
        id: `${id}-work-${index + 1}`,
        title: bilingual(work['العنوان (عربي)'], work['العنوان (إنجليزي)']),
        year: String(work['السنة'] || ''),
        medium: bilingual(work['الوسيط (عربي)'], work['الوسيط (إنجليزي)']),
        description: bilingual(work['الوصف (عربي)'], work['الوصف (إنجليزي)']),
        image,
        public: false
      };
    });
    const certificateItems = (certificatesByRequest[id] || []).map((certificate, index) => {
      const file = driveFile(certificate['رابط الملف'], certificate['العنوان (عربي)'] || `شهادة ${index + 1}`);
      return {
        id: `${id}-certificate-${index + 1}`,
        title: bilingual(certificate['العنوان (عربي)'], certificate['العنوان (إنجليزي)']),
        issuer: bilingual(certificate['الجهة (عربي)'], certificate['الجهة (إنجليزي)']),
        year: String(certificate['السنة'] || ''),
        file,
        public: false
      };
    });

    const interviewItems = (interviewsByRequest[id] || []).slice().sort((a, b) => safeCount(a['ترتيب المقابلة']) - safeCount(b['ترتيب المقابلة'])).map((interview, index) => ({
      id: String(interview['معرف المقابلة'] || `${id}-interview-${index + 1}`),
      title: bilingual(interview['العنوان (عربي)'], interview['العنوان (إنجليزي)']),
      url: String(interview['الرابط'] || ''),
      public: interview['النشر للعامة'] === 'نعم'
    }));
    const releaseItems = (releasesByRequest[id] || []).slice()
      .sort((a, b) => safeCount(a['ترتيب الإصدار']) - safeCount(b['ترتيب الإصدار']))
      .map((release, index) => ({
        id: String(release['معرف الإصدار'] || `${id}-release-${index + 1}`),
        type: bilingual(release['النوع (عربي)'], release['النوع (إنجليزي)']),
        title: bilingual(release['العنوان (عربي)'], release['العنوان (إنجليزي)']),
        description: bilingual(release['الوصف (عربي)'], release['الوصف (إنجليزي)']),
        url: String(release['الرابط'] || ''),
        public: release['النشر للعامة'] === 'نعم'
      }));

    return {
      id,
      source: 'sheet',
      status,
      approvalProgress: row['تقدم الاعتماد'] && typeof row['تقدم الاعتماد'] === 'object'
        ? {
          processedFiles: safeCount(row['تقدم الاعتماد'].processedFiles),
          totalFiles: safeCount(row['تقدم الاعتماد'].totalFiles),
          failedFiles: safeCount(row['تقدم الاعتماد'].failedFiles)
        }
        : null,
      submittedAt: row['التاريخ'],
      profile: {
        displayName: bilingual(row['الاسم (عربي)'], row['الاسم (إنجليزي)']),
        city: bilingual(row['المدينة (عربي)'], row['المدينة (إنجليزي)']),
        specialty: bilingual(row['التخصص (عربي)'], row['التخصص (إنجليزي)']),
        bio: bilingual(row['النبذة (عربي)'], row['النبذة (إنجليزي)']),
        exhibitionCount: safeCount(row['عدد المعارض']),
        socials,
        image: profileImage
      },
      contact: { email: row['البريد'], phone: row['الجوال'] },
      works: workItems,
      certificates: certificateItems,
      interviews: interviewItems,
      releases: releaseItems,
      reviewNote: row['ملاحظات الإدارة'] || '',
      completionMessage: row['رسالة استكمال للفنان'] || '',
      cardNumber: row['رقم البطاقة'] || '',
      accountActive: String(row['حالة الحساب'] || '').trim() !== 'معطل'
    };
  });
}

export { driveThumb, STATUS_TO_KEY, KEY_TO_STATUS };
