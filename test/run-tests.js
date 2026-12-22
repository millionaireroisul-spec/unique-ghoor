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
    ok(String(r.data).includes('facebook.com/p/Unique-Ghoor') && String(r.data).includes('tiktok.com/@unique.ghoor') && String(r.data).includes('instagram.com/uniqueghoor'), 'link-tree social buttons present');
    r = await req('GET', '/admin');
    ok(r.status === 200 && String(r.data).includes('Admin Panel'), 'admin page loads');

    // products
    r = await req('GET', '/api/products');
    ok(r.status === 200 && Array.isArray(r.data) && r.data.length >= 5, 'products API returns seeds');
    const vanilla = r.data.find(p => p.id === 'vanilla-cake');
    ok(!!vanilla && vanilla.thumb && !vanilla.media, 'list returns thumbnail only');
    ok(vanilla.sizes.some(s => s.label === '১ পাউন্ড' && s.price === 500), 'vanilla 1 pound seed price 500');
    r = await req('GET', '/api/products/chocolate-cake');
    ok(r.status === 200 && Array.isArray(r.data.media) && r.data.sizes[1].price === 800, 'product detail full media + chocolate 800');

    // settings public
    r = await req('GET', '/api/settings');
    ok(r.status === 200 && r.data.phone === '01796114166' && r.data.shopOpen === true, 'public settings');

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
    ok(r.data.subtotal === 1600 && r.data.deliveryCharge === 80 && r.data.total === 1680, 'server-side total recomputed (1600+80)');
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
    ok(r.status === 200 && r.data.totalSales >= 1680 && r.data.productCount >= 6, 'dashboard totals');

    // settings change reflected + free delivery threshold
    r = await req('PUT', '/api/admin/settings', { deliveryCharge: 60, freeDeliveryMin: 1000 }, cookie);
    ok(r.status === 200 && r.data.deliveryCharge === 60, 'settings saved');
    r = await req('GET', '/api/settings');
    ok(r.data.deliveryCharge === 60 && r.data.freeDeliveryMin === 1000, 'settings reflected publicly');
    r = await req('POST', '/api/orders', { name: 'x', mobile: '01812345678', address: 'সাভার', deliveryDate: tomorrow,
      items: [{ productId: 'chocolate-cake', sizeLabel: '২ পাউন্ড', qty: 1 }] });
    ok(r.status === 201 && r.data.deliveryCharge === 0 && r.data.total === 1500, 'free delivery above threshold');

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
    ok(r.status === 200 && r.data.sizes[1].price === 900, 'red velvet seed 1 pound 900');
    r = await req('GET', '/api/products/rosmalai-cake');
    ok(r.status === 200 && r.data.sizes[1].price === 1000, 'rosmalai seed 1 pound 1000');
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
      items: [{ productId: 'chocolate-cake', sizeLabel: '১ পাউন্ড', qty: 1 }] });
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
    ok(r.status === 200 && vanAfter.sizes[0].price === 270 && vanAfter.sizes[0].regularPrice === 300,
       'offer manager applies 10% (300 -> 270)');
    r = await req('POST', '/api/admin/offers', { items: [{ productId: 'vanilla-cake', sizeLabel: 'হাফ পাউন্ড', mode: 'remove' }] }, cookie);
    const vanRestored = r.data.products.find(p => p.id === 'vanilla-cake');
    ok(vanRestored.sizes[0].price === 300 && vanRestored.sizes[0].regularPrice === null,
       'offer manager remove restores price');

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
