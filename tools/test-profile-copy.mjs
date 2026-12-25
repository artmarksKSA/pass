import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { pickText } from '../assets/js/i18n.js';

const source = await readFile(new URL('../profile/profile.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../profile/index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../profile/profile.css', import.meta.url), 'utf8');
const start = source.indexOf('function arabicCount(');
const end = source.indexOf('\nfunction t(', start);
assert.ok(start >= 0 && end > start);
const strings = runInNewContext(`${source.slice(start, end)}\nstrings;`);
assert.deepEqual(Object.keys(strings.ar).sort(), Object.keys(strings.en).sort(), 'every profile label must have both translations');
for (const lang of ['ar', 'en']) {
  for (const [key, value] of Object.entries(strings[lang])) {
    assert.ok(typeof value === 'function' || (typeof value === 'string' && value.trim()), `${lang}:${key} should not be empty`);
  }
}
assert.equal(strings.en.readMore, 'Read more');
assert.equal(strings.en.readLess, 'Show less');
assert.equal(strings.ar.worksCount(0), 'لا توجد أعمال');
assert.equal(strings.ar.worksCount(1), 'عمل واحد');
assert.equal(strings.ar.worksCount(2), 'عملان');
assert.equal(strings.ar.worksCount(3), '3 أعمال');
assert.equal(strings.ar.worksCount(10), '10 أعمال');
assert.equal(strings.ar.worksCount(11), '11 عملًا');
assert.equal(strings.ar.worksCount(100), '100 عمل');
assert.equal(strings.ar.worksCount(103), '103 أعمال');
assert.equal(strings.ar.worksCount(111), '111 عملًا');
assert.equal(strings.ar.certificatesCount(11), '11 شهادة');
assert.equal(strings.ar.interviewsCount(11), '11 مشاركة إعلامية');
assert.equal(strings.ar.releasesCount(11), '11 إصدارًا');
assert.match(source, /<p dir="auto" class="profile-bio/);
assert.match(source, /<p dir="auto" class="work-description/);
assert.match(source, /\$\{description \? `<p dir="auto">/);
for (const selector of ['.profile-bio', '.work-description', '.public-release p']) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(css, new RegExp(`${escaped}\\s*\\{[^}]*text-align:\\s*start;[^}]*text-align-last:\\s*start;`), `${selector} should retain natural spacing by default and a natural final line`);
}
assert.match(css, /\.profile-bio:dir\(ltr\),\s*\.work-description:dir\(ltr\),\s*\.public-release p:dir\(ltr\)\s*\{\s*text-align:\s*justify;/,
  'only left-to-right paragraphs receive justification');
assert.match(html, /data-i18n="platformLabel"/);
assert.match(html, /data-i18n="galleryLabel"/);
const pendingStart = source.indexOf('function pickProfileText(');
const pendingEnd = source.indexOf('\nconst publicTranslationOptions', pendingStart);
assert.ok(pendingStart >= 0 && pendingEnd > pendingStart);
const pendingContext = { pendingProfileTranslation: { lang: 'en' }, pickText, t: () => 'Loading…' };
const pickProfileText = runInNewContext(`${source.slice(pendingStart, pendingEnd)}\npickProfileText;`, pendingContext);
assert.equal(pickProfileText({ ar: 'نص عربي', en: 'English text' }, 'en'), 'English text', 'available English remains visible');
assert.equal(pickProfileText({ ar: 'نص عربي', en: '' }, 'en'), 'Loading…', 'missing eligible text shows a placeholder');
assert.equal(pickProfileText({ ar: 'نص عربي', en: 'نص عربي' }, 'en'), 'Loading…', 'duplicated Arabic is treated as missing');
assert.equal(pickProfileText({ ar: '2025', en: '' }, 'en'), '2025', 'untranslatable values remain visible');
assert.equal(pickProfileText({ ar: 'ا'.repeat(1201), en: '' }, 'en').length, 1201, 'over-limit text is not stuck behind a placeholder');
assert.equal(pickProfileText('نص محفوظ كنص عادي', 'en'), 'نص محفوظ كنص عادي', 'legacy plain strings remain visible');
pendingContext.pendingProfileTranslation = null;
assert.equal(pickProfileText({ ar: 'نص عربي', en: '' }, 'en'), 'نص عربي', 'original text returns when pending ends or fails');
pendingContext.pendingProfileTranslation = { lang: 'ar' };
assert.equal(pickProfileText({ ar: '', en: 'English' }, 'ar'), 'Loading…', 'reverse translation also waits');
assert.match(source, /pickText\(artist\.displayName, lang\)/, 'artist names remain unchanged');
const translateStart = source.indexOf('const publicTranslationOptions =');
const translateEnd = source.indexOf('\nfunction renderArtworkDialog()', translateStart);
assert.ok(translateStart >= 0 && translateEnd > translateStart);
let finishTranslation;
const translationWait = new Promise((resolve) => { finishTranslation = resolve; });
const translationFrames = [];
const fixtureArtist = { bio: { ar: 'سيرة', en: '' } };
const translationContext = {
  currentLang: 'en', translationSequence: 1, pendingProfileTranslation: null, artistCache: fixtureArtist,
  countMissingBilingualFields: () => 1,
  renderProfile: () => translationFrames.push(translationContext.pendingProfileTranslation?.lang || 'fallback'),
  translateMissingBilingualFields: () => translationWait,
  showToast: () => {}, t: (key) => key,
  toast: { textContent: '', classList: { remove() {} } }, clearTimeout: () => {}, toastTimer: 0
};
const renderProfileForLanguage = runInNewContext(`${source.slice(translateStart, translateEnd)}\nrenderProfileForLanguage;`, translationContext);
renderProfileForLanguage(fixtureArtist, 'en', 1);
assert.equal(translationFrames[0], 'en', 'pending state exists before the first render');
finishTranslation({ translatedCount: 0, failedCount: 1 });
await new Promise((resolve) => setImmediate(resolve));
assert.equal(translationContext.pendingProfileTranslation, null, 'failed translations clear pending state');
assert.equal(translationFrames.at(-1), 'fallback', 'failed translations re-render available original text');
let finishOldTranslation;
const oldTranslation = new Promise((resolve) => { finishOldTranslation = resolve; });
translationContext.translateMissingBilingualFields = () => oldTranslation;
translationContext.translationSequence = 2;
renderProfileForLanguage(fixtureArtist, 'en', 2);
translationContext.translationSequence = 3;
translationContext.pendingProfileTranslation = { lang: 'ar', requestId: 3 };
const framesBeforeOldResult = translationFrames.length;
finishOldTranslation({ translatedCount: 1, failedCount: 0 });
await new Promise((resolve) => setImmediate(resolve));
assert.equal(translationContext.pendingProfileTranslation.lang, 'ar', 'an older response cannot clear a newer request');
assert.equal(translationFrames.length, framesBeforeOldResult, 'an older response cannot re-render the newer language');
const navStart = source.indexOf('function renderArchiveNavigation(');
const navEnd = source.indexOf('\nfunction renderMoreButton', navStart);
assert.ok(navStart >= 0 && navEnd > navStart);
const renderArchiveNavigation = runInNewContext(`${source.slice(navStart, navEnd)}\nrenderArchiveNavigation;`, {
  collectionItems: (artist, kind) => (artist[kind] || []).filter((item) => kind !== 'interviews' || /^https:\/\//.test(item.url || '')),
  t: (key) => key,
  escapeHtml: (value) => String(value)
});
const navArtist = { works: [{}], certificates: [{}], interviews: [{ url: 'https://example.test' }], releases: [{ public: false }] };
const nav = renderArchiveNavigation(navArtist, 'works');
assert.match(nav, /data-archive-nav="works" aria-current="page"/);
assert.match(nav, /data-archive-nav="certificates"/);
assert.match(nav, /data-archive-nav="interviews"/);
assert.doesNotMatch(nav, /data-archive-nav="releases"/, 'private-only sections should not appear');
assert.equal(renderArchiveNavigation({ works: [{}], certificates: [{ public: false }], releases: [null] }, 'works'), '', 'a single public section needs no quick navigation');
assert.equal(renderArchiveNavigation(navArtist, ''), '', 'navigation is omitted when no section is open');
assert.match(nav, /class="archive-nav-separator" aria-hidden="true">\|<\/span>/, 'section links use the requested separator');
assert.match(source, /\$\{selected \? `\$\{section\.content\}\$\{renderArchiveNavigation\(artist, section\.kind\)\}` : ''\}/, 'navigation is inside the open section only');
assert.match(source, /\$\{renderPagination\(kind, items\.length, pageSize\)\}\$\{renderArchiveNavigation\(artist, kind\)\}<\/section>/, 'collection navigation stays at the end of its content');
assert.doesNotMatch(css.match(/\.archive-quick-nav \{[^}]*\}/)?.[0] || '', /position:\s*(?:fixed|sticky)/, 'navigation must not float');
assert.doesNotMatch(source, /function updateArchiveNavigation\(|function scheduleArchiveNavigation\(/, 'no floating visibility listeners remain');

console.log('OK artist profile labels match across languages, Arabic counts agree, and artist text preserves its own direction');
