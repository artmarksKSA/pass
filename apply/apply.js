import { createArtistEditId, createRequestId, submitApplicationInChunks, submitArtistEditInChunks } from '../assets/js/sheets-submit.js?v=20261209aq';
import { loadArtistEditor } from '../assets/js/sheets-public.js?v=20261209aq';
import { clearTranslationCacheForText, translateTexts } from '../assets/js/translation.js?v=20261209al';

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
const formStatus = document.querySelector('#form-status');
const successPanel = document.querySelector('#success-panel');
const editBanner = document.querySelector('#artist-edit-banner');
const editLockMessage = document.querySelector('#artist-edit-lock-message');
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

const objectUrls = new Set();
const maxFileSize = 5 * 1024 * 1024;
const maxWorks = 500;
const maxCertificates = 500;
const maxInterviews = 500;
const maxReleases = 500;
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
let retryableEditId = '';
let artistEditProfile = null;
let artistEditInterviewsAvailable = true;
let artistEditReleasesAvailable = true;
let artistEditLockKey = '';
let artistEditMessageKey = 'artistEditIntro';
let artistEditLimits = { maxNewWorks: maxWorks, maxNewCertificates: maxCertificates, maxNewInterviews: maxInterviews, maxNewReleases: maxReleases };
let draftTranslationPromise = Promise.resolve();

const contentDrafts = { ar: new Map(), en: new Map() };

const strings = {
  ar: {
    docTitle: 'تقديم الفنان | بصمات فن',
    artistEditDocTitle: 'تعديل ملف الفنان | بصمات فن',
    artistEditEyebrow: 'تعديل ملف فنان معتمد',
    artistEditTitle: 'اقترح تحديث ملفك الفني',
    artistEditIntro: 'يمكنك تحديث عدد المعارض وإضافة أعمال أو شهادات أو مشاركات إعلامية أو إصدارات. لا يمكنك تعديل العناصر المنشورة أو حذفها. تبقى الإضافات خاصة حتى تراجع الإدارة المقترح وتعتمده.',
    artistEditExhibitionsHint: 'يمكنك تحديث عدد المعارض وإضافة مشاركات إعلامية أو أعمال أو شهادات أو إصدارات. لا يمكن تعديل البيانات الأساسية أو العناصر المنشورة من هذا الرابط.',
    artistEditLoading: 'جارٍ التحقق من رابط الدخول…',
    artistEditInvalid: 'رابط الدخول غير صالح أو لم يعد مفعّلًا. تواصل مع المسؤول لطلب رابط جديد.',
    artistEditPending: 'لديك تعديل بانتظار مراجعة الإدارة. لن تتمكن من إرسال تعديل آخر حتى يُراجع المقترح الحالي.',
    artistEditUploading: 'يبدو أن محاولة رفع سابقة لم تكتمل. يمكنك إعادة إرسال التعديل؛ ستبقى الملفات غير منشورة حتى الاعتماد.',
    artistEditCapacity: (works, certificates, interviews, releases, worksRoom, certificatesRoom, interviewsRoom, releasesRoom) => `في الملف ${works} عمل و${certificates} شهادة و${interviews} ظهور إعلامي و${releases} إصدار. يمكنك إضافة ${worksRoom} عمل و${certificatesRoom} شهادة و${interviewsRoom} ظهور إعلامي و${releasesRoom} إصدار كحد أقصى لكل نوع.`,
    artistEditSubmit: 'إرسال التعديلات للمراجعة',
    artistEditSending: 'جارٍ إرسال التعديلات والروابط…',
    artistEditProgress: (completed, total) => `جارٍ إرسال ${completed} من ${total} ملفًا أو رابطًا…`,
    artistEditNoChanges: 'لم تغيّر أي بيانات أو تضف عناصر جديدة.',
    artistEditSuccessEyebrow: 'وصل اقتراحك',
    artistEditSuccessTitle: 'شكرًا، استلمنا التعديلات',
    artistEditSuccessText: 'لم تتغير بياناتك المنشورة بعد. ستظهر الإضافات بعد مراجعة الإدارة وموافقتها.',
    artistEditItemLimit: 'تجاوزت الحد المتبقي. الحد الأقصى 500 عمل و500 شهادة و500 ظهور إعلامي و500 إصدار لكل ملف.',
    artistEditInterviewsUnavailable: 'لا يدعم رابط التعديل الحالي الحضور الإعلامي بعد. حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا.',
    artistEditReleasesUnavailable: 'لا يدعم رابط التعديل الحالي الإصدارات بعد. حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا.',
    artistEditLinkError: 'تعذر التحقق من رابط الفنان. تأكد من اتصالك ثم أعد المحاولة.',
    skip: 'انتقل إلى النموذج',
    brandTag: 'تقديم الفنان',
    viewSample: 'نموذج',
    artistAccess: 'لديك ملف معتمد؟ عُد لتعديله',
    languageLabel: 'اللغة',
    translatingContent: 'جارٍ إعداد الترجمة الآلية للمعلومات…',
    translationNotice: 'تُترجم الحقول العامة الناقصة عبر خدمة Google عند تبديل اللغة. راجع الترجمة؛ الاسم الفني يحتاج تهجئة إنجليزية يكتبها الفنان، ولا تُرسل بيانات التواصل.',
    translationReview: 'أُضيفت ترجمة آلية؛ راجعها وصححها قبل الإرسال.',
    translationUnavailable: 'تعذر إكمال بعض الترجمات؛ يمكنك كتابتها يدويًا أو المحاولة لاحقًا.',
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
    contactHint: 'أضف روابط حساباتك، ثم بيانات خاصة لتواصل فريق بصمات فن معك.',
    privacyStrong: 'الخصوصية واعتماد النشر.',
    privacyText: 'تراجع الإدارة المعلومات والملفات قبل نشرها. لا تظهر بيانات التواصل الخاصة بالفنان عند المسح، ولا تُنشر ملفات الشهادات المرفقة تلقائيًا؛ يظهر للزائر فقط ما تعتمده الإدارة للنشر.',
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
    socialsTitle: 'حسابات التواصل (اختياري)',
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
    privateHint: 'لن تظهر في صفحة الفنان عند مسح البطاقة.',
    email: 'البريد الإلكتروني',
    phone: 'رقم الجوال',
    worksTitle: 'الأعمال الفنية',
    worksHint: 'حقل رفع لكل عمل، حتى 500 عمل. الصيغ المقبولة: JPG أو PNG أو WebP؛ قد يستغرق رفع المجموعات الكبيرة وقتًا أطول.',
    addWork: '+ أضف عملًا آخر',
    certificatesTitle: 'الشهادات والمستندات',
    certificatesHint: 'اختياري — أضف ما يدعم ملفك الفني. الحد الأقصى 500 شهادة أو مستند، وستراجعه الإدارة قبل النشر.',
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
    consent: 'أؤكد أن المعلومات والملفات تخصني أو أملك حق مشاركتها، وأوافق على مراجعة فريق بصمات فن ونشر ما تعتمده الإدارة فقط. أعلم أن بيانات التواصل لا تظهر عند مسح البطاقة.',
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
    uploadProtocolOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم رفع مئات الملفات.',
    interviewLinksOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم روابط الحضور الإعلامي.',
    releaseLinksOutdated: 'حدّث Code.gs في Apps Script وانشر إصدارًا جديدًا لدعم إصدارات الفنان.',
    applicationItemLimit: 'الحد الأقصى لكل طلب 500 عمل و500 شهادة و500 ظهور إعلامي و500 إصدار.',
    submitError: 'تعذر إرسال الطلب. حاول مرة أخرى.',
    unexpectedError: 'حدث خطأ غير متوقع.'
  },
  en: {
    docTitle: 'Artist Application | Basamat Fann',
    artistEditDocTitle: 'Edit Artist Profile | Basamat Fann',
    artistEditEyebrow: 'Update an approved artist profile',
    artistEditTitle: 'Suggest updates to your profile',
    artistEditIntro: 'Update your exhibition count or add artworks, certificates, media appearances, and releases. Published items cannot be changed here. Additions stay private until the admin reviews and approves the proposal.',
    artistEditExhibitionsHint: 'Update your exhibition count or add media appearances, artworks, certificates, and releases. Profile details and published items cannot be changed through this link.',
    artistEditLoading: 'Checking your access link…',
    artistEditInvalid: 'This access link is invalid or no longer active. Ask the admin for a new link.',
    artistEditPending: 'You already have a proposal waiting for admin review. You can send another after it has been reviewed.',
    artistEditUploading: 'A previous upload may not have finished. You can submit the proposal again; files stay unpublished until approval.',
    artistEditCapacity: (works, certificates, interviews, releases, worksRoom, certificatesRoom, interviewsRoom, releasesRoom) => `Your profile has ${works} artworks, ${certificates} certificates, ${interviews} media appearances, and ${releases} releases. You can add up to ${worksRoom} artworks, ${certificatesRoom} certificates, ${interviewsRoom} media appearances, and ${releasesRoom} releases of each type.`,
    artistEditSubmit: 'Send changes for review',
    artistEditSending: 'Sending your changes and links…',
    artistEditProgress: (completed, total) => `Sending ${completed} of ${total} files or links…`,
    artistEditNoChanges: 'No profile details changed and no new items were added.',
    artistEditSuccessEyebrow: 'Proposal received',
    artistEditSuccessTitle: 'Thank you; we received your changes',
    artistEditSuccessText: 'Your published profile has not changed yet. Updates will appear after admin review and approval.',
    artistEditItemLimit: 'The remaining limit was exceeded. A profile can contain up to 500 artworks, 500 certificates, 500 media appearances, and 500 releases.',
    artistEditInterviewsUnavailable: 'This edit service does not support media appearances yet. Update and redeploy Code.gs in Apps Script.',
    artistEditReleasesUnavailable: 'This edit service does not support releases yet. Update and redeploy Code.gs in Apps Script.',
    artistEditLinkError: 'Could not verify the access link. Check your connection and try again.',
    skip: 'Skip to the application form',
    brandTag: 'Artist application',
    viewSample: 'Sample',
    artistAccess: 'Already approved? Return to your profile',
    languageLabel: 'Language',
    translatingContent: 'Translating the information automatically…',
    translationNotice: 'Missing public fields are translated through Google when you switch languages. Review the result; the artist name needs a preferred English spelling, and contact details are not sent.',
    translationReview: 'Automatic translations are ready; review and correct them before sending.',
    translationUnavailable: 'Some translations could not be completed; enter them manually or try again later.',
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
    contactHint: 'Add your social links, then private details so the Basamat Fann team can contact you.',
    privacyStrong: 'Privacy and publication approval.',
    privacyText: 'The team reviews information and files before publication. Contact details stay private, and certificate uploads are not published automatically; scanned pages show only content approved for publication.',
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
    socialsTitle: 'Social accounts (optional)',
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
    privateHint: 'They will not appear on the artist page when the card is scanned.',
    email: 'Email address',
    phone: 'Mobile number',
    worksTitle: 'Artworks',
    worksHint: 'One upload field per work, up to 500 works. JPG, PNG, or WebP accepted; large batches may take longer to upload.',
    addWork: '+ Add another work',
    certificatesTitle: 'Certificates & documents',
    certificatesHint: 'Optional — add what supports your profile, up to 500 certificates or documents; the admin will review them before publication.',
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
    consent: 'I confirm that the information and files are mine or I have the right to share them. I agree to review by the Basamat Fann team and understand that only approved material is published and my contact details stay private when the card is scanned.',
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
    applicationItemLimit: 'Each application can include up to 500 works, 500 certificates, 500 media appearances, and 500 releases.',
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
  document.querySelector('#artist-edit-message').textContent = t(artistEditMessageKey);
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
  const detailsHint = document.querySelector('[data-i18n="artistDetailsHint"]');
  if (detailsHint) {
    detailsHint.dataset.i18n = 'artistEditExhibitionsHint';
    detailsHint.textContent = t('artistEditExhibitionsHint');
  }
  editLockMessage.hidden = !artistEditLockKey;
  editLockMessage.textContent = artistEditLockKey ? t(artistEditLockKey) : '';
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

function setUploadError(element, key) {
  element.dataset.errorKey = key;
  element.textContent = t(key);
}

function clearUploadError(element) {
  delete element.dataset.errorKey;
  element.textContent = '';
}

function setLanguage(lang) {
  const previousLang = currentLang;
  syncDraftsFromDom();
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
  updateArtistEditCopy();
  applyDraftsToDom();
  const sourceLang = previousLang === lang ? (lang === 'ar' ? 'en' : 'ar') : previousLang;
  draftTranslationPromise = draftTranslationPromise.then(() => translateMissingDrafts(lang, sourceLang));
  updateRepeatControls();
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
  artist: '<img class="upload-artist-icon" src="../assets/icons/artist-at-work.svg?v=20261209ay" alt="" width="30" height="30" />',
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
  const workLimit = isArtistEditMode ? Math.min(maxWorks, artistEditLimits.maxNewWorks) : maxWorks;
  const certificateLimit = isArtistEditMode ? Math.min(maxCertificates, artistEditLimits.maxNewCertificates) : maxCertificates;
  const interviewLimit = isArtistEditMode ? Math.min(maxInterviews, artistEditLimits.maxNewInterviews) : maxInterviews;
  const releaseLimit = isArtistEditMode ? Math.min(maxReleases, artistEditLimits.maxNewReleases) : maxReleases;
  addWorkButton.disabled = workCards.length >= workLimit;
  addCertificateButton.disabled = certificateCards.length >= certificateLimit;
  addInterviewButton.disabled = interviewCards.length >= interviewLimit;
  addReleaseButton.disabled = releaseCards.length >= releaseLimit;
  workCards.forEach((card, index) => {
    card.querySelector('.repeat-card-heading strong').textContent = t('workNumber', formatItemNumber(index + 1));
    card.querySelector('[data-remove]').disabled = !isArtistEditMode && workCards.length <= 1;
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
}

function revealCard(card) {
  card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const first = card.querySelector('input:not([type=file])');
  if (first) first.focus({ preventScroll: true });
}

function addWork({ reveal = true } = {}) {
  const limit = isArtistEditMode ? Math.min(maxWorks, artistEditLimits.maxNewWorks) : maxWorks;
  if (worksList.children.length >= limit) return;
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

addWorkButton.addEventListener('click', addWork);
addCertificateButton.addEventListener('click', () => {
  const limit = isArtistEditMode ? Math.min(maxCertificates, artistEditLimits.maxNewCertificates) : maxCertificates;
  if (certificatesList.children.length >= limit) return;
  resetRetryableId();
  const card = createCertificateCard();
  certificatesList.append(card);
  updateRepeatControls();
  revealCard(card);
});
addInterviewButton.addEventListener('click', () => {
  const limit = isArtistEditMode ? Math.min(maxInterviews, artistEditLimits.maxNewInterviews) : maxInterviews;
  if (interviewsList.children.length >= limit) return;
  resetRetryableId();
  const card = createInterviewCard();
  interviewsList.append(card);
  updateRepeatControls();
  revealCard(card);
});
addReleaseButton.addEventListener('click', () => {
  const limit = isArtistEditMode ? Math.min(maxReleases, artistEditLimits.maxNewReleases) : maxReleases;
  if (releasesList.children.length >= limit) return;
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

bioField.addEventListener('input', updateBioCount);
form.addEventListener('input', () => {
  if (isArtistEditMode) retryableEditId = '';
  else retryableRequestId = '';
});
form.addEventListener('change', () => {
  if (isArtistEditMode) retryableEditId = '';
  else retryableRequestId = '';
});
document.addEventListener('input', (event) => {
  if (event.target.matches('[data-lang-field]')) event.target.removeAttribute('aria-invalid');
  if (event.target.matches('input[name="displayNameAr"], input[name="displayNameEn"]')) {
    clearTranslationCacheForText(event.target.value);
  }
  if (event.target.matches('input[name^="social-"]')) event.target.setCustomValidity('');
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

function validateBilingualFields() {
  syncDraftsFromDom();
  const missing = [...document.querySelectorAll('[data-lang-field][data-required-lang]')].filter((input) => {
    if (input.disabled) return false;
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

function buildArtistEditProfile() {
  return { exhibitionCount: Number(form.elements.namedItem('exhibitionCount').value) };
}

async function submitArtistEdit() {
  const workCards = [...worksList.querySelectorAll('.work-card-form')];
  const certificateCards = [...certificatesList.querySelectorAll('.certificate-card-form')];
  const interviewCards = [...interviewsList.querySelectorAll('.interview-card-form')];
  const releaseCards = [...releasesList.querySelectorAll('.release-card-form')];
  if (workCards.length > artistEditLimits.maxNewWorks || certificateCards.length > artistEditLimits.maxNewCertificates
    || interviewCards.length > artistEditLimits.maxNewInterviews || releaseCards.length > artistEditLimits.maxNewReleases) {
    announce(t('artistEditItemLimit'), true);
    return;
  }
  const profile = buildArtistEditProfile();
  if (!profile) return;
  if (workCards.length === 0 && certificateCards.length === 0 && interviewCards.length === 0 && releaseCards.length === 0
    && Number(profile.exhibitionCount) === Number(artistEditProfile?.exhibitionCount ?? 0)) {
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
    const message = error instanceof Error ? error.message : t('unexpectedError');
    if (message === 'application-item-limit') announce(t('artistEditItemLimit'), true);
    else if (message === 'sheets-interviews-outdated') announce(t('artistEditInterviewsUnavailable'), true);
    else if (message === 'sheets-releases-outdated') announce(t('artistEditReleasesUnavailable'), true);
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
    const counts = editor.counts || { works: 0, certificates: 0, interviews: 0, releases: 0 };
    const limits = editor.limits || {};
    artistEditInterviewsAvailable = Number.isSafeInteger(Number(limits.maxNewInterviews));
    artistEditReleasesAvailable = Number.isSafeInteger(Number(limits.maxNewReleases));
    artistEditLimits = {
      maxNewWorks: Math.max(0, Number(limits.maxNewWorks ?? maxWorks)),
      maxNewCertificates: Math.max(0, Number(limits.maxNewCertificates ?? maxCertificates)),
      maxNewInterviews: artistEditInterviewsAvailable ? Math.max(0, Number(limits.maxNewInterviews)) : 0,
      maxNewReleases: artistEditReleasesAvailable ? Math.max(0, Number(limits.maxNewReleases)) : 0
    };
    form.elements.namedItem('exhibitionCount').value = String(artistEditProfile.exhibitionCount ?? 0);
    updateBioCount();
    editCapacity.textContent = t('artistEditCapacity', counts.works || 0, counts.certificates || 0,
      counts.interviews || 0, counts.releases || 0, artistEditLimits.maxNewWorks, artistEditLimits.maxNewCertificates,
      artistEditLimits.maxNewInterviews, artistEditLimits.maxNewReleases);
    updateRepeatControls();
    updateArtistEditCopy();

    const pendingStatus = editor.pendingEdit?.status || '';
    if (['بانتظار الموافقة', 'جارٍ الاعتماد', 'pending', 'approving'].includes(pendingStatus)) {
      artistEditLockKey = 'artistEditPending';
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
  while (true) {
    const pendingTranslation = draftTranslationPromise;
    await pendingTranslation;
    if (pendingTranslation === draftTranslationPromise) break;
  }
  announce('');
  syncDraftsFromDom();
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
  if (workCards.length > maxWorks || certificateCards.length > maxCertificates
    || interviewCards.length > maxInterviews || releaseCards.length > maxReleases) {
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
    return !input.files?.[0] || !input.checkValidity();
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
      socials: ['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website', 'store']
        .map((platform) => ({ platform, url: form.elements.namedItem(`social-${platform}`).value.trim() }))
        .filter((item) => item.url),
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
      const requestId = retryableRequestId || createRequestId();
      retryableRequestId = requestId;
      const result = await submitApplicationInChunks(sheetsUrl, {
        requestId,
        payload,
        profileImage: artistImageFile,
        workFiles,
        certificateFiles,
        onProgress: ({ completed, total }) => announce(t('uploadProgress', completed, total))
      });
      applicationId = result.applicationId || requestId;
      retryableRequestId = '';
    } else {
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
    document.querySelector('#reference-number').textContent = applicationId;
    form.hidden = true;
    successPanel.hidden = false;
    successPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    let message = error instanceof Error ? error.message : t('unexpectedError');
    if (message === 'sheets-upload-protocol-outdated') message = t('uploadProtocolOutdated');
    if (message === 'sheets-releases-outdated') message = t('releaseLinksOutdated');
    if (message === 'application-item-limit') message = t('applicationItemLimit');
    if (message === 'application-files-missing') message = t('uploadFilesMissing');
    if (message === 'sheets-upload-unverified') message = t('uploadUnverified');
    if (message === 'sheets-upload-incomplete') message = t('uploadIncomplete');
    announce(message, true);
    formStatus.focus();
  } finally {
    submitButton.disabled = false;
    submitButton.removeAttribute('aria-busy');
  }
});

if (isArtistEditMode) prepareArtistEditShell();
setLanguage(currentLang);
updateBioCount();
if (isArtistEditMode) void initializeArtistEdit();

window.addEventListener('pagehide', () => {
  objectUrls.forEach((url) => URL.revokeObjectURL(url));
});
