'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const taka = n => '৳' + Number(n || 0).toLocaleString('en-IN');
const waNumber = n => { let s = String(n || '').replace(/\D/g, ''); if (s.startsWith('0')) s = '880' + s.slice(1); return s; };

let settings = { deliveryCharge: 80, freeDeliveryMin: 0, phone: '01796114166', whatsapp: '01796114166', shopOpen: true };
let products = [];
let activeCat = 'সব';
let cart = [];
try { cart = JSON.parse(localStorage.getItem('ug_cart') || '[]'); } catch { cart = []; }

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2600);
}
function saveCart() { localStorage.setItem('ug_cart', JSON.stringify(cart)); renderCartCount(); }
function renderCartCount() { $('#cartCount').textContent = cart.reduce((s, i) => s + i.qty, 0); }
function startPrice(p) { const ps = p.sizes.map(s => s.price).filter(x => x > 0); return ps.length ? Math.min(...ps) : 0; }
function firstRegular(p) { const s = p.sizes.find(x => x.price === startPrice(p)); return s && s.regularPrice ? s.regularPrice : null; }

async function load() {
  try {
    const [sRes, pRes] = await Promise.all([fetch('/api/settings'), fetch('/api/products')]);
    settings = await sRes.json();
    products = await pRes.json();
  } catch { $('#grid').innerHTML = '<div class="empty">লোড হয়নি, পেজ রিফ্রেশ করুন।</div>'; return; }
  applySettings();
  renderChips();
  renderGrid();
  renderCartCount();
}
function applySettings() {
  if (settings.announcement) $('#announce').textContent = settings.announcement;
  const phone = settings.phone || '01796114166';
  $('#callBtn').href = 'tel:' + phone;
  $('#callLbl').textContent = phone;
  $('#footPhone').href = 'tel:' + phone;
  $('#footPhone').textContent = phone;
  $('#footAreas').textContent = settings.deliveryAreas || 'সাভার ও আশেপাশের এলাকা';
  const wa = 'https://wa.me/' + waNumber(settings.whatsapp || phone);
  $('#waBtn').href = wa; $('#heroWa').href = wa;
  if (!settings.shopOpen) { $('#closedNotice').hidden = false; $('#closedPhone').textContent = phone; }
}
function categories() {
  const fixed = ['সব', 'জন্মদিনের কেক', 'চকলেট', 'ভ্যানিলা', 'স্লাইস কেক', 'কেক কোর্স'];
  const extra = [...new Set(products.map(p => p.category).filter(c => c && !fixed.includes(c)))];
  return [...fixed, ...extra].filter(c => c === 'সব' || products.some(p => p.category === c));
}
function renderChips() {
  $('#chips').innerHTML = categories().map(c =>
    `<button type="button" class="chip ${c === activeCat ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  document.querySelectorAll('#chips .chip').forEach(b => b.onclick = () => { activeCat = b.dataset.cat; renderChips(); renderGrid(); });
}
function mediaThumbHtml(m, name) {
  if (!m) return '<img src="/seed/birthday.svg" alt="' + esc(name) + '">';
  if (m.type === 'video') {
    if (String(m.src).startsWith('data:video') || /\.mp4($|\?)/.test(m.src))
      return `<video src="${esc(m.src)}" muted playsinline preload="metadata"></video>`;
    return '<img src="/seed/birthday.svg" alt="' + esc(name) + '">';
  }
  return `<img src="${esc(m.src)}" alt="${esc(name)}" loading="lazy">`;
}
function renderGrid() {
  const q = ($('#search').value || '').trim().toLowerCase();
  const list = products.filter(p =>
    (activeCat === 'সব' || p.category === activeCat) &&
    (!q || (p.name + ' ' + p.category + ' ' + (p.description || '')).toLowerCase().includes(q)));
  if (!list.length) { $('#grid').innerHTML = '<div class="empty">কোনো কেক পাওয়া যায়নি।</div>'; return; }
  $('#grid').innerHTML = list.map(p => {
    const price = startPrice(p), reg = firstRegular(p);
    const priceHtml = price > 0
      ? `<div class="price"><span class="from">শুরু </span>${reg ? `<s>${taka(reg)}</s>` : ''}${taka(price)}</div>`
      : '<div class="price">দাম জানতে কল করুন</div>';
    return `<article class="card">
      <div class="thumb">${mediaThumbHtml(p.thumb, p.name)}${p.featured ? '<span class="badge">জনপ্রিয়</span>' : ''}</div>
      <div class="card-body">
        <span class="card-cat">${esc(p.category)}</span>
        <h3>${esc(p.name)}</h3>
        <p class="desc">${esc(p.description || '')}</p>
        ${priceHtml}
        <button type="button" class="btn btn-orange btn-block" data-open="${esc(p.id)}">${price > 0 ? 'অর্ডার করুন' : 'বিস্তারিত দেখুন'}</button>
      </div></article>`;
  }).join('');
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openProduct(b.dataset.open));
}
$('#search').addEventListener('input', renderGrid);

// ---------- product detail ----------
let current = null, selSize = null, selFlavour = '', qty = 1, mediaIdx = 0;
function embedUrl(src) {
  let m;
  if ((m = src.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/))) return 'https://www.youtube.com/embed/' + m[1];
  if ((m = src.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/))) return 'https://www.tiktok.com/embed/v2/' + m[1];
  if (/facebook\.com|fb\.watch/.test(src)) return 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(src) + '&show_text=false';
  return null;
}
function galleryMainHtml(m, name) {
  if (!m) return '<img src="/seed/birthday.svg" alt="' + esc(name) + '">';
  if (m.type === 'video') {
    const emb = embedUrl(m.src);
    if (emb) return `<iframe src="${esc(emb)}" allowfullscreen loading="lazy" title="ভিডিও"></iframe>`;
    return `<video src="${esc(m.src)}" controls playsinline></video>`;
  }
  return `<img src="${esc(m.src)}" alt="${esc(name)}">`;
}
async function openProduct(id) {
  let p;
  try { const r = await fetch('/api/products/' + encodeURIComponent(id)); if (!r.ok) throw 0; p = await r.json(); }
  catch { toast('প্রোডাক্ট লোড হয়নি'); return; }
  current = p; selSize = p.sizes[0]; selFlavour = (p.flavours || [])[0] || ''; qty = 1; mediaIdx = 0;
  renderProduct();
  $('#overlay').classList.add('open');
  $('#productModal').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  $('#overlay').classList.remove('open');
  $('#productModal').classList.remove('open');
  $('#productBox').innerHTML = '';
  document.body.style.overflow = '';
}
$('#overlay').onclick = () => { closeModal(); closeCart(); };

function renderProduct() {
  const p = current;
  const media = p.media && p.media.length ? p.media : [{ type: 'image', src: '/seed/birthday.svg' }];
  const price = selSize ? selSize.price : 0;
  const wa = 'https://wa.me/' + waNumber(settings.whatsapp || settings.phone) +
    '?text=' + encodeURIComponent('আসসালামু আলাইকুম, ' + p.name + ' সম্পর্কে জানতে চাই।');
  $('#productBox').innerHTML = `
    <div class="modal-head"><div><span class="card-cat">${esc(p.category)}</span><h3>${esc(p.name)}</h3></div>
    <button class="x" type="button" id="closeModal" aria-label="বন্ধ করুন">✕</button></div>
    <div class="gallery-main">${galleryMainHtml(media[mediaIdx], p.name)}</div>
    ${media.length > 1 ? `<div class="thumbs">${media.map((m, i) =>
      `<button type="button" data-media="${i}" class="${i === mediaIdx ? 'active' : ''}">${m.type === 'video'
        ? '<img src="/seed/birthday.svg" alt="ভিডিও"><span class="vid-lbl">ভিডিও</span>'
        : `<img src="${esc(m.src)}" alt="ছবি ${i + 1}">`}</button>`).join('')}</div>` : ''}
    <p>${esc(p.description || '')}</p>
    <div class="field"><label>সাইজ বেছে নিন</label><div class="opt-row">
      ${p.sizes.map(s => `<button type="button" class="opt ${selSize && s.label === selSize.label ? 'active' : ''}" data-size="${esc(s.label)}">${esc(s.label)}<small>${s.price > 0 ? taka(s.price) : 'দাম জানতে কল করুন'}</small></button>`).join('')}
    </div></div>
    ${(p.flavours || []).length ? `<div class="field"><label>ফ্লেভার</label><div class="opt-row">
      ${p.flavours.map(f => `<button type="button" class="opt ${f === selFlavour ? 'active' : ''}" data-flavour="${esc(f)}">${esc(f)}</button>`).join('')}
    </div></div>` : ''}
    ${price > 0 ? `
    <div class="field"><label>কেকের উপর যা লিখতে চান (ঐচ্ছিক)</label>
      <input id="cakeMessage" maxlength="120" placeholder="যেমন: শুভ জন্মদিন রাহিম"></div>
    <div class="field"><label>পরিমাণ</label>
      <span class="qty"><button type="button" id="qtyMinus">−</button><b id="qtyVal">${qty}</b><button type="button" id="qtyPlus">+</button></span>
      <b style="margin-left:14px;color:var(--green);font-size:19px">${taka(price * qty)}</b></div>
    <div class="modal-actions">
      <button type="button" class="btn btn-outline" id="addCart">কার্টে যোগ করুন</button>
      <button type="button" class="btn btn-orange" id="directOrder">সরাসরি অর্ডার করুন</button>
    </div>` : `
    <div class="modal-actions">
      <a class="btn btn-green" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp-এ জানুন</a>
      <a class="btn btn-orange" href="tel:${esc(settings.phone)}">কল করুন ${esc(settings.phone)}</a>
    </div>`}`;
  $('#closeModal').onclick = closeModal;
  document.querySelectorAll('[data-media]').forEach(b => b.onclick = () => { mediaIdx = Number(b.dataset.media); renderProduct(); });
  document.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { selSize = p.sizes.find(s => s.label === b.dataset.size); renderProduct(); });
  document.querySelectorAll('[data-flavour]').forEach(b => b.onclick = () => { selFlavour = b.dataset.flavour; renderProduct(); });
  if (price > 0) {
    $('#qtyMinus').onclick = () => { qty = Math.max(1, qty - 1); renderProduct(); };
    $('#qtyPlus').onclick = () => { qty = Math.min(20, qty + 1); renderProduct(); };
    $('#addCart').onclick = () => { addToCart(); closeModal(); toast('কার্টে যোগ হয়েছে'); };
    $('#directOrder').onclick = () => { addToCart(); closeModal(); openCart(); };
  }
}
function addToCart() {
  const msg = ($('#cakeMessage') || {}).value || '';
  const key = [current.id, selSize.label, selFlavour, msg.trim()].join('|');
  const found = cart.find(i => i.key === key);
  if (found) found.qty = Math.min(20, found.qty + qty);
  else cart.push({ key, productId: current.id, name: current.name, sizeLabel: selSize.label,
    price: selSize.price, flavour: selFlavour, cakeMessage: msg.trim(), qty });
  saveCart();
}

// ---------- cart + checkout ----------
function cartSubtotal() { return cart.reduce((s, i) => s + i.price * i.qty, 0); }
function deliveryFee() {
  const sub = cartSubtotal();
  if (!sub) return 0;
  const freeMin = Number(settings.freeDeliveryMin) || 0;
  return freeMin > 0 && sub >= freeMin ? 0 : (Number(settings.deliveryCharge) || 0);
}
function openCart() { renderCart(); $('#overlay').classList.add('open'); $('#cartDrawer').classList.add('open'); document.body.style.overflow = 'hidden'; }
function closeCart() { $('#cartDrawer').classList.remove('open'); if (!$('#productModal').classList.contains('open')) { $('#overlay').classList.remove('open'); document.body.style.overflow = ''; } }
$('#cartBtn').onclick = openCart;
$('#closeCart').onclick = closeCart;

function renderCart() {
  renderCartCount();
  if (!cart.length) {
    $('#cartBody').innerHTML = '<p style="text-align:center;color:var(--muted);padding:30px 0">কার্ট খালি। পছন্দের কেক বেছে নিন।</p>';
    $('#cartFoot').innerHTML = '';
    return;
  }
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  $('#cartBody').innerHTML = cart.map((i, idx) => `
    <div class="cart-item"><b>${esc(i.name)}</b>
      <span class="meta">${esc(i.sizeLabel)}${i.flavour ? ' • ' + esc(i.flavour) : ''}${i.cakeMessage ? '<br>লেখা: ' + esc(i.cakeMessage) : ''}</span>
      <div class="row"><span class="qty"><button type="button" data-dec="${idx}">−</button><b>${i.qty}</b><button type="button" data-inc="${idx}">+</button></span>
      <b>${taka(i.price * i.qty)}</b><button type="button" class="remove" data-remove="${idx}">বাদ দিন</button></div>
    </div>`).join('') + `
    <form id="checkoutForm">
      <div class="field"><label>আপনার নাম *</label><input name="name" required maxlength="100" placeholder="নাম লিখুন"></div>
      <div class="field"><label>মোবাইল নম্বর *</label><input name="mobile" required inputmode="tel" placeholder="01XXXXXXXXX"></div>
      <div class="field"><label>ডেলিভারির ঠিকানা *</label><textarea name="address" required maxlength="500" rows="2" placeholder="বাসা/হোল্ডিং, রোড, এলাকা"></textarea></div>
      <div class="field"><label>এলাকা</label><input name="area" maxlength="120" placeholder="যেমন: সাভার বাজার"></div>
      <div class="field"><label>ডেলিভারির তারিখ *</label><input name="deliveryDate" type="date" required min="${tomorrow}" value="${tomorrow}"></div>
      <div class="field"><label>সময়</label><select name="timeSlot">
        <option>সকাল ৯টা – দুপুর ১২টা</option><option>দুপুর ১২টা – বিকাল ৪টা</option>
        <option>বিকাল ৪টা – সন্ধ্যা ৭টা</option><option>সন্ধ্যা ৭টা – রাত ১০টা</option></select></div>
      <div class="field"><label>নোট (রং/ডিজাইন/অন্য কিছু)</label><textarea name="note" maxlength="500" rows="2"></textarea></div>
    </form>`;
  const sub = cartSubtotal(), fee = deliveryFee();
  $('#cartFoot').innerHTML = `
    <div class="totals">
      <div><span>কেকের দাম</span><span>${taka(sub)}</span></div>
      <div><span>ডেলিভারি চার্জ</span><span>${fee === 0 ? 'ফ্রি' : taka(fee)}</span></div>
      <div class="grand"><span>সর্বমোট (ক্যাশ অন ডেলিভারি)</span><span>${taka(sub + fee)}</span></div>
    </div>
    <button type="button" class="btn btn-orange btn-block" id="placeOrder" ${settings.shopOpen ? '' : 'disabled'} style="margin-top:12px">অর্ডার করুন</button>
    ${settings.shopOpen ? '' : '<p style="color:#92400e;font-weight:700;text-align:center">দোকান এখন বন্ধ আছে</p>'}`;
  document.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { cart[+b.dataset.inc].qty = Math.min(20, cart[+b.dataset.inc].qty + 1); saveCart(); renderCart(); });
  document.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const i = cart[+b.dataset.dec]; i.qty -= 1; if (i.qty < 1) cart.splice(+b.dataset.dec, 1); saveCart(); renderCart(); });
  document.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { cart.splice(+b.dataset.remove, 1); saveCart(); renderCart(); });
  $('#placeOrder').onclick = placeOrder;
}

async function placeOrder() {
  const form = $('#checkoutForm');
  const data = Object.fromEntries(new FormData(form).entries());
  const mobile = String(data.mobile || '').replace(/[\s-]/g, '');
  if (!/^(\+?880|0)1[3-9]\d{8}$/.test(mobile)) { toast('সঠিক মোবাইল নম্বর দিন (01 দিয়ে শুরু, ১১ ডিজিট)'); return; }
  if (!data.name.trim() || !data.address.trim() || !data.deliveryDate) { toast('নাম, ঠিকানা আর তারিখ দিন'); return; }
  const btn = $('#placeOrder'); btn.disabled = true; btn.textContent = 'অর্ডার হচ্ছে…';
  try {
    const r = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, items: cart.map(i => ({ productId: i.productId, sizeLabel: i.sizeLabel, flavour: i.flavour, cakeMessage: i.cakeMessage, qty: i.qty })) }) });
    const order = await r.json();
    if (!r.ok) throw new Error(order.error || 'অর্ডার হয়নি');
    cart = []; saveCart();
    const lines = order.items.map(i => `• ${i.name} (${i.sizeLabel}${i.flavour ? ', ' + i.flavour : ''}) x${i.qty} = ${taka(i.lineTotal)}${i.cakeMessage ? '\n  লেখা: ' + i.cakeMessage : ''}`).join('\n');
    const waText = `আসসালামু আলাইকুম, Unique Ghoor-এ অর্ডার করেছি।\nঅর্ডার নম্বর: ${order.id}\nনাম: ${order.name}\nমোবাইল: ${order.mobile}\nঠিকানা: ${order.address}${order.area ? ', ' + order.area : ''}\nডেলিভারি: ${order.deliveryDate} ${order.timeSlot || ''}\n${lines}\nডেলিভারি চার্জ: ${taka(order.deliveryCharge)}\nসর্বমোট: ${taka(order.total)} (COD)`;
    const wa = 'https://wa.me/' + waNumber(settings.whatsapp || settings.phone) + '?text=' + encodeURIComponent(waText);
    $('#cartBody').innerHTML = `<div class="success">
      <div class="tick"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg></div>
      <h3>অর্ডার হয়ে গেছে!</h3>
      <p>অর্ডার নম্বর: <b>${esc(order.id)}</b><br>সর্বমোট: <b>${taka(order.total)}</b> (ডেলিভারির সময় টাকা দিন)<br>
      আমরা কল করে অর্ডার কনফার্ম করবো। তাড়াতাড়ি কনফার্ম করতে WhatsApp-এ পাঠিয়ে দিন:</p>
      <a class="btn btn-green btn-block" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp-এ অর্ডার পাঠান</a></div>`;
    $('#cartFoot').innerHTML = '<button type="button" class="btn btn-outline btn-block" id="doneBtn">ঠিক আছে</button>';
    $('#doneBtn').onclick = closeCart;
  } catch (e) {
    toast(e.message || 'অর্ডার হয়নি, আবার চেষ্টা করুন');
    btn.disabled = false; btn.textContent = 'অর্ডার করুন';
  }
}

load();
