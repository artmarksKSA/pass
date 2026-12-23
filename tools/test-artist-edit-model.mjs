import assert from 'node:assert/strict';
import { artistEditFormChanges } from '../assets/js/artist-edit-model.js';
const pair = (ar = '', en = '') => ({ ar, en });
const snapshot = {
  profileRevision: 'profile-version',
  profile: { displayName: pair('فنان', 'Artist'), city: pair('الرياض', 'Riyadh'), specialty: pair('رسم', 'Drawing'), bio: pair('نبذة', 'Bio'), imageAvailable: true },
  existingItems: {
    works: [{ order: '1', editable: true, revision: 'work-version', title: pair('لوحة', 'Painting'), year: '2020', medium: pair('زيت', 'Oil'), description: pair('', 'Original'), fileAvailable: true }],
    certificates: [], interviews: [], releases: []
  }
};
const draft = structuredClone(snapshot);
assert.deepEqual(artistEditFormChanges(snapshot, draft), { profileChanges: undefined, existingItemChanges: { works: [], certificates: [], interviews: [], releases: [] } });
draft.profile.bio.ar = 'نبذة جديدة';
draft.existingItems.works[0].description.ar = 'وصف جديد';
const planned = artistEditFormChanges(snapshot, draft);
assert.deepEqual(planned.profileChanges, { revision: 'profile-version', fields: { 'النبذة (عربي)': 'نبذة جديدة' } });
assert.deepEqual(planned.existingItemChanges.works[0], { order: '1', revision: 'work-version', fields: { 'الوصف (عربي)': 'وصف جديد' } });
assert.equal(JSON.stringify(planned).includes('Original'), false, 'an unchanged translation must not be resubmitted or cleared');
assert.equal(JSON.stringify(planned).includes('fileAvailable'), false, 'existing files are never sent or replaced');
const ambiguous = structuredClone(snapshot); ambiguous.existingItems.works[0].editable = false;
assert.throws(() => artistEditFormChanges(ambiguous, draft), /not-editable/);
const missing = structuredClone(draft); missing.existingItems.works = [];
assert.throws(() => artistEditFormChanges(snapshot, missing), /snapshot-invalid/);
const reordered = structuredClone(draft); reordered.existingItems.works[0].order = '2';
assert.throws(() => artistEditFormChanges(snapshot, reordered), /snapshot-invalid/);
const socialSnapshot = structuredClone(snapshot);
socialSnapshot.socialLinksEditable = true;
socialSnapshot.socialRevision = 'social-version';
socialSnapshot.profile.socials = [{ platform: 'instagram', url: 'https://instagram.com/artist' }];
const socialDraft = structuredClone(socialSnapshot);
assert.equal(artistEditFormChanges(socialSnapshot, socialDraft).profileChanges, undefined, 'unchanged links must not be rewritten');
socialDraft.profile.socials.push({ platform: 'website', url: 'https://example.org/' });
assert.deepEqual(artistEditFormChanges(socialSnapshot, socialDraft).profileChanges, {
  revision: 'profile-version', socialRevision: 'social-version',
  fields: { 'روابط التواصل': 'instagram: https://instagram.com/artist\nwebsite: https://example.org/' }
});
const socialRemoval = structuredClone(socialSnapshot); socialRemoval.profile.socials = [];
assert.equal(artistEditFormChanges(socialSnapshot, socialRemoval).profileChanges.fields['روابط التواصل'], '');
console.log('OK original form changes preserve bilingual values, attachments, order and legacy ambiguity');
