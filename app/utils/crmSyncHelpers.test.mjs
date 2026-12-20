import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVE_CHAT_POLL_MS_HIDDEN,
  ACTIVE_CHAT_POLL_MS_SSE_CONNECTED,
  ACTIVE_CHAT_POLL_MS_SSE_DISCONNECTED,
  LIST_POLL_MS_HIDDEN,
  LIST_POLL_MS_SSE_CONNECTED,
  LIST_POLL_MS_SSE_DISCONNECTED,
  areAuthUsersEqual,
  areMessageListsEquivalent,
  isRecentChatFetch,
  mergeLatestMessagesPage,
  mergeStaleSnapshotConversation,
  prependOlderMessagesPage,
  resolvePollIntervalMs,
  shouldFetchLiteSlimSnapshot,
  shouldPreserveMissingConvFromSnapshot,
  shouldUseLiteColdBoot,
  stabilizeArrayByItemRef,
  upsertConversationOrdered,
} from "./crmSyncHelpers.ts";

describe("crmSyncHelpers", () => {
  it("detects identical vs changed auth user objects", () => {
    const a = {
      id: "u1",
      name: "Sara",
      email: "s@t.com",
      role: "admission_officer",
      branch: "Riyadh",
      avatar: "",
      allowedPages: null,
      effectivePages: ["inbox_admissions", "leads"],
    };
    const b = { ...a, effectivePages: ["inbox_admissions", "leads"] };
    assert.equal(areAuthUsersEqual(a, b), true);
    assert.equal(areAuthUsersEqual(a, { ...a, role: "chairman" }), false);
    assert.equal(areAuthUsersEqual(a, { ...a, avatar: "data:image/png;base64,abc" }), false);
    assert.equal(areAuthUsersEqual(a, { ...a, allowedPages: ["inbox_admissions", "reports"] }), false);
    assert.equal(areAuthUsersEqual(a, { ...a, effectivePages: ["inbox_admissions", "leads", "reports"] }), false);
    assert.equal(areAuthUsersEqual(null, a), false);
    assert.equal(areAuthUsersEqual(null, null), true);
  });

  it("backs off polling while SSE is connected and stays fast when disconnected", () => {
    assert.equal(
      resolvePollIntervalMs({ mode: "list", sseConnected: true, isHidden: false }),
      LIST_POLL_MS_SSE_CONNECTED
    );
    assert.equal(
      resolvePollIntervalMs({ mode: "list", sseConnected: false, isHidden: false }),
      LIST_POLL_MS_SSE_DISCONNECTED
    );
    assert.equal(
      resolvePollIntervalMs({ mode: "list", sseConnected: false, isHidden: true }),
      LIST_POLL_MS_HIDDEN
    );
    assert.equal(
      resolvePollIntervalMs({ mode: "activeChat", sseConnected: true, isHidden: false }),
      ACTIVE_CHAT_POLL_MS_SSE_CONNECTED
    );
    assert.equal(
      resolvePollIntervalMs({ mode: "activeChat", sseConnected: false, isHidden: false }),
      ACTIVE_CHAT_POLL_MS_SSE_DISCONNECTED
    );
    assert.equal(
      resolvePollIntervalMs({ mode: "activeChat", sseConnected: true, isHidden: true }),
      ACTIVE_CHAT_POLL_MS_HIDDEN
    );
  });

  it("compares normalized message lists accurately including status, edits, deletes, and reactions", () => {
    const base = [
      {
        id: "m1",
        text: "Hello",
        timestamp: 1000,
        isIncoming: true,
        status: "sent",
        reactions: [{ emoji: "👍", fromMe: true, sender: "You" }],
      },
      {
        id: "m2",
        text: "Reply",
        timestamp: 2000,
        isIncoming: false,
        status: "delivered",
        deliveredAt: 2100,
        reactions: [],
      },
    ];

    assert.equal(areMessageListsEquivalent(base, base.map((m) => ({ ...m, reactions: [...m.reactions] }))), true);
    assert.equal(
      areMessageListsEquivalent(base, [base[0], { ...base[1], status: "read", seenAt: 2500 }]),
      false
    );
    assert.equal(
      areMessageListsEquivalent(base, [{ ...base[0], text: "Hello edited", isEdited: true }, base[1]]),
      false
    );
    assert.equal(
      areMessageListsEquivalent(base, [
        { ...base[0], reactions: [{ emoji: "❤️", fromMe: true, sender: "You" }] },
        base[1],
      ]),
      false
    );
    assert.equal(areMessageListsEquivalent(base, [base[0]]), false);
  });

  it("checks recent chat prefetch freshness safely", () => {
    assert.equal(isRecentChatFetch(undefined, 5000), false);
    assert.equal(isRecentChatFetch(4000, 5000, 1500), true);
    assert.equal(isRecentChatFetch(3000, 5000, 1500), false);
    assert.equal(isRecentChatFetch(6000, 5000, 1500), false);
  });

  it("uses lite cold boot on Inbox/Pipeline routes but full boot on Team Performance and Profile", () => {
    assert.equal(shouldUseLiteColdBoot("/"), true);
    assert.equal(shouldUseLiteColdBoot("/operation-inbox"), true);
    assert.equal(shouldUseLiteColdBoot("/pipeline"), true);
    assert.equal(shouldUseLiteColdBoot("/team-performance"), false);
    assert.equal(shouldUseLiteColdBoot("/profile"), false);
  });

  it("preserves previously expanded older messages when merging a paginated latest-messages refresh", () => {
    const existing = [
      { id: "m1", timestamp: 1000, text: "old-1" },
      { id: "m2", timestamp: 2000, text: "old-2" },
      { id: "m3", timestamp: 3000, text: "mid" },
      { id: "m4", timestamp: 4000, text: "recent" },
    ];
    const latestPage = [
      { id: "m3", timestamp: 3000, text: "mid-updated" },
      { id: "m4", timestamp: 4000, text: "recent" },
      { id: "m5", timestamp: 5000, text: "brand-new" },
    ];

    const merged = mergeLatestMessagesPage(existing, latestPage, true);
    assert.deepEqual(
      merged.map((m) => m.id),
      ["m1", "m2", "m3", "m4", "m5"]
    );
    assert.equal(merged[2].text, "mid-updated");

    // When hasMoreOnServer is false (full history fits in page), server list is authoritative
    const fullMerged = mergeLatestMessagesPage(existing, latestPage, false);
    assert.deepEqual(
      fullMerged.map((m) => m.id),
      ["m3", "m4", "m5"]
    );
  });

  it("prepends older pages deduplicated by ID and stabilizes unchanged array partitions", () => {
    const existing = [
      { id: "m3", text: "3" },
      { id: "m4", text: "4" },
    ];
    const older = [
      { id: "m1", text: "1" },
      { id: "m2", text: "2" },
      { id: "m3", text: "3-dup" },
    ];
    const prepended = prependOlderMessagesPage(existing, older);
    assert.deepEqual(
      prepended.map((m) => m.id),
      ["m1", "m2", "m3", "m4"]
    );

    const a = { id: "a" };
    const b = { id: "b" };
    const prev = [a, b];
    assert.equal(stabilizeArrayByItemRef(prev, [a, b]), prev);
    const changed = stabilizeArrayByItemRef(prev, [a, { id: "b" }]);
    assert.notEqual(changed, prev);
  });

  it("uses lite slim snapshots on Inbox/Pipeline reloads until full activityLog is explicitly needed", () => {
    assert.equal(
      shouldFetchLiteSlimSnapshot({ pathname: "/", hasFullActivityLog: false }),
      true
    );
    assert.equal(
      shouldFetchLiteSlimSnapshot({ pathname: "/pipeline", hasFullActivityLog: false }),
      true
    );
    assert.equal(
      shouldFetchLiteSlimSnapshot({ pathname: "/", forceFull: true, hasFullActivityLog: false }),
      false
    );
    assert.equal(
      shouldFetchLiteSlimSnapshot({ pathname: "/", hasFullActivityLog: true }),
      false
    );
    assert.equal(
      shouldFetchLiteSlimSnapshot({ pathname: "/team-performance", hasFullActivityLog: false }),
      false
    );
    assert.equal(
      shouldFetchLiteSlimSnapshot({ pathname: "/profile", hasFullActivityLog: false }),
      false
    );
  });

  it("orders conversations strictly by descending lastMessageAt on SSE updates", () => {
    const initial = [
      { id: "newest", lastMessageAt: 5000 },
      { id: "middle", lastMessageAt: 3000 },
      { id: "oldest", lastMessageAt: 1000 },
    ];

    // Late/older SSE update must not jump above newer conversations
    const afterLate = upsertConversationOrdered(initial, { id: "oldest", lastMessageAt: 2000 });
    assert.deepEqual(
      afterLate.map((c) => c.id),
      ["newest", "middle", "oldest"]
    );

    // Brand-new newest message moves to index 0
    const afterNew = upsertConversationOrdered(initial, { id: "oldest", lastMessageAt: 6000 });
    assert.deepEqual(
      afterNew.map((c) => c.id),
      ["oldest", "newest", "middle"]
    );

    // Unseen conversation inserts at exact chronological slot
    const afterInsert = upsertConversationOrdered(initial, { id: "mid2", lastMessageAt: 4000 });
    assert.deepEqual(
      afterInsert.map((c) => c.id),
      ["newest", "mid2", "middle", "oldest"]
    );
  });

  it("protects SSE-arrived chats and loaded activityLog when an older full snapshot resolves", () => {
    assert.equal(
      shouldPreserveMissingConvFromSnapshot({ sseTouchedAt: 10_500, fetchStartedAt: 10_000 }),
      true
    );
    assert.equal(
      shouldPreserveMissingConvFromSnapshot({ sseTouchedAt: 5_000, fetchStartedAt: 10_000 }),
      false
    );

    const oldConv = {
      id: "c1",
      lastMessageAt: 20_000,
      lastMessageText: "Latest via SSE",
      lastMessageDirection: "incoming",
      unreadCount: 2,
      markedUnread: false,
      isDone: false,
      activityLog: [{ id: "a1" }],
    };
    const staleSnapshotConv = {
      id: "c1",
      lastMessageAt: 15_000,
      lastMessageText: "Older snapshot text",
      lastMessageDirection: "outgoing",
      unreadCount: 0,
      markedUnread: false,
      isDone: true,
      activityLog: [],
    };

    const merged = mergeStaleSnapshotConversation({
      oldConv,
      nextConv: staleSnapshotConv,
      sseTouchedAt: 19_500,
      fetchStartedAt: 18_000,
      isLiteResponse: true,
    });
    assert.equal(merged.lastMessageAt, 20_000);
    assert.equal(merged.lastMessageText, "Latest via SSE");
    assert.equal(merged.unreadCount, 2);
    assert.equal(merged.isDone, false);
    assert.deepEqual(merged.activityLog, [{ id: "a1" }]);
  });
});

