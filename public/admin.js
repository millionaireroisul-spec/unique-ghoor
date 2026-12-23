'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const taka = n => '৳' + Number(n || 0).toLocaleString('en-IN');
const STATUS = { new: 'নতুন', hold: 'Hold for review', confirmed: 'কনফার্ম', making: 'বানানো হচ্ছে', delivered: 'ডেলিভারি হয়েছে', cancelled: 'বাতিল' };
const STATUS_EN = { new: 'New · Review', hold: 'Hold for review', confirmed: 'Confirmed', making: 'Making', delivered: 'Delivered', cancelled: 'Rejected / Cancelled' };
let tab = 'dashboard';
let orderQuery = '';
let adminEmail = '', adminRole = '', adminName = '';
let products = [], orders = [], settings = null, editing = null, orderFilter = '';

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2800); }
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'সমস্যা হয়েছে');
  return data;
}

const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
function pwField(label, name, attrs = '') {
  return `<div class="field"><label>${label}</label><div class="pw-wrap">
    <input type="password" name="${name}" ${attrs}>
    <button type="button" class="eye-btn" data-eye aria-label="Password দেখুন/লুকান">${EYE}</button></div></div>`;
}
function bindEyes(scope) {
  (scope || document).querySelectorAll('[data-eye]').forEach(b => b.onclick = () => {
    const inp = b.parentElement.querySelector('input');
    inp.type = inp.type === 'password' ? 'text' : 'password';
    inp.focus();
  });
}
const fmtDate = iso => iso ? new Date(iso).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

async function boot() {
  const me = await api('/api/admin/me').catch(() => ({ admin: false, configured: true }));
  adminEmail = me.email || ''; adminRole = me.role || ''; adminName = me.name || '';
  if (!me.admin) return renderLogin(me.configured);
  if (new URLSearchParams(location.search).get('new') === '1') {
    tab = 'products';
    editing = { id: null, name: '', category: 'জন্মদিনের কেক', description: '', flavours: [], available: true,
      featured: false, sizes: [{ label: '1 পাউন্ড', price: '', regularPrice: '' }], media: [] };
    history.replaceState(null, '', '/admin');
  }
  renderShell();
}
async function doLogout() { await api('/api/admin/logout', { method: 'POST' }); location.reload(); }

function renderLogin(configured) {
  $('#app').innerHTML = `<div class="login-wrap"><div class="card login">
    <img src="/logo.png" alt="Unique Ghoor">
    <h2 style="margin-bottom:8px">Admin Panel</h2>
    <p class="muted">Owner শুধু password দিয়ে, আর অন্য admin-রা email + password দিয়ে login করুন।</p>
    ${configured ? '' : '<div class="err">Admin password সেট করা হয়নি। Render-এ ADMIN_PASSWORD env var সেট করুন, তারপর আবার আসুন।</div>'}
    <form id="loginForm">
      <div class="field"><label>Email (শুধু অন্য admin-দের জন্য, Owner-এর লাগবে না)</label>
        <input type="email" name="email" autocomplete="username" placeholder="you@example.com"></div>
      ${pwField('Password', 'password', 'required autocomplete="current-password"')}
      <div id="loginErr"></div>
      <button class="btn btn-orange btn-block" type="submit" ${configured ? '' : 'disabled'}>Login করুন</button>
    </form></div></div>`;
  bindEyes($('#loginForm'));
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    try {
      const fd = new FormData(e.target);
      const me = await api('/api/admin/login', { method: 'POST',
        body: JSON.stringify({ email: fd.get('email') || '', password: fd.get('password') }) });
      adminEmail = me.email || ''; adminRole = me.role || '';
      if (new URLSearchParams(location.search).get('new') === '1') {
        tab = 'products';
        editing = { id: null, name: '', category: 'জন্মদিনের কেক', description: '', flavours: [], available: true,
          featured: false, sizes: [{ label: '1 পাউন্ড', price: '', regularPrice: '' }], media: [] };
        history.replaceState(null, '', '/admin');
      }
      renderShell();
    } catch (err) { $('#loginErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

const ICONS = {
  theme: '<path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  dashboard: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  products: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  offers: '<path d="M12 3l9 9-9 9-9-9z"/><circle cx="8.5" cy="8.5" r="1.6"/>',
  orders: '<path d="M6 8h15l-1.5 9h-12z"/><path d="M6 8L5 3H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  categories: '<path d="M4 6h16M4 12h10M4 18h13"/>',
  coupons: '<path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a2.5 2.5 0 0 0 0-5z"/><path d="M13 7v2M13 11v2M13 15v2"/>',
  reviews: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  blog: '<path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M10 8h6M10 12h6"/>',
  store: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  shop: '<path d="M4 10l1.5-6h13L20 10"/><path d="M4 10a2.8 2.8 0 0 0 5.6 0 2.8 2.8 0 0 0 5.6 0 2.8 2.8 0 0 0 4.8 2"/><path d="M5.5 13.5V20h13v-6.5"/>',
  course: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l5-5-5-5M15 12H3"/>'
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ''}</svg>`;
const MENU = [
  ['theme', 'Customise theme'], ['dashboard', 'Dashboard'], ['products', 'Products'],
  ['offers', 'Product Offer Manager'], ['orders', 'Orders'], ['categories', 'Categories'],
  ['coupons', 'Coupons'], ['reviews', 'Reviews'], ['blog', 'Blog'], ['course', 'Course'],
  ['store', 'Store, Payment, SEO & Tracking'], ['account', 'Email & Password']
];
function renderShell() {
  $('#app').innerHTML = `
  <div class="shell">
    <div class="side-backdrop" id="sideBackdrop"></div>
    <aside class="sidebar" id="sidebar">
      <div class="side-brand"><span class="mark">${icon('shop')}</span><b>Admin Panel</b></div>
      <nav class="side-nav">
        ${MENU.map(([k, l]) => `<button type="button" class="${tab === k ? 'active' : ''}" data-tab="${k}">${icon(k)}<span>${l}</span></button>`).join('')}
      </nav>
      <div class="side-foot"><nav class="side-nav">
        <a href="/" target="_blank" rel="noopener">${icon('shop')}<span>View shop</span></a>
        <button type="button" id="logoutBtn">${icon('logout')}<span>Logout</span></button>
      </nav></div>
    </aside>
    <div class="main">
      <div class="topbar">
        <button type="button" class="menu-toggle" id="menuToggle" aria-label="মেনু">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
        <b>Unique Ghoor</b>
        <span class="sp">${esc(adminEmail || adminName || 'Admin')}${adminRole && adminEmail ? ' · ' + (adminRole === 'owner' ? 'Owner' : 'Admin') : ''}</span>
      </div>
      <div class="content" id="panel"><p>লোড হচ্ছে…</p></div>
    </div>
  </div>
  <nav class="bottom-nav">
    <button type="button" data-tab="dashboard">${icon('dashboard')}<span>HOME</span></button>
    <button type="button" id="bnMenu">${icon('categories')}<span>MENU</span></button>
    <button type="button" data-tab="orders">${icon('orders')}<span>ORDERS</span></button>
    <button type="button" data-tab="products">${icon('products')}<span>PRODUCTS</span></button>
    <a href="/" target="_blank" rel="noopener">${icon('shop')}<span>SHOP</span></a>
  </nav>`;
  const closeSide = () => { $('#sidebar').classList.remove('open'); $('#sideBackdrop').classList.remove('open'); };
  $('#menuToggle').onclick = () => { $('#sidebar').classList.add('open'); $('#sideBackdrop').classList.add('open'); };
  $('#bnMenu').onclick = $('#menuToggle').onclick;
  $('#sideBackdrop').onclick = closeSide;
  $('#logoutBtn').onclick = doLogout;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    tab = b.dataset.tab; editing = null; closeSide(); renderShell();
  });
  ({ theme: renderTheme, dashboard: renderDashboard, products: renderProducts, offers: renderOffers,
     orders: renderOrders, categories: renderCategories, coupons: renderCoupons, reviews: renderReviews,
     blog: renderBlog, course: renderCourse, store: renderStore, account: renderAccount })[tab]();
  const om = location.hash.match(/^#order=(.+)$/);
  if (om && !document.querySelector('#orderModal')) openOrderDetail(decodeURIComponent(om[1]));
}
window.addEventListener('hashchange', () => {
  const om = location.hash.match(/^#order=(.+)$/);
  if (om && !document.querySelector('#orderModal')) openOrderDetail(decodeURIComponent(om[1]));
});

// ---------- dashboard ----------
async function renderDashboard() {
  const d = await api('/api/admin/dashboard');
  const stat = (ic, val, label) => `<div class="stat">${icon(ic)}<b>${val}</b><span>${label}</span></div>`;
  $('#panel').innerHTML = `<h2>Dashboard</h2>
  <div class="stats">
    ${stat('orders', d.orderCount, 'Total orders')}
    ${stat('theme', d.pendingOrders, 'Pending orders')}
    ${stat('coupons', taka(d.totalSales), 'Sales')}
    ${stat('products', d.productCount, 'Products')}
  </div>
  <div class="latest">
    <div class="latest-head"><h3>Latest orders</h3><button type="button" id="viewAllOrders">View all</button></div>
    ${(d.latestOrders || []).map(o => `<div class="order-row clickable" data-open-order="${esc(o.id)}" role="button" tabindex="0">
      <div class="grow"><b>#${esc(o.id)} · ${esc(o.name)}</b>
      <div class="muted">${esc(o.mobile)} · ${new Date(o.createdAt).toLocaleString('en-GB')}${o.couponCode ? ' · কুপন ' + esc(o.couponCode) : ''}</div></div>
      <div class="amt"><b>${taka(o.total)}</b>
      <span class="pill ${o.status === 'new' ? 'pending' : ''}">${o.status === 'new' ? 'Pending' : esc(STATUS[o.status] || o.status)}</span></div>
    </div>`).join('') || '<p class="muted" style="padding:0 26px 24px">এখনো কোনো অর্ডার নেই।</p>'}
  </div>`;
  $('#viewAllOrders').onclick = () => { tab = 'orders'; renderShell(); };
  bindOpenOrder($('#panel'));
}

// ---------- products ----------
async function renderProducts() {
  if (editing) return renderProductForm();
  products = await api('/api/admin/products');
  $('#panel').innerHTML = `<h2>Products</h2>
    <button type="button" class="btn btn-orange" id="addBtn" style="margin-bottom:16px">+ নতুন প্রোডাক্ট যোগ করুন</button>
    ${products.map(p => `<div class="row-item">
      ${p.media && p.media[0] && p.media[0].type === 'image' ? `<img src="${esc(p.media[0].src)}" alt="">` : '<img src="/seed/birthday.svg" alt="">'}
      <div class="grow"><b>${esc(p.name)}</b> <span class="pill ${p.available ? '' : 'off'}">${p.available ? 'চালু' : 'বন্ধ'}</span>
      ${p.featured ? '<span class="pill">জনপ্রিয়</span>' : ''}
      <div class="muted">${esc(p.category)} • ${p.sizes.map(s => esc(s.label) + ' ' + taka(s.price)).join(' • ')} • ছবি/ভিডিও ${(p.media || []).length}টি</div></div>
      <button type="button" class="btn btn-outline btn-sm" data-edit="${esc(p.id)}">এডিট</button>
      <button type="button" class="btn btn-danger btn-sm" data-del="${esc(p.id)}">ডিলিট</button>
    </div>`).join('') || '<p class="muted">কোনো প্রোডাক্ট নেই।</p>'}`;
  $('#addBtn').onclick = () => {
    editing = { id: null, name: '', category: 'জন্মদিনের কেক', description: '', flavours: [], available: true, featured: false,
      sizes: [{ label: '1 পাউন্ড', price: '', regularPrice: '' }], media: [] };
    renderProductForm();
  };
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    editing = JSON.parse(JSON.stringify(products.find(p => p.id === b.dataset.edit)));
    renderProductForm();
  });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const p = products.find(x => x.id === b.dataset.del);
    if (!confirm('"' + p.name + '" ডিলিট করবেন?')) return;
    await api('/api/admin/products/' + encodeURIComponent(p.id), { method: 'DELETE' });
    toast('ডিলিট হয়েছে'); renderProducts();
  });
}

function renderProductForm() {
  const p = editing;
  $('#panel').innerHTML = `<h2>${p.id ? 'প্রোডাক্ট এডিট' : 'নতুন প্রোডাক্ট'}</h2>
  <form id="prodForm" class="card">
    <div class="field"><label>প্রোডাক্টের নাম *</label><input name="name" required value="${esc(p.name)}" placeholder="যেমন: রেড ভেলভেট কেক"></div>
    <div class="field"><label>ক্যাটাগরি</label><input name="category" list="cats" value="${esc(p.category)}">
      <datalist id="cats"><option>জন্মদিনের কেক</option><option>চকলেট</option><option>ভ্যানিলা</option><option>স্লাইস কেক</option><option>রেড ভেলভেট</option><option>রসমালাই</option><option>কেক কোর্স</option></datalist><div class="muted">নতুন ক্যাটাগরি চাইলে নিজে লিখে দিন, ওয়েবসাইটে নিজে নিজে যোগ হয়ে যাবে।</div></div>
    <div class="field"><label>বিবরণ</label><textarea name="description" rows="3">${esc(p.description || '')}</textarea></div>
    <div class="field"><label>ফ্লেভার (কমা দিয়ে আলাদা করুন)</label><input name="flavours" value="${esc((p.flavours || []).join(', '))}" placeholder="ভ্যানিলা, চকলেট, স্ট্রবেরি"></div>

    <div class="field"><label>সাইজ ও দাম *</label><div id="sizeRows"></div>
      <button type="button" class="btn btn-outline btn-sm" id="addSize">+ আরেকটা সাইজ</button>
      <div class="muted">প্রতিটা সাইজের আলাদা দাম দিন। <b>অফার দিতে চাইলে</b> "আগের দাম" ঘরে পুরনো বেশি দামটা দিন — ওয়েবসাইটে কাটা দাম আর <b>Save ৳ (কত % ছাড়)</b> ব্যাজ দেখাবে। দাম 0 দিলে "দাম জানতে কল করুন" দেখাবে (কোর্সের জন্য)।</div></div>

    <div class="field"><label>ছবি ও ভিডিও (একাধিক দেওয়া যাবে, প্রথমটা কভার ছবি)</label>
      <div class="media-grid" id="mediaGrid"></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <label class="btn btn-outline btn-sm" style="cursor:pointer">একসাথে অনেক ছবি আপলোড<input type="file" id="imgUpload" accept="image/*" multiple hidden></label>
        <label class="btn btn-outline btn-sm" style="cursor:pointer">ছোট ভিডিও আপলোড (একাধিক)<input type="file" id="vidUpload" accept="video/*" multiple hidden></label>
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <input id="mediaUrl" placeholder="ছবি/ভিডিও লিংক পেস্ট করুন (YouTube, TikTok, Facebook, mp4…)" style="flex:1;min-width:220px;padding:12px;border:1.5px solid var(--line);border-radius:11px;font:inherit">
        <button type="button" class="btn btn-sm" id="addUrl">লিংক যোগ করুন</button>
      </div>
      <div class="muted">যত খুশি ছবি আর ভিডিও দেওয়া যাবে। প্রথম ছবিটা কভার (ওয়েবসাইটে সবার আগে দেখাবে) — যেকোনো ছবিকে "কভার করুন" চাপ দিয়ে কভার বানান, তীর চিহ্ন দিয়ে আগে-পরে সাজান। বড় ভিডিও (6MB-এর বেশি) আপলোড হবে না — YouTube/Facebook/TikTok-এ আপলোড করে লিংকটা এখানে দিন, একটা একটা করে যত খুশি লিংক যোগ করুন।</div></div>

    <label class="check"><input type="checkbox" name="available" ${p.available ? 'checked' : ''}> ওয়েবসাইটে দেখাবে (চালু)</label>
    <label class="check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> সবচেয়ে বেশি বিক্রিত তালিকায় দেখাবে (বেস্ট সেলিং ব্যাজ)</label>
    <div id="formErr"></div>
    <div class="actions">
      <button type="submit" class="btn btn-orange">সেভ করুন</button>
      <button type="button" class="btn btn-outline" id="cancelBtn">বাতিল</button>
    </div>
  </form>`;
  renderSizeRows(); renderMedia();
  $('#addSize').onclick = () => { collectSizes(); editing.sizes.push({ label: '', price: '', regularPrice: '' }); renderSizeRows(); };
  $('#cancelBtn').onclick = () => { editing = null; renderProducts(); };
  $('#imgUpload').onchange = async e => {
    for (const file of e.target.files) {
      try { editing.media.push({ type: 'image', src: await compressImage(file) }); }
      catch { toast('ছবি পড়া যায়নি: ' + file.name); }
    }
    renderMedia(); e.target.value = '';
  };
  $('#vidUpload').onchange = e => {
    for (const file of e.target.files) {
      if (file.size > 6 * 1024 * 1024) { toast('"' + file.name + '" অনেক বড় (6MB-এর বেশি)। বড় ভিডিওর জন্য YouTube/Facebook/TikTok লিংক দিন।'); continue; }
      const r = new FileReader();
      r.onload = () => { editing.media.push({ type: 'video', src: r.result }); renderMedia(); };
      r.readAsDataURL(file);
    }
    e.target.value = '';
  };
  $('#addUrl').onclick = () => {
    const url = $('#mediaUrl').value.trim();
    if (!/^https:\/\//.test(url)) { toast('সঠিক https লিংক দিন'); return; }
    const isVideo = /youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|\.mp4($|\?)/.test(url);
    editing.media.push({ type: isVideo ? 'video' : 'image', src: url });
    $('#mediaUrl').value = ''; renderMedia();
  };
  $('#prodForm').onsubmit = async e => {
    e.preventDefault();
    collectSizes();
    const fd = new FormData(e.target);
    const payload = {
      name: fd.get('name'), category: fd.get('category'), description: fd.get('description'),
      flavours: String(fd.get('flavours') || '').split(',').map(s => s.trim()).filter(Boolean),
      sizes: editing.sizes, media: editing.media,
      available: !!fd.get('available'), featured: !!fd.get('featured')
    };
    try {
      if (editing.id) await api('/api/admin/products/' + encodeURIComponent(editing.id), { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
      editing = null; toast('সেভ হয়েছে'); renderProducts();
    } catch (err) { $('#formErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
function collectSizes() {
  const rows = document.querySelectorAll('.size-row');
  if (!rows.length) return;
  editing.sizes = [...rows].map(r => ({
    label: r.querySelector('[data-f=label]').value,
    price: r.querySelector('[data-f=price]').value,
    regularPrice: r.querySelector('[data-f=regularPrice]').value
  }));
}
function renderSizeRows() {
  $('#sizeRows').innerHTML = editing.sizes.map((s, i) => `<div class="size-row">
    <input data-f="label" value="${esc(s.label)}" placeholder="সাইজ (যেমন 1 পাউন্ড)">
    <input data-f="price" type="number" min="0" value="${esc(s.price)}" placeholder="দাম ৳">
    <input data-f="regularPrice" type="number" min="0" value="${esc(s.regularPrice == null ? '' : s.regularPrice)}" placeholder="আগের দাম (ঐচ্ছিক)">
    <button type="button" class="btn btn-danger btn-sm del" data-del-size="${i}">বাদ</button>
    <span class="offer-preview" data-offer-preview></span></div>`).join('');
  const paintOffers = () => document.querySelectorAll('.size-row').forEach(r => {
    const price = Number(r.querySelector('[data-f=price]').value);
    const reg = Number(r.querySelector('[data-f=regularPrice]').value);
    const el = r.querySelector('[data-offer-preview]');
    el.textContent = (reg > price && price > 0)
      ? 'অফার: Save ' + taka(reg - price) + ' (' + Math.round((reg - price) / reg * 100) + '% ছাড়) — ওয়েবসাইটে ব্যাজ দেখাবে'
      : '';
  });
  document.querySelectorAll('.size-row input').forEach(inp => inp.addEventListener('input', paintOffers));
  paintOffers();
  document.querySelectorAll('[data-del-size]').forEach(b => b.onclick = () => {
    collectSizes(); editing.sizes.splice(+b.dataset.delSize, 1);
    if (!editing.sizes.length) editing.sizes.push({ label: '', price: '', regularPrice: '' });
    renderSizeRows();
  });
}
function renderMedia() {
  $('#mediaGrid').innerHTML = editing.media.map((m, i) => `<div class="media-item">
    ${i === 0 ? '<div class="cover-lbl">কভার ছবি</div>' : ''}
    ${m.type === 'video'
      ? (String(m.src).startsWith('data:') || /\.mp4($|\?)/.test(m.src) ? `<video src="${esc(m.src)}" muted preload="metadata"></video>` : '<img src="/seed/birthday.svg" alt="ভিডিও">')
      : `<img src="${esc(m.src)}" alt="">`}
    <div class="m-actions">
      ${i > 0 ? `<button type="button" data-cover="${i}">কভার করুন</button>
      <button type="button" data-move="-1" data-idx="${i}" aria-label="আগে নিন">←</button>` : ''}
      ${i < editing.media.length - 1 ? `<button type="button" data-move="1" data-idx="${i}" aria-label="পরে নিন">→</button>` : ''}
      <button type="button" data-del-media="${i}">বাদ দিন</button>
    </div><div class="muted" style="font-size:12px;margin-top:4px">${m.type === 'video' ? 'ভিডিও' : 'ছবি'} ${i + 1}</div></div>`).join('') || '<span class="muted">এখনো ছবি/ভিডিও নেই</span>';
  document.querySelectorAll('[data-del-media]').forEach(b => b.onclick = () => { editing.media.splice(+b.dataset.delMedia, 1); renderMedia(); });
  document.querySelectorAll('[data-cover]').forEach(b => b.onclick = () => {
    const [m] = editing.media.splice(+b.dataset.cover, 1); editing.media.unshift(m); renderMedia();
  });
  document.querySelectorAll('[data-move]').forEach(b => b.onclick = () => {
    const i = +b.dataset.idx, j = i + (+b.dataset.move);
    [editing.media[i], editing.media[j]] = [editing.media[j], editing.media[i]];
    renderMedia();
  });
}
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---------- orders: list + review/detail modal (batch10) ----------
function bindOpenOrder(scope) {
  (scope || document).querySelectorAll('[data-open-order]').forEach(el => {
    el.onclick = () => openOrderDetail(el.dataset.openOrder);
    el.onkeydown = e => { if (e.key === 'Enter') openOrderDetail(el.dataset.openOrder); };
  });
}
async function renderOrders() {
  const qs = new URLSearchParams();
  if (orderFilter) qs.set('status', orderFilter);
  if (orderQuery) qs.set('q', orderQuery);
  orders = await api('/api/admin/orders' + (qs.toString() ? '?' + qs : ''));
  const filters = [['', 'সব'], ...Object.entries(STATUS)];
  $('#panel').innerHTML = `<h2>Orders</h2>
    <div class="search-row"><input id="orderSearch" placeholder="নাম, মোবাইল বা অর্ডার নম্বর দিয়ে খুঁজুন" value="${esc(orderQuery)}">
    <button type="button" class="btn btn-dark" id="orderSearchBtn">খুঁজুন</button></div>
    <div class="tabs">${filters.map(([k, l]) => `<button type="button" class="tab ${orderFilter === k ? 'active' : ''}" data-filter="${k}">${l}</button>`).join('')}</div>
    ${orders.map(o => `<div class="row-item clickable" data-open-order="${esc(o.id)}" role="button" tabindex="0"><div class="grow">
      <b>#${esc(o.id)}</b> <span class="pill ${o.status === 'new' ? 'new' : o.status === 'hold' ? 'hold' : o.status === 'cancelled' ? 'off' : ''}">${esc(STATUS[o.status] || o.status)}</span>
      <div class="muted">${esc(o.name)} • ${esc(o.mobile)} • ডেলিভারি ${esc(o.deliveryDate)} ${esc(o.timeSlot || '')} • মোট <b>${taka(o.total)}</b></div>
      <div class="muted">${o.items.map(i => esc(i.name) + ' (' + esc(i.sizeLabel) + ') x' + i.qty).join(' • ')}</div>
      </div><span class="order-open">Review →</span></div>`).join('') || '<p class="muted">কোনো অর্ডার নেই।</p>'}`;
  document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { orderFilter = b.dataset.filter; renderOrders(); });
  $('#orderSearchBtn').onclick = () => { orderQuery = $('#orderSearch').value.trim(); renderOrders(); };
  $('#orderSearch').addEventListener('keydown', e => { if (e.key === 'Enter') $('#orderSearchBtn').click(); });
  bindOpenOrder($('#panel'));
}

let od = null; // {order, history, draft:[items], delivery, dirty, confirmView, products}
const COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
    ta.select(); document.execCommand('copy'); ta.remove(); }
  if (btn) { const old = btn.innerHTML; btn.innerHTML = 'Copied'; setTimeout(() => btn.innerHTML = old, 1200); }
  toast('Copy হয়েছে');
}
async function openOrderDetail(id) {
  try {
    const [data, prods] = await Promise.all([
      api('/api/admin/orders/' + encodeURIComponent(id)),
      products.length ? Promise.resolve(products) : api('/api/admin/products').catch(() => [])]);
    if (prods && prods.length) products = prods;
    od = { order: data.order, history: data.history, confirmView: false, dirty: false,
      delivery: data.order.deliveryCharge || 0,
      draft: (data.order.items || []).map(i => ({ ...i })) };
    history.replaceState(null, '', '#order=' + encodeURIComponent(id));
    renderOrderModal();
  } catch (e) { toast(e.message); }
}
function closeOrderModal() {
  const m = document.querySelector('#orderModal');
  if (m) m.remove();
  od = null;
  if (/^#order=/.test(location.hash)) history.replaceState(null, '', location.pathname);
  if (tab === 'orders') renderOrders();
  if (tab === 'dashboard') renderDashboard();
}
function odStep(o) {
  if (o.status === 'delivered') return 3;
  if (['confirmed', 'making'].includes(o.status)) return 2;
  return 1;
}
function odTotals() {
  const subtotal = od.draft.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = Math.min(od.order.discount || 0, subtotal);
  return { subtotal, discount, total: Math.max(0, subtotal - discount) + (Number(od.delivery) || 0),
    count: od.draft.reduce((s, i) => s + i.qty, 0) };
}
function renderOrderModal() {
  if (!od) return;
  const o = od.order, h = od.history, t = odTotals();
  const editable = ['new', 'hold'].includes(o.status) && !od.confirmView;
  const step = od.confirmView ? 2 : odStep(o);
  const steps = ['Review', 'Confirm', 'Complete'].map((l, i) => {
    const n = i + 1, done = o.status === 'delivered' ? true : n < step, active = n === step && o.status !== 'delivered';
    return `<span class="od-step ${active ? 'active' : ''} ${done ? 'done' : ''}"><i>${done ? '✓' : n}</i>${l}</span>${n < 3 ? '<span class="od-step-line"></span>' : ''}`;
  }).join('');
  const wa = 'https://wa.me/880' + String(o.mobile).replace(/^0/, '');
  const addable = products.filter(p => p.available && (p.sizes || []).some(s => s.price > 0));
  let m = document.querySelector('#orderModal');
  if (!m) { m = document.createElement('div'); m.id = 'orderModal'; document.body.appendChild(m); }
  m.innerHTML = `<div class="od-backdrop" data-od-close></div>
  <div class="od-modal" role="dialog" aria-modal="true" aria-label="Review order">
    <div class="od-head">
      <div class="od-head-main">
        <h3>Review order #${esc(o.id)}</h3>
        <p>${esc(o.source || 'Website')} · ${esc(fmtDate(o.createdAt))}
          <span class="pill ${o.status === 'new' ? 'new' : o.status === 'hold' ? 'hold' : o.status === 'cancelled' ? 'off' : ''}">${esc(STATUS_EN[o.status] || o.status)}</span>
          ${h.risk ? '<span class="pill off">আগে বাতিল অর্ডার আছে</span>' : ''}</p>
        <div class="od-steps">${steps}</div>
      </div>
      <button type="button" class="od-x" data-od-close aria-label="বন্ধ করুন">×</button>
    </div>
    <div class="od-body">
      <div class="od-main">
        <section class="od-card">
          <h4>Customer details</h4>
          <div class="od-cust">
            <span class="od-avatar">${esc(String(o.name || '?').trim().charAt(0))}</span>
            <div class="grow"><b>${esc(o.name)}</b>
              <div class="od-line"><span>${esc(o.mobile)}</span>
                <button type="button" class="od-copy" data-copy="${esc(o.mobile)}" aria-label="মোবাইল copy">${COPY_ICON}</button>
                <a class="od-mini" href="tel:${esc(o.mobile)}">Call</a>
                <a class="od-mini" target="_blank" rel="noopener" href="${wa}">WhatsApp</a></div>
            </div>
          </div>
          <div class="od-line od-addr"><span>${esc(o.address)}${o.area ? ', ' + esc(o.area) : ''}</span>
            <button type="button" class="od-copy" data-copy="${esc(o.address + (o.area ? ', ' + o.area : ''))}" aria-label="ঠিকানা copy">${COPY_ICON}</button></div>
          <div class="od-grid">
            <div><span>Delivery</span><b>${esc(o.deliveryDate)}${o.timeSlot ? ' · ' + esc(o.timeSlot) : ''}</b></div>
            <div><span>Payment</span><b>${esc(o.payment || 'COD')}${o.trxId ? ' · TrxID ' + esc(o.trxId) : ''}</b></div>
            ${o.note ? `<div class="od-wide"><span>Note</span><b>${esc(o.note)}</b></div>` : ''}
          </div>
        </section>
        <section class="od-card">
          <div class="od-card-head"><h4>Order items</h4>
          ${editable ? `<span class="od-add-wrap"><select id="odAddProduct">
              <option value="">+ Add product</option>
              ${addable.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
            </select><select id="odAddSize" disabled></select>
            <button type="button" class="btn btn-orange btn-sm" id="odAddBtn" disabled>Add</button></span>` : ''}</div>
          <div class="od-items-head"><span>Product</span><span>Qty</span><span>Unit price</span><span>Line total</span><span></span></div>
          ${od.draft.map((i, idx) => `<div class="od-item">
            <div class="od-prod"><img src="${esc(i.thumb || '/seed/birthday.svg')}" alt="">
              <div><b>${esc(i.name)}</b><small>${esc(i.sizeLabel)}${i.flavour ? ' · ' + esc(i.flavour) : ''}</small>
              ${i.cakeMessage ? `<small>কেকে লেখা: <b>${esc(i.cakeMessage)}</b></small>` : ''}</div></div>
            <div class="od-qty">${editable
              ? `<button type="button" data-od-dec="${idx}" aria-label="কমান">−</button><b>${i.qty}</b><button type="button" data-od-inc="${idx}" aria-label="বাড়ান">+</button>`
              : `<b>${i.qty}</b>`}</div>
            <div class="od-price">${taka(i.price)}</div>
            <div class="od-price"><b>${taka(i.price * i.qty)}</b></div>
            <div>${editable && od.draft.length > 1 ? `<button type="button" class="od-remove" data-od-remove="${idx}" aria-label="বাদ দিন">×</button>` : ''}</div>
          </div>`).join('')}
          ${editable ? `<div class="od-delivery"><label>Delivery charge (৳)
            <input type="number" id="odDelivery" min="0" max="10000" value="${Number(od.delivery) || 0}"></label>
            <button type="button" class="btn btn-dark btn-sm" id="odSaveItems" ${od.dirty ? '' : 'disabled'}>Save changes</button></div>` : ''}
        </section>
        <section class="od-card">
          <div class="od-card-head"><h4>Previous order history</h4>
            <span class="od-hist-counts">Total <b>${h.total}</b> · Delivered <b class="ok-t">${h.delivered}</b> · Cancelled <b class="bad-t">${h.cancelled}</b></span></div>
          <p class="muted">Matched by ${esc(o.mobile)}</p>
          ${h.orders.length ? h.orders.map(p => `<button type="button" class="od-hist-row" data-open-order="${esc(p.id)}">
              <span><b>#${esc(p.id)}</b><small>${esc(fmtDate(p.createdAt))} · ${p.items} item</small></span>
              <span class="pill ${p.status === 'cancelled' ? 'off' : p.status === 'new' ? 'new' : p.status === 'hold' ? 'hold' : ''}">${esc(STATUS[p.status] || p.status)}</span>
              <b>${taka(p.total)}</b></button>`).join('')
            : '<div class="od-empty">No previous orders found for this phone number.</div>'}
        </section>
      </div>
      <aside class="od-side">
        <section class="od-card od-summary">
          <h4>Order summary</h4>
          <div><span>Order ID</span><b>#${esc(o.id)}</b></div>
          <div><span>Source</span><b>${esc(o.source || 'Website')}</b></div>
          <div><span>Date</span><b>${esc(fmtDate(o.createdAt))}</b></div>
          <div><span>Status</span><span class="pill ${o.status === 'new' ? 'new' : o.status === 'hold' ? 'hold' : o.status === 'cancelled' ? 'off' : ''}">${esc(STATUS_EN[o.status] || o.status)}</span></div>
          <div><span>Items</span><b>${t.count}</b></div>
          <div class="od-sum-line"><span>Items subtotal</span><b>${taka(t.subtotal)}</b></div>
          ${t.discount ? `<div><span>Coupon ${esc(o.couponCode || '')}</span><b>−${taka(t.discount)}</b></div>` : ''}
          <div><span>Delivery charge</span><b>${taka(od.delivery)}</b></div>
          <div class="od-total"><span>Total amount</span><b>${taka(t.total)}</b></div>
          <p class="muted">Payment: ${esc(o.payment || 'COD')}${o.payment === 'COD' ? ' — ডেলিভারির সময় টাকা নিন' : ''}</p>
          ${o.updatedAt ? `<p class="muted">Last updated: ${esc(fmtDate(o.updatedAt))}${o.updatedBy ? ' · ' + esc(o.updatedBy) : ''}</p>` : ''}
        </section>
      </aside>
    </div>
    <div class="od-foot">
      <p class="muted">${o.status === 'cancelled' ? 'এই অর্ডার বাতিল করা হয়েছে।'
        : o.status === 'delivered' ? 'অর্ডার সম্পন্ন — ডেলিভারি হয়ে গেছে।'
        : 'কাস্টমারকে কল করে অর্ডারটা ঠিক আছে কিনা নিশ্চিত করে তারপর Confirm করুন।'}</p>
      <div class="od-foot-btns">${odFootButtons(o)}</div>
    </div>
  </div>`;
  bindOrderModal();
}
function odFootButtons(o) {
  if (o.status === 'delivered' || o.status === 'cancelled')
    return '<button type="button" class="btn btn-outline" data-od-close>Close</button>';
  if (od.confirmView)
    return `<button type="button" class="btn btn-outline" id="odBackReview">← Review</button>
      <button type="button" class="btn btn-orange" data-od-status="confirmed">Confirm order</button>`;
  if (o.status === 'new')
    return `<button type="button" class="btn btn-reject" data-od-status="cancelled">Reject order</button>
      <button type="button" class="btn btn-hold" data-od-status="hold">Hold for review</button>
      <button type="button" class="btn btn-orange" id="odToConfirm">Continue to confirm →</button>`;
  if (o.status === 'hold')
    return `<button type="button" class="btn btn-reject" data-od-status="cancelled">Reject order</button>
      <button type="button" class="btn btn-hold" data-od-status="new">Back to review</button>
      <button type="button" class="btn btn-orange" id="odToConfirm">Continue to confirm →</button>`;
  if (o.status === 'confirmed')
    return `<button type="button" class="btn btn-reject" data-od-status="cancelled">Reject order</button>
      <button type="button" class="btn btn-hold" data-od-status="making">Making শুরু করুন</button>
      <button type="button" class="btn btn-orange" data-od-status="delivered">Complete — Delivered</button>`;
  return `<button type="button" class="btn btn-reject" data-od-status="cancelled">Reject order</button>
    <button type="button" class="btn btn-orange" data-od-status="delivered">Complete — Delivered</button>`;
}
function bindOrderModal() {
  const m = document.querySelector('#orderModal');
  m.querySelectorAll('[data-od-close]').forEach(el => el.onclick = closeOrderModal);
  m.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copyText(b.dataset.copy, b));
  bindOpenOrder(m);
  m.querySelectorAll('[data-od-inc]').forEach(b => b.onclick = () => {
    const i = od.draft[+b.dataset.odInc]; i.qty = Math.min(20, i.qty + 1); od.dirty = true; renderOrderModal(); });
  m.querySelectorAll('[data-od-dec]').forEach(b => b.onclick = () => {
    const i = od.draft[+b.dataset.odDec]; i.qty = Math.max(1, i.qty - 1); od.dirty = true; renderOrderModal(); });
  m.querySelectorAll('[data-od-remove]').forEach(b => b.onclick = () => {
    od.draft.splice(+b.dataset.odRemove, 1); od.dirty = true; renderOrderModal(); });
  const del = m.querySelector('#odDelivery');
  if (del) del.oninput = () => { od.delivery = Math.max(0, Math.round(Number(del.value) || 0)); od.dirty = true;
    const save = m.querySelector('#odSaveItems'); if (save) save.disabled = false; };
  const save = m.querySelector('#odSaveItems');
  if (save) save.onclick = async () => {
    try {
      const data = await api('/api/admin/orders/' + encodeURIComponent(od.order.id) + '/items',
        { method: 'PUT', body: JSON.stringify({ deliveryCharge: od.delivery,
          items: od.draft.map(i => ({ productId: i.productId, sizeLabel: i.sizeLabel, qty: i.qty,
            flavour: i.flavour || '', cakeMessage: i.cakeMessage || '' })) }) });
      od.order = data.order; od.history = data.history; od.dirty = false;
      od.delivery = data.order.deliveryCharge || 0;
      od.draft = data.order.items.map(i => ({ ...i }));
      toast('অর্ডার আপডেট হয়েছে — মোট ' + taka(data.order.total));
      renderOrderModal();
    } catch (e) { toast(e.message); }
  };
  const addSel = m.querySelector('#odAddProduct'), sizeSel = m.querySelector('#odAddSize'), addBtn = m.querySelector('#odAddBtn');
  if (addSel) addSel.onchange = () => {
    const p = products.find(x => x.id === addSel.value);
    sizeSel.innerHTML = p ? p.sizes.filter(s => s.price > 0)
      .map(s => `<option value="${esc(s.label)}">${esc(s.label)} — ${taka(s.price)}</option>`).join('') : '';
    sizeSel.disabled = !p; addBtn.disabled = !p;
  };
  if (addBtn) addBtn.onclick = () => {
    const p = products.find(x => x.id === addSel.value);
    const size = p && p.sizes.find(s => s.label === sizeSel.value);
    if (!p || !size) return;
    const img = (p.media || []).find(x => x.type === 'image');
    od.draft.push({ productId: p.id, name: p.name, sizeLabel: size.label, price: size.price,
      qty: 1, lineTotal: size.price, flavour: '', cakeMessage: '', thumb: img ? img.src : '/seed/birthday.svg' });
    od.dirty = true; renderOrderModal();
  };
  const toConfirm = m.querySelector('#odToConfirm');
  if (toConfirm) toConfirm.onclick = async () => {
    if (od.dirty) { toast('আগে Save changes চাপুন'); return; }
    od.confirmView = true; renderOrderModal();
  };
  const back = m.querySelector('#odBackReview');
  if (back) back.onclick = () => { od.confirmView = false; renderOrderModal(); };
  m.querySelectorAll('[data-od-status]').forEach(b => b.onclick = async () => {
    const status = b.dataset.odStatus;
    if (status === 'cancelled' && !confirm('অর্ডারটা বাতিল (Reject) করবেন?')) return;
    try {
      const order = await api('/api/admin/orders/' + encodeURIComponent(od.order.id),
        { method: 'PUT', body: JSON.stringify({ status }) });
      od.order = { ...od.order, ...order, items: od.order.items };
      od.confirmView = false;
      toast(status === 'confirmed' ? 'অর্ডার Confirm হয়েছে'
        : status === 'delivered' ? 'অর্ডার Complete — ডেলিভারি হয়েছে'
        : status === 'hold' ? 'Hold for review-তে রাখা হয়েছে'
        : status === 'cancelled' ? 'অর্ডার Reject হয়েছে' : 'অর্ডারের অবস্থা বদলেছে');
      renderOrderModal();
    } catch (e) { toast(e.message); }
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.querySelector('#orderModal')) closeOrderModal();
});

// ---------- shared helpers ----------
async function saveSettings(payload, msgEl) {
  try {
    settings = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
    toast('সেভ হয়েছে, ওয়েবসাইটে এখনই দেখাবে');
    return true;
  } catch (e) {
    if (msgEl) msgEl.innerHTML = `<div class="err">${esc(e.message)}</div>`;
    else toast(e.message);
    return false;
  }
}
function imgField(id, value, label) {
  return `<div class="field"><label>${label}</label>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <input id="${id}" value="${esc(value || '')}" placeholder="ছবির লিংক (https://…)" style="flex:1;min-width:200px">
      <label class="btn btn-outline btn-sm" style="cursor:pointer">ছবি আপলোড<input type="file" accept="image/*" hidden data-img-for="${id}"></label>
    </div>
    ${value ? `<img src="${esc(value)}" alt="" style="width:130px;height:92px;object-fit:cover;border-radius:14px;margin-top:10px">` : ''}
  </div>`;
}
function bindImgUploads(scope) {
  (scope || document).querySelectorAll('[data-img-for]').forEach(inp => inp.onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try { document.getElementById(inp.dataset.imgFor).value = await compressImage(file); toast('ছবি যোগ হয়েছে, সেভ করুন'); }
    catch { toast('ছবি পড়া যায়নি'); }
  });
}

// ---------- Customise theme ----------
async function renderTheme() {
  settings = await api('/api/admin/settings');
  const s = settings;
  const slides = (s.bannerSlides && s.bannerSlides.length) ? s.bannerSlides : [
    { title: 'নিজের ডিজাইন, নিজের লেখা।', subtitle: 'জন্মদিনের কেক', image: '/seed/birthday.svg', category: 'জন্মদিনের কেক', link: '#shop' },
    { title: 'মখমলের মতো নরম, ক্রিম চিজের স্বাদ।', subtitle: 'রেড ভেলভেট', image: '/seed/red-velvet.svg', category: 'রেড ভেলভেট', link: '#shop' },
    { title: 'মালাই ক্রিম আর জাফরানের ঘ্রাণ।', subtitle: 'রসমালাই কেক', image: '/seed/rosmalai.svg', category: 'রসমালাই', link: '#shop' }
  ];
  const presets = [['#14532d', '#e86a17', 'সবুজ + কমলা (লোগো)'], ['#0b3d24', '#f97316', 'গাঢ় সবুজ + কমলা'],
    ['#7c2d12', '#d97706', 'চকলেট বাদামি'], ['#831843', '#ec4899', 'গোলাপি'], ['#1d1d1f', '#e86a17', 'কালো + কমলা']];
  $('#panel').innerHTML = `<h2>Customise theme</h2>
  <form id="themeForm" class="card">
    <h3>হোমপেজের লেখা</h3>
    <div class="field"><label>উপরের ঘোষণা (Announcement)</label><input name="announcement" value="${esc(s.announcement)}"></div>
    <div class="field"><label>বড় হেডলাইন (Hero headline)</label><input name="heroHeadline" value="${esc(s.heroHeadline || '')}"></div>
    <div class="field"><label>হেডলাইনের নিচের লেখা</label><textarea name="heroSubtext" rows="3">${esc(s.heroSubtext || '')}</textarea></div>
    <div class="grid2">
      <div class="field"><label>Featured Categories Title</label><input name="featuredCategoriesTitle" value="${esc(s.featuredCategoriesTitle || 'Featured Categories')}"></div>
      <div class="field"><label>Top Selling Title</label><input name="topSellingTitle" value="${esc(s.topSellingTitle || 'Top Selling Products')}"></div>
    </div>
    <h3 style="margin-top:28px">রঙ</h3>
    <div class="color-row" id="presets">${presets.map(([p, a, label]) =>
      `<button type="button" class="swatch ${s.primaryColor === p && s.accentColor === a ? 'active' : ''}"
        data-primary="${p}" data-accent="${a}" title="${label}" style="background:linear-gradient(135deg,${p} 55%,${a} 55%)"></button>`).join('')}</div>
    <div class="grid2">
      <div class="field"><label>Primary color</label><input name="primaryColor" id="primaryColor" value="${esc(s.primaryColor || '#14532d')}"></div>
      <div class="field"><label>Accent color</label><input name="accentColor" id="accentColor" value="${esc(s.accentColor || '#e86a17')}"></div>
    </div>
    <h3 style="margin-top:28px">কোন অংশ দেখাবে</h3>
    ${[['showTopSelling', 'সবচেয়ে বেশি বিক্রিত কেক'], ['showOffers', 'অফারের কেক'], ['showCourse', 'কেক কোর্স'],
       ['showReviews', 'কাস্টমার রিভিউ'], ['showBlog', 'ব্লগ']].map(([k, l]) =>
      `<label class="check"><input type="checkbox" name="${k}" ${s[k] !== false ? 'checked' : ''}> ${l}</label>`).join('')}
    <h3 style="margin-top:28px">Logo, Favicon ও Font</h3>
    <div class="grid2">
      ${imgField('logoUrl', s.logoUrl, 'Logo ছবি')}
      ${imgField('faviconUrl', s.faviconUrl, 'Favicon ছবি')}
    </div>
    <div class="grid2">
      <div class="field"><label>বাংলা Font</label><input value="Hind Siliguri" disabled></div>
      <div class="field"><label>English Font</label><select name="englishFont">
        <option ${s.englishFont === 'Inter' ? 'selected' : ''}>Inter</option>
        <option ${s.englishFont === 'Plus Jakarta Sans' ? 'selected' : ''}>Plus Jakarta Sans</option></select></div>
      <div class="field"><label>লেখার সাইজ (15–20)</label><input name="baseFontSize" type="number" min="15" max="20" value="${esc(s.baseFontSize || 17)}"></div>
      <div class="field"><label>Checkout button রঙ</label><input name="checkoutColor" type="color" value="${esc(s.checkoutColor || '#e86a17')}"></div>
    </div>
    <h3 style="margin-top:28px">Button-এর লেখা</h3>
    <div class="grid2">
      <div class="field"><label>Order button</label><input name="orderBtnText" value="${esc(s.orderBtnText || 'অর্ডার করুন')}"></div>
      <div class="field"><label>Add to cart button</label><input name="addCartText" value="${esc(s.addCartText || 'ADD TO CART')}"></div>
      <div class="field"><label>Buy now button</label><input name="buyNowText" value="${esc(s.buyNowText || 'BUY NOW')}"></div>
      <div class="field"><label>WhatsApp button</label><input name="whatsappBtnText" value="${esc(s.whatsappBtnText || 'Order On WhatsApp')}"></div>
      <div class="field"><label>Call button</label><input name="callBtnText" value="${esc(s.callBtnText || 'Call For Order')}"></div>
      <div class="field"><label>Checkout button</label><input name="checkoutBtnText" value="${esc(s.checkoutBtnText || 'CHECKOUT')}"></div>
    </div>
    <h3 style="margin-top:28px">AI Chat Assistant</h3>
    <label class="check"><input type="checkbox" name="chatEnabled" ${s.chatEnabled !== false ? 'checked' : ''}> ওয়েবসাইটে chat assistant চালু</label>
    <div class="field"><label>Assistant-এর নাম</label><input name="chatName" value="${esc(s.chatName || 'Unique Ghoor সহকারী')}"></div>
    <div class="field"><label>প্রথম শুভেচ্ছা বার্তা</label><textarea name="chatGreeting" rows="2">${esc(s.chatGreeting || '')}</textarea></div>
    <div class="field"><label>নিজের তৈরি উত্তর (প্রতি লাইনে: keyword | উত্তর)</label>
      <textarea name="chatQuickAnswers" rows="4" placeholder="ডেলিভারি সময় | সকাল ৯টা থেকে রাত ৯টা পর্যন্ত ডেলিভারি হয়">${esc((s.chatQuickAnswers || []).map(q => q.q + ' | ' + q.a).join('\n'))}</textarea>
      <div class="help">কাস্টমারের প্রশ্নে keyword থাকলে এই উত্তর যাবে। বাকি উত্তর কেকের আসল দাম/সেটিংস থেকে নিজে নিজে তৈরি হয়।</div></div>
    <h3 style="margin-top:28px">Banner slider</h3>
    <div class="help">হোমপেজের বড় ব্যানারগুলো একটার পর একটা slide হবে। ছবি আপলোড করুন বা লিংক দিন, লেখা বদলান, কোন ক্যাটাগরিতে যাবে বেছে দিন।</div>
    <div id="slideRows"></div>
    <button type="button" class="btn btn-outline btn-sm" id="addSlide">+ আরেকটা ব্যানার</button>
    <div id="themeMsg"></div>
    <div class="actions"><button type="submit" class="btn btn-orange">সেভ করুন</button></div>
  </form>`;
  let slideData = JSON.parse(JSON.stringify(slides));
  const renderSlides = () => {
    $('#slideRows').innerHTML = slideData.map((b, i) => `<div class="card" style="box-shadow:none;border:1px solid var(--line);padding:18px">
      <b>ব্যানার ${i + 1}</b>
      <div class="grid2">
        <div class="field"><label>ছোট লেখা</label><input data-slide="${i}" data-f="subtitle" value="${esc(b.subtitle || '')}"></div>
        <div class="field"><label>ক্যাটাগরি (ক্লিকে যাবে)</label><input data-slide="${i}" data-f="category" value="${esc(b.category || '')}" placeholder="যেমন: চকলেট"></div>
      </div>
      <div class="field"><label>বড় লেখা</label><input data-slide="${i}" data-f="title" value="${esc(b.title || '')}"></div>
      ${imgField('slideImg' + i, b.image, 'ব্যানার ছবি')}
      <button type="button" class="btn btn-danger btn-sm" data-del-slide="${i}">এই ব্যানার বাদ দিন</button>
    </div>`).join('');
    bindImgUploads($('#slideRows'));
    document.querySelectorAll('[data-del-slide]').forEach(btn => btn.onclick = () => {
      collectSlides(); slideData.splice(+btn.dataset.delSlide, 1); renderSlides();
    });
  };
  const collectSlides = () => {
    document.querySelectorAll('[data-slide]').forEach(inp => {
      slideData[+inp.dataset.slide][inp.dataset.f] = inp.value;
    });
    slideData.forEach((b, i) => { const el = document.getElementById('slideImg' + i); if (el) b.image = el.value; b.link = '#shop'; });
  };
  renderSlides();
  bindImgUploads($('#themeForm'));
  $('#addSlide').onclick = () => { collectSlides(); slideData.push({ title: '', subtitle: '', image: '', category: '', link: '#shop' }); renderSlides(); };
  document.querySelectorAll('#presets .swatch').forEach(sw => sw.onclick = () => {
    document.querySelectorAll('#presets .swatch').forEach(x => x.classList.remove('active'));
    sw.classList.add('active');
    $('#primaryColor').value = sw.dataset.primary;
    $('#accentColor').value = sw.dataset.accent;
  });
  $('#themeForm').onsubmit = async e => {
    e.preventDefault(); collectSlides();
    const fd = new FormData(e.target);
    await saveSettings({
      announcement: fd.get('announcement'), heroHeadline: fd.get('heroHeadline'), heroSubtext: fd.get('heroSubtext'),
      featuredCategoriesTitle: fd.get('featuredCategoriesTitle'), topSellingTitle: fd.get('topSellingTitle'),
      primaryColor: fd.get('primaryColor'), accentColor: fd.get('accentColor'),
      showTopSelling: !!fd.get('showTopSelling'), showOffers: !!fd.get('showOffers'),
      showCourse: !!fd.get('showCourse'), showReviews: !!fd.get('showReviews'), showBlog: !!fd.get('showBlog'),
      logoUrl: document.getElementById('logoUrl').value, faviconUrl: document.getElementById('faviconUrl').value,
      englishFont: fd.get('englishFont'), baseFontSize: fd.get('baseFontSize'), checkoutColor: fd.get('checkoutColor'),
      orderBtnText: fd.get('orderBtnText'), addCartText: fd.get('addCartText'), buyNowText: fd.get('buyNowText'),
      whatsappBtnText: fd.get('whatsappBtnText'), callBtnText: fd.get('callBtnText'), checkoutBtnText: fd.get('checkoutBtnText'),
      chatEnabled: !!fd.get('chatEnabled'), chatName: fd.get('chatName'), chatGreeting: fd.get('chatGreeting'),
      chatQuickAnswers: String(fd.get('chatQuickAnswers') || '').split('\n').map(line => {
        const i = line.indexOf('|'); return i < 0 ? null : { q: line.slice(0, i).trim(), a: line.slice(i + 1).trim() };
      }).filter(Boolean),
      bannerSlides: slideData
    }, $('#themeMsg'));
  };
}

// ---------- Product Offer Manager ----------
async function renderOffers() {
  products = await api('/api/admin/products');
  const rows = [];
  products.forEach(p => p.sizes.forEach(sz => { if (sz.price > 0) rows.push({ p, sz }); }));
  $('#panel').innerHTML = `<h2>Product Offer Manager</h2>
  <div class="help">প্রতিটা সাইজে অফার দিন: <b>% ছাড়</b> লিখে Apply চাপ দিন, অথবা সরাসরি <b>অফার দাম</b> লিখুন।
  ওয়েবসাইটে কাটা আগের দাম আর <b>Save ৳ (কত %)</b> ব্যাজ দেখাবে। অফার তুলতে "অফার বাদ" চাপ দিন — দাম আগেরটায় ফিরে যাবে।</div>
  <div class="card" style="padding:10px 18px">
  ${rows.map(({ p, sz }, i) => {
    const save = sz.regularPrice && sz.regularPrice > sz.price ? sz.regularPrice - sz.price : 0;
    const pct = save ? Math.round(save / sz.regularPrice * 100) : 0;
    return `<div class="order-row" style="padding:16px 8px">
      <div class="grow"><b>${esc(p.name)}</b> <span class="muted">${esc(sz.label)}</span>
        <div class="muted">এখনকার দাম <b style="color:var(--orange)">${taka(sz.price)}</b>
        ${sz.regularPrice ? ' · আগের দাম <s>' + taka(sz.regularPrice) + '</s>' : ''}
        ${save ? ` <span class="pill offer">Save ${taka(save)} (${pct}%)</span>` : ''}</div></div>
      <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center">
        <input type="number" min="1" max="90" placeholder="% ছাড়" data-offer-pct="${i}" style="width:92px;padding:11px;border:1px solid transparent;background:#f5f5f7;border-radius:12px;font:inherit">
        <button type="button" class="btn btn-orange btn-sm" data-offer-apply="percent" data-i="${i}">% Apply</button>
        <input type="number" min="1" placeholder="অফার দাম ৳" data-offer-price="${i}" style="width:112px;padding:11px;border:1px solid transparent;background:#f5f5f7;border-radius:12px;font:inherit">
        <button type="button" class="btn btn-dark btn-sm" data-offer-apply="price" data-i="${i}">দাম Apply</button>
        ${save ? `<button type="button" class="btn btn-outline btn-sm" data-offer-apply="remove" data-i="${i}">অফার বাদ</button>` : ''}
      </div></div>`;
  }).join('') || '<p class="muted" style="padding:16px">কোনো প্রোডাক্ট নেই।</p>'}
  </div>`;
  document.querySelectorAll('[data-offer-apply]').forEach(btn => btn.onclick = async () => {
    const i = +btn.dataset.i, mode = btn.dataset.offerApply;
    const { p, sz } = rows[i];
    const value = mode === 'percent' ? document.querySelector(`[data-offer-pct="${i}"]`).value
      : mode === 'price' ? document.querySelector(`[data-offer-price="${i}"]`).value : 0;
    if (mode !== 'remove' && !(Number(value) > 0)) { toast('আগে ছাড়ের পরিমাণ লিখুন'); return; }
    try {
      await api('/api/admin/offers', { method: 'POST',
        body: JSON.stringify({ items: [{ productId: p.id, sizeLabel: sz.label, mode, value: Number(value) }] }) });
      toast('অফার আপডেট হয়েছে'); renderOffers();
    } catch (e) { toast(e.message); }
  });
}

// ---------- generic collection pages ----------
let editingItem = null;
async function renderCollection(col, title, fields, rowHtml, emptyText) {
  const items = await api('/api/admin/' + col);
  if (editingItem && editingItem._col === col) return renderCollectionForm(col, title, fields);
  $('#panel').innerHTML = `<h2>${title}</h2>
    <button type="button" class="btn btn-orange" id="addItem" style="margin-bottom:18px">+ নতুন যোগ করুন</button>
    ${items.map(it => `<div class="row-item">${rowHtml(it)}
      <button type="button" class="btn btn-outline btn-sm" data-edit-item="${esc(it.id)}">এডিট</button>
      <button type="button" class="btn btn-danger btn-sm" data-del-item="${esc(it.id)}">ডিলিট</button>
    </div>`).join('') || `<p class="muted">${emptyText}</p>`}`;
  $('#addItem').onclick = () => { editingItem = { _col: col, _new: true }; renderCollectionForm(col, title, fields); };
  document.querySelectorAll('[data-edit-item]').forEach(b => b.onclick = () => {
    editingItem = { ...JSON.parse(JSON.stringify(items.find(x => x.id === b.dataset.editItem))), _col: col };
    renderCollectionForm(col, title, fields);
  });
  document.querySelectorAll('[data-del-item]').forEach(b => b.onclick = async () => {
    if (!confirm('ডিলিট করবেন?')) return;
    await api('/api/admin/' + col + '/' + encodeURIComponent(b.dataset.delItem), { method: 'DELETE' });
    toast('ডিলিট হয়েছে'); renderCollection(col, title, fields, rowHtml, emptyText);
  });
}
function renderCollectionForm(col, title, fields) {
  const it = editingItem;
  $('#panel').innerHTML = `<h2>${it._new ? 'নতুন' : 'এডিট'} — ${title}</h2>
  <form id="colForm" class="card">
    ${fields.map(f => {
      if (f.type === 'image') return imgField('f_' + f.key, it[f.key], f.label);
      if (f.type === 'check') return `<label class="check"><input type="checkbox" name="${f.key}" ${it[f.key] !== false ? 'checked' : ''}> ${f.label}</label>`;
      if (f.type === 'select') return `<div class="field"><label>${f.label}</label><select name="${f.key}">
        ${f.options.map(([v, l]) => `<option value="${v}" ${it[f.key] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
      if (f.type === 'textarea') return `<div class="field"><label>${f.label}</label>
        <textarea name="${f.key}" rows="${f.rows || 4}" placeholder="${esc(f.placeholder || '')}">${esc(it[f.key] || '')}</textarea></div>`;
      return `<div class="field"><label>${f.label}</label>
        <input name="${f.key}" type="${f.type || 'text'}" value="${esc(it[f.key] == null ? (f.default || '') : it[f.key])}"
        placeholder="${esc(f.placeholder || '')}" ${f.required ? 'required' : ''}></div>
        ${f.help ? `<div class="help">${f.help}</div>` : ''}`;
    }).join('')}
    <div id="colErr"></div>
    <div class="actions"><button type="submit" class="btn btn-orange">সেভ করুন</button>
    <button type="button" class="btn btn-outline" id="colCancel">বাতিল</button></div>
  </form>`;
  bindImgUploads($('#colForm'));
  const back = () => { editingItem = null;
    ({ categories: renderCategories, coupons: renderCoupons, reviews: renderReviews, blog: renderBlog })[col](); };
  $('#colCancel').onclick = back;
  $('#colForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {};
    fields.forEach(f => {
      if (f.type === 'image') payload[f.key] = document.getElementById('f_' + f.key).value;
      else if (f.type === 'check') payload[f.key] = !!fd.get(f.key);
      else payload[f.key] = fd.get(f.key);
    });
    try {
      if (it._new) await api('/api/admin/' + col, { method: 'POST', body: JSON.stringify(payload) });
      else await api('/api/admin/' + col + '/' + encodeURIComponent(it.id), { method: 'PUT', body: JSON.stringify(payload) });
      toast('সেভ হয়েছে'); back();
    } catch (err) { $('#colErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
function renderCategories() {
  renderCollection('categories', 'Categories', [
    { key: 'name', label: 'ক্যাটাগরির নাম *', required: true, placeholder: 'যেমন: রেড ভেলভেট' },
    { key: 'order', label: 'ক্রম (ছোট সংখ্যা আগে দেখাবে)', type: 'number', default: 99 },
    { key: 'image', label: 'ছবি (ঐচ্ছিক)', type: 'image' }
  ], c => `${c.image ? `<img src="${esc(c.image)}" alt="">` : ''}
    <div class="grow"><b>${esc(c.name)}</b><div class="muted">ক্রম ${esc(c.order)}</div></div>`,
  'কোনো ক্যাটাগরি নেই।');
}
function renderCoupons() {
  renderCollection('coupons', 'Coupons', [
    { key: 'code', label: 'কুপন কোড *', required: true, placeholder: 'যেমন: CAKE10',
      help: 'কাস্টমার checkout-এ এই কোড লিখলেই ছাড় পাবে। কোডটা Facebook/WhatsApp-এ জানিয়ে দিন।' },
    { key: 'type', label: 'ছাড়ের ধরন', type: 'select', options: [['percent', '% ছাড়'], ['fixed', 'টাকা ছাড় (৳)']] },
    { key: 'value', label: 'ছাড়ের পরিমাণ *', type: 'number', required: true, placeholder: 'যেমন: 10' },
    { key: 'minOrder', label: 'কমপক্ষে কত টাকার অর্ডারে চলবে (0 = সব অর্ডারে)', type: 'number', default: 0 },
    { key: 'expiry', label: 'মেয়াদ শেষের তারিখ (ঐচ্ছিক)', type: 'date' },
    { key: 'active', label: 'কুপন চালু আছে', type: 'check' }
  ], c => `<div class="grow"><b>${esc(c.code)}</b> <span class="pill ${c.active ? '' : 'off'}">${c.active ? 'চালু' : 'বন্ধ'}</span>
    <div class="muted">${c.type === 'percent' ? c.value + '% ছাড়' : taka(c.value) + ' ছাড়'}
    ${c.minOrder ? ' · কমপক্ষে ' + taka(c.minOrder) + ' অর্ডারে' : ''}${c.expiry ? ' · মেয়াদ ' + esc(c.expiry) : ''}</div></div>`,
  'কোনো কুপন নেই। নতুন কুপন বানিয়ে কাস্টমারকে কোডটা দিন।');
}
function renderReviews() {
  renderCollection('reviews', 'Reviews', [
    { key: 'name', label: 'কাস্টমারের নাম *', required: true },
    { key: 'rating', label: 'রেটিং (1-5)', type: 'number', default: 5 },
    { key: 'text', label: 'রিভিউ *', type: 'textarea', required: true,
      help: 'শুধু আসল কাস্টমারের আসল রিভিউ দিন। রিভিউ না থাকলে ওয়েবসাইটে এই অংশ দেখাবে না।' },
    { key: 'photo', label: 'কাস্টমারের ছবি (ঐচ্ছিক)', type: 'image' },
    { key: 'visible', label: 'ওয়েবসাইটে দেখাবে', type: 'check' }
  ], r => `${r.photo ? `<img src="${esc(r.photo)}" alt="" style="width:60px;height:60px;border-radius:980px">` : ''}
    <div class="grow"><b>${esc(r.name)}</b> <span style="color:#f59e0b">${'★'.repeat(r.rating)}</span>
    <span class="pill ${r.visible !== false ? '' : 'off'}">${r.visible !== false ? 'দেখাচ্ছে' : 'লুকানো'}</span>
    <div class="muted">${esc(r.text)}</div></div>`,
  'কোনো রিভিউ নেই। আসল কাস্টমারের রিভিউ যোগ করলে ওয়েবসাইটে দেখাবে।');
}
function renderBlog() {
  renderCollection('blog', 'Blog', [
    { key: 'title', label: 'শিরোনাম *', required: true, placeholder: 'যেমন: জন্মদিনের কেক অর্ডারের আগে যা জানবেন' },
    { key: 'cover', label: 'কভার ছবি', type: 'image' },
    { key: 'body', label: 'লেখা', type: 'textarea', rows: 10 },
    { key: 'status', label: 'অবস্থা', type: 'select', options: [['draft', 'Draft (লুকানো)'], ['published', 'Published (ওয়েবসাইটে দেখাবে)']] }
  ], b => `${b.cover ? `<img src="${esc(b.cover)}" alt="">` : ''}
    <div class="grow"><b>${esc(b.title)}</b>
    <span class="pill ${b.status === 'published' ? '' : 'off'}">${b.status === 'published' ? 'Published' : 'Draft'}</span></div>`,
  'কোনো ব্লগ পোস্ট নেই।');
}

// ---------- Store, Payment, SEO & Tracking ----------
async function renderStore() {
  settings = await api('/api/admin/settings');
  const s = settings;
  const status = (label, on) => `<span class="pill ${on ? '' : 'off'}">${label}: ${on ? 'চালু' : 'বন্ধ'}</span>`;
  $('#panel').innerHTML = `<h2>Store, Payment, SEO &amp; Tracking</h2>
  <form id="storeForm">
  <div class="card"><h3>দোকানের তথ্য</h3>
    <div class="grid2">
      <div class="field"><label>দোকানের নাম</label><input name="shopName" value="${esc(s.shopName || '')}"></div>
      <div class="field"><label>ঠিকানা</label><input name="address" value="${esc(s.address || '')}"></div>
      <div class="field"><label>ফোন নম্বর</label><input name="phone" value="${esc(s.phone)}"></div>
      <div class="field"><label>WhatsApp নম্বর</label><input name="whatsapp" value="${esc(s.whatsapp)}"></div>
      <div class="field"><label>ডেলিভারি এলাকা</label><input name="deliveryAreas" value="${esc(s.deliveryAreas)}"></div>
      <div class="field"><label>ডেলিভারি চার্জ (৳)</label><input name="deliveryCharge" type="number" min="0" value="${esc(s.deliveryCharge)}"></div>
      <div class="field"><label>কত টাকার অর্ডারে ফ্রি ডেলিভারি (0 = নেই)</label><input name="freeDeliveryMin" type="number" min="0" value="${esc(s.freeDeliveryMin)}"></div>
    </div>
    <label class="check"><input type="checkbox" name="shopOpen" ${s.shopOpen ? 'checked' : ''}> দোকান খোলা (বন্ধ করলে অর্ডার নেওয়া বন্ধ হবে)</label>
  </div>
  <div class="card"><h3>Payment</h3>
    <label class="check"><input type="checkbox" name="codEnabled" ${s.codEnabled !== false ? 'checked' : ''}> ক্যাশ অন ডেলিভারি (COD) চালু</label>
    <label class="check"><input type="checkbox" name="bkashEnabled" ${s.bkashEnabled ? 'checked' : ''}> bKash পেমেন্ট চালু</label>
    <div class="grid2">
      <div class="field"><label>bKash নম্বর</label><input name="bkashNumber" value="${esc(s.bkashNumber || '')}" placeholder="01XXXXXXXXX"></div>
      <div class="field"><label>bKash নির্দেশনা (checkout-এ দেখাবে)</label><input name="bkashInstructions" value="${esc(s.bkashInstructions || '')}" placeholder="Send Money করে TrxID WhatsApp-এ পাঠান"></div>
    </div>
  </div>
  <div class="card"><h3>Link-tree ও Social লিংক</h3>
    <div class="help">আলাদা <b>Link Tree</b> পেজে (<b>/link-tree</b>) এই লিংকগুলো বড় বাটন হিসেবে যাবে — সবার আগে Website।</div>
    <div class="grid2">
      <div class="field"><label>Website লিংক</label><input name="websiteUrl" value="${esc(s.websiteUrl || 'https://uniqueghoor.onrender.com/')}"></div>
      <div class="field"><label>Facebook লিংক</label><input name="facebookUrl" value="${esc(s.facebookUrl || '')}"></div>
      <div class="field"><label>TikTok লিংক</label><input name="tiktokUrl" value="${esc(s.tiktokUrl || '')}"></div>
      <div class="field"><label>Instagram লিংক</label><input name="instagramUrl" value="${esc(s.instagramUrl || '')}"></div>
      <div class="field"><label>Link Tree পেজের Title</label><input name="linkTreeTitle" value="${esc(s.linkTreeTitle || 'Link Tree')}"></div>
      <div class="field"><label>Link Tree Tagline</label><input name="linkTreeTagline" value="${esc(s.linkTreeTagline || '')}"></div>
    </div>
  </div>
  <div class="card"><h3>SEO (Google-এ দেখানোর জন্য)</h3>
    <div class="help">Google Search Console verification (meta tag + HTML file) ওয়েবসাইটে বসানো আছে — ওটা মুছবেন না, মুছলে Google-এর মালিকানা যাচাই বাতিল হয়ে যাবে।</div>
    <div class="field"><label>SEO Title</label><input name="seoTitle" value="${esc(s.seoTitle || '')}" placeholder="Unique Ghoor | সাভারে কেক অর্ডার — Birthday Cake Home Delivery in Savar"></div>
    <div class="grid2">
      <div class="field"><label>মূল প্রতিষ্ঠান (Parent Organization)</label><input name="parentOrg" value="${esc(s.parentOrg || 'Roisul Group Of Industry')}"></div>
      <div class="field"><label>Footer / Link Tree-তে দেখানো লাইন</label><input name="parentOrgLine" value="${esc(s.parentOrgLine || 'Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান')}"></div>
    </div>
    <div class="help">খালি রাখলে উপরের default SEO Title/Description Google-এ যাবে। প্রতিটা কেকের আলাদা Google page আছে: <b>/product/কেকের-id</b> — sitemap-এ নিজে নিজে যোগ হয়।</div>
    <div class="field"><label>SEO Description</label><textarea name="seoDescription" rows="2" placeholder="Unique Ghoor সাভারের কেকের দোকান — জন্মদিনের কাস্টম কেক, চকলেট, ভ্যানিলা, রেড ভেলভেট, রসমালাই। হাফ পাউন্ড ৳200, ১ পাউন্ড ৳400, ২ পাউন্ড ৳800। সাভারে হোম ডেলিভারি, ক্যাশ অন ডেলিভারি।">${esc(s.seoDescription || '')}</textarea></div>
  </div>
  <div class="card"><h3>Tracking — Pixel সেটআপ</h3>
    <p style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px">
      ${status('Facebook Pixel', !!s.fbPixelId)} ${status('Conversions API', !!s.metaCapiTokenSet)}
      ${status('GA4', !!s.ga4Id)} ${status('GTM', !!s.gtmId)} ${status('TikTok Pixel', !!s.tiktokPixelId)}
    </p>
    <div class="help"><b>Pixel ID কোথায় পাবেন:</b> Facebook Events Manager (business.facebook.com/events_manager) → Data Sources →
    আপনার Pixel বেছে নিন → উপরে ID নম্বরটা দেখাবে, সেটা কপি করে নিচে বসান। ID বসালেই ওয়েবসাইটে PageView, ViewContent,
    AddToCart, InitiateCheckout, Purchase, Search, Contact — সব event নিজে নিজে যাবে।<br>
    <b>Event এসেছে কিনা দেখতে:</b> Events Manager → আপনার Pixel → Test Events ট্যাব খুলে রেখে ওয়েবসাইটে ঢুকুন/অর্ডার করুন,
    event গুলো ওখানে live দেখাবে।</div>
    <div class="field"><label>Facebook Pixel ID (শুধু সংখ্যা)</label>
      <input name="fbPixelId" value="${esc(s.fbPixelId || '')}" placeholder="যেমন: 123456789012345" inputmode="numeric"></div>
    <div class="field"><label>Meta Conversions API Access Token (ঐচ্ছিক, সার্ভার থেকে Purchase পাঠাতে)</label>
      <input name="metaCapiToken" type="password" value="" placeholder="${s.metaCapiTokenSet ? 'সেট করা আছে — বদলাতে নতুন token দিন' : 'Events Manager → Settings → Conversions API → Generate access token'}">
      <div class="help">Token শুধু সার্ভারে থাকে, ওয়েবসাইটে বা এই পেজে আর দেখানো হয় না।
      ${s.metaCapiTokenSet ? '<label class="check"><input type="checkbox" name="clearMetaCapiToken"> সেভ করা token মুছে ফেলুন</label>' : ''}</div></div>
    <div class="field"><label>Test Event Code (ঐচ্ছিক, টেস্টের সময়)</label>
      <input name="metaTestEventCode" value="${esc(s.metaTestEventCode || '')}" placeholder="TEST12345">
      <div class="help">Events Manager → Test Events ট্যাবে code-টা পাবেন। টেস্ট শেষ হলে মুছে সেভ করুন।</div></div>
    <div class="grid2">
      <div class="field"><label>Google Analytics 4 Measurement ID</label>
        <input name="ga4Id" value="${esc(s.ga4Id || '')}" placeholder="G-XXXXXXXXXX">
        <div class="help">analytics.google.com → Admin → Data Streams → Measurement ID</div></div>
      <div class="field"><label>Google Tag Manager ID</label>
        <input name="gtmId" value="${esc(s.gtmId || '')}" placeholder="GTM-XXXXXXX">
        <div class="help">tagmanager.google.com → Container ID</div></div>
      <div class="field"><label>TikTok Pixel ID</label>
        <input name="tiktokPixelId" value="${esc(s.tiktokPixelId || '')}" placeholder="TikTok Events Manager থেকে ID">
        <div class="help">ads.tiktok.com → Tools → Events → Web Events → Pixel ID</div></div>
    </div>
    <div class="actions">
      <button type="button" class="btn btn-dark" id="testEventBtn">Test event পাঠান</button>
    </div>
    <div class="help" id="testEventHelp">আগে Pixel ID বসিয়ে সেভ করুন, তারপর এই বাটন চাপ দিন।
    তারপর Events Manager → Test Events-এ গিয়ে দেখুন "PageView" আর "UniqueGhoorTest" event এসেছে কিনা।</div>
  </div>
  <div id="storeMsg"></div>
  <button type="submit" class="btn btn-orange">সব সেভ করুন</button>
  </form>`;
  $('#testEventBtn').onclick = () => {
    const st = settings;
    if (!st.fbPixelId && !st.ga4Id && !st.gtmId && !st.tiktokPixelId) {
      toast('আগে Pixel/GA ID বসিয়ে সেভ করুন'); return;
    }
    if (!window.fbq && st.fbPixelId) {
      window.fbq = window.fbq || function () { (window.fbq.queue = window.fbq.queue || []).push(arguments); };
      const el = document.createElement('script'); el.async = true;
      el.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.appendChild(el);
      fbq('init', st.fbPixelId);
    }
    if (window.fbq) { fbq('track', 'PageView'); fbq('trackCustom', 'UniqueGhoorTest'); }
    if (st.ga4Id) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      const el = document.createElement('script'); el.async = true;
      el.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(st.ga4Id);
      document.head.appendChild(el);
      gtag('js', new Date()); gtag('config', st.ga4Id);
      gtag('event', 'unique_ghoor_test');
    }
    $('#testEventHelp').innerHTML = '<b>Test event পাঠানো হয়েছে।</b> এখন Events Manager → আপনার Pixel → ' +
      '<b>Test Events</b> ট্যাবে যান — PageView আর UniqueGhoorTest দেখা উচিত। ' +
      'না এলে Pixel ID ঠিক আছে কিনা আর ad-blocker বন্ধ আছে কিনা দেখুন।';
    toast('Test event পাঠানো হয়েছে');
  };
  $('#storeForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {};
    ['shopName','address','phone','whatsapp','deliveryAreas','bkashNumber','bkashInstructions',
     'seoTitle','seoDescription','parentOrg','parentOrgLine','fbPixelId','ga4Id','gtmId','tiktokPixelId','metaTestEventCode',
     'websiteUrl','facebookUrl','tiktokUrl','instagramUrl','linkTreeTitle','linkTreeTagline']
      .forEach(k => payload[k] = fd.get(k));
    payload.deliveryCharge = fd.get('deliveryCharge');
    payload.freeDeliveryMin = fd.get('freeDeliveryMin');
    payload.shopOpen = !!fd.get('shopOpen');
    payload.codEnabled = !!fd.get('codEnabled');
    payload.bkashEnabled = !!fd.get('bkashEnabled');
    if (fd.get('metaCapiToken')) payload.metaCapiToken = fd.get('metaCapiToken');
    if (fd.get('clearMetaCapiToken')) payload.clearMetaCapiToken = true;
    if (await saveSettings(payload, $('#storeMsg'))) renderStore();
  };
}

// ---------- Email & Password + multiple admin users ----------
async function renderAccount() {
  const [acc, st] = await Promise.all([api('/api/admin/account'), api('/api/admin/settings')]);
  settings = st;
  const isOwner = acc.role === 'owner';
  const userRow = u => `<div class="row-item user-row">
      <div class="grow"><b>${esc(u.name || 'Admin')}</b>
        <span class="pill ${u.active ? '' : 'off'}">${u.active ? 'চালু' : 'বন্ধ'}</span>
        <div class="muted">${esc(u.email)} · Password: ${esc(u.passwordMasked)} ·
        শেষ বদল: ${fmtDate(u.passwordChangedAt)} · শেষ login: ${fmtDate(u.lastLoginAt)}</div></div>
      <button type="button" class="btn btn-outline btn-sm" data-user-edit="${esc(u.id)}">এডিট</button>
      <button type="button" class="btn btn-outline btn-sm" data-user-reset="${esc(u.id)}">Password reset</button>
      <button type="button" class="btn btn-danger btn-sm" data-user-del="${esc(u.id)}">ডিলিট</button>
    </div><div id="userForm-${esc(u.id)}"></div>`;
  $('#panel').innerHTML = `<h2>Email &amp; Password</h2>
  <div class="card"><h3>${isOwner ? 'Owner account' : 'আপনার account'}</h3>
    <div class="help"><b>Password কেন দেখা যায় না:</b> নিরাপত্তার জন্য password আসল আকারে কোথাও সেভ হয় না —
    তালা দেওয়া (hashed) আকারে থাকে, তাই <b>admin নিজেও কারো password দেখতে পারে না</b>, শুধু মিলিয়ে দেখা যায়।
    Password ভুলে গেলে নতুন password সেট (reset) করে দিতে হয়। নতুন password লেখার সময় চোখের বাটনে চাপ দিলে
    নিজের লেখাটা দেখে নিতে পারবেন।</div>
    <div class="row-item"><div class="grow">
      <b>${esc(isOwner ? (acc.ownerEmail || 'Owner') : (acc.name || acc.email))}</b>
      <span class="pill">${isOwner ? 'Owner' : 'Admin'}</span>
      <div class="muted">${isOwner ? esc(acc.ownerEmail || 'Email সেট করা হয়নি') : esc(acc.email)} ·
      Password: ${esc(acc.passwordMasked)}${isOwner
        ? ' · শেষ বদল: ' + fmtDate(acc.ownerPasswordChangedAt) +
          (acc.ownerPasswordSource === 'panel' ? ' (এই প্যানেল থেকে সেট করা)' : ' (Render-এ সেট করা)')
        : ''}</div>
    </div></div>
    ${isOwner ? `<form id="emailForm" style="margin-top:16px">
      <div class="field"><label>Owner email (এই email + password দিয়েও login হবে)</label>
      <input name="adminEmail" type="email" value="${esc(settings.adminEmail || '')}" placeholder="you@example.com"></div>
      <button type="submit" class="btn btn-orange">Email সেভ করুন</button>
    </form>` : '<div class="help">Email, password আর অন্য admin যোগ করা — এগুলো শুধু Owner করতে পারবেন।</div>'}
  </div>
  ${isOwner ? `<div class="card"><h3>Owner password বদলান</h3>
    <div class="help">এখানে password বদলালে নতুন password তালা দিয়ে (salted hash) সেভ হবে এবং
    <b>এরপর থেকে এটাই login password</b> — Render-এর পুরনো ADMIN_PASSWORD আর কাজ করবে না। নতুন password মনে রাখুন।</div>
    <form id="pwForm">
      ${pwField('বর্তমান password', 'currentPassword', 'required autocomplete="current-password"')}
      ${pwField('নতুন password (কমপক্ষে 8 অক্ষর)', 'newPassword', 'required minlength="8" autocomplete="new-password"')}
      ${pwField('নতুন password আবার লিখুন', 'confirmPassword', 'required minlength="8" autocomplete="new-password"')}
      <div id="pwMsg"></div>
      <button type="submit" class="btn btn-orange">Password বদলান</button>
    </form>
  </div>
  <div class="card"><h3>অন্য Admin-রা (email + password)</h3>
    <div class="help">যাকে admin বানাবেন, তার email আর একটা password আপনি সেট করে দিন — সে ওই email + password দিয়ে
    এই প্যানেলে login করে দোকান চালাতে পারবে। কাউকে বন্ধ (inactive) করলে বা password reset করলে তার চলতি login
    সাথে সাথে বন্ধ হয়ে যাবে। Pixel/tracking আর user ব্যবস্থাপনা শুধু Owner-এর হাতে থাকবে।</div>
    <div id="userList">${acc.users.map(userRow).join('') || '<p class="muted">এখনো অন্য admin যোগ করা হয়নি।</p>'}</div>
    <h3 style="margin-top:24px">নতুন Admin যোগ করুন</h3>
    <form id="addUserForm">
      <div class="grid2">
        <div class="field"><label>নাম</label><input name="name" placeholder="যেমন: রফিক"></div>
        <div class="field"><label>Email *</label><input name="email" type="email" required placeholder="rafiq@example.com"></div>
      </div>
      ${pwField('Password সেট করুন (কমপক্ষে 8 অক্ষর) *', 'password', 'required minlength="8" autocomplete="new-password"')}
      <div id="addUserMsg"></div>
      <button type="submit" class="btn btn-orange">Admin যোগ করুন</button>
    </form>
  </div>` : ''}`;
  bindEyes($('#panel'));
  if (!isOwner) return;
  $('#emailForm').onsubmit = async e => {
    e.preventDefault();
    const email = new FormData(e.target).get('adminEmail');
    if (await saveSettings({ adminEmail: email })) { adminEmail = email; toast('Email সেভ হয়েছে'); renderAccount(); }
  };
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get('newPassword') !== fd.get('confirmPassword')) {
      $('#pwMsg').innerHTML = '<div class="err">দুইবার লেখা নতুন password মিলছে না</div>'; return;
    }
    try {
      await api('/api/admin/password', { method: 'POST', body: JSON.stringify({
        currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword') }) });
      toast('Password বদলে গেছে'); renderAccount();
    } catch (err) { $('#pwMsg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
  $('#addUserForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/admin/users', { method: 'POST', body: JSON.stringify({
        name: fd.get('name'), email: fd.get('email'), password: fd.get('password') }) });
      toast('Admin যোগ হয়েছে'); renderAccount();
    } catch (err) { $('#addUserMsg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
  const byId = id => acc.users.find(u => u.id === id);
  document.querySelectorAll('[data-user-del]').forEach(b => b.onclick = async () => {
    const u = byId(b.dataset.userDel);
    if (!confirm('"' + (u.name || u.email) + '" admin ডিলিট করবেন? সে আর login করতে পারবে না।')) return;
    await api('/api/admin/users/' + encodeURIComponent(u.id), { method: 'DELETE' });
    toast('ডিলিট হয়েছে'); renderAccount();
  });
  document.querySelectorAll('[data-user-edit]').forEach(b => b.onclick = () => {
    const u = byId(b.dataset.userEdit), box = document.getElementById('userForm-' + u.id);
    box.innerHTML = `<form class="card user-edit" style="box-shadow:none;border:1px solid var(--line)">
      <div class="grid2">
        <div class="field"><label>নাম</label><input name="name" value="${esc(u.name || '')}"></div>
        <div class="field"><label>Email</label><input name="email" type="email" value="${esc(u.email)}"></div>
      </div>
      <label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> চালু (বন্ধ করলে login করতে পারবে না)</label>
      <div class="actions"><button type="submit" class="btn btn-orange btn-sm">সেভ করুন</button>
      <button type="button" class="btn btn-outline btn-sm" data-cancel>বাতিল</button></div></form>`;
    box.querySelector('[data-cancel]').onclick = () => { box.innerHTML = ''; };
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/admin/users/' + encodeURIComponent(u.id), { method: 'PUT', body: JSON.stringify({
          name: fd.get('name'), email: fd.get('email'), active: !!fd.get('active') }) });
        toast('সেভ হয়েছে'); renderAccount();
      } catch (err) { toast(err.message); }
    };
  });
  document.querySelectorAll('[data-user-reset]').forEach(b => b.onclick = () => {
    const u = byId(b.dataset.userReset), box = document.getElementById('userForm-' + u.id);
    box.innerHTML = `<form class="card user-edit" style="box-shadow:none;border:1px solid var(--line)">
      ${pwField('নতুন password (কমপক্ষে 8 অক্ষর)', 'password', 'required minlength="8" autocomplete="new-password"')}
      <div class="help">Reset করলে তার পুরনো password আর চলতি login দুটোই বন্ধ হয়ে যাবে। নতুন passwordটা তাকে জানিয়ে দিন।</div>
      <div class="actions"><button type="submit" class="btn btn-orange btn-sm">Password reset করুন</button>
      <button type="button" class="btn btn-outline btn-sm" data-cancel>বাতিল</button></div></form>`;
    bindEyes(box);
    box.querySelector('[data-cancel]').onclick = () => { box.innerHTML = ''; };
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      try {
        await api('/api/admin/users/' + encodeURIComponent(u.id) + '/reset-password',
          { method: 'POST', body: JSON.stringify({ password: new FormData(e.target).get('password') }) });
        toast('Password reset হয়েছে'); renderAccount();
      } catch (err) { toast(err.message); }
    };
  });
}

boot();



// ---------- course: recorded videos (link + direct upload) + offline home class ----------
let courseData = null, enrollments = [], enrollQuery = '', enrollMode = '', lessonDraft = [], courseMeta = {};
const OFFLINE_DAYS = ['শনিবার', 'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার'];
const fmtSize = b => !b ? '' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
async function renderCourse() {
  const data = await api('/api/admin/course');
  courseData = data.course; enrollments = data.enrollments || []; courseMeta = data;
  lessonDraft = JSON.parse(JSON.stringify(courseData.lessons || []));
  lessonDraft.forEach(l => { if (!Array.isArray(l.videos)) l.videos = l.videoUrl ? [{ title: l.title, kind: 'link', url: l.videoUrl }] : []; });
  const c = courseData, o = c.offline || {};
  const pending = enrollments.filter(e => e.status === 'pending').length;
  const seats = data.offlineSeats || { taken: 0, limit: 0 };
  $('#panel').innerHTML = `<h2>Course — ভিডিও কোর্স + বাসায় ক্লাস</h2>
  <p class="muted">স্টুডেন্টরা <b>/course</b> পেজ থেকে bKash-এ টাকা পাঠিয়ে TrxID দিয়ে ভর্তি হবে — রেকর্ডেড ভিডিও অথবা বাসায় এসে শেখা, যেটা চালু রাখবেন।
  আপনি নিচে পেমেন্ট চেক করে <b>Approve</b> করলেই তাদের login-এ ভিডিও / ক্লাসের ঠিকানা চালু হবে।
  ${pending ? `<b style="color:#d95d0e">${pending}টি ভর্তি approve-এর অপেক্ষায় আছে।</b>` : ''}</p>
  <form id="courseForm" class="card">
    <h3>কোর্সের তথ্য</h3>
    <div class="field"><label>কোর্সের নাম (Title)</label><input name="title" value="${esc(c.title)}" required></div>
    <div class="field"><label>ছোট লাইন (Subtitle)</label><input name="subtitle" value="${esc(c.subtitle || '')}"></div>
    <div class="field"><label>বিবরণ (Description)</label><textarea name="description" rows="4">${esc(c.description || '')}</textarea></div>
    ${imgField('courseImage', c.image || '', 'কোর্সের ছবি (আপলোড বা লিংক)')}
    <div class="field"><label>Preview ভিডিও লিংক (সবার জন্য ফ্রি, চাইলে খালি রাখুন)</label>
      <input name="previewVideoUrl" value="${esc(c.previewVideoUrl || '')}" placeholder="YouTube / TikTok / Facebook / mp4 লিংক"></div>
    <label class="check"><input type="checkbox" name="active" ${c.active !== false ? 'checked' : ''}> কোর্সে ভর্তি চালু আছে</label>
    <div class="field"><label>যা শিখবে (প্রতি লাইনে একটা)</label>
      <textarea name="learn" rows="4">${esc((c.learn || []).join('\n'))}</textarea></div>

    <h3>রেকর্ডেড ভিডিও কোর্স</h3>
    <label class="check"><input type="checkbox" name="recordedEnabled" ${c.recordedEnabled !== false ? 'checked' : ''}> রেকর্ডেড ভিডিওতে ভর্তি চালু</label>
    <div style="display:flex;gap:14px;flex-wrap:wrap">
      <div class="field" style="flex:1;min-width:150px"><label>ভিডিও কোর্সের দাম (টাকা)</label>
        <input name="price" type="number" min="1" value="${esc(c.price)}" required></div>
      <div class="field" style="flex:1;min-width:150px"><label>আগের দাম (অফার দেখাতে চাইলে)</label>
        <input name="comparePrice" type="number" min="0" value="${esc(c.comparePrice || '')}" placeholder="খালি রাখলে অফার দেখাবে না"></div>
    </div>
    <p class="muted">প্রতিটা লেসনে <b>একাধিক ভিডিও</b> যোগ করা যাবে — লিংক দিয়ে (YouTube unlisted / TikTok / Facebook / mp4)
    অথবা <b>computer থেকে সরাসরি upload</b> করে (MP4/WebM/MOV — MP4 সব ফোনে সবচেয়ে ভালো চলে, সর্বোচ্চ ${esc(data.maxVideoUploadMb || 80)}MB)।
    বড় বা লম্বা ভিডিওর জন্য YouTube Unlisted লিংক দ্রুত ও ভালো; ছোট ভিডিও সরাসরি upload করুন।
    <b>ফ্রি প্রিভিউ</b> লেসন ভর্তি ছাড়াই সবাই দেখতে পারবে, বাকিগুলো শুধু approve করা স্টুডেন্টরা।</p>
    <div id="lessonRows"></div>
    <button type="button" class="btn btn-outline btn-sm" id="addLesson">+ আরেকটা লেসন</button>

    <h3 style="margin-top:28px">বাসায় এসে শেখা (Offline ক্লাস)</h3>
    <p class="muted">স্টুডেন্টরা বাসায় এসে সপ্তাহে একদিন শিখবে। চালু করতে ক্লাসের দিন, সময়, আসন সংখ্যা আর বাসার ঠিকানা বসিয়ে টিক দিন।
    <b>বাসার সঠিক ঠিকানা ওয়েবসাইটে সবাই দেখবে না</b> — শুধু approve করা offline স্টুডেন্টরা login করে দেখবে। সবাই শুধু এলাকা (যেমন সাভার) দেখবে।
    ${o.enabled ? `<br>আসন: <b>${seats.taken}/${seats.limit || '—'}</b> ভর্তি হয়েছে (pending + approved)।` : ''}</p>
    <label class="check"><input type="checkbox" name="offlineEnabled" ${o.enabled ? 'checked' : ''}> বাসায় ক্লাসে ভর্তি চালু</label>
    <div style="display:flex;gap:14px;flex-wrap:wrap">
      <div class="field" style="flex:1;min-width:150px"><label>ক্লাসের দিন (সপ্তাহে একদিন)</label>
        <select name="offlineDay"><option value="">দিন বেছে নিন</option>
        ${OFFLINE_DAYS.map(d => `<option value="${d}" ${o.day === d ? 'selected' : ''}>প্রতি ${d}</option>`).join('')}</select></div>
      <div class="field" style="flex:1;min-width:150px"><label>ক্লাসের সময়</label>
        <input name="offlineTime" value="${esc(o.time || '')}" placeholder="যেমন: বিকাল ৪টা – ৬টা"></div>
      <div class="field" style="flex:1;min-width:130px"><label>কতক্ষণ ক্লাস</label>
        <input name="offlineDuration" value="${esc(o.duration || '')}" placeholder="যেমন: ২ ঘণ্টা"></div>
    </div>
    <div style="display:flex;gap:14px;flex-wrap:wrap">
      <div class="field" style="flex:1;min-width:130px"><label>মোট ক্লাস (সপ্তাহ)</label>
        <input name="offlineTotalClasses" type="number" min="0" value="${esc(o.totalClasses || '')}" placeholder="যেমন: 4"></div>
      <div class="field" style="flex:1;min-width:130px"><label>আসন সংখ্যা (seat limit)</label>
        <input name="offlineSeatLimit" type="number" min="0" value="${esc(o.seatLimit || '')}" placeholder="যেমন: 10"></div>
      <div class="field" style="flex:1;min-width:150px"><label>শুরুর তারিখ (চাইলে)</label>
        <input name="offlineStartDate" type="date" value="${esc(o.startDate || '')}"></div>
      <div class="field" style="flex:1;min-width:130px"><label>বাসায় ক্লাসের দাম (টাকা)</label>
        <input name="offlinePrice" type="number" min="1" value="${esc(o.price || c.price)}"></div>
    </div>
    <div class="field"><label>এলাকা (সবাই দেখবে)</label>
      <input name="offlineArea" value="${esc(o.area || 'সাভার')}" placeholder="যেমন: সাভার"></div>
    <div class="field"><label>বাসার সঠিক ঠিকানা (শুধু approve করা স্টুডেন্টরা দেখবে)</label>
      <textarea name="offlineAddress" rows="2" placeholder="বাসা/হোল্ডিং, রোড, এলাকা, সাভার">${esc(o.address || '')}</textarea></div>
    <div class="field"><label>স্টুডেন্টদের জন্য নির্দেশনা (শুধু approve করা স্টুডেন্টরা দেখবে, প্রতি লাইনে একটা)</label>
      <textarea name="offlineInstructions" rows="3" placeholder="যেমন: ক্লাসের ১০ মিনিট আগে আসুন&#10;খাতা-কলম নিয়ে আসুন">${esc(o.instructions || '')}</textarea></div>
    <div class="field"><label>বাসায় ক্লাসের বিবরণ (সবাই দেখবে, প্রতি লাইনে একটা)</label>
      <textarea name="offlineDescription" rows="3" placeholder="যেমন: নিজের হাতে কেক বানিয়ে শিখবেন">${esc(o.description || '')}</textarea></div>
    <label class="check"><input type="checkbox" name="offlineIncludeVideos" ${o.includeVideos ? 'checked' : ''}> বাসায় ক্লাসের স্টুডেন্টরাও রেকর্ডেড ভিডিও দেখতে পারবে</label>

    <p class="muted">পেমেন্ট নেওয়া হবে bKash নম্বরে: <b>${esc(data.bkashNumber)}</b>
    (বদলাতে Store, Payment সেকশনে bKash নম্বর বসান)</p>
    <div id="courseMsg" style="margin-top:14px"></div>
    <button class="btn btn-orange btn-block" type="submit" style="margin-top:10px">কোর্স সেভ করুন</button>
  </form>
  <div class="card" style="margin-top:20px">
    <h3>স্টুডেন্ট ভর্তি (Enrollments)</h3>
    <div class="search-row"><input id="enrollSearch" placeholder="নাম, মোবাইল বা TrxID দিয়ে খুঁজুন" value="${esc(enrollQuery)}">
    <select id="enrollModeFilter" aria-label="কোর্সের ধরন">
      <option value="" ${enrollMode === '' ? 'selected' : ''}>সব ধরন</option>
      <option value="recorded" ${enrollMode === 'recorded' ? 'selected' : ''}>রেকর্ডেড ভিডিও</option>
      <option value="offline" ${enrollMode === 'offline' ? 'selected' : ''}>বাসায় ক্লাস</option>
    </select>
    <button type="button" class="btn btn-dark" id="enrollSearchBtn">খুঁজুন</button></div>
    <div id="enrollList"></div>
  </div>`;
  bindImgUploads($('#panel'));
  renderLessonRows();
  renderEnrollments();
  $('#addLesson').onclick = () => {
    syncLessonDraft();
    lessonDraft.push({ id: '', title: '', description: '', videos: [], freePreview: false });
    renderLessonRows();
  };
  const loadEnrollments = async () => {
    enrollQuery = $('#enrollSearch').value.trim();
    enrollMode = $('#enrollModeFilter').value;
    const qs = new URLSearchParams();
    if (enrollQuery) qs.set('q', enrollQuery);
    if (enrollMode) qs.set('mode', enrollMode);
    enrollments = await api('/api/admin/enrollments' + (qs.toString() ? '?' + qs : ''));
    renderEnrollments();
  };
  $('#enrollSearchBtn').onclick = loadEnrollments;
  $('#enrollModeFilter').onchange = loadEnrollments;
  $('#courseForm').onsubmit = async e => {
    e.preventDefault();
    syncLessonDraft();
    const fd = new FormData(e.target);
    try {
      const out = await api('/api/admin/course', { method: 'PUT', body: JSON.stringify({
        title: fd.get('title'), subtitle: fd.get('subtitle'), description: fd.get('description'),
        image: document.getElementById('courseImage').value,
        previewVideoUrl: fd.get('previewVideoUrl'),
        price: Number(fd.get('price')), comparePrice: fd.get('comparePrice') === '' ? null : Number(fd.get('comparePrice')),
        active: !!fd.get('active'), recordedEnabled: !!fd.get('recordedEnabled'),
        learn: String(fd.get('learn') || '').split('\n').map(x => x.trim()).filter(Boolean),
        lessons: lessonDraft,
        offline: {
          enabled: !!fd.get('offlineEnabled'), day: fd.get('offlineDay'), time: fd.get('offlineTime'),
          duration: fd.get('offlineDuration'), totalClasses: Number(fd.get('offlineTotalClasses') || 0),
          seatLimit: Number(fd.get('offlineSeatLimit') || 0), startDate: fd.get('offlineStartDate'),
          area: fd.get('offlineArea'), address: fd.get('offlineAddress'),
          instructions: fd.get('offlineInstructions'), description: fd.get('offlineDescription'),
          price: Number(fd.get('offlinePrice') || 0), includeVideos: !!fd.get('offlineIncludeVideos')
        }
      }) });
      courseData = out.course;
      toast('কোর্স সেভ হয়েছে, /course পেজে এখনই দেখাবে');
      renderCourse();
    } catch (err) { $('#courseMsg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
function syncLessonDraft() {
  document.querySelectorAll('[data-lesson]').forEach(row => {
    const i = +row.dataset.lesson;
    if (!lessonDraft[i]) return;
    lessonDraft[i].title = row.querySelector('[data-lf="title"]').value;
    lessonDraft[i].description = row.querySelector('[data-lf="description"]').value;
    lessonDraft[i].freePreview = row.querySelector('[data-lf="freePreview"]').checked;
    row.querySelectorAll('[data-video]').forEach(vrow => {
      const j = +vrow.dataset.video, v = lessonDraft[i].videos[j];
      if (!v) return;
      v.title = vrow.querySelector('[data-vf="title"]').value;
      v.kind = vrow.querySelector('[data-vf="kind"]').value;
      const urlInp = vrow.querySelector('[data-vf="url"]');
      if (urlInp) v.url = urlInp.value;
    });
  });
}
function renderLessonRows() {
  const wrap = $('#lessonRows'); if (!wrap) return;
  wrap.innerHTML = lessonDraft.map((l, i) => `<div class="lesson-row" data-lesson="${i}">
    <div class="field"><label>লেসন ${i + 1} — নাম</label>
      <input data-lf="title" value="${esc(l.title)}" placeholder="যেমন: স্পঞ্জ কেক বানানো"></div>
    <div class="field"><label>ছোট বিবরণ (চাইলে)</label>
      <input data-lf="description" value="${esc(l.description || '')}"></div>
    <div data-video-rows>
    ${(l.videos || []).map((v, j) => `<div class="video-row" data-video="${j}">
      <div class="field"><label>ভিডিও ${j + 1} — নাম</label>
        <input data-vf="title" value="${esc(v.title || '')}" placeholder="যেমন: স্পঞ্জ বানানো — পার্ট ১"></div>
      <div class="field"><label>ভিডিও কিভাবে দেবেন?</label>
        <select data-vf="kind">
          <option value="link" ${v.kind !== 'upload' ? 'selected' : ''}>ভিডিও লিংক (YouTube / TikTok / Facebook / mp4)</option>
          <option value="upload" ${v.kind === 'upload' ? 'selected' : ''}>Computer থেকে সরাসরি upload</option>
        </select></div>
      ${v.kind === 'upload' ? `
        ${v.mediaId ? `<p class="muted">Upload করা আছে: <b>${esc(v.filename || 'ভিডিও')}</b> ${v.size ? '(' + fmtSize(v.size) + ')' : ''}
          — <a href="/course/media/${esc(v.mediaId)}" target="_blank" rel="noopener">দেখুন</a></p>` : ''}
        <div class="field"><label>${v.mediaId ? 'নতুন ভিডিও upload করে বদলান' : 'ভিডিও ফাইল বেছে নিন (MP4/WebM/MOV, সর্বোচ্চ ' + esc(courseMeta.maxVideoUploadMb || 80) + 'MB)'}</label>
          <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" data-video-file></div>
        <div class="upload-progress"><i></i></div>
        <p class="muted" data-upload-status></p>`
      : `<div class="field"><label>ভিডিও লিংক</label>
          <input data-vf="url" value="${esc(v.url || '')}" placeholder="https://youtube.com/watch?v=…"></div>`}
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="btn btn-outline btn-sm" data-video-move="-1" data-li="${i}" data-vi="${j}" ${j === 0 ? 'disabled' : ''}>ভিডিও উপরে</button>
        <button type="button" class="btn btn-outline btn-sm" data-video-move="1" data-li="${i}" data-vi="${j}" ${j === l.videos.length - 1 ? 'disabled' : ''}>ভিডিও নিচে</button>
        <button type="button" class="btn btn-outline btn-sm" data-video-del data-li="${i}" data-vi="${j}">ভিডিও বাদ দিন</button>
      </div>
    </div>`).join('')}
    </div>
    <button type="button" class="btn btn-outline btn-sm" data-video-add="${i}">+ এই লেসনে আরেকটা ভিডিও</button>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px">
      <label class="check"><input type="checkbox" data-lf="freePreview" ${l.freePreview ? 'checked' : ''}> ফ্রি প্রিভিউ (সবাই দেখতে পারবে)</label>
      <span style="margin-left:auto;display:flex;gap:6px">
        <button type="button" class="btn btn-outline btn-sm" data-lesson-move="-1" data-idx="${i}" ${i === 0 ? 'disabled' : ''}>লেসন উপরে</button>
        <button type="button" class="btn btn-outline btn-sm" data-lesson-move="1" data-idx="${i}" ${i === lessonDraft.length - 1 ? 'disabled' : ''}>লেসন নিচে</button>
        <button type="button" class="btn btn-outline btn-sm" data-lesson-del="${i}">লেসন বাদ দিন</button>
      </span>
    </div>
  </div>`).join('') || '<p class="muted">এখনো লেসন নেই — "+ আরেকটা লেসন" চাপুন।</p>';
  wrap.querySelectorAll('[data-lesson-del]').forEach(b => b.onclick = () => {
    syncLessonDraft(); lessonDraft.splice(+b.dataset.lessonDel, 1); renderLessonRows();
  });
  wrap.querySelectorAll('[data-lesson-move]').forEach(b => b.onclick = () => {
    syncLessonDraft();
    const i = +b.dataset.idx, j = i + (+b.dataset.lessonMove);
    [lessonDraft[i], lessonDraft[j]] = [lessonDraft[j], lessonDraft[i]];
    renderLessonRows();
  });
  wrap.querySelectorAll('[data-video-add]').forEach(b => b.onclick = () => {
    syncLessonDraft();
    lessonDraft[+b.dataset.videoAdd].videos.push({ id: '', title: '', kind: 'link', url: '' });
    renderLessonRows();
  });
  wrap.querySelectorAll('[data-video-del]').forEach(b => b.onclick = () => {
    syncLessonDraft();
    lessonDraft[+b.dataset.li].videos.splice(+b.dataset.vi, 1);
    renderLessonRows();
    toast('ভিডিও বাদ দেওয়া হয়েছে — কোর্স সেভ করলে ফাইলটাও মুছে যাবে');
  });
  wrap.querySelectorAll('[data-video-move]').forEach(b => b.onclick = () => {
    syncLessonDraft();
    const vids = lessonDraft[+b.dataset.li].videos;
    const j = +b.dataset.vi, k = j + (+b.dataset.videoMove);
    [vids[j], vids[k]] = [vids[k], vids[j]];
    renderLessonRows();
  });
  wrap.querySelectorAll('[data-vf="kind"]').forEach(sel => sel.onchange = () => {
    syncLessonDraft(); renderLessonRows();
  });
  wrap.querySelectorAll('[data-video-file]').forEach(inp => inp.onchange = () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    const lessonRow = inp.closest('[data-lesson]'), videoRow = inp.closest('[data-video]');
    const li = +lessonRow.dataset.lesson, vi = +videoRow.dataset.video;
    syncLessonDraft();
    uploadCourseVideo(file, videoRow, (media) => {
      const v = lessonDraft[li].videos[vi];
      v.kind = 'upload'; v.mediaId = media.id; v.filename = media.filename;
      v.contentType = media.contentType; v.size = media.size; v.url = '';
      if (!v.title) v.title = file.name.replace(/\.[^.]+$/, '');
      renderLessonRows();
      toast('ভিডিও upload হয়েছে — এখন "কোর্স সেভ করুন" চাপুন');
    });
  });
}
function uploadCourseVideo(file, videoRow, done) {
  const maxMb = courseMeta.maxVideoUploadMb || 80;
  const status = videoRow.querySelector('[data-upload-status]');
  const bar = videoRow.querySelector('.upload-progress');
  const fill = bar ? bar.querySelector('i') : null;
  if (!/\.(mp4|webm|mov)$/i.test(file.name)) {
    if (status) status.innerHTML = '<span style="color:#8c1d1d">শুধু MP4, WebM বা MOV ভিডিও upload করা যাবে।</span>';
    return;
  }
  if (file.size > maxMb * 1024 * 1024) {
    if (status) status.innerHTML = '<span style="color:#8c1d1d">ভিডিও অনেক বড় (' + fmtSize(file.size) + ') — সর্বোচ্চ ' + maxMb + 'MB। বড় ভিডিও YouTube-এ Unlisted করে লিংক দিন।</span>';
    return;
  }
  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/admin/course/media?filename=' + encodeURIComponent(file.name));
  xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
  if (bar) bar.classList.add('on');
  if (status) status.textContent = 'Upload হচ্ছে… পেজ বন্ধ করবেন না।';
  xhr.upload.onprogress = e => {
    if (!e.lengthComputable) return;
    const pct = Math.round(e.loaded / e.total * 100);
    if (fill) fill.style.width = pct + '%';
    if (status) status.textContent = 'Upload হচ্ছে… ' + pct + '% (' + fmtSize(e.loaded) + ' / ' + fmtSize(e.total) + ')';
  };
  xhr.onload = () => {
    let data = {};
    try { data = JSON.parse(xhr.responseText); } catch {}
    if (xhr.status >= 200 && xhr.status < 300 && data.media) {
      if (fill) fill.style.width = '100%';
      if (status) status.textContent = 'Upload শেষ। এখন কোর্স সেভ করুন।';
      done(data.media);
    } else if (status) {
      status.innerHTML = '<span style="color:#8c1d1d">' + esc(data.error || 'Upload হয়নি, আবার চেষ্টা করুন') + '</span>';
      if (bar) bar.classList.remove('on');
    }
  };
  xhr.onerror = () => {
    if (status) status.innerHTML = '<span style="color:#8c1d1d">Internet সমস্যায় upload থেমে গেছে — আবার চেষ্টা করুন।</span>';
    if (bar) bar.classList.remove('on');
  };
  xhr.send(file);
}
const ENROLL_STATUS = { pending: 'পেমেন্ট চেক বাকি', approved: 'চালু আছে', rejected: 'বাতিল করা হয়েছে', revoked: 'access বন্ধ' };
function renderEnrollments() {
  const wrap = $('#enrollList'); if (!wrap) return;
  const seats = courseMeta.offlineSeats || { taken: 0, limit: 0 };
  const seatLine = courseData && courseData.offline && courseData.offline.enabled
    ? `<p class="muted">বাসায় ক্লাসের আসন: <b>${seats.taken}/${seats.limit || '—'}</b> (pending + approved)</p>` : '';
  wrap.innerHTML = seatLine + (enrollments.map(e => `<div class="row-item"><div class="grow">
    <b>${esc(e.name)}</b> <span class="pill ${e.status === 'pending' ? 'new' : e.status === 'approved' ? '' : 'off'}">${esc(ENROLL_STATUS[e.status] || e.status)}</span>
    <span class="mode-badge ${e.mode === 'offline' ? 'offline' : ''}">${e.mode === 'offline' ? 'বাসায় ক্লাস' : 'রেকর্ডেড ভিডিও'}</span>
    <div class="muted">মোবাইল (login): <b>${esc(e.mobile)}</b> • bKash থেকে: ${esc(e.bkashFrom)} • ${taka(e.amount)} • ${esc(fmtDate(e.createdAt))}</div>
    <div class="enroll-trx">TrxID: <b>${esc(e.trxId)}</b>
      <button type="button" class="btn btn-outline btn-sm" data-copy-trx="${esc(e.trxId)}">Copy</button></div>
    <div class="actions">
      ${e.status !== 'approved' ? `<button type="button" class="btn btn-orange btn-sm" data-enroll-status="approved" data-id="${esc(e.id)}">পেমেন্ট ঠিক আছে — Approve করুন</button>` : ''}
      ${e.status === 'pending' ? `<button type="button" class="btn btn-outline btn-sm" data-enroll-status="rejected" data-id="${esc(e.id)}">Reject করুন</button>` : ''}
      ${e.status === 'approved' ? `<button type="button" class="btn btn-outline btn-sm" data-enroll-status="revoked" data-id="${esc(e.id)}">access বন্ধ করুন</button>` : ''}
      <a class="btn btn-outline btn-sm" href="tel:${esc(e.mobile)}">কল করুন</a>
      <a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/880${esc(String(e.mobile).replace(/^0/, ''))}">WhatsApp</a>
    </div>
  </div></div>`).join('') || '<p class="muted">এখনো কেউ ভর্তি হয়নি।</p>');
  wrap.querySelectorAll('[data-copy-trx]').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copyTrx); toast('TrxID copy হয়েছে'); }
    catch { toast(b.dataset.copyTrx); }
  });
  wrap.querySelectorAll('[data-enroll-status]').forEach(b => b.onclick = async () => {
    try {
      await api('/api/admin/enrollments/' + encodeURIComponent(b.dataset.id),
        { method: 'PUT', body: JSON.stringify({ status: b.dataset.enrollStatus }) });
      toast(b.dataset.enrollStatus === 'approved' ? 'Approve হয়েছে — স্টুডেন্টের কোর্স চালু'
        : b.dataset.enrollStatus === 'rejected' ? 'ভর্তি বাতিল করা হয়েছে' : 'access বন্ধ করা হয়েছে');
      renderCourse();
    } catch (err) { toast(err.message); }
  });
}
