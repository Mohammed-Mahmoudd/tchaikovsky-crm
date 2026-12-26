export const INBOX_FILTERS = [
  "All",
  "Mine",
  "Unassigned",
  "Open",
  "Resolved",
  "WA",
  "IG",
  "FB",
  "TT",
  "DONE",
  "Archived",
] as const;

export const OPERATION_INBOX_FILTERS = [
  "All",
  "Renewals",
  "Unread",
  "Mine",
  "Unassigned",
  "Open",
  "Resolved",
  "Groups",
  "DONE",
  "Archived",
] as const;

export const FINANCE_INBOX_FILTERS = [
  "All",
  "Unread",
  "Mine",
  "Unassigned",
  "Open",
  "Resolved",
  "Groups",
  "DONE",
  "Archived",
] as const;

export type InboxFilter =
  | (typeof INBOX_FILTERS)[number]
  | (typeof OPERATION_INBOX_FILTERS)[number]
  | (typeof FINANCE_INBOX_FILTERS)[number]
  | "Saved";
export type InboxMode = "admissions" | "operation" | "finance";

/** Returns true for dedicated WhatsApp-only inboxes (`operation` and `finance`) that support groups and read-on-open unread semantics. */
export function isDedicatedWhatsAppInboxMode(inboxMode: InboxMode): boolean {
  return inboxMode === "operation" || inboxMode === "finance";
}

/** Returns Inbox filter tabs scoped for the current inbox mode and Chairman Saved-export permission. */
export function getInboxFilters(
  inboxMode: InboxMode,
  canUseSaved: boolean
): ReadonlyArray<InboxFilter> {
  const base: ReadonlyArray<InboxFilter> =
    inboxMode === "operation"
      ? OPERATION_INBOX_FILTERS
      : inboxMode === "finance"
      ? FINANCE_INBOX_FILTERS
      : INBOX_FILTERS;
  if (!canUseSaved) return base;
  const doneIdx = base.indexOf("DONE");
  if (doneIdx === -1) return [...base, "Saved"];
  return [...base.slice(0, doneIdx), "Saved", ...base.slice(doneIdx)];
}

/** Returns true when a conversation or senderId represents a WhatsApp group (`@g.us` / `op_grp_...` / `fin_grp_...` / `grp_...`). */
export function isGroupConversation(
  convOrId?: { isGroup?: boolean | null; id?: string | null; senderId?: string | null } | string | null
): boolean {
  if (!convOrId) return false;
  if (typeof convOrId === "string") {
    const trimmed = convOrId.trim().toLowerCase();
    return (
      trimmed.startsWith("op_grp_") ||
      trimmed.startsWith("fin_grp_") ||
      trimmed.startsWith("grp_") ||
      trimmed.endsWith("@g.us")
    );
  }
  if (convOrId.isGroup) return true;
  const rawId = String(convOrId.id || convOrId.senderId || "")
    .trim()
    .toLowerCase();
  return (
    rawId.startsWith("op_grp_") ||
    rawId.startsWith("fin_grp_") ||
    rawId.startsWith("grp_") ||
    rawId.endsWith("@g.us")
  );
}

export interface InboxConversationLike {
  id?: string | null;
  senderId?: string | null;
  inbox?: string | null;
  whatsappAccount?: string | null;
  isGroup?: boolean | null;
  agent?: string | null;
  status?: string | null;
  channel?: string | null;
  metaChannel?: string | null;
  isArchived?: boolean | null;
  archivedAt?: string | null;
  archivedBy?: string | null;
  isDone?: boolean | null;
  doneAt?: string | null;
  doneBy?: string | null;
  savedForAgent?: boolean | null;
  savedForAgentAt?: string | null;
  savedForAgentBy?: string | null;
  unreadCount?: number | null;
  messages?: ReadonlyArray<unknown> | null;
  firstMessageAt?: number | null;
  firstIncomingAt?: number | null;
  lastOutgoingAt?: number | null;
  lastMessageText?: string | null;
}

/**
 * Returns true if the conversation has at least one real message (loaded in `messages[]`,
 * persisted via `firstMessageAt` / `firstIncomingAt` / `lastOutgoingAt`, or indicated by
 * `lastMessageText` / `unreadCount`). Newly opened empty 1:1 chats return `false`.
 */
export function hasConversationMessages(
  conv?: InboxConversationLike | null
): boolean {
  if (!conv) return false;
  if (Array.isArray(conv.messages) && conv.messages.length > 0) return true;
  if (typeof conv.firstMessageAt === "number" && conv.firstMessageAt > 0) return true;
  if (typeof conv.firstIncomingAt === "number" && conv.firstIncomingAt > 0) return true;
  if (typeof conv.lastOutgoingAt === "number" && conv.lastOutgoingAt > 0) return true;
  if (typeof conv.lastMessageText === "string" && conv.lastMessageText.trim().length > 0) {
    return true;
  }
  if ((Number(conv.unreadCount) || 0) > 0) return true;
  return false;
}

/**
 * Returns true when a zero-message 1:1 chat in a dedicated WhatsApp inbox (`operation`
 * or `finance`) should be hidden from the inbox list until the first message is sent
 * or received—matching WhatsApp behavior while keeping groups and Admissions leads visible.
 */
export function isHiddenEmptyWhatsAppChat(
  conv: InboxConversationLike | null | undefined,
  inboxMode: InboxMode
): boolean {
  if (!conv || !isDedicatedWhatsAppInboxMode(inboxMode)) return false;
  if (isGroupConversation(conv)) return false;
  if (isConversationArchived(conv) || isConversationDone(conv) || Boolean(conv.savedForAgent)) {
    return false;
  }
  return !hasConversationMessages(conv);
}

/** Resolves the active inbox mode for an inbox pathname, or null on non-inbox routes. */
export function getInboxModeForPath(pathname?: string | null): InboxMode | null {
  if (!pathname) return null;
  if (pathname === "/") return "admissions";
  if (pathname === "/operation-inbox" || pathname.startsWith("/operation-inbox/")) {
    return "operation";
  }
  if (pathname === "/finance-inbox" || pathname.startsWith("/finance-inbox/")) {
    return "finance";
  }
  return null;
}

/** Returns the canonical route path for an inbox mode. */
export function getInboxPathForMode(inboxMode: InboxMode): string {
  if (inboxMode === "operation") return "/operation-inbox";
  if (inboxMode === "finance") return "/finance-inbox";
  return "/";
}

/** Returns the human-readable inbox title for search placeholders and labels. */
export function getInboxDisplayTitle(inboxMode: InboxMode): string {
  if (inboxMode === "operation") return "Operation Inbox";
  if (inboxMode === "finance") return "Finance Inbox";
  return "Admissions Inbox";
}

/** Resolves whether a conversation or raw senderId belongs to Finance, Operation, or Admissions Inbox. */
export function resolveConvInboxMode(
  convOrId?: InboxConversationLike | string | null
): InboxMode {
  if (!convOrId) return "admissions";
  if (typeof convOrId === "string") {
    const trimmed = convOrId.trim();
    if (trimmed.startsWith("fin_")) return "finance";
    if (trimmed.startsWith("op_")) return "operation";
    return isGroupConversation(trimmed) ? "operation" : "admissions";
  }
  const rawInbox = String(convOrId.inbox || "").trim().toLowerCase();
  const rawWaAccount = String(convOrId.whatsappAccount || "").trim().toLowerCase();
  const rawId = String(convOrId.id || convOrId.senderId || "").trim();
  if (rawInbox === "finance" || rawWaAccount === "finance" || rawId.startsWith("fin_")) {
    return "finance";
  }
  if (
    rawInbox === "operation" ||
    rawWaAccount === "operation" ||
    rawId.startsWith("op_") ||
    isGroupConversation(convOrId)
  ) {
    return "operation";
  }
  return "admissions";
}

/**
 * Returns true strictly when a conversation belongs to the requested inbox and its bound account.
 * Dedicated WhatsApp inboxes (`operation`, `finance`) also reject any explicit non-WA channel.
 */
export function belongsToInboxAccount(
  conv: InboxConversationLike | null | undefined,
  inboxMode: InboxMode
): boolean {
  if (!conv) return false;
  if (resolveConvInboxMode(conv) !== inboxMode) return false;
  if (isDedicatedWhatsAppInboxMode(inboxMode) && conv.channel) {
    return conv.channel.trim().toUpperCase() === "WA";
  }
  return true;
}

/** Returns only conversations matching the requested inbox (`admissions`, `operation`, or `finance`). */
export function filterConversationsByInbox<T extends InboxConversationLike>(
  conversations: ReadonlyArray<T>,
  inboxMode: InboxMode
): T[] {
  return conversations.filter((conv) => belongsToInboxAccount(conv, inboxMode));
}

export interface InboxBucketCounts {
  main: number;
  done: number;
  archived: number;
}

export function isConvUnassigned(agent?: string | null): boolean {
  if (!agent) return true;
  const clean = agent.trim().toLowerCase();
  return clean === "unassigned" || clean === "";
}

export function isConvAssignedToUser(agent?: string | null, userName?: string | null): boolean {
  if (!agent || !userName) return false;
  return agent.trim().toLowerCase() === userName.trim().toLowerCase();
}

export function isConversationArchived(conv?: InboxConversationLike | null): boolean {
  return Boolean(conv?.isArchived);
}

export function isConversationDone(conv?: InboxConversationLike | null): boolean {
  return !isConversationArchived(conv) && Boolean(conv?.isDone);
}

export function isConversationInMainInbox(conv?: InboxConversationLike | null): boolean {
  return !isConversationArchived(conv) && !isConversationDone(conv);
}

/**
 * Matches a conversation against the selected Inbox filter tab.
 * Archived and DONE conversations are excluded from all main Inbox tabs
 * (`All`, `Mine`, `Unassigned`, `Open`, `Resolved`, `WA`, `IG`, `FB`).
 */
export function matchesInboxFilter(
  conv: InboxConversationLike,
  filter: InboxFilter,
  userName?: string | null
): boolean {
  if (filter === "Saved") {
    return Boolean(conv?.savedForAgent);
  }
  if (filter === "DONE") {
    return isConversationDone(conv);
  }
  if (filter === "Archived") {
    return isConversationArchived(conv);
  }

  if (!isConversationInMainInbox(conv)) {
    return false;
  }

  switch (filter) {
    case "Mine":
      return isConvAssignedToUser(conv.agent, userName);
    case "Unassigned":
      return isConvUnassigned(conv.agent);
    case "Open":
      return conv.status === "Open";
    case "Resolved":
      return conv.status === "Resolved";
    case "Groups":
      return isGroupConversation(conv);
    case "Unread":
      return (Number(conv.unreadCount) || 0) > 0;
    case "Renewals":
      return true;
    case "WA":
      return conv.channel === "WA";
    case "IG":
      return conv.channel === "IG" || conv.metaChannel === "IG";
    case "FB":
      return conv.channel === "FB" || conv.metaChannel === "FB";
    case "TT":
      return conv.channel === "TT";
    case "All":
    default:
      return true;
  }
}

export function getInboxBucketCounts(
  conversations: ReadonlyArray<InboxConversationLike>
): InboxBucketCounts {
  let main = 0;
  let done = 0;
  let archived = 0;

  for (let i = 0; i < conversations.length; i++) {
    const conv = conversations[i];
    if (isConversationArchived(conv)) {
      archived += 1;
    } else if (isConversationDone(conv)) {
      done += 1;
    } else {
      main += 1;
    }
  }

  return { main, done, archived };
}

export function getFilterBucketTotal(
  counts: InboxBucketCounts,
  filter: InboxFilter,
  savedCount = 0
): number {
  if (filter === "Saved") return savedCount;
  if (filter === "DONE") return counts.done;
  if (filter === "Archived") return counts.archived;
  return counts.main;
}

/** Counts all conversations marked as Saved for Agent download (including DONE & Archived). */
export function getSavedConversationCount(
  conversations: ReadonlyArray<InboxConversationLike>
): number {
  let count = 0;
  for (let i = 0; i < conversations.length; i++) {
    if (Boolean(conversations[i]?.savedForAgent)) {
      count += 1;
    }
  }
  return count;
}

/** Counts non-archived, non-DONE WhatsApp group chats for the Operation Groups filter badge. */
export function getGroupConversationCount(
  conversations: ReadonlyArray<InboxConversationLike>
): number {
  let groups = 0;
  for (let i = 0; i < conversations.length; i++) {
    const conv = conversations[i];
    if (isConversationInMainInbox(conv) && isGroupConversation(conv)) {
      groups += 1;
    }
  }
  return groups;
}

/** Counts non-archived, non-DONE conversations with unread messages (`unreadCount > 0`). */
export function getUnreadConversationCount(
  conversations: ReadonlyArray<InboxConversationLike>
): number {
  let count = 0;
  for (let i = 0; i < conversations.length; i++) {
    const conv = conversations[i];
    if (isConversationInMainInbox(conv) && (Number(conv.unreadCount) || 0) > 0) {
      count += 1;
    }
  }
  return count;
}

/**
 * Computes the sidebar Inbox unread badge count, excluding Archived and DONE conversations.
 */
export function computeInboxUnreadBadge(
  conversations: ReadonlyArray<InboxConversationLike>
): number {
  let total = 0;
  for (let i = 0; i < conversations.length; i++) {
    const conv = conversations[i];
    if (!isConversationInMainInbox(conv)) continue;
    const unread = Number(conv.unreadCount) || 0;
    if (unread > 0) {
      total += unread;
    }
  }
  return total;
}

export function buildMarkAsDonePatch(
  actorName?: string | null,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  return {
    isDone: true,
    doneAt: nowIso,
    doneBy: (actorName || "").trim(),
    isArchived: false,
    archivedAt: null,
    archivedBy: "",
  };
}

export function buildReopenDonePatch(): Record<string, unknown> {
  return {
    isDone: false,
    doneAt: null,
    doneBy: "",
  };
}

export function buildArchivePatch(
  actorName?: string | null,
  nowIso: string = new Date().toISOString()
): Record<string, unknown> {
  return {
    isArchived: true,
    archivedAt: nowIso,
    archivedBy: (actorName || "").trim(),
    isDone: false,
    doneAt: null,
    doneBy: "",
  };
}

export function buildUnarchivePatch(): Record<string, unknown> {
  return {
    isArchived: false,
    archivedAt: null,
    archivedBy: "",
  };
}

