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
  whatsapp: '01313849857',
  whatsappNumberMigrated20261222: false,
  announcement: 'সাভারে হোম ডেলিভারি — কাস্টম কেকের অর্ডার অন্তত 1 দিন আগে দিন',
  shopOpen: true,
  deliveryAreas: 'সাভার ও আশেপাশের এলাকা',
  // store
  shopName: 'Unique Ghoor', address: 'সাভার, ঢাকা', adminEmail: '',
  parentOrg: 'Roisul Group Of Industry', parentOrgLine: 'Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান',
  // theme
  heroHeadline: 'সাভারে কেক অর্ডার — কেকটা হোক ঠিক মনের মতো।',
  heroSubtext: 'জন্মদিনের কাস্টম কেক, চকলেট, ভ্যানিলা আর স্লাইস কেক — পছন্দের সাইজ আর ফ্লেভারে অর্ডার করুন। সাভারে হোম ডেলিভারি, টাকা ডেলিভারির সময়।',
  primaryColor: '#14532d', accentColor: '#e86a17',
  showTopSelling: true, showOffers: true,
  featuredCategoriesTitle: 'Featured Categories', topSellingTitle: 'Top Selling Products', showCourse: true, showReviews: true, showBlog: true,
  bannerSlides: [],
  // payment
  codEnabled: true, bkashEnabled: false, bkashNumber: '', bkashInstructions: '',
  // seo + tracking (public IDs only; token stays server-side)
  seoTitle: 'Unique Ghoor | সাভারে কেক অর্ডার — Birthday Cake Home Delivery in Savar',
  seoDescription: 'Unique Ghoor সাভারের কেকের দোকান — জন্মদিনের কাস্টম কেক, চকলেট, ভ্যানিলা, রেড ভেলভেট, রসমালাই ও স্লাইস কেক। হাফ পাউন্ড ৳200, ১ পাউন্ড ৳400, ২ পাউন্ড ৳800। সাভারে হোম ডেলিভারি, ক্যাশ অন ডেলিভারি। Roisul Group Of Industry-এর প্রতিষ্ঠান।',
  fbPixelId: '', ga4Id: '', gtmId: '', tiktokPixelId: '',
  metaCapiToken: '', metaTestEventCode: '',
  // identity / fonts / buttons (customiser)
  logoUrl: '', faviconUrl: '', englishFont: 'Inter', baseFontSize: 17,
  orderBtnText: 'অর্ডার করুন', addCartText: 'ADD TO CART', buyNowText: 'BUY NOW',
  whatsappBtnText: 'Order On WhatsApp', callBtnText: 'Call For Order', checkoutBtnText: 'CHECKOUT',
  checkoutColor: '',
  // AI chat assistant (rule-based, real data only)
  chatEnabled: true, chatName: 'Unique Ghoor সহকারী',
  chatGreeting: 'আসসালামু আলাইকুম! কেকের দাম, সাইজ, ডেলিভারি বা অর্ডার নিয়ে যা জানতে চান জিজ্ঞেস করুন।',
  chatQuickAnswers: [],
  // link-tree socials (admin-editable)
  facebookUrl: 'https://www.facebook.com/p/Unique-Ghoor-61597128201892/',
  tiktokUrl: 'https://www.tiktok.com/@unique.ghoor',
  instagramUrl: 'https://www.instagram.com/uniqueghoor',
  websiteUrl: 'https://uniqueghoor.onrender.com/',
  linkTreeTitle: 'Link Tree',
  linkTreeTagline: 'কেক অর্ডার, ভিডিও আর অফার — যেখান থেকে খুশি ঘুরে আসুন',
  // auth (salted hash, never returned by any API)
  adminPasswordHash: '', adminPasswordChangedAt: ''
};
const SECRET_SETTING_KEYS = ['metaCapiToken', 'adminPasswordHash', 'adminPasswordChangedAt', 'whatsappNumberMigrated20261222'];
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
      sizes: [{ label: 'হাফ পাউন্ড', price: 200, regularPrice: null }, { label: '১ পাউন্ড', price: 400, regularPrice: null }, { label: '২ পাউন্ড', price: 800, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/vanilla.svg' }] },
    { ...base, id: 'chocolate-cake', seedKey: 'chocolate-cake', name: 'চকলেট কেক', category: 'চকলেট', featured: true,
      description: 'রিচ চকলেট স্পঞ্জ, চকলেট ক্রিম আর গানাশ — চকলেট প্রেমীদের জন্য সেরা পছন্দ।',
      flavours: ['চকলেট'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 200, regularPrice: null }, { label: '১ পাউন্ড', price: 400, regularPrice: null }, { label: '২ পাউন্ড', price: 800, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/chocolate.svg' }] },
    { ...base, id: 'birthday-custom-cake', seedKey: 'birthday-custom-cake', name: 'জন্মদিনের কাস্টম কেক', category: 'জন্মদিনের কেক', featured: true,
      description: 'আপনার পছন্দের ডিজাইন, রং আর ফ্লেভারে বানানো জন্মদিনের কেক। কেকের উপর নাম/শুভেচ্ছা লিখে দেওয়া হবে। অর্ডার অন্তত ১ দিন আগে দিন।',
      flavours: ['ভ্যানিলা', 'চকলেট', 'স্ট্রবেরি'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 200, regularPrice: null }, { label: '১ পাউন্ড', price: 400, regularPrice: null }, { label: '২ পাউন্ড', price: 800, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/birthday.svg' }] },
    { ...base, id: 'cake-slice', seedKey: 'cake-slice', name: 'কেক স্লাইস', category: 'স্লাইস কেক',
      description: 'একজনের জন্য মজার কেকের স্লাইস — দোকানে বসে খান বা বাসায় নিয়ে যান।',
      flavours: ['ভ্যানিলা', 'চকলেট'],
      sizes: [{ label: '১ স্লাইস', price: 80, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/slice.svg' }] },
    { ...base, id: 'red-velvet-cake', seedKey: 'red-velvet-cake', name: 'রেড ভেলভেট কেক', category: 'রেড ভেলভেট', featured: true,
      description: 'মখমলের মতো নরম লাল স্পঞ্জ আর ক্রিম চিজ ফ্রস্টিং — দেখতে যেমন সুন্দর, খেতেও তেমন মজা।',
      flavours: ['রেড ভেলভেট'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 200, regularPrice: null }, { label: '১ পাউন্ড', price: 400, regularPrice: null }, { label: '২ পাউন্ড', price: 800, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/red-velvet.svg' }] },
    { ...base, id: 'rosmalai-cake', seedKey: 'rosmalai-cake', name: 'রসমালাই কেক', category: 'রসমালাই', featured: true,
      description: 'রসমালাইয়ের মালাই ক্রিম, জাফরান আর পেস্তা দিয়ে বানানো স্পেশাল কেক — মিষ্টি প্রেমীদের জন্য।',
      flavours: ['রসমালাই'],
      sizes: [{ label: 'হাফ পাউন্ড', price: 200, regularPrice: null }, { label: '১ পাউন্ড', price: 400, regularPrice: null }, { label: '২ পাউন্ড', price: 800, regularPrice: null }],
      media: [{ type: 'image', src: '/seed/rosmalai.svg' }] },
    { ...base, available: false, id: 'cake-course', seedKey: 'cake-course', name: 'কেক বানানোর কোর্স', category: 'কেক কোর্স',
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
let state = { products: [], orders: [], settings: { ...DEFAULT_SETTINGS }, categories: [], coupons: [], reviews: [], blogs: [], adminUsers: [] };
let pool = null;

// One-time: WhatsApp moved to 01313849857 (2026-12-22). Call phone and bKash stay as set.
function migrateWhatsappNumber() {
  if (state.settings.whatsappNumberMigrated20261222) return false;
  const cur = String(state.settings.whatsapp || '').replace(/\D/g, '');
  if (!cur || cur === '01796114166' || cur === '8801796114166') state.settings.whatsapp = '01313849857';
  state.settings.whatsappNumberMigrated20261222 = true;
  return true;
}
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
    if (migrateWhatsappNumber() || !s.rows.length) await persistSettings();
    const cols = await pool.query('SELECT name, data FROM unique_ghoor_collections');
    for (const row of cols.rows) if (['categories', 'coupons', 'reviews', 'blogs', 'adminUsers'].includes(row.name)) state[row.name] = row.data || [];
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
        state.adminUsers = raw.adminUsers || [];
      } catch (e) { console.error('data file read failed, starting fresh', e.message); }
    }
    migrateWhatsappNumber();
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
  return true;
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
function verifyHash(given, stored) {
  const parts = String(stored || '').split('$');
  if (!given || parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const hash = crypto.scryptSync(String(given), parts[1], 64);
  const expect = Buffer.from(parts[2], 'hex');
  return hash.length === expect.length && crypto.timingSafeEqual(hash, expect);
}
function sessionKey(user) {
  // Owner sessions die when owner password changes; user sessions also die
  // when that user's password is reset (their hash is part of the key).
  const material = authSecret() + (user ? '|' + user.id + '|' + user.passwordHash : '|owner');
  return crypto.createHash('sha256').update(material).digest();
}
function sessionToken(user) {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const uid = user ? user.id : 'owner';
  const sig = crypto.createHmac('sha256', sessionKey(user)).update(exp + '.' + uid).digest('hex');
  return exp + '.' + uid + '.' + sig;
}
function currentAdmin(req) {
  if (!authSecret()) return null;
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)ug_admin=([^;]+)/);
  if (!m) return null;
  const parts = decodeURIComponent(m[1]).split('.');
  let exp, uid, sig;
  if (parts.length === 3) [exp, uid, sig] = parts;
  else if (parts.length === 2) { [exp, sig] = parts; uid = 'owner-legacy'; } // pre-multi-admin cookie
  else return null;
  if (!exp || !sig || Number(exp) < Date.now()) return null;
  let user = null;
  if (uid !== 'owner' && uid !== 'owner-legacy') {
    user = state.adminUsers.find(u => u.id === uid && u.active !== false);
    if (!user) return null; // deleted/deactivated user: session dead
  }
  const payload = uid === 'owner-legacy' ? String(exp) : exp + '.' + uid;
  const key = uid === 'owner-legacy'
    ? crypto.createHash('sha256').update(authSecret()).digest() : sessionKey(user);
  const expect = crypto.createHmac('sha256', key).update(payload).digest('hex');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (user) return { role: 'admin', id: user.id, name: user.name || '', email: user.email };
  return { role: 'owner', id: 'owner', name: 'Owner', email: state.settings.adminEmail || '' };
}
function isAdmin(req) { return !!currentAdmin(req); }
function passwordOk(given) {
  if (!given) return false;
  const stored = state.settings.adminPasswordHash;
  if (stored) return verifyHash(given, stored);
  if (!ADMIN_PASSWORD) return false;
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}
function publicAdminUser(u) {
  return { id: u.id, name: u.name || '', email: u.email, role: 'admin', active: u.active !== false,
    passwordMasked: '••••••••', createdAt: u.createdAt || '', passwordChangedAt: u.passwordChangedAt || '',
    lastLoginAt: u.lastLoginAt || '' };
}
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim().toLowerCase());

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

// ---------- related products + chat assistant ----------
function relatedProducts(cartIds, limit = 8) {
  const inCart = new Set(cartIds || []);
  const cats = new Set(state.products.filter(p => inCart.has(p.id)).map(p => p.category));
  return state.products
    .filter(p => p.available && !inCart.has(p.id) && p.sizes.some(sz => sz.price > 0))
    .sort((a, b) => {
      const score = p => (cats.has(p.category) ? 2 : 0) + (p.featured ? 1 : 0);
      return score(b) - score(a);
    })
    .slice(0, limit);
}
function chatAnswer(message) {
  const st = state.settings;
  const msg = String(message || '').toLowerCase().trim();
  const has = (...words) => words.some(w => msg.includes(w));
  const wa = 'https://wa.me/880' + String(st.whatsapp || st.phone || '').replace(/\D/g, '').replace(/^880/, '').replace(/^0/, '');
  // owner-written quick answers first (keyword match on the question)
  for (const qa of (st.chatQuickAnswers || [])) {
    const keys = String(qa.q || '').toLowerCase().split(/[,|]/).map(x => x.trim()).filter(Boolean);
    if (keys.length && keys.some(k => msg.includes(k))) return { reply: qa.a, whatsapp: wa };
  }
  const priced = state.products.filter(p => p.available && p.sizes.some(sz => sz.price > 0));
  const findProduct = () => priced.find(p => {
    const stop = ['কেক', 'cake', 'কেকের', 'সাইজ', 'দাম'];
    const words = (p.name + ' ' + p.category).toLowerCase().split(/\s+/)
      .filter(w => w.length > 2 && !stop.includes(w));
    return words.some(w => msg.includes(w)) ||
      (has('red velvet', 'রেড ভেলভেট') && p.id === 'red-velvet-cake') ||
      (has('rosmalai', 'রসমালাই') && p.id === 'rosmalai-cake') ||
      (has('chocolate', 'চকলেট') && p.category === 'চকলেট') ||
      (has('vanilla', 'ভ্যানিলা') && p.category === 'ভ্যানিলা') ||
      (has('birthday', 'জন্মদিন') && p.category === 'জন্মদিনের কেক') ||
      (has('slice', 'স্লাইস') && p.category === 'স্লাইস কেক');
  });
  if (has('course', 'কোর্স', 'শিখ')) {
    const c = state.products.find(p => p.id === 'cake-course');
    return { reply: 'কেক বানানোর কোর্সে সরাসরি হাতে-কলমে স্পঞ্জ, ক্রিম আর ডেকোরেশন শেখানো হয়। ' +
      'বিস্তারিত আর ভর্তির জন্য কল করুন ' + st.phone + ' অথবা WhatsApp করুন।' +
      (c ? '' : ''), whatsapp: wa };
  }
  if (has('delivery charge', 'ডেলিভারি চার্জ', 'ডেলিভারি খরচ', 'charge কত', 'চার্জ কত')) {
    const free = Number(st.freeDeliveryMin) || 0;
    return { reply: 'ডেলিভারি চার্জ ' + st.deliveryCharge + ' টাকা।' +
      (free ? ' ' + free + ' টাকা বা তার বেশি অর্ডারে ডেলিভারি ফ্রি।' : '') +
      ' ডেলিভারি এলাকা: ' + st.deliveryAreas + '।', whatsapp: wa };
  }
  if (has('delivery', 'ডেলিভারি', 'পৌঁছ', 'কবে পাব', 'কতদিন', 'সময় লাগবে')) {
    return { reply: 'আমরা ' + st.deliveryAreas + ' এলাকায় হোম ডেলিভারি দিই। কাস্টম কেকের অর্ডার অন্তত 1 দিন আগে দিন। ' +
      'অর্ডারের সময় ডেলিভারির তারিখ আর সময় বেছে নিতে পারবেন, আমরা কল করে কনফার্ম করবো।', whatsapp: wa };
  }
  if (has('bkash', 'বিকাশ', 'payment', 'পেমেন্ট', 'টাকা কিভাবে', 'cod', 'ক্যাশ')) {
    let r = '';
    if (st.codEnabled !== false) r += 'ক্যাশ অন ডেলিভারি আছে — কেক হাতে পেয়ে টাকা দিন। ';
    if (st.bkashEnabled && st.bkashNumber) r += 'bKash-এও পেমেন্ট করা যাবে, নম্বর: ' + st.bkashNumber + '। ' + (st.bkashInstructions || '');
    return { reply: r.trim() || ('পেমেন্টের জন্য কল করুন ' + st.phone + '।'), whatsapp: wa };
  }
  if (has('order', 'অর্ডার', 'কিনব', 'কিনতে', 'কিভাবে নেব')) {
    return { reply: 'অর্ডার করা সহজ: পছন্দের কেকে ক্লিক করুন → সাইজ আর ফ্লেভার বেছে নিন → কেকের উপর লেখা দিন → ' +
      'Add to Cart / Buy Now চাপুন → নাম, মোবাইল, ঠিকানা আর ডেলিভারির তারিখ দিন। ' +
      'চাইলে WhatsApp-এও অর্ডার করতে পারবেন: ' + (st.whatsapp || st.phone), whatsapp: wa };
  }
  if (has('phone', 'নম্বর', 'কল', 'যোগাযোগ', 'whatsapp', 'হোয়াটসঅ্যাপ', 'address', 'ঠিকানা', 'কোথায়')) {
    return { reply: 'কল: ' + st.phone + '। WhatsApp: ' + (st.whatsapp || st.phone) + '। ঠিকানা: ' + (st.address || 'সাভার') +
      '। ডেলিভারি এলাকা: ' + st.deliveryAreas + '।', whatsapp: wa };
  }
  const prod = findProduct();
  if (prod) {
    const sizes = prod.sizes.filter(sz => sz.price > 0)
      .map(sz => sz.label + ' ' + sz.price + ' টাকা' +
        (sz.regularPrice && sz.regularPrice > sz.price ? ' (আগের দাম ' + sz.regularPrice + ' টাকা)' : '')).join(', ');
    return { reply: prod.name + ': ' + sizes + '। কেকের উপর পছন্দের লেখা লিখে দেওয়া যাবে। ' +
      'অর্ডার করতে কেকটায় ক্লিক করে সাইজ বেছে নিন, অথবা WhatsApp করুন।',
      productId: prod.id, whatsapp: wa };
  }
  if (has('price', 'দাম', 'কত টাকা', 'menu', 'মেনু', 'কি কি কেক', 'কী কী কেক', 'cake list')) {
    const list = priced.slice(0, 8).map(p => {
      const min = Math.min(...p.sizes.filter(sz => sz.price > 0).map(sz => sz.price));
      return '• ' + p.name + ' — শুরু ' + min + ' টাকা';
    }).join('\n');
    return { reply: 'আমাদের কেকগুলো:\n' + list + '\nকোন কেকটার সাইজ অনুযায়ী দাম জানতে চান, নামটা লিখুন।', whatsapp: wa };
  }
  if (has('hello', 'hi', 'আসসালামু', 'হ্যালো', 'হাই')) {
    return { reply: st.chatGreeting || 'আসসালামু আলাইকুম! কী জানতে চান?', whatsapp: wa };
  }
  return { reply: 'দুঃখিত, এটা ঠিক বুঝতে পারিনি। কেকের দাম, ডেলিভারি বা অর্ডার নিয়ে জিজ্ঞেস করুন — ' +
    'অথবা সরাসরি WhatsApp করুন ' + (st.whatsapp || st.phone) + ', আমরা উত্তর দেবো।', whatsapp: wa };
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

    if (req.method === 'GET' && pathName === '/api/related') {
      const ids = (url.searchParams.get('ids') || '').split(',').map(x => x.trim()).filter(Boolean);
      return sendJson(res, 200, relatedProducts(ids).map(p => publicProduct(p, false)));
    }
    if (req.method === 'POST' && pathName === '/api/chat') {
      if (rateLimited('chat:' + ip, 30, 5 * 60 * 1000)) return sendJson(res, 429, { error: 'একটু পরে আবার জিজ্ঞেস করুন' });
      if (state.settings.chatEnabled === false) return sendJson(res, 404, { error: 'Chat বন্ধ আছে' });
      const body = await readBody(req);
      return sendJson(res, 200, chatAnswer(clean(body.message, 500)));
    }

    // ----- admin -----
    if (pathName.startsWith('/api/admin/')) {
      if (req.method === 'POST' && pathName === '/api/admin/login') {
        if (!authSecret()) return sendJson(res, 503, { error: 'Admin password সেট করা হয়নি। Render-এ ADMIN_PASSWORD env var সেট করুন।' });
        if (rateLimited('login:' + ip, 15, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'অনেকবার ভুল চেষ্টা, ১০ মিনিট পরে আবার করুন' });
        const body = await readBody(req);
        const email = clean(body.email, 160).toLowerCase();
        let user = null, okLogin = false;
        if (email) {
          user = state.adminUsers.find(u => u.email === email && u.active !== false) || null;
          if (user) okLogin = verifyHash(body.password, user.passwordHash);
          else if (state.settings.adminEmail && email === String(state.settings.adminEmail).toLowerCase()) {
            okLogin = passwordOk(body.password); user = null;
          }
        } else okLogin = passwordOk(body.password);
        if (!okLogin) return sendJson(res, 401, { error: email ? 'ভুল email বা password' : 'ভুল password' });
        if (user) { user.lastLoginAt = new Date().toISOString(); await persistCollection('adminUsers'); }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
          'Set-Cookie': 'ug_admin=' + encodeURIComponent(sessionToken(user)) + '; HttpOnly; Path=/; Max-Age=604800; SameSite=Lax' });
        return res.end(JSON.stringify({ ok: true, role: user ? 'admin' : 'owner',
          email: user ? user.email : (state.settings.adminEmail || '') }));
      }
      if (req.method === 'GET' && pathName === '/api/admin/me') {
        const me = currentAdmin(req);
        return sendJson(res, 200, { admin: !!me, configured: !!authSecret(),
          role: me ? me.role : null, name: me ? me.name : '', email: me ? me.email : '' });
      }
      const me = currentAdmin(req);
      if (!me) return sendJson(res, 401, { error: 'Admin login দরকার' });
      const ownerOnly = () => me.role === 'owner' ? null
        : sendJson(res, 403, { error: 'এটা শুধু Owner করতে পারবেন' });
      if (req.method === 'GET' && pathName === '/api/admin/account') {
        return sendJson(res, 200, { role: me.role, name: me.name, email: me.email,
          ownerEmail: state.settings.adminEmail || '', passwordMasked: '••••••••',
          ownerPasswordChangedAt: state.settings.adminPasswordChangedAt || '',
          ownerPasswordSource: state.settings.adminPasswordHash ? 'panel' : 'render',
          users: me.role === 'owner' ? state.adminUsers.map(publicAdminUser) : [] });
      }
      const usersMatch = pathName.match(/^\/api\/admin\/users(?:\/([^/]+)(\/reset-password)?)?$/);
      if (usersMatch) {
        const denied = ownerOnly(); if (denied) return denied;
        const uid = usersMatch[1] ? decodeURIComponent(usersMatch[1]) : null;
        if (req.method === 'GET' && !uid) return sendJson(res, 200, state.adminUsers.map(publicAdminUser));
        const body = await readBody(req);
        if (req.method === 'POST' && !uid) {
          const email = clean(body.email, 160).toLowerCase();
          if (!validEmail(email)) return sendJson(res, 400, { error: 'সঠিক email দিন' });
          if (state.adminUsers.some(u => u.email === email) ||
              email === String(state.settings.adminEmail || '').toLowerCase())
            return sendJson(res, 400, { error: 'এই email দিয়ে আগেই account আছে' });
          if (String(body.password || '').length < 8)
            return sendJson(res, 400, { error: 'Password কমপক্ষে 8 অক্ষরের দিন' });
          const now = new Date().toISOString();
          const user = { id: 'u-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
            name: clean(body.name, 80), email, passwordHash: hashPassword(body.password),
            active: body.active !== false, createdAt: now, passwordChangedAt: now, lastLoginAt: '' };
          state.adminUsers.push(user);
          await persistCollection('adminUsers');
          return sendJson(res, 201, publicAdminUser(user));
        }
        const user = state.adminUsers.find(u => u.id === uid);
        if (!user) return sendJson(res, 404, { error: 'User পাওয়া যায়নি' });
        if (req.method === 'POST' && usersMatch[2]) {
          if (String(body.password || '').length < 8)
            return sendJson(res, 400, { error: 'Password কমপক্ষে 8 অক্ষরের দিন' });
          user.passwordHash = hashPassword(body.password);
          user.passwordChangedAt = new Date().toISOString();
          await persistCollection('adminUsers');
          return sendJson(res, 200, publicAdminUser(user));
        }
        if (req.method === 'PUT' && !usersMatch[2]) {
          if (body.name != null) user.name = clean(body.name, 80);
          if (body.email != null) {
            const email = clean(body.email, 160).toLowerCase();
            if (!validEmail(email)) return sendJson(res, 400, { error: 'সঠিক email দিন' });
            if (state.adminUsers.some(u => u.email === email && u.id !== uid))
              return sendJson(res, 400, { error: 'এই email দিয়ে আগেই account আছে' });
            user.email = email;
          }
          if (body.active != null) user.active = !!body.active;
          await persistCollection('adminUsers');
          return sendJson(res, 200, publicAdminUser(user));
        }
        if (req.method === 'DELETE' && !usersMatch[2]) {
          state.adminUsers = state.adminUsers.filter(u => u.id !== uid);
          await persistCollection('adminUsers');
          return sendJson(res, 200, { ok: true });
        }
        return sendJson(res, 404, { error: 'পাওয়া যায়নি' });
      }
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
        const TRACKING_KEYS = ['fbPixelId','ga4Id','gtmId','tiktokPixelId','metaCapiToken','clearMetaCapiToken','metaTestEventCode'];
        if (me.role !== 'owner' && TRACKING_KEYS.some(k => body[k] != null && body[k] !== '')) {
          const denied = ownerOnly(); if (denied) return denied;
        }
        const s = state.settings;
        const numField = (k) => { if (body[k] != null) s[k] = Math.max(0, Math.round(num(body[k]) || 0)); };
        const strField = (k, max) => { if (body[k] != null) s[k] = clean(body[k], max || 300); };
        const boolField = (k) => { if (body[k] != null) s[k] = !!body[k]; };
        numField('deliveryCharge'); numField('freeDeliveryMin');
        ['phone','whatsapp','announcement','deliveryAreas','shopName','address','adminEmail',
         'parentOrg','parentOrgLine','heroHeadline','heroSubtext','featuredCategoriesTitle','topSellingTitle','bkashNumber','bkashInstructions','seoTitle','seoDescription','linkTreeTitle','linkTreeTagline',
         'metaTestEventCode'].forEach(k => strField(k, k === 'heroSubtext' || k === 'bkashInstructions' ? 1000 : 300));
        ['shopOpen','showTopSelling','showOffers','showCourse','showReviews','showBlog',
         'codEnabled','bkashEnabled','chatEnabled'].forEach(boolField);
        ['orderBtnText','addCartText','buyNowText','whatsappBtnText','callBtnText','checkoutBtnText',
         'chatName'].forEach(k => strField(k, 80));
        strField('chatGreeting', 500);
        for (const k of ['facebookUrl','tiktokUrl','instagramUrl','websiteUrl']) {
          if (body[k] != null) {
            const v = clean(body[k], 300);
            if (v && !/^https:\/\//.test(v)) return sendJson(res, 400, { error: 'লিংক https:// দিয়ে শুরু হতে হবে' });
            s[k] = v;
          }
        }
        if (body.englishFont != null) {
          if (!['Inter', 'Plus Jakarta Sans'].includes(body.englishFont))
            return sendJson(res, 400, { error: 'Font ঠিক নেই' });
          s.englishFont = body.englishFont;
        }
        if (body.baseFontSize != null)
          s.baseFontSize = Math.min(20, Math.max(15, Math.round(num(body.baseFontSize) || 17)));
        for (const k of ['logoUrl', 'faviconUrl']) {
          if (body[k] != null) {
            const v = clean(body[k], 400000);
            if (v && !v.startsWith('/seed/') && v !== '/logo.png' && !/^https:\/\//.test(v) && !v.startsWith('data:image/'))
              return sendJson(res, 400, { error: 'ছবির লিংক ঠিক নেই' });
            s[k] = v;
          }
        }
        if (body.checkoutColor != null) {
          const v = clean(body.checkoutColor, 20);
          if (v && !/^#[0-9a-fA-F]{6}$/.test(v)) return sendJson(res, 400, { error: 'রঙের কোড ঠিক নেই' });
          s.checkoutColor = v;
        }
        if (body.chatQuickAnswers != null) {
          if (!Array.isArray(body.chatQuickAnswers)) return sendJson(res, 400, { error: 'Quick answer তথ্য ঠিক নেই' });
          s.chatQuickAnswers = body.chatQuickAnswers.slice(0, 12)
            .map(q => ({ q: clean(q.q, 200), a: clean(q.a, 1000) })).filter(q => q.q && q.a);
        }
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
        const denied = ownerOnly(); if (denied) return denied;
        const body = await readBody(req);
        if (!passwordOk(body.currentPassword)) return sendJson(res, 401, { error: 'বর্তমান password ঠিক নেই' });
        const next = String(body.newPassword || '');
        if (next.length < 8) return sendJson(res, 400, { error: 'নতুন password কমপক্ষে 8 অক্ষরের দিন' });
        state.settings.adminPasswordHash = hashPassword(next);
        state.settings.adminPasswordChangedAt = new Date().toISOString();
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


// ---------- SEO: robots, sitemap, dynamic meta/schema (Google indexing) ----------
const escHtml = v => String(v == null ? '' : v).replace(/[&<>"]/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function siteBase(req) {
  const fromSettings = clean(state.settings.websiteUrl, 300).replace(/\/$/, '');
  if (/^https:\/\//.test(fromSettings)) return fromSettings;
  const host = (req && req.headers && req.headers.host) || 'uniqueghoor.onrender.com';
  return 'https://' + host;
}
function productStartPrice(p) {
  const ps = (p.sizes || []).map(x => x.price).filter(x => x > 0);
  return ps.length ? Math.min(...ps) : 0;
}
const SEO_CACHE = '20261222batch6';
const DEFAULT_SEO_TITLE = 'Unique Ghoor | সাভারে কেক অর্ডার — Birthday Cake Home Delivery in Savar';
const DEFAULT_SEO_DESC = 'Unique Ghoor সাভারের কেকের দোকান — জন্মদিনের কাস্টম কেক, চকলেট, ভ্যানিলা, রেড ভেলভেট, রসমালাই ও স্লাইস কেক। হাফ পাউন্ড ৳200, ১ পাউন্ড ৳400, ২ পাউন্ড ৳800। সাভারে হোম ডেলিভারি, ক্যাশ অন ডেলিভারি। Roisul Group Of Industry-এর প্রতিষ্ঠান।';
function intlPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '880' + d.slice(1);
  return d ? '+' + d : '';
}
function waLink(v, text) {
  const d = intlPhone(v).replace('+', '');
  return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '');
}
function absUrl(base, src) {
  if (!src) return base + '/logo.png';
  if (/^https:\/\//.test(src)) return src;
  if (src.startsWith('/')) return base + src;
  return base + '/logo.png'; // data: images are not shareable URLs
}
function productImage(p) {
  const m = (p.media || []).find(x => x.type === 'image');
  return m ? m.src : '';
}
function productUrl(base, p) { return base + '/product/' + encodeURIComponent(p.id); }
function blogUrl(base, b) { return base + '/blog/' + encodeURIComponent(b.id); }
function parentOrgSchema(st) {
  return { '@type': 'Organization', name: st.parentOrg || 'Roisul Group Of Industry',
    founder: { '@type': 'Person', name: 'Roisul Islam' } };
}
function bakerySchema(req) {
  const st = state.settings, base = siteBase(req);
  const img = absUrl(base, st.logoUrl);
  const sameAs = [st.facebookUrl, st.tiktokUrl, st.instagramUrl].filter(u => /^https:\/\//.test(u || ''));
  return { '@type': 'Bakery', '@id': base + '/#bakery',
    name: st.shopName || 'Unique Ghoor', url: base + '/', logo: img, image: img,
    description: st.seoDescription || DEFAULT_SEO_DESC,
    telephone: intlPhone(st.phone), priceRange: '৳80-৳800', currenciesAccepted: 'BDT',
    paymentAccepted: st.codEnabled === false ? 'bKash' : 'Cash on Delivery',
    address: { '@type': 'PostalAddress', addressLocality: 'Savar', addressRegion: 'Dhaka', addressCountry: 'BD' },
    areaServed: [{ '@type': 'City', name: 'Savar' }, { '@type': 'City', name: 'Dhaka' }],
    contactPoint: { '@type': 'ContactPoint', telephone: intlPhone(st.phone),
      contactType: 'sales', areaServed: 'BD', availableLanguage: ['bn', 'en'] },
    parentOrganization: parentOrgSchema(st), sameAs };
}
function productSchema(req, x) {
  const st = state.settings, base = siteBase(req);
  const prices = (x.sizes || []).map(z => z.price).filter(v => v > 0);
  const offers = prices.length > 1
    ? { '@type': 'AggregateOffer', url: productUrl(base, x), priceCurrency: 'BDT',
        lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length,
        availability: 'https://schema.org/InStock' }
    : { '@type': 'Offer', url: productUrl(base, x), priceCurrency: 'BDT',
        price: prices[0] || 0, availability: 'https://schema.org/InStock' };
  return { '@type': 'Product', '@id': productUrl(base, x) + '#product', name: x.name,
    description: clean(x.description, 500), category: x.category || 'Cake',
    image: absUrl(base, productImage(x)), sku: x.id,
    brand: { '@type': 'Brand', name: st.shopName || 'Unique Ghoor' }, offers };
}
function faqItems() {
  const st = state.settings;
  return [
    { q: 'Unique Ghoor কোথায় ডেলিভারি দেয়?',
      a: (st.deliveryAreas || 'সাভার ও আশেপাশের এলাকা') + ' — বাসায় হোম ডেলিভারি দেওয়া হয়।' },
    { q: 'কেকের দাম কত?',
      a: 'সব পাউন্ড কেকের দাম একই: হাফ পাউন্ড ৳200, ১ পাউন্ড ৳400, ২ পাউন্ড ৳800। কেক স্লাইস ৳80।' },
    { q: 'কাস্টম জন্মদিনের কেক কত আগে অর্ডার করতে হবে?',
      a: 'কাস্টম কেকের অর্ডার অন্তত ১ দিন আগে দিন, তাহলে পছন্দের ডিজাইন আর কেকের উপর লেখা ঠিকমতো করা যায়।' },
    { q: 'টাকা কীভাবে দিতে হবে?',
      a: 'ক্যাশ অন ডেলিভারি — কেক হাতে পেয়ে টাকা দিন।' },
    { q: 'কীভাবে অর্ডার করবো?',
      a: 'ওয়েবসাইট থেকে অর্ডার করুন, অথবা কল করুন ' + (st.phone || '01796114166') +
         ', WhatsApp করুন ' + (st.whatsapp || '01313849857') + '।' }
  ];
}
function seoHeadHtml(req) {
  const st = state.settings, base = siteBase(req);
  const shop = st.shopName || 'Unique Ghoor';
  const title = st.seoTitle || DEFAULT_SEO_TITLE;
  const desc = st.seoDescription || DEFAULT_SEO_DESC;
  const img = absUrl(base, st.logoUrl);
  const graph = [
    bakerySchema(req),
    { '@type': 'WebSite', '@id': base + '/#website', url: base + '/', name: shop,
      inLanguage: 'bn-BD', publisher: { '@id': base + '/#bakery' },
      potentialAction: { '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: base + '/?q={search_term_string}' },
        'query-input': 'required name=search_term_string' } },
    { '@type': 'WebPage', '@id': base + '/#webpage', url: base + '/', name: title,
      description: desc, inLanguage: 'bn-BD', isPartOf: { '@id': base + '/#website' },
      about: { '@id': base + '/#bakery' } },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: shop, item: base + '/' } ] },
    { '@type': 'FAQPage', mainEntity: faqItems().map(f => ({ '@type': 'Question', name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ...state.products.filter(x => x.available && productStartPrice(x) > 0)
      .map(x => productSchema(req, x))
  ];
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  return `<meta name="description" content="${escHtml(desc)}">
<meta name="keywords" content="Unique Ghoor, সাভারে কেক, cake shop Savar, birthday cake Savar, জন্মদিনের কেক, chocolate cake, চকলেট কেক, vanilla cake, red velvet cake, rosmalai cake, cake home delivery Savar, কেক হোম ডেলিভারি, Roisul Group Of Industry">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="theme-color" content="${escHtml(st.primaryColor || '#14532d')}">
<meta name="geo.placename" content="Savar, Dhaka, Bangladesh">
<meta name="geo.region" content="BD">
<link rel="canonical" href="${base}/">
<link rel="alternate" hreflang="bn-BD" href="${base}/">
<link rel="alternate" hreflang="x-default" href="${base}/">
<meta property="og:type" content="website">
<meta property="og:locale" content="bn_BD">
<meta property="og:site_name" content="${escHtml(shop + ' — ' + (st.parentOrg || 'Roisul Group Of Industry'))}">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(desc)}">
<meta property="og:url" content="${base}/">
<meta property="og:image" content="${escHtml(img)}">
<meta property="og:image:alt" content="${escHtml(shop + ' logo — সাভারে কেক অর্ডার')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(title)}">
<meta name="twitter:description" content="${escHtml(desc)}">
<meta name="twitter:image" content="${escHtml(img)}">
<meta name="twitter:image:alt" content="${escHtml(shop + ' logo')}">
<script type="application/ld+json">${ld}</script>`;
}
function seoProductsHtml(req) {
  const base = siteBase(req);
  const items = state.products.filter(x => x.available).map(x => {
    const price = productStartPrice(x);
    const sizes = (x.sizes || []).filter(z => z.price > 0)
      .map(z => escHtml(z.label) + ' ৳' + z.price).join(', ');
    return `<li><a href="/product/${encodeURIComponent(x.id)}">${escHtml(x.name)}</a>` +
      (price ? ` — ৳${price} থেকে` : '') + (sizes ? ` (${sizes})` : '') +
      (x.description ? `। ${escHtml(clean(x.description, 160))}` : '') + '</li>';
  }).join('\n        ');
  const posts = state.blogs.filter(b => b.status === 'published')
    .map(b => `<li><a href="/blog/${encodeURIComponent(b.id)}">${escHtml(b.title)}</a></li>`).join('\n        ');
  return (items ? `<h3>আমাদের কেক ও দাম</h3>\n      <ul>\n        ${items}\n      </ul>` : '') +
    (posts ? `\n      <h3>কেক নিয়ে লেখা</h3>\n      <ul>\n        ${posts}\n      </ul>` : '');
}
function serveRobots(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  res.end('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ' + siteBase(req) + '/sitemap.xml\n');
}
function serveSitemap(req, res) {
  const base = siteBase(req);
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: base + '/', pri: '1.0', freq: 'daily', mod: today },
    { loc: base + '/link-tree', pri: '0.9', freq: 'weekly', mod: today }
  ];
  for (const x of state.products.filter(y => y.available))
    urls.push({ loc: productUrl(base, x), pri: '0.9', freq: 'weekly',
      mod: String(x.updatedAt || today).slice(0, 10) });
  for (const b of state.blogs.filter(y => y.status === 'published'))
    urls.push({ loc: blogUrl(base, b), pri: '0.6', freq: 'monthly',
      mod: String(b.updatedAt || b.createdAt || today).slice(0, 10) });
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${escHtml(u.loc)}</loc><lastmod>${u.mod}</lastmod>` +
      `<changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join('\n') +
    '\n</urlset>\n';
  res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  res.end(xml);
}
function serveIndex(req, res) {
  let html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const st = state.settings;
  const title = st.seoTitle || DEFAULT_SEO_TITLE;
  html = html.replace(/<title>[^<]*<\/title>/, '<title>' + escHtml(title) + '</title>');
  html = html.replace('<!--SEO-INJECT-->', seoHeadHtml(req));
  html = html.replace('<!--SEO-PRODUCTS-->', seoProductsHtml(req));
  html = html.replace('<!--SEO-FAQ-->', faqItems().map(f =>
    `<details class="faq-item"><summary>${escHtml(f.q)}</summary><p>${escHtml(f.a)}</p></details>`).join('\n      '));
  html = html.split('<!--PARENT-ORG-->').join(escHtml(st.parentOrgLine ||
    'Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান'));
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(html);
}

// ---------- indexable product + blog pages (server-rendered for Google) ----------
function seoPageShell(req, o) {
  const st = state.settings, base = siteBase(req);
  const shop = st.shopName || 'Unique Ghoor';
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': o.graph }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(o.title)}</title>
<meta name="description" content="${escHtml(o.desc)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="theme-color" content="${escHtml(st.primaryColor || '#14532d')}">
<meta name="geo.placename" content="Savar, Dhaka, Bangladesh">
<link rel="canonical" href="${escHtml(o.canonical)}">
<meta property="og:type" content="${escHtml(o.ogType || 'website')}">
<meta property="og:locale" content="bn_BD">
<meta property="og:site_name" content="${escHtml(shop + ' — ' + (st.parentOrg || 'Roisul Group Of Industry'))}">
<meta property="og:title" content="${escHtml(o.title)}">
<meta property="og:description" content="${escHtml(o.desc)}">
<meta property="og:url" content="${escHtml(o.canonical)}">
<meta property="og:image" content="${escHtml(o.image)}">
<meta property="og:image:alt" content="${escHtml(o.imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(o.title)}">
<meta name="twitter:description" content="${escHtml(o.desc)}">
<meta name="twitter:image" content="${escHtml(o.image)}">
<link rel="icon" href="${escHtml(st.faviconUrl || '/logo.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css?v=${SEO_CACHE}">
<script type="application/ld+json">${ld}</script>
</head>
<body>
<header class="seo-head"><div class="wrap seo-head-in">
  <a class="logo" href="/" aria-label="${escHtml(shop)}"><img src="${escHtml(st.logoUrl || '/logo.png')}" alt="${escHtml(shop)} logo"></a>
  <a class="brand" href="/">${escHtml(shop)}<small>কেক অর্ডার · সাভার</small></a>
  <nav class="seo-head-links"><a href="/#shop">সব কেক</a><a href="/link-tree">Link Tree</a><a href="tel:${escHtml(st.phone || '')}">কল করুন</a></nav>
</div></header>
<main class="wrap seo-page">
${o.body}
</main>
<footer><div class="wrap">
  <div class="foot-top">
    <div class="foot-brand"><img src="${escHtml(st.logoUrl || '/logo.png')}" alt="${escHtml(shop)} logo">
      <p>সাভারে কেক অর্ডার ও হোম ডেলিভারি।</p>
      <p class="parent-org">${escHtml(st.parentOrgLine || 'Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান')}</p></div>
    <div><h4>যোগাযোগ</h4>
      <p>কল<br><a href="tel:${escHtml(st.phone || '')}">${escHtml(st.phone || '')}</a><br>WhatsApp<br><a href="${escHtml(waLink(st.whatsapp || st.phone))}" target="_blank" rel="noopener">${escHtml(st.whatsapp || '')}</a></p>
      <p>ডেলিভারি এলাকা<br>${escHtml(st.deliveryAreas || 'সাভার ও আশেপাশের এলাকা')}</p></div>
    <div><h4>আমাদের কেক</h4><div class="foot-social">
      ${state.products.filter(x => x.available).map(x =>
        `<a class="social-btn" href="/product/${encodeURIComponent(x.id)}">${escHtml(x.name)}</a>`).join('\n      ')}
      <a class="social-btn" href="/link-tree">Link Tree</a>
    </div></div>
  </div>
  <div class="copy">© ${escHtml(shop)} · সাভার</div>
</div></footer>
</body>
</html>`;
}
function serveProductPage(req, res, id) {
  const st = state.settings, base = siteBase(req);
  const p = state.products.find(x => x.id === id && x.available);
  if (!p) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>কেক পাওয়া যায়নি | Unique Ghoor</title><meta name="robots" content="noindex"></head><body><p>এই কেকটি এখন পাওয়া যাচ্ছে না। <a href="/#shop">সব কেক দেখুন</a></p></body></html>');
  }
  const shop = st.shopName || 'Unique Ghoor';
  const canonical = productUrl(base, p);
  const price = productStartPrice(p);
  const sizes = (p.sizes || []).filter(z => z.price > 0);
  const sizeText = sizes.map(z => z.label + ' ৳' + z.price).join(', ');
  const title = p.name + (price ? ' ৳' + price + ' থেকে' : '') + ' | সাভারে কেক অর্ডার — ' + shop;
  const desc = clean((p.description || p.name) + ' ' + sizeText +
    '। সাভারে হোম ডেলিভারি, ক্যাশ অন ডেলিভারি। অর্ডার: কল ' + (st.phone || '') +
    ', WhatsApp ' + (st.whatsapp || '') + '। ' + shop + ', ' +
    (st.parentOrg || 'Roisul Group Of Industry') + '-এর প্রতিষ্ঠান।', 320);
  const img = absUrl(base, productImage(p));
  const graph = [bakerySchema(req), productSchema(req, p),
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: shop, item: base + '/' },
      { '@type': 'ListItem', position: 2, name: 'সব কেক', item: base + '/#shop' },
      { '@type': 'ListItem', position: 3, name: p.name, item: canonical } ] }];
  const media = (p.media || []).filter(m => m.type === 'image');
  const gallery = (media.length ? media : [{ src: '/seed/birthday.svg' }]).map((m, i) =>
    `<img src="${escHtml(m.src.startsWith('data:') ? '/seed/birthday.svg' : m.src)}" alt="${escHtml(p.name + ' — ' + shop + ', সাভার')}"${i ? ' loading="lazy"' : ''}>`).join('\n      ');
  const others = state.products.filter(x => x.available && x.id !== p.id);
  const body = `<nav class="seo-crumb" aria-label="breadcrumb"><a href="/">হোম</a> › <a href="/#shop">সব কেক</a> › <span>${escHtml(p.name)}</span></nav>
  <article class="seo-product">
    <div class="seo-gallery">${gallery}</div>
    <div class="seo-info">
      <p class="eyebrow">${escHtml(p.category || 'কেক')} · সাভার</p>
      <h1>${escHtml(p.name)}</h1>
      <p class="seo-price">${price ? '৳' + price + ' থেকে' : 'দাম জানতে কল করুন'}</p>
      <p>${escHtml(p.description || '')}</p>
      ${sizes.length ? `<h2>সাইজ ও দাম</h2><ul class="seo-sizes">${sizes.map(z =>
        `<li><span>${escHtml(z.label)}</span><b>৳${z.price}</b>${z.regularPrice && z.regularPrice > z.price ? `<s>৳${z.regularPrice}</s>` : ''}</li>`).join('')}</ul>` : ''}
      ${(p.flavours || []).length ? `<p>ফ্লেভার: ${escHtml(p.flavours.join(', '))}</p>` : ''}
      <p>সাভারে হোম ডেলিভারি, ক্যাশ অন ডেলিভারি। কাস্টম কেকের অর্ডার অন্তত ১ দিন আগে দিন।</p>
      <div class="seo-cta">
        <a class="btn btn-dark" href="/#product=${encodeURIComponent(p.id)}">অর্ডার করুন</a>
        <a class="btn btn-green" href="${escHtml(waLink(st.whatsapp || st.phone, 'আসসালামু আলাইকুম, ' + p.name + ' অর্ডার করতে চাই'))}" target="_blank" rel="noopener">WhatsApp-এ অর্ডার</a>
        <a class="btn btn-outline" href="tel:${escHtml(st.phone || '')}">কল করুন ${escHtml(st.phone || '')}</a>
      </div>
    </div>
  </article>
  ${others.length ? `<section class="seo-others"><h2>আরো কেক</h2><ul>${others.map(x =>
    `<li><a href="/product/${encodeURIComponent(x.id)}">${escHtml(x.name)}</a> — ৳${productStartPrice(x)} থেকে</li>`).join('')}</ul></section>` : ''}`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(seoPageShell(req, { title, desc, canonical, image: img,
    imageAlt: p.name + ' — ' + shop + ', সাভার', ogType: 'product', graph, body }));
}
function serveBlogPage(req, res, id) {
  const st = state.settings, base = siteBase(req);
  const b = state.blogs.find(x => x.id === id && x.status === 'published');
  if (!b) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>লেখা পাওয়া যায়নি | Unique Ghoor</title><meta name="robots" content="noindex"></head><body><p>এই লেখাটি পাওয়া যাচ্ছে না। <a href="/">হোমে ফিরুন</a></p></body></html>');
  }
  const shop = st.shopName || 'Unique Ghoor';
  const canonical = blogUrl(base, b);
  const title = b.title + ' | ' + shop + ' — সাভারে কেক';
  const desc = clean(b.body || b.title, 300);
  const img = absUrl(base, b.cover);
  const graph = [bakerySchema(req),
    { '@type': 'BlogPosting', headline: b.title, description: desc, image: img,
      url: canonical, inLanguage: 'bn-BD',
      datePublished: b.createdAt || undefined, dateModified: b.updatedAt || b.createdAt || undefined,
      author: { '@type': 'Organization', name: shop },
      publisher: { '@id': base + '/#bakery' } },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: shop, item: base + '/' },
      { '@type': 'ListItem', position: 2, name: b.title, item: canonical } ] }];
  const paras = String(b.body || '').split(/\n+/).filter(Boolean)
    .map(t => `<p>${escHtml(t)}</p>`).join('\n      ');
  const body = `<nav class="seo-crumb" aria-label="breadcrumb"><a href="/">হোম</a> › <span>${escHtml(b.title)}</span></nav>
  <article class="seo-blog">
    <h1>${escHtml(b.title)}</h1>
    ${b.cover && !b.cover.startsWith('data:') ? `<img class="seo-blog-cover" src="${escHtml(b.cover)}" alt="${escHtml(b.title)}">` : ''}
    ${paras}
    <p><a class="btn btn-dark" href="/#shop">কেক অর্ডার করুন</a></p>
  </article>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(seoPageShell(req, { title, desc, canonical, image: img,
    imageAlt: b.title, ogType: 'article', graph, body }));
}

// ---------- Link Tree page (separate page, logo + all links) ----------
const LT_ICONS = {
  web: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/></svg>',
  fb: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5z"/></svg>',
  tt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 3c.4 2.2 1.8 3.6 4 3.9v3c-1.6 0-3-.5-4-1.3v6.6a5.9 5.9 0 1 1-5.9-5.9c.3 0 .7 0 1 .1v3.1a2.8 2.8 0 1 0 1.9 2.7V3h3z"/></svg>',
  ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2z"/></svg>',
  call: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.5 2.9.7a2 2 0 0 1 1.6 1.9z"/></svg>',
  arrow: '<svg class="lt-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m9 5 7 7-7 7"/></svg>' };
function serveLinkTree(req, res) {
  const st = state.settings, base = siteBase(req);
  const shop = st.shopName || 'Unique Ghoor';
  const title = (st.linkTreeTitle || 'Link Tree') + ' | ' + shop;
  const tagline = st.linkTreeTagline || 'কেক অর্ডার, ভিডিও আর অফার — যেখান থেকে খুশি ঘুরে আসুন';
  const logo = st.logoUrl || '/logo.png';
  const favicon = st.faviconUrl || '/logo.png';
  const phone = st.phone || '';
  const whatsapp = st.whatsapp || st.phone || '';
  let wa = String(whatsapp).replace(/\D/g, ''); if (wa.startsWith('0')) wa = '880' + wa.slice(1);
  const web = (st.websiteUrl || (base + '/')).replace(/\/?$/, '/') + '#shop';
  const btn = (cls, href, icon, label, sub, ext) => href
    ? `<a class="lt-btn ${cls}" href="${escHtml(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${icon}<span>${escHtml(label)}${sub ? `<small>${escHtml(sub)}</small>` : ''}</span>${LT_ICONS.arrow}</a>` : '';
  const font = ['Inter', 'Plus Jakarta Sans'].includes(st.englishFont) ? st.englishFont : 'Inter';
  const html = `<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<meta name="description" content="${escHtml(shop + ' — ' + tagline + '। ' + (st.parentOrgLine || 'Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান'))}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${base}/link-tree">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${escHtml(shop)}">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(tagline)}">
<meta property="og:url" content="${base}/link-tree">
<meta property="og:image" content="${escHtml(/^https:\/\//.test(logo) ? logo : base + '/logo.png')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(title)}">
<meta name="twitter:description" content="${escHtml(tagline)}">
<meta name="theme-color" content="${escHtml(st.primaryColor || '#14532d')}">
<link rel="icon" href="${escHtml(favicon)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css?v=20261222batch6">
<style>body{font-family:"${font}","Hind Siliguri",system-ui,-apple-system,"Segoe UI","Noto Sans Bengali",sans-serif;font-size:${Math.min(20, Math.max(15, Number(st.baseFontSize) || 17))}px}</style>
</head>
<body>
<main class="lt-page">
  <div class="lt-wrap">
    <a href="/" aria-label="${escHtml(shop)} ওয়েবসাইট"><img class="lt-logo" src="${escHtml(logo)}" alt="${escHtml(shop)} logo"></a>
    <h1>${escHtml(shop)} — সব লিংক এক জায়গায়</h1>
    <p class="lt-tagline">${escHtml(tagline)}</p>
    <p class="lt-parent">${escHtml(st.parentOrgLine || 'Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান')}</p>
    <div class="linktree-card">
      ${btn('lt-web', web, LT_ICONS.web, 'Website-এ কেক অর্ডার করুন', 'সব কেক, দাম ও অর্ডার এখানেই', false)}
      ${btn('lt-fb', st.facebookUrl, LT_ICONS.fb, 'Facebook পেজ', 'ছবি, অফার ও আপডেট', true)}
      ${btn('lt-tt', st.tiktokUrl, LT_ICONS.tt, 'TikTok', 'কেকের ভিডিও দেখুন', true)}
      ${btn('lt-ig', st.instagramUrl, LT_ICONS.ig, 'Instagram', 'ছবি ও স্টোরি', true)}
      ${whatsapp ? btn('lt-wa', 'https://wa.me/' + wa + '?text=' + encodeURIComponent('আসসালামু আলাইকুম, কেক অর্ডার করতে চাই'), LT_ICONS.wa, 'WhatsApp-এ অর্ডার', whatsapp, true) : ''}
      ${phone ? btn('lt-call', 'tel:' + phone.replace(/\s/g, ''), LT_ICONS.call, 'কল করুন', phone, false) : ''}
    </div>
    <a class="lt-back" href="/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>ওয়েবসাইটে ফিরুন</a>
    <p class="lt-foot">© ${escHtml(shop)} · সাভার</p>
  </div>
</main>
</body>
</html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(html);
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/robots.txt') return serveRobots(req, res);
  if (p === '/google07bd7745365af63b.html') { // Google Search Console verification — keep permanently
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('google-site-verification: google07bd7745365af63b.html');
  }
  if (p === '/links') { res.writeHead(301, { Location: '/link-tree' }); return res.end(); }
  if (p === '/link-tree' || p === '/link-tree/') return serveLinkTree(req, res);
  if (p === '/sitemap.xml') return serveSitemap(req, res);
  if (p.startsWith('/product/')) return serveProductPage(req, res, decodeURIComponent(p.slice(9).replace(/\/$/, '')));
  if (p.startsWith('/blog/')) return serveBlogPage(req, res, decodeURIComponent(p.slice(6).replace(/\/$/, '')));
  if (p === '/' || p === '/index.html') return serveIndex(req, res);
  if (p === '/admin') p = '/admin.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('পাওয়া যায়নি');
  }
  const ext = path.extname(file).toLowerCase();
  const versioned = url.searchParams.has('v');
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache'
      : versioned ? 'public, max-age=31536000, immutable'
      : 'public, max-age=604800' });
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
module.exports = { server, initStore, seoHeadHtml, seoProductsHtml, buildCapiPayload, sendCapiPurchase, couponDiscount, hashPassword, chatAnswer, relatedProducts, _state: () => state };
