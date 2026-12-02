export const DIRECT_API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.tchaikovskyschool.com/crm-api"
).replace(/\/$/, "");

export const PROXY_API_BASE = "/api";
export const PROXY_CRM_API_BASE = "/crm-api";

let directApiBlocked = false;

/**
 * Returns the fastest reachable API base URL. Prefers the direct backend origin
 * to eliminate Next.js rewrite proxy double-hops, falling back to same-origin
 * `/api` if the browser cannot reach the direct origin.
 */
export function getPreferredApiBase(): string {
  return directApiBlocked ? PROXY_API_BASE : DIRECT_API_BASE;
}

/**
 * Returns the secondary API base URL to use as a read-only / idempotent fallback.
 */
export function getFallbackApiBase(): string {
  return directApiBlocked ? DIRECT_API_BASE : PROXY_API_BASE;
}

/**
 * Records that direct origin failed at the network/CORS layer while the proxy worked,
 * so subsequent requests skip the failed direct attempt for the rest of the session.
 */
export function markDirectApiBlocked(): void {
  directApiBlocked = true;
}

/**
 * Resets direct-origin failure state (used in tests or after manual reconnect).
 */
export function resetApiBaseState(): void {
  directApiBlocked = false;
}

/**
 * Performs an idempotent request (GET, HEAD, or safe read POST like /avatars) against
 * the preferred direct origin, transparently falling back to `/api` only on network
 * error or 5xx/404-like transport failure (never retrying 401/403).
 */
export async function fetchWithApiFallback(
  fetcher: (url: string, init?: RequestInit) => Promise<Response>,
  path: string,
  init?: RequestInit
): Promise<Response | null> {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const primaryBase = getPreferredApiBase();
  const fallbackBase = getFallbackApiBase();

  const res = await fetcher(`${primaryBase}${cleanPath}`, init).catch(() => null);
  if (res && (res.ok || res.status === 401 || res.status === 403 || res.status === 400 || res.status === 404)) {
    return res;
  }

  const fallbackRes = await fetcher(`${fallbackBase}${cleanPath}`, init).catch(() => null);
  if (fallbackRes && fallbackRes.ok && primaryBase === DIRECT_API_BASE && !res) {
    markDirectApiBlocked();
  }
  return fallbackRes ?? res;
}
