export interface DecodedJwtPayload {
  userId?: string;
  role?: string;
  tokenVersion?: number;
  iat?: number;
  exp?: number;
}

/**
 * Safely decodes the payload of a 3-segment JWT without verifying its signature.
 * Used purely client-side to prevent stale/expired cached `X-Refreshed-Token` headers
 * from downgrading or overwriting a fresher active session token.
 */
export function decodeJwtPayload(token: string | null | undefined): DecodedJwtPayload | null {
  if (!token || typeof token !== "string") return null;
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;

  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLength);

    let jsonText: string;
    if (typeof atob === "function") {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      jsonText = new TextDecoder().decode(bytes);
    } else if (typeof Buffer !== "undefined") {
      jsonText = Buffer.from(padded, "base64").toString("utf8");
    } else {
      return null;
    }

    const parsed: unknown = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as DecodedJwtPayload;
  } catch {
    return null;
  }
}

function toFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Validates whether an `X-Refreshed-Token` header / `refreshedToken` field should
 * replace the currently active session token.
 *
 * Rejects tokens that are:
 * - missing or identical to the request's token
 * - arriving after the active session already changed (`activeToken !== currentToken`)
 * - malformed / missing a numeric `exp`
 * - belonging to a different `userId`
 * - older (`exp < current.exp`, `iat < current.iat`, or `tokenVersion < current.tokenVersion`)
 *   using server-issued timestamps so comparisons are immune to client clock skew
 */
export function shouldAcceptRefreshedToken({
  currentToken,
  activeToken,
  refreshedToken,
  nowMs = Date.now(),
}: {
  currentToken: string | null | undefined;
  activeToken: string | null | undefined;
  refreshedToken: string | null | undefined;
  nowMs?: number;
}): boolean {
  if (!refreshedToken || typeof refreshedToken !== "string") return false;
  const cleanRefreshed = refreshedToken.trim();
  if (!cleanRefreshed) return false;
  if (!currentToken || cleanRefreshed === currentToken) return false;

  // Never let a response for an older token overwrite a newer login/session
  if (!activeToken || activeToken !== currentToken) return false;

  const refreshedPayload = decodeJwtPayload(cleanRefreshed);
  if (!refreshedPayload) return false;

  const refreshedExp = toFiniteNumber(refreshedPayload.exp);
  if (refreshedExp === null) return false;

  const currentPayload = decodeJwtPayload(currentToken);
  if (currentPayload) {
    if (
      currentPayload.userId &&
      refreshedPayload.userId &&
      String(currentPayload.userId) !== String(refreshedPayload.userId)
    ) {
      return false;
    }

    const currentExp = toFiniteNumber(currentPayload.exp);
    if (currentExp !== null && refreshedExp < currentExp) {
      return false;
    }

    const currentIat = toFiniteNumber(currentPayload.iat);
    const refreshedIat = toFiniteNumber(refreshedPayload.iat);
    if (currentIat !== null && refreshedIat !== null && refreshedIat < currentIat) {
      return false;
    }

    const currentVersion = toFiniteNumber(currentPayload.tokenVersion);
    const refreshedVersion = toFiniteNumber(refreshedPayload.tokenVersion);
    if (
      currentVersion !== null &&
      refreshedVersion !== null &&
      refreshedVersion < currentVersion
    ) {
      return false;
    }
  } else if (refreshedExp * 1000 <= nowMs) {
    return false;
  }

  return true;
}

/**
 * Prevents an in-flight 401/403 response from an older token from closing a newer
 * active session (for example, right after signing in again or cross-tab login).
 */
export function shouldCloseSessionOnAuthFailure({
  currentToken,
  activeToken,
}: {
  currentToken: string | null | undefined;
  activeToken: string | null | undefined;
}): boolean {
  return Boolean(currentToken && activeToken && currentToken === activeToken);
}
