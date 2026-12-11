/*
 * Google Sheets integration.
 *
 * The published site is static, so a finished application is sent to the
 * sheet through its Apps Script web app. To switch it on:
 *
 *   1. Open "بصمات فن — طلبات الفنانين" in Google Sheets.
 *   2. Extensions → Apps Script, paste tools/apps-script/Code.gs and save.
 *   3. For an existing deployment: Deploy → Manage deployments → Edit → New version → Deploy.
 *      For first-time setup, choose New deployment → Web app.
 *        Execute as: Me
 *        Who has access: Anyone
 *   4. If the deployment URL changes, update it below.
 *   5. Verify the deployed URL answers ?action=capabilities with uploadProtocol: 2,
 *      interviewProtocol: 1, and releaseProtocol: 1.
 *
 * While this is empty the form keeps using the local /api/applications route
 * (the development server, or the browser storage fallback on static hosting).
 */
const liveSheetsUrl = 'https://script.google.com/macros/s/AKfycby1TJq-MDm3oI1EXfI8FlWkjfMkCTX1pSfz-E3TPjDdk5tszi_KpXxZxWHthgR8y8Jg/exec';
const hostname = window.location.hostname;
const isLocalPreview = ['localhost', '127.0.0.1', '0.0.0.0'].includes(hostname)
  || hostname.endsWith('.e2b.app');
/* Translation is a read-only Apps Script action, so it also works in local preview.
   Keep writes and live profile reads disabled there to avoid touching real records. */
window.SHEETS_WEB_APP_URL = isLocalPreview ? '' : liveSheetsUrl;
window.SHEETS_TRANSLATION_URL = liveSheetsUrl;
