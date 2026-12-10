/* Keeps the colophon year current on pages without their own controller. */
document.querySelectorAll('[data-footer-year]').forEach((node) => {
  node.textContent = String(new Date().getFullYear());
});
