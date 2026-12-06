import test from "node:test";
import assert from "node:assert/strict";
import { buildMobileDockNav, computeDockScrollState } from "./mobileDockNav.ts";

const EMPTY_BADGES = {
  inbox: 0,
  operationInbox: 0,
  financeInbox: 0,
  leads: 0,
  auditions: 0,
  followUps: 0,
};

test("mobileDockNav: chairman gets direct Admission Inbox + 3 primary tabs and marks overflow routes on Menu", () => {
  const canAccess = () => true;

  const onInbox = buildMobileDockNav({
    canAccess,
    badgeCounts: { ...EMPTY_BADGES, inbox: 4, operationInbox: 2, auditions: 3, followUps: 5 },
    pathname: "/",
  });
  assert.deepEqual(
    onInbox.items.map((i) => ({ id: i.id, href: i.href })),
    [
      { id: "dock-inbox", href: "/" },
      { id: "dock-auditions", href: "/auditions" },
      { id: "dock-pipeline", href: "/pipeline" },
      { id: "dock-follow-ups", href: "/follow-ups" },
    ]
  );
  assert.equal(onInbox.items[0].active, true);
  assert.equal(onInbox.items[0].badge?.count, 4);
  assert.equal(onInbox.items[1].badge?.count, 3);
  assert.equal(onInbox.items[3].badge?.count, 5);
  assert.deepEqual(
    onInbox.inboxes.map((b) => ({ href: b.href, label: b.label, active: b.active, unread: b.unreadCount })),
    [
      { href: "/", label: "Admission", active: true, unread: 4 },
      { href: "/operation-inbox", label: "Operation", active: false, unread: 2 },
      { href: "/finance-inbox", label: "Finance", active: false, unread: 0 },
    ]
  );
  assert.equal(onInbox.isOverflowRouteActive, false);

  const onOperationInbox = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/operation-inbox",
  });
  assert.equal(onOperationInbox.items[0].active, true);
  assert.equal(onOperationInbox.items[0].label, "Operation");
  assert.equal(onOperationInbox.items[0].href, "/");

  const onLeads = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/leads",
  });
  assert.equal(onLeads.items.some((i) => i.active), false);
  assert.equal(onLeads.isOverflowRouteActive, true);
});

test("mobileDockNav: finance and minimal roles link directly to their primary inbox/page", () => {
  const financeAllowed = new Set(["/finance-inbox", "/pipeline", "/reports", "/profile"]);
  const financeModel = buildMobileDockNav({
    canAccess: (href) => financeAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 9, financeInbox: 2 },
    pathname: "/finance-inbox",
  });
  assert.deepEqual(
    financeModel.items.map((i) => ({ id: i.id, href: i.href, badge: i.badge?.count ?? 0 })),
    [
      { id: "dock-inbox", href: "/finance-inbox", badge: 2 },
      { id: "dock-pipeline", href: "/pipeline", badge: 0 },
      { id: "dock-reports", href: "/reports", badge: 0 },
    ]
  );

  const opAllowed = new Set(["/operation-inbox", "/profile"]);
  const opModel = buildMobileDockNav({
    canAccess: (href) => opAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, operationInbox: 6 },
    pathname: "/operation-inbox",
  });
  assert.deepEqual(
    opModel.items.map((i) => ({ id: i.id, href: i.href, badge: i.badge?.count ?? 0 })),
    [
      { id: "dock-inbox", href: "/operation-inbox", badge: 6 },
      { id: "dock-profile", href: "/profile", badge: 0 },
    ]
  );
});

test("computeDockScrollState: hides after scrolling down, reveals on scroll-up, top, and bottom", () => {
  const metricsBase = { clientHeight: 600, scrollHeight: 1600 };
  let state = { lastScrollTop: 0, downDelta: 0, upDelta: 0, hidden: false };

  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 22 });
  assert.equal(state.hidden, false);

  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 70 });
  assert.equal(state.hidden, true);

  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 45 });
  assert.equal(state.hidden, false);

  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 400 });
  assert.equal(state.hidden, true);

  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 990 });
  assert.equal(state.hidden, false);
});
