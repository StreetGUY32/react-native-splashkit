import Splashkit from './NativeSplashkit';

/** Hides the splash. Resolves once hiding has started; a fade finishes about 220 ms later. */
export function hide(options?: { fade?: boolean }): Promise<void> {
  return Splashkit.hide(options?.fade ?? false);
}

/** Shows the splash again over the app, e.g. before an OTA reload or a language switch. */
export function show(): Promise<void> {
  return Splashkit.show();
}

export function isVisible(): boolean {
  return Splashkit.isVisible();
}
