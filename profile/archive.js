/* Presentation only: the existing profile renderer remains the data source. */
const folderVisuals = {
  works: { category: 'WORKS', code: 'ARCHIVE 01', serial: 'ARCHIVE-01', imageUrl: new URL('../assets/preview/archive-works.jpg', import.meta.url).href },
  certificates: { category: 'CERTIFICATES', code: 'ARCHIVE 02', serial: 'ARCHIVE-02', imageUrl: new URL('../assets/preview/archive-certificates.jpg', import.meta.url).href },
  interviews: { category: 'MEDIA', labelAr: 'الحضور الإعلامي', labelEn: 'Media presence', code: 'ARCHIVE 03', serial: 'ARCHIVE-03', imageUrl: new URL('../assets/preview/archive-interviews.jpg', import.meta.url).href },
  releases: { category: 'RELEASES', code: 'ARCHIVE 04', serial: 'ARCHIVE-04', imageUrl: new URL('../assets/preview/archive-releases.jpg', import.meta.url).href }
};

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


let archiveEnhancementFrame = 0;
function scheduleArchiveEnhancement() {
  if (archiveEnhancementFrame) return;
  archiveEnhancementFrame = window.requestAnimationFrame(() => {
    archiveEnhancementFrame = 0;
    const tabs = document.querySelector('#profile-content .profile-tabs');
    if (tabs) arrangeHorizontalArchive(tabs);
  });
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
    const buttons = [...profileMount.querySelectorAll('.profile-tabs [data-profile-tab]')];
    const index = buttons.indexOf(currentTab);
    if (index < 0 || (event.key !== forwardKey && event.key !== backwardKey)) return;
    event.preventDefault();
    const step = event.key === forwardKey ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length].click();
  });
  const observer = new MutationObserver((mutations) => {
    if (mutations.some((mutation) => {
      const target = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
      return !target?.closest('.profile-tab-count, .profile-stat-count');
    })) scheduleArchiveEnhancement();
  });
  observer.observe(profileMount, { childList: true, subtree: true });
  scheduleArchiveEnhancement();
}
