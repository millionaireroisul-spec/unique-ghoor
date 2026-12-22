'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enDigits = v => String(v == null ? '' : v).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const taka = n => '৳' + Number(n || 0).toLocaleString('en-IN');
const waNumber = n => { let s = String(n || '').replace(/\D/g, ''); if (s.startsWith('0')) s = '880' + s.slice(1); return s; };

let settings = { deliveryCharge: 80, freeDeliveryMin: 0, phone: '01796114166', whatsapp: '01796114166', shopOpen: true };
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
function renderCartCount() {
  const n = cart.reduce((s, i) => s + i.qty, 0);
  $('#cartCount').textContent = n;
  const bn = $('#bnCount'); if (bn) bn.textContent = n;
  const fc = $('#floatCount'); if (fc) fc.textContent = n + (n === 1 ? ' Item' : ' Items');
  const ft = $('#floatTotal'); if (ft) ft.textContent = taka(cartSubtotal());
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
  renderChips();
  renderGrid();
  renderFeatured();
  renderOffers();
  renderCartCount();
  watchReveal();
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
    <div class="thumb">${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy">` : '<img src="/seed/birthday.svg" alt="">'}</div>
    <div class="card-body"><h3>${esc(b.title)}</h3>
    <span class="text-link">পড়ুন<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span></div></article>`).join('');
  document.querySelectorAll('[data-blog]').forEach(el => el.onclick = () => openBlog(el.dataset.blog));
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
      ${b.cover ? `<img class="cover" src="${esc(b.cover)}" alt="">` : ''}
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
function applySettings() {
  Tracking.init(settings);
  if (settings.seoTitle) document.title = settings.seoTitle;
  if (settings.seoDescription) {
    const m = document.querySelector('meta[name=description]');
    if (m) m.setAttribute('content', settings.seoDescription);
  }
  const root = document.documentElement.style;
  if (settings.primaryColor) { root.setProperty('--green', settings.primaryColor); root.setProperty('--green-deep', settings.primaryColor); }
  if (settings.accentColor) root.setProperty('--orange', settings.accentColor);
  if (settings.heroHeadline) $('#heroHeadline').textContent = settings.heroHeadline;
  if (settings.heroSubtext) $('#heroSubtext').textContent = settings.heroSubtext;
  if (Array.isArray(settings.bannerSlides) && settings.bannerSlides.length) {
    $('#bannerTrack').innerHTML = settings.bannerSlides.map(b => `
      <a class="banner-slide" href="${esc(b.link || '#shop')}" ${b.category ? `data-cat-link="${esc(b.category)}"` : ''}>
        <span class="banner-text"><small>${esc(b.subtitle || '')}</small><b>${esc(b.title || '')}</b>
        <span class="banner-cta">অর্ডার করুন</span></span>
        <span class="banner-img"><img src="${esc(b.image || '/seed/birthday.svg')}" alt=""></span></a>`).join('');
    document.querySelectorAll('#bannerTrack [data-cat-link]').forEach(a =>
      a.addEventListener('click', () => { activeCat = a.dataset.catLink; renderChips(); renderGrid(); }));
  }
  const fw = $('#featuredWrap'); if (fw && settings.showTopSelling === false) fw.dataset.hiddenByTheme = '1';
  if (settings.showOffers === false) { const o = $('#offers'); if (o) o.hidden = true; }
  if (settings.showCourse === false) { const c = $('#course'); if (c) c.style.display = 'none'; }
  if (settings.showReviews === false) { const r = $('#reviews'); if (r) r.hidden = true; }
  if (settings.showBlog === false) { const b = $('#blog'); if (b) b.hidden = true; }
  if (settings.announcement) $('#announce').textContent = enDigits(settings.announcement);
  const phone = settings.phone || '01796114166';
  $('#callBtn').href = 'tel:' + phone;
  $('#callLbl').textContent = phone;
  $('#footPhone').href = 'tel:' + phone;
  $('#footPhone').textContent = phone;
  $('#footAreas').textContent = settings.deliveryAreas || 'সাভার ও আশেপাশের এলাকা';
  const wa = 'https://wa.me/' + waNumber(settings.whatsapp || phone);
  $('#waBtn').href = wa; $('#heroWa').href = wa;
  const mc = $('#menuCall'); if (mc) { mc.href = 'tel:' + phone; mc.textContent = 'কল করুন ' + phone; }
  const mw = $('#menuWa'); if (mw) mw.href = wa;
  const wb = $('#waBubble'); if (wb) wb.href = wa;
  const tb = $('#trackBtn'); if (tb) tb.href = wa + '?text=' + encodeURIComponent('আসসালামু আলাইকুম, আমার অর্ডারের খবর জানতে চাই');
  const cw = $('#courseWa'); if (cw) cw.href = wa + '?text=' + encodeURIComponent('আসসালামু আলাইকুম, কেক কোর্স সম্পর্কে জানতে চাই');
  if (!settings.shopOpen) { $('#closedNotice').hidden = false; $('#closedPhone').textContent = phone; }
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
    return `<article class="card reveal">
      <div class="thumb" data-open="${esc(p.id)}" role="button" aria-label="${esc(p.name)}">${mediaThumbHtml(p.thumb, p.name)}${p.featured ? '<span class="badge">বেস্ট সেলিং</span>' : ''}${saveBadge(p)}</div>
      <div class="card-body">
        <span class="card-cat">${esc(p.category)}</span>
        <h3>${esc(p.name)}</h3>
        <p class="desc">${esc(p.description || '')}</p>
        ${priceHtml}
        <button type="button" class="btn btn-orange btn-block" data-open="${esc(p.id)}">${price > 0 ? 'অর্ডার করুন' : 'বিস্তারিত দেখুন'}</button>
      </div></article>`;
  }).join('');
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openProduct(b.dataset.open));
  watchReveal($('#grid'));
}
let searchT;
$('#search').addEventListener('input', () => { renderGrid();
  clearTimeout(searchT);
  searchT = setTimeout(() => { const q = $('#search').value.trim();
    if (q.length > 1) Tracking.event('search', { search_string: q }); }, 900);
});
function renderFeatured() {
  const list = products.filter(p => p.featured);
  const wrap = $('#featuredWrap');
  if (!wrap || list.length < 2 || settings.showTopSelling === false) return;
  wrap.hidden = false;
  $('#featuredRow').innerHTML = list.map(p => {
    const price = startPrice(p);
    const reg = firstRegular(p);
    return `<article class="feat-card">
      <span class="thumb" style="display:block" data-open="${esc(p.id)}" role="button" aria-label="${esc(p.name)}">${mediaThumbHtml(p.thumb, p.name)}${saveBadge(p)}</span>
      <span class="feat-body"><span><b>${esc(p.name)}</b><span>${esc(p.category)}</span></span>
      <span class="feat-price">${price > 0 ? (reg ? `<s>${taka(reg)}</s>` : '') + taka(price) : 'কল করুন'}</span></span>
      <button type="button" class="btn btn-dark" data-open="${esc(p.id)}">অর্ডার করুন</button></article>`;
  }).join('');
  document.querySelectorAll('#featuredRow [data-open]').forEach(b => b.onclick = () => openProduct(b.dataset.open));
}
function renderOffers() {
  const list = products.filter(p => bestSave(p));
  const sec = $('#offers');
  if (!sec || !list.length || settings.showOffers === false) return;
  sec.hidden = false;
  $('#offerGrid').innerHTML = list.map(p => {
    const price = startPrice(p), reg = firstRegular(p);
    return `<article class="card reveal">
      <div class="thumb" data-open="${esc(p.id)}" role="button" aria-label="${esc(p.name)}">${mediaThumbHtml(p.thumb, p.name)}${saveBadge(p)}</div>
      <div class="card-body"><span class="card-cat">${esc(p.category)}</span><h3>${esc(p.name)}</h3>
      <p class="desc">${esc(p.description || '')}</p>
      <div class="price"><span class="from">শুরু </span>${reg ? `<s>${taka(reg)}</s>` : ''}${taka(price)}</div>
      <button type="button" class="btn btn-dark btn-block" data-open="${esc(p.id)}">অর্ডার করুন</button></div></article>`;
  }).join('');
  document.querySelectorAll('#offerGrid [data-open]').forEach(b => b.onclick = () => openProduct(b.dataset.open));
  watchReveal($('#offerGrid'));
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
dragScroll($('#featuredRow'));
const featStep = () => { const r = $('#featuredRow'); if (r) r.scrollBy({ left: Math.min(360, r.clientWidth * 0.85), behavior: reducedMotion ? 'auto' : 'smooth' }); };
const fp = $('#featPrev'), fn = $('#featNext');
if (fp) fp.onclick = () => { const r = $('#featuredRow'); r.scrollBy({ left: -Math.min(360, r.clientWidth * 0.85), behavior: reducedMotion ? 'auto' : 'smooth' }); };
if (fn) fn.onclick = featStep;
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
            : `<img src="${esc(m.src)}" alt="ছবি ${i + 1}">`}</button>`).join('')}</div>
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
          <button type="button" class="btn btn-orange" id="addCart">${bagSvg}ADD TO CART</button>
          <button type="button" class="btn btn-buy" id="directOrder">BUY NOW</button>
          <a class="btn btn-wa-order" href="${esc(wa)}" target="_blank" rel="noopener">${waSvg}Order On WhatsApp</a>
          <a class="btn btn-call-order" href="tel:${esc(settings.phone)}">${callSvg}Call For Order</a>
        </div>` : `
        <div class="buy-grid">
          <a class="btn btn-wa-order" href="${esc(wa)}" target="_blank" rel="noopener">${waSvg}Order On WhatsApp</a>
          <a class="btn btn-call-order" href="tel:${esc(settings.phone)}">${callSvg}Call For Order</a>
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
    $('#addCart').onclick = () => { addToCart(); closeModal(); toast('কার্টে যোগ হয়েছে'); };
    $('#directOrder').onclick = () => { addToCart(); closeModal(); openCart(); };
  }
}
function addToCart() {
  Tracking.event('add_to_cart', { value: selSize.price * qty, content_ids: [current.id] });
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

function renderCart() {
  renderCartCount();
  if (!cart.length) {
    $('#cartBody').innerHTML = '<p class="cart-empty">কার্ট খালি।<br>পছন্দের কেক বেছে নিন।</p>';
    $('#cartFoot').innerHTML = '';
    return;
  }
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  $('#cartBody').innerHTML = cart.map((i, idx) => `
    <div class="cart-item"><b>${esc(i.name)}</b>
      <span class="meta">${esc(enDigits(i.sizeLabel))}${i.flavour ? ' • ' + esc(i.flavour) : ''}${i.cakeMessage ? '<br>লেখা: ' + esc(i.cakeMessage) : ''}</span>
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
        <option>সকাল 9টা – দুপুর 12টা</option><option>দুপুর 12টা – বিকাল 4টা</option>
        <option>বিকাল 4টা – সন্ধ্যা 7টা</option><option>সন্ধ্যা 7টা – রাত 10টা</option></select></div>
      <div class="field"><label>নোট (রং/ডিজাইন/অন্য কিছু)</label><textarea name="note" maxlength="500" rows="2"></textarea></div>
      <div class="field"><label>কুপন কোড (থাকলে)</label>
        <div class="coupon-row"><input id="couponCode" placeholder="যেমন: CAKE10" value="${appliedCoupon ? esc(appliedCoupon.code) : ''}">
        <button type="button" class="btn btn-dark" id="applyCoupon">Apply</button></div>
        <div class="coupon-msg ${appliedCoupon ? 'ok' : ''}" id="couponMsg">${appliedCoupon ? 'কুপন চালু: ' + taka(appliedCoupon.discount) + ' ছাড়' : ''}</div></div>
      <div class="field"><label>পেমেন্ট</label><div class="pay-opts">
        ${settings.codEnabled !== false ? `<label class="pay-opt"><input type="radio" name="paymentMethod" value="cod" checked>
          <span>ক্যাশ অন ডেলিভারি<small>কেক হাতে পেয়ে টাকা দিন</small></span></label>` : ''}
        ${settings.bkashEnabled ? `<label class="pay-opt"><input type="radio" name="paymentMethod" value="bkash" ${settings.codEnabled === false ? 'checked' : ''}>
          <span>bKash<small>${settings.bkashNumber ? 'নম্বর: ' + esc(settings.bkashNumber) + ' — ' : ''}${esc(settings.bkashInstructions || 'Send Money করে TrxID WhatsApp-এ পাঠিয়ে দিন')}</small></span></label>` : ''}
      </div></div>
    </form>`;
  const sub = cartSubtotal(), fee = deliveryFee();
  const discount = appliedCoupon ? Math.min(appliedCoupon.discount, sub) : 0;
  $('#cartFoot').innerHTML = `
    <div class="totals">
      <div><span>কেকের দাম</span><span>${taka(sub)}</span></div>
      ${discount ? `<div><span>কুপন ছাড় (${esc(appliedCoupon.code)})</span><span>−${taka(discount)}</span></div>` : ''}
      <div><span>ডেলিভারি চার্জ</span><span>${fee === 0 ? 'ফ্রি' : taka(fee)}</span></div>
      <div class="grand"><span>সর্বমোট</span><span>${taka(Math.max(0, sub - discount) + fee)}</span></div>
    </div>
    <button type="button" class="btn btn-orange btn-block" id="placeOrder" ${settings.shopOpen ? '' : 'disabled'} style="margin-top:12px">অর্ডার করুন</button>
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
