package com.rimazumi.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.provider.MediaStore
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class MainActivity : AppCompatActivity() {

    companion object {
        const val LOCAL_HOST = "appassets.androidplatform.net"
        const val LOCAL_APP_URL = "https://$LOCAL_HOST/index.html"
        private const val NOTIFICATION_CHANNEL_ID = "rim_azumi_social"
        private const val SESSION_PREFS_NAME = "oauth_tokens"
        private const val SESSION_KEY_ALIAS = "rim_azumi_session_aes_key"
        private const val SESSION_PREF_CIPHERTEXT = "session_token_ct"
        private const val SESSION_PREF_IV = "session_token_iv"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
        private val notifIdGen = AtomicInteger(1000)
    }

    private lateinit var rootContainer: View
    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var progressBar: ProgressBar
    private lateinit var errorOverlay: LinearLayout
    private lateinit var errorTitle: TextView
    private lateinit var errorMessage: TextView
    private lateinit var retryButton: Button
    private lateinit var assetLoader: WebViewAssetLoader

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null
    private var pendingSaveRequest: Pair<String, String>? = null
    private var lastLoadedUrl: String = LOCAL_APP_URL
    private var isPageReady = false
    private var pendingOAuthCallbackUri: Uri? = null
    private var waitingForOAuthReturn = false
    private var oauthResumeCheckToken = 0
    private var oauthPopupDialog: Dialog? = null
    private var oauthPopupWebView: WebView? = null

    private val isRemoteBackendConfigured: Boolean
        get() = BuildConfig.API_BASE_URL.startsWith("https://")

    private val appEntryUrl: String
        get() = if (isRemoteBackendConfigured) BuildConfig.API_BASE_URL else LOCAL_APP_URL

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileUploadCallback ?: return@registerForActivityResult
        fileUploadCallback = null
        val capturedUri = pendingCameraUri
        pendingCameraUri = null

        val uris = if (result.resultCode == Activity.RESULT_OK) {
            val data = result.data
            when {
                data?.clipData != null -> {
                    val clip = data.clipData!!
                    Array(clip.itemCount) { index -> clip.getItemAt(index).uri }
                }
                data?.data != null -> arrayOf(data.data!!)
                capturedUri != null -> arrayOf(capturedUri)
                else -> emptyArray()
            }
        } else {
            emptyArray()
        }
        callback.onReceiveValue(uris)
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        dispatchPermissionsStatusToWebView()
    }

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        dispatchPermissionsStatusToWebView()
    }

    private val mediaPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        dispatchPermissionsStatusToWebView()
    }

    private val writeStoragePermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val req = pendingSaveRequest ?: return@registerForActivityResult
        pendingSaveRequest = null
        if (grants.values.all { it }) {
            Thread { saveImageBytesToGallery(req.first, req.second) }.start()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        splashScreen.setKeepOnScreenCondition { !isPageReady && savedInstanceState == null }

        rootContainer = findViewById(R.id.root_container)
        webView = findViewById(R.id.web_view)
        swipeRefresh = findViewById(R.id.swipe_refresh)
        progressBar = findViewById(R.id.progress_bar)
        errorOverlay = findViewById(R.id.error_overlay)
        errorTitle = findViewById(R.id.error_title)
        errorMessage = findViewById(R.id.error_message)
        retryButton = findViewById(R.id.retry_button)

        // Keep launch fast & Pinterest-like so the official icon transitions smoothly into the app
        rootContainer.postDelayed({ isPageReady = true }, 750L)

        applyWindowInsets()
        setupAssetLoader()
        configureWebView()
        setupSwipeRefresh()
        setupBackNavigation()

        retryButton.setOnClickListener {
            hideError()
            if (isLocalUrl(lastLoadedUrl) || CompatibilityHelper.isNetworkAvailable(this)) {
                webView.loadUrl(lastLoadedUrl)
            } else {
                // Fall back to the embedded offline app instead of stranding the user
                lastLoadedUrl = LOCAL_APP_URL
                webView.loadUrl(LOCAL_APP_URL)
            }
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            isPageReady = true
        } else {
            val initialUrl = resolveIntentUrl(intent) ?: appEntryUrl
            lastLoadedUrl = initialUrl
            loadInitialPage(initialUrl)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val data = intent.data
        if (data != null && data.scheme == BuildConfig.APP_SCHEME && data.host == "oauth-callback") {
            waitingForOAuthReturn = false
            oauthResumeCheckToken++
            hideError()
            if (isPageReady) {
                dispatchOAuthEventToWebView(data)
            } else {
                pendingOAuthCallbackUri = data
            }
            return
        }
        val deepLinkUrl = resolveIntentUrl(intent) ?: return
        lastLoadedUrl = deepLinkUrl
        hideError()
        webView.loadUrl(deepLinkUrl)
    }

    private fun dispatchOAuthEventToWebView(data: Uri) {
        val code = data.getQueryParameter("code").orEmpty()
        val provider = data.getQueryParameter("provider").orEmpty()
        val error = data.getQueryParameter("error").orEmpty()
        val payload = JSONObject().apply {
            put("code", code)
            put("provider", provider)
            put("error", error)
        }.toString()
        val quoted = JSONObject.quote(payload)
        val js = "window.dispatchEvent(new CustomEvent('rimazumi-oauth',{detail:JSON.parse($quoted)}));"
        webView.evaluateJavascript(js, null)
    }

    private fun isLocalUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        return Uri.parse(url).host?.equals(LOCAL_HOST, ignoreCase = true) == true
    }

    private fun resolveIntentUrl(intent: Intent?): String? {
        val data = intent?.data ?: return null
        if (data.scheme != BuildConfig.APP_SCHEME) return null
        return when (data.host) {
            "oauth-callback" -> {
                val params = mutableListOf<String>()
                data.getQueryParameter("code")?.takeIf { it.isNotBlank() }?.let {
                    params.add("oauth_code=${Uri.encode(it)}")
                }
                data.getQueryParameter("provider")?.takeIf { it.isNotBlank() }?.let {
                    params.add("oauth_provider=${Uri.encode(it)}")
                }
                data.getQueryParameter("error")?.takeIf { it.isNotBlank() }?.let {
                    params.add("oauth_error=${Uri.encode(it)}")
                }
                if (params.isEmpty()) appEntryUrl else "$appEntryUrl?${params.joinToString("&")}"
            }
            "post" -> {
                val postId = data.getQueryParameter("id")
                    ?: data.lastPathSegment
                    ?: return appEntryUrl
                "$appEntryUrl?post=${Uri.encode(postId)}"
            }
            else -> appEntryUrl
        }
    }

    private fun applyWindowInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    private fun guessMimeType(path: String): Pair<String, String?> {
        return when (path.substringAfterLast('.', "").lowercase()) {
            "html", "htm" -> "text/html" to "UTF-8"
            "js", "mjs" -> "application/javascript" to "UTF-8"
            "css" -> "text/css" to "UTF-8"
            "json" -> "application/json" to "UTF-8"
            "svg" -> "image/svg+xml" to "UTF-8"
            "xml" -> "application/xml" to "UTF-8"
            "txt" -> "text/plain" to "UTF-8"
            "webp" -> "image/webp" to null
            "png" -> "image/png" to null
            "jpg", "jpeg" -> "image/jpeg" to null
            "gif" -> "image/gif" to null
            "ico" -> "image/x-icon" to null
            "woff2" -> "font/woff2" to null
            "woff" -> "font/woff" to null
            "ttf" -> "font/ttf" to null
            else -> "application/octet-stream" to null
        }
    }

    private fun setupAssetLoader() {
        val webAssetsHandler = WebViewAssetLoader.PathHandler { rawPath ->
            val clean = rawPath.trimStart('/').ifEmpty { "index.html" }
            if (clean.contains("..")) return@PathHandler null
            val candidate = "web/$clean"
            try {
                val (mime, encoding) = guessMimeType(clean)
                WebResourceResponse(mime, encoding, assets.open(candidate))
            } catch (_: IOException) {
                val leaf = clean.substringAfterLast('/')
                if (!leaf.contains('.')) {
                    try {
                        WebResourceResponse("text/html", "UTF-8", assets.open("web/index.html"))
                    } catch (_: IOException) {
                        null
                    }
                } else {
                    null
                }
            }
        }

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(LOCAL_HOST)
            .addPathHandler("/", webAssetsHandler)
            .build()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = true
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.setSupportMultipleWindows(true)
        settings.loadsImagesAutomatically = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.textZoom = 100
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.safeBrowsingEnabled = true
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false

        val nativeBridge = RimAzumiNativeBridge(
            context = this,
            onRequestNotificationPermission = { maybeRequestNotifications() },
            onRequestCameraPermission = { maybeRequestCamera() },
            onRequestMediaPermissions = { maybeRequestMediaRead() },
            onGetPermissionsStatus = { buildPermissionsStatusJson() },
            onOpenAppSettings = { openAppInfoSettings() },
            onSaveImage = { urlOrDataUrl, fileName -> handleSaveImage(urlOrDataUrl, fileName) },
            onOpenExternalUrl = { rawUrl -> openExternalCustomTab(Uri.parse(rawUrl)) },
            onShowNotification = { title, body -> showNativeNotification(title, body) },
            onSaveSessionToken = { token -> saveEncryptedSessionToken(token) },
            onGetSessionToken = { readEncryptedSessionToken() },
            onClearSessionToken = { clearEncryptedSessionToken() }
        )
        webView.addJavascriptInterface(nativeBridge, "RimAzumiNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url ?: return false
                return handleNavigationUri(uri)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                progressBar.visibility = View.VISIBLE
                if (!url.isNullOrBlank() && url.startsWith("https://") && !containsTransientOAuthParams(url)) {
                    lastLoadedUrl = url
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                isPageReady = true
                hideError()
                CookieManager.getInstance().flush()
                val queued = pendingOAuthCallbackUri
                if (queued != null) {
                    pendingOAuthCallbackUri = null
                    waitingForOAuthReturn = false
                    oauthResumeCheckToken++
                    view?.post { dispatchOAuthEventToWebView(queued) }
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest,
                errorResponse: WebResourceResponse
            ) {
                if (!request.isForMainFrame) return
                val reqUrl = request.url?.toString().orEmpty()
                // Never swallow OAuth callback responses or 4xx API errors; only recover on gateway/server outages
                val isAuthCallback = reqUrl.contains("/auth/callback")
                if (!isLocalUrl(reqUrl) && !isAuthCallback && errorResponse.statusCode in 502..504) {
                    lastLoadedUrl = LOCAL_APP_URL
                    view?.loadUrl(LOCAL_APP_URL)
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                if (!request.isForMainFrame) return
                // Always recover to the embedded web assets if a remote request fails
                if (!isLocalUrl(request.url?.toString())) {
                    lastLoadedUrl = LOCAL_APP_URL
                    view?.loadUrl(LOCAL_APP_URL)
                    return
                }
                isPageReady = true
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                val description = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    error.description?.toString()
                } else {
                    null
                }
                showError(
                    getString(R.string.offline_title),
                    description?.takeIf { it.isNotBlank() } ?: getString(R.string.offline_message)
                )
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                pendingCameraUri = null

                val captureRequested = fileChooserParams?.isCaptureEnabled == true
                val hasCameraAccess = !CompatibilityHelper.needsCameraPermission(this@MainActivity)
                val cameraIntent = if (hasCameraAccess) createCameraCaptureIntent() else null

                if (captureRequested) {
                    if (!hasCameraAccess) {
                        maybeRequestCamera()
                        fileUploadCallback?.onReceiveValue(null)
                        fileUploadCallback = null
                        return false
                    }
                    if (cameraIntent != null) {
                        return try {
                            fileChooserLauncher.launch(cameraIntent)
                            true
                        } catch (_: ActivityNotFoundException) {
                            fileUploadCallback?.onReceiveValue(null)
                            fileUploadCallback = null
                            false
                        }
                    }
                }

                // Prefer Android 13+/14+ system Photo Picker (no broad media permission needed!) with fallback
                val galleryIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                        type = "image/*"
                    }
                } else {
                    Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                }

                val chooser = Intent.createChooser(galleryIntent, getString(R.string.app_name)).apply {
                    if (cameraIntent != null) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent))
                    }
                }

                return try {
                    fileChooserLauncher.launch(chooser)
                    true
                } catch (_: ActivityNotFoundException) {
                    val fallbackIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                    try {
                        fileChooserLauncher.launch(Intent.createChooser(fallbackIntent, getString(R.string.app_name)))
                        true
                    } catch (_: ActivityNotFoundException) {
                        fileUploadCallback?.onReceiveValue(null)
                        fileUploadCallback = null
                        false
                    }
                }
            }

            @SuppressLint("SetJavaScriptEnabled")
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val popup = WebView(this@MainActivity).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.setSupportMultipleWindows(false)
                    settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        settings.safeBrowsingEnabled = true
                    }
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                }

                val dialog = Dialog(this@MainActivity, android.R.style.Theme_DeviceDefault_Light_NoActionBar).apply {
                    setContentView(popup)
                    setOnDismissListener {
                        popup.destroy()
                        oauthPopupWebView = null
                        oauthPopupDialog = null
                    }
                }

                popup.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView?) {
                        dialog.dismiss()
                    }
                }

                popup.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        popupView: WebView?,
                        request: WebResourceRequest
                    ): Boolean {
                        val uri = request.url ?: return false
                        if (uri.scheme == BuildConfig.APP_SCHEME) {
                            dialog.dismiss()
                            handleNavigationUri(uri)
                            return true
                        }
                        if (uri.host?.equals("accounts.google.com", ignoreCase = true) == true) {
                            dialog.dismiss()
                            openExternalCustomTab(uri)
                            return true
                        }
                        return false
                    }
                }

                oauthPopupWebView = popup
                oauthPopupDialog = dialog
                dialog.show()

                transport.webView = popup
                resultMsg.sendToTarget()
                return true
            }
        }
    }

    private fun handleNavigationUri(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme == "http" || scheme == "https") {
            if (CompatibilityHelper.isInternalOrigin(uri.host, BuildConfig.API_BASE_URL)) {
                return false
            }
            val host = uri.host?.lowercase().orEmpty()
            val isExternalOAuthHost = host == "accounts.google.com" ||
                host == "www.facebook.com" ||
                host == "m.facebook.com" ||
                host == "twitter.com" ||
                host == "x.com"
            if (isExternalOAuthHost) {
                openExternalCustomTab(uri)
                return true
            }
            if (CompatibilityHelper.isOAuthHost(uri.host)) {
                return false
            }
            openExternalCustomTab(uri)
            return true
        }

        if (scheme == BuildConfig.APP_SCHEME) {
            if (uri.host == "oauth-callback") {
                waitingForOAuthReturn = false
                oauthResumeCheckToken++
                if (isPageReady) {
                    dispatchOAuthEventToWebView(uri)
                } else {
                    pendingOAuthCallbackUri = uri
                }
                return true
            }
            resolveIntentUrl(Intent(Intent.ACTION_VIEW, uri))?.let { target ->
                webView.loadUrl(target)
            }
            return true
        }

        return try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
            true
        } catch (_: ActivityNotFoundException) {
            true
        }
    }

    private fun isOAuthExternalUri(uri: Uri): Boolean {
        val host = uri.host?.lowercase().orEmpty()
        if (
            host == "accounts.google.com" ||
            host == "www.facebook.com" ||
            host == "m.facebook.com" ||
            host == "twitter.com" ||
            host == "x.com"
        ) {
            return true
        }
        val path = uri.path?.lowercase().orEmpty()
        return path.contains("/oauth/") || path.contains("/auth/callback")
    }

    private fun openExternalCustomTab(uri: Uri) {
        if (isOAuthExternalUri(uri)) {
            waitingForOAuthReturn = true
        }
        try {
            val customTabs = CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
            customTabs.launchUrl(this, uri)
        } catch (_: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
            } catch (_: ActivityNotFoundException) {
                waitingForOAuthReturn = false
                // No external browser available
            }
        }
    }

    private fun loadInitialPage(url: String) {
        if (isLocalUrl(url) || CompatibilityHelper.isNetworkAvailable(this)) {
            hideError()
            webView.loadUrl(url)
        } else {
            lastLoadedUrl = LOCAL_APP_URL
            hideError()
            webView.loadUrl(LOCAL_APP_URL)
        }
    }

    private fun setupSwipeRefresh() {
        swipeRefresh.setColorSchemeResources(R.color.rim_pink, R.color.rim_lavender, R.color.rim_sky)
        swipeRefresh.setOnChildScrollUpCallback { _, _ -> webView.scrollY > 0 }
        swipeRefresh.setOnRefreshListener {
            if (isLocalUrl(webView.url) || CompatibilityHelper.isNetworkAvailable(this)) {
                hideError()
                webView.reload()
            } else {
                swipeRefresh.isRefreshing = false
            }
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (oauthPopupDialog?.isShowing == true) {
                    oauthPopupDialog?.dismiss()
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun createCameraCaptureIntent(): Intent? {
        return try {
            val captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            if (captureIntent.resolveActivity(packageManager) == null) return null
            val cameraDir = File(cacheDir, "camera").apply { mkdirs() }
            val photoFile = File(cameraDir, "rim_azumi_${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", photoFile)
            pendingCameraUri = uri
            captureIntent.putExtra(MediaStore.EXTRA_OUTPUT, uri)
            captureIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            captureIntent
        } catch (_: Exception) {
            null
        }
    }

    private fun handleSaveImage(urlOrDataUrl: String, fileName: String): Boolean {
        val writePerms = CompatibilityHelper.requiredImageWritePermissions()
        if (writePerms.isNotEmpty()) {
            val needsWrite = writePerms.any {
                androidx.core.content.ContextCompat.checkSelfPermission(this, it) !=
                    android.content.pm.PackageManager.PERMISSION_GRANTED
            }
            if (needsWrite) {
                pendingSaveRequest = urlOrDataUrl to fileName
                runOnUiThread { writeStoragePermissionLauncher.launch(writePerms) }
                return true
            }
        }
        return saveImageBytesToGallery(urlOrDataUrl, fileName)
    }

    private fun guessImageMime(fileName: String, urlOrDataUrl: String): String {
        return when {
            urlOrDataUrl.startsWith("data:image/jpeg") || fileName.endsWith(".jpg", true) || fileName.endsWith(".jpeg", true) -> "image/jpeg"
            urlOrDataUrl.startsWith("data:image/webp") || fileName.endsWith(".webp", true) -> "image/webp"
            urlOrDataUrl.startsWith("data:image/gif") || fileName.endsWith(".gif", true) -> "image/gif"
            else -> "image/png"
        }
    }

    private fun loadImageBytes(urlOrDataUrl: String): ByteArray? {
        return try {
            when {
                urlOrDataUrl.startsWith("data:image/") -> {
                    val base64Part = urlOrDataUrl.substringAfter("base64,", "")
                    if (base64Part.isEmpty()) null else Base64.decode(base64Part, Base64.DEFAULT)
                }
                urlOrDataUrl.startsWith("https://$LOCAL_HOST/") -> {
                    val rel = urlOrDataUrl.removePrefix("https://$LOCAL_HOST/").substringBefore('?')
                    if (rel.contains("..")) return null
                    assets.open("web/$rel").use { it.readBytes() }
                }
                urlOrDataUrl.startsWith("/") -> {
                    val rel = urlOrDataUrl.trimStart('/').substringBefore('?')
                    if (rel.contains("..")) return null
                    assets.open("web/$rel").use { it.readBytes() }
                }
                urlOrDataUrl.startsWith("https://") || urlOrDataUrl.startsWith("http://") -> {
                    val conn = (URL(urlOrDataUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 10000
                        readTimeout = 20000
                        instanceFollowRedirects = true
                    }
                    conn.inputStream.use { it.readBytes() }
                }
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }

    @Suppress("DEPRECATION")
    private fun saveImageBytesToGallery(urlOrDataUrl: String, fileName: String): Boolean {
        val bytes = loadImageBytes(urlOrDataUrl) ?: return false
        val mime = guessImageMime(fileName, urlOrDataUrl)
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                    put(MediaStore.Images.Media.MIME_TYPE, mime)
                    put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/RIM AZUMI")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
                val resolver = contentResolver
                val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
                resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
                values.clear()
                values.put(MediaStore.Images.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                true
            } else {
                val picturesDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                    "RIM AZUMI"
                ).apply { mkdirs() }
                val target = File(picturesDir, fileName)
                FileOutputStream(target).use { it.write(bytes) }
                MediaScannerConnection.scanFile(this, arrayOf(target.absolutePath), arrayOf(mime), null)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun buildPermissionsStatusJson(): String {
        val photos = CompatibilityHelper.getMediaPermissionStatus(this)
        val camera = if (CompatibilityHelper.needsCameraPermission(this)) "denied" else "granted"
        val notifications = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (CompatibilityHelper.needsNotificationPermission(this)) "denied" else "granted"
        } else {
            if (NotificationManagerCompat.from(this).areNotificationsEnabled()) "granted" else "denied"
        }
        return JSONObject().apply {
            put("photos", photos)
            put("camera", camera)
            put("notifications", notifications)
            put("apiLevel", Build.VERSION.SDK_INT)
            put("isNative", true)
        }.toString()
    }

    private fun dispatchPermissionsStatusToWebView() {
        val payload = buildPermissionsStatusJson()
        val quoted = JSONObject.quote(payload)
        val js = "window.dispatchEvent(new CustomEvent('rimazumi-permissions',{detail:JSON.parse($quoted)}));"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    private fun openAppInfoSettings() {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            // Fallback to general settings if device blocks app details intent
            try {
                startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: Exception) {
                // Ignore
            }
        }
    }

    private fun maybeRequestCamera() {
        if (CompatibilityHelper.needsCameraPermission(this)) {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        } else {
            dispatchPermissionsStatusToWebView()
        }
    }

    private fun maybeRequestMediaRead() {
        if (CompatibilityHelper.needsMediaReadPermission(this)) {
            mediaPermissionsLauncher.launch(CompatibilityHelper.requiredImageReadPermissions())
        } else {
            dispatchPermissionsStatusToWebView()
        }
    }

    private fun maybeRequestNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            CompatibilityHelper.needsNotificationPermission(this)
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            dispatchPermissionsStatusToWebView()
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                getString(R.string.app_name),
                NotificationManager.IMPORTANCE_HIGH
            )
            manager.createNotificationChannel(channel)
        }
    }

    private fun showNativeNotification(title: String, body: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        ensureNotificationChannel()
        val notification = NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(this).notify(notifIdGen.incrementAndGet(), notification)
        } catch (_: SecurityException) {
            // Permission revoked concurrently
        }
    }

    private fun showError(title: String, message: String) {
        errorTitle.text = title
        errorMessage.text = message
        errorOverlay.visibility = View.VISIBLE
        webView.visibility = View.INVISIBLE
    }

    private fun hideError() {
        errorOverlay.visibility = View.GONE
        webView.visibility = View.VISIBLE
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    private fun containsTransientOAuthParams(url: String): Boolean {
        return url.contains("oauth_code=") || url.contains("oauth_error=") || url.contains("oauth_provider=")
    }

    private fun getOrCreateSessionSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(SESSION_KEY_ALIAS, null)
        if (existing is SecretKey) return existing
        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            SESSION_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun saveEncryptedSessionToken(token: String) {
        try {
            val secretKey = getOrCreateSessionSecretKey()
            val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey)
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(token.toByteArray(Charsets.UTF_8))
            getSharedPreferences(SESSION_PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(SESSION_PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(SESSION_PREF_CIPHERTEXT, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
                .apply()
        } catch (_: Exception) {
            // Do not crash if device keystore is temporarily unavailable
        }
    }

    private fun readEncryptedSessionToken(): String {
        val prefs = getSharedPreferences(SESSION_PREFS_NAME, Context.MODE_PRIVATE)
        val ivB64 = prefs.getString(SESSION_PREF_IV, null) ?: return ""
        val ctB64 = prefs.getString(SESSION_PREF_CIPHERTEXT, null) ?: return ""
        return try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val secretKey = keyStore.getKey(SESSION_KEY_ALIAS, null) as? SecretKey ?: return ""
            val iv = Base64.decode(ivB64, Base64.NO_WRAP)
            val ciphertext = Base64.decode(ctB64, Base64.NO_WRAP)
            val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(128, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        } catch (_: Exception) {
            clearEncryptedSessionToken()
            ""
        }
    }

    private fun clearEncryptedSessionToken() {
        getSharedPreferences(SESSION_PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(SESSION_PREF_IV)
            .remove(SESSION_PREF_CIPHERTEXT)
            .apply()
    }

    override fun onResume() {
        super.onResume()
        if (isPageReady) {
            dispatchPermissionsStatusToWebView()
        }
        if (waitingForOAuthReturn && isPageReady) {
            val token = ++oauthResumeCheckToken
            rootContainer.postDelayed({
                if (waitingForOAuthReturn && token == oauthResumeCheckToken && !isFinishing && !isDestroyed) {
                    waitingForOAuthReturn = false
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('rimazumi-oauth-resume'));",
                        null
                    )
                }
            }, 800L)
        }
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        oauthPopupDialog?.dismiss()
        oauthPopupWebView?.destroy()
        fileUploadCallback?.onReceiveValue(null)
        webView.stopLoading()
        webView.destroy()
        super.onDestroy()
    }
}
