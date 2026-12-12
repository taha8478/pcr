# Private Chat Room (PCR)

چت مستقیم و بدون سرور (WebRTC، فقط IPv6) داخل مرورگر. این پروژه همان `pcr.html` تک‌فایلی است که به ماژول‌ها تقسیم و بهبود داده شده.

## اجرا
```
npm install            # فقط یک‌بار (esbuild، prettier، playwright)
npm start              # سرور توسعه: http://localhost:8080/   (یا start.bat روی ویندوز)
npm run build          # dist/         نسخهٔ فشرده + PWA (برای GitHub Pages / Cloudflare Pages)
npm run build:single   # dist-single/pcr.html   یک فایل مستقل، روی file:// هم کار می‌کند
npm test               # تست‌های واحد (Node داخلی، بدون وابستگی)
npm run test:e2e       # تست‌های مرورگر (نیاز: npx playwright install chromium)
npm run format         # Prettier
```
بدون `npm install` هم می‌شود سورس را با هر سرور استاتیکی سرو کرد (مثلاً `python -m http.server 8080`).

## ساختار
| مسیر | کار |
|---|---|
| `index.html` | صفحهٔ میزبان: دکمهٔ «چت جدید»، پنجره‌های شناور، داک، overview |
| `chat.html` | یک پنجرهٔ چت (میزبان آن را داخل `<iframe>` باز می‌کند) |
| `js/host/` | کد صفحهٔ میزبان؛ ورودی `main.js` |
| `js/chat/` | کد چت؛ ورودی `main.js` |
| `js/shared/early-preferences.js` | حالت lite، رنگ accent و تم؛ قبل از اولین رسم صفحه اجرا می‌شود |
| `css/shared`, `css/host`, `css/chat` | استایل‌ها؛ `00-tokens.css` متغیرهای رنگ |
| `assets/` | آیکون‌ها و تصویر پس‌زمینه |
| `scripts/` | `serve.mjs` (سرور)، `build.mjs` (بیلد) |
| `tests/unit`, `tests/e2e` | تست‌ها |

### js/chat
`core` (ثابت‌ها، اعتبارسنجی، state، ابزارها) · `network` (میزبان، peer، mesh، heartbeat) · `crypto` (کد دعوت، هویت میزبان، E2EE، اثبات رمز) ·
`qr` (+ `encoder/`: Reed–Solomon، ماتریس، mask، format) · `ui` · `messaging` · `files` · `media` · `features` · `notifications` ·
`history` · `diagnostics` · `commands` (+ `handlers/` به‌تفکیک گروه دستور) · `wiring` · `startup` · `a11y` · `extras`.

همهٔ فایل‌ها ماژول ES هستند و وابستگی‌شان را با `import` اعلام می‌کنند؛ ترتیب بارگذاری مهم نیست.
مقدارهایی که چند ماژول هم می‌خوانند هم می‌نویسند، در یک شیء مشترک‌اند: `js/chat/core/view-state.js` و `js/host/core/runtime.js`.

## CSS
استایل اصلی لایه‌لایه بود؛ فایل‌ها با شمارهٔ بخش (`01-base` … `25-accessibility`) به همان ترتیب لود می‌شوند (در هر صفحه `shared/NN` قبل از `chat/NN` یا `host/NN`).
خط‌های بی‌اثر (که با قانون بعدیِ هم‌انتخاب‌گر بازنویسی می‌شدند) حذف شده‌اند. رنگ‌های پرتکرار در `css/shared/00-tokens.css` متغیر شده‌اند؛ فاصله‌ها (padding/margin) هنوز مقدار مستقیم‌اند.

## تغییر رفتار نسبت به فایل اصلی
فقط یکی: **focus trap دیالوگ‌ها** حالا واقعاً کار می‌کند (`js/chat/a11y/dialog-focus-trap.js`). در فایل اصلی این اسکریپت هیچ‌وقت داخل پنجرهٔ چت اجرا نمی‌شد.
وقتی دیالوگی باز است، محتوای پشت آن `inert` می‌شود ولی نوار عنوان (بستن/کوچک/بزرگ) فعال می‌ماند؛ Tab داخل دیالوگ می‌ماند و Esc پنجرهٔ QR را می‌بندد.

## داک (Auto-hide)
وقتی پنجره‌ای زیر داک را می‌پوشاند، داک با انیمیشن پایین می‌رود و محو می‌شود (آیکون‌ها یکی‌یکی جمع می‌شوند). با بردن ماوس به لبهٔ پایین صفحه یا روی خود داک، برمی‌گردد؛ با کوچک‌کردن پنجره هم دوباره دیده می‌شود. کد: `js/host/ui/dock-autohide.js`.

## امنیت
- هر دو صفحه CSP دارند (`script-src 'self'`؛ در نسخهٔ تک‌فایل، اسکریپت‌های inline با hash).
- همهٔ ۲۲ محل `innerHTML` بررسی شد؛ داده‌های دریافتی از peerها با `esc()` escape می‌شوند و ورودی‌ها قبل از استفاده در `core/validation.js` اعتبارسنجی می‌شوند.

## PWA
`manifest.webmanifest` + service worker (فقط در `dist/`، cache-first با نسخهٔ محتوا). آیکون ۵۱۲ از آیکون ۱۹۲ بزرگ‌نمایی شده؛ در صورت داشتن آیکون باکیفیت جایگزینش کنید.

## بررسی‌های انجام‌شده
نسخهٔ اصلی و این نسخه (سورس، `dist/` و `dist-single/`، از http و `file://`) در Chromium مقایسه شدند: استایل محاسبه‌شدهٔ همهٔ عناصر در حالت‌های دسکتاپ، موبایل، تم روشن و lite، صفحهٔ میزبان با پنجره‌ها/داک/help/overview،
خروجی ۵۸ دستور چت، ساخت اتاق، QR و رمزنگاری — بدون تفاوت و بدون خطای کنسول/CSP (به‌جز `interactivity` که همان تغییر عمدیِ focus trap است).
اتصال واقعی دو نفره به‌دلیل نبود IPv6 در محیط تست آزمایش نشد.
