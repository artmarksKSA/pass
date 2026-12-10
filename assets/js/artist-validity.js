export function addOneCalendarYear(value) {
  const source = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(source.getTime())) return '';

  const year = source.getUTCFullYear() + 1;
  const month = source.getUTCMonth();
  const day = source.getUTCDate();
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    year,
    month,
    Math.min(day, lastDayOfTargetMonth),
    source.getUTCHours(),
    source.getUTCMinutes(),
    source.getUTCSeconds(),
    source.getUTCMilliseconds()
  )).toISOString();
}

export function artistExpiryDate(artist) {
  const explicitExpiry = parseDate(artist?.expiresAt);
  if (explicitExpiry) return explicitExpiry;
  const approvalDate = parseDate(artist?.approvedAt);
  if (!approvalDate) return null;
  const calculatedExpiry = addOneCalendarYear(approvalDate);
  return calculatedExpiry ? new Date(calculatedExpiry) : null;
}

export function formatArtistExpiry(value, language = 'ar') {
  const date = parseDate(value);
  if (!date) return '';
  const locale = language === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

function parseDate(value) {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
