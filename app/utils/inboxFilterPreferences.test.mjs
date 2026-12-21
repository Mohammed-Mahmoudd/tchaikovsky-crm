import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearAllCrmClientCaches } from "./crmCache.ts";
import { getInboxFilters } from "./inboxFilters.ts";
import {
  INBOX_FILTER_USAGE_STORAGE_KEY,
  computeInitialPinnedDynamicFilters,
  getInboxFilterUsageScope,
  partitionInboxFilters,
  readStoredInboxFilterUsage,
  reconcilePinnedDynamicFilters,
  recordInboxFilterSelection,
  writeStoredInboxFilterUsage,
} from "./inboxFilterPreferences.ts";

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

describe("inboxFilterPreferences", () => {
  it("uses sensible default pinned filters on first visit for both inbox modes", () => {
    const opFilters = getInboxFilters("operation", true);
    assert.deepEqual(
      computeInitialPinnedDynamicFilters({
        availableFilters: opFilters,
        inboxMode: "operation",
        usageCounts: {},
      }),
      ["Renewals", "Unread", "Mine"]
    );

    const finFilters = getInboxFilters("finance", true);
    assert.deepEqual(
      computeInitialPinnedDynamicFilters({
        availableFilters: finFilters,
        inboxMode: "finance",
        usageCounts: {},
      }),
      ["Unread", "Mine", "Groups"]
    );

    const admFilters = getInboxFilters("admissions", false);
    assert.deepEqual(
      computeInitialPinnedDynamicFilters({
        availableFilters: admFilters,
        inboxMode: "admissions",
        usageCounts: {},
      }),
      ["Mine", "Unassigned", "WA"]
    );
  });

  it("ranks most frequently used filters first on load and ignores unavailable filters", () => {
    const opFiltersNoSaved = getInboxFilters("operation", false);
    const pinned = computeInitialPinnedDynamicFilters({
      availableFilters: opFiltersNoSaved,
      inboxMode: "operation",
      usageCounts: {
        Saved: 20, // unavailable when canDownloadChat=false -> ignored
        Unassigned: 12,
        DONE: 9,
        Unread: 5,
        Groups: 2,
      },
    });
    assert.deepEqual(pinned, ["Unassigned", "DONE", "Unread"]);
  });

  it("keeps pinned slots stable on pinned clicks and promotes overflow filters only after hysteresis margin", () => {
    const opFilters = getInboxFilters("operation", true);
    let counts = {};
    let pinned = computeInitialPinnedDynamicFilters({
      availableFilters: opFilters,
      inboxMode: "operation",
      usageCounts: counts,
    });
    assert.deepEqual(pinned, ["Renewals", "Unread", "Mine"]);

    // Clicking an already-pinned tab increments usage without jumping slot order mid-session
    counts = recordInboxFilterSelection(counts, "Mine");
    counts = recordInboxFilterSelection(counts, "Mine");
    pinned = reconcilePinnedDynamicFilters({
      currentPinned: pinned,
      availableFilters: opFilters,
      inboxMode: "operation",
      usageCounts: counts,
      justSelected: "Mine",
    });
    assert.deepEqual(pinned, ["Renewals", "Unread", "Mine"]);

    // Clicking an overflow filter once does NOT displace a pinned tab (hysteresis = 2)
    counts = recordInboxFilterSelection(counts, "Unassigned");
    pinned = reconcilePinnedDynamicFilters({
      currentPinned: pinned,
      availableFilters: opFilters,
      inboxMode: "operation",
      usageCounts: counts,
      justSelected: "Unassigned",
    });
    assert.deepEqual(pinned, ["Renewals", "Unread", "Mine"]);

    // Clicking it a second time beats the 0-click weakest slot (Unread) by >= 2 -> promotes cleanly
    counts = recordInboxFilterSelection(counts, "Unassigned");
    pinned = reconcilePinnedDynamicFilters({
      currentPinned: pinned,
      availableFilters: opFilters,
      inboxMode: "operation",
      usageCounts: counts,
      justSelected: "Unassigned",
    });
    assert.deepEqual(pinned, ["Renewals", "Unassigned", "Mine"]);
  });

  it("partitions pinned filters and grouped More menu cleanly into views and folders", () => {
    const opFilters = getInboxFilters("operation", true);
    const parts = partitionInboxFilters({
      availableFilters: opFilters,
      pinnedDynamicFilters: ["Renewals", "Unread", "Mine"],
    });

    assert.deepEqual(parts.pinnedFilters, ["All", "Renewals", "Unread", "Mine"]);
    assert.deepEqual(parts.overflowViewFilters, ["Unassigned", "Open", "Resolved", "Groups"]);
    assert.deepEqual(parts.overflowFolderFilters, ["Saved", "DONE", "Archived"]);
  });

  it("applies half-decay at high counts so new habits can overtake old ones", () => {
    let counts = { Unread: 59, Groups: 4 };
    counts = recordInboxFilterSelection(counts, "Unread");
    assert.deepEqual(counts, { Unread: 30, Groups: 2 });

    // Selecting "All" never mutates counts
    assert.equal(recordInboxFilterSelection(counts, "All"), counts);
  });

  it("persists usage per user and inbox mode in storage and survives cache clearing", () => {
    const storage = createMemoryStorage();
    const opScope = getInboxFilterUsageScope("id:manal", "operation");
    const admScope = getInboxFilterUsageScope("id:manal", "admissions");

    assert.equal(writeStoredInboxFilterUsage(storage, opScope, { Unassigned: 7, Groups: 4 }), true);
    assert.equal(writeStoredInboxFilterUsage(storage, admScope, { WA: 9 }), true);

    assert.deepEqual(readStoredInboxFilterUsage(storage, opScope), { Unassigned: 7, Groups: 4 });
    assert.deepEqual(readStoredInboxFilterUsage(storage, admScope), { WA: 9 });

    storage.setItem("crm_conversations_cache_v3", "cached");
    clearAllCrmClientCaches({
      localStorage: storage,
      sessionStorage: createMemoryStorage(),
      deleteDatabase: null,
    });
    assert.equal(storage.getItem("crm_conversations_cache_v3"), null);
    assert.deepEqual(readStoredInboxFilterUsage(storage, opScope), { Unassigned: 7, Groups: 4 });

    // Malformed storage degrades safely
    storage.setItem(INBOX_FILTER_USAGE_STORAGE_KEY, "{bad");
    assert.deepEqual(readStoredInboxFilterUsage(storage, opScope), {});
  });
});

