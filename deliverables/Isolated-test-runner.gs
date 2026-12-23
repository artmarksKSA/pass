/** اختبار يدوي لنسخة التجربة المعزولة فقط. لا تستخدمه في مشروع الموقع. */
function testIsolatedArtistCorrection() {
  const props = PropertiesService.getScriptProperties();
  const id = String(props.getProperty('TEST_SPREADSHEET_ID') || '').trim();
  if (!id || id === '1JMGttZolRdVWM9mGG0L6Mqm-MLCPJgTChJOqmXhROGI') throw new Error('توقف: جدول التجربة غير مضبوط أو يشير للجدول الحقيقي');
  const book = spreadsheet_();
  if (book.getId() !== id || !/^تجريبي\s*$/.test(book.getName())) throw new Error('توقف: اسم الجدول أو رقم جدول التجربة غير مطابق');
  if (!artistCorrectionExperimentEnabled_() || !adminKey_()) throw new Error('توقف: إعدادات الاختبار غير مكتملة');
  const suffix = Utilities.getUuid().replace(/-/g, '').toUpperCase();
  const requestId = 'TEST-' + suffix;
  const changeId = 'TEST-EDIT-' + suffix;
  const read = (out) => JSON.parse(out.getContent());
  const check = (condition, label) => { if (!condition) throw new Error('فشل الاختبار: ' + label); };
  const writeRecord = (kind, record) => sheet_(TABS[kind], HEADERS[kind]).appendRow(HEADERS[kind].map((key) => record[key] == null ? '' : record[key]));
  writeRecord('requests', {
    'رقم الطلب': requestId, 'التاريخ': new Date().toISOString(), 'الحالة': 'معتمد',
    'الاسم (عربي)': 'فنان تجريبي', 'الاسم (إنجليزي)': 'Test Artist',
    'المدينة (عربي)': 'تجربة', 'التخصص (عربي)': 'رسم', 'النبذة (عربي)': 'بيانات تجريبية',
    'عدد الأعمال': 1, 'عدد الشهادات': 0, 'عدد المعارض': 2, 'عدد المقابلات': 0,
    'عدد الإصدارات': 0, 'حالة الحساب': 'نشط'
  });
  const image = 'https://example.invalid/test-image';
  writeRecord('works', {
    'رقم الطلب': requestId, 'ترتيب العمل': 1, 'العنوان (عربي)': 'عمل تجريبي',
    'العنوان (إنجليزي)': 'Test artwork', 'السنة': '2025', 'رابط الصورة': image
  });
  SpreadsheetApp.flush();
  const link = read(createArtistEditLink_({key: adminKey_(), requestId}));
  check(link.ok && link.token, 'إنشاء جلسة الفنان');
  const editor = read(artistEditor_({requestId, token: link.token}));
  check(editor.ok && editor.existingItems.works.length === 1, 'قراءة العمل السابق');
  const original = editor.existingItems.works[0];
  check(original.fileAvailable && original.editable, 'الحفاظ على ملف العمل');
  const start = read(startArtistEdit_({requestId, token: link.token, changeId, profile: {exhibitionCount: 3},
    worksCount: 0, certificatesCount: 0, interviewsCount: 0, releasesCount: 0,
    existingItemChanges: {works: [{order: original.order, revision: original.revision, fields: {'الوصف (عربي)': 'وصف تجريبي جديد'}}]}}));
  check(start.ok, 'حفظ مقترح تعديل الوصف');
  const staged = visibleItemsForRequest_('works', requestId);
  check(staged.length === 1 && !staged[0]['الوصف (عربي)'] && staged[0]['رابط الصورة'] === image, 'عدم تغيير المنشور قبل الاعتماد');
  const complete = read(completeArtistEdit_({requestId, token: link.token, changeId}));
  check(complete.ok, 'إرسال المقترح للمراجعة');
  const approval = read(reviewArtistEdit_({key: adminKey_(), changeId, decision: 'approve', correctionReviewVersion: '1'}));
  check(approval.ok, 'اعتماد التصحيح عبر Google Sheets API (' + String(approval.error || '') + ')');
  const result = visibleItemsForRequest_('works', requestId);
  check(result.length === 1 && result[0]['الوصف (عربي)'] === 'وصف تجريبي جديد' && result[0]['رابط الصورة'] === image, 'حفظ الوصف دون تغيير الصورة أو تكرار العمل');
  check(Number(findRequestRecord_(requestId)['عدد المعارض']) === 3, 'حفظ عدد المعارض');
  Logger.log('نجح الاختبار: تم حفظ وصف العمل بعد الاعتماد دون تغيير الصورة أو تكرار العمل. هذه بيانات وهمية في جدول التجربة.');
}
