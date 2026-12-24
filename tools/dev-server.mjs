import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Busboy from 'busboy';
import { createMockStore } from './mock-store.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const maxFileSize = 5 * 1024 * 1024;
const maxFieldSize = 2 * 1024 * 1024;
const maxOptionalItemsPerType = 500;
const maxTotalUploadSize = 100 * 1024 * 1024;
const maxApplicationRequestSize = maxTotalUploadSize + maxFieldSize + 16 * 1024 * 1024;
const publicMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const mimeByExtension = new Map([
  ['.css', 'text/css; charset=utf-8'], ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'], ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'], ['.pdf', 'application/pdf'], ['.ico', 'image/x-icon']
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  response.end(body);
}

function securityHeaders(response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://script.google.com https://script.googleusercontent.com; style-src 'self'; img-src 'self' blob: data: https://drive.google.com; font-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; object-src 'none'; base-uri 'self'; form-action 'self'");
}

function safeText(value, label, maxLength, { required = true } = {}) {
  if (typeof value !== 'string') throw new HttpError(400, `تحقق من حقل ${label}.`);
  const result = value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
  if (required && !result) throw new HttpError(400, `حقل ${label} مطلوب.`);
  return result;
}

function safeYear(value, label) {
  const year = Number(value);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) throw new HttpError(400, `تحقق من ${label}.`);
  return String(year);
}

function safeCount(value, label) {
  const count = Number(value ?? 0);
  if (!Number.isSafeInteger(count) || count < 0 || count > 9999) throw new HttpError(400, `تحقق من ${label}.`);
  return count;
}

function cleanLocalizedText(value, label, maxLength) {
  if (typeof value !== 'string') throw new HttpError(400, `تحقق من حقل ${label}.`);
  return value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
}

function localizedText(value, label, maxLength, { required = true } = {}) {
  const result = { ar: '', en: '' };
  if (typeof value === 'string') {
    const text = value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, maxLength);
    result.ar = text;
    result.en = text;
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (value.ar != null) result.ar = cleanLocalizedText(value.ar, `${label} — العربية`, maxLength);
    if (value.en != null) result.en = cleanLocalizedText(value.en, `${label} — English`, maxLength);
  } else if (value != null) {
    throw new HttpError(400, `تحقق من حقل ${label}.`);
  }
  if (required && !result.ar && !result.en) throw new HttpError(400, `حقل ${label} مطلوب.`);
  return result;
}

function cleanFilename(value) {
  const name = String(value || 'ملف').replace(/\\/g, '/').split('/').pop().replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return name.slice(0, 120) || 'ملف';
}

function sniffMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return '';
}

function parseMultipart(request) {
  return new Promise((resolvePromise, rejectPromise) => {
    let parser;
    try {
      parser = Busboy({
        headers: request.headers,
        limits: { fileSize: maxFileSize, fields: 3, fieldSize: maxFieldSize }
      });
    } catch {
      rejectPromise(new HttpError(400, 'صيغة الطلب غير صالحة.'));
      return;
    }
    const fields = Object.create(null);
    const files = [];
    let parseError = null;
    let totalSize = 0;
    let requestSize = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      rejectPromise(error);
    };
    parser.on('field', (name, value, info) => {
      if (info.valueTruncated) parseError ||= new HttpError(413, 'بيانات الطلب أكبر من المسموح.');
      if (Object.hasOwn(fields, name)) parseError ||= new HttpError(400, 'تكرار حقل في الطلب.');
      fields[name] = value;
    });
    parser.on('file', (fieldName, stream, info) => {
      const chunks = [];
      let size = 0;
      stream.on('limit', () => { parseError ||= new HttpError(413, 'حجم الملف يتجاوز 5 MB.'); });
      stream.on('data', (chunk) => {
        size += chunk.length;
        totalSize += chunk.length;
        if (totalSize > maxTotalUploadSize) parseError ||= new HttpError(413, 'إجمالي حجم المرفقات يتجاوز 100 MB.');
        if (size <= maxFileSize && totalSize <= maxTotalUploadSize) chunks.push(chunk);
      });
      stream.on('error', () => { parseError ||= new HttpError(400, 'تعذرت قراءة أحد الملفات.'); });
      stream.on('end', () => {
        files.push({ fieldName, filename: info.filename, mimeType: info.mimeType, size, buffer: Buffer.concat(chunks) });
      });
    });
    parser.on('filesLimit', () => { parseError ||= new HttpError(413, 'عدد الملفات أكبر من المسموح.'); });
    parser.on('fieldsLimit', () => { parseError ||= new HttpError(413, 'عدد الحقول أكبر من المسموح.'); });
    parser.on('error', () => fail(new HttpError(400, 'تعذرت قراءة الطلب.')));
    request.on('data', (chunk) => {
      requestSize += chunk.length;
      if (requestSize > maxApplicationRequestSize) {
        parseError ||= new HttpError(413, 'حجم بيانات الطلب والمرفقات يتجاوز السعة التشغيلية.');
      }
    });
    parser.on('finish', () => {
      if (settled) return;
      settled = true;
      if (parseError) rejectPromise(parseError);
      else resolvePromise({ fields, files });
    });
    request.on('aborted', () => fail(new HttpError(400, 'أُغلق الاتصال قبل اكتمال رفع الملفات.')));
    request.pipe(parser);
  });
}

async function readJson(request, maxBytes = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, 'الطلب أكبر من المسموح.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'تعذر قراءة البيانات المرسلة.');
  }
}

const socialPlatforms = new Set(['instagram', 'x', 'facebook', 'linkedin', 'youtube', 'tiktok', 'behance', 'snapchat', 'website', 'store', 'whatsapp', 'email']);

function normalizePublicEmail(value) {
  const raw = safeText(value, 'البريد العام', 240, { required: false });
  if (!raw) return '';
  const email = raw.replace(/^mailto:/i, '').trim();
  if (email.length > 140 || !/^[a-z0-9][a-z0-9._%+-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)) {
    throw new HttpError(400, 'تحقق من البريد الإلكتروني العام.');
  }
  return `mailto:${email.toLowerCase()}`;
}

function normalizePublicWhatsapp(value) {
  const raw = safeText(value, 'رابط واتساب العام', 240, { required: false });
  if (!raw) return '';
  let url;
  try { url = new URL(raw); } catch { throw new HttpError(400, 'أدخل رابط واتساب بصيغة https://wa.me/ متبوعًا برقم الهاتف مع رمز الدولة.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'wa.me' || url.username || url.password
    || !/^\/\d{7,15}\/?$/.test(url.pathname) || url.search || url.hash) {
    throw new HttpError(400, 'أدخل رابط واتساب بصيغة https://wa.me/ متبوعًا برقم الهاتف مع رمز الدولة.');
  }
  return url.href;
}

function normalizeSocials(profileInput) {
  const list = Array.isArray(profileInput?.socials)
    ? profileInput.socials
    : (profileInput?.portfolioUrl ? [{ platform: 'website', url: profileInput.portfolioUrl }] : []);
  const socials = [];
  for (const item of list) {
    const platform = String(item?.platform || '').trim().toLowerCase();
    if (!item || !socialPlatforms.has(platform) || socials.some((entry) => entry.platform === platform)) continue;
    const url = platform === 'email' ? normalizePublicEmail(item.url)
      : platform === 'whatsapp' ? normalizePublicWhatsapp(item.url)
        : normalizeUrl(item.url);
    if (url) socials.push({ platform, url });
  }
  return socials;
}

function normalizeUrl(value) {
  if (!value) return '';
  const text = safeText(value, 'الرابط الفني', 240, { required: false });
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { throw new HttpError(400, 'أدخل رابطًا صحيحًا يبدأ بـ https://.'); }
  if (url.protocol !== 'https:') throw new HttpError(400, 'يجب أن يبدأ الرابط بـ https://.');
  return url.href;
}

function normalizeInterviewUrl(value, label = 'رابط المقابلة') {
  if (typeof value !== 'string' || value.trim().length > 2048) throw new HttpError(400, `تحقق من ${label}.`);
  const text = value.trim().replace(/[\u0000-\u001f\u007f]/g, '');
  let url;
  try { url = new URL(text); } catch { throw new HttpError(400, 'أدخل رابط مقابلة صحيحًا يبدأ بـ https://.'); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new HttpError(400, 'يجب أن يكون رابط المقابلة عامًا ويبدأ بـ https://.');
  }
  return url.href;
}

function normalizeReleaseUrl(value, label = 'رابط الإصدار') {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || value.trim().length > 2048) throw new HttpError(400, `تحقق من ${label}.`);
  const text = value.trim().replace(/[\u0000-\u001f\u007f]/g, '');
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { throw new HttpError(400, `أدخل ${label} صحيحًا يبدأ بـ https://.`); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new HttpError(400, `يجب أن يبدأ ${label} بـ https://.`);
  }
  return url.href;
}

function normalizeReleaseFields(item, index = 1) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new HttpError(400, `تحقق من بيانات الإصدار ${index}.`);
  return {
    type: localizedText(item.type, `نوع الإصدار ${index}`, 60),
    title: localizedText(item.title, `اسم الإصدار ${index}`, 120),
    description: localizedText(item.description, `وصف الإصدار ${index}`, 300),
    url: normalizeReleaseUrl(item.url, `رابط الإصدار ${index}`)
  };
}

function normalizeApplication(payload, uploadedFiles) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new HttpError(400, 'بيانات الطلب غير مكتملة.');
  const profileInput = payload.profile || {};
  const contactInput = payload.contact || {};
  if (!Array.isArray(payload.works) || payload.works.length < 1) throw new HttpError(400, 'أرفق عملًا واحدًا على الأقل.');
  if (!Array.isArray(payload.certificates)) throw new HttpError(400, 'بيانات الشهادات غير صالحة.');
  const interviewInputs = payload.interviews == null ? [] : payload.interviews;
  if (!Array.isArray(interviewInputs) || interviewInputs.length > maxOptionalItemsPerType) throw new HttpError(400, 'يمكن إرفاق 500 مقابلة كحد أقصى.');
  const releaseInputs = payload.releases == null ? [] : payload.releases;
  if (!Array.isArray(releaseInputs) || releaseInputs.length > maxOptionalItemsPerType) throw new HttpError(400, 'يمكن إضافة 500 إصدار كحد أقصى.');
  const fileByField = new Map();
  for (const item of uploadedFiles) {
    if (!item.fieldName || fileByField.has(item.fieldName)) throw new HttpError(400, 'اسم ملف مكرر في الطلب.');
    const mime = sniffMime(item.buffer);
    if (!publicMimeTypes.has(mime)) throw new HttpError(400, `صيغة الملف «${cleanFilename(item.filename)}» غير مدعومة.`);
    fileByField.set(item.fieldName, { ...item, mime });
  }
  const expectedFields = new Set();
  const takeFile = (fieldName, kind) => {
    const validFieldName = kind === 'profile' ? fieldName === 'profile-image' : /^(work|certificate)-\d+$/.test(fieldName || '');
    if (typeof fieldName !== 'string' || !validFieldName) throw new HttpError(400, 'مرجع ملف غير صالح.');
    if (expectedFields.has(fieldName)) throw new HttpError(400, 'لا يمكن استخدام الملف نفسه مرتين.');
    expectedFields.add(fieldName);
    const upload = fileByField.get(fieldName);
    if (!upload) throw new HttpError(400, kind === 'profile' ? 'تعذر قراءة صورة الفنان.' : 'اختر ملفًا لكل عمل أو شهادة أضفتها.');
    if (kind !== 'certificate' && !upload.mime.startsWith('image/')) {
      throw new HttpError(400, kind === 'work' ? 'يجب أن يكون ملف العمل صورة.' : 'يجب أن تكون صورة الفنان أو شعاره صورة.');
    }
    const id = randomUUID();
    return {
      id,
      name: cleanFilename(upload.filename),
      type: upload.mime,
      size: upload.size,
      url: `/api/admin/media/${id}`,
      buffer: upload.buffer
    };
  };
  const profileImageUpload = profileInput.imageField ? takeFile(profileInput.imageField, 'profile') : null;
  const profileImage = profileImageUpload
    ? { id: profileImageUpload.id, name: profileImageUpload.name, type: profileImageUpload.type, size: profileImageUpload.size, url: profileImageUpload.url }
    : null;
  const profile = {
    displayName: localizedText(profileInput.displayName, 'الاسم الفني', 90),
    city: localizedText(profileInput.city, 'المدينة', 70),
    specialty: localizedText(profileInput.specialty, 'التخصص', 100),
    bio: localizedText(profileInput.bio, 'النبذة', 900),
    exhibitionCount: safeCount(profileInput.exhibitionCount, 'عدد المعارض'),
    socials: normalizeSocials(profileInput),
    image: profileImage
  };
  const email = safeText(contactInput.email, 'البريد الإلكتروني', 140).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'أدخل بريدًا إلكترونيًا صحيحًا.');
  const phone = safeText(contactInput.phone, 'رقم الجوال', 30);
  if (!/^[+\d\s().-]{7,30}$/.test(phone)) throw new HttpError(400, 'أدخل رقم جوال صحيحًا.');
  const works = payload.works.map((item, index) => {
    if (!item || typeof item !== 'object') throw new HttpError(400, `تحقق من بيانات العمل ${index + 1}.`);
    const file = takeFile(item.fileField, 'work');
    return {
      id: randomUUID(),
      title: localizedText(item.title, `عنوان العمل ${index + 1}`, 100),
      year: safeYear(item.year, `سنة العمل ${index + 1}`),
      medium: localizedText(item.medium, `خامة العمل ${index + 1}`, 100),
      description: localizedText(item.description, `وصف العمل ${index + 1}`, 300, { required: false }),
      file: { id: file.id, name: file.name, type: file.type, size: file.size, url: file.url },
      public: false,
      _buffer: file.buffer
    };
  });
  const certificates = payload.certificates.map((item, index) => {
    if (!item || typeof item !== 'object') throw new HttpError(400, `تحقق من بيانات الشهادة ${index + 1}.`);
    const file = takeFile(item.fileField, 'certificate');
    return {
      id: randomUUID(),
      title: localizedText(item.title, `اسم الشهادة ${index + 1}`, 100),
      issuer: localizedText(item.issuer, `جهة إصدار الشهادة ${index + 1}`, 100),
      year: safeYear(item.year, `سنة الشهادة ${index + 1}`),
      file: { id: file.id, name: file.name, type: file.type, size: file.size, url: file.url },
      public: false,
      _buffer: file.buffer
    };
  });
  const interviews = interviewInputs.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new HttpError(400, `تحقق من بيانات المقابلة ${index + 1}.`);
    return {
      id: randomUUID(),
      title: localizedText(item.title, `عنوان المقابلة ${index + 1}`, 180),
      url: normalizeInterviewUrl(item.url, `رابط المقابلة ${index + 1}`),
      public: false
    };
  });
  const releases = releaseInputs.map((item, index) => ({ id: randomUUID(), ...normalizeReleaseFields(item, index + 1), public: false }));
  if (fileByField.size !== expectedFields.size) throw new HttpError(400, 'توجد ملفات غير مرتبطة بعنصر في الطلب.');
  return {
    profile,
    contact: { email, phone },
    works: works.map(({ _buffer, ...item }) => item),
    certificates: certificates.map(({ _buffer, ...item }) => item),
    interviews,
    releases,
    buffers: [
      ...[...works, ...certificates].map((item) => ({ id: item.file.id, buffer: item._buffer, type: item.file.type, name: item.file.name })),
      ...(profileImageUpload ? [{ id: profileImageUpload.id, buffer: profileImageUpload.buffer, type: profileImageUpload.type, name: profileImageUpload.name }] : [])
    ]
  };
}

function normalizeEditUpload(file, kind) {
  if (!file || typeof file !== 'object' || typeof file.base64 !== 'string') throw new HttpError(400, 'تعذر قراءة أحد ملفات التعديل.');
  const base64 = file.base64.replace(/^data:[^;]+;base64,/, '');
  if (!base64 || base64.length > 4 * Math.ceil(maxFileSize / 3) || base64.length % 4 !== 0
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new HttpError(400, 'حجم ملف التعديل أو ترميزه غير صالح.');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length || buffer.length > maxFileSize) throw new HttpError(413, 'حجم الملف يتجاوز 5 MB.');
  const mime = sniffMime(buffer);
  const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(mime);
  if (!mime || (kind === 'works' && !isImage)) throw new HttpError(400, 'صيغة ملف التعديل غير مدعومة.');
  const declared = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (declared && declared !== mime) throw new HttpError(400, 'امتداد الملف لا يطابق محتواه.');
  const id = randomUUID();
  const name = cleanFilename(file.name);
  return {
    record: { id, name, type: mime, size: buffer.length, url: `/api/admin/media/${encodeURIComponent(id)}` },
    stored: { id, name, type: mime, buffer }
  };
}

function sendFile(response, file, download = false) {
  const safeName = file.name.replace(/[\r\n"\\]/g, '_');
  response.writeHead(200, {
    'Content-Type': file.type,
    'Content-Length': file.buffer.length,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(file.buffer);
}

function serveStatic(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { ok: false, error: 'طريقة الطلب غير مدعومة.' });
  const routeAliases = new Set(['/admin', '/apply', '/profile']);
  if (routeAliases.has(pathname)) {
    response.writeHead(308, { Location: `${pathname}/`, 'Cache-Control': 'no-store' });
    response.end();
    return;
  }
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return json(response, 400, { ok: false, error: 'الرابط غير صالح.' }); }
  const relative = decoded.replace(/^\/+/, '') || 'index.html';
  if (relative.split('/').some((part) => part.startsWith('.') || ['data', 'tools', 'node_modules', 'var'].includes(part))) return json(response, 404, { ok: false, error: 'الصفحة غير موجودة.' });
  let target = resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${sep}`)) return json(response, 404, { ok: false, error: 'الصفحة غير موجودة.' });
  try {
    let info = statSync(target);
    if (info.isDirectory()) target = resolve(target, 'index.html');
    info = statSync(target);
    if (!info.isFile()) throw new Error('not a file');
    const contentType = mimeByExtension.get(extname(target).toLowerCase());
    if (!contentType) return json(response, 404, { ok: false, error: 'نوع الملف غير مسموح.' });
    response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': info.size, 'Cache-Control': 'no-store' });
    if (request.method === 'HEAD') response.end();
    else createReadStream(target).pipe(response);
  } catch {
    json(response, 404, { ok: false, error: 'الصفحة غير موجودة.' });
  }
}

export function createPortalServer({ store = createMockStore(), files = new Map() } = {}) {
  const server = createServer(async (request, response) => {
    securityHeaders(response);
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      if (request.method === 'GET' && pathname === '/api/admin/dashboard') {
        return json(response, 200, { ok: true, ...store.getDashboard() });
      }
      if (request.method === 'GET' && pathname === '/api/artist-editor') {
        const result = store.getArtistEditor(url.searchParams.get('requestId') || '', url.searchParams.get('token') || '');
        return json(response, result.ok ? 200 : 403, result);
      }
      if (request.method === 'GET' && pathname === '/api/artist-edit-status') {
        const result = store.getArtistEditStatus(
          url.searchParams.get('requestId') || '',
          url.searchParams.get('token') || '',
          url.searchParams.get('changeId') || ''
        );
        return json(response, result.ok ? 200 : 403, result);
      }
      if (request.method === 'GET' && pathname === '/api/application-drafts') {
        const params = {
          draftId: url.searchParams.get('draftId') || '',
          token: url.searchParams.get('token') || ''
        };
        const action = url.searchParams.get('action') || 'load';
        const result = action === 'status' ? store.getApplicationDraftStatus(params) : store.getApplicationDraft(params);
        return json(response, result.ok ? 200 : 403, result);
      }
      if (request.method === 'GET' && pathname === '/api/application-draft-files') {
        let indices;
        try { indices = JSON.parse(url.searchParams.get('indices') || '[]'); } catch { indices = null; }
        const result = store.getApplicationDraftFiles({
          draftId: url.searchParams.get('draftId') || '',
          token: url.searchParams.get('token') || '',
          kind: url.searchParams.get('kind') || '',
          indices
        });
        return json(response, result.ok ? 200 : 403, result);
      }
      if (request.method === 'GET' && pathname === '/api/public-profile') {
        const id = url.searchParams.get('id') || '';
        const artist = store.getPublicProfile(id);
        if (!artist) return json(response, 404, { ok: false, error: 'لا يوجد ملف عام بهذا الرقم، أو أن البطاقة موقوفة.' });
        return json(response, 200, { ok: true, artist });
      }
      if (request.method === 'GET' && pathname.startsWith('/api/admin/media/')) {
        const id = decodeURIComponent(pathname.slice('/api/admin/media/'.length));
        const file = files.get(id);
        if (!file) return json(response, 404, { ok: false, error: 'الملف غير موجود في معاينة الذاكرة.' });
        return sendFile(response, file);
      }
      if (request.method === 'GET' && pathname.startsWith('/api/public/media/')) {
        const id = decodeURIComponent(pathname.slice('/api/public/media/'.length));
        const file = files.get(id);
        if (!file || !store.isPublicFile(id)) return json(response, 404, { ok: false, error: 'الملف غير منشور.' });
        return sendFile(response, file);
      }
      if (request.method === 'POST' && pathname === '/api/applications') {
        const { fields, files: receivedFiles } = await parseMultipart(request);
        let payload;
        try { payload = JSON.parse(fields.payload || ''); } catch { throw new HttpError(400, 'تعذر قراءة بيانات الطلب.'); }
        const applicationData = normalizeApplication(payload, receivedFiles);
        const application = store.addApplication(applicationData);
        for (const file of applicationData.buffers) files.set(file.id, { ...file, buffer: file.buffer });
        return json(response, 201, { ok: true, applicationId: application.id });
      }
      if (request.method === 'POST' && pathname === '/api/application-drafts') {
        const body = await readJson(request, 32 * 1024 * 1024);
        let result;
        if (body.action === 'application-draft-start') result = store.startApplicationDraft(body);
        else if (body.action === 'application-draft-append') result = store.appendApplicationDraftFiles(body);
        else if (body.action === 'application-draft-complete') result = store.completeApplicationDraft(body);
        else if (body.action === 'application-draft-delete') result = store.deleteApplicationDraft(body);
        else throw new HttpError(400, 'إجراء المسودة غير معروف.');
        return json(response, result.ok ? 200 : 400, result);
      }
      if (request.method === 'POST' && pathname === '/api/admin/artist-edit-link') {
        const body = await readJson(request);
        const result = store.createArtistEditLink(String(body.requestId || ''));
        return json(response, result.ok ? 200 : 400, result);
      }
      if (request.method === 'POST' && pathname === '/api/artist-edits') {
        const body = await readJson(request, 32 * 1024 * 1024);
        let result;
        if (body.action === 'artist-edit-cancel') {
          result = store.cancelArtistEdit(body);
        } else if (body.action === 'artist-edit-start') {
          result = store.startArtistEdit(body);
        } else if (body.action === 'artist-edit-append') {
          const kind = String(body.kind || '');
          if (!['works', 'certificates', 'interviews', 'releases'].includes(kind) || !Array.isArray(body.items)) throw new HttpError(400, 'دفعة التعديل غير صالحة.');
          const storedFiles = [];
          const items = body.items.map((item) => {
            if (kind === 'interviews') return item;
            if (kind === 'releases') return { ...item, ...normalizeReleaseFields(item, Number(item?.index) + 1) };
            const fileKey = kind === 'works' ? 'image' : 'file';
            const uploaded = normalizeEditUpload(item[fileKey], kind);
            storedFiles.push(uploaded.stored);
            return { ...item, [fileKey]: uploaded.record };
          });
          result = store.appendArtistEditItems({ ...body, items });
          if (result.ok) storedFiles.forEach((file) => files.set(file.id, file));
        } else if (body.action === 'artist-edit-complete') {
          result = store.completeArtistEdit(body);
        } else {
          throw new HttpError(400, 'إجراء التعديل غير معروف.');
        }
        return json(response, result.ok ? 200 : 400, result);
      }
      const reviewMatch = pathname.match(/^\/api\/admin\/applications\/([^/]+)$/);
      if (request.method === 'PATCH' && reviewMatch) {
        const id = decodeURIComponent(reviewMatch[1]);
        const body = await readJson(request);
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'بيانات المراجعة غير صالحة.');
        const action = safeText(body.action, 'قرار المراجعة', 24);
        if (!['save_note', 'in_review', 'needs_info', 'rejected', 'approve', 'publish_interviews'].includes(action)) throw new HttpError(400, 'قرار المراجعة غير صالح.');
        const application = store.getApplication(id);
        if (!application) return json(response, 404, { ok: false, error: 'الطلب غير موجود.' });
        const publishWorkIds = Array.isArray(body.publishWorkIds) ? body.publishWorkIds : [];
        const publishCertificateIds = Array.isArray(body.publishCertificateIds) ? body.publishCertificateIds : [];
        const hasInterviewSelection = Object.prototype.hasOwnProperty.call(body, 'publishInterviewIds');
        const publishInterviewIds = hasInterviewSelection
          ? body.publishInterviewIds
          : action === 'approve' ? (application.interviews || []).map((interview) => interview.id) : [];
        if (!Array.isArray(publishInterviewIds) || publishInterviewIds.length > maxOptionalItemsPerType
          || new Set(publishInterviewIds).size !== publishInterviewIds.length) {
          throw new HttpError(400, 'قائمة المقابلات المراد نشرها غير صالحة.');
        }
        if (![...publishWorkIds, ...publishCertificateIds, ...publishInterviewIds].every((itemId) => typeof itemId === 'string')) throw new HttpError(400, 'قائمة العناصر المراد نشرها غير صالحة.');
        if (action === 'publish_interviews' && application.status !== 'approved') {
          throw new HttpError(409, 'لا يمكن تغيير نشر المقابلات قبل اعتماد البطاقة.');
        }
        if (['approve', 'publish_interviews'].includes(action)
          && publishInterviewIds.some((itemId) => !application.interviews?.some((interview) => interview.id === itemId))) {
          throw new HttpError(400, 'إحدى المقابلات المحددة لا تتبع هذا الطلب.');
        }
        const completionMessage = safeText(body.completionMessage || '', 'رسالة الاستكمال', 600, { required: false });
        if (action === 'needs_info' && !completionMessage) {
          throw new HttpError(400, 'اكتب للفنان ما يحتاج إلى استكماله قبل إرسال الطلب.');
        }
        let requestedCardNumber = '';
        if (action === 'approve') {
          if (!publishWorkIds.some((itemId) => application.works.some((work) => work.id === itemId))) throw new HttpError(400, 'اختر عملًا فنيًا واحدًا على الأقل لنشره في الملف.');
          if (publishWorkIds.some((itemId) => !application.works.some((work) => work.id === itemId))) throw new HttpError(400, 'أحد الأعمال المحددة لا يتبع هذا الطلب.');
          if (publishCertificateIds.some((itemId) => !application.certificates.some((certificate) => certificate.id === itemId))) throw new HttpError(400, 'إحدى الشهادات المحددة لا تتبع هذا الطلب.');
          requestedCardNumber = safeText(body.cardNumber || '', 'رقم البطاقة', 40, { required: false });
          const duplicateCard = requestedCardNumber && store.getDashboard().artists.some((artist) => artist.id !== application.artistId && artist.cardNumber.toLowerCase() === requestedCardNumber.toLowerCase());
          if (duplicateCard) throw new HttpError(409, 'رقم البطاقة مستخدم لفنان آخر.');
        }
        const result = store.reviewApplication(id, {
          action,
          reviewNote: safeText(body.reviewNote || '', 'الملاحظة', 600, { required: false }),
          completionMessage,
          cardNumber: requestedCardNumber,
          publishWorkIds,
          publishCertificateIds,
          publishInterviewIds
        });
        if (!result) return json(response, 404, { ok: false, error: 'الطلب غير موجود.' });
        return json(response, 200, { ok: true, ...result });
      }
      const editReviewMatch = pathname.match(/^\/api\/admin\/artist-edits\/([^/]+)$/);
      if (request.method === 'PATCH' && editReviewMatch) {
        const changeId = decodeURIComponent(editReviewMatch[1]);
        const body = await readJson(request);
        const publishInterviewIds = body.publishInterviewIds ?? [];
        if (!Array.isArray(publishInterviewIds) || publishInterviewIds.length > maxOptionalItemsPerType
          || !publishInterviewIds.every((id) => typeof id === 'string')) {
          throw new HttpError(400, 'قائمة المقابلات المراد نشرها غير صالحة.');
        }
        const result = store.reviewArtistEdit(changeId, {
          decision: String(body.decision || ''),
          note: safeText(body.note || '', 'ملاحظة التعديل', 600, { required: false }),
          publishInterviewIds
        });
        return json(response, result.ok ? 200 : 400, result);
      }
      const artistMatch = pathname.match(/^\/api\/admin\/artists\/([^/]+)$/);
      if (request.method === 'PATCH' && artistMatch) {
        const id = decodeURIComponent(artistMatch[1]);
        const body = await readJson(request);
        if (typeof body.active !== 'boolean') throw new HttpError(400, 'حالة البطاقة غير صالحة.');
        const artist = store.setArtistActive(id, body.active);
        if (!artist) return json(response, 404, { ok: false, error: 'ملف الفنان غير موجود.' });
        return json(response, 200, { ok: true, artist });
      }
      if (pathname.startsWith('/api/')) return json(response, 404, { ok: false, error: 'واجهة API غير موجودة.' });
      return serveStatic(request, response, pathname);
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : 'حدث خطأ داخلي في معاينة النظام.';
      if (status === 500) console.error(error);
      json(response, status, { ok: false, error: message });
    }
  });
  return { server, store, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  const host = '0.0.0.0';
  const { server } = createPortalServer();
  server.listen(port, host, () => {
    console.log(`Art Marks artist system (mock mode) ready on http://${host}:${port}`);
    console.log('No live Google Sheet is connected. Mock requests and uploads stay in memory and reset on restart.');
  });
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
  process.on('SIGINT', () => server.close(() => process.exit(0)));
}
