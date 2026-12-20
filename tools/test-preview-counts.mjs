import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { demoArtist } from '../demo-profile/data.js';

// Exercise the same animation code used by the browser, with a deterministic clock.
const source = await readFile(new URL('../local-archive-preview/preview.js', import.meta.url), 'utf8');
const format = source.slice(source.indexOf('function formattedCount('), source.indexOf('\nfunction decorateFolderButton('));
const animation = source.slice(source.indexOf('function animateFolderCount('), source.indexOf('\nfunction enhanceProfileArchive('));
assert.ok(format.startsWith('function formattedCount(') && animation.startsWith('function animateFolderCount('));

let nextId = 0;
const frames = new Map();
const timers = new Map();
const observers = [];
let reducedMotion = false;
const window = {
  requestAnimationFrame(callback) { const id = ++nextId; frames.set(id, callback); return id; },
  cancelAnimationFrame(id) { frames.delete(id); },
  setTimeout(callback) { const id = ++nextId; timers.set(id, callback); return id; },
  clearTimeout(id) { timers.delete(id); },
  matchMedia() { return { matches: reducedMotion }; },
  IntersectionObserver: true
};
class IntersectionObserver {
  constructor(callback) { this.callback = callback; observers.push(this); }
  observe(element) { this.element = element; }
  disconnect() { this.disconnected = true; }
  reveal() { this.callback([{ isIntersecting: true }]); }
}
const { animateFolderCount } = runInNewContext(`
  const completedCountAnimations = new Set();
  const runningCountAnimations = new Map();
  ${format}
  ${animation}
  ({ animateFolderCount });
`, { window, IntersectionObserver, Intl, Math });
const tick = (time) => {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach((callback) => callback(time));
};
const archive = {};
const element = () => ({ dataset: {}, textContent: '', isConnected: true, closest: () => archive });
const expected = (number, language) => new Intl.NumberFormat(language, { minimumIntegerDigits: 2, useGrouping: false }).format(number);

for (const language of ['ar', 'en']) {
  for (const kind of ['works', 'certificates', 'interviews', 'releases']) {
    const count = demoArtist[kind].length;
    const counter = element();
    animateFolderCount(counter, kind, count, language);
    assert.equal(counter.textContent, expected(0, language));
    assert.equal(observers.at(-1).element, archive, 'counting should wait until the archive enters view');
    assert.equal(frames.size, 0, 'counting must not finish while the archive is offscreen');
    observers.at(-1).reveal();
    tick(0);
    tick(800);
    assert.notEqual(counter.textContent, expected(0, language), `${kind} should animate in ${language}`);
    tick(1600);
    assert.equal(counter.textContent, expected(count, language), `${kind} should end at the real count in ${language}`);
    const rerendered = element();
    animateFolderCount(rerendered, kind, count, language);
    assert.equal(rerendered.textContent, expected(count, language), 'reopening a folder should retain the completed count');
  }
}

reducedMotion = true;
const accessibleCounter = element();
animateFolderCount(accessibleCounter, 'reduced-motion', 7, 'en');
assert.equal(accessibleCounter.textContent, '07', 'reduced motion should show the final count immediately');
assert.equal(frames.size, 0);
assert.equal(timers.size, 0);
console.log('OK preview folder counters animate to the sample totals in both languages and survive rerenders');

// The summary at the very bottom has its own observer and must replay on re-entry.
const profileSource = await readFile(new URL('../profile/profile.js', import.meta.url), 'utf8');
const statsCode = profileSource.slice(profileSource.indexOf('function stopProfileStatsAnimation()'), profileSource.indexOf('\nfunction renderCollection('));
const statsObservers = [];
class StatsObserver {
  constructor(callback) { this.callback = callback; statsObservers.push(this); }
  observe(target) { this.target = target; }
  disconnect() { this.disconnected = true; }
  setVisible(isIntersecting, intersectionRatio = isIntersecting ? 1 : 0) { this.callback([{ target: this.target, isIntersecting, intersectionRatio }]); }
}
const stats = [13, 10, 4, 3, 3, 8].map((value) => ({ dataset: { targetCount: String(value) }, textContent: String(value) }));
const statsSection = { querySelectorAll: () => stats };
const statsEnvironment = {
  mount: { querySelector: () => statsSection },
  window: { matchMedia: () => ({ matches: false }) },
  IntersectionObserver: StatsObserver,
  requestAnimationFrame: window.requestAnimationFrame,
  cancelAnimationFrame: window.cancelAnimationFrame,
  safeProfileCount: Number,
  Intl, Math
};
const bottomStats = runInNewContext(`
  let profileStatsObserver = null;
  let profileStatsAnimationFrame = 0;
  let currentLang = 'en';
  ${statsCode}
  ({ animateProfileStats });
`, statsEnvironment);
bottomStats.animateProfileStats();
const statsObserver = statsObservers.at(-1);
assert.equal(statsObserver.target, statsSection);
assert.equal(stats[0].textContent, '13', 'offscreen stats retain their final value');
statsObserver.setVisible(true, 0.1);
assert.equal(stats[0].textContent, '13', 'the animation should wait until the numbers are substantially visible');
statsObserver.setVisible(true, 0.5);
assert.equal(stats[0].textContent, '0');
tick(0);
tick(1200);
assert.ok(Number(stats[0].textContent) > 0 && Number(stats[0].textContent) < 13);
assert.equal(stats[3].textContent, '2', 'small totals should remain visibly animated midway');
tick(2400);
assert.deepEqual(stats.map((item) => Number(item.textContent)), [13, 10, 4, 3, 3, 8]);
statsObserver.setVisible(false);
statsObserver.setVisible(true);
assert.equal(stats[0].textContent, '0', 'bottom stats replay when scrolled into view again');
tick(3000);
tick(5400);
bottomStats.animateProfileStats();
assert.equal(statsObserver.disconnected, true, 'rerender disconnects the old observer');
console.log('OK bottom profile statistics animate on visibility, replay on re-entry, and survive rerenders');
