import { artistEditFormChanges } from '../assets/js/artist-edit-model.js?v=20261209b';
import { cancelPendingArtistEdit, createApplicationDraftId, createApplicationDraftToken, createArtistEditId, createRequestId, deleteApplicationDraft, saveApplicationDraftInChunks, submitApplicationInChunks, submitArtistEditInChunks } from '../assets/js/sheets-submit.js?v=20261209ci';
import { loadApplicationCompletion, loadApplicationDraft, loadApplicationDraftFiles, loadApplicationDraftStatus, loadArtistEditor, loadSubmissionCapabilities } from '../assets/js/sheets-public.js?v=20261209ce';
import { clearTranslationCacheForText, translateTexts } from '../assets/js/translation.js?v=20261209am';

const form = document.querySelector('#application-form');
const worksList = document.querySelector('#works-list');
const certificatesList = document.querySelector('#certificates-list');
const interviewsList = document.querySelector('#interviews-list');
const releasesList = document.querySelector('#releases-list');
const releasesSection = document.querySelector('#artist-releases-section');
const addInterviewButton = document.querySelector('#add-interview');
const addReleaseButton = document.querySelector('#add-release');
const addWorkButton = document.querySelector('#add-work');
const addCertificateButton = document.querySelector('#add-certificate');
const submitButton = document.querySelector('#submit-button');
const draftTools = document.querySelector('#application-draft-tools');
const draftPrivacyNote = document.querySelector('#draft-privacy-note');
const saveDraftButton = document.querySelector('#save-draft-button');
const draftProgressRow = document.querySelector('#draft-progress-row');
const draftSaveProgressStatus = document.querySelector('#draft-save-progress-status');
const draftSaveProgress = document.querySelector('#draft-save-progress');
const draftSaveProgressPercent = document.querySelector('#draft-save-progress-percent');
const copyDraftLinkButton = document.querySelector('#copy-draft-link-button');
const deleteDraftButton = document.querySelector('#delete-draft-button');
const draftLinkField = document.querySelector('#draft-link-field');
const draftResumeLinkInput = document.querySelector('#draft-resume-link');
const formStatus = document.querySelector('#form-status');
const successPanel = document.querySelector('#success-panel');
const completionReturnContext = document.querySelector('#request-completion-context');
const completionRequestReference = document.querySelector('#request-completion-reference');
const completionRequestMessage = document.querySelector('#request-completion-message');
const completionLinkStatus = document.querySelector('#completion-link-status');
const editBanner = document.querySelector('#artist-edit-banner');
const editLockMessage = document.querySelector('#artist-edit-lock-message');
const cancelPendingEditButton = document.querySelector('#cancel-pending-artist-edit');
const editCapacity = document.querySelector('#artist-edit-capacity');
const editSuccessPanel = document.querySelector('#artist-edit-success');
const editParams = new URLSearchParams(location.search);
const isAdMode = editParams.get('mode') === 'ad';
if (isAdMode) {
  document.body.classList.add('ad-mode');
  const brand = document.querySelector('.apply-header .brand');
  if (brand) {
    brand.removeAttribute('href');
    brand.setAttribute('role', 'img');
  }
}
const editParamsProvided = editParams.has('edit') || editParams.has('token');
const editSessionMarker = 'artistEditSession';
const hasEditSessionMarker = editParams.get(editSessionMarker) === '1';
const artistEditSessionKey = 'basamat.artist-edit-session.v1';
let storedArtistEditContext = {};
try {
  storedArtistEditContext = JSON.parse(sessionStorage.getItem(artistEditSessionKey) || '{}') || {};
} catch {
  storedArtistEditContext = {};
}
const artistEditRequestId = editParamsProvided
  ? (editParams.get('edit') || '')
  : (hasEditSessionMarker ? String(storedArtistEditContext.requestId || '') : '');
const artistEditToken = editParamsProvided
  ? (editParams.get('token') || '')
  : (hasEditSessionMarker ? String(storedArtistEditContext.token || '') : '');
const isArtistEditMode = editParamsProvided || hasEditSessionMarker;
const completionSessionMarker = 'applicationCompletionSession';
const applicationCompletionSessionKey = 'basamat.application-completion-session.v1';
const isRequestCompletionMode = !isArtistEditMode
  && (editParams.has('request') || editParams.get(completionSessionMarker) === '1');
let savedApplicationCompletion = {};
try {
  savedApplicationCompletion = JSON.parse(sessionStorage.getItem(applicationCompletionSessionKey) || '{}') || {};
} catch {
  savedApplicationCompletion = {};
}
let completionRequestId = editParams.get('request') || (editParams.get(completionSessionMarker) === '1'
  ? String(savedApplicationCompletion.requestId || '') : '');
let completionRequestToken = editParams.get('requestToken') || (editParams.get(completionSessionMarker) === '1'
  ? String(savedApplicationCompletion.requestToken || '') : '');
let completionRequestLoaded = false;
let completionUploadStarted = false;
let completionExistingProfileImageAvailable = false;
let completionMessageText = '';
if (isRequestCompletionMode) {
  completionReturnContext.hidden = false;
  if (completionRequestId) completionRequestReference.textContent = completionRequestId;
  form.hidden = true;
  draftTools.hidden = true;
  submitButton.disabled = true;
}
if (editParamsProvided) {
  const validContext = Boolean(artistEditRequestId && artistEditToken);
  if (validContext) {
    try { sessionStorage.setItem(artistEditSessionKey, JSON.stringify({ requestId: artistEditRequestId, token: artistEditToken })); } catch { /* The link still works for this page view. */ }
  }
  try {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete('edit');
    cleanUrl.searchParams.delete('token');
    if (validContext) cleanUrl.searchParams.set(editSessionMarker, '1');
    else cleanUrl.searchParams.delete(editSessionMarker);
    history.replaceState(history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
  } catch { /* Keep the link functional if browser history cannot be updated. */ }
}

function clearArtistEditSession() {
  try { sessionStorage.removeItem(artistEditSessionKey); } catch { /* Nothing to clear. */ }
  try {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete(editSessionMarker);
    history.replaceState(history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
  } catch { /* Nothing to clean. */ }
}

function cleanApplicationCompletionAddress() {
  try {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete('request');
    cleanUrl.searchParams.delete('requestToken');
    const hasValidContext = /^REQ-[A-Za-z0-9-]{1,76}$/.test(completionRequestId)
      && /^[A-Za-z0-9_-]{43}$/.test(completionRequestToken);
    if (hasValidContext) cleanUrl.searchParams.set(completionSessionMarker, '1');
    else cleanUrl.searchParams.delete(completionSessionMarker);
    history.replaceState(history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
  } catch { /* Keep the original email link usable if browser history cannot be updated. */ }
}

function clearApplicationCompletionSession() {
  try { sessionStorage.removeItem(applicationCompletionSessionKey); } catch { /* Nothing to clear. */ }
  completionRequestId = '';
  completionRequestToken = '';
  try {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete('request');
    cleanUrl.searchParams.delete('requestToken');
    cleanUrl.searchParams.delete(completionSessionMarker);
    history.replaceState(history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`);
  } catch { /* Nothing to clean. */ }
}

const objectUrls = new Set();
const maxFileSize = 5 * 1024 * 1024;
const maxInterviews = 500;
const maxReleases = 500;
const socialPlatforms = ['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website', 'store'];
let interviewSequence = 0;
let releaseSequence = 0;
let workSequence = 0;
let certificateSequence = 0;
let currentLang = readInitialLanguage();
const itemNumberFormatters = {
  ar: new Intl.NumberFormat('ar-SA', { minimumIntegerDigits: 2, useGrouping: false }),
  en: new Intl.NumberFormat('en', { minimumIntegerDigits: 2, useGrouping: false })
};
let retryableRequestId = '';
// Only a file that failed before its batch was sent may be replaced while
// preserving the retry id and all previously uploaded batches.
let failedReadInput = null;
let retryReadSafe = true;
let submissionRecoveryBlocked = false;
let retryableEditId = '';
let applicationDraftId = '';
let applicationDraftToken = '';
let applicationDraftResumeUrl = '';
let applicationDraftIsSaved = false;
let applicationDraftRestoring = false;
let applicationDraftRestoreFailed = false;
const applicationDraftMissingInputs = new Set();
let applicationDraftServiceEnabled = !window.SHEETS_WEB_APP_URL;
let artistEditProfile = null;
let artistEditSnapshot = null;
let artistEditInterviewsAvailable = true;
let artistEditReleasesAvailable = true;
let artistEditLockKey = '';
let artistPendingChangeId = '';
let artistEditMessageKey = 'artistEditIntro';
let artistEditLimits = { maxNewInterviews: maxInterviews, maxNewReleases: maxReleases };
let draftTranslationPromise = Promise.resolve();

const contentDrafts = { ar: new Map(), en: new Map() };

const strings = {
  ar: {
    docTitle: 'تقديم الفنان | بصمات فن',
    artistEditDocTitle: 'تعديل ملف الفنان | بصمات فن',
    artistEditEyebrow: 'تعديل ملف فنان معتمد',
    artistEditTitle: 'اقترح تحديث ملفك الفني',
    artistEditIntro: 'يمكنك تحديث عدد المعارض وإضافة أعمال أو شهادات أو مشاركات إعلامية أو إصدارات. لا يمكنك تعديل العناصر المنشورة أو حذفها. تبقى الإضافات خاصة حتى تراجع الإدارة المقترح وتعتمده.',
    artistEditFullIntro: 'يمكنك تعديل بياناتك وأعمالك المحفوظة أو إضافة الجديد. تبقى صورك وملفاتك كما هي، ولن تُنشر التغييرات قبل موافقة الإدارة.',
    artistEditFullHint: 'تظهر بياناتك المحفوظة هنا. عدّل ما تريد وأرسل التغييرات للمراجعة.',
    artistEditSocialsReadOnly: 'روابط التواصل متاحة للعرض فقط حاليًا؛ تواصل مع الإدارة لتحديثها.',
    artistEditSocialsEditable: 'أضف روابطك العامة أو عدّلها؛ لن تظهر التغييرات حتى توافق الإدارة.',
    artistEditExistingFile: 'المرفق السابق محفوظ؛ لا تحتاج إلى إعادة رفعه.',
    artistEditNoExistingFile: 'لا يوجد مرفق محفوظ لهذا العنصر.',
    artistEditAmbiguous: 'يتعذر تعديل هذا العنصر تلقائيًا؛ تواصل مع الإدارة للمساعدة.',
    artistEditExistingUnavailable: 'تعذر إرسال تصحيحات البيانات المحفوظة حاليًا. تواصل مع الإدارة.',
    artistEditExhibitionsHint: 'يمكنك تحديث عدد المعارض وإضافة مشاركات إعلامية أو أعمال أو شهادات أو إصدارات. لا يمكن تعديل البيانات الأساسية أو العناصر المنشورة من هذا الرابط.',
    artistEditLoading: 'جارٍ التحقق من رابط الدخول…',
    artistEditInvalid: 'رابط الدخول غير صالح أو لم يعد مفعّلًا. تواصل مع المسؤول لطلب رابط جديد.',
    artistEditPending: 'لديك تعديل بانتظار مراجعة الإدارة. يمكنك الانتظار أو سحب المقترح السابق لإرسال تعديل جديد.',
    artistEditApproving: 'جارٍ اعتماد تعديلك أو التحقق من نتيجته. لا يمكن سحبه الآن؛ تواصل مع الإدارة.',
    artistEditPendingLegacy: 'لديك تعديل بانتظار مراجعة الإدارة. تواصل مع الإدارة إذا أردت سحبه.',
    artistEditCancel: 'سحب التعديل السابق',
    artistEditCancelConfirm: 'هل تريد سحب التعديل السابق؟ لن تراجعه الإدارة ولن يتغير المنشور. ستحتاج لإعادة إدخال التغييرات وإرفاق الملفات الجديدة مجددًا عند إرسال طلب جديد.',
    artistEditCancelFailed: 'تعذر سحب التعديل. قد تكون الإدارة بدأت مراجعته؛ أعد فتح الصفحة للتحقق.',
    artistEditUploading: 'يبدو أن محاولة رفع سابقة لم تكتمل. يمكنك إعادة إرسال التعديل؛ ستبقى الملفات غير منشورة حتى الاعتماد.',
    artistEditCapacity: (works, certificates, interviews, releases, interviewsRoom, releasesRoom) => `في الملف ${works} عمل و${certificates} شهادة و${interviews} ظهور إعلامي و${releases} إصدار. لا يوجد حد عددي ثابت للأعمال والشهادات؛ والمتاح إضافة ${interviewsRoom} ظهور إعلامي و${releasesRoom} إصدار.`,
    artistEditSubmit: 'إرسال التعديلات للمراجعة',
    artistEditSending: 'جارٍ إرسال التعديلات والروابط…',
    artistEditProgress: (completed, total) => `جارٍ إرسال ${completed} من ${total} ملفًا أو رابطًا…`,
    artistEditNoChanges: 'لم تغيّر أي بيانات أو تضف عناصر جديدة.',
    artistEditSuccessEyebrow: 'وصل اقتراحك',
    artistEditSuccessTitle: 'شكرًا، استلمنا التعديلات',
    artistEditSuccessText: 'لم تتغير بياناتك المنشورة بعد. ستظهر التغييرات بعد مراجعة الإدارة وموافقتها.',
    artistEditItemLimit: 'تجاوزت السعة المتاحة للظهور الإعلامي أو الإصدارات (حتى 500 من كل نوع). لا يوجد حد عددي ثابت للأعمال والشهادات، مع بقاء حدود حجم الملفات والتخزين الفعلي.',
    artistEditInterviewsUnavailable: 'لا يدعم رابط التعديل الحالي الحضور الإعلامي بعد. حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا.',
    artistEditReleasesUnavailable: 'لا يدعم رابط التعديل الحالي الإصدارات بعد. حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا.',
    artistEditLinkError: 'تعذر التحقق من رابط الفنان. تأكد من اتصالك ثم أعد المحاولة.',
    skip: 'انتقل إلى النموذج',
    brandTag: 'تقديم الفنان',
    artistAccess: 'فنان معتمد؟ تحديث ملفي الفني',
    languageLabel: 'اللغة',
    translatingContent: 'جارٍ إعداد الترجمة الآلية للمعلومات…',
    translationNotice: 'تُترجم الحقول العامة الناقصة عبر خدمة Google عند تبديل اللغة. راجع الترجمة؛ الاسم الفني يحتاج تهجئة إنجليزية يكتبها الفنان، ولا تُرسل بيانات التواصل.',
    translationReview: 'أُضيفت ترجمة آلية؛ راجعها وصححها قبل الإرسال.',
    translationUnavailable: 'تعذر إكمال بعض الترجمات؛ يمكنك كتابتها يدويًا أو المحاولة لاحقًا.',
    completionReturnTitle: 'استكمال الطلب',
    completionReturnText: 'هذا الرابط مرتبط بطلبك؛ راجع المطلوب أدناه وحدّث البيانات أو الملفات اللازمة. ستبقى بقية بيانات الطلب كما هي.',
    completionReturnReference: 'رقم الطلب المرجعي:',
    completionMessageLabel: 'رسالة فريق المراجعة',
    completionKeepFile: 'المرفق الحالي محفوظ. اختر ملفًا فقط إذا أردت استبداله.',
    completionSubmit: 'إرسال الاستكمال للمراجعة',
    completionLoading: 'جارٍ التحقق من رابط الاستكمال وتحميل بيانات الطلب…',
    completionLoaded: 'حُمّلت بيانات الطلب. عدّل المطلوب ثم أرسل الاستكمال.',
    completionUploading: 'توقّف رفع سابق قبل اكتماله. تحقّق من الملفات ثم أعد إرسال الطلب نفسه.',
    completionSuccessEyebrow: 'وصل الاستكمال',
    completionSuccessTitle: 'شكرًا، أُرسل تحديث الطلب',
    completionSuccessText: 'حُفظت التحديثات في الطلب نفسه وأُعيد إلى فريق المراجعة. احتفظ برقم الطلب للمتابعة.',
    completionLinkInvalid: 'رابط الاستكمال غير صالح أو لم يعد متاحًا. افتح أحدث رسالة وصلتك من بصمات فن أو تواصل مع فريق المراجعة.',
    completionUnavailable: 'تعذر تحميل طلب الاستكمال. تحقق من اتصالك ثم أعد فتح رابط البريد الرسمي.',
    completionBackendOutdated: 'خدمة استكمال الطلب غير منشورة بعد. لم تُرسل أي بيانات. حدّث Code.gs وانشر النسخة التي تدعم استكمال الطلبات.',
    completionNotAvailable: 'لم يعد هذا الطلب بانتظار الاستكمال. تواصل مع فريق المراجعة إذا كنت تحتاج إلى مساعدة.',
    completionCannotRemoveItems: 'للحفاظ على بيانات الطلب، لا يمكن حذف عناصره أثناء الاستكمال. أبقِ العناصر الحالية وأضف أو حدّث ما طُلب.',
    completionEmailInvalid: 'أدخل بريد الطلب الصحيح قبل إرسال الاستكمال.',
    eyebrow: 'خطوة واحدة لبداية ملفك الفني',
    title: 'قدّم أعمالك<br /><em>بثقة واحترافية</em>',
    intro: 'أدخل معلوماتك، أضف أعمالك وشهاداتك وإصداراتك إن رغبت، وراجع كل ملف قبل الإرسال. لن يظهر ملفك للعامة قبل مراجعته واعتماده.',
    stepsLabel: 'مراحل الطلب',
    num1: '١',
    num2: '٢',
    num3: '٣',
    num4: '٤',
    num5: '٥',
    num6: '٦',
    step1: 'بياناتك',
    step2: 'أعمالك',
    step3: 'شهاداتك',
    step4: 'حضورك الإعلامي',
    step5: 'إصداراتك',
    step6: 'التواصل',
    contactTitle: 'التواصل',
    contactHint: 'أضف طرق التواصل التي تريد إظهارها للزوار؛ البريد العام ورابط واتساب والروابط الاجتماعية ستظهر بعد اعتماد الطلب. بريد الطلب والجوال أدناه للإدارة فقط.',
    privacyStrong: 'الخصوصية واعتماد النشر.',
    privacyText: 'تراجع الإدارة المعلومات والملفات قبل نشرها. يبقى بريد الطلب والجوال الخاصان مخفيين؛ أما البريد العام ورابط واتساب اللذان تضيفهما هنا فيظهران للزوار بعد اعتماد الطلب. لا تُنشر ملفات الشهادات تلقائيًا.',
    artistDetailsTitle: 'بيانات الفنان',
    artistDetailsHint: 'هذه المعلومات تكوّن مقدمة ملفك العام.',
    artistImageTitle: 'صورة شخصية أو شعار',
    artistImageHint: 'JPG أو PNG أو WebP · حتى 5 MB — تظهر أول شيء عند مسح البطاقة.',
    displayNameAr: 'الاسم الفني بالعربية',
    displayNameArPh: 'اكتب الاسم كما تريد ظهوره بالعربية',
    displayNameEn: 'الاسم الفني بالإنجليزية (اختياري)',
    displayNameEnPh: 'اكتب التهجئة الإنجليزية للاسم كما تريد ظهورها',
    city: 'المدينة',
    cityPh: 'مثال: الرياض',
    specialty: 'التخصص الفني',
    specialtyPh: 'مثال: رسم، نحت، تصوير',
    bio: 'نبذة قصيرة',
    bioPh: 'اكتب نبذة موجزة عن تجربتك الفنية…',
    exhibitionCount: 'عدد المعارض التي شاركت فيها',
    exhibitionCountHint: 'أدخل 0 إذا لم تشارك في معارض. سيظهر العدد في ملخص ملفك العام.',
    socialsTitle: 'روابط التواصل العامة (اختياري)',
    publicWhatsapp: 'رابط واتساب العام',
    publicEmail: 'البريد الإلكتروني العام',
    publicWhatsappInvalid: 'أدخل رابط واتساب بصيغة https://wa.me/ متبوعًا برقم الهاتف مع رمز الدولة.',
    instagram: 'إنستغرام',
    x: 'إكس',
    facebook: 'فيسبوك',
    linkedin: 'لينكدإن',
    youtube: 'يوتيوب',
    tiktok: 'تيك توك',
    behance: 'بيهانس',
    snapchat: 'سناب شات',
    website: 'موقع الفنان',
    onlineStore: 'المتجر الإلكتروني',
    privateTitle: 'بيانات التواصل — للإدارة فقط',
    privateHint: 'يبقى بريد الطلب ورقم الجوال خاصين بالإدارة ولا يظهران عند مسح البطاقة.',
    email: 'البريد الإلكتروني',
    phone: 'رقم الجوال',
    worksTitle: 'الأعمال الفنية',
    worksHint: 'أضف أعمالك دون حد عددي ثابت. الصيغ المقبولة: JPG أو PNG أو WebP؛ حتى 5 MB لكل ملف، وقد يستغرق رفع القوائم الكبيرة وقتًا أطول بحسب سعة التخزين المتاحة.',
    addWork: '+ أضف عملًا آخر',
    certificatesTitle: 'الشهادات والمستندات',
    certificatesHint: 'اختياري — أضف ما يدعم ملفك الفني دون حد عددي ثابت؛ حتى 5 MB لكل ملف، وستراجع الإدارة المستندات قبل النشر.',
    addCertificate: '+ أضف شهادة أخرى',
    certificatesHint2: 'يمكن إرفاق صورة أو PDF، بحد أقصى 5 MB لكل ملف.',
    interviewsTitle: 'الحضور الإعلامي',
    interviewsHint: 'اختياري — أضف عنوانًا ورابطًا عامًا يبدأ بـ HTTPS لكل ظهور إعلامي. لن يظهر قبل اعتماد الإدارة.',
    addInterview: '+ أضف ظهورًا إعلاميًا',
    interviewLegend: 'تفاصيل الظهور الإعلامي',
    releasesTitle: 'إصدارات الفنان',
    releasesHint: 'اختياري — أضف برامج أو كتبًا أو ورشًا أو دورات. يمكنك ترك القسم فارغًا؛ وتظهر الإصدارات في ملفك العام بعد اعتماد الطلب. الرابط اختياري.',
    addRelease: '+ أضف إصدارًا',
    releaseLegend: 'تفاصيل الإصدار',
    releaseType: 'نوع الإصدار',
    releaseTypePh: 'مثال: برنامج، كتاب، ورشة، دورة، معرض، أو غير ذلك',
    releaseTitle: 'اسم الإصدار',
    releaseTitlePh: 'مثال: برنامج فني مجتمعي',
    releaseDescription: 'وصف مختصر',
    releaseDescriptionPh: 'اكتب نبذة قصيرة عن البرنامج أو الكتاب أو النشاط',
    releaseUrl: 'رابط الإصدار (اختياري)',
    releaseUrlPh: 'https://example.com/release',
    releaseUrlHint: 'إذا أضفت رابطًا، يجب أن يبدأ بـ https://.',
    removeRelease: 'إزالة الإصدار',
    releaseNumber: (number) => `الإصدار ${number}`,
    interviewTitle: 'عنوان الظهور الإعلامي أو وصفه',
    interviewTitlePh: 'مثال: ظهور إعلامي عن الفن المعاصر',
    interviewUrl: 'رابط الظهور الإعلامي على HTTPS',
    interviewUrlPh: 'https://example.com/media',
    interviewUrlHint: 'الصق رابطًا عامًا يبدأ بـ https://.',
    removeInterview: 'إزالة الظهور الإعلامي',
    interviewNumber: (number) => `الظهور الإعلامي ${number}`,
    consent: 'أؤكد أن المعلومات والملفات تخصني أو أملك حق مشاركتها، وأوافق على مراجعتها ونشر ما تعتمده الإدارة. إذا أضفت بريدًا عامًا أو رابط واتساب، أوافق على ظهورهما للزوار بعد اعتماد الطلب؛ ويبقى بريد الطلب والجوال الخاصان بالإدارة مخفيين.',
    draftToolsTitle: 'تنبيه',
    draftPrivacy: 'تعذّر التحقق من جاهزية خدمة المسودات عبر الشيت. لن تُرسل بيانات المسودة أو مرفقاتها قبل التحقق من الاتصال بالخدمة.',
    draftPrivacyEnabled: 'تظل المسودة غير المعتمدة قابلة للاستعادة لمدة 30 يومًا من آخر حفظ مكتمل.',
    draftPrivacyLocal: 'معاينة محلية فقط: المسودات مؤقتة في ذاكرة خادم المعاينة، ولا تُرسل إلى Google، وقد تُفقد عند إعادة تشغيل الخادم. لا تستخدم بيانات حقيقية أو ملفات حساسة؛ هذه المعاينة لا توفر حفظًا دائمًا أو استعادة موثوقة عبر الأجهزة.',
    saveDraft: 'حفظ المسودة وإرسال رابط العودة',
    updateDraft: 'تحديث المسودة المحفوظة',
    copyDraftLink: 'نسخ رابط الاستعادة',
    draftLinkLabel: 'رابط استعادة خاص — لا تشاركه',
    deleteDraft: 'حذف المسودة المحفوظة',
    draftSaving: (completed, total) => total ? `جارٍ رفع ${completed} من ${total} ملفًا (${Math.round(completed / total * 100)}٪)…` : 'جارٍ حفظ بيانات المسودة…',
    draftProgressStatus: (completed, total, percentage) => `جارٍ حفظ المسودة — تم رفع ${completed} من ${total} ${total === 1 ? 'ملف' : 'ملفات'} (${percentage}٪)`,
    draftProgressFinalizing: (total) => `اكتمل رفع ${total === 1 ? 'الملف' : 'كل الملفات'} (${total}/${total}) — جارٍ إنهاء الحفظ…`,
    draftProgressLabel: 'تقدم حفظ المسودة ورفع المرفقات',
    draftProgressWorking: 'جارٍ حفظ بيانات المسودة…',
    draftSavedEmail: 'حُفظت المسودة وأُرسل رابط الاستعادة إلى بريدك. يمكنك نسخ الرابط أيضًا.',
    draftSavedCopy: 'حُفظت المسودة، لكن تعذر إرسال البريد. انسخ رابط الاستعادة واحفظه في مكان آمن.',
    draftRestoring: (completed, total) => total ? `جارٍ استعادة المرفقات ${completed} من ${total}…` : 'جارٍ استعادة بيانات المسودة…',
    draftRestoringButton: 'جارٍ استعادة المسودة…',
    retryDraftRestore: 'إعادة محاولة استعادة المسودة',
    draftRestored: 'استُعيدت المسودة. يمكنك متابعة العمل ثم حفظها مجددًا.',
    draftRestorePartial: 'استُعيدت البيانات، لكن تعذّر تنزيل بعض المرفقات. احتفظ بالرابط، ثم أعد محاولة الاستعادة أو اختر الملفات الناقصة يدويًا. لن تتمكن من الحفظ أو الإرسال قبل اكتمال المرفقات.',
    draftAttachmentsReady: 'اكتملت المرفقات الناقصة يدويًا. يمكنك الآن متابعة الطلب أو تحديث المسودة.',
    draftEmailRequired: 'تعذّر التحقق من بريد الطلب. راجع خانة «البريد الإلكتروني» ضمن بيانات التواصل الخاصة بالإدارة، واكتبه دون فراغات أو رموز إضافية (مثل name@example.com)؛ البريد العام لا يُستخدم لرابط الاستعادة.',
    draftDataInvalid: 'تعذر التحقق من بعض بيانات المسودة أو روابطها. راجع الحقول والروابط ثم حاول الحفظ مجددًا.',
    draftNothingToSave: 'أدخل بعض البيانات أو أضف ملفًا قبل حفظ المسودة.',
    draftBackendOutdated: 'اتصال Apps Script لا يعلن حاليًا أن خدمة المسودات متاحة. لم تُرسل بياناتك؛ تحقّق من استجابة خدمة الشيت.',
    draftStorageUnavailable: 'لا تتوفر خدمة حفظ المسودات الآن. حاول مرة أخرى لاحقًا.',
    draftSaveFailed: 'تعذر حفظ المسودة. تحقق من اتصالك ومساحة تخزين الملفات ثم حاول مجددًا.',
    draftSaveUnverified: 'تعذر التحقق من اكتمال الحفظ. افتح رابط البريد أو حاول مجددًا.',
    draftLinkCopied: 'نُسخ رابط الاستعادة. احتفظ به سرًا.',
    draftLinkSelect: 'حُدد الرابط. انسخه يدويًا ثم احتفظ به سرًا.',
    draftDeleteConfirm: 'هل تريد إزالة هذه المسودة وإبطال رابطها؟ قد تبقى ملفاتها في مهملات الخدمة وفق سياسة الحساب.',
    draftDeleted: 'حُذفت المسودة من الخدمة؛ وقد تحتفظ بها مهملات التخزين وفق سياسة الحساب.',
    draftLinkInvalid: 'رابط الاستعادة غير صالح أو لم يعد متاحًا.',
    draftExpired: 'انتهت صلاحية رابط المسودة ولم تعد متاحة. يمكنك بدء طلب جديد.',
    draftRestoreFailed: 'تعذرت استعادة المسودة الآن. بقي رابطك محفوظًا؛ اضغط «إعادة محاولة استعادة المسودة» ولا تحفظ نموذجًا فارغًا.',
    submit: 'إرسال الطلب',
    submitArrow: '←',
    successEyebrow: 'وصل طلبك',
    successTitle: 'شكرًا لمشاركتنا أعمالك',
    successText: 'استلمنا طلبك للمراجعة. بعد الموافقة ستظهر صفحة ملفك، ويمكنك تحديث عدد المعارض وإضافة أعمال أو شهادات أو مشاركات إعلامية أو إصدارات لاحقًا عبر رابط تعديل خاص يرسله المسؤول. احتفظ برقم الطلب.',
    referenceLabel: 'رقم الطلب',
    backHome: 'العودة للرئيسية',
    footerNote: 'نسخة تجريبية — لا تستخدم لإرسال بيانات حقيقية.',
    workLegend: 'تفاصيل العمل',
    workTitle: 'اسم العمل',
    workTitlePh: 'عنوان العمل',
    workYear: 'سنة الإنجاز',
    workMedium: 'الخامة أو التقنية',
    workMediumPh: 'مثال: ألوان أكريليك على قماش',
    workDescription: 'وصف مختصر (اختياري)',
    workDescriptionPh: 'ما الفكرة أو القصة خلف هذا العمل؟',
    certificateLegend: 'تفاصيل الشهادة',
    certificateTitle: 'اسم الشهادة',
    certificateTitlePh: 'مثال: شهادة مشاركة',
    certificateIssuer: 'جهة الإصدار',
    certificateIssuerPh: 'اسم الجهة',
    certificateYear: 'سنة الإصدار',
    removeWork: 'إزالة العمل',
    removeCertificate: 'إزالة الشهادة',
    workNumber: (number) => `العمل ${number}`,
    certificateNumber: (number) => `الشهادة ${number}`,
    workImageTitle: 'صورة العمل',
    certificateFileTitle: 'ملف الشهادة',
    workImageHint: 'JPG أو PNG أو WebP · حتى 5 MB',
    certificateFileHint: 'صورة أو PDF · حتى 5 MB',
    chooseFile: 'اختيار ملف',
    replaceFile: 'استبدال',
    fileReadFailed: 'تعذرت قراءة هذا الملف. نزّله على جهازك وأعد اختياره، ثم حاول مجددًا. لن تُحذف بيانات النموذج.',
    fileReadUnknown: 'تعذرت قراءة أحد المرفقات. نزّل الملفات على جهازك وأعد اختيارها، ثم حاول مجددًا. لن تُحذف بيانات النموذج.',
    fileReadNeedsReview: 'تعذرت قراءة ملف بعد محاولة سابقة غير مؤكدة. لا تعِد الإرسال الآن؛ احتفظ بهذه الصفحة وتواصل مع الإدارة للتحقق من الطلب.',
    uploadTooLarge: 'حجم الملف أكبر من 5 MB؛ اختر ملفًا أصغر.',
    uploadInvalidImage: 'اختر صورة JPG أو PNG أو WebP.',
    uploadInvalidFile: 'اختر صورة أو ملف PDF.',
    uploadDragError: 'لم نتمكن من قراءة الملف المسحوب؛ استخدم زر اختيار ملف.',
    removeFile: 'إزالة',
    sending: 'جارٍ إرسال الطلب والملفات…',
    uploadProgress: (completed, total) => `جارٍ إرسال ${completed} من ${total} ملفًا أو رابطًا…`,
    uploadFilesMissing: 'تعذر مطابقة الملفات والروابط مع عناصر الطلب.',
    uploadUnverified: 'تعذر التحقق من اكتمال الإرسال. قد يكون الطلب وصل؛ أعد المحاولة دون تغيير البيانات.',
    uploadIncomplete: 'لم يكتمل رفع كل الملفات بعد. أعد المحاولة دون تغيير البيانات لإكمال الطلب.',
    completeRequired: 'أكمل الحقول المطلوبة.',
    completeFiles: 'أكمل اختيار الملفات المطلوبة أو اختر ملفات صالحة.',
    addOneWork: 'أضف عملًا فنيًا واحدًا على الأقل.',
    uploadProtocolOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم قوائم الأعمال والشهادات الكبيرة.',
    interviewLinksOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم روابط الحضور الإعلامي.',
    releaseLinksOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم إصدارات الفنان.',
    publicSocialsOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم البريد العام وروابط واتساب. لم يُرسل الطلب بعد.',
    applicationItemLimit: 'حد الظهور الإعلامي والإصدارات 500 لكل نوع. لا يوجد حد عددي ثابت للأعمال والشهادات؛ وتبقى الملفات خاضعة لحجم الملف وسعة التخزين المتاحة.',
    submitError: 'تعذر إرسال الطلب. حاول مرة أخرى.',
    unexpectedError: 'حدث خطأ غير متوقع.'
  },
  en: {
    docTitle: 'Artist Application | Basamat Fann',
    artistEditDocTitle: 'Edit Artist Profile | Basamat Fann',
    artistEditEyebrow: 'Update an approved artist profile',
    artistEditTitle: 'Suggest updates to your profile',
    artistEditIntro: 'Update your exhibition count or add artworks, certificates, media appearances, and releases. Published items cannot be changed here. Additions stay private until the admin reviews and approves the proposal.',
    artistEditFullIntro: 'Edit your saved profile and items or add new ones. Existing files stay in place, and changes are not published until approved.',
    artistEditFullHint: 'Your saved information appears here. Edit what you need and send it for review.',
    artistEditSocialsReadOnly: 'Contact links are currently read-only. Contact the team to change them.',
    artistEditSocialsEditable: 'Add or edit public links; changes appear only after admin approval.',
    artistEditExistingFile: 'Your existing attachment is saved; there is no need to upload it again.',
    artistEditNoExistingFile: 'There is no saved attachment for this item.',
    artistEditAmbiguous: 'This item cannot be edited automatically; contact the team for help.',
    artistEditExistingUnavailable: 'Changes to saved information cannot be submitted right now. Contact the team.',
    artistEditExhibitionsHint: 'Update your exhibition count or add media appearances, artworks, certificates, and releases. Profile details and published items cannot be changed through this link.',
    artistEditLoading: 'Checking your access link…',
    artistEditInvalid: 'This access link is invalid or no longer active. Ask the admin for a new link.',
    artistEditPending: 'A proposal is waiting for review. You can wait or withdraw it to send a new one.',
    artistEditApproving: 'Your proposal is being approved or its outcome is being checked. It cannot be withdrawn now; contact the admin.',
    artistEditPendingLegacy: 'A proposal is waiting for review. Contact the admin if you want to withdraw it.',
    artistEditCancel: 'Withdraw previous proposal',
    artistEditCancelConfirm: 'Withdraw the previous proposal? It will no longer be reviewed, and published content will not change. You will need to re-enter your changes and attach any new files again when submitting a new proposal.',
    artistEditCancelFailed: 'Could not withdraw the proposal. The admin may have started reviewing it; reload the page to check.',
    artistEditUploading: 'A previous upload may not have finished. You can submit the proposal again; files stay unpublished until approval.',
    artistEditCapacity: (works, certificates, interviews, releases, interviewsRoom, releasesRoom) => `Your profile has ${works} artworks, ${certificates} certificates, ${interviews} media appearances, and ${releases} releases. Artworks and certificates have no fixed item-count cap; you can add up to ${interviewsRoom} media appearances and ${releasesRoom} releases.`,
    artistEditSubmit: 'Send changes for review',
    artistEditSending: 'Sending your changes and links…',
    artistEditProgress: (completed, total) => `Sending ${completed} of ${total} files or links…`,
    artistEditNoChanges: 'No profile details changed and no new items were added.',
    artistEditSuccessEyebrow: 'Proposal received',
    artistEditSuccessTitle: 'Thank you; we received your changes',
    artistEditSuccessText: 'Your published profile has not changed yet. Updates will appear after admin review and approval.',
    artistEditItemLimit: 'The available capacity for media appearances or releases was exceeded (up to 500 of each). Artworks and certificates have no fixed item-count cap, but file size and available storage still apply.',
    artistEditInterviewsUnavailable: 'This edit service does not support media appearances yet. Update and redeploy Code.gs in Apps Script.',
    artistEditReleasesUnavailable: 'This edit service does not support releases yet. Update and redeploy Code.gs in Apps Script.',
    artistEditLinkError: 'Could not verify the access link. Check your connection and try again.',
    skip: 'Skip to the application form',
    brandTag: 'Artist application',
    artistAccess: 'Approved artist? Update my profile',
    languageLabel: 'Language',
    translatingContent: 'Translating the information automatically…',
    translationNotice: 'Missing public fields are translated through Google when you switch languages. Review the result; the artist name needs a preferred English spelling, and contact details are not sent.',
    translationReview: 'Automatic translations are ready; review and correct them before sending.',
    translationUnavailable: 'Some translations could not be completed; enter them manually or try again later.',
    completionReturnTitle: 'Complete your application',
    completionReturnText: 'This secure link is connected to your request. Review the message below and update the requested details or files. The rest of your request will be kept.',
    completionReturnReference: 'Application reference:',
    completionMessageLabel: 'Review team message',
    completionKeepFile: 'The current attachment will be kept. Choose a file only if you want to replace it.',
    completionSubmit: 'Send updated application for review',
    completionLoading: 'Verifying the completion link and loading your application…',
    completionLoaded: 'Your application is loaded. Make the requested changes, then send the update.',
    completionUploading: 'A previous update stopped before finishing. Check the files and resubmit the same application.',
    completionSuccessEyebrow: 'Update received',
    completionSuccessTitle: 'Thank you, your application was updated',
    completionSuccessText: 'Your updates were saved to the same application and sent back to the review team. Keep the reference number.',
    completionLinkInvalid: 'This completion link is invalid or no longer available. Open the latest email from Basamat Fann or contact the review team.',
    completionUnavailable: 'The completion request could not be loaded. Check your connection and reopen the official email link.',
    completionBackendOutdated: 'The request-completion service is not deployed yet. No data was sent. Update and deploy Code.gs with request completion support.',
    completionNotAvailable: 'This application is no longer awaiting completion. Contact the review team if you need help.',
    completionCannotRemoveItems: 'To protect your application data, existing items cannot be deleted during completion. Keep them and add or update what was requested.',
    completionEmailInvalid: 'Enter a valid application email before sending the update.',
    eyebrow: 'One step to start your artist profile',
    title: 'Share your work<br /><em>with confidence</em>',
    intro: 'Enter your details, add your works, certificates, and any releases, and review every file before sending. Your profile will not be public until it has been reviewed and approved.',
    stepsLabel: 'Application steps',
    num1: '1',
    num2: '2',
    num3: '3',
    num4: '4',
    num5: '5',
    num6: '6',
    step1: 'Your details',
    step2: 'Your works',
    step3: 'Your certificates',
    step4: 'Media presence',
    step5: 'Releases',
    step6: 'Contact',
    contactTitle: 'Contact',
    contactHint: 'Add the contact methods you want visitors to see. Public email, WhatsApp, and social links appear after the application is approved; the application email and mobile number below are admin-only.',
    privacyStrong: 'Privacy and publication approval.',
    privacyText: 'The team reviews information and files before publication. Your application email and private mobile number stay hidden; any public email or WhatsApp link entered here appears to visitors only after approval. Certificate uploads are not published automatically.',
    artistDetailsTitle: 'Artist details',
    artistDetailsHint: 'This information introduces your public profile.',
    artistImageTitle: 'Personal photo or logo',
    artistImageHint: 'JPG, PNG, or WebP · up to 5 MB — shown first when the card is scanned.',
    displayNameAr: 'Artist name in Arabic',
    displayNameArPh: 'Enter the artist name as it should appear in Arabic',
    displayNameEn: 'Artist name in English (optional)',
    displayNameEnPh: 'Enter the preferred English spelling of the artist name',
    city: 'City',
    cityPh: 'Example: Riyadh',
    specialty: 'Artistic specialty',
    specialtyPh: 'Example: painting, sculpture, photography',
    bio: 'Short bio',
    bioPh: 'Write a brief note about your artistic experience…',
    exhibitionCount: 'Number of exhibitions you have participated in',
    exhibitionCountHint: 'Enter 0 if you have not participated in any exhibitions. This count appears on your public profile.',
    socialsTitle: 'Public contact links (optional)',
    publicWhatsapp: 'Public WhatsApp link',
    publicEmail: 'Public email address',
    publicWhatsappInvalid: 'Use a WhatsApp link in the format https://wa.me/ followed by the phone number with country code.',
    instagram: 'Instagram',
    x: 'X',
    facebook: 'Facebook',
    linkedin: 'LinkedIn',
    youtube: 'YouTube',
    tiktok: 'TikTok',
    behance: 'Behance',
    snapchat: 'Snapchat',
    website: 'Artist website',
    onlineStore: 'Online store',
    privateTitle: 'Contact details — admin only',
    privateHint: 'The application email and mobile number remain admin-only and never appear on the scanned profile.',
    email: 'Email address',
    phone: 'Mobile number',
    worksTitle: 'Artworks',
    worksHint: 'Add artworks without a fixed item-count cap. JPG, PNG, or WebP; up to 5 MB per file. Large submissions may take longer depending on available storage.',
    addWork: '+ Add another work',
    certificatesTitle: 'Certificates & documents',
    certificatesHint: 'Optional — add any number of certificates or documents; up to 5 MB per file. The admin will review them before publication.',
    addCertificate: '+ Add another certificate',
    certificatesHint2: 'You can attach an image or PDF, up to 5 MB per file.',
    interviewsTitle: 'Media presence',
    interviewsHint: 'Optional — add a title and public HTTPS link for each media appearance. Links appear only after admin approval.',
    addInterview: '+ Add media appearance',
    interviewLegend: 'Media appearance details',
    releasesTitle: 'Artist releases',
    releasesHint: 'Optional — add programs, books, workshops, or courses. You can leave this section empty. Releases appear on your public profile after the application is approved; links are optional.',
    addRelease: '+ Add a release',
    releaseLegend: 'Release details',
    releaseType: 'Release type',
    releaseTypePh: 'e.g. program, book, workshop, course, exhibition, or another type',
    releaseTitle: 'Release title',
    releaseTitlePh: 'Example: Community art program',
    releaseDescription: 'Short description',
    releaseDescriptionPh: 'Briefly describe the program, book, or activity',
    releaseUrl: 'Release link (optional)',
    releaseUrlPh: 'https://example.com/release',
    releaseUrlHint: 'If you add a link, it must start with https://.',
    removeRelease: 'Remove release',
    releaseNumber: (number) => `Release ${number}`,
    interviewTitle: 'Media appearance title or description',
    interviewTitlePh: 'Example: An artist feature on contemporary art',
    interviewUrl: 'HTTPS media link',
    interviewUrlPh: 'https://example.com/media',
    interviewUrlHint: 'Paste a public link that begins with https://.',
    removeInterview: 'Remove media appearance',
    interviewNumber: (number) => `Media appearance ${number}`,
    consent: 'I confirm that the information and files are mine or I have the right to share them. I agree to review and publication of approved material. If I add a public email or WhatsApp link, I consent to showing it to visitors after approval; my application email and private mobile number stay hidden.',
    draftToolsTitle: 'Notice',
    draftPrivacy: 'We could not verify that draft recovery is available through Sheets. Draft details and attachments will not be sent until the service connection can be confirmed.',
    draftPrivacyEnabled: 'Unapproved drafts can be restored for 30 days after the last completed save.',
    draftPrivacyLocal: 'Local preview only: drafts are temporary in the preview server memory, are not sent to Google, and may be lost when the server restarts. Do not enter real personal data or sensitive files; this preview does not provide durable storage or reliable cross-device recovery.',
    saveDraft: 'Save draft and email recovery link',
    updateDraft: 'Update saved draft',
    copyDraftLink: 'Copy recovery link',
    draftLinkLabel: 'Private recovery link — do not share it',
    deleteDraft: 'Delete saved draft',
    draftSaving: (completed, total) => total ? `Uploading ${completed} of ${total} files (${Math.round(completed / total * 100)}%)…` : 'Saving your draft details…',
    draftProgressStatus: (completed, total, percentage) => `Saving draft — ${completed} of ${total} file${total === 1 ? '' : 's'} uploaded (${percentage}%)`,
    draftProgressFinalizing: (total) => `All ${total} file${total === 1 ? '' : 's'} uploaded (${total}/${total}) — finishing save…`,
    draftProgressLabel: 'Draft saving and attachment upload progress',
    draftProgressWorking: 'Saving your draft details…',
    draftSavedEmail: 'Draft saved and a recovery link was emailed to you. You can copy the link too.',
    draftSavedCopy: 'Draft saved, but the email could not be sent. Copy the recovery link and keep it somewhere safe.',
    draftRestoring: (completed, total) => total ? `Restoring attachments ${completed} of ${total}…` : 'Restoring your draft details…',
    draftRestoringButton: 'Restoring draft…',
    retryDraftRestore: 'Retry draft recovery',
    draftRestored: 'Draft restored. Continue editing and save again when you are ready.',
    draftRestorePartial: 'Your details were restored, but some attachments could not be downloaded. Keep the recovery link, retry recovery, or choose the missing files manually. Saving or submitting stays disabled until every attachment is available.',
    draftAttachmentsReady: 'The missing attachments are now available. You can continue or update the saved draft.',
    draftEmailRequired: 'We could not verify the private application email. Check the Email field under Contact details and enter it without spaces or extra symbols (for example, name@example.com); the public email is not used for draft recovery.',
    draftDataInvalid: 'Some draft fields or links could not be validated. Review them and try saving again.',
    draftNothingToSave: 'Enter some details or add a file before saving a draft.',
    draftBackendOutdated: 'The connected Apps Script endpoint does not currently report draft recovery as available. No draft data was sent; check the Sheets service response.',
    draftStorageUnavailable: 'Draft saving is unavailable right now. Please try again later.',
    draftSaveFailed: 'Could not save the draft. Check your connection and available file storage, then try again.',
    draftSaveUnverified: 'Could not verify that the draft finished saving. Open the email link or try again.',
    draftLinkCopied: 'Recovery link copied. Keep it private.',
    draftLinkSelect: 'The link is selected. Copy it manually and keep it private.',
    draftDeleteConfirm: 'Remove this draft and invalidate its recovery link? Its files may remain in the service trash according to account policy.',
    draftDeleted: 'The draft was removed; the storage service may retain it in trash according to account policy.',
    draftLinkInvalid: 'This recovery link is invalid or no longer available.',
    draftExpired: 'This draft link has expired and is no longer available. You can start a new application.',
    draftRestoreFailed: 'The draft could not be restored yet. Your recovery link is retained; retry recovery and do not save a blank form.',
    submit: 'Send application',
    submitArrow: '→',
    successEyebrow: 'Application received',
    successTitle: 'Thank you for sharing your work',
    successText: 'We have received your application for review. After approval, your public profile will be available; you can update your exhibition count or add artworks, certificates, media appearances, and releases through a private edit link from the admin. Keep your application number.',
    referenceLabel: 'Application number',
    backHome: 'Back to home',
    footerNote: 'Preview version — do not use it to send real data.',
    workLegend: 'Work details',
    workTitle: 'Work title',
    workTitlePh: 'Work title',
    workYear: 'Year completed',
    workMedium: 'Medium or technique',
    workMediumPh: 'Example: acrylic on canvas',
    workDescription: 'Short description (optional)',
    workDescriptionPh: 'What is the idea or story behind this work?',
    certificateLegend: 'Certificate details',
    certificateTitle: 'Certificate name',
    certificateTitlePh: 'Example: participation certificate',
    certificateIssuer: 'Issuing body',
    certificateIssuerPh: 'Organization name',
    certificateYear: 'Year issued',
    removeWork: 'Remove work',
    removeCertificate: 'Remove certificate',
    workNumber: (number) => `Work ${number}`,
    certificateNumber: (number) => `Certificate ${number}`,
    workImageTitle: 'Work image',
    certificateFileTitle: 'Certificate file',
    workImageHint: 'JPG, PNG, or WebP · up to 5 MB',
    certificateFileHint: 'Image or PDF · up to 5 MB',
    chooseFile: 'Choose file',
    replaceFile: 'Replace',
    fileReadFailed: 'This file could not be read. Download it to your device, select it again, and retry. Your form entries will remain.',
    fileReadUnknown: 'An attachment could not be read. Download your files to your device, select them again, and retry. Your form entries will remain.',
    fileReadNeedsReview: 'A file could not be read after an earlier unverified attempt. Do not resubmit yet; keep this page open and contact the admin to check the request.',
    uploadTooLarge: 'The file is larger than 5 MB; choose a smaller file.',
    uploadInvalidImage: 'Choose a JPG, PNG, or WebP image.',
    uploadInvalidFile: 'Choose an image or a PDF file.',
    uploadDragError: 'We could not read the dropped file; use the choose-file button.',
    removeFile: 'Remove',
    sending: 'Sending the application and files…',
    uploadProgress: (completed, total) => `Sending ${completed} of ${total} files or links…`,
    uploadFilesMissing: 'The submitted files and links do not match the requested items.',
    uploadUnverified: 'Could not verify that the submission finished. It may have arrived; retry without changing the form.',
    uploadIncomplete: 'Some files are still missing. Retry without changing the form to finish this submission.',
    completeRequired: 'Please complete the required fields.',
    completeFiles: 'Choose the required files or select valid files.',
    addOneWork: 'Add at least one artwork.',
    uploadProtocolOutdated: 'Update Code.gs in Apps Script and deploy a new version to support large uploads.',
    interviewLinksOutdated: 'Update and redeploy Code.gs in Apps Script to support media appearance links.',
    releaseLinksOutdated: 'Update and redeploy Code.gs in Apps Script to support artist releases.',
    publicSocialsOutdated: 'Update and redeploy Code.gs in Apps Script to support public email and WhatsApp links. The application has not been submitted.',
    applicationItemLimit: 'Media appearances and releases are limited to 500 each. Works and certificates have no fixed item-count cap; file size and available storage still apply.',
    submitError: 'Could not send the application. Please try again.',
    unexpectedError: 'An unexpected error occurred.'
  }
};

function t(key, ...args) {
  const value = strings[currentLang][key];
  return typeof value === 'function' ? value(...args) : value;
}

function readInitialLanguage() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'ar' || fromUrl === 'en') return fromUrl;
  try {
    const stored = localStorage.getItem('basamat-lang');
    if (stored === 'ar' || stored === 'en') return stored;
  } catch {
    /* Storage can be unavailable; Arabic remains the default. */
  }
  return 'ar';
}

function announce(message, isError = false) {
  formStatus.textContent = message;
  formStatus.classList.toggle('is-error', isError);
}

function reportFileReadFailure(error, submission = false) {
  if (error?.message !== 'file-read-failed') return false;
  // Do not display file names in logs or the URL. Find the exact selected
  // input by identity; if unavailable, show a generic message instead.
  const inputs = [...form.querySelectorAll('input[type="file"]')];
  let matches = inputs.filter((input) => input.files?.[0] && input.files[0] === error.attachment);
  if (!matches.length && error.attachment) {
    const file = error.attachment;
    matches = inputs.filter((input) => {
      const selected = input.files?.[0];
      return selected && selected.name === file.name && selected.size === file.size
        && selected.type === file.type && selected.lastModified === file.lastModified;
    });
  }
  const input = matches.length === 1 ? matches[0] : null;
  const uncertainRetry = submission && !retryReadSafe;
  if (uncertainRetry) submissionRecoveryBlocked = true;
  const messageKey = uncertainRetry ? 'fileReadNeedsReview' : input ? 'fileReadFailed' : 'fileReadUnknown';
  failedReadInput = submission && !uncertainRetry ? input : null;
  if (input) {
    const uploadError = input.closest('.upload-field')?.querySelector('[data-upload-error]');
    if (uploadError) setUploadError(uploadError, messageKey);
    input.setCustomValidity(t(messageKey));
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
  }
  announce(t(messageKey), true);
  if (!input) formStatus.focus();
  return true;
}

function setDraftProgress(active, progress = null) {
  if (!draftSaveProgress) return;
  draftProgressRow.hidden = !active;
  draftSaveProgress.hidden = !active;
  draftSaveProgressPercent.hidden = !active;
  draftSaveProgress.setAttribute('aria-label', t('draftProgressLabel'));
  if (!active) {
    draftSaveProgress.style.setProperty('--draft-progress-value', '0%');
    draftSaveProgress.dataset.indeterminate = 'false';
    draftSaveProgress.removeAttribute('aria-valuenow');
    draftSaveProgress.removeAttribute('aria-valuetext');
    draftSaveProgressPercent.textContent = '0%';
    if (draftSaveProgressStatus) draftSaveProgressStatus.textContent = '';
    return;
  }
  const total = Math.max(0, Math.floor(Number(progress?.total) || 0));
  const completed = Math.max(0, Math.min(total, Math.floor(Number(progress?.completed) || 0)));
  const determinate = total > 0 && progress !== null;
  draftSaveProgress.dataset.indeterminate = String(!determinate);
  if (!determinate) {
    draftSaveProgress.style.setProperty('--draft-progress-value', '0%');
    draftSaveProgress.removeAttribute('aria-valuenow');
    draftSaveProgress.setAttribute('aria-valuetext', t('draftProgressWorking'));
    draftSaveProgressPercent.textContent = '…';
    if (draftSaveProgressStatus) draftSaveProgressStatus.textContent = t('draftProgressWorking');
    return;
  }
  const percentage = Math.round((completed / total) * 100);
  const statusText = completed >= total
    ? t('draftProgressFinalizing', total)
    : t('draftProgressStatus', completed, total, percentage);
  draftSaveProgress.style.setProperty('--draft-progress-value', `${percentage}%`);
  draftSaveProgress.setAttribute('aria-valuenow', String(percentage));
  draftSaveProgress.setAttribute('aria-valuetext', statusText);
  draftSaveProgressPercent.textContent = `${percentage}%`;
  if (draftSaveProgressStatus) draftSaveProgressStatus.textContent = statusText;
}

function updateDraftControls() {
  if (!saveDraftButton) return;
  const labelKey = applicationDraftRestoring ? 'draftRestoringButton'
    : applicationDraftRestoreFailed ? 'retryDraftRestore'
      : applicationDraftIsSaved ? 'updateDraft' : 'saveDraft';
  const recoveryLinkAvailable = applicationDraftIsSaved || applicationDraftRestoreFailed;
  saveDraftButton.dataset.i18n = labelKey;
  saveDraftButton.textContent = t(labelKey);
  saveDraftButton.disabled = applicationDraftRestoring
    || Boolean(window.SHEETS_WEB_APP_URL && !applicationDraftServiceEnabled && !applicationDraftRestoreFailed);
  copyDraftLinkButton.hidden = !recoveryLinkAvailable || !applicationDraftResumeUrl;
  deleteDraftButton.hidden = !applicationDraftIsSaved || applicationDraftRestoreFailed || applicationDraftRestoring;
  draftLinkField.hidden = !recoveryLinkAvailable || !applicationDraftResumeUrl;
  if (applicationDraftResumeUrl) draftResumeLinkInput.value = applicationDraftResumeUrl;
}

function updateDraftPrivacyNote() {
  if (!draftPrivacyNote) return;
  const key = !window.SHEETS_WEB_APP_URL ? 'draftPrivacyLocal'
    : applicationDraftServiceEnabled ? 'draftPrivacyEnabled' : 'draftPrivacy';
  draftPrivacyNote.dataset.i18n = key;
  draftPrivacyNote.textContent = t(key);
}

async function initializeApplicationDraftService() {
  if (!window.SHEETS_WEB_APP_URL) {
    applicationDraftServiceEnabled = true;
    updateDraftPrivacyNote();
    return;
  }
  applicationDraftServiceEnabled = false;
  saveDraftButton.disabled = true;
  updateDraftPrivacyNote();
  try {
    const capabilities = await loadSubmissionCapabilities();
    applicationDraftServiceEnabled = Number(capabilities.applicationDrafts) === 1;
  } catch { /* Keep draft actions disabled until the service explicitly advertises support. */ }
  updateDraftPrivacyNote();
  if (!applicationDraftRestoring) saveDraftButton.disabled = !applicationDraftServiceEnabled && !applicationDraftRestoreFailed;
}

function bytesLabel(size) {
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function fieldKey(input) {
  const card = input.closest('[data-work-id], [data-certificate-id], [data-interview-id], [data-release-id]');
  const cardId = card?.dataset.workId || card?.dataset.certificateId || card?.dataset.interviewId || card?.dataset.releaseId || 'profile';
  return `${cardId}:${input.dataset.langField}`;
}

function syncDraftsFromDom() {
  document.querySelectorAll('[data-lang-field]').forEach((input) => {
    if (!input.disabled) contentDrafts[currentLang].set(fieldKey(input), input.value);
  });
}

function applyDraftsToDom() {
  document.querySelectorAll('[data-lang-field]').forEach((input) => {
    if (!input.disabled) input.value = contentDrafts[currentLang].get(fieldKey(input)) ?? '';
  });
}

async function translateMissingDrafts(targetLang, sourceLang) {
  const fields = [...document.querySelectorAll('[data-lang-field]')]
    .filter((input) => !input.disabled && !fieldKey(input).endsWith(':displayName'))
    .map((input) => ({ input, key: fieldKey(input) }))
    .filter(({ key }) => !(contentDrafts[targetLang].get(key) || '').trim()
      && (contentDrafts[sourceLang].get(key) || '').trim());
  if (!fields.length) return { translatedCount: 0, failedCount: 0 };

  if (currentLang === targetLang) announce(t('translatingContent'));
  const result = await translateTexts(fields.map(({ key }) => contentDrafts[sourceLang].get(key)), {
    source: sourceLang,
    target: targetLang,
    onProgress: ({ completed, total }) => {
      if (currentLang === targetLang && total > 1) announce(`${t('translatingContent')} ${completed}/${total}`);
    }
  });

  fields.forEach(({ input, key }, index) => {
    const translated = result.results[index];
    if (!translated?.translated || (contentDrafts[targetLang].get(key) || '').trim()) return;
    if (currentLang === targetLang && input.value.trim()) return;
    contentDrafts[targetLang].set(key, translated.text);
    if (currentLang === targetLang && input.isConnected) input.value = translated.text;
  });
  updateBioCount();
  if (currentLang === targetLang) {
    announce(result.failedCount ? t('translationUnavailable') : result.translatedCount ? t('translationReview') : '');
  }
  return result;
}

function updateUploadErrors() {
  document.querySelectorAll('[data-upload-error][data-error-key]').forEach((element) => {
    const message = t(element.dataset.errorKey);
    element.textContent = message;
    const input = element.closest('.upload-field')?.querySelector('input[type=file]');
    if (input) input.setCustomValidity(message);
  });
}

function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((element) => {
    const value = strings[currentLang][element.dataset.i18n];
    if (value == null) return;
    element.innerHTML = typeof value === 'function' ? value() : value;
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    const value = strings[currentLang][element.dataset.i18nPlaceholder];
    if (value != null) element.setAttribute('placeholder', value);
  });
  root.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    const value = strings[currentLang][element.dataset.i18nAriaLabel];
    if (value != null) element.setAttribute('aria-label', value);
  });
}

function editLocalizedText(value, language = currentLang) {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  return String(value[language] || value[language === 'ar' ? 'en' : 'ar'] || '').trim();
}

function updateArtistEditCopy() {
  if (!isArtistEditMode) return;
  document.querySelector('#artist-edit-eyebrow').textContent = t('artistEditEyebrow');
  const name = artistEditProfile ? editLocalizedText(artistEditProfile.displayName) : '';
  document.querySelector('#artist-edit-title').textContent = name ? `${t('artistEditTitle')} — ${name}` : t('artistEditTitle');
  document.querySelector('#artist-edit-message').textContent = t(artistEditSnapshot && artistEditMessageKey === 'artistEditIntro' ? 'artistEditFullIntro' : artistEditMessageKey);
  const interviewsHint = document.querySelector('[data-i18n="interviewsHint"], [data-i18n="artistEditInterviewsUnavailable"]');
  if (interviewsHint && !artistEditInterviewsAvailable) {
    interviewsHint.dataset.i18n = 'artistEditInterviewsUnavailable';
    interviewsHint.textContent = t('artistEditInterviewsUnavailable');
  }
  const releasesHint = document.querySelector('[data-i18n="releasesHint"], [data-i18n="artistEditReleasesUnavailable"]');
  if (releasesHint && !artistEditReleasesAvailable) {
    releasesHint.dataset.i18n = 'artistEditReleasesUnavailable';
    releasesHint.textContent = t('artistEditReleasesUnavailable');
  }
  const detailsHint = document.querySelector('[data-i18n="artistDetailsHint"], [data-i18n="artistEditExhibitionsHint"], [data-i18n="artistEditFullHint"]');
  if (detailsHint) {
    detailsHint.dataset.i18n = artistEditSnapshot ? 'artistEditFullHint' : 'artistEditExhibitionsHint';
    detailsHint.textContent = t(detailsHint.dataset.i18n);
  }
  editLockMessage.hidden = !artistEditLockKey;
  editLockMessage.textContent = artistEditLockKey ? t(artistEditLockKey) : '';
  cancelPendingEditButton.textContent = t('artistEditCancel');
  document.querySelector('#artist-edit-success-eyebrow').textContent = t('artistEditSuccessEyebrow');
  document.querySelector('#artist-edit-success-title').textContent = t('artistEditSuccessTitle');
  document.querySelector('#artist-edit-success-copy').textContent = t('artistEditSuccessText');
  document.querySelector('#artist-edit-home').textContent = t('backHome');
  const submitLabel = submitButton.querySelector('[data-i18n]');
  if (submitLabel) {
    submitLabel.dataset.i18n = 'artistEditSubmit';
    submitLabel.textContent = t('artistEditSubmit');
  }
}

function updateRequestCompletionCopy() {
  if (!isRequestCompletionMode) return;
  const submitLabel = submitButton.querySelector('[data-i18n]');
  if (submitLabel) {
    submitLabel.dataset.i18n = 'completionSubmit';
    submitLabel.textContent = t('completionSubmit');
  }
  document.title = `${t('completionReturnTitle')} | ${currentLang === 'ar' ? 'بصمات فن' : 'Basamat Fann'}`;
  document.querySelector('#success-panel .eyebrow').textContent = t('completionSuccessEyebrow');
  document.querySelector('#success-title').textContent = t('completionSuccessTitle');
  document.querySelector('#success-panel [data-i18n="successText"]').textContent = t('completionSuccessText');
}

function completionLinkErrorCopy(error) {
  const message = error instanceof Error ? error.message : '';
  if (message === 'application-completion-link-invalid') return t('completionLinkInvalid');
  if (message === 'application-completion-not-available') return t('completionNotAvailable');
  if (message === 'application-completion-outdated' || message === 'sheets-upload-protocol-outdated') {
    return t('completionBackendOutdated');
  }
  return t('completionUnavailable');
}

async function initializeApplicationCompletion() {
  if (!isRequestCompletionMode) return;
  completionReturnContext.hidden = false;
  updateRequestCompletionCopy();
  cleanApplicationCompletionAddress();
  if (!/^REQ-[A-Za-z0-9-]{1,76}$/.test(completionRequestId)
    || !/^[A-Za-z0-9_-]{43}$/.test(completionRequestToken)) {
    completionLinkStatus.hidden = false;
    completionLinkStatus.textContent = t('completionLinkInvalid');
    return;
  }
  try {
    sessionStorage.setItem(applicationCompletionSessionKey, JSON.stringify({
      requestId: completionRequestId,
      requestToken: completionRequestToken
    }));
  } catch { /* The current email-link view remains usable even if session storage is blocked. */ }
  completionLinkStatus.hidden = false;
  completionLinkStatus.textContent = t('completionLoading');
  try {
    const result = await loadApplicationCompletion(completionRequestId, completionRequestToken);
    if (result.status === 'complete') {
      document.querySelector('#reference-number').textContent = completionRequestId;
      form.hidden = true;
      successPanel.hidden = false;
      clearApplicationCompletionSession();
      updateRequestCompletionCopy();
      successPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      completionLinkStatus.hidden = true;
      return;
    }
    completionMessageText = String(result.completionMessage || '');
    completionRequestMessage.textContent = completionMessageText;
    completionRequestMessage.parentElement.hidden = !completionMessageText;
    fillApplicationDraftForm(result.data, { completionMode: true, preserveLanguage: true });
    completionUploadStarted = result.status === 'uploading';
    completionRequestLoaded = true;
    form.hidden = false;
    submitButton.disabled = false;
    updateRepeatControls();
    completionLinkStatus.hidden = true;
    announce(completionUploadStarted ? t('completionUploading') : t('completionLoaded'));
  } catch (error) {
    form.hidden = true;
    submitButton.disabled = true;
    completionLinkStatus.hidden = false;
    completionLinkStatus.textContent = completionLinkErrorCopy(error);
  }
}

function setUploadError(element, key) {
  element.dataset.errorKey = key;
  element.textContent = t(key);
}

function clearUploadError(element) {
  delete element.dataset.errorKey;
  element.textContent = '';
}

function setLanguage(lang, { syncDrafts = true, translateDrafts = true } = {}) {
  const previousLang = currentLang;
  if (syncDrafts) syncDraftsFromDom();
  currentLang = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  if (isAdMode) {
    const brand = document.querySelector('.apply-header .brand');
    brand?.setAttribute('aria-label', lang === 'ar' ? 'بصمات فن' : 'Basamat Art');
  }
  document.title = t(isArtistEditMode ? 'artistEditDocTitle' : 'docTitle');
  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  });
  applyTranslations(document);
  updateDraftPrivacyNote();
  updateArtistEditCopy();
  updateRequestCompletionCopy();
  applyDraftsToDom();
  const sourceLang = previousLang === lang ? (lang === 'ar' ? 'en' : 'ar') : previousLang;
  // Never auto-fill empty translations of saved artist records: a language
  // switch alone must not silently propose changes to published data.
  if (translateDrafts && !artistEditSnapshot) draftTranslationPromise = draftTranslationPromise.then(() => translateMissingDrafts(lang, sourceLang));
  updateRepeatControls();
  updateDraftControls();
  updateBioCount();
  updateUploadErrors();
  document.querySelectorAll('[data-remove-file]').forEach((button) => {
    button.setAttribute('aria-label', `${t('removeFile')} ${button.dataset.removeFile}`);
  });
  try {
    localStorage.setItem('basamat-lang', lang);
  } catch {
    /* The choice still applies for this page view. */
  }
}

const UPLOAD_ICONS = {
  image: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M3.5 16.6l4.6-4.6 3.4 3.4 2.6-2.6 6.4 6.4" /></svg>',
  artist: '<img class="upload-artist-icon" src="../assets/icons/artist-at-work.svg?v=20261209bc" alt="" width="30" height="30" />',
  file: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5z" /><path d="M13.5 3.5v5h5" /></svg>'
};

function fileKindLabel(file) {
  const extension = String(file.name || '').split('.').pop().toUpperCase();
  return extension && extension !== String(file.name).toUpperCase() ? extension : (file.type.split('/')[1] || '').toUpperCase();
}

function makeUploadField({ id, titleKey, hintKey, accept, kind }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'upload-field';
  const iconKey = kind === 'certificate' ? 'file' : kind === 'profile' ? 'artist' : 'image';
  wrapper.innerHTML = `
    <label class="upload-box" for="${id}">
      <span class="upload-icon" data-upload-icon aria-hidden="true">${UPLOAD_ICONS[iconKey]}</span>
      <span class="upload-copy">
        <strong data-upload-title data-i18n="${titleKey}">${escapeHtml(t(titleKey))}</strong>
        <small data-upload-hint data-i18n="${hintKey}">${escapeHtml(t(hintKey))}</small>
      </span>
      <span class="upload-actions">
        <span class="upload-action" data-upload-action data-i18n="chooseFile">${escapeHtml(t('chooseFile'))}</span>
        <button class="upload-remove" type="button" hidden data-i18n="removeFile">${escapeHtml(t('removeFile'))}</button>
      </span>
      <input class="upload-input" id="${id}" type="file" accept="${accept}" ${kind === 'work' ? 'required' : ''} aria-label="${escapeHtml(t(titleKey))}" data-i18n-aria-label="${titleKey}" />
    </label>
    <p class="upload-error" data-upload-error role="status" aria-live="polite"></p>`;
  const input = wrapper.querySelector('input[type=file]');
  const error = wrapper.querySelector('[data-upload-error]');
  const box = wrapper.querySelector('.upload-box');
  const icon = wrapper.querySelector('[data-upload-icon]');
  const title = wrapper.querySelector('[data-upload-title]');
  const hint = wrapper.querySelector('[data-upload-hint]');
  const action = wrapper.querySelector('[data-upload-action]');
  const remove = wrapper.querySelector('.upload-remove');

  function restoreCopy() {
    [title, hint, action].forEach((node) => {
      node.removeAttribute('data-i18n');
      node.removeAttribute('data-i18n-aria-label');
    });
    title.setAttribute('data-i18n', titleKey);
    hint.setAttribute('data-i18n', hintKey);
    action.setAttribute('data-i18n', 'chooseFile');
    title.removeAttribute('dir');
    hint.removeAttribute('dir');
    title.textContent = t(titleKey);
    hint.textContent = t(hintKey);
    action.textContent = t('chooseFile');
  }

  function applyCopy(file) {
    if (!file) {
      restoreCopy();
      return;
    }
    title.removeAttribute('data-i18n');
    hint.removeAttribute('data-i18n');
    action.removeAttribute('data-i18n');
    title.setAttribute('dir', 'auto');
    title.textContent = file.name;
    hint.setAttribute('dir', 'ltr');
    hint.textContent = [fileKindLabel(file), bytesLabel(file.size)].filter(Boolean).join(' · ');
    action.textContent = t('replaceFile');
  }

  function applyIcon(file) {
    icon.replaceChildren();
    if (file && file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      objectUrls.add(url);
      icon.dataset.objectUrl = url;
      const image = document.createElement('img');
      image.className = 'upload-thumb';
      image.src = url;
      image.alt = '';
      icon.append(image);
      return;
    }
    delete icon.dataset.objectUrl;
    icon.innerHTML = UPLOAD_ICONS[file ? 'file' : iconKey];
  }

  function renderFile(file) {
    const previousUrl = icon.dataset.objectUrl;
    if (previousUrl) {
      URL.revokeObjectURL(previousUrl);
      objectUrls.delete(previousUrl);
      delete icon.dataset.objectUrl;
    }
    clearUploadError(error);
    input.setCustomValidity('');
    wrapper.classList.toggle('has-file', Boolean(file));
    if (!file) {
      applyIcon(null);
      applyCopy(null);
      remove.hidden = true;
      remove.removeAttribute('data-remove-file');
      remove.removeAttribute('aria-label');
      return;
    }

    if (file.size > maxFileSize) {
      setUploadError(error, 'uploadTooLarge');
      input.setCustomValidity(t('uploadTooLarge'));
      wrapper.classList.remove('has-file');
      applyIcon(null);
      applyCopy(null);
      remove.hidden = true;
      return;
    }
    const imageOnly = kind === 'work' || kind === 'profile';
    const allowed = imageOnly
      ? ['image/jpeg', 'image/png', 'image/webp']
      : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    const extension = file.name.split('.').pop()?.toLowerCase();
    const allowedExtensions = imageOnly ? ['jpg', 'jpeg', 'png', 'webp'] : ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
    if (!allowed.includes(file.type) && !(file.type === '' && allowedExtensions.includes(extension))) {
      const messageKey = imageOnly ? 'uploadInvalidImage' : 'uploadInvalidFile';
      setUploadError(error, messageKey);
      input.setCustomValidity(t(messageKey));
      wrapper.classList.remove('has-file');
      applyIcon(null);
      applyCopy(null);
      remove.hidden = true;
      return;
    }

    applyIcon(file);
    applyCopy(file);
    remove.hidden = false;
    remove.dataset.removeFile = file.name;
    remove.setAttribute('aria-label', `${t('removeFile')} ${file.name}`);
  }

  remove.addEventListener('click', (event) => {
    /* The button sits inside the label; without this the picker would open. */
    event.preventDefault();
    event.stopPropagation();
    input.value = '';
    renderFile(null);
  });

  input.addEventListener('change', () => {
    renderFile(input.files?.[0] || null);
    if (!error.textContent) announce('');
  });
  box.addEventListener('dragover', (event) => {
    event.preventDefault();
    box.classList.add('is-dragging');
  });
  box.addEventListener('dragleave', (event) => {
    if (!box.contains(event.relatedTarget)) box.classList.remove('is-dragging');
  });
  box.addEventListener('drop', (event) => {
    event.preventDefault();
    box.classList.remove('is-dragging');
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch {
      setUploadError(error, 'uploadDragError');
      input.setCustomValidity(t('uploadDragError'));
    }
  });
  return wrapper;
}

function resetRetryableId() {
  retryReadSafe = true;
  if (isArtistEditMode) retryableEditId = '';
  else retryableRequestId = '';
}

function createWorkCard() {
  const id = `work-${workSequence++}`;
  const card = document.createElement('fieldset');
  card.className = 'repeat-card work-card-form';
  card.dataset.workId = id;
  card.innerHTML = `<legend class="visually-hidden" data-i18n="workLegend">${escapeHtml(t('workLegend'))}</legend>
    <div class="repeat-card-heading"><strong>${escapeHtml(t('workNumber', 1))}</strong><button class="remove-item" type="button" data-remove data-i18n="removeWork">${escapeHtml(t('removeWork'))}</button></div>
    <div class="field-grid">
      <label class="field"><span><span data-i18n="workTitle">${escapeHtml(t('workTitle'))}</span> <b aria-hidden="true">*</b></span><input data-field="title" data-lang-field="title" data-required-lang aria-required="true" maxlength="100" placeholder="${escapeHtml(t('workTitlePh'))}" data-i18n-placeholder="workTitlePh" /></label>
      <label class="field"><span><span data-i18n="workYear">${escapeHtml(t('workYear'))}</span> <b aria-hidden="true">*</b></span><input data-field="year" type="number" min="1900" max="2100" required placeholder="2025" /></label>
      <label class="field field-wide"><span><span data-i18n="workMedium">${escapeHtml(t('workMedium'))}</span> <b aria-hidden="true">*</b></span><input data-field="medium" data-lang-field="medium" data-required-lang aria-required="true" maxlength="100" placeholder="${escapeHtml(t('workMediumPh'))}" data-i18n-placeholder="workMediumPh" /></label>
      <label class="field field-wide"><span data-i18n="workDescription">${escapeHtml(t('workDescription'))}</span><textarea data-field="description" data-lang-field="description" rows="2" maxlength="300" placeholder="${escapeHtml(t('workDescriptionPh'))}" data-i18n-placeholder="workDescriptionPh"></textarea></label>
    </div>`;
  card.append(makeUploadField({ id: `file-${id}`, titleKey: 'workImageTitle', hintKey: 'workImageHint', accept: 'image/jpeg,image/png,image/webp', kind: 'work' }));
  card.querySelector('[data-remove]').addEventListener('click', () => {
    resetRetryableId();
    card.remove();
    updateRepeatControls();
  });
  return card;
}

function createCertificateCard() {
  const id = `certificate-${certificateSequence++}`;
  const card = document.createElement('fieldset');
  card.className = 'repeat-card certificate-card-form';
  card.dataset.certificateId = id;
  card.innerHTML = `<legend class="visually-hidden" data-i18n="certificateLegend">${escapeHtml(t('certificateLegend'))}</legend>
    <div class="repeat-card-heading"><strong>${escapeHtml(t('certificateNumber', 1))}</strong><button class="remove-item" type="button" data-remove data-i18n="removeCertificate">${escapeHtml(t('removeCertificate'))}</button></div>
    <div class="field-grid">
      <label class="field"><span><span data-i18n="certificateTitle">${escapeHtml(t('certificateTitle'))}</span> <b aria-hidden="true">*</b></span><input data-field="title" data-lang-field="title" data-required-lang aria-required="true" maxlength="100" placeholder="${escapeHtml(t('certificateTitlePh'))}" data-i18n-placeholder="certificateTitlePh" /></label>
      <label class="field"><span><span data-i18n="certificateIssuer">${escapeHtml(t('certificateIssuer'))}</span> <b aria-hidden="true">*</b></span><input data-field="issuer" data-lang-field="issuer" data-required-lang aria-required="true" maxlength="100" placeholder="${escapeHtml(t('certificateIssuerPh'))}" data-i18n-placeholder="certificateIssuerPh" /></label>
      <label class="field"><span><span data-i18n="certificateYear">${escapeHtml(t('certificateYear'))}</span> <b aria-hidden="true">*</b></span><input data-field="year" type="number" min="1900" max="2100" required placeholder="2025" /></label>
    </div>`;
  card.append(makeUploadField({ id: `file-${id}`, titleKey: 'certificateFileTitle', hintKey: 'certificateFileHint', accept: 'image/jpeg,image/png,image/webp,application/pdf', kind: 'certificate' }));
  card.querySelector('[data-remove]').addEventListener('click', () => {
    resetRetryableId();
    card.remove();
    updateRepeatControls();
  });
  return card;
}

function createInterviewCard() {
  const id = `interview-${interviewSequence++}`;
  const card = document.createElement('fieldset');
  card.className = 'repeat-card interview-card-form';
  card.dataset.interviewId = id;
  card.innerHTML = `<legend class="visually-hidden" data-i18n="interviewLegend">${escapeHtml(t('interviewLegend'))}</legend>
    <div class="repeat-card-heading"><strong>${escapeHtml(t('interviewNumber', 1))}</strong><button class="remove-item" type="button" data-remove data-i18n="removeInterview">${escapeHtml(t('removeInterview'))}</button></div>
    <div class="field-grid">
      <label class="field"><span><span data-i18n="interviewTitle">${escapeHtml(t('interviewTitle'))}</span> <b aria-hidden="true">*</b></span><input data-field="title" data-lang-field="title" data-required-lang aria-required="true" maxlength="180" placeholder="${escapeHtml(t('interviewTitlePh'))}" data-i18n-placeholder="interviewTitlePh" /></label>
      <label class="field field-wide"><span><span data-i18n="interviewUrl">${escapeHtml(t('interviewUrl'))}</span> <b aria-hidden="true">*</b></span><input data-field="url" type="url" inputmode="url" required maxlength="2048" pattern="https://.+" dir="ltr" placeholder="${escapeHtml(t('interviewUrlPh'))}" data-i18n-placeholder="interviewUrlPh" /><small data-i18n="interviewUrlHint">${escapeHtml(t('interviewUrlHint'))}</small></label>
    </div>`;
  card.querySelector('[data-remove]').addEventListener('click', () => {
    resetRetryableId();
    card.remove();
    updateRepeatControls();
  });
  return card;
}

function createReleaseCard() {
  const id = `release-${releaseSequence++}`;
  const card = document.createElement('fieldset');
  card.className = 'repeat-card release-card-form';
  card.dataset.releaseId = id;
  card.innerHTML = `<legend class="visually-hidden" data-i18n="releaseLegend">${escapeHtml(t('releaseLegend'))}</legend>
    <div class="repeat-card-heading"><strong>${escapeHtml(t('releaseNumber', 1))}</strong><button class="remove-item" type="button" data-remove data-i18n="removeRelease">${escapeHtml(t('removeRelease'))}</button></div>
    <div class="field-grid">
      <label class="field"><span><span data-i18n="releaseType">${escapeHtml(t('releaseType'))}</span> <b aria-hidden="true">*</b></span><input data-field="type" data-lang-field="type" data-required-lang aria-required="true" maxlength="60" placeholder="${escapeHtml(t('releaseTypePh'))}" data-i18n-placeholder="releaseTypePh" /></label>
      <label class="field"><span><span data-i18n="releaseTitle">${escapeHtml(t('releaseTitle'))}</span> <b aria-hidden="true">*</b></span><input data-field="title" data-lang-field="title" data-required-lang aria-required="true" maxlength="120" placeholder="${escapeHtml(t('releaseTitlePh'))}" data-i18n-placeholder="releaseTitlePh" /></label>
      <label class="field field-wide"><span><span data-i18n="releaseDescription">${escapeHtml(t('releaseDescription'))}</span> <b aria-hidden="true">*</b></span><textarea data-field="description" data-lang-field="description" data-required-lang aria-required="true" rows="3" maxlength="300" placeholder="${escapeHtml(t('releaseDescriptionPh'))}" data-i18n-placeholder="releaseDescriptionPh"></textarea></label>
      <label class="field field-wide"><span data-i18n="releaseUrl">${escapeHtml(t('releaseUrl'))}</span><input data-field="url" type="url" inputmode="url" maxlength="2048" pattern="https://.+" dir="ltr" placeholder="${escapeHtml(t('releaseUrlPh'))}" data-i18n-placeholder="releaseUrlPh" /><small data-i18n="releaseUrlHint">${escapeHtml(t('releaseUrlHint'))}</small></label>
    </div>`;
  card.querySelector('[data-remove]').addEventListener('click', () => {
    resetRetryableId();
    card.remove();
    updateRepeatControls();
  });
  return card;
}

function formatItemNumber(number) {
  return itemNumberFormatters[currentLang === 'ar' ? 'ar' : 'en'].format(number);
}

function updateRepeatControls() {
  const workCards = [...worksList.querySelectorAll('.work-card-form')];
  const certificateCards = [...certificatesList.querySelectorAll('.certificate-card-form')];
  const interviewCards = [...interviewsList.querySelectorAll('.interview-card-form')];
  const releaseCards = [...releasesList.querySelectorAll('.release-card-form')];
  const interviewLimit = isArtistEditMode ? artistEditLimits.maxNewInterviews : maxInterviews;
  const releaseLimit = isArtistEditMode ? artistEditLimits.maxNewReleases : maxReleases;
  addWorkButton.disabled = false;
  addCertificateButton.disabled = false;
  addInterviewButton.disabled = interviewCards.filter((card) => !card.dataset.artistExisting).length >= interviewLimit;
  addReleaseButton.disabled = releaseCards.filter((card) => !card.dataset.artistExisting).length >= releaseLimit;
  workCards.forEach((card, index) => {
    card.querySelector('.repeat-card-heading strong').textContent = t('workNumber', formatItemNumber(index + 1));
    card.querySelector('[data-remove]').disabled = card.dataset.completionExisting === 'true' || card.dataset.artistExisting === 'true'
      || (!isArtistEditMode && workCards.length <= 1);
  });
  certificateCards.forEach((card, index) => {
    card.querySelector('.repeat-card-heading strong').textContent = t('certificateNumber', formatItemNumber(index + 1));
  });
  interviewCards.forEach((card, index) => {
    card.querySelector('.repeat-card-heading strong').textContent = t('interviewNumber', formatItemNumber(index + 1));
  });
  releaseCards.forEach((card, index) => {
    card.querySelector('.repeat-card-heading strong').textContent = t('releaseNumber', formatItemNumber(index + 1));
  });
  if (isArtistEditMode) {
    [...certificateCards, ...interviewCards, ...releaseCards].forEach((card) => {
      if (card.dataset.artistExisting === 'true') card.querySelector('[data-remove]').disabled = true;
    });
  }
  if (isRequestCompletionMode) {
    [...workCards, ...certificateCards, ...interviewCards, ...releaseCards].forEach((card) => {
      const removeButton = card.querySelector('[data-remove]');
      if (removeButton && (completionUploadStarted || card.dataset.completionExisting === 'true')) {
        removeButton.disabled = true;
      }
    });
  }
}

function revealCard(card) {
  card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const first = card.querySelector('input:not([type=file])');
  if (first) first.focus({ preventScroll: true });
}

function addWork({ reveal = true } = {}) {
  resetRetryableId();
  const card = createWorkCard();
  worksList.append(card);
  updateRepeatControls();
  /* The first card is part of the page: revealing it would scroll the form
     to the middle on every load. Only cards the artist adds are revealed. */
  if (reveal) revealCard(card);
}

document.querySelectorAll('[data-lang]').forEach((button) => {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
});
saveDraftButton.addEventListener('click', () => { void saveApplicationDraft(); });
copyDraftLinkButton.addEventListener('click', () => { void copyApplicationDraftLink(); });
deleteDraftButton.addEventListener('click', () => { void removeApplicationDraft(); });

addWorkButton.addEventListener('click', addWork);
addCertificateButton.addEventListener('click', () => {
  resetRetryableId();
  const card = createCertificateCard();
  certificatesList.append(card);
  updateRepeatControls();
  revealCard(card);
});
addInterviewButton.addEventListener('click', () => {
  const limit = isArtistEditMode ? Math.min(maxInterviews, artistEditLimits.maxNewInterviews) : maxInterviews;
  if ([...interviewsList.children].filter((card) => !card.dataset.artistExisting).length >= limit) return;
  resetRetryableId();
  const card = createInterviewCard();
  interviewsList.append(card);
  updateRepeatControls();
  revealCard(card);
});
addReleaseButton.addEventListener('click', () => {
  const limit = isArtistEditMode ? Math.min(maxReleases, artistEditLimits.maxNewReleases) : maxReleases;
  if ([...releasesList.children].filter((card) => !card.dataset.artistExisting).length >= limit) return;
  resetRetryableId();
  const card = createReleaseCard();
  releasesList.append(card);
  applyTranslations(card);
  updateRepeatControls();
  revealCard(card);
});
if (!isArtistEditMode) addWork({ reveal: false });

const artistImageField = makeUploadField({ id: 'artist-image', titleKey: 'artistImageTitle', hintKey: 'artistImageHint', accept: 'image/jpeg,image/png,image/webp', kind: 'profile' });
document.querySelector('#artist-image-upload').append(artistImageField);

const bioField = form.elements.namedItem('bio');
const bioCount = document.querySelector('#bio-count');

function updateBioCount() {
  bioCount.textContent = String(bioField.value.length);
}

const publicWhatsappInput = form.elements.namedItem('publicWhatsapp');
function validatePublicWhatsappLink() {
  const value = publicWhatsappInput.value.trim();
  if (!value) {
    publicWhatsappInput.setCustomValidity('');
    return true;
  }
  let valid = false;
  try {
    const url = new URL(value);
    valid = url.protocol === 'https:' && url.hostname === 'wa.me'
      && !url.username && !url.password && /^\/\d{7,15}\/?$/.test(url.pathname)
      && !url.search && !url.hash;
  } catch {
    valid = false;
  }
  publicWhatsappInput.setCustomValidity(valid ? '' : t('publicWhatsappInvalid'));
  return valid;
}

bioField.addEventListener('input', updateBioCount);
form.addEventListener('input', (event) => {
  if (event.target === failedReadInput) return;
  failedReadInput = null;
  resetRetryableId();
});
form.addEventListener('change', (event) => {
  const input = event.target;
  if (input !== failedReadInput) resetRetryableId();
  failedReadInput = null;
  if (applicationDraftRestoreFailed && !applicationDraftRestoring && input?.matches?.('input[type="file"]')
    && applicationDraftMissingInputs.has(input) && input.files?.length && input.checkValidity()) {
    applicationDraftMissingInputs.delete(input);
    if (!applicationDraftMissingInputs.size) {
      applicationDraftRestoreFailed = false;
      applicationDraftIsSaved = true;
      updateDraftControls();
      submitButton.disabled = false;
      announce(t('draftAttachmentsReady'));
    }
  }
});
document.addEventListener('input', (event) => {
  if (event.target.matches('[data-lang-field], input[name="email"]')) event.target.removeAttribute('aria-invalid');
  if (event.target.matches('input[name="displayNameAr"], input[name="displayNameEn"]')) {
    clearTranslationCacheForText(event.target.value);
  }
  if (event.target.matches('input[name^="social-"]')) event.target.setCustomValidity('');
  if (event.target === publicWhatsappInput) validatePublicWhatsappLink();
});

function getFiles(card) {
  return card.querySelector('input[type=file]')?.files?.[0] || null;
}

function localizedProfileValue(key) {
  return {
    ar: contentDrafts.ar.get(`profile:${key}`) || '',
    en: contentDrafts.en.get(`profile:${key}`) || ''
  };
}

function readLocalizedFields(card, fields) {
  const prefix = card.dataset.workId || card.dataset.certificateId || card.dataset.interviewId || card.dataset.releaseId;
  return Object.fromEntries(fields.map((name) => [name, {
    ar: contentDrafts.ar.get(`${prefix}:${name}`) || '',
    en: contentDrafts.en.get(`${prefix}:${name}`) || ''
  }]));
}

function collectProfileSocialLinks() {
  const publicEmail = form.elements.namedItem('publicEmail').value.trim();
  const links = [
    { platform: 'whatsapp', url: form.elements.namedItem('publicWhatsapp').value.trim() },
    { platform: 'email', url: publicEmail ? `mailto:${publicEmail}` : '' },
    ...socialPlatforms.map((platform) => ({
      platform,
      url: form.elements.namedItem(`social-${platform}`).value.trim()
    }))
  ];
  return links.filter((item) => item.url);
}

function buildApplicationDraftSnapshot() {
  syncDraftsFromDom();
  const workCards = [...worksList.querySelectorAll('.work-card-form')];
  const certificateCards = [...certificatesList.querySelectorAll('.certificate-card-form')];
  const interviewCards = [...interviewsList.querySelectorAll('.interview-card-form')];
  const releaseCards = [...releasesList.querySelectorAll('.release-card-form')];
  const profileImageInput = artistImageField.querySelector('input[type=file]');
  const profileImageFile = profileImageInput?.files?.[0] && profileImageInput.checkValidity() ? profileImageInput.files[0] : null;
  const validCardFile = (card) => {
    const input = card.querySelector('input[type=file]');
    return input?.files?.[0] && input.checkValidity() ? input.files[0] : null;
  };
  const workFiles = workCards.map(validCardFile);
  const certificateFiles = certificateCards.map(validCardFile);
  const exhibitionValue = form.elements.namedItem('exhibitionCount').value;
  const data = {
    language: currentLang,
    profile: {
      displayName: {
        ar: form.elements.namedItem('displayNameAr').value.trim(),
        en: form.elements.namedItem('displayNameEn').value.trim()
      },
      city: localizedProfileValue('city'),
      specialty: localizedProfileValue('specialty'),
      bio: localizedProfileValue('bio'),
      exhibitionCount: Number(exhibitionValue || 0),
      socials: collectProfileSocialLinks()
    },
    contact: {
      email: form.elements.namedItem('email').value.trim(),
      phone: form.elements.namedItem('phone').value.trim()
    },
    works: workCards.map((card) => ({
      ...readLocalizedFields(card, ['title', 'medium', 'description']),
      year: card.querySelector('[data-field="year"]').value.trim()
    })),
    certificates: certificateCards.map((card) => ({
      ...readLocalizedFields(card, ['title', 'issuer']),
      year: card.querySelector('[data-field="year"]').value.trim()
    })),
    interviews: interviewCards.map((card) => ({
      title: readLocalizedFields(card, ['title']).title,
      url: card.querySelector('[data-field="url"]').value.trim()
    })),
    releases: releaseCards.map((card) => ({
      ...readLocalizedFields(card, ['type', 'title', 'description']),
      url: card.querySelector('[data-field="url"]').value.trim()
    }))
  };
  const hasText = [...form.querySelectorAll('input:not([type="file"]):not([type="checkbox"]):not([name="exhibitionCount"]), textarea')]
    .some((input) => input.value.trim());
  const hasFiles = Boolean(profileImageFile) || workFiles.some(Boolean) || certificateFiles.some(Boolean);
  return {
    data,
    profileImage: profileImageFile,
    workFiles,
    certificateFiles,
    hasContent: hasText || hasFiles || Number.isFinite(data.profile.exhibitionCount) && data.profile.exhibitionCount > 0
  };
}

function setDraftLocalizedValue(prefix, field, value) {
  const pair = typeof value === 'string' ? { ar: value, en: value }
    : value && typeof value === 'object' ? value : {};
  contentDrafts.ar.set(`${prefix}:${field}`, String(pair.ar || ''));
  contentDrafts.en.set(`${prefix}:${field}`, String(pair.en || ''));
}

function clearApplicationDraftForm() {
  worksList.replaceChildren();
  certificatesList.replaceChildren();
  interviewsList.replaceChildren();
  releasesList.replaceChildren();
  contentDrafts.ar.clear();
  contentDrafts.en.clear();
  completionExistingProfileImageAvailable = false;
  artistImageField.querySelector('.completion-existing-file')?.remove();
  form.querySelectorAll('input[type="file"]').forEach((input) => {
    input.value = '';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  form.querySelector('input[name="consent"]').checked = false;
}

function fillApplicationDraftForm(data, { completionMode = false, preserveLanguage = false } = {}) {
  if (!data || !data.profile || !data.contact || !Array.isArray(data.works)
    || !Array.isArray(data.certificates) || !Array.isArray(data.interviews) || !Array.isArray(data.releases)) {
    throw new Error('application-draft-invalid');
  }
  clearApplicationDraftForm();
  const profile = data.profile;
  const displayName = profile.displayName || {};
  form.elements.namedItem('displayNameAr').value = String(displayName.ar || '');
  form.elements.namedItem('displayNameEn').value = String(displayName.en || '');
  setDraftLocalizedValue('profile', 'city', profile.city);
  setDraftLocalizedValue('profile', 'specialty', profile.specialty);
  setDraftLocalizedValue('profile', 'bio', profile.bio);
  form.elements.namedItem('exhibitionCount').value = String(profile.exhibitionCount ?? 0);
  form.elements.namedItem('email').value = String(data.contact.email || '');
  form.elements.namedItem('phone').value = String(data.contact.phone || '');
  const socials = new Map((Array.isArray(profile.socials) ? profile.socials : []).map((item) => [item.platform, item.url]));
  form.elements.namedItem('publicWhatsapp').value = String(socials.get('whatsapp') || '');
  form.elements.namedItem('publicEmail').value = String(socials.get('email') || '').replace(/^mailto:/i, '');
  socialPlatforms.forEach((platform) => { form.elements.namedItem(`social-${platform}`).value = String(socials.get(platform) || ''); });

  completionExistingProfileImageAvailable = completionMode && Boolean(profile.imageAvailable);
  if (completionExistingProfileImageAvailable) {
    const note = document.createElement('small');
    note.className = 'completion-existing-file';
    note.dataset.i18n = 'completionKeepFile';
    note.textContent = t('completionKeepFile');
    artistImageField.append(note);
  }
  const populateCards = (items, list, createCard, localizedFields, scalarFields = []) => items.forEach((item) => {
    const card = createCard();
    list.append(card);
    const prefix = card.dataset.workId || card.dataset.certificateId || card.dataset.interviewId || card.dataset.releaseId;
    localizedFields.forEach((field) => setDraftLocalizedValue(prefix, field, item[field]));
    scalarFields.forEach((field) => {
      const input = card.querySelector(`[data-field="${field}"]`);
      if (input) input.value = String(item[field] || '');
    });
    if (completionMode) {
      card.dataset.completionExisting = 'true';
      const removeButton = card.querySelector('[data-remove]');
      if (removeButton) removeButton.disabled = true;
      const fileInput = card.querySelector('input[type="file"]');
      const fileAvailable = Boolean(item.fileAvailable);
      if (fileAvailable) card.dataset.completionExistingFileAvailable = 'true';
      if (fileInput && card.classList.contains('work-card-form')) fileInput.required = !fileAvailable;
      if (fileInput && fileAvailable) {
        const note = document.createElement('small');
        note.className = 'completion-existing-file';
        note.dataset.i18n = 'completionKeepFile';
        note.textContent = t('completionKeepFile');
        card.querySelector('.upload-field')?.append(note);
      }
    }
  });
  populateCards(data.works, worksList, createWorkCard, ['title', 'medium', 'description'], ['year']);
  populateCards(data.certificates, certificatesList, createCertificateCard, ['title', 'issuer'], ['year']);
  populateCards(data.interviews, interviewsList, createInterviewCard, ['title'], ['url']);
  populateCards(data.releases, releasesList, createReleaseCard, ['type', 'title', 'description'], ['url']);
  setLanguage(preserveLanguage ? currentLang : data.language === 'en' ? 'en' : 'ar', { syncDrafts: false, translateDrafts: false });
  updateRepeatControls();
  updateBioCount();
}

function buildApplicationDraftResumeUrl() {
  if (!applicationDraftId || !applicationDraftToken) return '';
  const url = new URL(location.pathname, location.origin);
  url.hash = new URLSearchParams({ draftId: applicationDraftId, token: applicationDraftToken }).toString();
  return url.toString();
}

function clearApplicationDraftLinkFromAddress() {
  try {
    const cleanUrl = new URL(location.href);
    cleanUrl.hash = '';
    history.replaceState(history.state, '', `${cleanUrl.pathname}${cleanUrl.search}`);
  } catch { /* Keep the recovery link usable if the browser blocks history updates. */ }
}

function readApplicationDraftLink() {
  const rawFragment = location.hash.replace(/^#/, '').replace(/&amp;/gi, '&');
  let fragment = new URLSearchParams(rawFragment);
  let draftId = fragment.get('draftId') || '';
  let token = fragment.get('token') || '';
  if ((!draftId || !token) && rawFragment.includes('%')) {
    try {
      fragment = new URLSearchParams(decodeURIComponent(rawFragment));
      draftId = fragment.get('draftId') || draftId;
      token = fragment.get('token') || token;
    } catch { /* Continue with the original fragment and show a clear invalid-link message. */ }
  }
  if (!draftId && !token) return false;
  if (!/^DRAFT-[A-F0-9]{32}$/.test(draftId) || !/^[A-Fa-f0-9]{64}$/.test(token)) {
    clearApplicationDraftLinkFromAddress();
    announce(t('draftLinkInvalid'), true);
    formStatus.focus();
    return true;
  }
  applicationDraftId = draftId;
  applicationDraftToken = token;
  applicationDraftResumeUrl = buildApplicationDraftResumeUrl();
  updateDraftControls();
  return true;
}

function draftInputForFile(kind, index) {
  if (kind === 'profile') return artistImageField.querySelector('input[type=file]');
  const cards = kind === 'works' ? worksList.querySelectorAll('.work-card-form') : certificatesList.querySelectorAll('.certificate-card-form');
  return cards[index]?.querySelector('input[type=file]') || null;
}

function fileFromDraft(payload) {
  const binary = atob(String(payload.base64 || ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new File([bytes], String(payload.name || 'attachment'), { type: String(payload.type || 'application/octet-stream') });
}

function assignDraftFile(input, file) {
  if (!input || typeof DataTransfer !== 'function') return false;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return Boolean(input.files?.length && input.checkValidity());
}

async function restoreApplicationDraftFiles(draft) {
  const files = draft.files || {};
  const groups = [
    { kind: 'profile', refs: files.profile ? [files.profile] : [] },
    { kind: 'works', refs: Array.isArray(files.works) ? files.works : [] },
    { kind: 'certificates', refs: Array.isArray(files.certificates) ? files.certificates : [] }
  ];
  const batches = [];
  groups.forEach(({ kind, refs }) => {
    const existing = refs.flatMap((ref, index) => ref ? [{ index, ref }] : []);
    for (let offset = 0; offset < existing.length; offset += 2) {
      batches.push({ kind, items: existing.slice(offset, offset + 2) });
    }
  });
  const total = batches.reduce((count, batch) => count + batch.items.length, 0);
  if (!total) return { restored: 0, failed: 0, total: 0 };
  let cursor = 0;
  let processed = 0;
  let restored = 0;
  let failed = 0;
  const worker = async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor++];
      try {
        const response = await loadApplicationDraftFiles(applicationDraftId, applicationDraftToken,
          batch.kind, batch.items.map((item) => item.index));
        const byIndex = new Map((Array.isArray(response.files) ? response.files : []).map((file) => [Number(file.index), file]));
        batch.items.forEach(({ index }) => {
          const encoded = byIndex.get(index);
          const input = draftInputForFile(batch.kind, index);
          try {
            if (!encoded?.base64 || !assignDraftFile(input, fileFromDraft(encoded))) {
              failed += 1;
              if (input) applicationDraftMissingInputs.add(input);
            } else {
              restored += 1;
              if (input) applicationDraftMissingInputs.delete(input);
            }
          } catch {
            failed += 1;
            if (input) applicationDraftMissingInputs.add(input);
          }
        });
      } catch {
        batch.items.forEach(({ index }) => {
          failed += 1;
          const input = draftInputForFile(batch.kind, index);
          if (input) applicationDraftMissingInputs.add(input);
        });
      }
      processed += batch.items.length;
      announce(t('draftRestoring', processed, total));
    }
  };
  await Promise.all([worker(), worker()]);
  return { restored, failed, total };
}

function draftErrorMessage(error, fallback = 'draftSaveFailed') {
  const message = error instanceof Error ? error.message : '';
  if (message === 'sheets-public-socials-outdated') return t('publicSocialsOutdated');
  if (message === 'sheets-drafts-outdated' || message === 'sheets-upload-protocol-outdated') return t('draftBackendOutdated');
  if (message === 'application-draft-service-unavailable' || message === 'sheets-network' || message === 'sheets-timeout') {
    return t('draftStorageUnavailable');
  }
  if (message === 'application-draft-email-invalid') return t('draftEmailRequired');
  if (message === 'application-draft-data-invalid') return t('draftDataInvalid');
  if (message === 'application-draft-expired') return t('draftExpired');
  if (message === 'application-draft-link-invalid' || message === 'application-draft-not-ready') return t('draftLinkInvalid');
  if (message === 'application-draft-save-unverified') return t('draftSaveUnverified');
  return t(fallback);
}

function normalizeApplicationDraftEmail(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .trim()
    .toLowerCase();
}

function isValidApplicationDraftEmail(value) {
  const email = normalizeApplicationDraftEmail(value);
  const parts = email.split('@');
  if (parts.length !== 2 || email.length > 140) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !/^[a-z0-9.!#$%&'*+\/?=^_`{|}~%-]+$/.test(local)
    || /\s/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every((label) => label.length <= 63
    && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
}

async function initializeApplicationDraft() {
  const foundLink = readApplicationDraftLink();
  if (!applicationDraftId || !applicationDraftToken || (!foundLink && !applicationDraftRestoreFailed)) return;
  applicationDraftRestoreFailed = false;
  applicationDraftMissingInputs.clear();
  applicationDraftRestoring = true;
  submitButton.disabled = true;
  updateDraftControls();
  announce(t('draftRestoring', 0, 0));
  formStatus.focus();
  try {
    const draft = await loadApplicationDraft(applicationDraftId, applicationDraftToken);
    if (draft.status !== 'saved') throw new Error('application-draft-not-ready');
    fillApplicationDraftForm(draft.data);
    const filesResult = await restoreApplicationDraftFiles(draft);
    applicationDraftResumeUrl = buildApplicationDraftResumeUrl();
    applicationDraftIsSaved = true;
    applicationDraftRestoreFailed = filesResult.failed > 0;
    if (!filesResult.failed) clearApplicationDraftLinkFromAddress();
    updateDraftControls();
    announce(filesResult.failed ? t('draftRestorePartial') : t('draftRestored'), filesResult.failed > 0);
    formStatus.focus();
  } catch (error) {
    applicationDraftRestoreFailed = true;
    applicationDraftIsSaved = false;
    applicationDraftResumeUrl = buildApplicationDraftResumeUrl();
    updateDraftControls();
    announce(draftErrorMessage(error, 'draftRestoreFailed'), true);
    formStatus.focus();
  } finally {
    applicationDraftRestoring = false;
    updateDraftControls();
    saveDraftButton.disabled = Boolean(window.SHEETS_WEB_APP_URL
      && !applicationDraftServiceEnabled && !applicationDraftRestoreFailed);
    submitButton.disabled = applicationDraftRestoreFailed;
  }
}

async function saveApplicationDraft() {
  if (applicationDraftRestoring) return;
  if (applicationDraftRestoreFailed) {
    await initializeApplicationDraft();
    return;
  }
  if (window.SHEETS_WEB_APP_URL && !applicationDraftServiceEnabled) {
    announce(t('draftBackendOutdated'), true);
    return;
  }
  const emailInput = form.elements.namedItem('email');
  emailInput.value = normalizeApplicationDraftEmail(emailInput.value);
  emailInput.removeAttribute('aria-invalid');
  if (!isValidApplicationDraftEmail(emailInput.value)) {
    emailInput.setAttribute('aria-invalid', 'true');
    announce(t('draftEmailRequired'), true);
    emailInput.focus();
    return;
  }
  while (true) {
    const pendingTranslation = draftTranslationPromise;
    await pendingTranslation;
    if (pendingTranslation === draftTranslationPromise) break;
  }
  const snapshot = buildApplicationDraftSnapshot();
  if (!snapshot.hasContent) {
    announce(t('draftNothingToSave'), true);
    return;
  }
  if (!applicationDraftId || !applicationDraftToken) {
    applicationDraftId = createApplicationDraftId();
    applicationDraftToken = createApplicationDraftToken();
  }
  applicationDraftResumeUrl = buildApplicationDraftResumeUrl();
  const totalFiles = (snapshot.profileImage ? 1 : 0) + snapshot.workFiles.filter(Boolean).length + snapshot.certificateFiles.filter(Boolean).length;
  saveDraftButton.disabled = true;
  copyDraftLinkButton.disabled = true;
  deleteDraftButton.disabled = true;
  submitButton.disabled = true;
  setDraftProgress(true, { completed: 0, total: totalFiles });
  announce(t('draftSaving', 0, totalFiles));
  try {
    const result = await saveApplicationDraftInChunks(window.SHEETS_WEB_APP_URL || '', {
      draftId: applicationDraftId,
      token: applicationDraftToken,
      data: snapshot.data,
      profileImage: snapshot.profileImage,
      workFiles: snapshot.workFiles,
      certificateFiles: snapshot.certificateFiles,
      onProgress: ({ completed, total }) => {
        setDraftProgress(true, { completed, total });
      }
    });
    applicationDraftIsSaved = true;
    applicationDraftRestoreFailed = false;
    applicationDraftMissingInputs.clear();
    applicationDraftResumeUrl = buildApplicationDraftResumeUrl();
    updateDraftControls();
    announce(result.emailSent ? t('draftSavedEmail') : t('draftSavedCopy'));
  } catch (error) {
    if (!reportFileReadFailure(error)) announce(draftErrorMessage(error), true);
  } finally {
    setDraftProgress(false);
    saveDraftButton.disabled = Boolean(window.SHEETS_WEB_APP_URL && !applicationDraftServiceEnabled);
    copyDraftLinkButton.disabled = false;
    deleteDraftButton.disabled = false;
    submitButton.disabled = false;
  }
}

async function copyApplicationDraftLink() {
  if (!applicationDraftResumeUrl) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(applicationDraftResumeUrl);
      announce(t('draftLinkCopied'));
      return;
    }
  } catch { /* Fall back to selecting the recovery URL for manual copying. */ }
  draftResumeLinkInput.focus();
  draftResumeLinkInput.select();
  let copied = false;
  try { copied = Boolean(document.execCommand?.('copy')); } catch { /* Manual copy remains available. */ }
  announce(t(copied ? 'draftLinkCopied' : 'draftLinkSelect'));
}

function clearApplicationDraftState() {
  applicationDraftId = '';
  applicationDraftToken = '';
  applicationDraftResumeUrl = '';
  applicationDraftIsSaved = false;
  applicationDraftRestoreFailed = false;
  applicationDraftMissingInputs.clear();
  submitButton.disabled = false;
  draftResumeLinkInput.value = '';
  updateDraftControls();
}

async function removeApplicationDraft() {
  if (!applicationDraftId || !applicationDraftToken || !applicationDraftIsSaved || applicationDraftRestoreFailed) return;
  if (!window.confirm(t('draftDeleteConfirm'))) return;
  saveDraftButton.disabled = true;
  copyDraftLinkButton.disabled = true;
  deleteDraftButton.disabled = true;
  try {
    await deleteApplicationDraft(window.SHEETS_WEB_APP_URL || '', {
      draftId: applicationDraftId,
      token: applicationDraftToken
    });
    try {
      const status = await loadApplicationDraftStatus(applicationDraftId, applicationDraftToken);
      if (status.status !== 'deleted') throw new Error('application-draft-delete-unverified');
    } catch (error) {
      if (!['application-draft-link-invalid', 'application-draft-expired'].includes(error?.message)) throw error;
    }
    clearApplicationDraftState();
    announce(t('draftDeleted'));
  } catch (error) {
    announce(draftErrorMessage(error), true);
  } finally {
    saveDraftButton.disabled = false;
    copyDraftLinkButton.disabled = false;
    deleteDraftButton.disabled = false;
  }
}

function validateBilingualFields() {
  syncDraftsFromDom();
  const missing = [...document.querySelectorAll('[data-lang-field][data-required-lang]')].filter((input) => {
    if (input.disabled || (artistEditSnapshot && input.closest('[data-artist-existing]'))) return false;
    const key = fieldKey(input);
    return !['ar', 'en'].some((lang) => (contentDrafts[lang].get(key) || '').trim());
  });
  document.querySelectorAll('[data-lang-field][aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
  if (!missing.length) return true;
  missing.forEach((input) => input.setAttribute('aria-invalid', 'true'));
  missing[0].focus();
  announce(t('completeRequired'), true);
  return false;
}

function artistExistingCards(list, className) {
  return [...list.querySelectorAll(className)].filter((card) => card.dataset.artistExisting === 'true');
}

function populateArtistEditForm(editor, capabilities) {
  const items = editor.existingItems;
  if (!editor.profileRevision || !items || !['works', 'certificates', 'interviews', 'releases'].every((kind) => Array.isArray(items[kind]))) {
    throw new Error('artist-edit-snapshot-invalid');
  }
  // Reuse the original application form and its language-aware draft storage.
  for (const name of ['displayNameAr', 'displayNameEn']) {
    const input = form.elements.namedItem(name);
    input.disabled = false; input.required = false; input.closest('.field').hidden = false;
  }
  for (const fieldName of ['city', 'specialty', 'bio']) {
    const input = form.querySelector(`[data-lang-field="${fieldName}"]`);
    input.disabled = false; input.removeAttribute('data-required-lang'); input.removeAttribute('aria-required'); input.closest('.field').hidden = false;
  }
  fillApplicationDraftForm({ profile: editor.profile, contact: {}, ...items }, { completionMode: true, preserveLanguage: true });
  // Only enable links with explicit server support and an unambiguous legacy record.
  const contactSection = form.querySelector('.contact-section');
  const socialsField = form.querySelector('.socials-field');
  if (contactSection && socialsField) {
    contactSection.hidden = false;
    socialsField.hidden = false;
    const canEditSocials = Number(capabilities?.artistSocialEditProtocol) === 1 && editor.socialLinksEditable === true && Boolean(editor.socialRevision);
    editor.socialLinksEditable = canEditSocials;
    socialsField.querySelectorAll('input').forEach((input) => { input.disabled = false; input.readOnly = !canEditSocials; });
    const headingHint = contactSection.querySelector('.section-heading p');
    if (headingHint) { headingHint.dataset.i18n = canEditSocials ? 'artistEditSocialsEditable' : 'artistEditSocialsReadOnly'; headingHint.textContent = t(headingHint.dataset.i18n); }
  }
  const sections = { works: [worksList, '.work-card-form'], certificates: [certificatesList, '.certificate-card-form'],
    interviews: [interviewsList, '.interview-card-form'], releases: [releasesList, '.release-card-form'] };
  for (const [kind, [list, selector]] of Object.entries(sections)) {
    const cards = [...list.querySelectorAll(selector)];
    cards.forEach((card, index) => {
      const item = items[kind][index];
      card.dataset.artistExisting = 'true';
      card.dataset.existingIndex = String(index);
      card.querySelector('[data-remove]').disabled = true;
      card.querySelectorAll('[required]').forEach((input) => { input.required = false; });
      // Older records may contain non-standard years or URLs. Preserve and show
      // the original verbatim; validate the value only if it is changed.
      for (const field of ['year', 'url']) {
        const input = card.querySelector(`[data-field="${field}"]`);
        if (!input) continue;
        input.type = 'text';
        input.removeAttribute('pattern');
        if (field === 'year') input.inputMode = 'numeric';
        input.value = String(item[field] ?? '');
      }
      const upload = card.querySelector('.upload-field');
      if (upload) {
        upload.hidden = true;
        upload.querySelectorAll('input').forEach((input) => { input.disabled = true; });
        const note = document.createElement('small');
        note.dataset.i18n = item.fileAvailable ? 'artistEditExistingFile' : 'artistEditNoExistingFile';
        note.textContent = t(note.dataset.i18n);
        card.append(note);
      }
      if (!item.editable) {
        card.querySelectorAll('input, textarea').forEach((input) => { input.disabled = true; });
        const note = document.createElement('small');
        note.dataset.i18n = 'artistEditAmbiguous'; note.textContent = t('artistEditAmbiguous'); card.append(note);
      }
    });
  }
  artistEditSnapshot = editor;
  updateRepeatControls();
}

function collectExistingArtistDraft() {
  const profile = {
    displayName: { ar: form.elements.namedItem('displayNameAr').value, en: form.elements.namedItem('displayNameEn').value },
    city: localizedProfileValue('city'), specialty: localizedProfileValue('specialty'), bio: localizedProfileValue('bio'),
    ...(artistEditSnapshot.socialLinksEditable ? { socials: collectProfileSocialLinks() } : {})
  };
  const definitions = {
    works: [worksList, '.work-card-form', ['title', 'medium', 'description'], ['year']],
    certificates: [certificatesList, '.certificate-card-form', ['title', 'issuer'], ['year']],
    interviews: [interviewsList, '.interview-card-form', ['title'], ['url']],
    releases: [releasesList, '.release-card-form', ['type', 'title', 'description'], ['url']]
  };
  const existingItems = {};
  for (const [kind, [list, selector, localized, scalars]] of Object.entries(definitions)) {
    existingItems[kind] = artistExistingCards(list, selector).map((card, index) => ({
      order: artistEditSnapshot.existingItems[kind][index]?.order,
      ...readLocalizedFields(card, localized),
      ...Object.fromEntries(scalars.map((field) => [field, card.querySelector(`[data-field="${field}"]`).value]))
    }));
  }
  return { profile, existingItems };
}

function buildArtistEditProfile() {
  return { exhibitionCount: Number(form.elements.namedItem('exhibitionCount').value) };
}

async function submitArtistEdit() {
  const workCards = [...worksList.querySelectorAll('.work-card-form')].filter((card) => !card.dataset.artistExisting);
  const certificateCards = [...certificatesList.querySelectorAll('.certificate-card-form')].filter((card) => !card.dataset.artistExisting);
  const interviewCards = [...interviewsList.querySelectorAll('.interview-card-form')].filter((card) => !card.dataset.artistExisting);
  const releaseCards = [...releasesList.querySelectorAll('.release-card-form')].filter((card) => !card.dataset.artistExisting);
  if (interviewCards.length > artistEditLimits.maxNewInterviews || releaseCards.length > artistEditLimits.maxNewReleases) {
    announce(t('artistEditItemLimit'), true);
    return;
  }
  const profile = buildArtistEditProfile();
  if (!profile) return;
  let corrections = {};
  try { if (artistEditSnapshot) corrections = artistEditFormChanges(artistEditSnapshot, collectExistingArtistDraft()); }
  catch { announce(t('artistEditExistingUnavailable'), true); formStatus.focus(); return; }
  const hasCorrections = Boolean(corrections.profileChanges) || Object.values(corrections.existingItemChanges || {}).some((items) => items.length);
  if (workCards.length === 0 && certificateCards.length === 0 && interviewCards.length === 0 && releaseCards.length === 0
    && !hasCorrections && Number(profile.exhibitionCount) === Number(artistEditProfile?.exhibitionCount ?? 0)) {
    announce(t('artistEditNoChanges'), true);
    return;
  }
  const filesMissing = [...workCards, ...certificateCards].some((card) => {
    const input = card.querySelector('input[type=file]');
    return !input.files?.[0] || !input.checkValidity();
  });
  if (filesMissing) {
    announce(t('completeFiles'), true);
    formStatus.focus();
    return;
  }

  const works = workCards.map((card) => ({
    ...readLocalizedFields(card, ['title', 'medium', 'description']),
    year: card.querySelector('[data-field="year"]').value.trim()
  }));
  const certificates = certificateCards.map((card) => ({
    ...readLocalizedFields(card, ['title', 'issuer']),
    year: card.querySelector('[data-field="year"]').value.trim()
  }));
  const interviews = interviewCards.map((card) => ({
    title: readLocalizedFields(card, ['title']).title,
    url: card.querySelector('[data-field="url"]').value.trim()
  }));
  const releases = releaseCards.map((card) => ({
    ...readLocalizedFields(card, ['type', 'title', 'description']),
    url: card.querySelector('[data-field="url"]').value.trim()
  }));
  const workFiles = workCards.map(getFiles);
  const certificateFiles = certificateCards.map(getFiles);
  const button = submitButton;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  announce(t('artistEditSending'));
  try {
    const changeId = retryableEditId || createArtistEditId();
    retryableEditId = changeId;
    const result = await submitArtistEditInChunks(window.SHEETS_WEB_APP_URL || '', {
      requestId: artistEditRequestId,
      token: artistEditToken,
      changeId,
      profile,
      ...corrections,
      works,
      certificates,
      interviews,
      releases,
      workFiles,
      certificateFiles,
      limits: artistEditLimits,
      onProgress: ({ completed, total }) => announce(t('artistEditProgress', completed, total))
    });
    document.querySelector('#artist-edit-reference').textContent = result.changeId || changeId;
    form.hidden = true;
    editBanner.hidden = true;
    editSuccessPanel.hidden = false;
    editSuccessPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    retryableEditId = '';
    clearArtistEditSession();
  } catch (error) {
    if (reportFileReadFailure(error, true)) return;
    retryReadSafe = false;
    const message = error instanceof Error ? error.message : t('unexpectedError');
    if (message === 'artist-existing-edit-unavailable') announce(t('artistEditExistingUnavailable'), true);
    else if (message === 'application-item-limit') announce(t('artistEditItemLimit'), true);
    else if (message === 'sheets-interviews-outdated') announce(t('artistEditInterviewsUnavailable'), true);
    else if (message === 'sheets-releases-outdated') announce(t('artistEditReleasesUnavailable'), true);
    else if (message === 'sheets-upload-protocol-outdated') announce(t('uploadProtocolOutdated'), true);
    else if (message === 'sheets-upload-unverified') announce(t('uploadUnverified'), true);
    else if (message === 'sheets-upload-incomplete') announce(t('uploadIncomplete'), true);
    else if (message === 'artist-edit-link-invalid') announce(t('artistEditInvalid'), true);
    else announce(message || t('submitError'), true);
    formStatus.focus();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

function prepareArtistEditShell() {
  if (!isArtistEditMode) return;
  document.querySelector('.apply-layout').classList.add('is-edit-mode');
  document.querySelector('.apply-aside').hidden = true;
  draftTools.hidden = true;
  document.querySelector('.private-fields').hidden = true;
  form.querySelector('.contact-section')?.setAttribute('hidden', '');
  document.querySelector('#artist-image-upload').hidden = true;
  document.querySelector('.step-list').hidden = true;
  for (const fieldName of ['displayNameAr', 'displayNameEn']) {
    const field = form.querySelector(`[name="${fieldName}"]`)?.closest('.field');
    if (!field) continue;
    field.hidden = true;
    field.querySelectorAll('input, textarea').forEach((input) => { input.disabled = true; });
  }
  for (const fieldName of ['city', 'specialty', 'bio']) {
    const field = form.querySelector(`[data-lang-field="${fieldName}"]`)?.closest('.field');
    if (!field) continue;
    field.hidden = true;
    field.querySelectorAll('input, textarea').forEach((input) => { input.disabled = true; });
  }
  const socialsField = form.querySelector('.socials-field');
  if (socialsField) {
    socialsField.hidden = true;
    socialsField.querySelectorAll('input').forEach((input) => { input.disabled = true; });
  }
  document.querySelector('.apply-header .header-link')?.setAttribute('hidden', '');
  form.elements.namedItem('email').required = false;
  form.elements.namedItem('phone').required = false;
  form.hidden = true;
  editBanner.hidden = false;
  artistEditMessageKey = 'artistEditLoading';
  updateArtistEditCopy();
}

async function initializeArtistEdit() {
  prepareArtistEditShell();
  updateArtistEditCopy();
  if (!artistEditRequestId || !artistEditToken) {
    clearArtistEditSession();
    artistEditMessageKey = 'artistEditInvalid';
    updateArtistEditCopy();
    return;
  }
  try {
    const editor = await loadArtistEditor(artistEditRequestId, artistEditToken);
    artistEditMessageKey = 'artistEditIntro';
    artistEditProfile = editor.profile || {};
    let capabilities = window.SHEETS_WEB_APP_URL ? null : { artistEditCancelProtocol: 1 };
    try { if (window.SHEETS_WEB_APP_URL) capabilities = await loadSubmissionCapabilities(); } catch { /* Keep the existing add-only editor when capability checking fails. */ }
    if (Number(capabilities?.artistExistingEditProtocol) === 1) populateArtistEditForm(editor, capabilities);
    const counts = editor.counts || { works: 0, certificates: 0, interviews: 0, releases: 0 };
    const limits = editor.limits || {};
    artistEditInterviewsAvailable = Number.isSafeInteger(Number(limits.maxNewInterviews));
    artistEditReleasesAvailable = Number.isSafeInteger(Number(limits.maxNewReleases));
    artistEditLimits = {
      maxNewInterviews: artistEditInterviewsAvailable ? Math.max(0, Number(limits.maxNewInterviews)) : 0,
      maxNewReleases: artistEditReleasesAvailable ? Math.max(0, Number(limits.maxNewReleases)) : 0
    };
    form.elements.namedItem('exhibitionCount').value = String(artistEditProfile.exhibitionCount ?? 0);
    updateBioCount();
    editCapacity.textContent = t('artistEditCapacity', counts.works || 0, counts.certificates || 0,
      counts.interviews || 0, counts.releases || 0,
      artistEditLimits.maxNewInterviews, artistEditLimits.maxNewReleases);
    updateRepeatControls();
    updateArtistEditCopy();

    const pendingStatus = editor.pendingEdit?.status || '';
    if (['بانتظار الموافقة', 'جارٍ الاعتماد', 'pending', 'approving'].includes(pendingStatus)) {
      const awaitingReview = ['بانتظار الموافقة', 'pending'].includes(pendingStatus);
      artistPendingChangeId = awaitingReview && Number(capabilities?.artistEditCancelProtocol) === 1 ? String(editor.pendingEdit.changeId || '') : '';
      artistEditLockKey = awaitingReview ? (artistPendingChangeId ? 'artistEditPending' : 'artistEditPendingLegacy') : 'artistEditApproving';
      cancelPendingEditButton.hidden = !artistPendingChangeId;
      form.hidden = true;
      updateArtistEditCopy();
      return;
    }
    if (['جارٍ الرفع', 'uploading'].includes(pendingStatus)) {
      artistEditLockKey = 'artistEditUploading';
      updateArtistEditCopy();
    }
    form.hidden = false;
  } catch (error) {
    const invalidLink = error instanceof Error && error.message === 'artist-edit-link-invalid';
    if (invalidLink) clearArtistEditSession();
    artistEditMessageKey = invalidLink ? 'artistEditInvalid' : 'artistEditLinkError';
    updateArtistEditCopy();
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submissionRecoveryBlocked) {
    announce(t('fileReadNeedsReview'), true);
    formStatus.focus();
    return;
  }
  while (true) {
    const pendingTranslation = draftTranslationPromise;
    await pendingTranslation;
    if (pendingTranslation === draftTranslationPromise) break;
  }
  announce('');
  syncDraftsFromDom();
  validatePublicWhatsappLink();
  const privateEmailInput = form.elements.namedItem('email');
  privateEmailInput.value = normalizeApplicationDraftEmail(privateEmailInput.value);
  privateEmailInput.removeAttribute('aria-invalid');
  if (!form.reportValidity()) return;
  if (!validateBilingualFields()) return;
  if (isArtistEditMode) {
    await submitArtistEdit();
    return;
  }
  const workCards = [...worksList.querySelectorAll('.work-card-form')];
  const certificateCards = [...certificatesList.querySelectorAll('.certificate-card-form')];
  const interviewCards = [...interviewsList.querySelectorAll('.interview-card-form')];
  const releaseCards = [...releasesList.querySelectorAll('.release-card-form')];
  if (interviewCards.length > maxInterviews || releaseCards.length > maxReleases) {
    announce(t('applicationItemLimit'), true);
    return;
  }
  if (!workCards.length) {
    announce(t('addOneWork'), true);
    addWorkButton.focus();
    return;
  }
  const artistImageInput = artistImageField.querySelector('input[type=file]');
  const artistImageFile = artistImageInput?.files?.[0] || null;
  const invalidProfileImage = Boolean(artistImageFile) && !artistImageInput.checkValidity();
  const invalidFile = invalidProfileImage || [...workCards, ...certificateCards].some((card) => {
    const input = card.querySelector('input[type=file]');
    const savedFileAvailable = isRequestCompletionMode
      && card.dataset.completionExistingFileAvailable === 'true';
    return (!input.files?.[0] && !savedFileAvailable) || !input.checkValidity();
  });
  if (invalidFile) {
    announce(t('completeFiles'), true);
    formStatus.focus();
    return;
  }

  const payload = {
    profile: {
      displayName: {
        ar: form.elements.namedItem('displayNameAr').value.trim(),
        en: form.elements.namedItem('displayNameEn').value.trim()
      },
      city: localizedProfileValue('city'),
      specialty: localizedProfileValue('specialty'),
      bio: localizedProfileValue('bio'),
      exhibitionCount: Number(form.elements.namedItem('exhibitionCount').value),
      socials: collectProfileSocialLinks(),
      imageField: artistImageFile ? 'profile-image' : null
    },
    contact: {
      email: form.elements.namedItem('email').value.trim(),
      phone: form.elements.namedItem('phone').value.trim()
    },
    works: workCards.map((card, index) => ({
      ...readLocalizedFields(card, ['title', 'medium', 'description']),
      year: card.querySelector('[data-field="year"]').value.trim(),
      fileField: `work-${index}`
    })),
    certificates: certificateCards.map((card, index) => ({
      ...readLocalizedFields(card, ['title', 'issuer']),
      year: card.querySelector('[data-field="year"]').value.trim(),
      fileField: `certificate-${index}`
    })),
    interviews: interviewCards.map((card) => ({
      title: readLocalizedFields(card, ['title']).title,
      url: card.querySelector('[data-field="url"]').value.trim()
    })),
    releases: releaseCards.map((card) => ({
      ...readLocalizedFields(card, ['type', 'title', 'description']),
      url: card.querySelector('[data-field="url"]').value.trim()
    }))
  };
  const workFiles = workCards.map((card) => getFiles(card));
  const certificateFiles = certificateCards.map((card) => getFiles(card));
  const sheetsUrl = window.SHEETS_WEB_APP_URL || '';

  submitButton.disabled = true;
  submitButton.setAttribute('aria-busy', 'true');
  announce(t('sending'));
  try {
    let applicationId = '';
    if (sheetsUrl) {
      const requestId = isRequestCompletionMode ? completionRequestId : (retryableRequestId || createRequestId());
      retryableRequestId = isRequestCompletionMode ? '' : requestId;
      const result = await submitApplicationInChunks(sheetsUrl, {
        requestId,
        payload,
        profileImage: artistImageFile,
        workFiles,
        certificateFiles,
        completion: isRequestCompletionMode ? { requestId, token: completionRequestToken } : null,
        onStarted: () => {
          if (isRequestCompletionMode) {
            completionUploadStarted = true;
            updateRepeatControls();
          }
        },
        onProgress: ({ completed, total }) => announce(t('uploadProgress', completed, total))
      });
      applicationId = result.applicationId || requestId;
      retryableRequestId = '';
    } else {
      if (isRequestCompletionMode) throw new Error('application-completion-unavailable');
      const data = new FormData();
      data.append('payload', JSON.stringify(payload));
      workFiles.forEach((file, index) => data.append(`work-${index}`, file, file.name));
      certificateFiles.forEach((file, index) => data.append(`certificate-${index}`, file, file.name));
      if (artistImageFile) data.append('profile-image', artistImageFile, artistImageFile.name);
      const response = await fetch('/api/applications', { method: 'POST', body: data, headers: { Accept: 'application/json' } });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) throw new Error(result?.error || t('submitError'));
      applicationId = result.applicationId;
    }
    if (applicationDraftId && applicationDraftToken) {
      try { await deleteApplicationDraft(sheetsUrl, { draftId: applicationDraftId, token: applicationDraftToken }); } catch { /* Final submission remains successful; expiry cleans up any retained copy. */ }
      clearApplicationDraftState();
    }
    document.querySelector('#reference-number').textContent = applicationId;
    if (isRequestCompletionMode) clearApplicationCompletionSession();
    form.hidden = true;
    successPanel.hidden = false;
    successPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    if (reportFileReadFailure(error, true)) return;
    retryReadSafe = false;
    let message = error instanceof Error ? error.message : t('unexpectedError');
    if (message === 'sheets-upload-protocol-outdated') message = t('uploadProtocolOutdated');
    if (message === 'sheets-public-socials-outdated') message = t('publicSocialsOutdated');
    if (message === 'sheets-releases-outdated') message = t('releaseLinksOutdated');
    if (message === 'application-item-limit') message = t('applicationItemLimit');
    if (message === 'application-files-missing') message = t('uploadFilesMissing');
    if (message === 'sheets-upload-unverified') message = t('uploadUnverified');
    if (message === 'sheets-upload-incomplete') message = t('uploadIncomplete');
    if (message === 'application-completion-link-invalid') message = t('completionLinkInvalid');
    if (message === 'application-completion-not-available') message = t('completionNotAvailable');
    if (message === 'application-completion-cannot-remove-items') message = t('completionCannotRemoveItems');
    if (message === 'application-completion-email-invalid') message = t('completionEmailInvalid');
    if (message === 'application-completion-outdated') message = t('completionBackendOutdated');
    if (message === 'application-completion-unavailable') message = t('completionUnavailable');
    announce(message, true);
    formStatus.focus();
  } finally {
    submitButton.disabled = false;
    submitButton.removeAttribute('aria-busy');
  }
});

cancelPendingEditButton.addEventListener('click', async () => {
  if (!artistPendingChangeId || !window.confirm(t('artistEditCancelConfirm'))) return;
  cancelPendingEditButton.disabled = true;
  try {
    await cancelPendingArtistEdit(window.SHEETS_WEB_APP_URL, {
      requestId: artistEditRequestId, token: artistEditToken, changeId: artistPendingChangeId
    });
    // A cross-origin response can be opaque; reload and verify server state
    // instead of claiming cancellation succeeded.
    location.reload();
  } catch {
    cancelPendingEditButton.disabled = false;
    editLockMessage.hidden = false;
    editLockMessage.textContent = t('artistEditCancelFailed');
  }
});

if (isArtistEditMode) prepareArtistEditShell();
setLanguage(currentLang);
updateBioCount();
if (isArtistEditMode) void initializeArtistEdit();
else if (isRequestCompletionMode) void initializeApplicationCompletion();
else {
  void initializeApplicationDraftService();
  void initializeApplicationDraft();
}

window.addEventListener('pagehide', () => {
  objectUrls.forEach((url) => URL.revokeObjectURL(url));
});
