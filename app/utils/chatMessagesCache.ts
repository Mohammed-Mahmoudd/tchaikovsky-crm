import type { ChatMessagePagination } from "./crmSyncHelpers";

const THREADS_IDB_NAME = "tchaikovsky_crm_threads_v1";
const THREADS_IDB_STORE = "threads";
const THREADS_IDB_VERSION = 1;

export const MAX_CACHED_THREADS = 40;
export const MAX_CACHED_MESSAGES_PER_THREAD = 50;

export interface CachedThreadMessageLike {
  id?: string;
  status?: string;
  timestamp?: number;
}

export interface CachedThreadRecord<T extends CachedThreadMessageLike = CachedThreadMessageLike> {
  chatId: string;
  messages: T[];
  pagination?: ChatMessagePagination;
  savedAt: number;
  lastMessageAt: number;
}

/**
 * Prepares a conversation's message array for IndexedDB persistence:
 * strips transient optimistic `temp_*` pending bubbles and retains only the newest window.
 */
export function trimThreadMessagesForCache<T extends CachedThreadMessageLike>(
  messages: readonly T[],
  maxMessages: number = MAX_CACHED_MESSAGES_PER_THREAD
): T[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const cap = Math.max(1, Math.floor(maxMessages));
  const persisted = messages.filter(
    (m) => !(typeof m?.id === "string" && m.id.startsWith("temp_") && m.status === "pending")
  );
  if (persisted.length <= cap) return persisted;
  return persisted.slice(persisted.length - cap);
}

/**
 * Returns the oldest `chatId` keys to evict when cached threads exceed `maxThreads`.
 */
export function selectThreadsToEvict(
  entries: ReadonlyArray<{ chatId: string; savedAt: number }>,
  maxThreads: number = MAX_CACHED_THREADS
): string[] {
  const cap = Math.max(1, Math.floor(maxThreads));
  if (entries.length <= cap) return [];
  const sorted = [...entries].sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
  return sorted.slice(0, entries.length - cap).map((e) => e.chatId);
}

let cachedThreadsDbPromise: Promise<IDBDatabase | null> | null = null;

function openThreadsIDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (cachedThreadsDbPromise) {
    return cachedThreadsDbPromise;
  }
  cachedThreadsDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(THREADS_IDB_NAME, THREADS_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(THREADS_IDB_STORE)) {
          db.createObjectStore(THREADS_IDB_STORE, { keyPath: "chatId" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedThreadsDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedThreadsDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        cachedThreadsDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedThreadsDbPromise = null;
      resolve(null);
    }
  });
  return cachedThreadsDbPromise;
}

export async function saveThreadMessagesToIDB<T extends CachedThreadMessageLike>(
  chatId: string,
  messages: readonly T[],
  pagination?: ChatMessagePagination
): Promise<void> {
  if (!chatId) return;
  const trimmed = trimThreadMessagesForCache(messages);
  if (trimmed.length === 0) return;

  const db = await openThreadsIDB();
  if (!db) return;

  const lastMessageAt = Number(trimmed[trimmed.length - 1]?.timestamp || 0);
  const record: CachedThreadRecord<T> = {
    chatId,
    messages: trimmed,
    pagination,
    savedAt: Date.now(),
    lastMessageAt,
  };

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(THREADS_IDB_STORE, "readwrite");
      const store = tx.objectStore(THREADS_IDB_STORE);
      store.put(record);
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const rows = Array.isArray(allReq.result)
          ? (allReq.result as Array<{ chatId: string; savedAt: number }>)
          : [];
        const toDelete = selectThreadsToEvict(rows, MAX_CACHED_THREADS);
        for (const oldId of toDelete) {
          if (oldId !== chatId) {
            store.delete(oldId);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {}
}

export async function loadThreadMessagesFromIDB<T extends CachedThreadMessageLike>(
  chatId: string
): Promise<CachedThreadRecord<T> | null> {
  if (!chatId) return null;
  const db = await openThreadsIDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(THREADS_IDB_STORE, "readonly");
      const req = tx.objectStore(THREADS_IDB_STORE).get(chatId);
      req.onsuccess = () => {
        const res = req.result as CachedThreadRecord<T> | undefined;
        if (res && Array.isArray(res.messages) && res.messages.length > 0) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadRecentThreadsFromIDB<T extends CachedThreadMessageLike>(
  limit: number = 15
): Promise<CachedThreadRecord<T>[]> {
  const db = await openThreadsIDB();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(THREADS_IDB_STORE, "readonly");
      const req = tx.objectStore(THREADS_IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as CachedThreadRecord<T>[]) : [];
        const valid = rows
          .filter((r) => r && typeof r.chatId === "string" && Array.isArray(r.messages) && r.messages.length > 0)
          .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
          .slice(0, Math.max(1, limit));
        resolve(valid);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearThreadMessagesIDB(): Promise<void> {
  const db = await openThreadsIDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(THREADS_IDB_STORE, "readwrite");
      tx.objectStore(THREADS_IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {}
}

