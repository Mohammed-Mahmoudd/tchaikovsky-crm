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

test("mobileDockNav: chairman gets single Inbox with long-press switcher + Auditions, Pipeline, Follow-ups", () => {
  const canAccess = () => true;

  const onInbox = buildMobileDockNav({
    canAccess,
    isChairman: true,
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
  assert.equal(onInbox.enableInboxLongPress, true);
  assert.equal(onInbox.items[0].active, true);
  assert.equal(onInbox.items[0].badge?.count, 4);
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
    isChairman: true,
    badgeCounts: EMPTY_BADGES,
    pathname: "/operation-inbox",
  });
  assert.equal(onOperationInbox.items[0].active, true);
  assert.equal(onOperationInbox.items[0].label, "Operation");
  assert.equal(onOperationInbox.items[0].href, "/");
});

test("mobileDockNav: non-chairman roles with multiple inboxes show each inbox as its own dock tab without long-press", () => {
  const opMulti = new Set(["/", "/operation-inbox", "/pipeline", "/profile"]);
  const model = buildMobileDockNav({
    canAccess: (href) => opMulti.has(href),
    isChairman: false,
    badgeCounts: { ...EMPTY_BADGES, inbox: 3, operationInbox: 6 },
    pathname: "/operation-inbox",
  });

  assert.equal(model.enableInboxLongPress, false);
  assert.deepEqual(
    model.items.map((i) => ({ href: i.href, label: i.label, active: i.active, badge: i.badge?.count ?? 0 })),
    [
      { href: "/", label: "Admission", active: false, badge: 3 },
      { href: "/operation-inbox", label: "Operation", active: true, badge: 6 },
      { href: "/pipeline", label: "Pipeline", active: false, badge: 0 },
    ]
  );
  assert.equal(model.isOverflowRouteActive, false);
});

test("mobileDockNav: single-inbox non-chairman roles keep compact direct Inbox tab without long-press", () => {
  const financeAllowed = new Set(["/finance-inbox", "/pipeline", "/reports", "/profile"]);
  const financeModel = buildMobileDockNav({
    canAccess: (href) => financeAllowed.has(href),
    isChairman: false,
    badgeCounts: { ...EMPTY_BADGES, inbox: 9, financeInbox: 2 },
    pathname: "/finance-inbox",
  });
  assert.equal(financeModel.enableInboxLongPress, false);
  assert.deepEqual(
    financeModel.items.map((i) => ({ id: i.id, href: i.href, label: i.label, badge: i.badge?.count ?? 0 })),
    [
      { id: "dock-inbox", href: "/finance-inbox", label: "Inbox", badge: 2 },
      { id: "dock-pipeline", href: "/pipeline", label: "Pipeline", badge: 0 },
      { id: "dock-reports", href: "/reports", label: "Reports", badge: 0 },
    ]
  );

  const opAllowed = new Set(["/operation-inbox", "/profile"]);
  const opModel = buildMobileDockNav({
    canAccess: (href) => opAllowed.has(href),
    isChairman: false,
    badgeCounts: { ...EMPTY_BADGES, operationInbox: 6 },
    pathname: "/operation-inbox",
  });
  assert.equal(opModel.enableInboxLongPress, false);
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
