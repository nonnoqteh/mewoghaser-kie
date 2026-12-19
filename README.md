<div align="center" dir="rtl">

<img src="docs/cats.svg" width="100%" alt="دو پیشی زیر آسمان غروب میوقصر کیه">

# میوقصر کیه؟

«گفتم هر چی دوست داری سفارش بده. برای خودش پیتزا گرفت، برای من هیچی. حالا میوقصر کیه؟» 🍕

اینجا می‌تونی ماجرات رو با نام مستعار تعریف کنی، به داستان‌های بقیه رأی بدی و بگی چرا این‌طوری فکر می‌کنی.

**[🐾 ورود به سایت](https://mewoghaser-kie.nonnoqteh.ir/)**　·　[🎮 نسخهٔ نمایشی](https://nonnoqteh.github.io/mewoghaser-kie/)　·　[☕ پشتیبانی](https://mewoghaser-kie.nonnoqteh.ir/support)

</div>

<div dir="rtl">

[😺 رأی تمرینی و دعوت از دوست](https://mewoghaser-kie.nonnoqteh.ir/invite) · [متن و تصویر معرفی](docs/LAUNCH.md)

## 🐈 از کجا شروع کنم؟

- **[پیشی من](https://mewoghaser-kie.nonnoqteh.ir/cat)** — بار اول نام مستعارت رو ثبت کن و قوانین رو بپذیر. توی اتاق پرو ظاهر پیشی‌ت رو بساز و از همین صفحه به داستان‌های ذخیره‌شده برگرد.
- **[داغ‌ترین داستان‌ها](https://mewoghaser-kie.nonnoqteh.ir/trending)** — بخون، رأی بده و توی نظرها از انتخابت دفاع کن. اگه یه طرف ماجرا رو نشنیدی، گزینهٔ «اطلاعات کافی نیست» هم هست.
- **[نوشتن داستان](https://mewoghaser-kie.nonnoqteh.ir/submit)** — داستان‌ها، نظرها و پاسخ‌هات با نام پیشی‌ت منتشر می‌شن.

🧣 اولین باری که رأی می‌دی یا داستانی رو ذخیره می‌کنی، برای هر کدوم ۱۰ امتیاز می‌گیری. با ۱۰ امتیاز شال نعناعی و با ۱۰۰ امتیاز شنل کیهانی باز می‌شه.

**فقط می‌خوای امتحانش کنی؟** توی [دموی گیت‌هاب](https://nonnoqteh.github.io/mewoghaser-kie/) نوشته‌هات توی همون تب می‌مونن و روی سایت اصلی منتشر نمی‌شن.

## 🛠️ اجرای محلی

برای اجرای نسخهٔ نمایشی، با Node.js 24 و بدون فایل `.env` شروع کن.

</div>

```bash
git clone https://github.com/nonnoqteh/mewoghaser-kie.git
cd mewoghaser-kie
npm ci
npm run dev
```

<div dir="rtl">

حالا [localhost:3000](http://localhost:3000) رو باز کن.

<details>
<summary><strong>🐘 اجرای نسخهٔ متصل به PostgreSQL 17</strong></summary>

بعد از نصب وابستگی‌ها، سرور توسعه رو متوقف کن. برای ساخت دو دیتابیس محلی تازه و تولید دو کلید مستقل، از ریشهٔ پروژه این دستورها رو اجرا کن.

<div dir="ltr">

```bash
cp -n .env.example .env
createdb mewo
createdb mewo_test
openssl rand -hex 32
openssl rand -hex 32
```

</div>

توی `.env` آدرس‌های `DATABASE_URL` و `TEST_DATABASE_URL` رو تنظیم کن. دیتابیس تست باید جدا باشه و اسمش به `_test` ختم بشه. دو خروجی آخر رو به‌ترتیب در `SESSION_SECRET` و `ADMIN_TOKEN` بذار. فایل `.env` رو در گیت ثبت نکن.

<div dir="ltr">

```bash
npm run db:migrate
npm run api
```

</div>

توی ترمینال دوم از ریشهٔ پروژه `npm run dev` رو اجرا کن. برای بررسی کد و تست‌های واحد از `npm run check` و برای تست API از `npm run test:api` استفاده کن.

</details>

## 📚 راهنمای پروژه

- 🎨 **فرانت‌اند** با Next.js 15، React 19 و TypeScript ساخته شده. [راهنمای فنی و تاریخچهٔ توسعه](docs/DEVELOPMENT.md) · [تقسیم کار](TASKS.md)
- ⚙️ **بک‌اند** با Fastify و PostgreSQL کار می‌کنه. [مستندات API](docs/API.md) · [آزمون نسخهٔ بتا](docs/BETA.md)
- 🚀 **انتشار خودکار** با GitHub Actions، Docker Compose و Caddy انجام می‌شه. [راهنمای استقرار و بازگشت](docs/PRODUCTION.md) · [وضعیت آخرین اجراها](https://github.com/nonnoqteh/mewoghaser-kie/actions/workflows/verify.yml)
- 🖥️ **پنل مدیریت ویندوز** برای رسیدگی به گزارش‌ها و پایش سرور آماده‌ست. [راهنمای اتصال](desktop/README.md)

## 💌 باگ دیدی یا پیشنهادی داری؟

برای نوید، گربهٔ برنامه‌نویس پروژه، [پیام خصوصی بفرست](https://mewoghaser-kie.nonnoqteh.ir/support). برای گزارش باگ بگو کدوم صفحه بودی، چی زدی و چه اتفاقی افتاد.

</div>
