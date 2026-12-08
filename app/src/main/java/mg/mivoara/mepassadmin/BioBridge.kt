package mg.mivoara.mepassadmin

import android.app.Activity
import android.app.Application
import android.hardware.fingerprint.FingerprintManager
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView

/**
 * Empreinte digitale du téléphone, SANS fenêtre ni message à l'écran :
 * la page web appelle AndroidBio.start() ; dès qu'une empreinte enregistrée dans le téléphone
 * est reconnue, la page reçoit window.__bioOk().
 * Il suffit d'ajouter dans MainActivity :  webView.addJavascriptInterface(BioBridge(this, webView), "AndroidBio")
 */
@Suppress("DEPRECATION")
class BioBridge(private val activity: Activity, private val webView: WebView) :
    Application.ActivityLifecycleCallbacks {

    private val fm: FingerprintManager? = activity.getSystemService(FingerprintManager::class.java)
    private val handler = Handler(Looper.getMainLooper())
    private var signal: CancellationSignal? = null
    private var wanted = false      // la page attend une empreinte
    private var resumed = true      // l'application est au premier plan

    init {
        activity.application.registerActivityLifecycleCallbacks(this)
    }

    /** true si le téléphone a un capteur ET au moins une empreinte enregistrée */
    @JavascriptInterface
    fun isAvailable(): Boolean = try {
        fm != null && fm.isHardwareDetected && fm.hasEnrolledFingerprints()
    } catch (e: Exception) {
        false
    }

    @JavascriptInterface
    fun start() {
        wanted = true
        handler.post { listen() }
    }

    @JavascriptInterface
    fun stop() {
        wanted = false
        handler.post { cancel() }
    }

    private fun listen() {
        if (!wanted || !resumed || fm == null || signal != null || !isAvailable()) return
        val cs = CancellationSignal()
        signal = cs
        try {
            fm.authenticate(null, cs, 0, object : FingerprintManager.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: FingerprintManager.AuthenticationResult?) {
                    signal = null
                    if (wanted) {
                        wanted = false
                        webView.evaluateJavascript("window.__bioOk && window.__bioOk()", null)
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                    signal = null
                    // verrouillage temporaire (trop d'essais) ou délai dépassé : on réessaie plus tard
                    if (wanted && resumed && !cs.isCanceled) handler.postDelayed({ listen() }, 3000)
                }
            }, null)
        } catch (e: Exception) {
            signal = null
        }
    }

    private fun cancel() {
        signal?.cancel()
        signal = null
    }

    // --- cycle de vie : on n'écoute que quand l'application est visible ---
    override fun onActivityResumed(a: Activity) {
        if (a !== activity) return
        resumed = true
        if (wanted) handler.post { listen() }
    }

    override fun onActivityPaused(a: Activity) {
        if (a !== activity) return
        resumed = false
        cancel()
    }

    override fun onActivityDestroyed(a: Activity) {
        if (a !== activity) return
        wanted = false
        cancel()
        activity.application.unregisterActivityLifecycleCallbacks(this)
    }

    override fun onActivityCreated(a: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityStarted(a: Activity) {}
    override fun onActivityStopped(a: Activity) {}
    override fun onActivitySaveInstanceState(a: Activity, outState: Bundle) {}
}
