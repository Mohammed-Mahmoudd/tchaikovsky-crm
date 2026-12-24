import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIGURABLE_PAGE_KEYS,
  ROLE_OPTIONS,
  TEAM_ACTIVITY_GROUP_OPTIONS,
  canAccessConversationInboxData,
  canAccessInbox,
  canAccessRoute,
  canManageLabelScopeRole,
  canManageTeamRole,
  canViewDirectorLeadInfoSidebarRole,
  formatRoleLabel,
  getDefaultRouteForRole,
  getDefaultRouteForUser,
  getEffectivePagesForUser,
  getRoleDisplayName,
  getTeamActivityGroupForRole,
  hasPageAccess,
  isAdmissionRole,
  isAssignableForInbox,
  isAssignableRole,
  isDirectorOrChairmanRole,
  isFinanceRole,
  isOperationRole,
  isReadOnlyRole,
  matchesTeamActivityGroup,
  normalizeRole,
  normalizeTeamActivityGroup,
  organizeTeamMembersByRole,
  reconcileMemberPatchResponse,
  resolveEffectivePages,
} from "./roles.ts";

describe("CRM roles & permissions", () => {
  it("normalizes and formats Admission (Advanced) consistently", () => {
    assert.equal(normalizeRole("admission_advanced"), "admission_advanced");
    assert.equal(normalizeRole("Admission (Advanced)"), "admission_advanced");
    assert.equal(getRoleDisplayName("admission_advanced"), "Admission (Advanced)");
    assert.equal(formatRoleLabel("admission_advanced"), "Admission (Advanced)");
    assert.equal(formatRoleLabel("custom_role"), "custom role");
    assert.equal(
      ROLE_OPTIONS.some((opt) => opt.value === "admission_advanced" && opt.label === "Admission (Advanced)"),
      true
    );
  });

  it("grants Admission (Advanced) reports and team-performance access plus all admission routes", () => {
    const admissionRoutes = ["/", "/pipeline", "/leads", "/auditions", "/follow-ups", "/profile", "/settings"];
    for (const route of admissionRoutes) {
      assert.equal(canAccessRoute("admission_officer", route), true, `admission_officer should access ${route}`);
      assert.equal(canAccessRoute("admission_advanced", route), true, `admission_advanced should access ${route}`);
    }

    assert.equal(canAccessRoute("admission_officer", "/reports"), false);
    assert.equal(canAccessRoute("admission_officer", "/team-performance"), false);

    assert.equal(canAccessRoute("admission_advanced", "/reports"), true);
    assert.equal(canAccessRoute("admission_advanced", "/team-performance"), true);
    assert.equal(getDefaultRouteForRole("admission_advanced"), "/");
  });

  it("keeps Admission (Advanced) non-readonly, assignable, and with standard admission assignment scope", () => {
    assert.equal(isReadOnlyRole("admission_advanced"), false);
    assert.equal(canManageTeamRole("admission_advanced"), false);
    assert.equal(isDirectorOrChairmanRole("admission_advanced"), false);
    assert.equal(isAdmissionRole("admission_advanced"), true);
    assert.equal(isAssignableRole("admission_advanced"), true);

    assert.equal(isAdmissionRole(undefined), false);
    assert.equal(isDirectorOrChairmanRole(undefined), false);
    assert.equal(isAssignableRole("marketing"), false);
    assert.equal(isAssignableRole("finance"), false);
    assert.equal(isDirectorOrChairmanRole("enrollment_director"), true);
    assert.equal(isDirectorOrChairmanRole("chairman"), true);
  });

  it("organizes Settings team members into Chairman, Admissions, and Other Roles with deactivated accounts at the end of their own role", () => {
    const sample = [
      { id: "1", name: "Ziad", email: "ziad@school.com", role: "marketing", active: true },
      { id: "2", name: "Nour", email: "nour@school.com", role: "admission_officer", active: true },
      { id: "3", name: "Old Admin", email: "old@school.com", role: "chairman", active: false },
      { id: "4", name: "Adham", email: "adham@school.com", role: "owner", active: true },
      { id: "5", name: "Mina", email: "mina@school.com", role: "finance", active: true },
      { id: "6", name: "Yara", email: "yara@school.com", role: "admission_advanced", active: true },
      { id: "7", name: "Ali", email: "ali@school.com", role: "agent", active: true },
      { id: "8", name: "Dina", email: "dina@school.com", role: "enrollment_director", active: true },
      { id: "9", name: "Old Agent", email: "oldagent@school.com", role: "admission_officer", active: false },
      { id: "10", name: "Old Finance", email: "oldfin@school.com", role: "finance", active: false },
    ];

    const groups = organizeTeamMembersByRole(sample);
    assert.deepEqual(
      groups.map((g) => ({ key: g.key, label: g.label, names: g.members.map((m) => m.name) })),
      [
        { key: "chairman", label: "Chairman", names: ["Adham", "Old Admin"] },
        { key: "admissions", label: "Admissions", names: ["Yara", "Ali", "Nour", "Old Agent"] },
        { key: "other", label: "Other Roles", names: ["Dina", "Mina", "Ziad", "Old Finance"] },
      ]
    );
  });

  it("omits empty groups when organizing team members", () => {
    const groups = organizeTeamMembersByRole([
      { id: "1", name: "Adham", email: "adham@school.com", role: "chairman", active: true },
    ]);
    assert.deepEqual(groups.map((g) => g.key), ["chairman"]);
  });

  it("restricts /agent/* and /claude-leads strictly to Chairman and legacy Manager/Owner aliases", () => {
    const agentPaths = [
      "/agent",
      "/agent/activity",
      "/agent/skills",
      "/agent/sandbox",
      "/agent/leads",
      "/agent/studio",
      "/claude-leads",
    ];
    for (const path of agentPaths) {
      assert.equal(canAccessRoute("chairman", path), true, `chairman should access ${path}`);
      assert.equal(canAccessRoute("manager", path), true, `manager should access ${path}`);
      assert.equal(canAccessRoute("owner", path), true, `owner should access ${path}`);

      for (const role of ["marketing", "admission_advanced", "admission_officer", "enrollment_director", "finance", "operation"]) {
        assert.equal(canAccessRoute(role, path), false, `${role} should not access ${path}`);
      }
    }
  });

  it("isolates Operation role to /operation-inbox, /profile, and /settings while letting Chairman access both inboxes", () => {
    assert.equal(normalizeRole("Operation"), "operation");
    assert.equal(getRoleDisplayName("operation"), "Operation");
    assert.equal(formatRoleLabel("Operations"), "Operation");
    assert.equal(isOperationRole("operation"), true);
    assert.equal(isOperationRole("chairman"), false);
    assert.equal(getDefaultRouteForRole("operation"), "/operation-inbox");

    assert.equal(canAccessRoute("operation", "/operation-inbox"), true);
    assert.equal(canAccessRoute("operation", "/profile"), true);
    assert.equal(canAccessRoute("operation", "/settings"), true);
    for (const forbidden of ["/", "/leads", "/pipeline", "/auditions", "/follow-ups", "/reports", "/team-performance", "/claude-leads"]) {
      assert.equal(canAccessRoute("operation", forbidden), false, `operation must not access ${forbidden}`);
    }

    for (const role of ["admission_officer", "admission_advanced", "marketing", "finance", "enrollment_director"]) {
      assert.equal(canAccessRoute(role, "/operation-inbox"), false, `${role} must not access /operation-inbox`);
    }
    assert.equal(canAccessRoute("chairman", "/operation-inbox"), true);
    assert.equal(canAccessRoute("chairman", "/"), true);

    assert.equal(canAccessInbox("operation", "operation"), true);
    assert.equal(canAccessInbox("operation", "admissions"), false);
    assert.equal(canAccessInbox("chairman", "operation"), true);
    assert.equal(canAccessInbox("chairman", "admissions"), true);
    assert.equal(canAccessInbox("admission_officer", "operation"), false);

    assert.equal(isAssignableForInbox("operation", "operation"), true);
    assert.equal(isAssignableForInbox("chairman", "operation"), true);
    assert.equal(isAssignableForInbox("operation", "admissions"), false);
    assert.equal(isAssignableForInbox("admission_officer", "operation"), false);

    const withOpGroups = organizeTeamMembersByRole([
      { id: "1", name: "Sara", email: "s@school.com", role: "operation", active: true },
      { id: "2", name: "Adham", email: "a@school.com", role: "chairman", active: true },
    ]);
    assert.deepEqual(
      withOpGroups.map((g) => g.key),
      ["chairman", "operation"]
    );
  });

  it("isolates Finance role to /finance-inbox, /payments, /finance/reports while blocking Admissions pipeline and Operation inbox", () => {
    assert.equal(isFinanceRole("finance"), true);
    assert.equal(isFinanceRole("analyst"), true);
    assert.equal(isFinanceRole("operation"), false);
    assert.equal(getDefaultRouteForRole("finance"), "/finance-inbox");

    assert.equal(canAccessRoute("finance", "/finance-inbox"), true);
    assert.equal(canAccessRoute("finance", "/payments"), true);
    assert.equal(canAccessRoute("finance", "/finance/reports"), true);
    assert.equal(canAccessRoute("finance", "/settings"), true);
    assert.equal(canAccessRoute("finance", "/profile"), true);
    for (const forbidden of ["/", "/operation-inbox", "/operations/reports", "/operations/team", "/tasks", "/pipeline", "/leads", "/auditions", "/follow-ups", "/reports", "/team-performance", "/finance/team", "/agent"]) {
      assert.equal(canAccessRoute("finance", forbidden), false, `finance must not access ${forbidden}`);
    }

    for (const role of ["admission_officer", "admission_advanced", "marketing", "operation", "enrollment_director"]) {
      assert.equal(canAccessRoute(role, "/finance-inbox"), false, `${role} must not access /finance-inbox`);
      assert.equal(canAccessRoute(role, "/finance/reports"), false, `${role} must not access /finance/reports`);
    }
    assert.equal(canAccessRoute("chairman", "/finance-inbox"), true);
    assert.equal(canAccessRoute("chairman", "/finance/reports"), true);
    assert.equal(canAccessRoute("chairman", "/finance/team"), true);
    assert.equal(canAccessRoute("chairman", "/operations/reports"), true);
    assert.equal(canAccessRoute("chairman", "/operations/team"), true);

    assert.equal(canAccessInbox("finance", "finance"), true);
    assert.equal(canAccessInbox("finance", "admissions"), false);
    assert.equal(canAccessInbox("finance", "operation"), false);
    assert.equal(canAccessInbox("chairman", "finance"), true);

    assert.equal(canAccessConversationInboxData("finance", "finance"), true);
    assert.equal(canAccessConversationInboxData("finance", "admissions"), false);
    assert.equal(canAccessConversationInboxData("finance", "operation"), false);

    assert.equal(isAssignableForInbox("finance", "finance"), true);
    assert.equal(isAssignableForInbox("chairman", "finance"), true);
    assert.equal(isAssignableForInbox("operation", "finance"), false);
    assert.equal(isAssignableForInbox("admission_officer", "finance"), false);

    // Finance must never receive Admissions Report (/reports) even if present in stored overrides
    const financeWithLegacyReports = {
      role: "finance",
      effectivePages: ["inbox_finance", "payments", "reports"],
      allowedPages: ["inbox_finance", "payments", "reports"],
    };
    assert.deepEqual(getEffectivePagesForUser(financeWithLegacyReports), ["inbox_finance", "payments"]);
    assert.equal(canAccessRoute(financeWithLegacyReports, "/reports"), false);
    assert.deepEqual(
      resolveEffectivePages("finance", ["inbox_finance", "reports"], { finance: ["inbox_finance", "reports"] }),
      ["inbox_finance"]
    );
  });

  it("reconciles team-member PATCH responses and detects silent server role rejections", () => {
    const prev = {
      id: "u1",
      name: "Sara",
      email: "s@school.com",
      role: "admission_officer",
      active: true,
    };

    const okResult = reconcileMemberPatchResponse({
      previousMember: prev,
      requestedRole: "operation",
      resOk: true,
      payload: {
        success: true,
        user: { id: "u1", name: "Sara", email: "s@school.com", role: "operation", active: true },
      },
    });
    assert.equal(okResult.ok, true);
    assert.equal(okResult.member.role, "operation");

    // Server returned success: true but kept old role (e.g. stale backend)
    const staleBackendResult = reconcileMemberPatchResponse({
      previousMember: prev,
      requestedRole: "operation",
      resOk: true,
      payload: {
        success: true,
        user: { id: "u1", name: "Sara", email: "s@school.com", role: "admission_officer", active: true },
      },
    });
    assert.equal(staleBackendResult.ok, false);
    assert.equal(staleBackendResult.member.role, "admission_officer");
    if (!staleBackendResult.ok) {
      assert.match(staleBackendResult.error, /Operation/);
    }

    // HTTP error reverts to previousMember
    const errorResult = reconcileMemberPatchResponse({
      previousMember: prev,
      requestedRole: "operation",
      resOk: false,
      payload: { success: false, error: "Unsupported role" },
    });
    assert.equal(errorResult.ok, false);
    assert.equal(errorResult.member.role, "admission_officer");
  });

  it("enables the Auditions Lead Info sidebar trigger strictly for Enrollment Director", () => {
    assert.equal(canViewDirectorLeadInfoSidebarRole("enrollment_director"), true);
    for (const otherRole of [
      "chairman",
      "admission_officer",
      "admission_advanced",
      "marketing",
      "finance",
      "operation",
      undefined,
    ]) {
      assert.equal(
        canViewDirectorLeadInfoSidebarRole(otherRole),
        false,
        `${String(otherRole)} should not see Enrollment Director Lead Info sidebar`
      );
    }
  });

  it("isolates label catalog management permissions between Finance and default scopes", () => {
    assert.equal(canManageLabelScopeRole("chairman", "default"), true);
    assert.equal(canManageLabelScopeRole("chairman", "finance"), true);

    assert.equal(canManageLabelScopeRole("finance", "finance"), true);
    assert.equal(canManageLabelScopeRole("finance", "default"), false);

    assert.equal(canManageLabelScopeRole("operation", "default"), true);
    assert.equal(canManageLabelScopeRole("operation", "finance"), false);

    assert.equal(canManageLabelScopeRole("admission_officer", "default"), true);
    assert.equal(canManageLabelScopeRole("admission_officer", "finance"), false);

    assert.equal(canManageLabelScopeRole("marketing", "default"), false);
    assert.equal(canManageLabelScopeRole("marketing", "finance"), false);
  });

  it("applies custom per-user effectivePages while preserving Chairman full access and AI Agent isolation", () => {
    // Chairman always keeps all pages + AI Agent regardless of overrides
    const chairman = { role: "chairman", allowedPages: ["leads"], effectivePages: ["leads"] };
    assert.deepEqual(getEffectivePagesForUser(chairman), CONFIGURABLE_PAGE_KEYS);
    assert.equal(canAccessRoute(chairman, "/agent"), true);
    assert.equal(canAccessRoute(chairman, "/finance-inbox"), true);
    assert.equal(getDefaultRouteForUser(chairman), "/");

    // Operation user granted custom access to Reports, Team Activities, and Finance Inbox
    const customOp = {
      role: "operation",
      allowedPages: ["inbox_operation", "inbox_finance", "reports", "team_activities"],
      effectivePages: ["inbox_operation", "inbox_finance", "reports", "team_activities"],
    };
    assert.equal(canAccessRoute(customOp, "/operation-inbox"), true);
    assert.equal(canAccessRoute(customOp, "/finance-inbox"), true);
    assert.equal(canAccessRoute(customOp, "/reports"), true);
    assert.equal(canAccessRoute(customOp, "/team-performance"), true);
    assert.equal(canAccessRoute(customOp, "/"), false);
    assert.equal(canAccessRoute(customOp, "/agent"), false);
    assert.equal(hasPageAccess(customOp, "agent"), false);
    assert.equal(canAccessInbox(customOp, "finance"), true);
    assert.equal(canAccessConversationInboxData(customOp, "admissions"), true);
    assert.equal(canManageLabelScopeRole(customOp, "finance"), true);

    // Admission Officer whose inbox_admissions was revoked falls back to first allowed page cleanly (no redirect loop)
    const restrictedOfficer = {
      role: "admission_officer",
      allowedPages: ["leads", "follow_ups"],
      effectivePages: ["leads", "follow_ups"],
    };
    assert.equal(canAccessRoute(restrictedOfficer, "/"), false);
    assert.equal(canAccessRoute(restrictedOfficer, "/leads"), true);
    assert.equal(canAccessRoute(restrictedOfficer, "/follow-ups"), true);
    assert.equal(getDefaultRouteForUser(restrictedOfficer), "/leads");

    // Precedence: user override > role policy > system default
    assert.deepEqual(
      resolveEffectivePages("operation", null, { operation: ["inbox_operation", "operations_reports"] }),
      ["inbox_operation", "operations_reports"]
    );
    assert.deepEqual(
      resolveEffectivePages("operation", ["inbox_operation", "operations_team"], { operation: ["inbox_operation", "operations_reports"] }),
      ["inbox_operation", "operations_team"]
    );
  });

  it("reconciles allowedPages and effectivePages from PATCH responses", () => {
    const prev = {
      id: "u1",
      name: "Sara",
      email: "s@school.com",
      role: "admission_officer",
      allowedPages: null,
      effectivePages: ["inbox_admissions"],
      active: true,
    };

    const customRes = reconcileMemberPatchResponse({
      previousMember: prev,
      requestedRole: "admission_officer",
      resOk: true,
      payload: {
        success: true,
        user: {
          id: "u1",
          name: "Sara",
          email: "s@school.com",
          role: "admission_officer",
          allowedPages: ["inbox_admissions", "reports"],
          effectivePages: ["inbox_admissions", "reports"],
          active: true,
        },
      },
    });
    assert.equal(customRes.ok, true);
    assert.deepEqual(customRes.member.allowedPages, ["inbox_admissions", "reports"]);
    assert.deepEqual(customRes.member.effectivePages, ["inbox_admissions", "reports"]);

    // Promoting to chairman clears allowedPages and grants full effectivePages
    const chairRes = reconcileMemberPatchResponse({
      previousMember: customRes.member,
      requestedRole: "chairman",
      resOk: true,
      payload: {
        success: true,
        user: {
          id: "u1",
          name: "Sara",
          email: "s@school.com",
          role: "chairman",
          allowedPages: null,
          effectivePages: [...CONFIGURABLE_PAGE_KEYS],
          active: true,
        },
      },
    });
    assert.equal(chairRes.ok, true);
    assert.equal(chairRes.member.allowedPages, null);
    assert.deepEqual(chairRes.member.effectivePages, CONFIGURABLE_PAGE_KEYS);
  });

  it("partitions staff into Admissions, Operations, Finance, and Other Roles for Team KPIs", () => {
    assert.deepEqual(
      TEAM_ACTIVITY_GROUP_OPTIONS.map((o) => o.id),
      ["admissions", "operation", "finance", "other"]
    );

    assert.equal(getTeamActivityGroupForRole("chairman"), "admissions");
    assert.equal(getTeamActivityGroupForRole("owner"), "admissions");
    assert.equal(getTeamActivityGroupForRole("admission_officer"), "admissions");
    assert.equal(getTeamActivityGroupForRole("admission_advanced"), "admissions");
    assert.equal(getTeamActivityGroupForRole("agent"), "admissions");

    assert.equal(getTeamActivityGroupForRole("operation"), "operation");
    assert.equal(getTeamActivityGroupForRole("ops"), "operation");

    assert.equal(getTeamActivityGroupForRole("finance"), "finance");
    assert.equal(getTeamActivityGroupForRole("analyst"), "finance");

    assert.equal(getTeamActivityGroupForRole("enrollment_director"), "other");
    assert.equal(getTeamActivityGroupForRole("marketing"), "other");

    assert.equal(matchesTeamActivityGroup("chairman", "admissions"), true);
    assert.equal(matchesTeamActivityGroup("operation", "admissions"), false);
    assert.equal(matchesTeamActivityGroup("operation", "operation"), true);
    assert.equal(matchesTeamActivityGroup("finance", "finance"), true);
    assert.equal(matchesTeamActivityGroup("finance", "other"), false);

    assert.equal(normalizeTeamActivityGroup(undefined), "admissions");
    assert.equal(normalizeTeamActivityGroup("operation"), "operation");
    assert.equal(normalizeTeamActivityGroup("finance"), "finance");
    assert.equal(normalizeTeamActivityGroup("director"), "other");
  });
});

