// Only these non-file fields can appear in an old-record correction. Never
// interpret arbitrary sheet JSON as markup, file access, or publication state.
const labels = {
  'الاسم (عربي)': ['الاسم بالعربية', 'Arabic name'], 'الاسم (إنجليزي)': ['الاسم بالإنجليزية', 'English name'],
  'المدينة (عربي)': ['المدينة بالعربية', 'Arabic city'], 'المدينة (إنجليزي)': ['المدينة بالإنجليزية', 'English city'],
  'التخصص (عربي)': ['التخصص بالعربية', 'Arabic specialty'], 'التخصص (إنجليزي)': ['التخصص بالإنجليزية', 'English specialty'],
  'النبذة (عربي)': ['النبذة بالعربية', 'Arabic bio'], 'النبذة (إنجليزي)': ['النبذة بالإنجليزية', 'English bio'],
  'العنوان (عربي)': ['العنوان بالعربية', 'Arabic title'], 'العنوان (إنجليزي)': ['العنوان بالإنجليزية', 'English title'],
  'السنة': ['السنة', 'Year'], 'الوسيط (عربي)': ['الوسيط بالعربية', 'Arabic medium'], 'الوسيط (إنجليزي)': ['الوسيط بالإنجليزية', 'English medium'],
  'الوصف (عربي)': ['الوصف بالعربية', 'Arabic description'], 'الوصف (إنجليزي)': ['الوصف بالإنجليزية', 'English description'],
  'الجهة (عربي)': ['الجهة بالعربية', 'Arabic issuer'], 'الجهة (إنجليزي)': ['الجهة بالإنجليزية', 'English issuer'],
  'النوع (عربي)': ['النوع بالعربية', 'Arabic type'], 'النوع (إنجليزي)': ['النوع بالإنجليزية', 'English type'],
  'روابط التواصل': ['روابط التواصل العامة', 'Public contact links'], 'الرابط': ['الرابط', 'Link']
};
const kinds = { works: ['عمل', 'Artwork'], certificates: ['شهادة', 'Certificate'], interviews: ['مقابلة', 'Interview'], releases: ['إصدار', 'Release'] };
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export function artistEditComparisons(profile, language = 'ar') {
  const value = profile && typeof profile === 'object' && !Array.isArray(profile) ? profile : {};
  const hasCorrections = own(value, 'profileChanges') || own(value, 'existingItemChanges');
  const lang = language === 'en' ? 1 : 0;
  const comparisons = [];
  function addFields(group, fields) {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return;
    for (const [header, pair] of Object.entries(fields)) {
      if (!own(labels, header) || !pair || typeof pair !== 'object' || Array.isArray(pair)
        || typeof pair.before !== 'string' || typeof pair.after !== 'string') continue;
      comparisons.push({ label: `${group} · ${labels[header][lang]}`, before: pair.before, after: pair.after });
    }
  }
  addFields(lang ? 'Profile' : 'البيانات الأساسية', value.profileChanges?.fields);
  const items = value.existingItemChanges;
  if (items && typeof items === 'object' && !Array.isArray(items)) {
    for (const [kind, kindLabels] of Object.entries(kinds)) {
      if (!Array.isArray(items[kind])) continue;
      for (const item of items[kind]) {
        if (!item || typeof item !== 'object' || !/^[1-9][0-9]*$/.test(String(item.order || ''))) continue;
        addFields(`${kindLabels[lang]} ${item.order}`, item.fields);
      }
    }
  }
  return { hasCorrections, comparisons };
}
