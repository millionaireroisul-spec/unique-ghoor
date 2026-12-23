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
const MAX_VIDEO_UPLOAD = 80 * 1024 * 1024; // direct course-video upload limit (admin route only)
const STATUSES = ['new', 'hold', 'confirmed', 'making', 'delivered', 'cancelled'];
// Order review flow: Review (new/hold) -> Confirm (confirmed/making) -> Complete (delivered).
const STATUS_TRANSITIONS = {
  new: ['new', 'hold', 'confirmed', 'cancelled'],
  hold: ['hold', 'new', 'confirmed', 'cancelled'],
  confirmed: ['confirmed', 'making', 'delivered', 'cancelled'],
  making: ['making', 'delivered', 'cancelled'],
  delivered: ['delivered'],
  cancelled: ['cancelled']
};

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
const DEFAULT_COURSE = {
  title: 'কেক বানানোর রেকর্ডেড ভিডিও কোর্স',
  subtitle: 'ঘরে বসে নিজের গতিতে শিখুন — ভিডিও দেখে ধাপে ধাপে কেক বানান',
  description: 'এই কোর্সে রেকর্ডেড ভিডিওতে ধাপে ধাপে কেক বানানো শেখানো হবে — স্পঞ্জ তৈরি, ক্রিম বানানো, ফ্রস্টিং আর ডেকোরেশন। ভর্তি হয়ে পেমেন্ট নিশ্চিত হলে আপনার মোবাইল নম্বর আর password দিয়ে login করে সব ভিডিও দেখতে পারবেন, নিজের সময়মতো বারবার।',
  image: '/seed/course.svg', previewVideoUrl: '',
  price: 3500, comparePrice: null, active: true, recordedEnabled: true,
  learn: ['নরম স্পঞ্জ কেক বানানো', 'হুইপড ক্রিম ও ফ্রস্টিং', 'কেক ডেকোরেশন ও পাইপিং', 'জন্মদিনের কেক সাজানো'],
  lessons: [
    { id: 'lesson-1', title: 'কোর্স পরিচিতি ও প্রয়োজনীয় জিনিসপত্র', description: '', videoUrl: '', videos: [], freePreview: true },
    { id: 'lesson-2', title: 'স্পঞ্জ কেক বানানো', description: '', videoUrl: '', videos: [], freePreview: false },
    { id: 'lesson-3', title: 'ক্রিম বানানো ও ফ্রস্টিং', description: '', videoUrl: '', videos: [], freePreview: false },
    { id: 'lesson-4', title: 'ডেকোরেশন ও পাইপিং', description: '', videoUrl: '', videos: [], freePreview: false }
  ],
  // Offline at-home weekly class. OFF until owner sets day/time/seats/address in admin.
  // Exact address/instructions are private: only approved offline students ever see them.
  offline: { enabled: false, day: '', time: '', duration: '', totalClasses: 0, seatLimit: 0,
    startDate: '', area: 'সাভার', address: '', instructions: '', price: 3500,
    description: '', includeVideos: false },
  updatedAt: ''
};
let state = { products: [], orders: [], settings: { ...DEFAULT_SETTINGS }, categories: [], coupons: [], reviews: [], blogs: [], adminUsers: [],
  course: JSON.parse(JSON.stringify(DEFAULT_COURSE)), enrollments: [], courseMedia: [] };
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
    await pool.query(`CREATE TABLE IF NOT EXISTS unique_ghoor_course_media (id text PRIMARY KEY, content bytea NOT NULL)`);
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
    for (const row of cols.rows) if (['categories', 'coupons', 'reviews', 'blogs', 'adminUsers', 'enrollments', 'courseMedia'].includes(row.name)) state[row.name] = row.data || [];
    const courseRow = cols.rows.find(r => r.name === 'course');
    if (courseRow && courseRow.data) state.course = { ...JSON.parse(JSON.stringify(DEFAULT_COURSE)), ...courseRow.data };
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
        state.enrollments = raw.enrollments || [];
        state.courseMedia = raw.courseMedia || [];
        if (raw.course) state.course = { ...JSON.parse(JSON.stringify(DEFAULT_COURSE)), ...raw.course };
      } catch (e) { console.error('data file read failed, starting fresh', e.message); }
    }
    migrateWhatsappNumber();
    state.products.push(...missingSeeds(state.products));
    if (!state.categories.length) state.categories = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES));
    persistLocal();
  }
  state.course = normalizeCourse(state.course);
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
// Raw binary body (direct course-video upload only; larger limit than JSON routes).
function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = []; let failed = false;
    req.on('data', c => {
      if (failed) return;
      size += c.length;
      if (size > limit) {
        failed = true;
        reject(Object.assign(new Error('ভিডিও ফাইল অনেক বড় — সর্বোচ্চ 80MB পর্যন্ত সরাসরি upload করা যাবে। বড় ভিডিও YouTube-এ Unlisted করে লিংক দিন।'), { code: 413 }));
        req.destroy(); return;
      }
      chunks.push(c);
    });
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on('error', e => { if (!failed) reject(e); });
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

// ---------- recorded-video course ----------
function courseBkashNumber() { return clean(state.settings.bkashNumber, 20) || state.settings.phone || '01796114166'; }
const OFFLINE_DAYS = ['শনিবার', 'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার'];
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
// Lesson videos: [{id,title,kind:'link'|'upload',url,mediaId,filename,contentType,size}]
// Old single videoUrl lessons normalize into a one-video list; videoUrl stays
// synced to the first link video for backward compatibility.
function normalizeVideos(lesson) {
  let videos = Array.isArray(lesson.videos) ? lesson.videos : [];
  videos = videos.filter(v => v && (v.kind === 'upload' ? v.mediaId : v.url)).map(v => ({
    id: clean(v.id, 60) || 'vid-' + crypto.randomBytes(4).toString('hex'),
    title: clean(v.title, 160) || 'ভিডিও',
    kind: v.kind === 'upload' ? 'upload' : 'link',
    url: v.kind === 'upload' ? '' : clean(v.url, 500),
    mediaId: v.kind === 'upload' ? clean(v.mediaId, 80) : '',
    filename: clean(v.filename, 200), contentType: clean(v.contentType, 60),
    size: Math.max(0, Math.round(num(v.size) || 0)) }));
  if (!videos.length && lesson.videoUrl)
    videos = [{ id: 'vid-legacy-' + clean(lesson.id, 40), title: clean(lesson.title, 160) || 'ভিডিও',
      kind: 'link', url: clean(lesson.videoUrl, 500), mediaId: '', filename: '', contentType: '', size: 0 }];
  return videos;
}
function normalizeCourse(c) {
  const out = { ...JSON.parse(JSON.stringify(DEFAULT_COURSE)), ...(c || {}) };
  out.offline = { ...JSON.parse(JSON.stringify(DEFAULT_COURSE.offline)), ...((c && c.offline) || {}) };
  out.lessons = (Array.isArray(out.lessons) ? out.lessons : []).map(l => {
    const videos = normalizeVideos(l || {});
    const firstLink = videos.find(v => v.kind === 'link');
    return { id: clean(l && l.id, 60) || 'lesson-' + crypto.randomBytes(3).toString('hex'),
      title: clean(l && l.title, 160), description: clean(l && l.description, 1000),
      freePreview: !!(l && l.freePreview), videos, videoUrl: firstLink ? firstLink.url : '' };
  });
  return out;
}
function offlineSeatsTaken() {
  return state.enrollments.filter(e => e.mode === 'offline' && ['pending', 'approved'].includes(e.status)).length;
}
function offlinePublic() {
  const o = state.course.offline || {};
  if (!o.enabled) return { enabled: false };
  const taken = offlineSeatsTaken();
  const seatLimit = Math.max(0, Math.round(num(o.seatLimit) || 0));
  return { enabled: true, day: o.day, time: o.time, duration: o.duration || '',
    totalClasses: Math.max(0, Math.round(num(o.totalClasses) || 0)), seatLimit,
    seatsTaken: taken, seatsLeft: seatLimit ? Math.max(0, seatLimit - taken) : null,
    full: seatLimit > 0 && taken >= seatLimit,
    startDate: o.startDate || '', area: o.area || 'সাভার', price: o.price,
    description: o.description || '', includeVideos: !!o.includeVideos };
  // NOTE: exact address + instructions are deliberately never in the public view.
}
function playableVideo(v) {
  return v.kind === 'upload'
    ? { id: v.id, title: v.title, kind: 'upload', src: '/course/media/' + encodeURIComponent(v.mediaId) }
    : { id: v.id, title: v.title, kind: 'link', src: v.url };
}
function publicCourse() {
  const c = state.course;
  return { title: c.title, subtitle: c.subtitle, description: c.description, image: c.image,
    previewVideoUrl: c.previewVideoUrl || '', price: c.price,
    comparePrice: c.comparePrice && c.comparePrice > c.price ? c.comparePrice : null,
    active: c.active !== false, recordedEnabled: c.recordedEnabled !== false,
    offline: offlinePublic(),
    learn: c.learn || [],
    bkashNumber: courseBkashNumber(),
    lessons: (c.lessons || []).map(l => ({ id: l.id, title: l.title, description: l.description || '',
      freePreview: !!l.freePreview, videoCount: (l.videos || []).length,
      // Only free-preview lessons expose playable videos (incl. uploaded media ids).
      ...(l.freePreview && (l.videos || []).length ? { videos: l.videos.map(playableVideo) } : {}),
      ...(l.freePreview && l.videoUrl ? { videoUrl: l.videoUrl } : {}) })) };
}
function validateCourse(input) {
  const title = clean(input.title, 160);
  if (!title) throw Object.assign(new Error('কোর্সের নাম (title) দিন'), { code: 400 });
  const price = Math.round(num(input.price));
  if (!Number.isFinite(price) || price <= 0) throw Object.assign(new Error('কোর্সের দাম ঠিক করে দিন'), { code: 400 });
  let comparePrice = input.comparePrice == null || input.comparePrice === '' ? null : Math.round(num(input.comparePrice));
  if (!Number.isFinite(comparePrice) || comparePrice <= price) comparePrice = null;
  const image = clean(input.image, 400000) || '/seed/course.svg';
  if (!image.startsWith('/seed/') && !/^https:\/\//.test(image) && !image.startsWith('data:image/'))
    throw Object.assign(new Error('কোর্সের ছবির লিংক ঠিক নেই'), { code: 400 });
  const videoOk = v => !v || /^https:\/\//.test(v);
  const previewVideoUrl = clean(input.previewVideoUrl, 500);
  if (!videoOk(previewVideoUrl)) throw Object.assign(new Error('Preview ভিডিওর লিংক https:// দিয়ে শুরু হতে হবে'), { code: 400 });
  const lessonsIn = Array.isArray(input.lessons) ? input.lessons.slice(0, 60) : [];
  const lessons = [];
  for (const l of lessonsIn) {
    const lt = clean(l.title, 160);
    if (!lt) continue;
    const videosIn = Array.isArray(l.videos) ? l.videos.slice(0, 30)
      : (l.videoUrl ? [{ title: lt, kind: 'link', url: l.videoUrl }] : []);
    const videos = [];
    for (const v of videosIn) {
      const vt = clean(v.title, 160) || lt;
      if (v.kind === 'upload') {
        const mediaId = clean(v.mediaId, 80);
        if (!mediaId)
          throw Object.assign(new Error('"' + vt + '" ভিডিওটি আগে computer থেকে upload করুন, তারপর সেভ করুন'), { code: 400 });
        if (!state.courseMedia.some(m => m.id === mediaId))
          throw Object.assign(new Error('"' + vt + '" আপলোড করা ভিডিওটি পাওয়া যাচ্ছে না — আবার upload করুন'), { code: 400 });
        const meta = state.courseMedia.find(m => m.id === mediaId);
        videos.push({ id: clean(v.id, 60) || 'vid-' + crypto.randomBytes(4).toString('hex'),
          title: vt, kind: 'upload', url: '', mediaId,
          filename: meta.filename, contentType: meta.contentType, size: meta.size });
      } else {
        const url = clean(v.url || v.videoUrl, 500);
        if (!url) continue;
        if (!videoOk(url)) throw Object.assign(new Error('"' + vt + '" ভিডিও লিংক https:// দিয়ে শুরু হতে হবে'), { code: 400 });
        videos.push({ id: clean(v.id, 60) || 'vid-' + crypto.randomBytes(4).toString('hex'),
          title: vt, kind: 'link', url, mediaId: '', filename: '', contentType: '', size: 0 });
      }
    }
    const firstLink = videos.find(v => v.kind === 'link');
    lessons.push({ id: clean(l.id, 60) || 'lesson-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
      title: lt, description: clean(l.description, 1000), videos,
      videoUrl: firstLink ? firstLink.url : '', freePreview: !!l.freePreview });
  }
  // offline at-home class settings
  const oIn = input.offline && typeof input.offline === 'object' ? input.offline
    : (state.course.offline || {});
  const offline = {
    enabled: !!oIn.enabled,
    day: OFFLINE_DAYS.includes(clean(oIn.day, 30)) ? clean(oIn.day, 30) : '',
    time: clean(oIn.time, 60), duration: clean(oIn.duration, 80),
    totalClasses: Math.max(0, Math.min(200, Math.round(num(oIn.totalClasses) || 0))),
    seatLimit: Math.max(0, Math.min(500, Math.round(num(oIn.seatLimit) || 0))),
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(clean(oIn.startDate, 10)) ? clean(oIn.startDate, 10) : '',
    area: clean(oIn.area, 120) || 'সাভার',
    address: clean(oIn.address, 500), instructions: clean(oIn.instructions, 2000),
    price: Math.round(num(oIn.price)) > 0 ? Math.round(num(oIn.price)) : price,
    description: clean(oIn.description, 3000), includeVideos: !!oIn.includeVideos };
  if (offline.enabled && (!offline.day || !offline.time || !offline.seatLimit || !offline.address))
    throw Object.assign(new Error('বাসায় ক্লাস চালু করতে ক্লাসের দিন, সময়, আসন সংখ্যা আর বাসার ঠিকানা দিন (ঠিকানা শুধু approve করা স্টুডেন্টরা দেখবে)'), { code: 400 });
  const recordedEnabled = input.recordedEnabled == null
    ? state.course.recordedEnabled !== false : !!input.recordedEnabled;
  if (input.active !== false && !recordedEnabled && !offline.enabled)
    throw Object.assign(new Error('কমপক্ষে একটা চালু রাখুন — রেকর্ডেড ভিডিও অথবা বাসায় ক্লাস'), { code: 400 });
  return { title, subtitle: clean(input.subtitle, 300), description: clean(input.description, 4000),
    image, previewVideoUrl, price, comparePrice, active: input.active !== false,
    recordedEnabled, offline,
    learn: (Array.isArray(input.learn) ? input.learn : []).map(x => clean(x, 160)).filter(Boolean).slice(0, 20),
    lessons, updatedAt: new Date().toISOString() };
}
// ----- uploaded course media storage (DB bytea / local files, meta in collection) -----
function mediaDir() { return path.join(path.dirname(DATA_FILE), 'course-media'); }
async function saveCourseMedia(meta, buf) {
  if (pool) await pool.query('INSERT INTO unique_ghoor_course_media(id,content) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET content=$2', [meta.id, buf]);
  else { fs.mkdirSync(mediaDir(), { recursive: true }); fs.writeFileSync(path.join(mediaDir(), meta.id), buf); }
  state.courseMedia = state.courseMedia.filter(m => m.id !== meta.id);
  state.courseMedia.push(meta);
  await persistCollection('courseMedia');
}
async function deleteCourseMedia(id) {
  if (pool) await pool.query('DELETE FROM unique_ghoor_course_media WHERE id=$1', [id]);
  else { try { fs.unlinkSync(path.join(mediaDir(), id)); } catch {} }
  state.courseMedia = state.courseMedia.filter(m => m.id !== id);
}
// After a course save, drop uploaded files no lesson references any more
// (removed videos/lessons and abandoned uploads).
async function cleanupCourseMedia() {
  const used = new Set();
  for (const l of state.course.lessons || [])
    for (const v of l.videos || []) if (v.kind === 'upload' && v.mediaId) used.add(v.mediaId);
  let changed = false;
  for (const m of [...state.courseMedia])
    if (!used.has(m.id)) { await deleteCourseMedia(m.id); changed = true; }
  if (changed) await persistCollection('courseMedia');
}
function findMediaLesson(mediaId) {
  for (const l of state.course.lessons || [])
    if ((l.videos || []).some(v => v.kind === 'upload' && v.mediaId === mediaId)) return l;
  return null;
}
function studentHasVideoAccess(enr) {
  if (!enr || enr.status !== 'approved') return false;
  if ((enr.mode || 'recorded') === 'recorded') return true;
  return !!(state.course.offline && state.course.offline.includeVideos);
}
async function serveCourseMedia(req, res, mediaId) {
  const meta = state.courseMedia.find(m => m.id === mediaId);
  if (!meta) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('ভিডিও পাওয়া যায়নি'); }
  const lesson = findMediaLesson(mediaId);
  const allowed = isAdmin(req) || (lesson && lesson.freePreview) ||
    studentHasVideoAccess(currentStudent(req));
  if (!allowed) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('এই ভিডিও শুধু ভর্তি approve করা স্টুডেন্টদের জন্য।');
  }
  const total = meta.size;
  let start = 0, end = total - 1, partial = false;
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      if (m[1] === '' && m[2] !== '') { start = Math.max(0, total - Number(m[2])); }
      else { start = Number(m[1] || 0); if (m[2] !== '') end = Math.min(end, Number(m[2])); }
      if (start > end || start >= total) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + total }); return res.end();
      }
      partial = true;
    }
  }
  const headers = { 'Content-Type': meta.contentType || 'video/mp4',
    'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
    'Cache-Control': 'private, no-store' };
  if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
  res.writeHead(partial ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  if (pool) {
    try {
      const r = await pool.query('SELECT substring(content from $2::int for $3::int) AS chunk FROM unique_ghoor_course_media WHERE id=$1',
        [mediaId, start + 1, end - start + 1]);
      if (!r.rows.length) return res.end();
      return res.end(r.rows[0].chunk);
    } catch (e) { console.error('media read failed', e.message); return res.end(); }
  }
  const file = path.join(mediaDir(), mediaId);
  if (!fs.existsSync(file)) return res.end();
  return fs.createReadStream(file, { start, end }).pipe(res);
}
function studentKey(enr) {
  return crypto.createHash('sha256')
    .update('ug-student|' + (authSecret() || 'course') + '|' + enr.mobile + '|' + enr.passwordHash).digest();
}
function studentToken(enr) {
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  const sig = crypto.createHmac('sha256', studentKey(enr)).update(exp + '.' + enr.mobile).digest('hex');
  return exp + '.' + enr.mobile + '.' + sig;
}
function currentStudent(req) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)ug_student=([^;]+)/);
  if (!m) return null;
  const parts = decodeURIComponent(m[1]).split('.');
  if (parts.length !== 3) return null;
  const [exp, mobile, sig] = parts;
  if (!exp || Number(exp) < Date.now()) return null;
  const enr = state.enrollments.find(e => e.mobile === mobile);
  if (!enr) return null;
  const expect = crypto.createHmac('sha256', studentKey(enr)).update(exp + '.' + mobile).digest('hex');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return enr;
}
function studentView(enr) {
  const approved = enr.status === 'approved';
  const mode = enr.mode || 'recorded';
  const videoAccess = studentHasVideoAccess(enr);
  const o = state.course.offline || {};
  return { name: enr.name, mobile: enr.mobile, status: enr.status, mode,
    courseTitle: state.course.title,
    // Exact home address/instructions: approved offline students only.
    ...(mode === 'offline' && approved ? { offline: { day: o.day, time: o.time,
      duration: o.duration || '', totalClasses: o.totalClasses || 0,
      startDate: o.startDate || '', area: o.area || '', address: o.address || '',
      instructions: o.instructions || '', includeVideos: !!o.includeVideos } } : {}),
    lessons: (state.course.lessons || []).map(l => ({ id: l.id, title: l.title,
      description: l.description || '', freePreview: !!l.freePreview,
      videoCount: (l.videos || []).length,
      ...((videoAccess || l.freePreview) && (l.videos || []).length
        ? { videos: l.videos.map(playableVideo) } : {}),
      ...((videoAccess || l.freePreview) && l.videoUrl ? { videoUrl: l.videoUrl } : {}) })) };
}
function publicEnrollment(e) {
  return { id: e.id, name: e.name, mobile: e.mobile, bkashFrom: e.bkashFrom, trxId: e.trxId,
    amount: e.amount, status: e.status, mode: e.mode || 'recorded',
    createdAt: e.createdAt, updatedAt: e.updatedAt || '' };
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
// ---------- admin order review/detail (batch10) ----------
function orderItemThumb(item) {
  const p = state.products.find(x => x.id === item.productId);
  const img = p && (p.media || []).find(m => m.type === 'image');
  return img ? img.src : '/seed/birthday.svg';
}
function adminOrderView(order) {
  return { ...order, source: order.source || 'Website',
    items: (order.items || []).map(i => ({ ...i, thumb: orderItemThumb(i) })) };
}
function orderHistory(order) {
  const mobile = normalizeMobile(order.mobile) || order.mobile;
  const past = state.orders
    .filter(o => o.id !== order.id && (normalizeMobile(o.mobile) || o.mobile) === mobile)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const delivered = past.filter(o => o.status === 'delivered').length;
  const cancelled = past.filter(o => o.status === 'cancelled').length;
  return { total: past.length, delivered, cancelled,
    risk: cancelled > 0, // honest flag from real history only
    orders: past.map(o => ({ id: o.id, createdAt: o.createdAt, total: o.total,
      status: o.status, items: (o.items || []).reduce((s, i) => s + (i.qty || 0), 0) })) };
}
function auditOrder(order, me, action) {
  order.updatedAt = new Date().toISOString();
  order.updatedBy = (me && (me.email || me.name || me.role)) || 'admin';
  if (!Array.isArray(order.audit)) order.audit = [];
  order.audit.push({ at: order.updatedAt, by: order.updatedBy, action });
  if (order.audit.length > 50) order.audit = order.audit.slice(-50);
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
    const c = state.course, o = c.offline || {};
    let reply = c.title + '। ';
    if (c.recordedEnabled !== false)
      reply += 'রেকর্ডেড ভিডিওতে ঘরে বসে শেখা যাবে, দাম ' + c.price + ' টাকা। ';
    if (o.enabled)
      reply += 'আমাদের বাসায় এসেও শেখা যাবে — সপ্তাহে একদিন, প্রতি ' + o.day + ' ' + o.time +
        ', দাম ' + o.price + ' টাকা। ';
    reply += 'ভর্তি হতে ওয়েবসাইটের Course পেজে যান (/course): bKash-এ টাকা পাঠিয়ে TrxID দিন, ' +
      'আমরা পেমেন্ট চেক করে approve করলেই আপনার মোবাইল নম্বর + password দিয়ে login করে সব তথ্য দেখতে পারবেন। ' +
      'প্রশ্ন থাকলে WhatsApp করুন।';
    return { reply, whatsapp: wa };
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
        payment: payMethod,
        trxId: payMethod === 'bKash' ? clean(body.trxId, 40).toUpperCase().replace(/\s+/g, '') : '',
        source: 'Website', status: 'new', createdAt: new Date().toISOString()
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

    // ----- recorded-video course (public + student) -----
    if (req.method === 'GET' && pathName === '/api/course') return sendJson(res, 200, publicCourse());
    if (req.method === 'POST' && pathName === '/api/course/enroll') {
      if (rateLimited('enroll:' + ip, 10, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'অনেকবার চেষ্টা হয়েছে, একটু পরে আবার করুন' });
      if (state.course.active === false) return sendJson(res, 400, { error: 'কোর্সে ভর্তি এখন বন্ধ আছে। WhatsApp-এ খবর নিন।' });
      const body = await readBody(req);
      const mode = body.mode === 'offline' ? 'offline' : 'recorded';
      const off = state.course.offline || {};
      if (mode === 'recorded' && state.course.recordedEnabled === false)
        return sendJson(res, 400, { error: 'রেকর্ডেড ভিডিও কোর্সে ভর্তি এখন বন্ধ আছে।' });
      if (mode === 'offline' && !off.enabled)
        return sendJson(res, 400, { error: 'বাসায় এসে শেখার ক্লাসে ভর্তি এখন বন্ধ আছে।' });
      if (mode === 'offline' && off.seatLimit > 0 && offlineSeatsTaken() >= off.seatLimit)
        return sendJson(res, 400, { error: 'দুঃখিত, বাসায় ক্লাসের সব আসন ভরে গেছে। পরের ব্যাচের খবর পেতে WhatsApp করুন।' });
      const name = clean(body.name, 100);
      const mobile = normalizeMobile(body.mobile);
      const bkashFrom = normalizeMobile(body.bkashFrom);
      const trxId = clean(body.trxId, 40).toUpperCase().replace(/\s+/g, '');
      const password = String(body.password || '');
      if (!name) return sendJson(res, 400, { error: 'আপনার নাম দিন' });
      if (!mobile) return sendJson(res, 400, { error: 'সঠিক মোবাইল নম্বর দিন (01 দিয়ে শুরু, ১১ ডিজিট) — এই নম্বর দিয়েই login করবেন' });
      if (password.length < 6) return sendJson(res, 400, { error: 'Password কমপক্ষে 6 অক্ষরের দিন — login-এর সময় লাগবে, মনে রাখুন' });
      if (!bkashFrom) return sendJson(res, 400, { error: 'যে bKash নম্বর থেকে টাকা পাঠিয়েছেন সেটা ঠিক করে দিন' });
      if (!/^[A-Z0-9]{6,30}$/.test(trxId)) return sendJson(res, 400, { error: 'bKash TrxID ঠিক করে দিন (টাকা পাঠানোর পর SMS/app-এ পাবেন)' });
      if (state.enrollments.some(e => e.trxId === trxId))
        return sendJson(res, 400, { error: 'এই TrxID দিয়ে আগেই ভর্তি করা হয়েছে। সমস্যা হলে WhatsApp করুন।' });
      const existing = state.enrollments.find(e => e.mobile === mobile);
      if (existing && existing.status === 'approved')
        return sendJson(res, 400, { error: 'এই মোবাইল নম্বরে কোর্স আগেই চালু আছে — login করুন।' });
      if (existing && existing.status === 'pending')
        return sendJson(res, 400, { error: 'এই মোবাইল নম্বরে ভর্তি আগেই জমা হয়েছে, পেমেন্ট চেক হচ্ছে। login করে অবস্থা দেখুন।' });
      const now = new Date().toISOString();
      const enr = existing || { id: 'enr-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), createdAt: now };
      Object.assign(enr, { name, mobile, bkashFrom, trxId, mode,
        amount: mode === 'offline' ? (off.price || state.course.price) : state.course.price,
        passwordHash: hashPassword(password), status: 'pending', updatedAt: now });
      if (!existing) state.enrollments.unshift(enr);
      await persistCollection('enrollments');
      res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': 'ug_student=' + encodeURIComponent(studentToken(enr)) + '; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax' });
      return res.end(JSON.stringify({ ok: true, status: 'pending', amount: enr.amount,
        message: mode === 'offline'
          ? 'ভর্তি জমা হয়েছে। আমরা bKash পেমেন্ট চেক করে approve করলেই আপনার আসন নিশ্চিত হবে। তখন মোবাইল নম্বর আর password দিয়ে login করে ক্লাসের দিন, সময় আর বাসার ঠিকানা দেখতে পারবেন।'
          : 'ভর্তি জমা হয়েছে। আমরা bKash পেমেন্ট চেক করে approve করলেই কোর্স চালু হয়ে যাবে। তখন আপনার মোবাইল নম্বর আর password দিয়ে login করে ভিডিও দেখতে পারবেন।' }));
    }
    if (req.method === 'POST' && pathName === '/api/course/login') {
      if (rateLimited('student-login:' + ip, 15, 10 * 60 * 1000)) return sendJson(res, 429, { error: 'অনেকবার ভুল চেষ্টা, ১০ মিনিট পরে আবার করুন' });
      const body = await readBody(req);
      const mobile = normalizeMobile(body.mobile);
      const enr = mobile ? state.enrollments.find(e => e.mobile === mobile) : null;
      if (!enr || !verifyHash(body.password, enr.passwordHash))
        return sendJson(res, 401, { error: 'মোবাইল নম্বর বা password ঠিক নেই' });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': 'ug_student=' + encodeURIComponent(studentToken(enr)) + '; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax' });
      return res.end(JSON.stringify({ ok: true, ...studentView(enr) }));
    }
    if (req.method === 'POST' && pathName === '/api/course/logout') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'ug_student=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax' });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (req.method === 'GET' && pathName === '/api/course/me') {
      const enr = currentStudent(req);
      if (!enr) return sendJson(res, 401, { error: 'Login দরকার' });
      return sendJson(res, 200, studentView(enr));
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
          pendingOrders: state.orders.filter(o => ['new', 'hold'].includes(o.status)).length,
          totalSales: state.orders.filter(o => ['confirmed', 'making', 'delivered'].includes(o.status)).reduce((s, o) => s + o.total, 0),
          productCount: state.products.length,
          pendingEnrollments: state.enrollments.filter(e => e.status === 'pending').length,
          approvedStudents: state.enrollments.filter(e => e.status === 'approved').length,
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
      const adminOrderItems = pathName.match(/^\/api\/admin\/orders\/([^/]+)\/items$/);
      if (adminOrderItems && req.method === 'PUT') {
        const order = state.orders.find(o => o.id === decodeURIComponent(adminOrderItems[1]));
        if (!order) return sendJson(res, 404, { error: 'অর্ডার পাওয়া যায়নি' });
        if (['delivered', 'cancelled'].includes(order.status))
          return sendJson(res, 400, { error: 'এই অর্ডার শেষ/বাতিল হয়ে গেছে, আর বদলানো যাবে না' });
        const body = await readBody(req);
        const itemsIn = Array.isArray(body.items) ? body.items : [];
        if (!itemsIn.length) return sendJson(res, 400, { error: 'অর্ডারে অন্তত একটা কেক থাকতে হবে' });
        const items = []; let subtotal = 0;
        for (const it of itemsIn.slice(0, 20)) {
          const p = state.products.find(x => x.id === it.productId);
          if (!p) return sendJson(res, 400, { error: 'একটি প্রোডাক্ট আর নেই, পেজ রিফ্রেশ করুন' });
          const size = p.sizes.find(s => s.label === it.sizeLabel);
          if (!size || size.price <= 0) return sendJson(res, 400, { error: p.name + ' — এই সাইজের দাম ঠিক নেই' });
          const qty = Math.min(20, Math.max(1, Math.round(num(it.qty) || 1)));
          const lineTotal = size.price * qty; // server price only, never client price
          subtotal += lineTotal;
          items.push({ productId: p.id, name: p.name, sizeLabel: size.label, price: size.price, qty, lineTotal,
            flavour: clean(it.flavour, 60), cakeMessage: clean(it.cakeMessage, 120) });
        }
        let discount = 0;
        if (order.couponCode) {
          const coupon = findCoupon(order.couponCode);
          if (coupon) { const out = couponDiscount(coupon, subtotal); discount = out.error ? 0 : out.discount; }
        }
        order.items = items;
        order.subtotal = subtotal;
        order.discount = discount;
        if (body.deliveryCharge != null)
          order.deliveryCharge = Math.min(10000, Math.max(0, Math.round(num(body.deliveryCharge) || 0)));
        order.total = Math.max(0, subtotal - discount) + (Number(order.deliveryCharge) || 0);
        auditOrder(order, me, 'items-edited');
        await persistOrder(order);
        return sendJson(res, 200, { order: adminOrderView(order), history: orderHistory(order) });
      }
      const adminOrder = pathName.match(/^\/api\/admin\/orders\/([^/]+)$/);
      if (adminOrder && req.method === 'GET') {
        const order = state.orders.find(o => o.id === decodeURIComponent(adminOrder[1]));
        if (!order) return sendJson(res, 404, { error: 'অর্ডার পাওয়া যায়নি' });
        return sendJson(res, 200, { order: adminOrderView(order), history: orderHistory(order) });
      }
      if (adminOrder && req.method === 'PUT') {
        const order = state.orders.find(o => o.id === decodeURIComponent(adminOrder[1]));
        if (!order) return sendJson(res, 404, { error: 'অর্ডার পাওয়া যায়নি' });
        const body = await readBody(req);
        if (!STATUSES.includes(body.status)) return sendJson(res, 400, { error: 'ভুল status' });
        const allowed = STATUS_TRANSITIONS[order.status] || [order.status];
        if (!allowed.includes(body.status))
          return sendJson(res, 400, { error: 'এই অর্ডার এখন এই অবস্থায় নেওয়া যাবে না' });
        order.status = body.status;
        auditOrder(order, me, 'status:' + body.status);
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
      // course: content + enrollments (owner + admin/worker)
      if (req.method === 'GET' && pathName === '/api/admin/course')
        return sendJson(res, 200, { course: state.course, bkashNumber: courseBkashNumber(),
          maxVideoUploadMb: Math.round(MAX_VIDEO_UPLOAD / 1024 / 1024),
          offlineSeats: { taken: offlineSeatsTaken(),
            limit: (state.course.offline && state.course.offline.seatLimit) || 0 },
          enrollments: state.enrollments.map(publicEnrollment) });
      if (req.method === 'PUT' && pathName === '/api/admin/course') {
        try { state.course = validateCourse(await readBody(req)); }
        catch (e) { return sendJson(res, e.code || 500, { error: e.message }); }
        await persistCollection('course');
        await cleanupCourseMedia();
        return sendJson(res, 200, { course: state.course });
      }
      // direct lesson-video upload from computer (raw file body, progress in admin UI)
      if (req.method === 'POST' && pathName === '/api/admin/course/media') {
        const filename = clean(url.searchParams.get('filename') || 'video.mp4', 200);
        const ext = path.extname(filename).toLowerCase();
        const contentType = VIDEO_TYPES[ext];
        if (!contentType)
          return sendJson(res, 400, { error: 'শুধু MP4, WebM বা MOV ভিডিও upload করা যাবে। অন্য ফরম্যাট হলে YouTube-এ Unlisted করে লিংক দিন।' });
        let buf;
        try { buf = await readRawBody(req, MAX_VIDEO_UPLOAD); }
        catch (e) { return sendJson(res, e.code || 500, { error: e.message }); }
        if (!buf.length) return sendJson(res, 400, { error: 'ভিডিও ফাইলটি খালি — আবার বেছে upload করুন' });
        // sniff real container so a renamed non-video cannot be stored
        const isWebm = buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
        const isMp4Mov = buf.length > 8 && buf.toString('ascii', 4, 8) === 'ftyp';
        if ((ext === '.webm' && !isWebm) || (ext !== '.webm' && !isMp4Mov))
          return sendJson(res, 400, { error: 'ফাইলটি আসল ভিডিও মনে হচ্ছে না — MP4/WebM/MOV ভিডিও ফাইল বেছে দিন' });
        const meta = { id: 'media-' + Date.now().toString(36) + crypto.randomBytes(6).toString('hex'),
          filename, contentType, size: buf.length, createdAt: new Date().toISOString() };
        await saveCourseMedia(meta, buf);
        return sendJson(res, 201, { ok: true, media: meta,
          message: 'ভিডিও upload হয়েছে — এখন কোর্স সেভ করুন, তাহলেই স্টুডেন্টরা দেখতে পারবে' });
      }
      const mediaDelMatch = pathName.match(/^\/api\/admin\/course\/media\/([^/]+)$/);
      if (mediaDelMatch && req.method === 'DELETE') {
        const id = decodeURIComponent(mediaDelMatch[1]);
        await deleteCourseMedia(id);
        await persistCollection('courseMedia');
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === 'GET' && pathName === '/api/admin/enrollments') {
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const status = url.searchParams.get('status');
        const modeF = url.searchParams.get('mode');
        let list = state.enrollments;
        if (status) list = list.filter(e => e.status === status);
        if (modeF === 'offline' || modeF === 'recorded')
          list = list.filter(e => (e.mode || 'recorded') === modeF);
        if (q) list = list.filter(e => (e.name + ' ' + e.mobile + ' ' + e.trxId).toLowerCase().includes(q));
        return sendJson(res, 200, list.map(publicEnrollment));
      }
      const enrMatch = pathName.match(/^\/api\/admin\/enrollments\/([^/]+)$/);
      if (enrMatch && req.method === 'PUT') {
        const enr = state.enrollments.find(e => e.id === decodeURIComponent(enrMatch[1]));
        if (!enr) return sendJson(res, 404, { error: 'ভর্তির তথ্য পাওয়া যায়নি' });
        const body = await readBody(req);
        if (!['pending', 'approved', 'rejected', 'revoked'].includes(body.status))
          return sendJson(res, 400, { error: 'ভুল status' });
        enr.status = body.status;
        enr.updatedAt = new Date().toISOString();
        enr.reviewedBy = me.email || me.role;
        await persistCollection('enrollments');
        return sendJson(res, 200, publicEnrollment(enr));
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
const SEO_CACHE = '20261222batch10';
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
  res.end('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /course/my\nDisallow: /course/login\n\nSitemap: ' + siteBase(req) + '/sitemap.xml\n');
}
function serveSitemap(req, res) {
  const base = siteBase(req);
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: base + '/', pri: '1.0', freq: 'daily', mod: today },
    { loc: base + '/link-tree', pri: '0.9', freq: 'weekly', mod: today }
  ];
  if (state.course.active !== false)
    urls.push({ loc: base + '/course', pri: '0.9', freq: 'weekly',
      mod: String(state.course.updatedAt || today).slice(0, 10) });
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
<meta name="robots" content="${escHtml(o.robots || 'index,follow,max-image-preview:large,max-snippet:-1')}">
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
  <nav class="seo-head-links"><a href="/#shop">সব কেক</a><a href="/course">কেক কোর্স</a><a href="/link-tree">Link Tree</a><a href="tel:${escHtml(st.phone || '')}">কল করুন</a></nav>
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
      <a class="social-btn" href="/course">কেক কোর্স</a>
      <a class="social-btn" href="/link-tree">Link Tree</a>
    </div></div>
  </div>
  <div class="copy">© ${escHtml(shop)} · সাভার</div>
</div></footer>
${o.script || ''}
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

// ---------- recorded-video course pages ----------
function videoEmbedHtml(src, title) {
  if (!src) return '';
  let m;
  let embed = '';
  if ((m = src.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/)))
    embed = 'https://www.youtube.com/embed/' + m[1];
  else if ((m = src.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/)))
    embed = 'https://www.tiktok.com/embed/v2/' + m[1];
  else if (/facebook\.com|fb\.watch/.test(src))
    embed = 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(src) + '&show_text=false';
  if (embed) return `<div class="course-video"><iframe src="${escHtml(embed)}" title="${escHtml(title || 'ভিডিও')}" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  if (/\.(mp4|webm|mov)($|\?)/i.test(src) || src.startsWith('/course/media/'))
    return `<div class="course-video"><video controls preload="metadata" playsinline src="${escHtml(src)}"></video></div>`;
  return `<p><a class="btn btn-outline" href="${escHtml(src)}" target="_blank" rel="noopener">ভিডিও দেখুন</a></p>`;
}
function courseTrackingScript() {
  const st = state.settings;
  const ids = { fb: st.fbPixelId || '', ga4: st.ga4Id || '', gtm: st.gtmId || '', tt: st.tiktokPixelId || '' };
  if (!ids.fb && !ids.ga4 && !ids.gtm && !ids.tt) return '';
  return `<script>
window.__ugTrackIds=${JSON.stringify(ids).replace(/</g, '\\u003c')};
(function(){var ids=window.__ugTrackIds;
function load(src){var e=document.createElement('script');e.async=true;e.src=src;document.head.appendChild(e);}
if(ids.fb){window.fbq=window.fbq||function(){(window.fbq.queue=window.fbq.queue||[]).push(arguments);};
load('https://connect.facebook.net/en_US/fbevents.js');fbq('init',ids.fb);fbq('track','PageView');}
if(ids.gtm){window.dataLayer=window.dataLayer||[];window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
load('https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(ids.gtm));}
if(ids.ga4){window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};
load('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(ids.ga4));gtag('js',new Date());gtag('config',ids.ga4);}
if(ids.tt){window.ttq=window.ttq||[];load('https://analytics.tiktok.com/i18n/pixel/events.js?sdkid='+encodeURIComponent(ids.tt)+'&lib=ttq');ttq.push(['page']);}
window.ugPurchase=function(value,id){try{
if(window.fbq)fbq('track','Purchase',{currency:'BDT',value:value,content_ids:['cake-course'],content_type:'product'},{eventID:id});
if(window.gtag)gtag('event','purchase',{currency:'BDT',value:value,transaction_id:id});
if(window.dataLayer&&ids.gtm)window.dataLayer.push({event:'purchase',currency:'BDT',value:value,transaction_id:id});
if(window.ttq&&window.ttq.push)ttq.push(['track','CompletePayment',{currency:'BDT',value:value,content_id:'cake-course',content_type:'product'}]);
}catch(e){}};
})();
</script>`;
}
const COURSE_FORM_SCRIPT = `<script>
(function(){
function post(url,data){return fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
.then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||'সমস্যা হয়েছে');return d;});});}
var ef=document.getElementById('enrollForm');
if(ef)ef.addEventListener('submit',function(e){e.preventDefault();
var fd=new FormData(ef),btn=ef.querySelector('button[type=submit]'),box=document.getElementById('enrollMsg');
btn.disabled=true;box.innerHTML='';
post('/api/course/enroll',{name:fd.get('name'),mobile:fd.get('mobile'),password:fd.get('password'),
mode:fd.get('mode')||'recorded',
bkashFrom:fd.get('bkashFrom'),trxId:fd.get('trxId')}).then(function(d){
if(window.ugPurchase)ugPurchase(d.amount,'course-'+String(fd.get('trxId')||'').toUpperCase());
box.innerHTML='<div class="course-ok">'+d.message+'<br><a href="/course/my">আমার কোর্সে যান</a></div>';
ef.reset();
}).catch(function(err){box.innerHTML='<div class="course-err">'+err.message+'</div>';})
.then(function(){btn.disabled=false;});});
document.querySelectorAll('input[name="mode"]').forEach(function(r){
r.addEventListener('change',function(){
var price=r.getAttribute('data-price');
document.querySelectorAll('[data-enroll-amount]').forEach(function(el){el.textContent='\u09F3'+price;});
});});
var lf=document.getElementById('studentLoginForm');
if(lf)lf.addEventListener('submit',function(e){e.preventDefault();
var fd=new FormData(lf),box=document.getElementById('loginMsg');
post('/api/course/login',{mobile:fd.get('mobile'),password:fd.get('password')})
.then(function(){location.href='/course/my';})
.catch(function(err){box.innerHTML='<div class="course-err">'+err.message+'</div>';});});
var lo=document.getElementById('studentLogout');
if(lo)lo.addEventListener('click',function(){post('/api/course/logout',{}).then(function(){location.href='/course';});});
document.querySelectorAll('[data-lesson-video]').forEach(function(b){
b.addEventListener('click',function(){
var holder=document.getElementById('lessonPlayer');
if(holder)holder.innerHTML=b.getAttribute('data-lesson-video');
document.querySelectorAll('[data-lesson-video]').forEach(function(x){x.classList.remove('active');});
b.classList.add('active');
if(holder)holder.scrollIntoView({behavior:'smooth',block:'start'});});});
})();
</script>`;
function serveCoursePage(req, res) {
  const st = state.settings, base = siteBase(req), c = state.course;
  const shop = st.shopName || 'Unique Ghoor';
  const canonical = base + '/course';
  const title = c.title + ' ৳' + c.price + ' | ' + shop;
  const desc = clean(c.description + ' দাম ৳' + c.price + '। bKash-এ পেমেন্ট করে ভর্তি হোন, approve হলেই login করে সব রেকর্ডেড ভিডিও দেখুন। ' +
    shop + ', ' + (st.parentOrg || 'Roisul Group Of Industry') + '-এর প্রতিষ্ঠান।', 320);
  const img = absUrl(base, c.image && !c.image.startsWith('data:') ? c.image : '/seed/course.svg');
  const graph = [bakerySchema(req),
    { '@type': 'Course', '@id': canonical + '#course', name: c.title, description: clean(c.description, 500),
      url: canonical, inLanguage: 'bn-BD', image: img,
      provider: { '@type': 'Organization', name: shop, url: base + '/',
        parentOrganization: parentOrgSchema(st) },
      hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online',
        courseWorkload: 'PT' + Math.max(1, (c.lessons || []).length) + 'H' },
      offers: { '@type': 'Offer', url: canonical, priceCurrency: 'BDT', price: c.price,
        availability: c.active === false ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock' } },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: shop, item: base + '/' },
      { '@type': 'ListItem', position: 2, name: c.title, item: canonical } ] }];
  const save = c.comparePrice && c.comparePrice > c.price ? c.comparePrice - c.price : 0;
  const bkash = courseBkashNumber();
  const wa = waLink(st.whatsapp || st.phone, 'আসসালামু আলাইকুম, কেক কোর্সে ভর্তি হতে চাই');
  const lessonRows = (c.lessons || []).map((l, i) => `<li class="course-lesson-row">
      <span class="course-lesson-no">${i + 1}</span>
      <span class="course-lesson-main"><b>${escHtml(l.title)}</b>
      ${l.description ? `<small>${escHtml(l.description)}</small>` : ''}
      ${(l.videos || []).length > 1 ? `<small>${l.videos.length}টি ভিডিও</small>` : ''}</span>
      ${l.freePreview ? '<span class="course-free">ফ্রি প্রিভিউ</span>'
        : '<span class="course-lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>লক করা</span>'}
    </li>`).join('');
  const freeLessons = (c.lessons || []).filter(l => l.freePreview && (l.videos || []).length);
  const off = offlinePublic();
  const recordedOn = c.recordedEnabled !== false;
  const offlineOn = !!off.enabled;
  const anyModeOn = recordedOn || offlineOn;
  const defaultMode = recordedOn ? 'recorded' : 'offline';
  const defaultPrice = recordedOn ? c.price : off.price;
  const modeCards = (recordedOn || offlineOn) ? `<section class="course-block"><h2>কিভাবে শিখবেন?</h2>
    <div class="course-modes">
    ${recordedOn ? `<div class="course-mode-card">
      <h3>রেকর্ডেড ভিডিও</h3><p class="course-mode-price">৳${c.price}</p>
      <p>ঘরে বসে নিজের গতিতে ভিডিও দেখে শিখুন। ভর্তি approve হলেই login-এ সব ভিডিও চালু।</p></div>` : ''}
    ${offlineOn ? `<div class="course-mode-card course-mode-offline">
      <h3>বাসায় এসে শেখা</h3><p class="course-mode-price">৳${off.price}</p>
      <ul class="course-offline-facts">
        <li>ক্লাস: প্রতি <b>${escHtml(off.day)}</b>, ${escHtml(off.time)}${off.duration ? ' (' + escHtml(off.duration) + ')' : ''}</li>
        ${off.totalClasses ? `<li>মোট ${off.totalClasses}টি ক্লাস (সপ্তাহে একদিন)</li>` : '<li>সপ্তাহে একদিন ক্লাস</li>'}
        ${off.startDate ? `<li>শুরু: ${escHtml(off.startDate)}</li>` : ''}
        <li>জায়গা: আমাদের বাসা, ${escHtml(off.area)} (সঠিক ঠিকানা ভর্তি approve হলে login-এ দেখবেন)</li>
        <li>${off.full ? '<b class="course-full">সব আসন ভরে গেছে</b>'
          : off.seatsLeft != null ? 'আসন বাকি: <b>' + off.seatsLeft + 'টি</b> (মোট ' + off.seatLimit + 'টি)' : ''}</li>
      </ul>
      ${off.description ? off.description.split('\n').filter(Boolean).map(x => `<p>${escHtml(x)}</p>`).join('') : ''}
    </div>` : ''}
    </div></section>` : '';
  const body = `<nav class="seo-crumb" aria-label="breadcrumb"><a href="/">হোম</a> › <span>কেক কোর্স</span></nav>
  <article class="course-page">
    <div class="course-hero">
      <div>
        <p class="eyebrow">${recordedOn && offlineOn ? 'রেকর্ডেড ভিডিও + বাসায় ক্লাস' : offlineOn ? 'বাসায় এসে শেখার কোর্স' : 'রেকর্ডেড ভিডিও কোর্স'}</p>
        <h1>${escHtml(c.title)}</h1>
        ${c.subtitle ? `<p class="course-subtitle">${escHtml(c.subtitle)}</p>` : ''}
        <p class="course-price">৳${defaultPrice}${recordedOn && save ? ` <s>৳${c.comparePrice}</s> <span class="save-badge">Save ৳${save}</span>` : ''}</p>
        <p>${escHtml(c.description)}</p>
        <div class="seo-cta">
          ${c.active === false || !anyModeOn ? '<span class="course-closed">ভর্তি এখন বন্ধ আছে</span>'
            : '<a class="btn btn-orange" href="#enroll">এখনই ভর্তি হোন</a>'}
          <a class="btn btn-outline" href="/course/login">স্টুডেন্ট login</a>
        </div>
      </div>
      <div class="course-hero-img"><img src="${escHtml(c.image || '/seed/course.svg')}" alt="${escHtml(c.title)}"></div>
    </div>
    ${modeCards}
    ${c.previewVideoUrl ? `<section class="course-block"><h2>কোর্সের প্রিভিউ ভিডিও</h2>${videoEmbedHtml(c.previewVideoUrl, c.title + ' প্রিভিউ')}</section>` : ''}
    ${(c.learn || []).length ? `<section class="course-block"><h2>এই কোর্সে যা শিখবেন</h2>
      <ul class="course-learn">${c.learn.map(x => `<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>${escHtml(x)}</li>`).join('')}</ul></section>` : ''}
    ${recordedOn ? `<section class="course-block"><h2>লেসনগুলো (${(c.lessons || []).length}টি লেসন)</h2>
      <ul class="course-lessons">${lessonRows || '<li>লেসন শীঘ্রই যোগ হবে।</li>'}</ul>
      <p class="course-note">ভর্তি approve হলেই সব ভিডিও আপনার login-এ চালু হয়ে যাবে।</p></section>` : ''}
    ${freeLessons.map(l => `<section class="course-block"><h2>ফ্রি প্রিভিউ: ${escHtml(l.title)}</h2>${l.videos.map(v => (l.videos.length > 1 ? `<h3 class="course-video-title">${escHtml(v.title)}</h3>` : '') + videoEmbedHtml(v.kind === 'upload' ? '/course/media/' + encodeURIComponent(v.mediaId) : v.url, v.title)).join('')}</section>`).join('')}
    ${c.active === false || !anyModeOn ? `<section class="course-block" id="enroll"><h2>ভর্তি এখন বন্ধ</h2>
      <p>আবার চালু হলে এখানেই ভর্তি হতে পারবেন। খবর পেতে <a href="${escHtml(wa)}" target="_blank" rel="noopener">WhatsApp করুন</a>।</p></section>`
    : `<section class="course-block course-enroll" id="enroll"><h2>ভর্তি হোন — <span data-enroll-amount>৳${defaultPrice}</span></h2>
      <ol class="course-steps">
        <li>নিচে বেছে নিন কিভাবে শিখবেন${recordedOn && offlineOn ? ' (রেকর্ডেড ভিডিও / বাসায় এসে)' : ''}।</li>
        <li>bKash <b>Send Money</b> করুন এই নম্বরে: <b class="course-bkash">${escHtml(bkash)}</b> — পরিমাণ <b data-enroll-amount>৳${defaultPrice}</b></li>
        <li>টাকা পাঠানোর পর পাওয়া <b>TrxID</b> নিচের ফর্মে দিন, নিজের মোবাইল নম্বর আর একটা password ঠিক করুন।</li>
        <li>আমরা পেমেন্ট চেক করে <b>approve</b> করলেই কোর্স চালু হবে — রেকর্ডেড হলে login-এ ভিডিও, বাসায় ক্লাস হলে login-এ ক্লাসের দিন আর বাসার ঠিকানা দেখতে পারবেন।</li>
      </ol>
      <form id="enrollForm" class="course-form">
        ${recordedOn && offlineOn ? `<div class="field"><label>কিভাবে শিখবেন?</label>
          <label class="course-mode-radio"><input type="radio" name="mode" value="recorded" data-price="${c.price}" checked>
            <span><b>রেকর্ডেড ভিডিও — ৳${c.price}</b><small>ঘরে বসে ভিডিও দেখে শিখুন</small></span></label>
          <label class="course-mode-radio"><input type="radio" name="mode" value="offline" data-price="${off.price}" ${off.full ? 'disabled' : ''}>
            <span><b>বাসায় এসে শেখা — ৳${off.price}</b><small>প্রতি ${escHtml(off.day)} ${escHtml(off.time)}, ${escHtml(off.area)}${off.full ? ' — সব আসন ভরে গেছে' : off.seatsLeft != null ? ' — আসন বাকি ' + off.seatsLeft + 'টি' : ''}</small></span></label>
        </div>`
        : `<input type="hidden" name="mode" value="${defaultMode}">`}
        <div class="field"><label>আপনার নাম</label><input name="name" required autocomplete="name" placeholder="পুরো নাম"></div>
        <div class="field"><label>মোবাইল নম্বর (login-এর জন্য)</label><input name="mobile" required inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX"></div>
        <div class="field"><label>Password ঠিক করুন (কমপক্ষে 6 অক্ষর, মনে রাখুন)</label><input name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="নিজের password"></div>
        <div class="field"><label>যে bKash নম্বর থেকে টাকা পাঠিয়েছেন</label><input name="bkashFrom" required inputmode="tel" placeholder="01XXXXXXXXX"></div>
        <div class="field"><label>bKash TrxID</label><input name="trxId" required autocomplete="off" placeholder="যেমন: 9HX7K2LMNP"></div>
        <div id="enrollMsg"></div>
        <button class="btn btn-orange btn-block" type="submit">ভর্তি জমা দিন — <span data-enroll-amount>৳${defaultPrice}</span></button>
        <p class="course-note">আগেই ভর্তি হয়েছেন? <a href="/course/login">Login করুন</a> · সমস্যা হলে <a href="${escHtml(wa)}" target="_blank" rel="noopener">WhatsApp করুন ${escHtml(st.whatsapp || '')}</a></p>
      </form></section>`}
  </article>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(seoPageShell(req, { title, desc, canonical, image: img, imageAlt: c.title,
    ogType: 'website', graph, body,
    robots: c.active === false ? 'noindex,follow' : undefined,
    script: courseTrackingScript() + COURSE_FORM_SCRIPT }));
}
function serveCourseLogin(req, res) {
  const st = state.settings, base = siteBase(req), c = state.course;
  const shop = st.shopName || 'Unique Ghoor';
  const wa = waLink(st.whatsapp || st.phone, 'আসসালামু আলাইকুম, কেক কোর্স login নিয়ে সাহায্য চাই');
  const body = `<nav class="seo-crumb" aria-label="breadcrumb"><a href="/">হোম</a> › <a href="/course">কেক কোর্স</a> › <span>Login</span></nav>
  <section class="course-block course-enroll course-login-box">
    <h1 class="course-login-title">স্টুডেন্ট login</h1>
    <p>${escHtml(c.title)} — ভর্তির সময় দেওয়া মোবাইল নম্বর আর password দিন।</p>
    <form id="studentLoginForm" class="course-form">
      <div class="field"><label>মোবাইল নম্বর</label><input name="mobile" required inputmode="tel" autocomplete="username" placeholder="01XXXXXXXXX"></div>
      <div class="field"><label>Password</label><input name="password" type="password" required autocomplete="current-password" placeholder="আপনার password"></div>
      <div id="loginMsg"></div>
      <button class="btn btn-orange btn-block" type="submit">Login করে কোর্সে যান</button>
      <p class="course-note">এখনো ভর্তি হননি? <a href="/course#enroll">ভর্তি হোন</a> · Password ভুলে গেছেন? <a href="${escHtml(wa)}" target="_blank" rel="noopener">WhatsApp করুন</a></p>
    </form>
  </section>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(seoPageShell(req, { title: 'স্টুডেন্ট login | ' + c.title + ' — ' + shop,
    desc: 'কেক কোর্সে login করে রেকর্ডেড ভিডিও দেখুন।', canonical: base + '/course/login',
    image: absUrl(base, '/logo.png'), imageAlt: shop + ' logo', graph: [bakerySchema(req)],
    body, robots: 'noindex,follow', script: COURSE_FORM_SCRIPT }));
}
function serveCourseMy(req, res) {
  const st = state.settings, base = siteBase(req), c = state.course;
  const shop = st.shopName || 'Unique Ghoor';
  const enr = currentStudent(req);
  const wa = waLink(st.whatsapp || st.phone, 'আসসালামু আলাইকুম, কেক কোর্স নিয়ে কথা বলতে চাই');
  let inner;
  if (!enr) {
    inner = `<section class="course-block course-enroll course-login-box">
      <h1 class="course-login-title">আগে login করুন</h1>
      <p>আপনার কোর্স দেখতে মোবাইল নম্বর আর password দিয়ে login করুন।</p>
      <p><a class="btn btn-orange" href="/course/login">Login করুন</a>
      <a class="btn btn-outline" href="/course">কোর্স দেখুন</a></p></section>`;
  } else if (enr.status !== 'approved') {
    const offlineMode = (enr.mode || 'recorded') === 'offline';
    const msg = enr.status === 'pending'
      ? (offlineMode
        ? 'আপনার ভর্তি জমা হয়েছে, bKash পেমেন্ট চেক হচ্ছে। আমরা approve করলেই এখানে ক্লাসের দিন, সময় আর বাসার ঠিকানা দেখতে পারবেন — একটু অপেক্ষা করুন, পরে আবার login করে দেখুন।'
        : 'আপনার ভর্তি জমা হয়েছে, bKash পেমেন্ট চেক হচ্ছে। আমরা approve করলেই এখানে সব ভিডিও চালু হয়ে যাবে — একটু অপেক্ষা করুন, পরে আবার login করে দেখুন।')
      : enr.status === 'rejected'
      ? 'দুঃখিত, আপনার ভর্তি approve হয়নি — পেমেন্ট মেলেনি হতে পারে। TrxID ঠিক আছে কিনা দেখে WhatsApp-এ যোগাযোগ করুন, আমরা ঠিক করে দেবো।'
      : 'আপনার কোর্সের access এখন বন্ধ আছে। কারণ জানতে WhatsApp-এ যোগাযোগ করুন।';
    inner = `<section class="course-block course-enroll">
      <h1 class="course-login-title">আসসালামু আলাইকুম, ${escHtml(enr.name)}</h1>
      <p class="course-status course-status-${escHtml(enr.status)}">${escHtml(msg)}</p>
      <p><a class="btn btn-green" href="${escHtml(wa)}" target="_blank" rel="noopener">WhatsApp করুন</a>
      <button class="btn btn-outline" type="button" id="studentLogout">Logout</button></p></section>`;
  } else {
    const mode = enr.mode || 'recorded';
    const o = c.offline || {};
    const videoAccess = studentHasVideoAccess(enr);
    const lessons = c.lessons || [];
    const playable = [];
    lessons.forEach((l, i) => (l.videos || []).forEach(v => playable.push({ lesson: l, lessonNo: i + 1, video: v })));
    const first = playable[0];
    const videoSrc = v => v.kind === 'upload' ? '/course/media/' + encodeURIComponent(v.mediaId) : v.url;
    const offlineCard = mode === 'offline' ? `<section class="course-block course-offline-my">
      <h2>বাসায় ক্লাসের তথ্য</h2>
      <ul class="course-offline-facts">
        <li>ক্লাস: প্রতি <b>${escHtml(o.day || '')}</b>, ${escHtml(o.time || '')}${o.duration ? ' (' + escHtml(o.duration) + ')' : ''}</li>
        ${o.totalClasses ? `<li>মোট ${o.totalClasses}টি ক্লাস (সপ্তাহে একদিন)</li>` : ''}
        ${o.startDate ? `<li>শুরু: <b>${escHtml(o.startDate)}</b></li>` : ''}
        <li>বাসার ঠিকানা: <b>${escHtml(o.address || '')}</b></li>
      </ul>
      ${o.instructions ? o.instructions.split('\n').filter(Boolean).map(x => `<p>${escHtml(x)}</p>`).join('') : ''}
      <p><a class="btn btn-green" href="${escHtml(wa)}" target="_blank" rel="noopener">WhatsApp করুন</a></p>
    </section>` : '';
    const videosHtml = videoAccess ? `
      <div id="lessonPlayer">${first ? videoEmbedHtml(videoSrc(first.video), first.video.title)
        : '<p class="course-note">ভিডিও শীঘ্রই যোগ হবে।</p>'}</div>
      <h2>সব লেসন (${lessons.length}টি)</h2>
      <div class="course-my-lessons">
      ${lessons.map((l, i) => (l.videos || []).length
        ? l.videos.map((v, vi) => `<button type="button" class="course-my-lesson${first && first.video.id === v.id ? ' active' : ''}" data-lesson-video="${escHtml(videoEmbedHtml(videoSrc(v), v.title))}">
            <span class="course-lesson-no">${i + 1}</span>
            <span class="course-lesson-main"><b>${escHtml(l.videos.length > 1 ? l.title + ' — ' + v.title : l.title)}</b>
            ${l.description && vi === 0 ? `<small>${escHtml(l.description)}</small>` : ''}</span>
            <span class="course-play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>দেখুন</span></button>`).join('')
        : `<div class="course-my-lesson is-soon"><span class="course-lesson-no">${i + 1}</span>
            <span class="course-lesson-main"><b>${escHtml(l.title)}</b><small>ভিডিও শীঘ্রই আসছে</small></span></div>`).join('')}
      </div>` : '';
    inner = `<section class="course-my">
      <p class="eyebrow">আমার কোর্স${mode === 'offline' ? ' — বাসায় ক্লাস' : ' — রেকর্ডেড ভিডিও'}</p>
      <h1 class="course-my-title">${escHtml(c.title)}</h1>
      <p>আসসালামু আলাইকুম, ${escHtml(enr.name)} — ${mode === 'offline'
        ? 'আপনার আসন নিশ্চিত হয়েছে। ক্লাসের দিন বাসায় চলে আসুন।' + (videoAccess ? ' রেকর্ডেড ভিডিওগুলোও নিচে চালু আছে।' : '')
        : 'সব ভিডিও চালু আছে। নিজের গতিতে দেখুন, বারবার দেখতে পারবেন।'}</p>
      ${offlineCard}
      ${videosHtml}
      <p><button class="btn btn-outline" type="button" id="studentLogout">Logout</button>
      <a class="btn btn-green" href="${escHtml(wa)}" target="_blank" rel="noopener">প্রশ্ন থাকলে WhatsApp</a></p>
    </section>`;
  }
  const body = `<nav class="seo-crumb" aria-label="breadcrumb"><a href="/">হোম</a> › <a href="/course">কেক কোর্স</a> › <span>আমার কোর্স</span></nav>${inner}`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(seoPageShell(req, { title: 'আমার কোর্স | ' + c.title + ' — ' + shop,
    desc: 'আপনার কেক কোর্স।', canonical: base + '/course/my',
    image: absUrl(base, '/logo.png'), imageAlt: shop + ' logo', graph: [bakerySchema(req)],
    body, robots: 'noindex,nofollow', script: COURSE_FORM_SCRIPT }));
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
<link rel="stylesheet" href="/styles.css?v=20261222batch10">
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
      ${state.course.active === false ? '' : btn('lt-course', base + '/course', LT_ICONS.web, 'কেক কোর্স — রেকর্ডেড ভিডিও', 'ভর্তি হয়ে ঘরে বসে শিখুন', false)}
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
  if (p.startsWith('/course/media/')) return serveCourseMedia(req, res, decodeURIComponent(p.slice(14).replace(/\/$/, '')));
  if (p === '/course' || p === '/course/') return serveCoursePage(req, res);
  if (p === '/course/login') return serveCourseLogin(req, res);
  if (p === '/course/my') return serveCourseMy(req, res);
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
