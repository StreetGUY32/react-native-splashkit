#import "Splashkit.h"
#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>
#import <UIKit/UIKit.h>

// Process-wide splash state. Main thread only; `visible` mirrors overlay != nil for the JS thread.
static UIView *overlay;
static volatile BOOL visible;
static __weak UIWindow *splashWindow; // the RN app window
static BOOL launchDone; // first key window seen, or hide() came first
static const NSTimeInterval kFade = 0.22;
// Animated logo: hide() waits for the animation to end; every waiting call's resolve runs then.
static const NSTimeInterval kAnimationTimeout = 3; // limit is 2 s; ends the wait if ImageIO never reaches the end
static BOOL playing;
static NSMutableArray<RCTPromiseResolveBlock> *waiting;
static BOOL waitingFade;
static NSUInteger animationId; // a replaced overlay's animation may still call back; ignore it
static void hideOverlay(BOOL fade, RCTPromiseResolveBlock resolve);
static const NSTimeInterval kVideoStartTimeout = 2; // no first frame by then: the still image stays

static UIView *makeOverlay(void)
{
  NSString *name = [NSBundle.mainBundle objectForInfoDictionaryKey:@"UILaunchStoryboardName"];
  if (name == nil) {
    return nil;
  }
  return [[UIStoryboard storyboardWithName:name bundle:nil] instantiateInitialViewController].view;
}

static UIImageView *firstImageView(UIView *view)
{
  if ([view isKindOfClass:UIImageView.class]) {
    return (UIImageView *)view;
  }
  for (UIView *sub in view.subviews) {
    UIImageView *found = firstImageView(sub);
    if (found != nil) {
      return found;
    }
  }
  return nil;
}

static void animationEnded(NSUInteger which)
{
  if (which != animationId || !playing) {
    return;
  }
  playing = NO;
  ++animationId; // stops the ImageIO block too when the safety timer ended it
  NSArray<RCTPromiseResolveBlock> *resolves = [waiting copy];
  [waiting removeAllObjects];
  if (resolves.count > 0) {
    hideOverlay(waitingFade, ^(id result) {
      for (RCTPromiseResolveBlock resolve in resolves) {
        resolve(result);
      }
    });
  }
}

// Plays the generated animation (asset catalog data set) once in the storyboard's logo view; the last
// frame stays. The launch screen showed frame 0, so the switch is seamless. Skipped with Reduce Motion
// or Low Power Mode, or when ImageIO can't animate the file: the still logo stays.
static void animate(UIView *view)
{
  ++animationId;
  playing = NO;
  if (UIAccessibilityIsReduceMotionEnabled() || NSProcessInfo.processInfo.isLowPowerModeEnabled) {
    return;
  }
  UIImageView *logo = firstImageView(view);
  BOOL dark = view.traitCollection.userInterfaceStyle == UIUserInterfaceStyleDark;
  NSDataAsset *asset = (dark ? [[NSDataAsset alloc] initWithName:@"SplashkitAnimationDark"] : nil)
      ?: [[NSDataAsset alloc] initWithName:@"SplashkitAnimation"];
  if (logo == nil || asset == nil) {
    return;
  }
  CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)asset.data, NULL);
  size_t frames = source != NULL ? CGImageSourceGetCount(source) : 0;
  if (source != NULL) {
    CFRelease(source);
  }
  if (frames < 2) {
    return;
  }
  NSUInteger which = animationId;
  playing = YES;
  NSDictionary *options = @{(__bridge NSString *)kCGImageAnimationLoopCount : @1};
  // The block runs on the main queue, once per frame.
  OSStatus status = CGAnimateImageDataWithBlock(
      (__bridge CFDataRef)asset.data, (__bridge CFDictionaryRef)options, ^(size_t index, CGImageRef image, bool *stop) {
        if (which != animationId) {
          *stop = true;
          return;
        }
        UIImage *frame = [UIImage imageWithCGImage:image scale:3 orientation:UIImageOrientationUp]; // @3x frames
        if (index + 1 >= frames) {
          // ImageIO reuses the frame's buffer once playback stops, which blanked the held last frame:
          // keep a copy of it instead.
          UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat preferredFormat];
          format.scale = 3;
          frame = [[[UIGraphicsImageRenderer alloc] initWithSize:frame.size format:format]
              imageWithActions:^(UIGraphicsImageRendererContext *context) {
                [frame drawAtPoint:CGPointZero];
              }];
        }
        logo.image = frame;
        if (index + 1 >= frames) {
          *stop = true;
          animationEnded(which);
        }
      });
  if (status != noErr) {
    playing = NO;
    return;
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kAnimationTimeout * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    animationEnded(which);
  });
}

// Full-screen video: an AVPlayerLayer view inside the storyboard's image view, so it gets the same
// frame (filling phones, fitting wider screens) and fades with the overlay. Hidden until its first frame
// is ready, so the image (the video's first frame) covers the decoder start; the last frame stays.
@interface SplashkitPlayerView : UIView
@property(nonatomic, copy) void (^onReady)(void);
@end

@implementation SplashkitPlayerView

+ (Class)layerClass
{
  return AVPlayerLayer.class;
}

- (AVPlayerLayer *)playerLayer
{
  return (AVPlayerLayer *)self.layer;
}

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary *)change
                       context:(void *)context
{
  if (self.playerLayer.isReadyForDisplay && self.onReady != nil) {
    void (^ready)(void) = self.onReady;
    self.onReady = nil;
    dispatch_async(dispatch_get_main_queue(), ready);
  }
}

- (void)dealloc
{
  [self.playerLayer removeObserver:self forKeyPath:@"readyForDisplay"];
  [NSNotificationCenter.defaultCenter removeObserver:self];
}

@end

// AVPlayer reads files, not asset catalog data: copy the video to Caches once per version.
static NSURL *videoFile(NSDataAsset *asset)
{
  NSString *ext = [asset.typeIdentifier isEqualToString:@"com.apple.quicktime-movie"] ? @"mov" : @"mp4";
  // ponytail: length + NSData hash (first bytes) names the version; a changed video of the same length
  // and first bytes would reuse the old copy. Hash the whole file if that ever happens.
  NSString *name = [NSString stringWithFormat:@"splashkit-%lu-%lx.%@", (unsigned long)asset.data.length,
                                              (unsigned long)asset.data.hash, ext];
  NSURL *caches = [NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *url = [caches URLByAppendingPathComponent:name];
  if (![NSFileManager.defaultManager fileExistsAtPath:url.path] && ![asset.data writeToURL:url atomically:YES]) {
    return nil;
  }
  return url;
}

// Skipped with Reduce Motion, Low Power Mode or video autoplay turned off: the still image stays.
static void playVideo(UIView *view)
{
  if (UIAccessibilityIsReduceMotionEnabled() || NSProcessInfo.processInfo.isLowPowerModeEnabled ||
      !UIAccessibilityIsVideoAutoplayEnabled()) {
    return;
  }
  UIImageView *image = firstImageView(view);
  BOOL dark = view.traitCollection.userInterfaceStyle == UIUserInterfaceStyleDark;
  NSDataAsset *asset = (dark ? [[NSDataAsset alloc] initWithName:@"SplashkitVideoDark"] : nil)
      ?: [[NSDataAsset alloc] initWithName:@"SplashkitVideo"];
  NSURL *url = asset != nil ? videoFile(asset) : nil;
  if (image == nil || url == nil) {
    return;
  }
  NSUInteger which = ++animationId;
  playing = YES;
  // Silent, and the audio session is left alone, so the user's music keeps playing.
  AVPlayer *player = [AVPlayer playerWithURL:url];
  player.muted = YES;
  player.preventsDisplaySleepDuringVideoPlayback = NO;
  SplashkitPlayerView *video = [[SplashkitPlayerView alloc] initWithFrame:image.bounds];
  video.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  video.userInteractionEnabled = NO;
  video.alpha = 0; // not hidden: a hidden layer may never report readyForDisplay
  video.playerLayer.videoGravity = AVLayerVideoGravityResizeAspectFill;
  video.playerLayer.player = player;
  __weak SplashkitPlayerView *weakVideo = video;
  video.onReady = ^{
    weakVideo.alpha = 1;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kAnimationTimeout * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      animationEnded(which);
    });
  };
  [video.playerLayer addObserver:video forKeyPath:@"readyForDisplay" options:0 context:NULL];
  void (^giveUp)(void) = ^{
    if (weakVideo != nil && weakVideo.alpha == 0) {
      [weakVideo.playerLayer.player pause];
      [weakVideo removeFromSuperview];
    }
    animationEnded(which);
  };
  // ponytail: the two observer tokens are never removed (two small blocks per launch, the item stays quiet).
  [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
                                                  object:player.currentItem
                                                   queue:NSOperationQueue.mainQueue
                                              usingBlock:^(NSNotification *note) {
                                                animationEnded(which); // paused on the last frame
                                              }];
  [NSNotificationCenter.defaultCenter addObserverForName:AVPlayerItemFailedToPlayToEndTimeNotification
                                                  object:player.currentItem
                                                   queue:NSOperationQueue.mainQueue
                                              usingBlock:^(NSNotification *note) {
                                                giveUp();
                                              }];
  [image addSubview:video];
  [player play];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kVideoStartTimeout * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (which == animationId && weakVideo.alpha == 0) {
      giveUp();
    }
  });
}

// ponytail: show() during a hide() that waits for the animation is a no-op (the overlay is still up), so
// the pending hide then removes it; queue the show if that case ever matters.

// Resizes with the window, not a frame snapshot: follows rotation, foldables and iPad windowing.
static void attach(UIView *view, UIWindow *window)
{
  view.frame = window.bounds;
  view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  [window addSubview:view];
  overlay = view;
  visible = YES;
  if ([[NSDataAsset alloc] initWithName:@"SplashkitVideo"] != nil) {
    playVideo(view);
  } else {
    animate(view);
  }
}

@implementation Splashkit

// Zero native edits: the first normal-level window to become key is the RN app window (AppDelegate or
// SceneDelegate). Covering it in the same run loop turn means no frame of the app shows before
// the overlay, and the OS launch screen hands over to an identical copy.
+ (void)load
{
  __block id token = [NSNotificationCenter.defaultCenter
      addObserverForName:UIWindowDidBecomeKeyNotification
                  object:nil
                   queue:nil
              usingBlock:^(NSNotification *note) {
                UIWindow *window = note.object;
                if (window.windowLevel != UIWindowLevelNormal) {
                  return; // alert or system window, keep waiting for the app window
                }
                [NSNotificationCenter.defaultCenter removeObserver:token];
                splashWindow = window;
                if (launchDone) {
                  return;
                }
                launchDone = YES;
                UIView *view = makeOverlay();
                if (view != nil) {
                  attach(view, window);
                }
              }];
}

static void hideOverlay(BOOL fade, RCTPromiseResolveBlock resolve)
{
  launchDone = YES;
  if (playing) {
    if (waiting == nil) {
      waiting = [NSMutableArray new];
    }
    [waiting addObject:resolve];
    waitingFade = fade;
    return;
  }
  UIView *view = overlay;
  overlay = nil;
  visible = NO;
  [UIView animateWithDuration:(fade ? kFade : 0)
      animations:^{
        view.alpha = 0;
      }
      completion:^(BOOL finished) {
        [view removeFromSuperview];
      }];
  resolve(nil); // when hiding starts: at once, or once a running animation ends
}

- (void)hide:(BOOL)fade resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    hideOverlay(fade, resolve);
  });
}

- (void)show:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    launchDone = YES;
    if (overlay != nil) {
      resolve(nil);
      return;
    }
    UIWindow *window = splashWindow;
    UIView *view = makeOverlay();
    if (window == nil || view == nil) {
      reject(@"E_NO_SPLASH", @"show() needs the app window and UILaunchStoryboardName in Info.plist.", nil);
      return;
    }
    attach(view, window);
    resolve(nil);
  });
}

- (NSNumber *)isVisible
{
  return @(visible);
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeSplashkitSpecJSI>(params);
}

+ (NSString *)moduleName
{
  return @"Splashkit";
}

@end
