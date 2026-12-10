/*
 * Sends applications to Google Sheets through Apps Script. Large submissions
 * use small sequential batches so portfolios with hundreds of files stay under
 * the web app's request-size limit.
 */

import { loadArtistEditStatus, loadSubmissionCapabilities, loadSubmissionStatus } from './sheets-public.js?v=20261209ad';

const MAX_IMAGE_EDGE = 1600;
const IMAGE_QUALITY = 0.82;
const MAX_ITEMS_PER_TYPE = 500;
const BATCH_SIZE = 4;
const LEGACY_MAX_ITEMS_PER_TYPE = 4;
const EXTENSION_BY_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf']
]);

function createRequestId() {
  const year = new Date().getFullYear();
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `REQ-${year}-${suffix}`;
}

function readAsBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('file-read-failed'));
    reader.readAsDataURL(blob);
  });
}

async function compressImage(file) {
  if (!file.type.startsWith('image/')) return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0, width, height);
  if (bitmap.close) bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', IMAGE_QUALITY));
  return blob || file;
}

async function filePart(file, name) {
  if (!file) return null;
  const prepared = await compressImage(file);
  const mime = prepared.type || file.type || 'application/octet-stream';
  const originalExtension = String(file.name || '').match(/\.[A-Za-z0-9]{1,5}$/)?.[0] || '';
  const baseName = String(name || file.name || 'attachment').replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'attachment';
  return {
    name: `${baseName}${EXTENSION_BY_MIME.get(mime) || originalExtension}`,
    type: mime,
    base64: await readAsBase64(prepared)
  };
}

export async function buildSheetsPayload({ requestId, payload, profileImage, workFiles, certificateFiles }) {
  const files = await Promise.all([
    filePart(profileImage, 'portrait'),
    ...workFiles.map((file, index) => filePart(file, `work-${index + 1}`)),
    ...certificateFiles.map((file, index) => filePart(file, `certificate-${index + 1}`))
  ]);
  return {
    requestId,
    submittedAt: new Date().toISOString(),
    profile: payload.profile,
    contact: payload.contact,
    works: payload.works.map((work, index) => ({ ...work, image: files[1 + index] })),
    certificates: payload.certificates.map((certificate, index) => ({ ...certificate, file: files[1 + workFiles.length + index] })),
    profileImage: files[0]
  };
}

async function uploadItemBatches(url, requestId, kind, records, files, batchSize, onBatchUploaded, postAction = submitToSheets, extra = {}) {
  for (let offset = 0; offset < records.length; offset += batchSize) {
    const items = await Promise.all(records.slice(offset, offset + batchSize).map(async (record, indexInBatch) => {
      const index = offset + indexInBatch;
      const { fileField, ...details } = record;
      const packedFile = await filePart(files[index], `${kind}-${index + 1}`);
      return kind === 'works'
        ? { ...details, index, image: packedFile }
        : { ...details, index, file: packedFile };
    }));
    await postAction(url, { action: 'append', requestId, kind, items, ...extra });
    onBatchUploaded?.(items.length, kind);
  }
}

export function createArtistEditId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `EDIT-${suffix}`;
}

async function postArtistEditAction(url, payload) {
  if (url) return submitToSheets(url, payload);
  const response = await fetch('/api/artist-edits', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) throw new Error(result?.error || 'تعذر إرسال التعديل.');
  return result;
}

export async function submitArtistEditInChunks(url, {
  requestId,
  token,
  changeId = createArtistEditId(),
  profile,
  works: workRecords = [],
  certificates: certificateRecords = [],
  workFiles = [],
  certificateFiles = [],
  limits = {},
  onProgress
}) {
  const works = Array.isArray(workRecords) ? workRecords : [];
  const certificates = Array.isArray(certificateRecords) ? certificateRecords : [];
  const maxNewWorks = Math.max(0, Number(limits.maxNewWorks ?? MAX_ITEMS_PER_TYPE));
  const maxNewCertificates = Math.max(0, Number(limits.maxNewCertificates ?? MAX_ITEMS_PER_TYPE));
  if (works.length > MAX_ITEMS_PER_TYPE || certificates.length > MAX_ITEMS_PER_TYPE
    || works.length > maxNewWorks || certificates.length > maxNewCertificates) {
    throw new Error('application-item-limit');
  }
  if (!requestId || !token || !changeId || !profile
    || !Array.isArray(workFiles) || workFiles.length !== works.length
    || !Array.isArray(certificateFiles) || certificateFiles.length !== certificates.length) {
    throw new Error('application-files-missing');
  }

  const start = await postArtistEditAction(url, {
    action: 'artist-edit-start', requestId, token, changeId,
    profile,
    worksCount: works.length,
    certificatesCount: certificates.length
  });
  if (!start?.ok) throw new Error(start?.error || 'sheets-error');

  const batchSize = BATCH_SIZE;
  const totalItems = works.length + certificates.length;
  let uploadedItems = 0;
  const onBatchUploaded = (count, kind) => {
    uploadedItems += count;
    onProgress?.({ completed: uploadedItems, total: totalItems, kind });
  };
  const context = { token, changeId, action: 'artist-edit-append' };
  await uploadItemBatches(url, requestId, 'works', works, workFiles, batchSize, onBatchUploaded, postArtistEditAction, context);
  await uploadItemBatches(url, requestId, 'certificates', certificates, certificateFiles, batchSize, onBatchUploaded, postArtistEditAction, context);

  const complete = await postArtistEditAction(url, {
    action: 'artist-edit-complete', requestId, token, changeId
  });
  if (!complete?.ok) throw new Error(complete?.error || 'sheets-error');

  let status;
  try {
    status = await loadArtistEditStatus(requestId, token, changeId);
  } catch {
    throw new Error('sheets-upload-unverified');
  }
  const isPending = ['pending', 'بانتظار الموافقة'].includes(status.status);
  if (!isPending || Number(status.expectedWorks) !== works.length
    || Number(status.expectedCertificates) !== certificates.length
    || Number(status.savedWorks) !== works.length
    || Number(status.savedCertificates) !== certificates.length) {
    throw new Error('sheets-upload-incomplete');
  }
  return { ok: true, changeId, status: 'pending', verified: true };
}

export async function submitApplicationInChunks(url, {
  requestId,
  payload,
  profileImage,
  workFiles,
  certificateFiles,
  onProgress
}) {
  const works = Array.isArray(payload?.works) ? payload.works : [];
  const certificates = Array.isArray(payload?.certificates) ? payload.certificates : [];
  if (works.length < 1 || works.length > MAX_ITEMS_PER_TYPE || certificates.length > MAX_ITEMS_PER_TYPE) {
    throw new Error('application-item-limit');
  }
  if (!Array.isArray(workFiles) || workFiles.length !== works.length
    || !Array.isArray(certificateFiles) || certificateFiles.length !== certificates.length) {
    throw new Error('application-files-missing');
  }

  let capabilities;
  try {
    capabilities = await loadSubmissionCapabilities();
  } catch {
    if (works.length <= LEGACY_MAX_ITEMS_PER_TYPE && certificates.length <= LEGACY_MAX_ITEMS_PER_TYPE) {
      const legacyPayload = await buildSheetsPayload({ requestId, payload, profileImage, workFiles, certificateFiles });
      return submitToSheets(url, legacyPayload);
    }
    throw new Error('sheets-upload-protocol-outdated');
  }
  if (Math.max(works.length, certificates.length) > Math.min(MAX_ITEMS_PER_TYPE, capabilities.maxItemsPerType)) {
    throw new Error('application-item-limit');
  }

  const existingStatus = await loadSubmissionStatus(requestId).catch(() => null);
  if (existingStatus?.status === 'complete') {
    if (Number(existingStatus.expectedWorks) !== works.length
      || Number(existingStatus.expectedCertificates) !== certificates.length
      || Number(existingStatus.savedWorks) !== works.length
      || Number(existingStatus.savedCertificates) !== certificates.length) {
      throw new Error('sheets-upload-incomplete');
    }
    return { ok: true, applicationId: existingStatus.applicationId || requestId, verified: true, duplicate: true };
  }

  const batchSize = Math.min(BATCH_SIZE, capabilities.maxItemsPerChunk);
  const startResult = await submitToSheets(url, {
    action: 'start',
    requestId,
    submittedAt: new Date().toISOString(),
    profile: payload.profile,
    contact: payload.contact,
    worksCount: works.length,
    certificatesCount: certificates.length,
    profileImage: await filePart(profileImage, 'portrait')
  });
  if (!startResult?.ok) throw new Error(startResult?.error || 'sheets-error');

  const totalItems = works.length + certificates.length + (profileImage ? 1 : 0);
  let uploadedItems = profileImage ? 1 : 0;
  const onBatchUploaded = (count, kind) => {
    uploadedItems += count;
    onProgress?.({ completed: uploadedItems, total: totalItems, kind });
  };
  await uploadItemBatches(url, requestId, 'works', works, workFiles, batchSize, onBatchUploaded);
  await uploadItemBatches(url, requestId, 'certificates', certificates, certificateFiles, batchSize, onBatchUploaded);

  const result = await submitToSheets(url, { action: 'complete', requestId });
  if (!result?.ok) throw new Error(result?.error || 'sheets-error');
  let status;
  try {
    status = await loadSubmissionStatus(requestId);
  } catch {
    throw new Error('sheets-upload-unverified');
  }
  if (status.status !== 'complete'
    || Number(status.expectedWorks) !== works.length
    || Number(status.expectedCertificates) !== certificates.length
    || Number(status.savedWorks) !== works.length
    || Number(status.savedCertificates) !== certificates.length) {
    throw new Error('sheets-upload-incomplete');
  }
  return { ok: true, applicationId: status.applicationId || result.applicationId || requestId, verified: true };
}

export async function submitToSheets(url, payload) {
  const body = JSON.stringify(payload);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    const text = await response.text();
    let result = null;
    try {
      result = JSON.parse(text);
    } catch {
      /* Some Apps Script deployments return a redirect page instead of JSON. */
    }
    if (!response.ok || !result || !result.ok) {
      throw new Error((result && result.error) || 'sheets-error');
    }
    return result;
  } catch (error) {
    /* Apps Script may save the POST but hide its response behind CORS. */
    if (!(error instanceof TypeError)) throw error;
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    return { ok: true, applicationId: payload.requestId, responseOpaque: true };
  }
}

export { createRequestId };
