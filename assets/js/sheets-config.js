/*
 * Google Sheets integration.
 *
 * The published site is static, so a finished application is sent to the
 * sheet through its Apps Script web app. To switch it on:
 *
 *   1. Open "بصمات فن — طلبات الفنانين" in Google Sheets.
 *   2. Extensions → Apps Script, paste tools/apps-script/Code.gs and save.
 *   3. Deploy → New deployment → Web app.
 *        Execute as: Me
 *        Who has access: Anyone
 *   4. Copy the Web app URL and paste it between the quotes below.
 *
 * While this is empty the form keeps using the local /api/applications route
 * (the development server, or the browser storage fallback on static hosting).
 */
window.SHEETS_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbwU-icwlXOmqOEZFhmfynQtLLbQwaGj0-1tEIf2ep7nNRACPrOLM0mihOiM8vm7tKZ0/exec';
