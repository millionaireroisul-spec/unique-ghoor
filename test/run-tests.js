'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 34567;
const BASE = 'http://127.0.0.1:' + PORT;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ug-test-'));
let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('PASS', name); }
  else { failed++; console.log('FAIL', name); }
}
async function req(method, p, body, cookie) {
  const r = await fetch(BASE + p, { method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}

(async () => {
  const env = { ...process.env, PORT: String(PORT), DATA_FILE: path.join(tmp, 'data.json'),
    ADMIN_PASSWORD: 'test-admin-pass', DATABASE_URL: '' };
  let srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  srv.stdout.on('data', d => bootLog += d);
  srv.stderr.on('data', d => bootLog += d);
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(BASE + '/api/health'); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    // home + admin page
    let r = await req('GET', '/');
    ok(r.status === 200 && String(r.data).includes('Unique Ghoor'), 'home loads with brand');
    ok(String(r.data).includes('facebook.com/p/Unique-Ghoor') && String(r.data).includes('tiktok.com/@unique.ghoor') && String(r.data).includes('instagram.com/uniqueghoor'), 'home small social links present');
    ok(!String(r.data).includes('সব লিংক এক জায়গায়') && !String(r.data).includes('id="linktree"') &&
       !String(r.data).includes('footLinktree') && !String(r.data).includes('menuLinktree') &&
       String(r.data).includes('href="/link-tree"'), 'home has no big link-tree block, menu/footer link to /link-tree');
    ok(String(r.data).includes('<meta name="google-site-verification" content="1SrCDrRQqs7LRGjsmhh2gqws7J3c-G4QFdp__52GQSE" />'),
       'google verification meta in home head');
    r = await req('GET', '/google07bd7745365af63b.html');
    ok(r.status === 200 && String(r.data).trim() === 'google-site-verification: google07bd7745365af63b.html',
       'google verification HTML file route');
    r = await req('GET', '/link-tree');
    const ltHtml = String(r.data);
    ok(r.status === 200 && ltHtml.includes('<title>Link Tree | Unique Ghoor</title>') &&
       ltHtml.includes('class="lt-logo"') && ltHtml.includes('src="/logo.png"') &&
       ltHtml.includes('rel="canonical"') && ltHtml.includes('/link-tree') &&
       ltHtml.includes('property="og:title"'), 'link-tree page: title, logo, canonical/OG');
    const ltOrder = ['Website-এ কেক অর্ডার করুন','Facebook পেজ','TikTok','Instagram','WhatsApp-এ অর্ডার','কল করুন']
      .map(x => ltHtml.indexOf(x));
    ok(ltOrder.every((v,i) => v >= 0 && (i === 0 || v > ltOrder[i-1])) &&
       ltHtml.includes('https://uniqueghoor.onrender.com/#shop') &&
       ltHtml.includes('01313849857') && ltHtml.includes('wa.me/8801313849857') && ltHtml.includes('tel:01796114166') && ltHtml.includes('কল করুন') && ltHtml.includes('01796114166') &&
       !ltHtml.includes('bottom-nav') && !ltHtml.includes('float-cart'),
       'link-tree buttons website-first, phone/WhatsApp, no cart/bottom-nav clutter');
    r = await req('GET', '/links');
    ok(String(r.data).includes('Link Tree | Unique Ghoor'), '/links redirects to link-tree');
    r = await req('GET', '/admin');
    ok(r.status === 200 && String(r.data).includes('Admin Panel'), 'admin page loads');
    // batch5 mobile homepage structure (server HTML; cards render client-side)
    r = await req('GET', '/');
    const home5 = String(r.data);
    const order5 = ['id="banner"', 'id="featuredCategories"', 'id="topSelling"', 'id="shop"'].map(x => home5.indexOf(x));
    ok(order5.every((v, i) => v >= 0 && (i === 0 || v > order5[i - 1])) &&
       home5.includes('Featured Categories') && home5.includes('Top Selling Products') &&
       home5.includes('id="catCarousel"') && home5.includes('id="catPrev"') && home5.includes('id="catNext"') &&
       home5.includes('skeleton-card') && home5.includes('batch10'),
       'home order banner -> featured categories -> top selling -> shop, skeleton, cache batch10');
    const appJs7 = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    ok(appJs7.includes('relatedTimer = setInterval') && appJs7.includes('2800') &&
       appJs7.includes("row.addEventListener('pointerdown', pause)"),
       'You May Also Like auto-slides one by one, pauses on touch');

    // products
    r = await req('GET', '/api/products');
    ok(r.status === 200 && Array.isArray(r.data) && r.data.length >= 5, 'products API returns seeds');
    const vanilla = r.data.find(p => p.id === 'vanilla-cake');
    ok(!!vanilla && vanilla.thumb && !vanilla.media, 'list returns thumbnail only');
    ok(vanilla.sizes.map(s=>s.price).join('/') === '200/400/800' && vanilla.sizes.length === 3, 'vanilla seed half/1/2 pound 200/400/800');
    ok(!r.data.some(p => p.id === 'cake-course'), 'cake course seed hidden from shop (inactive)');
    const courseDetail = await req('GET', '/api/products/cake-course');
    ok(courseDetail.status === 404, 'inactive course detail not public');
    const birthday = r.data.find(p => p.id === 'birthday-custom-cake');
    ok(!!birthday && birthday.sizes.map(s=>s.price).join('/') === '200/400/800' && !birthday.sizes.some(s=>s.label.includes('৩')), 'birthday seed 200/400/800, no 3 pound');
    r = await req('GET', '/api/products/chocolate-cake');
    ok(r.status === 200 && Array.isArray(r.data.media) && r.data.sizes[1].price === 400, 'product detail full media + chocolate 1 pound 400');

    // settings public
    r = await req('GET', '/api/settings');
    ok(r.status === 200 && r.data.phone === '01796114166' && r.data.whatsapp === '01313849857' && r.data.shopOpen === true && r.data.featuredCategoriesTitle === 'Featured Categories' && r.data.topSellingTitle === 'Top Selling Products', 'public settings incl section titles');

    // unauthenticated admin refused
    r = await req('GET', '/api/admin/products');
    ok(r.status === 401, 'unauthenticated admin API refused');
    r = await req('POST', '/api/admin/products', { name: 'x', sizes: [{ label: 'a', price: 1 }] });
    ok(r.status === 401, 'unauthenticated product create refused');

    // login wrong/right
    r = await req('POST', '/api/admin/login', { password: 'wrong' });
    ok(r.status === 401, 'wrong admin password refused');
    r = await req('POST', '/api/admin/login', { password: 'test-admin-pass' });
    ok(r.status === 200, 'correct admin password accepted');
    let cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    ok(cookie.startsWith('ug_admin='), 'session cookie set');

    // order with server-side total (client price ignored)
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    r = await req('POST', '/api/orders', {
      name: 'টেস্ট কাস্টমার', mobile: '01712345678', address: 'সাভার বাজার', area: 'সাভার',
      deliveryDate: tomorrow, timeSlot: 'বিকাল ৪টা – সন্ধ্যা ৭টা',
      items: [{ productId: 'chocolate-cake', sizeLabel: '১ পাউন্ড', flavour: 'চকলেট', cakeMessage: 'শুভ জন্মদিন', qty: 2, price: 1 }]
    });
    ok(r.status === 201 && r.data.id.startsWith('UG-'), 'order placed with ID');
    ok(r.data.subtotal === 800 && r.data.deliveryCharge === 80 && r.data.total === 880, 'server-side total recomputed (800+80)');
    const orderId = r.data.id;

    // invalid mobile + course checkout blocked
    r = await req('POST', '/api/orders', { name: 'x', mobile: '123', address: 'y', deliveryDate: tomorrow,
      items: [{ productId: 'vanilla-cake', sizeLabel: '১ পাউন্ড', qty: 1 }] });
    ok(r.status === 400, 'invalid mobile rejected');
    r = await req('POST', '/api/orders', { name: 'x', mobile: '01712345678', address: 'y', deliveryDate: tomorrow,
      items: [{ productId: 'cake-course', sizeLabel: 'কোর্স', qty: 1 }] });
    ok(r.status === 400, 'price-0 course cannot checkout');

    // admin product create with multiple media
    const img = 'data:image/jpeg;base64,' + Buffer.from('fakejpeg').toString('base64');
    r = await req('POST', '/api/admin/products', {
      name: 'রেড ভেলভেট কেক', category: 'জন্মদিনের কেক', description: 'টেস্ট', flavours: ['রেড ভেলভেট'],
      sizes: [{ label: '১ পাউন্ড', price: 900, regularPrice: 1100 }, { label: '২ পাউন্ড', price: 1700 }],
      media: [{ type: 'image', src: img }, { type: 'image', src: 'https://example.com/cake.jpg' },
              { type: 'video', src: 'https://www.youtube.com/watch?v=abcdefghijk' }],
      available: true, featured: true
    }, cookie);
    ok(r.status === 201 && r.data.media.length === 3, 'admin creates product with multiple media');
    const newId = r.data.id;
    r = await req('GET', '/api/products/' + newId);
    ok(r.status === 200 && r.data.media.length === 3 && r.data.sizes[0].regularPrice === 1100, 'new product detail + offer price');

    // edit price
    r = await req('PUT', '/api/admin/products/' + newId, {
      name: 'রেড ভেলভেট কেক', category: 'জন্মদিনের কেক', description: 'টেস্ট', flavours: ['রেড ভেলভেট'],
      sizes: [{ label: '১ পাউন্ড', price: 950 }], media: [{ type: 'image', src: img }], available: true
    }, cookie);
    ok(r.status === 200 && r.data.sizes[0].price === 950, 'admin edits product price');

    // order status change + dashboard
    r = await req('PUT', '/api/admin/orders/' + orderId, { status: 'confirmed' }, cookie);
    ok(r.status === 200 && r.data.status === 'confirmed', 'order status change');
    r = await req('GET', '/api/admin/orders?status=confirmed', null, cookie);
    ok(r.status === 200 && r.data.some(o => o.id === orderId), 'order filter by status');
    r = await req('GET', '/api/admin/dashboard', null, cookie);
    ok(r.status === 200 && r.data.totalSales >= 880 && r.data.productCount >= 6, 'dashboard totals');

    // settings change reflected + free delivery threshold
    r = await req('PUT', '/api/admin/settings', { deliveryCharge: 60, freeDeliveryMin: 1000 }, cookie);
    ok(r.status === 200 && r.data.deliveryCharge === 60, 'settings saved');
    r = await req('GET', '/api/settings');
    ok(r.data.deliveryCharge === 60 && r.data.freeDeliveryMin === 1000, 'settings reflected publicly');
    r = await req('POST', '/api/orders', { name: 'x', mobile: '01812345678', address: 'সাভার', deliveryDate: tomorrow,
      items: [{ productId: 'chocolate-cake', sizeLabel: '২ পাউন্ড', qty: 2 }] });
    ok(r.status === 201 && r.data.deliveryCharge === 0 && r.data.total === 1600, 'free delivery above threshold');

    // shop closed blocks checkout
    await req('PUT', '/api/admin/settings', { shopOpen: false }, cookie);
    r = await req('POST', '/api/orders', { name: 'x', mobile: '01812345678', address: 'সাভার', deliveryDate: tomorrow,
      items: [{ productId: 'vanilla-cake', sizeLabel: '১ পাউন্ড', qty: 1 }] });
    ok(r.status === 400, 'closed shop blocks checkout');
    await req('PUT', '/api/admin/settings', { shopOpen: true }, cookie);

    // delete product
    r = await req('DELETE', '/api/admin/products/' + newId, null, cookie);
    ok(r.status === 200, 'admin deletes product');
    r = await req('GET', '/api/products/' + newId);
    ok(r.status === 404, 'deleted product gone publicly');

    // XSS-ish name stored but API returns raw JSON (frontend escapes); ensure no crash
    r = await req('POST', '/api/admin/products', { name: '<script>alert(1)</script>', sizes: [{ label: '১ পাউন্ড', price: 100 }], media: [] }, cookie);
    ok(r.status === 201, 'special-char product name accepted safely');
    if (r.data.id) await req('DELETE', '/api/admin/products/' + r.data.id, null, cookie);
    // seed ensure: red velvet + rosmalai present with placeholder prices
    r = await req('GET', '/api/products/red-velvet-cake');
    ok(r.status === 200 && r.data.sizes.map(s=>s.price).join('/') === '200/400/800', 'red velvet seed 200/400/800');
    r = await req('GET', '/api/products/rosmalai-cake');
    ok(r.status === 200 && r.data.sizes.map(s=>s.price).join('/') === '200/400/800', 'rosmalai seed 200/400/800');
    // simulate already-seeded live DB missing the 2 new products + owner-edited vanilla
    r = await req('GET', '/api/admin/products', null, cookie);
    const van = r.data.find(p => p.id === 'vanilla-cake');
    van.sizes[1].price = 999;
    await req('PUT', '/api/admin/products/vanilla-cake', van, cookie);
    await req('DELETE', '/api/admin/products/red-velvet-cake', null, cookie);
    await req('DELETE', '/api/admin/products/rosmalai-cake', null, cookie);
    const bootAgain = async () => {
      srv.kill(); await new Promise(r2 => setTimeout(r2, 400));
      srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
      for (let i = 0; i < 50; i++) {
        try { const h = await fetch(BASE + '/api/health'); if (h.ok) break; } catch {}
        await new Promise(r2 => setTimeout(r2, 200));
      }
    };
    await bootAgain();
    r = await req('GET', '/api/products');
    const ids = r.data.map(p => p.id);
    ok(ids.includes('red-velvet-cake') && ids.includes('rosmalai-cake'), 'boot re-adds missing seed products');
    ok(!ids.includes('cake-course'), 'seed-ensure does not reactivate hidden course on reboot');
    r = await req('GET', '/api/products/vanilla-cake');
    ok(r.data.sizes[1].price === 999, 'owner-edited product untouched by seed ensure');
    const countBefore = ids.length;
    await bootAgain();
    r = await req('GET', '/api/products');
    ok(r.data.length === countBefore && new Set(r.data.map(p => p.id)).size === r.data.length, 'second boot adds no duplicates');
    // categories CRUD + rename propagates to products
    r = await req('GET', '/api/categories');
    ok(r.status === 200 && r.data.some(c => c.name === 'রেড ভেলভেট'), 'seed categories public');
    r = await req('POST', '/api/admin/categories', { name: 'টেস্ট ক্যাটাগরি', order: 50 }, cookie);
    const catId = r.data.id;
    ok(r.status === 201, 'admin creates category');
    r = await req('PUT', '/api/admin/categories/' + catId, { name: 'টেস্ট ক্যাটাগরি 2', order: 51 }, cookie);
    ok(r.status === 200 && r.data.name === 'টেস্ট ক্যাটাগরি 2', 'admin edits category');
    r = await req('DELETE', '/api/admin/categories/' + catId, null, cookie);
    ok(r.status === 200, 'admin deletes category');

    // coupons + checkout discount (server-side)
    r = await req('POST', '/api/admin/coupons', { code: 'cake10', type: 'percent', value: 10, minOrder: 500, active: true }, cookie);
    const couponId = r.data.id;
    ok(r.status === 201 && r.data.code === 'CAKE10', 'admin creates coupon');
    r = await req('POST', '/api/coupons/validate', { code: 'CAKE10', subtotal: 1000 });
    ok(r.status === 200 && r.data.discount === 100, 'coupon validate 10% of 1000 = 100');
    r = await req('POST', '/api/coupons/validate', { code: 'CAKE10', subtotal: 100 });
    ok(r.status === 400, 'coupon min order enforced');
    r = await req('POST', '/api/orders', { name: 'Coupon Buyer', mobile: '01812345678', address: 'সাভার',
      deliveryDate: tomorrow, couponCode: 'CAKE10', paymentMethod: 'cod',
      items: [{ productId: 'chocolate-cake', sizeLabel: '১ পাউন্ড', qty: 2 }] });
    ok(r.status === 201 && r.data.discount === 80 && r.data.couponCode === 'CAKE10' &&
       r.data.total === 800 - 80 + r.data.deliveryCharge, 'order applies coupon discount server-side');
    r = await req('POST', '/api/orders', { name: 'Bad Coupon', mobile: '01812345678', address: 'সাভার',
      deliveryDate: tomorrow, couponCode: 'NOPE99',
      items: [{ productId: 'chocolate-cake', sizeLabel: '১ পাউন্ড', qty: 1 }] });
    ok(r.status === 400, 'invalid coupon rejected at checkout');
    await req('DELETE', '/api/admin/coupons/' + couponId, null, cookie);

    // reviews + blog CRUD, public visibility
    r = await req('POST', '/api/admin/reviews', { name: 'Real Customer', rating: 5, text: 'খুব মজার কেক', visible: true }, cookie);
    const reviewId = r.data.id;
    ok(r.status === 201, 'admin adds review');
    r = await req('GET', '/api/reviews');
    ok(r.data.some(x => x.id === reviewId), 'visible review public');
    await req('PUT', '/api/admin/reviews/' + reviewId, { name: 'Real Customer', rating: 5, text: 'খুব মজার কেক', visible: false }, cookie);
    r = await req('GET', '/api/reviews');
    ok(!r.data.some(x => x.id === reviewId), 'hidden review not public');
    await req('DELETE', '/api/admin/reviews/' + reviewId, null, cookie);
    r = await req('POST', '/api/admin/blogs', { title: 'টেস্ট পোস্ট', body: 'লেখা', status: 'draft' }, cookie);
    const blogId = r.data.id;
    ok(r.status === 201, 'admin creates blog draft');
    r = await req('GET', '/api/blogs');
    ok(!r.data.some(x => x.id === blogId), 'draft blog not public');
    await req('PUT', '/api/admin/blogs/' + blogId, { title: 'টেস্ট পোস্ট', body: 'লেখা', status: 'published' }, cookie);
    r = await req('GET', '/api/blogs/' + blogId);
    ok(r.status === 200 && r.data.body === 'লেখা', 'published blog public with body');
    await req('DELETE', '/api/admin/blogs/' + blogId, null, cookie);

    // theme + tracking settings, token masking
    r = await req('PUT', '/api/admin/settings', { heroHeadline: 'টেস্ট হেডলাইন', primaryColor: '#14532d',
      fbPixelId: '123456789012345', ga4Id: 'G-TEST12345', metaCapiToken: 'SECRET-TOKEN-XYZ',
      metaTestEventCode: 'TEST123' }, cookie);
    ok(r.status === 200 && r.data.fbPixelId === '123456789012345' && r.data.metaCapiTokenSet === true &&
       !JSON.stringify(r.data).includes('SECRET-TOKEN-XYZ'), 'tracking settings saved, token masked in admin response');
    r = await req('GET', '/api/settings');
    ok(r.data.fbPixelId === '123456789012345' && !('metaCapiToken' in r.data) &&
       !('adminPasswordHash' in r.data) && !JSON.stringify(r.data).includes('SECRET-TOKEN-XYZ'),
       'public settings expose pixel id only, no token/hash');
    r = await req('PUT', '/api/admin/settings', { fbPixelId: 'not-numeric' }, cookie);
    ok(r.status === 400, 'invalid pixel id rejected');
    await req('PUT', '/api/admin/settings', { fbPixelId: '', ga4Id: '', clearMetaCapiToken: true, metaTestEventCode: '' }, cookie);

    // offer manager bulk percent + remove restores price
    r = await req('POST', '/api/admin/offers', { items: [{ productId: 'vanilla-cake', sizeLabel: 'হাফ পাউন্ড', mode: 'percent', value: 10 }] }, cookie);
    const vanAfter = r.data.products.find(p => p.id === 'vanilla-cake');
    ok(r.status === 200 && vanAfter.sizes[0].price === 180 && vanAfter.sizes[0].regularPrice === 200,
       'offer manager applies 10% (200 -> 180)');
    r = await req('POST', '/api/admin/offers', { items: [{ productId: 'vanilla-cake', sizeLabel: 'হাফ পাউন্ড', mode: 'remove' }] }, cookie);
    const vanRestored = r.data.products.find(p => p.id === 'vanilla-cake');
    ok(vanRestored.sizes[0].price === 200 && vanRestored.sizes[0].regularPrice === null,
       'offer manager remove restores price');

    // ---- batch2: SEO / Google indexing ----
    r = await req('GET', '/robots.txt');
    ok(r.status === 200 && String(r.data).includes('Allow: /') &&
       String(r.data).includes('Sitemap: https://uniqueghoor.onrender.com/sitemap.xml'), 'robots.txt allows all + sitemap line');
    const seoBlog = await req('POST', '/api/admin/blogs', { title: 'SEO পোস্ট', body: 'লেখা', status: 'published' }, cookie);
    r = await req('GET', '/sitemap.xml');
    const sitemap = String(r.data);
    ok(r.status === 200 && sitemap.includes('<urlset') &&
       sitemap.includes('https://uniqueghoor.onrender.com/product/red-velvet-cake') &&
       sitemap.includes('https://uniqueghoor.onrender.com/product/vanilla-cake') &&
       sitemap.includes('https://uniqueghoor.onrender.com/blog/' + seoBlog.data.id) &&
       sitemap.includes('https://uniqueghoor.onrender.com/link-tree') &&
       !sitemap.includes('#product=') && !sitemap.includes('#blog=') &&
       !sitemap.includes('cake-course'), 'sitemap.xml: home, link-tree, /product/ pages, blog page; no hash URLs, hidden course excluded');
    await req('DELETE', '/api/admin/blogs/' + seoBlog.data.id, null, cookie);
    r = await req('GET', '/');
    const homeHtml = String(r.data);
    ok(homeHtml.includes('rel="canonical" href="https://uniqueghoor.onrender.com/"') &&
       homeHtml.includes('property="og:title"') && homeHtml.includes('name="twitter:card"') &&
       homeHtml.includes('name="description"'), 'home has canonical + OG + Twitter + description meta');
    ok(homeHtml.includes('"@type":"Bakery"') && homeHtml.includes('"@type":"Product"') &&
       homeHtml.includes('"priceCurrency":"BDT"'), 'home JSON-LD Bakery + Product/Offer schema');
    ok(homeHtml.includes('আমাদের কেক ও দাম') && homeHtml.includes('রেড ভেলভেট') && homeHtml.includes('৳200'),
       'server-rendered SEO cake names/prices without JS');
    ok(!homeHtml.includes('সব লিংক এক জায়গায়') && homeHtml.includes('href="/link-tree">Link Tree</a>'),
       'homepage clean of link-tree block, Link Tree links present');
    // ---- batch6: full Google SEO ----
    ok(homeHtml.includes('<title>Unique Ghoor | সাভারে কেক অর্ডার') &&
       homeHtml.includes('Birthday Cake Home Delivery in Savar') &&
       homeHtml.includes('হাফ পাউন্ড ৳200') && homeHtml.includes('name="keywords"') &&
       homeHtml.includes('max-image-preview:large') && homeHtml.includes('name="theme-color"') &&
       homeHtml.includes('og:locale') && homeHtml.includes('twitter:image'),
       'home title/meta keywords/robots/theme/OG complete with prices');
    ok(homeHtml.includes('"@type":"WebSite"') && homeHtml.includes('SearchAction') &&
       homeHtml.includes('"@type":"FAQPage"') && homeHtml.includes('"@type":"BreadcrumbList"') &&
       homeHtml.includes('"parentOrganization"') && homeHtml.includes('Roisul Group Of Industry') &&
       homeHtml.includes('"name":"Roisul Islam"') && homeHtml.includes('"+8801796114166"') &&
       homeHtml.includes('/product/chocolate-cake') && !homeHtml.includes('"streetAddress"'),
       'home schema graph: Bakery+parentOrg, WebSite SearchAction, FAQ, breadcrumb, no fake street');
    ok(homeHtml.includes('সাধারণ প্রশ্ন') && homeHtml.includes('ক্যাশ অন ডেলিভারি — কেক হাতে পেয়ে') &&
       homeHtml.includes('Unique Ghoor — Roisul Group Of Industry-এর একটি প্রতিষ্ঠান') &&
       (homeHtml.match(/<h1[ >]/g) || []).length === 1 && homeHtml.includes('সাভারে কেক অর্ডার — কেকটা হোক'),
       'visible FAQ + parent-org line + single keyword H1');
    r = await req('GET', '/product/chocolate-cake');
    const prodHtml = String(r.data);
    ok(r.status === 200 && prodHtml.includes('<title>চকলেট কেক ৳200 থেকে') &&
       prodHtml.includes('rel="canonical" href="https://uniqueghoor.onrender.com/product/chocolate-cake"') &&
       prodHtml.includes('property="og:type" content="product"') &&
       prodHtml.includes('"@type":"Product"') && prodHtml.includes('"@type":"AggregateOffer"') &&
       prodHtml.includes('"lowPrice":200') && prodHtml.includes('"highPrice":800') &&
       prodHtml.includes('"priceCurrency":"BDT"') && prodHtml.includes('"@type":"BreadcrumbList"'),
       'product page: unique title/meta/canonical/OG + Product AggregateOffer schema');
    ok(prodHtml.includes('<h1>চকলেট কেক</h1>') && prodHtml.includes('হাফ পাউন্ড') &&
       prodHtml.includes('৳400') && prodHtml.includes('৳800') &&
       prodHtml.includes('href="/#product=chocolate-cake"') &&
       prodHtml.includes('wa.me/8801313849857') && prodHtml.includes('tel:01796114166') &&
       prodHtml.includes('href="/product/vanilla-cake"') &&
       prodHtml.includes('Roisul Group Of Industry-এর একটি প্রতিষ্ঠান'),
       'product page visible sizes/prices, order+WhatsApp+call, internal links, parent org');
    r = await req('GET', '/product/cake-course');
    ok(r.status === 404 && String(r.data).includes('noindex'), 'hidden course product page 404 noindex');
    r = await req('GET', '/product/does-not-exist');
    ok(r.status === 404, 'unknown product page 404');
    const seoBlog2 = await req('POST', '/api/admin/blogs', { title: 'কেক টিপস', body: 'প্রথম লাইন\nদ্বিতীয় লাইন', status: 'published' }, cookie);
    r = await req('GET', '/blog/' + seoBlog2.data.id);
    ok(r.status === 200 && String(r.data).includes('<title>কেক টিপস') &&
       String(r.data).includes('"@type":"BlogPosting"') &&
       String(r.data).includes('rel="canonical" href="https://uniqueghoor.onrender.com/blog/' + seoBlog2.data.id + '"'),
       'blog page server-rendered with BlogPosting schema + canonical');
    await req('DELETE', '/api/admin/blogs/' + seoBlog2.data.id, null, cookie);
    r = await req('GET', '/link-tree');
    ok(String(r.data).includes('lt-parent') &&
       String(r.data).includes('Roisul Group Of Industry-এর একটি প্রতিষ্ঠান'),
       'link-tree parent-org subtitle');
    r = await req('GET', '/styles.css?v=20261222batch6');
    ok(String(r.headers.get('cache-control') || '').includes('immutable'),
       'versioned static asset immutable cache header');


    // ---- batch8: recorded-video course sales ----
    r = await req('GET', '/api/course');
    ok(r.status === 200 && r.data.price === 3500 && r.data.active === true &&
       r.data.bkashNumber === '01796114166' && r.data.lessons.length >= 4 &&
       !JSON.stringify(r.data).includes('videoUrl'),
       'public course API: default 3500, bKash number, no lesson video URLs');
    r = await req('GET', '/course');
    const courseHtml = String(r.data);
    ok(r.status === 200 && courseHtml.includes('রেকর্ডেড ভিডিও কোর্স') && courseHtml.includes('৳3500') &&
       courseHtml.includes('"@type":"Course"') && courseHtml.includes('rel="canonical" href="https://uniqueghoor.onrender.com/course"') &&
       courseHtml.includes('id="enrollForm"') && courseHtml.includes('01796114166') && courseHtml.includes('TrxID') &&
       courseHtml.includes('লক করা'), 'course page: SEO/Course schema, price, bKash+TrxID enroll form, locked lessons');
    r = await req('GET', '/sitemap.xml');
    ok(String(r.data).includes('https://uniqueghoor.onrender.com/course'), 'sitemap includes /course');
    r = await req('GET', '/');
    ok(String(r.data).includes('href="/course"'), 'homepage links to /course');
    // admin edits course: locked + free lesson videos
    r = await req('PUT', '/api/admin/course', {
      title: 'কেক বানানোর রেকর্ডেড ভিডিও কোর্স', subtitle: 'ঘরে বসে শিখুন', description: 'ভিডিও কোর্স বিবরণ',
      image: '/seed/course.svg', previewVideoUrl: 'https://www.youtube.com/watch?v=preview1234',
      price: 3500, comparePrice: 5000, active: true, learn: ['স্পঞ্জ', 'ক্রিম'],
      lessons: [
        { id: 'l-free', title: 'পরিচিতি', description: '', videoUrl: 'https://www.youtube.com/watch?v=freevideo123', freePreview: true },
        { id: 'l-locked', title: 'স্পঞ্জ মাস্টারক্লাস', description: '', videoUrl: 'https://www.youtube.com/watch?v=secretvideo1', freePreview: false }
      ] }, cookie);
    ok(r.status === 200 && r.data.course.price === 3500 && r.data.course.lessons.length === 2, 'admin course edit saves');
    r = await req('GET', '/api/course');
    ok(r.data.comparePrice === 5000 && JSON.stringify(r.data).includes('freevideo123') &&
       !JSON.stringify(r.data).includes('secretvideo1'),
       'public API exposes free-preview video only, locked URL hidden');
    r = await req('GET', '/course');
    ok(String(r.data).includes('freevideo123') && !String(r.data).includes('secretvideo1') &&
       String(r.data).includes('Save ৳1500'), 'course page hides locked video, shows offer saving');
    r = await req('PUT', '/api/admin/course', { title: 'x', price: 0, lessons: [] }, cookie);
    ok(r.status === 400, 'invalid course price rejected');
    // enroll -> pending
    r = await req('POST', '/api/course/enroll', { name: 'টেস্ট স্টুডেন্ট', mobile: '01812345678',
      password: 'student-pass-1', bkashFrom: '01812345678', trxId: 'TESTTRX001' });
    ok(r.status === 201 && r.data.status === 'pending' && /approve/.test(r.data.message),
       'enroll creates pending enrollment with approve message');
    const studentCookie = (r.headers.get('set-cookie') || '').split(';')[0];
    ok(studentCookie.startsWith('ug_student='), 'student session cookie set on enroll');
    r = await req('POST', '/api/course/enroll', { name: 'আরেকজন', mobile: '01912345678',
      password: 'student-pass-2', bkashFrom: '01912345678', trxId: 'TESTTRX001' });
    ok(r.status === 400, 'duplicate TrxID rejected');
    r = await req('POST', '/api/course/enroll', { name: 'টেস্ট স্টুডেন্ট', mobile: '01812345678',
      password: 'student-pass-1', bkashFrom: '01812345678', trxId: 'TESTTRX002' });
    ok(r.status === 400, 'same mobile pending re-enroll rejected');
    r = await req('POST', '/api/course/enroll', { name: 'খারাপ', mobile: '12345',
      password: 'student-pass-3', bkashFrom: '01812345678', trxId: 'TESTTRX003' });
    ok(r.status === 400, 'invalid student mobile rejected');
    // pending student: login works, locked lessons hidden
    r = await req('POST', '/api/course/login', { mobile: '01812345678', password: 'wrong-pass' });
    ok(r.status === 401, 'student wrong password fails');
    r = await req('POST', '/api/course/login', { mobile: '01812345678', password: 'student-pass-1' });
    ok(r.status === 200 && r.data.status === 'pending' &&
       !JSON.stringify(r.data).includes('secretvideo1'), 'pending student login, locked lessons hidden');
    const stuCookie2 = (r.headers.get('set-cookie') || '').split(';')[0];
    r = await req('GET', '/course/my', null, stuCookie2);
    ok(r.status === 200 && String(r.data).includes('পেমেন্ট চেক হচ্ছে') &&
       !String(r.data).includes('secretvideo1') && String(r.data).includes('noindex'),
       'pending /course/my shows pending message, no locked video, noindex');
    // admin sees enrollment, approves -> unlocked
    r = await req('GET', '/api/admin/enrollments?q=01812345678', null, cookie);
    ok(r.status === 200 && r.data.length === 1 && r.data[0].trxId === 'TESTTRX001' &&
       r.data[0].amount === 3500 && !('passwordHash' in r.data[0]),
       'admin enrollments list/search, TrxID+amount, no password hash');
    const enrId = r.data[0].id;
    r = await req('GET', '/api/admin/course', null, cookie);
    ok(r.status === 200 && r.data.course.lessons[1].videoUrl.includes('secretvideo1'),
       'admin course view includes lesson video URLs');
    r = await req('PUT', '/api/admin/enrollments/' + enrId, { status: 'approved' }, cookie);
    ok(r.status === 200 && r.data.status === 'approved', 'admin approves enrollment');
    r = await req('GET', '/api/course/me', null, stuCookie2);
    ok(r.status === 200 && r.data.status === 'approved' &&
       JSON.stringify(r.data).includes('secretvideo1'), 'approved student gets locked lesson videos');
    r = await req('GET', '/course/my', null, stuCookie2);
    ok(String(r.data).includes('সব ভিডিও চালু আছে') && String(r.data).includes('secretvideo1'),
       'approved /course/my shows video player lessons');
    // revoke locks again, reject message path
    r = await req('PUT', '/api/admin/enrollments/' + enrId, { status: 'revoked' }, cookie);
    ok(r.status === 200 && r.data.status === 'revoked', 'admin revokes access');
    r = await req('GET', '/api/course/me', null, stuCookie2);
    ok(r.data.status === 'revoked' && !JSON.stringify(r.data).includes('secretvideo1'),
       'revoked student locked out of lesson videos');
    r = await req('GET', '/course/my', null, stuCookie2);
    ok(String(r.data).includes('access এখন বন্ধ'), 'revoked /course/my message');
    await req('PUT', '/api/admin/enrollments/' + enrId, { status: 'rejected' }, cookie);
    r = await req('GET', '/course/my', null, stuCookie2);
    ok(String(r.data).includes('approve হয়নি'), 'rejected /course/my message');
    r = await req('GET', '/course/login');
    ok(r.status === 200 && String(r.data).includes('স্টুডেন্ট login') && String(r.data).includes('noindex'),
       'student login page loads, noindex');
    r = await req('GET', '/api/course/me');
    ok(r.status === 401, 'course/me without login 401');
    r = await req('POST', '/api/chat', { message: 'কেক কোর্স সম্পর্কে জানতে চাই' });
    ok(r.status === 200 && r.data.reply.includes('3500') && r.data.reply.includes('/course'),
       'chat answers course price + /course link');

    // ---- batch9: direct video upload + multiple videos + offline home class ----
    const fakeMp4 = Buffer.alloc(1000, 7);
    fakeMp4.writeUInt32BE(24, 0); fakeMp4.write('ftypisom', 4, 'ascii');
    const uploadVideo = async (filename, buf, ck) => {
      const rr = await fetch(BASE + '/api/admin/course/media?filename=' + encodeURIComponent(filename), {
        method: 'POST', headers: { 'Content-Type': 'video/mp4', ...(ck ? { Cookie: ck } : {}) }, body: buf });
      const tx = await rr.text(); let d; try { d = JSON.parse(tx); } catch { d = tx; }
      return { status: rr.status, data: d, headers: rr.headers };
    };
    r = await uploadVideo('locked-lesson.mp4', fakeMp4, null);
    ok(r.status === 401, 'video upload without admin login rejected');
    r = await uploadVideo('locked-lesson.mp4', fakeMp4, cookie);
    ok(r.status === 201 && r.data.media.id && r.data.media.size === 1000 &&
       r.data.media.contentType === 'video/mp4', 'admin direct-uploads mp4 from computer');
    const lockedMediaId = r.data.media.id;
    r = await uploadVideo('free-lesson.mp4', fakeMp4, cookie);
    const freeMediaId = r.data.media.id;
    ok(r.status === 201 && freeMediaId !== lockedMediaId, 'second direct upload gets its own media id');
    r = await uploadVideo('evil.exe', fakeMp4, cookie);
    ok(r.status === 400, 'non-video extension upload rejected');
    r = await uploadVideo('fake.mp4', Buffer.from('not a video at all........'), cookie);
    ok(r.status === 400, 'renamed non-video file rejected by sniffing');
    const coursePayload9 = {
      title: 'কেক বানানোর কোর্স', subtitle: 'ভিডিও + বাসায় ক্লাস', description: 'কোর্স বিবরণ',
      image: '/seed/course.svg', previewVideoUrl: '', price: 3500, comparePrice: null,
      active: true, recordedEnabled: true, learn: ['স্পঞ্জ'],
      lessons: [
        { id: 'l-free9', title: 'পরিচিতি', description: '', freePreview: true, videos: [
          { title: 'পরিচিতি ভিডিও', kind: 'upload', mediaId: freeMediaId } ] },
        { id: 'l-locked9', title: 'স্পঞ্জ মাস্টারক্লাস', description: '', freePreview: false, videos: [
          { title: 'পার্ট ১ লিংক', kind: 'link', url: 'https://www.youtube.com/watch?v=secretvideo1' },
          { title: 'পার্ট ২ আপলোড', kind: 'upload', mediaId: lockedMediaId },
          { title: 'পার্ট ৩ লিংক', kind: 'link', url: 'https://www.youtube.com/watch?v=secretvideo2' } ] }
      ],
      offline: { enabled: true, day: 'শুক্রবার', time: 'বিকাল ৪টা – ৬টা', duration: '২ ঘণ্টা',
        totalClasses: 4, seatLimit: 1, startDate: '2027-01-01', area: 'সাভার',
        address: 'বাসা ১২, রোড ৫, গোপন ঠিকানা, সাভার', instructions: 'ক্লাসের ১০ মিনিট আগে আসুন',
        price: 4000, description: 'নিজের হাতে বানিয়ে শিখবেন', includeVideos: false }
    };
    r = await req('PUT', '/api/admin/course', coursePayload9, cookie);
    ok(r.status === 200 && r.data.course.lessons[1].videos.length === 3 &&
       r.data.course.lessons[1].videos.map(v => v.title).join('|') === 'পার্ট ১ লিংক|পার্ট ২ আপলোড|পার্ট ৩ লিংক' &&
       r.data.course.offline.enabled === true,
       'multiple videos per lesson saved in order + offline settings saved');
    r = await req('GET', '/api/course');
    ok(r.data.recordedEnabled === true && r.data.offline.enabled === true &&
       r.data.offline.day === 'শুক্রবার' && r.data.offline.seatsLeft === 1 && r.data.offline.price === 4000 &&
       !JSON.stringify(r.data).includes('গোপন ঠিকানা') && !JSON.stringify(r.data).includes('১০ মিনিট আগে') &&
       !JSON.stringify(r.data).includes(lockedMediaId) && JSON.stringify(r.data).includes(freeMediaId) &&
       !JSON.stringify(r.data).includes('secretvideo1'),
       'public API: offline card data + seats, address/instructions/locked media hidden, free media shown');
    r = await req('GET', '/course');
    ok(String(r.data).includes('বাসায় এসে শেখা') && String(r.data).includes('প্রতি শুক্রবার') &&
       String(r.data).includes('আসন বাকি') && String(r.data).includes('name="mode"') &&
       String(r.data).includes('value="offline"') && !String(r.data).includes('গোপন ঠিকানা'),
       'course page: offline card + mode choice, exact address not published');
    // media access control + range
    let mr = await fetch(BASE + '/course/media/' + lockedMediaId);
    ok(mr.status === 403, 'locked uploaded video 403 without login');
    mr = await fetch(BASE + '/course/media/' + freeMediaId);
    ok(mr.status === 200 && (mr.headers.get('content-type') || '').includes('video/mp4') &&
       (await mr.arrayBuffer()).byteLength === 1000, 'free-preview uploaded video plays publicly');
    mr = await fetch(BASE + '/course/media/' + freeMediaId, { headers: { Range: 'bytes=10-19' } });
    ok(mr.status === 206 && mr.headers.get('content-range') === 'bytes 10-19/1000' &&
       (await mr.arrayBuffer()).byteLength === 10, 'media Range request returns 206 slice for seeking');
    mr = await fetch(BASE + '/course/media/' + lockedMediaId, { headers: { Cookie: cookie } });
    ok(mr.status === 200, 'admin can preview locked uploaded video');
    // offline enrollment: seat limit 1
    r = await req('POST', '/api/course/enroll', { name: 'অফলাইন স্টুডেন্ট', mobile: '01712345678',
      password: 'offline-pass-1', bkashFrom: '01712345678', trxId: 'OFFTRX0001', mode: 'offline' });
    ok(r.status === 201 && r.data.amount === 4000 && /ঠিকানা/.test(r.data.message),
       'offline enroll pending at offline price');
    const offCookie = (r.headers.get('set-cookie') || '').split(';')[0];
    r = await req('GET', '/course/my', null, offCookie);
    ok(String(r.data).includes('পেমেন্ট চেক হচ্ছে') && !String(r.data).includes('গোপন ঠিকানা'),
       'pending offline student: waiting message, no home address');
    r = await req('GET', '/api/course/me', null, offCookie);
    ok(r.data.mode === 'offline' && !JSON.stringify(r.data).includes('গোপন ঠিকানা') &&
       !JSON.stringify(r.data).includes(lockedMediaId),
       'pending offline student API hides address + locked media');
    mr = await fetch(BASE + '/course/media/' + lockedMediaId, { headers: { Cookie: offCookie } });
    ok(mr.status === 403, 'pending student cannot fetch locked uploaded video');
    r = await req('POST', '/api/course/enroll', { name: 'দ্বিতীয় জন', mobile: '01612345678',
      password: 'offline-pass-2', bkashFrom: '01612345678', trxId: 'OFFTRX0002', mode: 'offline' });
    ok(r.status === 400 && /আসন ভরে গেছে/.test(r.data.error), 'offline seat limit enforced server-side');
    r = await req('GET', '/api/course');
    ok(r.data.offline.seatsLeft === 0 && r.data.offline.full === true, 'public seats-left reaches 0/full');
    r = await req('GET', '/api/admin/enrollments?mode=offline', null, cookie);
    ok(r.status === 200 && r.data.length === 1 && r.data[0].mode === 'offline' && r.data[0].amount === 4000,
       'admin enrollments filter by offline mode');
    const offEnrId = r.data[0].id;
    r = await req('GET', '/api/admin/enrollments?mode=recorded', null, cookie);
    ok(r.data.every(e => e.mode === 'recorded') && !r.data.some(e => e.id === offEnrId),
       'admin enrollments filter by recorded mode excludes offline');
    r = await req('GET', '/api/admin/course', null, cookie);
    ok(r.data.offlineSeats.taken === 1 && r.data.offlineSeats.limit === 1 && r.data.maxVideoUploadMb === 80,
       'admin course shows offline seat count + 80MB upload limit');
    // approve offline: address appears, videos stay locked (includeVideos off)
    await req('PUT', '/api/admin/enrollments/' + offEnrId, { status: 'approved' }, cookie);
    r = await req('GET', '/course/my', null, offCookie);
    ok(String(r.data).includes('বাসায় ক্লাসের তথ্য') && String(r.data).includes('গোপন ঠিকানা') &&
       String(r.data).includes('শুক্রবার') && String(r.data).includes('১০ মিনিট আগে') &&
       !String(r.data).includes(lockedMediaId),
       'approved offline student sees day/time/address/instructions, no locked videos');
    mr = await fetch(BASE + '/course/media/' + lockedMediaId, { headers: { Cookie: offCookie } });
    ok(mr.status === 403, 'approved offline student without video toggle cannot fetch locked video');
    // toggle: offline students also get recorded videos
    coursePayload9.offline.includeVideos = true;
    await req('PUT', '/api/admin/course', coursePayload9, cookie);
    mr = await fetch(BASE + '/course/media/' + lockedMediaId,
      { headers: { Cookie: offCookie, Range: 'bytes=0-99' } });
    ok(mr.status === 206 && (await mr.arrayBuffer()).byteLength === 100,
       'offline+videos toggle lets approved offline student stream locked video');
    coursePayload9.offline.includeVideos = false;
    await req('PUT', '/api/admin/course', coursePayload9, cookie);
    // recorded student gets uploaded video with range
    r = await req('POST', '/api/course/enroll', { name: 'ভিডিও স্টুডেন্ট', mobile: '01512345678',
      password: 'recorded-pass-1', bkashFrom: '01512345678', trxId: 'RECTRX0001', mode: 'recorded' });
    ok(r.status === 201 && r.data.amount === 3500, 'recorded enroll at recorded price while offline also on');
    const recCookie = (r.headers.get('set-cookie') || '').split(';')[0];
    r = await req('GET', '/api/admin/enrollments?q=01512345678', null, cookie);
    await req('PUT', '/api/admin/enrollments/' + r.data[0].id, { status: 'approved' }, cookie);
    mr = await fetch(BASE + '/course/media/' + lockedMediaId,
      { headers: { Cookie: recCookie, Range: 'bytes=900-' } });
    ok(mr.status === 206 && mr.headers.get('content-range') === 'bytes 900-999/1000',
       'approved recorded student streams locked uploaded video with Range');
    r = await req('GET', '/course/my', null, recCookie);
    ok(String(r.data).includes('/course/media/' + lockedMediaId) && String(r.data).includes('পার্ট ২ আপলোড'),
       'approved recorded /course/my lists uploaded video in player list');
    // removing the uploaded video from the lesson deletes the stored file on save
    coursePayload9.lessons[1].videos = coursePayload9.lessons[1].videos.filter(v => v.kind !== 'upload');
    r = await req('PUT', '/api/admin/course', coursePayload9, cookie);
    ok(r.status === 200 && r.data.course.lessons[1].videos.length === 2, 'video removed from lesson');
    mr = await fetch(BASE + '/course/media/' + lockedMediaId, { headers: { Cookie: cookie } });
    ok(mr.status === 404, 'removed uploaded video file deleted from storage');
    // explicit media delete endpoint
    r = await uploadVideo('orphan.mp4', fakeMp4, cookie);
    const orphanId = r.data.media.id;
    r = await req('DELETE', '/api/admin/course/media/' + orphanId, null, cookie);
    ok(r.status === 200, 'admin deletes uploaded media explicitly');
    mr = await fetch(BASE + '/course/media/' + orphanId, { headers: { Cookie: cookie } });
    ok(mr.status === 404, 'explicitly deleted media is gone');
    // mode toggles: offline only, then recorded only
    coursePayload9.recordedEnabled = false;
    r = await req('PUT', '/api/admin/course', coursePayload9, cookie);
    ok(r.status === 200 && r.data.course.recordedEnabled === false, 'recorded mode can be switched off');
    r = await req('POST', '/api/course/enroll', { name: 'দেরি জন', mobile: '01412345678',
      password: 'recorded-pass-2', bkashFrom: '01412345678', trxId: 'RECTRX0002', mode: 'recorded' });
    ok(r.status === 400, 'recorded enroll rejected while recorded mode off');
    r = await req('GET', '/course');
    ok(String(r.data).includes('type="hidden" name="mode" value="offline"'),
       'only-offline course form shows no mode choice, defaults offline');
    coursePayload9.recordedEnabled = true;
    coursePayload9.offline.enabled = false;
    await req('PUT', '/api/admin/course', coursePayload9, cookie);
    r = await req('POST', '/api/course/enroll', { name: 'দেরি জন', mobile: '01412345678',
      password: 'offline-pass-3', bkashFrom: '01412345678', trxId: 'OFFTRX0003', mode: 'offline' });
    ok(r.status === 400, 'offline enroll rejected while offline mode off');
    r = await req('GET', '/api/course');
    ok(r.data.offline.enabled === false && !JSON.stringify(r.data).includes('গোপন ঠিকানা'),
       'offline off: public API hides offline details/address');
    // enabling offline without day/time/seats/address is rejected with guidance
    coursePayload9.offline = { enabled: true, day: '', time: '', seatLimit: 0, address: '', price: 4000 };
    r = await req('PUT', '/api/admin/course', coursePayload9, cookie);
    ok(r.status === 400 && /দিন/.test(r.data.error), 'offline enable without schedule/seats/address rejected');
    // restore a clean recorded-only course for later tests
    coursePayload9.offline.enabled = false;
    await req('PUT', '/api/admin/course', coursePayload9, cookie);

    // ---- batch2: related products + chat ----
    r = await req('GET', '/api/related?ids=chocolate-cake');
    ok(r.status === 200 && Array.isArray(r.data) && r.data.length > 0 &&
       !r.data.some(p => p.id === 'chocolate-cake') && r.data.every(p => p.sizes.some(s => s.price > 0)),
       'related excludes in-cart, priced only');
    r = await req('POST', '/api/chat', { message: 'রেড ভেলভেট কেকের দাম কত?' });
    ok(r.status === 200 && /টাকা/.test(r.data.reply) && r.data.productId === 'red-velvet-cake', 'chat answers product price from real data');
    r = await req('POST', '/api/chat', { message: 'ডেলিভারি চার্জ কত?' });
    ok(r.status === 200 && r.data.reply.includes('60'), 'chat answers delivery charge from settings');
    r = await req('POST', '/api/chat', { message: 'অর্ডার করবো কিভাবে?' });
    ok(r.status === 200 && /WhatsApp|অর্ডার/.test(r.data.reply), 'chat answers order how-to');
    r = await req('POST', '/api/chat', { message: 'আজ আবহাওয়া কেমন?' });
    ok(r.status === 200 && String(r.data.whatsapp).includes('wa.me/8801313849857'), 'chat fallback escalates to WhatsApp');

    // ---- batch2: customiser settings save + validation ----
    r = await req('PUT', '/api/admin/settings', { englishFont: 'Plus Jakarta Sans', baseFontSize: 18,
      orderBtnText: 'এখনই অর্ডার', checkoutColor: '#c2540a', logoUrl: '/logo.png',
      facebookUrl: 'https://www.facebook.com/p/Unique-Ghoor-61597128201892/',
      chatEnabled: true, chatName: 'Ghoor সহকারী', chatGreeting: 'স্বাগতম!',
      chatQuickAnswers: [{ q: 'খোলা কখন', a: 'সকাল ৯টা থেকে রাত ৯টা' }] }, cookie);
    ok(r.status === 200 && r.data.englishFont === 'Plus Jakarta Sans' && r.data.baseFontSize === 18 &&
       r.data.orderBtnText === 'এখনই অর্ডার' && r.data.chatQuickAnswers.length === 1,
       'customiser settings (font/size/labels/chat) saved');
    r = await req('GET', '/api/settings');
    ok(r.data.chatName === 'Ghoor সহকারী' && r.data.facebookUrl.includes('facebook.com') &&
       !('adminPasswordChangedAt' in r.data), 'public settings reflect customiser, no auth fields');
    r = await req('POST', '/api/chat', { message: 'দোকান খোলা কখন?' });
    ok(r.status === 200 && r.data.reply.includes('সকাল ৯টা'), 'chat uses owner quick answer');
    r = await req('PUT', '/api/admin/settings', { englishFont: 'Comic Sans' }, cookie);
    ok(r.status === 400, 'invalid english font rejected');
    r = await req('PUT', '/api/admin/settings', { facebookUrl: 'javascript:alert(1)' }, cookie);
    ok(r.status === 400, 'non-https social link rejected');
    r = await req('PUT', '/api/admin/settings', { checkoutColor: 'red' }, cookie);
    ok(r.status === 400, 'invalid checkout colour rejected');
    await req('PUT', '/api/admin/settings', { chatEnabled: false }, cookie);
    r = await req('POST', '/api/chat', { message: 'দাম কত?' });
    ok(r.status === 404, 'chat disabled returns 404');
    await req('PUT', '/api/admin/settings', { chatEnabled: true, englishFont: 'Inter', baseFontSize: 17,
      orderBtnText: 'অর্ডার করুন', checkoutColor: '', chatQuickAnswers: [] }, cookie);

    // ---- batch2: multiple admin users ----
    r = await req('PUT', '/api/admin/settings', { adminEmail: 'owner@uniqueghoor.test' }, cookie);
    ok(r.status === 200, 'owner email saved');
    r = await req('POST', '/api/admin/users', { name: 'রফিক', email: 'rafiq@example.com', password: 'rafiq-pass-1' }, cookie);
    ok(r.status === 201 && r.data.email === 'rafiq@example.com' && r.data.passwordMasked === '••••••••' &&
       !JSON.stringify(r.data).includes('rafiq-pass-1') && !('passwordHash' in r.data),
       'owner adds admin user, password masked/never returned');
    const userId = r.data.id;
    r = await req('POST', '/api/admin/users', { name: 'Dup', email: 'rafiq@example.com', password: 'whatever-123' }, cookie);
    ok(r.status === 400, 'duplicate admin email rejected');
    r = await req('POST', '/api/admin/users', { name: 'Bad', email: 'not-an-email', password: 'whatever-123' }, cookie);
    ok(r.status === 400, 'invalid admin email rejected');
    r = await req('POST', '/api/admin/users', { name: 'Short', email: 'short@example.com', password: '123' }, cookie);
    ok(r.status === 400, 'short admin password rejected');
    r = await req('GET', '/api/admin/account', null, cookie);
    ok(r.status === 200 && r.data.role === 'owner' && r.data.users.length === 1 &&
       r.data.passwordMasked === '••••••••' && !JSON.stringify(r.data).includes('rafiq-pass-1'),
       'account shows masked passwords + user list to owner');
    r = await req('POST', '/api/admin/login', { email: 'rafiq@example.com', password: 'rafiq-pass-1' });
    ok(r.status === 200 && r.data.role === 'admin', 'admin user logs in with email+password');
    const userCookie = (r.headers.get('set-cookie') || '').split(';')[0];
    r = await req('GET', '/api/admin/me', null, userCookie);
    ok(r.data.admin === true && r.data.role === 'admin' && r.data.email === 'rafiq@example.com',
       'session identifies admin user');
    r = await req('GET', '/api/admin/products', null, userCookie);
    ok(r.status === 200, 'admin user can manage products');
    r = await req('POST', '/api/admin/users', { name: 'X', email: 'x@example.com', password: 'whatever-123' }, userCookie);
    ok(r.status === 403, 'non-owner cannot add admin users');
    r = await req('PUT', '/api/admin/settings', { fbPixelId: '999999999' }, userCookie);
    ok(r.status === 403, 'non-owner cannot change tracking secrets');
    r = await req('POST', '/api/admin/password', { currentPassword: 'rafiq-pass-1', newPassword: 'hacked-123' }, userCookie);
    ok(r.status === 403, 'non-owner cannot change owner password');
    r = await req('GET', '/api/admin/account', null, userCookie);
    ok(r.status === 200 && r.data.users.length === 0, 'non-owner does not see user list');
    r = await req('POST', '/api/admin/login', { email: 'rafiq@example.com', password: 'wrong-pass' });
    ok(r.status === 401, 'admin user wrong password refused');
    // reset password kills old session + old password
    r = await req('POST', '/api/admin/users/' + userId + '/reset-password', { password: 'rafiq-pass-2' }, cookie);
    ok(r.status === 200 && !JSON.stringify(r.data).includes('rafiq-pass-2'), 'owner resets admin password');
    r = await req('GET', '/api/admin/me', null, userCookie);
    ok(r.data.admin === false, 'reset kills existing admin session');
    r = await req('POST', '/api/admin/login', { email: 'rafiq@example.com', password: 'rafiq-pass-1' });
    ok(r.status === 401, 'old admin password no longer works');
    r = await req('POST', '/api/admin/login', { email: 'rafiq@example.com', password: 'rafiq-pass-2' });
    ok(r.status === 200, 'new admin password works');
    const userCookie2 = (r.headers.get('set-cookie') || '').split(';')[0];
    // deactivate
    r = await req('PUT', '/api/admin/users/' + userId, { active: false }, cookie);
    ok(r.status === 200 && r.data.active === false, 'owner deactivates admin user');
    r = await req('GET', '/api/admin/me', null, userCookie2);
    ok(r.data.admin === false, 'deactivate kills admin session');
    r = await req('POST', '/api/admin/login', { email: 'rafiq@example.com', password: 'rafiq-pass-2' });
    ok(r.status === 401, 'inactive admin cannot login');
    // owner email+password login still works, then delete user
    r = await req('POST', '/api/admin/login', { email: 'owner@uniqueghoor.test', password: 'test-admin-pass' });
    ok(r.status === 200 && r.data.role === 'owner', 'owner email+password login works');
    r = await req('DELETE', '/api/admin/users/' + userId, null, cookie);
    ok(r.status === 200, 'owner deletes admin user');
    r = await req('GET', '/api/admin/users', null, cookie);
    ok(r.status === 200 && r.data.length === 0, 'user list empty after delete');

    // password change: DB hash overrides env
    r = await req('POST', '/api/admin/password', { currentPassword: 'wrong', newPassword: 'newpass123' }, cookie);
    ok(r.status === 401, 'password change rejects wrong current');
    r = await req('POST', '/api/admin/password', { currentPassword: 'test-admin-pass', newPassword: 'newpass123' }, cookie);
    ok(r.status === 200, 'password changed to DB hash');
    const newCookie = (r.headers.get('set-cookie') || '').split(';')[0];
    r = await req('POST', '/api/admin/login', { password: 'test-admin-pass' });
    ok(r.status === 401, 'old env password no longer works after DB password set');
    r = await req('POST', '/api/admin/login', { password: 'newpass123' });
    ok(r.status === 200, 'new DB password logs in');
    cookie = newCookie || cookie;

    // ---- batch10: admin order review/detail ----
    await req('PUT', '/api/admin/settings', { shopOpen: true, deliveryCharge: 80, freeDeliveryMin: 0 }, cookie);
    const mkOrder = async (items) => (await req('POST', '/api/orders', {
      name: 'রিভিউ কাস্টমার', mobile: '01911112222', address: 'সাভার বাজার', area: 'সাভার',
      deliveryDate: tomorrow, timeSlot: 'সকাল 9টা – দুপুর 12টা', items })).data;
    const ordA = await mkOrder([{ productId: 'vanilla-cake', sizeLabel: '১ পাউন্ড', qty: 1 }]);
    const ordB = await mkOrder([{ productId: 'chocolate-cake', sizeLabel: 'হাফ পাউন্ড', qty: 1 }]);
    const ordC = await mkOrder([{ productId: 'cake-slice', sizeLabel: '১ পিস', qty: 1 }]);
    ok(ordA.id && ordB.id && ordC.id, 'batch10 seed orders placed');
    for (const st of ['confirmed', 'making', 'delivered'])
      await req('PUT', '/api/admin/orders/' + ordB.id, { status: st }, cookie);
    await req('PUT', '/api/admin/orders/' + ordC.id, { status: 'cancelled' }, cookie);
    r = await req('GET', '/api/admin/orders/' + ordA.id);
    ok(r.status === 401, 'order detail blocked for non-admin');
    r = await req('GET', '/api/admin/orders/' + ordA.id, null, cookie);
    ok(r.status === 200 && r.data.order.source === 'Website' && !!r.data.order.items[0].thumb,
       'order detail with source + item thumb');
    ok(r.data.history.total === 2 && r.data.history.delivered === 1 && r.data.history.cancelled === 1 &&
       r.data.history.risk === true && r.data.history.orders.length === 2,
       'previous history counts by phone + risk flag');
    r = await req('PUT', '/api/admin/orders/' + ordA.id + '/items',
      { items: [{ productId: 'vanilla-cake', sizeLabel: '১ পাউন্ড', qty: 2, price: 1 },
                { productId: 'chocolate-cake', sizeLabel: 'হাফ পাউন্ড', qty: 1, price: 1 }],
        deliveryCharge: 50 });
    ok(r.status === 401, 'order item edit blocked for non-admin');
    r = await req('PUT', '/api/admin/orders/' + ordA.id + '/items',
      { items: [{ productId: 'chocolate-cake', sizeLabel: '১ পাউন্ড', qty: 2, price: 1 },
                { productId: 'chocolate-cake', sizeLabel: 'হাফ পাউন্ড', qty: 1, price: 1 }],
        deliveryCharge: 50 }, cookie);
    ok(r.status === 200 && r.data.order.subtotal === 1000 && r.data.order.total === 1050 &&
       r.data.order.items.length === 2 && !!r.data.order.updatedBy,
       'edit qty + add product recomputes server-side (client price ignored)');
    r = await req('PUT', '/api/admin/orders/' + ordA.id + '/items',
      { items: [{ productId: 'chocolate-cake', sizeLabel: 'হাফ পাউন্ড', qty: 2 }], deliveryCharge: 50 }, cookie);
    ok(r.status === 200 && r.data.order.items.length === 1 && r.data.order.total === 450,
       'remove item recomputes total');
    r = await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'hold' }, cookie);
    ok(r.status === 200 && r.data.status === 'hold', 'hold for review status');
    r = await req('GET', '/api/admin/orders?status=hold', null, cookie);
    ok(r.status === 200 && r.data.some(o => o.id === ordA.id), 'hold filter in orders list');
    r = await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'delivered' }, cookie);
    ok(r.status === 400, 'invalid transition hold->delivered blocked');
    r = await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'confirmed' }, cookie);
    ok(r.status === 200 && r.data.status === 'confirmed', 'hold -> confirm');
    r = await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'new' }, cookie);
    ok(r.status === 400, 'invalid transition confirmed->new blocked');
    await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'making' }, cookie);
    r = await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'delivered' }, cookie);
    ok(r.status === 200 && r.data.status === 'delivered', 'making -> complete/delivered');
    r = await req('PUT', '/api/admin/orders/' + ordA.id, { status: 'cancelled' }, cookie);
    ok(r.status === 400, 'delivered is terminal');
    r = await req('PUT', '/api/admin/orders/' + ordA.id + '/items',
      { items: [{ productId: 'vanilla-cake', sizeLabel: '১ পাউন্ড', qty: 1 }] }, cookie);
    ok(r.status === 400, 'delivered order items cannot be edited');
    const ordD = await mkOrder([{ productId: 'vanilla-cake', sizeLabel: 'হাফ পাউন্ড', qty: 1 }]);
    r = await req('PUT', '/api/admin/orders/' + ordD.id, { status: 'cancelled' }, cookie);
    ok(r.status === 200 && r.data.status === 'cancelled', 'reject order');
    r = await req('PUT', '/api/admin/orders/' + ordD.id, { status: 'confirmed' }, cookie);
    ok(r.status === 400, 'cancelled is terminal');
    const adminJs10 = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.js'), 'utf8');
    ok(adminJs10.includes('Review order #') && adminJs10.includes('Previous order history') &&
       adminJs10.includes('Hold for review') && adminJs10.includes('Continue to confirm'),
       'admin review modal UI present');

    // WhatsApp migration: old stored number updates once, call/bKash untouched, later edits kept
    {
      const migFile = path.join(tmp, 'mig.json');
      fs.writeFileSync(migFile, JSON.stringify({ products: [], orders: [], categories: [],
        settings: { phone: '01796114166', whatsapp: '01796114166', bkashNumber: '01796114166' } }));
      const boot = async () => {
        const s2 = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'),
          env: { ...env, PORT: '34568', DATA_FILE: migFile }, stdio: 'ignore' });
        let data = null;
        for (let i = 0; i < 50; i++) {
          try { const rr = await fetch('http://127.0.0.1:34568/api/settings'); if (rr.ok) { data = await rr.json(); break; } } catch {}
          await new Promise(r2 => setTimeout(r2, 200));
        }
        s2.kill(); await new Promise(r2 => setTimeout(r2, 300));
        return data;
      };
      let d = await boot();
      ok(d && d.whatsapp === '01313849857' && d.phone === '01796114166' && d.bkashNumber === '01796114166',
         'whatsapp migration: old stored number -> 01313849857, call/bKash unchanged');
      const saved = JSON.parse(fs.readFileSync(migFile, 'utf8'));
      saved.settings.whatsapp = '01999999999';
      fs.writeFileSync(migFile, JSON.stringify(saved));
      d = await boot();
      ok(d && d.whatsapp === '01999999999', 'whatsapp migration runs once, later owner edit kept');
    }
  } catch (e) {
    failed++; console.log('FAIL exception', e);
    console.log(bootLog);
  } finally {
    srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();

// ---- unit: CAPI payload + mocked fetch (no real Meta call) ----
(async () => {
  const srv = require('../server.js');
  const order = { id: 'UG-TEST1', name: 'Test Buyer', mobile: '01812345678', total: 880,
    items: [{ productId: 'chocolate-cake', qty: 1, price: 800 }] };
  const payload = srv.buildCapiPayload(order,
    { metaTestEventCode: 'TEST123' }, { socket: { remoteAddress: '1.2.3.4' }, headers: { 'user-agent': 'test' } });
  const ev = payload.data[0];
  const crypto = require('crypto');
  const expectPhone = crypto.createHash('sha256').update('8801812345678').digest('hex');
  console.log((ev.event_name === 'Purchase' && ev.event_id === 'UG-TEST1' &&
    ev.custom_data.currency === 'BDT' && ev.custom_data.value === 880 &&
    ev.user_data.ph[0] === expectPhone && payload.test_event_code === 'TEST123')
    ? 'PASS CAPI payload shape + hashed phone + test code' : 'FAIL CAPI payload');
  srv._state().settings.fbPixelId = '123456789012345';
  srv._state().settings.metaCapiToken = 'tok';
  let calledUrl = '', calledBody = '';
  const out = await srv.sendCapiPurchase(order, { socket: {}, headers: {} }, async (url, opts) => {
    calledUrl = url; calledBody = opts.body; return { status: 200 };
  });
  console.log((out.status === 200 && calledUrl.includes('/123456789012345/events') &&
    JSON.parse(calledBody).data[0].event_id === 'UG-TEST1')
    ? 'PASS CAPI send uses mocked fetch with dedup event_id' : 'FAIL CAPI send');
})();
