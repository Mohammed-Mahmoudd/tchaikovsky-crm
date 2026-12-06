export interface MobileViewportSnapshot {
  visualHeight: number;
  visualOffsetTop: number;
  visualWidth: number;
  layoutInnerHeight: number;
}

export interface MobileViewportBaseline {
  width: number;
  maxHeight: number;
}

export interface MobileKeyboardViewportState {
  viewportHeight: number;
  offsetTop: number;
  keyboardInset: number;
  isKeyboardOpen: boolean;
  nextBaseline: MobileViewportBaseline;
}

/** Minimum height reduction (px) to treat a viewport shrink as a virtual keyboard rather than browser chrome. */
export const KEYBOARD_OPEN_THRESHOLD_PX = 100;

/**
 * Pure calculation for mobile chat viewport sizing with iOS Safari, Android Chrome, and PWA soft keyboards.
 * Tracks the tallest height observed for the current viewport width (orientation) so normal URL-bar collapse
 * (~40-80px) does not falsely flip isKeyboardOpen, while any virtual keyboard (>= 100px) is reliably detected.
 */
export function computeMobileKeyboardViewport(
  snapshot: MobileViewportSnapshot,
  prevBaseline: MobileViewportBaseline | null
): MobileKeyboardViewportState {
  const safeHeight = Math.max(0, Math.round(snapshot.visualHeight));
  const safeOffsetTop = Math.max(0, Math.round(snapshot.visualOffsetTop));
  const safeWidth = Math.max(0, Math.round(snapshot.visualWidth));
  const safeLayoutHeight = Math.max(safeHeight, Math.round(snapshot.layoutInnerHeight));

  // Reset baseline on orientation change / significant width change (> 40px)
  const sameOrientation =
    prevBaseline !== null && Math.abs(prevBaseline.width - safeWidth) <= 40;

  const baseMaxHeight = sameOrientation
    ? Math.max(prevBaseline.maxHeight, safeLayoutHeight, safeHeight)
    : Math.max(safeLayoutHeight, safeHeight);

  const keyboardInset = Math.max(0, baseMaxHeight - safeHeight);
  const isKeyboardOpen = keyboardInset >= KEYBOARD_OPEN_THRESHOLD_PX;

  return {
    viewportHeight: safeHeight,
    offsetTop: safeOffsetTop,
    keyboardInset,
    isKeyboardOpen,
    nextBaseline: {
      width: safeWidth,
      maxHeight: baseMaxHeight,
    },
  };
}

export interface AutoFocusEnvironment {
  innerWidth: number;
  isCoarseTouchOnly: boolean;
}

/**
 * Decides whether opening/switching a conversation should auto-focus the chat composer.
 * Returns false on mobile phones (viewport < 768px or touch-first `(hover: none) and (pointer: coarse)`
 * covering landscape phones and mobile "Desktop site" mode), while preserving desktop auto-focus
 * (including touchscreen laptops whose primary pointer is fine with hover).
 */
export function shouldAutoFocusChatComposer(env: AutoFocusEnvironment): boolean {
  if (env.innerWidth < 768) return false;
  if (env.isCoarseTouchOnly) return false;
  return true;
}

export function canAutoFocusChatComposerInBrowser(): boolean {
  if (typeof window === "undefined") return false;
  const isCoarseTouchOnly =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  return shouldAutoFocusChatComposer({
    innerWidth: window.innerWidth,
    isCoarseTouchOnly,
  });
}

/**
 * Dismisses any currently focused text input/contentEditable (e.g. mobile search bar)
 * so opening a conversation on mobile starts with the virtual keyboard closed.
 */
export function blurActiveTextInput(): void {
  if (typeof document === "undefined") return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  const tag = active.tagName;
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    active.isContentEditable
  ) {
    active.blur();
  }
}

