export const DIRECT_API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.tchaikovskyschool.com/crm-api"
).replace(/\/$/, "");

export const PROXY_API_BASE = "/api";
export const PROXY_CRM_API_BASE = "/crm-api";

let proxyApiBlocked = false;

/**
 * Returns the fastest reachable REST API base URL.
 * Prefers same-origin `/api` to eliminate cross-origin CORS preflight (`OPTIONS`)
 * round-trips and leverage Vercel Edge routing from international regions, falling
 * back to the direct backend origin if the proxy is unreachable.
 *
 * NOTE: Long-lived SSE streams must always connect directly via `DIRECT_API_BASE`
 * (see `getSseStreamBase()`) so proxies never buffer or time out the event stream.
 */
export function getPreferredApiBase(): string {
  return proxyApiBlocked ? DIRECT_API_BASE : PROXY_API_BASE;
}

/**
 * Returns the secondary API base URL to use as a read-only / idempotent fallback.
 */
export function getFallbackApiBase(): string {
  return proxyApiBlocked ? PROXY_API_BASE : DIRECT_API_BASE;
}

/**
 * Returns the unbuffered direct origin for long-lived Server-Sent Events (SSE) streams.
 */
export function getSseStreamBase(): string {
  return DIRECT_API_BASE;
}

/**
 * Records that the same-origin proxy failed at the network layer while the direct origin
 * worked, so subsequent requests skip the failed proxy attempt for the rest of the session.
 */
export function markProxyApiBlocked(): void {
  proxyApiBlocked = true;
}

/**
 * Legacy helper kept for backward compatibility; resets preference back to `/api`.
 */
export function markDirectApiBlocked(): void {
  proxyApiBlocked = false;
}

/**
 * Resets transport failure state (used in tests or after manual reconnect).
 */
export function resetApiBaseState(): void {
  proxyApiBlocked = false;
}

/**
 * Performs an idempotent request (GET, HEAD, or safe read POST like /avatars) against
 * the preferred base, transparently falling back to the secondary origin only on network
 * error or 5xx transport failure (never retrying 401/403/400/404).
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
  if (fallbackRes && fallbackRes.ok && primaryBase === PROXY_API_BASE && !res) {
    markProxyApiBlocked();
  }
  return fallbackRes ?? res;
}
