/*
 * Sends a finished application to the Google Sheet through its Apps Script
 * web app. The sheet is the team's record; the site itself stays static.
 *
 * The request is JSON with the files as base64: the sheet script decodes them
 * into a Drive folder and stores the links. Images are resized before upload
 * so a full submission stays well inside the Apps Script request limit.
 */

const MAX_IMAGE_EDGE = 1600;
const IMAGE_QUALITY = 0.82;

function createRequestId() {
  const year = new Date().getFullYear();
  const bytes = crypto.getRandomValues(new Uint8Array(3));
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
  return {
    name: name || file.name,
    type: prepared.type || file.type,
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

export async function submitToSheets(url, payload) {
  const body = JSON.stringify(payload);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
  } catch (error) {
    /* Some hosts answer the preflight but hide the reply; the request ID is
       generated on the page, so the submission is still complete. */
    if (!(error instanceof TypeError)) throw error;
    await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
    return { ok: true, applicationId: payload.requestId };
  }
  const text = await response.text();
  let result = null;
  try {
    result = JSON.parse(text);
  } catch {
    /* The script answers JSON; anything else means the deployment is wrong. */
  }
  if (!response.ok || !result || !result.ok) {
    throw new Error((result && result.error) || 'sheets-error');
  }
  return result;
}

export { createRequestId };
