import assert from 'node:assert/strict';

const requests = [];
const windowErrorListeners = new Set();
globalThis.window = {
  SHEETS_WEB_APP_URL: 'https://script.google.com/macros/s/test-deployment/exec',
  setTimeout,
  clearTimeout,
  addEventListener(type, listener) { if (type === 'error') windowErrorListeners.add(listener); },
  removeEventListener(type, listener) { if (type === 'error') windowErrorListeners.delete(listener); }
};
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, 'script');
    return {
      src: '',
      addEventListener() {},
      remove() {}
    };
  },
  head: {
    append(script) {
      const url = new URL(script.src);
      const callback = url.searchParams.get('callback');
      const texts = JSON.parse(url.searchParams.get('texts'));
      const source = url.searchParams.get('source');
      const target = url.searchParams.get('target');
      requests.push({ texts, source, target, urlLength: script.src.length });
      queueMicrotask(() => {
        // An unrelated script error must not cancel this translation.
        for (const listener of windowErrorListeners) listener({ message: 'unrelated error' });
        window[callback]({
        ok: true,
        source,
        target,
        translations: texts.map((text) => `${target.toUpperCase()}: ${text}`)
        });
      });
    }
  }
};

const {
  clearTranslationCacheForText,
  countMissingBilingualFields,
  translateMissingBilingualFields,
  translateTexts
} = await import('../assets/js/translation.js');

const artist = {
  displayName: { ar: 'اسم الفنان', en: '' },
  city: { ar: 'المدينة', en: '' },
  specialty: { ar: 'فن معاصر', en: 'Contemporary art' },
  bio: { ar: 'نبذة قصيرة', en: '' },
  works: [
    { title: { ar: 'عنوان العمل', en: '' }, description: { ar: 'وصف العمل', en: '' } },
    { title: { ar: 'عنوان العمل', en: '' }, description: { ar: '', en: '' } }
  ],
  certificates: [{ title: { ar: 'شهادة', en: '' }, issuer: { ar: 'الجهة', en: '' } }]
};

assert.equal(countMissingBilingualFields(artist, 'en', { skipKeys: ['displayName'] }), 7);
const filled = await translateMissingBilingualFields(artist, 'en', { skipKeys: ['displayName'] });
assert.equal(filled.translatedCount, 7);
assert.equal(filled.failedCount, 0);
assert.equal(artist.displayName.en, '', 'artist names are preserved when no preferred English spelling is provided');
assert.equal(artist.city.en, 'EN: المدينة');
assert.equal(artist.specialty.en, 'Contemporary art', 'existing human translations must never be overwritten');
assert.equal(artist.works[0].title.en, 'EN: عنوان العمل');
assert.equal(artist.works[1].title.en, 'EN: عنوان العمل');
assert.equal(requests.length, 1, 'identical fields should be deduplicated into one translation request');

// Legacy entries may have copied Arabic into both language columns. Only the
// public profile opts in; artist drafts and admin keep their saved values.
const legacy = { title: { ar: 'عنوان عربي', en: 'عنوان عربي' }, displayName: { ar: 'اسم عربي', en: 'اسم عربي' }, human: { ar: 'مدينة', en: 'City' } };
assert.equal(countMissingBilingualFields(legacy, 'en'), 0);
const publicOptions = { skipKeys: ['displayName'], translateDuplicatedSource: true };
assert.equal(countMissingBilingualFields(legacy, 'en', publicOptions), 1);
await translateMissingBilingualFields(legacy, 'en', publicOptions);
assert.equal(legacy.title.en, 'EN: عنوان عربي');
assert.equal(legacy.title.ar, 'عنوان عربي');
assert.equal(legacy.displayName.en, 'اسم عربي');
assert.equal(legacy.human.en, 'City');
requests.pop();

const reverse = { title: { ar: '', en: 'English title' } };
const reverseResult = await translateMissingBilingualFields(reverse, 'ar');
assert.equal(reverseResult.translatedCount, 1);
assert.equal(reverse.title.ar, 'AR: English title');

const mixed = await translateTexts(['Already English', 'مرحبا', 'مرحبا'], { source: 'ar', target: 'en' });
assert.equal(mixed.results[0].translated, false, 'text without the source language should not be sent for translation');
assert.equal(mixed.results[1].text, 'EN: مرحبا');
assert.equal(mixed.results[2].text, 'EN: مرحبا');
assert.equal(requests.length, 3, 'duplicate source values in one batch should make a single request');
await translateTexts(['مرحبا'], { source: 'ar', target: 'en' });
assert.equal(requests.length, 3, 'repeated source text should use the in-memory translation cache');
clearTranslationCacheForText('مرحبا');
await translateTexts(['مرحبا'], { source: 'ar', target: 'en' });
assert.equal(requests.length, 4, 'editing a name should allow its cached translation to be forgotten');

const longText = 'فنان مبدع '.repeat(90).trim();
const beforeLongText = requests.length;
const longResult = await translateTexts([longText], { source: 'ar', target: 'en' });
assert.equal(longResult.translatedCount, 1, 'long profile text should be reconstructed from URL-sized translation chunks');
const longRequests = requests.slice(beforeLongText);
assert.ok(longRequests.length > 1, 'long Arabic text should be split into multiple safe requests');
assert.ok(longRequests.every((request) => request.urlLength <= 1800), 'every JSONP request should stay below the URL limit');

console.log('OK bilingual translation, manual artist names, cache invalidation, and URL-safe translation chunks');
