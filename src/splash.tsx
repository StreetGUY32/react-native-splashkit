function unsupported(): never {
  throw new Error(
    "'react-native-splashkit' is only supported on native platforms."
  );
}

export const hide: (options?: { fade?: boolean }) => Promise<void> =
  unsupported;
export const show: () => Promise<void> = unsupported;
export const isVisible: () => boolean = unsupported;
