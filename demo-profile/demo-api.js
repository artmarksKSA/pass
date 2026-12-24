import { demoArtist } from './data.js?v=20261209c';

const profileUrl = new URL(window.location.href);
if (!profileUrl.searchParams.has('id')) {
  profileUrl.searchParams.set('id', demoArtist.id);
  try {
    window.history.replaceState(window.history.state, '', `${profileUrl.pathname}${profileUrl.search}${profileUrl.hash}`);
  } catch {
    /* The demo still renders if the host disallows history updates. */
  }
}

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

const archiveFolderVisuals = {
  works: { imageIndex: 0, code: 'ARCH-01 //' },
  certificates: { imageIndex: 3, code: 'ARCH-02 //' },
  interviews: { imageIndex: 6, code: 'ARCH-03 //' },
  releases: { imageIndex: 9, code: 'ARCH-04 //' }
};
const archiveFolderCounts = {
  works: demoArtist.works.length,
  certificates: demoArtist.certificates.length,
  interviews: demoArtist.interviews.length,
  releases: demoArtist.releases.length
};
const completedFolderCounts = new Set();
const runningFolderCountAnimations = new Map();
const profileMount = document.querySelector('#profile-content');
let archiveMutationObserver = null;
let archivePanelResizeObserver = null;
let observedArchivePanel = null;
let archiveEnhancementFrame = 0;
let initialArchiveSelectionMade = false;

function formatArchiveCount(value) {
  const locale = document.documentElement.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  return new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false }).format(value);
}

function animateArchiveCount(element, kind, value) {
  runningFolderCountAnimations.get(kind)?.();
  if (completedFolderCounts.has(kind) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    element.textContent = formatArchiveCount(value);
    completedFolderCounts.add(kind);
    return;
  }

  const formatterLocale = document.documentElement.lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  const formatter = new Intl.NumberFormat(formatterLocale, { minimumIntegerDigits: 2, useGrouping: false });
  const duration = 1600;
  let animationFrame = 0;
  let fallbackTimer = 0;
  let startTime = null;
  let started = false;
  let cancelled = false;
  let observer = null;

  const clearAnimation = () => {
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    observer?.disconnect();
    if (runningFolderCountAnimations.get(kind) === cancelAnimation) {
      runningFolderCountAnimations.delete(kind);
    }
  };
  const cancelAnimation = () => {
    cancelled = true;
    clearAnimation();
  };
  const finishAnimation = () => {
    element.textContent = formatter.format(value);
    completedFolderCounts.add(kind);
    clearAnimation();
  };
  const step = (now) => {
    if (cancelled || !element.isConnected) {
      cancelAnimation();
      return;
    }
    if (startTime === null) startTime = now;
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = formatter.format(Math.floor(eased * value));
    if (progress < 1) animationFrame = window.requestAnimationFrame(step);
    else finishAnimation();
  };
  const startAnimation = () => {
    if (cancelled || started) return;
    started = true;
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    observer?.disconnect();
    animationFrame = window.requestAnimationFrame(step);
  };

  element.textContent = formatter.format(0);
  runningFolderCountAnimations.set(kind, cancelAnimation);
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) startAnimation();
    }, { threshold: 0.2 });
    observer.observe(element);
    fallbackTimer = window.setTimeout(startAnimation, 800);
  } else {
    startAnimation();
  }
}

function decorateArchiveButton(button) {
  const kind = button.dataset.profileTab;
  const visual = archiveFolderVisuals[kind];
  if (!visual) return;

  if (button.dataset.demoArchiveDecorated !== 'true') {
    const imageUrl = demoArtist.works[visual.imageIndex]?.imageUrl;
    if (imageUrl) {
      const image = document.createElement('img');
      image.className = 'demo-folder-art';
      image.dataset.archiveFolder = kind;
      image.src = imageUrl;
      image.alt = '';
      image.setAttribute('aria-hidden', 'true');
      image.decoding = 'async';
      image.loading = 'lazy';
      button.prepend(image);
    }

    const code = document.createElement('span');
    code.className = 'demo-folder-code';
    code.textContent = `${visual.code} ARCHIVE LOG`;
    code.setAttribute('aria-hidden', 'true');
    button.append(code);
    button.dataset.demoArchiveDecorated = 'true';
  }

  const count = button.querySelector('.profile-tab-count');
  if (count && count.dataset.demoCountDecorated !== 'true') {
    count.dataset.demoCountDecorated = 'true';
    animateArchiveCount(count, kind, archiveFolderCounts[kind]);
  }
}

function syncArchivePanelSpace(tabs) {
  const activePanel = tabs.querySelector('.profile-tab-panel:not([hidden])');
  if (!activePanel) {
    tabs.style.setProperty('--demo-panel-space', '0px');
    archivePanelResizeObserver?.disconnect();
    observedArchivePanel = null;
    return;
  }

  const measurePanel = () => {
    if (!activePanel.isConnected) return;
    const panelHeight = activePanel.getBoundingClientRect().height;
    const panelGap = Number.parseFloat(getComputedStyle(tabs).getPropertyValue('--demo-panel-gap')) || 24;
    tabs.style.setProperty('--demo-panel-space', `${Math.ceil(panelHeight + panelGap)}px`);
  };
  measurePanel();
  window.requestAnimationFrame(measurePanel);

  if ('ResizeObserver' in window && activePanel !== observedArchivePanel) {
    archivePanelResizeObserver?.disconnect();
    archivePanelResizeObserver = new ResizeObserver(measurePanel);
    archivePanelResizeObserver.observe(activePanel);
    observedArchivePanel = activePanel;
  }
}

function enhanceDemoArchive() {
  archiveEnhancementFrame = 0;
  if (!profileMount) return;
  const tabs = profileMount.querySelector('.profile-tabs');
  if (!tabs) return;
  const buttons = [...tabs.querySelectorAll('[data-profile-tab]')];
  if (!buttons.length) return;

  if (!initialArchiveSelectionMade) {
    initialArchiveSelectionMade = true;
    const defaultTab = buttons.find((button) => button.dataset.profileTab === 'works') || buttons[0];
    if (defaultTab.getAttribute('aria-expanded') !== 'true') {
      defaultTab.click();
      return;
    }
  }

  buttons.forEach(decorateArchiveButton);
  syncArchivePanelSpace(tabs);
}

function scheduleDemoArchiveEnhancement() {
  if (archiveEnhancementFrame) return;
  archiveEnhancementFrame = window.requestAnimationFrame(enhanceDemoArchive);
}

if (profileMount) {
  archiveMutationObserver = new MutationObserver(scheduleDemoArchiveEnhancement);
  archiveMutationObserver.observe(profileMount, { childList: true, subtree: true });
  window.addEventListener('resize', scheduleDemoArchiveEnhancement, { passive: true });
}

await import('../profile/profile.js?v=20261209bw');
