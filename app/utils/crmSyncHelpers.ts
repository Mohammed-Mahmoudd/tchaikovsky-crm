export const LOCAL_STORAGE_HOT_BOOT_LIMIT = 150;

export const LIST_POLL_MS_SSE_CONNECTED = 45_000;
export const LIST_POLL_MS_SSE_DISCONNECTED = 3_000;
export const LIST_POLL_MS_HIDDEN = 15_000;

export const ACTIVE_CHAT_POLL_MS_SSE_CONNECTED = 30_000;
export const ACTIVE_CHAT_POLL_MS_SSE_DISCONNECTED = 3_000;
export const ACTIVE_CHAT_POLL_MS_HIDDEN = 15_000;

export const PREFETCH_CHAT_FRESH_MS = 1_500;
export const SERVER_MESSAGE_PAGE_LIMIT = 80;

export interface ChatMessagePagination {
  totalMessages: number;
  hasMore: boolean;
  oldestTimestamp: number | null;
  oldestMessageId: string | null;
}

/**
 * Returns true if the given route can safely render without bulk `activityLog` arrays
 * for all 5,000+ conversations (per-conversation `activityLog` loads on thread open).
 */
export function shouldUseLiteColdBoot(pathname: string | null | undefined): boolean {
  const path = (pathname || "/").split("?")[0];
  if (path.startsWith("/team-performance") || path.startsWith("/profile")) {
    return false;
  }
  return true;
}

/**
 * Decides whether a `/messages?slim=1` request should include `&lite=1`.
 * Unlike legacy cold-boot checks, this remains true even when localStorage/IndexedDB
 * already hydrated conversations on reload, so Inbox/Pipeline never download 14+ MB
 * of bulk `activityLog` arrays unnecessarily.
 */
export function shouldFetchLiteSlimSnapshot(params: {
  pathname: string | null | undefined;
  forceFull?: boolean;
  hasFullActivityLog: boolean;
}): boolean {
  if (params.forceFull) return false;
  if (params.hasFullActivityLog) return false;
  return shouldUseLiteColdBoot(params.pathname);
}

/**
 * Inserts or updates a conversation while preserving strict descending `lastMessageAt` order.
 * Uses an O(1) fast path when the updated conversation belongs at the very top of the inbox.
 */
export function upsertConversationOrdered<T extends { id: string; lastMessageAt?: number }>(
  list: ReadonlyArray<T>,
  updated: T
): T[] {
  const nextTs = Number(updated.lastMessageAt || 0);
  const filtered: T[] = [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id !== updated.id) {
      filtered.push(list[i]);
    }
  }
  if (filtered.length === 0 || nextTs >= Number(filtered[0]?.lastMessageAt || 0)) {
    return [updated, ...filtered];
  }
  let insertAt = filtered.length;
  for (let i = 1; i < filtered.length; i += 1) {
    if (nextTs >= Number(filtered[i]?.lastMessageAt || 0)) {
      insertAt = i;
      break;
    }
  }
  filtered.splice(insertAt, 0, updated);
  return filtered;
}

export interface SnapshotMergeableConversation {
  id: string;
  lastMessageAt?: number;
  lastMessageText?: string;
  lastMessageDirection?: "incoming" | "outgoing";
  lastOutgoingAt?: number;
  unreadCount?: number;
  markedUnread?: boolean;
  isDone?: boolean;
  doneAt?: string;
  doneBy?: string;
  activityLog?: ReadonlyArray<unknown>;
}

/**
 * Returns true if a conversation missing from a full snapshot response arrived via SSE
 * after (or right as) the snapshot request began and must not be wiped out by the older snapshot.
 */
export function shouldPreserveMissingConvFromSnapshot(params: {
  sseTouchedAt: number | undefined;
  fetchStartedAt: number;
  graceMs?: number;
}): boolean {
  const { sseTouchedAt, fetchStartedAt, graceMs = 1_500 } = params;
  if (!sseTouchedAt || !Number.isFinite(sseTouchedAt)) return false;
  return sseTouchedAt >= fetchStartedAt - graceMs;
}

/**
 * Protects live SSE updates and loaded `activityLog` entries when merging a slower
 * full-snapshot response onto existing state.
 */
export function mergeStaleSnapshotConversation<T extends SnapshotMergeableConversation>(params: {
  oldConv: T;
  nextConv: T;
  sseTouchedAt: number | undefined;
  fetchStartedAt: number;
  isLiteResponse: boolean;
  graceMs?: number;
}): T {
  const { oldConv, nextConv, sseTouchedAt, fetchStartedAt, isLiteResponse, graceMs = 1_500 } = params;
  let merged = nextConv;

  const hasNewerSseMessage =
    typeof sseTouchedAt === "number" &&
    sseTouchedAt >= fetchStartedAt - graceMs &&
    Number(oldConv.lastMessageAt || 0) > Number(nextConv.lastMessageAt || 0);

  if (hasNewerSseMessage) {
    merged = {
      ...merged,
      lastMessageAt: oldConv.lastMessageAt,
      lastMessageText: oldConv.lastMessageText,
      lastMessageDirection: oldConv.lastMessageDirection,
      lastOutgoingAt: Math.max(Number(oldConv.lastOutgoingAt || 0), Number(nextConv.lastOutgoingAt || 0)) || undefined,
      unreadCount: oldConv.unreadCount,
      markedUnread: oldConv.markedUnread,
      isDone: oldConv.isDone,
      doneAt: oldConv.doneAt,
      doneBy: oldConv.doneBy,
    };
  }

  if (
    isLiteResponse &&
    (!merged.activityLog || merged.activityLog.length === 0) &&
    oldConv.activityLog &&
    oldConv.activityLog.length > 0
  ) {
    merged = {
      ...merged,
      activityLog: oldConv.activityLog,
    };
  }

  return merged;
}

/**
 * Merges a newly fetched latest page of messages (`?limit=80`) with any older
 * messages already loaded in memory, ensuring background reconciliations never
 * discard earlier pages the user already expanded.
 */
export function mergeLatestMessagesPage<T extends { id: string; timestamp?: number }>(
  existingMessages: ReadonlyArray<T>,
  latestPageMessages: ReadonlyArray<T>,
  hasMoreOnServer: boolean
): T[] {
  if (!hasMoreOnServer || existingMessages.length === 0) {
    return [...latestPageMessages];
  }
  if (latestPageMessages.length === 0) {
    return [...existingMessages];
  }

  const latestIds = new Set<string>();
  let oldestLatestTs = Number.POSITIVE_INFINITY;
  for (let i = 0; i < latestPageMessages.length; i += 1) {
    const m = latestPageMessages[i];
    latestIds.add(m.id);
    const ts = Number(m.timestamp || 0);
    if (ts > 0 && ts < oldestLatestTs) {
      oldestLatestTs = ts;
    }
  }

  const preservedOlder: T[] = [];
  for (let i = 0; i < existingMessages.length; i += 1) {
    const m = existingMessages[i];
    if (latestIds.has(m.id)) continue;
    if (m.id.startsWith("temp_")) continue;
    const ts = Number(m.timestamp || 0);
    if (oldestLatestTs === Number.POSITIVE_INFINITY || ts <= oldestLatestTs) {
      preservedOlder.push(m);
    }
  }

  if (preservedOlder.length === 0) {
    return [...latestPageMessages];
  }
  return [...preservedOlder, ...latestPageMessages];
}

/**
 * Prepends an older server page of messages before already-loaded messages,
 * deduplicating by message ID.
 */
export function prependOlderMessagesPage<T extends { id: string }>(
  existingMessages: ReadonlyArray<T>,
  olderPageMessages: ReadonlyArray<T>
): T[] {
  if (olderPageMessages.length === 0) return [...existingMessages];
  if (existingMessages.length === 0) return [...olderPageMessages];

  const existingIds = new Set<string>();
  for (let i = 0; i < existingMessages.length; i += 1) {
    existingIds.add(existingMessages[i].id);
  }

  const uniqueOlder: T[] = [];
  for (let i = 0; i < olderPageMessages.length; i += 1) {
    const m = olderPageMessages[i];
    if (!existingIds.has(m.id)) {
      uniqueOlder.push(m);
    }
  }

  if (uniqueOlder.length === 0) return [...existingMessages];
  return [...uniqueOlder, ...existingMessages];
}

/**
 * Returns `prev` when `next` has identical item references in the exact same order,
 * preventing cross-inbox updates (e.g. Operation messages) from invalidating
 * memoized views of unrelated inboxes (e.g. Admissions).
 */
export function stabilizeArrayByItemRef<T>(prev: T[] | null | undefined, next: T[]): T[] {
  if (!prev || prev.length !== next.length) return next;
  for (let i = 0; i < prev.length; i += 1) {
    if (prev[i] !== next[i]) return next;
  }
  return prev;
}

export interface AuthUserComparable {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  branch?: string | null;
  avatar?: string | null;
  allowedPages?: ReadonlyArray<string> | null;
  effectivePages?: ReadonlyArray<string> | null;
}

function areOptionalPageArraysEqual(
  a: ReadonlyArray<string> | null | undefined,
  b: ReadonlyArray<string> | null | undefined
): boolean {
  const normA = Array.isArray(a) ? a : null;
  const normB = Array.isArray(b) ? b : null;
  if (normA === normB) return true;
  if (!normA || !normB || normA.length !== normB.length) return false;
  for (let i = 0; i < normA.length; i += 1) {
    if (normA[i] !== normB[i]) return false;
  }
  return true;
}

/**
 * Shallow field-by-field comparison for AuthUser so periodic /auth/me verification
 * preserves object identity when nothing changed and avoids cascading context re-renders.
 */
export function areAuthUsersEqual(
  prev: AuthUserComparable | null | undefined,
  next: AuthUserComparable | null | undefined
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  return (
    (prev.id || "") === (next.id || "") &&
    (prev.name || "") === (next.name || "") &&
    (prev.email || "") === (next.email || "") &&
    (prev.role || "") === (next.role || "") &&
    (prev.branch || "") === (next.branch || "") &&
    (prev.avatar || "") === (next.avatar || "") &&
    areOptionalPageArraysEqual(prev.allowedPages, next.allowedPages) &&
    areOptionalPageArraysEqual(prev.effectivePages, next.effectivePages)
  );
}

/**
 * Computes the adaptive polling delay based on SSE health and tab visibility.
 * Keeps 3s fast fallback whenever SSE is disconnected, and backs off while SSE
 * is healthy so real-time updates arrive over SSE without redundant HTTP churn.
 */
export function resolvePollIntervalMs(params: {
  mode: "list" | "activeChat";
  sseConnected: boolean;
  isHidden: boolean;
}): number {
  const { mode, sseConnected, isHidden } = params;
  if (isHidden) {
    return mode === "list" ? LIST_POLL_MS_HIDDEN : ACTIVE_CHAT_POLL_MS_HIDDEN;
  }
  if (sseConnected) {
    return mode === "list" ? LIST_POLL_MS_SSE_CONNECTED : ACTIVE_CHAT_POLL_MS_SSE_CONNECTED;
  }
  return mode === "list" ? LIST_POLL_MS_SSE_DISCONNECTED : ACTIVE_CHAT_POLL_MS_SSE_DISCONNECTED;
}

export interface ComparableMessageReaction {
  emoji?: string;
  sender?: string;
  fromMe?: boolean;
}

export interface ComparableMessage {
  id: string;
  text: string;
  timestamp?: number;
  isIncoming: boolean;
  status?: string;
  seenAt?: number;
  deliveredAt?: number;
  isRead?: boolean;
  senderName?: string;
  isEdited?: boolean;
  editedAt?: number;
  isDeleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  attachments?: ReadonlyArray<unknown>;
  reactions?: ReadonlyArray<ComparableMessageReaction>;
  replyTo?: { id?: string; text?: string } | null;
  mentionAll?: boolean;
  mentions?: ReadonlyArray<unknown>;
}

/**
 * Compares two normalized message lists for functional equivalence so background
 * active-chat reconciliations do not replace state (and re-render the thread) when
 * no message was added, edited, deleted, reacted to, or updated in delivery status.
 */
export function areMessageListsEquivalent(
  prev: ReadonlyArray<ComparableMessage> | null | undefined,
  next: ReadonlyArray<ComparableMessage> | null | undefined
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  if (prev.length !== next.length) return false;

  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (a === b) continue;
    if (
      a.id !== b.id ||
      a.text !== b.text ||
      a.timestamp !== b.timestamp ||
      a.isIncoming !== b.isIncoming ||
      a.status !== b.status ||
      a.seenAt !== b.seenAt ||
      a.deliveredAt !== b.deliveredAt ||
      Boolean(a.isRead) !== Boolean(b.isRead) ||
      (a.senderName || "") !== (b.senderName || "") ||
      Boolean(a.isEdited) !== Boolean(b.isEdited) ||
      a.editedAt !== b.editedAt ||
      Boolean(a.isDeleted) !== Boolean(b.isDeleted) ||
      a.deletedAt !== b.deletedAt ||
      (a.deletedBy || "") !== (b.deletedBy || "") ||
      (a.attachments?.length || 0) !== (b.attachments?.length || 0) ||
      (a.replyTo?.id || "") !== (b.replyTo?.id || "") ||
      (a.replyTo?.text || "") !== (b.replyTo?.text || "") ||
      Boolean(a.mentionAll) !== Boolean(b.mentionAll) ||
      (a.mentions?.length || 0) !== (b.mentions?.length || 0)
    ) {
      return false;
    }

    const rA = a.reactions || [];
    const rB = b.reactions || [];
    if (rA.length !== rB.length) return false;
    for (let j = 0; j < rA.length; j += 1) {
      if (
        rA[j]?.emoji !== rB[j]?.emoji ||
        Boolean(rA[j]?.fromMe) !== Boolean(rB[j]?.fromMe) ||
        (rA[j]?.sender || "") !== (rB[j]?.sender || "")
      ) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Checks whether a chat prefetch is still fresh enough to skip an immediate duplicate
 * network round-trip on click.
 */
export function isRecentChatFetch(
  lastFetchedAt: number | undefined,
  now: number,
  ttlMs = PREFETCH_CHAT_FRESH_MS
): boolean {
  if (!lastFetchedAt || !Number.isFinite(lastFetchedAt)) return false;
  return now - lastFetchedAt >= 0 && now - lastFetchedAt < ttlMs;
}

