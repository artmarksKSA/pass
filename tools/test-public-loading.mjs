import assert from 'node:assert/strict';

const listeners = new Set();
globalThis.window = {
  SHEETS_WEB_APP_URL: 'https://example.test/script',
  setTimeout,
  clearTimeout,
  addEventListener(type, listener) { if (type === 'error') listeners.add(listener); },
  removeEventListener(type, listener) { if (type === 'error') listeners.delete(listener); }
};
globalThis.document = {
  createElement() { return { addEventListener() {}, remove() {} }; },
  head: {
    append(script) {
      const callback = new URL(script.src).searchParams.get('callback');
      queueMicrotask(() => {
        // An unrelated error elsewhere on the page must not make a valid
        // published profile appear unavailable.
        for (const listener of listeners) listener({ message: 'unrelated error' });
        window[callback]({ ok: true, artists: [{ id: 'req-1', cardNumber: 'AM-AP-0002', expiresAt: '2999-01-01T00:00:00Z' }] });
      });
    }
  }
};
const { loadPublishedArtist } = await import('../assets/js/sheets-public.js');
assert.equal((await loadPublishedArtist('AM-AP-0002')).id, 'req-1');
console.log('OK unrelated page errors do not abort public profile loading');
