const CALLBACK_PREFIX = '__basamatTranslate';
const MAX_BATCH_ITEMS = 20;
const MAX_TRANSLATION_URL_LENGTH = 1800;
const MAX_TRANSLATION_TEXT_CHARACTERS = 1200;
const MAX_CONCURRENT_REQUESTS = 2;
const localCache = new Map();
let callbackSequence = 0;

function cacheKey(text, source, target) {
  return `${source}\u0000${target}\u0000${text}`;
}

function hasSourceScript(text, source) {
  return source === 'ar' ? /[\u0600-\u06FF]/u.test(text) : /[A-Za-z\u00C0-\u024F]/u.test(text);
}

function scriptUrl() {
  const value = window.SHEETS_TRANSLATION_URL || window.SHEETS_WEB_APP_URL;
  if (!value) throw new Error('sheets-not-configured');
  return new URL(value);
}

function estimatedRequestUrlLength(texts, source, target) {
  try {
    const url = scriptUrl();
    url.searchParams.set('action', 'translate');
    url.searchParams.set('source', source);
    url.searchParams.set('target', target);
    url.searchParams.set('texts', JSON.stringify(texts));
    /* Reserve more space than the live callback name needs. */
    url.searchParams.set('callback', `${CALLBACK_PREFIX}${'x'.repeat(24)}`);
    return url.toString().length;
  } catch {
    /* Local preview has no translation endpoint; let the normal request fail cleanly. */
    return 0;
  }
}

function splitTextForRequest(text, source, target) {
  const fullLength = estimatedRequestUrlLength([text], source, target);
  if (!fullLength || fullLength <= MAX_TRANSLATION_URL_LENGTH) return [text];

  /* Keep spaces and punctuation attached to their words while splitting long bios. */
  const tokens = text.match(/\S+\s*/gu) || [text];
  const chunks = [];
  let current = '';
  for (const token of tokens) {
    if (estimatedRequestUrlLength([current + token], source, target) <= MAX_TRANSLATION_URL_LENGTH) {
      current += token;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
    if (estimatedRequestUrlLength([token], source, target) <= MAX_TRANSLATION_URL_LENGTH) {
      current = token;
      continue;
    }
    let oversizedTokenPart = '';
    for (const character of Array.from(token)) {
      if (oversizedTokenPart
        && estimatedRequestUrlLength([oversizedTokenPart + character], source, target) > MAX_TRANSLATION_URL_LENGTH) {
        chunks.push(oversizedTokenPart);
        oversizedTokenPart = character;
      } else {
        oversizedTokenPart += character;
      }
    }
    current = oversizedTokenPart;
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [text];
}

/** Forget a volatile translation for text the artist has edited manually. */
export function clearTranslationCacheForText(value) {
  const text = String(value ?? '').trim();
  if (!text) return;
  const suffix = `\u0000${text}`;
  for (const key of localCache.keys()) {
    if (key.endsWith(suffix)) localCache.delete(key);
  }
}

function requestTranslationBatch(texts, source, target, { timeout = 30000 } = {}) {
  const callbackName = `${CALLBACK_PREFIX}${Date.now().toString(36)}${callbackSequence++}`;
  const url = scriptUrl();
  url.searchParams.set('action', 'translate');
  url.searchParams.set('source', source);
  url.searchParams.set('target', target);
  url.searchParams.set('texts', JSON.stringify(texts));
  url.searchParams.set('callback', callbackName);

  return new Promise((resolve, reject) => {
    const previous = window[callbackName];
    const script = document.createElement('script');
    let timer = 0;
    const cleanup = () => {
      window.clearTimeout(timer);
      script.remove();
      if (previous === undefined) delete window[callbackName];
      else window[callbackName] = previous;
    };
    window[callbackName] = (payload) => {
      cleanup();
      if (!payload?.ok || !Array.isArray(payload.translations) || payload.translations.length !== texts.length) {
        reject(new Error(payload?.error || 'translation-unavailable'));
        return;
      }
      resolve(payload.translations.map((value) => String(value ?? '')));
    };
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('translation-timeout'));
    }, timeout);
    script.addEventListener('error', () => {
      cleanup();
      reject(new Error('translation-network'));
    }, { once: true });
    script.src = url.toString();
    document.head.append(script);
  });
}

/** Translate non-empty strings in URL-safe JSONP batches; failed items remain unchanged. */
export async function translateTexts(values, {
  source = 'ar',
  target = source === 'ar' ? 'en' : 'ar',
  onProgress = null
} = {}) {
  if (!['ar', 'en'].includes(source) || !['ar', 'en'].includes(target) || source === target) {
    return { results: values.map((value) => ({ text: String(value ?? ''), translated: false })), requested: 0, translatedCount: 0, failedCount: 0 };
  }

  const results = values.map((value) => ({ text: String(value ?? ''), translated: false }));
  const entriesByKey = new Map();
  for (const [index, result] of results.entries()) {
    const text = result.text.trim();
    if (!text || text.length > MAX_TRANSLATION_TEXT_CHARACTERS || !hasSourceScript(text, source)) continue;
    const key = cacheKey(text, source, target);
    if (localCache.has(key)) {
      results[index] = { text: localCache.get(key), translated: true };
      continue;
    }
    const entry = entriesByKey.get(key) || { key, text, indexes: [] };
    entry.indexes.push(index);
    entriesByKey.set(key, entry);
  }

  const entries = [...entriesByKey.values()];
  const segments = [];
  for (const entry of entries) {
    entry.parts = splitTextForRequest(entry.text, source, target);
    entry.partResults = new Array(entry.parts.length);
    entry.completedParts = 0;
    entry.failed = false;
    entry.parts.forEach((text, partIndex) => segments.push({ entry, text, partIndex }));
  }

  const batches = [];
  let batch = [];
  for (const segment of segments) {
    const candidateTexts = [...batch.map((item) => item.text), segment.text];
    const tooLong = estimatedRequestUrlLength(candidateTexts, source, target) > MAX_TRANSLATION_URL_LENGTH;
    if (batch.length && (batch.length >= MAX_BATCH_ITEMS || tooLong)) {
      batches.push(batch);
      batch = [];
    }
    batch.push(segment);
  }
  if (batch.length) batches.push(batch);

  const requested = entries.reduce((count, entry) => count + entry.indexes.length, 0);
  let translatedCount = 0;
  let failedCount = 0;
  let completed = 0;
  let nextBatch = 0;
  const reportProgress = () => {
    if (typeof onProgress === 'function') onProgress({ completed, total: requested, translatedCount, failedCount });
  };

  function settleSegment(segment, translatedText, failed = false) {
    const { entry, partIndex, text } = segment;
    entry.partResults[partIndex] = failed ? '' : (translatedText.trim() || text);
    entry.failed ||= failed;
    entry.completedParts += 1;
    if (entry.completedParts !== entry.parts.length) return;

    if (entry.failed) {
      failedCount += entry.indexes.length;
    } else {
      const normalized = entry.partResults.join('');
      localCache.set(entry.key, normalized);
      entry.indexes.forEach((resultIndex) => {
        results[resultIndex] = { text: normalized, translated: true };
      });
      translatedCount += entry.indexes.length;
    }
    completed += entry.indexes.length;
  }

  async function worker() {
    while (nextBatch < batches.length) {
      const current = batches[nextBatch++];
      try {
        const translations = await requestTranslationBatch(current.map((segment) => segment.text), source, target);
        translations.forEach((translatedText, index) => settleSegment(current[index], translatedText));
      } catch {
        current.forEach((segment) => settleSegment(segment, '', true));
      }
      reportProgress();
    }
  }

  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_REQUESTS, batches.length) }, () => worker()));
  translatedCount = results.reduce((count, result) => count + (result.translated ? 1 : 0), 0);
  return { results, requested, translatedCount, failedCount };
}

function collectMissingFields(root, targetLanguage, skipKeys = [], translateDuplicatedSource = false) {
  const sourceLanguage = targetLanguage === 'ar' ? 'en' : 'ar';
  const skipped = new Set(skipKeys);
  const entries = [];
  const visited = new WeakSet();

  function visit(value, key = '') {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item));
      return;
    }
    const isBilingualValue = ['ar', 'en'].some((language) => typeof value[language] === 'string');
    if (isBilingualValue) {
      const source = String(value[sourceLanguage] || '').trim();
      const target = String(value[targetLanguage] || '').trim();
      const duplicated = translateDuplicatedSource && target === source && hasSourceScript(source, sourceLanguage);
      if (!skipped.has(key) && source && (!target || duplicated)) entries.push({ value, source, target });
      return;
    }
    Object.entries(value).forEach(([childKey, child]) => visit(child, childKey));
  }

  visit(root);
  return entries;
}

export function countMissingBilingualFields(root, targetLanguage, options = {}) {
  if (!['ar', 'en'].includes(targetLanguage)) return 0;
  return collectMissingFields(root, targetLanguage, options.skipKeys, options.translateDuplicatedSource).length;
}

/** Fill missing translations. Identical source copies can optionally be translated for display only. */
export async function translateMissingBilingualFields(root, targetLanguage, options = {}) {
  const entries = collectMissingFields(root, targetLanguage, options.skipKeys, options.translateDuplicatedSource);
  if (!entries.length) return { requested: 0, translatedCount: 0, failedCount: 0 };
  const source = targetLanguage === 'ar' ? 'en' : 'ar';
  const result = await translateTexts(entries.map((entry) => entry.source), {
    source,
    target: targetLanguage,
    onProgress: options.onProgress
  });
  entries.forEach(({ value, target }, index) => {
    if (!result.results[index].translated || String(value[targetLanguage] || '').trim() !== target) return;
    value[targetLanguage] = result.results[index].text;
  });
  return result;
}
