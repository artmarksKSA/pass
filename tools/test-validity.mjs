import assert from 'node:assert/strict';
import { addOneCalendarYear, artistExpiryDate, formatArtistExpiry } from '../assets/js/artist-validity.js';

assert.equal(addOneCalendarYear('2026-12-01T12:00:00.000Z'), '2027-12-01T12:00:00.000Z');
assert.equal(addOneCalendarYear('2024-02-29T23:59:59.000Z'), '2025-02-28T23:59:59.000Z', 'a leap-day approval expires on the last day of February the following year');
assert.equal(addOneCalendarYear('not-a-date'), '');
assert.equal(artistExpiryDate({ approvedAt: '2026-12-01T12:00:00.000Z' })?.toISOString(), '2027-12-01T12:00:00.000Z');
assert.equal(artistExpiryDate({ approvedAt: '2026-12-01T12:00:00.000Z', expiresAt: '2028-01-15T00:00:00.000Z' })?.toISOString(), '2028-01-15T00:00:00.000Z', 'a recorded expiry date takes precedence over the calculated fallback');
assert.equal(artistExpiryDate({ approvedAt: 'invalid' }), null);
assert.equal(formatArtistExpiry('2027-12-01T12:00:00.000Z', 'ar'), '1 ديسمبر 2027');
assert.equal(formatArtistExpiry('2027-12-01T12:00:00.000Z', 'en'), '1 December 2027');

console.log('OK artist profile validity dates use the one-year approval anniversary and render in Arabic and English');
