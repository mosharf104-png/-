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
        schemeOverride: String? = null
    ): Pair<Int, String> {
        val scheme = schemeOverride ?: routerScheme
        val fullUrl = if (path.startsWith("http")) path else "$scheme://$routerHost$path"
        val conn = (URL(fullUrl).openConnection() as HttpURLConnection)
        if (conn is HttpsURLConnection && isPrivateLanHost(URL(fullUrl).host)) {
            configureLanSsl(conn)
        }
        conn.requestMethod = method
        conn.connectTimeout = 5000
        conn.readTimeout = 8000
        conn.instanceFollowRedirects = false
        conn.setRequestProperty("Referer", "$scheme://$routerHost/")
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android)")
        val cookies = buildCookieHeader()
        if (cookies.isNotEmpty()) {
            conn.setRequestProperty("Cookie", cookies)
        }
        if (method == "POST" && formBody != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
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
            Regex("""name=["']onttoken["'][^>]*value=["']([^"']+)["']""", RegexOption.IGNORE_CASE),
            Regex("""value=["']([0-9a-fA-F]{24,})["'][^>]*name=["']onttoken["']""", RegexOption.IGNORE_CASE)
        )
        for (p in patterns) {
            val m = p.find(html)
            if (m != null) return m.groupValues[1].trim()
        }
        return ""
    }

    inner class AndroidRouterBridge {

        @JavascriptInterface
        fun getVersionName(): String = "3.0.0"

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

                val enabledMatch = Regex("""WlanMacFilterRight["']?\s*[:=]\s*["']?([01])""", RegexOption.IGNORE_CASE)
                    .find(macRaw)
                val policyMatch = Regex("""MacFilterPolicy["']?\s*[:=]\s*["']?([01])""", RegexOption.IGNORE_CASE)
                    .find(macRaw)
                    ?: Regex("""FilterMode["']?\s*[:=]\s*["']?([01])""", RegexOption.IGNORE_CASE)
                        .find(macRaw)
                val filterPolicy = when {
                    enabledMatch?.groupValues?.get(1) == "0" -> "off"
                    policyMatch?.groupValues?.get(1) == "1" -> "whitelist"
                    policyMatch?.groupValues?.get(1) == "0" -> "blacklist"
                    else -> ""
                }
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
                val (_, pageHtml) = routerRequest("/html/bbsp/wlanmacfilter/wlanmacfilter.asp")
                val token = extractOntToken(pageHtml)
                if (token.isEmpty()) {
                    return JSONObject().apply {
                        put("ok", false)
                        put("message", "تعذّر استخراج رمز onttoken من الراوتر. افتح «صفحة الراوتر ← حظر MAC».")
                    }.toString()
                }

                if (block) {
                    val body = listOf(
                        "x.SourceMACAddress=" + URLEncoder.encode(normalizedMac, "UTF-8"),
                        "x.SSIDName=SSID1",
                        "x.X_HW_Token=" + URLEncoder.encode(token, "UTF-8")
                    ).joinToString("&")
                    val (code, _) = routerRequest(
                        "/html/bbsp/wlanmacfilter/add.cgi?x=InternetGatewayDevice.X_HW_Security.WLANMacFilter&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                        "POST",
                        body
                    )
                    JSONObject().apply {
                        put("ok", code in 200..399)
                        put(
                            "message",
                            if (code in 200..399) "تم إرسال أمر حظر $normalizedMac للراوتر."
                            else "رفض الراوتر أمر الحظر (كود $code)."
                        )
                    }.toString()
                } else {
                    // Find exact instance domain path matching this MAC
                    val rowRegex = Regex("""new\s+(?:stMacFilter|MacFilterInfo|WLANMacFilter)\(([\s\S]*?)\)""")
                    var targetDomain: String? = null
                    for (m in rowRegex.findAll(pageHtml)) {
                        val content = m.groupValues[1]
                        if (content.uppercase().replace("-", ":").contains(normalizedMac)) {
                            val firstArg = Regex("""["']([^"']+)["']""").find(content)?.groupValues?.get(1)
                            if (!firstArg.isNullOrBlank()) {
                                targetDomain = firstArg
                                break
                            }
                        }
                    }
                    if (targetDomain.isNullOrBlank()) {
                        return JSONObject().apply {
                            put("ok", false)
                            put("message", "لم يتم العثور على قاعدة حظر لهذا الجهاز. افتح «صفحة الراوتر ← حظر MAC».")
                        }.toString()
                    }
                    val body = URLEncoder.encode(targetDomain, "UTF-8") + "=&x.X_HW_Token=" +
                        URLEncoder.encode(token, "UTF-8")
                    val (code, _) = routerRequest(
                        "/html/bbsp/wlanmacfilter/del.cgi?RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                        "POST",
                        body
                    )
                    JSONObject().apply {
                        put("ok", code in 200..399)
                        put(
                            "message",
                            if (code in 200..399) "تم إرسال أمر فك حظر $normalizedMac للراوتر."
                            else "رفض الراوتر أمر فك الحظر (كود $code)."
                        )
                    }.toString()
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "فشل تنفيذ الأمر: ${e.message}")
                }.toString()
            }
        }

        @JavascriptInterface
        fun setMacFilterMode(policy: String): String {
            return try {
                val normalized = policy.lowercase()
                val isOff = normalized == "off"
                val isWhitelist = normalized == "whitelist"
                val (_, pageHtml) = routerRequest("/html/bbsp/wlanmacfilter/wlanmacfilter.asp")
                val token = extractOntToken(pageHtml)
                if (token.isEmpty()) {
                    return JSONObject().apply {
                        put("ok", false)
                        put(
                            "message",
                            "تعذّر استخراج رمز onttoken لتغيير الوضع. افتح «صفحة الراوتر ← حظر MAC» لتغيير القائمة يدوياً."
                        )
                    }.toString()
                }
                val fields = mutableListOf<String>()
                if (isOff) {
                    fields.add("x.WlanMacFilterRight=0")
                } else {
                    fields.add("x.WlanMacFilterRight=1")
                    fields.add("x.MacFilterPolicy=" + if (isWhitelist) "1" else "0")
                }
                fields.add("x.X_HW_Token=" + URLEncoder.encode(token, "UTF-8"))
                val (code, _) = routerRequest(
                    "/html/bbsp/wlanmacfilter/set.cgi?x=InternetGatewayDevice.X_HW_Security&RequestFile=html/bbsp/wlanmacfilter/wlanmacfilter.asp",
                    "POST",
                    fields.joinToString("&")
                )
                if (code in 200..399) {
                    lastFilterPolicy = when {
                        isOff -> "off"
                        isWhitelist -> "whitelist"
                        else -> "blacklist"
                    }
                }
                JSONObject().apply {
                    put("ok", code in 200..399)
                    put(
                        "message",
                        if (code in 200..399) {
                            when {
                                isOff -> "تم إيقاف فلترة MAC على الراوتر بالكامل."
                                isWhitelist -> "تم تفعيل وضع القائمة البيضاء (Whitelist) على الراوتر."
                                else -> "تم تفعيل وضع القائمة السوداء (Blacklist) على الراوتر."
                            }
                        } else {
                            "رفض الراوتر تغيير وضع القائمة (كود $code). يمكنك تغييره من «صفحة الراوتر ← حظر MAC»."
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
                    "/html/amp/xponinfo/xponinfo.asp",
                    "/html/bbsp/common/wan_list_info.asp"
                )
                val combined = StringBuilder()
                val diag = StringBuilder()
                var anyOk = false
                for (path in paths) {
                    try {
                        val (code, body) = routerRequest(path, "GET")
                        diag.append(path).append(" -> ").append(code)
                            .append(" (").append(body.length).append("b)\n")
                        if (code in 200..299 && body.isNotBlank()) {
                            anyOk = true
                            combined.append("\n<!-- ").append(path).append(" -->\n").append(body)
                        }
                    } catch (e: Exception) {
                        diag.append(path).append(" -> ERR: ").append(e.message).append("\n")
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
                    "/html/amp/wlaninfo/wlaninfo.asp"
                )
                val combined = StringBuilder()
                val diag = StringBuilder()
                var anyOk = false
                for (path in paths) {
                    try {
                        val (code, body) = routerRequest(path, "GET")
                        diag.append(path).append(" -> ").append(code)
                            .append(" (").append(body.length).append("b)\n")
                        if (code in 200..299 && body.isNotBlank()) {
                            anyOk = true
                            combined.append("\n<!-- ").append(path).append(" -->\n").append(body)
                        }
                    } catch (e: Exception) {
                        diag.append(path).append(" -> ERR: ").append(e.message).append("\n")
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
                val tokenSources = listOf(
                    "/html/ssmp/accoutcfg/ontmngt.asp",
                    "/html/ssmp/reset/reset.asp"
                )
                var token = ""
                var reqFile = "html/ssmp/accoutcfg/ontmngt.asp"
                for (src in tokenSources) {
                    try {
                        val (code, html) = routerRequest(src, "GET")
                        if (code in 200..299) {
                            val found = extractOntToken(html)
                            if (found.isNotEmpty()) {
                                token = found
                                reqFile = src.removePrefix("/")
                                break
                            }
                        }
                    } catch (_: Exception) {}
                }
                if (token.isEmpty()) {
                    return JSONObject().apply {
                        put("ok", false)
                        put("message", "تعذّر استخراج رمز onttoken لإعادة التشغيل. افتح «النسخ الاحتياطي وإعادة التشغيل» من تبويب الراوتر.")
                    }.toString()
                }
                val body = "x.X_HW_Token=" + URLEncoder.encode(token, "UTF-8")
                val (code, _) = routerRequest(
                    "/html/ssmp/accoutcfg/set.cgi?x=InternetGatewayDevice.X_HW_DEBUG.SMP.DM.ResetBoard&RequestFile=$reqFile",
                    "POST",
                    body
                )
                JSONObject().apply {
                    put("ok", code in 200..399)
                    put(
                        "message",
                        if (code in 200..399) "تم إرسال أمر إعادة التشغيل! سينقطع الواي فاي لمدة دقيقة إلى دقيقتين ثم يعود."
                        else "رفض الراوتر أمر إعادة التشغيل (كود $code). جرّب من تبويب الراوتر."
                    )
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", "تعذّر إعادة التشغيل: ${e.message}")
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
                val (_, pageHtml) = routerRequest("/html/bbsp/parentalctrl/parentalctrltime.asp")
                val token = extractOntToken(pageHtml)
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
                val (code, _) = routerRequest(
                    "/html/bbsp/parentalctrl/parentalctrltime.asp",
                    "POST",
                    body
                )
                JSONObject().apply {
                    put("ok", code in 200..399)
                    put(
                        "message",
                        if (code in 200..399) "تم إرسال الجدول الزمني للراوتر (تحقق من تفعيله داخل صفحة الرقابة الأبوية)."
                        else "رفض الراوتر حفظ الجدول (كود $code). يختلف مسار الجدولة في بعض إصدارات WE."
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
