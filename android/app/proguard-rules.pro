# Keep WebView JavaScript bridge methods intact
-keepattributes JavascriptInterface
-keepclassmembers class com.rimazumi.app.RimAzumiNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep WebView clients and callbacks
-keepclassmembers class * extends android.webkit.WebViewClient { *; }
-keepclassmembers class * extends android.webkit.WebChromeClient { *; }

# Keep BuildConfig fields
-keep class com.rimazumi.app.BuildConfig { *; }

# Keep line numbers for crash diagnostics
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
