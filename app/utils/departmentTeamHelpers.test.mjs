import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFinanceTimelineEvents,
  buildOperationTimelineEvents,
  filterDepartmentPayments,
  filterDepartmentTasks,
  filterDepartmentTimeline,
  formatCompactSar,
  groupDepartmentEventsByDay,
} from "./departmentTeamHelpers.ts";

const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);

describe("departmentTeamHelpers", () => {
  it("builds Operations timeline strictly without SAR/currency fields and deduplicates outgoing messages", () => {
    const events = buildOperationTimelineEvents({
      conversations: [
        {
          id: "op_1",
          name: "Danny (Grade 3)",
          phone: "+966500000001",
          agent: "Kholoud",
          channel: "WA",
          isGroup: true,
          status: "Open",
          pipeline: "direct",
          source: "direct",
          activityLog: [
            {
              id: "a1",
              type: "message_sent",
              actor: "Kholoud",
              summary: "Sent message",
              detail: "Session confirmed for Sunday",
              timestamp: T0,
            },
          ],
          messages: [
            {
              id: "m1",
              isIncoming: false,
              senderName: "Kholoud",
              text: "Session confirmed for Sunday",
              time: "12:00 PM",
              timestamp: T0 + 500,
            },
          ],
        },
      ],
      tasks: [
        {
          id: "t1",
          title: "Confirm studio room",
          description: "Check Piano Room 2",
          assignee: { id: "u1", name: "Kholoud", role: "operation" },
          dueDate: "2026-12-24",
          isOverdue: false,
          daysOverdue: 0,
          priority: "high",
          status: "done",
          campus: "Riyadh",
          studentId: "s1",
          studentName: "Danny",
          conversationId: "op_1",
          conversationName: "Danny (Grade 3)",
          comments: [],
          commentCount: 0,
          createdBy: { id: "u2", name: "Hadeer", role: "operation" },
          completedAt: new Date(T0 + 60_000).toISOString(),
          completedBy: { id: "u1", name: "Kholoud", role: "operation" },
          createdAt: new Date(T0 - 60_000).toISOString(),
          updatedAt: new Date(T0 + 60_000).toISOString(),
        },
      ],
    });

    assert.equal(events.length, 3);
    assert.deepEqual(
      events.map((e) => e.kind),
      ["task_completed", "message_sent", "task_created"]
    );
    assert.equal(JSON.stringify(events).includes("SAR"), false);

    const onlyKholoud = filterDepartmentTimeline({
      events,
      selectedAgentName: "Kholoud",
      selectedAgentId: "u1",
    });
    assert.equal(onlyKholoud.length, 2);
  });

  it("builds Finance timeline with verification turnaround and filters payments by reviewer & status", () => {
    const payments = [
      {
        id: "p1",
        studentId: "s1",
        studentName: "Sara Ali",
        campus: "Riyadh",
        instrument: "Piano",
        conversationId: "fin_1",
        conversationName: "Sara Ali",
        groupConversationId: null,
        directConversationId: "fin_1",
        amountSar: 2400,
        cycleLabel: "Dec 2026",
        tracks: [],
        paymentMethod: "bank_transfer",
        receiptUrl: null,
        receiptFileName: "",
        receiptMimeType: "",
        submittedReference: "REF-1",
        operationNote: "",
        status: "paid",
        requestedBy: { id: "op1", name: "Hadeer", role: "operation" },
        requestedAt: new Date(T0 - 1_800_000).toISOString(),
        reviewedBy: { id: "fin1", name: "Mina", role: "finance" },
        reviewedAt: new Date(T0).toISOString(),
        financeReference: "BNK-99",
        paidDate: new Date(T0).toISOString(),
        financeNote: "Verified on bank portal",
      },
      {
        id: "p2",
        studentId: "s2",
        studentName: "Omar Hassan",
        campus: "Jeddah",
        instrument: "Guitar",
        conversationId: "fin_2",
        conversationName: "Omar Hassan",
        groupConversationId: null,
        directConversationId: "fin_2",
        amountSar: 1800,
        cycleLabel: "Dec 2026",
        tracks: [],
        paymentMethod: "card_mada",
        receiptUrl: null,
        receiptFileName: "",
        receiptMimeType: "",
        submittedReference: "",
        operationNote: "Receipt attached",
        status: "pending",
        requestedBy: { id: "op1", name: "Hadeer", role: "operation" },
        requestedAt: new Date(T0 + 120_000).toISOString(),
        reviewedBy: null,
        reviewedAt: null,
        financeReference: "",
        paidDate: null,
        financeNote: "",
      },
    ];

    const events = buildFinanceTimelineEvents({ conversations: [], payments });
    assert.equal(events.length, 2);
    assert.equal(events[0].kind, "payment_submitted");
    assert.equal(events[1].kind, "payment_paid");
    assert.match(events[1].summary || "", /2,400 SAR/);
    assert.match(events[1].summary || "", /Turnaround 30m/);

    const minaPayments = filterDepartmentPayments({
      payments,
      selectedAgentName: "Mina",
      selectedAgentId: "fin1",
    });
    assert.equal(minaPayments.length, 1);
    assert.equal(minaPayments[0].id, "p1");

    const allPendingFirst = filterDepartmentPayments({ payments });
    assert.equal(allPendingFirst[0].status, "pending");
  });

  it("sorts overdue tasks first, groups events by calendar day, and formats compact SAR", () => {
    const tasks = [
      {
        id: "t_done",
        title: "Done task",
        description: "",
        assignee: { id: "u1", name: "Kholoud", role: "operation" },
        dueDate: null,
        isOverdue: false,
        daysOverdue: 0,
        priority: "low",
        status: "done",
        campus: "Riyadh",
        studentId: "",
        studentName: "",
        conversationId: "",
        conversationName: "",
        comments: [],
        commentCount: 0,
        createdBy: null,
        completedAt: new Date(T0).toISOString(),
        completedBy: null,
        createdAt: new Date(T0 - 10_000).toISOString(),
        updatedAt: new Date(T0).toISOString(),
      },
      {
        id: "t_over",
        title: "Overdue follow-up",
        description: "",
        assignee: { id: "u1", name: "Kholoud", role: "operation" },
        dueDate: "2026-12-20",
        isOverdue: true,
        daysOverdue: 4,
        priority: "high",
        status: "todo",
        campus: "Riyadh",
        studentId: "",
        studentName: "",
        conversationId: "",
        conversationName: "",
        comments: [],
        commentCount: 0,
        createdBy: null,
        completedAt: null,
        completedBy: null,
        createdAt: new Date(T0 - 500_000).toISOString(),
        updatedAt: new Date(T0 - 500_000).toISOString(),
      },
    ];

    const sorted = filterDepartmentTasks({ tasks });
    assert.equal(sorted[0].id, "t_over");
    assert.equal(sorted[1].id, "t_done");

    const todayStart = new Date(2026, 11, 24, 0, 0, 0, 0).getTime();
    const groups = groupDepartmentEventsByDay(
      [
        {
          id: "e1",
          kind: "task_completed",
          timestamp: todayStart + 3_600_000,
          actor: "Kholoud",
          actionPhrase: "completed task",
          subjectName: "A",
          channel: "Task",
          searchableText: "a",
        },
        {
          id: "e2",
          kind: "task_created",
          timestamp: todayStart - 3_600_000,
          actor: "Kholoud",
          actionPhrase: "created task",
          subjectName: "B",
          channel: "Task",
          searchableText: "b",
        },
      ],
      todayStart
    );
    assert.deepEqual(
      groups.map((g) => g.label),
      ["Today", "Yesterday"]
    );
    assert.equal(formatCompactSar(57200), "57.2k SAR");
    assert.equal(formatCompactSar(4200), "4,200 SAR");
  });
});
