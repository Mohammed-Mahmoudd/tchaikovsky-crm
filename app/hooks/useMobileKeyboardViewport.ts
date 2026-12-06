"use client";

import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "./useMediaQuery";
import {
  computeMobileKeyboardViewport,
  type MobileViewportBaseline,
} from "../utils/mobileViewport";

export interface UseMobileKeyboardViewportOptions {
  /** Enable only while a mobile full-screen chat container is active. */
  enabled: boolean;
  /** Optional callback fired whenever the visible mobile viewport resizes or keyboard state changes. */
  onViewportChange?: (info: { isKeyboardOpen: boolean; viewportHeight: number }) => void;
}

export interface MobileKeyboardViewportResult {
  isActive: boolean;
  isKeyboardOpen: boolean;
  containerStyle: React.CSSProperties | undefined;
}

/**
 * Keeps a fixed mobile chat shell pinned exactly to the visible area above the virtual keyboard
 * across iOS Safari, iOS Standalone PWA, and Android Chrome.
 * Strictly inert on desktop (>= 768px): attaches no listeners and returns undefined styles.
 */
export function useMobileKeyboardViewport({
  enabled,
  onViewportChange,
}: UseMobileKeyboardViewportOptions): MobileKeyboardViewportResult {
  const isMobileViewport = useMediaQuery("(max-width: 767px)", false);
  const isActive = enabled && isMobileViewport;

  const [metrics, setMetrics] = useState<{
    viewportHeight: number;
    offsetTop: number;
    isKeyboardOpen: boolean;
  } | null>(null);

  const baselineRef = useRef<MobileViewportBaseline | null>(null);
  const prevKeyboardOpenRef = useRef(false);
  const onViewportChangeRef = useRef(onViewportChange);
  useEffect(() => {
    onViewportChangeRef.current = onViewportChange;
  }, [onViewportChange]);

  useEffect(() => {
    if (!isActive || typeof window === "undefined") {
      baselineRef.current = null;
      prevKeyboardOpenRef.current = false;
      return;
    }

    let rafId: number | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const syncViewport = () => {
      const vv = window.visualViewport;
      const visualHeight = vv ? vv.height : window.innerHeight;
      const visualOffsetTop = vv ? vv.offsetTop : 0;
      const visualWidth = vv ? vv.width : window.innerWidth;

      const computed = computeMobileKeyboardViewport(
        {
          visualHeight,
          visualOffsetTop,
          visualWidth,
          layoutInnerHeight: window.innerHeight,
        },
        baselineRef.current
      );

      baselineRef.current = computed.nextBaseline;
      const wasOpen = prevKeyboardOpenRef.current;
      prevKeyboardOpenRef.current = computed.isKeyboardOpen;

      setMetrics((prev) => {
        if (
          prev &&
          prev.viewportHeight === computed.viewportHeight &&
          prev.offsetTop === computed.offsetTop &&
          prev.isKeyboardOpen === computed.isKeyboardOpen
        ) {
          return prev;
        }
        return {
          viewportHeight: computed.viewportHeight,
          offsetTop: computed.offsetTop,
          isKeyboardOpen: computed.isKeyboardOpen,
        };
      });

      // Reset any residual iOS Safari document scroll once keyboard closes
      if (wasOpen && !computed.isKeyboardOpen && window.scrollY > 0) {
        window.scrollTo(0, 0);
      }

      onViewportChangeRef.current?.({
        isKeyboardOpen: computed.isKeyboardOpen,
        viewportHeight: computed.viewportHeight,
      });
    };

    const scheduleSync = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncViewport();
      });
    };

    const handleFocusIn = () => {
      scheduleSync();
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(syncViewport, 180);
    };

    const handleFocusOut = () => {
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(syncViewport, 120);
    };

    scheduleSync();

    const vv = window.visualViewport;
    vv?.addEventListener("resize", scheduleSync);
    vv?.addEventListener("scroll", scheduleSync);
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleFocusOut);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (settleTimer) clearTimeout(settleTimer);
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
    };
  }, [isActive]);

  if (!isActive || !metrics) {
    return {
      isActive,
      isKeyboardOpen: false,
      containerStyle: undefined,
    };
  }

  return {
    isActive: true,
    isKeyboardOpen: metrics.isKeyboardOpen,
    containerStyle: {
      top: `${metrics.offsetTop}px`,
      height: `${metrics.viewportHeight}px`,
    },
  };
}
