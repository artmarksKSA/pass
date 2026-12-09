import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const [inputArg = 'data/source.json', outputArg = 'data/public.json'] = process.argv.slice(2);
const inputPath = resolve(inputArg);
const outputPath = resolve(outputArg);
const knownDomains = ['artmarks.net', 'artmarksgallary.shop', 'instagram.com', 'x.com', 'twitter.com', 'snapchat.com', 'youtube.com', 'youtu.be'];

const isPublic = (record) => record?.public === true;
const cleanText = (value, maxLength = 500) => typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : undefined;
const pickText = (record, keys) => Object.fromEntries(keys.flatMap((key) => {
  const value = cleanText(record?.[key], key === 'bio' || key === 'description' ? 5000 : 500);
  return value === undefined ? [] : [[key, value]];
}));
const addYear = (target, record) => {
  const value = record?.year;
  if (typeof value === 'number' && Number.isInteger(value)) target.year = value;
  else if (typeof value === 'string' && /^\d{4}$/.test(value.trim())) target.year = Number(value.trim());
};
const safeHttps = (value) => {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    const allowedHost = knownDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
    return url.protocol === 'https:' && !url.username && !url.password && allowedHost ? url.href : undefined;
  } catch {
    return undefined;
  }
};

const input = JSON.parse(await readFile(inputPath, 'utf8'));
if (!Array.isArray(input.artists)) throw new Error('Expected an "artists" array in the private source JSON.');

const artists = input.artists.filter(isPublic).map((artist) => {
  const result = pickText(artist, ['id', 'slug', 'displayName', 'englishName', 'role', 'location', 'portrait', 'bio']);
  if (Array.isArray(artist.specialties)) result.specialties = artist.specialties.map((value) => cleanText(value, 80)).filter(Boolean);

  if (artist.passport?.public === true) {
    result.passport = pickText(artist.passport, ['number', 'status', 'issuedAt', 'validUntil', 'validUntilLabel']);
  }

  result.works = (Array.isArray(artist.works) ? artist.works : []).filter(isPublic).map((work) => {
    const publicWork = pickText(work, ['id', 'title', 'medium', 'dimensions', 'image', 'certification', 'certificateNumber', 'source', 'status', 'description', 'usage']);
    addYear(publicWork, work);
    if (Array.isArray(work.exhibitions)) publicWork.exhibitions = work.exhibitions.map((name) => cleanText(name, 160)).filter(Boolean);
    return publicWork;
  });

  result.exhibitions = (Array.isArray(artist.exhibitions) ? artist.exhibitions : []).filter(isPublic).map((item) => {
    const publicItem = pickText(item, ['name', 'city', 'role', 'source']);
    addYear(publicItem, item);
    return publicItem;
  });
  result.awards = (Array.isArray(artist.awards) ? artist.awards : []).filter(isPublic).map((item) => {
    const publicItem = pickText(item, ['title', 'event', 'source']);
    addYear(publicItem, item);
    return publicItem;
  });
  result.certificates = (Array.isArray(artist.certificates) ? artist.certificates : []).filter(isPublic).map((item) => {
    const certificate = pickText(item, ['id', 'kind', 'title', 'issuer', 'issuedAt', 'workId', 'status']);
    if (typeof item.ownerVisible === 'boolean') certificate.ownerVisible = item.ownerVisible;
    return certificate;
  });

  const storeUrl = safeHttps(artist.storeUrl);
  if (storeUrl) result.storeUrl = storeUrl;
  result.socials = (Array.isArray(artist.socials) ? artist.socials : []).filter(isPublic).flatMap((social) => {
    const url = safeHttps(social.url);
    if (!url) return [];
    return [{ ...pickText(social, ['name', 'handle']), url }];
  });
  return result;
});

if (artists.length === 0) throw new Error('No artist marked public:true. Nothing was exported.');
const ids = artists.map((artist) => artist.id).filter(Boolean);
if (ids.length !== artists.length || new Set(ids).size !== ids.length) throw new Error('Each public artist needs a unique string id.');

const organization = pickText(input.organization, ['name', 'subtitle', 'logo']);
const organizationWebsite = safeHttps(input.organization?.website);
if (organizationWebsite) organization.website = organizationWebsite;
const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString().slice(0, 10),
  organization,
  artists
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`Exported ${artists.length} public artist profile(s) to ${outputPath}`);
