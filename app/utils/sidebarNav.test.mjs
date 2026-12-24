import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canAccessRoute, normalizeRole } from "./roles.ts";
import {
  buildSidebarNav,
  buildWorkspaceSwitcher,
  getNextSidebarGroupToggles,
  isSidebarGroupActive,
  isSidebarGroupExpanded,
  resolveWorkspaceLandingHref,
} from "./sidebarNav.ts";

const SAMPLE_BADGES = {
  inbox: 3,
  operationInbox: 2,
  financeInbox: 1,
  leads: 4,
  auditions: 5,
  followUps: 1,
  operationTasks: 6,
  pendingPayments: 2,
};

function buildForRole(role, workspace, badgeCounts = SAMPLE_BADGES) {
  return buildSidebarNav({
    canAccess: (href) => canAccessRoute(role, href),
    isChairman: normalizeRole(role) === "chairman",
    badgeCounts,
    workspace,
  });
}

describe("sidebarNav (3-Workspace Grouped Navigation)", () => {
  it("provides Chairman with 3 isolated workspace switcher tabs and accurate cross-department badges", () => {
    const switcher = buildWorkspaceSwitcher({
      canAccess: (href) => canAccessRoute("chairman", href),
      badgeCounts: SAMPLE_BADGES,
      activeWorkspace: "admissions",
    });

    assert.deepEqual(
      switcher.map((w) => ({
        key: w.key,
        label: w.label,
        href: w.href,
        active: w.active,
        badgeCount: w.badge?.count ?? 0,
        badgeTone: w.badge?.tone,
      })),
      [
        { key: "admissions", label: "Admissions", href: "/", active: true, badgeCount: 3, badgeTone: "banner" },
        { key: "operation", label: "Operations", href: "/operation-inbox", active: false, badgeCount: 8, badgeTone: "red" },
        { key: "finance", label: "Finance", href: "/finance-inbox", active: false, badgeCount: 3, badgeTone: "amber" },
      ]
    );

    // Single-workspace staff only get 1 entry so the switcher UI stays hidden
    assert.equal(
      buildWorkspaceSwitcher({
        canAccess: (href) => canAccessRoute("operation", href),
        badgeCounts: SAMPLE_BADGES,
        activeWorkspace: "operation",
      }).length,
      1
    );
    assert.equal(
      buildWorkspaceSwitcher({
        canAccess: (href) => canAccessRoute("finance", href),
        badgeCounts: SAMPLE_BADGES,
        activeWorkspace: "finance",
      }).length,
      1
    );
  });

  it("organizes Chairman navigation into collapsible groups inside each isolated workspace", () => {
    // 1. Admissions workspace: Inbox + Leads Management group + Reports group + Agent group
    const admEntries = buildForRole("chairman", "admissions");
    assert.deepEqual(
      admEntries.map((e) =>
        e.kind === "group"
          ? {
              kind: "group",
              id: e.id,
              label: e.label,
              children: e.children.map((c) => ({ label: c.label, href: c.href })),
            }
          : { kind: "link", id: e.id, label: e.label, href: e.href }
      ),
      [
        { kind: "link", id: "inbox-admission", label: "Inbox", href: "/" },
        {
          kind: "group",
          id: "leads-management",
          label: "Leads Management",
          children: [
            { label: "Auditions", href: "/auditions" },
            { label: "Pipeline", href: "/pipeline" },
            { label: "Leads", href: "/leads" },
            { label: "Follow-ups", href: "/follow-ups" },
          ],
        },
        {
          kind: "group",
          id: "reports",
          label: "Reports",
          children: [
            { label: "Admissions Report", href: "/reports" },
            { label: "Team KPIs", href: "/team-performance" },
          ],
        },
        {
          kind: "group",
          id: "agent",
          label: "Agent",
          children: [
            { label: "Overview", href: "/agent" },
            { label: "Leads", href: "/agent/leads" },
            { label: "Studio", href: "/agent/studio" },
            { label: "Follow-up", href: "/agent/follow-up" },
          ],
        },
      ]
    );
    assert.equal(admEntries[1].kind === "group" && admEntries[1].collapsedBadge?.count, 10);

    // 2. Operations workspace: Operation Inbox + Tasks (direct link) + Reports group
    const opEntries = buildForRole("chairman", "operation");
    assert.deepEqual(
      opEntries.map((e) =>
        e.kind === "group"
          ? {
              kind: "group",
              id: e.id,
              label: e.label,
              children: e.children.map((c) => ({ label: c.label, href: c.href })),
            }
          : { kind: "link", id: e.id, label: e.label, href: e.href }
      ),
      [
        { kind: "link", id: "inbox-operation", label: "Operation Inbox", href: "/operation-inbox" },
        { kind: "link", id: "tasks", label: "Tasks", href: "/tasks" },
        {
          kind: "group",
          id: "reports-operation",
          label: "Reports",
          children: [
            { label: "Operations Report", href: "/operations/reports" },
            { label: "Team KPIs", href: "/operations/team" },
          ],
        },
      ]
    );
    assert.equal(opEntries[1].kind === "link" && opEntries[1].badge?.count, 6);
    assert.equal(opEntries[1].kind === "link" && opEntries[1].badge?.tone, "red");
    assert.equal(
      resolveWorkspaceLandingHref({
        workspace: "operation",
        canAccess: (href) => canAccessRoute("chairman", href),
        lastRouteByWorkspace: { operation: "/operations" },
      }),
      "/operation-inbox"
    );

    // 3. Finance workspace: Finance Inbox + Payments + Reports group
    const finEntries = buildForRole("chairman", "finance");
    assert.deepEqual(
      finEntries.map((e) =>
        e.kind === "group"
          ? {
              kind: "group",
              id: e.id,
              label: e.label,
              children: e.children.map((c) => ({ label: c.label, href: c.href })),
            }
          : { kind: "link", id: e.id, label: e.label, href: e.href }
      ),
      [
        { kind: "link", id: "inbox-finance", label: "Finance Inbox", href: "/finance-inbox" },
        { kind: "link", id: "payments", label: "Payments", href: "/payments" },
        {
          kind: "group",
          id: "reports-finance",
          label: "Reports",
          children: [
            { label: "Finance Report", href: "/finance/reports" },
            { label: "Team KPIs", href: "/finance/team" },
          ],
        },
      ]
    );
  });

  it("collapses single-item groups cleanly and preserves multi-item dropdowns for staff roles", () => {
    // Admission Officer: Inbox + Leads Management group + Profile
    assert.deepEqual(
      buildForRole("admission_officer").map((e) =>
        e.kind === "group"
          ? { group: e.label, children: e.children.map((c) => c.label) }
          : { link: e.label, href: e.href }
      ),
      [
        { link: "Inbox", href: "/" },
        { group: "Leads Management", children: ["Auditions", "Pipeline", "Leads", "Follow-ups"] },
        { link: "Profile", href: "/profile" },
      ]
    );

    // Admission (Advanced) & Marketing: Inbox + Leads Management group + Reports group + Profile
    for (const role of ["admission_advanced", "marketing"]) {
      assert.deepEqual(
        buildForRole(role).map((e) =>
          e.kind === "group"
            ? { group: e.label, children: e.children.map((c) => c.label) }
            : { link: e.label, href: e.href }
        ),
        [
          { link: "Inbox", href: "/" },
          { group: "Leads Management", children: ["Auditions", "Pipeline", "Leads", "Follow-ups"] },
          { group: "Reports", children: ["Admissions Report", "Team KPIs"] },
          { link: "Profile", href: "/profile" },
        ]
      );
    }

    // Operation (default): Operation Inbox + Tasks + Profile
    assert.deepEqual(
      buildForRole("operation").map((e) => ({ kind: e.kind, label: e.label, href: e.kind === "link" ? e.href : null })),
      [
        { kind: "link", label: "Operation Inbox", href: "/operation-inbox" },
        { kind: "link", label: "Tasks", href: "/tasks" },
        { kind: "link", label: "Profile", href: "/profile" },
      ]
    );

    // Finance (default): single-item Reports collapses directly to Finance Report
    assert.deepEqual(
      buildForRole("finance").map((e) => ({ kind: e.kind, label: e.label, href: e.kind === "link" ? e.href : null })),
      [
        { kind: "link", label: "Finance Inbox", href: "/finance-inbox" },
        { kind: "link", label: "Payments", href: "/payments" },
        { kind: "link", label: "Finance Report", href: "/finance/reports" },
        { kind: "link", label: "Profile", href: "/profile" },
      ]
    );

    // Enrollment Director: single-item Leads Management collapses directly to Auditions
    assert.deepEqual(
      buildForRole("enrollment_director").map((e) => ({ kind: e.kind, label: e.label, href: e.kind === "link" ? e.href : null })),
      [
        { kind: "link", label: "Auditions", href: "/auditions" },
        { kind: "link", label: "Profile", href: "/profile" },
      ]
    );

    // Non-Chairman staff granted multiple department inboxes get one unified sidebar with a grouped Inbox dropdown
    const crossDeptOperationUser = {
      role: "operation",
      effectivePages: ["inbox_admissions", "inbox_operation", "tasks", "payments"],
    };
    const crossDeptEntries = buildSidebarNav({
      canAccess: (href) => canAccessRoute(crossDeptOperationUser, href),
      isChairman: false,
      badgeCounts: SAMPLE_BADGES,
      workspace: "operation",
    });
    assert.deepEqual(
      crossDeptEntries.map((e) =>
        e.kind === "group"
          ? {
              kind: "group",
              id: e.id,
              label: e.label,
              badgeCount: e.collapsedBadge?.count ?? 0,
              badgeTone: e.collapsedBadge?.tone,
              children: e.children.map((c) => ({ label: c.label, href: c.href })),
            }
          : { kind: "link", id: e.id, label: e.label, href: e.href }
      ),
      [
        {
          kind: "group",
          id: "inbox",
          label: "Inbox",
          badgeCount: 5,
          badgeTone: "banner",
          children: [
            { label: "Admission", href: "/" },
            { label: "Operation", href: "/operation-inbox" },
          ],
        },
        { kind: "link", id: "tasks", label: "Tasks", href: "/tasks" },
        { kind: "link", id: "payments", label: "Payments", href: "/payments" },
        { kind: "link", id: "profile", label: "Profile", href: "/profile" },
      ]
    );
  });

  it("auto-expands active groups while allowing manual collapse on the current route", () => {
    const admEntries = buildForRole("chairman", "admissions");
    const leadsGroup = admEntries.find((e) => e.kind === "group" && e.id === "leads-management");
    const agentGroup = admEntries.find((e) => e.kind === "group" && e.id === "agent");
    assert.ok(leadsGroup && leadsGroup.kind === "group");
    assert.ok(agentGroup && agentGroup.kind === "group");
    if (!leadsGroup || leadsGroup.kind !== "group" || !agentGroup || agentGroup.kind !== "group") return;

    assert.equal(isSidebarGroupActive(leadsGroup, "/pipeline"), true);
    assert.equal(isSidebarGroupActive(leadsGroup, "/"), false);
    assert.equal(isSidebarGroupActive(agentGroup, "/claude-leads"), true);

    let toggles = {};
    assert.equal(isSidebarGroupExpanded({ group: leadsGroup, pathname: "/pipeline", toggles }), true);
    assert.equal(isSidebarGroupExpanded({ group: leadsGroup, pathname: "/", toggles }), false);

    toggles = getNextSidebarGroupToggles({
      prev: toggles,
      groupId: leadsGroup.id,
      currentlyOpen: true,
      hasActiveChild: true,
      pathname: "/pipeline",
    });
    assert.equal(isSidebarGroupExpanded({ group: leadsGroup, pathname: "/pipeline", toggles }), false);
    assert.equal(isSidebarGroupExpanded({ group: leadsGroup, pathname: "/auditions", toggles }), true);
  });
});
