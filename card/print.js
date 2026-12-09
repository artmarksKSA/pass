const byId = (id) => document.getElementById(id);
const errorPanel = byId('print-error');
const cardPair = byId('card-pair');
const printActions = byId('print-actions');

function showError(message) {
  errorPanel.hidden = false;
  cardPair.hidden = true;
  printActions.hidden = true;
  const paragraph = errorPanel.querySelector('p');
  if (paragraph && message) paragraph.textContent = message;
}

function qrTarget(artist) {
  const url = new URL('../verify/', import.meta.url);
  url.searchParams.set('id', artist.id);
  return url;
}

async function preparePrint() {
  const fontReady = document.fonts?.ready || Promise.resolve();
  const imageReady = [...document.querySelectorAll('.print-card img')].map((image) => {
    if (image.complete && image.naturalWidth > 0) return Promise.resolve();
    if (typeof image.decode === 'function') return image.decode().catch(() => undefined);
    return new Promise((resolve) => {
      image.addEventListener('load', resolve, { once: true });
      image.addEventListener('error', resolve, { once: true });
    });
  });
  await Promise.all([fontReady, ...imageReady]);
  window.print();
}

async function bootstrap() {
  try {
    const dataUrl = new URL('../data/public.json', import.meta.url);
    const response = await fetch(dataUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error('تعذر تحميل سجل الفنانين.');
    const data = await response.json();
    const requestedId = new URLSearchParams(location.search).get('id');
    const artist = (data.artists || []).find((item) => item.id === requestedId || item.slug === requestedId) || (!requestedId ? data.artists?.[0] : null);
    if (!artist) {
      showError('تحقق من رقم الجواز ثم أعد فتح معاينة البطاقة.');
      return;
    }

    const passport = artist.passport || {};
    const number = passport.number || artist.id;
    byId('card-number').textContent = number;
    byId('artist-name').textContent = artist.displayName;
    byId('member-year').textContent = String(passport.issuedAt || '2026').slice(0, 4);
    byId('card-sequence').textContent = `AM · ${String(number).slice(-5)}`;
    byId('print-artist-title').textContent = `بطاقة ${artist.displayName}`;
    document.title = `بطاقة ${artist.displayName} · معاينة CR80 — بصمات فن`;

    const target = qrTarget(artist);
    byId('back-url').textContent = `${target.host}${target.pathname}`;
    const qrMount = byId('print-qr');
    if (typeof window.qrcode !== 'function') throw new Error('تعذر تحميل مولّد رمز QR.');
    const qr = window.qrcode(0, 'M');
    qr.addData(target.href);
    qr.make();
    qrMount.innerHTML = qr.createSvgTag(5, 1);
    const svg = qrMount.querySelector('svg');
    if (svg) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', `رمز QR يفتح ملف ${artist.displayName}`);
      svg.setAttribute('focusable', 'false');
    }

    cardPair.hidden = false;
    printActions.hidden = false;
    byId('print-button').addEventListener('click', preparePrint);
  } catch (error) {
    console.error(error);
    showError(error instanceof Error ? error.message : 'حدث خطأ أثناء تجهيز البطاقة.');
  }
}

bootstrap();
