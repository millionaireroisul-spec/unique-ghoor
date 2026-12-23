'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enDigits = v => String(v == null ? '' : v).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const taka = n => '৳' + Number(n || 0).toLocaleString('en-IN');
const waNumber = n => { let s = String(n || '').replace(/\D/g, ''); if (s.startsWith('0')) s = '880' + s.slice(1); return s; };

let settings = { deliveryCharge: 80, freeDeliveryMin: 0, phone: '01796114166', whatsapp: '01313849857', shopOpen: true,
  orderBtnText: 'অর্ডার করুন', addCartText: 'ADD TO CART', buyNowText: 'BUY NOW',
  whatsappBtnText: 'Order On WhatsApp', callBtnText: 'Call For Order', checkoutBtnText: 'CHECKOUT',
  chatEnabled: true, chatName: 'Unique Ghoor সহকারী', englishFont: 'Inter', baseFontSize: 17,
  facebookUrl: 'https://www.facebook.com/p/Unique-Ghoor-61597128201892/', tiktokUrl: 'https://www.tiktok.com/@unique.ghoor',
  instagramUrl: 'https://www.instagram.com/uniqueghoor', websiteUrl: 'https://uniqueghoor.onrender.com/' };
let categoriesData = [], appliedCoupon = null;

// ---------- tracking (only loads when owner set IDs in admin) ----------
const Tracking = {
  inited: false,
  init(st) {
    if (this.inited) return; this.inited = true;
    const loadScript = src => { const el = document.createElement('script'); el.async = true; el.src = src; document.head.appendChild(el); };
    if (st.fbPixelId) {
      window.fbq = window.fbq || function () { (window.fbq.queue = window.fbq.queue || []).push(arguments); };
      loadScript('https://connect.facebook.net/en_US/fbevents.js');
      fbq('init', st.fbPixelId); fbq('track', 'PageView');
    }
    if (st.gtmId) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      loadScript('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(st.gtmId));
    }
    if (st.ga4Id) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      loadScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(st.ga4Id));
      gtag('js', new Date()); gtag('config', st.ga4Id);
    }
    if (st.tiktokPixelId) {
      window.ttq = window.ttq || [];
      loadScript('https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + encodeURIComponent(st.tiktokPixelId) + '&lib=ttq');
      ttq.push(['page']);
    }
  },
  event(name, data = {}) {
    try {
      const fbMap = { view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout',
        purchase: 'Purchase', search: 'Search', contact: 'Contact' };
      if (window.fbq && fbMap[name]) {
        const params = { currency: 'BDT', value: data.value || 0 };
        if (data.content_ids) { params.content_ids = data.content_ids; params.content_type = 'product'; }
        if (data.search_string) params.search_string = data.search_string;
        fbq('track', fbMap[name], params, data.event_id ? { eventID: data.event_id } : undefined);
      }
      if (window.gtag) gtag('event', name, { currency: 'BDT', ...data });
      if (window.dataLayer && settings.gtmId) window.dataLayer.push({ event: name, currency: 'BDT', ...data });
      if (window.ttq && window.ttq.push) {
        const ttMap = { view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout',
          purchase: 'CompletePayment', search: 'Search', contact: 'Contact' };
        if (ttMap[name]) ttq.push(['track', ttMap[name], { currency: 'BDT', value: data.value || 0,
          content_id: (data.content_ids || [])[0], content_type: 'product' }]);
      }
    } catch {}
  }
};
let products = [];
let activeCat = 'সব';
let cart = [];
try { cart = JSON.parse(localStorage.getItem('ug_cart') || '[]'); } catch { cart = []; }

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealIO = ('IntersectionObserver' in window && !reducedMotion) ? new IntersectionObserver(es => {
  es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); } });
}, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }) : null;
function watchReveal(scope) {
  (scope || document).querySelectorAll('.reveal:not(.in)').forEach((el, i) => {
    if (!revealIO) { el.classList.add('in'); return; }
    if (el.classList.contains('card')) el.style.transitionDelay = Math.min(i, 5) * 70 + 'ms';
    revealIO.observe(el);
  });
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2600);
}
function saveCart() { localStorage.setItem('ug_cart', JSON.stringify(cart)); renderCartCount(); }
let lastCartCount = null;
function renderCartCount() {
  const n = cart.reduce((s, i) => s + i.qty, 0);
  if (lastCartCount !== null && n !== lastCartCount && !reducedMotion) {
    ['#cartCount', '#bnCount', '#floatCart'].forEach(sel => {
      const el = $(sel); if (!el) return;
      el.classList.remove('bounce'); void el.offsetWidth; el.classList.add('bounce');
    });
  }
  lastCartCount = n;
  $('#cartCount').textContent = n;
  const bn = $('#bnCount'); if (bn) bn.textContent = n;
  const fc = $('#floatCount'); if (fc) fc.textContent = n + (n === 1 ? ' Item' : ' Items');
  const ft = $('#floatTotal'); if (ft) ft.textContent = taka(cartSubtotal());
  const fcEl = $('#floatCart'); if (fcEl) fcEl.classList.toggle('is-empty', n === 0);
}
function startPrice(p) { const ps = p.sizes.map(s => s.price).filter(x => x > 0); return ps.length ? Math.min(...ps) : 0; }
function firstRegular(p) { const s = p.sizes.find(x => x.price === startPrice(p)); return s && s.regularPrice ? s.regularPrice : null; }
function bestSave(p) {
  let best = null;
  for (const s of p.sizes) if (s.regularPrice && s.price > 0 && s.regularPrice > s.price) {
    const save = s.regularPrice - s.price;
    if (!best || save > best.save) best = { save, pct: Math.round(save / s.regularPrice * 100) };
  }
  return best;
}
function saveBadge(p) { const b = bestSave(p); return b ? `<span class="save-badge">Save ${taka(b.save)} (${b.pct}%)</span>` : ''; }

async function load() {
  try {
    const [sRes, pRes, cRes, rRes, bRes] = await Promise.all([
      fetch('/api/settings'), fetch('/api/products'), fetch('/api/categories'),
      fetch('/api/reviews'), fetch('/api/blogs')]);
    settings = await sRes.json();
    products = await pRes.json();
    categoriesData = await cRes.json().catch(() => []);
    renderReviews(await rRes.json().catch(() => []));
    renderBlogs(await bRes.json().catch(() => []));
  } catch { $('#grid').innerHTML = '<div class="empty">লোড হয়নি, পেজ রিফ্রেশ করুন।</div>'; return; }
  applySettings();
  initSearchTyping();
  initChat();
  initAdminBar();
  renderChips();
  renderFeaturedCategories();
  renderGrid();
  renderFeatured();
  renderOffers();
  renderCartCount();
  watchReveal();
  const qParam = new URLSearchParams(location.search).get('q');
  if (qParam) { $('#search').value = qParam; renderGrid();
    const shop = $('#shop'); if (shop) shop.scrollIntoView(); }
  const hash = location.hash || '';
  if (hash === '#cart') openCart();
  else if (hash === '#menu') openMenu();
  else if (hash.startsWith('#product=')) openProduct(decodeURIComponent(hash.slice(9)));
}

function renderReviews(list) {
  const sec = $('#reviews');
  if (!sec || !list.length || settings.showReviews === false) return;
  sec.hidden = false;
  $('#reviewRow').innerHTML = list.map(r => `<article class="review-card reveal">
    <div class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
    <p>${esc(r.text)}</p>
    <div class="review-who">${r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<span class="avatar">${esc((r.name || '?')[0])}</span>`}
    <b>${esc(r.name)}</b></div></article>`).join('');
  watchReveal($('#reviewRow'));
}
function renderBlogs(list) {
  const sec = $('#blog');
  if (!sec || !list.length || settings.showBlog === false) return;
  sec.hidden = false;
  $('#blogGrid').innerHTML = list.map(b => `<article class="card blog-card reveal" data-blog="${esc(b.id)}">
    <div class="thumb">${b.cover ? `<img src="${esc(b.cover)}" alt="${esc(b.title)}" loading="lazy">` : '<img src="/seed/birthday.svg" alt="কেক">'}</div>
    <div class="card-body"><h3>${esc(b.title)}</h3>
    <a class="text-link" href="/blog/${encodeURIComponent(b.id)}">পড়ুন<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></a></div></article>`).join('');
  document.querySelectorAll('[data-blog]').forEach(el => el.onclick = e => { e.preventDefault(); openBlog(el.dataset.blog); });
  watchReveal($('#blogGrid'));
}
async function openBlog(id) {
  try {
    const r = await fetch('/api/blogs/' + encodeURIComponent(id));
    if (!r.ok) throw 0;
    const b = await r.json();
    $('#blogBox').innerHTML = `<div class="blog-post">
      <button class="x" type="button" id="closeBlog" aria-label="বন্ধ করুন" style="float:right"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <h3>${esc(b.title)}</h3>
      ${b.cover ? `<img class="cover" src="${esc(b.cover)}" alt="${esc(b.title)}">` : ''}
      <div class="body">${esc(b.body || '')}</div></div>`;
    $('#overlay').classList.add('open');
    $('#blogModal').classList.add('open');
    document.body.style.overflow = 'hidden';
    $('#closeBlog').onclick = closeBlog;
  } catch { toast('পোস্ট লোড হয়নি'); }
}
function closeBlog() {
  $('#blogModal').classList.remove('open');
  if (!$('#productModal').classList.contains('open') && !$('#cartDrawer').classList.contains('open')) {
    $('#overlay').classList.remove('open'); document.body.style.overflow = '';
  }
}
function applySettings(preview) {
  const st = preview || settings;
  if (!preview) Tracking.init(settings);
  if (st.seoTitle) document.title = st.seoTitle;
  if (st.seoDescription) {
    const m = document.querySelector('meta[name=description]');
    if (m) m.setAttribute('content', st.seoDescription);
  }
  const root = document.documentElement.style;
  if (st.primaryColor) { root.setProperty('--green', st.primaryColor); root.setProperty('--green-deep', st.primaryColor); }
  if (st.accentColor) root.setProperty('--orange', st.accentColor);
  if (st.heroHeadline) $('#heroHeadline').textContent = st.heroHeadline === 'কেকটা হোক ঠিক মনের মতো।'
    ? 'সাভারে কেক অর্ডার — কেকটা হোক ঠিক মনের মতো।' : st.heroHeadline;
  if (st.heroSubtext) $('#heroSubtext').textContent = st.heroSubtext;
  if (Array.isArray(st.bannerSlides) && st.bannerSlides.length) {
    $('#bannerTrack').innerHTML = st.bannerSlides.map(b => `
      <a class="banner-slide" href="${esc(b.link || '#shop')}" ${b.category ? `data-cat-link="${esc(b.category)}"` : ''}>
        <span class="banner-text"><small>${esc(b.subtitle || '')}</small><b>${esc(b.title || '')}</b>
        <span class="banner-cta">অর্ডার করুন</span></span>
        <span class="banner-img"><img src="${esc(b.image || '/seed/birthday.svg')}" alt=""></span></a>`).join('');
    document.querySelectorAll('#bannerTrack [data-cat-link]').forEach(a =>
      a.addEventListener('click', () => { activeCat = a.dataset.catLink; renderChips(); renderGrid(); }));
  }
  const ts = $('#topSelling'); if (ts && st.showTopSelling === false) ts.hidden = true;
  const fct = $('#featuredCategoriesTitle'); if (fct) fct.textContent = st.featuredCategoriesTitle || 'Featured Categories';
  const tst = $('#topSellingTitle'); if (tst) tst.textContent = st.topSellingTitle || 'Top Selling Products';
  if (st.showOffers === false) { const o = $('#offers'); if (o) o.hidden = true; }
  if (st.showCourse === false) { const c = $('#course'); if (c) c.style.display = 'none'; }
  if (st.showReviews === false) { const r = $('#reviews'); if (r) r.hidden = true; }
  if (st.showBlog === false) { const b = $('#blog'); if (b) b.hidden = true; }
  if (st.announcement) $('#announce').textContent = enDigits(st.announcement);
  const phone = st.phone || '01796114166';
  $('#callBtn').href = 'tel:' + phone;
  $('#callLbl').textContent = phone;
  $('#footPhone').href = 'tel:' + phone;
  $('#footPhone').textContent = phone;
  const fw2 = $('#footWa'); if (fw2) { fw2.href = 'https://wa.me/' + waNumber(st.whatsapp || phone); fw2.textContent = st.whatsapp || phone; }
  $('#footAreas').textContent = st.deliveryAreas || 'সাভার ও আশেপাশের এলাকা';
  const wa = 'https://wa.me/' + waNumber(st.whatsapp || phone);
  $('#waBtn').href = wa; $('#heroWa').href = wa;
  const mc = $('#menuCall'); if (mc) { mc.href = 'tel:' + phone; mc.textContent = 'কল করুন ' + phone; }
  const mw = $('#menuWa'); if (mw) mw.href = wa;
  const wb = $('#waBubble'); if (wb) wb.href = wa;
  const tb = $('#trackBtn'); if (tb) tb.href = wa + '?text=' + encodeURIComponent('আসসালামু আলাইকুম, আমার অর্ডারের খবর জানতে চাই');
  const cw = $('#courseWa'); if (cw) cw.href = wa + '?text=' + encodeURIComponent('আসসালামু আলাইকুম, কেক কোর্স সম্পর্কে জানতে চাই');
  if (!st.shopOpen && !preview) { $('#closedNotice').hidden = false; $('#closedPhone').textContent = phone; }
  // identity, fonts, size (customiser)
  const logoEl = $('#siteLogo');
  if (logoEl && st.logoUrl) logoEl.src = st.logoUrl;
  if (st.faviconUrl) {
    let fav = document.querySelector('link[rel=icon]');
    if (!fav) { fav = document.createElement('link'); fav.rel = 'icon'; document.head.appendChild(fav); }
    fav.href = st.faviconUrl;
  }
  if (st.shopName) {
    const b = document.querySelector('.brand');
    if (b) b.childNodes[0].textContent = st.shopName;
  }
  document.body.style.fontFamily = '"' + (st.englishFont || 'Inter') + '","Hind Siliguri",system-ui,-apple-system,"Segoe UI","Noto Sans Bengali",sans-serif';
  document.body.style.fontSize = (st.baseFontSize || 17) + 'px';
  if (st.checkoutColor) root.setProperty('--checkout', st.checkoutColor);
  else root.removeProperty('--checkout');
  // hero banner preview from customiser draft
  if (preview && Array.isArray(st.bannerSlides)) {
    const track = $('#bannerTrack');
    if (track && st.bannerSlides.length) {
      track.innerHTML = st.bannerSlides.map(b => `
        <a class="banner-slide" href="#shop" ${b.category ? `data-cat-link="${esc(b.category)}"` : ''}>
          <span class="banner-text"><small>${esc(b.subtitle || '')}</small><b>${esc(b.title || '')}</b>
          <span class="banner-cta">${esc(st.orderBtnText || 'অর্ডার করুন')}</span></span>
          <span class="banner-img"><img src="${esc(b.image || '/seed/birthday.svg')}" alt=""></span></a>`).join('');
    }
  }
}
function categories() {
  const fromAdmin = categoriesData.map(c => c.name).filter(Boolean);
  const fixed = fromAdmin.length ? fromAdmin
    : ['জন্মদিনের কেক', 'চকলেট', 'ভ্যানিলা', 'স্লাইস কেক', 'কেক কোর্স'];
  const extra = [...new Set(products.map(p => p.category).filter(c => c && !fixed.includes(c)))];
  return ['সব', ...fixed, ...extra].filter(c => c === 'সব' || products.some(p => p.category === c));
}
function renderChips() {
  $('#chips').innerHTML = categories().map(c =>
    `<button type="button" class="chip ${c === activeCat ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  document.querySelectorAll('#chips .chip').forEach(b => b.onclick = () => { activeCat = b.dataset.cat; renderChips(); renderGrid(); });
  const act = document.querySelector('#chips .chip.active');
  const row = $('#chips');
  if (act && row) row.scrollTo({ left: act.offsetLeft - (row.clientWidth - act.clientWidth) / 2,
    behavior: reducedMotion ? 'auto' : 'smooth' });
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
function startSize(p) {
  const priced = p.sizes.filter(x => x.price > 0);
  if (!priced.length) return p.sizes[0] || { label: '', price: 0 };
  return priced.reduce((a, b) => (b.price < a.price ? b : a));
}
const cartIconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h15l-1.5 9h-12z"/><path d="M6 8L5 3H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/></svg>';
const flameSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2s5 4.6 5 9.5A5 5 0 0 1 7 11.5c0-1.8.8-3.2 1.8-4.6.3 1 .9 1.8 1.7 2.3C10.3 6.4 11 4 12 2zm0 20a7.5 7.5 0 0 1-7.5-7.5c0-2.2 1-4.2 2.2-5.9-.1 1.4.4 2.6 1.3 3.5C8.6 9.6 10 6.6 12 4.4c2.4 2.6 4 5.4 4 8.1 0 .9-.2 1.8-.5 2.6.7-.6 1.2-1.4 1.5-2.4 1.5 1.9 2.5 3.9 2.5 5.8A7.5 7.5 0 0 1 12 22z"/></svg>';
function productCardHtml(p) {
  const size = startSize(p);
  const price = size.price || 0;
  const reg = size.regularPrice && size.regularPrice > price ? size.regularPrice : null;
  const save = reg ? reg - price : 0;
  const wa = 'https://wa.me/' + waNumber(settings.whatsapp || settings.phone || '01313849857') +
    '?text=' + encodeURIComponent('আসসালামু আলাইকুম, ' + p.name + ' সম্পর্কে জানতে চাই');
  const priceHtml = price > 0
    ? `<div class="price card-price"><span class="now">${taka(price)}</span>${reg ? `<s>${taka(reg)}</s><span class="save-pill">Save ${taka(save)}</span>` : ''}</div>`
    : '<div class="price card-price"><span class="call-price">দাম জানতে কল করুন</span></div>';
  const action = price > 0
    ? `<button type="button" class="btn-add-cart" data-add="${esc(p.id)}">${cartIconSvg}${esc(settings.addCartText || 'Add To Cart')}</button>`
    : `<a class="btn-add-cart btn-wa-card" href="${wa}" target="_blank" rel="noopener">${esc(settings.whatsappBtnText || 'Order On WhatsApp')}</a>`;
  return `<article class="card compact-card reveal">
    <a class="thumb" href="/product/${encodeURIComponent(p.id)}" data-open="${esc(p.id)}" aria-label="${esc(p.name)}">${mediaThumbHtml(p.thumb, p.name)}${p.featured ? `<span class="best-badge">${flameSvg}Best Selling</span>` : ''}</a>
    <div class="card-body">
      <h3><a class="card-title-link" href="/product/${encodeURIComponent(p.id)}" data-open="${esc(p.id)}">${esc(p.name)}</a></h3>
      ${priceHtml}
      ${action}
    </div></article>`;
}
function bindCards(scope) {
  (scope || document).querySelectorAll('[data-open]').forEach(b => {
    b.onclick = e => { e.preventDefault(); openProduct(b.dataset.open); };
    b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProduct(b.dataset.open); } };
  });
  (scope || document).querySelectorAll('[data-add]').forEach(b => b.onclick = () => quickAdd(b.dataset.add, b));
}
function quickAdd(id, btn) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const size = startSize(p);
  if (!size.price) { openProduct(id); return; }
  const flavour = (p.flavours || [])[0] || '';
  const key = [p.id, size.label, flavour, ''].join('|');
  const found = cart.find(i => i.key === key);
  if (found) found.qty = Math.min(20, found.qty + 1);
  else cart.push({ key, productId: p.id, name: p.name, sizeLabel: size.label, price: size.price,
    flavour, cakeMessage: '', qty: 1 });
  Tracking.event('add_to_cart', { value: size.price, content_ids: [p.id] });
  const card = btn.closest('.card');
  flyToCart(btn, p.thumb && p.thumb.type === 'image' ? p.thumb.src : '', card);
  saveCart();
  toast('কার্টে যোগ হয়েছে — ' + p.name + ' (' + enDigits(size.label) + ')');
}
function renderFeaturedCategories() {
  const sec = $('#featuredCategories'), row = $('#catCarousel');
  if (!sec || !row) return;
  const cats = categories().filter(c => c !== 'সব');
  if (!cats.length) { sec.hidden = true; return; }
  sec.hidden = false;
  row.innerHTML = cats.map(name => {
    const adminCat = categoriesData.find(c => c.name === name);
    const rep = products.find(p => p.category === name && p.thumb && p.thumb.type === 'image');
    const img = (adminCat && adminCat.image) || (rep && rep.thumb.src) || '/seed/birthday.svg';
    return `<button type="button" class="cat-card ${name === activeCat ? 'active' : ''}" data-featured-cat="${esc(name)}" aria-label="${esc(name)} কেক দেখুন">
      <span class="cat-icon"><img src="${esc(img)}" alt="${esc(name)}" loading="lazy"></span>
      <span class="cat-name">${esc(name)}</span></button>`;
  }).join('');
  row.querySelectorAll('[data-featured-cat]').forEach(b => b.onclick = () => {
    activeCat = b.dataset.featuredCat;
    renderChips(); renderGrid(); renderFeaturedCategories();
    const shop = $('#shop');
    if (shop) shop.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  });
  dragScroll(row);
}
function renderGrid() {
  const q = ($('#search').value || '').trim().toLowerCase();
  const list = products.filter(p =>
    (activeCat === 'সব' || p.category === activeCat) &&
    (!q || (p.name + ' ' + p.category + ' ' + (p.description || '')).toLowerCase().includes(q)));
  const grid = $('#grid');
  grid.removeAttribute('aria-busy');
  if (!list.length) { grid.innerHTML = '<div class="empty">কোনো কেক পাওয়া যায়নি।</div>'; return; }
  grid.innerHTML = list.map(productCardHtml).join('');
  bindCards(grid);
  watchReveal(grid);
}
let searchT;
$('#search').addEventListener('input', () => { renderGrid();
  clearTimeout(searchT);
  searchT = setTimeout(() => { const q = $('#search').value.trim();
    if (q.length > 1) Tracking.event('search', { search_string: q }); }, 900);
});
function renderFeatured() {
  const list = products.filter(p => p.featured);
  const sec = $('#topSelling');
  if (!sec) return;
  if (!list.length || settings.showTopSelling === false) { sec.hidden = true; return; }
  sec.hidden = false;
  const row = $('#featuredRow');
  row.innerHTML = list.map(productCardHtml).join('');
  bindCards(row);
  watchReveal(row);
}
function renderOffers() {
  const list = products.filter(p => bestSave(p));
  const sec = $('#offers');
  if (!sec || !list.length || settings.showOffers === false) return;
  sec.hidden = false;
  const grid = $('#offerGrid');
  grid.innerHTML = list.map(productCardHtml).join('');
  bindCards(grid);
  watchReveal(grid);
}
function dragScroll(el) {
  if (!el) return;
  let down = false, startX = 0, startL = 0, moved = false;
  el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return;
    down = true; moved = false; startX = e.clientX; startL = el.scrollLeft; el.classList.add('dragging'); });
  addEventListener('pointermove', e => { if (!down) return;
    const dx = e.clientX - startX; if (Math.abs(dx) > 4) moved = true; el.scrollLeft = startL - dx; });
  addEventListener('pointerup', () => { if (!down) return; down = false; el.classList.remove('dragging');
    if (moved) { const kill = ev => { ev.preventDefault(); ev.stopPropagation(); };
      el.addEventListener('click', kill, { capture: true, once: true }); } });
}
dragScroll($('#chips'));
const catStep = dir => { const r = $('#catCarousel'); if (r) r.scrollBy({ left: dir * Math.max(220, r.clientWidth * 0.8), behavior: reducedMotion ? 'auto' : 'smooth' }); };
const cp = $('#catPrev'), cn = $('#catNext');
if (cp) cp.onclick = () => catStep(-1);
if (cn) cn.onclick = () => catStep(1);
// slide-in menu
function openMenu() { $('#menuDrawer').classList.add('open'); $('#menuBackdrop').classList.add('open');
  $('#menuBtn').setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden'; }
function closeMenu() { $('#menuDrawer').classList.remove('open'); $('#menuBackdrop').classList.remove('open');
  $('#menuBtn').setAttribute('aria-expanded', 'false');
  if (!$('#productModal').classList.contains('open') && !$('#cartDrawer').classList.contains('open')) document.body.style.overflow = ''; }
$('#menuBtn').onclick = openMenu;
$('#closeMenu').onclick = closeMenu;
$('#menuBackdrop').onclick = closeMenu;
document.querySelectorAll('[data-menu-link]').forEach(a => a.addEventListener('click', closeMenu));
addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); closeModal(); closeCart(); } });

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
  current = p; selSize = p.sizes[0];
  Tracking.event('view_item', { value: startPrice(p), content_ids: [p.id] }); selFlavour = (p.flavours || [])[0] || ''; qty = 1; mediaIdx = 0;
  renderProduct();
  try { history.replaceState(null, '', '#product=' + encodeURIComponent(id)); } catch {}
  $('#overlay').classList.add('open');
  $('#productModal').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  try { if (location.hash.startsWith('#product=')) history.replaceState(null, '', location.pathname); } catch {}
  $('#overlay').classList.remove('open');
  $('#productModal').classList.remove('open');
  $('#productBox').innerHTML = '';
  document.body.style.overflow = '';
}
$('#overlay').onclick = () => { closeModal(); closeCart(); closeBlog(); };

function renderProduct() {
  const p = current;
  const media = p.media && p.media.length ? p.media : [{ type: 'image', src: '/seed/birthday.svg' }];
  const price = selSize ? selSize.price : 0;
  const reg = selSize && selSize.regularPrice && selSize.regularPrice > price ? selSize.regularPrice : null;
  const save = reg ? reg - price : 0;
  const savePct = reg ? Math.round(save / reg * 100) : 0;
  const waBase = 'https://wa.me/' + waNumber(settings.whatsapp || settings.phone);
  const orderText = 'আসসালামু আলাইকুম, আমি অর্ডার করতে চাই:\n' + p.name +
    (selSize ? '\nসাইজ: ' + enDigits(selSize.label) : '') +
    (selFlavour ? '\nফ্লেভার: ' + selFlavour : '') +
    '\nপরিমাণ: ' + qty + (price > 0 ? '\nদাম: ' + taka(price * qty) : '');
  const wa = waBase + '?text=' + encodeURIComponent(orderText);
  const bagSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h15l-1.5 9h-12z"/><path d="M6 8L5 3H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/></svg>';
  const waSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2z"/></svg>';
  const callSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.25a2 2 0 0 1 2.1-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.9z"/></svg>';
  $('#productBox').innerHTML = `
  <div class="product-page">
    <nav class="breadcrumb" aria-label="breadcrumb">
      <a href="/" id="crumbHome">Home</a><span>›</span>
      <a href="#shop" id="crumbShop">Products</a><span>›</span>
      <b>${esc(p.name)}</b>
      <button class="x" type="button" id="closeModal" aria-label="বন্ধ করুন"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </nav>
    <div class="product-layout">
      <div class="gallery-wrap">
        <div class="thumbs">${media.map((m, i) =>
          `<button type="button" data-media="${i}" class="${i === mediaIdx ? 'active' : ''}" aria-label="ছবি ${i + 1}">${m.type === 'video'
            ? '<img src="/seed/birthday.svg" alt="ভিডিও"><span class="vid-lbl">ভিডিও</span>'
            : `<img src="${esc(m.src)}" alt="${esc(p.name)} ছবি ${i + 1}">`}</button>`).join('')}</div>
        <div class="gallery-main" id="galleryMain">
          ${galleryMainHtml(media[mediaIdx], p.name)}
          ${save ? `<div class="discount-circle"><b>${taka(save)}</b><span>DISCOUNT</span></div>` : ''}
          ${media.length > 1 ? `
          <button type="button" class="gal-arrow prev" id="galPrev" aria-label="আগের ছবি"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button type="button" class="gal-arrow next" id="galNext" aria-label="পরের ছবি"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>` : ''}
        </div>
      </div>
      <div class="product-info">
        <span class="card-cat">${esc(p.category)}</span>
        <h3>${esc(p.name)}</h3>
        <div class="price-line">
          ${price > 0 ? `<span class="now">${taka(price)}</span>${reg ? `<s>${taka(reg)}</s><span class="save-pct">Save ${savePct}%</span>` : ''}`
            : '<span class="now">দাম জানতে কল করুন</span>'}
        </div>
        <p class="modal-desc" style="margin-top:18px">${esc(p.description || '')}</p>
        <div class="field"><label>সাইজ বেছে নিন</label><div class="opt-row">
          ${p.sizes.map(s2 => `<button type="button" class="opt ${selSize && s2.label === selSize.label ? 'active' : ''}" data-size="${esc(s2.label)}">${esc(enDigits(s2.label))}<small>${s2.price > 0 ? taka(s2.price) : 'দাম জানতে কল করুন'}</small></button>`).join('')}
        </div></div>
        ${(p.flavours || []).length ? `<div class="field"><label>ফ্লেভার</label><div class="opt-row">
          ${p.flavours.map(f => `<button type="button" class="opt ${f === selFlavour ? 'active' : ''}" data-flavour="${esc(f)}">${esc(f)}</button>`).join('')}
        </div></div>` : ''}
        ${price > 0 ? `
        <div class="field"><label>কেকের উপর যা লিখতে চান (ঐচ্ছিক)</label>
          <input id="cakeMessage" maxlength="120" placeholder="যেমন: শুভ জন্মদিন রাহিম"></div>
        <div class="field"><label>Quantity:</label>
          <div class="qty-row"><span class="qty"><button type="button" id="qtyMinus" aria-label="কমান">−</button><b id="qtyVal">${qty}</b><button type="button" id="qtyPlus" aria-label="বাড়ান">+</button></span>
          <span class="qty-total">${taka(price * qty)}</span></div></div>
        <div class="buy-grid">
          <button type="button" class="btn btn-orange" id="addCart">${bagSvg}${esc(settings.addCartText || 'ADD TO CART')}</button>
          <button type="button" class="btn btn-buy" id="directOrder">${esc(settings.buyNowText || 'BUY NOW')}</button>
          <a class="btn btn-wa-order" href="${esc(wa)}" target="_blank" rel="noopener">${waSvg}${esc(settings.whatsappBtnText || 'Order On WhatsApp')}</a>
          <a class="btn btn-call-order" href="tel:${esc(settings.phone)}">${callSvg}${esc(settings.callBtnText || 'Call For Order')}</a>
        </div>` : `
        <div class="buy-grid">
          <a class="btn btn-wa-order" href="${esc(wa)}" target="_blank" rel="noopener">${waSvg}${esc(settings.whatsappBtnText || 'Order On WhatsApp')}</a>
          <a class="btn btn-call-order" href="tel:${esc(settings.phone)}">${callSvg}${esc(settings.callBtnText || 'Call For Order')}</a>
        </div>`}
        <div class="brand-line">Brand: <img src="/logo.png" alt="Unique Ghoor"> Unique Ghoor · সাভার</div>
      </div>
    </div>
  </div>`;
  $('#closeModal').onclick = closeModal;
  $('#crumbHome').onclick = e => { e.preventDefault(); closeModal(); scrollTo({ top: 0, behavior: 'smooth' }); };
  $('#crumbShop').onclick = e => { e.preventDefault(); closeModal();
    document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' }); };
  document.querySelectorAll('[data-media]').forEach(b => b.onclick = () => { mediaIdx = Number(b.dataset.media); renderProduct(); });
  const galGo = d => { mediaIdx = (mediaIdx + d + media.length) % media.length; renderProduct(); };
  const gp = $('#galPrev'), gn = $('#galNext');
  if (gp) gp.onclick = () => galGo(-1);
  if (gn) gn.onclick = () => galGo(1);
  const gm = $('#galleryMain');
  if (gm && media.length > 1) {
    let tx = null;
    gm.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
    gm.addEventListener('touchend', e => {
      if (tx == null) return;
      const dx = e.changedTouches[0].clientX - tx; tx = null;
      if (Math.abs(dx) > 42) galGo(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  document.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { selSize = p.sizes.find(s2 => s2.label === b.dataset.size); renderProduct(); });
  document.querySelectorAll('[data-flavour]').forEach(b => b.onclick = () => { selFlavour = b.dataset.flavour; renderProduct(); });
  if (price > 0) {
    $('#qtyMinus').onclick = () => { qty = Math.max(1, qty - 1); renderProduct(); };
    $('#qtyPlus').onclick = () => { qty = Math.min(20, qty + 1); renderProduct(); };
    $('#addCart').onclick = e => {
      const img = document.querySelector('#galleryMain img');
      addToCart(e.currentTarget, img ? img.src : '');
      closeModal();
      setTimeout(openCart, reducedMotion ? 60 : 620);
    };
    $('#directOrder').onclick = e => { addToCart(e.currentTarget, ''); closeModal(); openCart(); };
  }
}
function addToCart(sourceEl, imgSrc) {
  Tracking.event('add_to_cart', { value: selSize.price * qty, content_ids: [current.id] });
  flyToCart(sourceEl, imgSrc);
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
function openCart() { Tracking.event('begin_checkout', { value: cartSubtotal(), content_ids: cart.map(i => i.productId) }); renderCart(); $('#overlay').classList.add('open'); $('#cartDrawer').classList.add('open'); document.body.style.overflow = 'hidden'; }
function closeCart() { $('#cartDrawer').classList.remove('open'); if (!$('#productModal').classList.contains('open')) { $('#overlay').classList.remove('open'); document.body.style.overflow = ''; } }
$('#cartBtn').onclick = openCart;
$('#closeCart').onclick = closeCart;

function cartThumb(i) {
  const p = products.find(x => x.id === i.productId);
  if (p && p.thumb && p.thumb.type === 'image') return p.thumb.src;
  return '/seed/birthday.svg';
}
let relatedCache = [], relatedTimer = null;
async function loadRelated() {
  try {
    const ids = [...new Set(cart.map(i => i.productId))].join(',');
    const r = await fetch('/api/related?ids=' + encodeURIComponent(ids));
    relatedCache = r.ok ? await r.json() : [];
  } catch { relatedCache = []; }
  renderRelated();
}
function renderRelated() {
  const wrap = $('#relatedWrap');
  if (!wrap) return;
  const inCart = new Set(cart.map(i => i.productId));
  const list = relatedCache.filter(p => !inCart.has(p.id));
  if (!list.length) { clearInterval(relatedTimer); wrap.innerHTML = ''; return; }
  wrap.innerHTML = `<div class="related-head"><h4>You May Also Like</h4>
    <div class="slide-nav">
      <button type="button" id="relPrev" aria-label="আগের"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button type="button" id="relNext" aria-label="পরের"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
    </div></div>
    <div class="related-row" id="relatedRow">${list.map(p => {
      const price = startPrice(p), reg = firstRegular(p), sv = bestSave(p);
      return `<article class="related-card">
        <span class="related-thumb" data-open="${esc(p.id)}" role="button" aria-label="${esc(p.name)}">
          ${mediaThumbHtml(p.thumb, p.name)}${sv ? `<span class="related-badge">${taka(sv.save)}<small>ছাড়</small></span>` : ''}</span>
        <span class="related-body"><b>${esc(p.name)}</b>
          <span class="related-price">${taka(price)}${reg ? ` <s>${taka(reg)}</s>` : ''}</span>
          <button type="button" class="related-add" data-related-add="${esc(p.id)}">+ Add</button></span>
      </article>`;
    }).join('')}</div>`;
  const row = $('#relatedRow');
  const step = () => Math.min(300, row.clientWidth * 0.85);
  $('#relPrev').onclick = () => row.scrollBy({ left: -step(), behavior: reducedMotion ? 'auto' : 'smooth' });
  $('#relNext').onclick = () => row.scrollBy({ left: step(), behavior: reducedMotion ? 'auto' : 'smooth' });
  dragScroll(row);
  // auto-slide: one cake after another, pause while the customer touches/hovers
  clearInterval(relatedTimer);
  if (!reducedMotion && list.length > 1) {
    let paused = false;
    const pause = () => { paused = true; };
    const resume = () => { paused = false; };
    row.addEventListener('pointerdown', pause);
    row.addEventListener('pointerup', resume);
    row.addEventListener('pointercancel', resume);
    row.addEventListener('mouseenter', pause);
    row.addEventListener('mouseleave', resume);
    row.addEventListener('focusin', pause);
    row.addEventListener('focusout', resume);
    relatedTimer = setInterval(() => {
      if (paused || document.hidden || !row.isConnected || !row.offsetParent) return;
      const max = row.scrollWidth - row.clientWidth;
      if (max <= 4) return;
      if (row.scrollLeft >= max - 8) row.scrollTo({ left: 0, behavior: 'smooth' });
      else row.scrollBy({ left: step(), behavior: 'smooth' });
    }, 2800);
  }
  wrap.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { closeCart(); openProduct(b.dataset.open); });
  wrap.querySelectorAll('[data-related-add]').forEach(b => b.onclick = () => {
    const p = relatedCache.find(x => x.id === b.dataset.relatedAdd) || products.find(x => x.id === b.dataset.relatedAdd);
    if (!p) return;
    const size = p.sizes.find(sz => sz.price > 0) || p.sizes[0];
    const key = [p.id, size.label, (p.flavours || [])[0] || '', ''].join('|');
    const found = cart.find(i => i.key === key);
    if (found) found.qty = Math.min(20, found.qty + 1);
    else cart.push({ key, productId: p.id, name: p.name, sizeLabel: size.label, price: size.price,
      flavour: (p.flavours || [])[0] || '', cakeMessage: '', qty: 1 });
    Tracking.event('add_to_cart', { value: size.price, content_ids: [p.id] });
    const card = b.closest('.related-card');
    flyToCart(b, p.thumb && p.thumb.type === 'image' ? p.thumb.src : '', card);
    saveCart();
    setTimeout(renderCart, reducedMotion ? 40 : 480);
  });
}
function renderCart() {
  renderCartCount();
  if (!cart.length) {
    $('#cartBody').innerHTML = '<p class="cart-empty">কার্ট খালি।<br>পছন্দের কেক বেছে নিন।</p><div id="relatedWrap"></div>';
    $('#cartFoot').innerHTML = '';
    loadRelated();
    return;
  }
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const prevForm = {};
  const oldForm = $('#checkoutForm');
  if (oldForm) new FormData(oldForm).forEach((v, k) => prevForm[k] = v);
  $('#cartBody').innerHTML = cart.map((i, idx) => `
    <div class="cart-item cart-item-v2">
      <img class="cart-thumb" src="${esc(cartThumb(i))}" alt="${esc(i.name)}">
      <div class="cart-item-main">
        <b>${esc(i.name)}</b>
        <span class="meta">${esc(enDigits(i.sizeLabel))}${i.flavour ? ' • ' + esc(i.flavour) : ''}${i.cakeMessage ? '<br>লেখা: ' + esc(i.cakeMessage) : ''}</span>
        <div class="cart-line">
          <span class="qty"><button type="button" data-dec="${idx}" aria-label="কমান">−</button><b>${i.qty}</b><button type="button" data-inc="${idx}" aria-label="বাড়ান">+</button></span>
          <span class="cart-math">× ${taka(i.price)} = <b>${taka(i.price * i.qty)}</b></span>
        </div>
      </div>
      <button type="button" class="cart-remove" data-remove="${idx}" aria-label="বাদ দিন">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>`).join('') + '<div id="relatedWrap"></div>' + `
    <form id="checkoutForm">
      <h4 class="checkout-title">ডেলিভারির তথ্য</h4>
      <div class="field"><label>আপনার নাম *</label><input name="name" required maxlength="100" placeholder="নাম লিখুন" value="${esc(prevForm.name || '')}"></div>
      <div class="field"><label>মোবাইল নম্বর *</label><input name="mobile" required inputmode="tel" placeholder="01XXXXXXXXX" value="${esc(prevForm.mobile || '')}"></div>
      <div class="field"><label>ডেলিভারির ঠিকানা *</label><textarea name="address" required maxlength="500" rows="2" placeholder="বাসা/হোল্ডিং, রোড, এলাকা">${esc(prevForm.address || '')}</textarea></div>
      <div class="field"><label>এলাকা</label><input name="area" maxlength="120" placeholder="যেমন: সাভার বাজার" value="${esc(prevForm.area || '')}"></div>
      <div class="field"><label>ডেলিভারির তারিখ *</label><input name="deliveryDate" type="date" required min="${tomorrow}" value="${esc(prevForm.deliveryDate || tomorrow)}"></div>
      <div class="field"><label>সময়</label><select name="timeSlot">
        <option>সকাল 9টা – দুপুর 12টা</option><option>দুপুর 12টা – বিকাল 4টা</option>
        <option>বিকাল 4টা – সন্ধ্যা 7টা</option><option>সন্ধ্যা 7টা – রাত 10টা</option></select></div>
      <div class="field"><label>নোট (রং/ডিজাইন/অন্য কিছু)</label><textarea name="note" maxlength="500" rows="2">${esc(prevForm.note || '')}</textarea></div>
      <div class="field"><label>কুপন কোড (থাকলে)</label>
        <div class="coupon-row"><input id="couponCode" placeholder="যেমন: CAKE10" value="${appliedCoupon ? esc(appliedCoupon.code) : ''}">
        <button type="button" class="btn btn-dark" id="applyCoupon">Apply</button></div>
        <div class="coupon-msg ${appliedCoupon ? 'ok' : ''}" id="couponMsg">${appliedCoupon ? 'কুপন চালু: ' + taka(appliedCoupon.discount) + ' ছাড়' : ''}</div></div>
      <div class="field"><label>পেমেন্ট</label><div class="pay-opts">
        ${settings.codEnabled !== false ? `<label class="pay-opt"><input type="radio" name="paymentMethod" value="cod" checked>
          <span>ক্যাশ অন ডেলিভারি<small>কেক হাতে পেয়ে টাকা দিন</small></span></label>` : ''}
        ${settings.bkashEnabled ? `<label class="pay-opt"><input type="radio" name="paymentMethod" value="bkash" ${settings.codEnabled === false ? 'checked' : ''}>
          <span>bKash<small>${settings.bkashNumber ? 'নম্বর: ' + esc(settings.bkashNumber) + ' — ' : ''}${esc(settings.bkashInstructions || 'Send Money করে TrxID WhatsApp-এ পাঠিয়ে দিন')}</small></span></label>` : ''}
      </div>${settings.bkashEnabled ? `<div class="field" style="margin-top:12px"><label>bKash TrxID (bKash-এ পেমেন্ট করলে)</label>
        <input name="trxId" maxlength="40" autocomplete="off" placeholder="যেমন: 9HX7K2LMNP"></div>` : ''}</div>
    </form>`;
  const sub = cartSubtotal(), fee = deliveryFee();
  const discount = appliedCoupon ? Math.min(appliedCoupon.discount, sub) : 0;
  $('#cartFoot').innerHTML = `
    <div class="totals">
      <div><span>কেকের দাম</span><span>${taka(sub)}</span></div>
      ${discount ? `<div><span>কুপন ছাড় (${esc(appliedCoupon.code)})</span><span>−${taka(discount)}</span></div>` : ''}
      <div><span>ডেলিভারি চার্জ</span><span>${fee === 0 ? 'ফ্রি' : taka(fee)}</span></div>
      <div class="grand"><span>Total:</span><span class="grand-num">${taka(Math.max(0, sub - discount) + fee)}</span></div>
    </div>
    <button type="button" class="btn btn-checkout btn-block" id="placeOrder" ${settings.shopOpen ? '' : 'disabled'}>${esc(settings.checkoutBtnText || 'CHECKOUT')}</button>
    ${settings.shopOpen ? '' : '<p class="closed-note">দোকান এখন বন্ধ আছে</p>'}`;
  document.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { cart[+b.dataset.inc].qty = Math.min(20, cart[+b.dataset.inc].qty + 1); saveCart(); renderCart(); });
  document.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const i = cart[+b.dataset.dec]; i.qty -= 1; if (i.qty < 1) cart.splice(+b.dataset.dec, 1); saveCart(); renderCart(); });
  document.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { cart.splice(+b.dataset.remove, 1); saveCart(); renderCart(); });
  $('#placeOrder').onclick = placeOrder;
  const ac = $('#applyCoupon');
  if (ac) ac.onclick = async () => {
    const code = $('#couponCode').value.trim();
    const msg = $('#couponMsg');
    if (!code) { appliedCoupon = null; renderCart(); return; }
    try {
      const r = await fetch('/api/coupons/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal: cartSubtotal() }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'কুপন ঠিক নেই');
      appliedCoupon = data; renderCart(); toast('কুপন চালু হয়েছে');
    } catch (e) { appliedCoupon = null; msg.className = 'coupon-msg err'; msg.textContent = e.message; }
  };
  loadRelated();
}

async function placeOrder() {
  const form = $('#checkoutForm');
  const data = Object.fromEntries(new FormData(form).entries());
  const mobile = String(data.mobile || '').replace(/[\s-]/g, '');
  if (!/^(\+?880|0)1[3-9]\d{8}$/.test(mobile)) { toast('সঠিক মোবাইল নম্বর দিন (01 দিয়ে শুরু, 11 ডিজিট)'); return; }
  if (!data.name.trim() || !data.address.trim() || !data.deliveryDate) { toast('নাম, ঠিকানা আর তারিখ দিন'); return; }
  const btn = $('#placeOrder'); btn.disabled = true; btn.textContent = 'অর্ডার হচ্ছে…';
  try {
    const r = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, couponCode: appliedCoupon ? appliedCoupon.code : '', items: cart.map(i => ({ productId: i.productId, sizeLabel: i.sizeLabel, flavour: i.flavour, cakeMessage: i.cakeMessage, qty: i.qty })) }) });
    const order = await r.json();
    if (!r.ok) throw new Error(order.error || 'অর্ডার হয়নি');
    Tracking.event('purchase', { value: order.total, transaction_id: order.id, event_id: order.id,
      content_ids: order.items.map(i => i.productId) });
    cart = []; appliedCoupon = null; saveCart();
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

document.querySelectorAll('[data-cat-link]').forEach(a => a.addEventListener('click', () => {
  activeCat = a.dataset.catLink; renderChips(); renderGrid();
}));
(function bannerSlider() {
  const track = $('#bannerTrack'), dots = $('#bannerDots');
  if (!track || !dots) return;
  const slides = track.children.length;
  let idx = 0, timer = null;
  dots.innerHTML = Array.from({ length: slides }, (_, i) =>
    `<button type="button" data-dot="${i}" aria-label="ব্যানার ${i + 1}"></button>`).join('');
  const paint = () => dots.querySelectorAll('button').forEach((d, i) => d.classList.toggle('active', i === idx));
  const go = i => { idx = (i + slides) % slides;
    track.scrollTo({ left: idx * track.clientWidth, behavior: reducedMotion ? 'auto' : 'smooth' }); paint(); };
  const auto = () => { if (reducedMotion) return; clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) go(idx + 1); }, 5000); };
  dots.querySelectorAll('button').forEach(d => d.onclick = () => { go(+d.dataset.dot); auto(); });
  const prev = $('#bannerPrev'), next = $('#bannerNext');
  if (prev) prev.onclick = () => { go(idx - 1); auto(); };
  if (next) next.onclick = () => { go(idx + 1); auto(); };
  let scrollT;
  track.addEventListener('scroll', () => { clearTimeout(scrollT);
    scrollT = setTimeout(() => { idx = Math.round(track.scrollLeft / track.clientWidth); paint(); }, 90); }, { passive: true });
  track.addEventListener('pointerdown', () => clearInterval(timer));
  track.addEventListener('pointerup', auto);
  dragScroll(track);
  paint(); auto();
})();
const fcBtn = $('#floatCart'); if (fcBtn) fcBtn.onclick = openCart;
document.querySelectorAll('[data-bottom]').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.bottom;
  if (k === 'menu' || k === 'contact') openMenu();
  else if (k === 'cart') openCart();
  else if (k === 'search') {
    document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => $('#search').focus({ preventScroll: true }), 550);
  }
}));
const hs = $('#headerSearch');
if (hs) hs.addEventListener('input', () => {
  $('#search').value = hs.value; activeCat = 'সব'; renderChips(); renderGrid();
});
if (hs) hs.addEventListener('focus', () => document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' }));
document.addEventListener('click', e => {
  const a = e.target.closest('a[href*="wa.me"], a[href^="tel:"]');
  if (a) Tracking.event('contact', { value: 0 });
});
watchReveal();
load();

// ---------- add-to-cart fly animation ----------
function flyToCart(sourceEl, imgSrc, cardEl) {
  if (reducedMotion || !sourceEl) return;
  const target = $('#floatCart') && innerWidth <= 640 ? $('#floatCart') : ($('#cartBtn') || $('#floatCart'));
  if (!target) return;
  const from = (cardEl || sourceEl).getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const ghost = document.createElement(imgSrc ? 'img' : 'div');
  if (imgSrc) ghost.src = imgSrc;
  ghost.className = 'fly-ghost';
  const size = Math.min(92, Math.max(52, from.width * 0.4));
  Object.assign(ghost.style, { left: (from.left + from.width / 2 - size / 2) + 'px',
    top: (from.top + Math.min(from.height / 2, 90) - size / 2) + 'px',
    width: size + 'px', height: size + 'px' });
  document.body.appendChild(ghost);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + Math.min(from.height / 2, 90));
  const anim = ghost.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1, borderRadius: '18px' },
    { transform: `translate(${dx * 0.55}px,${dy - 90}px) scale(.55)`, opacity: .95, offset: .55 },
    { transform: `translate(${dx}px,${dy}px) scale(.12)`, opacity: .25, borderRadius: '980px' }
  ], { duration: 640, easing: 'cubic-bezier(.22,.61,.21,1)' });
  anim.onfinish = () => ghost.remove();
  setTimeout(() => ghost.remove(), 900);
}

// ---------- animated search placeholder + live suggestions ----------
function graphemes(str) {
  try {
    if (window.Intl && Intl.Segmenter)
      return [...new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(str)].map(x => x.segment);
  } catch {}
  return Array.from(str);
}
let searchTypingStarted = false;
function initSearchTyping() {
  if (searchTypingStarted) return; searchTypingStarted = true;
  const inputs = [$('#headerSearch'), $('#search')].filter(Boolean);
  if (!inputs.length) return;
  const names = [...new Set(products.filter(p => startPrice(p) > 0).map(p => p.name))];
  const phrases = (names.length ? names : ['রেড ভেলভেট কেক', 'চকলেট কেক', 'রসমালাই কেক'])
    .map(n => n + ' খুঁজুন…');
  inputs.forEach(inp => { inp.dataset.basePlaceholder = 'কেক খুঁজুন…'; });
  // suggestion dropdowns
  inputs.forEach(inp => {
    const box = document.createElement('div');
    box.className = 'search-suggest'; box.hidden = true;
    inp.parentElement.appendChild(box);
    inp._suggest = box;
    const showSuggest = () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { box.hidden = true; return; }
      const list = products.filter(p =>
        (p.name + ' ' + p.category + ' ' + (p.description || '')).toLowerCase().includes(q)).slice(0, 6);
      if (!list.length) {
        box.innerHTML = '<div class="suggest-empty">কোনো কেক পাওয়া যায়নি</div>';
      } else {
        box.innerHTML = list.map(p => `<button type="button" class="suggest-item" data-suggest="${esc(p.id)}">
          <span class="suggest-thumb">${mediaThumbHtml(p.thumb, p.name)}</span>
          <span class="suggest-main"><b>${esc(p.name)}</b><small>${esc(p.category)}</small></span>
          <span class="suggest-price">${startPrice(p) > 0 ? taka(startPrice(p)) : 'কল করুন'}</span></button>`).join('');
        box.querySelectorAll('[data-suggest]').forEach(b => b.onmousedown = e => {
          e.preventDefault(); box.hidden = true; openProduct(b.dataset.suggest);
        });
      }
      box.hidden = false;
    };
    inp.addEventListener('input', showSuggest);
    inp.addEventListener('focus', showSuggest);
    inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 160));
  });
  if (reducedMotion) { inputs.forEach(i => i.placeholder = phrases[0]); return; }
  let phraseIdx = 0, charIdx = 0, deleting = false, timer = null;
  const anyActive = () => inputs.some(i => document.activeElement === i || i.value);
  const tick = () => {
    if (anyActive() || document.hidden) { timer = setTimeout(tick, 700); return; }
    const parts = graphemes(phrases[phraseIdx % phrases.length]);
    if (!deleting) {
      charIdx++;
      const text = parts.slice(0, charIdx).join('');
      inputs.forEach(i => { if (!i.value) i.placeholder = text; });
      if (charIdx >= parts.length) { deleting = true; timer = setTimeout(tick, 1700); return; }
      timer = setTimeout(tick, 85);
    } else {
      charIdx--;
      const text = parts.slice(0, Math.max(0, charIdx)).join('');
      inputs.forEach(i => { if (!i.value) i.placeholder = text || 'কেক খুঁজুন…'; });
      if (charIdx <= 0) { deleting = false; phraseIdx++; timer = setTimeout(tick, 420); return; }
      timer = setTimeout(tick, 38);
    }
  };
  inputs.forEach(i => i.addEventListener('focus', () => { i.placeholder = i.dataset.basePlaceholder; }));
  tick();
}

// ---------- AI chat assistant (rule-based, real data) ----------
let chatStarted = false;
function initChat() {
  if (chatStarted) return; chatStarted = true;
  if (settings.chatEnabled === false) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <button type="button" class="chat-bubble" id="chatBubble" aria-label="চ্যাট সহকারী">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H4l-1 1V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>
  </button>
  <section class="chat-panel" id="chatPanel" aria-label="চ্যাট সহকারী" hidden>
    <div class="chat-head">
      <img src="${esc(settings.logoUrl || '/logo.png')}" alt="">
      <div><b>${esc(settings.chatName || 'Unique Ghoor সহকারী')}</b><small>সাধারণত সাথে সাথে উত্তর দেয়</small></div>
      <button type="button" class="x" id="chatClose" aria-label="বন্ধ করুন"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    <div class="chat-msgs" id="chatMsgs"></div>
    <div class="chat-chips" id="chatChips"></div>
    <form class="chat-form" id="chatForm">
      <input id="chatInput" placeholder="লিখুন… যেমন: রেড ভেলভেট কেকের দাম কত?" autocomplete="off" maxlength="500">
      <button type="submit" aria-label="পাঠান"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 20v-6l8-2-8-2V4l19 8z"/></svg></button>
    </form>
  </section>`;
  document.body.appendChild(wrap);
  document.body.classList.add('has-chat');
  const panel = $('#chatPanel'), msgs = $('#chatMsgs');
  let greeted = false;
  const addMsg = (text, who, productId, wa) => {
    const el = document.createElement('div');
    el.className = 'chat-msg ' + who;
    el.innerHTML = esc(text).replace(/\n/g, '<br>') +
      (productId ? `<button type="button" class="chat-product-link" data-chat-product="${esc(productId)}">কেকটা দেখুন</button>` : '') +
      (wa && who === 'bot' ? `<a class="chat-wa-link" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp-এ কথা বলুন</a>` : '');
    msgs.appendChild(el);
    msgs.scrollTop = msgs.scrollHeight;
    const pb = el.querySelector('[data-chat-product]');
    if (pb) pb.onclick = () => { panel.hidden = true; openProduct(pb.dataset.chatProduct); };
    return el;
  };
  const chips = ['কেকের দাম কত?', 'ডেলিভারি চার্জ কত?', 'কীভাবে অর্ডার করবো?', 'কেক কোর্স সম্পর্কে জানতে চাই'];
  $('#chatChips').innerHTML = chips.map(c => `<button type="button">${esc(c)}</button>`).join('');
  const ask = async text => {
    addMsg(text, 'user');
    const typing = addMsg('লিখছে…', 'bot typing');
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }) });
      const data = await r.json();
      typing.remove();
      addMsg(data.reply || 'দুঃখিত, আবার জিজ্ঞেস করুন।', 'bot', data.productId, data.whatsapp);
    } catch {
      typing.remove();
      addMsg('নেটওয়ার্ক সমস্যা। WhatsApp করুন ' + (settings.whatsapp || settings.phone), 'bot', null,
        'https://wa.me/' + waNumber(settings.whatsapp || settings.phone));
    }
  };
  document.querySelectorAll('#chatChips button').forEach(b => b.onclick = () => ask(b.textContent));
  $('#chatForm').onsubmit = e => {
    e.preventDefault();
    const v = $('#chatInput').value.trim();
    if (!v) return;
    $('#chatInput').value = '';
    ask(v);
  };
  const toggle = open => {
    panel.hidden = !open;
    document.body.classList.toggle('chat-open', open);
    if (open && !greeted) {
      greeted = true;
      addMsg(settings.chatGreeting || 'আসসালামু আলাইকুম! কী জানতে চান?', 'bot');
    }
    if (open) setTimeout(() => $('#chatInput').focus({ preventScroll: true }), 250);
  };
  $('#chatBubble').onclick = () => toggle(panel.hidden);
  $('#chatClose').onclick = () => toggle(false);
  if (location.hash === '#chat') toggle(true);
}

// ---------- logged-in admin bar + live customiser ----------
let adminBarStarted = false;
async function initAdminBar() {
  if (adminBarStarted) return; adminBarStarted = true;
  let me = null;
  try { me = await (await fetch('/api/admin/me')).json(); } catch {}
  if (!me || !me.admin) return;
  document.body.classList.add('has-admin-bar');
  const bar = document.createElement('div');
  bar.className = 'admin-bar';
  bar.innerHTML = `
    <a href="/admin"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>Admin panel</a>
    <button type="button" id="customiseBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"/></svg>Customise</button>
    <a href="/admin?new=1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>New product</a>
    <span class="admin-bar-who">${esc(me.email || me.name || 'Admin')}</span>`;
  document.body.prepend(bar);
  $('#customiseBtn').onclick = openCustomiser;
  if (location.hash === '#customise') openCustomiser();
}
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
function openCustomiser() {
  if ($('#customiser')) return;
  const draft = JSON.parse(JSON.stringify(settings));
  if (!Array.isArray(draft.bannerSlides) || !draft.bannerSlides.length) {
    draft.bannerSlides = [
      { title: 'নিজের ডিজাইন, নিজের লেখা।', subtitle: 'জন্মদিনের কেক', image: '/seed/birthday.svg', category: 'জন্মদিনের কেক', link: '#shop' },
      { title: 'মখমলের মতো নরম, ক্রিম চিজের স্বাদ।', subtitle: 'রেড ভেলভেট', image: '/seed/red-velvet.svg', category: 'রেড ভেলভেট', link: '#shop' },
      { title: 'মালাই ক্রিম আর জাফরানের ঘ্রাণ।', subtitle: 'রসমালাই কেক', image: '/seed/rosmalai.svg', category: 'রসমালাই', link: '#shop' }
    ];
  }
  const el = document.createElement('aside');
  el.className = 'customiser'; el.id = 'customiser';
  const field = (label, key, type = 'text', extra = '') =>
    `<div class="field"><label>${label}</label><input data-cust="${key}" type="${type}" value="${esc(draft[key] == null ? '' : draft[key])}" ${extra}></div>`;
  const area = (label, key, rows = 3) =>
    `<div class="field"><label>${label}</label><textarea data-cust="${key}" rows="${rows}">${esc(draft[key] || '')}</textarea></div>`;
  const check = (label, key) =>
    `<label class="check"><input type="checkbox" data-cust-check="${key}" ${draft[key] !== false ? 'checked' : ''}> ${label}</label>`;
  const imgField = (label, key) => `<div class="field"><label>${label}</label>
    <div class="cust-img-row"><input data-cust="${key}" value="${esc(draft[key] || '')}" placeholder="ছবির লিংক বা আপলোড করুন">
    <label class="btn btn-outline btn-sm">আপলোড<input type="file" accept="image/*" hidden data-cust-upload="${key}"></label></div>
    ${draft[key] ? `<img class="cust-thumb" src="${esc(draft[key])}" alt="">` : ''}</div>`;
  const section = (title, inner, open = false) =>
    `<details class="cust-section" ${open ? 'open' : ''}><summary>${title}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></summary><div class="cust-body">${inner}</div></details>`;
  el.innerHTML = `
  <div class="cust-head">
    <button type="button" class="x" id="custClose" aria-label="বন্ধ করুন"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <div><small>You are customising</small><b>${esc(draft.shopName || 'Unique Ghoor')}</b></div>
    <button type="button" class="btn btn-orange cust-publish" id="custPublish">Publish</button>
  </div>
  <div class="cust-scroll">
    ${section('Site Identity, Logo &amp; Favicon',
      field('দোকানের নাম', 'shopName') + imgField('Logo', 'logoUrl') + imgField('Favicon', 'faviconUrl') +
      field('উপরের ঘোষণা', 'announcement') + field('Website লিংক', 'websiteUrl') +
      field('Facebook লিংক', 'facebookUrl') + field('TikTok লিংক', 'tiktokUrl') + field('Instagram লিংক', 'instagramUrl') +
      field('Link Tree পেজের Title', 'linkTreeTitle') + field('Link Tree Tagline', 'linkTreeTagline'), true)}
    ${section('Colours',
      `<div class="grid2">${field('Primary color', 'primaryColor', 'color')}${field('Accent color', 'accentColor', 'color')}</div>
       <div class="field"><label>Checkout button রঙ</label><input data-cust="checkoutColor" type="color" value="${esc(draft.checkoutColor || '#e86a17')}"></div>`)}
    ${section('Fonts &amp; Text Size',
      `<div class="field"><label>বাংলা Font</label><input value="Hind Siliguri" disabled></div>
       <div class="field"><label>English Font</label><select data-cust="englishFont">
         <option ${draft.englishFont === 'Inter' ? 'selected' : ''}>Inter</option>
         <option ${draft.englishFont === 'Plus Jakarta Sans' ? 'selected' : ''}>Plus Jakarta Sans</option></select></div>
       <div class="field"><label>লেখার সাইজ: <span id="custFontSizeVal">${draft.baseFontSize || 17}px</span></label>
       <input data-cust="baseFontSize" type="range" min="15" max="20" step="1" value="${draft.baseFontSize || 17}"></div>`)}
    ${section('Hero Banners', '<div id="custSlides"></div><button type="button" class="btn btn-outline btn-sm" id="custAddSlide">+ আরেকটা ব্যানার</button>')}
    ${section('Homepage Text &amp; Sections',
      field('বড় হেডলাইন', 'heroHeadline') + area('হেডলাইনের নিচের লেখা', 'heroSubtext') +
      field('Featured Categories Title', 'featuredCategoriesTitle') + field('Top Selling Title', 'topSellingTitle') +
      check('সবচেয়ে বেশি বিক্রিত কেক', 'showTopSelling') + check('অফারের কেক', 'showOffers') +
      check('কেক কোর্স', 'showCourse') + check('কাস্টমার রিভিউ', 'showReviews') + check('ব্লগ', 'showBlog'))}
    ${section('Buttons &amp; Labels',
      field('Order button লেখা', 'orderBtnText') + field('Add to Cart লেখা', 'addCartText') +
      field('Buy Now লেখা', 'buyNowText') + field('WhatsApp button লেখা', 'whatsappBtnText') +
      field('Call button লেখা', 'callBtnText') + field('Checkout button লেখা', 'checkoutBtnText'))}
    ${section('AI Chat Assistant',
      check('Chat assistant চালু', 'chatEnabled') + field('Assistant-এর নাম', 'chatName') +
      area('প্রথম মেসেজ (Greeting)', 'chatGreeting', 3) +
      `<div class="field"><label>Quick answers (প্রতি লাইনে: keyword | উত্তর)</label>
       <textarea id="custQuick" rows="4" placeholder="দাম, price | আমাদের কেকের দাম সাইজ অনুযায়ী…">${esc((draft.chatQuickAnswers || []).map(q => q.q + ' | ' + q.a).join('\n'))}</textarea>
       <div class="muted">Customer keyword লিখলেই এই উত্তর যাবে। বাকি উত্তর আসল দাম/ডেলিভারি তথ্য থেকে নিজে নিজে হবে।</div></div>`)}
    <p class="cust-note">Changes show instantly. Press Publish to make them live for everyone.</p>
    <div id="custMsg"></div>
  </div>`;
  document.body.appendChild(el);
  document.body.classList.add('customising');
  requestAnimationFrame(() => el.classList.add('open'));

  const renderSlides = () => {
    $('#custSlides').innerHTML = draft.bannerSlides.map((b, i) => `<div class="cust-slide">
      <b>ব্যানার ${i + 1}</b>
      <div class="field"><label>ছোট লেখা</label><input data-slide="${i}" data-f="subtitle" value="${esc(b.subtitle || '')}"></div>
      <div class="field"><label>বড় লেখা</label><input data-slide="${i}" data-f="title" value="${esc(b.title || '')}"></div>
      <div class="field"><label>ক্যাটাগরি</label><input data-slide="${i}" data-f="category" value="${esc(b.category || '')}"></div>
      <div class="field"><label>ছবি</label><div class="cust-img-row">
        <input data-slide="${i}" data-f="image" value="${esc(b.image || '')}" placeholder="ছবির লিংক">
        <label class="btn btn-outline btn-sm">আপলোড<input type="file" accept="image/*" hidden data-slide-upload="${i}"></label></div></div>
      <button type="button" class="btn btn-danger btn-sm" data-del-slide="${i}">বাদ দিন</button>
    </div>`).join('');
    bindCust();
  };
  const preview = () => applySettings(draft);
  function bindCust() {
    el.querySelectorAll('[data-cust]').forEach(inp => {
      inp.oninput = () => {
        draft[inp.dataset.cust] = inp.type === 'range' ? Number(inp.value) : inp.value;
        const fv = $('#custFontSizeVal'); if (fv && inp.dataset.cust === 'baseFontSize') fv.textContent = inp.value + 'px';
        preview();
      };
    });
    el.querySelectorAll('[data-cust-check]').forEach(inp => {
      inp.onchange = () => { draft[inp.dataset.custCheck] = inp.checked; preview(); };
    });
    el.querySelectorAll('[data-cust-upload]').forEach(inp => {
      inp.onchange = async e => {
        const file = e.target.files[0]; if (!file) return;
        draft[inp.dataset.custUpload] = await compressImageFile(file);
        preview(); toast('ছবি বসেছে — Publish চাপ দিন');
      };
    });
    el.querySelectorAll('[data-slide]').forEach(inp => {
      inp.oninput = () => { draft.bannerSlides[+inp.dataset.slide][inp.dataset.f] = inp.value; preview(); };
    });
    el.querySelectorAll('[data-slide-upload]').forEach(inp => {
      inp.onchange = async e => {
        const file = e.target.files[0]; if (!file) return;
        draft.bannerSlides[+inp.dataset.slideUpload].image = await compressImageFile(file);
        renderSlides(); preview();
      };
    });
    el.querySelectorAll('[data-del-slide]').forEach(btn => {
      btn.onclick = () => { draft.bannerSlides.splice(+btn.dataset.delSlide, 1); renderSlides(); preview(); };
    });
  }
  renderSlides();
  bindCust();
  $('#custAddSlide').onclick = () => {
    draft.bannerSlides.push({ title: '', subtitle: '', image: '', category: '', link: '#shop' });
    renderSlides();
  };
  const close = discard => {
    el.classList.remove('open');
    document.body.classList.remove('customising');
    setTimeout(() => el.remove(), 420);
    if (discard) { applySettings(); renderChips(); renderFeaturedCategories(); renderGrid(); renderFeatured(); renderOffers(); }
  };
  $('#custClose').onclick = () => close(true);
  $('#custPublish').onclick = async () => {
    const btn = $('#custPublish');
    btn.disabled = true; btn.textContent = 'Publishing…';
    draft.chatQuickAnswers = ($('#custQuick').value || '').split('\n').map(line => {
      const [q, ...rest] = line.split('|');
      return { q: (q || '').trim(), a: rest.join('|').trim() };
    }).filter(x => x.q && x.a);
    const payload = {};
    ['shopName','logoUrl','faviconUrl','announcement','primaryColor','accentColor','checkoutColor',
     'englishFont','baseFontSize','heroHeadline','heroSubtext','featuredCategoriesTitle','topSellingTitle','showTopSelling','showOffers','showCourse',
     'showReviews','showBlog','orderBtnText','addCartText','buyNowText','whatsappBtnText','callBtnText',
     'checkoutBtnText','chatEnabled','chatName','chatGreeting','chatQuickAnswers','bannerSlides']
      .forEach(k => payload[k] = draft[k]);
    try {
      const r = await fetch('/api/admin/settings', { method: 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Publish হয়নি');
      settings = { ...settings, ...data };
      applySettings(); renderChips(); renderFeaturedCategories(); renderGrid(); renderFeatured(); renderOffers();
      toast('Publish হয়েছে — সবাই এখন নতুনটা দেখবে');
      close(false);
    } catch (e) {
      $('#custMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
      btn.disabled = false; btn.textContent = 'Publish';
    }
  };
}
