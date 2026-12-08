package mg.mivoara.mepassadmin

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var splash: ImageView

    // Callback en attente du choix de fichier (photo) demandé par la page web
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Barre d'état et barre de navigation : couleur du thème Féerie dès le démarrage
        applyBarColor("#06122A")

        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = true
        webView.settings.allowContentAccess = false
        // Zoom désactivé (pincement, boutons) et taille du texte fixe
        webView.settings.setSupportZoom(false)
        webView.settings.builtInZoomControls = false
        webView.settings.displayZoomControls = false
        webView.settings.textZoom = 100
        webView.webViewClient = WebViewClient()
        // Permet à la page (index.html) de changer la couleur des barres selon le thème choisi
        webView.addJavascriptInterface(BarBridge(), "AndroidBar")
        // Empreinte digitale du téléphone (ouvre l'application sans rien afficher à l'écran)
        webView.addJavascriptInterface(BioBridge(this, webView), "AndroidBio")
        webView.webChromeClient = object : WebChromeClient() {
            // Sans cette méthode, <input type="file"> ne fait rien dans une WebView
            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val intent = params?.createIntent()
                        ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "image/*"
                        }
                    startActivityForResult(intent, REQ_FILE)
                    true
                } catch (e: ActivityNotFoundException) {
                    filePathCallback?.onReceiveValue(null)
                    filePathCallback = null
                    false
                }
            }
        }

        // Image de démarrage affichée par-dessus la page, puis retirée en fondu
        splash = ImageView(this)
        splash.setImageResource(R.drawable.splash)   // pour l'autre image : R.drawable.splash_2
        splash.scaleType = ImageView.ScaleType.CENTER_CROP
        splash.setBackgroundColor(0xFF02030A.toInt())

        val root = FrameLayout(this)
        root.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        root.addView(
            splash,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(root)

        if (savedInstanceState == null) {
            webView.loadUrl("file:///android_asset/index.html")
            Handler(Looper.getMainLooper()).postDelayed({ hideSplash() }, SPLASH_MS)
        } else {
            webView.restoreState(savedInstanceState)
            splash.visibility = View.GONE
        }
    }

    // Appelé depuis la page : AndroidBar.setBarColor("#06122a")
    inner class BarBridge {
        @JavascriptInterface
        fun setBarColor(hex: String) {
            runOnUiThread { applyBarColor(hex) }
        }
    }

    @Suppress("DEPRECATION")
    private fun applyBarColor(hex: String) {
        val c = try { Color.parseColor(hex) } catch (e: IllegalArgumentException) { return }
        window.statusBarColor = c
        window.navigationBarColor = c
        window.decorView.setBackgroundColor(c)
        // Icônes sombres si la couleur est claire (thème Océan), blanches sinon
        val light = (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) > 160
        if (Build.VERSION.SDK_INT >= 23) {
            var f = window.decorView.systemUiVisibility
            f = if (light) f or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                else f and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
            if (Build.VERSION.SDK_INT >= 26) {
                f = if (light) f or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                    else f and View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
            }
            window.decorView.systemUiVisibility = f
        }
    }

    private fun hideSplash() {
        if (isFinishing || splash.visibility == View.GONE) return
        splash.animate().alpha(0f).setDuration(400).withEndAction {
            splash.visibility = View.GONE
        }.start()
    }

    @Deprecated("Deprecated in Android")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_FILE) {
            val result = if (resultCode == RESULT_OK)
                WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            else null
            filePathCallback?.onReceiveValue(result)
            filePathCallback = null
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Deprecated in Android")
    override fun onBackPressed() {
        // La page gère d'abord le retour (fermer une fenêtre, revenir à l'accueil...).
        // Si elle ne peut plus reculer, on quitte l'application.
        webView.evaluateJavascript(
            "(function(){return !!(window.__androidBack && window.__androidBack());})()"
        ) { handled ->
            if (handled != "true") finish()
        }
    }

    companion object {
        private const val REQ_FILE = 1001
        private const val SPLASH_MS = 2200L   // durée d'affichage de l'image de démarrage
    }
}
