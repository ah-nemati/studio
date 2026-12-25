# راهنمای انتشار «لیریک‌فورج» در کافه‌بازار (Cafe Bazaar)

این پروژه نسخه اندروید **React Native (Expo SDK 54)** همراه با ماژول بومی **AndroidX Media3 Transformer** برای ساخت و ذخیره سریع ویدیوهای MP4 تمام‌صفحه با فونت‌های نستعلیق و فارسی کاملاً آفلاین است.

## ۱. دریافت فایل APK از GitHub Releases
با هر تغییر در پوشه `mobile/` یا ایجاد تگ `v*` یا اجرای دستی Workflow در بخش **Actions → Android Release APK**:
- فایل APK روی سرورهای GitHub ساخته می‌شود (نیازی به بیلد سنگین روی سیستم لوکال نیست).
- به‌صورت خودکار در بخش **Releases** آپلود می‌شود.

> نکته: اگر Secretهای امضای رسمی کافه‌بازار تنظیم نشده باشند، Workflow یک APK نصبی امضاشده با کلید پیش‌فرض (Debug Key) می‌سازد تا فوراً روی گوشی تست شود. برای انتشار نهایی در **کافه‌بازار** حتماً کلید اختصاصی خود را بسازید و مراحل بخش ۲ را انجام دهید.

## ۲. تنظیم امضای رسمی کافه‌بازار (Keystore Secrets)
روی سیستم شخصی یک بار کلید بسازید (این فایل را **هرگز** در گیت آپلود نکنید و نسخه پشتیبان نگه دارید):

```bash
keytool -genkeypair -v -keystore lyricforge-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias lyricforge
base64 -w 0 lyricforge-release.jks > keystore.b64
```

سپس در مخزن گیت‌هاب مسیر **Settings → Secrets and variables → Actions** این ۴ Secret را اضافه کنید:
- `ANDROID_KEYSTORE_BASE64`: محتوای `keystore.b64`
- `ANDROID_STORE_PASSWORD`: رمز Keystore
- `ANDROID_KEY_ALIAS`: `lyricforge`
- `ANDROID_KEY_PASSWORD`: رمز کلید (معمولاً مشابه Store Password)

با اجرای دوباره Workflow، خروجی APK با امضای رسمی کافه‌بازار ساخته می‌شود.

## ۳. چک‌لیست پیشخان کافه‌بازار
- نام برنامه: **لیریک‌فورج** (در `mobile/app.json`)
- نام بسته (`applicationId`): `ir.ah.lyricforge` (در صورت نیاز پیش از اولین انتشار در کافه‌بازار تغییر دهید)
- حداقل نسخه اندروید: **Android 7.0 (API 24)**
- نسخه هدف (`targetSdkVersion`): **36**
- مجوزهای حذف‌شده برای تایید سریع‌تر: میکروفون، دوربین و موقعیت مکانی (`blockedPermissions`)
- فونت‌های نستعلیق و فارسی: به‌صورت **کاملاً آفلاین** داخل APK باندل می‌شوند.
- افزایش نسخه برای آپدیت‌های بعدی: `version` و `android.versionCode` را در `mobile/app.json` بالا ببرید.
