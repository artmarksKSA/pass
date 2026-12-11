import { isArtistExpired } from './artist-validity.js?v=20261209ak';

/*
 * Published artist profiles, read from the registry sheet.
 *
 * This is the public side of the bridge: no admin key, and the script only
 * answers with requests that were approved, without contact details or
 * uploaded certificate files. Approved certificate details are included in the
 * public profile, alongside summary counts. The profile page falls back to the
 * local registry when the sheet is unreachable.
 */

const CALLBACK_PREFIX = '__basamatPublic';
let callbackSequence = 0;

function scriptUrl() {
  const url = window.SHEETS_WEB_APP_URL;
  if (!url) throw new Error('sheets-not-configured');
  return new URL(url);
}

function localArtistRequest(path, params) {
  const url = new URL(path, location.origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  });
  return fetch(url.toString(), { headers: { Accept: 'application/json' } })
    .then((response) => response.json())
    .then((payload) => {
      if (!payload?.ok) throw new Error(payload?.error || 'artist-edit-link-invalid');
      return payload;
    });
}

function publicRequest(params, { timeout = 15000 } = {}) {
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

export async function loadSubmissionCapabilities() {
  const payload = await publicRequest({ action: 'capabilities' });
  const maxItemsPerType = Number(payload?.maxItemsPerType);
  const maxItemsPerChunk = Number(payload?.maxItemsPerChunk);
  if (payload?.ok !== true || payload.uploadProtocol !== 2
    || !Number.isSafeInteger(maxItemsPerType) || maxItemsPerType < 1
    || !Number.isSafeInteger(maxItemsPerChunk) || maxItemsPerChunk < 1) {
    throw new Error('sheets-upload-protocol-outdated');
  }
  return {
    ...payload,
    maxItemsPerType,
    maxItemsPerChunk,
    interviewProtocol: Number(payload.interviewProtocol) || 0,
    releaseProtocol: Number(payload.releaseProtocol) || 0
  };
}

export async function loadSubmissionStatus(requestId) {
  const payload = await publicRequest({ action: 'status', requestId });
  if (payload?.ok !== true || payload.requestId !== requestId) throw new Error('sheets-status-unavailable');
  return payload;
}

export async function loadPublishedArtist(id) {
  const wanted = String(id || '').trim().toLowerCase();
  if (!wanted) return null;
  const payload = await publicRequest({ action: 'profiles' });
  if (!payload?.ok || !Array.isArray(payload.artists)) return null;
  const artist = payload.artists.find((entry) => [entry.id, entry.cardNumber]
    .some((value) => String(value || '').trim().toLowerCase() === wanted));
  return artist && !isArtistExpired(artist, new Date(), 'Asia/Riyadh') ? artist : null;
}

export async function loadArtistEditor(requestId, token) {
  if (!window.SHEETS_WEB_APP_URL) {
    return localArtistRequest('/api/artist-editor', { requestId, token });
  }
  const payload = await publicRequest({ action: 'artist-editor', requestId, token });
  if (!payload?.ok) throw new Error(payload?.error || 'artist-edit-link-invalid');
  return payload;
}

export async function loadArtistEditStatus(requestId, token, changeId) {
  if (!window.SHEETS_WEB_APP_URL) {
    return localArtistRequest('/api/artist-edit-status', { requestId, token, changeId });
  }
  const payload = await publicRequest({ action: 'artist-edit-status', requestId, token, changeId });
  if (!payload?.ok) throw new Error(payload?.error || 'artist-edit-status-unavailable');
  return payload;
}
