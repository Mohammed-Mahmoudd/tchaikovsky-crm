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
  operationTasks: 0,
  pendingPayments: 0,
};

test("mobileDockNav: chairman dock adapts cleanly across Admissions, Operations, and Finance workspaces", () => {
  const canAccess = () => true;

  // 1. Admissions workspace
  const onAdmissions = buildMobileDockNav({
    canAccess,
    isChairman: true,
    badgeCounts: { ...EMPTY_BADGES, inbox: 4, operationInbox: 2, auditions: 3, followUps: 5 },
    pathname: "/",
  });
  assert.equal(onAdmissions.workspace, "admissions");
  assert.deepEqual(
    onAdmissions.items.map((i) => ({ id: i.id, href: i.href })),
    [
      { id: "dock-inbox", href: "/" },
      { id: "dock-auditions", href: "/auditions" },
      { id: "dock-pipeline", href: "/pipeline" },
      { id: "dock-follow-ups", href: "/follow-ups" },
    ]
  );
  assert.equal(onAdmissions.enableInboxLongPress, true);
  assert.equal(onAdmissions.items[0].active, true);
  assert.equal(onAdmissions.items[0].badge?.count, 4);

  // 2. Operations workspace
  const onOperations = buildMobileDockNav({
    canAccess,
    isChairman: true,
    badgeCounts: { ...EMPTY_BADGES, operationInbox: 2, operationTasks: 7 },
    pathname: "/operations/reports",
  });
  assert.equal(onOperations.workspace, "operation");
  assert.deepEqual(
    onOperations.items.map((i) => ({ id: i.id, href: i.href, active: i.active })),
    [
      { id: "dock-inbox", href: "/operation-inbox", active: false },
      { id: "dock-tasks", href: "/tasks", active: false },
      { id: "dock-operations-reports", href: "/operations/reports", active: true },
      { id: "dock-operations-team", href: "/operations/team", active: false },
    ]
  );
  assert.equal(onOperations.items[1].badge?.count, 7);

  // 3. Finance workspace
  const onFinance = buildMobileDockNav({
    canAccess,
    isChairman: true,
    badgeCounts: { ...EMPTY_BADGES, financeInbox: 1, pendingPayments: 3 },
    pathname: "/finance/reports",
  });
  assert.equal(onFinance.workspace, "finance");
  assert.deepEqual(
    onFinance.items.map((i) => ({ id: i.id, href: i.href, active: i.active })),
    [
      { id: "dock-inbox", href: "/finance-inbox", active: false },
      { id: "dock-payments", href: "/payments", active: false },
      { id: "dock-finance-reports", href: "/finance/reports", active: true },
      { id: "dock-finance-team", href: "/finance/team", active: false },
    ]
  );
  assert.equal(onFinance.items[1].badge?.count, 3);
});

test("mobileDockNav: single-workspace staff receive focused department dock tabs without long-press switcher", () => {
  const financeAllowed = new Set(["/finance-inbox", "/payments", "/finance/reports", "/profile"]);
  const financeModel = buildMobileDockNav({
    canAccess: (href) => financeAllowed.has(href),
    isChairman: false,
    badgeCounts: { ...EMPTY_BADGES, financeInbox: 2, pendingPayments: 4 },
    pathname: "/finance-inbox",
  });
  assert.equal(financeModel.enableInboxLongPress, false);
  assert.deepEqual(
    financeModel.items.map((i) => ({ id: i.id, href: i.href, badge: i.badge?.count ?? 0 })),
    [
      { id: "dock-inbox", href: "/finance-inbox", badge: 2 },
      { id: "dock-payments", href: "/payments", badge: 4 },
      { id: "dock-finance-reports", href: "/finance/reports", badge: 0 },
    ]
  );

  const opAllowed = new Set(["/operation-inbox", "/tasks", "/profile"]);
  const opModel = buildMobileDockNav({
    canAccess: (href) => opAllowed.has(href),
    isChairman: false,
    badgeCounts: { ...EMPTY_BADGES, operationInbox: 6, operationTasks: 3 },
    pathname: "/operation-inbox",
  });
  assert.equal(opModel.enableInboxLongPress, false);
  assert.deepEqual(
    opModel.items.map((i) => ({ id: i.id, href: i.href, badge: i.badge?.count ?? 0 })),
    [
      { id: "dock-inbox", href: "/operation-inbox", badge: 6 },
      { id: "dock-tasks", href: "/tasks", badge: 3 },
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
