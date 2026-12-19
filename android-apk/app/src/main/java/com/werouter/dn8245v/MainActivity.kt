package com.werouter.dn8245v

import android.annotation.SuppressLint
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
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
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.URL
import java.net.URLEncoder
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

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

        applyInsets()
        setupAppWebView()
        setupRawRouterWebView()
        setupEngineWebView()
        setupActions()
        setupBackNavigation()

        // Launch our own Arabic React UI directly inside the APK
        appWebView.loadUrl("file:///android_asset/web/index.html")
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
        wv.visibility = View.GONE
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(wv, true)
        wv.webChromeClient = WebChromeClient()
        wv.webViewClient = object : WebViewClient() {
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

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val target = engineTargetUrlPrefix
                if (target.isEmpty() || (url != null && url.contains(target))) {
                    enginePageLatch?.countDown()
                }
            }
        }
        findViewById<FrameLayout>(R.id.rootContainer).addView(
            wv,
            FrameLayout.LayoutParams(1, 1)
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

    private fun runPageInEngineWebView(
        path: String,
        jsAfterLoad: String,
        waitAfterLoadMs: Long = 550L,
        timeoutMs: Long = 5500L
    ): String? {
        val wv = engineWebView ?: return null
        if (Looper.myLooper() == Looper.getMainLooper()) return null
        val safePath = if (path.startsWith("/")) path else "/$path"
        val fullUrl = "$routerScheme://$routerHost$safePath"
        val loadLatch = CountDownLatch(1)
        engineTargetUrlPrefix = safePath.substringBefore('?')
        enginePageLatch = loadLatch

        runOnUiThread {
            syncCookiesToWebView()
            wv.loadUrl(fullUrl)
        }

        val loaded = loadLatch.await(timeoutMs, TimeUnit.MILLISECONDS)
        if (!loaded) return null
        if (waitAfterLoadMs > 0) {
            try {
                Thread.sleep(waitAfterLoadMs)
            } catch (_: InterruptedException) {
            }
        }

        val jsLatch = CountDownLatch(1)
        var jsResult: String? = null
        runOnUiThread {
            wv.evaluateJavascript(jsAfterLoad) { res ->
                jsResult = decodeEvaluatedJsString(res)
                jsLatch.countDown()
            }
        }
        jsLatch.await(2500L, TimeUnit.MILLISECONDS)
        syncWebViewCookiesBack()
        return jsResult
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
        syncCookiesToWebView()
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

    private fun captureCookies(conn: HttpURLConnection): List<String> {
        val captured = mutableListOf<String>()
        conn.headerFields?.forEach { (key, values) ->
            if (key != null && key.equals("Set-Cookie", ignoreCase = true)) {
                values.forEach { raw ->
                    captured.add(raw)
                    val pair = raw.substringBefore(";").trim()
                    val eq = pair.indexOf('=')
                    if (eq > 0) {
                        val name = pair.substring(0, eq).trim()
                        val value = pair.substring(eq + 1).trim()
                        if (value.isEmpty() || value.equals("\"\"", ignoreCase = true)) {
                            cookieJar.remove(name)
                        } else {
                            cookieJar[name] = value
                        }
                    }
                }
            }
        }
        return captured
    }

    /**
     * Scoped HTTPS trust helper used ONLY for private LAN router IPs
     * (Huawei DN8245V-56 uses a self-signed certificate on some WE firmware).
     */
    private fun configureLanSsl(conn: HttpsURLConnection) {
        val trustAll = arrayOf<TrustManager>(object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {}
            override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
        })
        val ctx = SSLContext.getInstance("TLS")
        ctx.init(null, trustAll, SecureRandom())
        conn.sslSocketFactory = ctx.socketFactory
        conn.setHostnameVerifier { hostname, _ -> isPrivateLanHost(hostname) }
    }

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
        val fullUrl = if (path.startsWith("http")) path else "$scheme://$routerHost$path"
        val conn = (URL(fullUrl).openConnection() as HttpURLConnection)
        if (conn is HttpsURLConnection && isPrivateLanHost(URL(fullUrl).host)) {
            configureLanSsl(conn)
        }
        conn.requestMethod = method
        conn.connectTimeout = connectTimeoutMs
        conn.readTimeout = readTimeoutMs
        conn.instanceFollowRedirects = false
        val ref = if (!refererPath.isNullOrBlank()) {
            val safeRef = if (refererPath.startsWith("/")) refererPath else "/$refererPath"
            "$scheme://$routerHost$safeRef"
        } else {
            "$scheme://$routerHost/"
        }
        conn.setRequestProperty("Referer", ref)
        conn.setRequestProperty("Origin", "$scheme://$routerHost")
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android)")
        val cookies = buildCookieHeader()
        if (cookies.isNotEmpty()) {
            conn.setRequestProperty("Cookie", cookies)
        }
        if (method == "POST" && formBody != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use {
                it.write(formBody)
                it.flush()
            }
        }
        val code = conn.responseCode
        val setCookies = captureCookies(conn)
        val stream = if (code >= 400) conn.errorStream else conn.inputStream
        val text = if (stream != null) {
            BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
        } else {
            ""
        }
        val location = conn.getHeaderField("Location")
        conn.disconnect()
        if (code in 301..303 && !location.isNullOrBlank()) {
            if (location.startsWith("https://")) {
                routerScheme = "https"
            }
        }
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
        return HttpResponseMeta(code, text, location, setCookies)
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
        val logoutToken = try {
            val (_, tkRaw) = routerRequest("/asp/GetRandCount.asp", "GET", null, scheme, "/", 1500, 2000)
            tkRaw.replace("\uFEFF", "").trim()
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
            Triple("/html/ssmp/common/logout.cgi", "POST", tkParam),
            Triple("/logout.cgi", "GET", null)
        )
        for ((ep, method, body) in logoutCalls) {
            try {
                val meta = routerRequestWithMeta(ep, method, body, scheme, "/index.asp", 1500, 2000)
                log.append(method).append(" ").append(ep).append(" -> ").append(meta.code).append("\n")
                if (meta.code in 200..399) break
            } catch (_: Exception) {
            }
        }
        cookieJar.clear()
        runOnUiThread {
            try {
                CookieManager.getInstance().removeAllCookies(null)
                CookieManager.getInstance().flush()
            } catch (_: Exception) {
            }
        }
        return log.toString()
    }

    private fun extractRouterLoginError(code: Int, body: String, location: String?): String {
        val loc = location ?: ""
        val locErrMatch = Regex("""(?:err|LoginErr|FailReason)=([^&\s]+)""", RegexOption.IGNORE_CASE).find(loc)
        if (locErrMatch != null) {
            val v = locErrMatch.groupValues[1].trim()
            if (v.isNotEmpty() && v != "0" && v != "none") {
                return "رد الراوتر برفض الدخول (Location: $loc)"
            }
        }

        val errInfoMatch = Regex(
            """(?:GetErrStr|ShowErr|ErrMsg|LoginFailStr|alert)\s*\(\s*["']([^"']{3,220})["']\s*\)""",
            RegexOption.IGNORE_CASE
        ).find(body)
        if (errInfoMatch != null) {
            val msg = errInfoMatch.groupValues[1].trim()
            if (!msg.contains("function", true)) return msg
        }

        val varErrMatch = Regex(
            """(?:var\s+(?:errStr|ErrorMsg|LoginErrStr|FailInfo)\s*=\s*|innerHTML\s*=\s*)["']([^"']{4,200})["']""",
            RegexOption.IGNORE_CASE
        ).find(body)
        if (varErrMatch != null) {
            return varErrMatch.groupValues[1].trim()
        }

        val visibleErrMatch = Regex(
            """<(?:div|span|p|td)[^>]*\b(?:id|class)=["'][^"']*(?:err|warn|loginfail)[^"']*["'][^>]*>([\s\S]*?)</(?:div|span|p|td)>""",
            RegexOption.IGNORE_CASE
        ).find(body)
        if (visibleErrMatch != null && !Regex("""display\s*:\s*none""", RegexOption.IGNORE_CASE).containsMatchIn(visibleErrMatch.value)) {
            val cleaned = visibleErrMatch.groupValues[1].replace(Regex("""<[^>]+>"""), " ").replace(Regex("""\s+"""), " ").trim()
            if (cleaned.length >= 4 && !Regex("""UserName|PassWord|Username|Password""", RegexOption.IGNORE_CASE).containsMatchIn(cleaned)) {
                return cleaned
            }
        }

        val hexErr = bodyHasHuaweiError(body)
        if (hexErr != null && hexErr != "session_expired") {
            return "رفض الراوتر تسجيل الدخول ($hexErr)"
        }

        val errCodeNum = Regex("""(?:LoginTimes|ErrValue|errCode)\s*[:=]\s*["']?(-?\d+)""", RegexOption.IGNORE_CASE).find(body)?.groupValues?.get(1)
        if (errCodeNum != null && errCodeNum != "0") {
            return "رد الراوتر برفض الدخول (HTTP $code, code=$errCodeNum)"
        }

        if (code >= 400) {
            val plain = body
                .replace(Regex("""<script[\s\S]*?</script>""", RegexOption.IGNORE_CASE), " ")
                .replace(Regex("""<style[\s\S]*?</style>""", RegexOption.IGNORE_CASE), " ")
                .replace(Regex("""<[^>]+>"""), " ")
                .replace(Regex("""\s+"""), " ")
                .trim()
            if (plain.isNotEmpty()) {
                return "HTTP $code: ${plain.take(220)}"
            }
            return "رفض الراوتر الطلب (HTTP $code)"
        }
        return ""
    }

    private fun isAnotherAdminSessionError(errText: String, body: String, location: String?): Boolean {
        val combined = "$errText\n${location ?: ""}\n$body"
        return Regex(
            """already\s*log|another\s*(?:user|admin)|other\s*user|has\s*logged|too\s*many\s*(?:users|sessions|login)|session\s*(?:exist|active|full|busy|occupied)|(?:user|admin)\s*is\s*(?:online|logged)|0xf7205001|LoginTimes\s*[:=]\s*["']?-\d""",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(combined)
    }

    private fun hasActiveSidCookie(): Boolean = cookieJar.keys.any {
        it.equals("sid", ignoreCase = true) ||
            (it.contains("sid", ignoreCase = true) && !cookieJar[it].isNullOrBlank())
    }

    private fun containsWindowLocation(body: String): Boolean =
        body.contains("window.location", ignoreCase = true)

    private fun isJsSslRedirectStub(meta: HttpResponseMeta): Boolean {
        if (meta.location?.startsWith("https://", ignoreCase = true) == true) return true
        val b = meta.body
        return (b.contains("SSLPort") && b.contains("SSLHostIp") && b.contains("https://", ignoreCase = true)) ||
            Regex("""window\.location\s*=\s*["']https://""", RegexOption.IGNORE_CASE).containsMatchIn(b)
    }

    private fun evaluateLoginAttempt(meta: HttpResponseMeta, hadSidBefore: Boolean): Triple<Boolean, String, Boolean> {
        val loc = meta.location ?: ""
        var errText = extractRouterLoginError(meta.code, meta.body, meta.location)
        val bodyLower = meta.body.lowercase()
        val hasErrQuery = loc.contains("err=", ignoreCase = true) || bodyLower.contains("err=")
        val redirectsToMain = meta.code in 301..303 &&
            (loc.contains("index.asp", true) || loc.contains("frame.asp", true) || loc.contains("mainpage.asp", true)) &&
            !hasErrQuery

        val setSidNew = meta.setCookies.any { sc ->
            val pair = sc.substringBefore(";").trim()
            val k = pair.substringBefore("=").trim()
            val v = pair.substringAfter("=", "").trim()
            (k.equals("sid", true) || k.contains("sid", true)) && v.isNotEmpty()
        }
        val hasSid = setSidNew || (!hadSidBefore && hasActiveSidCookie())
        val explicitLoginFormReturned = Regex("""id=["']txt_Password["']|name=["']PassWord["']""", RegexOption.IGNORE_CASE)
            .containsMatchIn(meta.body)
        val hasWinLoc = containsWindowLocation(meta.body)
        val jsRedirectsToMainWithSid = setSidNew &&
            (bodyLower.contains("index.asp") || bodyLower.contains("frame.asp") || bodyLower.contains("mainpage.asp")) &&
            !bodyLower.contains("sslport") &&
            !bodyLower.contains("txt_password") &&
            !hasErrQuery &&
            errText.isEmpty()

        // Any response containing window.location (without a genuine sid redirect to mainpage) is a redirect/error, never success!
        if (hasWinLoc && !jsRedirectsToMainWithSid && errText.isEmpty()) {
            errText = "أعاد الراوتر صفحة تحويل (window.location) بدل إتمام تسجيل الدخول"
        }

        val succeeded = !hasErrQuery &&
            errText.isEmpty() &&
            !explicitLoginFormReturned &&
            (!hasWinLoc || jsRedirectsToMainWithSid) &&
            (setSidNew || hasSid || redirectsToMain || jsRedirectsToMainWithSid)

        // Fallback to alternate endpoint (/login.cgi <-> /asp/Login.asp) if this endpoint returned 403/404/405 or didn't set a session cookie and didn't report an auth error
        val shouldTryAlternateEndpoint = !succeeded &&
            !setSidNew &&
            !hasErrQuery &&
            (errText.isEmpty() || meta.code == 403 || meta.code == 404 || meta.code == 405)

        return Triple(succeeded, errText, shouldTryAlternateEndpoint)
    }

    private fun executeSingleLoginFlow(
        scheme: String,
        username: String,
        password: String,
        tracePrefix: String = ""
    ): Triple<Boolean, String, String> {
        val trace = StringBuilder(tracePrefix)
        routerScheme = scheme
        cookieJar.clear()

        // 1. Touch the real login entry page ('/' first, then '/login.asp', then '/asp/Login.asp')
        // so we acquire initial cookies, proper Referer, and detect exact form action (/login.cgi vs /asp/Login.asp)
        var loginPagePath = "/"
        var loginPageHtml = ""
        for (candidatePage in listOf("/", "/login.asp", "/asp/Login.asp")) {
            try {
                var currentPath = candidatePage
                var initMeta = routerRequestWithMeta(currentPath, "GET", null, scheme, "/", 3000, 4500)
                var hops = 0
                while (initMeta.code in 301..303 && !initMeta.location.isNullOrBlank() && hops < 2) {
                    val loc = initMeta.location!!
                    if (scheme == "http" && loc.startsWith("https://", ignoreCase = true)) {
                        throw IllegalStateException("REDIRECT_TO_HTTPS")
                    }
                    val nextPath = if (loc.startsWith("http", true)) {
                        Uri.parse(loc).encodedPath ?: "/"
                    } else if (loc.startsWith("/")) {
                        loc
                    } else {
                        "/$loc"
                    }
                    currentPath = nextPath
                    initMeta = routerRequestWithMeta(currentPath, "GET", null, scheme, "/", 3000, 4500)
                    hops++
                }
                if (scheme == "http" && isJsSslRedirectStub(initMeta)) {
                    trace.append("HTTP returned SSLPort JS redirect -> switching to HTTPS\n")
                    lastLoginTrace = trace.toString()
                    throw IllegalStateException("REDIRECT_TO_HTTPS")
                }
                trace.append("GET ").append(scheme).append("://").append(routerHost).append(currentPath)
                    .append(" -> ").append(initMeta.code)
                    .append(" len=").append(initMeta.body.length)
                    .append(" cookies=").append(cookieJar.keys.joinToString(",")).append("\n")
                if (initMeta.code in 200..299 && initMeta.body.isNotBlank()) {
                    loginPagePath = currentPath
                    loginPageHtml = initMeta.body
                    break
                }
            } catch (e: IllegalStateException) {
                if (e.message == "REDIRECT_TO_HTTPS") throw e
                trace.append("GET ").append(candidatePage).append(" -> ERR: ").append(e.message).append("\n")
            } catch (e: Exception) {
                trace.append("GET ").append(candidatePage).append(" -> ERR: ").append(e.message).append("\n")
            }
        }

        val detectedActionRaw = Regex(
            """(?:action\s*=|setAction\s*\(\s*|SubmitForm\s*\(\s*)["']/?([^"'\s)]*(?:login\.cgi|Login\.asp))["']""",
            RegexOption.IGNORE_CASE
        ).find(loginPageHtml)?.groupValues?.get(1)
        val detectedAction = detectedActionRaw?.let { if (it.startsWith("/")) it else "/$it" }
        val hasLoginCgiHint = detectedAction?.contains("login.cgi", true) == true ||
            loginPageHtml.contains("login.cgi", ignoreCase = true)
        val endpointsToTry = when {
            detectedAction != null && detectedAction.contains("Login.asp", true) ->
                listOf(detectedAction, "/login.cgi")
            detectedAction != null && detectedAction.contains("login.cgi", true) ->
                listOf(detectedAction, "/asp/Login.asp")
            hasLoginCgiHint || loginPagePath == "/" ->
                listOf("/login.cgi", "/asp/Login.asp")
            else ->
                listOf("/asp/Login.asp", "/login.cgi")
        }.distinct()
        trace.append("loginPage=").append(loginPagePath)
            .append(" detectedAction=").append(detectedAction ?: "auto")
            .append(" order=").append(endpointsToTry.joinToString(" -> ")).append("\n")

        val b64Pass = Base64.encodeToString(password.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)

        fun attemptEndpoint(endpoint: String): Triple<Boolean, String, Boolean> {
            // Standard Huawei login JS sets Cookie=body:Language:english:id=-1 before submitting /login.cgi
            if (endpoint.contains("login.cgi", true) && !cookieJar.containsKey("Cookie")) {
                cookieJar["Cookie"] = "body:Language:english:id=-1"
            }

            val randMeta = routerRequestWithMeta("/asp/GetRandCount.asp", "GET", null, scheme, loginPagePath, 3500, 5000)
            if (scheme == "http" && isJsSslRedirectStub(randMeta)) {
                trace.append("GET /asp/GetRandCount.asp returned SSLPort JS redirect -> switching to HTTPS\n")
                lastLoginTrace = trace.toString()
                throw IllegalStateException("REDIRECT_TO_HTTPS")
            }
            val randToken = randMeta.body.replace("\uFEFF", "").trim()
            trace.append("GET /asp/GetRandCount.asp -> ").append(randMeta.code)
                .append(" tokenLen=").append(randToken.length)
                .append(" cookies=").append(cookieJar.keys.joinToString(",")).append("\n")

            if (containsWindowLocation(randMeta.body) || randToken.startsWith("<") || randToken.length > 256) {
                lastLoginMethod = "GET"
                lastLoginUrl = "$scheme://$routerHost/asp/GetRandCount.asp"
                lastLoginBody = ""
                lastLoginCode = randMeta.code
                lastLoginResponse = "Redirect/HTML returned instead of token:\n\n${randMeta.body.take(4000)}"
                lastLoginTime = nowTimeStr()
                trace.append("REJECTED GetRandCount.asp (contains window.location or HTML redirect instead of token)\n")
                lastLoginTrace = trace.toString()
                return Triple(
                    false,
                    "استجاب الراوتر بصفحة تحويل (window.location) بدل رمز الدخول من /asp/GetRandCount.asp",
                    false
                )
            }

            val formBody = listOf(
                "UserName=" + URLEncoder.encode(username, "UTF-8"),
                "PassWord=" + URLEncoder.encode(b64Pass, "UTF-8"),
                "Language=english",
                "x.X_HW_Token=" + URLEncoder.encode(randToken, "UTF-8")
            ).joinToString("&")

            val hadSidBefore = hasActiveSidCookie()
            val postMeta = routerRequestWithMeta(endpoint, "POST", formBody, scheme, loginPagePath, 4500, 6000)
            if (scheme == "http" && isJsSslRedirectStub(postMeta)) {
                trace.append("POST ").append(endpoint).append(" returned SSLPort JS redirect -> switching to HTTPS\n")
                lastLoginTrace = trace.toString()
                throw IllegalStateException("REDIRECT_TO_HTTPS")
            }
            val cookieSummary = postMeta.setCookies.joinToString(" | ") { it.substringBefore(";") }
            trace.append("POST ").append(endpoint).append(" -> ").append(postMeta.code)
                .append(" loc=").append(postMeta.location ?: "-")
                .append(" setCookie=[").append(cookieSummary).append("]")
                .append(" bodyLen=").append(postMeta.body.length).append("\n")

            lastLoginMethod = "POST"
            lastLoginUrl = "$scheme://$routerHost$endpoint"
            lastLoginBody = "UserName=${URLEncoder.encode(username, "UTF-8")}&PassWord=<base64:${b64Pass.length}b>&Language=english&x.X_HW_Token=${URLEncoder.encode(randToken, "UTF-8")}"
            lastLoginCode = postMeta.code
            lastLoginResponse = buildString {
                append("HTTP ").append(postMeta.code)
                if (!postMeta.location.isNullOrBlank()) append(" | Location: ").append(postMeta.location)
                if (cookieSummary.isNotEmpty()) append("\nSet-Cookie: ").append(cookieSummary)
                append("\n\n").append(postMeta.body.take(4000))
            }
            lastLoginTime = nowTimeStr()

            val fromLogin = extractOntToken(postMeta.body)
            if (fromLogin.isNotEmpty()) sessionEmbeddedToken = fromLogin

            val (ok, errText, tryAlt) = evaluateLoginAttempt(postMeta, hadSidBefore)
            if (!ok && isAnotherAdminSessionError(errText, postMeta.body, postMeta.location)) {
                trace.append("Detected open admin session -> cleaning via logout\n")
                trace.append(performCleanLogout(scheme))
                try {
                    Thread.sleep(450L)
                } catch (_: InterruptedException) {
                }
                if (endpoint.contains("login.cgi", true) && !cookieJar.containsKey("Cookie")) {
                    cookieJar["Cookie"] = "body:Language:english:id=-1"
                }
                val retryRand = routerRequestWithMeta("/asp/GetRandCount.asp", "GET", null, scheme, loginPagePath, 3500, 5000)
                val retryToken = retryRand.body.replace("\uFEFF", "").trim()
                val retryBody = listOf(
                    "UserName=" + URLEncoder.encode(username, "UTF-8"),
                    "PassWord=" + URLEncoder.encode(b64Pass, "UTF-8"),
                    "Language=english",
                    "x.X_HW_Token=" + URLEncoder.encode(retryToken, "UTF-8")
                ).joinToString("&")
                val retryMeta = routerRequestWithMeta(endpoint, "POST", retryBody, scheme, loginPagePath, 4500, 6000)
                val retryCookies = retryMeta.setCookies.joinToString(" | ") { it.substringBefore(";") }
                trace.append("RETRY POST ").append(endpoint).append(" -> ").append(retryMeta.code)
                    .append(" setCookie=[").append(retryCookies).append("]\n")
                lastLoginCode = retryMeta.code
                lastLoginBody = "UserName=${URLEncoder.encode(username, "UTF-8")}&PassWord=<base64:${b64Pass.length}b>&Language=english&x.X_HW_Token=${URLEncoder.encode(retryToken, "UTF-8")}"
                lastLoginResponse = buildString {
                    append("HTTP ").append(retryMeta.code)
                    if (!retryMeta.location.isNullOrBlank()) append(" | Location: ").append(retryMeta.location)
                    if (retryCookies.isNotEmpty()) append("\nSet-Cookie: ").append(retryCookies)
                    append("\n\n").append(retryMeta.body.take(4000))
                }
                val retryEval = evaluateLoginAttempt(retryMeta, false)
                return retryEval
            }
            return Triple(ok, errText, tryAlt)
        }

        var ok = false
        var errText = ""
        for ((idx, endpoint) in endpointsToTry.withIndex()) {
            val attempt = attemptEndpoint(endpoint)
            ok = attempt.first
            errText = attempt.second
            val tryAlt = attempt.third
            if (ok || !tryAlt || idx == endpointsToTry.lastIndex) break
            trace.append(endpoint).append(" returned non-auth rejection -> trying ").append(endpointsToTry[idx + 1]).append("\n")
        }

        lastLoginTrace = trace.toString()
        return Triple(ok, errText, trace.toString())
    }

    private fun reloginSilently(): Boolean {
        if (lastPassword.isEmpty()) return false
        return try {
            performCleanLogout(routerScheme)
            val (ok, _, _) = executeSingleLoginFlow(routerScheme, lastUsername, lastPassword)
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

    private fun runWlanMacFilterActionInWebView(
        normalizedMac: String,
        block: Boolean,
        targetPolicy: String = "blacklist"
    ): String {
        val macColon = normalizedMac.uppercase().replace("-", ":")
        val macDash = macColon.replace(":", "-")
        val js = if (block) {
            """
            (function() {
              try {
                if (typeof EnableMacFilter === 'function') { /* check */ }
                var chk = document.querySelector('#EnableMacFilter, input[type="checkbox"][id*="Enable" i]');
                if (chk && !chk.checked) { chk.click(); }
                var modeSel = document.querySelector('#FilterMode, select[id*="Mode" i], select[id*="Policy" i]');
                if (modeSel) {
                  modeSel.value = '${if (targetPolicy == "whitelist") "1" else "0"}';
                  if (typeof modeSel.onchange === 'function') modeSel.onchange();
                }
                if (typeof clickAdd === 'function') {
                  try { clickAdd('MacFilterConfigList'); } catch(e1) {}
                  try { clickAdd('WlanMacFilter'); } catch(e2) {}
                }
                var newBtn = document.querySelector('#Newbutton, input[id*="New" i], button[id*="New" i]');
                if (newBtn) newBtn.click();
                var macInput = document.querySelector('#SourceMACAddress, input[id*="MAC" i], input[name*="MAC" i]');
                if (!macInput) return 'NO_MAC_INPUT';
                macInput.value = ${JSONObject.quote(macColon)};
                var applyBtn = document.querySelector('#btnApply_ex, #btnApply, input[id*="Apply" i], button[id*="Apply" i]');
                if (applyBtn) {
                  applyBtn.click();
                  return 'CLICKED_APPLY';
                }
                if (typeof Submit === 'function') { Submit(); return 'CALLED_SUBMIT'; }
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
                var targetColon = ${JSONObject.quote(macColon)};
                var targetDash = ${JSONObject.quote(macDash)};
                var rows = document.querySelectorAll('tr');
                var checked = 0;
                for (var i = 0; i < rows.length; i++) {
                  var txt = (rows[i].innerText || '').toUpperCase();
                  if (txt.indexOf(targetColon) !== -1 || txt.indexOf(targetDash) !== -1) {
                    var cb = rows[i].querySelector('input[type="checkbox"]');
                    if (cb) { cb.checked = true; checked++; }
                  }
                }
                if (checked === 0) return 'NO_ROW_CHECKBOX';
                var delBtn = document.querySelector('#DeleteButton, #btnDelete_ex, input[id*="Delete" i], button[id*="Delete" i]');
                if (delBtn) { delBtn.click(); return 'CLICKED_DELETE_' + checked; }
                if (typeof clickRemove === 'function') { clickRemove(); return 'CALLED_CLICKREMOVE_' + checked; }
                return 'NO_DELETE_BTN';
              } catch (err) {
                return 'JS_ERR:' + err.message;
              }
            })();
            """.trimIndent()
        }
        return runPageInEngineWebView(
            "/html/bbsp/wlanmacfilter/wlanmacfilter.asp",
            js,
            700L,
            5500L
        ) ?: "WEBVIEW_TIMEOUT"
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

                // If a previous session cookie exists in this app, cleanly log out first
                if (cookieJar.isNotEmpty()) {
                    performCleanLogout(routerScheme)
                }

                var connected = false
                var routerErrText = ""
                var networkErr = ""

                // Always use HTTPS first (router redirects HTTP -> https://...:443); fallback to HTTP only if HTTPS fails at socket/TLS level
                try {
                    val (okHttps, errHttps, _) = executeSingleLoginFlow("https", lastUsername, password)
                    connected = okHttps
                    routerErrText = errHttps
                } catch (e: Exception) {
                    val prefix = "https://${routerHost} network error (${e.message}) -> trying http\n"
                    networkErr = e.message ?: "خطأ شبكة"
                    try {
                        val (okHttp, errHttp, _) = executeSingleLoginFlow("http", lastUsername, password, prefix)
                        connected = okHttp
                        routerErrText = errHttp
                        networkErr = ""
                    } catch (e2: Exception) {
                        networkErr = e2.message ?: networkErr
                    }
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
                for (path in basePaths) {
                    try {
                        val (code, body) = routerRequest(path, "GET", null, null, "/index.asp")
                        if (containsWindowLocation(body)) {
                            redirectHits++
                            diagSummary.append(path).append(" -> REDIRECT (window.location)\n")
                            continue
                        }
                        if (code in 200..299 && body.isNotBlank()) {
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
                diag.append("addAction=").append(formMeta.addAction).append("\n")
                    .append("form ssids=").append(formMeta.ssidOptions.joinToString(","))
                    .append(" tpls=").append(formMeta.templateIds.joinToString(","))
                    .append(" params=[").append(formMeta.addParamsSummary).append("]\n")

                if (block) {
                    if (macExistsInFilterHtml(pageHtml, normalizedMac)) {
                        return JSONObject().apply {
                            put("ok", true)
                            put("message", "الجهاز $normalizedMac موجود بالفعل في قائمة الراوتر.")
                        }.toString()
                    }

                    val initialPolicy = parseFilterPolicyFromHtml(pageHtml)
                    var cachedHtml = pageHtml
                    var verified = false
                    var lastErr = ""
                    var firstFailureRawResponse = ""

                    // Step 1: Ensure MAC filter is enabled (x.WlanMacFilterRight=1) before adding
                    if (initialPolicy == "off" || initialPolicy.isEmpty()) {
                        val enableToken = fetchFreshToken(wlanPage, cachedHtml)
                        if (enableToken.isNotEmpty()) {
                            val enableBody = "x.WlanMacFilterRight=1&x.MacFilterPolicy=0&x.X_HW_Token=${URLEncoder.encode(enableToken, "UTF-8")}"
                            val (ec, eb) = routerRequest(formMeta.setAction, "POST", enableBody, null, wlanPage)
                            val ee = bodyHasHuaweiError(eb)
                            diag.append("PRE-SET Right=1 -> ").append(ec).append(" err=").append(ee ?: "none").append("\n")
                            if (ec >= 400 || ee != null) {
                                diag.append("PRE-SET BODY: ").append(eb.trim().take(1000)).append("\n")
                            }
                            val (_, refHtml) = routerRequest(wlanPage, "GET", null, null, wlanPage)
                            cachedHtml = refHtml
                            val afterPol = parseFilterPolicyFromHtml(refHtml)
                            if (afterPol.isNotEmpty()) lastFilterPolicy = afterPol
                            diag.append("post-enable policy=").append(afterPol).append("\n")
                        }
                    }

                    val macFormats = formatMacVariants(normalizedMac)
                    val targetSsids = formMeta.ssidOptions.take(2)
                    val tplCandidate = formMeta.templateIds.firstOrNull()

                    val payloadAttempts = mutableListOf<String>()
                    // Build mirrored payload using exact parameter order from AddSubmitParam first (if parsed)
                    if (formMeta.addFormParams.isNotEmpty()) {
                        for (macVal in macFormats) {
                            for (ssidVal in targetSsids) {
                                val mirrored = mutableListOf<String>()
                                for ((paramKey, paramExpr) in formMeta.addFormParams) {
                                    if (paramKey.equals("x.X_HW_Token", true)) continue
                                    val resolvedVal = when {
                                        paramKey.contains("MAC", true) -> macVal
                                        paramKey.contains("SSID", true) -> ssidVal
                                        paramKey.contains("Template", true) -> tplCandidate ?: ""
                                        paramKey.contains("Enable", true) -> "1"
                                        paramKey.contains("DeviceName", true) -> ""
                                        paramExpr.trim().startsWith("'") || paramExpr.trim().startsWith("\"") ->
                                            paramExpr.trim().trim('\'', '"')
                                        else -> ""
                                    }
                                    mirrored.add("${URLEncoder.encode(paramKey, "UTF-8")}=${URLEncoder.encode(resolvedVal, "UTF-8")}")
                                }
                                if (mirrored.isNotEmpty()) {
                                    payloadAttempts.add(mirrored.joinToString("&"))
                                }
                            }
                        }
                    }

                    for (macVal in macFormats) {
                        for (ssidVal in targetSsids) {
                            val baseFields = mutableListOf(
                                "x.SourceMACAddress=${URLEncoder.encode(macVal, "UTF-8")}",
                                "x.SSIDName=${URLEncoder.encode(ssidVal, "UTF-8")}"
                            )
                            if (!tplCandidate.isNullOrEmpty()) {
                                payloadAttempts.add(
                                    (baseFields + "x.TemplateID=${URLEncoder.encode(tplCandidate, "UTF-8")}").joinToString("&")
                                )
                            }
                            if (formMeta.hasDeviceNameField) {
                                payloadAttempts.add(
                                    (baseFields + "x.DeviceName=").joinToString("&")
                                )
                            }
                            payloadAttempts.add(baseFields.joinToString("&"))
                        }
                        payloadAttempts.add("x.SourceMACAddress=${URLEncoder.encode(macVal, "UTF-8")}")
                    }

                    val distinctAttempts = payloadAttempts.distinct()
                    var addedCount = 0
                    val triedSsidSucc = mutableSetOf<String>()

                    for (baseBody in distinctAttempts) {
                        val ssidTag = Regex("""x\.SSIDName=([^&]+)""").find(baseBody)?.groupValues?.get(1) ?: "ALL"
                        if (ssidTag != "ALL" && triedSsidSucc.contains(ssidTag)) continue

                        val candidateTokens = buildCandidateTokens(wlanPage, cachedHtml)
                        if (candidateTokens.isEmpty()) {
                            lastErr = "تعذّر استخراج رمز الجلسة (X_HW_Token)."
                            diag.append("token=EMPTY\n")
                            break
                        }

                        var hitCleanSuccess = false
                        for (tk in candidateTokens.take(2)) {
                            val fullBody = "$baseBody&x.X_HW_Token=${URLEncoder.encode(tk, "UTF-8")}"
                            val (postCode, postBody) = routerRequest(formMeta.addAction, "POST", fullBody, null, wlanPage)
                            val err = bodyHasHuaweiError(postBody)
                            diag.append("POST ").append(ssidTag).append(" (")
                                .append(if (baseBody.contains("-")) "dash" else "colon")
                                .append(") -> ").append(postCode)
                                .append(if (err != null) " err=$err" else " ok")
                                .append(" (").append(postBody.length).append("b)\n")

                            if ((postCode >= 400 || err != null) && firstFailureRawResponse.isEmpty() && postBody.isNotBlank()) {
                                firstFailureRawResponse = postBody.trim().take(1500)
                                diag.append("--- FULL POST RESPONSE (").append(postBody.length).append("b) ---\n")
                                    .append(firstFailureRawResponse).append("\n--- END RESPONSE ---\n")
                            }

                            if (err == "session_expired") {
                                lastErr = "انتهت جلسة الدخول للراوتر."
                                break
                            }
                            val (_, verifyHtml) = routerRequest(wlanPage, "GET", null, null, wlanPage)
                            cachedHtml = verifyHtml
                            if (macExistsInFilterHtml(verifyHtml, normalizedMac)) {
                                verified = true
                                addedCount++
                                if (ssidTag != "ALL") triedSsidSucc.add(ssidTag)
                                hitCleanSuccess = true
                                break
                            }
                            if (postCode in 200..399 && err == null) {
                                hitCleanSuccess = true
                                break
                            }
                        }
                        if (lastErr.isNotEmpty()) break
                        if (verified && (ssidTag == "ALL" || targetSsids.size <= 1 || triedSsidSucc.size >= targetSsids.size)) {
                            break
                        }
                        if (!hitCleanSuccess && addedCount == 0 && diag.lines().count { it.startsWith("POST ") } >= 5) {
                            break
                        }
                    }

                    // Step 2: Authentic router UI fallback inside hidden WebView using exact login session
                    if (!verified) {
                        val wvStep = runWlanMacFilterActionInWebView(normalizedMac, true, lastFilterPolicy)
                        diag.append("WebView -> ").append(wvStep).append("\n")
                        try {
                            Thread.sleep(500L)
                        } catch (_: InterruptedException) {
                        }
                        val (_, verifyHtml) = routerRequest(wlanPage, "GET", null, null, wlanPage)
                        cachedHtml = verifyHtml
                        if (macExistsInFilterHtml(verifyHtml, normalizedMac)) {
                            verified = true
                            addedCount++
                        }
                    }

                    // Step 3: Wired LAN macfilter.asp fallback (verified against LAN list)
                    if (!verified) {
                        val (lanCode, lanHtml) = routerRequest(lanPage, "GET", null, null, "/index.asp")
                        diag.append("GET macfilter -> ").append(lanCode).append(" (").append(lanHtml.length).append("b)\n")
                        if (lanCode in 200..299 && lanHtml.isNotBlank()) {
                            val token = fetchFreshToken(lanPage, lanHtml)
                            if (token.isNotEmpty()) {
                                val lanBody = "x.SourceMACAddress=${URLEncoder.encode(normalizedMac, "UTF-8")}&x.X_HW_Token=${URLEncoder.encode(token, "UTF-8")}"
                                val (lc, lb) = routerRequest(
                                    "/html/bbsp/macfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.MacFilter&RequestFile=html/bbsp/macfilter/macfilter.asp",
                                    "POST",
                                    lanBody,
                                    null,
                                    lanPage
                                )
                                diag.append("POST LAN -> ").append(lc).append(" err=").append(bodyHasHuaweiError(lb) ?: "none").append("\n")
                                val (_, vLan) = routerRequest(lanPage, "GET", null, null, lanPage)
                                if (macExistsInFilterHtml(vLan, normalizedMac)) {
                                    verified = true
                                }
                            }
                        }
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
                    var cachedHtml = pageHtml
                    var deletedCount = 0

                    for (pagePair in listOf(
                        Pair(wlanPage, formMeta.delAction),
                        Pair(lanPage, "/html/bbsp/macfilter/del.cgi?RequestFile=html/bbsp/macfilter/macfilter.asp")
                    )) {
                        val targetPage = pagePair.first
                        val delEndpoint = pagePair.second
                        if (targetPage == lanPage) {
                            val (_, lh) = routerRequest(lanPage, "GET", null, null, "/index.asp")
                            cachedHtml = lh
                        }
                        var safety = 0
                        while (safety < 4) {
                            safety++
                            val domains = findFilterDomainsForMac(cachedHtml, normalizedMac)
                            if (domains.isEmpty()) break
                            val token = fetchFreshToken(targetPage, cachedHtml)
                            if (token.isEmpty()) {
                                diag.append("del token=EMPTY on ").append(targetPage).append("\n")
                                break
                            }
                            val targetDomain = domains.first()
                            val body = "${URLEncoder.encode(targetDomain, "UTF-8")}=&x.X_HW_Token=${URLEncoder.encode(token, "UTF-8")}"
                            val (dc, db) = routerRequest(delEndpoint, "POST", body, null, targetPage)
                            diag.append("DEL ").append(targetDomain.takeLast(12)).append(" -> ").append(dc)
                                .append(" err=").append(bodyHasHuaweiError(db) ?: "none").append("\n")
                            val (_, afterHtml) = routerRequest(targetPage, "GET", null, null, targetPage)
                            cachedHtml = afterHtml
                            if (!macExistsInFilterHtml(afterHtml, normalizedMac) || findFilterDomainsForMac(afterHtml, normalizedMac).size < domains.size) {
                                deletedCount++
                            } else {
                                break
                            }
                        }
                    }

                    var stillPresent = macExistsInFilterHtml(
                        routerRequest(wlanPage, "GET", null, null, wlanPage).second,
                        normalizedMac
                    )
                    if (stillPresent) {
                        val wvDel = runWlanMacFilterActionInWebView(normalizedMac, false, lastFilterPolicy)
                        diag.append("WebView DEL -> ").append(wvDel).append("\n")
                        try {
                            Thread.sleep(500L)
                        } catch (_: InterruptedException) {
                        }
                        val afterWv = routerRequest(wlanPage, "GET", null, null, wlanPage).second
                        stillPresent = macExistsInFilterHtml(afterWv, normalizedMac)
                        if (!stillPresent) deletedCount++
                    }

                    val ok = !stillPresent && (deletedCount > 0 || !macExistsInFilterHtml(pageHtml, normalizedMac))

                    JSONObject().apply {
                        put("ok", ok)
                        put("diag", diag.toString())
                        put(
                            "message",
                            if (ok) "تم حذف $normalizedMac من قائمة الراوتر بنجاح!"
                            else "تعذّر حذف القاعدة تلقائياً من الراوتر. افتح «الراوتر ← حظر MAC»."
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
                val wlanPage = "/html/bbsp/wlanmacfilter/wlanmacfilter.asp"
                var (_, pageHtml) = routerRequest(wlanPage, "GET", null, null, "/index.asp")
                if (bodyHasHuaweiError(pageHtml) == "session_expired" && reloginSilently()) {
                    pageHtml = routerRequest(wlanPage, "GET", null, null, "/index.asp").second
                }
                val formMeta = parseWlanFilterFormMeta(pageHtml)
                val expected = when {
                    isOff -> "off"
                    isWhitelist -> "whitelist"
                    else -> "blacklist"
                }

                val bodies = if (isOff) {
                    listOf("x.WlanMacFilterRight=0")
                } else {
                    val p = if (isWhitelist) "1" else "0"
                    listOf(
                        "x.WlanMacFilterRight=1&x.MacFilterPolicy=$p",
                        "x.WlanMacFilterRight=1&x.WlanMacFilterPolicy=$p"
                    )
                }

                var cachedHtml = pageHtml
                var verified = false
                var lastCode = 0
                val diag = StringBuilder()

                for (baseBody in bodies) {
                    val token = fetchFreshToken(wlanPage, cachedHtml)
                    if (token.isEmpty()) {
                        return JSONObject().apply {
                            put("ok", false)
                            put(
                                "message",
                                "تعذّر استخراج رمز X_HW_Token لتغيير الوضع. افتح «صفحة الراوتر ← حظر MAC»."
                            )
                        }.toString()
                    }
                    val fullBody = "$baseBody&x.X_HW_Token=${URLEncoder.encode(token, "UTF-8")}"
                    val (code, resp) = routerRequest(
                        formMeta.setAction,
                        "POST",
                        fullBody,
                        null,
                        wlanPage
                    )
                    lastCode = code
                    diag.append("SET ").append(baseBody).append(" -> ").append(code)
                        .append(" err=").append(bodyHasHuaweiError(resp) ?: "none").append("\n")

                    val (_, afterHtml) = routerRequest(wlanPage, "GET", null, null, wlanPage)
                    cachedHtml = afterHtml
                    val actual = parseFilterPolicyFromHtml(afterHtml)
                    diag.append("verified=").append(actual).append("\n")
                    if (actual == expected || (actual.isEmpty() && code in 200..399 && bodyHasHuaweiError(resp) == null)) {
                        verified = true
                        break
                    }
                }

                if (verified) {
                    lastFilterPolicy = expected
                }
                JSONObject().apply {
                    put("ok", verified)
                    put("diag", diag.toString())
                    put(
                        "message",
                        if (verified) {
                            when {
                                isOff -> "تم إيقاف فلترة MAC على الراوتر بالكامل."
                                isWhitelist -> "تم تفعيل وضع القائمة البيضاء (Whitelist) على الراوتر."
                                else -> "تم تفعيل وضع القائمة السوداء (Blacklist) على الراوتر."
                            }
                        } else {
                            "لم يؤكد الراوتر تغيير وضع القائمة (كود $lastCode). يمكنك تغييره من «صفحة الراوتر ← حظر MAC»."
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
