import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicPath = resolve(root, 'data/public.json');
const data = JSON.parse(readFileSync(publicPath, 'utf8'));
const errors = [];
const privateKeys = new Set(['legalName', 'email', 'phone', 'address', 'accessToken', 'secret', 'internalNote', 'adminNote', 'reviewNotes', 'ownerName', 'purchaserName', 'privateImage', 'sourceDocument']);
const knownDomains = ['artmarks.net', 'artmarksgallary.shop', 'instagram.com', 'x.com', 'twitter.com', 'snapchat.com', 'youtube.com', 'youtu.be'];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function scanForPrivateKeys(value, path = 'data') {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (privateKeys.has(key)) errors.push(`Private field found at ${path}.${key}`);
    scanForPrivateKeys(child, `${path}.${key}`);
  }
}

function checkAsset(path, label) {
  check(typeof path === 'string' && path.startsWith('assets/'), `${label} must be a local assets/ path`);
  if (typeof path !== 'string' || !path.startsWith('assets/')) return;
  const target = resolve(root, path);
  check(target.startsWith(`${root}/`) && existsSync(target), `${label} asset not found: ${path}`);
}

function isAllowedHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && knownDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

check(data.schemaVersion === 1, 'schemaVersion must be 1');
check(Array.isArray(data.artists) && data.artists.length > 0, 'data.artists must contain at least one artist');
scanForPrivateKeys(data);
check(existsSync(resolve(root, 'card/index.html')), 'card print route is missing');
check(existsSync(resolve(root, 'card/card-print.css')), 'card print stylesheet is missing');
checkAsset(data.organization?.logo, 'organization.logo');
if (data.organization?.website) check(isAllowedHttps(data.organization.website), 'organization.website must use an approved HTTPS domain');

const artistIds = new Set();
for (const [artistIndex, artist] of (data.artists || []).entries()) {
  const label = `artists[${artistIndex}]`;
  check(typeof artist.id === 'string' && artist.id.length > 0, `${label}.id is required`);
  check(!artistIds.has(artist.id), `Duplicate artist id: ${artist.id}`);
  artistIds.add(artist.id);
  check(typeof artist.displayName === 'string' && artist.displayName.length > 0, `${label}.displayName is required`);
  checkAsset(artist.portrait, `${label}.portrait`);
  check(['active', 'review', 'expired', 'suspended', 'cancelled'].includes(artist.passport?.status), `${label}.passport.status is invalid`);

  const works = Array.isArray(artist.works) ? artist.works : [];
  const certificates = Array.isArray(artist.certificates) ? artist.certificates : [];
  const workIds = new Set();
  const certificateIds = new Set(certificates.map((certificate) => certificate.id));
  for (const [workIndex, work] of works.entries()) {
    const workLabel = `${label}.works[${workIndex}]`;
    check(typeof work.id === 'string' && work.id.length > 0, `${workLabel}.id is required`);
    check(!workIds.has(work.id), `Duplicate work id: ${work.id}`);
    workIds.add(work.id);
    checkAsset(work.image, `${workLabel}.image`);
    check(['verified', 'registered'].includes(work.certification), `${workLabel}.certification is invalid`);
    check(['marks', 'artist'].includes(work.source), `${workLabel}.source is invalid`);
    check(['available', 'acquired', 'exhibited', 'missing'].includes(work.status), `${workLabel}.status is invalid`);
    if (work.certification === 'verified') {
      check(typeof work.certificateNumber === 'string' && certificateIds.has(work.certificateNumber), `${workLabel} has no matching certificate record`);
    }
  }
  for (const [certificateIndex, certificate] of certificates.entries()) {
    const certificateLabel = `${label}.certificates[${certificateIndex}]`;
    check(typeof certificate.id === 'string' && certificate.id.length > 0, `${certificateLabel}.id is required`);
    check(certificateIds.size === certificates.length, `${label} contains duplicate certificate ids`);
    if (certificate.workId) check(workIds.has(certificate.workId), `${certificateLabel}.workId does not match a public work`);
  }
  if (artist.storeUrl) check(isAllowedHttps(artist.storeUrl), `${label}.storeUrl must use an approved HTTPS domain`);
  for (const social of artist.socials || []) check(isAllowedHttps(social.url), `${label} has an invalid social URL`);
}

if (errors.length) {
  console.error(`Public data validation failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`Public data valid: ${data.artists.length} artist(s), ${data.artists.reduce((count, artist) => count + (artist.works?.length || 0), 0)} work(s).`);
}
