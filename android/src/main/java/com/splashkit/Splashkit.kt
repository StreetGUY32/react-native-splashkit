package com.splashkit

import android.app.Activity
import android.content.res.Configuration
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/**
 * Splash state for the whole process. Every method runs on the UI thread, except reads of [visible].
 *
 * Launch: the system splash is held (keep-on-screen condition) only until the activity has its
 * content; then an overlay view that copies it goes on top of the window and the system splash hands
 * over to it. The overlay stays until the first hide(). Holding the system splash itself until hide()
 * isn't reliable: it blocks only the activity's own window, and once any other window of the app draws
 * (React Native's debug "Loading from Metro" banner, a dialog) Android removes the system splash and
 * the blocked window shows black.
 * Full-image mode (app has drawable splashkit_image): the overlay shows the image, because the system
 * splash can only draw a colour.
 * show(): the system splash can't come back, so the same overlay goes on top of the window.
 */
object Splashkit {
  private const val FADE_MS = 220L
  private const val ICON_DP = 288f // core-splashscreen splashscreen_icon_size_no_background

  @Volatile
  private var held = true
  private var fadeOnExit = false
  private var navContrast = true // window's own setting, put back when the overlay goes

  // ponytail: one overlay per process, tied to its activity. Recreated during the launch hold: the
  // new activity holds and attaches again (launch matrix: no gap). Recreated after show(): the
  // overlay is dropped early; re-attach in install() if users hit it.
  @Volatile
  private var overlay: View? = null

  val visible: Boolean
    get() = held || overlay != null

  /** Called from MainActivity.onCreate, before super.onCreate (the generator adds the call). */
  @JvmStatic
  fun install(activity: Activity) {
    // If the activity is recreated (fold, config change) after hide(), held is false: no second hold.
    overlay = null // belonged to the previous activity; don't leak it or report it as visible
    val splash = activity.installSplashScreen()
    splash.setKeepOnScreenCondition { held && overlay == null }
    splash.setOnExitAnimationListener { fadeOut(it.view, fadeOnExit || overlay != null) { it.remove() } }
    // Runs once onCreate (and setContentView) has finished. Skipped if hide() came first.
    // Asynchronous: while the splash is held, every frame re-posts a traversal sync barrier,
    // which would starve a normal message until hide().
    val handler = Handler(Looper.getMainLooper())
    handler.sendMessage(
      Message.obtain(handler) {
        // isDestroyed: a recreated activity's install() may have run first; attach there instead.
        if (held && overlay == null && !activity.isDestroyed) attach(activity)
      }.apply { isAsynchronous = true }
    )
  }

  fun hide(activity: Activity?, fade: Boolean) {
    fadeOnExit = fade
    held = false
    // The keep-on-screen condition is only re-checked on the next draw; an idle app may not draw.
    activity?.window?.decorView?.invalidate()
    val view = overlay ?: return
    overlay = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      (view.context as Activity).window.isNavigationBarContrastEnforced = navContrast
    }
    fadeOut(view, fade) { (view.parent as? ViewGroup)?.removeView(view) }
  }

  fun show(activity: Activity) {
    if (visible) return
    attach(activity)
  }

  // ponytail: looked up by name, so resource shrinking keeps it only because this string is in the
  // code (shrinker safe mode); add a keep.xml to the generator if strict mode ever drops it.
  private fun image(activity: Activity) =
    activity.resources.getIdentifier("splashkit_image", "drawable", activity.packageName)

  private fun attach(activity: Activity) {
    val res = activity.resources
    val pkg = activity.packageName
    val color = res.getIdentifier("splashkit_background", "color", pkg)
    val image = image(activity)
    val logo = res.getIdentifier("splashkit_logo", "drawable", pkg)
    check(color != 0 && (logo != 0 || image != 0)) {
      "Splash resources not found in the app. Run `npx react-native-splashkit generate` first."
    }
    val icon = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, ICON_DP, res.displayMetrics).toInt()
    // Same layout as core-splashscreen's own view: full window, ignores insets, icon centred.
    // Gravity keeps the logo centred when a foldable unfolds while the overlay is up.
    val img = ImageView(activity).apply {
      if (image != 0) scaleType = ImageView.ScaleType.CENTER_CROP // same as iOS aspect fill
    }
    val view = object : FrameLayout(activity) {
      fun paint() {
        setBackgroundColor(context.getColor(color))
        img.setImageResource(if (image != 0) image else logo)
      }

      // uiMode is in React Native's configChanges, so a dark mode switch keeps the activity:
      // reload the colour and image from the new configuration.
      override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        paint()
      }
    }
    view.paint()
    view.isClickable = true // swallow touches meant for the app underneath
    view.addView(
      img,
      if (image != 0) FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
      else FrameLayout.LayoutParams(icon, icon, Gravity.CENTER)
    )
    (activity.window.decorView as ViewGroup).addView(
      view,
      ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    )
    // 3-button navigation draws a scrim in the app's colours over the overlay; the splash has none.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      navContrast = activity.window.isNavigationBarContrastEnforced
      activity.window.isNavigationBarContrastEnforced = false
    }
    overlay = view
  }

  private fun fadeOut(view: View, fade: Boolean, end: () -> Unit) {
    view.animate().alpha(0f).setDuration(if (fade) FADE_MS else 0).withEndAction(end).start()
  }
}
