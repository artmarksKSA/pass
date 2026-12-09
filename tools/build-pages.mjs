/*
 * Build the published demo into docs/ for GitHub Pages.
 *
 * GitHub Pages serves a project site from a sub-path (https://owner.github.io/repo/),
 * so every root-absolute URL in the source is rewritten to a path relative to each
 * file, and the server API is replaced by assets/js/static-api.js (localStorage).
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolveRoot();
const docs = join(root, 'docs');
const seed = JSON.parse(readFileSync(join(root, 'data/demo-registry.json'), 'utf8'));

function resolveRoot() {
  return fileURLToPath(new URL('..', import.meta.url));
}

function baseFor(file) {
  const depth = relative(docs, file).split('/').length - 1;
  return '../'.repeat(depth);
}

const sourceFiles = [
  'index.html',
  'styles.css',
  'profile/index.html',
  'profile/profile.css',
  'profile/profile.js',
  'apply/index.html',
  'apply/apply.css',
  'apply/apply.js',
  'admin/index.html',
  'admin/admin.css',
  'admin/admin.js'
];

function copyAssets() {
  cpSync(join(root, 'assets'), join(docs, 'assets'), { recursive: true });
}

function replaceAll(text, search, replacement) {
  return search ? text.split(search).join(replacement) : text;
}

function rewriteHtml(text, base) {
  let result = replaceAll(text, 'href="/"', `href="${base}./"`);
  result = replaceAll(result, '="/', `="${base}`);
  return result;
}

function rewriteCss(text, base) {
  let result = replaceAll(text, 'url("/', `url("${base}`);
  result = replaceAll(result, "url('/", `url('${base}`);
  result = replaceAll(result, 'url(/', `url(${base}`);
  return result;
}

function rewriteJs(text, base) {
  let result = replaceAll(text, "from '/assets/js/i18n.js'", `from '${base}assets/js/i18n.js'`);
  result = replaceAll(result, '"/assets/brand/', `"${base}assets/brand/`);
  return result;
}

function patchSource(text, file) {
  let result = text;
  if (file.endsWith('profile/profile.js')) {
    result = replaceAll(
      result,
      "if (value.startsWith('/assets/demo/')) return value;\n  if (value.startsWith('/api/public/media/')) return value;",
      "if (value.startsWith('data:') || value.includes('/assets/demo/') || value.startsWith('/api/public/media/')) return value;"
    );
  }
  if (file.endsWith('admin/admin.js')) {
    result = replaceAll(
      result,
      "return file.url.startsWith('/assets/demo/') || file.url.startsWith('/api/admin/media/') ? file.url : '';",
      "return file.url.startsWith('data:') || file.url.includes('/assets/demo/') || file.url.startsWith('/api/admin/media/') ? file.url : '';"
    );
    result = replaceAll(
      result,
      'return `${location.origin}/profile/?id=${encodeURIComponent(id)}`;',
      'return `${location.origin}${window.__SITE_BASE__}profile/?id=${encodeURIComponent(id)}`;'
    );
  }
  if (file.endsWith('assets/js/home-preview.js')) {
    result = replaceAll(
      result,
      "const url = new URL('/profile/?id=AM-ARTIST-2026-0001', location.origin).href;",
      "const url = new URL(`${window.__SITE_BASE__}profile/?id=AM-ARTIST-2026-0001`, location.origin).href;"
    );
  }
  return result;
}

function injectScripts(text, base) {
  const tags = `    <script src="${base}assets/js/static-seed.js"></script>\n<script src="${base}assets/js/static-api.js"></script>\n`;
  return text.replace('</head>', `${tags}  </head>`);
}

function publishedCopy(text) {
  let result = replaceAll(
    text,
    'التعديلات والطلبات محفوظة مؤقتًا في ذاكرة خادم المعاينة.',
    'التعديلات والطلبات محفوظة في متصفحك على هذا الجهاز فقط.'
  );
  result = replaceAll(
    result,
    'البيانات والطلبات مؤقتة وتُعاد عند تشغيل الخادم.',
    'البيانات والطلبات محفوظة في متصفحك على هذا الجهاز فقط.'
  );
  return result;
}

rmSync(docs, { recursive: true, force: true });
mkdirSync(docs, { recursive: true });
copyAssets();
writeFileSync(join(docs, '.nojekyll'), '');
writeFileSync(
  join(docs, 'assets/js/static-seed.js'),
  `window.__SEED__ = ${JSON.stringify(seed)};\n`
);

for (const file of sourceFiles) {
  const source = join(root, file);
  const target = join(docs, file);
  mkdirSync(dirname(target), { recursive: true });
  const base = baseFor(target);
  let text = readFileSync(source, 'utf8');
  text = patchSource(text, file);
  if (file.endsWith('.html')) text = rewriteHtml(text, base);
  if (file.endsWith('.css')) text = rewriteCss(text, base);
  if (file.endsWith('.js')) text = rewriteJs(text, base);
  if (file.endsWith('.html')) {
    text = publishedCopy(text);
    text = injectScripts(text, base);
  }
  writeFileSync(target, text);
}

console.log(`docs/ ready: ${sourceFiles.length} pages and styles, assets copied.`);
