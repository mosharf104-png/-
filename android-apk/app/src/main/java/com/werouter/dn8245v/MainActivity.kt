package com.werouter.dn8245v

import android.annotation.SuppressLint
import android.content.Context
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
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
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var loginContainer: ScrollView
    private lateinit var webContainer: LinearLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var txtHeaderTitle: TextView

    private lateinit var inputHost: EditText
    private lateinit var inputUser: EditText
    private lateinit var inputPass: EditText
    private lateinit var checkboxRemember: CheckBox

    private var currentHost: String = "192.168.1.1"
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
        webView = findViewById(R.id.routerWebView)
        progressBar = findViewById(R.id.progressBar)
        txtHeaderTitle = findViewById(R.id.txtHeaderTitle)

        inputHost = findViewById(R.id.inputHost)
        inputUser = findViewById(R.id.inputUser)
        inputPass = findViewById(R.id.inputPass)
        checkboxRemember = findViewById(R.id.checkboxRemember)

        loadSavedCredentials()
        setupWebView()
        setupActions()
        setupBackNavigation()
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

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    val safeHost = JSONObject.quote(currentHost)
                        .removeSurrounding("\"")
                        .replace("<", "&lt;")
                        .replace(">", "&gt;")
                    val html = """
                        <!doctype html>
                        <html lang="ar" dir="rtl">
                        <head>
                          <meta name="viewport" content="width=device-width,initial-scale=1"/>
                          <style>
                            body{font-family:sans-serif;background:#F5F7FA;color:#0F172A;padding:28px;line-height:1.8;text-align:center}
                            .box{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:24px;max-width:420px;margin:40px auto}
                            h2{font-size:18px;margin:0 0 8px;color:#5B2D90}
                            p{font-size:14px;color:#475569;margin:0}
                          </style>
                        </head>
                        <body>
                          <div class="box">
                            <h2>تعذّر الوصول إلى الراوتر ($safeHost)</h2>
                            <p>تأكد إن الموبايل متصل بنفس شبكة الواي فاي بتاعة راوتر WE (مش باقة الموبايل)، وبعدين اضغط زر «تحديث» فوق.</p>
                          </div>
                        </body>
                        </html>
                    """.trimIndent()
                    view?.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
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
        val safePath = if (path.startsWith("/")) path else "/$path"
        val url = "http://$currentHost$safePath"
        txtHeaderTitle.text = "راوتر WE — $currentHost"
        webView.loadUrl(url)
    }

    private fun setupActions() {
        findViewById<Button>(R.id.btnOpenRouter).setOnClickListener {
            currentHost = normalizeHost(inputHost.text.toString())
            val user = inputUser.text.toString().trim()
            val pass = inputPass.text.toString()
            saveCredentials(currentHost, user, pass, checkboxRemember.isChecked)
            autoFilledOnce = false

            loginContainer.visibility = View.GONE
            webContainer.visibility = View.VISIBLE
            openRouterPath("/")
            Toast.makeText(
                this,
                "تأكد إن موبايلك متصل بنفس واي فاي الراوتر",
                Toast.LENGTH_SHORT
            ).show()
        }

        findViewById<Button>(R.id.btnRefresh).setOnClickListener {
            webView.reload()
        }

        findViewById<Button>(R.id.btnSettings).setOnClickListener {
            webContainer.visibility = View.GONE
            loginContainer.visibility = View.VISIBLE
        }

        findViewById<Button>(R.id.btnNavHome).setOnClickListener {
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
                } else {
                    finish()
                }
            }
        })
    }
}
