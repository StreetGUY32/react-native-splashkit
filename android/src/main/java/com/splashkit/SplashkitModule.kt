package com.splashkit

import com.facebook.react.bridge.ReactApplicationContext

class SplashkitModule(reactContext: ReactApplicationContext) :
  NativeSplashkitSpec(reactContext) {

  override fun multiply(a: Double, b: Double): Double {
    return a * b
  }

  companion object {
    const val NAME = NativeSplashkitSpec.NAME
  }
}
