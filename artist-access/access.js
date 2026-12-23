const copy = {
  ar: {
    skip: 'تجاوز إلى المحتوى', home: 'الرئيسية', apply: 'تقديم الفنان',
    eyebrow: 'ملف فنان معتمد', title: 'العودة إلى ملفك الفني',
    intro: 'اكتب بريدك الإلكتروني المسجّل، وسنرسل لك رسالة لفتح صفحة التعديل.',
    emailLabel: 'البريد الإلكتروني المسجّل', requestButton: 'إرسال رسالة الدخول',
    privacy: 'الرابط صالح لمدة 10 دقائق، ويُستخدم مرة واحدة. لن تُنشر التعديلات إلا بعد موافقة الإدارة.',
    profilesTitle: 'اختر الملف الذي تريد تحديثه',
    profilesCopy: 'اختر بطاقة الفنان لفتح نموذج الاقتراحات.',
    backHome: 'العودة إلى الرئيسية',
    sentTitle: 'الخطوة التالية: افتح بريدك الإلكتروني',
    sentInstructions: 'افتح رسالة «بصمات فن» في بريدك، ثم اضغط على رابط الدخول داخلها. ستفتح صفحة التعديل تلقائيًا.',
    sentNote: 'قد تجد الرسالة في مجلد الرسائل غير المرغوب فيها. رابط الدخول صالح لمدة 10 دقائق، ويُرسل إلى البريد المسجّل في ملف فنان معتمد.',
    helpTitle: 'لم تصلك الرسالة؟',
    sentCheck: 'تحقق من مجلد الرسائل غير المرغوب فيها ومن كتابة بريدك المسجّل بشكل صحيح.',
    tryAnother: 'التحقق من البريد وإعادة المحاولة',
    sending: 'جارٍ إرسال رسالة الدخول…', genericSent: 'إذا كان البريد مرتبطًا بملف فنان معتمد، فسيصلك رابط مؤقت قريبًا. تحقق من صندوق الوارد والرسائل غير المرغوب فيها.',
    unavailable: 'تعذر إكمال الدخول. تحقق من اتصالك ثم اطلب رابطًا جديدًا بالبريد المسجّل.',
    notDeployed: 'خدمة الدخول المؤقت غير مفعّلة بعد. تواصل مع الإدارة لطلب رابط تعديل خاص.',
    checking: 'جارٍ فتح صفحة التعديل…',
    invalidLink: 'هذا الرابط غير صالح أو انتهت صلاحيته أو استُخدم من قبل. اطلب رابطًا جديدًا بالبريد المسجّل.',
    chooseProfile: 'فتح هذا الملف', opening: 'جارٍ فتح نموذج التعديل…',
    sessionUnavailable: 'تعذر حفظ جلسة الدخول في هذا المتصفح. فعّل تخزين الجلسة ثم أعد طلب الرابط.',
    previewUnavailable: 'تسجيل الدخول بالبريد يعمل على الموقع المنشور فقط؛ لا تُرسل بيانات حقيقية من المعاينة المحلية.'
  },
  en: {
    skip: 'Skip to content', home: 'Home', apply: 'Artist application',
    eyebrow: 'Approved artist profile', title: 'Return to your artist profile',
    intro: 'Enter the email address on your approved application. We will email you a link to open the edit form.',
    emailLabel: 'Registered email address', requestButton: 'Email me a sign-in link',
    privacy: 'The link expires in 10 minutes and works once. Proposed changes stay unpublished until approved by the team.',
    profilesTitle: 'Choose the profile to update',
    profilesCopy: 'Select an artist card to open the proposal form.',
    backHome: 'Back to home',
    sentTitle: 'Next: open your email',
    sentInstructions: 'Open the email from Basamat Fann and select the sign-in link inside it. The edit form will open automatically.',
    sentNote: 'The email may be in your spam or junk folder. It is sent to the address registered to an approved artist profile, and the link expires in 10 minutes.',
    helpTitle: 'Did not receive the email?',
    sentCheck: 'Check your spam folder and make sure you entered your registered email address correctly.',
    tryAnother: 'Check your email and try again',
    sending: 'Sending your sign-in email…', genericSent: 'If this email matches an approved artist profile, a temporary link will arrive shortly. Check your inbox and spam folder.',
    unavailable: 'Sign-in could not be completed. Check your connection and request a new link.',
    notDeployed: 'Email sign-in has not been enabled yet. Contact the team for a private edit link.',
    checking: 'Opening the edit form…',
    invalidLink: 'This link is invalid, expired, or already used. Request a new link with your registered email.',
    chooseProfile: 'Open this profile', opening: 'Opening the edit form…',
    sessionUnavailable: 'This browser could not save the sign-in session. Enable session storage and request a new link.',
    previewUnavailable: 'Email sign-in is available on the published site only. Do not send real details from the local preview.'
  }
};

const sessionKey = 'basamat.artist-edit-session.v1';
const pendingChoiceKey = 'basamat.artist-access-choice.v1';
const form = document.querySelector('#login-form');
const emailInput = document.querySelector('#email');
const requestButton = document.querySelector('#request-button');
const accessIntro = document.querySelector('.access-intro');
const profilesPanel = document.querySelector('#profiles-panel');
const profilesList = document.querySelector('#profiles-list');
const statusLine = document.querySelector('#access-status');
const loading = document.querySelector('#access-loading');
const homeLink = document.querySelector('#access-home');
const sentPanel = document.querySelector('#sent-panel');
const sentTitle = document.querySelector('#sent-title');
const tryAnother = document.querySelector('#try-another-email');
let currentLanguage = 'ar';
let loginToken = '';
let artistSession = null;
let profileChoices = [];
let statusKey = '';
let busy = false;
let navigating = false;

function text(key) {
  return copy[currentLanguage][key] || copy.ar[key] || '';
}

function setStatus(key, error = false) {
  statusKey = key;
  statusLine.textContent = text(key);
  statusLine.classList.toggle('is-error', error);
}

function setBusy(value) {
  busy = value;
  loading.hidden = !value;
  homeLink.hidden = value || !sentPanel.hidden;
  form.setAttribute('aria-busy', String(value));
}

function setLanguage(language) {
  currentLanguage = language === 'en' ? 'en' : 'ar';
  document.documentElement.lang = currentLanguage;
  document.documentElement.dir = currentLanguage === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-copy]').forEach((element) => {
    const key = element.dataset.copy;
    if (copy[currentLanguage][key]) element.textContent = copy[currentLanguage][key];
  });
  document.querySelectorAll('[data-set-language]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.setLanguage === currentLanguage));
  });
  emailInput.placeholder = currentLanguage === 'ar' ? 'name@example.com' : 'name@example.com';
  try { localStorage.setItem('basamat-lang', currentLanguage); } catch { /* Language still applies to this view. */ }
  statusLine.textContent = text(statusKey);
  if (requestButton.disabled) requestButton.textContent = text('sending');
  renderProfiles();
}

function scriptUrl() {
  const endpoint = window.SHEETS_WEB_APP_URL;
  if (!endpoint) throw new Error('sign-in-preview-disabled');
  return new URL(endpoint);
}

function jsonpRequest(params, timeout = 15000) {
  const callbackName = `__basamatArtistLogin${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const endpoint = scriptUrl();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) endpoint.searchParams.set(key, String(value));
  });
  endpoint.searchParams.set('callback', callbackName);

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let timer = 0;
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      script.remove();
      delete window[callbackName];
    };
    window[callbackName] = (result) => {
      cleanup();
      resolve(result);
    };
    script.addEventListener('error', () => {
      cleanup();
      reject(new Error('sign-in-network-error'));
    });
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('sign-in-timeout'));
    }, timeout);
    script.referrerPolicy = 'no-referrer';
    script.src = endpoint.toString();
    document.head.append(script);
  });
}

async function requireLoginService() {
  const capabilities = await jsonpRequest({ action: 'capabilities' });
  if (capabilities?.ok !== true || Number(capabilities.artistLogin) !== 1
    || Number(capabilities.artistEditSessions) !== 1) {
    throw new Error('sign-in-not-deployed');
  }
  return capabilities;
}

async function postLoginRequest(payload) {
  await requireLoginService();
  const endpoint = scriptUrl().toString();
  const body = JSON.stringify(payload);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    let result = null;
    try { result = await response.json(); } catch { /* Apps Script redirects can hide the JSON response. */ }
    if (result?.ok === false && result.error === 'artist-login-email-unavailable') {
      throw new Error('sign-in-email-unavailable');
    }
    if (!response.ok && !result) throw new Error('sign-in-request-failed');
    return result;
  } catch (error) {
    if (error instanceof Error && error.message !== 'Failed to fetch' && !(error instanceof TypeError)) throw error;
    await fetch(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    return null;
  }
}

async function redeemLoginToken(token) {
  await requireLoginService();
  return jsonpRequest({ action: 'artist-login-redeem', token });
}

function savePendingChoice() {
  try {
    sessionStorage.setItem(pendingChoiceKey, JSON.stringify({
      token: artistSession,
      profiles: profileChoices,
      savedAt: Date.now()
    }));
  } catch {
    setStatus('sessionUnavailable', true);
  }
}

function renderProfiles() {
  if (!profilesList) return;
  profilesList.replaceChildren();
  if (!artistSession || !profileChoices.length) return;

  profileChoices.forEach((profile) => {
    const button = document.createElement('button');
    button.className = 'access-profile';
    button.type = 'button';
    const name = document.createElement('strong');
    const displayName = profile.displayName;
    const localizedName = displayName && typeof displayName === 'object'
      ? (displayName[currentLanguage] || displayName[currentLanguage === 'ar' ? 'en' : 'ar'] || '')
      : String(displayName || '');
    name.textContent = localizedName || (currentLanguage === 'ar' ? 'ملف الفنان' : 'Artist profile');
    const card = document.createElement('span');
    card.textContent = profile.cardNumber || profile.requestId;
    button.append(name, card);
    button.setAttribute('aria-label', `${text('chooseProfile')}: ${name.textContent}`);
    button.addEventListener('click', () => openEditor(profile));
    profilesList.append(button);
  });
}

function openEditor(profile) {
  if (!artistSession || !profile?.requestId) return;
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify({
      requestId: String(profile.requestId),
      token: artistSession
    }));
    sessionStorage.removeItem(pendingChoiceKey);
  } catch {
    form.hidden = false;
    accessIntro.hidden = false;
    setStatus('sessionUnavailable', true);
    return;
  }
  setStatus('opening');
  navigating = true;
  setBusy(true);
  location.href = '../apply/?artistEditSession=1';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  requestButton.disabled = true;
  requestButton.textContent = text('sending');
  setStatus('sending');
  setBusy(true);
  try {
    await postLoginRequest({ action: 'artist-login-request', email: emailInput.value.trim() });
    form.hidden = true;
    accessIntro.hidden = true;
    sentPanel.hidden = false;
    setStatus('');
    sentTitle.focus();
  } catch (error) {
    if (error?.message === 'sign-in-preview-disabled') setStatus('previewUnavailable', true);
    else if (error?.message === 'sign-in-not-deployed') setStatus('notDeployed', true);
    else setStatus('unavailable', true);
  } finally {
    requestButton.disabled = false;
    requestButton.textContent = text('requestButton');
    setBusy(false);
  }
});

tryAnother.addEventListener('click', () => {
  if (busy) return;
  sentPanel.hidden = true;
  form.hidden = false;
  accessIntro.hidden = false;
  homeLink.hidden = false;
  setStatus('');
  emailInput.focus();
});

async function finishLogin(token) {
  form.hidden = true;
  profilesPanel.hidden = true;
  accessIntro.hidden = true;
  setStatus('checking');
  setBusy(true);
  try {
    const result = await redeemLoginToken(token);
    if (result?.error === 'artist-login-unavailable') throw new Error('sign-in-network-error');
    if (!result?.ok || !/^[A-Fa-f0-9]{64}$/.test(String(result.sessionToken || ''))
      || !Array.isArray(result.profiles) || result.profiles.length === 0) {
      throw new Error('sign-in-link-invalid');
    }
    artistSession = result.sessionToken;
    profileChoices = result.profiles.filter((profile) => profile && profile.requestId);
    if (!profileChoices.length) throw new Error('sign-in-link-invalid');
    if (profileChoices.length === 1) {
      openEditor(profileChoices[0]);
      return;
    }
    savePendingChoice();
    profilesPanel.hidden = false;
    setStatus('');
    renderProfiles();
  } catch (error) {
    if (error?.message === 'sign-in-not-deployed') setStatus('notDeployed', true);
    else if (error?.message === 'sign-in-preview-disabled') setStatus('previewUnavailable', true);
    else if (error?.message === 'sign-in-network-error' || error?.message === 'sign-in-timeout') setStatus('unavailable', true);
    else setStatus('invalidLink', true);
    form.hidden = false;
    accessIntro.hidden = false;
  } finally {
    loginToken = '';
    // Leave the indicator visible while navigating to the editor.
    if (!navigating) setBusy(false);
  }
}

document.querySelectorAll('[data-set-language]').forEach((button) => {
  button.addEventListener('click', () => setLanguage(button.dataset.setLanguage));
});

try {
  const storedLanguage = localStorage.getItem('basamat-lang');
  if (storedLanguage === 'ar' || storedLanguage === 'en') currentLanguage = storedLanguage;
} catch { /* Arabic remains the default. */ }
setLanguage(currentLanguage);

try {
  const pending = JSON.parse(sessionStorage.getItem(pendingChoiceKey) || 'null');
  if (!location.hash && pending && Array.isArray(pending.profiles) && Number(pending.savedAt) > Date.now() - 55 * 60 * 1000) {
    artistSession = String(pending.token || '');
    profileChoices = pending.profiles;
    if (/^[A-Fa-f0-9]{64}$/.test(artistSession) && profileChoices.length) {
      form.hidden = true;
      accessIntro.hidden = true;
      if (profileChoices.length === 1) openEditor(profileChoices[0]);
      else { profilesPanel.hidden = false; renderProfiles(); }
    }
  } else {
    sessionStorage.removeItem(pendingChoiceKey);
  }
} catch { /* The sign-in page remains usable without storage. */ }

const fragment = new URLSearchParams(location.hash.replace(/^#/, '')).get('token') || '';
if (location.hash) {
  try { history.replaceState(history.state, '', `${location.pathname}${location.search}`); } catch { /* Best-effort token cleanup. */ }
}
if (fragment) {
  loginToken = fragment;
  if (/^[A-Fa-f0-9]{64}$/.test(loginToken)) {
    void finishLogin(loginToken);
  } else {
    setStatus('invalidLink', true);
  }
}
