package com.splashkit

import android.app.Activity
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
 * Launch: the system splash is held (keep-on-screen condition) until the first hide().
 * show(): the system splash can't come back, so an overlay view that copies it goes on top of the window.
 */
object Splashkit {
  private const val FADE_MS = 220L
  private const val ICON_DP = 288f // core-splashscreen splashscreen_icon_size_no_background

  @Volatile
  private var held = true
  private var fadeOnExit = false

  // ponytail: one overlay per process, tied to the activity that called show(). If that activity
  // is recreated while the overlay is up (config change not in configChanges), install() drops it
  // and the new activity shows no overlay; re-attach there if that shows up in the launch matrix.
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
    splash.setKeepOnScreenCondition { held }
    splash.setOnExitAnimationListener { fadeOut(it.view, fadeOnExit) { it.remove() } }
  }

  fun hide(activity: Activity?, fade: Boolean) {
    fadeOnExit = fade
    held = false
    // The keep-on-screen condition is only re-checked on the next draw; an idle app may not draw.
    activity?.window?.decorView?.invalidate()
    val view = overlay ?: return
    overlay = null
    fadeOut(view, fade) { (view.parent as? ViewGroup)?.removeView(view) }
  }

  fun show(activity: Activity) {
    if (visible) return
    val res = activity.resources
    val pkg = activity.packageName
    val color = res.getIdentifier("splashkit_background", "color", pkg)
    val logo = res.getIdentifier("splashkit_logo", "drawable", pkg)
    check(color != 0 && logo != 0) {
      "Splash resources not found in the app. Run `npx react-native-splashkit generate` first."
    }
    val icon = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, ICON_DP, res.displayMetrics).toInt()
    // Same layout as core-splashscreen's own view: full window, ignores insets, icon centred.
    // Gravity keeps the logo centred when a foldable unfolds while the overlay is up.
    val view = FrameLayout(activity).apply {
      setBackgroundColor(activity.getColor(color))
      isClickable = true // swallow touches meant for the app underneath
      addView(
        ImageView(activity).apply { setImageResource(logo) },
        FrameLayout.LayoutParams(icon, icon, Gravity.CENTER)
      )
    }
    (activity.window.decorView as ViewGroup).addView(
      view,
      ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    )
    overlay = view
  }

  private fun fadeOut(view: View, fade: Boolean, end: () -> Unit) {
    view.animate().alpha(0f).setDuration(if (fade) FADE_MS else 0).withEndAction(end).start()
  }
}
