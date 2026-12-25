# RIM AZUMI — Android Release & Compatibility Guide (API 23–36+)

This guide documents how to package **RIM AZUMI** as a lean, release-ready Android APK supporting **Android 6.0 (API 23)** through **Android 16 (API 36)** and forward-compatibility for **Android 17**.

> **Environment Note:** This build container does not include Java/JDK, Gradle, Android SDK, `adb`, or Android emulators. The APK build and on-device/emulator verification steps below must be run locally in Android Studio or a CI runner with the Android SDK installed.

## 1. Compatibility & Fallbacks Already Implemented in Code

| Area | Android 6–9 (API 23–28) | Android 10–12 (API 29–32) | Android 13–17 (API 33–36+) |
|---|---|---|---|
| **JavaScript Bundle** | Transpiled to `es2019` via `vite.config.ts` (`sourcemap: false`) | Full support | Full support |
| **Liquid Glass (`backdrop-filter`)** | `@supports not` solid frosted fallback + `.no-backdrop-filter` class | Blur throttled (`8px`) on low-RAM / `<= 4` core devices (`.low-spec-device`) | Full Liquid Glass rendering |
| **Clipboard / Share** | `copyTextSafely()` falls back to `document.execCommand('copy')` | Native `navigator.clipboard` with fallback | Native `navigator.clipboard` |
| **Image Uploads** | Client-side Canvas resize + JPEG fallback when WebView lacks WebP encoding | WebP compression (max 1440px posts, 1080px game covers, 512px avatars) | WebP compression + animated GIF passthrough |
| **Safe-Area Insets** | Static `padding-bottom: 0.5rem` fallback before `env(safe-area-inset-bottom)` | Edge-to-edge safe inset padding | `enableEdgeToEdge()` via `activity-ktx:1.10.0` |
| **Storage Permissions** | `READ_EXTERNAL_STORAGE` (`maxSdkVersion="32"`) | `READ_EXTERNAL_STORAGE` (`maxSdkVersion="32"`) | `READ_MEDIA_IMAGES` + `READ_MEDIA_VISUAL_USER_SELECTED` (Android 14+ partial access) |
| **Notifications Permission** | Install-time | Install-time | `POST_NOTIFICATIONS` (prompt at runtime on API 33+) |
| **Rendering Performance** | `contain: layout style;` on `.masonry-item` to limit repaints | Same | Same |

## 2. Measured Asset Optimizations (Completed Here)

- All 6 bundled gaming images in `src/assets/images/` were converted from JPEG to WebP (`max width 1080px`, `quality 80`, `compression_level 6`):
  - **Before:** 5,596,934 bytes (~5.34 MB across 6 `.jpg` files)
  - **After:** 872,776 bytes (~852 KB across 6 `.webp` files) — **84.4% reduction**
- Redundant `.jpg` duplicates were removed from `src/assets/images/`.
- Existing database seed URLs in `data/rim-azumi-db.json` auto-migrate from `.jpg` to `.webp` on server startup.

## 3. Build the Release APK Locally (Android Studio / CLI)

1. **Install Capacitor & add the Android platform:**
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   ```
2. **Build the optimized web bundle and strip reference-only attachments:**
   ```bash
   npm run build
   rm -rf dist/assets/aistudio
   ```
   *(Removing `dist/assets/aistudio` saves ~2.7 MB of user-attached workspace reference images from the APK.)*
3. **Sync the web bundle into the Android project:**
   ```bash
   npx cap sync android
   ```
4. **Point the APK to your hosted backend (required for Auth, DB & uploads):**
   In `capacitor.config.ts`, uncomment `server.url` and set it to your deployed HTTPS Express server URL (e.g. `https://your-rim-azumi-server.example.com`), then re-run `npx cap sync android`.
5. **Apply compatibility blueprints:**
   - Merge `android-release/build.gradle.kts` into `android/app/build.gradle.kts` (`minSdk = 23`, `compileSdk = 36`, `targetSdk = 36`, R8 minify, `isShrinkResources = true`, `en`/`ar` resource filtering, per-ABI splits, Java 17 core library desugaring).
   - Merge `android-release/AndroidManifest.compatibility.xml` into `android/app/src/main/AndroidManifest.xml`.
   - Note: Keep `androidx.webkit` / `androidx.core` versions aligned with your Android Studio AGP version.
6. **Build the signed Release APK:**
   ```bash
   cd android
   ./gradlew assembleRelease
   ```
   Outputs are created under `android/app/build/outputs/apk/release/`:
   - Per-ABI APKs (`armeabi-v7a`, `arm64-v8a`, `x86_64`)
   - Universal APK (`app-universal-release.apk`)
   *(Expected size is well under 100 MB, though exact APK size must be measured after running Gradle with your signing config and Capacitor plugins.)*

## 4. Recommended On-Device / Emulator Test Matrix

Before shipping publicly, test **launch/intro animation**, **OAuth & email login**, **image upload/compression**, **Masonry scrolling**, **share/copy link**, **RTL Arabic / LTR English switching**, and **back navigation** on:

- Android 6.0 (API 23) — low-RAM profile (`2 GB` RAM), legacy WebView fallback check
- Android 8.1 (API 27) / Android 9 (API 28) — `clipboard` & `backdrop-filter` fallback
- Android 10 (API 29) — Scoped storage & gesture navigation
- Android 12 (API 31) — SplashScreen API & WebView performance
- Android 13 (API 33) — `READ_MEDIA_IMAGES` & `POST_NOTIFICATIONS`
- Android 14 (API 34) — `READ_MEDIA_VISUAL_USER_SELECTED` partial gallery access
- Android 15 / 16 (API 35–36) — Mandatory edge-to-edge layout & predictive back
- Android 17 Developer Preview — Forward-compatibility smoke test
