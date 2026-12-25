package com.rimazumi.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import androidx.core.content.ContextCompat

/**
 * Version-guarded Android compatibility utilities covering Android 6.0 (API 23)
 * through Android 16 (API 36) and forward-compatibility for Android 17.
 */
object CompatibilityHelper {

    /**
     * Checks active internet connectivity safely on API 23–36+.
     */
    @Suppress("DEPRECATION")
    fun isNetworkAvailable(context: Context): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val network = cm.activeNetwork ?: return false
            val capabilities = cm.getNetworkCapabilities(network) ?: return false
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } else {
            val activeInfo = cm.activeNetworkInfo
            activeInfo != null && activeInfo.isConnected
        }
    }

    /**
     * Returns the correct runtime media read permissions for the running Android API level.
     */
    fun requiredImageReadPermissions(): Array<String> {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
            )
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES
            )
            else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
    }

    /**
     * Returns WRITE_EXTERNAL_STORAGE only on Android 6.0–9 (API 23–28).
     * Android 10+ saves directly via MediaStore scoped storage with no storage permission.
     */
    fun requiredImageWritePermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        } else {
            emptyArray()
        }
    }

    /**
     * Checks whether the app currently holds full or partial (Android 14+) image read access.
     */
    fun getMediaPermissionStatus(context: Context): String {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> {
                val full = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.READ_MEDIA_IMAGES
                ) == PackageManager.PERMISSION_GRANTED
                val partial = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
                ) == PackageManager.PERMISSION_GRANTED
                when {
                    full -> "granted"
                    partial -> "partial"
                    else -> "denied"
                }
            }
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> {
                val full = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.READ_MEDIA_IMAGES
                ) == PackageManager.PERMISSION_GRANTED
                if (full) "granted" else "denied"
            }
            else -> {
                val legacy = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.READ_EXTERNAL_STORAGE
                ) == PackageManager.PERMISSION_GRANTED
                if (legacy) "granted" else "denied"
            }
        }
    }

    /**
     * Returns true when runtime CAMERA permission is not yet granted.
     */
    fun needsCameraPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) != PackageManager.PERMISSION_GRANTED
    }

    /**
     * Returns true when neither full nor partial (Android 14+) media read permission is granted.
     */
    fun needsMediaReadPermission(context: Context): Boolean {
        return getMediaPermissionStatus(context) == "denied"
    }

    /**
     * Returns true when notification runtime permission prompt is required and not yet granted.
     */
    fun needsNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return false
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) != PackageManager.PERMISSION_GRANTED
    }

    /**
     * Checks whether the host belongs to the configured RIM AZUMI backend origin.
     */
    fun isInternalOrigin(urlHost: String?, baseUrl: String): Boolean {
        if (urlHost.isNullOrBlank()) return false
        if (urlHost.equals("appassets.androidplatform.net", ignoreCase = true)) return true
        val baseHost = try {
            java.net.URI(baseUrl).host
        } catch (_: Exception) {
            null
        } ?: return false
        return urlHost.equals(baseHost, ignoreCase = true)
    }

    /**
     * Checks whether a URL represents an external OAuth provider authorization screen.
     */
    fun isOAuthHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val lower = host.lowercase()
        return lower == "accounts.google.com" ||
            lower.endsWith(".google.com") ||
            lower == "www.facebook.com" ||
            lower == "m.facebook.com" ||
            lower.endsWith(".facebook.com") ||
            lower == "twitter.com" ||
            lower.endsWith(".twitter.com") ||
            lower == "x.com" ||
            lower.endsWith(".x.com")
    }
}
