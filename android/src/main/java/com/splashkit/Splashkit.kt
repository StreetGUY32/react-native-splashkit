package com.splashkit

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.ImageDecoder
import android.graphics.Movie
import android.graphics.SurfaceTexture
import android.graphics.drawable.Animatable2
import android.graphics.drawable.AnimatedImageDrawable
import android.graphics.drawable.Drawable
import android.media.MediaPlayer
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.TypedValue
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.core.content.ContextCompat
import androidx.core.content.OnConfigurationChangedProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.util.Consumer
import androidx.core.view.WindowInsetsControllerCompat
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo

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
 * Animated logo (app has raw splashkit_animation): the system splash shows frame 0, the overlay plays
 * the animation once and holds the last frame; hide() waits for it to finish.
 * Full-screen video (full mode, app has raw splashkit_video): the overlay shows the image (the video's
 * first frame), plays the video over it once from its first decoded frame, holds the last frame; hide()
 * waits. Image and video fill phones and fit wider screens on the background colour ([FIT_ZOOM]).
 * Half-open foldable (a separating hinge): the overlay moves the logo to the centre of one pane, top for a
 * horizontal hinge, start for a vertical one ([Hinge]). The system splash before it is OS-drawn and can't.
 */
object Splashkit {
  private const val FADE_MS = 220L
  private const val ICON_DP = 288f // core-splashscreen splashscreen_icon_size_no_background

  @Volatile
  private var held = true
  private var fadeOnExit = false
  private var navContrast = true // window's own setting, put back when the overlay goes

  // Android puts a copy of the system splash on top of the window for a few frames before it exits. A theme
  // switch that comes before that waits for the exit, or the old colour would flash over the new one.
  private const val EXIT_TIMEOUT_MS = 1000L // no exit callback when no system splash was shown
  private var systemGone = false
  private var themeSwitch: (() -> Unit)? = null

  // ponytail: one overlay per process, tied to its activity. Recreated during the launch hold: the
  // new activity holds and attaches again (launch matrix: no gap). Recreated after show(): the
  // overlay is dropped early; re-attach in install() if users hit it.
  @Volatile
  private var overlay: View? = null

  // An animation is running; hide() waits for its end. Every waiting hide() call's callback runs then.
  private const val ANIMATION_TIMEOUT_MS = 3000L // limit is 2 s; ends the wait if the player never reports
  // Emulator: first frame 0.8 s after attach, 1.4 s on the first launch after install. Later = still image.
  private const val VIDEO_START_TIMEOUT_MS = 2000L
  private const val FIT_ZOOM = 1.25f // same as the CLI's FIT_ZOOM and the iOS storyboard
  private var playing = false
  private val waiting = mutableListOf<() -> Unit>()
  private var waitingFade = false
  private var waitingActivity: Activity? = null
  private var animationId = 0 // an animation of a destroyed activity may still end; ignore it

  val visible: Boolean
    get() = held || overlay != null

  /** Called from MainActivity.onCreate, before super.onCreate (the generator adds the call). */
  @JvmStatic
  fun install(activity: Activity) {
    // If the activity is recreated (fold, config change) after hide(), held is false: no second hold.
    overlay = null // belonged to the previous activity; don't leak it or report it as visible
    hinge?.stop()
    hinge = null
    playing = false // its animation went with it
    animationId++
    // A hide() was waiting for that animation: finish it now instead of playing again.
    // ponytail: the recreated activity then starts without the overlay (JS already asked to hide);
    // re-attach here if a frame of the bare app ever shows.
    if (waiting.isNotEmpty()) flushWaiting(activity)
    val splash = activity.installSplashScreen()
    splash.setKeepOnScreenCondition { held && overlay == null }
    // Fading the system splash out over a playing animation would show both logos at once: cut it.
    systemGone = false
    themeSwitch = null
    splash.setOnExitAnimationListener {
      systemGone = true
      applyThemeSwitch()
      fadeOut(it.view, (fadeOnExit || overlay != null) && !playing) { it.remove() }
    }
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

  /** started runs when hiding starts: at once, or when a running animation ends. */
  fun hide(activity: Activity?, fade: Boolean, started: () -> Unit = {}) {
    if (playing) {
      waiting += started
      waitingFade = fade
      waitingActivity = activity
      return
    }
    started()
    fadeOnExit = fade
    held = false
    // The keep-on-screen condition is only re-checked on the next draw; an idle app may not draw.
    activity?.window?.decorView?.invalidate()
    val view = overlay ?: return
    overlay = null
    hinge?.stop()
    hinge = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      (view.context as Activity).window.isNavigationBarContrastEnforced = navContrast
    }
    fadeOut(view, fade) { (view.parent as? ViewGroup)?.removeView(view) }
  }

  fun show(activity: Activity) {
    if (visible) return
    attach(activity)
  }

  // Looked up by name, which resource shrinking can't see: res/raw/splashkit_keep.xml keeps these.
  private fun image(activity: Activity) =
    activity.resources.getIdentifier("splashkit_image", "drawable", activity.packageName)

  private fun attach(activity: Activity) {
    val res = activity.resources
    val pkg = activity.packageName
    val color = res.getIdentifier("splashkit_background", "color", pkg)
    val image = image(activity)
    val logo = res.getIdentifier("splashkit_logo", "drawable", pkg)
    check(color != 0 && (logo != 0 || image != 0)) {
      "Splash resources are missing from this build. Run `npx react-native-splashkit generate` and rebuild. " +
        "If they were generated, check that resource shrinking did not remove them (splashkit_*)."
    }
    val icon = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, ICON_DP, res.displayMetrics).toInt()
    // Same layout as core-splashscreen's own view: full window, ignores insets, icon centred.
    // Gravity keeps the logo centred when a foldable unfolds while the overlay is up.
    val videoRaw = if (image != 0) res.getIdentifier("splashkit_video", "raw", pkg) else 0
    val img = ImageView(activity).apply {
      scaleType = when {
        videoRaw != 0 -> ImageView.ScaleType.FIT_XY // FitFrame gives it the image's own shape
        image != 0 -> ImageView.ScaleType.CENTER_CROP // same as iOS aspect fill
        else -> scaleType
      }
    }
    val anim = when {
      videoRaw != 0 -> FitFrame(activity, img).also { video(activity, it, videoRaw) }
      image == 0 -> animation(activity)
      else -> null
    }
    val view = FrameLayout(activity)
    val paint = {
      view.setBackgroundColor(activity.getColor(color))
      // A dark mode switch mid-animation keeps the playing (light) frames for the remaining second or two.
      if (anim == null || videoRaw != 0) img.setImageResource(if (image != 0) image else logo)
    }
    paint()
    // uiMode is in React Native's configChanges, so a dark mode switch keeps the activity: reload the
    // colour and image. Listen on the activity, not the view: Appearance.setColorScheme (AppCompat)
    // updates only the activity's configuration and never reaches its views.
    (activity as? OnConfigurationChangedProvider)?.let { source ->
      val barsId = res.getIdentifier("splashkit_light_status_bar", "bool", pkg)
      var light = barsId != 0 && res.getBoolean(barsId)
      val switchTheme = {
        paint()
        // The theme set the system bar icons when the activity started; follow the new background,
        // unless the app has changed them itself.
        val now = barsId != 0 && activity.resources.getBoolean(barsId)
        if (now != light) {
          val bars = WindowInsetsControllerCompat(activity.window, activity.window.decorView)
          if (bars.isAppearanceLightStatusBars == light) bars.isAppearanceLightStatusBars = now
          if (bars.isAppearanceLightNavigationBars == light) bars.isAppearanceLightNavigationBars = now
          light = now
        }
      }
      val handler = Handler(Looper.getMainLooper())
      val listener = Consumer<Configuration> {
        themeSwitch = switchTheme
        if (systemGone) applyThemeSwitch() else handler.sendMessageDelayed(
          Message.obtain(handler) { applyThemeSwitch() }.apply { isAsynchronous = true },
          EXIT_TIMEOUT_MS
        )
      }
      view.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) = source.addOnConfigurationChangedListener(listener)
        override fun onViewDetachedFromWindow(v: View) = source.removeOnConfigurationChangedListener(listener)
      })
    }
    view.isClickable = true // swallow touches meant for the app underneath
    view.addView(
      anim ?: img,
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
    // ponytail: logo mode only; a full-screen image or video spans the hinge on purpose.
    if (image == 0) hinge = Hinge(activity, anim ?: img)
  }

  private fun applyThemeSwitch() {
    themeSwitch?.invoke()
    themeSwitch = null
  }

  private var hinge: Hinge? = null

  /**
   * Keeps the logo off a separating hinge (half-open book or tabletop foldable, dual-screen): moves it
   * to the centre of the top pane (horizontal hinge) or the start pane (vertical hinge), and back to
   * the centre when the device opens flat. Follows posture changes while the splash is up.
   */
  private class Hinge(activity: Activity, private val logo: View) : Consumer<WindowLayoutInfo> {
    private val tracker = WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(activity))
    private val window = activity.window.decorView

    init {
      tracker.addWindowLayoutInfoListener(activity, ContextCompat.getMainExecutor(activity), this)
    }

    override fun accept(info: WindowLayoutInfo) {
      val fold = info.displayFeatures.filterIsInstance<FoldingFeature>().firstOrNull { it.isSeparating }
      // Feature bounds are in window coordinates; the overlay fills the window.
      window.post {
        val (w, h) = window.width.toFloat() to window.height.toFloat()
        val b = fold?.bounds
        logo.translationX = 0f
        logo.translationY = 0f
        if (b == null) return@post
        if (fold.orientation == FoldingFeature.Orientation.HORIZONTAL) {
          logo.translationY = b.top / 2f - h / 2f
        } else {
          val rtl = window.layoutDirection == View.LAYOUT_DIRECTION_RTL
          logo.translationX = (if (rtl) (b.right + w) / 2f else b.left / 2f) - w / 2f
        }
      }
    }

    // ponytail: stopped by hide() or the next install(); an activity finished with the splash still up
    // keeps the listener (and itself) until the process ends. Stop in onDestroy if that ever matters.
    fun stop() = tracker.removeWindowLayoutInfoListener(this)
  }

  private fun animationEnded(id: Int) {
    if (id != animationId || !playing) return
    playing = false
    flushWaiting(waitingActivity)
  }

  private fun flushWaiting(activity: Activity?) {
    val callbacks = waiting.toList()
    waiting.clear()
    waitingActivity = null
    if (callbacks.isNotEmpty()) hide(activity, waitingFade) { callbacks.forEach { it() } }
  }

  /**
   * A view playing the logo animation once (it holds the last frame), or null to show the still logo:
   * no animation in the app, a one-frame file, or animations turned off in the system settings.
   */
  private fun animation(activity: Activity): View? {
    if (!animatorsEnabled(activity)) return null
    val id = ++animationId
    val handler = Handler(Looper.getMainLooper())
    // The safety timer starts with the first frame, so a slow first draw can't cut the animation short.
    // Asynchronous, like install(): sync barriers must not delay it.
    val armTimeout = {
      handler.sendMessageDelayed(
        Message.obtain(handler) { animationEnded(id) }.apply { isAsynchronous = true },
        ANIMATION_TIMEOUT_MS
      )
      Unit
    }
    val view = try {
      playable(activity, armTimeout) { animationEnded(id) }
    } catch (e: Exception) {
      // A broken file must not stop the app from starting: show the still logo.
      Log.w("Splashkit", "Splash animation could not be played", e)
      null
    } ?: return null
    playing = true
    return view
  }

  /** False when the user turned animations off ("Remove animations") or Battery Saver is on. */
  private fun animatorsEnabled(activity: Activity): Boolean {
    val power = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
    if (power.isPowerSaveMode) return false
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      ValueAnimator.areAnimatorsEnabled()
    } else {
      Settings.Global.getFloat(activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f
    }
  }

  /**
   * Plays the video once over the image in [frame]: a TextureView (fades with the overlay, unlike a
   * SurfaceView before API 34) stays invisible until its first frame is drawn, so the image covers the
   * decoder start. Silent and without audio focus, so the user's music keeps playing. Skipped (image
   * stays) with animations off, Battery Saver or a low-RAM device; given up if no frame comes in time.
   */
  private fun video(activity: Activity, frame: FitFrame, raw: Int) {
    if (!animatorsEnabled(activity)) return
    if ((activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isLowRamDevice) return
    val id = ++animationId
    val handler = Handler(Looper.getMainLooper())
    val later = { ms: Long, block: () -> Unit ->
      handler.sendMessageDelayed(Message.obtain(handler) { block() }.apply { isAsynchronous = true }, ms)
      Unit
    }
    val player = MediaPlayer()
    val texture = TextureView(activity).apply { alpha = 0f }
    var surface: Surface? = null
    var prepared = false
    var shown = false
    var released = false
    val release = {
      if (!released) {
        released = true
        player.release()
        surface?.release()
      }
    }
    val giveUp = {
      if (id == animationId && !shown) {
        frame.removeView(texture)
        release() // also when the texture never got a surface (window never drew)
        animationEnded(id)
      }
    }
    try {
      activity.resources.openRawResourceFd(raw).use { player.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
    } catch (e: Exception) {
      Log.w("Splashkit", "Splash video could not be opened", e)
      player.release()
      return
    }
    player.setVolume(0f, 0f)
    val start = { if (prepared && surface != null && !released && id == animationId) player.start() }
    player.setOnPreparedListener { prepared = true; start() }
    player.setOnCompletionListener { animationEnded(id) } // the last frame stays on the texture
    player.setOnErrorListener { _, what, extra ->
      Log.w("Splashkit", "Splash video failed ($what, $extra)")
      giveUp()
      true
    }
    texture.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
        surface = Surface(st).also { player.setSurface(it) }
        start()
      }

      override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) = Unit

      override fun onSurfaceTextureUpdated(st: SurfaceTexture) {
        if (shown) return
        shown = true
        texture.alpha = 1f
        later(ANIMATION_TIMEOUT_MS) { animationEnded(id) } // from the first frame, like the logo
      }

      override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
        release()
        return true
      }
    }
    frame.addView(texture)
    player.prepareAsync()
    later(VIDEO_START_TIMEOUT_MS, giveUp)
    playing = true
  }

  /**
   * Lays its children out in the image's shape, centred: as small as covers the screen, but at most
   * [FIT_ZOOM] × the size that fits. Phones fill; wider screens show the background around it.
   */
  @SuppressLint("ViewConstructor")
  private class FitFrame(context: Context, private val img: ImageView) : FrameLayout(context) {
    init {
      addView(img)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
      val d = img.drawable ?: return super.onLayout(changed, l, t, r, b)
      val (W, H) = (r - l).toFloat() to (b - t).toFloat()
      val (iw, ih) = d.intrinsicWidth.toFloat() to d.intrinsicHeight.toFloat()
      val s = minOf(maxOf(W / iw, H / ih), FIT_ZOOM * minOf(W / iw, H / ih))
      val (w, h) = (iw * s).toInt() to (ih * s).toInt()
      val (x, y) = ((W - w) / 2).toInt() to ((H - h) / 2).toInt()
      for (i in 0 until childCount) {
        val child = getChildAt(i)
        child.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
        child.layout(x, y, x + w, y + h)
      }
    }
  }

  // ponytail: show() during a hide() that waits for the animation is a no-op (the overlay is still up),
  // so the pending hide then removes it; queue the show if that case ever matters.
  private fun playable(activity: Activity, started: () -> Unit, ended: () -> Unit): View? {
    val res = activity.resources
    val pkg = activity.packageName
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val raw = res.getIdentifier("splashkit_animation", "raw", pkg)
      if (raw == 0) return null
      val drawable = ImageDecoder.decodeDrawable(ImageDecoder.createSource(res, raw))
      if (drawable !is AnimatedImageDrawable) return null
      drawable.repeatCount = 0 // play once; the last frame stays
      drawable.registerAnimationCallback(object : Animatable2.AnimationCallback() {
        override fun onAnimationStart(d: Drawable?) = started()
        override fun onAnimationEnd(d: Drawable?) = ended()
      })
      drawable.start()
      return ImageView(activity).apply { setImageDrawable(drawable) }
    }
    val raw = res.getIdentifier("splashkit_animation_legacy", "raw", pkg)
    if (raw == 0) return null
    @Suppress("DEPRECATION")
    val movie = res.openRawResource(raw).use { Movie.decodeStream(it) } ?: return null
    if (movie.duration() <= 0) return null
    return MovieView(activity, movie, started, ended)
  }

  private fun fadeOut(view: View, fade: Boolean, end: () -> Unit) {
    // Even a 0 ms animation ends a frame or more later.
    if (!fade) return end()
    view.animate().alpha(0f).setDuration(FADE_MS).withEndAction(end).start()
  }
}

/** Android 7-8.1: plays a GIF once with the old Movie decoder, scaled to fit, then holds the last frame. */
@Suppress("DEPRECATION")
@SuppressLint("ViewConstructor")
private class MovieView(
  context: Context,
  private val movie: Movie,
  private val started: () -> Unit,
  private val ended: () -> Unit
) : View(context) {
  private var start = 0L
  private var done = false

  init {
    setLayerType(LAYER_TYPE_SOFTWARE, null) // Movie draws on a software canvas only
  }

  override fun onDraw(canvas: Canvas) {
    if (start == 0L) {
      start = SystemClock.uptimeMillis()
      started()
    }
    val t = (SystemClock.uptimeMillis() - start).coerceAtMost(movie.duration().toLong())
    movie.setTime(t.toInt())
    val scale = minOf(width.toFloat() / movie.width(), height.toFloat() / movie.height())
    canvas.save()
    canvas.translate((width - movie.width() * scale) / 2, (height - movie.height() * scale) / 2)
    canvas.scale(scale, scale)
    movie.draw(canvas, 0f, 0f)
    canvas.restore()
    if (t < movie.duration()) {
      postInvalidateOnAnimation()
    } else if (!done) {
      done = true
      ended()
    }
  }
}
