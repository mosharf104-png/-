package com.werouter.dn8245v

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var loginContainer: ScrollView
    private lateinit var webContainer: LinearLayout
    private lateinit var topBar: LinearLayout
    private lateinit var bottomBar: View
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var txtHeaderTitle: TextView
    private lateinit var btnProtocol: Button

    private lateinit var inputHost: EditText
    private lateinit var inputUser: EditText
    private lateinit var inputPass: EditText
    private lateinit var checkboxRemember: CheckBox

    private var currentHost: String = "192.168.1.1"
    private var currentScheme: String = "http"
    private var currentPath: String = "/"
    private var triedHttpsFallback: Boolean = false
    private var autoFilledOnce: Boolean = false

    private val prefs by lazy {
        getSharedPreferences("we_dn8245v_prefs", Context.MODE_PRIVATE)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        loginContainer = findViewById(R.id.loginContainer)
        webContainer = findViewById(R.id.webContainer)
        topBar = findViewById(R.id.topBar)
        bottomBar = findViewById(R.id.bottomBar)
        webView = findViewById(R.id.routerWebView)
        progressBar = findViewById(R.id.progressBar)
        txtHeaderTitle = findViewById(R.id.txtHeaderTitle)
        btnProtocol = findViewById(R.id.btnProtocol)

        inputHost = findViewById(R.id.inputHost)
        inputUser = findViewById(R.id.inputUser)
        inputPass = findViewById(R.id.inputPass)
        checkboxRemember = findViewById(R.id.checkboxRemember)

        applySystemBarInsets()
        loadSavedCredentials()
        setupWebView()
        setupActions()
        setupBackNavigation()
    }

    private fun applySystemBarInsets() {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = true
        controller.isAppearanceLightNavigationBars = true

        val topBasePadV = topBar.paddingTop
        val topBasePadH = topBar.paddingLeft
        val bottomBasePadBottom = bottomBar.paddingBottom

        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.rootContainer)) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            topBar.setPadding(topBasePadH, topBasePadV + bars.top, topBasePadH, topBasePadV)
            bottomBar.setPadding(0, 0, 0, bottomBasePadBottom + bars.bottom)
            loginContainer.setPadding(0, bars.top, 0, bars.bottom)
            insets
        }
    }

    private fun updateStatusBarAppearance(darkHeader: Boolean) {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = !darkHeader
        controller.isAppearanceLightNavigationBars = true
    }

    private fun loadSavedCredentials() {
        inputHost.setText(prefs.getString("host", "192.168.1.1"))
        inputUser.setText(prefs.getString("user", "admin"))
        inputPass.setText(prefs.getString("pass", ""))
        checkboxRemember.isChecked = prefs.getBoolean("remember", true)
    }

    private fun saveCredentials(host: String, user: String, pass: String, remember: Boolean) {
        prefs.edit().apply {
            putString("host", host)
            putString("user", user)
            putString("pass", if (remember) pass else "")
            putBoolean("remember", remember)
            apply()
        }
    }

    private fun normalizeHost(raw: String): String {
        val cleaned = raw.trim()
            .removePrefix("http://")
            .removePrefix("https://")
            .trimEnd('/')
        return if (cleaned.isEmpty()) "192.168.1.1" else cleaned
    }

    /**
     * Allow self-signed router certificates strictly on private LAN IP ranges
     * (Huawei DN8245V-56 redirects to HTTPS with a self-signed cert on some firmware).
     */
    private fun isPrivateLanHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val h = host.lowercase()
        val configuredHost = currentHost.substringBefore(':').lowercase()
        if (h == configuredHost) return true
        if (h.startsWith("192.168.") || h.startsWith("10.")) return true
        val match172 = Regex("""^172\.(\d{1,3})\.""").find(h)
        if (match172 != null) {
            val octet = match172.groupValues[1].toIntOrNull() ?: return false
            return octet in 16..31
        }
        return false
    }

    private fun showErrorPage(title: String, message: String) {
        val safeTitle = title.replace("<", "&lt;").replace(">", "&gt;")
        val safeMessage = message.replace("<", "&lt;").replace(">", "&gt;")
        val html = """
            <!doctype html>
            <html lang="ar" dir="rtl">
            <head>
              <meta name="viewport" content="width=device-width,initial-scale=1"/>
              <style>
                body{font-family:sans-serif;background:#F5F7FA;color:#0F172A;padding:24px;line-height:1.8;text-align:center}
                .box{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:22px;max-width:420px;margin:40px auto}
                h2{font-size:17px;margin:0 0 8px;color:#5B2D90}
                p{font-size:14px;color:#475569;margin:0}
              </style>
            </head>
            <body>
              <div class="box">
                <h2>$safeTitle</h2>
                <p>$safeMessage</p>
              </div>
            </body>
            </html>
        """.trimIndent()
        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
                progressBar.progress = newProgress
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                // Keep all router navigation strictly inside the app (never jump to Chrome).
                return false
            }

            @SuppressLint("WebViewClientOnReceivedSslError")
            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                val failingHost = try {
                    Uri.parse(error?.url ?: "").host
                } catch (_: Exception) {
                    null
                }
                if (isPrivateLanHost(failingHost)) {
                    handler?.proceed()
                } else {
                    handler?.cancel()
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    if (currentScheme == "http" && !triedHttpsFallback) {
                        triedHttpsFallback = true
                        currentScheme = "https"
                        btnProtocol.text = "HTTPS"
                        openRouterPath(currentPath)
                        return
                    }
                    val detail = error?.description?.toString() ?: "تعذّر الاتصال"
                    showErrorPage(
                        "تعذّر فتح الراوتر ($currentHost)",
                        "تأكد إن موبايلك متصل بنفس واي فاي راوتر WE (مش باقة الموبايل)، أو جرّب تبديل HTTP/HTTPS من الشريط العلوي. ($detail)"
                    )
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (request?.isForMainFrame == true && (errorResponse?.statusCode ?: 200) >= 400) {
                    showErrorPage(
                        "الراوتر رفض الصفحة (${errorResponse?.statusCode})",
                        "سجّل الدخول أولاً من زر «الرئيسية»، وبعدها افتح القسم المطلوب."
                    )
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val user = inputUser.text.toString().trim()
                val pass = inputPass.text.toString()
                if (!autoFilledOnce && (pass.isNotEmpty() || user.isNotEmpty())) {
                    val safeUser = JSONObject.quote(user)
                    val safePass = JSONObject.quote(pass)
                    val script = """
                        (function() {
                          var u = document.getElementById('txt_Username') || document.querySelector('input[name="UserName"], input[type="text"]');
                          var p = document.getElementById('txt_Password') || document.querySelector('input[name="PassWord"], input[type="password"]');
                          if (u && p) {
                            u.value = $safeUser;
                            p.value = $safePass;
                            u.dispatchEvent(new Event('input', { bubbles: true }));
                            p.dispatchEvent(new Event('input', { bubbles: true }));
                            return true;
                          }
                          return false;
                        })();
                    """.trimIndent()
                    view?.evaluateJavascript(script) { result ->
                        if (result == "true") {
                            autoFilledOnce = true
                        }
                    }
                }
            }
        }
    }

    private fun openRouterPath(path: String) {
        currentPath = if (path.startsWith("/")) path else "/$path"
        val url = "$currentScheme://$currentHost$currentPath"
        txtHeaderTitle.text = currentHost
        btnProtocol.text = currentScheme.uppercase()
        webView.loadUrl(url)
    }

    private fun setupActions() {
        findViewById<Button>(R.id.btnOpenRouter).setOnClickListener {
            currentHost = normalizeHost(inputHost.text.toString())
            currentScheme = "http"
            triedHttpsFallback = false
            val user = inputUser.text.toString().trim()
            val pass = inputPass.text.toString()
            saveCredentials(currentHost, user, pass, checkboxRemember.isChecked)
            autoFilledOnce = false

            loginContainer.visibility = View.GONE
            webContainer.visibility = View.VISIBLE
            updateStatusBarAppearance(darkHeader = true)
            openRouterPath("/")
            Toast.makeText(
                this,
                "جاري فتح $currentHost داخل التطبيق...",
                Toast.LENGTH_SHORT
            ).show()
        }

        btnProtocol.setOnClickListener {
            currentScheme = if (currentScheme == "http") "https" else "http"
            triedHttpsFallback = true
            autoFilledOnce = false
            openRouterPath(currentPath)
        }

        findViewById<Button>(R.id.btnRefresh).setOnClickListener {
            webView.reload()
        }

        findViewById<Button>(R.id.btnSettings).setOnClickListener {
            webContainer.visibility = View.GONE
            loginContainer.visibility = View.VISIBLE
            updateStatusBarAppearance(darkHeader = false)
        }

        findViewById<Button>(R.id.btnNavHome).setOnClickListener {
            autoFilledOnce = false
            openRouterPath("/")
        }
        findViewById<Button>(R.id.btnNavDevices).setOnClickListener {
            openRouterPath("/html/bbsp/userdevinfo/userdevinfo.asp")
        }
        findViewById<Button>(R.id.btnNavBlock).setOnClickListener {
            openRouterPath("/html/bbsp/wlanmacfilter/wlanmacfilter.asp")
        }
        findViewById<Button>(R.id.btnNavSchedule).setOnClickListener {
            openRouterPath("/html/bbsp/parentalctrl/parentalctrlstatus.asp")
        }
        findViewById<Button>(R.id.btnNavQos).setOnClickListener {
            openRouterPath("/html/bbsp/qosspdt/qosspdt.asp")
        }
        findViewById<Button>(R.id.btnNavWan).setOnClickListener {
            openRouterPath("/html/bbsp/waninfo/waninfo.asp")
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webContainer.visibility == View.VISIBLE && webView.canGoBack()) {
                    webView.goBack()
                } else if (webContainer.visibility == View.VISIBLE) {
                    webContainer.visibility = View.GONE
                    loginContainer.visibility = View.VISIBLE
                    updateStatusBarAppearance(darkHeader = false)
                } else {
                    finish()
                }
            }
        })
    }
}
