package com.splashkit

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil

class SplashkitModule(reactContext: ReactApplicationContext) :
  NativeSplashkitSpec(reactContext) {

  override fun hide(fade: Boolean, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      // Resolves when hiding starts: at once, or once a running animation ends.
      Splashkit.hide(reactApplicationContext.currentActivity, fade) { promise.resolve(null) }
    }
  }

  override fun show(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val activity = reactApplicationContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "show() needs a foreground activity.")
        return@runOnUiThread
      }
      try {
        Splashkit.show(activity)
        promise.resolve(null)
      } catch (e: IllegalStateException) {
        promise.reject("E_NO_RESOURCES", e.message, e)
      }
    }
  }

  override fun isVisible(): Boolean = Splashkit.visible

  companion object {
    const val NAME = NativeSplashkitSpec.NAME
  }
}
