// Translate the original form's bilingual values into the server's restricted
// field-level proposals. Files, publication controls and private contacts are
// intentionally excluded: retaining an attachment requires no upload.
const profileFields = {
  displayName: ['الاسم (عربي)', 'الاسم (إنجليزي)'], city: ['المدينة (عربي)', 'المدينة (إنجليزي)'],
  specialty: ['التخصص (عربي)', 'التخصص (إنجليزي)'], bio: ['النبذة (عربي)', 'النبذة (إنجليزي)']
};
const definitions = {
  works: { pairs: { title: ['العنوان (عربي)', 'العنوان (إنجليزي)'], medium: ['الوسيط (عربي)', 'الوسيط (إنجليزي)'], description: ['الوصف (عربي)', 'الوصف (إنجليزي)'] }, scalars: { year: 'السنة' } },
  certificates: { pairs: { title: ['العنوان (عربي)', 'العنوان (إنجليزي)'], issuer: ['الجهة (عربي)', 'الجهة (إنجليزي)'] }, scalars: { year: 'السنة' } },
  interviews: { pairs: { title: ['العنوان (عربي)', 'العنوان (إنجليزي)'] }, scalars: { url: 'الرابط' } },
  releases: { pairs: { type: ['النوع (عربي)', 'النوع (إنجليزي)'], title: ['العنوان (عربي)', 'العنوان (إنجليزي)'], description: ['الوصف (عربي)', 'الوصف (إنجليزي)'] }, scalars: { url: 'الرابط' } }
};
const pairText = (pair, lang) => typeof pair === 'string' ? pair : String(pair?.[lang] ?? '');

function changedFields(original, current, pairFields, scalarFields = {}) {
  const fields = {};
  for (const [key, headers] of Object.entries(pairFields)) {
    for (const [index, language] of ['ar', 'en'].entries()) {
      const value = pairText(current[key], language).trim();
      if (value !== pairText(original[key], language)) fields[headers[index]] = value;
    }
  }
  for (const [key, header] of Object.entries(scalarFields)) {
    const value = String(current[key] ?? '').trim();
    if (value !== String(original[key] ?? '')) fields[header] = value;
  }
  return fields;
}

export function artistEditFormChanges(snapshot, draft) {
  if (!snapshot || !snapshot.profile || !draft || !draft.profile || !snapshot.existingItems || !draft.existingItems) {
    throw new Error('artist-edit-snapshot-invalid');
  }
  const profileFieldsChanged = changedFields(snapshot.profile, draft.profile, profileFields);
  let socialRevision;
  if (Array.isArray(draft.profile.socials) && snapshot.socialLinksEditable === true) {
    const asMap = (list) => Object.fromEntries((Array.isArray(list) ? list : []).map(({ platform, url }) => [platform, String(url || '').trim()]));
    const previous = asMap(snapshot.profile.socials);
    const current = asMap(draft.profile.socials);
    const keys = [...new Set([...Object.keys(previous), ...Object.keys(current)])];
    if (keys.some((key) => (previous[key] || '') !== (current[key] || ''))) {
      if (!snapshot.socialRevision) throw new Error('artist-edit-snapshot-invalid');
      profileFieldsChanged['روابط التواصل'] = draft.profile.socials.map(({ platform, url }) => `${platform}: ${url}`).join('\n');
      socialRevision = String(snapshot.socialRevision);
    }
  }
  const profileChanges = Object.keys(profileFieldsChanged).length
    ? { revision: String(snapshot.profileRevision || ''), ...(socialRevision ? { socialRevision } : {}), fields: profileFieldsChanged } : undefined;
  if (profileChanges && !profileChanges.revision) throw new Error('artist-edit-snapshot-invalid');
  const existingItemChanges = {};
  for (const [kind, definition] of Object.entries(definitions)) {
    const originals = snapshot.existingItems[kind];
    const current = draft.existingItems[kind];
    if (!Array.isArray(originals) || !Array.isArray(current) || originals.length !== current.length) throw new Error('artist-edit-snapshot-invalid');
    existingItemChanges[kind] = originals.flatMap((original, index) => {
      const item = current[index];
      if (!original || !item || String(original.order ?? '') !== String(item.order ?? '')) throw new Error('artist-edit-snapshot-invalid');
      const fields = changedFields(original, item, definition.pairs, definition.scalars);
      if (!Object.keys(fields).length) return [];
      if (original.editable !== true || !original.revision) throw new Error('artist-edit-item-not-editable');
      return [{ order: String(original.order), revision: String(original.revision), fields }];
    });
  }
  return { profileChanges, existingItemChanges };
}
