/*
 * Sends applications to Google Sheets through Apps Script. Large submissions
 * use small sequential batches to stay under request-size limits and recover
 * cleanly if an upload is interrupted.
 */

import { loadApplicationCompletion, loadApplicationDraftStatus, loadArtistEditStatus, loadSubmissionCapabilities, loadSubmissionStatus } from './sheets-public.js?v=20261209ce';

const MAX_IMAGE_EDGE = 1600;
const IMAGE_QUALITY = 0.82;
const MAX_OPTIONAL_ITEMS_PER_TYPE = 500;
const BATCH_SIZE = 4;
const LEGACY_MAX_ITEMS_PER_TYPE = 4;
const EXTENSION_BY_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf']
]);

function hasPublicContactLinks(profile) {
  return Array.isArray(profile?.socials) && profile.socials.some((item) =>
    ['email', 'whatsapp'].includes(String(item?.platform || '').trim().toLowerCase())
      && Boolean(String(item?.url || '').trim()));
}

function requirePublicSocialsProtocol(profile, capabilities) {
  if (hasPublicContactLinks(profile) && Number(capabilities?.publicSocialsProtocol) !== 1) {
    throw new Error('sheets-public-socials-outdated');
  }
}

function createRequestId() {
  const year = new Date().getFullYear();
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `REQ-${year}-${suffix}`;
}

async function readAsBase64(blob) {
  try {
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const comma = result.indexOf(',');
        const encoded = comma >= 0 ? result.slice(comma + 1) : '';
        if (!encoded) reject(new Error('file-read-failed'));
        else resolve(encoded);
      };
      reader.onerror = reader.onabort = () => reject(new Error('file-read-failed'));
      reader.readAsDataURL(blob);
    });
  } catch {
    // Some browsers cannot read a selected file via FileReader even though
    // Blob.arrayBuffer can still access it. Never treat a failed/empty read as
    // a successful upload. Limit chunks to avoid exceeding call stack limits.
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (!bytes.length) throw new Error('empty');
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      return btoa(binary);
    } catch {
      throw new Error('file-read-failed');
    }
  }
}

async function readAttachment(file, prepared) {
  try {
    try { return { base64: await readAsBase64(prepared), source: prepared }; } catch (error) {
      // If a generated canvas blob is unreadable, retry the original file.
      if (prepared === file) throw error;
      return { base64: await readAsBase64(file), source: file };
    }
  } catch {
    const error = new Error('file-read-failed');
    error.attachment = file;
    throw error;
  }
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
  const { base64, source } = await readAttachment(file, prepared);
  const mime = source.type || file.type || 'application/octet-stream';
  const originalExtension = String(file.name || '').match(/\.[A-Za-z0-9]{1,5}$/)?.[0] || '';
  const baseName = String(name || file.name || 'attachment').replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'attachment';
  return {
    name: `${baseName}${EXTENSION_BY_MIME.get(mime) || originalExtension}`,
    type: mime,
    base64
  };
}

function interviewRecords(value) {
  if (!Array.isArray(value)) return [];
  if (value.length > MAX_OPTIONAL_ITEMS_PER_TYPE) throw new Error('application-item-limit');
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('interview-url-invalid');
    if (typeof item.url !== 'string') throw new Error('interview-url-invalid');
    const rawUrl = item.url.trim();
    let url;
    try { url = new URL(rawUrl); } catch { throw new Error('interview-url-invalid'); }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || rawUrl.length > 2048) {
      throw new Error('interview-url-invalid');
    }
    const title = item.title;
    const hasTitle = typeof title === 'string' ? Boolean(title.trim())
      : Boolean(title && typeof title === 'object' && (String(title.ar || '').trim() || String(title.en || '').trim()));
    if (!hasTitle) throw new Error('interview-title-required');
    return { ...item, url: url.href };
  });
}

function hasLocalizedText(value, maxLength) {
  if (typeof value === 'string') return value.trim().length > 0 && value.trim().length <= maxLength;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const arabic = String(value.ar || '').trim();
  const english = String(value.en || '').trim();
  return (arabic.length > 0 || english.length > 0) && arabic.length <= maxLength && english.length <= maxLength;
}

function releaseRecords(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error('release-records-invalid');
  if (value.length > MAX_OPTIONAL_ITEMS_PER_TYPE) throw new Error('application-item-limit');
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('release-record-invalid');
    if (!hasLocalizedText(item.type, 60)) throw new Error('release-type-required');
    if (!hasLocalizedText(item.title, 120)) throw new Error('release-title-required');
    if (!hasLocalizedText(item.description, 300)) throw new Error('release-description-required');
    const rawUrl = item.url == null ? '' : String(item.url).trim();
    if (rawUrl.length > 2048) throw new Error('release-url-invalid');
    if (!rawUrl) return { ...item, url: '' };
    let url;
    try { url = new URL(rawUrl); } catch { throw new Error('release-url-invalid'); }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) throw new Error('release-url-invalid');
    return { ...item, url: url.href };
  });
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
    interviews: interviewRecords(payload.interviews),
    releases: releaseRecords(payload.releases),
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

async function uploadInterviewBatches(url, requestId, records, batchSize, onBatchUploaded, postAction = submitToSheets, extra = {}) {
  for (let offset = 0; offset < records.length; offset += batchSize) {
    const items = records.slice(offset, offset + batchSize).map((record, indexInBatch) => ({
      ...record, index: offset + indexInBatch
    }));
    await postAction(url, { action: 'append', requestId, kind: 'interviews', items, ...extra });
    onBatchUploaded?.(items.length, 'interviews');
  }
}

async function uploadReleaseBatches(url, requestId, records, batchSize, onBatchUploaded, postAction = submitToSheets, extra = {}) {
  for (let offset = 0; offset < records.length; offset += batchSize) {
    const items = records.slice(offset, offset + batchSize).map((record, indexInBatch) => ({
      ...record, index: offset + indexInBatch
    }));
    await postAction(url, { action: 'append', requestId, kind: 'releases', items, ...extra });
    onBatchUploaded?.(items.length, 'releases');
  }
}

export function createApplicationDraftId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const suffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `DRAFT-${suffix}`;
}

export function createApplicationDraftToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function draftFilePart(file) {
  const prepared = await compressImage(file);
  const { base64, source } = await readAttachment(file, prepared);
  const mime = source.type || file.type || 'application/octet-stream';
  const fallbackExtensions = new Map([
    ['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/webp', '.webp'], ['application/pdf', '.pdf']
  ]);
  const originalName = String(file.name || 'attachment').replace(/[\\/]/g, '-').replace(/[<>:"|?*]/g, '_');
  const baseName = originalName.replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'attachment';
  return {
    name: `${baseName}${fallbackExtensions.get(mime) || ''}`.slice(0, 120),
    type: mime,
    base64
  };
}

async function postApplicationDraftAction(url, payload) {
  if (url) return submitToSheets(url, payload);
  const response = await fetch('/api/application-drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) throw new Error(result?.error || 'application-draft-service-unavailable');
  return result;
}

async function uploadApplicationDraftFiles(url, draftId, token, kind, files, progress) {
  for (let offset = 0; offset < files.length; offset += BATCH_SIZE) {
    const items = await Promise.all(files.slice(offset, offset + BATCH_SIZE).map(async ({ index, file }) => ({
      index,
      file: await draftFilePart(file)
    })));
    await postApplicationDraftAction(url, {
      action: 'application-draft-append', draftId, token, kind, items
    });
    progress(items.length);
  }
}

export async function saveApplicationDraftInChunks(url, {
  draftId,
  token,
  data,
  profileImage,
  workFiles = [],
  certificateFiles = [],
  onProgress
}) {
  if (!/^DRAFT-[A-F0-9]{32}$/.test(String(draftId || ''))
    || !/^[A-F0-9]{64}$/i.test(String(token || ''))
    || !data || !Array.isArray(data.works) || !Array.isArray(data.certificates)
    || data.works.length !== workFiles.length || data.certificates.length !== certificateFiles.length) {
    throw new Error('application-draft-invalid');
  }
  if (url) {
    const capabilities = await loadSubmissionCapabilities();
    if (Number(capabilities.applicationDrafts) !== 1) throw new Error('sheets-drafts-outdated');
    requirePublicSocialsProtocol(data.profile, capabilities);
  }
  const started = await postApplicationDraftAction(url, {
    action: 'application-draft-start', draftId, token, data
  });
  if (started?.ok === false) throw new Error(started.error || 'application-draft-save-failed');

  const workItems = workFiles.flatMap((file, index) => file ? [{ index, file }] : []);
  const certificateItems = certificateFiles.flatMap((file, index) => file ? [{ index, file }] : []);
  const total = (profileImage ? 1 : 0) + workItems.length + certificateItems.length;
  let completed = 0;
  const progress = (count) => {
    completed += count;
    onProgress?.({ completed, total });
  };
  if (profileImage) await uploadApplicationDraftFiles(url, draftId, token, 'profile', [{ index: 0, file: profileImage }], progress);
  await uploadApplicationDraftFiles(url, draftId, token, 'works', workItems, progress);
  await uploadApplicationDraftFiles(url, draftId, token, 'certificates', certificateItems, progress);

  const finished = await postApplicationDraftAction(url, {
    action: 'application-draft-complete', draftId, token
  });
  if (finished?.ok === false) throw new Error(finished.error || 'application-draft-save-failed');
  const status = await loadApplicationDraftStatus(draftId, token);
  if (status.status !== 'saved') throw new Error('application-draft-save-unverified');
  return status;
}

export async function deleteApplicationDraft(url, { draftId, token }) {
  if (!/^DRAFT-[A-F0-9]{32}$/.test(String(draftId || '')) || !/^[A-F0-9]{64}$/i.test(String(token || ''))) {
    throw new Error('application-draft-invalid');
  }
  return postApplicationDraftAction(url, { action: 'application-draft-delete', draftId, token });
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

export async function cancelPendingArtistEdit(url, { requestId, token, changeId }) {
  if (!requestId || !token || !/^[A-Za-z0-9-]{8,80}$/.test(String(changeId || ''))) {
    throw new Error('artist-edit-cancel-unavailable');
  }
  return postArtistEditAction(url, { action: 'artist-edit-cancel', requestId, token, changeId });
}

export async function submitArtistEditInChunks(url, {
  requestId,
  token,
  changeId = createArtistEditId(),
  profile,
  profileChanges, profileImage, profileRevision,
  existingItemChanges,
  works: workRecords = [],
  certificates: certificateRecords = [],
  interviews: interviewRecordsInput = [],
  releases: releaseRecordsInput = [],
  workFiles = [],
  certificateFiles = [],
  limits = {},
  onProgress
}) {
  const works = Array.isArray(workRecords) ? workRecords : [];
  const certificates = Array.isArray(certificateRecords) ? certificateRecords : [];
  const interviews = interviewRecords(interviewRecordsInput);
  const releases = releaseRecords(releaseRecordsInput);
  const maxNewInterviews = Math.max(0, Number(limits.maxNewInterviews ?? MAX_OPTIONAL_ITEMS_PER_TYPE));
  const maxNewReleases = Math.max(0, Number(limits.maxNewReleases ?? MAX_OPTIONAL_ITEMS_PER_TYPE));
  if (interviews.length > MAX_OPTIONAL_ITEMS_PER_TYPE || releases.length > MAX_OPTIONAL_ITEMS_PER_TYPE
    || interviews.length > maxNewInterviews || releases.length > maxNewReleases) {
    throw new Error('application-item-limit');
  }
  if (!requestId || !token || !changeId || !profile
    || !Array.isArray(workFiles) || workFiles.length !== works.length
    || !Array.isArray(certificateFiles) || certificateFiles.length !== certificates.length) {
    throw new Error('application-files-missing');
  }

  const hasExistingChanges = Boolean(profileChanges) || Boolean(existingItemChanges
    && Object.values(existingItemChanges).some((items) => !Array.isArray(items) || items.length));
  let batchSize = BATCH_SIZE;
  // Older deployments silently ignore unknown fields. Never send edits to an
  // endpoint unless it explicitly guarantees complete correction support.
  if (!url && hasExistingChanges) throw new Error('artist-existing-edit-unavailable');
  if (url) {
    const capabilities = await loadSubmissionCapabilities();
    batchSize = Math.min(BATCH_SIZE, capabilities.maxItemsPerChunk);
    if (hasExistingChanges && Number(capabilities.artistExistingEditProtocol) !== 1) throw new Error('artist-existing-edit-unavailable');
    if (profileChanges?.fields && Object.prototype.hasOwnProperty.call(profileChanges.fields, 'روابط التواصل')
      && Number(capabilities.artistSocialEditProtocol) !== 1) throw new Error('artist-existing-edit-unavailable');
    if (interviews.length && Number(capabilities.interviewProtocol) !== 1) throw new Error('sheets-interviews-outdated');
    if (releases.length && Number(capabilities.releaseProtocol) !== 1) throw new Error('sheets-releases-outdated');
  }

  const effectiveProfileChanges = profileImage ? { ...(profileChanges || {}), revision: profileChanges?.revision || profileRevision, fields: { ...(profileChanges?.fields || {}), 'صورة الفنان': '__profile_image_pending__' } } : profileChanges; const start = await postArtistEditAction(url, {
    action: 'artist-edit-start', requestId, token, changeId,
    profile,
    ...(effectiveProfileChanges ? { profileChanges: effectiveProfileChanges } : {}),
    ...(hasExistingChanges && existingItemChanges ? { existingItemChanges } : {}),
    worksCount: works.length,
    certificatesCount: certificates.length,
    interviewsCount: interviews.length,
    releasesCount: releases.length
  });
  if (!start?.ok) throw new Error(start?.error || 'sheets-error');

  const totalItems = works.length + certificates.length + interviews.length + releases.length + (profileImage ? 1 : 0);
  let uploadedItems = 0;
  const onBatchUploaded = (count, kind) => {
    uploadedItems += count;
    onProgress?.({ completed: uploadedItems, total: totalItems, kind });
  };
  const context = { token, changeId, action: 'artist-edit-append' };
  if (profileImage) await uploadItemBatches(url, requestId, 'profile', [{}], [profileImage], 1, onBatchUploaded, postArtistEditAction, context); await uploadItemBatches(url, requestId, 'works', works, workFiles, batchSize, onBatchUploaded, postArtistEditAction, context); await uploadItemBatches(url, requestId, 'works', works, workFiles, batchSize, onBatchUploaded, postArtistEditAction, context);
  await uploadItemBatches(url, requestId, 'certificates', certificates, certificateFiles, batchSize, onBatchUploaded, postArtistEditAction, context);
  await uploadInterviewBatches(url, requestId, interviews, batchSize, onBatchUploaded, postArtistEditAction, context);
  await uploadReleaseBatches(url, requestId, releases, batchSize, onBatchUploaded, postArtistEditAction, context);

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
    || Number(status.savedCertificates) !== certificates.length
    || Number(status.expectedInterviews ?? 0) !== interviews.length
    || Number(status.savedInterviews ?? 0) !== interviews.length
    || Number(status.expectedReleases ?? 0) !== releases.length
    || Number(status.savedReleases ?? 0) !== releases.length) {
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
  completion = null,
  onProgress,
  onStarted
}) {
  const works = Array.isArray(payload?.works) ? payload.works : [];
  const certificates = Array.isArray(payload?.certificates) ? payload.certificates : [];
  const interviews = interviewRecords(payload?.interviews);
  const releases = releaseRecords(payload?.releases);
  if (works.length < 1 || interviews.length > MAX_OPTIONAL_ITEMS_PER_TYPE
    || releases.length > MAX_OPTIONAL_ITEMS_PER_TYPE) {
    throw new Error('application-item-limit');
  }
  if (!Array.isArray(workFiles) || workFiles.length !== works.length
    || !Array.isArray(certificateFiles) || certificateFiles.length !== certificates.length) {
    throw new Error('application-files-missing');
  }
  if (completion && (completion.requestId !== requestId || !completion.token)) {
    throw new Error('application-completion-link-invalid');
  }

  let capabilities;
  try {
    capabilities = await loadSubmissionCapabilities();
  } catch {
    if (completion) throw new Error('application-completion-outdated');
    if (hasPublicContactLinks(payload?.profile)) throw new Error('sheets-public-socials-outdated');
    if (releases.length) throw new Error('sheets-releases-outdated');
    if (interviews.length) throw new Error('sheets-interviews-outdated');
    if (works.length <= LEGACY_MAX_ITEMS_PER_TYPE && certificates.length <= LEGACY_MAX_ITEMS_PER_TYPE) {
      const legacyPayload = await buildSheetsPayload({ requestId, payload, profileImage, workFiles, certificateFiles });
      return submitToSheets(url, legacyPayload);
    }
    throw new Error('sheets-upload-protocol-outdated');
  }
  requirePublicSocialsProtocol(payload?.profile, capabilities);
  if (interviews.length && Number(capabilities.interviewProtocol) !== 1) {
    throw new Error('sheets-interviews-outdated');
  }
  if (releases.length && Number(capabilities.releaseProtocol) !== 1) {
    throw new Error('sheets-releases-outdated');
  }
  if (completion && Number(capabilities.applicationCompletion) !== 1) {
    throw new Error('application-completion-outdated');
  }
  if (completion) {
    const completionStatus = await loadApplicationCompletion(requestId, completion.token);
    if (completionStatus.status === 'complete') {
      return { ok: true, applicationId: requestId, verified: true, duplicate: true };
    }
  }

  const existingStatus = completion ? null : await loadSubmissionStatus(requestId).catch(() => null);
  if (existingStatus?.status === 'complete') {
    if (Number(existingStatus.expectedWorks) !== works.length
      || Number(existingStatus.expectedCertificates) !== certificates.length
      || Number(existingStatus.expectedInterviews ?? 0) !== interviews.length
      || Number(existingStatus.expectedReleases ?? 0) !== releases.length
      || Number(existingStatus.savedWorks) !== works.length
      || Number(existingStatus.savedCertificates) !== certificates.length
      || Number(existingStatus.savedInterviews ?? 0) !== interviews.length
      || Number(existingStatus.savedReleases ?? 0) !== releases.length) {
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
    interviewsCount: interviews.length,
    releasesCount: releases.length,
    profileImage: await filePart(profileImage, completion ? 'portrait-completion' : 'portrait'),
    ...(completion ? { completionToken: completion.token } : {})
  });
  if (!startResult?.ok) throw new Error(startResult?.error || 'sheets-error');
  if (startResult.complete) return { ok: true, applicationId: requestId, verified: true, duplicate: true };
  onStarted?.(startResult);

  const totalItems = works.length + certificates.length + interviews.length + releases.length + (profileImage ? 1 : 0);
  let uploadedItems = profileImage ? 1 : 0;
  const onBatchUploaded = (count, kind) => {
    uploadedItems += count;
    onProgress?.({ completed: uploadedItems, total: totalItems, kind });
  };
  const completionContext = completion ? { completionToken: completion.token } : {};
  await uploadItemBatches(url, requestId, 'works', works, workFiles, batchSize, onBatchUploaded, submitToSheets, completionContext);
  await uploadItemBatches(url, requestId, 'certificates', certificates, certificateFiles, batchSize, onBatchUploaded, submitToSheets, completionContext);
  await uploadInterviewBatches(url, requestId, interviews, batchSize, onBatchUploaded, submitToSheets, completionContext);
  await uploadReleaseBatches(url, requestId, releases, batchSize, onBatchUploaded, submitToSheets, completionContext);

  const result = await submitToSheets(url, { action: 'complete', requestId, ...completionContext });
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
    || Number(status.savedCertificates) !== certificates.length
    || Number(status.expectedInterviews ?? 0) !== interviews.length
    || Number(status.savedInterviews ?? 0) !== interviews.length
    || Number(status.expectedReleases ?? 0) !== releases.length
    || Number(status.savedReleases ?? 0) !== releases.length) {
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
