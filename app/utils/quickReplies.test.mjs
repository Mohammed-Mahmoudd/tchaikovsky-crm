import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Resolve extensionless TypeScript sibling imports (used by Next.js bundler) under Node's test runner.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("./") && !/\.[a-z]+$/i.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {}
    }
    return nextResolve(specifier, context);
  },
});

const {
  STORAGE_KEY_QUICK_REPLIES,
  saveStoredQuickReplies,
  getStoredQuickReplies,
} = await import("./quickReplies.ts");

describe("quickReplies localStorage caching", () => {
  it("skips redundant localStorage.setItem calls when serialized quick replies are unchanged", () => {
    const store = new Map();
    let setCalls = 0;

    const prevWindow = globalThis.window;
    const prevStorage = globalThis.localStorage;
    globalThis.window = {};
    globalThis.localStorage = {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        setCalls += 1;
        store.set(key, String(value));
      },
      removeItem: (key) => store.delete(key),
    };

    try {
      const sample = [
        { id: "qr_1", shortcut: "hello", title: "Hello", text: "Welcome to Tchaikovsky School", category: "General" },
      ];

      saveStoredQuickReplies(sample);
      assert.equal(setCalls, 1);
      assert.equal(store.has(STORAGE_KEY_QUICK_REPLIES), true);

      // Identical payload must not trigger another setItem (avoids spurious cross-tab storage noise)
      saveStoredQuickReplies(sample);
      assert.equal(setCalls, 1);

      const loaded = getStoredQuickReplies();
      assert.equal(loaded.length, 1);
      assert.equal(loaded[0].shortcut, "hello");

      // Changed payload updates storage cleanly
      saveStoredQuickReplies([
        ...sample,
        { id: "qr_2", shortcut: "hours", title: "Hours", text: "Open 12pm-9pm", category: "General" },
      ]);
      assert.equal(setCalls, 2);
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
