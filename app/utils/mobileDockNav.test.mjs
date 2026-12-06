import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMobileDockNav,
  computeDockScrollState,
} from "./mobileDockNav.ts";

const EMPTY_BADGES = {
  inbox: 0,
  operationInbox: 0,
  financeInbox: 0,
  leads: 0,
  auditions: 0,
  followUps: 0,
};

test("mobileDockNav: chairman with 3 inboxes + many pages gets inbox-group switcher + 3 work tabs", () => {
  const canAccess = () => true;

  const onAdmission = buildMobileDockNav({
    canAccess,
    badgeCounts: { ...EMPTY_BADGES, inbox: 4, operationInbox: 2, financeInbox: 1, auditions: 3, followUps: 5 },
    pathname: "/",
  });
  assert.deepEqual(
    onAdmission.items.map((i) => i.id),
    ["dock-inbox-group", "dock-auditions", "dock-pipeline", "dock-follow-ups"]
  );
  const inboxGroup = onAdmission.items[0];
  assert.equal(inboxGroup.kind, "inbox-group");
  assert.equal(inboxGroup.active, true);
  assert.equal(inboxGroup.label, "Admission");
  assert.equal(inboxGroup.badge?.count, 7);
  assert.deepEqual(
    inboxGroup.inboxes.map((b) => ({ href: b.href, label: b.label, unread: b.badge?.count ?? 0, active: b.active })),
    [
      { href: "/", label: "Admission", unread: 4, active: true },
      { href: "/operation-inbox", label: "Operation", unread: 2, active: false },
      { href: "/finance-inbox", label: "Finance", unread: 1, active: false },
    ]
  );
  assert.equal(onAdmission.isOverflowRouteActive, false);

  const onOperation = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/operation-inbox",
  });
  assert.equal(onOperation.items[0].kind, "inbox-group");
  assert.equal(onOperation.items[0].active, true);
  assert.equal(onOperation.items[0].label, "Operation");

  const onLeads = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/leads",
  });
  assert.equal(onLeads.items[0].label, "Inbox");
  assert.equal(onLeads.items.some((i) => i.active), false);
  assert.equal(onLeads.isOverflowRouteActive, true);
});

test("mobileDockNav: operation role granted multiple inboxes shows every inbox directly on the dock when total <= 4", () => {
  const allowed = new Set(["/", "/operation-inbox", "/profile"]);
  const model = buildMobileDockNav({
    canAccess: (href) => allowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 3, operationInbox: 5 },
    pathname: "/operation-inbox",
  });

  assert.deepEqual(
    model.items.map((i) => ({
      kind: i.kind,
      href: i.kind === "link" ? i.href : null,
      label: i.label,
      unread: i.badge?.count ?? 0,
      active: i.active,
    })),
    [
      { kind: "link", href: "/", label: "Admission", unread: 3, active: false },
      { kind: "link", href: "/operation-inbox", label: "Operation", unread: 5, active: true },
      { kind: "link", href: "/profile", label: "Profile", unread: 0, active: false },
    ]
  );
  assert.equal(model.isOverflowRouteActive, false);
});

test("mobileDockNav: role with all 3 inboxes + 1 work page shows all 3 inboxes + work page directly", () => {
  const allowed = new Set(["/", "/operation-inbox", "/finance-inbox", "/pipeline", "/profile"]);
  const model = buildMobileDockNav({
    canAccess: (href) => allowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 1, operationInbox: 2, financeInbox: 4 },
    pathname: "/finance-inbox",
  });

  assert.deepEqual(
    model.items.map((i) => ({ kind: i.kind, label: i.label, active: i.active })),
    [
      { kind: "link", label: "Admission", active: false },
      { kind: "link", label: "Operation", active: false },
      { kind: "link", label: "Finance", active: true },
      { kind: "link", label: "Pipeline", active: false },
    ]
  );
});

test("mobileDockNav: single-inbox roles keep compact direct tabs", () => {
  const financeAllowed = new Set(["/finance-inbox", "/pipeline", "/reports", "/profile"]);
  const financeModel = buildMobileDockNav({
    canAccess: (href) => financeAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 9, financeInbox: 2 },
    pathname: "/finance-inbox",
  });
  assert.deepEqual(
    financeModel.items.map((i) => ({ kind: i.kind, label: i.label, badge: i.badge?.count ?? 0 })),
    [
      { kind: "link", label: "Inbox", badge: 2 },
      { kind: "link", label: "Pipeline", badge: 0 },
      { kind: "link", label: "Reports", badge: 0 },
    ]
  );

  const opAllowed = new Set(["/operation-inbox", "/profile"]);
  const opModel = buildMobileDockNav({
    canAccess: (href) => opAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, operationInbox: 6 },
    pathname: "/operation-inbox",
  });
  assert.deepEqual(
    opModel.items.map((i) => ({ kind: i.kind, label: i.label })),
    [
      { kind: "link", label: "Inbox" },
      { kind: "link", label: "Profile" },
    ]
  );
});

test("computeDockScrollState: hides after scrolling down, reveals quickly on scroll-up, top, and bottom, and ignores iOS bounce", () => {
  const metricsBase = { clientHeight: 600, scrollHeight: 1600 };
  let state = {
    lastScrollTop: 0,
    downDelta: 0,
    upDelta: 0,
    hidden: false,
  };

  // Tiny jitter (< 28px) should NOT hide
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 22 });
  assert.equal(state.hidden, false);

  // Deliberate scroll down (>= 28px) hides the dock
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 70 });
  assert.equal(state.hidden, true);

  // Tiny upward tremor (< 14px) keeps it hidden
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 62 });
  assert.equal(state.hidden, true);

  // Responsive upward flick (>= 14px) reveals it
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 45 });
  assert.equal(state.hidden, false);

  // Hide again while scrolling deep down
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 400 });
  assert.equal(state.hidden, true);

  // Reaching bottom (within 20px of maxScrollTop=1000) reveals it cleanly
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 990 });
  assert.equal(state.hidden, false);

  // iOS bottom overscroll (> maxScrollTop) stays revealed without bouncing hidden
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 1040 });
  assert.equal(state.hidden, false);

  // Scrolling back near top stays revealed
  state = computeDockScrollState(state, { ...metricsBase, scrollTop: 5 });
  assert.equal(state.hidden, false);
});
