# دليل تثبيت وتغليف تطبيق أندرويد ZONE ERP (PWA & Capacitor APK)

## 1. التثبيت الفوري على أي جهاز أندرويد بدون متجر (PWA Standalone)

1. افتح رابط النظام من متصفح **Google Chrome** على هاتف أندرويد (يتم تحويلك تلقائياً إلى `/ar/m`).
2. اضغط على زر **"تثبيت التطبيق على أندرويد"** الموجود في شاشة **المزيد** (أو من قائمة المتصفح `Add to Home screen`).
3. يظهر التطبيق بأيقونة **ZONE ERP** ويعمل بملء الشاشة بدون شريط متصفح تماماً مثل التطبيقات الأصلية.

## 2. بناء ملف Android APK عبر Capacitor

لتوليد ملف `APK` أو `AAB` جاهز للتوزيع الداخلي أو Google Play:

```bash
# 1. تثبيت Capacitor Android محلياً (مرة واحدة)
npm install @capacitor/core @capacitor/cli @capacitor/android

# 2. تحديد رابط النشر الحي وتجهيز مشروع أندرويد
export CAPACITOR_SERVER_URL="https://YOUR-PRODUCTION-DOMAIN/ar/m"
npx cap add android
npx cap sync android

# 3. فتح المشروع في Android Studio لبناء APK موقّع
npx cap open android
```

أو عبر سطر الأوامر مباشرة لبناء نسخة Debug APK:

```bash
cd android && ./gradlew assembleDebug
# الملف الناتج: android/app/build/outputs/apk/debug/app-debug.apk
```
