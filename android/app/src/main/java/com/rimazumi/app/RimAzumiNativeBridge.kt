package com.rimazumi.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/**
 * Native bridge exposed to the RIM AZUMI web app as window.RimAzumiNative.
 */
class RimAzumiNativeBridge(
    private val context: Context,
    private val onRequestNotificationPermission: () -> Unit,
    private val onRequestCameraPermission: () -> Unit,
    private val onRequestMediaPermissions: () -> Unit,
    private val onGetPermissionsStatus: () -> String,
    private val onOpenAppSettings: () -> Unit,
    private val onSaveImage: (String, String) -> Boolean,
    private val onOpenExternalUrl: (String) -> Unit,
    private val onShowNotification: (String, String) -> Unit,
    private val onSaveSessionToken: (String) -> Unit,
    private val onGetSessionToken: () -> String,
    private val onClearSessionToken: () -> Unit
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun shareText(title: String?, text: String?) {
        val safeText = text?.trim().orEmpty()
        if (safeText.isEmpty()) return
        val safeTitle = title?.trim().orEmpty().ifEmpty { context.getString(R.string.app_name) }
        mainHandler.post {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, safeTitle)
                putExtra(Intent.EXTRA_TEXT, "$safeTitle\n$safeText")
            }
            val chooser = Intent.createChooser(intent, context.getString(R.string.share_via)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(chooser)
        }
    }

    @JavascriptInterface
    fun copyText(text: String?) {
        val safeText = text ?: return
        mainHandler.post {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                ?: return@post
            clipboard.setPrimaryClip(ClipData.newPlainText("RIM AZUMI", safeText))
        }
    }

    @JavascriptInterface
    fun saveImage(urlOrDataUrl: String?, fileName: String?): Boolean {
        val safeUrl = urlOrDataUrl?.trim().orEmpty()
        if (safeUrl.isEmpty()) return false
        val safeName = fileName?.trim().orEmpty().ifEmpty { "rim_azumi_${System.currentTimeMillis()}.png" }
        return onSaveImage(safeUrl, safeName)
    }

    @JavascriptInterface
    fun requestCameraPermission() {
        mainHandler.post { onRequestCameraPermission() }
    }

    @JavascriptInterface
    fun requestMediaPermissions() {
        mainHandler.post { onRequestMediaPermissions() }
    }

    @JavascriptInterface
    fun requestNotificationPermission() {
        mainHandler.post { onRequestNotificationPermission() }
    }

    @JavascriptInterface
    fun getPermissionsStatus(): String = onGetPermissionsStatus()

    @JavascriptInterface
    fun openAppSettings() {
        mainHandler.post { onOpenAppSettings() }
    }

    @JavascriptInterface
    fun openExternalUrl(url: String?) {
        val safeUrl = url?.trim().orEmpty()
        if (safeUrl.startsWith("https://") || safeUrl.startsWith("http://")) {
            mainHandler.post { onOpenExternalUrl(safeUrl) }
        }
    }

    @JavascriptInterface
    fun showNotification(title: String?, body: String?) {
        val safeTitle = title?.trim().orEmpty().ifEmpty { context.getString(R.string.app_name) }
        val safeBody = body?.trim().orEmpty()
        if (safeBody.isEmpty()) return
        mainHandler.post { onShowNotification(safeTitle, safeBody) }
    }

    @JavascriptInterface
    fun saveSessionToken(token: String?) {
        val safeToken = token?.trim().orEmpty()
        if (safeToken.isEmpty() || safeToken.length > 512) return
        onSaveSessionToken(safeToken)
    }

    @JavascriptInterface
    fun getSessionToken(): String = onGetSessionToken()

    @JavascriptInterface
    fun clearSessionToken() {
        onClearSessionToken()
    }

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun getAndroidApiLevel(): Int = Build.VERSION.SDK_INT
}
