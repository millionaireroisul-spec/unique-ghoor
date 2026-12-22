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
  announcement: 'সাভারে হোম ডেলিভারি — কাস্টম কেকের অর্ডার অন্তত 1 দিন আগে দিন',
  shopOpen: true,
  deliveryAreas: 'সাভার ও আশেপাশের এলাকা',
  // store
  shopName: 'Unique Ghoor', address: 'সাভার, ঢাকা', adminEmail: '',
  // theme
  heroHeadline: 'কেকটা হোক ঠিক মনের মতো।',
  heroSubtext: 'জন্মদিনের কাস্টম কেক, চকলেট, ভ্যানিলা আর স্লাইস কেক — পছন্দের সাইজ আর ফ্লেভারে অর্ডার করুন। সাভারে হোম ডেলিভারি, টাকা ডেলিভারির সময়।',
  primaryColor: '#14532d', accentColor: '#e86a17',
  showTopSelling: true, showOffers: true, showCourse: true, showReviews: true, showBlog: true,
  bannerSlides: [],
  // payment
  codEnabled: true, bkashEnabled: false, bkashNumber: '', bkashInstructions: '',
  // seo + tracking (public IDs only; token stays server-side)
  seoTitle: '', seoDescription: '',
  fbPixelId: '', ga4Id: '', gtmId: '', tiktokPixelId: '',
  metaCapiToken: '', metaTestEventCode: '',
  // auth (salted hash, never returned by any API)
  adminPasswordHash: ''
};
const SECRET_SETTING_KEYS = ['metaCapiToken', 'adminPasswordHash'];
function publicSettings() {
  const out = { ...state.settings };
  for (const k of SECRET_SETTING_KEYS) delete out[k];
  return out;
}
function adminSettings() {
  const out = publicSettings();
  out.metaCapiTokenSet = !!state.settings.metaCapiToken;
  out.adminPasswordSetInDb = !!state.settings.adminPasswordHash;
  return out;
}
const DEFAULT_CATEGORIES = ['জন্মদিনের কেক', 'চকলেট', 'ভ্যানিলা', 'রেড ভেলভেট', 'রসমালাই', 'স্লাইস কেক', 'কেক কোর্স']
  .map((name, i) => ({ id: 'cat-' + (i + 1), name, image: '', order: i + 1 }));

function seedProducts() {
  const now = new Date().toISOString();
  const base = { available: true, featured: false, flavours: [], media: [], createdAt: now, updatedAt: now };
  return [
    { ...base, id: 'vanilla-cake', seedKey: 'vanilla-cake', name: 'ভ্যানিলা কেক', category: 'ভ্যানিলা', featured: true,
      description: 'নরম স্পঞ্জ আর হালকা হুইপড ক্রিমের ক্লাসিক ভ্যানিলা কেক। জন্মদিন বা যেকোনো আয়োজনের জন্য।',
      flavours: ['ভ্যানিলা'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 300, regularPrice: null }, { label: '১ পাউন্ড', price: 500, regularPrice: null }, { label: '২ পাউন্ড', price: 950, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/vanilla.svg' }] },
    { ...base, id: 'chocolate-cake', seedKey: 'chocolate-cake', name: 'চকলেট কেক', category: 'চকলেট', featured: true,
      description: 'রিচ চকলেট স্পঞ্জ, চকলেট ক্রিম আর গানাশ — চকলেট প্রেমীদের জন্য সেরা পছন্দ।',
      flavours: ['চকলেট'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 450, regularPrice: null }, { label: '১ পাউন্ড', price: 800, regularPrice: null }, { label: '২ পাউন্ড', price: 1500, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/chocolate.svg' }] },
    { ...base, id: 'birthday-custom-cake', seedKey: 'birthday-custom-cake', name: 'জন্মদিনের কাস্টম কেক', category: 'জন্মদিনের কেক', featured: true,
      description: 'আপনার পছন্দের ডিজাইন, রং আর ফ্লেভারে বানানো জন্মদিনের কেক। কেকের উপর নাম/শুভেচ্ছা লিখে দেওয়া হবে। অর্ডার অন্তত ১ দিন আগে দিন।',
      flavours: ['ভ্যানিলা', 'চকলেট', 'স্ট্রবেরি'],
      sizes: [{ label: '১ পাউন্ড', price: 700, regularPrice: null }, { label: '২ পাউন্ড', price: 1300, regularPrice: null }, { label: '৩ পাউন্ড', price: 1900, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/birthday.svg' }] },
    { ...base, id: 'cake-slice', seedKey: 'cake-slice', name: 'কেক স্লাইস', category: 'স্লাইস কেক',
      description: 'একজনের জন্য মজার কেকের স্লাইস — দোকানে বসে খান বা বাসায় নিয়ে যান।',
      flavours: ['ভ্যানিলা', 'চকলেট'],
      sizes: [{ label: '১ স্লাইস', price: 80, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/slice.svg' }] },
    { ...base, id: 'red-velvet-cake', seedKey: 'red-velvet-cake', name: 'রেড ভেলভেট কেক', category: 'রেড ভেলভেট', featured: true,
      description: 'মখমলের মতো নরম লাল স্পঞ্জ আর ক্রিম চিজ ফ্রস্টিং — দেখতে যেমন সুন্দর, খেতেও তেমন মজা।',
      flavours: ['রেড ভেলভেট'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 500, regularPrice: null }, { label: '1 পাউন্ড', price: 900, regularPrice: null }, { label: '2 পাউন্ড', price: 1700, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/red-velvet.svg' }] },
    { ...base, id: 'rosmalai-cake', seedKey: 'rosmalai-cake', name: 'রসমালাই কেক', category: 'রসমালাই', featured: true,
      description: 'রসমালাইয়ের মালাই ক্রিম, জাফরান আর পেস্তা দিয়ে বানানো স্পেশাল কেক — মিষ্টি প্রেমীদের জন্য।',
      flavours: ['রসমালাই'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 550, regularPrice: null }, { label: '1 পাউন্ড', price: 1000, regularPrice: null }, { label: '2 পাউন্ড', price: 1900, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/rosmalai.svg' }] },
    { ...base, id: 'cake-course', seedKey: 'cake-course', name: 'কেক বানানোর কোর্স', category: 'কেক কোর্স',
      description: 'সরাসরি হাতে-কলমে কেক বানানো শিখুন — স্পঞ্জ, ক্রিম, ডেকোরেশন সবকিছু। বিস্তারিত জানতে কল বা WhatsApp করুন।',
      flavours: [],
      sizes: [{ label: 'কোর্স', price: 0, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/course.svg' }] }
  ];
}

// Seeds that are not in the store yet (matched by id, seedKey or name).
// Used at boot so new seed products appear on an already-seeded live DB
// without ever overwriting or deleting owner-edited products.
function missingSeeds(existing) {
  const ids = new Set(existing.map(p => p.id));
  const keys = new Set(existing.map(p => p.seedKey).filter(Boolean));
  const names = new Set(existing.map(p => p.name));
  return seedProducts().filter(p => !ids.has(p.id) && !keys.has(p.seedKey) && !names.has(p.name));
}

// ---------- store ----------
let state = { products: [], orders: [], settings: { ...DEFAULT_SETTINGS }, categories: [], coupons: [], reviews: [], blogs: [] };
let pool = null;

async function initStore() {
  if (DATABASE_URL) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_products (id text PRIMARY KEY, data jsonb NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_orders (id text PRIMARY KEY, data jsonb NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_settings (id int PRIMARY KEY, data jsonb NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_collections (name text PRIMARY KEY, data jsonb NOT NULL)`);
    const p = await pool.query('SELECT data FROM unique_ghoor_products');
    const o = await pool.query('SELECT data FROM unique_ghoor_orders');
    const s = await pool.query('SELECT data FROM unique_ghoor_settings WHERE id=1');
    state.products = p.rows.map(r => r.data);
    state.orders = o.rows.map(r => r.data);
    if (s.rows.length) state.settings = { ...DEFAULT_SETTINGS, ...s.rows[0].data };
    for (const prod of missingSeeds(state.products)) {
      state.products.push(prod);
      await persistProduct(prod);
    }
    if (!s.rows.length) await persistSettings();
    const cols = await pool.query('SELECT name, data FROM unique_ghoor_collections');
    for (const row of cols.rows) if (['categories', 'coupons', 'reviews', 'blogs'].includes(row.name)) state[row.name] = row.data || [];
    if (!state.categories.length) { state.categories = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)); await persistCollection('categories'); }
  } else {
    if (fs.existsSync(DATA_FILE)) {
      try {
        const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        state.products = raw.products || [];
        state.orders = raw.orders || [];
        state.settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
        state.categories = raw.categories || [];
        state.coupons = raw.coupons || [];
        state.reviews = raw.reviews || [];
        state.blogs = raw.blogs || [];
      } catch (e) { console.error('data file read failed, starting fresh', e.message); }
    }
    state.products.push(...missingSeeds(state.products));
    if (!state.categories.length) state.categories = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES));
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
async function persistCollection(name) {
  if (pool) await pool.query('INSERT INTO unique_ghoor_collections(name,data) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET data=$2', [name, JSON.stringify(state[name])]);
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
function authSecret() { return state.settings.adminPasswordHash || ADMIN_PASSWORD || ''; }
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}
function sessionToken() {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const key = crypto.createHash('sha256').update(authSecret()).digest();
  const sig = crypto.createHmac('sha256', key).update(String(exp)).digest('hex');
  return exp + '.' + sig;
}
function isAdmin(req) {
  if (!authSecret()) return false;
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)ug_admin=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const key = crypto.createHash('sha256').update(authSecret()).digest();
  const expect = crypto.createHmac('sha256', key).update(String(exp)).digest('hex');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function passwordOk(given) {
  if (!given) return false;
  const stored = state.settings.adminPasswordHash;
  if (stored) {
    const parts = String(stored).split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const hash = crypto.scryptSync(String(given), parts[1], 64);
    const expect = Buffer.from(parts[2], 'hex');
    return hash.length === expect.length && crypto.timingSafeEqual(hash, expect);
  }
  if (!ADMIN_PASSWORD) return false;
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

// ---------- coupons + tracking ----------
function couponDiscount(coupon, subtotal) {
  if (!coupon || !coupon.active) return { error: 'কুপনটি চালু নেই' };
  if (coupon.expiry && new Date(coupon.expiry + 'T23:59:59') < new Date()) return { error: 'কুপনের মেয়াদ শেষ' };
  if (coupon.minOrder && subtotal < coupon.minOrder) return { error: 'এই কুপনের জন্য কমপক্ষে ' + coupon.minOrder + ' টাকার অর্ডার লাগবে' };
  let discount = coupon.type === 'percent' ? Math.round(subtotal * coupon.value / 100) : Math.round(coupon.value);
  discount = Math.max(0, Math.min(discount, subtotal));
  return { discount };
}
function findCoupon(code) {
  const c = clean(code, 40).toUpperCase();
  return c ? state.coupons.find(x => x.code === c) : null;
}
const sha256 = v => crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');
function buildCapiPayload(order, settings, req) {
  const phoneDigits = '880' + String(order.mobile || '').replace(/^0/, '');
  const event = {
    event_name: 'Purchase',
    event_time: Math.floor(Date.now() / 1000),
    event_id: order.id,
    action_source: 'website',
    user_data: {
      ph: [sha256(phoneDigits)],
      fn: [sha256(String(order.name || '').split(' ')[0] || '')],
      client_ip_address: req && req.socket ? req.socket.remoteAddress : undefined,
      client_user_agent: req && req.headers ? req.headers['user-agent'] : undefined
    },
    custom_data: {
      currency: 'BDT', value: order.total, order_id: order.id,
      content_type: 'product',
      contents: order.items.map(i => ({ id: i.productId, quantity: i.qty, item_price: i.price }))
    }
  };
  const payload = { data: [event] };
  if (settings.metaTestEventCode) payload.test_event_code = settings.metaTestEventCode;
  return payload;
}
async function sendCapiPurchase(order, req, fetchImpl) {
  const st = state.settings;
  if (!st.fbPixelId || !st.metaCapiToken) return { skipped: true };
  const doFetch = fetchImpl || fetch;
  const url = 'https://graph.facebook.com/v21.0/' + encodeURIComponent(st.fbPixelId) +
    '/events?access_token=' + encodeURIComponent(st.metaCapiToken);
  const r = await doFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildCapiPayload(order, st, req)) });
  return { status: r.status };
}

// ---------- API ----------
async function handleApi(req, res, url) {
  const pathName = url.pathname;
  const ip = req.socket.remoteAddress || 'x';
  try {
    if (req.method === 'GET' && pathName === '/api/health') return sendJson(res, 200, { ok: true });
    if (req.method === 'GET' && pathName === '/api/settings') return sendJson(res, 200, publicSettings());
    if (req.method === 'GET' && pathName === '/api/categories')
      return sendJson(res, 200, [...state.categories].sort((a, b) => (a.order || 0) - (b.order || 0)));
    if (req.method === 'GET' && pathName === '/api/reviews')
      return sendJson(res, 200, state.reviews.filter(r => r.visible !== false));
    if (req.method === 'GET' && pathName === '/api/blogs')
      return sendJson(res, 200, state.blogs.filter(b => b.status === 'published')
        .map(({ body, ...rest }) => rest));
    const blogMatch = pathName.match(/^\/api\/blogs\/([^/]+)$/);
    if (req.method === 'GET' && blogMatch) {
      const b = state.blogs.find(x => x.id === decodeURIComponent(blogMatch[1]) && x.status === 'published');
      if (!b) return sendJson(res, 404, { error: 'পোস্ট পাওয়া যায়নি' });
      return sendJson(res, 200, b);
    }
    if (req.method === 'POST' && pathName === '/api/coupons/validate') {
      const body = await readBody(req);
      const coupon = findCoupon(body.code);
      if (!coupon) return sendJson(res, 404, { error: 'এই কুপন কোডটি ঠিক নেই' });
      const out = couponDiscount(coupon, Math.max(0, Math.round(num(body.subtotal) || 0)));
      if (out.error) return sendJson(res, 400, { error: out.error });
      return sendJson(res, 200, { code: coupon.code, discount: out.discount });
    }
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
      let discount = 0, couponCode = '';
      if (body.couponCode) {
        const coupon = findCoupon(body.couponCode);
        if (!coupon) return sendJson(res, 400, { error: 'এই কুপন কোডটি ঠিক নেই' });
        const out = couponDiscount(coupon, subtotal);
        if (out.error) return sendJson(res, 400, { error: out.error });
        discount = out.discount; couponCode = coupon.code;
      }
      const payMethod = body.paymentMethod === 'bkash' && state.settings.bkashEnabled ? 'bKash' : 'COD';
      if (payMethod === 'COD' && state.settings.codEnabled === false)
        return sendJson(res, 400, { error: 'ক্যাশ অন ডেলিভারি এখন বন্ধ, bKash-এ পেমেন্ট করুন' });
      const freeMin = Number(state.settings.freeDeliveryMin) || 0;
      const deliveryCharge = freeMin > 0 && subtotal >= freeMin ? 0 : (Number(state.settings.deliveryCharge) || 0);
      const order = {
        id: 'UG-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase(),
        name, mobile, address, area, deliveryDate, timeSlot, note, items,
        subtotal, discount, couponCode, deliveryCharge,
        total: Math.max(0, subtotal - discount) + deliveryCharge,
        payment: payMethod, status: 'new', createdAt: new Date().toISOString()
      };
      state.orders.unshift(order);
      await persistOrder(order);
      sendCapiPurchase(order, req).catch(e => console.error('CAPI failed', e.message));
      return sendJson(res, 201, order);
    }

    // ----- admin -----
    if (pathName.startsWith('/api/admin/')) {
      if (req.method === 'POST' && pathName === '/api/admin/login') {
        if (!authSecret()) return sendJson(res, 503, { error: 'Admin password সেট করা হয়নি। Render-এ ADMIN_PASSWORD env var সেট করুন।' });
        if (rateLimited('login:' + ip, 10, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'অনেকবার ভুল চেষ্টা, ১০ মিনিট পরে আবার করুন' });
        const body = await readBody(req);
        if (!passwordOk(body.password)) return sendJson(res, 401, { error: 'ভুল password' });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
          'Set-Cookie': 'ug_admin=' + encodeURIComponent(sessionToken()) + '; HttpOnly; Path=/; Max-Age=604800; SameSite=Lax' });
        return res.end(JSON.stringify({ ok: true }));
      }
      if (req.method === 'GET' && pathName === '/api/admin/me') {
        return sendJson(res, 200, { admin: isAdmin(req), configured: !!authSecret(), email: state.settings.adminEmail || '' });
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
          orderCount: state.orders.length,
          latestOrders: state.orders.slice(0, 8)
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
        const q = (url.searchParams.get('q') || '').toLowerCase();
        let list = status && STATUSES.includes(status) ? state.orders.filter(o => o.status === status) : state.orders;
        if (q) list = list.filter(o => (o.id + ' ' + o.name + ' ' + o.mobile).toLowerCase().includes(q));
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
      if (req.method === 'GET' && pathName === '/api/admin/settings') return sendJson(res, 200, adminSettings());
      if (req.method === 'PUT' && pathName === '/api/admin/settings') {
        const body = await readBody(req);
        const s = state.settings;
        const numField = (k) => { if (body[k] != null) s[k] = Math.max(0, Math.round(num(body[k]) || 0)); };
        const strField = (k, max) => { if (body[k] != null) s[k] = clean(body[k], max || 300); };
        const boolField = (k) => { if (body[k] != null) s[k] = !!body[k]; };
        numField('deliveryCharge'); numField('freeDeliveryMin');
        ['phone','whatsapp','announcement','deliveryAreas','shopName','address','adminEmail',
         'heroHeadline','heroSubtext','bkashNumber','bkashInstructions','seoTitle','seoDescription',
         'metaTestEventCode'].forEach(k => strField(k, k === 'heroSubtext' || k === 'bkashInstructions' ? 1000 : 300));
        ['shopOpen','showTopSelling','showOffers','showCourse','showReviews','showBlog',
         'codEnabled','bkashEnabled'].forEach(boolField);
        for (const k of ['primaryColor', 'accentColor']) {
          if (body[k] != null) {
            if (!/^#[0-9a-fA-F]{6}$/.test(body[k])) return sendJson(res, 400, { error: 'রঙের কোড ঠিক নেই (যেমন #14532d)' });
            s[k] = body[k];
          }
        }
        if (body.bannerSlides != null) {
          if (!Array.isArray(body.bannerSlides)) return sendJson(res, 400, { error: 'ব্যানার তথ্য ঠিক নেই' });
          s.bannerSlides = body.bannerSlides.slice(0, 8).map(b => ({
            title: clean(b.title, 160), subtitle: clean(b.subtitle, 160),
            image: clean(b.image, 200000), link: clean(b.link, 300), category: clean(b.category, 60)
          })).filter(b => b.title || b.image);
          for (const b of s.bannerSlides)
            if (b.image && !b.image.startsWith('/seed/') && !/^https:\/\//.test(b.image) && !b.image.startsWith('data:image/'))
              return sendJson(res, 400, { error: 'ব্যানার ছবির লিংক ঠিক নেই' });
        }
        // tracking IDs validation
        if (body.fbPixelId != null) {
          const v = clean(body.fbPixelId, 40);
          if (v && !/^\d{5,25}$/.test(v)) return sendJson(res, 400, { error: 'Facebook Pixel ID শুধু সংখ্যা হবে (Events Manager থেকে কপি করুন)' });
          s.fbPixelId = v;
        }
        if (body.ga4Id != null) {
          const v = clean(body.ga4Id, 40).toUpperCase();
          if (v && !/^G-[A-Z0-9]{4,20}$/.test(v)) return sendJson(res, 400, { error: 'GA4 Measurement ID G- দিয়ে শুরু হবে (যেমন G-XXXXXXXXXX)' });
          s.ga4Id = v;
        }
        if (body.gtmId != null) {
          const v = clean(body.gtmId, 40).toUpperCase();
          if (v && !/^GTM-[A-Z0-9]{4,20}$/.test(v)) return sendJson(res, 400, { error: 'GTM ID GTM- দিয়ে শুরু হবে' });
          s.gtmId = v;
        }
        if (body.tiktokPixelId != null) {
          const v = clean(body.tiktokPixelId, 60);
          if (v && !/^[A-Za-z0-9]{5,40}$/.test(v)) return sendJson(res, 400, { error: 'TikTok Pixel ID ঠিক নেই' });
          s.tiktokPixelId = v;
        }
        // CAPI token: only overwrite when a new non-empty value is sent; '' with clear flag removes
        if (body.metaCapiToken) s.metaCapiToken = clean(body.metaCapiToken, 500);
        if (body.clearMetaCapiToken) s.metaCapiToken = '';
        await persistSettings();
        return sendJson(res, 200, adminSettings());
      }
      if (req.method === 'POST' && pathName === '/api/admin/password') {
        const body = await readBody(req);
        if (!passwordOk(body.currentPassword)) return sendJson(res, 401, { error: 'বর্তমান password ঠিক নেই' });
        const next = String(body.newPassword || '');
        if (next.length < 8) return sendJson(res, 400, { error: 'নতুন password কমপক্ষে 8 অক্ষরের দিন' });
        state.settings.adminPasswordHash = hashPassword(next);
        await persistSettings();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
          'Set-Cookie': 'ug_admin=' + encodeURIComponent(sessionToken()) + '; HttpOnly; Path=/; Max-Age=604800; SameSite=Lax' });
        return res.end(JSON.stringify({ ok: true }));
      }
      // offer manager (bulk)
      if (req.method === 'POST' && pathName === '/api/admin/offers') {
        const body = await readBody(req);
        const items = Array.isArray(body.items) ? body.items : [];
        let changed = 0;
        for (const it of items.slice(0, 200)) {
          const p = state.products.find(x => x.id === it.productId);
          if (!p) continue;
          const size = p.sizes.find(x => x.label === it.sizeLabel);
          if (!size || size.price <= 0) continue;
          if (it.mode === 'remove') {
            if (size.regularPrice) { size.price = size.regularPrice; size.regularPrice = null; changed++; }
          } else if (it.mode === 'percent') {
            const pct = Math.min(90, Math.max(1, Math.round(num(it.value) || 0)));
            const base = size.regularPrice || size.price;
            size.regularPrice = base;
            size.price = Math.max(1, Math.round(base * (100 - pct) / 100));
            changed++;
          } else if (it.mode === 'price') {
            const offer = Math.round(num(it.value) || 0);
            const base = size.regularPrice || size.price;
            if (offer > 0 && offer < base) { size.regularPrice = base; size.price = offer; changed++; }
          }
          p.updatedAt = new Date().toISOString();
          await persistProduct(p);
        }
        return sendJson(res, 200, { ok: true, changed, products: state.products });
      }
      // generic collections CRUD: categories / coupons / reviews / blogs
      const colMatch = pathName.match(/^\/api\/admin\/(categories|coupons|reviews|blogs)(?:\/([^/]+))?$/);
      if (colMatch) {
        const col = colMatch[1], id = colMatch[2] ? decodeURIComponent(colMatch[2]) : null;
        if (req.method === 'GET' && !id) return sendJson(res, 200, state[col]);
        const body = (req.method === 'POST' || req.method === 'PUT') ? await readBody(req) : {};
        const validate = (input, existing) => {
          const now = new Date().toISOString();
          const baseId = existing ? existing.id : col.slice(0, 3) + '-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
          if (col === 'categories') {
            const name = clean(input.name, 60);
            if (!name) throw Object.assign(new Error('ক্যাটাগরির নাম দিন'), { code: 400 });
            const image = clean(input.image, 200000);
            if (image && !image.startsWith('/seed/') && !/^https:\/\//.test(image) && !image.startsWith('data:image/'))
              throw Object.assign(new Error('ছবির লিংক ঠিক নেই'), { code: 400 });
            return { id: baseId, name, image, order: Math.round(num(input.order) || 99) };
          }
          if (col === 'coupons') {
            const code = clean(input.code, 40).toUpperCase().replace(/\s+/g, '');
            if (!code) throw Object.assign(new Error('কুপন কোড দিন'), { code: 400 });
            if (state.coupons.some(c => c.code === code && (!existing || c.id !== existing.id)))
              throw Object.assign(new Error('এই কোডের কুপন আগেই আছে'), { code: 400 });
            const type = input.type === 'fixed' ? 'fixed' : 'percent';
            const value = Math.round(num(input.value) || 0);
            if (value <= 0 || (type === 'percent' && value > 90)) throw Object.assign(new Error('ছাড়ের পরিমাণ ঠিক নেই'), { code: 400 });
            return { id: baseId, code, type, value,
              minOrder: Math.max(0, Math.round(num(input.minOrder) || 0)),
              expiry: /^\d{4}-\d{2}-\d{2}$/.test(input.expiry || '') ? input.expiry : '',
              active: input.active !== false };
          }
          if (col === 'reviews') {
            const name = clean(input.name, 80), text = clean(input.text, 1000);
            if (!name || !text) throw Object.assign(new Error('নাম আর রিভিউ লিখুন'), { code: 400 });
            const photo = clean(input.photo, 200000);
            if (photo && !/^https:\/\//.test(photo) && !photo.startsWith('data:image/'))
              throw Object.assign(new Error('ছবির লিংক ঠিক নেই'), { code: 400 });
            return { id: baseId, name, text, photo,
              rating: Math.min(5, Math.max(1, Math.round(num(input.rating) || 5))),
              visible: input.visible !== false,
              createdAt: existing ? existing.createdAt : now };
          }
          const title = clean(input.title, 200);
          if (!title) throw Object.assign(new Error('ব্লগের শিরোনাম দিন'), { code: 400 });
          const cover = clean(input.cover, 200000);
          if (cover && !cover.startsWith('/seed/') && !/^https:\/\//.test(cover) && !cover.startsWith('data:image/'))
            throw Object.assign(new Error('কভার ছবির লিংক ঠিক নেই'), { code: 400 });
          return { id: baseId, title, cover, body: clean(input.body, 20000),
            status: input.status === 'published' ? 'published' : 'draft',
            createdAt: existing ? existing.createdAt : now, updatedAt: now };
        };
        try {
          if (req.method === 'POST' && !id) {
            const item = validate(body, null);
            state[col].unshift(item);
            await persistCollection(col);
            return sendJson(res, 201, item);
          }
          const idx = state[col].findIndex(x => x.id === id);
          if (idx < 0) return sendJson(res, 404, { error: 'পাওয়া যায়নি' });
          if (req.method === 'PUT') {
            const oldName = col === 'categories' ? state[col][idx].name : null;
            const item = validate(body, state[col][idx]);
            state[col][idx] = item;
            await persistCollection(col);
            if (oldName && oldName !== item.name) {
              for (const p of state.products) if (p.category === oldName) { p.category = item.name; await persistProduct(p); }
            }
            return sendJson(res, 200, item);
          }
          if (req.method === 'DELETE') {
            state[col] = state[col].filter(x => x.id !== id);
            await persistCollection(col);
            return sendJson(res, 200, { ok: true });
          }
        } catch (e) { return sendJson(res, e.code || 500, { error: e.message }); }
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
module.exports = { server, initStore, buildCapiPayload, sendCapiPurchase, couponDiscount, hashPassword, _state: () => state };
