'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const taka = n => '৳' + Number(n || 0).toLocaleString('en-IN');
const STATUS = { new: 'নতুন', confirmed: 'কনফার্ম', making: 'বানানো হচ্ছে', delivered: 'ডেলিভারি হয়েছে', cancelled: 'বাতিল' };
let tab = 'dashboard';
let products = [], orders = [], settings = null, editing = null, orderFilter = '';

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2800); }
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'সমস্যা হয়েছে');
  return data;
}

async function boot() {
  const me = await api('/api/admin/me').catch(() => ({ admin: false, configured: true }));
  if (!me.admin) return renderLogin(me.configured);
  $('#logoutBtn').hidden = false;
  renderShell();
}
$('#logoutBtn').onclick = async () => { await api('/api/admin/logout', { method: 'POST' }); location.reload(); };

function renderLogin(configured) {
  $('#app').innerHTML = `<div class="card login">
    <h2>Admin Login</h2>
    ${configured ? '' : '<div class="err">Admin password সেট করা হয়নি। Render-এ ADMIN_PASSWORD env var সেট করুন, তারপর আবার আসুন।</div>'}
    <form id="loginForm">
      <div class="field"><label>Password</label><input type="password" name="password" required autocomplete="current-password"></div>
      <div id="loginErr"></div>
      <button class="btn btn-orange btn-block" type="submit" ${configured ? '' : 'disabled'}>Login করুন</button>
    </form></div>`;
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: new FormData(e.target).get('password') }) });
      $('#logoutBtn').hidden = false;
      renderShell();
    } catch (err) { $('#loginErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

function renderShell() {
  const tabs = [['dashboard', 'ড্যাশবোর্ড'], ['products', 'প্রোডাক্ট'], ['orders', 'অর্ডার'], ['settings', 'সেটিংস']];
  $('#app').innerHTML = `
    <div class="tabs">${tabs.map(([k, l]) => `<button type="button" class="tab ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="panel"><p>লোড হচ্ছে…</p></div>`;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; editing = null; renderShell(); });
  ({ dashboard: renderDashboard, products: renderProducts, orders: renderOrders, settings: renderSettings })[tab]();
}

// ---------- dashboard ----------
async function renderDashboard() {
  const d = await api('/api/admin/dashboard');
  $('#panel').innerHTML = `<h2>ড্যাশবোর্ড</h2><div class="stats">
    <div class="stat"><b>${d.todayOrders}</b><span>আজকের অর্ডার</span></div>
    <div class="stat"><b>${d.pendingOrders}</b><span>নতুন অর্ডার (কনফার্ম বাকি)</span></div>
    <div class="stat"><b>${taka(d.totalSales)}</b><span>মোট বিক্রি (কনফার্ম+)</span></div>
    <div class="stat"><b>${d.productCount}</b><span>প্রোডাক্ট</span></div>
    <div class="stat"><b>${d.orderCount}</b><span>সব অর্ডার</span></div>
  </div>`;
}

// ---------- products ----------
async function renderProducts() {
  if (editing) return renderProductForm();
  products = await api('/api/admin/products');
  $('#panel').innerHTML = `<h2>প্রোডাক্ট</h2>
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
      sizes: [{ label: '১ পাউন্ড', price: '', regularPrice: '' }], media: [] };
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
      <datalist id="cats"><option>জন্মদিনের কেক</option><option>চকলেট</option><option>ভ্যানিলা</option><option>স্লাইস কেক</option><option>কেক কোর্স</option></datalist></div>
    <div class="field"><label>বিবরণ</label><textarea name="description" rows="3">${esc(p.description || '')}</textarea></div>
    <div class="field"><label>ফ্লেভার (কমা দিয়ে আলাদা করুন)</label><input name="flavours" value="${esc((p.flavours || []).join(', '))}" placeholder="ভ্যানিলা, চকলেট, স্ট্রবেরি"></div>

    <div class="field"><label>সাইজ ও দাম *</label><div id="sizeRows"></div>
      <button type="button" class="btn btn-outline btn-sm" id="addSize">+ আরেকটা সাইজ</button>
      <div class="muted">দাম 0 দিলে ওয়েবসাইটে "দাম জানতে কল করুন" দেখাবে (কোর্সের জন্য)। অফারের আগের দাম থাকলে "আগের দাম" ঘরে দিন।</div></div>

    <div class="field"><label>ছবি ও ভিডিও (একাধিক দেওয়া যাবে, প্রথমটা কভার ছবি)</label>
      <div class="media-grid" id="mediaGrid"></div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <label class="btn btn-outline btn-sm" style="cursor:pointer">ছবি আপলোড<input type="file" id="imgUpload" accept="image/*" multiple hidden></label>
        <label class="btn btn-outline btn-sm" style="cursor:pointer">ছোট ভিডিও আপলোড<input type="file" id="vidUpload" accept="video/*" hidden></label>
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <input id="mediaUrl" placeholder="ছবি/ভিডিও লিংক পেস্ট করুন (YouTube, TikTok, Facebook, mp4…)" style="flex:1;min-width:220px;padding:12px;border:1.5px solid var(--line);border-radius:11px;font:inherit">
        <button type="button" class="btn btn-sm" id="addUrl">লিংক যোগ করুন</button>
      </div>
      <div class="muted">বড় ভিডিও আপলোড হবে না — YouTube/Facebook/TikTok-এ আপলোড করে লিংকটা এখানে দিন।</div></div>

    <label class="check"><input type="checkbox" name="available" ${p.available ? 'checked' : ''}> ওয়েবসাইটে দেখাবে (চালু)</label>
    <label class="check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> জনপ্রিয় ব্যাজ দেখাবে</label>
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
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 6 * 1024 * 1024) { toast('ভিডিও অনেক বড় (৬MB-এর বেশি)। বড় ভিডিওর জন্য YouTube/Facebook/TikTok লিংক দিন।'); e.target.value = ''; return; }
    const r = new FileReader();
    r.onload = () => { editing.media.push({ type: 'video', src: r.result }); renderMedia(); };
    r.readAsDataURL(file); e.target.value = '';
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
    <input data-f="label" value="${esc(s.label)}" placeholder="সাইজ (যেমন ১ পাউন্ড)">
    <input data-f="price" type="number" min="0" value="${esc(s.price)}" placeholder="দাম ৳">
    <input data-f="regularPrice" type="number" min="0" value="${esc(s.regularPrice == null ? '' : s.regularPrice)}" placeholder="আগের দাম (ঐচ্ছিক)">
    <button type="button" class="btn btn-danger btn-sm del" data-del-size="${i}">বাদ</button></div>`).join('');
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
      ${i > 0 ? `<button type="button" data-cover="${i}">কভার করুন</button>` : ''}
      <button type="button" data-del-media="${i}">বাদ দিন</button>
    </div></div>`).join('') || '<span class="muted">এখনো ছবি/ভিডিও নেই</span>';
  document.querySelectorAll('[data-del-media]').forEach(b => b.onclick = () => { editing.media.splice(+b.dataset.delMedia, 1); renderMedia(); });
  document.querySelectorAll('[data-cover]').forEach(b => b.onclick = () => {
    const [m] = editing.media.splice(+b.dataset.cover, 1); editing.media.unshift(m); renderMedia();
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

// ---------- orders ----------
async function renderOrders() {
  orders = await api('/api/admin/orders' + (orderFilter ? '?status=' + orderFilter : ''));
  const filters = [['', 'সব'], ...Object.entries(STATUS)];
  $('#panel').innerHTML = `<h2>অর্ডার</h2>
    <div class="tabs">${filters.map(([k, l]) => `<button type="button" class="tab ${orderFilter === k ? 'active' : ''}" data-filter="${k}">${l}</button>`).join('')}</div>
    ${orders.map(o => `<div class="row-item"><div class="grow">
      <b>${esc(o.id)}</b> <span class="pill ${o.status === 'new' ? 'new' : ''}">${esc(STATUS[o.status] || o.status)}</span>
      <div class="muted">${esc(o.name)} • ${esc(o.mobile)} • ডেলিভারি ${esc(o.deliveryDate)} ${esc(o.timeSlot || '')} • মোট <b>${taka(o.total)}</b></div>
      <div class="order-detail">
        ${o.items.map(i => `<div>• ${esc(i.name)} (${esc(i.sizeLabel)}${i.flavour ? ', ' + esc(i.flavour) : ''}) x${i.qty} = ${taka(i.lineTotal)}${i.cakeMessage ? '<br>&nbsp;&nbsp;কেকে লেখা: <b>' + esc(i.cakeMessage) + '</b>' : ''}</div>`).join('')}
        <div>ঠিকানা: ${esc(o.address)}${o.area ? ', ' + esc(o.area) : ''}</div>
        ${o.note ? `<div>নোট: ${esc(o.note)}</div>` : ''}
        <div>কেক ${taka(o.subtotal)} + ডেলিভারি ${taka(o.deliveryCharge)} = <b>${taka(o.total)}</b> (COD)</div>
        <div class="actions">
          <select class="status" data-status="${esc(o.id)}">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <a class="btn btn-outline btn-sm" href="tel:${esc(o.mobile)}">কল করুন</a>
          <a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/880${esc(String(o.mobile).replace(/^0/, ''))}">WhatsApp</a>
        </div>
      </div></div></div>`).join('') || '<p class="muted">কোনো অর্ডার নেই।</p>'}`;
  document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { orderFilter = b.dataset.filter; renderOrders(); });
  document.querySelectorAll('[data-status]').forEach(sel => sel.onchange = async () => {
    try {
      await api('/api/admin/orders/' + encodeURIComponent(sel.dataset.status), { method: 'PUT', body: JSON.stringify({ status: sel.value }) });
      toast('অর্ডারের অবস্থা বদলেছে'); renderOrders();
    } catch (e) { toast(e.message); }
  });
}

// ---------- settings ----------
async function renderSettings() {
  settings = await api('/api/admin/settings');
  const s = settings;
  $('#panel').innerHTML = `<h2>সেটিংস</h2><form id="setForm" class="card">
    <div class="field"><label>ডেলিভারি চার্জ (৳)</label><input name="deliveryCharge" type="number" min="0" value="${esc(s.deliveryCharge)}"></div>
    <div class="field"><label>কত টাকার অর্ডারে ফ্রি ডেলিভারি (0 = ফ্রি ডেলিভারি নেই)</label><input name="freeDeliveryMin" type="number" min="0" value="${esc(s.freeDeliveryMin)}"></div>
    <div class="field"><label>ফোন নম্বর</label><input name="phone" value="${esc(s.phone)}"></div>
    <div class="field"><label>WhatsApp নম্বর</label><input name="whatsapp" value="${esc(s.whatsapp)}"></div>
    <div class="field"><label>উপরের ঘোষণা লেখা</label><input name="announcement" value="${esc(s.announcement)}"></div>
    <div class="field"><label>ডেলিভারি এলাকা</label><input name="deliveryAreas" value="${esc(s.deliveryAreas)}"></div>
    <label class="check"><input type="checkbox" name="shopOpen" ${s.shopOpen ? 'checked' : ''}> দোকান খোলা (বন্ধ করলে অর্ডার নেওয়া বন্ধ হবে)</label>
    <div id="setMsg"></div>
    <button type="submit" class="btn btn-orange">সেভ করুন</button>
  </form>`;
  $('#setForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      settings = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({
        deliveryCharge: fd.get('deliveryCharge'), freeDeliveryMin: fd.get('freeDeliveryMin'),
        phone: fd.get('phone'), whatsapp: fd.get('whatsapp'), announcement: fd.get('announcement'),
        deliveryAreas: fd.get('deliveryAreas'), shopOpen: !!fd.get('shopOpen')
      }) });
      $('#setMsg').innerHTML = '<div class="ok">সেভ হয়েছে, ওয়েবসাইটে এখনই দেখাবে।</div>';
    } catch (err) { $('#setMsg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

boot();
