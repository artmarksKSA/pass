import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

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
