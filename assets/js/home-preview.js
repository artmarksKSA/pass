const mount = document.querySelector('[data-preview-qr]');

if (mount && typeof window.qrcode === 'function') {
  try {
    const url = new URL(`${window.__SITE_BASE__}profile/?id=AM-ARTIST-2026-0001`, location.origin).href;
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    mount.innerHTML = qr.createSvgTag(4, 0);
    const svg = mount.querySelector('svg');
    if (svg) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'رمز QR لملف الفنان التجريبي');
      svg.setAttribute('focusable', 'false');
    }
  } catch {
    mount.textContent = 'QR';
  }
}
