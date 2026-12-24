export const DIRECT_API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://api.tchaikovskyschool.com/crm-api"
).replace(/\/$/, "");

export const PROXY_API_BASE = "/api";
export const PROXY_CRM_API_BASE = "/crm-api";

export type ApiRequestInit = RequestInit & {
  /**
   * Controls automatic direct-origin rewriting in `authFetch`:
   * - `"auto"` (default): rewrites relative `/api/*` and `/crm-api/*` URLs to
   *   `DIRECT_API_BASE` to bypass Vercel CDN rewrites, falling back to same-origin
   *   `/api` only on network/transport failure.
   * - `"proxy-only"`: preserves relative `/api/*` or `/crm-api/*` URLs as-is
   *   (used for explicit fallback attempts after a direct-origin failure).
   */
  directOrigin?: "auto" | "proxy-only";
};

const PROXY_API_PREFIX_PATTERN = /^\/(?:crm-api|api)(?=\/|\?|#|$)/;
const PROXY_MEDIA_PREFIX_PATTERN = /^\/(?:crm-api|api)(\/messages\/media\/.+)$/i;

let directApiBlocked = false;

/**
 * Returns the preferred REST API base URL.
 * Prefers the direct VPS backend origin (`DIRECT_API_BASE`) so CRM polling,
 * presence heartbeats, uploads, and media bypass Vercel CDN rewrites and Fast
 * Origin Transfer, falling back to same-origin `/api` only if direct origin fails.
 *
 * NOTE: Long-lived SSE streams always connect directly via `getSseStreamBase()`.
 */
export function getPreferredApiBase(): string {
  return directApiBlocked ? PROXY_API_BASE : DIRECT_API_BASE;
}

/**
 * Returns the secondary API base URL to use as a fallback.
 */
export function getFallbackApiBase(): string {
  return directApiBlocked ? DIRECT_API_BASE : PROXY_API_BASE;
}

/**
 * Returns the unbuffered direct origin for long-lived Server-Sent Events (SSE) streams.
 */
export function getSseStreamBase(): string {
  return DIRECT_API_BASE;
}

/**
 * Returns true if the direct backend origin previously failed at the network/CORS layer
 * in this browser session and requests should stay on the same-origin `/api` proxy.
 */
export function isDirectApiBlocked(): boolean {
  return directApiBlocked;
}

/**
 * Records that the direct origin failed at the network/CORS layer while the same-origin
 * proxy worked, so subsequent requests skip the failed direct attempt for the session.
 */
export function markDirectApiBlocked(): void {
  directApiBlocked = true;
}

/**
 * Legacy helper kept for backward compatibility; clears direct-blocked state so requests
 * prefer `DIRECT_API_BASE` again.
 */
export function markProxyApiBlocked(): void {
  directApiBlocked = false;
}

/**
 * Resets transport failure state (used in tests or after manual reconnect).
 */
export function resetApiBaseState(): void {
  directApiBlocked = false;
}

/**
 * Rewrites a same-origin `/api/*` or `/crm-api/*` URL to `DIRECT_API_BASE/*` unless
 * the direct origin has been marked blocked for this session.
 * Absolute URLs (`https://...`), `blob:`, `data:`, and non-API paths are returned unchanged.
 */
export function resolveDirectApiUrl(url: string): string {
  if (!url || directApiBlocked) return url;
  const trimmed = url.trim();
  if (!PROXY_API_PREFIX_PATTERN.test(trimmed)) {
    return url;
  }
  const suffix = trimmed.replace(PROXY_API_PREFIX_PATTERN, "");
  return `${DIRECT_API_BASE}${suffix}`;
}

/**
 * Converts a `DIRECT_API_BASE/*` URL into its same-origin `/api/*` proxy fallback URL.
 * Returns `null` for relative URLs or external origins that do not match `DIRECT_API_BASE`.
 */
export function toProxyApiFallbackUrl(url: string): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith(DIRECT_API_BASE)) return null;
  const suffix = trimmed.slice(DIRECT_API_BASE.length);
  if (suffix && !/^[/#?]/.test(suffix)) return null;
  return `${PROXY_API_BASE}${suffix}`;
}

/**
 * Rewrites relative CRM media URLs (`/api/messages/media/...` or `/crm-api/messages/media/...`)
 * to load directly from `DIRECT_API_BASE/messages/media/...` so images, voice notes, videos,
 * and receipt PDFs never consume Vercel CDN Requests or Fast Origin Transfer.
 */
export function resolveDirectMediaUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed || directApiBlocked) return trimmed;
  if (
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:") ||
    /^https?:\/\//i.test(trimmed)
  ) {
    return trimmed;
  }
  const match = trimmed.match(PROXY_MEDIA_PREFIX_PATTERN);
  if (!match) return trimmed;
  return `${DIRECT_API_BASE}${match[1]}`;
}

/**
 * Performs an idempotent request (GET, HEAD, or safe read POST like /avatars) against
 * the preferred direct origin, transparently falling back to `/api` only on network
 * error or 5xx transport failure (never retrying 401/403/400/404).
 */
export async function fetchWithApiFallback(
  fetcher: (url: string, init?: ApiRequestInit) => Promise<Response>,
  path: string,
  init?: ApiRequestInit
): Promise<Response | null> {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const primaryBase = getPreferredApiBase();
  const fallbackBase = getFallbackApiBase();

  const primaryInit: ApiRequestInit | undefined =
    primaryBase === PROXY_API_BASE ? { ...init, directOrigin: "proxy-only" } : init;

  const res = await fetcher(`${primaryBase}${cleanPath}`, primaryInit).catch(() => null);
  if (res && (res.ok || res.status === 401 || res.status === 403 || res.status === 400 || res.status === 404)) {
    return res;
  }

  const fallbackInit: ApiRequestInit | undefined =
    fallbackBase === PROXY_API_BASE ? { ...init, directOrigin: "proxy-only" } : init;

  const fallbackRes = await fetcher(`${fallbackBase}${cleanPath}`, fallbackInit).catch(() => null);
  if (fallbackRes && fallbackRes.ok && primaryBase === DIRECT_API_BASE && !res) {
    markDirectApiBlocked();
  }
  return fallbackRes ?? res;
}
