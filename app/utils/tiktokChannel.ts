export const TIKTOK_WINDOW_MS = 48 * 60 * 60 * 1000;
export const TIKTOK_MAX_CONSECUTIVE_OUTGOING = 10;
export const TIKTOK_MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const TIKTOK_ALLOWED_IMAGE_MIMES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export interface TikTokWindowMessageLike {
  isIncoming?: boolean;
  direction?: "incoming" | "outgoing" | string;
  timestamp?: number | string | null;
  isDeleted?: boolean;
}

export type TikTokWindowBlockReason =
  | "no_incoming_message"
  | "window_expired_48h"
  | "consecutive_limit_10"
  | null;

export interface TikTokWindowStatus {
  canReply: boolean;
  blockReason: TikTokWindowBlockReason;
  lastCustomerIncomingAt: number | null;
  within48h: boolean;
  remainingMs: number;
  consecutiveOutgoingCount: number;
  consecutiveRemaining: number;
  badgeText: string;
}

export interface TikTokConnectionPublic {
  status: "disconnected" | "connected" | "token_expired" | "error";
  connected: boolean;
  businessId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  accountType: string;
  scopes: string[];
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  connectedBy: string;
  connectedAt: string | null;
  lastRefreshAt: string | null;
  webhookUrl: string;
  webhookRegisteredAt: string | null;
  lastWebhookAt: string | null;
  lastWebhookEvent: string;
  lastSyncedAt: string | null;
  lastError: string;
  lastErrorAt: string | null;
}

export interface TikTokConfigPublic {
  hasClientKey: boolean;
  hasClientSecret: boolean;
  hasWebhookSecret: boolean;
  redirectUri: string;
  webhookUrl: string;
  scopes: string[];
  allowedBusinessIds: string[];
  dryRun: boolean;
}

export interface TikTokStatusData {
  configured: boolean;
  config: TikTokConfigPublic;
  connection: TikTokConnectionPublic;
}

function normalizeTsMs(raw?: number | string | null): number {
  if (raw === null || raw === undefined || raw === "") return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num < 10_000_000_000 ? Math.round(num * 1000) : Math.round(num);
}

/**
 * Evaluates TikTok's 48-hour customer-care window and 10 consecutive outbound reply cap.
 */
export function computeTikTokWindowStatus(
  messages: ReadonlyArray<TikTokWindowMessageLike> | null | undefined,
  nowMs: number = Date.now()
): TikTokWindowStatus {
  const list = Array.isArray(messages) ? messages : [];
  let lastCustomerIncomingAt: number | null = null;

  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m || m.isDeleted) continue;
    const isIncoming =
      typeof m.isIncoming === "boolean"
        ? m.isIncoming
        : String(m.direction || "").toLowerCase() === "incoming";
    if (!isIncoming) continue;
    const ts = normalizeTsMs(m.timestamp);
    if (ts > 0 && (lastCustomerIncomingAt === null || ts > lastCustomerIncomingAt)) {
      lastCustomerIncomingAt = ts;
    }
  }

  if (lastCustomerIncomingAt === null) {
    return {
      canReply: false,
      blockReason: "no_incoming_message",
      lastCustomerIncomingAt: null,
      within48h: false,
      remainingMs: 0,
      consecutiveOutgoingCount: 0,
      consecutiveRemaining: TIKTOK_MAX_CONSECUTIVE_OUTGOING,
      badgeText: "Awaiting lead message",
    };
  }

  const elapsedMs = Math.max(0, nowMs - lastCustomerIncomingAt);
  const remainingMs = Math.max(0, TIKTOK_WINDOW_MS - elapsedMs);
  const within48h = elapsedMs <= TIKTOK_WINDOW_MS;

  let consecutiveOutgoingCount = 0;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m || m.isDeleted) continue;
    const isOutgoing =
      typeof m.isIncoming === "boolean"
        ? !m.isIncoming
        : String(m.direction || "").toLowerCase() === "outgoing";
    if (!isOutgoing) continue;
    const ts = normalizeTsMs(m.timestamp);
    if (ts >= lastCustomerIncomingAt) {
      consecutiveOutgoingCount += 1;
    }
  }

  const consecutiveRemaining = Math.max(
    0,
    TIKTOK_MAX_CONSECUTIVE_OUTGOING - consecutiveOutgoingCount
  );

  let blockReason: TikTokWindowBlockReason = null;
  let badgeText = "";
  if (!within48h) {
    blockReason = "window_expired_48h";
    badgeText = "48h window closed";
  } else if (consecutiveOutgoingCount >= TIKTOK_MAX_CONSECUTIVE_OUTGOING) {
    blockReason = "consecutive_limit_10";
    badgeText = "10/10 reply limit reached";
  } else {
    const totalMinutes = Math.ceil(remainingMs / 60_000);
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    const timeLabel = hours > 0 ? `${hours}h left` : `${Math.max(1, mins)}m left`;
    badgeText =
      consecutiveOutgoingCount > 0
        ? `${timeLabel} · ${consecutiveRemaining}/10 replies left`
        : timeLabel;
  }

  return {
    canReply: blockReason === null,
    blockReason,
    lastCustomerIncomingAt,
    within48h,
    remainingMs,
    consecutiveOutgoingCount,
    consecutiveRemaining,
    badgeText,
  };
}

export interface TikTokFileValidationResult {
  ok: boolean;
  error?: string;
}

/**
 * Validates whether a file selected or dropped in the composer can be sent via TikTok DMs.
 */
export function validateTikTokComposerFile(file: {
  name?: string;
  type?: string;
  size?: number;
}): TikTokFileValidationResult {
  const mime = String(file.type || "").trim().toLowerCase();
  const size = Number(file.size || 0);

  if (!TIKTOK_ALLOWED_IMAGE_MIMES.has(mime)) {
    return {
      ok: false,
      error:
        "TikTok Direct Messages support JPG, PNG, and WEBP images only. Videos, voice notes, and documents are not supported by TikTok.",
    };
  }
  if (Number.isFinite(size) && size > TIKTOK_MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: "TikTok images must be 3 MB or smaller.",
    };
  }
  return { ok: true };
}

/**
 * Returns a plain-language banner explanation when TikTok replies are blocked.
 */
export function getTikTokWindowClosedMessage(blockReason: TikTokWindowBlockReason): string {
  if (blockReason === "consecutive_limit_10") {
    return "You have sent 10 consecutive messages on TikTok. Wait for the lead to reply before sending another message.";
  }
  if (blockReason === "no_incoming_message") {
    return "TikTok requires the lead to send the first direct message before staff can reply.";
  }
  return "The 48-hour TikTok reply window is closed. It reopens the next time this lead sends a message.";
}

/**
 * Maps TikTok OAuth callback error codes returned in Settings URL params to user-friendly text.
 */
export function formatTikTokOAuthCallbackReason(reason?: string | null): string {
  switch ((reason || "").trim()) {
    case "oauth_denied":
      return "TikTok authorization was cancelled or declined.";
    case "invalid_state":
    case "invalid_signature":
    case "malformed_state":
    case "expired_state":
      return "The TikTok sign-in session expired. Start the connection again from Settings.";
    case "business_not_allowed":
      return "That TikTok Business Account is not listed in ALLOWED_TIKTOK_BUSINESS_IDS on the server.";
    case "missing_code":
      return "TikTok did not return an authorization code. Please try connecting again.";
    case "token_exchange_failed":
    default:
      return "Could not complete TikTok authorization. Check your TikTok Developer Portal app credentials and redirect URI.";
  }
}
