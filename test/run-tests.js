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
  const srv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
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
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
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
