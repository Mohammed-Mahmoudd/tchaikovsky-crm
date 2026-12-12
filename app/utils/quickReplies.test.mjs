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
  fetchRemoteQuickReplies,
  invalidateQuickRepliesClientCache,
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

  it("caches and deduplicates remote quick replies fetches while honoring force refresh", async () => {
    invalidateQuickRepliesClientCache();
    let fetchCalls = 0;
    const mockFetch = async () => {
      fetchCalls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [
            { id: "qr_1", shortcut: "hello", title: "Hello", text: "Welcome!", category: "General" },
          ],
        }),
      };
    };

    // Concurrent calls share one network request
    const [a, b] = await Promise.all([
      fetchRemoteQuickReplies("tok_1", mockFetch),
      fetchRemoteQuickReplies("tok_1", mockFetch),
    ]);
    assert.equal(fetchCalls, 1);
    assert.equal(a.length, 1);
    assert.equal(b.length, 1);

    // Subsequent call within TTL reuses cache (0 extra requests)
    const c = await fetchRemoteQuickReplies("tok_1", mockFetch);
    assert.equal(fetchCalls, 1);
    assert.equal(c[0].shortcut, "hello");

    // Force refresh bypasses TTL (used on SSE quick_replies_updated)
    await fetchRemoteQuickReplies("tok_1", mockFetch, { force: true });
    assert.equal(fetchCalls, 2);

    invalidateQuickRepliesClientCache();
  });
});
