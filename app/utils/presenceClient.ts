import {
  DIRECT_API_BASE,
  getFallbackApiBase,
  getPreferredApiBase,
  markDirectApiBlocked,
} from "./apiBase";

export type PresenceHeartbeatEvent = "open" | "ping" | "navigate" | "focus" | "blur" | "leave";

let tabIdSingleton: string | null = null;
let endpointUnsupported = false;

export function getClientTabId(): string {
  if (tabIdSingleton) return tabIdSingleton;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    tabIdSingleton = crypto.randomUUID();
  } else {
    tabIdSingleton = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
  return tabIdSingleton;
}

export function resetPresenceClientSupportState(): void {
  endpointUnsupported = false;
}

export async function postPresenceHeartbeat({
  token,
  event,
  screen,
  isVisible,
  isActive,
  idleMs,
  keepalive = false,
}: {
  token: string | null | undefined;
  event: PresenceHeartbeatEvent;
  screen?: string | null;
  isVisible: boolean;
  isActive: boolean;
  idleMs: number;
  keepalive?: boolean;
}): Promise<boolean> {
  if (!token || endpointUnsupported) return false;

  const cleanScreen = typeof screen === "string" && screen.trim() ? screen.trim() : undefined;
  const payload = JSON.stringify({
    tabId: getClientTabId(),
    event,
    ...(cleanScreen ? { screen: cleanScreen } : {}),
    isVisible,
    isActive,
    idleMs: Math.max(0, Math.floor(idleMs)),
  });

  const requestInit: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: payload,
    keepalive,
    cache: "no-store",
  };

  try {
    const primaryBase = getPreferredApiBase();
    const fallbackBase = getFallbackApiBase();
    let res = await fetch(`${primaryBase}/presence/heartbeat`, requestInit).catch(() => null);
    if (!res || (!res.ok && res.status !== 401 && res.status !== 403 && res.status !== 404)) {
      const fallbackRes = await fetch(`${fallbackBase}/presence/heartbeat`, requestInit).catch(
        () => null
      );
      if (fallbackRes && fallbackRes.ok && primaryBase === DIRECT_API_BASE && !res) {
        markDirectApiBlocked();
      }
      res = fallbackRes ?? res;
    }
    if (!res) return false;
    if (res.status === 404) {
      // Backend not yet updated with presence routes; pause gracefully until next page load
      endpointUnsupported = true;
      return false;
    }
    return res.ok;
  } catch {
    return false;
  }
}

