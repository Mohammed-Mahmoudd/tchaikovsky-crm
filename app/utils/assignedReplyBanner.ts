/** Non-sensitive UI preference key (per-device for Chairman, preserved across sign-out). */
export const ASSIGNED_REPLY_BANNER_STORAGE_KEY = "tchaikovsky-hide-assigned-banner-v1";

const MAX_STORED_SCOPES = 24;
const MAX_SESSION_DISMISSED_CONVERSATIONS = 200;

export type AssignedBannerStorageState = "hidden" | "visible";

export interface AssignedBannerStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Builds a session dismissal key scoped to both the conversation and current
 * assigned agent, so reassigning the conversation surfaces the notice again.
 */
export function getAssignedBannerConversationKey(
  chatId: string,
  assignedAgent?: string | null
): string {
  const cleanId = String(chatId || "").trim();
  const cleanAgent = String(assignedAgent || "").trim().toLowerCase();
  return `${cleanId}::${cleanAgent}`;
}

export function addDismissedAssignedConversationKey(
  prev: Readonly<Record<string, true>>,
  conversationKey: string,
  maxEntries: number = MAX_SESSION_DISMISSED_CONVERSATIONS
): Record<string, true> {
  if (!conversationKey) return { ...prev };
  const next: Record<string, true> = { ...prev };
  delete next[conversationKey];
  next[conversationKey] = true;

  const keys = Object.keys(next);
  if (keys.length > maxEntries) {
    const trimmed: Record<string, true> = {};
    for (const k of keys.slice(keys.length - maxEntries)) {
      trimmed[k] = true;
    }
    return trimmed;
  }
  return next;
}

function parseStoredBannerMap(raw: string | null): Record<string, AssignedBannerStorageState> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, AssignedBannerStorageState> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === "hidden" || value === "visible") {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function readStoredHideAssignedBanner(
  storage: AssignedBannerStorageLike | null | undefined,
  scope: string | null
): boolean {
  if (!storage || !scope) return false;
  try {
    const map = parseStoredBannerMap(storage.getItem(ASSIGNED_REPLY_BANNER_STORAGE_KEY));
    return map[scope] === "hidden";
  } catch {
    return false;
  }
}

export function writeStoredHideAssignedBanner(
  storage: AssignedBannerStorageLike | null | undefined,
  scope: string | null,
  hidden: boolean
): boolean {
  if (!storage || !scope) return false;
  try {
    const existing = parseStoredBannerMap(storage.getItem(ASSIGNED_REPLY_BANNER_STORAGE_KEY));
    delete existing[scope];
    existing[scope] = hidden ? "hidden" : "visible";

    const entries = Object.entries(existing);
    const trimmed =
      entries.length > MAX_STORED_SCOPES
        ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_SCOPES))
        : existing;

    storage.setItem(ASSIGNED_REPLY_BANNER_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

/**
 * Determines whether the "Assigned to ... · Sending as ..." banner should be shown:
 * - Never shown when editing a message, read-only, unable to send, 24h window closed,
 *   or when the conversation is unassigned / assigned to the current user.
 * - Chairman: respects the persistent per-device global preference (`isGlobalHidden`).
 * - Operation / Admission / other non-Chairman roles: shown per conversation until dismissed
 *   for that specific conversation + assigned agent.
 */
export function shouldShowAssignedReplyBanner({
  isEditingMessage,
  isReadOnly,
  canSendMessages,
  isWindowClosed,
  isAssignedToOther,
  isChairman,
  isGlobalHidden,
  dismissedConversationKeys,
  conversationKey,
}: {
  isEditingMessage: boolean;
  isReadOnly: boolean;
  canSendMessages: boolean;
  isWindowClosed: boolean;
  isAssignedToOther: boolean;
  isChairman: boolean;
  isGlobalHidden: boolean;
  dismissedConversationKeys: Readonly<Record<string, true>>;
  conversationKey: string;
}): boolean {
  if (
    isEditingMessage ||
    isReadOnly ||
    !canSendMessages ||
    isWindowClosed ||
    !isAssignedToOther
  ) {
    return false;
  }

  if (isChairman) {
    return !isGlobalHidden;
  }

  return !Boolean(dismissedConversationKeys[conversationKey]);
}

