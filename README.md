# Unique Ghoor — কেকের ওয়েবসাইট

Unique Ghoor-এর proper cake ecommerce website: আলাদা **Link Tree পেজ** (`/link-tree`, logo সহ Website/Facebook/TikTok/Instagram/WhatsApp/Call বাটন) আর একই ওয়েবসাইটে কেকের দোকান। হোমপেজে বড় link-tree ব্লক নেই — মেনু/ফুটার থেকে Link Tree পেজে যাওয়া যায়। কাস্টমার কেক দেখে সাইজ/ফ্লেভার বেছে অর্ডার করতে পারে (ক্যাশ অন ডেলিভারি), আর মালিক Admin Panel থেকে প্রোডাক্ট, ছবি/ভিডিও, দাম, অর্ডার, সেটিংস সব চালাতে পারে। কোনো Muse watermark নেই।

## লোকালে চালানো

```bash
npm install
ADMIN_PASSWORD=আপনার-password npm start
# ওয়েবসাইট: http://localhost:3000
# Admin:    http://localhost:3000/admin
npm test
```

`DATABASE_URL` না থাকলে ডেটা `data.local.json` ফাইলে থাকে (dev/test-এর জন্য)।

## Deploy (Render + Supabase)

- GitHub repo: `millionaireroisul-spec/unique-ghoor`
- Render-এ **Web Service** (static site নয়), free plan, build `npm install`, start `node server.js` — `render.yaml` দেওয়া আছে।
- Env vars (Render dashboard-এ নিজে সেট করুন, কোডে কখনো নয়):
  - `DATABASE_URL` — আপনার Supabase Postgres connection string। টেবিল (`unique_ghoor_products`, `unique_ghoor_orders`, `unique_ghoor_settings`) প্রথম চালুতে নিজে তৈরি হয়ে যাবে, starter প্রোডাক্টও নিজে বসবে।
  - `ADMIN_PASSWORD` — Admin Panel-এর password, নিজে ঠিক করে সেট করুন। সেট না করলে Admin login বন্ধ থাকবে।
- আগের static site-এর বদলে Web Service একই নামে (`uniqueghoor`) করলে ঠিকানা একই থাকবে: https://uniqueghoor.onrender.com — QR code বদলাতে হবে না।
- Free plan ঘুমিয়ে থাকে: অনেকক্ষণ কেউ না এলে প্রথমবার খুলতে ~৫০ সেকেন্ড লাগতে পারে।

## Admin Panel ব্যবহার (সহজ ধাপ)

1. ওয়েবসাইটের ঠিকানার শেষে `/admin` লিখে যান (যেমন `uniqueghoor.onrender.com/admin`), password দিয়ে login করুন।
2. **নতুন কেক যোগ:** প্রোডাক্ট → "+ নতুন প্রোডাক্ট যোগ করুন" → নাম, ক্যাটাগরি, বিবরণ, ফ্লেভার লিখুন।
3. **দাম বসানো:** "সাইজ ও দাম" ঘরে সাইজ (হাফ পাউন্ড/১ পাউন্ড/২ পাউন্ড) আর দাম লিখুন। "+ আরেকটা সাইজ" দিয়ে আরও সাইজ যোগ করুন। অফার থাকলে "আগের দাম" ঘরে পুরনো দাম দিন। দাম 0 দিলে "দাম জানতে কল করুন" দেখাবে।
4. **ছবি যোগ:** "ছবি আপলোড" দিয়ে ফোন থেকে একাধিক ছবি একসাথে দিন — প্রথম ছবিটাই কভার। যেকোনো ছবিকে "কভার করুন" দিয়ে কভার বানানো যায়।
5. **ভিডিও যোগ:** ছোট ভিডিও (৬MB-এর নিচে) সরাসরি আপলোড, বড় ভিডিও YouTube/Facebook/TikTok-এ আপলোড করে লিংকটা পেস্ট করে "লিংক যোগ করুন"।
6. **সেভ করুন** চাপলেই ওয়েবসাইটে দেখাবে। দাম বদলাতে প্রোডাক্টে "এডিট" করে দাম বদলে সেভ করুন।
7. **অর্ডার Review:** Orders ট্যাবে যেকোনো অর্ডারে ক্লিক করলেই "Review order" পেজ খুলবে — Customer details (মোবাইল/ঠিকানা copy, Call, WhatsApp), Order items (ছবি, সাইজ, কেকে লেখা, qty বাড়ানো-কমানো, কেক বাদ, "+ Add product" দিয়ে কেক যোগ, ডেলিভারি চার্জ বদল — তারপর **Save changes**, মোট টাকা নিজে হিসাব হবে), Previous order history (একই মোবাইলের আগের অর্ডার: মোট/ডেলিভারি/বাতিল), আর Order summary। নিচে **Reject order / Hold for review / Continue to confirm** — কাস্টমারকে কল করে নিশ্চিত হয়ে Confirm করুন, তারপর Making → Complete (Delivered)।
8. **সেটিংস:** ডেলিভারি চার্জ, কত টাকায় ফ্রি ডেলিভারি, ফোন নম্বর (01796114166) ও WhatsApp নম্বর (01313849857) — আলাদা আলাদা বদলানো যায়, উপরের ঘোষণা, দোকান খোলা/বন্ধ — সব এখান থেকে।

## Starter প্রোডাক্ট (দাম Admin থেকে বদলানো যাবে)

সব পাউন্ড কেক — ভ্যানিলা, চকলেট, জন্মদিনের কাস্টম, রেড ভেলভেট, রসমালাই (হাফ পাউন্ড ৳200 / ১ পাউন্ড ৳400 / ২ পাউন্ড ৳800), কেক স্লাইস (৳80)। কেক বানানোর কোর্স product হিসেবে shop-এ দেখানো হয় না (inactive seed; Admin থেকে চালু করা যায়)। Starter ছবিগুলো আঁকা ছবি — Admin থেকে আসল কেকের ছবি বসিয়ে নিন।

## ফাইল

- `server.js` — সার্ভার + API + ডেটাবেস (Postgres বা local JSON)
- `public/index.html`, `public/app.js`, `public/styles.css` — কাস্টমার ওয়েবসাইট
- `public/admin.html`, `public/admin.js`, `public/admin.css` — Admin Panel
- `public/logo.png`, `public/seed/` — logo ও starter ছবি
- `test/run-tests.js` — `npm test`

## Google SEO / Indexing

- Unique Ghoor হলো **Roisul Group Of Industry-এর একটি প্রতিষ্ঠান** — footer, Link Tree, meta description আর JSON-LD `parentOrganization`-এ (founder: Roisul Islam) দেওয়া আছে; Admin → Store, Payment, SEO & Tracking থেকে লাইনটা বদলানো যায়।
- Homepage title/meta description (দামসহ), keywords, canonical, Open Graph/Twitter, theme-color, geo (Savar) — Admin-এর SEO ঘর খালি রাখলে default গুলোই যাবে।
- প্রতিটা কেকের আলাদা Google page: `/product/<id>` (যেমন `/product/chocolate-cake`) — unique title/meta, Product + AggregateOffer schema (৳200–৳800), breadcrumb, অর্ডার/WhatsApp/কল বাটন। ব্লগ পোস্টের page: `/blog/<id>`।
- `/sitemap.xml`-এ home, `/link-tree`, সব available কেকের product page আর published ব্লগ থাকে (লুকানো কোর্স থাকে না)। `/robots.txt`-এ sitemap লিংক দেওয়া।
- Schema: Bakery (parentOrganization সহ), WebSite + SearchAction (`/?q=`), FAQPage (পেজে দেখানো প্রশ্নই), BreadcrumbList। ভুয়া review/rating/ঠিকানা নেই।
- Deploy-এর পর Search Console-এ sitemap আবার submit করে homepage + product page গুলোর indexing request দিতে হবে (দৈনিক quota থাকে)।

## Google verification — মুছবেন না

Google Search Console-এর মালিকানা যাচাইয়ের জন্য হোমপেজের `<head>`-এ
`google-site-verification` meta tag আর `/google07bd7745365af63b.html` রুট
(`server.js`-এ) বসানো আছে। **দুটোই স্থায়ীভাবে রাখতে হবে** — মুছলে Search
Console-এ verification বাতিল হয়ে যাবে।

## রেকর্ডেড ভিডিও কেক কোর্স (Course বিক্রি)

- কোর্সের আলাদা পেজ: **`/course`** — কোর্সের নাম, ছবি, বিবরণ, দাম, প্রিভিউ ভিডিও, যা শিখবে আর লেসনের তালিকা (ভিডিও লক করা) দেখায়। হোমপেজের কোর্স অংশ, মেনু, ফুটার আর Link Tree থেকে এখানে আসা যায়। কোর্স shop-এর প্রোডাক্ট তালিকায় নেই।
- **Admin → Course** থেকে সব বদলানো যায়: title, subtitle, description, ছবি (আপলোড/লিংক), preview ভিডিও লিংক, দাম (default ৳3,500), আগের দাম (অফার দেখাতে), ভর্তি চালু/বন্ধ, "যা শিখবে" লাইন, আর লেসন যোগ/বাদ/উপরে-নিচে — প্রতিটা লেসনে নাম, বিবরণ আর **ফ্রি প্রিভিউ** অপশন। ফ্রি প্রিভিউ ছাড়া কোনো লেসনের ভিডিও বাইরের কেউ দেখতে পায় না।
- **এক লেসনে একাধিক ভিডিও:** প্রতিটা লেসনে "+ এই লেসনে আরেকটা ভিডিও" দিয়ে যত খুশি ভিডিও যোগ করা যায়; প্রতিটা ভিডিওর নাম দেওয়া, উপরে/নিচে সরানো, বাদ দেওয়া আর edit করা যায়। প্রতিটা ভিডিও দুইভাবে দেওয়া যায় — **ভিডিও লিংক** (YouTube unlisted / TikTok / Facebook / mp4) অথবা **computer থেকে সরাসরি upload** (MP4/WebM/MOV, সর্বোচ্চ **80MB**, upload-এর সময় progress দেখাবে; upload শেষে অবশ্যই "কোর্স সেভ করুন" চাপতে হবে)। বড়/লম্বা ভিডিওর জন্য YouTube Unlisted লিংক দ্রুত ও ভালো, ছোট ভিডিও সরাসরি upload করুন। Upload করা ভিডিও server-এর database-এ থাকে (`unique_ghoor_course_media`); লেসন থেকে ভিডিও বাদ দিয়ে সেভ করলে ফাইলটাও মুছে যায়। লক করা upload ভিডিও শুধু approve করা স্টুডেন্ট (আর admin) দেখতে পারে — link জানলেও বাইরের কেউ খুলতে পারবে না।
- **বাসায় এসে শেখা (Offline ক্লাস):** Admin → Course-এর "বাসায় এসে শেখা" অংশে ক্লাসের দিন (সপ্তাহে একদিন), সময়, কতক্ষণ, মোট ক্লাস, **আসন সংখ্যা**, শুরুর তারিখ, এলাকা, বাসার সঠিক ঠিকানা, স্টুডেন্টদের নির্দেশনা আর আলাদা দাম বসিয়ে "বাসায় ক্লাসে ভর্তি চালু" টিক দিন। Default বন্ধ থাকে — দিন/সময়/আসন/ঠিকানা না বসালে চালু হবে না। ওয়েবসাইটে সবাই শুধু দিন, সময়, এলাকা (যেমন সাভার), দাম আর আসন বাকি কত দেখবে; **বাসার সঠিক ঠিকানা শুধু approve করা offline স্টুডেন্টরা login করে দেখবে**। আসন ভরে গেলে ভর্তি নিজে থেকে বন্ধ হয়ে যাবে। রেকর্ডেড ভিডিও আর বাসায় ক্লাস আলাদা আলাদা চালু/বন্ধ করা যায়; দুটোই চালু থাকলে স্টুডেন্ট ভর্তির সময় বেছে নেবে। "বাসায় ক্লাসের স্টুডেন্টরাও রেকর্ডেড ভিডিও দেখতে পারবে" টিক দিলে offline স্টুডেন্টরাও ভিডিও পাবে (default বন্ধ)।
- **স্টুডেন্ট যেভাবে ভর্তি হবে:** `/course` পেজে কিভাবে শিখবে বেছে নিয়ে bKash নম্বরে (Admin → Store, Payment-এর bKash নম্বর; খালি থাকলে কল নম্বর 01796114166) সেই ধরনের দাম পাঠিয়ে ফর্মে নাম, মোবাইল, নিজের password, যে bKash নম্বর থেকে পাঠিয়েছে আর **TrxID** দেবে। একই TrxID দুইবার চলবে না।
- **Approve করা:** Admin → Course → স্টুডেন্ট ভর্তি তালিকায় ধরন (রেকর্ডেড ভিডিও / বাসায় ক্লাস) badge, নাম/মোবাইল/TrxID (Copy বাটনসহ) দেখে bKash app-এ মিলিয়ে **Approve** চাপুন — তখনই স্টুডেন্টের কোর্স চালু হবে (ভিডিও অথবা ক্লাসের ঠিকানা)। ধরন অনুযায়ী filter-ও করা যায়। পেমেন্ট না মিললে **Reject**, পরে বন্ধ করতে চাইলে **access বন্ধ করুন**।
- **স্টুডেন্ট login:** `/course/login`-এ মোবাইল নম্বর + password; চালু হলে `/course/my`-তে রেকর্ডেড স্টুডেন্ট সব ভিডিও, বাসায় ক্লাসের স্টুডেন্ট ক্লাসের দিন/সময়/ঠিকানা/নির্দেশনা দেখতে পারবে। Approve-এর আগে pending, reject হলে বাতিলের বার্তা দেখাবে। Password শুধু hash হিসেবে থাকে, কেউ দেখতে পায় না।
- লিংক ভিডিও YouTube-এ **Unlisted** করে বসালে ভালো — লিংক জানা ছাড়া কেউ খুঁজে পাবে না। তবু লিংক শেয়ার করলে অন্যরাও দেখতে পারবে, এটা পুরোপুরি আটকানো যায় না। সরাসরি upload করা ভিডিওতে এই সমস্যা নেই।
