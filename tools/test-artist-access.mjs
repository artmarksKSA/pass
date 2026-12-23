import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../artist-access/access.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../artist-access/index.html', import.meta.url), 'utf8');
assert.match(html, /<details class="access-help">[\s\S]*id="try-another-email"/, 'retry should be available only as help, not the primary next step');
assert.match(html, /ستفتح صفحة التعديل تلقائيًا/);
assert.match(html, /data-copy="sentNote">[^<]*الرسائل غير المرغوب فيها/, 'the spam folder reminder must be visible without opening help');
assert.match(source, /sentNote: 'The email may be in your spam or junk folder/);
const token = 'a'.repeat(64);
const session = 'b'.repeat(64);
const profile = (id) => ({ requestId: id, displayName: { ar: 'فنان', en: 'Artist' }, cardNumber: id });

async function scenario(result, options = {}) {
  const elements = new Map();
  class Element {
    constructor() { this.hidden = false; this.dataset = {}; this.children = []; this.events = {}; this.classList = { toggle() {} }; }
    addEventListener(event, handler) { this.events[event] = handler; }
    setAttribute() {}
    focus() { this.focused = true; }
    reportValidity() { return true; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    remove() {}
  }
  for (const selector of ['#login-form', '#email', '#request-button', '#profiles-panel', '#profiles-list', '#access-status', '.access-intro', '#access-loading', '#access-home', '#sent-panel', '#sent-title', '#try-another-email']) elements.set(selector, new Element());
  elements.get('#profiles-panel').hidden = true;
  elements.get('#sent-panel').hidden = true;
  elements.get('#access-loading').hidden = true;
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
    localStorage: { getItem: () => null, setItem() {} }, fetch: options.fetch,
    history: { state: null, replaceState() { location.hash = ''; } }, Date, Math, JSON, String, Array, Boolean, setTimeout, clearTimeout });
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { elements, store, location, calls };
}

let finishRequest;
const sending = await scenario(null, { hash: '', fetch: () => new Promise((resolve) => { finishRequest = resolve; }) });
sending.elements.get('#email').value = 'artist@example.invalid';
const submission = sending.elements.get('#login-form').events.submit({ preventDefault() {} });
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(sending.elements.get('#request-button').disabled, true);
assert.equal(sending.elements.get('#access-loading').hidden, false, 'show a waiting indicator while requesting the email');
assert.equal(sending.elements.get('#access-home').hidden, true, 'do not suggest leaving during the request');
assert.match(sending.elements.get('#access-status').textContent, /إرسال/);
finishRequest({ ok: true, json: async () => ({ ok: true }) });
await submission;
assert.equal(sending.elements.get('#access-loading').hidden, true);
assert.equal(sending.elements.get('#login-form').hidden, true);
assert.equal(sending.elements.get('#sent-panel').hidden, false);
assert.equal(sending.elements.get('#sent-title').focused, true);
assert.equal(sending.elements.get('#access-home').hidden, true, 'the next step is email, not the home page');
sending.elements.get('#try-another-email').events.click();
assert.equal(sending.elements.get('#sent-panel').hidden, true);
assert.equal(sending.elements.get('#login-form').hidden, false);
assert.equal(sending.elements.get('#email').focused, true);
const failing = await scenario(null, { hash: '', fetch: async () => { throw new Error('server error'); } });
failing.elements.get('#email').value = 'artist@example.invalid';
await failing.elements.get('#login-form').events.submit({ preventDefault() {} });
assert.equal(failing.elements.get('#sent-panel').hidden, true);
assert.equal(failing.elements.get('#access-loading').hidden, true);
assert.equal(failing.elements.get('#login-form').hidden, false);
assert.match(failing.elements.get('#access-status').textContent, /تعذر/);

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
const unavailable = await scenario({ ok: false, error: 'artist-login-unavailable' });
assert.match(unavailable.elements.get('#access-status').textContent, /تعذر إكمال الدخول/);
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
