import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createPortalServer } from './dev-server.mjs';
import { createMockStore, mockSeed } from './mock-store.mjs';
import { pickText } from '../assets/js/i18n.js';
import { demoProfile } from '../assets/js/demo-profile.js';
import { addOneCalendarYear } from '../assets/js/artist-validity.js';
import { mapPendingArtistEdits, mapSheetData, toSheetStatus } from '../assets/js/sheets-admin.js';

const expiredFixture = structuredClone(mockSeed);
const expiredFixtureArtist = expiredFixture.artists[0];
expiredFixtureArtist.expiresAt = '2000-01-01';
expiredFixtureArtist.works[0].file.id = 'expired-demo-public-file';
const expiredFixtureStore = createMockStore(expiredFixture);
assert.equal(expiredFixtureStore.getPublicProfile(expiredFixtureArtist.id), null, 'the mock backend hides expired artist profiles');
assert.equal(expiredFixtureStore.isPublicFile('expired-demo-public-file'), false, 'the mock backend also stops serving expired profile media');
const renewedFixture = structuredClone(expiredFixture);
renewedFixture.artists[0].expiresAt = '2099-12-31';
const renewedFixtureStore = createMockStore(renewedFixture);
assert.ok(renewedFixtureStore.getPublicProfile(renewedFixture.artists[0].cardNumber), 'a renewed mock profile returns when its expiry moves into the future');
assert.equal(renewedFixtureStore.isPublicFile('expired-demo-public-file'), true, 'renewal republishes media without recreating the artist record');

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

const systemTestSeed = structuredClone(mockSeed);
systemTestSeed.artists[0].expiresAt = '2099-12-31T00:00:00.000Z';
const app = createPortalServer({ store: createMockStore(systemTestSeed) });
app.server.listen(0, '127.0.0.1');
await once(app.server, 'listening');
const address = app.server.address();
const base = `http://127.0.0.1:${address.port}`;

function applicationForm({
  filename = 'work.png',
  bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  mime = 'image/png',
  exhibitionCount = 3,
  workCount = 2,
  certificateCount = 1,
  interviewCount = 0,
  releaseCount = 0,
  releaseItems: releaseItemsOverride = null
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
      socials: [{ platform: 'store', url: 'https://example.org/store' }],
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
  for (const route of ['/', '/apply/', '/apply/?mode=ad', '/artist-access/', '/admin/', '/profile/?id=AM-ARTIST-2026-0001', '/profile/?id=AM-AP-0001', '/profile/?id=AM-ARTIST-2026-0001&lang=ar&mode=ad', '/assets/demo/work-01.svg', '/assets/icons/artist-at-work.svg?v=20261209bb']) {
    const response = await fetch(`${base}${route}`);
    assert.equal(response.status, 200, `${route} should serve`);
    assert.ok(response.headers.get('content-security-policy'));
    assert.equal(response.headers.get('x-frame-options'), null, 'preview pages must be embeddable in Arena');
    assert.doesNotMatch(response.headers.get('content-security-policy') || '', /frame-ancestors/i, 'CSP must not block the Arena preview frame');
    console.log(`OK ${route}`);
  }
  const homeHtml = await fetch(`${base}/`).then((response) => response.text());
  const cardArtResponse = await fetch(`${base}/assets/brand/artist-card-art.jpg`);
  const profileHtml = await fetch(`${base}/profile/`).then((response) => response.text());
  const profileScript = await fetch(`${base}/profile/profile.js`).then((response) => response.text());
  const profileStyles = await fetch(`${base}/profile/profile.css`).then((response) => response.text());
  const applyHtml = await fetch(`${base}/apply/`).then((response) => response.text());
  const accessHtml = await fetch(`${base}/artist-access/`).then((response) => response.text());
  const accessScript = await fetch(`${base}/artist-access/access.js`).then((response) => response.text());
  const accessStyles = await fetch(`${base}/artist-access/access.css`).then((response) => response.text());
  const adminHtml = await fetch(`${base}/admin/`).then((response) => response.text());
  const sheetsConfig = await fetch(`${base}/assets/js/sheets-config.js`).then((response) => response.text());
  const applyScript = await fetch(`${base}/apply/apply.js`).then((response) => response.text());
  const translationScript = await fetch(`${base}/assets/js/translation.js`).then((response) => response.text());
  const sheetsSubmit = await fetch(`${base}/assets/js/sheets-submit.js`).then((response) => response.text());
  const sheetsPublic = await fetch(`${base}/assets/js/sheets-public.js`).then((response) => response.text());
  const adminScript = await fetch(`${base}/admin/admin.js`).then((response) => response.text());
  const appsScript = await readFile(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
  const artistIcon = await readFile(new URL('../assets/icons/artist-at-work.svg', import.meta.url), 'utf8');
  const homePreviewScript = await readFile(new URL('../assets/js/home-preview.js', import.meta.url), 'utf8');
  const baseStyles = await fetch(`${base}/styles.css`).then((response) => response.text());
  const adminStyles = await fetch(`${base}/admin/admin.css`).then((response) => response.text());
  const applyStyles = await fetch(`${base}/apply/apply.css`).then((response) => response.text());
  assert.equal(cardArtResponse.status, 200, 'the supplied card artwork should be served');
  assert.match(cardArtResponse.headers.get('content-type') || '', /^image\/jpeg/, 'the card artwork should retain its JPEG format');
  assert.ok((await cardArtResponse.arrayBuffer()).byteLength > 1000, 'the served card artwork should not be empty');
  assert.match(artistIcon, /<title id="artist-icon-title">Artist with palette and brush<\/title>/, 'the bundled artist icon should have an accessible title');
  assert.match(artistIcon, /Font Awesome Free 6\.7\.2.*CC BY 4\.0/, 'the artist icon should retain its Font Awesome attribution and license');
  assert.match(homeHtml, /<h1>أصدر<br \/><em>جوازك الفني<\/em><\/h1>/, 'the homepage headline should say “Issue your art passport”');
  assert.doesNotMatch(homeHtml, /href=["']admin\//, 'the public homepage should not expose an admin navigation link');
  assert.ok(applyHtml.indexOf('id="interviews-title"') < applyHtml.indexOf('id="releases-title"'), 'releases should follow interviews in the artist form');
  assert.ok(applyHtml.indexOf('id="releases-title"') < applyHtml.indexOf('id="contact-title"'), 'releases should appear before contact details');
  assert.doesNotMatch(profileScript, /profile-source-note|privacyTitle|privacyText/, 'privacy information belongs on the application form, not the scanned profile');
  assert.ok(profileScript.indexOf('aria-labelledby="certificates-heading"') < profileScript.indexOf('profile-interviews" aria-labelledby'), 'media appearances should follow certificates');
  assert.ok(profileScript.indexOf('profile-interviews" aria-labelledby') < profileScript.indexOf('profile-releases" aria-labelledby'), 'artist releases should follow interviews');
  assert.ok(profileScript.indexOf('profile-releases" aria-labelledby') < profileScript.indexOf('class="profile-socials"'), 'artist releases should appear before public contact links');
  assert.match(profileScript, /function renderRelease\(release\)/, 'the public artist page should render release details and optional links');
  assert.match(homeHtml, /class="home-preview-art-image" src="assets\/brand\/artist-card-art\.jpg"/, 'the homepage card should use the supplied artwork');
  assert.match(homeHtml, /class="home-preview-serial"><bdi dir="ltr">AM-AP-0001<\/bdi>/, 'the card should show only its new serial number');
  assert.doesNotMatch(homeHtml, /BM-2026-0001/, 'the homepage sample should no longer display the legacy ID');
  assert.ok(homeHtml.includes('href="profile/?id=AM-AP-0001"'), 'homepage profile links should use the public card ID');
  assert.ok(homePreviewScript.includes('profile/?id=AM-AP-0001'), 'the homepage QR code should encode the public card ID');
  assert.doesNotMatch(homeHtml, /home-preview-(?:card|top|body|copy|qr|mark|live|kicker)|data-preview-qr|فنان تجريبي|فن تجريدي/, 'the card should have no surrounding UI, QR code, or artist details');
  assert.match(baseStyles, /\.home-preview-art \{[^}]*aspect-ratio: 752 \/ 416;/, 'the card image should preserve the supplied landscape ratio');
  assert.match(baseStyles, /\.home-preview-art \{[^}]*border-radius: 0;/, 'the artwork should not be wrapped in a rounded outer box');
  assert.match(baseStyles, /\.home-preview-serial \{[^}]*right: 14px;/, 'the serial number should sit at the card’s right corner');
  assert.match(profileHtml, /assets\/brand\/basamat-mark\.png/, 'the artist page should show the brand mark');
  assert.doesNotMatch(profileHtml, /href=["']\/apply\//i, 'scanning a card must not show the join-artist application');
  assert.doesNotMatch(profileHtml, /<small>\s*ملف الفنان\s*<\/small>/, 'remove the generic label under the brand title');
  assert.match(profileHtml, /profile\.css\?v=20261209bg/);
  assert.match(profileHtml, /profile\.js\?v=20261209bf/);
  for (const html of [homeHtml, applyHtml, adminHtml, profileHtml]) {
    assert.match(html, /static-api\.js\?v=20261209an/, 'every page should load the updated static ID generator');
  }
  assert.match(profileHtml, /data-validity-label[^>]*data-i18n="validityLabel">Ext\./);
  assert.match(profileHtml, /data-validity-date[^>]*dir="auto"/);
  assert.doesNotMatch(profileHtml, /data-cover-year/);
  assert.match(profileHtml, /sheets-config\.js\?v=20261209al/);
  assert.match(profileScript, /sheets-public\.js\?v=20261209aq/, 'the public profile must load the updated Sheets mapper');
  assert.match(profileScript, /demo-profile\.js\?v=20261209bc/, 'the public profile should load the updated instructional demo');
  assert.match(profileScript, /artist-validity\.js\?v=20261209ak/, 'the profile should load the shared ISO expiry date formatter');
  assert.match(profileScript, /const requestedId = profileParams\.get\('id'\) \|\| 'AM-AP-0001'/, 'the public demo should default to its new AM-AP card ID');
  assert.match(profileScript, /dateLabel\.textContent = formatArtistExpiry\(expiry\)/, 'expiry dates should use one fixed format in both languages');
  assert.match(profileScript, /dateLabel\.dir = 'ltr'/, 'the shared numeric expiry date should remain left-to-right in Arabic');
  assert.equal((profileScript.match(/validUntil: 'Ext\.'/g) || []).length, 2, 'the compact expiry label should be the same in both languages');
  assert.equal((profileScript.match(/validityLabel: 'Ext\.'/g) || []).length, 2, 'the compact expiry label should also remain when no date is set');
  assert.match(profileScript, /const siteBaseUrl = new URL\('\.\.\/', import\.meta\.url\);/, 'profile assets should resolve relative to the deployed site base');
  assert.match(profileScript, /artistPortraitFallbackUrl = new URL\('assets\/icons\/artist-at-work\.svg\?v=20261209bb', siteBaseUrl\)\.href/, 'profiles without a photo should show the artist icon');
  assert.match(profileScript, /const isAdMode = profileParams\.get\('mode'\) === 'ad'/, 'the artist profile should support an ad-only share link');
  assert.match(profileScript, /profileParams\.get\('id'\)/, 'the ad link should retain the requested artist profile');
  assert.doesNotMatch(profileScript, /basamat-mark\.png/, 'the brand mark should not replace a missing artist portrait');
  assert.match(profileScript, /new URL\(value\.slice\(1\), siteBaseUrl\)\.href/, 'root-relative profile assets should work on project Pages URLs');
  const pagesProjectBase = new URL('../', 'https://artmarksksa.github.io/pass/profile/profile.js');
  assert.equal(new URL('assets/icons/artist-at-work.svg?v=20261209bb', pagesProjectBase).href, 'https://artmarksksa.github.io/pass/assets/icons/artist-at-work.svg?v=20261209bb', 'the demo artist icon should stay inside the GitHub Pages project path');
  assert.ok(profileScript.includes("value.startsWith('/assets/icons/')"), 'the public profile should permit the bundled artist icon');
  assert.ok(adminScript.includes("url.startsWith('/assets/icons/')"), 'admin previews should permit the bundled artist icon');
  assert.match(applyHtml, /apply\.css\?v=20261209bf/);
  assert.match(applyHtml, /apply\.js\?v=20261209az/);
  assert.match(applyHtml, /data-i18n="viewSample">نموذج<\/a>/, 'the application sample link should be labeled as a model');
  assert.match(applyScript, /viewSample: 'نموذج'/);
  assert.match(applyScript, /viewSample: 'Sample'/);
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
  assert.match(applyScript, /sheets-submit\.js\?v=20261209aq/, 'the application must bypass stale cached submission code');
  assert.match(applyScript, /sheets-public\.js\?v=20261209aq/, 'the application must load current Sheets capabilities');
  assert.match(sheetsSubmit, /sheets-public\.js\?v=20261209aq/, 'submission code must use the current capability mapper');
  assert.match(applyHtml, /href="\.\.\/artist-access\/"/);
  assert.match(applyScript, /artistAccess: 'Already approved\? Return to your profile'/);
  assert.match(accessHtml, /name="email" type="email"/);
  assert.match(accessHtml, /name="referrer" content="no-referrer"/);
  assert.match(accessHtml, /name="robots" content="noindex, nofollow"/);
  assert.match(accessHtml, /sheets-config\.js\?v=20261209am/);
  assert.match(accessHtml, /access\.js\?v=20261209a/);
  assert.match(accessScript, /artist-login-request/);
  assert.match(accessScript, /artist-login-redeem/);
  assert.match(accessScript, /Number\(capabilities\.artistLogin\) !== 1/);
  assert.match(accessScript, /Number\(capabilities\.artistEditSessions\) !== 1/);
  assert.match(accessScript, /history\.replaceState/);
  assert.match(accessScript, /sessionStorage\.setItem\(sessionKey/);
  assert.match(accessStyles, /\.access-profile/);
  assert.match(applyHtml, /name="referrer" content="no-referrer"/);
  assert.match(applyHtml, /apply\.css\?v=20261209bf/);
  assert.match(applyHtml, /sheets-config\.js\?v=20261209al/);
  assert.match(adminHtml, /admin\.js\?v=20261209ax/);
  assert.match(applyScript, /translateMissingDrafts/);
  assert.match(applyScript, /artistEditSession/);
  assert.match(applyScript, /form\.querySelector\('\.contact-section'\)\?\.setAttribute\('hidden', ''\)/, 'artist edit mode should not show irrelevant contact inputs');
  assert.match(applyScript, /searchParams\.delete\('token'\)/, 'the artist edit token should be removed from the address bar');
  assert.match(applyScript, /if \(invalidLink\) clearArtistEditSession\(\)/, 'invalid artist links should clear their stale session token');
  assert.match(applyScript, /بعد الموافقة ستظهر صفحة ملفك/);
  assert.match(applyHtml, /data-i18n="translationNotice"/);
  assert.match(applyStyles, /\.translation-disclosure/);
  assert.match(profileScript, /translateProfileContent/);
  assert.match(adminScript, /translateAdminContent/);
  assert.match(adminScript, /إعادة محاولة الاعتماد/, 'an interrupted approval should have an explicit retry action');
  assert.match(adminScript, /اعتماد غير مكتمل/, 'the admin UI should disclose an interrupted approval state');
  assert.match(adminScript, /تبقى المقابلات خاصة حتى الاعتماد/, 'artist edits should require explicit interview-publication choices');
  assert.match(adminScript, /ستظهر جميع الإصدارات الجديدة في الملف العام عند اعتماد التعديل/, 'all artist-edit releases should be described as public after approval');
  assert.match(adminScript, /إصدارات الفنان \(\$\{releaseItems\.length\}\)/, 'the admin should show submitted releases for review');
  assert.match(adminScript, /renderReviewItem\(item, 'interview', index, \{ publishable: app\.status !== 'approved' \}\)/, 'approved interviews should no longer show inert publication checkboxes');
  assert.match(adminScript, /const pendingEditsForApp = state\.pendingEdits\.filter\(\(edit\) => edit\.requestId === app\.id\)/, 'an artist proposal must only render inside its own request details');
  assert.match(translationScript, /translateMissingBilingualFields/);
  assert.match(translationScript, /MAX_TRANSLATION_URL_LENGTH = 1800/);
  assert.match(sheetsConfig, /AKfycby1TJq-MDm3oI1EXfI8FlWkjfMkCTX1pSfz-E3TPjDdk5tszi_KpXxZxWHthgR8y8Jg/);
  assert.match(sheetsConfig, /SHEETS_TRANSLATION_URL = liveSheetsUrl/);
  assert.match(applyScript, /clearTranslationCacheForText/);
  assert.match(applyHtml, /name="displayNameAr"[^>]*required/);
  assert.match(applyHtml, /name="displayNameEn"/);
  assert.match(applyScript, /displayName: \{\s*ar: form\.elements\.namedItem\('displayNameAr'\)/);
  assert.doesNotMatch(profileScript, /href=["']\/apply\//i, 'the rendered artist profile must not link to the application');
  assert.doesNotMatch(profileScript, /تقديم فنان|طلب انضمام فنان/, 'the scanned profile is focused on the artist');
  assert.doesNotMatch(profileScript, /اعتماد وخصوصية|هذا الملف والملفات الظاهرة فيه منشورة بعد مراجعة الإدارة/, 'the scanned profile must not show the application privacy note');
  assert.match(profileScript, /artist-portrait/, 'the scanned profile should open with the artist photo or logo');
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
  assert.match(applyStyles, /\.section-heading \{[^}]*border-bottom: 1px solid var\(--line\);/, 'application section heading dividers should remain unchanged');
  assert.match(applyStyles, /\.repeat-card-heading strong \{[^}]*font-size: 17px;/, 'repeated item numbers should be easy to scan');
  assert.match(applyStyles, /\.work-card-form \.repeat-card-heading strong, \.certificate-card-form \.repeat-card-heading strong \{[^}]*border-inline-start: 1px solid var\(--line\);/, 'work and certificate item labels should not have the green side accent');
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
  assert.doesNotMatch(profileStyles, /\.profile-topbar \{[^}]*border-bottom/, 'the header must not have a full-width divider');
  assert.match(profileStyles, /\.artwork-preview-image \{[^}]*object-fit: contain;/, 'the preview should show the entire artwork without cropping');
  assert.match(profileStyles, /\.work-preview-trigger/, 'artwork previews should be reachable using a keyboard');
  assert.doesNotMatch(profileScript, /aboutKicker|عن الفنان|About the artist/, 'the scanned profile should begin with the artist name, not an about label');
  assert.match(profileStyles, /\.profile-thanks h2 \{ order: -1; width: 100%; font-size: 16px; line-height: 1\.4; text-align: center; \}/, 'on mobile, the closing thanks should be small and centered');
  assert.match(profileStyles, /grid-template-areas: "platform brand gallery" "mark mark mark" "legal legal legal"/, 'the mobile footer should center the brand between the two QR codes');
  assert.ok(profileScript.indexOf('profile-bio') < profileScript.indexOf('profile-specialty'), 'the bio should come before the specialty on the scanned page');
  assert.match(applyScript, /artist: '<img class="upload-artist-icon" src="\.\.\/assets\/icons\/artist-at-work\.svg\?v=20261209ay"/, 'the application form should load the downloaded artist icon in its photo upload control');
  assert.match(applyScript, /const isAdMode = editParams\.get\('mode'\) === 'ad'/, 'the dedicated share link should activate ad-only mode');
  assert.match(applyScript, /document\.body\.classList\.add\('ad-mode'\)/, 'ad-only mode should use its own page styling');
  assert.match(applyScript, /brand\.removeAttribute\('href'\)/, 'the logo should not navigate home from the ad link');
  assert.match(applyStyles, /body\.ad-mode \.apply-header \.header-link/);
  assert.match(applyStyles, /body\.ad-mode \.artist-access-link/);
  assert.match(applyScript, /const iconKey = kind === 'certificate' \? 'file' : kind === 'profile' \? 'artist' : 'image';/, 'the artist icon should be used for profile photos while work uploads keep the image icon');
  assert.match(applyStyles, /\.upload-artist-icon \{[^}]*object-fit: contain;/, 'the artist icon should keep its proportions in the application form');
  assert.match(baseStyles, /\.brand img \{ width: 60px; height: 74px; object-fit: contain; \}/, 'all site headers should show the larger brand mark');
  assert.match(profileStyles, /\.artist-portrait > img\[src\*="artist-at-work\.svg"\] \{[^}]*object-fit: contain;/, 'the square artist icon should not be cropped on the sample profile');
  assert.match(applyScript, /profile-image/, 'the application form should upload an artist photo or logo');
  assert.match(applyHtml, /name="social-store"[^>]*type="url"/, 'the artist contact form should collect an online-store URL');
  assert.match(applyScript, /socials: \['instagram'.*'website', 'store'\]/, 'the online-store URL should be submitted with the artist contact links');
  assert.match(profileScript, /socialStore: 'المتجر الإلكتروني'/, 'public profiles should label online-store links');
  assert.match(adminScript, /store: 'المتجر الإلكتروني'/, 'admin review should identify online-store links');
  assert.match(applyScript, /const maxWorks = 500/);
  assert.match(applyScript, /const maxCertificates = 500/);
  assert.match(applyHtml, /حتى 500 عمل/);
  assert.match(applyHtml, /الحد الأقصى 500 شهادة/);
  assert.match(applyHtml, /name="exhibitionCount" type="number" min="0"/, 'the application form should collect an independent exhibition count');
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
  assert.match(appsScript, /MAX_ITEMS_PER_TYPE = 500/);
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
  assert.doesNotMatch(profileStyles, /border-inline-start/, 'the privacy note must not use a side line');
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
  const approvedSheetRequest = mapSheetData({
    requests: [{
      'رقم الطلب': 'REQ-TEST-001', 'الحالة': 'معتمد', 'رقم البطاقة': 'BM-2026-0001', 'عدد المعارض': '6'
    }],
    interviews: [{
      'رقم الطلب': 'REQ-TEST-001', 'ترتيب المقابلة': '1', 'معرف المقابلة': 'REQ-TEST-001-INTERVIEW-001',
      'العنوان (عربي)': 'حوار فني', 'العنوان (إنجليزي)': 'Artist Interview',
      'الرابط': 'https://example.org/interview', 'النشر للعامة': 'نعم'
    }],
    releases: [{
      'رقم الطلب': 'REQ-TEST-001', 'ترتيب الإصدار': '1', 'معرف الإصدار': 'REQ-TEST-001-RELEASE-001',
      'النوع (عربي)': 'برنامج فني', 'النوع (إنجليزي)': 'Art program',
      'العنوان (عربي)': 'مختبر الألوان', 'العنوان (إنجليزي)': 'Color Lab',
      'الوصف (عربي)': 'برنامج تجريبي', 'الوصف (إنجليزي)': 'A sample program',
      'الرابط': 'https://example.org/releases/color-lab', 'النشر للعامة': 'نعم'
    }]
  })[0];
  assert.equal(approvedSheetRequest.status, 'approved');
  assert.equal(approvedSheetRequest.cardNumber, 'BM-2026-0001');
  assert.equal(approvedSheetRequest.profile.exhibitionCount, 6);
  assert.deepEqual(approvedSheetRequest.interviews, [{
    id: 'REQ-TEST-001-INTERVIEW-001', title: { ar: 'حوار فني', en: 'Artist Interview' },
    url: 'https://example.org/interview', public: true
  }], 'the admin mapper should preserve ordered interview IDs and their saved publication state');
  assert.deepEqual(approvedSheetRequest.releases, [{
    id: 'REQ-TEST-001-RELEASE-001', type: { ar: 'برنامج فني', en: 'Art program' },
    title: { ar: 'مختبر الألوان', en: 'Color Lab' }, description: { ar: 'برنامج تجريبي', en: 'A sample program' },
    url: 'https://example.org/releases/color-lab', public: true
  }], 'the admin mapper should preserve request releases and their public state');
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
      'الوصف (عربي)': 'برنامج تجريبي', 'الوصف (إنجليزي)': 'A sample program',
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
    title: { ar: 'مختبر الألوان', en: 'Color Lab' }, description: { ar: 'برنامج تجريبي', en: 'A sample program' },
    url: 'https://example.org/releases/color-lab'
  }], 'the admin mapper should include staged artist-edit releases');
  assert.equal((await fetch(`${base}/data/demo-registry.json`)).status, 404, 'the mock store must not be served as a static file');

  const seed = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(seed.ok, true);
  assert.ok(seed.applications.some((item) => item.id === 'REQ-DEMO-001'));
  assert.equal(seed.artists.length, 1);

  const publicResponse = await fetch(`${base}/api/public-profile?id=AM-ARTIST-2026-0001`);
  const publicData = await publicResponse.json();
  assert.equal(publicResponse.status, 200);
  assert.equal(pickText(publicData.artist.displayName, 'ar'), 'فنان تجريبي');
  assert.equal(pickText(publicData.artist.displayName, 'en'), 'Demo Artist');
  assert.equal(publicData.artist.cardNumber, 'AM-AP-0001');
  const publicByCardNumber = await fetch(`${base}/api/public-profile?id=AM-AP-0001`).then((response) => response.json());
  assert.equal(publicByCardNumber.artist.id, publicData.artist.id, 'the new public AM-AP number should resolve to the profile');
  assert.equal(pickText(publicData.artist.works[0].title, 'en'), 'Layers of Light');
  assert.equal('contact' in publicData.artist, false, 'private contact data must not reach the public profile');
  assert.equal('email' in publicData.artist, false);
  assert.equal(publicData.artist.works.length, 10, 'the demo passport should provide ten sample artworks');
  assert.equal(publicData.artist.certificates.length, 10, 'the demo passport should provide ten sample certificates');
  assert.equal(publicData.artist.interviews.length, 10, 'the demo passport should provide ten sample interviews');
  assert.equal(publicData.artist.interviews[0].title.en, 'A conversation about art and natural materials');
  assert.equal(publicData.artist.releases.length, 10, 'the demo passport should provide ten sample releases');
  assert.equal(publicData.artist.releases[0].title.en, 'Natural Color Lab');
  assert.equal(publicData.artist.socials.length, 4, 'the demo passport should show exactly four contact links');
  assert.deepEqual(publicData.artist.socials.map((item) => item.platform), ['instagram', 'x', 'website', 'store'], 'the sample links should include the store');
  assert.equal(publicData.artist.socials.some((item) => item.platform === 'store' && item.url === 'https://example.com/store/demo-artist'), true, 'the demo preview should display the online-store link');
  assert.deepEqual(demoProfile.socials, publicData.artist.socials, 'the static demo should mirror the mock server sample links');
  assert.equal(demoProfile.cardNumber, publicData.artist.cardNumber, 'the static demo should use the same public card ID as the mock server');
  assert.deepEqual(demoProfile.bio, publicData.artist.bio, 'the static demo and mock server should use matching instructional copy');
  assert.deepEqual(publicData.artist.stats, { works: 10, achievements: 30, certificates: 10, interviews: 10, releases: 10, exhibitions: 10 });
  assert.deepEqual(demoProfile.stats, publicData.artist.stats, 'the static demo should mirror the mock server demo counts');
  for (const kind of ['works', 'certificates', 'interviews', 'releases']) {
    assert.equal(demoProfile[kind].length, 10, `the static demo should include ten ${kind}`);
  }
  assert.match(publicData.artist.imageUrl, /^\/assets\/icons\/artist-at-work\.svg(?:\?.*)?$/, 'the public profile should expose the artist photo or logo');
  assert.equal((await fetch(`${base}/api/public-profile?id=unknown`)).status, 404);

  const invalidRelease = await fetch(`${base}/api/applications`, {
    method: 'POST', body: applicationForm({ releaseItems: [{
      type: { ar: 'برنامج فني', en: 'Art program' },
      title: { ar: 'مختبر الألوان', en: 'Color Lab' },
      description: { ar: 'وصف تجريبي', en: 'A sample description' },
      url: 'http://example.org/not-secure'
    }] }), headers: { Accept: 'application/json' }
  });
  assert.equal(invalidRelease.status, 400, 'release links must use HTTPS when supplied');

  const submitted = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ interviewCount: 2, releaseCount: 2 }), headers: { Accept: 'application/json' } });
  const submittedResult = await submitted.json();
  assert.equal(submitted.status, 201, JSON.stringify(submittedResult));
  assert.match(submittedResult.applicationId, /^REQ-\d{4}-\d{4}$/);

  const dashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const request = dashboard.applications.find((item) => item.id === submittedResult.applicationId);
  assert.ok(request);
  assert.equal(request.contact.email, 'artist@example.invalid');
  assert.deepEqual(request.profile.displayName, { ar: 'فنانة اختبار', en: 'Test Artist' });
  assert.deepEqual(request.profile.socials, [{ platform: 'store', url: 'https://example.org/store' }], 'the submitted online-store link should be saved in the artist application');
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
    body: JSON.stringify({ action: 'approve', cardNumber: 'AM-AP-0001', publishWorkIds: [request.works[0].id], publishCertificateIds: [] })
  });
  assert.equal(duplicateCard.status, 409, 'an issued card number cannot be reused');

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
  assert.deepEqual(approvedProfile.artist.socials, [{ platform: 'store', url: 'https://example.org/store' }], 'the approved profile should publish its online-store link');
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
  assert.match(approvedProfile.artist.imageUrl, /^\/api\/public\/media\//, 'the approved artist photo or logo should be public');
  const publicFile = await fetch(`${base}/api/public/media/${workFileId}`);
  assert.equal(publicFile.status, 200, 'approved work file should be public');
  const portraitFileId = approvedProfile.artist.imageUrl.split('/').pop();
  assert.equal((await fetch(`${base}/api/public/media/${portraitFileId}`)).status, 200, 'the artist photo or logo should be publicly readable');
  assert.equal((await fetch(`${base}/api/public/media/${unpublishedWorkFileId}`)).status, 404, 'unchecked work file must remain private');
  assert.equal((await fetch(`${base}/api/public/media/${certificateFileId}`)).status, 404, 'unpublished certificate must remain private');
  assert.equal((await fetch(`${base}/api/admin/media/${unpublishedWorkFileId}`)).status, 200, 'admin can still review an unchecked work');
  assert.equal((await fetch(`${base}/api/admin/media/${certificateFileId}`)).status, 200, 'admin can still review the certificate');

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
  assert.equal(editor.counts.works, 2, 'the editor should count stored artworks toward the 500-item limit');
  assert.equal(editor.limits.maxNewWorks, 498);
  assert.equal(editor.counts.interviews, 2, 'private links count toward the interview limit');
  assert.equal(editor.limits.maxNewInterviews, 498);
  assert.equal(editor.counts.releases, 2, 'the artist editor counts published releases toward its limit');
  assert.equal(editor.limits.maxNewReleases, 498);
  assert.equal('contact' in editor, false, 'the artist editor must not expose private contact details');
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
  assert.deepEqual(updatedPublicProfile.artist.socials, [{ platform: 'store', url: 'https://example.org/store' }], 'an edit proposal cannot change public contact links');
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
    method: 'POST', body: applicationForm({ workCount: 500, certificateCount: 500, interviewCount: 2 }), headers: { Accept: 'application/json' }
  });
  const largeResult = await largeSubmitted.json();
  assert.equal(largeSubmitted.status, 201, JSON.stringify(largeResult));
  const largeDashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const largeRequest = largeDashboard.applications.find((item) => item.id === largeResult.applicationId);
  assert.equal(largeRequest.works.length, 500, 'the development server should retain 500 works');
  assert.equal(largeRequest.certificates.length, 500, 'the development server should retain 500 certificates');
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
  assert.equal(largePublicProfile.artist.works.length, 500, 'publishing should retain 500 artworks');
  assert.equal(largePublicProfile.artist.certificates.length, 500, 'publishing should retain 500 certificates');
  assert.equal(largePublicProfile.artist.interviews.length, 0, 'an empty interview selection keeps every link private');
  assert.deepEqual(largePublicProfile.artist.stats, { works: 500, achievements: 500, certificates: 500, interviews: 0, releases: 0, exhibitions: 3 });

  const invalidInterviewCount = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ interviewCount: 501 }) });
  assert.equal(invalidInterviewCount.status, 400, 'the server must enforce the 500-interview cap');
  const invalidCount = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ exhibitionCount: -1 }) });
  assert.equal(invalidCount.status, 400, 'exhibition counts cannot be negative');
  const invalid = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ filename: 'not-an-image.png', bytes: Buffer.from('not an image') }) });
  assert.equal(invalid.status, 400, 'uploads are checked by their file signature');
  const afterInvalid = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(afterInvalid.applications.filter((item) => item.status === 'pending').length, 1, 'invalid upload must not create an application');
  console.log('OK mock submissions, large artwork/certificate lists, private contact fields, upload validation, approval recovery without duplicates, QR profile IDs, and card deactivation');
} finally {
  app.server.close();
  await once(app.server, 'close');
}
