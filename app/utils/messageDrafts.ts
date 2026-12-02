import type { MessageMention } from "./groupMentions";

const DRAFT_INLINE_WHATSAPP_RE =
  /(^|[\s\p{P}\p{S}])(?:`([^`\n]+)`|([*_~])(?!\s)((?:(?!\3).)*?[^\s])\3)(?=$|[\s\p{P}\p{S}])/u;

function stripInlineWhatsAppFormatting(input: string, depth = 0): string {
  if (!input || !/[*_~`]/.test(input)) return input;
  let out = "";
  let rest = input;
  while (rest) {
    const match = DRAFT_INLINE_WHATSAPP_RE.exec(rest);
    if (!match) {
      out += rest;
      break;
    }
    const lead = match[1];
    out += rest.slice(0, match.index) + lead;
    if (match[2] !== undefined) {
      out += match[2];
    } else {
      out += depth < 3 ? stripInlineWhatsAppFormatting(match[4], depth + 1) : match[4];
    }
    rest = rest.slice(match.index + match[0].length);
  }
  return out;
}

/** Per-user, device-local unsent message drafts (cleared on sign-out via crmCache). */
export const MESSAGE_DRAFTS_STORAGE_KEY = "crm_message_drafts_v1";

export const MAX_DRAFT_SCOPES = 12;
export const MAX_DRAFTS_PER_SCOPE = 100;
export const MAX_DRAFT_TEXT_LENGTH = 10_000;
export const DEFAULT_DRAFT_PERSIST_DEBOUNCE_MS = 250;

export interface MessageDraft {
  text: string;
  mentions?: MessageMention[];
  mentionAll?: boolean;
  updatedAt: number;
}

export type MessageDraftMap = Record<string, MessageDraft>;
export type MessageDraftStoreData = Record<string, MessageDraftMap>;

export interface MessageDraftScopeUser {
  id?: string | null;
  email?: string | null;
}

export interface DraftStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CreateMessageDraftInput {
  text: string;
  mentions?: ReadonlyArray<MessageMention> | null;
  mentionAll?: boolean;
  updatedAt?: number;
}

export interface MessageDraftStoreOptions {
  getStorage?: () => DraftStorageLike | null;
  persistDebounceMs?: number;
  now?: () => number;
}

export interface MessageDraftStore {
  getDraft: (scope: string | null, chatId: string | null | undefined) => MessageDraft | null;
  setDraft: (
    scope: string | null,
    chatId: string,
    input: CreateMessageDraftInput,
    options?: { immediate?: boolean }
  ) => void;
  clearDraft: (
    scope: string | null,
    chatId: string,
    options?: { immediate?: boolean }
  ) => void;
  clearChatAcrossScopes: (chatId: string) => void;
  getSessionEpoch: () => number;
  getChatDeletionVersion: (chatId: string) => number;
  subscribe: (scope: string | null, chatId: string, listener: () => void) => () => void;
  flush: () => void;
  syncFromStorage: () => void;
  clearMemoryCache: () => void;
}

/**
 * Resolves a strict per-staff storage scope so drafts never leak across staff accounts
 * sharing the same browser or role.
 */
export function getMessageDraftScope(user?: MessageDraftScopeUser | null): string | null {
  if (!user) return null;
  const id = typeof user.id === "string" ? user.id.trim() : "";
  if (id) return `id:${id}`;

  const email = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  if (email) return `email:${email}`;

  return null;
}

/**
 * Normalizes line endings and enforces maximum draft size.
 * Returns empty string when the draft contains only whitespace.
 */
export function normalizeDraftText(rawText: string): string {
  const normalized = String(rawText ?? "").replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return "";
  return normalized.length > MAX_DRAFT_TEXT_LENGTH
    ? normalized.slice(0, MAX_DRAFT_TEXT_LENGTH)
    : normalized;
}

function sanitizeDraftMention(raw: unknown): MessageMention | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  const jid = typeof candidate.jid === "string" ? candidate.jid.trim() : "";
  const displayName =
    typeof candidate.displayName === "string" ? candidate.displayName.trim() : "";
  if (!jid && !displayName) return null;

  const mention: MessageMention = {
    jid: jid || displayName,
    displayName: displayName || jid,
  };
  if (typeof candidate.userId === "string" && candidate.userId.trim()) {
    mention.userId = candidate.userId.trim();
  }
  if (typeof candidate.phone === "string" && candidate.phone.trim()) {
    mention.phone = candidate.phone.trim();
  }
  if (typeof candidate.token === "string" && candidate.token.trim()) {
    mention.token = candidate.token.trim();
  }
  if (candidate.isSelf === true) {
    mention.isSelf = true;
  }
  if (candidate.isGroupMention === true) {
    mention.isGroupMention = true;
  }
  return mention;
}

export function sanitizeDraftMentions(
  mentions?: ReadonlyArray<unknown> | null
): MessageMention[] | undefined {
  if (!Array.isArray(mentions) || mentions.length === 0) return undefined;
  const seen = new Set<string>();
  const clean: MessageMention[] = [];
  for (let i = 0; i < mentions.length; i += 1) {
    const item = sanitizeDraftMention(mentions[i]);
    if (!item) continue;
    const dedupeKey = `${item.jid}::${item.token || item.displayName}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    clean.push(item);
  }
  return clean.length > 0 ? clean : undefined;
}

export function createMessageDraft(
  input: CreateMessageDraftInput,
  nowFn: () => number = Date.now
): MessageDraft | null {
  const text = normalizeDraftText(input.text);
  if (!text) return null;

  const draft: MessageDraft = {
    text,
    updatedAt:
      typeof input.updatedAt === "number" &&
      Number.isFinite(input.updatedAt) &&
      input.updatedAt > 0
        ? Math.floor(input.updatedAt)
        : nowFn(),
  };

  const mentions = sanitizeDraftMentions(input.mentions);
  if (mentions) {
    draft.mentions = mentions;
  }
  if (input.mentionAll === true) {
    draft.mentionAll = true;
  }
  return draft;
}

export function areMessageDraftsEqual(
  a: MessageDraft | null | undefined,
  b: MessageDraft | null | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.text !== b.text) return false;
  if (Boolean(a.mentionAll) !== Boolean(b.mentionAll)) return false;

  const listA = a.mentions ?? [];
  const listB = b.mentions ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    const ma = listA[i];
    const mb = listB[i];
    if (
      ma.jid !== mb.jid ||
      ma.displayName !== mb.displayName ||
      ma.token !== mb.token ||
      ma.userId !== mb.userId ||
      ma.phone !== mb.phone ||
      Boolean(ma.isSelf) !== Boolean(mb.isSelf) ||
      Boolean(ma.isGroupMention) !== Boolean(mb.isGroupMention)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Formats a saved draft into a crisp single-line preview for Inbox conversation cards,
 * stripping WhatsApp inline markup when applicable while keeping plain characters intact.
 */
export function formatDraftPreviewText(text: string, supportsFormatting = true): string {
  const normalized = normalizeDraftText(text);
  if (!normalized) return "";

  if (!supportsFormatting) {
    return normalized.replace(/\s+/g, " ").trim();
  }

  const stripped = normalized
    .replace(/```([\s\S]*?)```/g, "$1")
    .split("\n")
    .map((line) => stripInlineWhatsAppFormatting(line.replace(/^> /, "")).trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  return stripped || normalized.replace(/\s+/g, " ").trim();
}

export function parseStoredMessageDrafts(raw: string | null): MessageDraftStoreData {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const cleanStore: MessageDraftStoreData = {};
    for (const [scopeKey, rawScopeMap] of Object.entries(parsed as Record<string, unknown>)) {
      const cleanScope = scopeKey.trim();
      if (!cleanScope || !rawScopeMap || typeof rawScopeMap !== "object" || Array.isArray(rawScopeMap)) {
        continue;
      }

      const cleanDrafts: MessageDraftMap = {};
      for (const [chatId, rawDraft] of Object.entries(rawScopeMap as Record<string, unknown>)) {
        const cleanChatId = chatId.trim();
        if (!cleanChatId || !rawDraft || typeof rawDraft !== "object" || Array.isArray(rawDraft)) {
          continue;
        }
        const entry = rawDraft as Record<string, unknown>;
        if (typeof entry.text !== "string") continue;

        const draft = createMessageDraft({
          text: entry.text,
          mentions: Array.isArray(entry.mentions) ? (entry.mentions as MessageMention[]) : undefined,
          mentionAll: entry.mentionAll === true,
          updatedAt:
            typeof entry.updatedAt === "number" && Number.isFinite(entry.updatedAt)
              ? entry.updatedAt
              : 1,
        });
        if (draft) {
          cleanDrafts[cleanChatId] = draft;
        }
      }

      if (Object.keys(cleanDrafts).length > 0) {
        cleanStore[cleanScope] = cleanDrafts;
      }
    }

    return cleanStore;
  } catch {
    return {};
  }
}

export function pruneMessageDraftStore(
  store: MessageDraftStoreData,
  maxScopes: number = MAX_DRAFT_SCOPES,
  maxDraftsPerScope: number = MAX_DRAFTS_PER_SCOPE
): MessageDraftStoreData {
  const scopeRankings: Array<{ scope: string; latestAt: number; drafts: MessageDraftMap }> = [];

  for (const [scope, draftMap] of Object.entries(store)) {
    const entries = Object.entries(draftMap).filter(([, draft]) => Boolean(draft?.text?.trim()));
    if (entries.length === 0) continue;

    entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    const trimmedEntries =
      entries.length > maxDraftsPerScope ? entries.slice(0, maxDraftsPerScope) : entries;
    const latestAt = trimmedEntries[0]?.[1]?.updatedAt || 0;

    scopeRankings.push({
      scope,
      latestAt,
      drafts: Object.fromEntries(trimmedEntries),
    });
  }

  scopeRankings.sort((a, b) => b.latestAt - a.latestAt);
  const keptScopes =
    scopeRankings.length > maxScopes ? scopeRankings.slice(0, maxScopes) : scopeRankings;

  const result: MessageDraftStoreData = {};
  for (let i = 0; i < keptScopes.length; i += 1) {
    result[keptScopes[i].scope] = keptScopes[i].drafts;
  }
  return result;
}

export function readStoredMessageDrafts(
  storage: DraftStorageLike | null | undefined
): MessageDraftStoreData {
  if (!storage) return {};
  try {
    return parseStoredMessageDrafts(storage.getItem(MESSAGE_DRAFTS_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function writeStoredMessageDrafts(
  storage: DraftStorageLike | null | undefined,
  store: MessageDraftStoreData
): boolean {
  if (!storage) return false;

  const pruned = pruneMessageDraftStore(store);
  if (Object.keys(pruned).length === 0) {
    try {
      storage.removeItem(MESSAGE_DRAFTS_STORAGE_KEY);
      return true;
    } catch {
      return false;
    }
  }

  try {
    storage.setItem(MESSAGE_DRAFTS_STORAGE_KEY, JSON.stringify(pruned));
    return true;
  } catch {
    // Graceful recovery on QuotaExceededError: retain only the most recent drafts
    try {
      const compact = pruneMessageDraftStore(pruned, 4, 20);
      storage.setItem(MESSAGE_DRAFTS_STORAGE_KEY, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
}

function getDefaultBrowserStorage(): DraftStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function makeSubscriptionKey(scope: string, chatId: string): string {
  return `${scope}\u0000${chatId}`;
}

export function createMessageDraftStore(options?: MessageDraftStoreOptions): MessageDraftStore {
  const getStorage = options?.getStorage ?? getDefaultBrowserStorage;
  const persistDebounceMs = options?.persistDebounceMs ?? DEFAULT_DRAFT_PERSIST_DEBOUNCE_MS;
  const nowFn = options?.now ?? Date.now;

  let initialized = false;
  let data: MessageDraftStoreData = {};
  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  let sessionEpoch = 0;
  const chatDeletionVersions = new Map<string, number>();
  const dirtyKeys = new Set<string>();
  const listenersByKey = new Map<string, Set<() => void>>();

  const ensureInitialized = () => {
    if (initialized) return;
    initialized = true;
    data = readStoredMessageDrafts(getStorage());
  };

  const notifyKey = (scope: string, chatId: string) => {
    const subs = listenersByKey.get(makeSubscriptionKey(scope, chatId));
    if (!subs || subs.size === 0) return;
    subs.forEach((listener) => {
      try {
        listener();
      } catch {
        // Isolate subscriber errors so other cards still update
      }
    });
  };

  const notifyAllSubscribers = () => {
    listenersByKey.forEach((subs) => {
      subs.forEach((listener) => {
        try {
          listener();
        } catch {
          // Isolate subscriber errors
        }
      });
    });
  };

  const persistNow = () => {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (dirtyKeys.size === 0) return;
    dirtyKeys.clear();
    data = pruneMessageDraftStore(data);
    writeStoredMessageDrafts(getStorage(), data);
  };

  const schedulePersist = (immediate: boolean) => {
    if (immediate || persistDebounceMs <= 0) {
      persistNow();
      return;
    }
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
    }
    persistTimer = setTimeout(() => {
      persistTimer = null;
      persistNow();
    }, persistDebounceMs);
  };

  const getDraft = (
    scope: string | null,
    chatId: string | null | undefined
  ): MessageDraft | null => {
    if (!scope || !chatId) return null;
    ensureInitialized();
    return data[scope]?.[chatId] ?? null;
  };

  const clearDraft = (
    scope: string | null,
    chatId: string,
    opts?: { immediate?: boolean }
  ): void => {
    if (!scope || !chatId) return;
    ensureInitialized();
    const scopeMap = data[scope];
    if (!scopeMap || !(chatId in scopeMap)) return;

    const nextScopeMap: MessageDraftMap = { ...scopeMap };
    delete nextScopeMap[chatId];
    if (Object.keys(nextScopeMap).length === 0) {
      const nextData: MessageDraftStoreData = { ...data };
      delete nextData[scope];
      data = nextData;
    } else {
      data = { ...data, [scope]: nextScopeMap };
    }

    dirtyKeys.add(makeSubscriptionKey(scope, chatId));
    notifyKey(scope, chatId);
    schedulePersist(opts?.immediate ?? true);
  };

  const setDraft = (
    scope: string | null,
    chatId: string,
    input: CreateMessageDraftInput,
    opts?: { immediate?: boolean }
  ): void => {
    if (!scope || !chatId) return;
    ensureInitialized();

    const nextDraft = createMessageDraft(input, nowFn);
    if (!nextDraft) {
      clearDraft(scope, chatId, { immediate: opts?.immediate ?? true });
      return;
    }

    const existing = data[scope]?.[chatId] ?? null;
    if (areMessageDraftsEqual(existing, nextDraft)) {
      return;
    }

    const nextScopeMap: MessageDraftMap = {
      ...(data[scope] ?? {}),
      [chatId]: nextDraft,
    };
    data = { ...data, [scope]: nextScopeMap };

    dirtyKeys.add(makeSubscriptionKey(scope, chatId));
    notifyKey(scope, chatId);
    schedulePersist(Boolean(opts?.immediate));
  };

  const clearChatAcrossScopes = (chatId: string): void => {
    if (!chatId) return;
    chatDeletionVersions.set(chatId, (chatDeletionVersions.get(chatId) ?? 0) + 1);
    ensureInitialized();
    const affectedScopes: string[] = [];
    for (const [scope, scopeMap] of Object.entries(data)) {
      if (chatId in scopeMap) {
        affectedScopes.push(scope);
      }
    }
    if (affectedScopes.length === 0) return;

    const nextData: MessageDraftStoreData = { ...data };
    for (let i = 0; i < affectedScopes.length; i += 1) {
      const scope = affectedScopes[i];
      const nextScopeMap: MessageDraftMap = { ...nextData[scope] };
      delete nextScopeMap[chatId];
      if (Object.keys(nextScopeMap).length === 0) {
        delete nextData[scope];
      } else {
        nextData[scope] = nextScopeMap;
      }
      dirtyKeys.add(makeSubscriptionKey(scope, chatId));
    }
    data = nextData;

    for (let i = 0; i < affectedScopes.length; i += 1) {
      notifyKey(affectedScopes[i], chatId);
    }
    schedulePersist(true);
  };

  const syncFromStorage = (): void => {
    const remote = readStoredMessageDrafts(getStorage());
    const prev = initialized ? data : {};
    initialized = true;

    const merged: MessageDraftStoreData = {};
    const changedPairs: Array<[string, string]> = [];
    const allScopes = new Set<string>([...Object.keys(prev), ...Object.keys(remote)]);

    allScopes.forEach((scope) => {
      const prevScope = prev[scope] ?? {};
      const remoteScope = remote[scope] ?? {};
      const nextScope: MessageDraftMap = {};
      const allChatIds = new Set<string>([
        ...Object.keys(prevScope),
        ...Object.keys(remoteScope),
      ]);

      allChatIds.forEach((chatId) => {
        const subKey = makeSubscriptionKey(scope, chatId);
        const prevDraft = prevScope[chatId] ?? null;
        const remoteDraft = remoteScope[chatId] ?? null;

        // Preserve local unflushed edits when another tab updates an unrelated chat
        if (dirtyKeys.has(subKey)) {
          if (prevDraft) {
            nextScope[chatId] = prevDraft;
          }
          return;
        }

        if (areMessageDraftsEqual(prevDraft, remoteDraft)) {
          // Keep existing reference to prevent unnecessary re-renders
          if (prevDraft) {
            nextScope[chatId] = prevDraft;
          }
        } else {
          if (remoteDraft) {
            nextScope[chatId] = remoteDraft;
          }
          changedPairs.push([scope, chatId]);
        }
      });

      if (Object.keys(nextScope).length > 0) {
        merged[scope] = nextScope;
      }
    });

    data = merged;
    for (let i = 0; i < changedPairs.length; i += 1) {
      notifyKey(changedPairs[i][0], changedPairs[i][1]);
    }
  };

  const clearMemoryCache = (): void => {
    sessionEpoch += 1;
    chatDeletionVersions.clear();
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    dirtyKeys.clear();
    data = {};
    initialized = false;
    notifyAllSubscribers();
  };

  const getSessionEpoch = (): number => sessionEpoch;

  const getChatDeletionVersion = (chatId: string): number =>
    chatId ? (chatDeletionVersions.get(chatId) ?? 0) : 0;

  const subscribe = (
    scope: string | null,
    chatId: string,
    listener: () => void
  ): (() => void) => {
    if (!scope || !chatId) return () => {};
    ensureInitialized();

    const subKey = makeSubscriptionKey(scope, chatId);
    let set = listenersByKey.get(subKey);
    if (!set) {
      set = new Set();
      listenersByKey.set(subKey, set);
    }
    set.add(listener);

    return () => {
      const current = listenersByKey.get(subKey);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        listenersByKey.delete(subKey);
      }
    };
  };

  return {
    getDraft,
    setDraft,
    clearDraft,
    clearChatAcrossScopes,
    getSessionEpoch,
    getChatDeletionVersion,
    subscribe,
    flush: persistNow,
    syncFromStorage,
    clearMemoryCache,
  };
}

export const defaultMessageDraftStore: MessageDraftStore = createMessageDraftStore();

let browserListenersAttached = false;

/**
 * Ensures browser lifecycle listeners (`storage`, `pagehide`, `visibilitychange`)
 * are attached once to flush pending writes and sync drafts across tabs.
 */
export function ensureMessageDraftBrowserListeners(): void {
  if (browserListenersAttached || typeof window === "undefined") return;
  browserListenersAttached = true;

  window.addEventListener("storage", (event: StorageEvent) => {
    if (event.key === null || event.key === MESSAGE_DRAFTS_STORAGE_KEY) {
      defaultMessageDraftStore.syncFromStorage();
    }
  });

  window.addEventListener("pagehide", () => {
    defaultMessageDraftStore.flush();
  });

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        defaultMessageDraftStore.flush();
      }
    });
  }
}

export function clearMessageDraftMemoryCache(): void {
  defaultMessageDraftStore.clearMemoryCache();
}
