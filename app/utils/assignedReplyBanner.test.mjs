import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearAllCrmClientCaches } from "./crmCache.ts";
import {
  ASSIGNED_REPLY_BANNER_STORAGE_KEY,
  addDismissedAssignedConversationKey,
  getAssignedBannerConversationKey,
  readStoredHideAssignedBanner,
  shouldShowAssignedReplyBanner,
  writeStoredHideAssignedBanner,
} from "./assignedReplyBanner.ts";

function createMemoryStorage() {
  const map = new Map();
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
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

describe("assignedReplyBanner", () => {
  it("hides globally for Chairman once dismissed and ignores per-conversation keys", () => {
    const key = getAssignedBannerConversationKey("conv-1", "Adham");

    assert.equal(
      shouldShowAssignedReplyBanner({
        isEditingMessage: false,
        isReadOnly: false,
        canSendMessages: true,
        isWindowClosed: false,
        isAssignedToOther: true,
        isChairman: true,
        isGlobalHidden: false,
        dismissedConversationKeys: { [key]: true },
        conversationKey: key,
      }),
      true
    );

    assert.equal(
      shouldShowAssignedReplyBanner({
        isEditingMessage: false,
        isReadOnly: false,
        canSendMessages: true,
        isWindowClosed: false,
        isAssignedToOther: true,
        isChairman: true,
        isGlobalHidden: true,
        dismissedConversationKeys: {},
        conversationKey: getAssignedBannerConversationKey("conv-99", "Sara"),
      }),
      false
    );
  });

  it("dismisses per conversation + assigned agent for Operation and Admission while keeping global flag ignored", () => {
    const keyConv1Adham = getAssignedBannerConversationKey("conv-1", "Adham");
    const keyConv2Adham = getAssignedBannerConversationKey("conv-2", "Adham");
    const keyConv1Sara = getAssignedBannerConversationKey("conv-1", "Sara");

    const dismissed = addDismissedAssignedConversationKey({}, keyConv1Adham);

    // Same conversation & same assigned agent -> hidden
    assert.equal(
      shouldShowAssignedReplyBanner({
        isEditingMessage: false,
        isReadOnly: false,
        canSendMessages: true,
        isWindowClosed: false,
        isAssignedToOther: true,
        isChairman: false,
        isGlobalHidden: true,
        dismissedConversationKeys: dismissed,
        conversationKey: keyConv1Adham,
      }),
      false
    );

    // Different conversation assigned to Adham -> still visible
    assert.equal(
      shouldShowAssignedReplyBanner({
        isEditingMessage: false,
        isReadOnly: false,
        canSendMessages: true,
        isWindowClosed: false,
        isAssignedToOther: true,
        isChairman: false,
        isGlobalHidden: true,
        dismissedConversationKeys: dismissed,
        conversationKey: keyConv2Adham,
      }),
      true
    );

    // Same conversation reassigned to Sara -> visible again
    assert.equal(
      shouldShowAssignedReplyBanner({
        isEditingMessage: false,
        isReadOnly: false,
        canSendMessages: true,
        isWindowClosed: false,
        isAssignedToOther: true,
        isChairman: false,
        isGlobalHidden: true,
        dismissedConversationKeys: dismissed,
        conversationKey: keyConv1Sara,
      }),
      true
    );
  });

  it("suppresses the banner when editing, read-only, unable to send, closed window, or own/unassigned lead", () => {
    const base = {
      isEditingMessage: false,
      isReadOnly: false,
      canSendMessages: true,
      isWindowClosed: false,
      isAssignedToOther: true,
      isChairman: false,
      isGlobalHidden: false,
      dismissedConversationKeys: {},
      conversationKey: "conv-1::adham",
    };

    assert.equal(shouldShowAssignedReplyBanner(base), true);
    assert.equal(shouldShowAssignedReplyBanner({ ...base, isEditingMessage: true }), false);
    assert.equal(shouldShowAssignedReplyBanner({ ...base, isReadOnly: true }), false);
    assert.equal(shouldShowAssignedReplyBanner({ ...base, canSendMessages: false }), false);
    assert.equal(shouldShowAssignedReplyBanner({ ...base, isWindowClosed: true }), false);
    assert.equal(shouldShowAssignedReplyBanner({ ...base, isAssignedToOther: false }), false);
  });

  it("persists Chairman global dismissal per user across reloads and sign-outs", () => {
    const storage = createMemoryStorage();
    assert.equal(readStoredHideAssignedBanner(storage, "id:dev"), false);

    assert.equal(writeStoredHideAssignedBanner(storage, "id:dev", true), true);
    assert.equal(readStoredHideAssignedBanner(storage, "id:dev"), true);
    assert.equal(readStoredHideAssignedBanner(storage, "id:other"), false);

    storage.setItem("crm_conversations_cache_v3", "cached");
    clearAllCrmClientCaches({
      localStorage: storage,
      sessionStorage: createMemoryStorage(),
      deleteDatabase: null,
    });
    assert.equal(storage.getItem("crm_conversations_cache_v3"), null);
    assert.equal(readStoredHideAssignedBanner(storage, "id:dev"), true);

    assert.equal(writeStoredHideAssignedBanner(storage, "id:dev", false), true);
    assert.equal(readStoredHideAssignedBanner(storage, "id:dev"), false);
  });

  it("bounds per-session dismissed conversation keys and handles malformed storage", () => {
    let dismissed = {};
    dismissed = addDismissedAssignedConversationKey(dismissed, "c1::a", 3);
    dismissed = addDismissedAssignedConversationKey(dismissed, "c2::a", 3);
    dismissed = addDismissedAssignedConversationKey(dismissed, "c3::a", 3);
    dismissed = addDismissedAssignedConversationKey(dismissed, "c4::a", 3);

    assert.deepEqual(Object.keys(dismissed), ["c2::a", "c3::a", "c4::a"]);

    const storage = createMemoryStorage();
    storage.setItem(ASSIGNED_REPLY_BANNER_STORAGE_KEY, "{broken-json");
    assert.equal(readStoredHideAssignedBanner(storage, "id:dev"), false);
  });
});

