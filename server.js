'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const DATABASE_URL = process.env.DATABASE_URL || '';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.local.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 12 * 1024 * 1024;
const STATUSES = ['new', 'confirmed', 'making', 'delivered', 'cancelled'];

const DEFAULT_SETTINGS = {
  deliveryCharge: 80,
  freeDeliveryMin: 0,
  phone: '01796114166',
  whatsapp: '01796114166',
  announcement: 'সাভারে হোম ডেলিভারি — কাস্টম কেকের অর্ডার অন্তত ১ দিন আগে দিন',
  shopOpen: true,
  deliveryAreas: 'সাভার ও আশেপাশের এলাকা'
};

function seedProducts() {
  const now = new Date().toISOString();
  const base = { available: true, featured: false, flavours: [], media: [], createdAt: now, updatedAt: now };
  return [
    { ...base, id: 'vanilla-cake', name: 'ভ্যানিলা কেক', category: 'ভ্যানিলা', featured: true,
      description: 'নরম স্পঞ্জ আর হালকা হুইপড ক্রিমের ক্লাসিক ভ্যানিলা কেক। জন্মদিন বা যেকোনো আয়োজনের জন্য।',
      flavours: ['ভ্যানিলা'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 300, regularPrice: null }, { label: '১ পাউন্ড', price: 500, regularPrice: null }, { label: '২ পাউন্ড', price: 950, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/vanilla.svg' }] },
    { ...base, id: 'chocolate-cake', name: 'চকলেট কেক', category: 'চকলেট', featured: true,
      description: 'রিচ চকলেট স্পঞ্জ, চকলেট ক্রিম আর গানাশ — চকলেট প্রেমীদের জন্য সেরা পছন্দ।',
      flavours: ['চকলেট'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 450, regularPrice: null }, { label: '১ পাউন্ড', price: 800, regularPrice: null }, { label: '২ পাউন্ড', price: 1500, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/chocolate.svg' }] },
    { ...base, id: 'birthday-custom-cake', name: 'জন্মদিনের কাস্টম কেক', category: 'জন্মদিনের কেক', featured: true,
      description: 'আপনার পছন্দের ডিজাইন, রং আর ফ্লেভারে বানানো জন্মদিনের কেক। কেকের উপর নাম/শুভেচ্ছা লিখে দেওয়া হবে। অর্ডার অন্তত ১ দিন আগে দিন।',
      flavours: ['ভ্যানিলা', 'চকলেট', 'স্ট্রবেরি'],
      sizes: [{ label: '১ পাউন্ড', price: 700, regularPrice: null }, { label: '২ পাউন্ড', price: 1300, regularPrice: null }, { label: '৩ পাউন্ড', price: 1900, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/birthday.svg' }] },
    { ...base, id: 'cake-slice', name: 'কেক স্লাইস', category: 'স্লাইস কেক',
      description: 'একজনের জন্য মজার কেকের স্লাইস — দোকানে বসে খান বা বাসায় নিয়ে যান।',
      flavours: ['ভ্যানিলা', 'চকলেট'],
      sizes: [{ label: '১ স্লাইস', price: 80, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/slice.svg' }] },
    { ...base, id: 'cake-course', name: 'কেক বানানোর কোর্স', category: 'কেক কোর্স',
      description: 'সরাসরি হাতে-কলমে কেক বানানো শিখুন — স্পঞ্জ, ক্রিম, ডেকোরেশন সবকিছু। বিস্তারিত জানতে কল বা WhatsApp করুন।',
      flavours: [],
      sizes: [{ label: 'কোর্স', price: 0, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/course.svg' }] }
  ];
}

// ---------- store ----------
let state = { products: [], orders: [], settings: { ...DEFAULT_SETTINGS } };
let pool = null;

async function initStore() {
  if (DATABASE_URL) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_products (id text PRIMARY KEY, data jsonb NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_orders (id text PRIMARY KEY, data jsonb NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_settings (id int PRIMARY KEY, data jsonb NOT NULL)`);
    const p = await pool.query('SELECT data FROM unique_ghoor_products');
    const o = await pool.query('SELECT data FROM unique_ghoor_orders');
    const s = await pool.query('SELECT data FROM unique_ghoor_settings WHERE id=1');
    state.products = p.rows.map(r => r.data);
    state.orders = o.rows.map(r => r.data);
    if (s.rows.length) state.settings = { ...DEFAULT_SETTINGS, ...s.rows[0].data };
    if (!state.products.length) {
      state.products = seedProducts();
      for (const prod of state.products) await persistProduct(prod);
    }
    if (!s.rows.length) await persistSettings();
  } else {
    if (fs.existsSync(DATA_FILE)) {
      try {
        const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        state.products = raw.products || [];
        state.orders = raw.orders || [];
        state.settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
      } catch (e) { console.error('data file read failed, starting fresh', e.message); }
    }
    if (!state.products.length) state.products = seedProducts();
    persistLocal();
  }
  state.orders.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
function persistLocal() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
async function persistProduct(prod) {
  if (pool) await pool.query('INSERT INTO unique_ghoor_products(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=$2', [prod.id, JSON.stringify(prod)]);
  else persistLocal();
}
async function removeProduct(id) {
  if (pool) await pool.query('DELETE FROM unique_ghoor_products WHERE id=$1', [id]);
  else persistLocal();
}
async function persistOrder(order) {
  if (pool) await pool.query('INSERT INTO unique_ghoor_orders(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=$2', [order.id, JSON.stringify(order)]);
  else persistLocal();
}
async function persistSettings() {
  if (pool) await pool.query('INSERT INTO unique_ghoor_settings(id,data) VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET data=$1', [JSON.stringify(state.settings)]);
  else persistLocal();
}

// ---------- helpers ----------
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('ফাইল অনেক বড়। ছোট ছবি দিন, বড় ভিডিওর জন্য ভিডিও লিংক ব্যবহার করুন।'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('ভুল তথ্য পাঠানো হয়েছে'), { code: 400 })); }
    });
    req.on('error', reject);
  });
}
const clean = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };

const rateMap = new Map();
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const arr = (rateMap.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); rateMap.set(key, arr);
  return arr.length > limit;
}

// ---------- auth ----------
function sessionToken() {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const key = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  const sig = crypto.createHmac('sha256', key).update(String(exp)).digest('hex');
  return exp + '.' + sig;
}
function isAdmin(req) {
  if (!ADMIN_PASSWORD) return false;
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)ug_admin=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const key = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  const expect = crypto.createHmac('sha256', key).update(String(exp)).digest('hex');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function passwordOk(given) {
  if (!ADMIN_PASSWORD || !given) return false;
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---------- validation ----------
function validateProduct(input, existing) {
  const name = clean(input.name, 120);
  if (!name) throw Object.assign(new Error('প্রোডাক্টের নাম দিন'), { code: 400 });
  const sizesIn = Array.isArray(input.sizes) ? input.sizes : [];
  const sizes = sizesIn.map(s => ({
    label: clean(s.label, 60),
    price: Math.round(num(s.price)),
    regularPrice: s.regularPrice == null || s.regularPrice === '' ? null : Math.round(num(s.regularPrice))
  })).filter(s => s.label && Number.isFinite(s.price) && s.price >= 0);
  if (!sizes.length) throw Object.assign(new Error('অন্তত একটি সাইজ ও দাম দিন'), { code: 400 });
  for (const s of sizes) if (s.regularPrice != null && (!Number.isFinite(s.regularPrice) || s.regularPrice < s.price)) s.regularPrice = null;
  const mediaIn = Array.isArray(input.media) ? input.media.slice(0, 12) : [];
  const media = [];
  for (const m of mediaIn) {
    const type = m.type === 'video' ? 'video' : 'image';
    const src = String(m.src || '');
    const ok = src.startsWith('/seed/') || /^https:\/\//.test(src) ||
      (type === 'image' && src.startsWith('data:image/')) ||
      (type === 'video' && src.startsWith('data:video/'));
    if (!ok) throw Object.assign(new Error('ছবি/ভিডিওর লিংক ঠিক নেই'), { code: 400 });
    if (type === 'video' && src.startsWith('data:') && src.length > 9 * 1024 * 1024)
      throw Object.assign(new Error('ভিডিও অনেক বড়। বড় ভিডিওর জন্য YouTube/Facebook/TikTok লিংক দিন।'), { code: 400 });
    media.push({ type, src });
  }
  const now = new Date().toISOString();
  return {
    id: existing ? existing.id : 'p-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
    name,
    category: clean(input.category, 60) || 'কেক',
    description: clean(input.description, 2000),
    flavours: (Array.isArray(input.flavours) ? input.flavours : []).map(f => clean(f, 40)).filter(Boolean).slice(0, 10),
    sizes, media,
    available: input.available !== false,
    featured: !!input.featured,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };
}

function publicProduct(p, full) {
  const { media, ...rest } = p;
  if (full) return p;
  return { ...rest, thumb: media && media.length ? media[0] : null, mediaCount: media ? media.length : 0 };
}

function normalizeMobile(v) {
  let s = String(v || '').replace(/[\s-]/g, '');
  if (s.startsWith('+880')) s = '0' + s.slice(4);
  else if (s.startsWith('880')) s = '0' + s.slice(3);
  return /^01[3-9]\d{8}$/.test(s) ? s : null;
}

// ---------- API ----------
async function handleApi(req, res, url) {
  const pathName = url.pathname;
  const ip = req.socket.remoteAddress || 'x';
  try {
    if (req.method === 'GET' && pathName === '/api/health') return sendJson(res, 200, { ok: true });
    if (req.method === 'GET' && pathName === '/api/settings') return sendJson(res, 200, state.settings);
    if (req.method === 'GET' && pathName === '/api/products') {
      return sendJson(res, 200, state.products.filter(p => p.available).map(p => publicProduct(p, false)));
    }
    const prodMatch = pathName.match(/^\/api\/products\/([^/]+)$/);
    if (req.method === 'GET' && prodMatch) {
      const p = state.products.find(x => x.id === decodeURIComponent(prodMatch[1]) && x.available);
      if (!p) return sendJson(res, 404, { error: 'প্রোডাক্ট পাওয়া যায়নি' });
      return sendJson(res, 200, publicProduct(p, true));
    }
    if (req.method === 'POST' && pathName === '/api/orders') {
      if (rateLimited('order:' + ip, 10, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'অনেকবার চেষ্টা হয়েছে, একটু পরে আবার করুন' });
      if (!state.settings.shopOpen) return sendJson(res, 400, { error: 'দোকান এখন বন্ধ আছে। পরে অর্ডার করুন বা কল করুন: ' + state.settings.phone });
      const body = await readBody(req);
      const name = clean(body.name, 100);
      const mobile = normalizeMobile(body.mobile);
      const address = clean(body.address, 500);
      const area = clean(body.area, 120);
      const deliveryDate = clean(body.deliveryDate, 20);
      const timeSlot = clean(body.timeSlot, 60);
      const note = clean(body.note, 500);
      if (!name) return sendJson(res, 400, { error: 'আপনার নাম দিন' });
      if (!mobile) return sendJson(res, 400, { error: 'সঠিক মোবাইল নম্বর দিন (01 দিয়ে শুরু, ১১ ডিজিট)' });
      if (!address) return sendJson(res, 400, { error: 'ডেলিভারির ঠিকানা দিন' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) return sendJson(res, 400, { error: 'ডেলিভারির তারিখ বেছে নিন' });
      const itemsIn = Array.isArray(body.items) ? body.items : [];
      if (!itemsIn.length) return sendJson(res, 400, { error: 'কার্ট খালি' });
      const items = []; let subtotal = 0;
      for (const it of itemsIn.slice(0, 20)) {
        const p = state.products.find(x => x.id === it.productId && x.available);
        if (!p) return sendJson(res, 400, { error: 'একটি প্রোডাক্ট আর পাওয়া যাচ্ছে না, পেজ রিফ্রেশ করুন' });
        const size = p.sizes.find(s => s.label === it.sizeLabel) || p.sizes[0];
        if (!size || size.price <= 0) return sendJson(res, 400, { error: p.name + ' — দাম জানতে কল করুন: ' + state.settings.phone });
        const qty = Math.min(20, Math.max(1, Math.round(num(it.qty) || 1)));
        const lineTotal = size.price * qty;
        subtotal += lineTotal;
        items.push({ productId: p.id, name: p.name, sizeLabel: size.label, price: size.price, qty, lineTotal,
          flavour: clean(it.flavour, 60), cakeMessage: clean(it.cakeMessage, 120) });
      }
      const freeMin = Number(state.settings.freeDeliveryMin) || 0;
      const deliveryCharge = freeMin > 0 && subtotal >= freeMin ? 0 : (Number(state.settings.deliveryCharge) || 0);
      const order = {
        id: 'UG-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase(),
        name, mobile, address, area, deliveryDate, timeSlot, note, items,
        subtotal, deliveryCharge, total: subtotal + deliveryCharge,
        payment: 'COD', status: 'new', createdAt: new Date().toISOString()
      };
      state.orders.unshift(order);
      await persistOrder(order);
      return sendJson(res, 201, order);
    }

    // ----- admin -----
    if (pathName.startsWith('/api/admin/')) {
      if (req.method === 'POST' && pathName === '/api/admin/login') {
        if (!ADMIN_PASSWORD) return sendJson(res, 503, { error: 'Admin password সেট করা হয়নি। Render-এ ADMIN_PASSWORD env var সেট করুন।' });
        if (rateLimited('login:' + ip, 10, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'অনেকবার ভুল চেষ্টা, ১০ মিনিট পরে আবার করুন' });
        const body = await readBody(req);
        if (!passwordOk(body.password)) return sendJson(res, 401, { error: 'ভুল password' });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
          'Set-Cookie': 'ug_admin=' + encodeURIComponent(sessionToken()) + '; HttpOnly; Path=/; Max-Age=604800; SameSite=Lax' });
        return res.end(JSON.stringify({ ok: true }));
      }
      if (req.method === 'GET' && pathName === '/api/admin/me') {
        return sendJson(res, 200, { admin: isAdmin(req), configured: !!ADMIN_PASSWORD });
      }
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'Admin login দরকার' });
      if (req.method === 'POST' && pathName === '/api/admin/logout') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'ug_admin=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax' });
        return res.end(JSON.stringify({ ok: true }));
      }
      if (req.method === 'GET' && pathName === '/api/admin/dashboard') {
        const today = new Date().toISOString().slice(0, 10);
        return sendJson(res, 200, {
          todayOrders: state.orders.filter(o => (o.createdAt || '').slice(0, 10) === today).length,
          pendingOrders: state.orders.filter(o => o.status === 'new').length,
          totalSales: state.orders.filter(o => ['confirmed', 'making', 'delivered'].includes(o.status)).reduce((s, o) => s + o.total, 0),
          productCount: state.products.length,
          orderCount: state.orders.length
        });
      }
      if (req.method === 'GET' && pathName === '/api/admin/products') return sendJson(res, 200, state.products);
      if (req.method === 'POST' && pathName === '/api/admin/products') {
        const prod = validateProduct(await readBody(req), null);
        state.products.unshift(prod);
        await persistProduct(prod);
        return sendJson(res, 201, prod);
      }
      const adminProd = pathName.match(/^\/api\/admin\/products\/([^/]+)$/);
      if (adminProd && req.method === 'PUT') {
        const idx = state.products.findIndex(x => x.id === decodeURIComponent(adminProd[1]));
        if (idx < 0) return sendJson(res, 404, { error: 'প্রোডাক্ট পাওয়া যায়নি' });
        const prod = validateProduct(await readBody(req), state.products[idx]);
        state.products[idx] = prod;
        await persistProduct(prod);
        return sendJson(res, 200, prod);
      }
      if (adminProd && req.method === 'DELETE') {
        const id = decodeURIComponent(adminProd[1]);
        state.products = state.products.filter(x => x.id !== id);
        await removeProduct(id);
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === 'GET' && pathName === '/api/admin/orders') {
        const status = url.searchParams.get('status');
        const list = status && STATUSES.includes(status) ? state.orders.filter(o => o.status === status) : state.orders;
        return sendJson(res, 200, list);
      }
      const adminOrder = pathName.match(/^\/api\/admin\/orders\/([^/]+)$/);
      if (adminOrder && req.method === 'PUT') {
        const order = state.orders.find(o => o.id === decodeURIComponent(adminOrder[1]));
        if (!order) return sendJson(res, 404, { error: 'অর্ডার পাওয়া যায়নি' });
        const body = await readBody(req);
        if (!STATUSES.includes(body.status)) return sendJson(res, 400, { error: 'ভুল status' });
        order.status = body.status;
        order.updatedAt = new Date().toISOString();
        await persistOrder(order);
        return sendJson(res, 200, order);
      }
      if (req.method === 'GET' && pathName === '/api/admin/settings') return sendJson(res, 200, state.settings);
      if (req.method === 'PUT' && pathName === '/api/admin/settings') {
        const body = await readBody(req);
        const s = state.settings;
        if (body.deliveryCharge != null) s.deliveryCharge = Math.max(0, Math.round(num(body.deliveryCharge) || 0));
        if (body.freeDeliveryMin != null) s.freeDeliveryMin = Math.max(0, Math.round(num(body.freeDeliveryMin) || 0));
        if (body.phone != null) s.phone = clean(body.phone, 20);
        if (body.whatsapp != null) s.whatsapp = clean(body.whatsapp, 20);
        if (body.announcement != null) s.announcement = clean(body.announcement, 300);
        if (body.deliveryAreas != null) s.deliveryAreas = clean(body.deliveryAreas, 300);
        if (body.shopOpen != null) s.shopOpen = !!body.shopOpen;
        await persistSettings();
        return sendJson(res, 200, s);
      }
      return sendJson(res, 404, { error: 'পাওয়া যায়নি' });
    }
    return sendJson(res, 404, { error: 'পাওয়া যায়নি' });
  } catch (e) {
    return sendJson(res, e.code || 500, { error: e.message || 'সার্ভারে সমস্যা হয়েছে' });
  }
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/' ) p = '/index.html';
  if (p === '/admin') p = '/admin.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('পাওয়া যায়নি');
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) handleApi(req, res, url);
  else serveStatic(req, res, url);
});

if (require.main === module) {
  initStore().then(() => server.listen(PORT, () => console.log('Unique Ghoor listening on ' + PORT)))
    .catch(e => { console.error('init failed', e); process.exit(1); });
}
module.exports = { server, initStore };
