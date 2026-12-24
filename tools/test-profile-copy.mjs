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
console.log('OK artist profile labels match across languages, Arabic counts agree, and artist text preserves its own direction');
