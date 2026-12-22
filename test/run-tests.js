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
       home5.includes('skeleton-card') && home5.includes('batch7'),
       'home order banner -> featured categories -> top selling -> shop, skeleton, cache batch7');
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
