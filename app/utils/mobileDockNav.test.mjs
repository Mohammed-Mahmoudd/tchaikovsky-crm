import test from "node:test";
import assert from "node:assert/strict";
import { buildAccessibleInboxes, buildMobileDockNav } from "./mobileDockNav.ts";

const EMPTY_BADGES = {
  inbox: 0,
  operationInbox: 0,
  financeInbox: 0,
  leads: 0,
  auditions: 0,
  followUps: 0,
};

test("buildAccessibleInboxes: lists only permitted inboxes with active state and unread counts", () => {
  const opPlusAdmission = new Set(["/", "/operation-inbox", "/profile"]);
  const inboxes = buildAccessibleInboxes({
    canAccess: (href) => opPlusAdmission.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 3, operationInbox: 5, financeInbox: 9 },
    pathname: "/operation-inbox",
  });

  assert.deepEqual(
    inboxes.map((i) => ({ href: i.href, label: i.label, active: i.active, unread: i.unreadCount })),
    [
      { href: "/", label: "Admission", active: false, unread: 3 },
      { href: "/operation-inbox", label: "Operation", active: true, unread: 5 },
    ]
  );
});

test("buildMobileDockNav: chairman gets 4 primary tabs, remembers last inbox, and marks overflow routes on More", () => {
  const canAccess = () => true;

  const onOperation = buildMobileDockNav({
    canAccess,
    badgeCounts: { ...EMPTY_BADGES, inbox: 4, operationInbox: 2, financeInbox: 1, auditions: 3, followUps: 5 },
    pathname: "/operation-inbox",
  });
  assert.deepEqual(
    onOperation.tabs.map((t) => t.id),
    ["tab-inbox", "tab-auditions", "tab-pipeline", "tab-follow-ups"]
  );
  assert.equal(onOperation.tabs[0].active, true);
  assert.equal(onOperation.tabs[0].href, "/operation-inbox");
  assert.equal(onOperation.tabs[0].badge?.count, 7);
  assert.equal(onOperation.inboxes.length, 3);
  assert.equal(onOperation.isMoreActive, false);

  // Returning to Inbox from Auditions remembers last visited inbox (/operation-inbox)
  const onAuditions = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/auditions",
    lastInboxHref: "/operation-inbox",
  });
  assert.equal(onAuditions.tabs[0].href, "/operation-inbox");
  assert.equal(onAuditions.tabs[1].active, true);
  assert.equal(onAuditions.isMoreActive, false);

  // Overflow route highlights More
  const onLeads = buildMobileDockNav({
    canAccess,
    badgeCounts: EMPTY_BADGES,
    pathname: "/leads",
  });
  assert.equal(onLeads.tabs.some((t) => t.active), false);
  assert.equal(onLeads.isMoreActive, true);
});

test("buildMobileDockNav: finance role gets Finance Inbox, Pipeline, and Reports", () => {
  const allowed = new Set(["/finance-inbox", "/pipeline", "/reports", "/profile"]);
  const model = buildMobileDockNav({
    canAccess: (href) => allowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 9, financeInbox: 2 },
    pathname: "/finance-inbox",
  });

  assert.deepEqual(
    model.tabs.map((t) => ({ id: t.id, href: t.href, badge: t.badge?.count ?? 0 })),
    [
      { id: "tab-inbox", href: "/finance-inbox", badge: 2 },
      { id: "tab-pipeline", href: "/pipeline", badge: 0 },
      { id: "tab-reports", href: "/reports", badge: 0 },
    ]
  );
  assert.equal(model.tabs[0].active, true);
  assert.equal(model.isMoreActive, false);
});

test("buildMobileDockNav: minimal roles (Operation / Enrollment Director) include Profile directly", () => {
  const opAllowed = new Set(["/", "/operation-inbox", "/profile"]);
  const opModel = buildMobileDockNav({
    canAccess: (href) => opAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, inbox: 1, operationInbox: 6 },
    pathname: "/operation-inbox",
  });
  assert.deepEqual(
    opModel.tabs.map((t) => ({ id: t.id, href: t.href })),
    [
      { id: "tab-inbox", href: "/operation-inbox" },
      { id: "tab-profile", href: "/profile" },
    ]
  );
  assert.equal(opModel.inboxes.length, 2);

  const dirAllowed = new Set(["/auditions", "/profile"]);
  const dirModel = buildMobileDockNav({
    canAccess: (href) => dirAllowed.has(href),
    badgeCounts: { ...EMPTY_BADGES, auditions: 4 },
    pathname: "/auditions",
  });
  assert.deepEqual(
    dirModel.tabs.map((t) => ({ id: t.id, href: t.href })),
    [
      { id: "tab-auditions", href: "/auditions" },
      { id: "tab-profile", href: "/profile" },
    ]
  );
  assert.equal(dirModel.inboxes.length, 0);
  assert.equal(dirModel.tabs[0].active, true);
});
