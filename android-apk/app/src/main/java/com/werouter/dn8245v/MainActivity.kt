package com.werouter.dn8245v

import android.annotation.SuppressLint
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Looper
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private lateinit var appContainer: LinearLayout
    private lateinit var appWebView: WebView
    private lateinit var rawRouterContainer: LinearLayout
    private lateinit var rawTopBar: LinearLayout
    private lateinit var rawRouterWebView: WebView
    private lateinit var rawProgressBar: ProgressBar
    private lateinit var txtRawTitle: TextView
    private var engineWebView: WebView? = null

    private var routerHost: String = "192.168.1.1"
    private var routerScheme: String = "https"
    private var lastUsername: String = "admin"
    private var lastPassword: String = ""
    private var rawAutoFilled: Boolean = false
    private var protectedMac: String = ""
    private var lastFilterPolicy: String = "blacklist"
    private var sessionEmbeddedToken: String = ""
    private var accountPrivilegeLevel: String = ""
    private var accountIsAdmin: Boolean = true

    private val cookieJar = ConcurrentHashMap<String, String>()
    private val discoveredMenuPaths = LinkedHashSet<String>()

    @Volatile
    private var enginePageLatch: CountDownLatch? = null

    @Volatile
    private var engineTargetUrlPrefix: String = ""

    @Volatile
    private var engineCurrentUrl: String = ""

    @Volatile
    private var engineLastLoadError: String? = null

    @Volatile
    private var lastEngineJsAlert: String = ""

    private val engineEventLog = StringBuilder()

    private val engineLock = Any()

    @Volatile private var lastHttpMethod: String = ""
    @Volatile private var lastHttpUrl: String = ""
    @Volatile private var lastHttpBody: String = ""
    @Volatile private var lastHttpCode: Int = 0
    @Volatile private var lastHttpResponse: String = ""
    @Volatile private var lastHttpTime: String = ""

    @Volatile private var lastPostMethod: String = ""
    @Volatile private var lastPostUrl: String = ""
    @Volatile private var lastPostBody: String = ""
    @Volatile private var lastPostCode: Int = 0
    @Volatile private var lastPostResponse: String = ""
    @Volatile private var lastPostTime: String = ""

    @Volatile private var lastFailedMethod: String = ""
    @Volatile private var lastFailedUrl: String = ""
    @Volatile private var lastFailedBody: String = ""
    @Volatile private var lastFailedCode: Int = 0
    @Volatile private var lastFailedResponse: String = ""
    @Volatile private var lastFailedTime: String = ""

    @Volatile private var lastLoginMethod: String = ""
    @Volatile private var lastLoginUrl: String = ""
    @Volatile private var lastLoginBody: String = ""
    @Volatile private var lastLoginCode: Int = 0
    @Volatile private var lastLoginResponse: String = ""
    @Volatile private var lastLoginTime: String = ""
    @Volatile private var lastLoginTrace: String = ""

    private fun nowTimeStr(): String = try {
        java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(java.util.Date())
    } catch (_: Exception) {
        ""
    }

    private fun sanitizeDebugBody(rawBody: String?): String {
        if (rawBody.isNullOrEmpty()) return ""
        return rawBody.replace(Regex("""(PassWord=)[^&]+""", RegexOption.IGNORE_CASE), "$1***")
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        appContainer = findViewById(R.id.appContainer)
        appWebView = findViewById(R.id.appWebView)
        rawRouterContainer = findViewById(R.id.rawRouterContainer)
        rawTopBar = findViewById(R.id.rawTopBar)
        rawRouterWebView = findViewById(R.id.rawRouterWebView)
        rawProgressBar = findViewById(R.id.rawProgressBar)
        txtRawTitle = findViewById(R.id.txtRawTitle)

        CookieManager.getInstance().setAcceptCookie(true)
        applyInsets()
        setupAppWebView()
        setupRawRouterWebView()
        setupEngineWebView()
        setupActions()
        setupBackNavigation()

        // Launch our own Arabic React UI directly inside the APK
        appWebView.loadUrl("file:///android_asset/web/index.html")
    }

    override fun onPause() {
        super.onPause()
        try { CookieManager.getInstance().flush() } catch (_: Exception) {}
    }

    override fun onStop() {
        super.onStop()
        try { CookieManager.getInstance().flush() } catch (_: Exception) {}
    }

    override fun onDestroy() {
        try { CookieManager.getInstance().flush() } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun applyInsets() {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = true
        controller.isAppearanceLightNavigationBars = true

        val baseTop = rawTopBar.paddingTop
        val baseH = rawTopBar.paddingLeft

        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.rootContainer)) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            appContainer.setPadding(0, bars.top, 0, bars.bottom)
            rawTopBar.setPadding(baseH, baseTop + bars.top, baseH, baseTop)
            rawRouterContainer.setPadding(0, 0, 0, bars.bottom)
            insets
        }
    }

    private fun setDarkStatusBar(dark: Boolean) {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = true
    }

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun setupAppWebView() {
        appWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = true
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = true
            databaseEnabled = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        appWebView.webChromeClient = WebChromeClient()
        appWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return false
                // Intercept direct http://192.168.x.x links inside our UI and open them in the fallback overlay
                if (url.startsWith("http://192.168.") || url.startsWith("https://192.168.")) {
                    val path = Uri.parse(url).path ?: "/"
                    runOnUiThread { showRawRouter(path) }
                    return true
                }
                return false
            }
        }
        appWebView.addJavascriptInterface(AndroidRouterBridge(), "AndroidRouter")
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupRawRouterWebView() {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(rawRouterWebView, true)

        rawRouterWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }

        rawRouterWebView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                rawProgressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
                rawProgressBar.progress = newProgress
            }
        }

        rawRouterWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean = false

            @SuppressLint("WebViewClientOnReceivedSslError")
            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                val h = try { Uri.parse(error?.url ?: "").host } catch (_: Exception) { null }
                if (isPrivateLanHost(h)) handler?.proceed() else handler?.cancel()
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    val html = """
                        <!doctype html><html lang="ar" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
                        <body style="font-family:sans-serif;text-align:center;padding:32px;background:#F5F7FA;color:#0F172A">
                          <h3 style="color:#5B2D90">تعذّر فتح صفحة الراوتر</h3>
                          <p>تأكد من الاتصال بنفس واي فاي راوتر WE واضغط تحديث.</p>
                        </body></html>
                    """.trimIndent()
                    view?.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!rawAutoFilled && lastPassword.isNotEmpty()) {
                    val u = JSONObject.quote(lastUsername)
                    val p = JSONObject.quote(lastPassword)
                    val js = """
                        (function() {
                          var ue = document.getElementById('txt_Username') || document.querySelector('input[name="UserName"], input[type="text"]');
                          var pe = document.getElementById('txt_Password') || document.querySelector('input[name="PassWord"], input[type="password"]');
                          if (ue && pe) { ue.value = $u; pe.value = $p; return true; }
                          return false;
                        })();
                    """.trimIndent()
                    view?.evaluateJavascript(js) { res ->
                        if (res == "true") rawAutoFilled = true
                    }
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupEngineWebView() {
        val wv = WebView(this)
        // Use INVISIBLE + MATCH_PARENT behind opaque appContainer (View.GONE throttles Chromium loads/frames!)
        wv.visibility = View.INVISIBLE
        wv.alpha = 0f
        wv.isFocusable = false
        wv.isFocusableInTouchMode = false
        wv.isClickable = false
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowContentAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(wv, true)
        wv.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress == 10 || newProgress == 50 || newProgress == 100) {
                    synchronized(engineEventLog) {
                        engineEventLog.append("prog=").append(newProgress).append("%; ")
                    }
                }
            }

            override fun onJsAlert(
                view: WebView?,
                url: String?,
                message: String?,
                result: android.webkit.JsResult?
            ): Boolean {
                if (!message.isNullOrBlank()) {
                    lastEngineJsAlert = message.trim()
                }
                result?.confirm()
                return true
            }

            override fun onJsConfirm(
                view: WebView?,
                url: String?,
                message: String?,
                result: android.webkit.JsResult?
            ): Boolean {
                if (!message.isNullOrBlank()) {
                    lastEngineJsAlert = message.trim()
                }
                result?.confirm()
                return true
            }

            override fun onJsPrompt(
                view: WebView?,
                url: String?,
                message: String?,
                defaultValue: String?,
                result: android.webkit.JsPromptResult?
            ): Boolean {
                if (!message.isNullOrBlank()) {
                    lastEngineJsAlert = message.trim()
                }
                result?.cancel()
                return true
            }
        }
        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean = false

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                engineLastLoadError = null
                if (!url.isNullOrEmpty()) engineCurrentUrl = url
                synchronized(engineEventLog) {
                    engineEventLog.append("start(").append(url ?: "").append("); ")
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                val desc = error?.description?.toString() ?: "ERR_CONNECTION"
                val isMain = request?.isForMainFrame == true
                synchronized(engineEventLog) {
                    engineEventLog.append("err(").append(if (isMain) "main" else "sub").append(":").append(desc).append("); ")
                }
                if (isMain) {
                    engineLastLoadError = desc
                    enginePageLatch?.countDown()
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: android.webkit.WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                val code = errorResponse?.statusCode ?: 0
                val isMain = request?.isForMainFrame == true
                synchronized(engineEventLog) {
                    engineEventLog.append("httpErr(").append(if (isMain) "main" else "sub").append(":").append(code).append("); ")
                }
            }

            @SuppressLint("WebViewClientOnReceivedSslError")
            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                val h = try { Uri.parse(error?.url ?: "").host } catch (_: Exception) { null }
                val allow = if (h.isNullOrBlank()) isPrivateLanHost(routerHost) else isPrivateLanHost(h)
                synchronized(engineEventLog) {
                    engineEventLog.append("ssl(").append(h ?: "null").append(",err=").append(error?.primaryError ?: -1)
                        .append(",allow=").append(allow).append("); ")
                }
                if (allow) handler?.proceed() else handler?.cancel()
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                engineCurrentUrl = url ?: ""
                syncWebViewCookiesBack()
                try { CookieManager.getInstance().flush() } catch (_: Exception) {}
                synchronized(engineEventLog) {
                    engineEventLog.append("finish(").append(url ?: "").append("); ")
                }
                val target = engineTargetUrlPrefix
                if (target.isEmpty() || (url != null && url.contains(target, ignoreCase = true))) {
                    enginePageLatch?.countDown()
                }
            }
        }
        findViewById<FrameLayout>(R.id.rootContainer).addView(
            wv,
            0,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        engineWebView = wv
    }

    private fun syncCookiesToWebView() {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        val cookieHeader = buildCookieHeader()
        if (cookieHeader.isNotEmpty()) {
            cookieHeader.split("; ").forEach { pair ->
                cm.setCookie("$routerScheme://$routerHost/", pair)
            }
        }
        cm.flush()
    }

    private fun syncWebViewCookiesBack() {
        try {
            val raw = CookieManager.getInstance().getCookie("$routerScheme://$routerHost/") ?: return
            raw.split(";").forEach { segment ->
                val pair = segment.trim()
                val eq = pair.indexOf('=')
                if (eq > 0) {
                    val name = pair.substring(0, eq).trim()
                    val value = pair.substring(eq + 1).trim()
                    if (value.isNotEmpty()) cookieJar[name] = value
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun bindWebViewToWifiNetwork(wv: WebView): Boolean {
        return try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            val activeNet = cm.activeNetwork
            val caps = cm.getNetworkCapabilities(activeNet)
            if (activeNet != null && caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                    cm.bindProcessToNetwork(activeNet)
                }
                return true
            }
            // Search for active Wi-Fi network if default is not Wi-Fi
            var wifiNet: Network? = null
            cm.allNetworks.forEach { net ->
                val c = cm.getNetworkCapabilities(net)
                if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                    wifiNet = net
                }
            }
            if (wifiNet != null) {
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                    cm.bindProcessToNetwork(wifiNet)
                }
                true
            } else {
                false
            }
        } catch (_: Exception) {
            false
        }
    }

    private data class WifiPreflightResult(
        val wifiConnected: Boolean,
        val gatewayIp: String,
        val port80Reachable: Boolean,
        val port443Reachable: Boolean,
        val summary: String
    )

    private fun runWifiPreflightCheck(targetHost: String): WifiPreflightResult {
        var wifiConnected = false
        var gatewayIp = targetHost
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val activeNet = cm?.activeNetwork
            val caps = if (activeNet != null) cm.getNetworkCapabilities(activeNet) else null
            if (activeNet != null && caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                wifiConnected = true
                val props = cm.getLinkProperties(activeNet)
                props?.routes?.forEach { route ->
                    val addr = route.gateway
                    val gwStr = addr?.hostAddress
                    if (!gwStr.isNullOrBlank() && gwStr.split(".").size == 4 && !gwStr.startsWith("0.")) {
                        gatewayIp = gwStr.toString()
                    }
                }
            } else {
                cm?.allNetworks?.forEach { net ->
                    val c = cm.getNetworkCapabilities(net)
                    if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                        wifiConnected = true
                        val props = cm.getLinkProperties(net)
                        props?.routes?.forEach { route ->
                            val addr = route.gateway
                            val gwStr = addr?.hostAddress
                            if (!gwStr.isNullOrBlank() && gwStr.split(".").size == 4 && !gwStr.startsWith("0.")) {
                                gatewayIp = gwStr.toString()
                            }
                        }
                    }
                }
            }
        } catch (_: Exception) {}

        val checkHost = gatewayIp.ifEmpty { targetHost }
        val p80 = checkTcpPortReachable(checkHost, 80, 3200)
        val p443 = checkTcpPortReachable(checkHost, 443, 3200)

        val summary = buildString {
            append("WiFi Connected: ").append(wifiConnected)
            append(", Gateway: ").append(checkHost)
            append(", Port 80: ").append(if (p80) "OPEN" else "CLOSED/TIMEOUT")
            append(", Port 443: ").append(if (p443) "OPEN" else "CLOSED/TIMEOUT")
        }
        return WifiPreflightResult(wifiConnected, checkHost, p80, p443, summary)
    }

    private fun checkTcpPortReachable(host: String, port: Int, timeoutMs: Int): Boolean {
        var socket: Socket? = null
        return try {
            socket = Socket()
            socket.connect(InetSocketAddress(host, port), timeoutMs)
            true
        } catch (_: Exception) {
            false
        } finally {
            try { socket?.close() } catch (_: Exception) {}
        }
    }

    private fun loadUrlInEngineWebView(
        url: String,
        waitAfterLoadMs: Long = 600L,
        timeoutMs: Long = 25000L
    ): Boolean {
        val wv = engineWebView ?: return false
        if (Looper.myLooper() == Looper.getMainLooper()) return false
        bindWebViewToWifiNetwork(wv)
        val loadLatch = CountDownLatch(1)
        engineLastLoadError = null
        synchronized(engineEventLog) { engineEventLog.setLength(0) }
        val pathOnly = try { Uri.parse(url).path ?: "" } catch (_: Exception) { "" }
        engineTargetUrlPrefix = if (pathOnly.length > 1) pathOnly else ""
        enginePageLatch = loadLatch

        runOnUiThread {
            wv.loadUrl(url)
        }
        val loaded = loadLatch.await(timeoutMs, TimeUnit.MILLISECONDS)
        if (waitAfterLoadMs > 0) {
            try { Thread.sleep(waitAfterLoadMs) } catch (_: InterruptedException) {}
        }
        syncWebViewCookiesBack()
        return loaded && engineLastLoadError == null
    }

    private fun evalJsInEngineWebView(js: String, timeoutMs: Long = 3500L): String? {
        val wv = engineWebView ?: return null
        if (Looper.myLooper() == Looper.getMainLooper()) return null
        val jsLatch = CountDownLatch(1)
        var jsResult: String? = null
        runOnUiThread {
            wv.evaluateJavascript(js) { res ->
                jsResult = decodeEvaluatedJsString(res)
                jsLatch.countDown()
            }
        }
        jsLatch.await(timeoutMs, TimeUnit.MILLISECONDS)
        return jsResult
    }

    private fun ensureEngineOnRouterOrigin(schemeOverride: String? = null) {
        val scheme = schemeOverride ?: routerScheme
        val expectedBase = "$scheme://$routerHost"
        if (!engineCurrentUrl.startsWith(expectedBase, ignoreCase = true)) {
            loadUrlInEngineWebView("$expectedBase/", 300L, 6000L)
        }
    }

    private fun runPageInEngineWebView(
        path: String,
        jsAfterLoad: String,
        waitAfterLoadMs: Long = 550L,
        timeoutMs: Long = 5500L
    ): String? {
        if (Looper.myLooper() == Looper.getMainLooper()) return null
        val safePath = if (path.startsWith("/")) path else "/$path"
        val fullUrl = "$routerScheme://$routerHost$safePath"
        synchronized(engineLock) {
            if (!loadUrlInEngineWebView(fullUrl, waitAfterLoadMs, timeoutMs)) return null
            val res = evalJsInEngineWebView(jsAfterLoad, 3500L)
            syncWebViewCookiesBack()
            return res
        }
    }

    private fun decodeEvaluatedJsString(raw: String?): String? {
        if (raw == null || raw == "null") return null
        return try {
            if (raw.startsWith("\"") && raw.endsWith("\"")) {
                JSONObject("{\"v\":$raw}").optString("v", "")
            } else {
                raw
            }
        } catch (_: Exception) {
            raw
        }
    }

    private fun setupActions() {
        findViewById<Button>(R.id.btnBackToApp).setOnClickListener {
            rawRouterContainer.visibility = View.GONE
            appWebView.visibility = View.VISIBLE
            setDarkStatusBar(false)
        }
        findViewById<Button>(R.id.btnRawRefresh).setOnClickListener {
            rawRouterWebView.reload()
        }
    }

    private fun showRawRouter(path: String) {
        val safePath = if (path.startsWith("/")) path else "/$path"
        rawAutoFilled = false
        txtRawTitle.text = routerHost
        appWebView.visibility = View.GONE
        rawRouterContainer.visibility = View.VISIBLE
        setDarkStatusBar(true)
        try { CookieManager.getInstance().flush() } catch (_: Exception) {}
        rawRouterWebView.loadUrl("$routerScheme://$routerHost$safePath")
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (rawRouterContainer.visibility == View.VISIBLE) {
                    if (rawRouterWebView.canGoBack()) {
                        rawRouterWebView.goBack()
                    } else {
                        rawRouterContainer.visibility = View.GONE
                        appWebView.visibility = View.VISIBLE
                        setDarkStatusBar(false)
                    }
                } else if (appWebView.canGoBack()) {
                    appWebView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    private fun normalizeHost(raw: String): String {
        val cleaned = raw.trim()
            .removePrefix("http://")
            .removePrefix("https://")
            .trimEnd('/')
        return if (cleaned.isEmpty()) "192.168.1.1" else cleaned
    }

    private fun isPrivateLanHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val h = host.lowercase()
        val cfg = routerHost.substringBefore(':').lowercase()
        if (h == cfg) return true
        if (h.startsWith("192.168.") || h.startsWith("10.")) return true
        val match = Regex("""^172\.(\d{1,3})\.""").find(h) ?: return false
        val octet = match.groupValues[1].toIntOrNull() ?: return false
        return octet in 16..31
    }

    private fun buildCookieHeader(): String =
        cookieJar.entries.joinToString("; ") { "${it.key}=${it.value}" }

    private data class HttpResponseMeta(
        val code: Int,
        val body: String,
        val location: String?,
        val setCookies: List<String>
    )

    private fun routerRequestWithMeta(
        path: String,
        method: String = "GET",
        formBody: String? = null,
        schemeOverride: String? = null,
        refererPath: String? = null,
        connectTimeoutMs: Int = 4500,
        readTimeoutMs: Int = 7000
    ): HttpResponseMeta {
        val scheme = schemeOverride ?: routerScheme
        val relPath = if (path.startsWith("http", true)) {
            val u = Uri.parse(path)
            val q = u.encodedQuery
            (u.encodedPath ?: "/") + if (!q.isNullOrEmpty()) "?$q" else ""
        } else if (path.startsWith("/")) {
            path
        } else {
            "/$path"
        }
        val fullUrl = "$scheme://$routerHost$relPath"
        val totalTimeoutMs = (connectTimeoutMs + readTimeoutMs).coerceIn(3000, 12000).toLong()

        var code = 0
        var text = ""
        var finalUrl = ""
        var fetchErr = ""

        synchronized(engineLock) {
            ensureEngineOnRouterOrigin(scheme)
            val resKey = "__weReq_${System.nanoTime()}"
            val urlLiteral = JSONObject.quote(relPath)
            val methodLiteral = JSONObject.quote(method.uppercase())
            val bodyLiteral = if (method.equals("POST", true) && formBody != null) JSONObject.quote(formBody) else "null"
            val asyncJs = """
                (function() {
                  window['$resKey'] = null;
                  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                  var tm = setTimeout(function() { if (ctrl) ctrl.abort(); }, ${totalTimeoutMs - 400});
                  var opts = {
                    method: $methodLiteral,
                    credentials: 'include'
                  };
                  if (ctrl) opts.signal = ctrl.signal;
                  if ($bodyLiteral !== null) {
                    opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
                    opts.body = $bodyLiteral;
                  }
                  fetch($urlLiteral, opts).then(function(r) {
                    return r.text().then(function(t) {
                      clearTimeout(tm);
                      window['$resKey'] = JSON.stringify({ code: r.status, url: r.url || '', redirected: !!r.redirected, body: t });
                    });
                  }).catch(function(e) {
                    clearTimeout(tm);
                    window['$resKey'] = JSON.stringify({ code: 0, url: '', redirected: false, body: '', error: (e && e.message) ? e.message : 'fetch_error' });
                  });
                  return 'STARTED';
                })();
            """.trimIndent()

            evalJsInEngineWebView(asyncJs, 2000L)
            val deadline = System.currentTimeMillis() + totalTimeoutMs
            var rawJson: String? = null
            while (System.currentTimeMillis() < deadline) {
                val polled = evalJsInEngineWebView(
                    "(function(){ var v = window['$resKey']; if (v) { try { delete window['$resKey']; } catch(e){} } return v || ''; })()",
                    1500L
                )
                if (!polled.isNullOrEmpty()) {
                    rawJson = polled
                    break
                }
                try { Thread.sleep(90L) } catch (_: InterruptedException) { break }
            }
            if (rawJson.isNullOrEmpty()) {
                evalJsInEngineWebView("try { delete window['$resKey']; } catch(e){}", 1000L)
                fetchErr = "WEBVIEW_FETCH_TIMEOUT"
            } else {
                try {
                    val obj = JSONObject(rawJson)
                    code = obj.optInt("code", 0)
                    text = obj.optString("body", "")
                    finalUrl = obj.optString("url", "")
                    fetchErr = obj.optString("error", "")
                } catch (_: Exception) {
                    fetchErr = "INVALID_JSON"
                }
            }
            syncWebViewCookiesBack()
            try { CookieManager.getInstance().flush() } catch (_: Exception) {}
        }

        if (code == 0 && fetchErr.isNotEmpty()) {
            throw java.io.IOException("WebView fetch failed: $fetchErr")
        }

        val location = if (finalUrl.isNotEmpty() && !finalUrl.endsWith(relPath)) finalUrl else null
        val ts = nowTimeStr()
        val safeBody = sanitizeDebugBody(formBody)
        val trimmedResp = text.take(4500)
        lastHttpMethod = method
        lastHttpUrl = fullUrl
        lastHttpBody = safeBody
        lastHttpCode = code
        lastHttpResponse = trimmedResp
        lastHttpTime = ts

        if (method.equals("POST", ignoreCase = true)) {
            lastPostMethod = method
            lastPostUrl = fullUrl
            lastPostBody = safeBody
            lastPostCode = code
            lastPostResponse = trimmedResp
            lastPostTime = ts
        }

        val hasErrInBody = bodyHasHuaweiError(text) != null
        if (code >= 400 || (method.equals("POST", ignoreCase = true) && hasErrInBody)) {
            lastFailedMethod = method
            lastFailedUrl = fullUrl
            lastFailedBody = safeBody
            lastFailedCode = code
            lastFailedResponse = trimmedResp
            lastFailedTime = ts
        }
        return HttpResponseMeta(code, text, location, emptyList())
    }

    private fun routerRequest(
        path: String,
        method: String = "GET",
        formBody: String? = null,
        schemeOverride: String? = null,
        refererPath: String? = null,
        connectTimeoutMs: Int = 4500,
        readTimeoutMs: Int = 7000
    ): Pair<Int, String> {
        val meta = routerRequestWithMeta(
            path = path,
            method = method,
            formBody = formBody,
            schemeOverride = schemeOverride,
            refererPath = refererPath,
            connectTimeoutMs = connectTimeoutMs,
            readTimeoutMs = readTimeoutMs
        )
        return Pair(meta.code, meta.body)
    }

    private fun extractOntToken(html: String): String {
        val patterns = listOf(
            Regex("""id=["']hwonttoken["'][^>]*value=["']([^"']+)["']""", RegexOption.IGNORE_CASE),
            Regex("""value=["']([^"']+)["'][^>]*id=["']hwonttoken["']""", RegexOption.IGNORE_CASE),
            Regex("""name=["'](?:onttoken|x\.X_HW_Token)["'][^>]*value=["']([^"']+)["']""", RegexOption.IGNORE_CASE),
            Regex("""value=["']([^"']+)["'][^>]*name=["'](?:onttoken|x\.X_HW_Token)["']""", RegexOption.IGNORE_CASE),
            Regex("""(?:var|let|const)\s+(?:onttoken|hwonttoken|randtoken|token)\s*=\s*["']([0-9a-fA-F]{16,128})["']""", RegexOption.IGNORE_CASE),
            Regex("""["']?x\.X_HW_Token["']?\s*[,:=]\s*["']([0-9a-fA-F]{16,128})["']""", RegexOption.IGNORE_CASE)
        )
        for (p in patterns) {
            val m = p.find(html)
            if (m != null && m.groupValues[1].isNotBlank()) return m.groupValues[1].trim()
        }
        return ""
    }

    private fun fetchRouterRandTokens(refererPath: String = "/index.asp"): List<String> {
        val out = linkedSetOf<String>()
        val ref = if (refererPath.startsWith("/")) refererPath else "/$refererPath"
        val attempts = listOf(
            Pair("/html/ssmp/common/GetRandToken.asp", "POST"),
            Pair("/html/ssmp/common/GetRandToken.asp", "GET"),
            Pair("/asp/GetRandCount.asp", "GET"),
            Pair("/asp/GetRandCount.asp", "POST")
        )
        for ((endpoint, m) in attempts) {
            try {
                val (code, body) = routerRequest(
                    endpoint,
                    m,
                    if (m == "POST") "" else null,
                    null,
                    ref,
                    3000,
                    4000
                )
                if (code in 200..299 && !containsWindowLocation(body)) {
                    val cleaned = body.replace("\uFEFF", "").trim()
                    if (cleaned.matches(Regex("""^[0-9a-fA-F]{16,128}$"""))) {
                        out.add(cleaned)
                    } else {
                        val embedded = extractOntToken(cleaned)
                        if (embedded.isNotEmpty()) out.add(embedded)
                    }
                }
            } catch (_: Exception) {
            }
        }
        return out.toList()
    }

    private fun buildCandidateTokens(pagePath: String, cachedHtml: String = ""): List<String> {
        val tokens = linkedSetOf<String>()
        // 1. Freshly reload pagePath so we get an unconsumed hwonttoken when possible
        try {
            val (_, freshHtml) = routerRequest(pagePath, "GET", null, null, "/index.asp", 3500, 5000)
            val fromFresh = extractOntToken(freshHtml)
            if (fromFresh.isNotEmpty()) tokens.add(fromFresh)
        } catch (_: Exception) {
        }
        // 2. From cached page HTML
        val fromCached = extractOntToken(cachedHtml)
        if (fromCached.isNotEmpty()) tokens.add(fromCached)
        // 3. Same endpoints Huawei UI calls dynamically (GetRandToken.asp & GetRandCount.asp)
        for (rt in fetchRouterRandTokens(pagePath)) {
            tokens.add(rt)
        }
        // 4. Token embedded in login response / /index.asp
        if (sessionEmbeddedToken.isNotEmpty()) {
            tokens.add(sessionEmbeddedToken)
        }
        return tokens.toList()
    }

    private fun fetchFreshToken(pagePath: String, cachedHtml: String = ""): String {
        val fromCached = extractOntToken(cachedHtml)
        if (fromCached.isNotEmpty()) return fromCached
        return buildCandidateTokens(pagePath, cachedHtml).firstOrNull() ?: ""
    }

    private fun formatMacVariants(normalizedColonMac: String): List<String> {
        val colonUpper = normalizedColonMac.trim().uppercase().replace("-", ":")
        val dashUpper = colonUpper.replace(":", "-")
        // Huawei DN8245V-56 uses uppercase with colons or dashes depending on firmware page
        return listOf(dashUpper, colonUpper).distinct()
    }

    private data class WlanFilterFormMeta(
        val addAction: String,
        val setAction: String,
        val delAction: String,
        val ssidOptions: List<String>,
        val templateIds: List<String>,
        val hasDeviceNameField: Boolean,
        val addParamsSummary: String,
        val addFormParams: List<Pair<String, String>>,
        val jsSnippet: String,
        val inputsSummary: List<String>,
        val selectsSummary: List<String>
    )

    private fun extractJsFunctionBlock(html: String, fnName: String): String {
        val m = Regex("""function\s+$fnName\s*\([^)]*\)\s*\{""").find(html) ?: return ""
        var depth = 0
        var started = false
        val startIdx = m.range.first
        var endIdx = html.length
        for (i in m.range.last until html.length) {
            val ch = html[i]
            if (ch == '{') {
                depth++
                started = true
            } else if (ch == '}') {
                depth--
                if (started && depth <= 0) {
                    endIdx = i + 1
                    break
                }
            }
        }
        return html.substring(startIdx, minOf(endIdx, startIdx + 2200)).trim()
    }

    private fun parseWlanFilterFormMeta(html: String): WlanFilterFormMeta {
        fun resolveAction(raw: String): String {
            val clean = raw.trim().replace("'", "").replace("\"", "").replace("+", "").trimStart('/')
            return when {
                clean.startsWith("http", true) -> clean
                clean.startsWith("html/", true) -> "/$clean"
                clean.contains("/") -> "/$clean"
                else -> "/html/bbsp/wlanmacfilter/$clean"
            }
        }

        val addActionMatch = Regex(
            """['"]([^'"]*add\.cgi\?[^'"]+)['"]""",
            RegexOption.IGNORE_CASE
        ).find(html)
        val addAction = addActionMatch?.groupValues?.get(1)?.let { resolveAction(it) }
            ?: "/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp"

        val setActionMatch = Regex(
            """['"]([^'"]*set\.cgi\?[^'"]+)['"]""",
            RegexOption.IGNORE_CASE
        ).find(html)
        val setAction = setActionMatch?.groupValues?.get(1)?.let { resolveAction(it) }
            ?: "/html/bbsp/wlanmacfilter/set.cgi?x=InternetGatewayDevice.X_HW_Security&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp"

        val delActionMatch = Regex(
            """['"]([^'"]*del\.cgi\?[^'"]+)['"]""",
            RegexOption.IGNORE_CASE
        ).find(html)
        val delAction = delActionMatch?.groupValues?.get(1)?.let { resolveAction(it) }
            ?: "/html/bbsp/wlanmacfilter/del.cgi?RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp"

        // Extract <select> controls & their <option> values
        val ssidOpts = linkedSetOf<String>()
        val templateOpts = linkedSetOf<String>()
        val selectsSummary = mutableListOf<String>()

        val selectRegex = Regex("""<select\b([^>]*)>([\s\S]*?)</select>""", RegexOption.IGNORE_CASE)
        val optRegex = Regex("""<option[^>]*\bvalue=["']([^"']*)["'][^>]*>([^<]*)""", RegexOption.IGNORE_CASE)
        for (sm in selectRegex.findAll(html)) {
            val attrs = sm.groupValues[1]
            val body = sm.groupValues[2]
            val idMatch = Regex("""\b(?:id|name)=["']([^"']+)["']""", RegexOption.IGNORE_CASE).find(attrs)?.groupValues?.get(1) ?: "select"
            val optPairs = optRegex.findAll(body).map {
                val v = it.groupValues[1].trim()
                val lbl = it.groupValues[2].trim()
                if (lbl.isNotEmpty() && lbl != v) "$v ($lbl)" else v
            }.filter { it.isNotEmpty() }.toList()
            if (optPairs.isNotEmpty()) {
                selectsSummary.add("$idMatch: ${optPairs.joinToString(", ")}")
            }
            val values = optRegex.findAll(body).map { it.groupValues[1].trim() }.filter { it.isNotEmpty() }.toList()
            if (attrs.contains("ssid", ignoreCase = true)) {
                ssidOpts.addAll(values)
            } else if (attrs.contains("template", ignoreCase = true)) {
                templateOpts.addAll(values)
            }
        }
        if (ssidOpts.isEmpty()) {
            val ctorSsid = Regex("""["'](SSID[-]?\d+)["']""", RegexOption.IGNORE_CASE)
            for (m in ctorSsid.findAll(html)) {
                val s = m.groupValues[1].uppercase()
                if (s == "SSID1" || s == "SSID5" || s == "SSID-1" || s == "SSID-5") ssidOpts.add(s)
            }
        }
        if (ssidOpts.isEmpty()) {
            ssidOpts.add("SSID1")
            ssidOpts.add("SSID5")
        }

        // Extract exact AddSubmitParam / Submit / CheckForm JS functions
        val fnBlocks = listOf("AddSubmitParam", "Submit", "CheckForm", "OnApplyButtonClick", "clickAdd")
            .mapNotNull { fn ->
                val block = extractJsFunctionBlock(html, fn)
                if (block.isNotEmpty()) block else null
            }
        val addLines = html.lines()
            .filter {
                it.contains("add.cgi", true) ||
                    it.contains("setAction(", true) ||
                    it.contains("addParameter(", true) ||
                    it.contains("WLANMacFilter", true)
            }
            .take(40)
            .joinToString("\n") { it.trim() }
        val jsSnippet = if (fnBlocks.isNotEmpty()) {
            fnBlocks.joinToString("\n\n")
        } else {
            addLines
        }.take(3800)

        // Parse ordered addParameter(key, expr) inside AddSubmitParam first, else whole HTML
        val addParamSource = extractJsFunctionBlock(html, "AddSubmitParam").ifEmpty { html }
        val addFormParams = mutableListOf<Pair<String, String>>()
        val addParams = linkedSetOf<String>()
        val paramPairRegex = Regex("""\.addParameter\(\s*['"]([^'"]+)['"]\s*,\s*([^)]+)\)""", RegexOption.IGNORE_CASE)
        for (pm in paramPairRegex.findAll(addParamSource)) {
            val k = pm.groupValues[1].trim()
            val expr = pm.groupValues[2].trim()
            addParams.add(k)
            addFormParams.add(Pair(k, expr))
        }
        for (pm in paramPairRegex.findAll(html)) {
            addParams.add(pm.groupValues[1].trim())
        }

        val inputsSummary = mutableListOf<String>()
        val inputRegex = Regex("""<input\b([^>]+)>""", RegexOption.IGNORE_CASE)
        for (im in inputRegex.findAll(html)) {
            val attrs = im.groupValues[1]
            val nm = Regex("""\bname=["']([^"']+)["']""", RegexOption.IGNORE_CASE).find(attrs)?.groupValues?.get(1) ?: ""
            val id = Regex("""\bid=["']([^"']+)["']""", RegexOption.IGNORE_CASE).find(attrs)?.groupValues?.get(1) ?: ""
            val tp = Regex("""\btype=["']([^"']+)["']""", RegexOption.IGNORE_CASE).find(attrs)?.groupValues?.get(1) ?: "text"
            val vl = Regex("""\bvalue=["']([^"']*)["']""", RegexOption.IGNORE_CASE).find(attrs)?.groupValues?.get(1) ?: ""
            if (nm.isNotEmpty() || id.isNotEmpty()) {
                val label = listOfNotNull(
                    nm.takeIf { it.isNotEmpty() }?.let { "name=$it" },
                    id.takeIf { it.isNotEmpty() && it != nm }?.let { "id=$it" },
                    "type=$tp",
                    vl.takeIf { it.isNotEmpty() && it.length < 40 && !nm.contains("token", true) }?.let { "val=$it" }
                ).joinToString(" ")
                inputsSummary.add(label)
            }
            if (nm.contains("Template", true) || nm.contains("SSID", true) || nm.contains("MAC", true)) {
                addParams.add(nm)
            }
        }

        val tplMatch = Regex("""TemplateID["']?\s*[:=,]\s*["']?([^"'\s,);&]+)""", RegexOption.IGNORE_CASE).find(html)
        if (tplMatch != null && tplMatch.groupValues[1].isNotBlank()) {
            templateOpts.add(tplMatch.groupValues[1].trim())
        }

        return WlanFilterFormMeta(
            addAction = addAction,
            setAction = setAction,
            delAction = delAction,
            ssidOptions = ssidOpts.toList(),
            templateIds = templateOpts.toList(),
            hasDeviceNameField = addParams.any { it.contains("DeviceName", true) },
            addParamsSummary = addParams.joinToString(","),
            addFormParams = addFormParams,
            jsSnippet = jsSnippet,
            inputsSummary = inputsSummary.distinct().take(30),
            selectsSummary = selectsSummary
        )
    }

    private fun macExistsInFilterHtml(html: String, normalizedMac: String): Boolean {
        val targetColon = normalizedMac.uppercase().replace("-", ":")
        val targetDash = targetColon.replace(":", "-")
        val upperHtml = html.uppercase()
        if (!upperHtml.contains(targetColon) && !upperHtml.contains(targetDash)) return false
        val rowRegex = Regex("""new\s+(?:stMacFilter\w*|MacFilterInfo\w*|WLANMacFilter\w*)\(([\s\S]*?)\)""")
        for (m in rowRegex.findAll(html)) {
            val u = m.groupValues[1].uppercase().replace("-", ":")
            if (u.contains(targetColon)) return true
        }
        return false
    }

    private fun findFilterDomainsForMac(html: String, normalizedMac: String): List<String> {
        val targetColon = normalizedMac.uppercase().replace("-", ":")
        val domains = linkedSetOf<String>()
        val rowRegex = Regex("""new\s+(?:stMacFilter\w*|MacFilterInfo\w*|WLANMacFilter\w*)\(([\s\S]*?)\)""")
        for (m in rowRegex.findAll(html)) {
            val content = m.groupValues[1]
            if (content.uppercase().replace("-", ":").contains(targetColon)) {
                val firstArg = Regex("""["'](InternetGatewayDevice\.[^"']+)["']""")
                    .find(content)?.groupValues?.get(1)
                    ?: Regex("""["']([^"']+)["']""").find(content)?.groupValues?.get(1)
                if (!firstArg.isNullOrBlank()) domains.add(firstArg)
            }
        }
        return domains.toList()
    }

    private fun parseFilterPolicyFromHtml(html: String): String {
        val enabledMatch = Regex(
            """(?:WlanMacFilterRight|EnableMacFilter|MacfilterRight|MacFilterRight)["']?\s*[:=]\s*["']?([01])""",
            RegexOption.IGNORE_CASE
        ).find(html)
        val policyMatch = Regex(
            """(?:MacFilterPolicy|WlanMacFilterPolicy|FilterMode)["']?\s*[:=]\s*["']?([01])""",
            RegexOption.IGNORE_CASE
        ).find(html)
        if (enabledMatch != null || policyMatch != null) {
            return when {
                enabledMatch?.groupValues?.get(1) == "0" -> "off"
                policyMatch?.groupValues?.get(1) == "1" -> "whitelist"
                policyMatch?.groupValues?.get(1) == "0" -> "blacklist"
                enabledMatch?.groupValues?.get(1) == "1" -> "blacklist"
                else -> ""
            }
        }
        val cfgCtor = Regex("""new\s+(?:stMacFilterConfig|MacFilterConfig|stWlanMacFilterRight)\(([\s\S]*?)\)""")
            .find(html)?.groupValues?.get(1)
        if (cfgCtor != null) {
            val nums = Regex("""["']([01])["']""").findAll(cfgCtor).map { it.groupValues[1] }.toList()
            if (nums.isNotEmpty()) {
                if (nums[0] == "0") return "off"
                if (nums.size >= 2) return if (nums[1] == "1") "whitelist" else "blacklist"
            }
        }
        return ""
    }

    private fun bodyHasHuaweiError(body: String): String? {
        val hexMatch = Regex("""\b(0x[0-9a-fA-F]{5,8})\b""").find(body)
        if (hexMatch != null) {
            val code = hexMatch.groupValues[1].lowercase()
            if (code != "0x00000" && code != "0x000000" && code != "0x0000000" && code != "0x00000000") {
                return hexMatch.groupValues[1]
            }
        }
        val errMatch = Regex("""ErrCode["']?\s*[:=]\s*["']?([^"'\s,}]+)""", RegexOption.IGNORE_CASE).find(body)
        if (errMatch != null) {
            val v = errMatch.groupValues[1].trim()
            if (v.isNotEmpty() && v != "0" && !v.equals("0x0", ignoreCase = true) && !v.equals("null", ignoreCase = true)) {
                return "ErrCode=$v"
            }
        }
        if (Regex("""id=["']txt_Password["']|name=["']PassWord["']""", RegexOption.IGNORE_CASE).containsMatchIn(body)) {
            return "session_expired"
        }
        return null
    }

    private fun detectAccountPrivilege(): Pair<String, Boolean> {
        val cookieStr = buildCookieHeader()
        val privMatch = Regex("""Privilege[=:]\s*([^;:\s]+)""", RegexOption.IGNORE_CASE).find(cookieStr)
        val cookiePriv = privMatch?.groupValues?.get(1)?.trim() ?: ""

        val infoPaths = listOf(
            "/index.asp",
            "/frame.asp",
            "/CustomApp/mainpage.asp",
            "/html/ssmp/common/getCurUserInfo.asp",
            "/html/ssmp/accoutcfg/account.asp",
            "/html/ssmp/accoutcfg/accountadmin.asp",
            "/html/ssmp/usercfg/usercfg.asp"
        )
        var rawLevel = ""
        var curUserType = ""
        for (p in infoPaths) {
            try {
                val (c, html) = routerRequest(p, "GET", null, routerScheme, "/index.asp", 2500, 3500)
                if (c !in 200..299 || html.isBlank()) continue
                if (sessionEmbeddedToken.isEmpty()) {
                    val tk = extractOntToken(html)
                    if (tk.isNotEmpty()) sessionEmbeddedToken = tk
                }
                if (curUserType.isEmpty()) {
                    val ct = Regex("""(?:curUserType|sysUserType|CUserLevel|UserLevel|Privilege)["']?\s*[:=]\s*["']?([A-Za-z0-9_-]+)""", RegexOption.IGNORE_CASE)
                        .find(html)?.groupValues?.get(1)
                    if (!ct.isNullOrBlank()) curUserType = ct.trim()
                }
                if (rawLevel.isEmpty()) {
                    val stUser = Regex("""new\s+(?:stUserInfo|UserInfo)\(([\s\S]*?)\)""").find(html)?.groupValues?.get(1)
                    if (stUser != null) {
                        rawLevel = stUser.take(120)
                    }
                }
            } catch (_: Exception) {
            }
        }

        // Huawei EchoLife / DN8245V convention:
        // curUserType = "0" or "2" -> SuperAdmin (telecomadmin)
        // curUserType = "1" -> ISP standard `admin` / normal user (cannot run protected commands!)
        // Cookie Privilege: "Admin" / "2" / "0" vs "Normal" / "User" / "Guest"
        val combined = listOfNotNull(
            cookiePriv.takeIf { it.isNotEmpty() }?.let { "Privilege=$it" },
            curUserType.takeIf { it.isNotEmpty() }?.let { "curUserType=$it" }
        ).joinToString(", ")

        val isRestricted = when {
            curUserType == "1" || curUserType.equals("normal", true) || curUserType.equals("user", true) -> true
            cookiePriv.equals("user", true) || cookiePriv.equals("normal", true) || cookiePriv.equals("guest", true) -> true
            else -> false
        }
        val isSuperOrFullAdmin = when {
            curUserType == "0" || curUserType.equals("admin", true) || curUserType.equals("superadmin", true) -> true
            cookiePriv.equals("admin", true) || cookiePriv.equals("super", true) -> true
            else -> false
        }

        val isAdmin = !isRestricted

        val label = when {
            isRestricted -> "حساب محدود الصلاحيات ($combined)"
            !isAdmin -> if (combined.isNotEmpty()) "صلاحيات جزئية ($combined)" else "حساب مستخدم عادي"
            else -> if (combined.isNotEmpty()) "مدير ($combined)" else "Admin"
        }
        return Pair(label, isAdmin)
    }

    private fun ensureMenuDiscovered() {
        if (discoveredMenuPaths.isNotEmpty()) return
        val seeds = listOf(
            "/index.asp",
            "/frame.asp",
            "/CustomApp/mainpage.asp",
            "/html/ssmp/common/getMenuInfo.asp",
            "/html/ssmp/common/getMenu.asp"
        )
        val aspRegex = Regex("""["']/?((?:html|asp|CustomApp)/[^"'\s]+\.asp|api/[^"'\s]+)["']""", RegexOption.IGNORE_CASE)
        val scriptRegex = Regex("""<script[^>]*\bsrc=["']([^"']+)["']""", RegexOption.IGNORE_CASE)
        val extraFiles = linkedSetOf<String>()

        for (seed in seeds) {
            try {
                val (code, body) = routerRequest(seed, "GET", null, routerScheme, "/index.asp", 2500, 3500)
                if (code !in 200..299 || body.isBlank()) continue
                for (m in aspRegex.findAll(body)) {
                    val p = "/" + m.groupValues[1].trimStart('/')
                    discoveredMenuPaths.add(p)
                }
                for (sm in scriptRegex.findAll(body)) {
                    val sp = sm.groupValues[1].trim()
                    if (!sp.contains("jquery", true) && !sp.contains("bootstrap", true) && sp.length < 100) {
                        val norm = if (sp.startsWith("/")) sp else "/$sp"
                        if (norm.contains("menu", true) || norm.contains("frame", true) || norm.contains("main", true)) {
                            extraFiles.add(norm)
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }
        for (ef in extraFiles.take(8)) {
            try {
                val (code, body) = routerRequest(ef, "GET", null, routerScheme, "/index.asp", 2500, 3500)
                if (code !in 200..299 || body.isBlank()) continue
                for (m in aspRegex.findAll(body)) {
                    discoveredMenuPaths.add("/" + m.groupValues[1].trimStart('/'))
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun performCleanLogout(scheme: String = routerScheme): String {
        val log = StringBuilder()
        if (engineCurrentUrl.startsWith("$scheme://$routerHost", ignoreCase = true)) {
            val logoutToken = try {
                val (_, tkRaw) = routerRequest("/asp/GetRandCount.asp", "GET", null, scheme, "/", 1200, 1500)
                val cleaned = tkRaw.replace("\uFEFF", "").trim()
                if (cleaned.matches(Regex("""^[0-9a-fA-F]{16,128}$"""))) cleaned else sessionEmbeddedToken
            } catch (_: Exception) {
                sessionEmbeddedToken
            }
            val tkParam = if (logoutToken.isNotEmpty()) {
                "x.X_HW_Token=${URLEncoder.encode(logoutToken, "UTF-8")}"
            } else {
                ""
            }
            val logoutCalls = listOf(
                Triple("/logout.cgi", "POST", tkParam),
                Triple("/asp/Logout.asp", "POST", tkParam),
                Triple("/logout.cgi", "GET", null)
            )
            for ((ep, method, body) in logoutCalls) {
                try {
                    val meta = routerRequestWithMeta(ep, method, body, scheme, "/index.asp", 1200, 1500)
                    log.append(method).append(" ").append(ep).append(" -> ").append(meta.code).append("\n")
                    if (meta.code in 200..399) break
                } catch (_: Exception) {
                }
            }
        }
        cookieJar.clear()
        engineCurrentUrl = ""
        rawAutoFilled = false
        val clearLatch = CountDownLatch(1)
        runOnUiThread {
            try {
                val cm = CookieManager.getInstance()
                cm.removeAllCookies { clearLatch.countDown() }
                cm.flush()
            } catch (_: Exception) {
                clearLatch.countDown()
            }
        }
        try { clearLatch.await(800L, TimeUnit.MILLISECONDS) } catch (_: InterruptedException) {}
        return log.toString()
    }

    private fun isAnotherAdminSessionError(errText: String, body: String, location: String?): Boolean {
        val combined = "$errText\n${location ?: ""}\n$body"
        return Regex(
            """already\s*log|another\s*(?:user|admin)|other\s*user|has\s*logged|too\s*many\s*(?:users|sessions|login)|session\s*(?:exist|active|full|busy|occupied)|(?:user|admin)\s*is\s*(?:online|logged)|0xf7205001|LoginTimes\s*[:=]\s*["']?-\d""",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(combined)
    }

    private fun hasActiveSidCookie(): Boolean {
        syncWebViewCookiesBack()
        return cookieJar.keys.any {
            it.equals("sid", ignoreCase = true) ||
                (it.contains("sid", ignoreCase = true) && !cookieJar[it].isNullOrBlank())
        }
    }

    private fun containsWindowLocation(body: String): Boolean =
        body.contains("window.location", ignoreCase = true)

    private fun performWebViewLogin(
        scheme: String,
        username: String,
        password: String,
        tracePrefix: String = ""
    ): Triple<Boolean, String, String> {
        val trace = StringBuilder(tracePrefix)
        routerScheme = scheme

        val preflight = runWifiPreflightCheck(routerHost)
        trace.append("PREFLIGHT -> ").append(preflight.summary).append("\n")
        val effectiveHost = preflight.gatewayIp.ifEmpty { routerHost }

        val rootUrl = "$scheme://$routerHost/"
        var succeeded = false
        var errText = ""
        var finalHref = rootUrl
        var loginFormFound = false
        var verificationRequired = false
        var submitTargetMissing = false

        synchronized(engineLock) {
            for (attempt in 1..2) {
                lastEngineJsAlert = ""
                val loaded = loadUrlInEngineWebView(rootUrl, 800L, 25000L)
                val loadErr = engineLastLoadError
                val evLog = synchronized(engineEventLog) { engineEventLog.toString() }
                trace.append("LOAD ").append(rootUrl).append(" (try ").append(attempt).append(") -> ")
                    .append(if (loaded) "OK" else "ERR(${loadErr ?: "timeout"})")
                    .append(" url=").append(engineCurrentUrl)
                    .append(" events=[").append(evLog).append("]\n")

                val domSnap = evalJsInEngineWebView(
                    "(function(){ return JSON.stringify({ rs: document.readyState || '', len: document.documentElement ? document.documentElement.outerHTML.length : 0, frames: window.frames ? window.frames.length : 0, head: (document.documentElement ? document.documentElement.outerHTML : '').slice(0, 500) }); })()",
                    2000L
                ) ?: ""
                val snapObj = try { JSONObject(domSnap) } catch (_: Exception) { null }
                val readyState = snapObj?.optString("rs", "") ?: ""
                val htmlLen = snapObj?.optInt("len", 0) ?: 0
                val framesCount = snapObj?.optInt("frames", 0) ?: 0
                val htmlHead = snapObj?.optString("head", "") ?: ""
                trace.append("DOM readyState=").append(readyState)
                    .append(" htmlLen=").append(htmlLen)
                    .append(" frames=").append(framesCount).append("\n")

                if (loadErr != null || (!loaded && htmlLen < 50)) {
                    val reason = loadErr ?: "WebView load timeout ($evLog)"
                    lastLoginMethod = "WEBVIEW"
                    lastLoginUrl = rootUrl
                    lastLoginBody = "UserName=${URLEncoder.encode(username, "UTF-8")}&PassWord=<webview-form>"
                    lastLoginCode = 0
                    lastLoginResponse = "WebView Load Error: $reason\nPreflight: ${preflight.summary}\n$htmlHead"
                    lastLoginTime = nowTimeStr()
                    lastLoginTrace = trace.toString()
                    throw java.io.IOException(reason)
                }

                // Let the router finish rendering its form and any same-origin frames.
                var formFound = false
                val waitFormDeadline = System.currentTimeMillis() + 8000L
                val probeFormJs = """
                    (function() {
                      function visible(el, win) {
                        if (!el || el.disabled || el.type === 'hidden') return false;
                        var style = win.getComputedStyle ? win.getComputedStyle(el) : null;
                        return (!style || (style.display !== 'none' && style.visibility !== 'hidden')) &&
                          el.getClientRects().length > 0;
                      }
                      function metadata(el) {
                        var label = '';
                        try {
                          label = Array.prototype.map.call(el.labels || [], function(x) {
                            return x.innerText || x.textContent || '';
                          }).join(' ');
                        } catch(e) {}
                        return [el.id, el.name, el.placeholder, el.autocomplete, el.getAttribute('aria-label'), label]
                          .join(' ').toLowerCase();
                      }
                      function findForm(doc, win) {
                        var passwords = Array.prototype.filter.call(doc.querySelectorAll('input[type="password"]'), function(el) {
                          return visible(el, win);
                        });
                        for (var p = 0; p < passwords.length; p++) {
                          var form = passwords[p].form;
                          var inputs = form ? form.querySelectorAll('input') : doc.querySelectorAll('input');
                          var users = Array.prototype.filter.call(inputs, function(el) {
                            var type = (el.type || 'text').toLowerCase();
                            return visible(el, win) && ['text', 'email', 'tel'].indexOf(type) !== -1 &&
                              !/(captcha|verify|verification|otp|totp|token|security.?code|auth.?code|check.?code|sms.?code)/i.test(metadata(el));
                          });
                          function score(el) {
                            var text = metadata(el);
                            var value = 0;
                            if (el.id === 'txt_Username' || el.name === 'UserName') value += 100;
                            if (/(user.?name|user.?id|account|login|email|identifier)/i.test(text)) value += 30;
                            return value;
                          }
                          users.sort(function(a, b) { return score(b) - score(a); });
                          if (users.length > 1 && (score(users[0]) === 0 || score(users[0]) === score(users[1]))) continue;
                          if (users.length) return true;
                        }
                        return false;
                      }
                      function scan(win, path, depth) {
                        if (!win || depth > 5) return '';
                        try {
                          var doc = win.document;
                          if (doc && doc.readyState !== 'loading' && findForm(doc, win)) return path;
                          var frames = doc ? doc.querySelectorAll('frame, iframe') : [];
                          for (var i = 0; i < frames.length; i++) {
                            try {
                              var child = frames[i].contentWindow;
                              var found = scan(child, path + '/FRAME_' + i, depth + 1);
                              if (found) return found;
                            } catch(e) {}
                          }
                        } catch(e) {}
                        return '';
                      }
                      return scan(window, 'TOP', 0);
                    })();
                """.trimIndent()
                while (System.currentTimeMillis() < waitFormDeadline) {
                    val found = evalJsInEngineWebView(probeFormJs, 1500L) ?: ""
                    if (found.isNotEmpty()) {
                        formFound = true
                        loginFormFound = true
                        trace.append("Login form detected in ").append(found).append("\n")
                        break
                    }
                    // A valid session cookie means the router has already restored an authenticated session.
                    if (hasActiveSidCookie()) {
                        break
                    }
                    try { Thread.sleep(220L) } catch (_: InterruptedException) { break }
                }

                if (formFound) {
                    val uLit = JSONObject.quote(username)
                    val pLit = JSONObject.quote(password)
                    val submitJs = """
                        (function() {
                          window.__weLoginAlert = '';
                          function hookWin(w) {
                            if (!w) return;
                            try {
                              w.alert = function(m) {
                                window.__weLoginAlert = String(m || '');
                                try { window.top.__weLoginAlert = window.__weLoginAlert; } catch(e) {}
                              };
                            } catch(e) {}
                            try {
                              if (typeof w.AlertEx === 'function' && !w.__weHookedAlertEx) {
                                w.__weHookedAlertEx = true;
                                var origEx = w.AlertEx;
                                w.AlertEx = function(m) {
                                  window.__weLoginAlert = String(m || '');
                                  try { window.top.__weLoginAlert = window.__weLoginAlert; } catch(e) {}
                                  try { return origEx.apply(this, arguments); } catch(e2) {}
                                };
                              }
                            } catch(e) {}
                          }
                          function visible(el, win) {
                            if (!el || el.disabled || el.type === 'hidden') return false;
                            var style = win.getComputedStyle ? win.getComputedStyle(el) : null;
                            return (!style || (style.display !== 'none' && style.visibility !== 'hidden')) &&
                              el.getClientRects().length > 0;
                          }
                          function metadata(el) {
                            var label = '';
                            try {
                              label = Array.prototype.map.call(el.labels || [], function(x) {
                                return x.innerText || x.textContent || '';
                              }).join(' ');
                            } catch(e) {}
                            return [el.id, el.name, el.placeholder, el.autocomplete, el.getAttribute('aria-label'), label]
                              .join(' ').toLowerCase();
                          }
                          function findLogin(doc, win) {
                            if (!doc || !win) return null;
                            hookWin(win);
                            var passwords = Array.prototype.filter.call(doc.querySelectorAll('input[type="password"]'), function(el) {
                              return visible(el, win);
                            });
                            var u = null;
                            var p = null;
                            var form = null;
                            for (var i = 0; i < passwords.length; i++) {
                              var candidateForm = passwords[i].form;
                              var inputs = candidateForm ? candidateForm.querySelectorAll('input') : doc.querySelectorAll('input');
                              var candidates = Array.prototype.filter.call(inputs, function(el) {
                                var type = (el.type || 'text').toLowerCase();
                                return visible(el, win) && ['text', 'email', 'tel'].indexOf(type) !== -1 &&
                                    !/(captcha|verify|verification|otp|totp|token|security.?code|auth.?code|check.?code|sms.?code)/i.test(metadata(el));
                              });
                              if (!candidates.length) continue;
                              function userScore(el) {
                                var text = metadata(el);
                                var score = 0;
                                if (el.id === 'txt_Username' || el.name === 'UserName') score += 100;
                                if (/(user.?name|user.?id|account|login|email|identifier)/i.test(text)) score += 30;
                                return score;
                              }
                              candidates.sort(function(a, b) { return userScore(b) - userScore(a); });
                              if (candidates.length > 1 &&
                                  (userScore(candidates[0]) === 0 || userScore(candidates[0]) === userScore(candidates[1]))) {
                                continue;
                              }
                              u = candidates[0];
                              p = passwords[i];
                              form = candidateForm;
                              break;
                            }
                            if (!u || !p) return null;
                            var allFields = form ? form.querySelectorAll('input, textarea, select') : doc.querySelectorAll('input, textarea, select');
                            for (var c = 0; c < allFields.length; c++) {
                              var field = allFields[c];
                              if (!visible(field, win)) continue;
                              if (/(captcha|verification|verify.?code|one.?time.?password|otp|totp|two.?factor|security.?code|auth.?code|check.?code|sms.?code)/i.test(metadata(field))) {
                                return { challenge: true };
                              }
                              if (field !== u && field !== p && field.tagName === 'INPUT' &&
                                  ['text', 'email', 'tel'].indexOf((field.type || 'text').toLowerCase()) !== -1) {
                                return { challenge: true };
                              }
                            }
                            var challengeImage = doc.querySelector('img[src*="captcha" i], img[alt*="captcha" i]');
                            if (challengeImage && visible(challengeImage, win)) return { challenge: true };
                            return { user: u, pass: p, form: form, win: win, doc: doc };
                          }
                          function scan(win, path, depth) {
                            if (!win || depth > 5) return null;
                            try {
                              var doc = win.document;
                              var match = findLogin(doc, win);
                              if (match) {
                                match.path = path;
                                return match;
                              }
                              var frames = doc ? doc.querySelectorAll('frame, iframe') : [];
                              for (var i = 0; i < frames.length; i++) {
                                try {
                                  var found = scan(frames[i].contentWindow, path + '/FRAME_' + i, depth + 1);
                                  if (found) return found;
                                } catch(e) {}
                              }
                            } catch(e) {}
                            return null;
                          }
                          var match = scan(window, 'TOP', 0);
                          if (!match) return 'NO_FORM';
                          if (match.challenge) return 'CHALLENGE_REQUIRED';
                          var doc = match.doc;
                          var win = match.win;
                          var u = match.user;
                          var p = match.pass;
                          var form = match.form;
                          function setValue(el, value) {
                            var proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
                            var setter = Object.getOwnPropertyDescriptor(proto, 'value');
                            if (setter && setter.set) setter.set.call(el, value);
                            else el.value = value;
                            el.dispatchEvent(new win.Event('input', { bubbles: true }));
                            el.dispatchEvent(new win.Event('change', { bubbles: true }));
                          }
                          u.focus();
                          setValue(u, $uLit);
                          p.focus();
                          setValue(p, $pLit);
                          var langSel = doc.querySelector('#Language, select[name="Language"]');
                          if (langSel) {
                            for (var k = 0; k < langSel.options.length; k++) {
                              if ((langSel.options[k].value || '').toLowerCase().indexOf('english') !== -1) {
                                langSel.selectedIndex = k;
                                langSel.dispatchEvent(new win.Event('change', { bubbles: true }));
                                break;
                              }
                            }
                          }
                          var buttons = (form || doc).querySelectorAll('button, input[type="submit"], input[type="button"], input[type="image"]');
                          var explicitLoginWords = /(log.?in|sign.?in|auth|登录|登入|دخول|تسجيل الدخول)/i;
                          var submitWords = /(submit|continue)/i;
                          var preferred = null;
                          var preferredScore = 0;
                          var preferredIsTied = false;
                          var submitters = [];
                          for (var b = 0; b < buttons.length; b++) {
                            var btn = buttons[b];
                            if (!visible(btn, win)) continue;
                            var text = [btn.id, btn.name, btn.value, btn.title, btn.getAttribute('aria-label'), btn.innerText, btn.textContent, btn.getAttribute('onclick')].join(' ');
                            var score = explicitLoginWords.test(text) ? 100 : (form && submitWords.test(text) ? 50 : 0);
                            if (score > preferredScore) {
                              preferred = btn;
                              preferredScore = score;
                              preferredIsTied = false;
                            } else if (score && score === preferredScore) {
                              preferredIsTied = true;
                            }
                            if (form && (btn.type === 'submit' || btn.type === 'image')) submitters.push(btn);
                          }
                          var target = (!preferredIsTied && preferred) || (submitters.length === 1 ? submitters[0] : null);
                          if (target) {
                            target.click();
                            return 'SUBMITTED:' + match.path + ':' + (target.id || target.name || target.tagName);
                          }
                          if (typeof win.LoginSubmit === 'function') { win.LoginSubmit(); return 'SUBMITTED:LoginSubmit'; }
                          if (typeof win.Submit === 'function') { win.Submit(); return 'SUBMITTED:Submit'; }
                          if (form && submitters.length === 0 && typeof form.requestSubmit === 'function') {
                            form.requestSubmit();
                            return 'SUBMITTED:requestSubmit';
                          }
                          if (form && submitters.length === 0 && typeof form.submit === 'function') {
                            form.submit();
                            return 'SUBMITTED:form.submit';
                          }
                          return 'NO_SAFE_SUBMIT_TARGET';
                        })();
                    """.trimIndent()
                    val submitRes = evalJsInEngineWebView(submitJs, 2500L) ?: "EVAL_NULL"
                    trace.append("Injected login -> ").append(submitRes).append("\n")
                    if (submitRes == "CHALLENGE_REQUIRED") {
                        verificationRequired = true
                        errText = "تتطلب صفحة الراوتر رمز تحقق أو خطوة مصادقة إضافية. افتح صفحة الراوتر وأكملها يدويًا."
                        trace.append("Additional verification is present; automatic submit stopped.\n")
                    } else if (!submitRes.startsWith("SUBMITTED:")) {
                        submitTargetMissing = true
                        trace.append("No unambiguous login submit control was found; automatic submit stopped.\n")
                    }
                }

                // Poll for navigation to authenticated page / sid cookie / error message
                val pollDeadline = System.currentTimeMillis() + 7500L
                val statusJs = """
                    (function() {
                      function inspectDoc(doc, win) {
                        var hasPass = false;
                        var visibleErr = '';
                        var challenge = false;
                        if (!doc || !win) return { hasPass: false, visibleErr: '', challenge: false };
                        function visible(el) {
                          if (!el || el.type === 'hidden') return false;
                          var st = win.getComputedStyle ? win.getComputedStyle(el) : null;
                          return !st || (st.display !== 'none' && st.visibility !== 'hidden');
                        }
                        var fields = doc.querySelectorAll('input, textarea');
                        for (var f = 0; f < fields.length; f++) {
                          var field = fields[f];
                          if (!visible(field)) continue;
                          var meta = [field.id, field.name, field.placeholder, field.autocomplete, field.getAttribute('aria-label')].join(' ');
                          if (field.type === 'password') hasPass = true;
                          if (/(captcha|verification|verify.?code|one.?time.?password|otp|totp|two.?factor|security.?code|auth.?code|check.?code|sms.?code)/i.test(meta)) {
                            challenge = true;
                          }
                        }
                        var bodyText = doc.body ? (doc.body.innerText || doc.body.textContent || '') : '';
                        if (!hasPass && /(captcha|verification code|one.?time.?password|security code|رمز التحقق|كود التحقق|رمز التأكيد)/i.test(bodyText)) {
                          challenge = true;
                        }
                        var errs = doc.querySelectorAll('#DivErrPage, #err_info, #ErrMsg, #login_err, [id*="err" i], [class*="err" i], .error, .warn');
                        for (var i = 0; i < errs.length; i++) {
                          var el = errs[i];
                          var est = win.getComputedStyle ? win.getComputedStyle(el) : null;
                          if (est && (est.display === 'none' || est.visibility === 'hidden')) continue;
                          var t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                          if (t && t.length >= 4 && !/UserName|PassWord|Username|Password/i.test(t)) {
                            visibleErr = t.slice(0, 220);
                            break;
                          }
                        }
                        var images = doc.querySelectorAll('img');
                        for (var im = 0; im < images.length; im++) {
                          var imageMeta = [images[im].src, images[im].alt].join(' ');
                          if (visible(images[im]) && /captcha/i.test(imageMeta)) challenge = true;
                        }
                        return { hasPass: hasPass, visibleErr: visibleErr, challenge: challenge };
                      }
                      var hasPass = false;
                      var visibleErr = '';
                      var challenge = false;
                      function scan(win, depth) {
                        if (!win || depth > 5) return;
                        try {
                          var doc = win.document;
                          var info = inspectDoc(doc, win);
                          if (info.hasPass) hasPass = true;
                          if (!visibleErr && info.visibleErr) visibleErr = info.visibleErr;
                          if (info.challenge) challenge = true;
                          var frames = doc.querySelectorAll('frame, iframe');
                          for (var i = 0; i < frames.length; i++) {
                            try { scan(frames[i].contentWindow, depth + 1); } catch(e) {}
                          }
                        } catch(e) {}
                      }
                      scan(window, 0);
                      var bodyTxt = (document.body && document.body.innerText) ? document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
                      return JSON.stringify({
                        href: window.location.href || '',
                        title: document.title || '',
                        hasPass: hasPass,
                        challenge: challenge,
                        alert: window.__weLoginAlert || '',
                        err: visibleErr,
                        body: bodyTxt
                      });
                    })();
                """.trimIndent()

                var retryAfterLogout = false
                var lastBodySnippet = ""
                while (!verificationRequired && !submitTargetMissing && System.currentTimeMillis() < pollDeadline) {
                    try { Thread.sleep(280L) } catch (_: InterruptedException) { break }
                    syncWebViewCookiesBack()
                    val statusJson = evalJsInEngineWebView(statusJs, 1800L) ?: continue
                    val obj = try { JSONObject(statusJson) } catch (_: Exception) { continue }
                    finalHref = obj.optString("href", engineCurrentUrl.ifEmpty { rootUrl })
                    val hasPass = obj.optBoolean("hasPass", false)
                    if (obj.optBoolean("challenge", false)) {
                        verificationRequired = true
                        errText = "طلب الراوتر رمز تحقق أو مصادقة إضافية. افتح صفحة الراوتر وأكملها يدويًا."
                        trace.append("Router verification challenge detected; automatic login stopped.\n")
                        break
                    }
                    val jsAlert = obj.optString("alert", "").trim()
                    val domErr = obj.optString("err", "").trim()
                    lastBodySnippet = obj.optString("body", "")
                    val nativeAlert = lastEngineJsAlert.trim()
                    val combinedAlert = nativeAlert.ifEmpty { jsAlert }
                    val hasErrParam = finalHref.contains("err=", ignoreCase = true)
                    val hasSid = hasActiveSidCookie()
                    val onMainUrl = finalHref.contains("index.asp", true) ||
                        finalHref.contains("frame.asp", true) ||
                        finalHref.contains("mainpage.asp", true) ||
                        finalHref.contains("CustomApp", true)

                    if (combinedAlert.isNotEmpty() || domErr.isNotEmpty() || hasErrParam) {
                        val rawErr = listOf(combinedAlert, domErr).firstOrNull { it.isNotEmpty() }
                            ?: "رفض الراوتر تسجيل الدخول ($finalHref)"
                        trace.append("Router login msg: ").append(rawErr).append(" (href=").append(finalHref).append(")\n")
                        if (attempt == 1 && isAnotherAdminSessionError(rawErr, lastBodySnippet, finalHref)) {
                            retryAfterLogout = true
                            break
                        }
                        errText = rawErr
                        break
                    }

                    if (!hasPass && (hasSid || onMainUrl)) {
                        succeeded = true
                        trace.append("WebView login succeeded -> href=").append(finalHref)
                            .append(" hasSid=").append(hasSid)
                            .append(" cookies=").append(cookieJar.keys.joinToString(",")).append("\n")
                        break
                    }
                }

                if (succeeded) break
                if (retryAfterLogout) {
                    trace.append("Detected open admin session -> calling /logout.cgi & retrying\n")
                    trace.append(performCleanLogout(scheme))
                    try { Thread.sleep(450L) } catch (_: InterruptedException) {}
                    continue
                }
                if (errText.isEmpty()) {
                    errText = if (submitTargetMissing) {
                        "تعذّر تحديد زر دخول واضح وآمن في نموذج الراوتر. افتح الصفحة وأكمل تسجيل الدخول يدويًا."
                    } else if (formFound) {
                        "لم ينتقل الراوتر للصفحة الرئيسية بعد إدخال البيانات (تأكد من اسم المستخدم وكلمة المرور)."
                    } else {
                        "تعذّر العثور على نموذج الدخول في صفحة الراوتر ($finalHref)."
                    }
                    trace.append("Timeout/no nav. href=").append(finalHref)
                        .append(" body=").append(lastBodySnippet.take(250))
                        .append("\nhtmlHead=").append(htmlHead.take(400)).append("\n")
                }
                break
            }

            syncWebViewCookiesBack()
            try { CookieManager.getInstance().flush() } catch (_: Exception) {}
        }

        val cmCookies = try {
            CookieManager.getInstance().getCookie(rootUrl)?.split(";")
                ?.map { it.trim().substringBefore("=") }
                ?.filter { it.isNotEmpty() }
                ?.joinToString(", ") ?: ""
        } catch (_: Exception) {
            ""
        }

        lastLoginMethod = "WEBVIEW"
        lastLoginUrl = finalHref.ifEmpty { rootUrl }
        lastLoginBody = "UserName=${URLEncoder.encode(username, "UTF-8")}&PassWord=<webview-form>&Origin=$rootUrl"
        lastLoginCode = when {
            succeeded -> 200
            verificationRequired -> 428
            submitTargetMissing -> 409
            !loginFormFound -> 422
            else -> 401
        }
        lastLoginResponse = buildString {
            append("WebView ").append(if (succeeded) "LOGIN OK" else "LOGIN FAILED")
            append("\nURL: ").append(lastLoginUrl)
            if (cmCookies.isNotEmpty()) append("\nCookieManager keys: [").append(cmCookies).append("]")
            if (errText.isNotEmpty()) append("\nError: ").append(errText)
        }
        lastLoginTime = nowTimeStr()
        lastLoginTrace = trace.toString()

        return Triple(succeeded, errText, trace.toString())
    }

    private fun reloginSilently(): Boolean {
        if (lastPassword.isEmpty()) return false
        return try {
            performCleanLogout(routerScheme)
            val (ok, _, _) = performWebViewLogin(routerScheme, lastUsername, lastPassword)
            if (ok) {
                try {
                    val (_, idxHtml) = routerRequest("/index.asp", "GET", null, routerScheme, "/", 3500, 5000)
                    val idxTok = extractOntToken(idxHtml)
                    if (idxTok.isNotEmpty()) sessionEmbeddedToken = idxTok
                } catch (_: Exception) {
                }
            }
            ok
        } catch (_: Exception) {
            false
        }
    }

    private fun setMacFilterModeInWebView(policy: String): Triple<Boolean, String, String> {
        val expected = when (policy.lowercase()) {
            "off" -> "off"
            "whitelist" -> "whitelist"
            else -> "blacklist"
        }
        val wlanPage = "/html/bbsp/wlanmacfilter/wlanmacfilter.asp"
        val diag = StringBuilder()
        var verified = false
        var lastAlert = ""

        synchronized(engineLock) {
            lastEngineJsAlert = ""
            val fullUrl = "$routerScheme://$routerHost$wlanPage"
            val loaded = loadUrlInEngineWebView(fullUrl, 650L, 6500L)
            diag.append("WV LOAD ").append(wlanPage).append(" -> ").append(if (loaded) "OK" else "ERR").append("\n")

            val js = if (expected == "off") {
                """
                (function() {
                  try {
                    window.__weMacAlert = '';
                    var origEx = window.AlertEx;
                    window.AlertEx = function(m) { window.__weMacAlert = String(m || ''); if (typeof origEx === 'function') try { origEx.apply(this, arguments); } catch(e) {} };
                    var chk = document.querySelector('#EnableMacFilter, input[type="checkbox"][id*="Enable" i], input[type="checkbox"][name*="Enable" i]');
                    if (chk) {
                      if (chk.checked) chk.click();
                    }
                    var applyBtn = document.querySelector('#Save_button, #btnApply, #Apply_button, input[id*="Save" i], button[id*="Save" i], input[id="btnApply"], button[id="btnApply"]');
                    if (applyBtn && applyBtn.offsetParent !== null) {
                      applyBtn.click();
                      return 'OFF_CLICKED:' + (applyBtn.id || 'btn');
                    }
                    if (typeof SubmitForm === 'function') { SubmitForm(); return 'OFF_SUBMITFORM'; }
                    if (typeof ChangeEnable === 'function') { ChangeEnable(); return 'OFF_CHANGEENABLE'; }
                    return chk ? 'OFF_TOGGLED_CHK' : 'NO_ENABLE_CHK';
                  } catch (err) {
                    return 'JS_ERR:' + err.message;
                  }
                })();
                """.trimIndent()
            } else {
                val targetVal = if (expected == "whitelist") "1" else "0"
                val targetText = if (expected == "whitelist") "white" else "black"
                """
                (function() {
                  try {
                    window.__weMacAlert = '';
                    var origEx = window.AlertEx;
                    window.AlertEx = function(m) { window.__weMacAlert = String(m || ''); if (typeof origEx === 'function') try { origEx.apply(this, arguments); } catch(e) {} };
                    var chk = document.querySelector('#EnableMacFilter, input[type="checkbox"][id*="Enable" i], input[type="checkbox"][name*="Enable" i]');
                    if (chk && !chk.checked) {
                      chk.click();
                    }
                    var modeSel = document.querySelector('#FilterMode, select[id*="Mode" i], select[id*="Policy" i], select[name*="Mode" i], select[name*="Policy" i]');
                    if (modeSel) {
                      var picked = false;
                      for (var i = 0; i < modeSel.options.length; i++) {
                        var opt = modeSel.options[i];
                        if (opt.value === '$targetVal' || (opt.text || '').toLowerCase().indexOf('$targetText') !== -1) {
                          modeSel.selectedIndex = i;
                          modeSel.value = opt.value;
                          picked = true;
                          break;
                        }
                      }
                      if (!picked) modeSel.value = '$targetVal';
                      try { modeSel.dispatchEvent(new Event('change', { bubbles: true })); } catch(e) {}
                      if (typeof modeSel.onchange === 'function') try { modeSel.onchange(); } catch(e) {}
                    }
                    var applyBtn = document.querySelector('#Save_button, #btnApply, #Apply_button, input[id*="Save" i], button[id*="Save" i], input[id="btnApply"], button[id="btnApply"]');
                    if (applyBtn && applyBtn.offsetParent !== null) {
                      applyBtn.click();
                      return 'MODE_CLICKED:' + (applyBtn.id || 'btn');
                    }
                    if (typeof SubmitForm === 'function') { SubmitForm(); return 'MODE_SUBMITFORM'; }
                    return modeSel ? 'MODE_CHANGED_SEL' : (chk ? 'ENABLE_ONLY' : 'NO_MODE_CTRL');
                  } catch (err) {
                    return 'JS_ERR:' + err.message;
                  }
                })();
                """.trimIndent()
            }

            val stepRes = evalJsInEngineWebView(js, 3000L) ?: "EVAL_NULL"
            try { Thread.sleep(950L) } catch (_: InterruptedException) {}
            val jsAlert = evalJsInEngineWebView("window.__weMacAlert || ''", 1200L) ?: ""
            lastAlert = lastEngineJsAlert.trim().ifEmpty { jsAlert.trim() }
            diag.append("WV MODE(").append(expected).append(") -> ").append(stepRes)
                .append(if (lastAlert.isNotEmpty()) " alert=[$lastAlert]" else "").append("\n")

            syncWebViewCookiesBack()
            try { CookieManager.getInstance().flush() } catch (_: Exception) {}
        }

        val (afterCode, afterHtml) = try {
            routerRequest(wlanPage, "GET", null, null, wlanPage)
        } catch (_: Exception) {
            Pair(0, "")
        }
        val actual = parseFilterPolicyFromHtml(afterHtml)
        diag.append("VERIFY GET -> ").append(afterCode).append(" policy=").append(actual.ifEmpty { "unknown" }).append("\n")
        verified = (actual == expected) || (actual.isEmpty() && lastAlert.isEmpty() && afterCode in 200..299)

        val ts = nowTimeStr()
        lastPostMethod = "WEBVIEW"
        lastPostUrl = "$routerScheme://$routerHost$wlanPage"
        lastPostBody = "WebView mode=$expected"
        lastPostCode = if (verified) 200 else 400
        lastPostResponse = diag.toString()
        lastPostTime = ts
        if (!verified) {
            lastFailedMethod = lastPostMethod
            lastFailedUrl = lastPostUrl
            lastFailedBody = lastPostBody
            lastFailedCode = lastPostCode
            lastFailedResponse = lastPostResponse
            lastFailedTime = ts
        }
        return Triple(verified, lastAlert, diag.toString())
    }

    private fun runWlanMacFilterActionInWebView(
        pagePath: String,
        normalizedMac: String,
        block: Boolean,
        targetPolicy: String = "blacklist",
        ssidHint: String = "",
        useDashFormat: Boolean = false
    ): Pair<String, String> {
        val macColon = normalizedMac.uppercase().replace("-", ":")
        val macDash = macColon.replace(":", "-")
        val targetMac = if (useDashFormat) macDash else macColon
        var stepRes = "WEBVIEW_TIMEOUT"
        var capturedAlert = ""

        synchronized(engineLock) {
            lastEngineJsAlert = ""
            val fullUrl = "$routerScheme://$routerHost$pagePath"
            val loaded = loadUrlInEngineWebView(fullUrl, 650L, 6500L)
            if (!loaded && engineLastLoadError != null) {
                return Pair("LOAD_ERR:${engineLastLoadError}", "")
            }

            val js = if (block) {
                val targetVal = if (targetPolicy == "whitelist") "1" else "0"
                """
                (function() {
                  try {
                    window.__weMacAlert = '';
                    var origEx = window.AlertEx;
                    window.AlertEx = function(m) {
                      window.__weMacAlert = String(m || '');
                      if (typeof origEx === 'function') try { origEx.apply(this, arguments); } catch(e) {}
                    };
                    var chk = document.querySelector('#EnableMacFilter, input[type="checkbox"][id*="Enable" i]');
                    if (chk && !chk.checked) { chk.click(); }
                    var modeSel = document.querySelector('#FilterMode, select[id*="Mode" i], select[id*="Policy" i]');
                    if (modeSel && modeSel.value !== '$targetVal') {
                      modeSel.value = '$targetVal';
                      if (typeof modeSel.onchange === 'function') try { modeSel.onchange(); } catch(e) {}
                    }
                    var macInput = document.querySelector('#SourceMACAddress, input[id*="MAC" i], input[name*="MAC" i]');
                    var inputHidden = !macInput || macInput.offsetParent === null || macInput.disabled;
                    if (inputHidden) {
                      var newBtn = document.querySelector('#Newbutton, input[id*="New" i], button[id*="New" i]');
                      if (newBtn) {
                        newBtn.click();
                      } else if (typeof clickAdd === 'function') {
                        try { clickAdd('MacFilterConfigList'); } catch(e1) {}
                        try { clickAdd('WlanMacFilter'); } catch(e2) {}
                        try { clickAdd('ConfigList'); } catch(e3) {}
                      }
                      macInput = document.querySelector('#SourceMACAddress, input[id*="MAC" i], input[name*="MAC" i]');
                    }
                    if (!macInput) return 'NO_MAC_INPUT';
                    macInput.focus();
                    macInput.value = ${JSONObject.quote(targetMac)};
                    try { macInput.dispatchEvent(new Event('input', { bubbles: true })); } catch(e) {}
                    try { macInput.dispatchEvent(new Event('change', { bubbles: true })); } catch(e) {}

                    var ssidHint = ${JSONObject.quote(ssidHint)};
                    var ssidSel = document.querySelector('#SSIDName, select[id*="SSID" i], select[name*="SSID" i]');
                    if (ssidSel && ssidSel.options && ssidSel.options.length > 0) {
                      var matchedSsid = false;
                      if (ssidHint) {
                        for (var si = 0; si < ssidSel.options.length; si++) {
                          if ((ssidSel.options[si].value || '').toUpperCase() === ssidHint.toUpperCase()) {
                            ssidSel.selectedIndex = si;
                            ssidSel.value = ssidSel.options[si].value;
                            matchedSsid = true;
                            break;
                          }
                        }
                      }
                      if (!matchedSsid && !ssidSel.value) {
                        for (var sj = 0; sj < ssidSel.options.length; sj++) {
                          if (ssidSel.options[sj].value) {
                            ssidSel.selectedIndex = sj;
                            ssidSel.value = ssidSel.options[sj].value;
                            break;
                          }
                        }
                      }
                      try { ssidSel.dispatchEvent(new Event('change', { bubbles: true })); } catch(e) {}
                    }
                    var ssidChecks = document.querySelectorAll('input[type="checkbox"][id*="SSID" i], input[type="checkbox"][name*="SSID" i]');
                    if (ssidChecks.length > 0) {
                      var anySsidChecked = false;
                      for (var sc = 0; sc < ssidChecks.length; sc++) {
                        if (ssidChecks[sc].checked) anySsidChecked = true;
                      }
                      if (!anySsidChecked) {
                        ssidChecks[0].click();
                      }
                    }

                    var tplSel = document.querySelector('#TemplateID, select[id*="Template" i], select[name*="Template" i]');
                    if (tplSel && !tplSel.value && tplSel.options && tplSel.options.length > 0) {
                      for (var ti = 0; ti < tplSel.options.length; ti++) {
                        if (tplSel.options[ti].value) {
                          tplSel.selectedIndex = ti;
                          tplSel.value = tplSel.options[ti].value;
                          break;
                        }
                      }
                    }

                    var applyBtn = document.querySelector('#btnApply_ex, #btnApply, input[id*="Apply_ex" i], button[id*="Apply_ex" i], input[id*="Apply" i], button[id*="Apply" i]');
                    if (applyBtn) {
                      applyBtn.click();
                      return 'CLICKED_APPLY:' + (applyBtn.id || 'btn');
                    }
                    if (typeof Submit === 'function') { Submit(); return 'CALLED_SUBMIT'; }
                    if (typeof OnApplyButtonClick === 'function') { OnApplyButtonClick(); return 'CALLED_ONAPPLY'; }
                    return 'NO_APPLY_BTN';
                  } catch (err) {
                    return 'JS_ERR:' + err.message;
                  }
                })();
                """.trimIndent()
            } else {
                """
                (function() {
                  try {
                    window.__weMacAlert = '';
                    var origEx = window.AlertEx;
                    window.AlertEx = function(m) {
                      window.__weMacAlert = String(m || '');
                      if (typeof origEx === 'function') try { origEx.apply(this, arguments); } catch(e) {}
                    };
                    var targetColon = ${JSONObject.quote(macColon)};
                    var targetDash = ${JSONObject.quote(macDash)};
                    var rows = document.querySelectorAll('tr');
                    var checked = 0;
                    for (var i = 0; i < rows.length; i++) {
                      var txt = (rows[i].innerText || rows[i].textContent || '').toUpperCase();
                      if (txt.indexOf(targetColon) !== -1 || txt.indexOf(targetDash) !== -1) {
                        var cb = rows[i].querySelector('input[type="checkbox"]');
                        if (cb) {
                          if (!cb.checked) cb.click();
                          checked++;
                        }
                      }
                    }
                    if (checked === 0) return 'NO_ROW_CHECKBOX';
                    var delBtn = document.querySelector('#DeleteButton, #btnDelete_ex, input[id*="Delete" i], button[id*="Delete" i]');
                    if (delBtn) {
                      delBtn.click();
                      return 'CLICKED_DELETE_' + checked;
                    }
                    if (typeof clickRemove === 'function') {
                      clickRemove();
                      return 'CALLED_CLICKREMOVE_' + checked;
                    }
                    if (typeof OnDeleteButtonClick === 'function') {
                      OnDeleteButtonClick();
                      return 'CALLED_ONDELETE_' + checked;
                    }
                    return 'NO_DELETE_BTN';
                  } catch (err) {
                    return 'JS_ERR:' + err.message;
                  }
                })();
                """.trimIndent()
            }

            stepRes = evalJsInEngineWebView(js, 3500L) ?: "EVAL_NULL"
            try { Thread.sleep(950L) } catch (_: InterruptedException) {}
            val jsAlert = evalJsInEngineWebView("window.__weMacAlert || ''", 1200L) ?: ""
            capturedAlert = lastEngineJsAlert.trim().ifEmpty { jsAlert.trim() }
            syncWebViewCookiesBack()
            try { CookieManager.getInstance().flush() } catch (_: Exception) {}
        }
        return Pair(stepRes, capturedAlert)
    }

    inner class AndroidRouterBridge {

        @JavascriptInterface
        fun getVersionName(): String = "3.2.0"

        @JavascriptInterface
        fun openRouterWeb(path: String) {
            runOnUiThread { showRawRouter(path) }
        }

        @JavascriptInterface
        fun getLocalIpAddress(): String {
            return try {
                val interfaces = NetworkInterface.getNetworkInterfaces() ?: return ""
                for (intf in interfaces) {
                    if (!intf.isUp || intf.isLoopback) continue
                    val addrs = intf.inetAddresses ?: continue
                    for (addr in addrs) {
                        if (addr is Inet4Address && !addr.isLoopbackAddress) {
                            val ip = addr.hostAddress ?: continue
                            if (isPrivateLanHost(ip)) return ip
                        }
                    }
                }
                ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun setProtectedMac(mac: String) {
            protectedMac = mac.trim().uppercase().replace("-", ":")
        }

        @JavascriptInterface
        fun getLastHttpDebug(): String {
            return JSONObject().apply {
                put("lastLogin", JSONObject().apply {
                    put("method", lastLoginMethod)
                    put("url", lastLoginUrl)
                    put("body", lastLoginBody)
                    put("code", lastLoginCode)
                    put("response", if (lastLoginTrace.isNotEmpty()) "$lastLoginResponse\n\n--- TRACE ---\n$lastLoginTrace" else lastLoginResponse)
                    put("time", lastLoginTime)
                })
                put("lastRequest", JSONObject().apply {
                    put("method", lastHttpMethod)
                    put("url", lastHttpUrl)
                    put("body", lastHttpBody)
                    put("code", lastHttpCode)
                    put("response", lastHttpResponse)
                    put("time", lastHttpTime)
                })
                put("lastPost", JSONObject().apply {
                    put("method", lastPostMethod)
                    put("url", lastPostUrl)
                    put("body", lastPostBody)
                    put("code", lastPostCode)
                    put("response", lastPostResponse)
                    put("time", lastPostTime)
                })
                put("lastFailed", JSONObject().apply {
                    put("method", lastFailedMethod)
                    put("url", lastFailedUrl)
                    put("body", lastFailedBody)
                    put("code", lastFailedCode)
                    put("response", lastFailedResponse)
                    put("time", lastFailedTime)
                })
            }.toString()
        }

        @JavascriptInterface
        fun logout(): String {
            return try {
                val trace = performCleanLogout(routerScheme)
                JSONObject().apply {
                    put("ok", true)
                    put("trace", trace)
                }.toString()
            } catch (e: Exception) {
                cookieJar.clear()
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun inspectWlanFilterPage(): String {
            return try {
                val wlanPage = "/html/bbsp/wlanmacfilter/wlanmacfilter.asp"
                var (code, html) = routerRequest(wlanPage, "GET", null, null, "/index.asp")
                if (bodyHasHuaweiError(html) == "session_expired" && reloginSilently()) {
                    val retry = routerRequest(wlanPage, "GET", null, null, "/index.asp")
                    code = retry.first
                    html = retry.second
                }
                val meta = parseWlanFilterFormMeta(html)
                JSONObject().apply {
                    put("ok", code in 200..299 && html.isNotBlank())
                    put("code", code)
                    put("htmlLength", html.length)
                    put("addAction", meta.addAction)
                    put("setAction", meta.setAction)
                    put("delAction", meta.delAction)
                    put("ssids", meta.ssidOptions.joinToString(", "))
                    put("templates", meta.templateIds.joinToString(", "))
                    put("addParams", meta.addParamsSummary)
                    put("inputs", meta.inputsSummary.joinToString("\n"))
                    put("selects", meta.selectsSummary.joinToString("\n"))
                    put("jsSnippet", meta.jsSnippet)
                    put("rawBodyPreview", if (code !in 200..299) html.take(2000) else "")
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("code", 0)
                    put("error", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun login(host: String, username: String, password: String): String {
            return try {
                routerHost = normalizeHost(host)
                lastUsername = username.trim()
                lastPassword = password
                discoveredMenuPaths.clear()
                sessionEmbeddedToken = ""
                accountPrivilegeLevel = ""
                accountIsAdmin = true

                // Clear any existing WebView session before authenticating with the provided credentials
                if (cookieJar.isNotEmpty() || hasActiveSidCookie()) {
                    performCleanLogout(routerScheme)
                }

                var connected = false
                var routerErrText = ""
                var networkErr = ""

                fun tryHttpFallback(reason: String) {
                    val prefix = "HTTPS login unavailable ($reason); trying HTTP\n"
                    networkErr = reason
                    routerErrText = ""
                    try {
                        val (okHttp, errHttp, _) = performWebViewLogin("http", lastUsername, password, prefix)
                        connected = okHttp
                        routerErrText = errHttp
                        networkErr = ""
                    } catch (e: Exception) {
                        networkErr = e.message ?: networkErr
                    }
                }

                try {
                    val (okHttps, errHttps, _) = performWebViewLogin("https", lastUsername, password)
                    connected = okHttps
                    routerErrText = errHttps
                    // Never retry credentials after an explicit rejection or verification challenge.
                    if (!okHttps && (lastLoginCode == 0 || lastLoginCode == 422)) {
                        tryHttpFallback(errHttps.ifEmpty { "HTTPS login form unavailable" })
                    }
                } catch (e: Exception) {
                    tryHttpFallback(e.message ?: "HTTPS WebView load failed")
                }

                // ONLY call post-login endpoints if login response verified success!
                if (connected) {
                    try {
                        val (_, idxBody) = routerRequest("/index.asp", "GET", null, routerScheme, "/")
                        if (sessionEmbeddedToken.isEmpty()) {
                            val fromIdx = extractOntToken(idxBody)
                            if (fromIdx.isNotEmpty()) sessionEmbeddedToken = fromIdx
                        }
                    } catch (_: Exception) {
                    }
                    val (privLabel, isAdm) = detectAccountPrivilege()
                    accountPrivilegeLevel = privLabel
                    accountIsAdmin = isAdm
                }

                val loginDebugObj = JSONObject().apply {
                    put("method", lastLoginMethod)
                    put("url", lastLoginUrl)
                    put("body", lastLoginBody)
                    put("code", lastLoginCode)
                    put("response", if (lastLoginTrace.isNotEmpty()) "$lastLoginResponse\n\n--- TRACE ---\n$lastLoginTrace" else lastLoginResponse)
                    put("time", lastLoginTime)
                }

                val finalMessage = when {
                    connected -> if (accountIsAdmin) {
                        "تم الاتصال براوتر WE ($routerHost) بنجاح!"
                    } else {
                        "تم الاتصال، لكن الحساب بصلاحية: $accountPrivilegeLevel (وليس Admin كامل)."
                    }
                    lastLoginCode == 428 -> routerErrText
                    lastLoginCode == 409 -> "تعذّر تحديد زر دخول واضح وآمن: $routerErrText"
                    lastLoginCode == 422 -> "تعذّر إكمال صفحة الدخول: $routerErrText"
                    routerErrText.isNotEmpty() -> "رفض الراوتر الدخول: $routerErrText"
                    networkErr.isNotEmpty() -> "تأكد من الاتصال بنفس واي فاي راوتر WE ($networkErr)."
                    else -> "تعذّر تسجيل الدخول (HTTP $lastLoginCode). راجع تفاصيل رد الراوتر بالأسفل."
                }

                JSONObject().apply {
                    put("ok", connected)
                    put("privilegeLevel", accountPrivilegeLevel)
                    put("isAdmin", accountIsAdmin)
                    put("message", finalMessage)
                    put("loginDebug", loginDebugObj)
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "تعذّر الاتصال بالراوتر: ${e.message}")
                    put("loginDebug", JSONObject().apply {
                        put("method", lastLoginMethod)
                        put("url", lastLoginUrl)
                        put("body", lastLoginBody)
                        put("code", lastLoginCode)
                        put("response", lastLoginResponse.ifEmpty { e.message ?: "" })
                        put("time", lastLoginTime)
                    })
                }.toString()
            }
        }

        @JavascriptInterface
        fun getDevicesRaw(): String {
            return try {
                ensureMenuDiscovered()
                val basePaths = linkedSetOf(
                    "/html/bbsp/common/GetLanUserDevInfo.asp",
                    "/html/bbsp/userdevinfo/getuserdevinfo.asp",
                    "/html/bbsp/userdevinfo/userdevinfo.asp",
                    "/html/bbsp/common/GetLanUserDhcpInfo.asp",
                    "/html/bbsp/common/GetLanUserInfo.asp",
                    "/html/amp/wlaninfo/wlaninfo.asp",
                    "/html/amp/wlaninfo/getassociateddeviceinfo.asp",
                    "/html/amp/wlaninfo/wlanassociateddevice.asp",
                    "/html/amp/common/wlan_list.asp"
                )
                for (dp in discoveredMenuPaths) {
                    if (Regex("""userdev|wlaninfo|associated""", RegexOption.IGNORE_CASE).containsMatchIn(dp)) {
                        basePaths.add(dp)
                    }
                }
                val probeArray = org.json.JSONArray()
                val combinedDevices = StringBuilder()
                val diagSummary = StringBuilder()

                var redirectHits = 0
                var reloginTried = false
                for (path in basePaths) {
                    try {
                        var (code, body) = routerRequest(path, "GET", null, null, "/index.asp")
                        if (!reloginTried && bodyHasHuaweiError(body) == "session_expired" && reloginSilently()) {
                            reloginTried = true
                            diagSummary.append("Session expired -> WebView relogin ok\n")
                            val retry = routerRequest(path, "GET", null, null, "/index.asp")
                            code = retry.first
                            body = retry.second
                        }
                        if (containsWindowLocation(body)) {
                            redirectHits++
                            diagSummary.append(path).append(" -> REDIRECT (window.location)\n")
                            continue
                        }
                        if (code in 200..299 && body.isNotBlank() && bodyHasHuaweiError(body) != "session_expired") {
                            val item = JSONObject().apply {
                                put("path", path)
                                put("code", code)
                                put("body", body)
                            }
                            probeArray.put(item)
                            combinedDevices.append("\n<!-- ").append(path).append(" -->\n").append(body)
                            diagSummary.append(path).append(" -> ").append(code)
                                .append(" (").append(body.length).append(" bytes)\n")
                        } else {
                            diagSummary.append(path).append(" -> ").append(code).append("\n")
                        }
                    } catch (e: Exception) {
                        diagSummary.append(path).append(" -> ERR: ").append(e.message).append("\n")
                    }
                }

                // If wlaninfo didn't expose station tuples cleanly in raw HTML, capture rendered DOM stations
                if (!combinedDevices.contains("AssociatedDevice", ignoreCase = true) &&
                    !combinedDevices.contains("ath2", ignoreCase = true)
                ) {
                    val domSta = runPageInEngineWebView(
                        "/html/amp/wlaninfo/wlaninfo.asp",
                        "(function(){return (document.body && document.body.innerText) ? document.body.innerText : '';})()",
                        650L,
                        4500L
                    )
                    if (!domSta.isNullOrBlank()) {
                        combinedDevices.append("\n<!-- DOM_STA -->\n").append(domSta)
                    }
                }

                val (macCode, macRaw) = try {
                    routerRequest("/html/bbsp/wlanmacfilter/wlanmacfilter.asp", "GET", null, null, "/index.asp")
                } catch (_: Exception) {
                    Pair(0, "")
                }
                diagSummary.append("/wlanmacfilter.asp -> ").append(macCode)
                    .append(" (").append(macRaw.length).append(" bytes)")

                val filterPolicy = parseFilterPolicyFromHtml(macRaw)
                if (filterPolicy.isNotEmpty()) {
                    lastFilterPolicy = filterPolicy
                }

                JSONObject().apply {
                    put("ok", probeArray.length() > 0)
                    put("devicesRaw", combinedDevices.toString())
                    put("macFilterRaw", if (containsWindowLocation(macRaw)) "" else macRaw)
                    put("filterPolicy", filterPolicy)
                    if (probeArray.length() == 0 && redirectHits > 0) {
                        put("error", "أعاد الراوتر صفحة تحويل (window.location) بدل قائمة الأجهزة ($redirectHits مسار).")
                    }
                    put("diag", diagSummary.toString())
                    put("probes", probeArray)
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "error")
                    put("diag", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun setMacBlocked(mac: String, block: Boolean): String {
            return try {
                val normalizedMac = mac.trim().uppercase().replace("-", ":")
                if (protectedMac.isNotEmpty() && normalizedMac == protectedMac) {
                    if (lastFilterPolicy == "blacklist" && block) {
                        return JSONObject().apply {
                            put("ok", false)
                            put("message", "ممنوع: هذا هو جهازك المفتوح منه التطبيق ومحمي من الحظر.")
                        }.toString()
                    }
                    if (lastFilterPolicy == "whitelist" && !block) {
                        return JSONObject().apply {
                            put("ok", false)
                            put("message", "ممنوع: لا يمكن إزالة جهازك المحمي من القائمة البيضاء.")
                        }.toString()
                    }
                }

                val wlanPage = "/html/bbsp/wlanmacfilter/wlanmacfilter.asp"
                val lanPage = "/html/bbsp/macfilter/macfilter.asp"
                val diag = StringBuilder()

                var (pageCode, pageHtml) = routerRequest(wlanPage, "GET", null, null, "/index.asp")
                if (bodyHasHuaweiError(pageHtml) == "session_expired" && reloginSilently()) {
                    diag.append("Auto-relogin succeeded\n")
                    val retry = routerRequest(wlanPage, "GET", null, null, "/index.asp")
                    pageCode = retry.first
                    pageHtml = retry.second
                }
                diag.append("GET wlanmacfilter -> ").append(pageCode).append(" (").append(pageHtml.length).append("b)\n")

                val formMeta = parseWlanFilterFormMeta(pageHtml)
                diag.append("form ssids=").append(formMeta.ssidOptions.joinToString(","))
                    .append(" tpls=").append(formMeta.templateIds.joinToString(",")).append("\n")

                if (block) {
                    if (macExistsInFilterHtml(pageHtml, normalizedMac)) {
                        return JSONObject().apply {
                            put("ok", true)
                            put("message", "الجهاز $normalizedMac موجود بالفعل في قائمة الراوتر.")
                        }.toString()
                    }

                    val initialPolicy = parseFilterPolicyFromHtml(pageHtml)
                    var verified = false
                    var lastErr = ""
                    var addedCount = 0

                    // Step 1: If MAC filter is disabled, enable it via the router's own WebView controls first
                    if (initialPolicy == "off" || initialPolicy.isEmpty()) {
                        val (enOk, enAlert, enDiag) = setMacFilterModeInWebView("blacklist")
                        diag.append(enDiag)
                        if (enOk) lastFilterPolicy = "blacklist"
                        if (enAlert.isNotEmpty() && lastErr.isEmpty()) lastErr = enAlert
                    }

                    val targetPolicy = if (lastFilterPolicy == "whitelist") "whitelist" else "blacklist"
                    val targetSsids = formMeta.ssidOptions.take(2).ifEmpty { listOf("") }

                    // Step 2: Execute add through wlanmacfilter.asp's own WebView UI & JS functions
                    for (useDash in listOf(false, true)) {
                        val fmtTag = if (useDash) "dash" else "colon"
                        val primarySsid = targetSsids.first()
                        val (wvStep, wvAlert) = runWlanMacFilterActionInWebView(
                            pagePath = wlanPage,
                            normalizedMac = normalizedMac,
                            block = true,
                            targetPolicy = targetPolicy,
                            ssidHint = primarySsid,
                            useDashFormat = useDash
                        )
                        diag.append("WV ADD($fmtTag, ${primarySsid.ifEmpty { "default" }}) -> ").append(wvStep)
                            .append(if (wvAlert.isNotEmpty()) " alert=[$wvAlert]" else "").append("\n")

                        if (wvAlert.isNotEmpty() && lastErr.isEmpty()) {
                            lastErr = wvAlert
                        }

                        val (_, verifyHtml) = routerRequest(wlanPage, "GET", null, null, wlanPage)
                        if (macExistsInFilterHtml(verifyHtml, normalizedMac)) {
                            verified = true
                            addedCount++
                            // Also try secondary SSID (e.g. 5G SSID5) if router separates 2.4G & 5G rules
                            if (targetSsids.size > 1) {
                                val secSsid = targetSsids[1]
                                val (secStep, secAlert) = runWlanMacFilterActionInWebView(
                                    pagePath = wlanPage,
                                    normalizedMac = normalizedMac,
                                    block = true,
                                    targetPolicy = targetPolicy,
                                    ssidHint = secSsid,
                                    useDashFormat = useDash
                                )
                                diag.append("WV ADD($fmtTag, $secSsid) -> ").append(secStep)
                                    .append(if (secAlert.isNotEmpty()) " alert=[$secAlert]" else "").append("\n")
                                if (secAlert.isEmpty()) addedCount++
                            }
                            break
                        }
                    }

                    // Step 3: Wired LAN macfilter.asp fallback via WebView if WLAN failed
                    if (!verified) {
                        val (lanStep, lanAlert) = runWlanMacFilterActionInWebView(
                            pagePath = lanPage,
                            normalizedMac = normalizedMac,
                            block = true,
                            targetPolicy = targetPolicy,
                            ssidHint = "",
                            useDashFormat = false
                        )
                        diag.append("WV LAN ADD -> ").append(lanStep)
                            .append(if (lanAlert.isNotEmpty()) " alert=[$lanAlert]" else "").append("\n")
                        val (_, vLan) = routerRequest(lanPage, "GET", null, null, lanPage)
                        if (macExistsInFilterHtml(vLan, normalizedMac)) {
                            verified = true
                            addedCount++
                        }
                    }

                    val ts = nowTimeStr()
                    lastPostMethod = "WEBVIEW"
                    lastPostUrl = "$routerScheme://$routerHost$wlanPage"
                    lastPostBody = "WebView block=$normalizedMac policy=$targetPolicy"
                    lastPostCode = if (verified) 200 else 400
                    lastPostResponse = diag.toString()
                    lastPostTime = ts
                    if (!verified) {
                        lastFailedMethod = lastPostMethod
                        lastFailedUrl = lastPostUrl
                        lastFailedBody = lastPostBody
                        lastFailedCode = lastPostCode
                        lastFailedResponse = lastPostResponse
                        lastFailedTime = ts
                    }

                    JSONObject().apply {
                        put("ok", verified)
                        put("diag", diag.toString())
                        put(
                            "message",
                            if (verified) {
                                if (addedCount > 1) "تم حظر $normalizedMac وتأكيد إضافته على شبكتي 2.4G و5G!"
                                else "تم تنفيذ حظر $normalizedMac وتأكيده داخل الراوتر!"
                            } else {
                                lastErr.ifEmpty {
                                    if (!accountIsAdmin) {
                                        "الراوتر رفض إضافة $normalizedMac ($accountPrivilegeLevel). افتح «الراوتر ← حظر MAC»."
                                    } else {
                                        "لم يقبل الراوتر إضافة $normalizedMac تلقائياً. افتح «الراوتر ← حظر MAC» أو راجع تفاصيل التشخيص في تبويب المزيد."
                                    }
                                }
                            }
                        )
                    }.toString()
                } else {
                    var deletedCount = 0
                    var lastErr = ""

                    for (targetPage in listOf(wlanPage, lanPage)) {
                        val (checkCode, curHtml) = try {
                            routerRequest(targetPage, "GET", null, null, "/index.asp")
                        } catch (_: Exception) {
                            Pair(0, "")
                        }
                        if (checkCode !in 200..299 || !macExistsInFilterHtml(curHtml, normalizedMac)) {
                            continue
                        }
                        var safety = 0
                        while (safety < 3) {
                            safety++
                            val (wvDel, wvAlert) = runWlanMacFilterActionInWebView(
                                pagePath = targetPage,
                                normalizedMac = normalizedMac,
                                block = false,
                                targetPolicy = lastFilterPolicy
                            )
                            diag.append("WV DEL ").append(targetPage.substringAfterLast('/')).append(" -> ").append(wvDel)
                                .append(if (wvAlert.isNotEmpty()) " alert=[$wvAlert]" else "").append("\n")
                            if (wvAlert.isNotEmpty() && lastErr.isEmpty()) lastErr = wvAlert

                            val (_, afterHtml) = routerRequest(targetPage, "GET", null, null, targetPage)
                            if (!macExistsInFilterHtml(afterHtml, normalizedMac)) {
                                deletedCount++
                                break
                            }
                            if (wvDel.startsWith("NO_")) break
                        }
                    }

                    val stillPresent = macExistsInFilterHtml(
                        routerRequest(wlanPage, "GET", null, null, wlanPage).second,
                        normalizedMac
                    )
                    val ok = !stillPresent && (deletedCount > 0 || !macExistsInFilterHtml(pageHtml, normalizedMac))

                    val ts = nowTimeStr()
                    lastPostMethod = "WEBVIEW"
                    lastPostUrl = "$routerScheme://$routerHost$wlanPage"
                    lastPostBody = "WebView unblock=$normalizedMac"
                    lastPostCode = if (ok) 200 else 400
                    lastPostResponse = diag.toString()
                    lastPostTime = ts
                    if (!ok) {
                        lastFailedMethod = lastPostMethod
                        lastFailedUrl = lastPostUrl
                        lastFailedBody = lastPostBody
                        lastFailedCode = lastPostCode
                        lastFailedResponse = lastPostResponse
                        lastFailedTime = ts
                    }

                    JSONObject().apply {
                        put("ok", ok)
                        put("diag", diag.toString())
                        put(
                            "message",
                            if (ok) "تم حذف $normalizedMac من قائمة الراوتر بنجاح!"
                            else lastErr.ifEmpty { "تعذّر حذف القاعدة تلقائياً من الراوتر. افتح «الراوتر ← حظر MAC»." }
                        )
                    }.toString()
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "فشل تنفيذ الأمر: ${e.message}")
                    put("diag", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun setMacFilterMode(policy: String): String {
            return try {
                val normalized = policy.lowercase()
                val isOff = normalized == "off"
                val isWhitelist = normalized == "whitelist"
                val expected = when {
                    isOff -> "off"
                    isWhitelist -> "whitelist"
                    else -> "blacklist"
                }

                val wlanPage = "/html/bbsp/wlanmacfilter/wlanmacfilter.asp"
                val (_, pageHtml) = routerRequest(wlanPage, "GET", null, null, "/index.asp")
                if (bodyHasHuaweiError(pageHtml) == "session_expired") {
                    reloginSilently()
                }

                val (verified, alertMsg, diag) = setMacFilterModeInWebView(expected)
                if (verified) {
                    lastFilterPolicy = expected
                }
                JSONObject().apply {
                    put("ok", verified)
                    put("diag", diag)
                    put(
                        "message",
                        if (verified) {
                            when {
                                isOff -> "تم إيقاف فلترة MAC على الراوتر بالكامل."
                                isWhitelist -> "تم تفعيل وضع القائمة البيضاء (Whitelist) على الراوتر."
                                else -> "تم تفعيل وضع القائمة السوداء (Blacklist) على الراوتر."
                            }
                        } else {
                            alertMsg.ifEmpty {
                                "لم يؤكد الراوتر تغيير وضع القائمة. يمكنك تغييره من «صفحة الراوتر ← حظر MAC»."
                            }
                        }
                    )
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "تعذّر تغيير وضع القائمة: ${e.message}")
                }.toString()
            }
        }

        @JavascriptInterface
        fun getLineStatsRaw(): String {
            return try {
                ensureMenuDiscovered()
                val paths = linkedSetOf(
                    "/html/ssmp/deviceinfo/deviceinfo.asp",
                    "/html/ssmp/deviceinfo/dslinfo.asp",
                    "/html/bbsp/waninfo/waninfo.asp",
                    "/html/bbsp/common/wan_list.asp",
                    "/html/bbsp/common/wan_list_info.asp",
                    "/html/bbsp/common/GetWanList.asp",
                    "/html/bbsp/common/wan_list_cache_wan.asp",
                    "/html/bbsp/common/wan_list_cache_waninfo.asp",
                    "/html/amp/dslinfo/dslinfo.asp",
                    "/html/bbsp/dslinfo/dslinfo.asp",
                    "/html/ssmp/common/getDeviceInfo.asp",
                    "/html/amp/xponinfo/xponinfo.asp",
                    "/api/ntwk/dslinfo",
                    "/api/system/deviceinfo",
                    "/api/ntwk/wan"
                )
                for (dp in discoveredMenuPaths) {
                    if (Regex("""dsl|wan|deviceinfo|line""", RegexOption.IGNORE_CASE).containsMatchIn(dp)) {
                        paths.add(dp)
                    }
                }
                val combined = StringBuilder()
                val diag = StringBuilder()
                var anyOk = false
                var redirectHits = 0
                val okPagesForDom = mutableListOf<String>()

                for (path in paths) {
                    try {
                        val (code, body) = routerRequest(path, "GET", null, null, "/index.asp", 3500, 5000)
                        val isRedirect = containsWindowLocation(body)
                        val isLoginPage = Regex("""txt_Username|login\.cgi""", RegexOption.IGNORE_CASE).containsMatchIn(body)
                        diag.append(path).append(" -> ").append(code)
                            .append(" (").append(body.length).append("b")
                            .append(if (isRedirect) ", redirect(window.location)" else if (isLoginPage) ", login" else "")
                            .append(")\n")
                        if (isRedirect) {
                            redirectHits++
                            continue
                        }
                        if (code in 200..299 && body.isNotBlank() && !isLoginPage) {
                            anyOk = true
                            combined.append("\n<!-- ").append(path).append(" -->\n").append(body)
                            if (path.endsWith(".asp") && (path.contains("dsl", true) || path.contains("waninfo", true) || path.contains("deviceinfo", true))) {
                                if (!path.contains("common/")) okPagesForDom.add(path)
                            }
                        }
                    } catch (e: Exception) {
                        diag.append(path).append(" -> ERR: ").append(e.message ?: "err").append("\n")
                    }
                }

                // Prioritize /html/ssmp/deviceinfo/dslinfo.asp first, then deviceinfo/waninfo pages, and extract structured table rows
                val orderedDomPages = okPagesForDom.sortedBy {
                    when {
                        it.contains("dslinfo", true) -> 0
                        it.contains("waninfo", true) -> 1
                        else -> 2
                    }
                }
                val domExtractJs = """
                    (function(){
                      var out = [];
                      var rows = document.querySelectorAll('tr');
                      for (var i = 0; i < rows.length; i++) {
                        var cells = rows[i].querySelectorAll('th,td');
                        if (cells.length > 0) {
                          var rowVals = [];
                          for (var j = 0; j < cells.length; j++) {
                            var txt = (cells[j].innerText || cells[j].textContent || '').replace(/\s+/g, ' ').trim();
                            if (txt) rowVals.push(txt);
                          }
                          if (rowVals.length >= 2) out.push(rowVals.join(' | '));
                        }
                      }
                      var bodyTxt = (document.body && document.body.innerText) ? document.body.innerText : '';
                      return out.join('\n') + '\n--- INNERTEXT ---\n' + bodyTxt;
                    })()
                """.trimIndent()
                for (domPage in orderedDomPages.take(3)) {
                    val domText = runPageInEngineWebView(
                        domPage,
                        domExtractJs,
                        800L,
                        5000L
                    )
                    if (!domText.isNullOrBlank()) {
                        combined.append("\n<!-- DOM_TEXT ").append(domPage).append(" -->\n").append(domText)
                    }
                }

                JSONObject().apply {
                    put("ok", anyOk)
                    put("raw", combined.toString())
                    if (!anyOk && redirectHits > 0) {
                        put("error", "أعاد الراوتر صفحة تحويل (window.location) بدل بيانات الخط.")
                    }
                    put("diag", diag.toString())
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("raw", "")
                    put("diag", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun getWifiInfoRaw(): String {
            return try {
                ensureMenuDiscovered()
                val paths = linkedSetOf(
                    "/html/amp/wlanbasic/WlanBasic.asp",
                    "/html/amp/wlanbasic/simplewificfg.asp",
                    "/html/amp/wlanbasic/wlan.asp",
                    "/html/amp/wlaninfo/wlaninfo.asp",
                    "/html/amp/common/wlan_list.asp",
                    "/api/ntwk/wlaninfo"
                )
                for (dp in discoveredMenuPaths) {
                    if (Regex("""wlan|wifi|ssid""", RegexOption.IGNORE_CASE).containsMatchIn(dp)) {
                        paths.add(dp)
                    }
                }
                val combined = StringBuilder()
                val diag = StringBuilder()
                var anyOk = false
                var redirectHits = 0
                var firstWlanBasicOk: String? = null

                for (path in paths) {
                    try {
                        val (code, body) = routerRequest(path, "GET", null, null, "/index.asp", 3500, 5000)
                        val isRedirect = containsWindowLocation(body)
                        val isLoginPage = Regex("""txt_Username|login\.cgi""", RegexOption.IGNORE_CASE).containsMatchIn(body)
                        diag.append(path).append(" -> ").append(code)
                            .append(" (").append(body.length).append("b")
                            .append(if (isRedirect) ", redirect(window.location)" else if (isLoginPage) ", login" else "")
                            .append(")\n")
                        if (isRedirect) {
                            redirectHits++
                            continue
                        }
                        if (code in 200..299 && body.isNotBlank() && !isLoginPage) {
                            anyOk = true
                            combined.append("\n<!-- ").append(path).append(" -->\n").append(body)
                            if (firstWlanBasicOk == null && (path.contains("WlanBasic", true) || path.contains("simplewificfg", true))) {
                                firstWlanBasicOk = path
                            }
                        }
                    } catch (e: Exception) {
                        diag.append(path).append(" -> ERR: ").append(e.message ?: "err").append("\n")
                    }
                }

                if (firstWlanBasicOk != null && !combined.contains("new stWlan", ignoreCase = true)) {
                    val domWifi = runPageInEngineWebView(
                        firstWlanBasicOk,
                        "(function(){return (document.body && document.body.innerText) ? document.body.innerText : '';})()",
                        650L,
                        4500L
                    )
                    if (!domWifi.isNullOrBlank()) {
                        combined.append("\n<!-- DOM_WIFI -->\n").append(domWifi)
                    }
                }

                JSONObject().apply {
                    put("ok", anyOk)
                    put("raw", combined.toString())
                    if (!anyOk && redirectHits > 0) {
                        put("error", "أعاد الراوتر صفحة تحويل (window.location) بدل إعدادات الواي فاي.")
                    }
                    put("diag", diag.toString())
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("raw", "")
                    put("diag", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun rebootRouter(): String {
            return try {
                ensureMenuDiscovered()
                val candidates = linkedMapOf(
                    "/html/ssmp/reset/reset.asp" to "/html/ssmp/reset/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/reset.asp",
                    "/html/ssmp/reset/reset_user.asp" to "/html/ssmp/reset/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/reset_user.asp",
                    "/html/ssmp/reset/e8creset.asp" to "/html/ssmp/reset/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/e8creset.asp",
                    "/html/ssmp/reboot/reboot.asp" to "/html/ssmp/reboot/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reboot/reboot.asp",
                    "/html/ssmp/devicemngt/reboot.asp" to "/html/ssmp/devicemngt/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/devicemngt/reboot.asp",
                    "/html/ssmp/accoutcfg/ontmngt.asp" to "/html/ssmp/accoutcfg/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/accoutcfg/ontmngt.asp",
                    "/html/ssmp/cfgfile/cfgfile.asp" to "/html/ssmp/cfgfile/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/cfgfile/cfgfile.asp"
                )
                for (dp in discoveredMenuPaths) {
                    if (Regex("""reset|reboot|restart|devmngt|ontmngt|restore""", RegexOption.IGNORE_CASE).containsMatchIn(dp)) {
                        if (!candidates.containsKey(dp)) {
                            val dir = dp.substringBeforeLast('/')
                            val reqFile = dp.trimStart('/')
                            candidates[dp] = "$dir/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=$reqFile"
                        }
                    }
                }

                val diag = StringBuilder()
                var sentOk = false
                var lastErr = ""

                for ((pagePath, defaultSetEndpoint) in candidates) {
                    val tag = pagePath.substringAfterLast('/').removeSuffix(".asp")
                    try {
                        var (getCode, html) = routerRequest(pagePath, "GET", null, null, "/index.asp", 3000, 4500)
                        if (bodyHasHuaweiError(html) == "session_expired" && reloginSilently()) {
                            diag.append("Auto-relogin succeeded\n")
                            val retry = routerRequest(pagePath, "GET", null, null, "/index.asp", 3000, 4500)
                            getCode = retry.first
                            html = retry.second
                        }
                        diag.append("GET ").append(tag).append(" -> ").append(getCode).append(" (").append(html.length).append("b)\n")
                        if (getCode !in 200..299 || html.isBlank()) continue
                        if (!html.contains("ResetBoard", true) && !html.contains("reboot", true)) continue

                        val dynamicSet = Regex("""['"]([^'"]*(?:set|reboot)\.cgi\?[^'"]+)['"]""", RegexOption.IGNORE_CASE)
                            .find(html)?.groupValues?.get(1)?.trimStart('/')?.let { "/$it" }
                            ?: defaultSetEndpoint

                        val token = fetchFreshToken(pagePath, html)
                        if (token.isEmpty()) {
                            diag.append("token=EMPTY on ").append(tag).append("\n")
                            continue
                        }
                        val body = "x.X_HW_Token=" + URLEncoder.encode(token, "UTF-8")
                        val (postCode, resp) = routerRequest(dynamicSet, "POST", body, null, pagePath, 4500, 6000)
                        val err = bodyHasHuaweiError(resp)
                        diag.append("POST ").append(tag).append(" -> ").append(postCode)
                            .append(" err=").append(err ?: "none").append(" (").append(resp.length).append("b)\n")
                        if ((postCode >= 400 || err != null) && resp.isNotBlank()) {
                            diag.append("RESP: ").append(resp.trim().take(1200)).append("\n")
                        }
                        if (err == "session_expired") {
                            lastErr = "انتهت جلسة الدخول للراوتر — أعد تسجيل الدخول."
                            break
                        }
                        if (postCode in 200..399 && err == null) {
                            sentOk = true
                            break
                        }
                    } catch (e: Exception) {
                        diag.append("ERR ").append(tag).append(": ").append(e.message ?: "err").append("\n")
                    }
                }

                if (!sentOk && discoveredMenuPaths.isNotEmpty()) {
                    diag.append("menu=").append(discoveredMenuPaths.take(16).joinToString(",")).append("\n")
                }

                JSONObject().apply {
                    put("ok", sentOk)
                    put("diag", diag.toString())
                    put(
                        "message",
                        if (sentOk) "تم تنفيذ أمر إعادة التشغيل! سينقطع الواي فاي لمدة دقيقة إلى دقيقتين ثم يعود."
                        else lastErr.ifEmpty {
                            if (!accountIsAdmin) {
                                "الراوتر رفض إعادة التشغيل لأن حسابك ($accountPrivilegeLevel) لا يملك صلاحية Admin كاملة. افتح «الراوتر ← النسخ الاحتياطي وإعادة التشغيل»."
                            } else {
                                "لم ينفذ الراوتر أمر إعادة التشغيل تلقائياً. افتح «الراوتر ← النسخ الاحتياطي وإعادة التشغيل»."
                            }
                        }
                    )
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "تعذّر إعادة التشغيل: ${e.message}")
                    put("diag", e.message ?: "error")
                }.toString()
            }
        }

        @JavascriptInterface
        fun applyParentalSchedule(
            mac: String,
            mode: String,
            startTime: String,
            endTime: String,
            daysCsv: String,
            enabled: Boolean
        ): String {
            return try {
                val normalizedMac = mac.trim().uppercase().replace("-", ":")
                val pagePath = "/html/bbsp/parentalctrl/parentalctrltime.asp"
                var (_, pageHtml) = routerRequest(pagePath, "GET", null, null, "/index.asp")
                if (bodyHasHuaweiError(pageHtml) == "session_expired" && reloginSilently()) {
                    pageHtml = routerRequest(pagePath, "GET", null, null, "/index.asp").second
                }
                val token = fetchFreshToken(pagePath, pageHtml)
                if (token.isEmpty()) {
                    return JSONObject().apply {
                        put("ok", false)
                        put("message", "لم يرجع الراوتر رمز X_HW_Token لصفحة الرقابة الأبوية. افتح «الرقابة الأبوية» من تبويب الراوتر.")
                    }.toString()
                }
                val body = listOf(
                    "x.MAC=" + URLEncoder.encode(normalizedMac, "UTF-8"),
                    "x.Mode=" + URLEncoder.encode(mode, "UTF-8"),
                    "x.StartTime=" + URLEncoder.encode(startTime, "UTF-8"),
                    "x.EndTime=" + URLEncoder.encode(endTime, "UTF-8"),
                    "x.RepeatDay=" + URLEncoder.encode(daysCsv, "UTF-8"),
                    "x.Enable=" + if (enabled) "1" else "0",
                    "x.X_HW_Token=" + URLEncoder.encode(token, "UTF-8")
                ).joinToString("&")
                val (code, resp) = routerRequest(pagePath, "POST", body, null, pagePath)
                val err = bodyHasHuaweiError(resp)
                val ok = code in 200..399 && err == null
                JSONObject().apply {
                    put("ok", ok)
                    put(
                        "message",
                        if (ok) "تم إرسال الجدول الزمني للراوتر (تحقق من تفعيله داخل صفحة الرقابة الأبوية)."
                        else "رفض الراوتر حفظ الجدول (كود $code${if (err != null) " / $err" else ""}). يختلف مسار الجدولة في بعض إصدارات WE."
                    )
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "تعذّر إرسال الجدول للراوتر: ${e.message}")
                }.toString()
            }
        }
    }
}
