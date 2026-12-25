# RIM AZUMI

تطبيق اجتماعي متكامل لمجتمع الألعاب ومشاركة لقطات وصور الألعاب بأسلوب Pinterest وهوية **Apple Liquid Glass** (وردي فاتح، بنفسجي لافندر، أزرق سماوي، أبيض لؤلؤي)، مع دعم كامل للغة العربية (RTL) والإنجليزية (LTR)، ومشروع Android أصلي بلغة **Kotlin** جاهز للبناء التلقائي عبر **GitHub Actions**.

---

## الميزات المنفذة فعلياً

- **واجهة Apple Liquid Glass كاملة:** شاشة افتتاحية متحركة، شريط تنقل سفلي عائم مع زر `+` متدرج، بطاقات Masonry Grid، ودعم الوضع الفاتح والداكن.
- **نظام الحسابات وتسجيل الدخول:**
  - تسجيل الدخول عبر البريد الإلكتروني وكلمة المرور (تشفير `scrypt` مع salt).
  - مسارات OAuth 2.0 رسمية لكل من **Google** و**Facebook** و**X / Twitter** (يتطلب إعداد مفاتيح OAuth على الخادم).
  - ملف شخصي قابل للتعديل مع تبويبات: المنشورات، المحفوظات، الإعجابات.
- **المحتوى والتفاعل:**
  - نشر لقطات الألعاب مع ضغط الصور التلقائي إلى **WebP** (وبديل JPEG على الأجهزة القديمة).
  - أقسام ألعاب ديناميكية مع إمكانية إضافة ألعاب جديدة.
  - الإعجاب، الحفظ في المفضلة، التعليقات، المشاركة (مع Android Share Sheet الأصلي)، المتابعة، والإشعارات.
  - بحث متطور وفرز حسب الأحدث والرائجة.
- **مشروع Android أصلي (`android/`):**
  - يدعم **Android 6.0 (API 23)** حتى **Android 16 (API 36)** وتوافق مستقبلي مع **Android 17**.
  - `arm64-v8a` كمعمارية أساسية، مع بناء نسخ `armeabi-v7a` و`x86_64` و**Universal APK**.
  - دعم Edge-to-Edge، شاشة SplashScreen، رفع الصور عبر منتقي Android، Custom Tabs لتسجيل الدخول الآمن بـ Google، وروابط عميقة (`rimazumi://oauth-callback` و`rimazumi://post`).
  - شاشة إعادة محاولة أصلية عند انقطاع الإنترنت.

---

## هيكلة المشروع

```text
├── .github/workflows/android-build.yml   # بناء تلقائي لـ Debug/Release/ARM64/Universal APK وGitHub Releases
├── android/                              # مشروع Android الأصلي (Kotlin + XML + Gradle Kotlin DSL)
│   ├── app/
│   │   ├── build.gradle.kts              # minSdk 23, targetSdk 36, ABI splits (arm64-v8a + universal)
│   │   ├── proguard-rules.pro            # قواعد R8 / ProGuard
│   │   └── src/
│   │       ├── main/
│   │       │   ├── AndroidManifest.xml
│   │       │   ├── java/com/rimazumi/app/
│   │       │   │   ├── MainActivity.kt
│   │       │   │   ├── CompatibilityHelper.kt
│   │       │   │   └── RimAzumiNativeBridge.kt
│   │       │   └── res/                  # Layouts, Themes, Drawables, Strings (AR/EN), Mipmaps, XML
│   │       └── test/java/com/rimazumi/app/CompatibilityHelperTest.kt
│   ├── build.gradle.kts
│   ├── settings.gradle.kts
│   └── gradle/wrapper/gradle-wrapper.properties
├── server/                               # قاعدة البيانات والمصادقة (OAuth 2.0 + Sessions)
├── server.ts                             # خادم Express API ورفع الصور
├── src/                                  # واجهة React + TypeScript + Tailwind CSS
└── package.json
```

---

## البناء التلقائي عبر GitHub Actions (إنتاج ملفات APK)

1. ارفع المشروع إلى مستودع GitHub.
2. انتقل إلى تبويب **Actions** — سيعمل ملف `.github/workflows/android-build.yml` تلقائياً عند كل `push` إلى `main`/`master`، أو يدوياً عبر **Run workflow**.
3. ينتج البناء جميع ملفات APK التالية ويرفعها ضمن **Artifacts**:
   - `app-arm64-v8a-debug.apk`
   - `app-arm64-v8a-release.apk`
   - `app-armeabi-v7a-debug.apk` / `app-armeabi-v7a-release.apk`
   - `app-x86_64-debug.apk` / `app-x86_64-release.apk`
   - `app-universal-debug.apk` / `app-universal-release.apk`
4. لإصدار نسخة جديدة على **GitHub Releases** وإرفاق جميع ملفات APK بها:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```

### مفاتيح التوقيع (اختياري)

في حال رغبتك بتوقيع نسخة Release بمفتاحك الخاص، أضف هذه القيم في **Settings → Secrets and variables → Actions**:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

وفي حال عدم إضافتها، يتم توقيع نسخة Release تلقائياً بمفتاح debug مؤقت داخل CI حتى تظل قابلة للتثبيت والاختبار فوراً.

### متغير رابط الخادم (API)

يمكنك ضبط المتغير `RIM_AZUMI_API_BASE_URL` في إعدادات المستودع (**Variables**) أو تمريره يدوياً عند تشغيل `workflow_dispatch`.

---

## البناء المحلي

### تشغيل تطبيق الويب والخادم
```bash
npm install
npm run dev
```

### إعداد مفاتيح OAuth على الخادم
راجع `.env.example` وأضف المفاتيح الحقيقية لـ Google وFacebook وX:
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`
- `X_CLIENT_ID`, `X_CLIENT_SECRET`

رابط الـ Callback المطلوب تسجيله لدى مزودي OAuth:
```text
https://<YOUR_APP_ORIGIN>/auth/callback
```

### بناء Android محلياً (يتطلب JDK 17 + Android SDK 36 + Gradle 8.11.1)
```bash
npm run build
mkdir -p android/app/src/main/assets/web
cp -r dist/* android/app/src/main/assets/web/
rm -rf android/app/src/main/assets/web/assets/aistudio android/app/src/main/assets/web/server.mjs

cd android
gradle wrapper --gradle-version 8.11.1
./gradlew testDebugUnitTest lintDebug assembleDebug assembleRelease
```

تُحفظ ملفات APK الناتجة في:
```text
android/app/build/outputs/apk/
```

---

## المكتبات المضمنة في تطبيق Android

تطبيق Android مبني بالكامل بـ Kotlin وAndroidX وWebView النظامي (Chromium) دون مكتبات أصلية مخصصة غير ضرورية (`.so`):
- `androidx.core:core-ktx:1.15.0`
- `androidx.appcompat:appcompat:1.7.0`
- `androidx.activity:activity-ktx:1.10.0`
- `androidx.webkit:webkit:1.12.1`
- `androidx.browser:browser:1.8.0`
- `androidx.core:core-splashscreen:1.0.1`
- `androidx.swiperefreshlayout:swiperefreshlayout:1.1.0`
- `com.google.android.material:material:1.12.0`
- `com.android.tools:desugar_jdk_libs:2.1.4`

ويقوم GitHub Actions بفحص كل APK الناتج عبر `apksigner verify` و`aapt2 dump badging` وعرض قائمة المكتبات الفعلية (`.so` إن وجدت) في ملخص البناء (`build-report.md`).
