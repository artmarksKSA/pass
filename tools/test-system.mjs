import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createPortalServer } from './dev-server.mjs';
import { pickText } from '../assets/js/i18n.js';
import { mapSheetData, toSheetStatus } from '../assets/js/sheets-admin.js';

const app = createPortalServer();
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
  certificateCount = 1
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
  body.append('payload', JSON.stringify({
    profile: {
      displayName: { ar: 'فنانة اختبار', en: 'Test Artist' },
      city: { ar: 'الرياض', en: 'Riyadh' },
      specialty: { ar: 'رسم معاصر', en: 'Contemporary Drawing' },
      bio: { ar: 'نبذة اختبارية قصيرة.', en: 'A short test bio.' },
      exhibitionCount,
      portfolioUrl: 'https://example.org/artist',
      imageField: 'profile-image'
    },
    contact: { email: 'artist@example.invalid', phone: '+966 50 123 4567' },
    works,
    certificates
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
  for (const route of ['/', '/apply/', '/admin/', '/profile/?id=AM-ARTIST-2026-0001', '/assets/demo/work-01.svg']) {
    const response = await fetch(`${base}${route}`);
    assert.equal(response.status, 200, `${route} should serve`);
    assert.ok(response.headers.get('content-security-policy'));
    assert.equal(response.headers.get('x-frame-options'), null, 'preview pages must be embeddable in Arena');
    assert.doesNotMatch(response.headers.get('content-security-policy') || '', /frame-ancestors/i, 'CSP must not block the Arena preview frame');
    console.log(`OK ${route}`);
  }
  const profileHtml = await fetch(`${base}/profile/`).then((response) => response.text());
  const profileScript = await fetch(`${base}/profile/profile.js`).then((response) => response.text());
  const profileStyles = await fetch(`${base}/profile/profile.css`).then((response) => response.text());
  const applyHtml = await fetch(`${base}/apply/`).then((response) => response.text());
  const adminHtml = await fetch(`${base}/admin/`).then((response) => response.text());
  const sheetsConfig = await fetch(`${base}/assets/js/sheets-config.js`).then((response) => response.text());
  const applyScript = await fetch(`${base}/apply/apply.js`).then((response) => response.text());
  const translationScript = await fetch(`${base}/assets/js/translation.js`).then((response) => response.text());
  const sheetsSubmit = await fetch(`${base}/assets/js/sheets-submit.js`).then((response) => response.text());
  const sheetsPublic = await fetch(`${base}/assets/js/sheets-public.js`).then((response) => response.text());
  const adminScript = await fetch(`${base}/admin/admin.js`).then((response) => response.text());
  const appsScript = await readFile(new URL('./apps-script/Code.gs', import.meta.url), 'utf8');
  const baseStyles = await fetch(`${base}/styles.css`).then((response) => response.text());
  const adminStyles = await fetch(`${base}/admin/admin.css`).then((response) => response.text());
  const applyStyles = await fetch(`${base}/apply/apply.css`).then((response) => response.text());
  assert.match(profileHtml, /assets\/brand\/basamat-mark\.png/, 'the artist page should show the brand mark');
  assert.doesNotMatch(profileHtml, /href=["']\/apply\//i, 'scanning a card must not show the join-artist application');
  assert.doesNotMatch(profileHtml, /<small>\s*ملف الفنان\s*<\/small>/, 'remove the generic label under the brand title');
  assert.match(profileHtml, /profile\.css\?v=20261209ab/);
  assert.match(profileHtml, /profile\.js\?v=20261209ac/);
  assert.match(profileHtml, /sheets-config\.js\?v=20261209ab/);
  assert.match(applyHtml, /apply\.js\?v=20261209ab/);
  assert.match(applyHtml, /apply\.css\?v=20261209r/);
  assert.match(applyHtml, /sheets-config\.js\?v=20261209ab/);
  assert.match(adminHtml, /admin\.js\?v=20261209v/);
  assert.match(applyScript, /translateMissingDrafts/);
  assert.match(applyHtml, /data-i18n="translationNotice"/);
  assert.match(applyStyles, /\.translation-disclosure/);
  assert.match(profileScript, /translateProfileContent/);
  assert.match(adminScript, /translateAdminContent/);
  assert.match(translationScript, /translateMissingBilingualFields/);
  assert.match(sheetsConfig, /AKfycby1TJq-MDm3oI1EXfI8FlWkjfMkCTX1pSfz-E3TPjDdk5tszi_KpXxZxWHthgR8y8Jg/);
  assert.doesNotMatch(profileScript, /href=["']\/apply\//i, 'the rendered artist profile must not link to the application');
  assert.doesNotMatch(profileScript, /تقديم فنان|طلب انضمام فنان/, 'the scanned profile is focused on the artist');
  assert.match(profileScript, /هذا الملف والملفات الظاهرة فيه منشورة بعد مراجعة الإدارة/);
  assert.match(profileScript, /artist-portrait/, 'the scanned profile should open with the artist photo or logo');
  assert.match(profileScript, /data-work-preview/, 'artwork images should open a full-size preview');
  assert.match(profileScript, /dialog\.showModal\(\)/, 'the artwork preview should open as an accessible modal');
  assert.match(profileStyles, /\.artwork-preview-image \{[^}]*object-fit: contain;/, 'the preview should show the entire artwork without cropping');
  assert.match(profileStyles, /\.work-preview-trigger/, 'artwork previews should be reachable using a keyboard');
  assert.doesNotMatch(profileScript, /aboutKicker|عن الفنان|About the artist/, 'the scanned profile should begin with the artist name, not an about label');
  assert.match(profileStyles, /\.profile-thanks h2 \{ order: -1; width: 100%; text-align: left; \}/, 'on mobile, thank you should appear first and align left');
  assert.match(profileStyles, /grid-template-areas: "platform brand gallery" "mark mark mark" "legal legal legal"/, 'the mobile footer should center the brand between the two QR codes');
  assert.ok(profileScript.indexOf('profile-bio') < profileScript.indexOf('profile-specialty'), 'the bio should come before the specialty on the scanned page');
  assert.match(applyScript, /profile-image/, 'the application form should upload an artist photo or logo');
  assert.match(applyScript, /const maxWorks = 500/);
  assert.match(applyScript, /const maxCertificates = 500/);
  assert.match(applyHtml, /حتى 500 عمل/);
  assert.match(applyHtml, /الحد الأقصى 500 شهادة/);
  assert.match(applyHtml, /name="exhibitionCount" type="number" min="0"/, 'the application form should collect an independent exhibition count');
  assert.match(applyScript, /exhibitionCount: Number\(form\.elements\.namedItem\('exhibitionCount'\)\.value\)/, 'the exhibition count should be included in the application payload');
  assert.ok(profileScript.indexOf('class="profile-stats"') < profileScript.indexOf('class="profile-thanks"'), 'the profile summary should appear before the thank-you note');
  assert.match(profileScript, /const certificatesCount = certificates\.length;/, 'the certificate counter should match the certificates displayed on the page');
  assert.match(profileScript, /const achievementsCount = certificatesCount;/, 'achievements should be counted from certificates');
  assert.match(profileStyles, /\.profile-stats-grid \{ display: flex; width: fit-content; max-width: 100%; margin-inline: auto; align-items: center; justify-content: center; gap: 10px; \}/, 'the profile counters should form a tight centered row like the QR marks');
  assert.doesNotMatch(profileStyles, /\.profile-stats-grid \{[^}]*\b(?:border|background|padding):/, 'the counter row should not have a surrounding box');
  assert.match(profileStyles, /\.profile-stats-title \{[^}]*text-align: center;/, 'the profile summary heading should be centered');
  assert.match(profileStyles, /\.profile-stat-count \{ color: var\(--petrol\); font-family: var\(--font-display\); font-size: clamp\(40px, 5vw, 58px\)/, 'summary figures should be noticeably larger');
  assert.match(profileStyles, /\.profile-stat-count \{ font-size: clamp\(28px, 7\.5vw, 34px\); \}/, 'mobile summary figures should remain readable in the strip');
  assert.match(adminScript, /renderField\('عدد المعارض', String\(app\.profile\?\.exhibitionCount \?\? 0\)\)/, 'the admin review should show the submitted exhibition count');
  assert.match(appsScript, /'رقم البطاقة', 'عدد المعارض'/, 'the Sheets request schema should add an exhibition-count column');
  assert.match(appsScript, /MAX_ITEMS_PER_TYPE = 500/);
  assert.match(appsScript, /MAX_ITEMS_PER_BATCH = 4/);
  assert.match(appsScript, /params\.action === 'capabilities'/);
  assert.match(appsScript, /params\.action === 'status'/);
  assert.match(appsScript, /params\.action === 'translate'/);
  assert.match(appsScript, /LanguageApp\.translate\(text, source, target\)/);
  assert.match(appsScript, /MAX_DAILY_TRANSLATIONS = 3000/);
  assert.match(appsScript, /body\.action === 'start'/);
  assert.match(appsScript, /body\.action === 'append'/);
  assert.match(appsScript, /body\.action === 'complete'/);
  assert.doesNotMatch(appsScript, /publishWorkIds\.slice\(0,\s*4\)/, 'Apps Script must not truncate long publication lists');
  assert.match(sheetsSubmit, /BATCH_SIZE = 4/);
  assert.match(sheetsSubmit, /sheets-upload-incomplete/);
  assert.match(sheetsPublic, /loadSubmissionStatus\(requestId\)/);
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
  const approvedSheetRequest = mapSheetData({ requests: [{
    'رقم الطلب': 'REQ-TEST-001', 'الحالة': 'معتمد', 'رقم البطاقة': 'BM-2026-0001', 'عدد المعارض': '6'
  }] })[0];
  assert.equal(approvedSheetRequest.status, 'approved');
  assert.equal(approvedSheetRequest.cardNumber, 'BM-2026-0001');
  assert.equal(approvedSheetRequest.profile.exhibitionCount, 6);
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
  assert.equal(pickText(publicData.artist.works[0].title, 'en'), 'Layers of Light');
  assert.equal('contact' in publicData.artist, false, 'private contact data must not reach the public profile');
  assert.equal('email' in publicData.artist, false);
  assert.equal(publicData.artist.works.length, 7);
  assert.equal(publicData.artist.certificates.length, 7);
  assert.deepEqual(publicData.artist.stats, { works: 7, achievements: 7, certificates: 7, exhibitions: 4 });
  assert.match(publicData.artist.imageUrl, /^\/assets\/demo\/artist-portrait\.svg$/, 'the public profile should expose the artist photo or logo');
  assert.equal((await fetch(`${base}/api/public-profile?id=unknown`)).status, 404);

  const submitted = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm(), headers: { Accept: 'application/json' } });
  const submittedResult = await submitted.json();
  assert.equal(submitted.status, 201, JSON.stringify(submittedResult));
  assert.match(submittedResult.applicationId, /^REQ-\d{4}-\d{4}$/);

  const dashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const request = dashboard.applications.find((item) => item.id === submittedResult.applicationId);
  assert.ok(request);
  assert.equal(request.contact.email, 'artist@example.invalid');
  assert.deepEqual(request.profile.displayName, { ar: 'فنانة اختبار', en: 'Test Artist' });
  assert.equal(request.works[0].title.en, 'First Composition');
  assert.equal(request.works[0].medium.ar, 'ألوان مائية');
  assert.equal(request.profile.image.type, 'image/png', 'the artist photo or logo should be stored with the request');
  assert.equal(request.profile.exhibitionCount, 3, 'the independently submitted exhibition count should be stored');
  assert.equal(request.certificates[0].issuer.en, 'Test Body');
  assert.equal(request.works.length, 2);
  assert.equal(request.works.every((work) => work.public === false), true, 'submitted works must start unpublished');
  assert.equal(request.certificates.length, 1);
  assert.equal(request.certificates[0].public, false, 'submitted certificates must start unpublished');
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
    body: JSON.stringify({ action: 'approve', cardNumber: 'BM-2026-0001', publishWorkIds: [request.works[0].id], publishCertificateIds: [] })
  });
  assert.equal(duplicateCard.status, 409, 'an issued card number cannot be reused');

  const approved = await fetch(`${base}/api/admin/applications/${encodeURIComponent(request.id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'approve', reviewNote: 'تمت المراجعة.', cardNumber: 'CARD-TEST-01',
      publishWorkIds: [request.works[0].id], publishCertificateIds: []
    })
  }).then((response) => response.json());
  assert.equal(approved.ok, true);
  assert.match(approved.artist.id, /^AM-ARTIST-\d{4}-\d{4}$/);
  assert.equal(approved.artist.cardNumber, 'CARD-TEST-01');
  assert.equal(approved.application.status, 'approved');
  assert.equal(approved.application.works.length, 2, 'approval must preserve all submitted works on the request');
  assert.equal(approved.application.works.find((work) => work.id === unpublishedWorkId).public, false, 'unchecked work stays unpublished');
  assert.equal(approved.application.certificates.length, 1);
  assert.equal(approved.application.certificates[0].public, false, 'unchecked certificate stays unpublished');
  assert.equal(approved.artist.works.length, 2, 'issued artist record must retain unchecked works for admin review');
  assert.equal(approved.artist.certificates.length, 1, 'issued artist record must retain unchecked certificates for admin review');

  const approvedProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`).then((response) => response.json());
  assert.equal(approvedProfile.artist.works.length, 1);
  assert.notEqual(approvedProfile.artist.works[0].id, unpublishedWorkId, 'unchecked work must stay off the public profile');
  assert.equal(approvedProfile.artist.certificates.length, 0, 'unselected certificates stay private');
  assert.deepEqual(approvedProfile.artist.stats, { works: 1, achievements: 0, certificates: 0, exhibitions: 3 });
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

  const disabled = await fetch(`${base}/api/admin/artists/${encodeURIComponent(approved.artist.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false })
  }).then((response) => response.json());
  assert.equal(disabled.artist.active, false);
  assert.equal((await fetch(`${base}/api/public-profile?id=${encodeURIComponent(approved.artist.id)}`)).status, 404, 'disabled card should hide its public profile');

  const largeSubmitted = await fetch(`${base}/api/applications`, {
    method: 'POST', body: applicationForm({ workCount: 500, certificateCount: 500 }), headers: { Accept: 'application/json' }
  });
  const largeResult = await largeSubmitted.json();
  assert.equal(largeSubmitted.status, 201, JSON.stringify(largeResult));
  const largeDashboard = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  const largeRequest = largeDashboard.applications.find((item) => item.id === largeResult.applicationId);
  assert.equal(largeRequest.works.length, 500, 'the development server should retain 500 works');
  assert.equal(largeRequest.certificates.length, 500, 'the development server should retain 500 certificates');
  const largeApproval = await fetch(`${base}/api/admin/applications/${encodeURIComponent(largeRequest.id)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'approve', cardNumber: 'CARD-TEST-02',
      publishWorkIds: largeRequest.works.map((work) => work.id),
      publishCertificateIds: largeRequest.certificates.map((certificate) => certificate.id)
    })
  }).then((response) => response.json());
  assert.equal(largeApproval.ok, true);
  const largePublicProfile = await fetch(`${base}/api/public-profile?id=${encodeURIComponent(largeApproval.artist.id)}`).then((response) => response.json());
  assert.equal(largePublicProfile.artist.works.length, 500, 'publishing should retain 500 artworks');
  assert.equal(largePublicProfile.artist.certificates.length, 500, 'publishing should retain 500 certificates');
  assert.deepEqual(largePublicProfile.artist.stats, { works: 500, achievements: 500, certificates: 500, exhibitions: 3 });

  const invalidCount = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ exhibitionCount: -1 }) });
  assert.equal(invalidCount.status, 400, 'exhibition counts cannot be negative');
  const invalid = await fetch(`${base}/api/applications`, { method: 'POST', body: applicationForm({ filename: 'not-an-image.png', bytes: Buffer.from('not an image') }) });
  assert.equal(invalid.status, 400, 'uploads are checked by their file signature');
  const afterInvalid = await fetch(`${base}/api/admin/dashboard`).then((response) => response.json());
  assert.equal(afterInvalid.applications.filter((item) => item.status === 'pending').length, 1, 'invalid upload must not create an application');
  console.log('OK mock submissions, large artwork/certificate lists, private contact fields, upload validation, review/publish flow, QR profile IDs, and card deactivation');
} finally {
  app.server.close();
  await once(app.server, 'close');
}
