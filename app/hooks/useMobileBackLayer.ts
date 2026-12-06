"use client";

import { useEffect, useRef } from "react";
import { useMediaQuery } from "./useMediaQuery";
import { getMobileBackStack } from "../utils/mobileBackStack";

export type MobileBackScope = "mobile" | "overlay" | "always";

export interface UseMobileBackLayerOptions {
  /** Stable identifier for debugging / marker state. */
  id: string;
  /** Whether the layer/view/modal is currently open. */
  active: boolean;
  /** Called when the user presses the device/browser Back button while this layer is active. */
  onBack: () => void;
  /**
   * "mobile": active only on phone viewports (< 768px) — ideal for split-pane drill-downs like Inbox list->chat.
   * "overlay": active on phones (< 768px) or coarse-pointer touch devices (tablets) — ideal for modals, sheets, slide-overs.
   * "always": active at any viewport width.
   * Desktop mouse/keyboard users (>= 768px with fine pointer) are unaffected for both "mobile" and "overlay".
   */
  scope?: MobileBackScope;
}

/**
 * Registers an in-page mobile drill-down, drawer, or modal with the browser Back button
 * without affecting desktop routing or Next.js App Router transitions.
 */
export function useMobileBackLayer({
  id,
  active,
  onBack,
  scope = "overlay",
}: UseMobileBackLayerOptions): void {
  const isNarrowViewport = useMediaQuery("(max-width: 767px)", false);
  const isTouchDevice = useMediaQuery("(pointer: coarse)", false);

  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  const isEnabled =
    scope === "always"
      ? true
      : scope === "mobile"
        ? isNarrowViewport
        : isNarrowViewport || isTouchDevice;

  const shouldRegister = active && isEnabled;

  useEffect(() => {
    if (!shouldRegister) return;
    const controller = getMobileBackStack();
    if (!controller) return;

    const unregister = controller.pushLayer(id, () => {
      onBackRef.current();
    });

    return () => {
      unregister();
    };
  }, [id, shouldRegister]);
}
