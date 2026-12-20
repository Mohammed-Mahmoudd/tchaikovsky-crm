import type { InboxScope } from "./roles";

export type WhatsAppConnectionStatus =
  | "connected"
  | "connecting"
  | "qr_ready"
  | "disconnected";

export interface WhatsAppAccountStatus {
  status: WhatsAppConnectionStatus;
  connected: boolean;
  phone?: string | null;
  name?: string | null;
}

export type WhatsAppAccountsStatusMap = Record<InboxScope, WhatsAppAccountStatus>;

export const WHATSAPP_PORTAL_BASE_URL =
  "https://api.tchaikovskyschool.com/api/whatsapp/qr";

const INBOX_KEYS: ReadonlyArray<InboxScope> = ["admissions", "operation", "finance"];

function normalizeStatusString(raw: unknown, connected: boolean): WhatsAppConnectionStatus {
  if (connected) return "connected";
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if (clean === "connected") return "connected";
    if (clean === "connecting") return "connecting";
    if (clean === "qr_ready") return "qr_ready";
  }
  return "disconnected";
}

function normalizeAccountEntry(raw: unknown): WhatsAppAccountStatus {
  if (!raw || typeof raw !== "object") {
    return { status: "disconnected", connected: false, phone: null, name: null };
  }
  const obj = raw as Record<string, unknown>;
  const connected = obj.connected === true || obj.status === "connected";
  return {
    status: normalizeStatusString(obj.status, connected),
    connected,
    phone: typeof obj.phone === "string" && obj.phone.trim() ? obj.phone.trim() : null,
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : null,
  };
}

/** Builds the direct WhatsApp pairing portal URL targeting the specified inbox account tab. */
export function buildWhatsAppPortalUrl(
  inboxMode: InboxScope,
  baseUrl: string = WHATSAPP_PORTAL_BASE_URL
): string {
  const cleanBase = baseUrl.replace(/\?.*$/, "").replace(/\/+$/, "");
  return `${cleanBase}?account=${encodeURIComponent(inboxMode)}`;
}

/** Appends a single-use authentication ticket to a WhatsApp pairing portal URL. */
export function appendWhatsAppPortalTicket(
  portalUrl: string,
  ticket: string
): string {
  const cleanTicket = ticket.trim();
  if (!cleanTicket) return portalUrl;
  const separator = portalUrl.includes("?") ? "&" : "?";
  return `${portalUrl}${separator}ticket=${encodeURIComponent(cleanTicket)}`;
}

/**
 * Parses `GET /api/whatsapp/status` payload into a normalized 3-inbox status map.
 * Returns `null` when the payload is missing or malformed so callers never flash false warnings.
 */
export function parseWhatsAppAccountsStatus(
  payload: unknown
): WhatsAppAccountsStatusMap | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const data =
    root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;
  const accounts =
    data.accounts && typeof data.accounts === "object"
      ? (data.accounts as Record<string, unknown>)
      : null;

  if (!accounts) {
    // Fallback for single-account status responses
    if (typeof data.connected === "boolean" || typeof data.status === "string") {
      const accountKey =
        data.account === "operation" || data.account === "finance"
          ? data.account
          : "admissions";
      const result: WhatsAppAccountsStatusMap = {
        admissions: { status: "disconnected", connected: false, phone: null, name: null },
        operation: { status: "disconnected", connected: false, phone: null, name: null },
        finance: { status: "disconnected", connected: false, phone: null, name: null },
      };
      result[accountKey] = normalizeAccountEntry(data);
      return result;
    }
    return null;
  }

  return {
    admissions: normalizeAccountEntry(accounts.admissions),
    operation: normalizeAccountEntry(accounts.operation),
    finance: normalizeAccountEntry(accounts.finance),
  };
}

/** Applies a real-time `whatsapp_status_changed` SSE payload onto the cached status map. */
export function applyWhatsAppStatusEvent(
  prev: WhatsAppAccountsStatusMap | null,
  eventData: unknown
): WhatsAppAccountsStatusMap | null {
  if (!eventData || typeof eventData !== "object") return prev;
  const data = eventData as Record<string, unknown>;
  const rawAccount = typeof data.account === "string"
    ? data.account
    : typeof data.inbox === "string"
    ? data.inbox
    : "";
  const cleanAccount = rawAccount.trim().toLowerCase() as InboxScope;
  if (!INBOX_KEYS.includes(cleanAccount)) return prev;

  const base: WhatsAppAccountsStatusMap = prev ?? {
    admissions: { status: "connected", connected: true, phone: null, name: null },
    operation: { status: "connected", connected: true, phone: null, name: null },
    finance: { status: "disconnected", connected: false, phone: null, name: null },
  };

  return {
    ...base,
    [cleanAccount]: normalizeAccountEntry(data),
  };
}

/**
 * Returns true only once status has been confirmed by the backend and the active inbox's
 * WhatsApp account is not connected (avoiding false banners during initial load or offline blips).
 */
export function shouldShowWhatsAppDisconnectedBanner({
  inboxMode,
  statuses,
  loaded,
}: {
  inboxMode: InboxScope;
  statuses: WhatsAppAccountsStatusMap | null;
  loaded: boolean;
}): boolean {
  if (!loaded || !statuses) return false;
  const entry = statuses[inboxMode];
  if (!entry) return false;
  return !entry.connected;
}

export interface WhatsAppDisconnectedNotice {
  title: string;
  description: string;
  compactText: string;
  actionLabel: string;
  portalUrl: string;
  isConnecting: boolean;
}

function getInboxAccountDisplayName(inboxMode: InboxScope): string {
  if (inboxMode === "operation") return "Operation";
  if (inboxMode === "finance") return "Finance";
  return "Admissions";
}

/** Returns formal, concise banner copy and portal URL for a disconnected inbox WhatsApp account. */
export function getWhatsAppDisconnectedNotice(
  inboxMode: InboxScope,
  accountState?: WhatsAppAccountStatus | null
): WhatsAppDisconnectedNotice {
  const accountLabel = getInboxAccountDisplayName(inboxMode);
  const status = accountState?.status ?? "disconnected";
  const isConnecting = status === "connecting";
  const isQrReady = status === "qr_ready";
  const portalUrl = buildWhatsAppPortalUrl(inboxMode);

  const title = isConnecting
    ? `${accountLabel} WhatsApp reconnecting`
    : `${accountLabel} WhatsApp not connected`;

  const description = isConnecting
    ? "Reconnecting to WhatsApp. Open the portal if pairing is needed."
    : isQrReady
    ? "Waiting for QR scan or phone code in the WhatsApp portal."
    : inboxMode === "admissions"
    ? "WhatsApp messages are paused. Messenger and Instagram stay active."
    : "Link this WhatsApp number to send and receive messages.";

  const compactText = isConnecting
    ? `${accountLabel} WhatsApp is reconnecting.`
    : `${accountLabel} WhatsApp is not connected. Messages cannot be sent until linked.`;

  const actionLabel = isConnecting ? "Open portal" : "Connect WhatsApp";

  return {
    title,
    description,
    compactText,
    actionLabel,
    portalUrl,
    isConnecting,
  };
}

