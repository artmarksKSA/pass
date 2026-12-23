import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../artist-access/access.js', import.meta.url), 'utf8');
const token = 'a'.repeat(64);
const session = 'b'.repeat(64);
const profile = (id) => ({ requestId: id, displayName: { ar: 'فنان', en: 'Artist' }, cardNumber: id });

async function scenario(result, options = {}) {
  const elements = new Map();
  class Element {
    constructor() { this.hidden = false; this.dataset = {}; this.children = []; this.events = {}; this.classList = { toggle() {} }; }
    addEventListener(event, handler) { this.events[event] = handler; }
    setAttribute() {}
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
  }
  for (const selector of ['#login-form', '#email', '#request-button', '#profiles-panel', '#profiles-list', '#access-status', '.access-intro']) elements.set(selector, new Element());
  elements.get('#profiles-panel').hidden = true;
  const store = new Map(Object.entries(options.storage || {}));
  const sessionStorage = { setItem: (key, value) => { if (options.storageBlocked) throw new Error('storage blocked'); store.set(key, value); }, getItem: (key) => store.get(key) || null, removeItem: (key) => store.delete(key) };
  const location = { hash: options.hash ?? `#token=${token}`, pathname: '/artist-access/', search: '', href: '' };
  const calls = [];
  const window = { SHEETS_WEB_APP_URL: 'https://example.invalid/exec', setTimeout, clearTimeout };
  const document = {
    documentElement: {},
    querySelector: (selector) => elements.get(selector),
    querySelectorAll: () => [],
    createElement: () => new Element(),
    head: { append(script) {
      const url = new URL(script.src);
      calls.push(url.searchParams.get('action'));
      queueMicrotask(() => {
        if (options.networkError && url.searchParams.get('action') === 'artist-login-redeem') script.events.error();
        else window[url.searchParams.get('callback')](url.searchParams.get('action') === 'capabilities'
          ? { ok: true, artistLogin: 1, artistEditSessions: 1 } : result);
      });
    } }
  };
  runInNewContext(source, { document, window, location, URL, URLSearchParams, sessionStorage,
    localStorage: { getItem: () => null, setItem() {} },
    history: { state: null, replaceState() { location.hash = ''; } }, Date, Math, JSON, String, Array, Boolean, setTimeout, clearTimeout });
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { elements, store, location, calls };
}

const single = await scenario({ ok: true, sessionToken: session, profiles: [profile('REQ-ONE')] });
assert.deepEqual(single.calls, ['capabilities', 'artist-login-redeem']);
assert.equal(single.location.href, '../apply/?artistEditSession=1', 'single profile opens the editor directly');
assert.deepEqual(JSON.parse(single.store.get('basamat.artist-edit-session.v1')), { requestId: 'REQ-ONE', token: session });
assert.equal(single.location.hash, '', 'the login token is removed from the address');
assert.equal(single.elements.get('#login-form').hidden, true);
const multi = await scenario({ ok: true, sessionToken: session, profiles: [profile('REQ-ONE'), profile('REQ-TWO')] });
assert.equal(multi.location.href, '');
assert.equal(multi.elements.get('#profiles-panel').hidden, false, 'multiple profiles require an explicit choice');
assert.equal(multi.elements.get('#profiles-list').children.length, 2);
multi.elements.get('#profiles-list').children[1].events.click();
assert.equal(JSON.parse(multi.store.get('basamat.artist-edit-session.v1')).requestId, 'REQ-TWO');
const expired = await scenario({ ok: false, error: 'artist-login-link-invalid' });
assert.equal(expired.elements.get('#login-form').hidden, false);
assert.match(expired.elements.get('#access-status').textContent, /غير صالح|انتهت/);
const offline = await scenario(null, { networkError: true });
assert.equal(offline.elements.get('#login-form').hidden, false);
assert.match(offline.elements.get('#access-status').textContent, /رابطًا جديدًا/);
const blocked = await scenario({ ok: true, sessionToken: session, profiles: [profile('REQ-ONE')] }, { storageBlocked: true });
assert.equal(blocked.location.href, '', 'do not open the editor without a saved session');
assert.equal(blocked.elements.get('#login-form').hidden, false);
assert.match(blocked.elements.get('#access-status').textContent, /جلسة الدخول/);
const invalid = await scenario(null, { hash: '#token=bad' });
assert.deepEqual(invalid.calls, []);
assert.match(invalid.elements.get('#access-status').textContent, /غير صالح/);
console.log('OK email links open a single profile automatically, preserve multi-profile choice, and recover from invalid or network errors');
