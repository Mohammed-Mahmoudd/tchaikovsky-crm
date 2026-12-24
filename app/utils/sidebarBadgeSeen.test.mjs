import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildSidebarNav, isSidebarRouteActive } from "./sidebarNav.ts";
import {
  getSeenBadgesStorageKey,
  isSidebarBadgeHighlighted,
  isSidebarGroupBadgeHighlighted,
  parseSeenBadgeCounts,
  reconcileSeenBadgeCounts,
} from "./sidebarBadgeSeen.ts";

describe("sidebarBadgeSeen", () => {
  it("keeps inbox (banner) badges blue even when active and highlights unvisited non-inbox badges blue until opened", () => {
    const inboxBadge = { count: 6, tone: "banner" };
    const tasksBadge = { count: 4, tone: "red" };

    // Inbox badge always stays blue whether active or inactive
    assert.equal(
      isSidebarBadgeHighlighted({ entryId: "inbox-operation", badge: inboxBadge, active: true, seenCounts: { "inbox-operation": 99 } }),
      true
    );
    assert.equal(
      isSidebarBadgeHighlighted({ entryId: "inbox-operation", badge: inboxBadge, active: false, seenCounts: {} }),
      true
    );

    // Non-inbox badge starts blue when never seen
    assert.equal(
      isSidebarBadgeHighlighted({ entryId: "tasks", badge: tasksBadge, active: false, seenCounts: {} }),
      true
    );

    // Immediately turns gray while on the page
    assert.equal(
      isSidebarBadgeHighlighted({ entryId: "tasks", badge: tasksBadge, active: true, seenCounts: {} }),
      false
    );

    // Stays gray after leaving the page at the acknowledged count
    assert.equal(
      isSidebarBadgeHighlighted({ entryId: "tasks", badge: tasksBadge, active: false, seenCounts: { tasks: 4 } }),
      false
    );

    // Turns blue again as soon as a new item arrives (count > seen)
    assert.equal(
      isSidebarBadgeHighlighted({ entryId: "tasks", badge: { count: 5, tone: "red" }, active: false, seenCounts: { tasks: 4 } }),
      true
    );
  });

  it("reconciles visited routes, lowers watermarks safely when items clear, and avoids wiping stored watermarks on transient 0 loads", () => {
    const buildOpEntries = (operationTasks) =>
      buildSidebarNav({
        canAccess: () => true,
        isChairman: true,
        workspace: "operation",
        badgeCounts: {
          inbox: 0,
          operationInbox: 6,
          financeInbox: 0,
          leads: 0,
          auditions: 0,
          followUps: 0,
          operationTasks,
          pendingPayments: 0,
        },
      });

    // 1. Visiting /tasks with 4 open tasks acknowledges 4 as seen
    const r1 = reconcileSeenBadgeCounts({
      prev: {},
      entries: buildOpEntries(4),
      isRouteActive: (href, opts) => isSidebarRouteActive("/tasks", href, opts),
    });
    assert.equal(r1.changed, true);
    assert.deepEqual(r1.next, { tasks: 4 });

    // 2. Reloading on /operation-inbox while tasks is transiently 0 does NOT wipe the stored watermark
    const r2 = reconcileSeenBadgeCounts({
      prev: r1.next,
      entries: buildOpEntries(0),
      isRouteActive: (href, opts) => isSidebarRouteActive("/operation-inbox", href, opts),
      hadPositiveInSession: new Set(),
    });
    assert.equal(r2.changed, false);
    assert.equal(r2.next.tasks, 4);

    // 3. Once tasks drops from 4 -> 2 while away, watermark lowers to 2 (still gray, and 3 will turn blue again)
    const r3 = reconcileSeenBadgeCounts({
      prev: r2.next,
      entries: buildOpEntries(2),
      isRouteActive: (href, opts) => isSidebarRouteActive("/operation-inbox", href, opts),
      hadPositiveInSession: new Set(["tasks"]),
    });
    assert.equal(r3.changed, true);
    assert.equal(r3.next.tasks, 2);

    // 4. Dropping to 0 after having been positive in this session resets watermark to 0
    const r4 = reconcileSeenBadgeCounts({
      prev: r3.next,
      entries: buildOpEntries(0),
      isRouteActive: (href, opts) => isSidebarRouteActive("/operation-inbox", href, opts),
      hadPositiveInSession: new Set(["tasks"]),
    });
    assert.equal(r4.changed, true);
    assert.equal(r4.next.tasks, 0);
  });

  it("highlights a collapsed group badge blue only while at least one child badge is unseen", () => {
    const admEntries = buildSidebarNav({
      canAccess: () => true,
      isChairman: true,
      workspace: "admissions",
      badgeCounts: {
        inbox: 12,
        operationInbox: 0,
        financeInbox: 0,
        leads: 5,
        auditions: 3,
        followUps: 2,
        operationTasks: 0,
        pendingPayments: 0,
      },
    });
    const leadsGroup = admEntries.find((e) => e.kind === "group" && e.id === "leads-management");
    assert.ok(leadsGroup && leadsGroup.kind === "group");
    if (!leadsGroup || leadsGroup.kind !== "group") return;

    const onInbox = (href, opts) => isSidebarRouteActive("/", href, opts);

    // Unseen children -> collapsed group badge is blue
    assert.equal(
      isSidebarGroupBadgeHighlighted({ group: leadsGroup, isRouteActive: onInbox, seenCounts: { auditions: 3, followUps: 2 } }),
      true
    );

    // All children acknowledged -> collapsed group badge turns gray
    assert.equal(
      isSidebarGroupBadgeHighlighted({
        group: leadsGroup,
        isRouteActive: onInbox,
        seenCounts: { auditions: 3, leads: 5, "follow-ups": 2 },
      }),
      false
    );

    // New lead arrives (leads: 5 -> seen was 4) -> collapsed group badge turns blue again
    assert.equal(
      isSidebarGroupBadgeHighlighted({
        group: leadsGroup,
        isRouteActive: onInbox,
        seenCounts: { auditions: 3, leads: 4, "follow-ups": 2 },
      }),
      true
    );
  });

  it("parses storage payloads safely and scopes keys per user", () => {
    assert.equal(getSeenBadgesStorageKey("u42"), "tchaikovsky_seen_badges_v1_u42");
    assert.equal(getSeenBadgesStorageKey(null), "tchaikovsky_seen_badges_v1_anon");
    assert.deepEqual(
      parseSeenBadgeCounts('{"tasks":3,"payments":0,"bad":-1,"str":"x"}'),
      { tasks: 3, payments: 0 }
    );
    assert.deepEqual(parseSeenBadgeCounts("not-json"), {});
  });
});
