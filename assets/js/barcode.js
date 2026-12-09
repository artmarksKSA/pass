/*
 * A decorative barcode mark.
 *
 * The bars are derived from the characters of the value, so the same card number
 * always draws the same mark. It is a visual element, not a scannable symbol:
 * the QR code stays the machine-readable link on the card.
 */
const narrow = 1;
const wide = 3;

function barWidths(value) {
  const widths = [];
  const text = String(value || '');
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    widths.push(narrow, ((code % 3) + 1) * narrow, wide, ((code % 5) + 1) * narrow, narrow, ((code % 7) + 1) * narrow, wide, narrow, ((code % 2) + 1) * narrow);
  }
  return widths;
}

export function barcodeMarkup(value, { height = 64, color = 'currentColor' } = {}) {
  const widths = barWidths(value);
  const unit = 2;
  const quiet = 10 * unit;
  const total = widths.reduce((sum, width) => sum + width * unit, 0) + quiet * 2;
  let offset = quiet;
  const bars = widths.map((width, index) => {
    const x = offset;
    offset += width * unit;
    return index % 2 === 0 ? `<rect x="${x}" y="0" width="${width * unit}" height="${height}" />` : '';
  }).join('');
  return `<svg class="barcode-svg" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" role="img" aria-label="خطوط باركود">${bars}</svg>`;
}

export function mountBarcode(element, value, options) {
  if (!element) return;
  element.innerHTML = barcodeMarkup(value, options);
}
