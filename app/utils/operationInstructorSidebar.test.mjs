import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compareOperationRenewalUrgency,
  computeOperationRenewalCounts,
  filterInstructorRosterStudents,
  formatHistorySessionDate,
  formatInstructorSubtitle,
  formatShortSessionDate,
  getActiveInstructorReturnContext,
  getTrackProgressPercent,
  matchesOperationRenewalFilter,
  resolveInstructorSidebarTab,
  resolveStudentRowNames,
  resolveStudentSidebarTab,
  sanitizeInstructorSidebarViewState,
} from "./operationInstructorSidebar.ts";

describe("operationInstructorSidebar helpers", () => {
  it("defaults instructor sidebar tab to details and respects per-conversation overrides", () => {
    assert.equal(resolveInstructorSidebarTab({}, "op_123"), "details");
    assert.equal(resolveInstructorSidebarTab({ op_123: "students" }, "op_123"), "students");
    assert.equal(resolveInstructorSidebarTab({ op_123: "students" }, "op_456"), "details");
  });

  it("formats short dates, progress percentages, and subtitles safely", () => {
    assert.equal(formatShortSessionDate("2026-11-27T10:00:00.000Z"), "27-Nov");
    assert.equal(formatShortSessionDate(null), "");
    assert.equal(getTrackProgressPercent(3, 4), 75);
    assert.equal(getTrackProgressPercent(6, 4), 100);
    assert.equal(getTrackProgressPercent(0, 0), 0);
    assert.equal(
      formatInstructorSubtitle(["Piano"], ["In-Person", "Online Practice"]),
      "Piano · In-Person · Online Practice"
    );
  });

  it("filters instructor roster students by query, track, and status", () => {
    const students = [
      {
        studentId: "s1",
        studentName: "Khatija Mir",
        instrument: "Piano",
        branchLocation: "Riyadh Park",
        active: "active",
        isFrozen: false,
        isPaused: false,
        freezeEndDate: null,
        scheduledFreezeStartDate: null,
        hasActivePackage: false,
        status: "renewal_due",
        groupConversationId: "op_grp_1",
        directConversationId: "op_1",
        whatsappProfilePic: null,
        appProfilePicture: null,
        tracks: [
          {
            track: "in_person",
            label: "In-Person",
            source: "feedback",
            sessionNumber: 4,
            sessionTotal: 4,
            remaining: 0,
            unpaid: 0,
            status: "renewal_due",
            lastSessionDate: "2026-11-27T00:00:00.000Z",
            lastInstructorId: "i1",
            lastInstructorName: "Olha",
            feedbackCount: 4,
          },
        ],
      },
      {
        studentId: "s2",
        studentName: "Amalia Nair",
        instrument: "Violin",
        branchLocation: "Jeddah",
        active: "active",
        isFrozen: false,
        isPaused: false,
        freezeEndDate: null,
        scheduledFreezeStartDate: null,
        hasActivePackage: false,
        status: "active",
        groupConversationId: "op_grp_2",
        directConversationId: null,
        whatsappProfilePic: null,
        appProfilePicture: null,
        tracks: [
          {
            track: "practice",
            label: "Practice",
            source: "feedback",
            sessionNumber: 2,
            sessionTotal: 4,
            remaining: 2,
            unpaid: 0,
            status: "active",
            lastSessionDate: "2026-12-10T00:00:00.000Z",
            lastInstructorId: "i1",
            lastInstructorName: "Olha",
            feedbackCount: 2,
          },
        ],
      },
    ];

    assert.equal(
      filterInstructorRosterStudents({ students, query: "jeddah" }).length,
      1
    );
    assert.equal(
      filterInstructorRosterStudents({ students, trackFilter: "in_person" }).length,
      1
    );
    assert.equal(
      filterInstructorRosterStudents({ students, statusFilter: "renewal_due" })[0].studentId,
      "s1"
    );

    const motherNamed = resolveStudentRowNames({
      student: students[0],
      crmNameByConversationId: { op_1: "Mrs. Mir (Mom)" },
    });
    assert.equal(motherNamed.primaryName, "Mrs. Mir (Mom)");
    assert.equal(motherNamed.studentSubLabel, "Khatija Mir");

    const studentNamed = resolveStudentRowNames({
      student: students[0],
      crmNameByConversationId: { op_1: "Khatija Mir | Student" },
    });
    assert.equal(studentNamed.primaryName, "Khatija Mir | Student");
    assert.equal(studentNamed.studentSubLabel, null);
  });

  it("resolves active instructor return context and sanitizes preserved sidebar state", () => {
    const ctx = {
      instructorConvId: "op_misha",
      instructorDisplayName: "Misha | Instructor",
      studentConvId: "op_grace",
      previousFilter: "Mine",
      restoreOverlayPanel: true,
    };

    assert.deepEqual(getActiveInstructorReturnContext(ctx, "op_grace"), ctx);
    assert.equal(getActiveInstructorReturnContext(ctx, "op_other"), null);
    assert.equal(getActiveInstructorReturnContext(ctx, "op_misha"), null);
    assert.equal(getActiveInstructorReturnContext(null, "op_grace"), null);

    assert.deepEqual(
      sanitizeInstructorSidebarViewState({
        searchOpen: false,
        searchQuery: "Grace",
        trackFilter: "in_person",
        showPausedSection: true,
        scrollTop: 312.6,
      }),
      {
        searchOpen: true,
        searchQuery: "Grace",
        trackFilter: "in_person",
        showPausedSection: true,
        scrollTop: 313,
      }
    );
    assert.deepEqual(sanitizeInstructorSidebarViewState({ scrollTop: -20 }), {
      searchOpen: false,
      searchQuery: "",
      trackFilter: "all",
      showPausedSection: false,
      scrollTop: 0,
    });
  });

  it("counts, filters, and sorts Operation Renewals cleanly and defaults student sidebar tab to details", () => {
    assert.equal(resolveStudentSidebarTab({}, "op_st_1"), "details");
    assert.equal(resolveStudentSidebarTab({ op_st_1: "package" }, "op_st_1"), "package");
    assert.equal(formatHistorySessionDate("2026-11-20T10:00:00.000Z"), "Fri, 20-Nov-26");

    const summaryMap = {
      op_overdue_big: {
        conversationId: "op_overdue_big",
        entityType: "student",
        matchStatus: "auto_linked",
        studentIds: ["s1"],
        studentNames: ["Khatija"],
        overallStatus: "overdue",
        isFrozen: false,
        isPaused: false,
        unpaidSessions: 6,
        nearestRemaining: 0,
      },
      op_overdue_small: {
        conversationId: "op_overdue_small",
        entityType: "student",
        matchStatus: "auto_linked",
        studentIds: ["s2"],
        studentNames: ["Zainab"],
        overallStatus: "overdue",
        isFrozen: false,
        isPaused: false,
        unpaidSessions: 1,
        nearestRemaining: 0,
      },
      op_due_0: {
        conversationId: "op_due_0",
        entityType: "student",
        matchStatus: "auto_linked",
        studentIds: ["s3"],
        studentNames: ["Amira"],
        overallStatus: "renewal_due",
        isFrozen: false,
        isPaused: false,
        unpaidSessions: 0,
        nearestRemaining: 0,
      },
      op_due_1: {
        conversationId: "op_due_1",
        entityType: "student",
        matchStatus: "auto_linked",
        studentIds: ["s4"],
        studentNames: ["Chadi"],
        overallStatus: "renewal_due",
        isFrozen: false,
        isPaused: false,
        unpaidSessions: 0,
        nearestRemaining: 1,
      },
      op_frozen: {
        conversationId: "op_frozen",
        entityType: "student",
        matchStatus: "auto_linked",
        studentIds: ["s5"],
        studentNames: ["Lama"],
        overallStatus: "frozen",
        isFrozen: true,
        isPaused: false,
        unpaidSessions: 0,
        nearestRemaining: 2,
      },
      op_active: {
        conversationId: "op_active",
        entityType: "student",
        matchStatus: "auto_linked",
        studentIds: ["s6"],
        studentNames: ["Amalia"],
        overallStatus: "active",
        isFrozen: false,
        isPaused: false,
        unpaidSessions: 0,
        nearestRemaining: 3,
      },
    };

    const convs = [
      { id: "op_due_1", lastMessageAt: 500 },
      { id: "op_active", lastMessageAt: 600 },
      { id: "op_overdue_small", lastMessageAt: 400 },
      { id: "op_frozen", lastMessageAt: 300 },
      { id: "op_due_0", lastMessageAt: 200 },
      { id: "op_overdue_big", lastMessageAt: 100 },
      { id: "op_archived_overdue", isArchived: true, lastMessageAt: 900 },
    ];

    const counts = computeOperationRenewalCounts(convs, summaryMap);
    assert.deepEqual(counts, { total: 4, overdue: 2, renewalDue: 2, frozen: 1 });

    assert.equal(matchesOperationRenewalFilter(summaryMap.op_overdue_big, "all"), true);
    assert.equal(matchesOperationRenewalFilter(summaryMap.op_due_1, "all"), true);
    assert.equal(matchesOperationRenewalFilter(summaryMap.op_frozen, "all"), false);
    assert.equal(matchesOperationRenewalFilter(summaryMap.op_frozen, "frozen"), true);
    assert.equal(matchesOperationRenewalFilter(summaryMap.op_active, "all"), false);

    const sortedRenewals = convs
      .filter((c) => matchesOperationRenewalFilter(summaryMap[c.id], "all"))
      .sort((a, b) => compareOperationRenewalUrgency(a, b, summaryMap))
      .map((c) => c.id);
    assert.deepEqual(sortedRenewals, [
      "op_overdue_big",
      "op_overdue_small",
      "op_due_0",
      "op_due_1",
    ]);
  });
});
