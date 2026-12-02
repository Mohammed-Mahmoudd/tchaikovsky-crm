"use client";

import React, { useSyncExternalStore } from "react";
import { formatLastMessageTime } from "../utils/time";

const TICK_INTERVAL_MS = 30_000;

let tickCounter = 0;
let intervalId: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  tickCounter += 1;
  listeners.forEach((listener) => listener());
}

function handleVisibilityChange() {
  if (typeof document !== "undefined" && document.visibilityState === "visible") {
    notifyListeners();
  }
}

function subscribeRelativeTimeClock(listener: () => void): () => void {
  listeners.add(listener);

  if (typeof window !== "undefined" && intervalId === null) {
    intervalId = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      notifyListeners();
    }, TICK_INTERVAL_MS);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    }
  };
}

function getClientClockSnapshot(): number {
  return tickCounter;
}

function getServerClockSnapshot(): number {
  return 0;
}

export interface RelativeTimeProps {
  timestamp?: number | string | Date | null;
}

/**
 * Leaf component for live relative timestamps ("just now", "23m", "2h").
 * Subscribes to a single shared 30s clock so parent Inbox workspaces never
 * re-render on timer ticks.
 */
export const RelativeTime = React.memo(function RelativeTime({
  timestamp,
}: RelativeTimeProps) {
  // Re-evaluate formatting only when the shared 30s clock advances
  useSyncExternalStore(
    subscribeRelativeTimeClock,
    getClientClockSnapshot,
    getServerClockSnapshot
  );

  const label = formatLastMessageTime(timestamp);
  if (!label) return null;
  return <>{label}</>;
});

