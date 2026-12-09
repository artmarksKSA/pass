export const SUPPORTED_LANGUAGES = ['ar', 'en'];

export function normalizeLanguage(value, fallback = 'ar') {
  return value === 'ar' || value === 'en' ? value : fallback;
}

/**
 * Read a bilingual value ({ ar, en }) in the requested language and fall back
 * to the other language when the translation is missing. Plain strings are
 * accepted for backwards compatibility.
 */
export function pickText(value, lang = 'ar') {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object') {
    const other = lang === 'ar' ? 'en' : 'ar';
    const primary = typeof value[lang] === 'string' ? value[lang] : '';
    const fallback = typeof value[other] === 'string' ? value[other] : '';
    return (primary || fallback).trim();
  }
  return String(value).trim();
}

export function hasLocalizedText(value) {
  if (typeof value === 'string') return Boolean(value.trim());
  if (value && typeof value === 'object') {
    return SUPPORTED_LANGUAGES.some((lang) => typeof value[lang] === 'string' && value[lang].trim());
  }
  return false;
}
