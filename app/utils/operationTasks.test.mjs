import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildStudentPickerOptions,
  canEditOperationTasksRole,
  computeOperationTaskSummary,
  filterAndSortOperationTasks,
  filterStudentPickerOptions,
  formatShortDueDate,
  getTaskDueDisplayMeta,
  groupTasksByStatus,
} from "./operationTasks.ts";

describe("operationTasks frontend helpers", () => {
  it("restricts task editing to Operations and Chairman roles", () => {
    assert.equal(canEditOperationTasksRole("operation"), true);
    assert.equal(canEditOperationTasksRole("chairman"), true);
    assert.equal(canEditOperationTasksRole("finance"), false);
    assert.equal(canEditOperationTasksRole("admission_officer"), false);
  });

  it("formats due-date labels and tones accurately for overdue, today, future, and done tasks", () => {
    const today = "2026-12-21";
    assert.equal(formatShortDueDate("2026-12-15"), "15-Dec");

    assert.deepEqual(
      getTaskDueDisplayMeta(
        { dueDate: "2026-12-19", status: "todo", isOverdue: true, daysOverdue: 2 },
        today
      ),
      { label: "Overdue 2d", tone: "overdue" }
    );
    assert.deepEqual(
      getTaskDueDisplayMeta(
        { dueDate: "2026-12-21", status: "in_progress", isOverdue: false, daysOverdue: 0 },
        today
      ),
      { label: "Due today", tone: "today" }
    );
    assert.deepEqual(
      getTaskDueDisplayMeta(
        { dueDate: "2026-12-25", status: "todo", isOverdue: false, daysOverdue: 0 },
        today
      ),
      { label: "25-Dec", tone: "normal" }
    );
    assert.deepEqual(
      getTaskDueDisplayMeta(
        { dueDate: "2026-12-12", status: "done", isOverdue: false, daysOverdue: 0 },
        today
      ),
      { label: "12-Dec", tone: "done" }
    );
  });

  it("groups board tasks cleanly into todo, in_progress, and done columns", () => {
    const grouped = groupTasksByStatus([
      { id: "1", status: "todo" },
      { id: "2", status: "in_progress" },
      { id: "3", status: "done" },
      { id: "4", status: "todo" },
    ]);
    assert.equal(grouped.todo.length, 2);
    assert.equal(grouped.in_progress.length, 1);
    assert.equal(grouped.done.length, 1);
  });

  it("merges School App students with linked Operation chats and searches by name, Arabic, phone, and campus", () => {
    const options = buildStudentPickerOptions({
      directoryStudents: [
        {
          studentId: "st_razan",
          studentName: "Razan Almas",
          instrument: "Violin",
          branchLocation: "Khobar | Ajdan walk",
        },
        {
          studentId: "st_ahmed",
          studentName: "أحمد علي",
          instrument: "Piano",
          branchLocation: "Riyadh Park",
        },
      ],
      summaryMap: {
        op_966504933991: {
          conversationId: "op_966504933991",
          entityType: "student",
          matchStatus: "auto_linked",
          studentIds: ["st_razan"],
          studentNames: ["Razan Almas"],
          overallStatus: "renewal_due",
          isFrozen: false,
          isPaused: false,
        },
      },
      operationConversations: [
        {
          id: "op_966504933991",
          name: "Razan Almas | Student",
          phone: "+966504933991",
          isGroup: false,
        },
      ],
    });

    assert.equal(options.length, 2);
    assert.equal(options[0].studentId, "st_razan");
    assert.equal(options[0].conversationId, "op_966504933991");
    assert.equal(options[0].overallStatus, "renewal_due");

    // Prefix match by name + campus token
    const byNameCampus = filterStudentPickerOptions(options, "razan khobar");
    assert.equal(byNameCampus.length, 1);
    assert.equal(byNameCampus[0].studentId, "st_razan");

    // Match by phone digits (including Arabic numerals)
    const byPhone = filterStudentPickerOptions(options, "٠٥٠٤٩٣٣٩٩١");
    assert.equal(byPhone.length, 1);
    assert.equal(byPhone[0].studentId, "st_razan");

    // Arabic hamza-insensitive match
    const byArabic = filterStudentPickerOptions(options, "احمد");
    assert.equal(byArabic.length, 1);
    assert.equal(byArabic[0].studentId, "st_ahmed");
  });

  it("filters, sorts, and summarizes tasks locally across views, due filters, and Arabic/Latin search", () => {
    const today = "2026-12-21";
    const base = {
      description: "",
      studentId: "",
      conversationId: "",
      conversationName: "",
      comments: [],
      commentCount: 0,
      createdBy: null,
      completedAt: null,
      completedBy: null,
      createdAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-20T10:00:00.000Z",
    };
    const tasks = [
      {
        ...base,
        id: "t1",
        title: "Collect overdue payment",
        assignee: { id: "u1", name: "Manal", role: "operation" },
        dueDate: "2026-12-19",
        isOverdue: true,
        daysOverdue: 2,
        priority: "high",
        status: "todo",
        campus: "Riyadh Park",
        studentName: "Khatija Mir",
      },
      {
        ...base,
        id: "t2",
        title: "Follow up",
        assignee: { id: "u2", name: "Hadeer", role: "operation" },
        dueDate: "2026-12-21",
        isOverdue: false,
        daysOverdue: 0,
        priority: "medium",
        status: "in_progress",
        campus: "Jeddah",
        studentName: "Masa Alahdab",
      },
      {
        ...base,
        id: "t3",
        title: "Renewal paid",
        assignee: { id: "u1", name: "Manal", role: "operation" },
        dueDate: "2026-12-10",
        isOverdue: false,
        daysOverdue: 0,
        priority: "low",
        status: "done",
        campus: "Riyadh Park",
        studentName: "Amalia Nair",
        completedAt: "2026-12-21T08:00:00.000Z",
      },
    ];

    const summary = computeOperationTaskSummary(tasks, { viewerUserId: "u1", todayKey: today });
    assert.equal(summary.openCount, 2);
    assert.equal(summary.myOpenCount, 1);
    assert.equal(summary.overdueCount, 1);
    assert.equal(summary.doneCount, 1);

    const mine = filterAndSortOperationTasks(tasks, {
      view: "mine",
      viewerUserId: "u1",
      todayKey: today,
    });
    assert.deepEqual(mine.map((t) => t.id), ["t1", "t3"]);

    const overdue = filterAndSortOperationTasks(tasks, {
      view: "overdue",
      todayKey: today,
    });
    assert.deepEqual(overdue.map((t) => t.id), ["t1"]);

    const bySearch = filterAndSortOperationTasks(tasks, {
      q: "masa jeddah",
      todayKey: today,
    });
    assert.deepEqual(bySearch.map((t) => t.id), ["t2"]);
  });
});
