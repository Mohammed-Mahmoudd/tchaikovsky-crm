import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_DRAFT_TEXT_LENGTH,
  MESSAGE_DRAFTS_STORAGE_KEY,
  areMessageDraftsEqual,
  createMessageDraft,
  createMessageDraftStore,
  formatDraftPreviewText,
  getMessageDraftScope,
  normalizeDraftText,
  parseStoredMessageDrafts,
  pruneMessageDraftStore,
  readStoredMessageDrafts,
  writeStoredMessageDrafts,
} from "./messageDrafts.ts";

function createMemoryStorage(initial = {}, opts = {}) {
  const map = new Map(Object.entries(initial));
  let quotaOnce = Boolean(opts.failFirstSet);
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      if (quotaOnce) {
        quotaOnce = false;
        throw new Error("QuotaExceededError");
      }
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    has(key) {
      return map.has(key);
    },
  };
}

describe("messageDrafts helpers", () => {
  it("computes strict per-user draft scopes from id or email only", () => {
    assert.equal(getMessageDraftScope({ id: "u_123", email: "sara@school.com" }), "id:u_123");
    assert.equal(getMessageDraftScope({ id: "  ", email: "Sara@School.com " }), "email:sara@school.com");
    assert.equal(getMessageDraftScope({ id: "", email: "" }), null);
    assert.equal(getMessageDraftScope(null), null);
  });

  it("normalizes line endings, discards whitespace-only drafts, and caps huge text", () => {
    assert.equal(normalizeDraftText("   \n\t  "), "");
    assert.equal(normalizeDraftText("Hello\r\nWorld "), "Hello\nWorld ");
    const oversized = "a".repeat(MAX_DRAFT_TEXT_LENGTH + 250);
    assert.equal(normalizeDraftText(oversized).length, MAX_DRAFT_TEXT_LENGTH);
  });

  it("formats WhatsApp and plain-channel draft previews cleanly including Arabic RTL", () => {
    assert.equal(
      formatDraftPreviewText("Hello *bold* _italic_\n~strike~ `code`", true),
      "Hello bold italic strike code"
    );
    assert.equal(
      formatDraftPreviewText("> Quoted line\nSecond line", true),
      "Quoted line Second line"
    );
    assert.equal(
      formatDraftPreviewText("Price is 5*100\nSecond line", false),
      "Price is 5*100 Second line"
    );
    assert.equal(
      formatDraftPreviewText("أهلاً يا فندم\n*معاد الأوديشن* الساعة ٥", true),
      "أهلاً يا فندم معاد الأوديشن الساعة ٥"
    );
    assert.equal(formatDraftPreviewText("   \n  ", true), "");
  });

  it("creates sanitized drafts with mentions and compares equality ignoring timestamps", () => {
    const a = createMessageDraft(
      {
        text: "Hi @Ahmed please confirm",
        mentions: [
          { jid: "201001@s.whatsapp.net", displayName: "Ahmed", token: "@Ahmed" },
          { jid: "201001@s.whatsapp.net", displayName: "Ahmed", token: "@Ahmed" },
        ],
        mentionAll: false,
        updatedAt: 1000,
      },
      () => 1000
    );
    const b = createMessageDraft(
      {
        text: "Hi @Ahmed please confirm",
        mentions: [{ jid: "201001@s.whatsapp.net", displayName: "Ahmed", token: "@Ahmed" }],
        mentionAll: false,
        updatedAt: 9999,
      },
      () => 9999
    );

    assert.ok(a);
    assert.equal(a.mentions?.length, 1);
    assert.equal(areMessageDraftsEqual(a, b), true);
    assert.equal(areMessageDraftsEqual(a, { ...b, mentionAll: true }), false);
    assert.equal(createMessageDraft({ text: "   " }), null);
  });

  it("safely parses malformed JSON and prunes oldest scopes and chats", () => {
    assert.deepEqual(parseStoredMessageDrafts("{invalid"), {});
    assert.deepEqual(parseStoredMessageDrafts("[]"), {});
    assert.deepEqual(
      parseStoredMessageDrafts(
        JSON.stringify({
          "id:u1": {
            chat1: { text: "   ", updatedAt: 10 },
            chat2: { text: "Valid draft", updatedAt: 20 },
          },
          "id:empty": { chat3: { text: "", updatedAt: 5 } },
        })
      ),
      {
        "id:u1": {
          chat2: { text: "Valid draft", updatedAt: 20 },
        },
      }
    );

    const pruned = pruneMessageDraftStore(
      {
        "id:old": { c1: { text: "old", updatedAt: 1 } },
        "id:mid": {
          c1: { text: "a", updatedAt: 10 },
          c2: { text: "b", updatedAt: 30 },
          c3: { text: "c", updatedAt: 20 },
        },
        "id:new": { c1: { text: "newest", updatedAt: 50 } },
      },
      2,
      2
    );

    assert.deepEqual(Object.keys(pruned), ["id:new", "id:mid"]);
    assert.deepEqual(Object.keys(pruned["id:mid"]), ["c2", "c3"]);
  });

  it("recovers gracefully when storage throws QuotaExceededError on first write", () => {
    const storage = createMemoryStorage({}, { failFirstSet: true });
    const ok = writeStoredMessageDrafts(storage, {
      "id:u1": { c1: { text: "Keep me", updatedAt: 100 } },
    });
    assert.equal(ok, true);
    assert.deepEqual(readStoredMessageDrafts(storage), {
      "id:u1": { c1: { text: "Keep me", updatedAt: 100 } },
    });
  });
});

describe("createMessageDraftStore", () => {
  it("isolates drafts per user and notifies only the affected conversation subscriber", () => {
    const storage = createMemoryStorage();
    let clock = 1000;
    const store = createMessageDraftStore({
      getStorage: () => storage,
      persistDebounceMs: 0,
      now: () => {
        clock += 10;
        return clock;
      },
    });

    let chatANotifications = 0;
    let chatBNotifications = 0;
    let otherUserNotifications = 0;

    const unsubA = store.subscribe("id:staff1", "chatA", () => {
      chatANotifications += 1;
    });
    const unsubB = store.subscribe("id:staff1", "chatB", () => {
      chatBNotifications += 1;
    });
    const unsubOther = store.subscribe("id:staff2", "chatA", () => {
      otherUserNotifications += 1;
    });

    store.setDraft("id:staff1", "chatA", { text: "Hello lead" });
    assert.equal(chatANotifications, 1);
    assert.equal(chatBNotifications, 0);
    assert.equal(otherUserNotifications, 0);
    assert.equal(store.getDraft("id:staff1", "chatA")?.text, "Hello lead");
    assert.equal(store.getDraft("id:staff2", "chatA"), null);

    // Identical content update is a no-op (no duplicate render)
    store.setDraft("id:staff1", "chatA", { text: "Hello lead" });
    assert.equal(chatANotifications, 1);

    // Whitespace-only clears the draft and removes storage key when empty
    store.setDraft("id:staff1", "chatA", { text: "   \n  " });
    assert.equal(chatANotifications, 2);
    assert.equal(store.getDraft("id:staff1", "chatA"), null);
    assert.equal(storage.has(MESSAGE_DRAFTS_STORAGE_KEY), false);

    unsubA();
    unsubB();
    unsubOther();
  });

  it("debounces persistence and flushes synchronously on demand", () => {
    const storage = createMemoryStorage();
    const store = createMessageDraftStore({
      getStorage: () => storage,
      persistDebounceMs: 500,
    });

    store.setDraft("id:staff1", "chatA", { text: "Typing..." });
    assert.equal(store.getDraft("id:staff1", "chatA")?.text, "Typing...");
    assert.equal(storage.has(MESSAGE_DRAFTS_STORAGE_KEY), false);

    store.flush();
    assert.equal(storage.has(MESSAGE_DRAFTS_STORAGE_KEY), true);
    assert.equal(
      readStoredMessageDrafts(storage)["id:staff1"]?.chatA?.text,
      "Typing..."
    );
  });

  it("syncs remote tab updates without clobbering local unflushed edits", () => {
    const storage = createMemoryStorage();
    const store = createMessageDraftStore({
      getStorage: () => storage,
      persistDebounceMs: 500,
    });

    let chatANotifications = 0;
    let chatBNotifications = 0;
    store.subscribe("id:staff1", "chatA", () => {
      chatANotifications += 1;
    });
    store.subscribe("id:staff1", "chatB", () => {
      chatBNotifications += 1;
    });

    // Local tab starts typing in chatA (unflushed)
    store.setDraft("id:staff1", "chatA", { text: "Local draft A" });
    assert.equal(chatANotifications, 1);

    // Remote tab persists a draft for chatB
    writeStoredMessageDrafts(storage, {
      "id:staff1": {
        chatB: { text: "Remote draft B", updatedAt: 2000 },
      },
    });

    store.syncFromStorage();
    assert.equal(store.getDraft("id:staff1", "chatA")?.text, "Local draft A");
    assert.equal(store.getDraft("id:staff1", "chatB")?.text, "Remote draft B");
    assert.equal(chatANotifications, 1);
    assert.equal(chatBNotifications, 1);

    store.flush();
    assert.equal(readStoredMessageDrafts(storage)["id:staff1"]?.chatA?.text, "Local draft A");
    assert.equal(readStoredMessageDrafts(storage)["id:staff1"]?.chatB?.text, "Remote draft B");
  });

  it("clears deleted conversations across scopes and resets in-memory cache on logout", () => {
    const storage = createMemoryStorage();
    const store = createMessageDraftStore({
      getStorage: () => storage,
      persistDebounceMs: 0,
    });

    const initialSessionEpoch = store.getSessionEpoch();
    const initialChat1Version = store.getChatDeletionVersion("chat1");

    store.setDraft("id:staff1", "chat1", { text: "Draft 1" });
    store.setDraft("id:staff2", "chat1", { text: "Draft 2" });
    store.setDraft("id:staff1", "chat2", { text: "Draft keep" });

    store.clearChatAcrossScopes("chat1");
    assert.equal(store.getChatDeletionVersion("chat1"), initialChat1Version + 1);
    assert.equal(store.getChatDeletionVersion("chat2"), 0);
    assert.equal(store.getDraft("id:staff1", "chat1"), null);
    assert.equal(store.getDraft("id:staff2", "chat1"), null);
    assert.equal(store.getDraft("id:staff1", "chat2")?.text, "Draft keep");

    // Even deleting a chat with no saved draft advances its deletion version to block unmount commits
    const beforeEmptyDelete = store.getChatDeletionVersion("chat_unsaved");
    store.clearChatAcrossScopes("chat_unsaved");
    assert.equal(store.getChatDeletionVersion("chat_unsaved"), beforeEmptyDelete + 1);

    let notifiedOnLogout = 0;
    store.subscribe("id:staff1", "chat2", () => {
      notifiedOnLogout += 1;
    });
    storage.removeItem(MESSAGE_DRAFTS_STORAGE_KEY);
    store.clearMemoryCache();
    assert.equal(store.getSessionEpoch(), initialSessionEpoch + 1);
    assert.equal(notifiedOnLogout, 1);
    assert.equal(store.getDraft("id:staff1", "chat2"), null);
  });
});

