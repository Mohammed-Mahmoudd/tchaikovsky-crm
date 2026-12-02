import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearAllCrmClientCaches } from "./crmCache.ts";
import {
  CHAT_FONT_SIZE_OPTIONS,
  CHAT_FONT_SIZE_STORAGE_KEY,
  DEFAULT_CHAT_FONT_SIZE,
  applyChatFontSizeCssVars,
  getChatFontSizeByIndex,
  getChatFontSizeIndex,
  getChatFontSizeOption,
  isChatFontSizePreset,
  readStoredChatFontSize,
  writeStoredChatFontSize,
} from "./chatFontSize.ts";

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

describe("chatFontSize", () => {
  it("exposes seven ordered steps centered on default", () => {
    assert.deepEqual(
      CHAT_FONT_SIZE_OPTIONS.map((o) => [o.id, o.label, o.messageSize]),
      [
        ["xsmall", "Extra small", "12px"],
        ["small", "Small", "13px"],
        ["compact", "Compact", "14px"],
        ["default", "Default", "15px"],
        ["large", "Large", "16px"],
        ["xlarge", "Extra large", "18px"],
        ["xxlarge", "Largest", "20px"],
      ]
    );
    assert.equal(getChatFontSizeOption(DEFAULT_CHAT_FONT_SIZE).messageSize, "15px");
    assert.equal(getChatFontSizeIndex("default"), 3);
    assert.equal(getChatFontSizeByIndex(-5), "xsmall");
    assert.equal(getChatFontSizeByIndex(99), "xxlarge");
    assert.equal(getChatFontSizeByIndex(2), "compact");
    assert.equal(isChatFontSizePreset("xxlarge"), true);
    assert.equal(isChatFontSizePreset("giant"), false);
  });

  it("persists per-user device choices independently without cross-account bleed", () => {
    const storage = createMemoryStorage();
    assert.equal(readStoredChatFontSize(storage, "id:manal"), "default");

    assert.equal(writeStoredChatFontSize(storage, "id:manal", "compact"), true);
    assert.equal(writeStoredChatFontSize(storage, "id:chair", "xxlarge"), true);

    assert.equal(readStoredChatFontSize(storage, "id:manal"), "compact");
    assert.equal(readStoredChatFontSize(storage, "id:chair"), "xxlarge");
    assert.equal(readStoredChatFontSize(storage, "id:other"), "default");
  });

  it("applies all four CSS custom properties accurately to a style target", () => {
    const props = {};
    const target = {
      setProperty(name, value) {
        props[name] = value;
      },
    };

    applyChatFontSizeCssVars("xxlarge", target);
    assert.deepEqual(props, {
      "--chat-font-size": "20px",
      "--chat-line-height": "1.65",
      "--chat-quote-font-size": "15.5px",
      "--chat-deleted-font-size": "18px",
    });

    applyChatFontSizeCssVars("xsmall", target);
    assert.deepEqual(props, {
      "--chat-font-size": "12px",
      "--chat-line-height": "1.5",
      "--chat-quote-font-size": "10.5px",
      "--chat-deleted-font-size": "11.5px",
    });
  });

  it("handles corrupt or unavailable storage safely", () => {
    const storage = createMemoryStorage();
    storage.setItem(CHAT_FONT_SIZE_STORAGE_KEY, "not-json");
    assert.equal(readStoredChatFontSize(storage, "id:1"), "default");

    const broken = {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("quota");
      },
    };
    assert.equal(readStoredChatFontSize(broken, "id:1"), "default");
    assert.equal(writeStoredChatFontSize(broken, "id:1", "large"), false);
  });

  it("survives CRM client cache clearing on sign-out", () => {
    const storage = createMemoryStorage();
    writeStoredChatFontSize(storage, "id:manal", "large");
    storage.setItem("crm_conversations_cache_v3", "cached");

    clearAllCrmClientCaches({
      localStorage: storage,
      sessionStorage: createMemoryStorage(),
      deleteDatabase: null,
    });

    assert.equal(storage.getItem("crm_conversations_cache_v3"), null);
    assert.equal(readStoredChatFontSize(storage, "id:manal"), "large");
  });
});
