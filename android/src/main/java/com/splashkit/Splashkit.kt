package com.splashkit

import android.app.Activity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** Called from MainActivity.onCreate, before super.onCreate (the generator adds the call). */
object Splashkit {
  @JvmStatic
  fun install(activity: Activity) {
    activity.installSplashScreen()
  }
}
