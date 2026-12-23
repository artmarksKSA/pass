import { demoArtist } from '../demo-profile/data.js?v=20261209c';

const requestedUrl = new URL(window.location.href);
if (!requestedUrl.searchParams.has('id')) {
  requestedUrl.searchParams.set('id', demoArtist.id);
  try {
    window.history.replaceState(window.history.state, '', `${requestedUrl.pathname}${requestedUrl.search}${requestedUrl.hash}`);
  } catch {
    /* The sample still renders if the host disallows history updates. */
  }
}

/* Keep the local preview completely separate from the published artist registry. */
window.SHEETS_WEB_APP_URL = '';
window.SHEETS_TRANSLATION_URL = '';
const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const inputUrl = typeof input === 'string' || input instanceof URL ? input : input?.url;
  try {
    const url = new URL(inputUrl, window.location.href);
    if (url.pathname.endsWith('/api/public-profile') && url.searchParams.get('id') === demoArtist.id) {
      return new Response(JSON.stringify({ ok: true, artist: demoArtist }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    }
  } catch {
    /* Invalid requests keep their normal fetch behavior. */
  }
  return nativeFetch(input, init);
};

const noticeCopy = {
  ar: {
    previewLabel: 'معاينة محلية',
    demoTitle: 'بيانات تجريبية',
    demoDescription: 'هذا الملف محلي للمعاينة؛ الاسم والأعمال المعروضة افتراضية ولا تتصل بالسجل المنشور.'
  },
  en: {
    previewLabel: 'Local preview',
    demoTitle: 'Fictional sample',
    demoDescription: 'This is a local preview. The artist and portfolio items are fictional and are not connected to published records.'
  }
};

function updateNoticeLanguage() {
  const language = document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'ar';
  document.querySelector('.local-preview-note')?.setAttribute('aria-label', noticeCopy[language].previewLabel);
  document.querySelectorAll('[data-preview-copy]').forEach((node) => {
    const key = node.dataset.previewCopy;
    if (noticeCopy[language][key]) node.textContent = noticeCopy[language][key];
  });
}

document.querySelectorAll('[data-profile-lang]').forEach((button) => {
  button.addEventListener('click', () => window.requestAnimationFrame(updateNoticeLanguage));
});
updateNoticeLanguage();

const folderCounts = {
  works: demoArtist.works.length,
  certificates: demoArtist.certificates.length,
  interviews: demoArtist.interviews.length,
  releases: demoArtist.releases.length
};
const folderVisuals = {
  works: { category: 'WORKS', code: 'ARCHIVE 01', serial: 'AM-0001', imageUrl: new URL('../assets/preview/archive-works.jpg', import.meta.url).href },
  certificates: { category: 'CERTIFICATES', code: 'ARCHIVE 02', serial: 'AM-0002', imageUrl: new URL('../assets/preview/archive-certificates.jpg', import.meta.url).href },
  interviews: { category: 'MEDIA', labelAr: 'الحضور الإعلامي', labelEn: 'Media presence', code: 'ARCHIVE 03', serial: 'AM-0003', imageUrl: new URL('../assets/preview/archive-interviews.jpg', import.meta.url).href },
  releases: { category: 'RELEASES', code: 'ARCHIVE 04', serial: 'AM-0004', imageUrl: new URL('../assets/preview/archive-releases.jpg', import.meta.url).href }
};
const completedCountAnimations = new Set();
const runningCountAnimations = new Map();
let archiveEnhancementFrame = 0;

function formattedCount(value, language) {
  return new Intl.NumberFormat(language, { minimumIntegerDigits: 2, useGrouping: false }).format(value);
}

function decorateFolderButton(button) {
  const kind = button.dataset.profileTab;
  const visual = folderVisuals[kind];
  if (!visual || button.dataset.previewFolderDecorated === 'true') return;

  const image = document.createElement('img');
  image.className = 'local-folder-art';
  image.src = visual.imageUrl;
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.decoding = 'async';
  image.loading = 'lazy';
  button.prepend(image);

  const tint = document.createElement('span');
  tint.className = 'local-folder-tint';
  tint.setAttribute('aria-hidden', 'true');
  button.append(tint);

  const photoOverlay = document.createElement('span');
  photoOverlay.className = 'local-folder-photo-overlay';
  photoOverlay.setAttribute('aria-hidden', 'true');
  button.append(photoOverlay);

  const fiber = document.createElement('span');
  fiber.className = 'local-folder-fiber';
  fiber.setAttribute('aria-hidden', 'true');
  button.append(fiber);

  const code = document.createElement('span');
  code.className = 'local-folder-code';
  code.setAttribute('aria-hidden', 'true');
  code.setAttribute('translate', 'no');
  const reference = document.createElement('span');
  reference.textContent = visual.code;
  const classification = document.createElement('span');
  classification.className = 'local-folder-classification';
  classification.textContent = 'ART MARKS';
  code.append(reference, classification);
  button.append(code);

  const detail = document.createElement('span');
  detail.className = 'local-folder-detail';
  detail.setAttribute('aria-hidden', 'true');
  detail.setAttribute('translate', 'no');
  detail.textContent = `FILE . ${visual.code.slice(-2)}`;
  button.append(detail);

  const specification = document.createElement('span');
  specification.className = 'local-folder-specification';
  specification.setAttribute('aria-hidden', 'true');
  specification.setAttribute('translate', 'no');
  specification.textContent = `COLLECTION . ${visual.category}`;
  button.append(specification);

  const technical = document.createElement('span');
  technical.className = 'local-folder-technical';
  technical.setAttribute('aria-hidden', 'true');
  technical.setAttribute('translate', 'no');
  const type = document.createElement('span');
  type.textContent = `SET . ${visual.category}`;
  const registry = document.createElement('span');
  registry.textContent = `AM . ${visual.code.slice(-2)}`;
  const collectionMark = document.createElement('span');
  collectionMark.className = 'local-folder-series';
  collectionMark.textContent = 'SERIES . ARTS';
  technical.append(type, registry, collectionMark);
  button.append(technical);

  // Decorative type along the photo boundary, not artist record data.
  const boundaryType = document.createElement('span');
  boundaryType.className = 'local-folder-boundary-type';
  boundaryType.setAttribute('aria-hidden', 'true');
  boundaryType.setAttribute('translate', 'no');
  const boundaryTitle = document.createElement('span');
  boundaryTitle.className = 'local-folder-boundary-title';
  boundaryTitle.textContent = 'ART . ARCHIVE';
  boundaryType.append(boundaryTitle);
  const cornerCopy = document.createElement('span');
  cornerCopy.className = 'local-folder-photo-copy';
  cornerCopy.setAttribute('aria-hidden', 'true');
  cornerCopy.setAttribute('translate', 'no');
  for (const text of ['ART MARKS . COLLECTION', `SERIES . ${visual.category}`, 'CREATIVE . INDEX']) {
    const line = document.createElement('span');
    line.className = 'local-folder-boundary-note';
    line.textContent = text;
    cornerCopy.append(line);
  }
  button.append(boundaryType, cornerCopy);

  if (kind === 'interviews') {
    const language = document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'ar';
    const primaryTitle = button.querySelector('.profile-tab-label');
    const primaryText = language === 'ar' ? visual.labelAr : visual.labelEn;
    if (primaryTitle) primaryTitle.textContent = primaryText;
  }

  const title = button.querySelector('.profile-tab-label')?.textContent;
  if (title) button.setAttribute('aria-label', title);

  const bottomMark = document.createElement('span');
  bottomMark.className = 'local-folder-bottom-mark';
  bottomMark.setAttribute('aria-hidden', 'true');
  bottomMark.setAttribute('translate', 'no');
  const barcode = document.createElement('span');
  barcode.className = 'local-folder-barcode';
  const serial = document.createElement('span');
  serial.className = 'local-folder-serial';
  serial.textContent = visual.serial;
  bottomMark.append(barcode, serial);
  button.append(bottomMark);

  const edge = document.createElement('span');
  edge.className = 'local-folder-edge';
  edge.setAttribute('aria-hidden', 'true');
  button.append(edge);
  // Clip the cover inside the button so its outer shadow follows the tab contour.
  const surface = document.createElement('span');
  surface.className = 'local-folder-surface';
  surface.append(...button.childNodes);
  button.replaceChildren(surface);
  button.dataset.previewFolderDecorated = 'true';
}

function arrangeHorizontalArchive(tabs) {
  const folderNodes = [...tabs.children].filter((node) => node.classList.contains('profile-folder'));
  if (!folderNodes.length) return;

  const layout = tabs.closest('.profile-archive-layout');
  if (!layout) return;
  let panelDock = layout.querySelector(':scope > .local-archive-panels');
  if (!panelDock) {
    panelDock = document.createElement('div');
    panelDock.className = 'local-archive-panels';
    tabs.after(panelDock);
  }

  const buttons = [];
  const panels = [];
  folderNodes.forEach((folder) => {
    const button = folder.querySelector(':scope > .profile-tab');
    const panel = folder.querySelector(':scope > .profile-tab-panel');
    if (button) {
      decorateFolderButton(button);
      buttons.push(button);
    }
    if (panel) panels.push(panel);
  });
  if (!buttons.length) return;

  tabs.replaceChildren(...buttons);
  panelDock.replaceChildren(...panels);
  panelDock.hidden = !panels.some((panel) => !panel.hidden);
  tabs.dataset.previewLayout = 'horizontal';
}

function animateFolderCount(element, kind, target, language) {
  const animationKey = `${kind}:${language}`;
  if (element.dataset.previewCountAnimated === 'true') return;
  element.dataset.previewCountAnimated = 'true';
  runningCountAnimations.get(animationKey)?.();

  if (completedCountAnimations.has(animationKey) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    || !('requestAnimationFrame' in window)) {
    element.textContent = formattedCount(target, language);
    completedCountAnimations.add(animationKey);
    return;
  }

  const duration = 1600;
  let observer = null;
  let frame = 0;
  let startTime = null;
  let started = false;
  let cancelled = false;

  const cleanup = () => {
    if (frame) window.cancelAnimationFrame(frame);
    observer?.disconnect();
    if (runningCountAnimations.get(animationKey) === cancel) runningCountAnimations.delete(animationKey);
  };
  const cancel = () => {
    cancelled = true;
    cleanup();
  };
  const finish = () => {
    element.textContent = formattedCount(target, language);
    completedCountAnimations.add(animationKey);
    cleanup();
  };
  const step = (now) => {
    if (cancelled || !element.isConnected) {
      cancel();
      return;
    }
    if (startTime === null) startTime = now;
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = formattedCount(Math.floor(eased * target), language);
    if (progress < 1) frame = window.requestAnimationFrame(step);
    else finish();
  };
  const start = () => {
    if (started || cancelled) return;
    started = true;
    observer?.disconnect();
    frame = window.requestAnimationFrame(step);
  };

  element.textContent = formattedCount(0, language);
  runningCountAnimations.set(animationKey, cancel);
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) start();
    }, { threshold: 0.2 });
    observer.observe(element.closest('.profile-tabs') || element);
  } else {
    start();
  }
}

function enhanceProfileArchive() {
  archiveEnhancementFrame = 0;
  const tabs = document.querySelector('#profile-content .profile-tabs');
  if (!tabs) return;
  arrangeHorizontalArchive(tabs);
  const buttons = [...tabs.querySelectorAll('[data-profile-tab]')];
  if (!buttons.length) return;

  const language = document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'ar';
  buttons.forEach((button) => {
    const kind = button.dataset.profileTab;
    const count = button.querySelector('.profile-tab-count');
    if (count && Number.isFinite(folderCounts[kind])) animateFolderCount(count, kind, folderCounts[kind], language);
  });
}

function scheduleArchiveEnhancement() {
  if (archiveEnhancementFrame) return;
  archiveEnhancementFrame = window.requestAnimationFrame(enhanceProfileArchive);
}

const profileMount = document.querySelector('#profile-content');
if (profileMount) {
  profileMount.addEventListener('keydown', (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const currentTab = target?.closest('.profile-tabs [data-profile-tab]');
    if (!currentTab) return;

    const language = document.documentElement.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
    const forwardKey = language === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = language === 'ar' ? 'ArrowRight' : 'ArrowLeft';
    let nextIndex = null;
    const buttons = [...profileMount.querySelectorAll('.profile-tabs [data-profile-tab]')];
    const currentIndex = buttons.indexOf(currentTab);
    if (event.key === forwardKey) nextIndex = (currentIndex + 1) % buttons.length;
    else if (event.key === backwardKey) nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    if (nextIndex === null || currentIndex < 0) return;
    event.preventDefault();
    buttons[nextIndex].click();
  });

  const archiveObserver = new MutationObserver((mutations) => {
    const archiveStructureChanged = mutations.some((mutation) => {
      const target = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
      return !target?.closest('.profile-tab-count, .profile-stat-count');
    });
    if (archiveStructureChanged) scheduleArchiveEnhancement();
  });
  archiveObserver.observe(profileMount, { childList: true, subtree: true });
}

await import('../profile/profile.js?v=20261209bs');
