/*
 * Mounts decorative barcode marks on any element carrying `data-barcode`.
 * Kept as an external module: the site's Content Security Policy only allows
 * scripts from `self`, so inline module blocks are refused.
 */
import { mountBarcode } from './barcode.js';

const HEIGHTS = { footer: 46, wide: 56 };

document.querySelectorAll('[data-barcode]').forEach((element) => {
  const variant = element.dataset.barcodeSize || 'footer';
  mountBarcode(element, element.dataset.barcode, { height: HEIGHTS[variant] || HEIGHTS.footer });
});
