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
const navEnd = source.indexOf('\nlet archiveNavFrame', navStart);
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
assert.match(source, /\[data-artwork-dialog\]\[open\]/, 'quick navigation is hidden while artwork preview is open');
assert.match(css, /\.archive-quick-nav\[hidden\] \{ display: none; \}/);
const updateStart = source.indexOf('function updateArchiveNavigation()');
const updateEnd = source.indexOf('\nfunction scheduleArchiveNavigation()', updateStart);
assert.ok(updateStart >= 0 && updateEnd > updateStart);
const navState = { nav: { hidden: true }, expanded: false, panelOpen: false, modal: false, collection: false };
const visiblePanel = { getBoundingClientRect: () => ({ top: 10, bottom: 300 }) };
const navContext = {
  activeSection: 'works', activeCollection: '', archiveNavFrame: 0, window: { innerHeight: 800 },
  mount: { querySelector(selector) {
    if (selector === '[data-archive-quick-nav]') return navState.nav;
    if (selector.includes('[data-profile-tab=')) return navState.expanded ? {} : null;
    if (selector.startsWith('#profile-panel-')) return navState.panelOpen ? visiblePanel : null;
    if (selector === '.profile-collection-view') return navState.collection ? visiblePanel : null;
    if (selector === '[data-artwork-dialog][open]') return navState.modal ? {} : null;
    return null;
  } }
};
const updateNav = runInNewContext(`${source.slice(updateStart, updateEnd)}\nupdateArchiveNavigation;`, navContext);
updateNav(); assert.equal(navState.nav.hidden, true, 'a closed folder never shows the navigation');
navState.expanded = true; updateNav(); assert.equal(navState.nav.hidden, true, 'an open folder with a hidden panel does not show navigation');
navState.panelOpen = true; updateNav(); assert.equal(navState.nav.hidden, false, 'an open visible panel shows navigation');
navState.modal = true; updateNav(); assert.equal(navState.nav.hidden, true, 'the artwork dialog hides navigation');
navState.modal = false; navContext.activeCollection = 'works'; navState.collection = true; navState.expanded = false; updateNav(); assert.equal(navState.nav.hidden, false, 'an open collection still shows navigation');

console.log('OK artist profile labels match across languages, Arabic counts agree, and artist text preserves its own direction');
