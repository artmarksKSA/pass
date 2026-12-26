import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../profile/archive.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../profile/archive.css', import.meta.url), 'utf8');
const previewCss = await readFile(new URL('../local-archive-preview/preview.css', import.meta.url), 'utf8');
assert.ok(css.includes(previewCss.slice(previewCss.indexOf('/* Dark archival cover')).replaceAll('.local-archive-preview-page', '.artist-profile-page')),
  'the production profile should use the approved preview styling');
assert.doesNotMatch(source, /demoArtist|SHEETS_WEB_APP_URL|window\.fetch|history\.replaceState/,
  'the presentation layer must not inject fictional data or change artist URLs');

const desktopStart = css.indexOf('@media (min-width: 761px) {');
const desktopEnd = css.indexOf('  /* Sparse stacks need a smaller overlap', desktopStart);
assert.ok(desktopStart >= 0 && desktopEnd > desktopStart);
const desktopLayout = css.slice(desktopStart, desktopEnd);
assert.match(desktopLayout, /\.profile-archive-heading\s*\{\s*width:\s*min\(var\(--archive-desktop-width\)/,
  'the folder heading may still follow the number of covers');
assert.match(desktopLayout, /\.local-archive-panels\s+\.profile-tab-panel\s*\{\s*width:\s*min\(1200px,\s*calc\(100vw\s*-\s*64px\)\)/,
  'desktop panel content must use the full page width even for a single folder');
assert.match(desktopLayout, /\.profile-tabs\s*\{\s*width:\s*min\(var\(--archive-desktop-width\)/,
  'the fix must not stretch the folder covers');


class Node {
  constructor(className = '') { this.className = className; this.children = []; this.dataset = {}; this.attributes = {}; this.hidden = false; this.textContent = ''; }
  get childNodes() { return [...this.children]; }
  get classList() { return { contains: (name) => this.className.split(' ').includes(name) }; }
  append(...children) { this.children.push(...children); }
  prepend(child) { this.children.unshift(child); }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelector(selector) {
    const name = selector.replace(/^:scope > /, '').replace(/^\./, '');
    const direct = this.children.find((child) => child.classList.contains(name));
    if (direct || selector.startsWith(':scope > ')) return direct || null;
    return this.children.map((child) => child.querySelector(selector)).find(Boolean) || null;
  }
  replaceChildren(...children) { this.children = children; }
}
const document = { documentElement: { lang: 'ar' }, createElement: () => new Node(), querySelector: () => null };
const { arrangeHorizontalArchive } = runInNewContext(source.replaceAll('import.meta.url', "'https://example.test/profile/archive.js'") + '\n({ arrangeHorizontalArchive });', { document, URL });

for (const language of ['ar', 'en']) {
  document.documentElement.lang = language;
  for (const kinds of [['works'], ['works', 'interviews'], ['certificates', 'releases'], ['works', 'certificates', 'interviews'], ['works', 'certificates', 'interviews', 'releases']]) {
    for (const selected of [null, kinds.at(-1)]) {
      const layout = new Node('profile-archive-layout');
      const tabs = new Node('profile-tabs');
      layout.append(tabs);
      tabs.closest = () => layout;
      tabs.after = (node) => layout.append(node);
      const original = kinds.map((kind, index) => {
        const folder = new Node('profile-folder');
        const button = new Node('profile-tab');
        button.dataset.profileTab = kind;
        button.setAttribute('aria-expanded', String(kind === selected));
        button.setAttribute('aria-controls', `profile-panel-${kind}`);
        const label = new Node('profile-tab-label'); label.textContent = `real title ${index}`;
        button.append(label);
        const panel = new Node('profile-tab-panel');
        panel.hidden = kind !== selected;
        panel.textContent = `real public content ${index}`;
        folder.append(button, panel);
        tabs.append(folder);
        return { button, panel };
      });
      arrangeHorizontalArchive(tabs);
      const dock = layout.querySelector(':scope > .local-archive-panels');
      assert.ok(dock);
      assert.equal(dock.hidden, selected === null);
      assert.equal(tabs.children.length, kinds.length);
      assert.equal(dock.children.length, kinds.length);
      original.forEach(({ button, panel }, index) => {
        assert.equal(tabs.children[index], button);
        assert.equal(dock.children[index], panel);
        assert.equal(button.attributes['aria-controls'], `profile-panel-${kinds[index]}`);
        assert.equal(button.attributes['aria-expanded'], String(kinds[index] === selected));
        assert.equal(panel.textContent, `real public content ${index}`);
        assert.equal(panel.hidden, kinds[index] !== selected);
        const surface = button.querySelector('.local-folder-surface');
        assert.ok(surface, 'the clipped surface must be inside the interactive button');
        assert.equal(button.children.length, 1, 'only the clipped surface belongs directly in the button');
        const cover = button.querySelector('.local-folder-art');
        assert.ok(cover);
        assert.ok(cover.src.endsWith(`/assets/preview/archive-${kinds[index]}.jpg`), 'every real section should retain its assigned cover image');
        const code = button.querySelector('.local-folder-code');
        assert.equal(code.children.length, 2, 'the tab code should use two short lines');
        assert.match(code.children[0].textContent, /^ARCHIVE 0[1-4]$/);
        assert.equal(code.children[1].textContent, 'ART MARKS');
        assert.equal(code.attributes.translate, 'no');
        assert.match(button.querySelector('.local-folder-detail').textContent, /^FILE \. 0[1-4]$/);
        assert.equal(button.querySelector('.local-folder-detail').attributes['aria-hidden'], 'true');
        const specification = button.querySelector('.local-folder-specification');
        const categories = { works: 'WORKS', certificates: 'CERTIFICATES', interviews: 'MEDIA', releases: 'RELEASES' };
        assert.equal(specification.textContent, `COLLECTION . ${categories[kinds[index]]}`);
        assert.equal(specification.attributes['aria-hidden'], 'true');
        assert.equal(specification.attributes.translate, 'no');
        const technical = button.querySelector('.local-folder-technical');
        assert.equal(technical.attributes['aria-hidden'], 'true');
        assert.equal(technical.attributes.translate, 'no');
        assert.equal(technical.children.length, 3);
        assert.equal(technical.children[2].textContent, 'SERIES . ARTS');
        assert.equal(technical.children[2].className, 'local-folder-series');
        const boundaryType = button.querySelector('.local-folder-boundary-type');
        assert.equal(boundaryType.attributes['aria-hidden'], 'true');
        assert.equal(boundaryType.attributes.translate, 'no');
        assert.equal(boundaryType.children[0].textContent, 'ART . ARCHIVE');
        assert.equal(boundaryType.children.length, 1);
        const cornerCopy = button.querySelector('.local-folder-photo-copy');
        assert.equal(cornerCopy.attributes['aria-hidden'], 'true');
        assert.equal(cornerCopy.attributes.translate, 'no');
        assert.equal(cornerCopy.children.length, 3);
        assert.equal(cornerCopy.children[0].textContent, 'ART MARKS . COLLECTION');
        assert.equal(cornerCopy.children[1].textContent, `SERIES . ${categories[kinds[index]]}`);
        assert.equal(cornerCopy.children[2].textContent, 'CREATIVE . INDEX');
        assert.equal(button.querySelector('.local-folder-stamp'), null, 'the rejected circular seal must not appear');
        assert.equal(technical.children[0].textContent, `SET . ${categories[kinds[index]]}`);
        assert.match(technical.children[1].textContent, /^AM \. 0[1-4]$/);
        assert.equal(button.querySelector('.local-folder-bottom-mark').attributes.translate, 'no');
        assert.ok(button.attributes['aria-label']);
      });
      arrangeHorizontalArchive(tabs);
      assert.equal(tabs.children.length, kinds.length, 'repeated enhancement must be idempotent');
    }
  }
}
console.log('OK production archive preserves real content, visibility, accessibility links and folder subsets in both languages');
