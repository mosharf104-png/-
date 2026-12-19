package com.werouter.dn8245v

import android.annotation.SuppressLint
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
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

    private var routerHost: String = "192.168.1.1"
    private var routerScheme: String = "http"
    private var lastUsername: String = "admin"
    private var lastPassword: String = ""
    private var rawAutoFilled: Boolean = false
    private var protectedMac: String = ""
    private var lastFilterPolicy: String = "blacklist"

    private val cookieJar = ConcurrentHashMap<String, String>()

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
        // Share cookies collected by native HttpURLConnection into WebView
        val cookieHeader = buildCookieHeader()
        if (cookieHeader.isNotEmpty()) {
            val cm = CookieManager.getInstance()
            cookieHeader.split("; ").forEach { pair ->
                cm.setCookie("$routerScheme://$routerHost/", pair)
            }
            cm.flush()
        }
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

    private fun captureCookies(conn: HttpURLConnection) {
        conn.headerFields?.forEach { (key, values) ->
            if (key != null && key.equals("Set-Cookie", ignoreCase = true)) {
                values.forEach { raw ->
                    val pair = raw.substringBefore(";").trim()
                    val eq = pair.indexOf('=')
                    if (eq > 0) {
                        val name = pair.substring(0, eq).trim()
                        val value = pair.substring(eq + 1).trim()
                        if (value.isNotEmpty()) cookieJar[name] = value
                    }
                }
            }
        }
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

    private fun routerRequest(
        path: String,
        method: String = "GET",
        formBody: String? = null,
        schemeOverride: String? = null,
        refererPath: String? = null,
        connectTimeoutMs: Int = 4500,
        readTimeoutMs: Int = 7000
    ): Pair<Int, String> {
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
        captureCookies(conn)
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
        return Pair(code, text)
    }

    private fun extractOntToken(html: String): String {
        val patterns = listOf(
            Regex("""id=["']hwonttoken["'][^>]*value=["']([^"']+)["']""", RegexOption.IGNORE_CASE),
            Regex("""value=["']([^"']+)["'][^>]*id=["']hwonttoken["']""", RegexOption.IGNORE_CASE),
            Regex("""name=["']onttoken["'][^>]*value=["']([^"']+)["']""", RegexOption.IGNORE_CASE),
            Regex("""value=["']([^"']+)["'][^>]*name=["']onttoken["']""", RegexOption.IGNORE_CASE),
            Regex("""(?:var|let)\s+(?:onttoken|hwonttoken|token)\s*=\s*["']([0-9a-fA-F]{16,})["']""", RegexOption.IGNORE_CASE)
        )
        for (p in patterns) {
            val m = p.find(html)
            if (m != null && m.groupValues[1].isNotBlank()) return m.groupValues[1].trim()
        }
        return ""
    }

    private fun fetchFreshToken(pagePath: String, cachedHtml: String = ""): String {
        val fromCached = extractOntToken(cachedHtml)
        if (fromCached.isNotEmpty()) return fromCached
        return try {
            val (_, html) = routerRequest(pagePath, "GET", null, null, pagePath, 3500, 5000)
            val found = extractOntToken(html)
            if (found.isNotEmpty()) return found
            val (_, rand) = routerRequest("/html/ssmp/common/GetRandToken.asp", "GET", null, null, pagePath, 3000, 4000)
            val cleanedRand = rand.replace("\uFEFF", "").trim()
            if (cleanedRand.matches(Regex("""^[0-9a-fA-F]{16,128}$"""))) return cleanedRand
            val (_, rand2) = routerRequest("/asp/GetRandCount.asp", "GET", null, null, pagePath, 3000, 4000)
            rand2.replace("\uFEFF", "").trim().takeIf { it.matches(Regex("""^[0-9a-fA-F]{16,128}$""")) } ?: ""
        } catch (_: Exception) {
            ""
        }
    }

    private fun extractFilterSsids(html: String): List<String> {
        val found = linkedSetOf<String>()
        val optRegex = Regex("""<option[^>]*value=["'](SSID\d+)["']""", RegexOption.IGNORE_CASE)
        for (m in optRegex.findAll(html)) {
            found.add(m.groupValues[1].uppercase())
        }
        val ctorRegex = Regex("""["'](SSID\d+)["']""", RegexOption.IGNORE_CASE)
        for (m in ctorRegex.findAll(html)) {
            val s = m.groupValues[1].uppercase()
            if (s == "SSID1" || s == "SSID5" || s == "SSID2") found.add(s)
        }
        if (found.isEmpty()) {
            found.add("SSID1")
            found.add("SSID5")
        }
        return found.toList()
    }

    private fun macExistsInFilterHtml(html: String, normalizedMac: String): Boolean {
        val upperHtml = html.uppercase().replace("-", ":")
        if (!upperHtml.contains(normalizedMac)) return false
        val rowRegex = Regex("""new\s+(?:stMacFilter\w*|MacFilterInfo\w*|WLANMacFilter\w*)\(([\s\S]*?)\)""")
        for (m in rowRegex.findAll(html)) {
            if (m.groupValues[1].uppercase().replace("-", ":").contains(normalizedMac)) {
                return true
            }
        }
        return false
    }

    private fun findFilterDomainsForMac(html: String, normalizedMac: String): List<String> {
        val domains = linkedSetOf<String>()
        val rowRegex = Regex("""new\s+(?:stMacFilter\w*|MacFilterInfo\w*|WLANMacFilter\w*)\(([\s\S]*?)\)""")
        for (m in rowRegex.findAll(html)) {
            val content = m.groupValues[1]
            if (content.uppercase().replace("-", ":").contains(normalizedMac)) {
                val firstArg = Regex("""["'](InternetGatewayDevice\.[^"']+)["']""")
                    .find(content)?.groupValues?.get(1)
                    ?: Regex("""["']([^"']+)["']""").find(content)?.groupValues?.get(1)
                if (!firstArg.isNullOrBlank()) domains.add(firstArg)
            }
        }
        return domains.toList()
    }

    private fun parseFilterPolicyFromHtml(html: String): String {
        val enabledMatch = Regex("""(?:WlanMacFilterRight|MacfilterRight|MacFilterRight)["']?\s*[:=]\s*["']?([01])""", RegexOption.IGNORE_CASE)
            .find(html)
        val policyMatch = Regex("""(?:MacFilterPolicy|WlanMacFilterPolicy|FilterMode)["']?\s*[:=]\s*["']?([01])""", RegexOption.IGNORE_CASE)
            .find(html)
        return when {
            enabledMatch?.groupValues?.get(1) == "0" -> "off"
            policyMatch?.groupValues?.get(1) == "1" -> "whitelist"
            policyMatch?.groupValues?.get(1) == "0" -> "blacklist"
            else -> ""
        }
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

    private fun reloginSilently(): Boolean {
        if (lastPassword.isEmpty()) return false
        return try {
            cookieJar.clear()
            val (_, tokenRaw) = routerRequest("/asp/GetRandCount.asp", "GET", null, routerScheme, "/", 3500, 5000)
            val randToken = tokenRaw.replace("\uFEFF", "").trim()
            val b64Pass = Base64.encodeToString(lastPassword.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
            val body = listOf(
                "UserName=" + URLEncoder.encode(lastUsername, "UTF-8"),
                "PassWord=" + URLEncoder.encode(b64Pass, "UTF-8"),
                "Language=english",
                "x.X_HW_Token=" + URLEncoder.encode(randToken, "UTF-8")
            ).joinToString("&")
            val (_, loginBody) = routerRequest("/login.cgi", "POST", body, routerScheme, "/", 4500, 6000)
            val hasSid = cookieJar.keys.any {
                it.equals("sid", ignoreCase = true) ||
                    it.equals("Cookie", ignoreCase = true) ||
                    it.contains("sid", ignoreCase = true)
            }
            if (hasSid) {
                try { routerRequest("/index.asp", "GET", null, routerScheme, "/", 3500, 5000) } catch (_: Exception) {}
            }
            hasSid && !loginBody.contains("err=", ignoreCase = true)
        } catch (_: Exception) {
            false
        }
    }

    inner class AndroidRouterBridge {

        @JavascriptInterface
        fun getVersionName(): String = "3.1.0"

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
        fun login(host: String, username: String, password: String): String {
            return try {
                routerHost = normalizeHost(host)
                lastUsername = username.trim()
                lastPassword = password
                cookieJar.clear()

                val schemes = listOf("http", "https")
                var connected = false
                var lastErr = ""

                for (scheme in schemes) {
                    try {
                        routerScheme = scheme
                        cookieJar.clear()
                        val (_, tokenRaw) = routerRequest("/asp/GetRandCount.asp", "GET", null, scheme)
                        val randToken = tokenRaw.replace("\uFEFF", "").trim()

                        val b64Pass = Base64.encodeToString(
                            password.toByteArray(Charsets.UTF_8),
                            Base64.NO_WRAP
                        )
                        val body = listOf(
                            "UserName=" + URLEncoder.encode(lastUsername, "UTF-8"),
                            "PassWord=" + URLEncoder.encode(b64Pass, "UTF-8"),
                            "Language=english",
                            "x.X_HW_Token=" + URLEncoder.encode(randToken, "UTF-8")
                        ).joinToString("&")

                        val (_, loginBody) = routerRequest("/login.cgi", "POST", body, scheme)
                        val hasSid = cookieJar.keys.any {
                            it.equals("sid", ignoreCase = true) ||
                            it.equals("Cookie", ignoreCase = true) ||
                            it.contains("sid", ignoreCase = true)
                        }
                        if (hasSid) {
                            // Some Huawei WE firmware builds require touching /index.asp to activate the session
                            try { routerRequest("/index.asp", "GET", null, scheme) } catch (_: Exception) {}
                        }

                        if (hasSid && !loginBody.contains("err=", ignoreCase = true)) {
                            connected = true
                            break
                        } else if (randToken.isNotEmpty()) {
                            lastErr = "اسم المستخدم أو كلمة المرور غير صحيحة."
                        }
                    } catch (e: Exception) {
                        lastErr = "تأكد من الاتصال بنفس واي فاي راوتر WE (${e.message ?: "خطأ شبكة"})."
                    }
                }

                JSONObject().apply {
                    put("ok", connected)
                    put(
                        "message",
                        if (connected) "تم الاتصال براوتر WE ($routerHost) بنجاح!"
                        else lastErr.ifEmpty { "تعذّر تسجيل الدخول. راجع بيانات الراوتر." }
                    )
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "تعذّر الاتصال بالراوتر: ${e.message}")
                }.toString()
            }
        }

        @JavascriptInterface
        fun getDevicesRaw(): String {
            return try {
                val candidatePaths = listOf(
                    "/html/bbsp/common/GetLanUserDevInfo.asp",
                    "/html/bbsp/userdevinfo/getuserdevinfo.asp",
                    "/html/bbsp/userdevinfo/userdevinfo.asp",
                    "/html/bbsp/common/GetLanUserDhcpInfo.asp",
                    "/html/bbsp/common/GetLanUserInfo.asp"
                )
                val probeArray = org.json.JSONArray()
                val combinedDevices = StringBuilder()
                val diagSummary = StringBuilder()

                for (path in candidatePaths) {
                    try {
                        val (code, body) = routerRequest(path, "GET")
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

                val (macCode, macRaw) = try {
                    routerRequest("/html/bbsp/wlanmacfilter/wlanmacfilter.asp", "GET")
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
                    put("macFilterRaw", macRaw)
                    put("filterPolicy", filterPolicy)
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

                if (block) {
                    if (macExistsInFilterHtml(pageHtml, normalizedMac)) {
                        return JSONObject().apply {
                            put("ok", true)
                            put("message", "الجهاز $normalizedMac موجود بالفعل في قائمة الراوتر.")
                        }.toString()
                    }

                    val initialPolicy = parseFilterPolicyFromHtml(pageHtml)
                    val ssids = extractFilterSsids(pageHtml)
                    var verified = false
                    var lastErr = ""

                    // Attempt 1: Add to each active SSID (2.4GHz + 5GHz) so dual-band phones are really blocked
                    val payloadAttempts = mutableListOf<Pair<String, String>>()
                    for (ssid in ssids.take(2)) {
                        payloadAttempts.add(
                            Pair(
                                "/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                                "x.SourceMACAddress=${URLEncoder.encode(normalizedMac, "UTF-8")}&x.SSIDName=${URLEncoder.encode(ssid, "UTF-8")}&x.Enable=1"
                            )
                        )
                        payloadAttempts.add(
                            Pair(
                                "/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                                "x.SourceMACAddress=${URLEncoder.encode(normalizedMac, "UTF-8")}&x.SSIDName=${URLEncoder.encode(ssid, "UTF-8")}"
                            )
                        )
                    }
                    // Attempt 2: Without SSIDName (some WE firmware applies to all SSIDs automatically)
                    payloadAttempts.add(
                        Pair(
                            "/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                            "x.SourceMACAddress=${URLEncoder.encode(normalizedMac, "UTF-8")}"
                        )
                    )

                    var cachedHtml = pageHtml
                    var addedCount = 0
                    val triedSsids = mutableSetOf<String>()

                    for ((endpoint, baseBody) in payloadAttempts) {
                        val ssidTag = Regex("""x\.SSIDName=([^&]+)""").find(baseBody)?.groupValues?.get(1) ?: "ALL"
                        if (ssidTag != "ALL" && triedSsids.contains(ssidTag)) continue

                        val token = fetchFreshToken(wlanPage, cachedHtml)
                        if (token.isEmpty()) {
                            lastErr = "تعذّر استخراج رمز onttoken (ربما انتهت الجلسة)."
                            diag.append("token=EMPTY\n")
                            break
                        }
                        val fullBody = "$baseBody&x.X_HW_Token=${URLEncoder.encode(token, "UTF-8")}"
                        val (postCode, postBody) = routerRequest(endpoint, "POST", fullBody, null, wlanPage)
                        val err = bodyHasHuaweiError(postBody)
                        diag.append("POST ").append(ssidTag).append(" -> ").append(postCode)
                            .append(if (err != null) " err=$err" else " ok").append("\n")

                        if (err == "session_expired") {
                            lastErr = "انتهت جلسة الدخول للراوتر — أعد تسجيل الدخول."
                            break
                        }

                        // Re-fetch to ACTUALLY verify the router saved the MAC!
                        val (_, verifyHtml) = routerRequest(wlanPage, "GET", null, null, wlanPage)
                        cachedHtml = verifyHtml
                        if (macExistsInFilterHtml(verifyHtml, normalizedMac)) {
                            verified = true
                            addedCount++
                            if (ssidTag != "ALL") triedSsids.add(ssidTag)
                            // If ALL succeeded or we already added SSID1 and there's no SSID5, stop.
                            // If SSID1 worked and SSID5 exists, continue loop to try SSID5 too!
                            if (ssidTag == "ALL" || ssids.size <= 1 || triedSsids.size >= 2) break
                        }
                    }

                    // Fallback: wired LAN macfilter.asp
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

                    // If the MAC was saved on the router, make sure filter wasn't OFF!
                    if (verified && initialPolicy == "off" && lastFilterPolicy == "off") {
                        val modeToken = fetchFreshToken(wlanPage, cachedHtml)
                        if (modeToken.isNotEmpty()) {
                            val modeBody = "x.WlanMacFilterRight=1&x.MacFilterPolicy=0&x.X_HW_Token=${URLEncoder.encode(modeToken, "UTF-8")}"
                            routerRequest(
                                "/html/bbsp/wlanmacfilter/set.cgi?x=InternetGatewayDevice.X_HW_Security&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                                "POST",
                                modeBody,
                                null,
                                wlanPage
                            )
                            lastFilterPolicy = "blacklist"
                            diag.append("Auto-enabled blacklist mode\n")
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
                                    "لم يقبل الراوتر إضافة $normalizedMac تلقائياً. افتح «الراوتر ← حظر MAC» أو راجع تفاصيل التشخيص في تبويب المزيد."
                                }
                            }
                        )
                    }.toString()
                } else {
                    // Delete ALL matching rules for this MAC (both 2.4G & 5G if present)
                    var cachedHtml = pageHtml
                    var deletedCount = 0

                    for (pagePair in listOf(
                        Pair(wlanPage, "/html/bbsp/wlanmacfilter/del.cgi?RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp"),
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

                    val stillPresent = macExistsInFilterHtml(
                        routerRequest(wlanPage, "GET", null, null, wlanPage).second,
                        normalizedMac
                    )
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
                                "تعذّر استخراج رمز onttoken لتغيير الوضع. افتح «صفحة الراوتر ← حظر MAC» لتغيير القائمة يدوياً."
                            )
                        }.toString()
                    }
                    val fullBody = "$baseBody&x.X_HW_Token=${URLEncoder.encode(token, "UTF-8")}"
                    val (code, resp) = routerRequest(
                        "/html/bbsp/wlanmacfilter/set.cgi?x=InternetGatewayDevice.X_HW_Security&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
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
                val paths = listOf(
                    "/html/ssmp/deviceinfo/deviceinfo.asp",
                    "/html/bbsp/waninfo/waninfo.asp",
                    "/html/bbsp/common/wan_list.asp",
                    "/html/bbsp/common/wan_list_info.asp",
                    "/html/bbsp/common/GetWanList.asp",
                    "/html/bbsp/common/wan_list_cache_wan.asp",
                    "/html/bbsp/common/wan_list_cache_waninfo.asp",
                    "/html/amp/dslinfo/dslinfo.asp",
                    "/html/bbsp/dslinfo/dslinfo.asp",
                    "/html/ssmp/deviceinfo/dslinfo.asp",
                    "/html/ssmp/common/getDeviceInfo.asp",
                    "/html/amp/xponinfo/xponinfo.asp",
                    "/api/ntwk/dslinfo",
                    "/api/system/deviceinfo",
                    "/api/ntwk/wan"
                )
                val combined = StringBuilder()
                val diag = StringBuilder()
                var anyOk = false
                for (path in paths) {
                    try {
                        val (code, body) = routerRequest(path, "GET", null, null, "/index.asp", 3500, 5000)
                        val isLoginPage = Regex("""txt_Username|login\.cgi""", RegexOption.IGNORE_CASE).containsMatchIn(body)
                        diag.append(path).append(" -> ").append(code)
                            .append(" (").append(body.length).append("b")
                            .append(if (isLoginPage) ", login" else "")
                            .append(")\n")
                        if (code in 200..299 && body.isNotBlank() && !isLoginPage) {
                            anyOk = true
                            combined.append("\n<!-- ").append(path).append(" -->\n").append(body)
                        }
                    } catch (e: Exception) {
                        diag.append(path).append(" -> ERR: ").append(e.message ?: "err").append("\n")
                    }
                }
                JSONObject().apply {
                    put("ok", anyOk)
                    put("raw", combined.toString())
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
                val paths = listOf(
                    "/html/amp/wlanbasic/WlanBasic.asp",
                    "/html/amp/wlanbasic/simplewificfg.asp",
                    "/html/amp/wlaninfo/wlaninfo.asp",
                    "/html/amp/common/wlan_list.asp",
                    "/api/ntwk/wlaninfo"
                )
                val combined = StringBuilder()
                val diag = StringBuilder()
                var anyOk = false
                for (path in paths) {
                    try {
                        val (code, body) = routerRequest(path, "GET", null, null, "/index.asp", 3500, 5000)
                        val isLoginPage = Regex("""txt_Username|login\.cgi""", RegexOption.IGNORE_CASE).containsMatchIn(body)
                        diag.append(path).append(" -> ").append(code)
                            .append(" (").append(body.length).append("b")
                            .append(if (isLoginPage) ", login" else "")
                            .append(")\n")
                        if (code in 200..299 && body.isNotBlank() && !isLoginPage) {
                            anyOk = true
                            combined.append("\n<!-- ").append(path).append(" -->\n").append(body)
                        }
                    } catch (e: Exception) {
                        diag.append(path).append(" -> ERR: ").append(e.message ?: "err").append("\n")
                    }
                }
                JSONObject().apply {
                    put("ok", anyOk)
                    put("raw", combined.toString())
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
                val candidates = listOf(
                    Triple(
                        "/html/ssmp/reset/reset.asp",
                        "/html/ssmp/reset/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reset/reset.asp",
                        "reset"
                    ),
                    Triple(
                        "/html/ssmp/reboot/reboot.asp",
                        "/html/ssmp/reboot/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/reboot/reboot.asp",
                        "reboot"
                    ),
                    Triple(
                        "/html/ssmp/accoutcfg/ontmngt.asp",
                        "/html/ssmp/accoutcfg/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=html/ssmp/accoutcfg/ontmngt.asp",
                        "ontmngt"
                    )
                )

                val diag = StringBuilder()
                var sentOk = false
                var lastErr = ""

                for ((pagePath, setEndpoint, tag) in candidates) {
                    try {
                        var (getCode, html) = routerRequest(pagePath, "GET", null, null, "/index.asp", 3500, 5000)
                        if (bodyHasHuaweiError(html) == "session_expired" && reloginSilently()) {
                            diag.append("Auto-relogin succeeded\n")
                            val retry = routerRequest(pagePath, "GET", null, null, "/index.asp", 3500, 5000)
                            getCode = retry.first
                            html = retry.second
                        }
                        diag.append("GET ").append(tag).append(" -> ").append(getCode).append(" (").append(html.length).append("b)\n")
                        if (getCode !in 200..299 || html.isBlank()) continue
                        val token = fetchFreshToken(pagePath, html)
                        if (token.isEmpty()) {
                            diag.append("token=EMPTY on ").append(tag).append("\n")
                            continue
                        }
                        val body = "x.X_HW_Token=" + URLEncoder.encode(token, "UTF-8")
                        val (postCode, resp) = routerRequest(setEndpoint, "POST", body, null, pagePath, 4500, 6000)
                        val err = bodyHasHuaweiError(resp)
                        diag.append("POST ").append(tag).append(" -> ").append(postCode)
                            .append(" err=").append(err ?: "none").append("\n")
                        if (err == "session_expired") {
                            lastErr = "انتهت جلسة الدخول للراوتر — أعد تسجيل الدخول ثم جرّب."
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

                JSONObject().apply {
                    put("ok", sentOk)
                    put("diag", diag.toString())
                    put(
                        "message",
                        if (sentOk) "تم تنفيذ أمر إعادة التشغيل! سينقطع الواي فاي لمدة دقيقة إلى دقيقتين ثم يعود."
                        else lastErr.ifEmpty {
                            "لم ينفذ الراوتر أمر إعادة التشغيل تلقائياً. افتح «الراوتر ← النسخ الاحتياطي وإعادة التشغيل»."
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
                        put("message", "لم يرجع الراوتر رمز onttoken لصفحة الرقابة الأبوية. افتح «الرقابة الأبوية» من تبويب الراوتر.")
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
