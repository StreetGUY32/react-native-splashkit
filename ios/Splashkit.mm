#import "Splashkit.h"
#import <UIKit/UIKit.h>

// Process-wide splash state. Main thread only; `visible` mirrors overlay != nil for the JS thread.
static UIView *overlay;
static volatile BOOL visible;
static __weak UIWindow *splashWindow; // the RN app window
static BOOL launchDone; // first key window seen, or hide() came first
static const NSTimeInterval kFade = 0.22;

static UIView *makeOverlay(void)
{
  NSString *name = [NSBundle.mainBundle objectForInfoDictionaryKey:@"UILaunchStoryboardName"];
  if (name == nil) {
    return nil;
  }
  return [[UIStoryboard storyboardWithName:name bundle:nil] instantiateInitialViewController].view;
}

// Resizes with the window, not a frame snapshot: follows rotation, foldables and iPad windowing.
static void attach(UIView *view, UIWindow *window)
{
  view.frame = window.bounds;
  view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  [window addSubview:view];
  overlay = view;
  visible = YES;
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

- (void)hide:(BOOL)fade resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    launchDone = YES;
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
    resolve(nil);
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
