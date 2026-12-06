#import "Splashkit.h"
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
        logo.image = [UIImage imageWithCGImage:image scale:3 orientation:UIImageOrientationUp]; // @3x frames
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
  animate(view);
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
