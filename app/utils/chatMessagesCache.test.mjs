import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  trimThreadMessagesForCache,
  selectThreadsToEvict,
} from "./chatMessagesCache.ts";

describe("chatMessagesCache", () => {
  it("strips pending optimistic temp messages and retains only the newest cap", () => {
    const msgs = [
      { id: "m1", timestamp: 1000, status: "read" },
      { id: "m2", timestamp: 2000, status: "read" },
      { id: "m3", timestamp: 3000, status: "delivered" },
      { id: "temp_99", timestamp: 4000, status: "pending" },
      { id: "m4", timestamp: 5000, status: "sent" },
    ];
    const trimmed = trimThreadMessagesForCache(msgs, 3);
    assert.deepEqual(
      trimmed.map((m) => m.id),
      ["m2", "m3", "m4"]
    );
  });

  it("evicts only the oldest threads beyond maxThreads", () => {
    const evicted = selectThreadsToEvict(
      [
        { chatId: "c3", savedAt: 300 },
        { chatId: "c1", savedAt: 100 },
        { chatId: "c4", savedAt: 400 },
        { chatId: "c2", savedAt: 200 },
      ],
      2
    );
    assert.deepEqual(evicted, ["c1", "c2"]);
  });

  it("returns empty eviction list when within capacity", () => {
    const evicted = selectThreadsToEvict(
      [
        { chatId: "c1", savedAt: 100 },
        { chatId: "c2", savedAt: 200 },
      ],
      5
    );
    assert.deepEqual(evicted, []);
  });
});

