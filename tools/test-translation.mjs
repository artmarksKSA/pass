import assert from 'node:assert/strict';

const requests = [];
globalThis.window = {
  SHEETS_WEB_APP_URL: 'https://script.google.com/macros/s/test-deployment/exec',
  setTimeout,
  clearTimeout,
  addEventListener() {},
  removeEventListener() {}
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
      requests.push({ texts, source, target });
      queueMicrotask(() => window[callback]({
        ok: true,
        source,
        target,
        translations: texts.map((text) => `${target.toUpperCase()}: ${text}`)
      }));
    }
  }
};

const {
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

console.log('OK missing bilingual fields are translated automatically, existing English and artist names are preserved, and repeated text is cached');
