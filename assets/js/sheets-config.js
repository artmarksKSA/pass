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
 *   5. Verify the deployed URL answers ?action=capabilities with uploadProtocol: 2.
 *
 * While this is empty the form keeps using the local /api/applications route
 * (the development server, or the browser storage fallback on static hosting).
 */
window.SHEETS_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbwONuKKKuliHYwnywkMdevo2K7jkw1RX5OmnyVEUaFaL-bjN-AIQKrvXZ7KlFXYPsCX/exec';
