import test from "node:test";
import assert from "node:assert/strict";
import { buildMobileDockNav } from "./mobileDockNav.ts";

const EMPTY_BADGES = {
  inbox: 0,
  operationInbox: 0,
  financeInbox: 0,
  leads: 0,
  auditions: 0,
  followUps: 0,
};

test("mobileDockNav: chairman gets 4 compact primary tabs and marks overflow routes active on Menu", () => {
  const canAccess = () => true;

  const onInbox = buildMobileDockNav({
    canAccess,
    badgeCounts: { ...EMPTY_BADGES, inbox: 4, operationInbox: 2, financeInbox: 1, auditions: 3, followUps: 5 },
    pathname: "/",
  });
  assert.deepEqual(
    onInbox.items.map((i) => i.id),
    ["dock-inbox", "dock-auditions", "dock-pipeline", "dock-follow-ups"]
  );
  assert.equal(onInbox.items[0].active, true);
  assert.equal(onInbox.items[0].badge?.count, 7);
  assert.equal(onInbox.items[1].badge?.count, 3);
  assert.equal(onInbox.items[3].badge?.count, 5);
  assert.equal(onInbox.isOverflowRouteActive, false);

  const onOperationInbox = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/operation-inbox",
  });
  assert.equal(onOperationInbox.items[0].active, true);
  assert.equal(onOperationInbox.items[0].label, "Ops");
  assert.equal(onOperationInbox.isOverflowRouteActive, false);

  const onLeads = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/leads",
  });
  assert.equal(onLeads.items.some((i) => i.active), false);
  assert.equal(onLeads.isOverflowRouteActive, true);

  const onSettings = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/settings",
  });
  assert.equal(onSettings.isOverflowRouteActive, true);
});

test("mobileDockNav: finance role gets Finance Inbox, Pipeline, and Reports directly on dock", () => {
  const allowed = new Set(["/finance-inbox", "/pipeline", "/reports", "/profile"]);
  const model = buildMobileDockNav({
    canAccess: (href) => allowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 9, financeInbox: 2 },
    pathname: "/finance-inbox",
  });

  assert.deepEqual(
    model.items.map((i) => ({ id: i.id, href: i.href, label: i.label })),
    [
      { id: "dock-inbox", href: "/finance-inbox", label: "Inbox" },
      { id: "dock-pipeline", href: "/pipeline", label: "Pipeline" },
      { id: "dock-reports", href: "/reports", label: "Reports" },
    ]
  );
  // Only counts accessible inbox badges
  assert.equal(model.items[0].badge?.count, 2);
  assert.equal(model.items[0].active, true);
  assert.equal(model.isOverflowRouteActive, false);
});

test("mobileDockNav: minimal roles (Operation / Enrollment Director) include Profile for balanced compact dock", () => {
  const opAllowed = new Set(["/operation-inbox", "/profile"]);
  const opModel = buildMobileDockNav({
    canAccess: (href) => opAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, operationInbox: 6 },
    pathname: "/operation-inbox",
  });
  assert.deepEqual(
    opModel.items.map((i) => ({ id: i.id, href: i.href })),
    [
      { id: "dock-inbox", href: "/operation-inbox" },
      { id: "dock-profile", href: "/profile" },
    ]
  );
  assert.equal(opModel.items[0].badge?.count, 6);

  const dirAllowed = new Set(["/auditions", "/profile"]);
  const dirModel = buildMobileDockNav({
    canAccess: (href) => dirAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, auditions: 4 },
    pathname: "/auditions",
  });
  assert.deepEqual(
    dirModel.items.map((i) => ({ id: i.id, href: i.href })),
    [
      { id: "dock-auditions", href: "/auditions" },
      { id: "dock-profile", href: "/profile" },
    ]
  );
  assert.equal(dirModel.items[0].active, true);
  assert.equal(dirModel.isOverflowRouteActive, false);
});

