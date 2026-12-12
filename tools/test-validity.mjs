import assert from 'node:assert/strict';
import { addOneCalendarYear, artistExpiryDate, formatArtistExpiry, isArtistExpired } from '../assets/js/artist-validity.js';

assert.equal(addOneCalendarYear('2026-12-01T12:00:00.000Z'), '2027-12-01T12:00:00.000Z');
assert.equal(addOneCalendarYear('2024-02-29T23:59:59.000Z'), '2025-02-28T23:59:59.000Z', 'a leap-day approval expires on the last day of February the following year');
assert.equal(addOneCalendarYear('not-a-date'), '');
assert.equal(artistExpiryDate({ approvedAt: '2026-12-01T12:00:00.000Z' })?.toISOString(), '2027-12-01T12:00:00.000Z');
assert.equal(artistExpiryDate({ approvedAt: '2026-12-01T12:00:00.000Z', expiresAt: '2028-01-15T00:00:00.000Z' })?.toISOString(), '2028-01-15T00:00:00.000Z', 'a recorded expiry date takes precedence over the calculated fallback');
assert.equal(isArtistExpired({ expiresAt: '2027-12-01T00:00:00.000Z' }, '2027-11-30T23:59:59.000Z'), false);
assert.equal(isArtistExpired({ expiresAt: '2027-12-01' }, '2027-12-01T00:00:00.000Z'), true, 'the profile expires at the start of the sheet expiry date');
assert.equal(isArtistExpired({ expiresAt: '2027-12-01' }, '2027-11-30T21:00:00.000Z', 'Asia/Riyadh'), true, 'the frontend cutoff follows the Google Sheet timezone');
assert.equal(isArtistExpired({ approvedAt: '2026-12-01T12:00:00.000Z' }, '2027-12-01T00:00:00.000Z'), true, 'the calculated fallback expires on the anniversary date');
assert.equal(isArtistExpired({ expiresAt: '2028-01-15' }, '2027-12-01T00:00:00.000Z'), false, 'a renewed future expiry keeps the profile public');
assert.equal(artistExpiryDate({ approvedAt: 'invalid' }), null);
assert.equal(formatArtistExpiry('2027-12-01T12:00:00.000Z', 'ar'), '2027-12-01');
assert.equal(formatArtistExpiry('2027-12-01T12:00:00.000Z', 'en'), '2027-12-01', 'expiry dates should have the same unambiguous format in both languages');

console.log('OK artist profile validity dates use the one-year approval anniversary and render in Arabic and English');
