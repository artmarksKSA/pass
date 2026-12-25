import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createPortalServer } from './dev-server.mjs';
import { createLocalArchivePreviewServer } from '../local-archive-preview/server.mjs';
import { createMockStore, mockSeed } from './mock-store.mjs';
import { pickText } from '../assets/js/i18n.js';
import { addOneCalendarYear } from '../assets/js/artist-validity.js';
import { demoArtist } from '../demo-profile/data.js';
import { artistEditComparisons } from '../assets/js/artist-edit-comparison.js';
import { mapPendingArtistEdits, mapSheetData, toSheetStatus } from '../assets/js/sheets-admin.js';

function testArtistRecord(id, cardNumber) {
  return {
    id,
    cardNumber,
    active: true,
    approvedAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2099-12-31T00:00:00.000Z',
    profile: {
      displayName: { ar: 'فنان اختبار', en: 'Test Artist' },
      city: { ar: 'وارسو', en: 'Warsaw' }, specialty: { ar: 'رسم', en: 'Drawing' },
      bio: { ar: '', en: '' }, exhibitionCount: 0, socials: [], portfolioUrl: '', image: null
    },
    works: [], certificates: [], interviews: [], releases: []
  };
}

assert.deepEqual(mockSeed, { applications: [], artists: [] }, 'the mock registry must start empty');
assert.equal(demoArtist.id, 'DEMO-ARTIST-13', 'the standalone demo URL should identify the supplied artist preview');
assert.equal(demoArtist.works.length, 13, 'the shareable demo profile should contain thirteen fictional artworks');
assert.equal(demoArtist.certificates.length, 4);
assert.equal(demoArtist.interviews.length, 3);
assert.equal(demoArtist.releases.length, 3);
assert.equal(demoArtist.works.every((work) => work.imageUrl.startsWith('data:image/svg+xml,')), true,
  'the demo artwork thumbnails should be self-contained vector illustrations');
assert.equal(demoArtist.socials.some((item) => item.platform === 'email'), true);
assert.equal(demoArtist.socials.some((item) => item.platform === 'whatsapp'), true);
const expiredFixtureArtist = testArtistRecord('TEST-EXPIRY-ARTIST', 'TEST-EXPIRY-CARD');
expiredFixtureArtist.expiresAt = '2000-01-01';
expiredFixtureArtist.works.push({ id: 'EXPIRED-TEST-WORK', file: { id: 'expired-test-public-file' }, public: true });
const expiredFixture = { applications: [], artists: [expiredFixtureArtist] };
const expiredFixtureStore = createMockStore(expiredFixture);
assert.equal(expiredFixtureStore.getPublicProfile(expiredFixtureArtist.id), null, 'the mock backend hides expired artist profiles');
assert.equal(expiredFixtureStore.isPublicFile('expired-test-public-file'), false, 'the mock backend also stops serving expired profile media');
const renewedFixture = structuredClone(expiredFixture);
renewedFixture.artists[0].expiresAt = '2099-12-31';
const renewedFixtureStore = createMockStore(renewedFixture);
assert.ok(renewedFixtureStore.getPublicProfile(renewedFixture.artists[0].cardNumber), 'a renewed mock profile returns when its expiry moves into the future');
assert.equal(renewedFixtureStore.isPublicFile('expired-test-public-file'), true, 'renewal republishes media without recreating the artist record');

const generatedCardSeed = structuredClone(mockSeed);
generatedCardSeed.artists = [];
generatedCardSeed.applications = [];
const generatedCardStore = createMockStore(generatedCardSeed);
for (let index = 1; index <= 2; index += 1) {
  const application = generatedCardStore.addApplication({
    profile: {
      displayName: { ar: `فنان ${index}`, en: `Artist ${index}` },
      city: { ar: 'الرياض', en: 'Riyadh' }, specialty: { ar: 'رسم', en: 'Drawing' },
      bio: { ar: '', en: '' }, exhibitionCount: 0, socials: []
    },
    contact: { email: `artist${index}@example.invalid`, phone: '' },
    works: [], certificates: [], submittedAt: `2026-01-0${index}T00:00:00.000Z`
  });
  const approved = generatedCardStore.reviewApplication(application.id, { action: 'approve' });
  assert.equal(approved.artist.cardNumber, `AM-AP-${String(index).padStart(4, '0')}`, 'new mock cards should use a global AM-AP sequence');
}

const systemTestSeed = { applications: [], artists: [testArtistRecord('TEST-EXISTING-ARTIST', 'CARD-TEST-EXISTING')] };
const systemTestStore = createMockStore(systemTestSeed);
const app = createPortalServer({ store: systemTestStore });
app.server.listen(0, '127.0.0.1');
await once(app.server, 'listening');
const address = app.server.address();
const base = `http://127.0.0.1:${address.port}`;
const localPreviewApp = createLocalArchivePreviewServer();
localPreviewApp.server.listen(0, '127.0.0.1');
await once(localPreviewApp.server, 'listening');
const localPreviewAddress = localPreviewApp.server.address();
const localPreviewBase = `http://127.0.0.1:${localPreviewAddress.port}`;
try {
  const rootPreviewResponse = await fetch(localPreviewBase, { redirect: 'manual' });
  assert.equal(rootPreviewResponse.status, 302, 'the local preview root should open the artist/archive concept, not the application form');
  assert.equal(rootPreviewResponse.headers.get('location'), '/local-archive-preview/?lang=ar');
  const previewPageResponse = await fetch(`${localPreviewBase}${rootPreviewResponse.headers.get('location')}`);
  assert.equal(previewPageResponse.status, 200, 'the local preview redirect should reach the standalone artist page');
  const standalonePreviewHtml = await previewPageResponse.text();
  assert.match(standalonePreviewHtml, /id="profile-content"/);
  assert.match(standalonePreviewHtml, /class="profile-topbar"/);
  console.log('OK local preview root opens the standalone artist/archive concept');
} finally {
  localPreviewApp.server.close();
  await once(localPreviewApp.server, 'close');
}

function applicationForm({
  filename = 'work.png',
  bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  mime = 'image/png',
  exhibitionCount = 3,
  workCount = 2,
  certificateCount = 1,
  interviewCount = 0,
  releaseCount = 0,
  releaseItems: releaseItemsOverride = null,
  publicEmail = '',
  publicWhatsapp = ''
} = {}) {
  const body = new FormData();
  const works = Array.from({ length: workCount }, (_, index) => ({
    title: {
      ar: index === 0 ? 'تكوين أول' : index === 1 ? 'تكوين ثانٍ' : `تكوين ${index + 1}`,
      en: index === 0 ? 'First Composition' : index === 1 ? 'Second Composition' : `Composition ${index + 1}`
    },
    year: String(2025 - (index % 10)),
    medium: { ar: 'ألوان مائية', en: 'Watercolors' },
    description: { ar: 'عمل للاختبار', en: 'A test work' },
    fileField: `work-${index}`
  }));
  const certificates = Array.from({ length: certificateCount }, (_, index) => ({
    title: { ar: `شهادة مشاركة ${index + 1}`, en: `Participation Certificate ${index + 1}` },
    issuer: { ar: 'جهة اختبار', en: 'Test Body' },
    year: '2024',
    fileField: `certificate-${index}`
  }));
  const interviews = Array.from({ length: interviewCount }, (_, index) => ({
    title: { ar: `مقابلة صحفية ${index + 1}`, en: `Press Interview ${index + 1}` },
    url: `https://example.org/interviews/${index + 1}`
  }));
  const releases = releaseItemsOverride || Array.from({ length: releaseCount }, (_, index) => ({
    type: { ar: 'برنامج فني', en: 'Art program' },
    title: { ar: `إصدار فني ${index + 1}`, en: `Artist release ${index + 1}` },
    description: { ar: `وصف الإصدار ${index + 1}`, en: `Description for release ${index + 1}` },
    url: index === 1 ? '' : `https://example.org/releases/${index + 1}`
  }));
  body.append('payload', JSON.stringify({
    profile: {
      displayName: { ar: 'فنانة اختبار', en: 'Test Artist' },
      city: { ar: 'الرياض', en: 'Riyadh' },
      specialty: { ar: 'رسم معاصر', en: 'Contemporary Drawing' },
      bio: { ar: 'نبذة اختبارية قصيرة.', en: 'A short test bio.' },
      exhibitionCount,
      socials: [
        ...(publicWhatsapp ? [{ platform: 'whatsapp', url: publicWhatsapp }] : []),
        ...(publicEmail ? [{ platform: 'email', url: `mailto:${publicEmail}` }] : []),
        { platform: 'store', url: 'https://example.org/store' }
      ],
      imageField: 'profile-image'
    },
    contact: { email: 'artist@example.invalid', phone: '+966 50 123 4567' },
    works,
    certificates,
    interviews,
    releases
  }));
  body.append('profile-image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02])], { type: 'image/png' }), 'portrait.png');
  for (let index = 0; index < workCount; index += 1) {
    const content = index === 0 ? bytes : Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, index & 0xff]);
    body.append(`work-${index}`, new Blob([content], { type: mime }), index === 0 ? filename : `work-${index + 1}.png`);
  }
  for (let index = 0; index < certificateCount; index += 1) {
    body.append(`certificate-${index}`, new Blob([Buffer.from(`%PDF-1.4
preview ${index + 1}`)], { type: 'application/pdf' }), `certificate-${index + 1}.pdf`);
  }
  return body;
}

try {
  for (const route of ['/', '/apply/', '/apply/?mode=ad', '/artist-access/', '/admin/', '/profile/', '/profile/?id=TEST-ARTIST', '/profile/archive.css?v=20261223o', '/profile/archive.js?v=20261223g', '/demo-profile/', '/local-archive-preview/', '/local-archive-preview/preview.css?v=20261223o', '/local-archive-preview/preview.js?v=20261223h', '/assets/textures/flecked-paper.png?v=20261222a', '/assets/preview/archive-works.jpg', '/assets/preview/archive-certificates.jpg', '/assets/preview/archive-interviews.jpg', '/assets/preview/archive-releases.jpg', '/assets/icons/artist-at-work.svg?v=20261209bc', '/assets/brand/qr-platform.svg?v=20261209be', '/assets/brand/qr-gallery.svg?v=20261209be']) {
    const response = await fetch(`${base}${route}`);
    assert.equal(response.status, 200, `${route} should serve`);
    assert.ok(response.headers.get('content-security-policy'));
    assert.equal(response.headers.get('x-frame-options'), null, 'preview pages must be embeddable in Arena');
    assert.doesNotMatch(response.headers.get('content-security-policy') || '', /frame-ancestors/i, 'CSP must not block the Arena preview frame');
    console.log(`OK ${route}`);
  }
  const homeHtml = await fetch(`${base}/`).then((response) => response.text());
  const cardArtResponse = await fetch(`${base}/assets/brand/artist-card-art.png`);
  const removedTextureResponse = await fetch(`${base}/assets/woven-texture.webp`);
  const archiveTabMaskResponse = await fetch(`${base}/assets/archive-folder-tab-mask.svg`);
  const archiveTabMaskSvg = await archiveTabMaskResponse.text();
  const profileHtml = await fetch(`${base}/profile/`).then((response) => response.text());
  const profileScript = await fetch(`${base}/profile/profile.js`).then((response) => response.text());
  const profileStyles = await fetch(`${base}/profile/profile.css`).then((response) => response.text());
  const demoHtml = await fetch(`${base}/demo-profile/`).then((response) => response.text());
  const demoApiScript = await fetch(`${base}/demo-profile/demo-api.js`).then((response) => response.text());
  const demoDataScript = await fetch(`${base}/demo-profile/data.js`).then((response) => response.text());
  const demoStyles = await fetch(`${base}/demo-profile/demo.css`).then((response) => response.text());
  const localArchivePreviewHtml = await fetch(`${base}/local-archive-preview/`).then((response) => response.text());
  const localArchivePreviewCss = await fetch(`${base}/local-archive-preview/preview.css`).then((response) => response.text());
  const localArchivePreviewScript = await fetch(`${base}/local-archive-preview/preview.js`).then((response) => response.text());
  const applyHtml = await fetch(`${base}/apply/`).then((response) => response.text());
  const accessHtml = await fetch(`${base}/artist-access/`).then((response) => response.text());
  const accessScript = await fetch(`${base}/artist-access/access.js`).then((response) => response.text());
  const accessStyles = await fetch(`${base}/artist-access/access.css`).then((response) => response.text());
  const adminHtml = await fetch(`${base}/admin/`).then((response) => response.text());
  const adminManifestResponse = await fetch(`${base}/admin/manifest.webmanifest`);
  const adminManifest = await adminManifestResponse.json();
  const adminServiceWorkerResponse = await fetch(`${base}/admin/sw.js`);
  const adminServiceWorker = await adminServiceWorkerResponse.text();
  const adminPwaScriptResponse = await fetch(`${base}/admin/pwa.js`);
  const adminPwaScript = await adminPwaScriptResponse.text();
  const adminIconResponses = await Promise.all([
    ['/admin/icons/admin-192.png', 192],
    ['/admin/icons/admin-512.png', 512],
    ['/admin/icons/admin-maskable-512.png', 512],
    ['/admin/icons/apple-touch-icon.png', 180]
  ].map(async ([path, size]) => ({ path, size, response: await fetch(`${base}${path}`) })));
  const sheetsConfig = await fetch(`${base}/assets/js/sheets-config.js`).then((response) => response.text());
  const sheetsAdminScript = await fetch(`${base}/assets/js/sheets-admin.js`).then((response) => response.text());
  const applyScript = await fetch(`${base}/apply/apply.js`).then((response) => response.text());
  const translationScript = await fetch(`${base}/assets/js/translation.js`).then((response) => response.text());
  const sheetsSubmit = await fetch(`${base}/assets/js/sheets-submit.js`).then((response) => response.text());
  const sheetsPublic = await fetch(`${base}/assets/js/sheets-public.js`).then((response) => response.text());
  const adminScript = await fetch(`${base}/admin/admin.js`).then((response) => response.text());
  const appsScript = await readFile(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
  const artistIcon = await readFile(new URL('../assets/icons/artist-at-work.svg', import.meta.url), 'utf8');
  const platformQr = await readFile(new URL('../assets/brand/qr-platform.svg', import.meta.url), 'utf8');
  const galleryQr = await readFile(new URL('../assets/brand/qr-gallery.svg', import.meta.url), 'utf8');
  const baseStyles = await fetch(`${base}/styles.css`).then((response) => response.text());
  const adminStyles = await fetch(`${base}/admin/admin.css`).then((response) => response.text());
  const applyStyles = await fetch(`${base}/apply/apply.css`).then((response) => response.text());
  assert.equal(cardArtResponse.status, 200, 'the supplied passport-card mockup should be served');
  assert.match(cardArtResponse.headers.get('content-type') || '', /^image\/png/, 'the homepage mockup should retain its supplied PNG format');
  const cardArtBytes = Buffer.from(await cardArtResponse.arrayBuffer());
  assert.ok(cardArtBytes.byteLength > 1000000, 'the served card mockup should retain its full-resolution artwork');
  assert.equal(cardArtBytes.readUInt32BE(16), 1536, 'the card mockup should retain its supplied width');
  assert.equal(cardArtBytes.readUInt32BE(20), 1024, 'the card mockup should retain its supplied height');
  assert.equal(removedTextureResponse.status, 404, 'the rejected woven texture asset should be removed from the site');
  assert.equal(archiveTabMaskResponse.status, 200, 'the rounded folder-tab mask should be available to the profile');
  assert.match(archiveTabMaskResponse.headers.get('content-type') || '', /^image\/svg\+xml/, 'the folder-tab mask should be served as SVG');
  assert.match(archiveTabMaskSvg, /preserveAspectRatio="none"/, 'the curved folder-tab mask should scale to responsive tab sizes');
  assert.match(archiveTabMaskSvg, /<path fill="#fff" d="M0 100 C.*H80 C.*Z" \/>/, 'the folder-tab mask should have curved shoulders, a narrow top, and softly rounded corners');
  assert.match(artistIcon, /<title id="artist-icon-title">Artist with palette and brush<\/title>/, 'the bundled artist icon should have an accessible title');
  assert.match(artistIcon, /Font Awesome Free 6\.7\.2.*CC BY 4\.0/, 'the artist icon should retain its Font Awesome attribution and license');
  assert.match(artistIcon, /<g fill="#1F4D3A">/, 'the artist illustration should use the adopted Moss Shadow color');
  for (const qrSvg of [platformQr, galleryQr]) {
    assert.doesNotMatch(qrSvg, /<path fill=/, 'footer QR codes should have transparent backgrounds');
    assert.match(qrSvg, /stroke="#022E24"/, 'QR modules should use Deep Forest with strong contrast');
  }
  assert.equal(adminManifestResponse.status, 200, 'the admin install manifest should be served');
  assert.match(adminManifestResponse.headers.get('content-type') || '', /^application\/manifest\+json/, 'the PWA manifest should use the installable manifest MIME type');
  assert.equal(adminManifest.display, 'standalone', 'the installed admin panel should open as an app');
  assert.equal(adminManifest.scope, './', 'the admin PWA should stay scoped to the admin panel');
  assert.equal(adminManifest.start_url, './', 'the installed app should launch the admin gate');
  assert.equal(adminManifest.theme_color, '#022E24', 'the admin PWA chrome should match the new forest palette');
  assert.equal(adminManifest.background_color, '#E7F1EC', 'the installed admin app should open on Pale Lichen');
  assert.ok(adminManifest.icons.some((icon) => icon.sizes === '192x192'), 'Android should receive its 192px app icon');
  assert.ok(adminManifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'), 'Android should receive a maskable app icon');
  assert.ok(adminManifest.icons.every((icon) => icon.src.includes('?v=20261209a')), 'PWA icon URLs should refresh with the adopted palette');
  assert.match(adminHtml, /apple-touch-icon\.png\?v=20261209a/, 'the iPhone home-screen icon should refresh with the adopted palette');
  assert.match(adminHtml, /rel="manifest" href="\.\/manifest\.webmanifest\?v=20261209a"/, 'the admin page should link the cache-busted forest-palette PWA manifest');
  assert.match(adminHtml, /apple-mobile-web-app-capable/, 'iPhone home-screen installation should be enabled');
  assert.match(adminHtml, /طريقة تثبيت لوحة الإدارة على الجوال[\s\S]*Android:[\s\S]*iPhone:/, 'the admin gate should explain installation on Android and iPhone');
  assert.match(adminHtml, /ليست كلمة مرور Google/, 'the admin gate should clarify that its key is not the Google account password');
  assert.match(adminPwaScript, /navigator\.serviceWorker\.register/, 'the admin page should register its installability service worker');
  assert.match(adminPwaScript, /beforeinstallprompt/, 'Android users should be offered the native install prompt');
  assert.match(adminServiceWorker, /request\.mode !== 'navigate'/, 'the admin service worker should only handle online page navigation');
  assert.doesNotMatch(adminServiceWorker, /caches\./, 'the admin PWA must not cache Sheets data or private admin responses');
  for (const { path, size, response } of adminIconResponses) {
    assert.equal(response.status, 200, `${path} should be served`);
    assert.match(response.headers.get('content-type') || '', /^image\/png/, `${path} should be a PNG`);
    const iconBytes = Buffer.from(await response.arrayBuffer());
    assert.equal(iconBytes.toString('hex', 0, 4), '89504e47', `${path} should have a valid PNG signature`);
    assert.equal(iconBytes.readUInt32BE(16), size, `${path} should have the advertised width`);
    assert.equal(iconBytes.readUInt32BE(20), size, `${path} should have the advertised height`);
  }
  assert.match(homeHtml, /<h1>أصدر<br \/><em>جوازك الفني<\/em><\/h1>/, 'the homepage headline should say “Issue your art passport”');
  assert.doesNotMatch(homeHtml, /href=["']admin\//, 'the public homepage should not expose an admin navigation link');
  assert.ok(applyHtml.indexOf('id="interviews-title"') < applyHtml.indexOf('id="releases-title"'), 'releases should follow interviews in the artist form');
  assert.ok(applyHtml.indexOf('id="releases-title"') < applyHtml.indexOf('id="contact-title"'), 'releases should appear before contact details');
  assert.doesNotMatch(profileScript, /profile-source-note|privacyTitle|privacyText/, 'privacy information belongs on the application form, not the scanned profile');
  assert.ok(profileScript.indexOf('aria-labelledby="certificates-heading"') < profileScript.indexOf('profile-interviews" aria-labelledby'), 'media appearances should follow certificates');
  assert.ok(profileScript.indexOf('profile-interviews" aria-labelledby') < profileScript.indexOf('profile-releases" aria-labelledby'), 'artist releases should follow interviews');
  assert.doesNotMatch(profileScript, /kind: 'socials'/, 'social links should not be a folder tab');
  const profileSectionContent = profileScript.slice(profileScript.indexOf('const sectionContent = {'), profileScript.indexOf('const profileSections = ['));
  assert.doesNotMatch(profileSectionContent, /empty-message|emptyInterviews|emptyReleases/, 'empty categories should not render empty states');
  const profileSectionDefinitions = profileScript.slice(profileScript.indexOf('const profileSections = ['), profileScript.indexOf('const profileFolders ='));
  assert.match(profileSectionDefinitions, /kind: 'works'[\s\S]*kind: 'certificates'[\s\S]*kind: 'interviews'[\s\S]*kind: 'releases'/, 'all four profile categories should be candidates for tabs');
  assert.match(profileScript, /let activeSection = ''/, 'all artist archive folders should start collapsed');
  assert.match(profileScript, /if \(activeSection && !profileSections\.some\(\(section\) => section\.kind === activeSection\)\) activeSection = ''/, 'a missing section should not auto-open the first folder');
  assert.match(profileScript, /activeSection = activeSection === requestedSection \? '' : requestedSection/, 'the visitor should be able to open or collapse a folder on demand');
  assert.match(profileSectionDefinitions, /\.filter\(\(section\) => section\.count > 0\)/, 'only categories with published content should remain in the tab list');
  assert.match(profileScript, /const profileArchive = profileSections\.length \?/, 'the archive itself should be omitted when every category is empty');
  assert.ok(profileHtml.includes('class="profile-footer-socials"') && profileHtml.includes('data-profile-social-links'), 'the footer should always reserve a social-links row');
  assert.ok(profileScript.includes("document.querySelector('[data-profile-social-links]')"), 'artist social links should be mounted inside the permanent footer');
  assert.ok(profileScript.includes('socialMount.innerHTML = socialLinks || `<span class="profile-footer-social-empty">'), 'the footer row should remain visible even when an artist has no social URLs');
  assert.match(profileStyles, /\.profile-footer-socials \{[\s\S]*grid-column: 1 \/ -1;/, 'social links should span a row inside the page footer');
  assert.match(profileStyles, /@media \(min-width: 761px\) \{[\s\S]*?\.profile-footer-socials \{[^}]*justify-content: flex-start;[^}]*\}[\s\S]*?\.profile-footer-social-links \{[^}]*flex: 0 1 auto;[^}]*\}[\s\S]*?\.profile-footer-social-links \.social-links \{[^}]*justify-content: flex-start;/, 'desktop social title and icons should stay together at the right in RTL');
  assert.match(profileStyles, /@media \(max-width: 560px\) \{[\s\S]*?\.profile-footer-socials \{ grid-area: socials; flex-direction: column; gap: 8px; padding-block-end: 12px; \}[\s\S]*?\.profile-footer-social-links \{ width: 100%; justify-content: center; \}[\s\S]*?\.profile-footer-social-links \.social-links \{ justify-content: center; gap: 6px; \}/, 'the existing mobile social layout should remain stacked and centered');
  assert.doesNotMatch(profileStyles, /\.profile-tab\[data-profile-tab="socials"\]/, 'social links should not use a folder-tab design');
  assert.match(profileScript, /function renderRelease\(release\)/, 'the public artist page should render release details and optional links');
  assert.doesNotMatch(profileScript, /translationReview|هذه ترجمة آلية|This is machine-translated text/, 'the public profile should not display the removed automatic-translation message');
  assert.match(profileStyles, /\.public-work--2, \.public-work--2:nth-child\(even\) \{[^}]*background: var\(--paper\)/, 'the second artwork uses the footer page color');
  assert.doesNotMatch(profileStyles, /\.public-work\s*\+\s*\.public-work\s*\{[^}]*border/, 'artworks should not have divider borders between them');
  assert.match(homeHtml, /class="home-brand-art-image" src="assets\/brand\/artist-card-art\.png" alt="بطاقتا جواز فني من بصمات فن بتصميم عاجي ونقش بارز"/, 'the homepage should show the attached art-passport card mockup');
  assert.doesNotMatch(`${baseStyles}${profileStyles}${applyStyles}${adminStyles}${accessStyles}`, /paper-grain|woven-texture\.webp/, 'the rejected woven texture should be removed from every stylesheet');
  assert.doesNotMatch(`${baseStyles}${profileStyles}${applyStyles}${adminStyles}${accessStyles}`, /paper-collage|paper-collage-texture/, 'the updated design must not include torn edges or visible cracks');
  assert.doesNotMatch(`${profileStyles.replace(/[^{}]*\.work-editorial-note[^{}]*\{[^}]*\}/g, '')}${applyStyles}${adminStyles}${accessStyles}`, /(?:border-inline-start|border-left|border-right):\s*[1-9]\d*px\s+solid/, 'decorative vertical side rules should be removed across the program');
  assert.match(baseStyles, /body \{[^}]*background-image: radial-gradient/, 'the site interface should retain a simple, untextured color wash');
  assert.doesNotMatch(homeHtml, /نموذج أولي|mode-badge/, 'the homepage should not show the prototype badge');
  assert.doesNotMatch(homeHtml, /AM-AP-0001|AM-ARTIST-2026-0001|REQ-DEMO-001|profile\/\?id=|ملف تجريبي|جرّب مسح البطاقة/, 'the homepage must not expose sample profile links or identifiers');
  assert.doesNotMatch(homeHtml, /home-preview|data-preview-qr/, 'the homepage should not contain a demo-card preview or QR mount');
  assert.match(baseStyles, /\.home-brand-art \{[^}]*aspect-ratio: 3 \/ 2;/, 'the homepage artwork should keep its original 3:2 presentation');
  const homepageCardStyles = baseStyles.slice(baseStyles.indexOf('.home-brand-visual {'), baseStyles.indexOf('/* Index of paths */'));
  assert.doesNotMatch(homepageCardStyles, /(?:border(?:-[\w-]+)?|box-shadow|background(?:-[\w-]+)?|outline)\s*:/i, 'the homepage card image should remain unframed');
  assert.doesNotMatch(baseStyles, /\.home-brand-art::before/, 'the homepage artwork should not have a torn-paper overlay');
  assert.doesNotMatch(baseStyles, /home-preview-serial/, 'the homepage styles must not retain the sample card number');
  assert.match(profileHtml, /assets\/brand\/basamat-mark\.png/, 'the artist page should show the brand mark');
  assert.doesNotMatch(profileHtml, /href=["']\/apply\//i, 'scanning a card must not show the join-artist application');
  assert.doesNotMatch(profileHtml, /<small>\s*ملف الفنان\s*<\/small>/, 'remove the generic label under the brand title');
  assert.match(profileHtml, /theme-color" content="#022E24"/, 'the artist profile browser chrome should match the adopted deep forest color');
  assert.match(profileHtml, /profile\/archive\.css\?v=20261223o/);
  assert.match(profileHtml, /profile\/archive\.js\?v=20261223g/);
  assert.match(profileHtml, /id="archive-folder-shape-ltr"[\s\S]*?id="archive-folder-shape-rtl"/);
  assert.match(profileHtml, /profile\.css\?v=20261209dh/);
  assert.match(profileHtml, /profile\.js\?v=20261209cd/);
  assert.match(demoHtml, /name="robots" content="noindex, nofollow"/, 'fictional demo profiles should not be indexed as real artists');
  assert.doesNotMatch(demoHtml, /profile-home-link/, 'the standalone demo should not include a home button');
  assert.match(profileHtml, /profile-home-link/, 'the real artist profile keeps its existing home button');
  assert.match(demoHtml, /demo-notice/);
  assert.match(demoHtml, /demo-api\.js\?v=20261209p/);
  assert.match(demoHtml, /profile\.css\?v=20261209dh/);
  assert.match(demoHtml, /demo\.css\?v=20261209c/);
  assert.match(demoApiScript, /profileUrl\.searchParams\.set\('id', demoArtist\.id\)/,
    'the standalone demo URL should work without manually adding a profile ID');
  assert.match(demoApiScript, /url\.searchParams\.get\('id'\) === demoArtist\.id/);
  assert.match(demoApiScript, /import \{ demoArtist \} from '\.\/data\.js\?v=20261209c'/);
  assert.match(demoApiScript, /await import\('\.\.\/profile\/profile\.js\?v=20261209cd'\)/,
    'the isolated demo adapter should load the real profile renderer only after installing its local sample response');
  assert.match(demoDataScript, /export const demoArtist/);
  assert.match(demoDataScript, /const portrait = 'data:image\/jpeg;base64,/);
  assert.match(demoArtist.imageUrl, /^data:image\/jpeg;base64,/);
  const demoPortraitBytes = Buffer.from(demoArtist.imageUrl.split(',')[1], 'base64');
  assert.deepEqual(demoPortraitBytes.subarray(0, 3), Buffer.from([0xff, 0xd8, 0xff]),
    'the provided profile portrait should be embedded as a valid JPEG');
  assert.deepEqual(demoArtist.displayName, { ar: 'نوال', en: 'Nawal' });
  assert.doesNotMatch(demoDataScript, /سما المدى|Sama AlMada/, 'the previous demo artist name should be removed');
  for (const index of [0, 1, 2, 3, 5]) {
    assert.ok(demoArtist.works[index].description.ar.length > 100, 'featured works should have useful Arabic context');
    assert.ok(demoArtist.works[index].description.en.length > 100, 'featured works should have useful English context');
  }
  assert.match(demoStyles, /\.demo-notice/);
  assert.match(demoStyles, /var\(--profile-olive\)/);
  assert.match(demoStyles, /\.artist-hero \{[\s\S]*?--demo-ticket-photo-width: 36%;[\s\S]*?grid-template-areas: "portrait details";[\s\S]*?direction: ltr;/,
    'the standalone preview cover should place the portrait beside the ticket details');
  assert.match(demoStyles, /\.artist-hero::before \{[\s\S]*?radial-gradient\(circle, var\(--profile-forest\)[\s\S]*?repeat-y/,
    'the ticket edge should have a branded perforation effect');
  assert.match(demoStyles, /\.artist-portrait > img \{ filter: grayscale\(1\)/,
    'the demo portrait should follow the monochrome ticket reference');
  assert.match(demoStyles, /\.artist-hero-copy \{[\s\S]*?direction: ltr;[\s\S]*?text-align: left;/,
    'English ticket details should keep left-to-right reading order');
  assert.match(demoStyles, /html\[dir="rtl"\] \.artist-hero-copy \{[\s\S]*?direction: rtl;[\s\S]*?text-align: right;/,
    'Arabic ticket details should keep right-to-left reading order');
  assert.match(demoStyles, /@media \(max-width: 760px\) \{[\s\S]*?grid-template-columns: minmax\(0, var\(--demo-ticket-photo-width\)\) minmax\(0, 1fr\);[\s\S]*?\.profile-bio \{[\s\S]*?-webkit-line-clamp: 3;/,
    'the ticket should stay side-by-side and compact on mobile');
  assert.match(demoStyles, /\.profile-tabs \{[\s\S]*?--demo-folder-closed: 124px;[\s\S]*?--demo-folder-open: 440px;[\s\S]*?display: flex;[\s\S]*?flex-direction: row;/,
    'the standalone preview should use expanding horizontal archive folders');
  assert.match(demoStyles, /\.profile-folder \{ display: contents; \}/,
    'the archive folders should keep their shared content panel beneath the horizontal row');
  assert.match(demoStyles, /\.profile-tab\[aria-expanded="true"\] \{ width: var\(--demo-folder-open\);/,
    'the selected archive folder should expand');
  assert.match(demoStyles, /\.demo-folder-art \{[\s\S]*?object-fit: cover;[\s\S]*?transition: width/,
    'archive folders should show demo artwork with an animated cover reveal');
  assert.match(demoStyles, /\.profile-tab-panel \{[\s\S]*?position: absolute;[\s\S]*?inset-block-start: calc\(var\(--demo-folder-height\) \+ var\(--demo-panel-gap\)\);/,
    'the selected folder content should appear below the horizontal covers');
  assert.match(demoStyles, /@media \(max-width: 760px\) \{[\s\S]*?--demo-folder-height: clamp\(380px, 110vw, 560px\);/,
    'the standalone archive should adapt the folder height on mobile');
  assert.match(demoStyles, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.profile-tab, \.demo-folder-art \{ transition: none; \}/,
    'archive transitions should respect reduced-motion preferences');
  assert.match(demoApiScript, /const archiveFolderVisuals = \{/);
  assert.match(demoApiScript, /demoArtist\.works\[visual\.imageIndex\]\?\.imageUrl/,
    'the archive cover imagery should reuse the fictional artworks instead of missing placeholder files');
  assert.match(demoApiScript, /new IntersectionObserver\(/,
    'archive numbers should animate when their folder enters view');
  assert.match(demoApiScript, /const duration = 1600;/);
  assert.match(demoApiScript, /defaultTab\.click\(\)/,
    'the standalone preview should open the works folder by default');
  assert.doesNotMatch(demoApiScript, /(?:from\s+['"]react['"]|framer-motion)/,
    'the plain JavaScript demo should not require React or Framer Motion');
  assert.match(localArchivePreviewHtml, /name="robots" content="noindex, nofollow"/,
    'the separate local archive preview should not be indexed');
  assert.match(localArchivePreviewHtml, /styles\.css\?v=20261209bm/);
  assert.match(localArchivePreviewHtml, /profile\/profile\.css\?v=20261209cu/);
  assert.match(localArchivePreviewHtml, /preview\.css\?v=20261223o/);
  assert.match(localArchivePreviewHtml, /preview\.js\?v=20261223h/);
  assert.match(localArchivePreviewHtml, /class="profile-topbar"[\s\S]*?class="profile-home-link"[\s\S]*?data-profile-lang="ar"/,
    'the independent preview should reuse the approved artist-profile masthead');
  assert.match(localArchivePreviewHtml, /class="profile-footer"[\s\S]*?profile-footer-socials[\s\S]*?data-profile-barcode[\s\S]*?basamat-mark-black\.png[\s\S]*?C\.R\.1010867661[\s\S]*?qr-platform\.svg/,
    'the independent preview should use the established artist-profile footer');
  assert.match(localArchivePreviewHtml, /class="local-preview-note"[\s\S]*?data-preview-copy="demoDescription"/,
    'local-only and fictional-data status should be clear without replacing the original header or footer');
  assert.match(localArchivePreviewScript, /import \{ demoArtist \} from '\.\.\/demo-profile\/data\.js\?v=20261209c'/,
    'the independent preview should use the existing fictional artist data');
  assert.match(localArchivePreviewScript, /window\.SHEETS_WEB_APP_URL = ''/,
    'the preview must not connect to the published artist registry');
  assert.match(localArchivePreviewScript, /url\.pathname\.endsWith\('\/api\/public-profile'\)[\s\S]*?new Response\(JSON\.stringify\(\{ ok: true, artist: demoArtist \}\)/,
    'the real profile renderer should receive only the local fictional artist record');
  assert.match(localArchivePreviewScript, /await import\('\.\.\/profile\/profile\.js\?v=20261209bs'\)/,
    'the independent preview should render through the established artist-profile model');
  assert.doesNotMatch(localArchivePreviewScript, /worksTab\.click\(\)|openedInitialFolder/,
    'the local preview must not open a folder automatically');
  assert.match(localArchivePreviewScript, /panelDock\.hidden = !panels\.some\(\(panel\) => !panel\.hidden\)/,
    'the panel dock should appear only when a folder is open');
  assert.match(localArchivePreviewScript, /const folderCounts = \{[\s\S]*?works: demoArtist\.works\.length,[\s\S]*?certificates: demoArtist\.certificates\.length,[\s\S]*?interviews: demoArtist\.interviews\.length,[\s\S]*?releases: demoArtist\.releases\.length/,
    'local archive folder counts should remain dynamic and come from the fictional artist record');
  assert.match(localArchivePreviewScript, /const folderVisuals = \{[\s\S]*?works:[\s\S]*?certificates:[\s\S]*?interviews:[\s\S]*?releases:/,
    'the horizontal archive should keep all four profile folders');
  for (const imageName of ['archive-works.jpg', 'archive-certificates.jpg', 'archive-interviews.jpg', 'archive-releases.jpg']) {
    assert.ok(localArchivePreviewScript.includes(imageName), `the local archive should use its bundled ${imageName} cover image`);
  }
  assert.match(localArchivePreviewScript, /image\.src = visual\.imageUrl;/,
    'each local folder should display its matching realistic preview image');
  assert.doesNotMatch(localArchivePreviewScript, /local-folder-lip/,
    'the preview folders should not include decorative lips');
  assert.match(localArchivePreviewScript, /photoOverlay\.className = 'local-folder-photo-overlay'/,
    'each archive photo should receive the darkened green cover treatment');
  assert.match(localArchivePreviewScript, /serial\.textContent = visual\.serial/,
    'each folder should print its own archive reference beside the barcode');
  assert.match(localArchivePreviewScript, /button\.prepend\(image\)/,
    'each horizontal folder should reveal its full photographic cover');
  assert.match(localArchivePreviewScript, /function arrangeHorizontalArchive\([\s\S]*?panelDock\.replaceChildren\(\.\.\.panels\)/,
    'selected archive content should stay in a shared panel beneath the folder row');
  assert.match(localArchivePreviewScript, /const duration = 1600;[\s\S]*?new IntersectionObserver\(/,
    'the independent preview should animate archive counts on entry');
  assert.match(localArchivePreviewScript, /forwardKey = language === 'ar' \? 'ArrowLeft' : 'ArrowRight'/,
    'horizontal archive keyboard navigation should follow the current language direction');
  assert.doesNotMatch(localArchivePreviewScript, /React|framer-motion|demo-folder-art/,
    'the local preview should adapt the supplied model without adding a framework or dependencies');
  assert.match(localArchivePreviewCss, /\.local-preview-note \{/,
    'the local-only notice should remain in place');
  assert.match(localArchivePreviewCss, /\.local-archive-preview-page \.artist-hero \{[^}]*background-color: #e7f1ec;[\s\S]*?linear-gradient\(135deg/,
    'the local artist cover should use a dark textured archival finish');
  assert.match(localArchivePreviewCss, /\.local-archive-preview-page \.profile-name \{ color: #022e24; \}/,
    'the artist name should be legible on the dark cover');
  assert.match(localArchivePreviewCss, /\.local-archive-preview-page \.profile-tabs \{[^}]*--folder-overlap: 6vw;[^}]*flex-direction: row;[^}]*width: 100%;/,
    'the folder row should span the screen without obscuring adjacent labels');
  assert.match(localArchivePreviewCss, /\.profile-tabs > \.profile-tab \{[^}]*flex: 1 1 0;/,
    'closed folders should share the full width');
  assert.match(localArchivePreviewCss, /\.profile-tabs > \.profile-tab \{[^}]*--folder-photo-width: max\(0px, calc\(100% - 64px\)\);/,
    'closed folders should reserve space for their labels');
  assert.match(localArchivePreviewCss, /\.profile-tabs > \.profile-tab\[aria-expanded="true"\] \{[^}]*flex-grow: 2\.8;/,
    'the selected folder should expand without creating side margins');
  assert.match(localArchivePreviewCss, /\.profile-tabs > \.profile-tab:last-child:not\(\[aria-expanded="true"\]\) \{[^}]*flex-grow: 2\.3;[^}]*--folder-photo-width: max\(0px, calc\(100% - 64px\)\)/,
    'the last available closed cover should be wider and reveal its art');
  assert.match(localArchivePreviewCss, /@media \(max-width: 760px\) \{[\s\S]*?\.profile-tab:last-child:not\(\[aria-expanded="true"\]\) \{[^}]*flex-grow: 2\.5;/,
    'the last available closed cover should lead on mobile too');
  assert.match(localArchivePreviewCss, /\.profile-tabs:has\(> \.profile-tab\[aria-expanded="true"\]\) > \.profile-tab:last-child:not\(\[aria-expanded="true"\]\) \{[^}]*flex-grow: 1;/,
    'the featured cover should return to normal width when another folder opens');
  for (const css of [localArchivePreviewCss, await fetch(`${base}/profile/archive.css`).then((response) => response.text())]) {
    assert.match(css, /\.profile-tab:has\(> \.local-folder-surface\) \{[^}]*overflow: visible;[^}]*clip-path: none;[^}]*filter: var\(--folder-shadow\);[^}]*pointer-events: none;/,
      'folder shadows must be outside the clipped surface without adding a rectangular hit area');
    assert.match(css, /html\[dir="rtl"\][^}]*\.profile-tab:has\(> \.local-folder-surface\) \{\s*clip-path: none;[^}]*drop-shadow\(6px 9px 8px/,
      'RTL shadows must extend past the tab onto the underlying cover');
    assert.match(css, /\.local-folder-surface \{[^}]*clip-path: url\(#archive-folder-shape-ltr\);[^}]*pointer-events: auto;/,
      'the visible shaped surface must remain clickable');
    assert.match(css, /\.local-folder-series::after \{[^}]*bottom: -24px;[^}]*width: 1px;[^}]*background: currentColor;/, 'the series underline extends past the vertical text');
    assert.match(css, /\.local-folder-boundary-type \{[^}]*bottom: 14px;[^}]*right: calc\(var\(--folder-photo-width\) - 22px\);/, 'cover title should sit at the bottom photo edge');
    assert.match(css, /\.local-folder-photo-copy \{[^}]*top: 16px;[^}]*writing-mode: horizontal-tb;/, 'small archive lettering should be horizontal at the top of the photo');
    assert.match(css, /html\[dir="rtl"\][^}]*\.local-folder-photo-copy \{ left: 12px; \}/, 'photo notes should be at the physical left edge in RTL');
    assert.match(css, /\.local-folder-boundary-title \{[^}]*font-size: clamp\(17px, 1\.5vw, 22px\);/, 'the boundary title stays prominent');
    assert.doesNotMatch(css, /\.local-folder-stamp/, 'the rejected seal should stay removed');
    assert.match(css, /\.profile-archive-intro,[\s\S]*?\.profile-archive-arrow \{\s*display: none;/, 'desktop guide stays hidden on mobile');
    assert.match(css, /@media \(min-width: 900px\)[\s\S]*?\.profile-archive-heading \{\s*position: absolute;/, 'desktop guide uses the space beside the folders');
    assert.match(css, /@container archive-guide \(min-width: 1px\)[\s\S]*?font-size: clamp\(32px, 12cqi, 52px\);/, 'desktop guide title grows with available space');
    assert.match(css, /font-size: clamp\(18px, 5\.5cqi, 25px\);/, 'desktop guide description stays readable');
    assert.match(css, /html\[dir="rtl"\][^}]*\.profile-archive-arrow \{ order: -1; \}/, 'the Arabic arrow points towards the files');
    assert.match(css, /\.profile-archive:has\(\.profile-tabs > \.profile-tab:only-child\) \{\s*--archive-desktop-width: 360px;/,
      'a single visible folder should use a narrow desktop row');
    assert.match(css, /\.profile-archive:has\(\.profile-tabs > \.profile-tab:nth-child\(2\):last-child\) \{\s*--archive-desktop-width: 560px;/,
      'two visible folders should not expand across the four-folder width');
    assert.match(css, /\.profile-archive:has\(\.profile-tabs > \.profile-tab:nth-child\(3\):last-child\) \{\s*--archive-desktop-width: 780px;/,
      'three visible folders should use an intermediate desktop width');
    assert.match(css, /\.profile-tabs:has\(> \.profile-tab:nth-child\(2\):last-child\) \{\s*--folder-overlap: min\(9vw, 96px\);/,
      'two desktop covers should overlap more closely');
    assert.match(css, /--folder-height: clamp\(500px, 60vw, 620px\);\s*margin-left: auto;\s*margin-right: 32px;/,
      'desktop archive stacks should sit at the right side');
    assert.match(css, /width: min\(560px, 100%\);[\s\S]*?--folder-overlap: max\(42px, 11vw\);/,
      'two mobile covers must overlap past the curved cutout');
    assert.match(css, /\.profile-tabs:has\(> \.profile-tab:nth-child\(3\):last-child\) \{\s*--folder-overlap: min\(7vw, 72px\);/,
      'three desktop covers should have a proportionate overlap');
    assert.match(css, /\.profile-tab:not\(:last-child\):not\(\[aria-expanded="true"\]\) \.local-folder-art,[\s\S]*?width: 36px;[\s\S]*?height: 58px;/,
      'closed covers must retain a visible photographic inset');
    assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.profile-tabs:has\(> \.profile-tab:only-child\) \{\s*width: min\(360px, 100%\);/,
      'one mobile folder should not stretch disproportionately');
    assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.profile-tabs:has\(> \.profile-tab:nth-child\(2\):last-child\) \{\s*width: min\(560px, 100%\);/,
      'two folders should not stretch across a wide mobile screen');
  }
  assert.match(localArchivePreviewCss, /@media \(min-width: 761px\) \{[\s\S]*?width: min\(var\(--archive-desktop-width\), calc\(100vw - 64px\)\);[^}]*--folder-overlap: min\(8vw, 96px\);[^}]*--folder-height: clamp\(500px, 60vw, 620px\);/,
    'desktop folder row should be bounded according to its visible folder count');
  for (const viewport of [761, 800, 1024, 1440, 1920, 2560]) {
    for (const count of [1, 2, 3, 4]) {
      const rowWidth = Math.min([0, 360, 560, 780, 1000][count], viewport - 64);
      const overlap = [0, 0, Math.min(viewport * .06, 48), Math.min(viewport * .07, 72), Math.min(viewport * .08, 96)][count];
      const innerWidth = rowWidth + (count - 1) * overlap;
      const height = Math.min(620, Math.max(500, viewport * .6));
      const featuredWidth = count === 1 ? rowWidth : innerWidth * 2.3 / (count + 1.3);
      assert.ok(featuredWidth <= height, `featured cover should remain portrait at ${viewport}px with ${count} folders`);
      if (count > 1) {
        const closedWidth = innerWidth / (count + 1.3);
        assert.ok(height / closedWidth >= 2, `closed covers should remain tall at ${viewport}px with ${count} folders`);
        assert.ok(closedWidth / 2 - overlap >= 18, `overlap should not cover a centered title at ${viewport}px with ${count} folders`);
      }
      const colorStrip = Math.min(180, Math.max(120, viewport * .12));
      const expandedWidth = count === 1 ? rowWidth : innerWidth * 2.8 / (count + 1.8);
      for (const [state, width] of [['featured', featuredWidth], ['expanded', expandedWidth]]) {
        assert.ok(colorStrip - width * .1 >= 48, `${state} title should fit at ${viewport}px with ${count} folders`);
      }
    }
  }
  assert.match(localArchivePreviewCss, /@media \(min-width: 761px\) \{[\s\S]*?\.profile-tab:not\(:last-child\):not\(\[aria-expanded="true"\]\)[\s\S]*?--folder-photo-width: 0px;/,
    'on desktop, unselected covers should not hide their headings behind oversized photos');
  assert.match(localArchivePreviewCss, /@media \(min-width: 761px\) \{[\s\S]*?\.profile-tab:not\(:last-child\):not\(\[aria-expanded="true"\]\) :is\(\.local-folder-bottom-mark, \.profile-tab-index\) \{\s*inset-inline-end: calc\(var\(--folder-overlap\) \+ 8px\);/,
    'desktop folder numbers and barcodes should clear the overlapping edge');
  for (const css of [localArchivePreviewCss, await fetch(`${base}/profile/archive.css`).then((response) => response.text())]) {
    assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.profile-tabs:is\(:has\(> \.profile-tab:only-child\), :has\(> \.profile-tab:nth-child\(2\):last-child\)\)[\s\S]*?--folder-photo-width: max\(0px, calc\(100% - 96px\)\);/,
      'one- and two-folder mobile portfolios must reserve sufficient colored space beside the visible photo');
    assert.match(css, /html\[dir="rtl"\][^}]*\.profile-tab\[aria-expanded="true"\] \.profile-tab-label \{[^}]*right: calc\(10% \+ 6px\);/,
      'RTL expanded titles should clear the clipped tab edge');
    assert.match(css, /nth-child\(2\):last-child\):has\(> \.profile-tab\[aria-expanded="true"\]\)[^}]*max\(8px, calc\(\(100% - var\(--folder-overlap\) - 48px\) \/ 2\)\)/,
      'a closed last folder barcode should remain visible when its neighbor is open');
  }
  assert.match(localArchivePreviewCss, /\.profile-tab \.profile-tab-index \{[^}]*bottom: 62px;[^}]*width: 48px;/,
    'the folder number should sit above its barcode');
  const realArchiveCss = await fetch(`${base}/profile/archive.css`).then((response) => response.text());
  const luminance = (hex) => {
    const channels = hex.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16) / 255)
      .map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const coverColors = [];
  for (const name of ['works', 'certificates', 'interviews', 'releases']) {
    const pattern = new RegExp(`\\.profile-tab\\[data-profile-tab="${name}"\\] \\{[^}]*--folder-start: (#[0-9A-F]{6});[^}]*--folder-end: (#[0-9A-F]{6});[^}]*--folder-ink: (#[0-9A-F]{6});`);
    const preview = localArchivePreviewCss.match(pattern);
    const published = realArchiveCss.match(pattern);
    assert.ok(preview && published, `${name} should define cover and text colors`);
    assert.deepEqual(preview.slice(1), published.slice(1), `${name} colors should match the production profile`);
    for (const background of preview.slice(1, 3)) {
      const values = [luminance(preview[3]), luminance(background)].sort((a, b) => b - a);
      const ratio = (values[0] + .05) / (values[1] + .05);
      assert.ok(ratio >= 4.5, `${name} text should contrast with its base color: ${ratio.toFixed(2)}`);
    }
    assert.equal(preview[3], '#F7F6F0', `${name} title should use the same light lettering`);
    coverColors.push(preview[1]);
  }
  assert.equal(new Set(coverColors).size, 4, 'each folder should have its own distinct base color');
  const textureOffsets = [];
  for (const name of ['works', 'certificates', 'interviews', 'releases']) {
    const pattern = new RegExp(`\\.profile-tab\\[data-profile-tab="${name}"\\] \\{[^}]*--folder-texture-position: (-?\\d+px -?\\d+px);`);
    const preview = localArchivePreviewCss.match(pattern);
    const published = realArchiveCss.match(pattern);
    assert.ok(preview && published, `${name} should define a stable texture offset`);
    assert.equal(preview[1], published[1], `${name} texture offset should match production`);
    textureOffsets.push(preview[1]);
  }
  assert.equal(new Set(textureOffsets).size, 4, 'folder textures should not all start at the same position');
  assert.match(localArchivePreviewCss, /repeating-linear-gradient\(4deg,[\s\S]*?repeating-linear-gradient\(89deg,[\s\S]*?radial-gradient\([\s\S]*?radial-gradient\([\s\S]*?linear-gradient\(145deg,[\s\S]*?background-blend-mode: soft-light, multiply, screen, multiply, normal;/,
    'the cardboard surface should retain the requested colored gradients');
  assert.doesNotMatch(localArchivePreviewCss.match(/\.artist-hero \{[^}]*\}/)?.[0] || "", /cardboard-fiber|repeating-linear-gradient/,
    'the artist card should use a smooth gradient without texture');
  for (const html of [profileHtml, localArchivePreviewHtml]) {
    assert.match(html, /id="archive-folder-shape-ltr"[^>]*>\s*<path transform="translate\(1 0\) scale\(-1 1\)"/,
      'the LTR contour should put the tab on the leading left edge');
    assert.match(html, /id="archive-folder-shape-rtl"[^>]*>\s*<path d="M \.02 0/,
      'the RTL contour should put the tab on the leading right edge');
  }
  assert.match(localArchivePreviewCss, /\.profile-tabs \{[^}]*--folder-overlap: 6vw;[^}]*background: transparent;/,
    'folder cutouts should show the overlapping cover, not an artificial dark backing');
  assert.match(localArchivePreviewCss, /\.profile-tab:nth-child\(1\) \{ z-index: 7; \}[\s\S]*?\.profile-tab:nth-child\(4\) \{ z-index: 10; \}/,
    'later folders should stack above earlier neighbors so their leading tabs remain visible');
  assert.match(localArchivePreviewCss, /\.local-folder-code \{[^}]*flex-direction: column;[^}]*writing-mode: vertical-rl;/,
    'tab text should be arranged as two short vertical lines');
  assert.match(localArchivePreviewScript, /classification\.textContent = 'ART MARKS'/,
    'the preview should use the same short catalogue line as the profile');
  assert.match(localArchivePreviewCss, /\.local-folder-technical \{[^}]*top: 16px;[^}]*right: calc\(var\(--folder-photo-width, 0px\) \+ 8px\);[^}]*flex-direction: column;[^}]*writing-mode: vertical-rl;[^}]*pointer-events: none;/,
    'the extra registry details should stay at the colored/photo boundary and remain decorative');
  assert.match(localArchivePreviewCss, /html\[dir="rtl"\] \.local-folder-technical \{[^}]*left: calc\(var\(--folder-photo-width, 0px\) \+ 8px\);/,
    'registry details should follow the photo boundary in RTL');
  assert.match(localArchivePreviewCss, /\.profile-tab:not\(:last-child\):not\(\[aria-expanded="true"\]\) \.local-folder-technical \{[^}]*var\(--folder-overlap\)/,
    'registry details on closed folders should clear the overlapping edge');
  assert.match(localArchivePreviewCss, /\.local-folder-specification \{[^}]*top: 16px;[^}]*writing-mode: vertical-rl;[^}]*pointer-events: none;/,
    'technical microtype should be decorative and remain above the centered title');
  assert.match(localArchivePreviewCss, /\.profile-tab\[aria-expanded="true"\] \.local-folder-specification \{\s*display: none;/,
    'expanded folder titles should not be obscured by decorative type');
  assert.match(localArchivePreviewCss, /@media \(max-width: 760px\) \{[\s\S]*?\.local-folder-specification \{\s*display: none;/,
    'narrow mobile folders should remain uncluttered');
  assert.match(localArchivePreviewCss, /\.local-folder-detail \{[^}]*top: 16px;[^}]*writing-mode: vertical-rl;/,
    'the subtle extra catalogue mark should stay above the centered title');
  assert.match(localArchivePreviewCss, /\.local-folder-fiber \{[^}]*inset-inline-end: var\(--folder-photo-width\);[^}]*flecked-paper\.png\?v=20261222a[^}]*background-size: 256px 256px;[^}]*background-position: var\(--folder-texture-position, 0px 0px\);[^}]*mix-blend-mode: soft-light;[^}]*opacity: \.65;/,
    'the supplied flecked paper should tile at a smaller scale with a per-folder offset');
  assert.match(localArchivePreviewCss, /\.local-folder-fiber::after \{[^}]*repeating-linear-gradient\(13deg,[\s\S]*?repeating-linear-gradient\(97deg,[\s\S]*?feTurbulence[\s\S]*?opacity: \.22;/,
    'supplementary grain should remain subtle');
  assert.match(localArchivePreviewCss, /\.profile-tabs > \.profile-tab::before \{[^}]*inset-block-start: 30%;[^}]*linear-gradient\(90deg[^}]*mask-image: none;[^}]*pointer-events: none;/,
    'folder edges should receive subtle non-interactive inner shading without changing their shape');
  assert.match(localArchivePreviewCss, /html\[dir="rtl"\][^}]*\.profile-tab::before \{[^}]*linear-gradient\(270deg/,
    'folder edge shading should follow the page direction');
  assert.match(localArchivePreviewCss, /filter: drop-shadow\(5px 9px 7px rgba\(0, 0, 0, \.16\)\)/,
    'folder edges should cast a shaped drop shadow');
  assert.doesNotMatch(localArchivePreviewScript, /local-folder-subtitle|local-folder-secondary-title/,
    'the open folder should not add an English line above the barcode or duplicate the title');
  assert.doesNotMatch(localArchivePreviewCss, /\.profile-tab-label \{[^}]*writing-mode: horizontal-tb/,
    'all folder titles should remain vertical when opened');
  assert.match(localArchivePreviewHtml, /clipPathUnits="objectBoundingBox"[\s\S]*?archive-folder-shape-rtl/,
    'the folder silhouette should include rounded mirrored clip paths');
  assert.match(localArchivePreviewHtml, /V \.235 Q 1 \.25 \.98 \.26 L \.92 \.275 Q \.9 \.285 \.9 \.3 V \.98/,
    'the rounded side tab should protrude outward from the folder body');
  assert.match(localArchivePreviewCss, /clip-path: url\(#archive-folder-shape-ltr\);[\s\S]*?clip-path: url\(#archive-folder-shape-rtl\);/,
    'the shaped side should follow the page direction');
  assert.match(localArchivePreviewCss, /\.local-folder-art \{[\s\S]*?filter: sepia\(\.18\) saturate\(\.72\)/,
    'folder photos should have a consistent muted filter');
  assert.match(localArchivePreviewCss, /\.profile-tab \.profile-tab-index \{[^}]*display: block;/,
    'each folder should show its own sequence number');
  assert.match(localArchivePreviewCss, /\.local-folder-photo-overlay \{[\s\S]*?background: rgba\(0, 30, 22, \.08\);/,
    'photo shading should stay restrained and affect only the image panel');
  assert.match(localArchivePreviewCss, /\.local-folder-barcode \{[\s\S]*?repeating-linear-gradient\(90deg/,
    'the folder face should carry a printed barcode');
  assert.doesNotMatch(localArchivePreviewCss, /\.profile-tabs > \.profile-tab::after \{[^}]*\bborder\s*:/,
    'the colored cover should not be divided by an inset frame');
  assert.match(localArchivePreviewCss, /\.local-archive-preview-page \.profile-tab \.profile-tab-label \{[\s\S]*?writing-mode: vertical-rl;/,
    'folder headings should be printed vertically on the cover');
  assert.match(localArchivePreviewCss, /\.local-archive-preview-page \.profile-tab \.profile-tab-count \{\s*display: none;/,
    'folder content totals should not appear beside sequence numbers');
  assert.match(localArchivePreviewCss, /\.local-folder-art,\s*\.local-folder-tint,\s*\.local-folder-photo-overlay \{[\s\S]*?width: var\(--folder-photo-width, 30px\);[\s\S]*?height: 100%;/,
    'the photo and its tint should occupy only the designated strip of each folder');
  assert.match(localArchivePreviewCss, /\.profile-tabs > \.profile-tab\[aria-expanded="true"\] \{[\s\S]*?--folder-photo-width: calc\(100% - 80px\);/,
    'the expanded colored strip should fit the barcode');
  assert.match(localArchivePreviewCss, /\.local-folder-art \{[\s\S]*?object-fit: cover;/,
    'the photo strip should crop its local cover image cleanly');
  assert.match(localArchivePreviewCss, /\.local-folder-edge \{[\s\S]*?linear-gradient\(90deg/,
    'each cover should have a subtle physical edge highlight');
  assert.match(localArchivePreviewCss, /@media \(max-width: 760px\) \{[\s\S]*?--folder-height: clamp\(380px, 110vw, 560px\);/,
    'the horizontal folders should adapt to phone screens');
  assert.doesNotMatch(localArchivePreviewCss, /paper-grain-rough\.png/,
    'the preview should not reference the previously missing texture file');
  assert.doesNotMatch(localArchivePreviewCss, /\.archive-folder|\.preview-footer|\.ticket-photo/,
    'the restyled section should not reintroduce the rejected ticket or custom footer');
  assert.match(localArchivePreviewHtml, /footer-year\.js/,
    'the original footer year should remain current');
  assert.match(profileScript, /demoNoticeTitle: 'عرض تجريبي'/);
  assert.match(profileScript, /demoNoticeTitle: 'Demo profile'/);
  assert.match(profileScript, /function animateProfileStats\(\)/);
  assert.match(profileScript, /new IntersectionObserver\(/);
  assert.match(profileScript, /threshold: \[0, 0\.5\]/);
  assert.match(profileScript, /prefers-reduced-motion: reduce/);
  assert.match(profileScript, /requestAnimationFrame\(update\)/);
  assert.match(profileScript, /if \(visible \|\| entry\.intersectionRatio < 0\.5\) return;/);
  for (const countName of ['worksCount', 'achievementsCount', 'certificatesCount', 'interviewsCount', 'releasesCount', 'exhibitionsCount']) {
    assert.ok(profileScript.includes(`data-target-count="\${${countName}}"`), `${countName} should be available as an animated stat target`);
  }
  for (const html of [homeHtml, applyHtml, adminHtml, profileHtml, demoHtml]) {
    assert.match(html, /static-api\.js\?v=20261209cf/, 'every page should load the browser fallback version that refuses to simulate remote drafts');
  }
  const systemPages = [homeHtml, applyHtml, accessHtml, adminHtml, profileHtml, demoHtml];
  for (const html of systemPages) {
    assert.match(html, /theme-color" content="#022E24"/, 'all pages should use Deep Forest browser chrome');
    assert.match(html, /styles\.css\?v=20261209bm/, 'all pages should load the texture-free global styles');
    assert.match(html, /qr-platform\.svg\?v=20261209be/, 'all footers should use the recolored platform QR');
    assert.match(html, /qr-gallery\.svg\?v=20261209be/, 'all footers should use the recolored gallery QR');
  }
  assert.match(applyHtml, /apply\.css\?v=20261209ct/);
  assert.match(applyHtml, /apply\.js\?v=20261209cy/);
  assert.match(accessHtml, /access\.css\?v=20261209k/);
  assert.match(adminHtml, /admin\.css\?v=20261209as/, 'the admin page should load the refreshed responsive tab layout');
  assert.match(profileHtml, /data-validity-label[^>]*data-i18n="validityLabel">Ext\./);
  assert.match(profileHtml, /data-validity-date[^>]*dir="auto"/);
  assert.doesNotMatch(profileHtml, /data-cover-year/);
  assert.match(profileHtml, /sheets-config\.js\?v=20261209an/);
  assert.match(profileScript, /sheets-public\.js\?v=20261209bd/, 'the public profile must load the updated Sheets mapper');
  assert.doesNotMatch(profileScript, /demo-profile|loadDemoProfile|AM-AP-0001|AM-ARTIST-2026-0001/, 'the public profile must not contain or fall back to sample data');
  assert.match(profileScript, /artist-validity\.js\?v=20261209ak/, 'the profile should load the shared ISO expiry date formatter');
  assert.match(profileScript, /const requestedId = \(profileParams\.get\('id'\) \|\| ''\)\.trim\(\)/, 'the profile must not select a default sample artist');
  assert.match(profileScript, /if \(!requestedId\) \{\s*showError\(t\('notFound'\)\)/, 'a profile without a card ID should show the not-found state');
  assert.match(profileScript, /dateLabel\.textContent = formatArtistExpiry\(expiry\)/, 'expiry dates should use one fixed format in both languages');
  assert.match(profileScript, /dateLabel\.dir = 'ltr'/, 'the shared numeric expiry date should remain left-to-right in Arabic');
  assert.equal((profileScript.match(/validUntil: 'Ext\.'/g) || []).length, 2, 'the compact expiry label should be the same in both languages');
  assert.equal((profileScript.match(/validityLabel: 'Ext\.'/g) || []).length, 2, 'the compact expiry label should also remain when no date is set');
  assert.match(profileScript, /const siteBaseUrl = new URL\('\.\.\/', import\.meta\.url\);/, 'profile assets should resolve relative to the deployed site base');
  assert.match(profileScript, /artistPortraitFallbackUrl = new URL\('assets\/icons\/artist-at-work\.svg\?v=20261209bc', siteBaseUrl\)\.href/, 'profiles without a photo should show the artist icon');
  assert.match(profileScript, /const isAdMode = profileParams\.get\('mode'\) === 'ad'/, 'the artist profile should support an ad-only share link');
  assert.match(profileScript, /profileParams\.get\('id'\)/, 'the ad link should retain the requested artist profile');
  assert.doesNotMatch(profileScript, /basamat-mark\.png/, 'the brand mark should not replace a missing artist portrait');
  assert.match(profileScript, /new URL\(value\.slice\(1\), siteBaseUrl\)\.href/, 'root-relative profile assets should work on project Pages URLs');
  const pagesProjectBase = new URL('../', 'https://artmarksksa.github.io/pass/profile/profile.js');
  assert.equal(new URL('assets/icons/artist-at-work.svg?v=20261209bc', pagesProjectBase).href, 'https://artmarksksa.github.io/pass/assets/icons/artist-at-work.svg?v=20261209bc', 'the artist icon should stay inside the GitHub Pages project path');
  assert.ok(profileScript.includes("value.startsWith('/assets/icons/')"), 'the public profile should permit the bundled artist icon');
  assert.ok(adminScript.includes("url.startsWith('/assets/icons/')"), 'admin previews should permit the bundled artist icon');
  assert.doesNotMatch(adminScript, /DEMO_ARTIST_IDS|assets\/demo/);
  assert.match(applyHtml, /apply\.css\?v=20261209ct/);
  assert.match(applyHtml, /apply\.js\?v=20261209cy/);
  assert.match(applyHtml, /<h2 id="draft-tools-title" data-i18n="draftToolsTitle">تنبيه<\/h2>/);
  assert.match(applyScript, /draftToolsTitle: 'تنبيه'/);
  assert.match(applyScript, /draftToolsTitle: 'Notice'/);
  assert.doesNotMatch(applyHtml + applyScript, /viewSample|AM-AP-0001|profile\/\?id=/, 'the application page must not link to a sample profile');
  assert.match(applyScript, /interviewsTitle: 'الحضور الإعلامي'/);
  assert.match(profileScript, /interviewsTitle: 'الحضور الإعلامي'/);
  assert.doesNotMatch(applyScript + profileScript, /المقابلات الصحفية والتلفزيونية|Press and television interviews/);
  assert.match(applyHtml, /class="privacy-callout"/);
  assert.match(applyScript, /privacyStrong: 'الخصوصية واعتماد النشر\.'/);
  assert.match(applyScript, /privacyText: 'تراجع الإدارة المعلومات والملفات قبل نشرها/);
  assert.match(applyScript, /consent: 'أؤكد أن المعلومات والملفات تخصني أو أملك حق مشاركتها/);
  assert.match(profileStyles, /\.profile-thanks \{ display: flex; flex-direction: column; align-items: center; gap: 4px;/, 'the closing thank-you note should stack beneath its heading on wider screens');
  assert.match(profileStyles, /\.profile-thanks h2 \{ order: -1;/, 'the thank-you heading should precede its note');
  assert.match(profileStyles, /\.profile-thanks p \{[^}]*font-size: 15px;[^}]*letter-spacing: 0;/, 'the closing note should be comfortably readable beside the large thank-you heading');
  assert.match(profileStyles, /\.profile-thanks p \{ margin: 0; font-size: 14px; line-height: 1\.6; letter-spacing: 0; text-align: center; \}/, 'the closing note should remain readable on mobile');
  assert.match(profileStyles, /\.profile-interviews \.profile-section-heading \.section-kicker \{ font-size: 12px; \}/, 'the media section kicker should be slightly larger without changing other section labels');
  assert.match(profileStyles, /\.public-interview \.section-kicker \{ font-size: 10px; \}/, 'per-item media labels should also remain legible');
  assert.match(profileStyles, /\.profile-thanks \{ flex-direction: column; align-items: center; gap: 4px; text-align: center; \}/);
  assert.match(profileStyles, /\.artist-portrait-placeholder img\[src\*="artist-at-work\.svg"\] \{[^}]*width: 48%;[^}]*max-height: 62%;/, 'the fallback artist icon should be clearly visible');
  assert.match(profileStyles, /body\.profile-ad-mode \.profile-home-link/, 'the ad profile should hide its homepage button');
  assert.match(profileStyles, /body\.profile-ad-mode \.profile-footer \.footer-qr-group/, 'the ad profile should hide unrelated footer navigation');
  assert.match(profileStyles, /\.profile-thanks h2 \{ font-size: 15px; \}/);
  assert.match(applyScript, /sheets-submit\.js\?v=20261209ci/, 'the application must bypass stale cached submission code');
  assert.match(applyScript, /sheets-public\.js\?v=20261209ce/, 'the application must load the request-completion endpoint');
  assert.match(applyScript, /sheets-public\.js\?v=20261209ce/, 'the application must load current Sheets capabilities');
  assert.match(sheetsSubmit, /sheets-public\.js\?v=20261209ce/, 'submission code must use the current capability mapper');
  assert.match(applyHtml, /href="\.\.\/artist-access\/"/);
  assert.match(homeHtml, /class="button button-secondary" href="artist-access\/">تحديث ملفي الفني/,
    'the home page should clearly direct approved artists to secure access');
  assert.match(applyHtml, /class="artist-access-link" href="\.\.\/artist-access\/"/,
    'the application page should provide a prominent artist access action');
  assert.match(applyScript, /artistAccess: 'Approved artist\? Update my profile'/);
  assert.match(applyScript, /contactSection\.hidden = false;[\s\S]*?socialsField\.hidden = false;[\s\S]*?input\.readOnly = !canEditSocials/, 'social edits require explicit support and a safe snapshot');
  assert.match(adminScript, /new URL\('\.\.\/apply\/', window\.location\.href\)/, 'administrator links must open the original application form');
  assert.match(accessHtml, /name="email" type="email"/);
  assert.match(accessHtml, /name="referrer" content="no-referrer"/);
  assert.match(accessHtml, /name="robots" content="noindex, nofollow"/);
  assert.match(accessHtml, /sheets-config\.js\?v=20261209an/);
  assert.match(accessHtml, /access\.js\?v=20261209f/);
  assert.match(accessHtml, /access\.css\?v=20261209k/);
  assert.match(accessScript, /artist-login-request/);
  assert.match(accessScript, /artist-login-redeem/);
  assert.match(accessScript, /Number\(capabilities\.artistLogin\) !== 1/);
  assert.match(accessScript, /Number\(capabilities\.artistEditSessions\) !== 1/);
  assert.match(accessScript, /history\.replaceState/);
  assert.match(accessScript, /sessionStorage\.setItem\(sessionKey/);
  assert.match(accessStyles, /\.access-profile/);
  assert.match(accessStyles, /\.access-card \{[^}]*background-image: linear-gradient/, 'the artist access card should keep only its soft color highlight without texture');
  assert.match(applyHtml, /name="referrer" content="no-referrer"/);
  assert.match(applyHtml, /apply\.css\?v=20261209ct/);
  assert.match(applyHtml, /sheets-config\.js\?v=20261209an/);
  assert.match(adminHtml, /admin\.js\?v=20261209bi/);
  assert.match(adminHtml, /id="tab-drafts"[^>]*aria-controls="drafts-view"/,
    'draft recovery links should have their own admin tab');
  assert.match(adminHtml, /id="drafts-view"[^>]*role="tabpanel"/);
  assert.match(adminHtml, /كل رابط يمنح حامله وصولًا إلى مسودة الفنان ومرفقاتها/,
    'the recovery tab should warn admins that these links are private credentials');
  assert.match(adminStyles, /@media \(max-width: 560px\) \{[\s\S]*?\.dashboard-tabs \{ display: grid; grid-template-columns: minmax\(0, 1fr\); width: 100%;/,
    'the recovery tab should remain clearly visible as a full-width option on phones');
  assert.match(adminScript, /return Number\.isFinite\(expiry\) && expiry > now && Boolean\(safeDraftRecoveryUrl\(draft\)\)/,
    'the recovery tab should filter by a valid unexpired link, not by a presumed status label');
  assert.doesNotMatch(adminScript, /draft\.status === 'محفوظ'/,
    'draft status labels should remain data-driven instead of assuming a saved-state name');
  assert.match(adminScript, /readApplicationDrafts\(\{ key \}\)/);
  assert.match(adminScript, /url\.origin !== window\.location\.origin/,
    'admin recovery links should not render external URLs that could expose tokens');
  assert.match(sheetsAdminScript, /action: 'admin-drafts'/);
  assert.match(appsScript, /function listApplicationDraftsForAdmin_\(params\)/);
  assert.match(appsScript, /String\(params\.key \|\| ''\) !== expected/);
  assert.match(appsScript, /sheet_\(TABS\.drafts, HEADERS\.drafts\)/,
    'admin recovery links must come from the actual drafts sheet');
  assert.match(applyScript, /translateMissingDrafts/);
  assert.match(applyScript, /artistEditSession/);
  assert.match(applyScript, /form\.querySelector\('\.contact-section'\)\?\.setAttribute\('hidden', ''\)/, 'artist edit mode should not show irrelevant contact inputs');
  assert.match(applyScript, /searchParams\.delete\('token'\)/, 'the artist edit token should be removed from the address bar');
  assert.match(applyScript, /if \(invalidLink\) clearArtistEditSession\(\)/, 'invalid artist links should clear their stale session token');
  assert.match(applyScript, /بعد الموافقة ستظهر صفحة ملفك/);
  assert.match(applyHtml, /data-i18n="translationNotice"/);
  assert.match(applyStyles, /\.translation-disclosure/);
  assert.match(applyStyles, /\.artist-edit-banner,[\s\S]*?\.success-panel \{[\s\S]*?background-image: linear-gradient/, 'application sheets should keep their soft highlight without added texture');
  assert.match(profileScript, /translateProfileContent/);
  assert.match(adminHtml, /admin\.css\?v=20261209as/, 'the admin page should load the refreshed responsive tab layout');
  assert.match(adminStyles, /\.artist-card-actions \.button \{ min-height: 44px;/);
  assert.match(adminStyles, /\.gate-card,[\s\S]*?\.artist-card \{[\s\S]*?background-image: linear-gradient/, 'admin panels should keep their soft highlight without added texture');
  assert.match(adminStyles, /\.qr-code \{[^}]*background: transparent;/, 'admin QR containers should not add a white tile');
  assert.match(adminStyles, /\.qr-code svg > rect:first-child \{ display: none; \}/, 'the QR SVG background rectangle should be hidden');
  assert.match(adminScript, /setArtistAccountActive/);
  assert.match(adminScript, /data-toggle-artist=/);
  assert.match(adminScript, /تعطيل الحساب/);
  assert.match(sheetsAdminScript, /action: 'artist-account-status'/);
  assert.match(sheetsAdminScript, /typeof result\.active !== 'boolean'/);
  assert.match(adminScript, /translateAdminContent/);
  assert.match(adminScript, /استئناف اعتماد البطاقة/, 'an interrupted request approval should have an explicit resume action');
  assert.match(adminScript, /approval-progress/, 'the admin should display persisted request-approval progress');
  assert.match(sheetsAdminScript, /action: 'approval-start'/, 'the Sheets adapter should initiate progressive approvals');
  assert.match(sheetsAdminScript, /action: 'approval-step'/, 'the Sheets adapter should process approvals in bounded steps');
  const requestReviewHandler = adminScript.slice(adminScript.indexOf('async function reviewApplication'), adminScript.indexOf('async function saveReviewNote'));
  assert.match(requestReviewHandler, /data-completion-message/);
  assert.match(requestReviewHandler, /notificationSent/, 'the admin should report whether the artist-facing email was sent');
  assert.match(adminScript, /تفاصيل الاستكمال المرسلة للفنان/, 'the completion message must be distinct from internal admin notes');
  assert.match(sheetsAdminScript, /completionMessage: status === 'needs_info'/, 'the Sheets adapter should send only the artist-facing completion message for this action');
  assert.match(appsScript, /function sendApplicationCompletionEmail_\(/, 'Apps Script should send completion instructions through MailApp');
  assert.match(appsScript, /notificationAlreadySent/, 'successful completion email retries should be idempotent');
  assert.match(applyHtml, /id="request-completion-context"/);
  assert.match(applyHtml, /id="request-completion-message"/);
  assert.match(applyScript, /editParams\.has\('request'\)/, 'the artist page should enter request-completion mode from the email link');
  assert.match(applyScript, /async function initializeApplicationCompletion\(/);
  assert.match(applyScript, /loadApplicationCompletion\(completionRequestId, completionRequestToken\)/);
  assert.match(applyScript, /completion: isRequestCompletionMode \? \{ requestId, token: completionRequestToken \} : null/,
    'the artist update should be submitted to the same request with its private link token');
  assert.match(sheetsPublic, /action: 'application-completion'/);
  assert.match(appsScript, /function applicationCompletion_\(/);
  assert.match(appsScript, /REQUEST_COMPLETION_IN_PROGRESS_STATUS/);
  assert.match(appsScript, /validApplicationCompletionToken_\(/, 'request completion reads and writes should be scoped to the artist email token');
  assert.doesNotMatch(requestReviewHandler, /loadDashboard/, 'request review should update the current dashboard instead of reloading every sheet');
  assert.match(adminScript, /إعادة محاولة الاعتماد/, 'an interrupted approval should have an explicit retry action');
  assert.match(adminScript, /اعتماد غير مكتمل/, 'the admin UI should disclose an interrupted approval state');
  assert.match(adminScript, /تبقى المقابلات خاصة حتى الاعتماد/, 'artist edits should require explicit interview-publication choices');
  assert.match(adminScript, /ستظهر جميع الإصدارات الجديدة في الملف العام عند اعتماد التعديل/, 'all artist-edit releases should be described as public after approval');
  assert.match(adminScript, /إصدارات الفنان \(\$\{releaseItems\.length\}\)/, 'the admin should show submitted releases for review');
  assert.match(adminScript, /defaultPublic: app\.status !== 'approved'/, 'interviews should be selected for publication by default while a card is awaiting approval');
  assert.match(adminScript, /data-save-interviews/, 'approved interview publication choices should have a dedicated save action');
  assert.match(adminScript, /async function saveInterviewPublication\(\)/, 'the admin should persist interview-publication changes after approval');
  assert.match(adminScript, /data-publish-status/, 'the admin should show the saved or pending publication state for each interview');
  assert.match(sheetsAdminScript, /action: 'publish-interviews'/, 'the Sheets adapter should support post-approval interview publication updates');
  assert.match(appsScript, /function updateInterviewPublication_\(params\)/, 'Apps Script should authorize post-approval publication updates');
  assert.match(appsScript, /params\.action === 'publish-interviews'/, 'Apps Script should expose the publication-update action');
  assert.match(adminScript, /const pendingEditsForApp = state\.pendingEdits\.filter\(\(edit\) => edit\.requestId === app\.id\)/, 'an artist proposal must only render inside its own request details');
  assert.match(translationScript, /translateMissingBilingualFields/);
  assert.match(translationScript, /MAX_TRANSLATION_URL_LENGTH = 1800/);
  assert.match(sheetsConfig, /AKfycbyeCdIbFiFR8H4-KQA8H4_OMw_SXZAMJRK1QtL-Gg5Us1gD6v22Km_Nilre3xtr4ZA/);
  assert.match(sheetsConfig, /SHEETS_TRANSLATION_URL = liveSheetsUrl/);
  assert.match(applyScript, /clearTranslationCacheForText/);
  assert.match(applyHtml, /name="displayNameAr"[^>]*required/);
  assert.match(applyHtml, /name="displayNameEn"/);
  assert.match(applyScript, /displayName: \{\s*ar: form\.elements\.namedItem\('displayNameAr'\)/);
  assert.doesNotMatch(profileScript, /href=["']\/apply\//i, 'the rendered artist profile must not link to the application');
  assert.doesNotMatch(profileScript, /تقديم فنان|طلب انضمام فنان/, 'the scanned profile is focused on the artist');
  assert.doesNotMatch(profileScript, /اعتماد وخصوصية|هذا الملف والملفات الظاهرة فيه منشورة بعد مراجعة الإدارة/, 'the scanned profile must not show the application privacy note');
  assert.match(profileScript, /artist-portrait/, 'the scanned profile should open with the artist photo or logo');
  assert.match(profileScript, /const profileSections = \[[\s\S]*?\]\.filter\(\(section\) => section\.count > 0\)/, 'empty artist categories should not create tabs');
  assert.match(profileScript, /class="profile-archive-arrow" aria-hidden="true">→/, 'the directional arrow must be decorative');
  assert.match(profileScript, /profileSectionsIntro:/, 'the archive guide must have localized copy');
  assert.match(profileScript, /class="profile-tabs" role="group" aria-labelledby="profile-sections-heading"/, 'the vertically ordered artist folders should have an accessible group label');
  assert.doesNotMatch(profileScript, /role="tablist"|role="tabpanel"|profile-tab-content/, 'the archive should no longer use a detached horizontal tab panel');
  const profileFolderRenderer = profileScript.slice(profileScript.indexOf('const profileFolders ='), profileScript.indexOf('const profileArchive ='));
  assert.match(profileFolderRenderer, /return `<div class="profile-folder/, 'each nonempty section should render as its own folder row');
  const folderPanelIndex = profileFolderRenderer.indexOf('<div class="profile-tab-panel"');
  assert.ok(profileFolderRenderer.indexOf('<button class="profile-tab') < folderPanelIndex, 'each folder panel should follow its own button before the next folder is rendered');
  assert.ok(profileFolderRenderer.indexOf('</div>`') > folderPanelIndex, 'each panel should close inside its own folder wrapper');
  assert.match(profileFolderRenderer, /aria-expanded="\$\{selected\}" aria-controls="\$\{panelId\}"/, 'each folder button should expose and control its open state');
  assert.match(profileFolderRenderer, /id="\$\{panelId\}" role="region" aria-labelledby="profile-tab-\$\{section\.kind\}"/, 'each in-place content panel should be labelled by its folder button');
  assert.match(profileFolderRenderer, /\$\{selected \? `\$\{section\.content\}\$\{renderArchiveNavigation\(artist, section\.kind\)\}` : ''\}/, 'only the open folder should render its content');
  assert.match(profileScript, /data-profile-tab="\$\{section\.kind\}"/, 'tab activation should be bound to the selected collection');
  assert.match(profileScript, /event\.key === 'ArrowDown'[\s\S]*?event\.key === 'ArrowUp'/, 'the vertical folders should use up and down arrow navigation');
  assert.match(profileScript, /activeSection = tabs\[nextIndex\]\.dataset\.profileTab/, 'the folders should support arrow and Home/End keyboard navigation');
  for (const color of ['#022E24', '#1F4D3A', '#4F8F75', '#9FC3B2', '#E7F1EC']) {
    assert.ok(profileStyles.includes(color), `the artist profile should use the adopted forest palette color ${color}`);
    assert.ok(baseStyles.includes(color), `the whole site should use the adopted forest palette color ${color}`);
  }
  assert.match(baseStyles, /--paper: #E7F1EC;[\s\S]*--paper-deep: #9FC3B2;[\s\S]*--surface: #F9FCFA;[\s\S]*--surface-soft: #DCEAE3;[\s\S]*--ink: #022E24;[\s\S]*--ink-soft: #1F4D3A;[\s\S]*--petrol: #1F4D3A;[\s\S]*--petrol-deep: #022E24;/, 'global interface tokens should map the entire site to the supplied forest palette');
  assert.doesNotMatch(baseStyles, /#(?:F2EDE2|E6DECC|FAF6ED|EFE8D8|14140F|3C3A32|6C6759|D6CBB6|0E4A45|08302C|B99458|2C6248)/i, 'the global site should no longer use the previous warm-paper and petrol theme');
  assert.match(adminStyles, /\.status-pill\.in_review \{ color: #022E24; background: #9FC3B2; \}/, 'admin review states should use Sage Mist and Deep Forest');
  assert.match(adminStyles, /\.status-pill\.approved \{ color: #E7F1EC; background: #1F4D3A; \}/, 'approved admin statuses should use the Moss Shadow and Pale Lichen pairing');
  assert.doesNotMatch(applyStyles, /#(?:95897A|C2B49C|B9AA92|EDE4D3)/i, 'application inputs should not retain the previous beige accents');
  assert.doesNotMatch(profileStyles, /#(?:202820|3E4C35|6D7965|B7BCA5|D0D5BE|F3EBD8)/i, 'the artist profile should no longer use the previous olive palette');
  assert.match(profileStyles, /\.profile-tab\[aria-expanded="true"\]/, 'the active folder should be visually distinct');
  assert.match(profileStyles, /\.profile-archive \{ width: 100vw;[\s\S]*margin-inline: calc\(50% - 50vw\);/, 'the archive ribbons should run edge-to-edge like the reference');
  assert.match(profileStyles, /\.profile-archive-heading \{[^}]*margin: 0 auto 18px;/, 'the archive heading should leave breathing room before the folder rows');
  assert.match(profileStyles, /\.profile-tabs \{[\s\S]*--tab-lip-height: 48px;/, 'the archive should preserve a clear raised folder lip');
  assert.match(profileStyles, /\.profile-folder:first-child \{[^}]*padding-block-start: var\(--tab-lip-height\);/, 'only the first folder should reserve space above the archive');
  assert.doesNotMatch(profileStyles, /\.profile-folder \{[^}]*padding-block-start:/, 'later folder tabs should tuck against the preceding section instead of adding a gap');
  assert.match(profileStyles, /\.profile-tab-panel \{[\s\S]*padding-block-end: max\(var\(--tab-lip-height\), clamp\(20px, 3\.8vw, 44px\)\);/, 'the next folder lip should overlap only the panel padding, not its content');
  assert.match(profileStyles, /\.profile-tabs \{[\s\S]*--tab-width: min\(18\.75%, 240px\);/, 'desktop folder lips should fit five side-by-side positions without overflowing the archive');
  assert.match(profileStyles, /\.profile-tab \{[\s\S]*width: 100%;[\s\S]*min-height: 98px;/, 'each archive folder should keep balanced vertical spacing while the tabs stagger horizontally');
  assert.match(profileStyles, /--tab-fill: linear-gradient\(108deg, var\(--tab-start\), var\(--tab-end\)\);/, 'archive tabs should retain their original color gradients without texture');
  assert.match(profileStyles, /\.artist-hero \{[\s\S]*background-image: linear-gradient\(112deg/, 'the artist portrait cover should use a plain color wash');
  assert.match(profileStyles, /\.artist-profile-page \{[\s\S]*?background-image: radial-gradient/, 'artist profile pages should use a clean gradient ground without texture');
  assert.match(profileStyles, /\.profile-tab-panel \{[\s\S]*?background-image: linear-gradient\(116deg,[\s\S]*?box-shadow:[^}]*inset 0 1px/, 'the archive sheet should retain its soft highlight and shallow edge without texture');
  assert.match(profileStyles, /\.artist-hero \{[\s\S]*?box-shadow:[^}]*inset 0 1px[^}]*inset 0 0 0 1px/, 'the artist cover should use a pressed-paper highlight rather than torn layers');
  assert.doesNotMatch(profileStyles, /\.artist-hero::before/, 'the artist cover should not overlay any torn or segmented paper');
  assert.doesNotMatch(profileStyles, /\.artist-hero::before\s*\{[\s\S]*repeating-linear-gradient/, 'the artist cover should no longer show the rejected diagonal-line texture');
  assert.doesNotMatch(profileStyles, /--tab-fill: repeating-linear-gradient/, 'the folder ribbons should not use the rejected diagonal-line texture');
  assert.match(profileStyles, /\.profile-tab::before,[\s\S]*\.profile-tab \.profile-tab-label \{ inset-inline-start: calc\(var\(--tab-inline-start\) \+ var\(--tab-offset, 0px\)\); \}/, 'folder lips and labels should offset from their language-aware starting edge');
  assert.match(profileStyles, /\.profile-tab::before \{[\s\S]*height: calc\(var\(--tab-lip-height\) \+ 1px\);[\s\S]*-webkit-mask-image: url\("\.\.\/assets\/archive-folder-tab-mask\.svg"\);[\s\S]*mask-image: url\("\.\.\/assets\/archive-folder-tab-mask\.svg"\);[\s\S]*mask-size: 100% 100%;/, 'folder tab lips should use the rounded SVG contour and overlap the body without a seam');
  assert.doesNotMatch(profileStyles, /clip-path: polygon|\.profile-tab::before \{[^}]*border-radius/, 'raised folder lips should use the smooth contour rather than sharp or pill-shaped corners');
  assert.match(profileStyles, /\.profile-tab-label \{[^}]*inset-block-start: calc\(0px - var\(--tab-lip-height\) \+ 2px\);[^}]*align-items: center;[^}]*justify-content: center;[^}]*width: var\(--tab-width\);[^}]*min-height: calc\(var\(--tab-lip-height\) - 4px\);[^}]*padding-inline: 8px;[^}]*box-sizing: border-box;[^}]*font-family: var\(--font-display\);[^}]*font-size: clamp\(19px, 1\.6vw, 23px\);[^}]*text-align: center;[^}]*text-wrap: balance;[^}]*transform: translateY\(2px\);/, 'folder titles should stay centered, readable, and grow slightly with their tabs');
  assert.match(profileStyles, /\.profile-archive-heading \.section-kicker \{[^}]*font-size: 19px;[^}]*letter-spacing: 0;/, 'the archive heading kicker should be prominent and readable');
  assert.match(profileStyles, /\.profile-tab-count \{[^}]*color: currentColor;[^}]*font-size: 25px;[^}]*font-variant-numeric: tabular-nums;/, 'the item counts should be larger and keep the folder text color');
  assert.match(profileStyles, /\.profile-tab-index \{[^}]*font-size: 23px;[^}]*font-variant-numeric: tabular-nums;/, 'the folder sequence numbers should also be easier to read');
  assert.match(profileStyles, /\.profile-tab \{[\s\S]*border-block-end: 1px solid rgba\(2, 46, 36, \.17\);/, 'folder rows should retain a light separating rule in the deep-forest palette');
  const desktopTabOffsets = [
    [1, '0px'],
    [2, 'var(--tab-width)'],
    [3, 'calc(var(--tab-width) + var(--tab-width))'],
    [4, 'calc(var(--tab-width) + var(--tab-width) + var(--tab-width))']
  ];
  for (const [index, offset] of desktopTabOffsets) {
    const rule = profileStyles.match(new RegExp(`\\.profile-folder:nth-child\\(${index}\\) \\{([^}]*)\\}`))?.[1] || '';
    assert.ok(rule.includes(`--tab-offset: ${offset};`), `desktop tab ${index} should advance by one folder-lip width`);
  }
  assert.match(profileStyles, /\.profile-tabs \{[\s\S]*--tab-width: min\(18\.75%, 240px\);[\s\S]*--tab-inline-start: max\(32px, calc\(\(100% - 1200px\) \/ 2\)\);/, 'desktop folder tabs should align to the heading and fill its width in right-to-left order');
  assert.match(profileStyles, /@media \(max-width: 760px\) \{[\s\S]*--tab-width: min\(34%, 210px\); --tab-inline-start: 18px;[\s\S]*nth-child\(2\) \{ --tab-offset: 15\.5%; \}[\s\S]*nth-child\(3\) \{ --tab-offset: 31%; \}[\s\S]*nth-child\(4\) \{ --tab-offset: 46\.5%; \}/, 'tablet folder tabs should stagger progressively from inline-start toward inline-end');
  assert.match(profileStyles, /@media \(max-width: 560px\) \{[\s\S]*--tab-width: min\(48%, 180px\);[\s\S]*nth-child\(2\) \{ --tab-offset: 11\.25%; \}[\s\S]*nth-child\(3\) \{ --tab-offset: 22\.5%; \}[\s\S]*nth-child\(4\) \{ --tab-offset: 33\.75%; \}/, 'phone folder tabs should progress in a clear right-to-left order without leaving the screen');
  assert.match(profileStyles, /\.profile-archive-layout \{[\s\S]*grid-template-columns: minmax\(0, 1fr\);/, 'the selected archive content should follow the full-width folder bands');
  assert.match(profileStyles, /@media \(max-width: 760px\) \{[\s\S]*--tab-lip-height: 46px;[\s\S]*--tab-width: min\(34%, 210px\);[\s\S]*\.profile-tab \{ min-height: 92px; padding-inline: 24px; \}[\s\S]*\.profile-tab-label \{ font-size: clamp\(19px, 2\.4vw, 21px\); \}/, 'tablet folder rows should preserve a balanced rhythm around their right-aligned tabs');
  assert.match(profileStyles, /@media \(max-width: 560px\) \{[\s\S]*--tab-lip-height: 40px;[\s\S]*--tab-width: min\(48%, 180px\);[\s\S]*min-height: 78px;/, 'mobile folder lips should keep a balanced rhythm while aligned to the right');
  assert.match(profileStyles, /@media \(max-width: 560px\) \{[\s\S]*\.profile-archive-heading \.section-kicker \{ font-size: 16px; \}[\s\S]*\.profile-tab-label \{ font-size: clamp\(19px, 4\.1vw, 20px\); \}[\s\S]*\.profile-tab-index \{[^}]*font-size: 19px; \}[\s\S]*\.profile-tab-count \{[^}]*font-size: 20px; \}/, 'archive headings and folder numbers should stay prominent on narrow screens');
  assert.match(profileScript, /data-work-preview/, 'artwork images should open a full-size preview');
  assert.match(profileScript, /dialog\.showModal\(\)/, 'the artwork preview should open as an accessible modal');
  assert.match(profileScript, /href="\$\{escapeHtml\(imageUrl\)\}" target="_blank"/, 'each image should keep a full-size link as a fallback');
  assert.match(profileScript, /WORKS_PER_PAGE = 5/);
  assert.match(profileScript, /CERTIFICATES_PER_PAGE = 5/);
  assert.match(profileScript, /INTERVIEWS_PER_PAGE = 5/);
  assert.match(profileScript, /RELEASES_PER_PAGE = 5/);
  assert.match(profileScript, /const number = String\(index \+ 1\)\.padStart\(2, '0'\);/, 'artwork numbers should be padded and shown without a trailing period');
  assert.match(applyStyles, /\.step-list li span \{[^}]*font-size: 15px;/, 'the application steps should use readable numbered badges');
  assert.match(applyStyles, /\.section-index \{[^}]*font-size: 18px;/, 'application section numbers should be prominent');
  assert.match(applyStyles, /\.section-index \{[^}]*background: transparent;[^}]*box-shadow: none;/, 'application section numbers should not sit in filled green boxes');
  assert.match(applyStyles, /\.section-heading \{[^}]*border-bottom: 1px solid var\(--line\);/, 'application section headings should keep their original divider line');
  assert.match(applyStyles, /\.repeat-card-heading strong \{[^}]*font-size: 17px;/, 'repeated item numbers should be easy to scan');
  assert.match(applyStyles, /\.repeat-card-heading strong \{[^}]*border-inline-start: 0;/, 'all repeated-card headings should omit the colored side accent');
  assert.doesNotMatch(applyStyles, /\.work-card-form \.repeat-card-heading strong, \.certificate-card-form \.repeat-card-heading strong \{/, 'work and certificate headings should inherit the accent-free style');
  assert.match(applyStyles, /\.field input, \.field select, \.field textarea \{[^}]*border: 1px solid var\(--line\);/, 'application input borders should remain in place');
  assert.match(applyScript, /function formatItemNumber\(number\)/, 'form item numbers should be localized and consistently padded');
  assert.match(applyScript, /new Intl\.NumberFormat\('ar-SA', \{ minimumIntegerDigits: 2, useGrouping: false \}\)/, 'Arabic form numbers should use two-digit Arabic numerals');
  assert.match(applyScript, /t\('workNumber', formatItemNumber\(index \+ 1\)\)/, 'artwork numbers in the form should use the formatted sequence');
  for (const kind of ['works', 'certificates', 'interviews', 'releases']) {
    assert.match(profileScript, new RegExp(`const ${kind}Shown = ${kind}\\.slice\\(0, ${kind.toUpperCase()}_PER_PAGE\\);`), `${kind} should show five items on the main profile`);
    assert.match(profileScript, new RegExp(`renderMoreButton\\('${kind}',`), `${kind} should have a dedicated more view`);
  }
  assert.match(profileScript, /function renderMoreButton\(kind, count, pageSize\) \{\s*if \(count <= pageSize\) return '';/, 'the more button should only appear when additional items exist');
  assert.match(profileScript, /function renderCollection\(artist, kind\)/, 'the selected collection should have its own renderer');
  assert.match(profileScript, /const shown = items\.slice\(start, start \+ pageSize\);/, 'the dedicated collection should page its selected items');
  assert.match(profileScript, /renderPagination\(kind, items\.length, pageSize\)/, 'the dedicated collection should provide previous and next controls');
  assert.match(profileScript, /data-profile-home/, 'the dedicated collection should offer a return-to-profile button');
  assert.match(profileScript, /activeCollection = kind;\s*profilePageIndex\[kind\] = 0;/, 'opening a collection should start from its first page');
  assert.match(profileScript, /activeCollection = '';\s*renderProfile\(artistCache\);/, 'the return button should restore the main profile');
  const collectionRenderer = profileScript.slice(profileScript.indexOf('function renderCollection('), profileScript.indexOf('function renderProfile('));
  assert.ok(collectionRenderer.length > 0, 'the dedicated collection renderer should be present');
  assert.match(collectionRenderer, /updateCoverValidity\(artist\)/, 'the shared profile header should keep its validity date when the language changes in collection view');
  assert.doesNotMatch(collectionRenderer, /artist-portrait|profile-stats|profile-socials|profile-thanks|profile-source-note/, 'the dedicated collection view should omit the portrait and unrelated profile sections');
  assert.match(profileScript, /id="artist-name" tabindex="-1"/, 'returning to the profile should restore keyboard focus to its heading');
  assert.match(profileHtml, /profile-home-link[^>]*href="\.\.\/"/, 'the profile should offer a home link');
  assert.ok(profileHtml.indexOf('class="profile-home-link"') < profileHtml.indexOf('class="profile-masthead"'), 'the RTL profile header should place the home link before the left-side masthead');
  assert.match(profileStyles, /\.profile-validity \{[^}]*border-bottom: 1px solid var\(--ink-soft\)/, 'the date underline should be darker than the general divider color');
  assert.match(profileStyles, /\.profile-validity \{[^}]*flex-direction: row;[^}]*align-items: baseline;/, 'the Ext. label should share a line with the expiry date');
  assert.match(profileStyles, /\.profile-validity \{[^}]*direction: ltr;/, 'Ext. should stay on the left of the date in both Arabic and English');
  assert.match(profileStyles, /\.profile-validity-label \{[^}]*font-size: var\(--profile-validity-font-size\);/);
  assert.match(profileStyles, /\.profile-validity-date \{[^}]*font-size: var\(--profile-validity-font-size\);/, 'Ext. and the expiry date should use the same font size');
  assert.doesNotMatch(profileStyles, /\.profile-topbar \{[^}]*border-bottom/, 'the header must not have a full-width divider');
  assert.match(profileStyles, /\.public-work img \{[^}]*object-fit: contain;[^}]*background: transparent;/, 'artwork thumbnails should remain uncropped and free of a background box');
  assert.match(profileStyles, /@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\)/, 'artwork hover motion should respect reduced-motion preferences');
  assert.match(profileScript, /data-preview-caption="\$\{escapeHtml\(previewCaption\)\}"/, 'the artwork preview should include its details');
  assert.match(profileStyles, /\.artwork-preview-image \{[^}]*object-fit: contain;/, 'the preview should show the entire artwork without cropping');
  assert.match(profileStyles, /\.work-preview-trigger/, 'artwork previews should be reachable using a keyboard');
  assert.doesNotMatch(profileScript, /aboutKicker|عن الفنان|About the artist/, 'the scanned profile should begin with the artist name, not an about label');
  assert.match(profileStyles, /\.profile-thanks h2 \{ order: -1; width: 100%; font-size: 16px; line-height: 1\.4; text-align: center; \}/, 'on mobile, the closing thanks should be small and centered');
  assert.match(profileStyles, /grid-template-areas: "socials socials socials" "platform brand gallery" "mark mark mark" "legal legal legal"/, 'the mobile footer should keep the social links above the QR codes and center the brand between them');
  assert.ok(profileScript.indexOf('profile-bio') < profileScript.indexOf('profile-specialty'), 'the bio should come before the specialty on the scanned page');
  assert.match(applyScript, /artist: '<img class="upload-artist-icon" src="\.\.\/assets\/icons\/artist-at-work\.svg\?v=20261209bc"/, 'the application form should load the downloaded artist icon in its photo upload control');
  assert.match(applyScript, /const isAdMode = editParams\.get\('mode'\) === 'ad'/, 'the dedicated share link should activate ad-only mode');
  assert.match(applyScript, /document\.body\.classList\.add\('ad-mode'\)/, 'ad-only mode should use its own page styling');
  assert.match(applyScript, /brand\.removeAttribute\('href'\)/, 'the logo should not navigate home from the ad link');
  assert.match(applyStyles, /body\.ad-mode \.apply-header \.header-link/);
  assert.match(applyStyles, /body\.ad-mode \.artist-access-link/);
  assert.match(applyScript, /const iconKey = kind === 'certificate' \? 'file' : kind === 'profile' \? 'artist' : 'image';/, 'the artist icon should be used for profile photos while work uploads keep the image icon');
  assert.match(applyStyles, /\.upload-artist-icon \{[^}]*object-fit: contain;/, 'the artist icon should keep its proportions in the application form');
  assert.match(baseStyles, /\.brand img \{ width: 60px; height: 74px; object-fit: contain; \}/, 'all site headers should show the larger brand mark');
  assert.match(profileStyles, /\.artist-portrait > img\[src\*="artist-at-work\.svg"\] \{[^}]*object-fit: contain;/, 'the square artist icon should not be cropped on profiles');
  assert.match(applyScript, /profile-image/, 'the application form should upload an artist photo or logo');
  assert.match(applyHtml, /name="social-store"[^>]*type="url"/, 'the artist contact form should collect an online-store URL');
  assert.match(applyHtml, /name="publicWhatsapp"[^>]*type="url"/, 'the artist application should have a separate public WhatsApp link');
  assert.match(applyHtml, /name="publicEmail"[^>]*type="email"/, 'the artist application should have a separate public email field');
  assert.match(applyHtml, /name="email" type="email"[^>]*required/, 'the private application email should remain a distinct required field');
  assert.match(applyHtml, /name="phone" type="tel"[^>]*required/, 'the private admin mobile should remain a distinct required field');
  assert.match(applyScript, /socialPlatforms = \['instagram'.*'website', 'store'\]/, 'the online-store URL should be submitted with the artist contact links');
  assert.match(applyScript, /\{ platform: 'whatsapp', url: form\.elements\.namedItem\('publicWhatsapp'\)\.value\.trim\(\) \}/);
  assert.match(applyScript, /\{ platform: 'email', url: publicEmail \? `mailto:\$\{publicEmail\}` : '' \}/);
  assert.match(profileScript, /socialStore: 'المتجر الإلكتروني'/, 'public profiles should label online-store links');
  assert.match(profileScript, /socialWhatsapp: 'واتساب'/, 'public profiles should label WhatsApp links');
  assert.match(profileScript, /socialEmail: 'البريد الإلكتروني العام'/, 'public profiles should label public email links');
  assert.match(profileScript, /platform === 'email'/, 'public email links should be validated and rendered as mailto links');
  assert.ok(profileScript.includes("String(item.platform || '').trim().toLowerCase() === 'email'\n        ? /^mailto:/i.test(item.url)"),
    'mailto links must survive profile filtering so the public email icon can render');
  assert.match(profileScript, /platform === 'whatsapp'/, 'the public profile should validate WhatsApp URLs before rendering them');
  assert.match(adminScript, /store: 'المتجر الإلكتروني'.*whatsapp: 'واتساب العام'.*email: 'البريد العام'/, 'admin review should identify the added public contact links');
  assert.doesNotMatch(applyScript, /const maxWorks =|const maxCertificates =|maxNewWorks|maxNewCertificates/);
  assert.doesNotMatch(applyHtml, /حتى 500 عمل|الحد الأقصى 500 شهادة/);
  assert.doesNotMatch(applyScript, /artistEditCapacity:|لا يوجد حد عددي ثابت للأعمال والشهادات|Artworks and certificates have no fixed item-count cap/);
  assert.match(applyScript, /uploadTooLarge: 'حجم الملف أكبر من 5 MB/);
  assert.match(applyHtml, /id="interview-limit-message"[^>]*hidden/);
  assert.match(applyHtml, /id="release-limit-message"[^>]*hidden/);
  assert.match(applyHtml, /name="exhibitionCount" type="number" min="0"/, 'the application form should collect an independent exhibition count');
  assert.match(applyHtml, /id="application-draft-tools"/, 'the application form should expose draft actions');
  assert.match(applyHtml, /id="save-draft-button"/);
  assert.match(applyHtml, /id="draft-save-progress"[^>]*role="progressbar"[^>]*hidden/,
    'the draft action should have a hidden, accessible progress bar under its save button');
  assert.match(applyHtml, /id="draft-save-progress-percent"/,
    'the upload progress should include a visible numeric percentage');
  assert.match(applyHtml, /id="draft-save-progress-status"[^>]*role="status"[^>]*aria-live="polite"/,
    'a prominent live status should explain how many attachments have uploaded');
  assert.match(applyScript, /draftSaveProgressPercent\.textContent = `\$\{percentage\}%`/);
  assert.match(applyScript, /draftSaveProgressStatus\.textContent = statusText/);
  assert.match(applyScript, /t\('draftProgressStatus', completed, total, percentage\)/);
  assert.match(applyScript, /t\('draftProgressFinalizing', total\)/,
    'the progress label should explain that the save is finishing after uploads reach 100 percent');
  assert.match(applyScript, /setDraftProgress\(true, \{ completed: 0, total: totalFiles \}\)/,
    'the progress bar should start at zero and then advance as upload batches finish');
  assert.match(applyScript, /function setDraftProgress\(active, progress = null\)/);
  const draftProgressFunctionSource = applyScript.slice(
    applyScript.indexOf('function setDraftProgress('),
    applyScript.indexOf('function updateDraftControls()')
  );
  const progressStyleValues = new Map();
  const progressAttributes = new Map();
  const progressRow = { hidden: true };
  const progressStatus = { textContent: '' };
  const progressBar = {
    hidden: true,
    dataset: {},
    style: { setProperty: (key, value) => progressStyleValues.set(key, value) },
    setAttribute: (key, value) => progressAttributes.set(key, String(value)),
    removeAttribute: (key) => progressAttributes.delete(key)
  };
  const progressPercent = { hidden: true, textContent: '' };
  const progressText = (key, ...args) => {
    const progressStrings = {
      draftProgressLabel: 'Progress',
      draftProgressWorking: 'Saving draft details…',
      draftProgressStatus: (completed, total, percentage) => `Uploaded ${completed} of ${total} (${percentage}%)`,
      draftProgressFinalizing: (total) => `All ${total} uploaded — finishing save…`
    };
    const value = progressStrings[key];
    return typeof value === 'function' ? value(...args) : value;
  };
  const setDraftProgressForTest = new Function(
    'draftProgressRow', 'draftSaveProgressStatus', 'draftSaveProgress', 'draftSaveProgressPercent', 't',
    `${draftProgressFunctionSource}; return setDraftProgress;`
  )(progressRow, progressStatus, progressBar, progressPercent, progressText);
  setDraftProgressForTest(true, { completed: 2, total: 5 });
  assert.equal(progressRow.hidden, false, 'the mobile progress panel should appear as soon as saving starts');
  assert.equal(progressBar.hidden, false);
  assert.equal(progressStyleValues.get('--draft-progress-value'), '40%');
  assert.equal(progressPercent.textContent, '40%');
  assert.equal(progressStatus.textContent, 'Uploaded 2 of 5 (40%)',
    'the prominent progress label should count completed files, not merely say that saving is underway');
  setDraftProgressForTest(true, { completed: 5, total: 5 });
  assert.equal(progressStatus.textContent, 'All 5 uploaded — finishing save…');
  setDraftProgressForTest(false);
  assert.equal(progressRow.hidden, true);
  assert.equal(progressStatus.textContent, '');
  assert.match(applyScript, /function normalizeApplicationDraftEmail\(value\)/);
  assert.match(applyScript, /function isValidApplicationDraftEmail\(value\)/);
  assert.match(applyScript, /emailInput\.value = normalizeApplicationDraftEmail\(emailInput\.value\)/,
    'draft saving should normalize the email before applying server-compatible validation instead of browser-specific validity checks');
  assert.match(applyScript, /privateEmailInput\.value = normalizeApplicationDraftEmail\(privateEmailInput\.value\)/,
    'initial and continuation submissions should also remove invisible mobile direction marks before native validation');
  assert.ok(applyScript.includes('\\u061C') && appsScript.includes('\\u061C'),
    'the client and Apps Script should remove Arabic direction marks that mobile keyboards can include in pasted email');
  const draftEmailHelpersSource = applyScript.slice(
    applyScript.indexOf('function normalizeApplicationDraftEmail(value)'),
    applyScript.indexOf('async function initializeApplicationDraft()')
  );
  const draftEmailHelpers = new Function(`${draftEmailHelpersSource}; return { normalizeApplicationDraftEmail, isValidApplicationDraftEmail };`)();
  const mobileEmail = `${String.fromCharCode(0x061c, 0x200f)}O'Connor+studio@example.com${String.fromCharCode(0x200f, 0x061c)}`;
  assert.equal(draftEmailHelpers.normalizeApplicationDraftEmail(mobileEmail), "o'connor+studio@example.com");
  assert.equal(draftEmailHelpers.isValidApplicationDraftEmail(mobileEmail), true,
    'a valid email with mobile direction marks and supported plus/apostrophe characters should pass client validation');
  assert.equal(draftEmailHelpers.isValidApplicationDraftEmail('not-an-email'), false,
    'the client validator should still reject malformed addresses');
  assert.match(applyScript, /onProgress: \(\{ completed, total \}\) => \{\s+setDraftProgress\(true, \{ completed, total \}\)/,
    'attachment upload progress should update the visible progress bar');
  assert.match(applyStyles, /\.draft-upload-progress\[data-indeterminate="true"\] > span/);
  assert.match(applyStyles, /\.draft-progress-row \{[^}]*border: 1px solid var\(--petrol\)/,
    'the progress should appear in a contrasting panel instead of a faint hairline');
  assert.match(applyStyles, /\.draft-upload-progress::after[^}]*animation: draft-progress-runner/,
    'a separate moving highlight should remain visible even when determinate progress is only a small fraction');
  assert.match(applyStyles, /@keyframes draft-progress-indeterminate/);
  assert.match(applyStyles, /@keyframes draft-progress-runner/);
  assert.match(applyStyles, /@media \(max-width: 560px\) \{[\s\S]*?\.draft-save-control \{ display: grid; grid-template-columns: minmax\(0, 1fr\); width: 100%; min-width: 0; \}[\s\S]*?\.draft-progress-row \{ gap: 10px; padding: 11px; \}[\s\S]*?\.draft-upload-progress \{ height: 16px; \}/,
    'the draft progress panel and track should be full-width and finger-visible on mobile');
  assert.match(applyStyles, /prefers-reduced-motion: reduce/);
  assert.match(applyHtml, /id="copy-draft-link-button"/);
  assert.match(applyHtml, /id="delete-draft-button"/);
  assert.match(applyScript, /saveDraftButton\.addEventListener/);
  assert.match(applyScript, /copyDraftLinkButton\.addEventListener/);
  assert.match(applyScript, /deleteDraftButton\.addEventListener/);
  assert.match(applyScript, /else \{\s+void initializeApplicationDraftService\(\);\s+void initializeApplicationDraft\(\);/, 'new application forms should check the draft service and restore a draft from a recovery link');
  assert.match(applyScript, /url\.hash = new URLSearchParams\(\{ draftId: applicationDraftId, token: applicationDraftToken \}\)\.toString\(\)/, 'the existing recovery-link format should remain unchanged');
  const draftLinkReader = applyScript.slice(applyScript.indexOf('function readApplicationDraftLink('), applyScript.indexOf('function draftInputForFile('));
  const validDraftLinkBranch = draftLinkReader.slice(draftLinkReader.indexOf('applicationDraftId = draftId'));
  assert.doesNotMatch(validDraftLinkBranch, /clearApplicationDraftLinkFromAddress/, 'keep the original recovery token in the URL until the data is restored');
  assert.match(applyScript, /if \(!filesResult\.failed\) clearApplicationDraftLinkFromAddress\(\)/, 'remove the recovery token only after all draft files are restored');
  const draftRestoreHandler = applyScript.slice(applyScript.indexOf('async function initializeApplicationDraft()'), applyScript.indexOf('async function saveApplicationDraft()'));
  const failedDraftRestore = draftRestoreHandler.slice(draftRestoreHandler.indexOf('} catch (error) {'), draftRestoreHandler.indexOf('} finally {'));
  assert.doesNotMatch(failedDraftRestore, /applicationDraftId\s*=\s*''|applicationDraftToken\s*=\s*''/, 'a temporary restore failure must retain the emailed recovery credentials');
  assert.match(failedDraftRestore, /applicationDraftRestoreFailed = true/);
  assert.match(failedDraftRestore, /applicationDraftResumeUrl = buildApplicationDraftResumeUrl\(\)/);
  assert.match(applyScript, /applicationDraftRestoreFailed = filesResult\.failed > 0/,
    'a partial attachment restore must remain blocked instead of being treated as a complete recovery');
  assert.match(applyScript, /applicationDraftMissingInputs/);
  assert.match(applyScript, /applicationDraftMissingInputs\.delete\(input\)/,
    'artists may manually restore a missing file without losing the stored draft');
  assert.match(applyScript, /Saving or submitting stays disabled/);
  assert.match(applyScript, /if \(applicationDraftRestoreFailed\) \{\s+await initializeApplicationDraft\(\);/, 'the draft action should retry recovery instead of overwriting a blank draft');
  assert.match(applyScript, /retryDraftRestore: 'إعادة محاولة استعادة المسودة'/);
  assert.match(applyScript, /retryDraftRestore: 'Retry draft recovery'/);
  assert.match(applyScript, /name="consent"|querySelector\('input\[name="consent"\]'\)\.checked = false/);
  assert.match(sheetsSubmit, /application-draft-append/);
  assert.match(sheetsPublic, /application-draft-load/);
  assert.match(sheetsPublic, /publicSocialsProtocol: Number\(payload\.publicSocialsProtocol\) \|\| 0/);
  assert.match(sheetsSubmit, /sheets-public-socials-outdated/);
  assert.match(appsScript, /publicSocialsProtocol: 1/);
  assert.match(appsScript, /APPLICATION_DRAFT_TTL_DAYS = 30/);
  assert.match(applyScript, /The connected Apps Script endpoint does not currently report draft recovery as available/);
  assert.doesNotMatch(applyScript, /draft service is approved but not yet deployed or enabled/,
    'the recovery flow should not tell admins to enable or publish a feature that is already configured');
  assert.match(applyScript, /draftPrivacyEnabled: 'تظل المسودة غير المعتمدة قابلة للاستعادة لمدة 30 يومًا من آخر حفظ مكتمل\.'/);
  assert.match(applyScript, /draftPrivacyEnabled: 'Unapproved drafts can be restored for 30 days after the last completed save\.'/);
  assert.match(appsScript, /APPLICATION_DRAFTS_ENABLED_PROPERTY = 'APPLICATION_DRAFTS_ENABLED'/);
  assert.match(appsScript, /applicationDrafts: applicationDraftsEnabled_\(\) \? 1 : 0/);
  assert.match(applyScript, /draftDataInvalid: 'تعذر التحقق من بعض بيانات المسودة أو روابطها/,
    'invalid non-email draft data should have a separate error message');
  assert.match(applyScript, /application-draft-data-invalid/,
    'server-side draft validation errors should not be mislabeled as email errors');
  assert.match(appsScript, /'رابط الاستعادة \(سري\)'/);
  assert.match(appsScript, /applicationDraftRecoveryLink_\(draftId, token\)/,
    'the private drafts sheet and recovery email should use the same recovery link');
  assert.match(applyHtml, /id="bio-count">0<\/span> \/ 900/);
  assert.match(applyScript, /bioCount\.textContent = String\(bioField\.value\.length\)/,
    'the artist bio character counter should reflect the live field length');
  assert.match(applyScript, /bioField\.addEventListener\('input', updateBioCount\)/,
    'the bio counter should update whenever the artist types');
  assert.match(applyScript, /exhibitionCount: Number\(form\.elements\.namedItem\('exhibitionCount'\)\.value\)/, 'the exhibition count should be included in the application payload');
  assert.ok(profileScript.indexOf('class="profile-stats"') < profileScript.indexOf('class="profile-thanks"'), 'the profile summary should appear before the thank-you note');
  assert.match(profileScript, /const certificatesCount = certificates\.length;/, 'the certificate counter should match the certificates displayed on the page');
  assert.match(profileScript, /const achievementsCount = certificatesCount \+ interviewsCount \+ releasesCount;/, 'published releases and interviews should contribute to achievements');
  assert.match(profileStyles, /\.public-release-list/);
  assert.match(profileScript, /const interviewsCount = interviews\.length;/, 'the interview counter should match published interviews displayed on the page');
  assert.match(profileStyles, /\.profile-stats-grid \{ display: flex; width: min\(540px, 100%\); max-width: 100%; margin-inline: auto; justify-content: center; flex-wrap: wrap; align-items: flex-start; gap: 12px 0; \}/, 'the six profile counters should be top-aligned in a wider centered laptop row');
  assert.match(profileStyles, /\.profile-stat \{ display: grid; flex: 0 0 90px; justify-items: center; align-content: start;/, 'counter figures should share a top edge and have room for larger laptop text');
  assert.match(profileStyles, /@media \(max-width: 560px\) \{[\s\S]*?\.profile-stats-grid \{ width: min\(192px, 100%\); gap: 10px 0; \}[\s\S]*?\.profile-stat \{ flex-basis: 64px; \}/, 'mobile counters should form a compact centered three-plus-two group');
  assert.doesNotMatch(profileStyles, /\.profile-stats-grid \{[^}]*\b(?:border|background|padding):/, 'the counter row should not have a surrounding box');
  assert.match(profileStyles, /\.profile-stats-title \{[^}]*text-align: center;/, 'the profile summary heading should be centered');
  assert.match(profileStyles, /\.profile-stat-count \{ color: var\(--petrol\); font-family: var\(--font-display\); font-size: clamp\(40px, 3\.4vw, 48px\); font-weight: 800;/, 'summary figures should be larger on laptop screens');
  assert.match(profileStyles, /\.profile-stat span \{ min-height: 2\.4em;/, 'stat labels should reserve the same height so their figures line up');
  assert.match(profileStyles, /\.profile-stat-count \{ font-size: clamp\(28px, 7vw, 34px\); \}/, 'mobile summary figures should stay bold and readable');
  assert.match(adminScript, /renderField\('عدد المعارض', String\(publishedExhibitionCount\)\)/, 'the admin review should show the published exhibition count');
  assert.match(appsScript, /'رقم البطاقة', 'عدد المعارض'/, 'the Sheets request schema should add an exhibition-count column');
  assert.match(appsScript, /MAX_OPTIONAL_ITEMS_PER_TYPE = 500/);
  assert.match(appsScript, /uploadProtocol: 3/);
  assert.doesNotMatch(appsScript, /maxNewWorks|maxNewCertificates|worksCount > MAX_OPTIONAL_ITEMS_PER_TYPE|certificatesCount > MAX_OPTIONAL_ITEMS_PER_TYPE/);
  assert.match(appsScript, /MAX_ITEMS_PER_BATCH = 4/);
  assert.match(appsScript, /params\.action === 'capabilities'/);
  assert.match(appsScript, /params\.action === 'status'/);
  assert.match(appsScript, /params\.action === 'translate'/);
  assert.match(appsScript, /params\.action === 'artist-login-redeem'/);
  assert.match(appsScript, /body\.action === 'artist-login-request'/);
  assert.match(appsScript, /ARTIST_LOGIN_LINK_TTL_SECONDS = 600/);
  assert.match(appsScript, /ARTIST_LOGIN_SESSION_TTL_SECONDS = 3600/);
  assert.match(appsScript, /MailApp\.sendEmail/);
  assert.match(appsScript, /sessionRequestIds\.includes\(id\)/);
  assert.match(appsScript, /LanguageApp\.translate\(text, source, target\)/);
  assert.match(appsScript, /MAX_DAILY_TRANSLATIONS = 3000/);
  assert.match(appsScript, /body\.action === 'start'/);
  assert.match(appsScript, /body\.action === 'append'/);
  assert.match(appsScript, /body\.action === 'complete'/);
  assert.doesNotMatch(appsScript, /publishWorkIds\.slice\(0,\s*4\)/, 'Apps Script must not truncate long publication lists');
  assert.match(sheetsSubmit, /loadSubmissionStatus\(requestId\)/);
  assert.match(appsScript, /safeCount_\(profile\.exhibitionCount\)/, 'the Sheets submission should persist the exhibition count');
  assert.match(appsScript, /certificates: \(certificatesByRequest\[id\] \|\| \[\]\)\.length/, 'the public Sheets profile should count certificates');
  assert.doesNotMatch(profileStyles.replace(/[^{}]*\.work-editorial-note[^{}]*\{[^}]*\}/g, ''), /border-inline-start/, 'the privacy note must not use a side line');
  assert.match(profileStyles, /\.work-editorial-note::before \{[^}]*width: 1px/, 'the editorial rule remains fine');
  assert.match(profileStyles, /\.work-editorial-note \{[^}]*align-items: center/, 'the label and line share an axis');
  assert.match(profileScript, /const editorialNote = `<span class="work-editorial-note"/, 'every artwork layout includes its editorial note');
  assert.match(profileStyles, /\.public-work--2 \.work-editorial-note::before \{[^}]*height: 1px/, 'the second layout has a fine horizontal rule');
  assert.match(profileScript, /work-image-frame.*\$\{editorialNote\}\$\{artworkImage\}/, 'the second layout places the note above the image');
  assert.match(profileStyles, /\.public-work--3 \.work-editorial-note \{[^}]*bottom: 28px;[^}]*height: min/, 'the third layout uses a shorter marginal note');
  assert.match(profileHtml, /data-profile-lang="ar"/, 'the artist page should offer an Arabic language button');
  assert.match(profileHtml, /data-profile-lang="en"/, 'the artist page should offer an English language button');
  assert.match(profileScript, /pickText/, 'the artist page should read bilingual content with fallback');
  assert.match(applyHtml, /data-lang="ar"/, 'the application form should offer an Arabic language button');
  assert.match(applyHtml, /data-lang="en"/, 'the application form should offer an English language button');
  assert.match(applyScript, /data-lang-field/, 'the application form should keep separate drafts per language');
  for (const [name, css] of [['styles.css', baseStyles], ['profile.css', profileStyles], ['admin.css', adminStyles], ['apply.css', applyStyles]]) {
    /* Thin hairlines between blocks are part of the identity; heavy rules are not. */
    assert.doesNotMatch(css, /border-(top|bottom)\s*:\s*[2-9]px/, `${name} may only use 1px hairlines, not heavy rules`);
  }
  assert.doesNotMatch(baseStyles, /\.eyebrow::before/, 'remove the horizontal accent bar before eyebrow labels');
  assert.doesNotMatch(adminStyles, /box-shadow:\s*inset/, 'remove the selected-row side accent line');
  for (const html of [profileHtml, applyHtml]) assert.doesNotMatch(html, /<hr[\s>]/i, 'pages must not render horizontal rules');
  assert.equal(pickText({ ar: '', en: 'Hello' }, 'ar'), 'Hello', 'missing Arabic falls back to English');
  assert.equal(pickText({ ar: 'مرحبا', en: '' }, 'en'), 'مرحبا', 'missing English falls back to Arabic');
  assert.equal(pickText('نص قديم', 'en'), 'نص قديم', 'legacy plain strings remain readable');
  assert.equal(toSheetStatus('approve'), 'معتمد', 'the approval action must be stored as the sheet’s Arabic approved status');
  assert.equal(toSheetStatus('approved'), 'معتمد', 'the canonical approved status should remain supported');
  assert.equal(toSheetStatus('in_review'), 'قيد المراجعة');
  assert.equal(toSheetStatus('approving'), 'جارٍ الاعتماد', 'the resumable approval state should round-trip to the sheet status');
  const interruptedSheetApproval = mapSheetData({
    requests: [{
      'رقم الطلب': 'REQ-TEST-APPROVING', 'الحالة': 'جارٍ الاعتماد',
      'تقدم الاعتماد': { processedFiles: 4, totalFiles: 9, failedFiles: 1 }
    }]
  })[0];
  assert.equal(interruptedSheetApproval.status, 'approving', 'the admin should recognize an interrupted request approval');
  assert.deepEqual(interruptedSheetApproval.approvalProgress, { processedFiles: 4, totalFiles: 9, failedFiles: 1 });
  const completionSheetRequest = mapSheetData({ requests: [{
    'رقم الطلب': 'REQ-TEST-COMPLETION', 'الحالة': 'بحاجة لاستكمال',
    'رسالة استكمال للفنان': 'يرجى إرفاق صورة أوضح.'
  }] })[0];
  assert.equal(completionSheetRequest.completionMessage, 'يرجى إرفاق صورة أوضح.',
    'the admin should load artist-facing completion instructions separately from internal notes');
  const approvedSheetRequest = mapSheetData({
    requests: [{
      'رقم الطلب': 'REQ-TEST-001', 'الحالة': 'معتمد', 'رقم البطاقة': 'BM-2026-0001', 'عدد المعارض': '6', 'حالة الحساب': 'نشط'
    }],
    interviews: [{
      'رقم الطلب': 'REQ-TEST-001', 'ترتيب المقابلة': '1', 'معرف المقابلة': 'REQ-TEST-001-INTERVIEW-001',
      'العنوان (عربي)': 'حوار فني', 'العنوان (إنجليزي)': 'Artist Interview',
      'الرابط': 'https://example.org/interview', 'النشر للعامة': 'نعم'
    }, {
      'رقم الطلب': 'REQ-TEST-001', 'ترتيب المقابلة': '2', 'معرف المقابلة': 'REQ-TEST-001-INTERVIEW-002',
      'العنوان (عربي)': 'لقاء خاص', 'العنوان (إنجليزي)': 'Private Interview',
      'الرابط': 'https://example.org/private-interview', 'النشر للعامة': 'لا'
    }],
    releases: [{
      'رقم الطلب': 'REQ-TEST-001', 'ترتيب الإصدار': '1', 'معرف الإصدار': 'REQ-TEST-001-RELEASE-001',
      'النوع (عربي)': 'برنامج فني', 'النوع (إنجليزي)': 'Art program',
      'العنوان (عربي)': 'مختبر الألوان', 'العنوان (إنجليزي)': 'Color Lab',
      'الوصف (عربي)': 'برنامج اختبار', 'الوصف (إنجليزي)': 'Test program',
      'الرابط': 'https://example.org/releases/color-lab', 'النشر للعامة': 'نعم'
    }]
  })[0];
  assert.equal(approvedSheetRequest.status, 'approved');
  assert.equal(approvedSheetRequest.cardNumber, 'BM-2026-0001');
  assert.equal(approvedSheetRequest.accountActive, true, 'sheet-backed artist accounts default to active unless explicitly disabled');
  const legacySheetRequest = mapSheetData({ requests: [{ 'رقم الطلب': 'REQ-TEST-LEGACY', 'الحالة': 'معتمد' }] })[0];
  assert.equal(legacySheetRequest.accountActive, true, 'legacy rows with no account-state header remain active');
  const disabledSheetRequest = mapSheetData({ requests: [{ 'رقم الطلب': 'REQ-TEST-DISABLED', 'الحالة': 'معتمد', 'حالة الحساب': 'معطل' }] })[0];
  assert.equal(disabledSheetRequest.accountActive, false, 'the admin mapper should preserve disabled account state');
  assert.equal(approvedSheetRequest.profile.exhibitionCount, 6);
  assert.deepEqual(approvedSheetRequest.interviews, [{
    id: 'REQ-TEST-001-INTERVIEW-001', title: { ar: 'حوار فني', en: 'Artist Interview' },
    url: 'https://example.org/interview', public: true
  }, {
    id: 'REQ-TEST-001-INTERVIEW-002', title: { ar: 'لقاء خاص', en: 'Private Interview' },
    url: 'https://example.org/private-interview', public: false
  }], 'the admin mapper should preserve ordered interview IDs and each saved publication state');
  assert.deepEqual(approvedSheetRequest.releases, [{
    id: 'REQ-TEST-001-RELEASE-001', type: { ar: 'برنامج فني', en: 'Art program' },
    title: { ar: 'مختبر الألوان', en: 'Color Lab' }, description: { ar: 'برنامج اختبار', en: 'Test program' },
    url: 'https://example.org/releases/color-lab', public: true
  }], 'the admin mapper should preserve request releases and their public state');
  const correctionReview = artistEditComparisons({
    profileChanges: { fields: { 'النبذة (عربي)': { before: 'سابق', after: 'جديد' }, 'البريد': { before: 'private', after: 'other' } } },
    existingItemChanges: { works: [{ order: '1', fields: { 'الوصف (عربي)': { before: '', after: '<script>bad</script>' } } }] }
  });
  assert.equal(correctionReview.hasCorrections, true);
  assert.equal(correctionReview.comparisons.length, 2);
  assert.match(artistEditComparisons({ profileChanges: { fields: { 'روابط التواصل': { before: '', after: 'website: https://example.org' } } } }).comparisons[0].label, /روابط التواصل/);
  assert.equal(correctionReview.comparisons[0].before, 'سابق');
  assert.equal(correctionReview.comparisons[1].after, '<script>bad</script>', 'the renderer must escape all artist text');
  assert.match(artistEditComparisons({ existingItemChanges: { works: [{ order: '1', fields: { 'الوصف (عربي)': { before: '', after: 'Description' } } }] } }, 'en').comparisons[0].label, /Artwork 1 · Arabic description/);
  assert.equal(artistEditComparisons({ profileChanges: null }).hasCorrections, true, 'malformed correction proposals must still fail closed');
  assert.equal(artistEditComparisons({ exhibitionCount: 3 }).hasCorrections, false);
  assert.match(adminScript, /renderEditComparison\(item.label, item.before, item.after\)/);
  assert.match(adminScript, /correctionBlocked \? 'disabled'/);

  const guardedCorrection = mapPendingArtistEdits({ artistExistingEditProtocol: 1, edits: [{
    'رقم التعديل': 'EDIT-CORRECTION', 'رقم الطلب': 'REQ-TEST-001', 'الحالة': 'جارٍ الاعتماد',
    'تعذر تأكيد الاعتماد': true, 'بيانات الملف المقترحة': JSON.stringify({ profileChanges: { fields: { 'النبذة (عربي)': { before: 'قديم', after: 'جديد' } } } })
  }] })[0];
  assert.equal(guardedCorrection.correctionApprovalSupported, true);
  assert.equal(guardedCorrection.correctionRecoveryRequired, true);
  assert.equal(mapPendingArtistEdits({ edits: [{ 'الحالة': 'بانتظار الموافقة', 'رقم التعديل': 'EDIT-OLD' }] })[0].correctionApprovalSupported, false);
  assert.match(adminScript, /correctionReviewVersion: reviewsCorrections \? \(Object\.prototype\.hasOwnProperty\.call/);
  assert.match(adminScript, /edit.correctionRecoveryRequired/);

  const interruptedSheetEdit = mapPendingArtistEdits({
    edits: [{
      'رقم التعديل': 'EDIT-RECOVERY-0001', 'رقم الطلب': 'REQ-TEST-001', 'تاريخ الإرسال': '2026-12-09',
      'الحالة': 'جارٍ الاعتماد', 'بيانات الملف المقترحة': '{"exhibitionCount":8}',
      'عدد الأعمال الحالية': '2', 'عدد الشهادات الحالية': '1', 'عدد المعارض قبل التعديل': '4',
      'عدد المقابلات الحالية': '2', 'اختيار نشر المقابلات': '01', 'عدد الإصدارات الحالية': '3'
    }],
    editWorks: [], editCertificates: [], editInterviews: [
      { 'رقم التعديل': 'EDIT-RECOVERY-0001', 'ترتيب المقابلة': '1', 'العنوان (عربي)': 'حوار', 'الرابط': 'https://example.org/interview-1' },
      { 'رقم التعديل': 'EDIT-RECOVERY-0001', 'ترتيب المقابلة': '2', 'العنوان (عربي)': 'لقاء', 'الرابط': 'https://example.org/interview-2' }
    ],
    editReleases: [{
      'رقم التعديل': 'EDIT-RECOVERY-0001', 'ترتيب الإصدار': '1',
      'النوع (عربي)': 'برنامج فني', 'النوع (إنجليزي)': 'Art program',
      'العنوان (عربي)': 'مختبر الألوان', 'العنوان (إنجليزي)': 'Color Lab',
      'الوصف (عربي)': 'برنامج اختبار', 'الوصف (إنجليزي)': 'Test program',
      'الرابط': 'https://example.org/releases/color-lab'
    }]
  });
  assert.equal(interruptedSheetEdit.length, 1, 'an approval interrupted mid-flight must remain visible to admins');
  assert.equal(interruptedSheetEdit[0].status, 'approving', 'the admin UI must recognize an interrupted approval and offer recovery');
  assert.equal(interruptedSheetEdit[0].currentExhibitionCount, 4, 'the admin comparison should use the pre-approval count during recovery');
  assert.equal(interruptedSheetEdit[0].interviews.length, 2);
  assert.equal(interruptedSheetEdit[0].interviews[0].public, false);
  assert.equal(interruptedSheetEdit[0].interviews[1].public, true, 'saved publication choices should survive an interrupted approval');
  assert.equal(interruptedSheetEdit[0].currentCounts.releases, 3);
  assert.deepEqual(interruptedSheetEdit[0].releases, [{
    id: 'EDIT-RECOVERY-0001-release-1', type: { ar: 'برنامج فني', en: 'Art program' },
    title: { ar: 'مختبر الألوان', en: 'Color Lab' }, description: { ar: 'برنامج اختبار', en: 'Test program' },
    url: 'https://example.org/releases/color-lab'
  }], 'the admin mapper should include staged artist-edit releases');
  for (const retiredPath of [
    '/data/demo-registry.json', '/assets/js/demo-profile.js', '/assets/js/home-preview.js',
    '/assets/demo/work-01.svg', '/assets/demo/work-02.svg', '/assets/demo/certificate.svg'
  ]) {
    assert.equal((await fetch(`${base}${retiredPath}`)).status, 404, `${retiredPath} should no longer be served`);
  }

  const seed = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(seed.ok, true);
  assert.equal(seed.applications.length, 0, 'the mock registry starts without sample applications');
  assert.deepEqual(seed.artists.map((artist) => artist.id), ['TEST-EXISTING-ARTIST'], 'only the explicit test fixture should be present');
  assert.equal((await fetch(`${base}/api/public-profile?id=AM-ARTIST-2026-0001`)).status, 404, 'the retired sample artist ID must not resolve');
  assert.equal((await fetch(`${base}/api/public-profile?id=AM-AP-0001`)).status, 404, 'the retired sample card is not present in the empty registry');
  assert.equal((await fetch(`${base}/api/public-profile?id=unknown`)).status, 404);

  const draftId = `DRAFT-${'A'.repeat(32)}`;
  const draftToken = 'B'.repeat(64);
  const draftData = {
    language: 'ar',
    profile: {
      displayName: { ar: 'فنانة المسودة', en: 'Draft Artist' },
      city: { ar: 'وارسو', en: 'Warsaw' }, specialty: { ar: 'رسم', en: 'Drawing' },
      bio: { ar: 'مسودة للاختبار', en: 'A draft for testing' }, exhibitionCount: 3, socials: []
    },
    contact: { email: `${String.fromCharCode(0x061c, 0x200f)}draft@example.invalid${String.fromCharCode(0x200f, 0x061c)}`, phone: '' },
    works: Array.from({ length: 6 }, (_, index) => ({ title: { ar: `عمل ${index + 1}`, en: `Work ${index + 1}` } })),
    certificates: Array.from({ length: 5 }, (_, index) => ({ title: { ar: `شهادة ${index + 1}`, en: `Certificate ${index + 1}` } })),
    interviews: [], releases: []
  };
  async function postDraftAction(action, extra = {}) {
    const response = await fetch(`${base}/api/application-drafts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action, draftId, token: draftToken, ...extra })
    });
    return { response, body: await response.json() };
  }
  async function getDraftAction(path, params = {}) {
    const url = new URL(path, base);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
    const response = await fetch(url);
    return { response, body: await response.json() };
  }
  const invalidDraft = await postDraftAction('application-draft-start', {
    data: { ...draftData, contact: { email: 'not-an-email', phone: '' } }
  });
  assert.equal(invalidDraft.response.status, 400);
  assert.equal(invalidDraft.body.error, 'application-draft-email-invalid');
  const invalidDraftFields = await postDraftAction('application-draft-start', {
    data: { ...draftData, works: null }
  });
  assert.equal(invalidDraftFields.response.status, 400);
  assert.equal(invalidDraftFields.body.error, 'application-draft-data-invalid',
    'invalid draft data should not be reported as an email error');
  const draftStart = await postDraftAction('application-draft-start', { data: draftData });
  assert.equal(draftStart.response.status, 200);
  assert.equal(draftStart.body.status, 'saving');
  const draftBeforeSave = await getDraftAction('/api/application-drafts', { draftId, token: draftToken, action: 'load' });
  assert.equal(draftBeforeSave.response.status, 403, 'a draft without a completed save must not be restored');
  const draftStatusBeforeSave = await getDraftAction('/api/application-drafts', { draftId, token: 'C'.repeat(64), action: 'status' });
  assert.equal(draftStatusBeforeSave.response.status, 403, 'draft recovery requires the private token');
  const pngDraftFile = (index) => ({ name: `work-${index + 1}.png`, type: 'image/png', base64: 'iVBORw0KGgo=' });
  const pdfDraftFile = (index) => ({ name: `certificate-${index + 1}.pdf`, type: 'application/pdf', base64: 'JVBERi0xLjQ=' });
  const appendDraftFiles = async (kind, entries) => {
    for (let offset = 0; offset < entries.length; offset += 4) {
      const result = await postDraftAction('application-draft-append', {
        kind, items: entries.slice(offset, offset + 4)
      });
      assert.equal(result.response.status, 200, `${kind} draft files should upload in chunks: ${JSON.stringify(result.body)}`);
    }
  };
  await appendDraftFiles('profile', [{ index: 0, file: { name: 'portrait.png', type: 'image/png', base64: 'iVBORw0KGgo=' } }]);
  await appendDraftFiles('works', draftData.works.map((_, index) => ({ index, file: pngDraftFile(index) })));
  await appendDraftFiles('certificates', draftData.certificates.map((_, index) => ({ index, file: pdfDraftFile(index) })));
  const draftComplete = await postDraftAction('application-draft-complete');
  assert.equal(draftComplete.body.ok, true, JSON.stringify(draftComplete.body));
  assert.equal(draftComplete.body.status, 'saved');
  const draftStatus = await getDraftAction('/api/application-drafts', { draftId, token: draftToken, action: 'status' });
  assert.equal(draftStatus.body.status, 'saved');
  assert.equal(draftStatus.body.fileCount, 12, 'the draft should count the profile, six artworks, and five certificates');
  assert.equal(draftStatus.body.emailSent, false, 'the in-memory preview does not pretend to send recovery email');
  const savedDraft = await getDraftAction('/api/application-drafts', { draftId, token: draftToken, action: 'load' });
  assert.equal(savedDraft.body.data.works.length, 6, 'drafts should support a long artwork list');
  assert.equal(savedDraft.body.data.certificates.length, 5, 'drafts should support a long certificate list');
  assert.equal(savedDraft.body.data.contact.email, 'draft@example.invalid',
    'the local draft service should discard hidden direction marks copied from a mobile keyboard');
  assert.equal(savedDraft.body.files.works[5].name, 'work-6.png');
  const restoredDraftFiles = await getDraftAction('/api/application-draft-files', {
    draftId, token: draftToken, kind: 'works', indices: JSON.stringify([0, 5])
  });
  assert.deepEqual(restoredDraftFiles.body.files.map((file) => file.index), [0, 5]);
  assert.equal(restoredDraftFiles.body.files[1].base64, 'iVBORw0KGgo=');
  const updatedDraftData = {
    ...draftData,
    language: 'en',
    profile: { ...draftData.profile, city: { ar: 'كراكوف', en: 'Krakow' } }
  };
  const updateStart = await postDraftAction('application-draft-start', { data: updatedDraftData });
  assert.equal(updateStart.body.status, 'saving');
  const priorDraftDuringUpdate = await getDraftAction('/api/application-drafts', { draftId, token: draftToken, action: 'load' });
  assert.equal(priorDraftDuringUpdate.body.status, 'saved');
  assert.equal(priorDraftDuringUpdate.body.data.profile.city.en, 'Warsaw', 'an interrupted update must leave the last completed save restorable');
  await appendDraftFiles('profile', [{ index: 0, file: { name: 'portrait.png', type: 'image/png', base64: 'iVBORw0KGgo=' } }]);
  await appendDraftFiles('works', draftData.works.map((_, index) => ({ index, file: pngDraftFile(index) })));
  await appendDraftFiles('certificates', draftData.certificates.map((_, index) => ({ index, file: pdfDraftFile(index) })));
  assert.equal((await postDraftAction('application-draft-complete')).body.status, 'saved');
  const updatedDraft = await getDraftAction('/api/application-drafts', { draftId, token: draftToken, action: 'load' });
  assert.equal(updatedDraft.body.data.profile.city.en, 'Krakow');
  assert.equal(updatedDraft.body.fileCount, 12);
  const deleteDraft = await postDraftAction('application-draft-delete');
  assert.equal(deleteDraft.body.status, 'deleted');
  assert.equal((await getDraftAction('/api/application-drafts', { draftId, token: draftToken, action: 'status' })).response.status, 403);

  const invalidRelease = await fetch(`${base}/api/applications`, {
    method: 'POST', body: applicationForm({ releaseItems: [{
      type: { ar: 'برنامج فني', en: 'Art program' },
      title: { ar: 'مختبر الألوان', en: 'Color Lab' },
      description: { ar: 'وصف للاختبار', en: 'A test description' },
      url: 'http://example.org/not-secure'
    }] }), headers: { Accept: 'application/json' }
  });
  assert.equal(invalidRelease.status, 400, 'release links must use HTTPS when supplied');

  const submitted = await fetch(`${base}/api/applications`, {
    method: 'POST',
    body: applicationForm({
      interviewCount: 2,
      releaseCount: 2,
      publicEmail: 'public@example.org',
      publicWhatsapp: 'https://wa.me/48123456789'
    }),
    headers: { Accept: 'application/json' }
  });
  const submittedResult = await submitted.json();
  assert.equal(submitted.status, 201, JSON.stringify(submittedResult));
  assert.match(submittedResult.applicationId, /^REQ-\d{4}-\d{4}$/);
  assert.equal((await fetch(`${base}/api/public-profile?id=${encodeURIComponent(submittedResult.applicationId)}`)).status, 404,
    'a pending application must not expose any public contact links or profile data');

  const dashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const request = dashboard.applications.find((item) => item.id === submittedResult.applicationId);
  assert.ok(request);
  assert.equal(request.contact.email, 'artist@example.invalid');
  assert.equal(request.contact.phone, '+966 50 123 4567');
  assert.deepEqual(request.profile.displayName, { ar: 'فنانة اختبار', en: 'Test Artist' });
  assert.deepEqual(request.profile.socials, [
    { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
    { platform: 'email', url: 'mailto:public@example.org' },
    { platform: 'store', url: 'https://example.org/store' }
  ], 'public contact links should be saved separately from the application email and private phone');
  assert.equal(request.works[0].title.en, 'First Composition');
  assert.equal(request.works[0].medium.ar, 'ألوان مائية');
  assert.equal(request.profile.image.type, 'image/png', 'the artist photo or logo should be stored with the request');
  assert.equal(request.profile.exhibitionCount, 3, 'the independently submitted exhibition count should be stored');
  assert.equal(request.certificates[0].issuer.en, 'Test Body');
  assert.equal(request.works.length, 2);
  assert.equal(request.works.every((work) => work.public === false), true, 'submitted works must start unpublished');
  assert.equal(request.certificates.length, 1);
  assert.equal(request.certificates[0].public, false, 'submitted certificates must start unpublished');
  assert.equal(request.interviews.length, 2);
  assert.equal(request.interviews.every((interview) => interview.public === false), true, 'submitted interviews must start unpublished');
  assert.equal(request.interviews[0].url, 'https://example.org/interviews/1');
  assert.equal(request.releases.length, 2);
  assert.equal(request.releases[0].type.en, 'Art program');
  assert.equal(request.releases[0].title.en, 'Artist release 1');
  assert.equal(request.releases[0].description.en, 'Description for release 1');
  assert.equal(request.releases.every((release) => release.public === false), true, 'submitted releases stay private until the request is approved');
  assert.equal(request.releases[1].url, '', 'a release link is optional');
  const workFileId = request.works[0].file.id;
  const unpublishedWorkId = request.works[1].id;
  const unpublishedWorkFileId = request.works[1].file.id;
  const certificateFileId = request.certificates[0].file.id;
  const adminFile = await fetch(`${base}/api/admin/media/${workFileId}`);
  assert.equal(adminFile.status, 200);
  assert.equal((await fetch(`${base}/api/admin/media/${unpublishedWorkFileId}`)).status, 200, 'admin can review every submitted work');
  assert.equal(adminFile.headers.get('content-type'), 'image/png');

  const missingPublicWork = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'approve', publishWorkIds: [], publishCertificateIds: [] })
  });
  assert.equal(missingPublicWork.status, 400, 'approval requires at least one public work');
  const duplicateCard = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'approve', cardNumber: 'CARD-TEST-EXISTING', publishWorkIds: [request.works[0].id], publishCertificateIds: [] })
  });
  assert.equal(duplicateCard.status, 409, 'an issued card number cannot be reused');

  const prematureInterviewPublication = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'publish_interviews', publishInterviewIds: [request.interviews[0].id] })
  });
  assert.equal(prematureInterviewPublication.status, 409, 'interview publication cannot be changed before card approval');

  const approved = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'approve', reviewNote: 'تمت المراجعة.', cardNumber: 'CARD-TEST-01',
      publishWorkIds: [request.works[0].id], publishCertificateIds: [], publishInterviewIds: [request.interviews[1].id]
    })
  }).then((response) => response.json());
  assert.equal(approved.ok, true);
  assert.match(approved.artist.id, /^AM-ARTIST-\d{4}-\d{4}$/);
  assert.equal(approved.artist.cardNumber, 'CARD-TEST-01');
  assert.equal(approved.application.status, 'approved');
  assert.equal(approved.artist.expiresAt, addOneCalendarYear(approved.artist.approvedAt));
  assert.equal(approved.application.expiresAt, approved.artist.expiresAt);
  assert.equal(approved.application.works.length, 2, 'approval must preserve all submitted works on the request');
  assert.equal(approved.application.works.find((work) => work.id === unpublishedWorkId).public, false, 'unchecked work stays unpublished');
  assert.equal(approved.application.certificates.length, 1);
  assert.equal(approved.application.certificates[0].public, false, 'unchecked certificate stays unpublished');
  assert.equal(approved.artist.works.length, 2, 'issued artist record must retain unchecked works for admin review');
  assert.equal(approved.artist.certificates.length, 1, 'issued artist record must retain unchecked certificates for admin review');
  assert.equal(approved.artist.interviews.length, 2, 'the issued record retains selected and private interview links');
  assert.equal(approved.artist.interviews.find((interview) => interview.id === request.interviews[0].id).public, false);
  assert.equal(approved.artist.releases.length, 2);
  assert.equal(approved.artist.releases.every((release) => release.public), true, 'all request releases are made public after approval');

  const approvedProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(approvedProfile.artist.expiresAt, approved.artist.expiresAt, 'public artist pages should expose the approval expiry');
  assert.deepEqual(approvedProfile.artist.socials, [
    { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
    { platform: 'email', url: 'mailto:public@example.org' },
    { platform: 'store', url: 'https://example.org/store' }
  ], 'the approved profile should publish the public email and WhatsApp links with the existing social links');
  assert.equal(approvedProfile.artist.works.length, 1);
  assert.notEqual(approvedProfile.artist.works[0].id, unpublishedWorkId, 'unchecked work must stay off the public profile');
  assert.equal(approvedProfile.artist.certificates.length, 0, 'unselected certificates stay private');
  assert.equal(approvedProfile.artist.interviews.length, 1, 'only the explicitly selected interview reaches the public profile');
  assert.equal(approvedProfile.artist.interviews[0].title.en, 'Press Interview 2');
  assert.equal(approvedProfile.artist.releases.length, 2, 'all releases should appear after application approval');
  assert.equal(approvedProfile.artist.releases[0].title.en, 'Artist release 1');
  assert.equal(approvedProfile.artist.releases[1].url, '', 'public releases may omit their link');
  assert.deepEqual(approvedProfile.artist.stats, { works: 1, achievements: 3, certificates: 0, interviews: 1, releases: 2, exhibitions: 3 });
  assert.equal('contact' in approvedProfile.artist, false);
  assert.doesNotMatch(JSON.stringify(approvedProfile.artist), /artist@example\.invalid|\+966 50 123 4567/,
    'private application contact details must never leak to the approved public profile');
  assert.match(approvedProfile.artist.imageUrl, /^\/api\/public\/media\//, 'the approved artist photo or logo should be public');
  const publicFile = await fetch(`${base}/api/public/media/${workFileId}`);
  assert.equal(publicFile.status, 200, 'approved work file should be public');
  const portraitFileId = approvedProfile.artist.imageUrl.split('/').pop();
  assert.equal((await fetch(`${base}/api/public/media/${portraitFileId}`)).status, 200, 'the artist photo or logo should be publicly readable');
  assert.equal((await fetch(`${base}/api/public/media/${unpublishedWorkFileId}`)).status, 404, 'unchecked work file must remain private');
  assert.equal((await fetch(`${base}/api/public/media/${certificateFileId}`)).status, 404, 'unpublished certificate must remain private');
  assert.equal((await fetch(`${base}/api/admin/media/${unpublishedWorkFileId}`)).status, 200, 'admin can still review an unchecked work');
  assert.equal((await fetch(`${base}/api/admin/media/${certificateFileId}`)).status, 200, 'admin can still review the certificate');

  const defaultInterviewApproval = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'approve', cardNumber: 'CARD-TEST-01',
      publishWorkIds: [request.works[0].id], publishCertificateIds: []
    })
  }).then((response) => response.json());
  assert.equal(defaultInterviewApproval.ok, true);
  assert.equal(defaultInterviewApproval.artist.interviews.every((interview) => interview.public), true, 'omitting an interview choice publishes all interviews by default on approval');
  const allInterviewProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(allInterviewProfile.artist.interviews.length, 2, 'all submitted interviews should appear after default approval');
  const savedInterviewSelection = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'publish_interviews', publishInterviewIds: [request.interviews[1].id] })
  }).then((response) => response.json());
  assert.equal(savedInterviewSelection.ok, true, 'admins can change publication after card approval');
  assert.equal(savedInterviewSelection.artist.interviews.find((interview) => interview.id === request.interviews[0].id).public, false);
  const updatedInterviewProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(updatedInterviewProfile.artist.interviews.length, 1, 'the saved post-approval choice must hide unchecked interviews from the public profile');
  assert.equal(updatedInterviewProfile.artist.interviews[0].title.en, 'Press Interview 2');

  const editLink = await fetch(`${base}/api/admin/artist-edit-link`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: request.id })
  }).then((response) => response.json());
  assert.equal(editLink.ok, true, 'the admin can generate a manual artist-edit link after approval');
  assert.equal(typeof editLink.token, 'string');
  const invalidEditor = await fetch(`${base}/api/artist-editor?requestId=${encodeURIComponent(editLink.requestId)}&token=invalid`);
  assert.equal(invalidEditor.status, 403, 'an artist-edit link must be protected by its unguessable token');
  const editorUrl = new URL('/api/artist-editor', base);
  editorUrl.searchParams.set('requestId', editLink.requestId);
  editorUrl.searchParams.set('token', editLink.token);
  const editor = await fetch(editorUrl).then((response) => response.json());
  assert.equal(editor.ok, true);
  assert.equal(editor.counts.works, 2, 'the editor should report the stored artwork count');
  assert.equal('maxNewWorks' in editor.limits, false, 'works have no fixed remaining-item ceiling');
  assert.equal('maxNewCertificates' in editor.limits, false, 'certificates have no fixed remaining-item ceiling');
  assert.equal(editor.counts.interviews, 2, 'private links count toward the interview limit');
  assert.equal(editor.limits.maxNewInterviews, 498);
  assert.equal(editor.counts.releases, 2, 'the artist editor counts published releases toward its limit');
  assert.equal(editor.limits.maxNewReleases, 498);
  assert.equal('contact' in editor, false, 'the artist editor must not expose private contact details');
  const largeEditStart = await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'artist-edit-start', requestId: editLink.requestId, token: editLink.token,
      changeId: 'EDIT-TEST-LARGE-CAPACITY', profile: { exhibitionCount: 3 },
      worksCount: 501, certificatesCount: 501
    })
  }).then((response) => response.json());
  assert.equal(largeEditStart.ok, true, 'artist edits may stage more than 500 works and certificates');
  const editChangeId = 'EDIT-TEST-00000001';
  const changedProfile = {
    exhibitionCount: 9,
    displayName: { ar: 'اسم لا يسمح بتغييره', en: 'Name must stay unchanged' },
    socials: [{ platform: 'website', url: 'https://example.org/not-allowed' }]
  };
  const editStart = await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-start', requestId: editLink.requestId, token: editLink.token, changeId: editChangeId, profile: changedProfile, worksCount: 1, certificatesCount: 1, interviewsCount: 2, releasesCount: 1 })
  }).then((response) => response.json());
  assert.equal(editStart.ok, true);
  const newWorkImage = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x51]);
  const newCertificatePdf = Buffer.from('%PDF-1.4\nprivate certificate');
  const appendEdit = async (kind, items) => fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-append', requestId: editLink.requestId, token: editLink.token, changeId: editChangeId, kind, items })
  }).then((response) => response.json());
  assert.equal((await appendEdit('works', [{
    index: 0, title: { ar: 'عمل مضاف', en: 'Added Artwork' }, year: '2026',
    medium: { ar: 'رسم', en: 'Drawing' }, description: { ar: 'وصف جديد', en: 'New description' },
    image: { name: 'added-work.png', type: 'image/png', base64: newWorkImage.toString('base64') }
  }])).ok, true);
  assert.equal((await appendEdit('certificates', [{
    index: 0, title: { ar: 'شهادة مضافة', en: 'Added Certificate' }, issuer: { ar: 'جهة اختبار', en: 'Test Body' }, year: '2026',
    file: { name: 'private-certificate.pdf', type: 'application/pdf', base64: newCertificatePdf.toString('base64') }
  }])).ok, true);
  assert.equal((await appendEdit('interviews', [{
    index: 0, title: { ar: 'مقابلة مضافة', en: 'Added Interview' }, url: 'https://example.org/interviews/added'
  }, {
    index: 1, title: { ar: 'مقابلة غير مختارة', en: 'Unchecked Interview' }, url: 'https://example.org/interviews/unselected'
  }])).ok, true);
  assert.equal((await appendEdit('interviews', [{
    index: 0, title: { ar: 'رابط غير آمن', en: 'Insecure URL' }, url: 'http://example.org/not-secure'
  }])).ok, false, 'artist-edit interview links must be HTTPS only');
  assert.equal((await appendEdit('releases', [{
    index: 0, type: { ar: 'كتاب', en: 'Book' }, title: { ar: 'ألوان من الطبيعة', en: 'Colors from Nature' },
    description: { ar: 'إصدار جديد للفنان.', en: 'A new artist release.' }, url: 'https://example.org/releases/colors-from-nature'
  }])).ok, true, 'an artist may add releases without file uploads');
  const unchangedProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(unchangedProfile.artist.displayName.en, 'Test Artist', 'uploaded proposals must not change the published profile before admin approval');
  assert.equal(unchangedProfile.artist.stats.exhibitions, 3, 'the proposed exhibition count must stay private until approval');
  assert.equal(unchangedProfile.artist.works.length, 1, 'new works must remain unpublished while the proposal is pending');
  assert.equal(unchangedProfile.artist.releases.length, 2, 'new artist-edit releases stay hidden before approval');
  const editComplete = await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-complete', requestId: editLink.requestId, token: editLink.token, changeId: editChangeId })
  }).then((response) => response.json());
  assert.equal(editComplete.ok, true);
  const pendingDashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(pendingDashboard.pendingEdits.length, 1, 'completed artist proposals should trigger an admin notification');
  const stagedEdit = pendingDashboard.pendingEdits[0];
  const stagedWorkId = stagedEdit.works[0].file.id;
  const stagedCertificateId = stagedEdit.certificates[0].file.id;
  assert.equal(stagedEdit.interviews.length, 2);
  assert.equal(stagedEdit.interviews.every((interview) => interview.public === false), true, 'artist-edit interviews stay private until explicit approval');
  assert.equal(stagedEdit.releases.length, 1);
  assert.equal(stagedEdit.releases[0].title.en, 'Colors from Nature');
  assert.equal((await fetch(`${base}/api/public/media/${stagedWorkId}`)).status, 404, 'staged artwork files remain private while awaiting approval');
  assert.equal((await fetch(`${base}/api/public/media/${stagedCertificateId}`)).status, 404, 'staged certificate files stay private');
  const editApproval = await fetch(`${base}/api/admin/artist-edits/${encodeURIComponent(editChangeId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approve', note: 'تمت مراجعة الإضافة.', publishInterviewIds: [stagedEdit.interviews[0].id] })
  }).then((response) => response.json());
  assert.equal(editApproval.ok, true);
  const updatedPublicProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(updatedPublicProfile.artist.expiresAt, approvedProfile.artist.expiresAt, 'approved artist edits must not renew the original validity term');
  assert.equal(updatedPublicProfile.artist.displayName.en, 'Test Artist', 'an edit proposal cannot change identity fields');
  assert.equal(updatedPublicProfile.artist.stats.exhibitions, 9);
  assert.equal(updatedPublicProfile.artist.works.length, 2);
  assert.equal(updatedPublicProfile.artist.works[1].title.en, 'Added Artwork');
  assert.equal(updatedPublicProfile.artist.certificates.length, 1, 'approved certificate details should match the public counter');
  assert.equal(updatedPublicProfile.artist.certificates[0].title.en, 'Added Certificate');
  assert.equal(updatedPublicProfile.artist.interviews.length, 2, 'only the selected new interview joins the existing public item');
  assert.equal(updatedPublicProfile.artist.interviews.some((interview) => interview.title.en === 'Added Interview'), true);
  assert.equal(updatedPublicProfile.artist.interviews.some((interview) => interview.title.en === 'Unchecked Interview'), false);
  assert.equal(updatedPublicProfile.artist.stats.interviews, 2);
  assert.equal(updatedPublicProfile.artist.releases.length, 3, 'approved edit releases become public automatically');
  assert.equal(updatedPublicProfile.artist.releases.at(-1).type.en, 'Book');
  assert.equal(updatedPublicProfile.artist.releases.at(-1).title.en, 'Colors from Nature');
  assert.equal(updatedPublicProfile.artist.stats.releases, 3);
  assert.equal(updatedPublicProfile.artist.stats.achievements, 6, 'public releases and interviews count as achievements');
  assert.equal('fileUrl' in updatedPublicProfile.artist.certificates[0], false, 'certificate files are not published with metadata');
  assert.equal((await fetch(`${base}/api/public/media/${stagedWorkId}`)).status, 200, 'approved added artwork should be public');
  assert.equal((await fetch(`${base}/api/public/media/${stagedCertificateId}`)).status, 404, 'approved certificate files remain private');
  assert.equal(pendingDashboard.applications.find((item) => item.id === request.id).contact.email, 'artist@example.invalid');
  assert.deepEqual(updatedPublicProfile.artist.socials, [
    { platform: 'whatsapp', url: 'https://wa.me/48123456789' },
    { platform: 'email', url: 'mailto:public@example.org' },
    { platform: 'store', url: 'https://example.org/store' }
  ], 'an edit proposal cannot change the approved public email, WhatsApp, or social links');
  assert.equal((await fetch(`${base}/api/admin/dashboard`).then((response) => response.json())).pendingEdits.length, 0);

  const rejectChangeId = 'EDIT-TEST-REJECT01';
  assert.equal((await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-start', requestId: editLink.requestId, token: editLink.token, changeId: rejectChangeId, profile: { ...changedProfile, exhibitionCount: 12 }, worksCount: 0, certificatesCount: 0 })
  }).then((response) => response.json())).ok, true);
  assert.equal((await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-complete', requestId: editLink.requestId, token: editLink.token, changeId: rejectChangeId })
  }).then((response) => response.json())).ok, true);
  const rejectedEdit = await fetch(`${base}/api/admin/artist-edits/${encodeURIComponent(rejectChangeId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'reject' })
  }).then((response) => response.json());
  assert.equal(rejectedEdit.status, 'rejected');
  const afterRejectedEdit = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(afterRejectedEdit.artist.stats.exhibitions, 9, 'a rejected proposal must leave published data unchanged');
  assert.equal(afterRejectedEdit.artist.works.length, 2);

  const cancelChangeId = 'EDIT-TEST-MOCK-CANCEL01';
  const cancelAction = async (action, overrides = {}) => fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, requestId: editLink.requestId, token: editLink.token, changeId: cancelChangeId, ...overrides })
  }).then((response) => response.json());
  assert.equal((await cancelAction('artist-edit-start', { profile: { exhibitionCount: 11 }, worksCount: 0, certificatesCount: 0 })).ok, true);
  assert.equal((await cancelAction('artist-edit-cancel')).ok, false, 'uploading proposal cannot be withdrawn');
  assert.equal((await cancelAction('artist-edit-complete')).ok, true);
  assert.equal((await cancelAction('artist-edit-cancel', { token: 'bad' })).ok, false);
  assert.equal((await cancelAction('artist-edit-cancel')).status, 'cancelled');
  assert.equal((await cancelAction('artist-edit-cancel')).status, 'cancelled', 'withdrawal must be idempotent');
  assert.equal((await fetch(`${base}/api/admin/artist-edits/${cancelChangeId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'approve' })
  }).then((response) => response.json())).ok, false);
  assert.equal((await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json())).artist.stats.exhibitions, 9);

  const retryChangeId = 'EDIT-TEST-MOCK-RETRY01';
  assert.equal((await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-start', requestId: editLink.requestId, token: editLink.token, changeId: retryChangeId, profile: { exhibitionCount: 10 }, worksCount: 1, certificatesCount: 0 })
  }).then((response) => response.json())).ok, true);
  assert.equal((await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'artist-edit-append', requestId: editLink.requestId, token: editLink.token, changeId: retryChangeId, kind: 'works',
      items: [{
        index: 0, title: { ar: 'عمل إعادة المحاولة', en: 'Retry Work' }, year: '2026',
        medium: { ar: 'رسم', en: 'Drawing' }, description: { ar: '', en: '' },
        image: { name: 'retry-work.png', type: 'image/png', base64: newWorkImage.toString('base64') }
      }]
    })
  }).then((response) => response.json())).ok, true);
  assert.equal((await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-complete', requestId: editLink.requestId, token: editLink.token, changeId: retryChangeId })
  }).then((response) => response.json())).ok, true);
  const retryDashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const retryEditWork = retryDashboard.pendingEdits.find((edit) => edit.changeId === retryChangeId).works[0];
  const retryWorkId = retryEditWork.id;
  const retryWorkFileId = retryEditWork.file.id;
  const nativeStructuredClone = globalThis.structuredClone;
  let cloneCount = 0;
  globalThis.structuredClone = (value) => {
    cloneCount += 1;
    if (cloneCount === 2) {
      globalThis.structuredClone = nativeStructuredClone;
      throw new Error('simulated interruption after the mock artist row was staged');
    }
    return nativeStructuredClone(value);
  };
  let simulatedMockInterruption;
  try {
    app.store.reviewArtistEdit(retryChangeId, { decision: 'approve' });
  } catch (error) {
    simulatedMockInterruption = error;
  } finally {
    globalThis.structuredClone = nativeStructuredClone;
  }
  assert.match(simulatedMockInterruption?.message || '', /simulated interruption/, 'the mock should encounter a simulated mid-approval interruption');
  const interruptedMockDashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(interruptedMockDashboard.pendingEdits.find((edit) => edit.changeId === retryChangeId)?.status, 'approving');
  assert.equal((await fetch(`${base}/api/artist-edits`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'artist-edit-cancel', requestId: editLink.requestId, token: editLink.token, changeId: retryChangeId })
  }).then((response) => response.json())).ok, false, 'approval in progress cannot be withdrawn');
  const mockProfileDuringRetry = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(mockProfileDuringRetry.artist.stats.exhibitions, 9, 'mock approval interruptions must retain the previous public exhibition count');
  assert.equal(mockProfileDuringRetry.artist.works.length, 2, 'partially staged mock works must remain private');
  assert.equal((await fetch(`${base}/api/public/media/${retryWorkFileId}`)).status, 404, 'partially staged mock media must remain private');
  const recoveredMockApproval = await fetch(`${base}/api/admin/artist-edits/${encodeURIComponent(retryChangeId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'approve' })
  }).then((response) => response.json());
  assert.equal(recoveredMockApproval.ok, true, JSON.stringify(recoveredMockApproval));
  const recoveredMockProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(recoveredMockProfile.artist.stats.exhibitions, 10);
  assert.equal(recoveredMockProfile.artist.works.length, 3, 'retry must publish the staged mock work exactly once');
  assert.equal(recoveredMockProfile.artist.works.filter((work) => work.id === retryWorkId).length, 1);
  assert.equal((await fetch(`${base}/api/public/media/${retryWorkFileId}`)).status, 200);
  const recoveredMockRequest = (await fetch(`${base}/api/admin/dashboard`).then((response) => response.json()))
    .applications.find((item) => item.id === request.id);
  assert.equal(recoveredMockRequest.works.filter((work) => work.file.id === retryWorkFileId).length, 1, 'the application request must not receive a duplicate work on retry');

  const disabled = await fetch(`${base}/api/admin/artists/${encodeURIComponent(approved.artist.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false })
  }).then((response) => response.json());
  assert.equal(disabled.artist.active, false);
  assert.equal((await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`)).status, 404, 'disabled card should hide its public profile');

  const largeSubmitted = await fetch(`${base}/api/applications`, {
    method: 'POST', body: applicationForm({ workCount: 501, certificateCount: 501, interviewCount: 2 }), headers: { Accept: 'application/json' }
  });
  const largeResult = await largeSubmitted.json();
  assert.equal(largeSubmitted.status, 201, JSON.stringify(largeResult));
  const largeDashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const largeRequest = largeDashboard.applications.find((item) => item.id === largeResult.applicationId);
  assert.equal(largeRequest.works.length, 501, 'the development server should retain more than 500 works');
  assert.equal(largeRequest.certificates.length, 501, 'the development server should retain more than 500 certificates');
  assert.equal(largeRequest.interviews.length, 2, 'the development server should retain optional interview links');
  const largeApproval = await fetch(`${base}/api/admin/applications/${encodeURIComponent(largeRequest.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'approve', cardNumber: 'CARD-TEST-02',
      publishWorkIds: largeRequest.works.map((work) => work.id),
      publishCertificateIds: largeRequest.certificates.map((certificate) => certificate.id),
      publishInterviewIds: []
    })
  }).then((response) => response.json());
  assert.equal(largeApproval.ok, true);
  const largePublicProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(largeApproval.artist.id)}`).then((response) => response.json());
  assert.equal(largePublicProfile.artist.works.length, 501, 'publishing should retain more than 500 artworks');
  assert.equal(largePublicProfile.artist.certificates.length, 501, 'publishing should retain more than 500 certificates');
  assert.equal(largePublicProfile.artist.interviews.length, 0, 'an empty interview selection keeps every link private');
  assert.deepEqual(largePublicProfile.artist.stats, { works: 501, achievements: 501, certificates: 501, interviews: 0, releases: 0, exhibitions: 3 });

  const invalidInterviewCount = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ interviewCount: 501 }) });
  assert.equal(invalidInterviewCount.status, 400, 'the server must enforce the 500-interview cap');
  const invalidCount = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ exhibitionCount: -1 }) });
  assert.equal(invalidCount.status, 400, 'exhibition counts cannot be negative');
  const invalid = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ filename: 'not-an-image.png', bytes: Buffer.from('not an image') }) });
  assert.equal(invalid.status, 400, 'uploads are checked by their file signature');
  const afterInvalid = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(afterInvalid.applications.filter((item) => item.status === 'pending').length, 0, 'invalid upload must not create an application');
  console.log('OK mock submissions, large artwork/certificate lists, private contact fields, upload validation, approval recovery without duplicates, QR profile IDs, and card deactivation');
} finally {
  app.server.close();
  await once(app.server, 'close');
}
