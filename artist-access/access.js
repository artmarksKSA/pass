const copy = {
  ar: {
    skip: 'تجاوز إلى المحتوى', home: 'الرئيسية', apply: 'تقديم الفنان',
    eyebrow: 'ملف فنان معتمد', title: 'العودة إلى ملفك الفني',
    intro: 'أدخل البريد الإلكتروني المسجّل في طلبك المعتمد. سنرسل رابط دخول مؤقتًا إلى هذا البريد، من دون الكشف عمّا إذا كان مسجلًا لدينا.',
    emailLabel: 'البريد الإلكتروني المسجّل', requestButton: 'إرسال رابط دخول مؤقت',
    privacy: 'الرابط صالح لمدة 10 دقائق، ويُستخدم مرة واحدة. لن تُنشر التعديلات إلا بعد موافقة الإدارة.',
    linkTitle: 'وصل رابط الدخول',
    linkCopy: 'اضغط للمتابعة والتحقق من الرابط. لن تُرسل بيانات الملف أو تغيّر قبل موافقتك.',
    continueButton: 'التحقق والمتابعة', profilesTitle: 'اختر الملف الذي تريد تحديثه',
    profilesCopy: 'اختر بطاقة الفنان لفتح نموذج الاقتراحات.',
    backHome: 'العودة إلى الرئيسية',
    sending: 'جارٍ إرسال الطلب…', genericSent: 'إذا كان البريد مرتبطًا بملف فنان معتمد، فسيصلك رابط مؤقت قريبًا. تحقق من صندوق الوارد والرسائل غير المرغوب فيها.',
    unavailable: 'تعذر الاتصال بخدمة الدخول الآن. تحقق من اتصالك ثم أعد المحاولة.',
    notDeployed: 'خدمة الدخول المؤقت غير مفعّلة بعد. تواصل مع الإدارة لطلب رابط تعديل خاص.',
    checking: 'جارٍ التحقق من الرابط…',
    invalidLink: 'هذا الرابط غير صالح أو انتهت صلاحيته أو استُخدم من قبل. اطلب رابطًا جديدًا بالبريد المسجّل.',
    chooseProfile: 'فتح هذا الملف', opening: 'جارٍ فتح نموذج التعديل…',
    sessionUnavailable: 'تعذر حفظ جلسة الدخول في هذا المتصفح. فعّل تخزين الجلسة ثم أعد طلب الرابط.',
    previewUnavailable: 'تسجيل الدخول بالبريد يعمل على الموقع المنشور فقط؛ لا تُرسل بيانات حقيقية من المعاينة المحلية.'
  },
  en: {
    skip: 'Skip to content', home: 'Home', apply: 'Artist application',
    eyebrow: 'Approved artist profile', title: 'Return to your artist profile',
    intro: 'Enter the email address on your approved application. We will send a temporary sign-in link if it matches, without revealing whether an address is registered.',
    emailLabel: 'Registered email address', requestButton: 'Email me a sign-in link',
    privacy: 'The link expires in 10 minutes and works once. Proposed changes stay unpublished until approved by the team.',
    linkTitle: 'Your sign-in link is ready',
    linkCopy: 'Continue to verify the link. No profile information will be sent or changed until you choose to proceed.',
    continueButton: 'Verify and continue', profilesTitle: 'Choose the profile to update',
    profilesCopy: 'Select an artist card to open the proposal form.',
    backHome: 'Back to home',
    sending: 'Sending your request…', genericSent: 'If this email matches an approved artist profile, a temporary link will arrive shortly. Check your inbox and spam folder.',
    unavailable: 'The sign-in service could not be reached. Check your connection and try again.',
    notDeployed: 'Email sign-in has not been enabled yet. Contact the team for a private edit link.',
    checking: 'Verifying the link…',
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
const linkPanel = document.querySelector('#link-panel');
const continueButton = document.querySelector('#continue-button');
const profilesPanel = document.querySelector('#profiles-panel');
const profilesList = document.querySelector('#profiles-list');
const statusLine = document.querySelector('#access-status');
let currentLanguage = 'ar';
let loginToken = '';
let artistSession = null;
let profileChoices = [];

function text(key) {
  return copy[currentLanguage][key] || copy.ar[key] || '';
}

function setStatus(key, error = false) {
  statusLine.textContent = text(key);
  statusLine.classList.toggle('is-error', error);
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
    setStatus('sessionUnavailable', true);
    return;
  }
  setStatus('opening');
  location.href = '../apply/?artistEditSession=1';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  requestButton.disabled = true;
  requestButton.textContent = text('sending');
  setStatus('sending');
  try {
    await postLoginRequest({ action: 'artist-login-request', email: emailInput.value.trim() });
    setStatus('genericSent');
  } catch (error) {
    if (error?.message === 'sign-in-preview-disabled') setStatus('previewUnavailable', true);
    else if (error?.message === 'sign-in-not-deployed') setStatus('notDeployed', true);
    else setStatus('unavailable', true);
  } finally {
    requestButton.disabled = false;
    requestButton.textContent = text('requestButton');
  }
});

continueButton.addEventListener('click', async () => {
  if (!loginToken) {
    setStatus('invalidLink', true);
    linkPanel.hidden = true;
    form.hidden = false;
    return;
  }
  continueButton.disabled = true;
  setStatus('checking');
  try {
    const result = await redeemLoginToken(loginToken);
    loginToken = '';
    if (!result?.ok || !/^[A-Fa-f0-9]{64}$/.test(String(result.sessionToken || ''))
      || !Array.isArray(result.profiles) || result.profiles.length === 0) {
      throw new Error('sign-in-link-invalid');
    }
    artistSession = result.sessionToken;
    profileChoices = result.profiles.filter((profile) => profile && profile.requestId);
    if (!profileChoices.length) throw new Error('sign-in-link-invalid');
    savePendingChoice();
    form.hidden = true;
    linkPanel.hidden = true;
    profilesPanel.hidden = false;
    setStatus('');
    renderProfiles();
  } catch (error) {
    if (error?.message === 'sign-in-not-deployed') setStatus('notDeployed', true);
    else if (error?.message === 'sign-in-preview-disabled') setStatus('previewUnavailable', true);
    else if (error?.message === 'sign-in-network-error' || error?.message === 'sign-in-timeout') setStatus('unavailable', true);
    else setStatus('invalidLink', true);
    linkPanel.hidden = true;
    form.hidden = false;
  } finally {
    continueButton.disabled = false;
  }
});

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
  if (pending && Array.isArray(pending.profiles) && Number(pending.savedAt) > Date.now() - 55 * 60 * 1000) {
    artistSession = String(pending.token || '');
    profileChoices = pending.profiles;
    if (/^[A-Fa-f0-9]{64}$/.test(artistSession) && profileChoices.length) {
      form.hidden = true;
      profilesPanel.hidden = false;
      renderProfiles();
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
    form.hidden = true;
    linkPanel.hidden = false;
  } else {
    setStatus('invalidLink', true);
  }
}
