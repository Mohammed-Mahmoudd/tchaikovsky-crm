import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCampusPaymentBreakdown,
  buildDefaultCycleLabel,
  buildMethodPaymentBreakdown,
  buildPaymentsCsv,
  canReviewPaymentVerificationRole,
  canSubmitPaymentVerificationRole,
  extractRecentReceiptCandidates,
  filterDueStudents,
  filterPaymentVerifications,
  formatPaidTimelineText,
  formatSarAmount,
  getStudentPaymentActionMeta,
  interleaveTimelinePayments,
  studentNeedsPackageRecharge,
  summarizePaymentVerifications,
} from "./paymentVerifications.ts";

describe("paymentVerifications frontend helpers", () => {
  it("enforces Operations submit vs Finance confirm role gates cleanly", () => {
    assert.equal(canSubmitPaymentVerificationRole("operation"), true);
    assert.equal(canSubmitPaymentVerificationRole("chairman"), true);
    assert.equal(canSubmitPaymentVerificationRole("finance"), false);
    assert.equal(canSubmitPaymentVerificationRole("admission_officer"), false);

    assert.equal(canReviewPaymentVerificationRole("finance"), true);
    assert.equal(canReviewPaymentVerificationRole("chairman"), true);
    assert.equal(canReviewPaymentVerificationRole("operation"), false);
    assert.equal(canReviewPaymentVerificationRole("admission_officer"), false);
  });

  it("formats SAR amounts, Paid timeline strings, and smart cycle labels", () => {
    assert.equal(formatSarAmount(2200), "2,200 SAR");
    assert.equal(
      formatPaidTimelineText({
        id: "pv_1",
        studentId: "st_1",
        studentName: "Khatija Mir",
        campus: "Riyadh Park",
        instrument: "Piano",
        conversationId: "op_1",
        conversationName: "Khatija Mir",
        groupConversationId: null,
        directConversationId: "op_1",
        amountSar: 2200,
        cycleLabel: "Renewal",
        tracks: ["in_person"],
        paymentMethod: "bank_transfer",
        receiptUrl: null,
        receiptFileName: "",
        receiptMimeType: "",
        submittedReference: "",
        operationNote: "",
        status: "paid",
        requestedBy: null,
        requestedAt: "2026-12-03T10:00:00.000Z",
        reviewedBy: null,
        reviewedAt: "2026-12-03T12:00:00.000Z",
        financeReference: "#48213",
        paidDate: "2026-12-03T00:00:00.000Z",
        financeNote: "",
      }),
      "Paid · 2,200 SAR · 03-Dec-2026 · Ref #48213"
    );

    const cycle = buildDefaultCycleLabel({
      studentId: "st_1",
      studentName: "Khatija Mir",
      instrument: "Piano",
      branchLocation: "Riyadh Park",
      active: "active",
      status: "approved",
      hasActivePackage: false,
      activePackageName: "",
      activePackageMembershipType: "",
      activePackageEndDate: null,
      isFrozen: false,
      isPaused: false,
      freezeStartDate: null,
      freezeEndDate: null,
      scheduledFreezeStartDate: null,
      scheduledFreezeEndDate: null,
      overallStatus: "overdue",
      tracks: {
        in_person: {
          track: "in_person",
          label: "In-Person",
          source: "feedback",
          sessionNumber: 5,
          sessionTotal: 4,
          remaining: 0,
          unpaid: 1,
          status: "overdue",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "Olha",
          feedbackCount: 5,
        },
        practice: {
          track: "practice",
          label: "Practice",
          source: "none",
          sessionNumber: 0,
          sessionTotal: 0,
          remaining: 0,
          unpaid: 0,
          status: "no_sessions",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: 0,
        },
        theory: {
          track: "theory",
          label: "Theory",
          source: "none",
          sessionNumber: 0,
          sessionTotal: 0,
          remaining: 0,
          unpaid: 0,
          status: "no_sessions",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: 0,
        },
      },
    });
    assert.equal(cycle, "Overdue settlement · In-Person (4)");
  });

  it("extracts recent image and PDF receipt candidates from chat messages newest-first", () => {
    const candidates = extractRecentReceiptCandidates([
      {
        id: "m1",
        timestamp: 1000,
        attachments: [{ type: "audio", url: "/api/messages/media/voice.ogg", mimeType: "audio/ogg" }],
      },
      {
        id: "m2",
        timestamp: 2000,
        attachments: [{ type: "image", url: "/api/messages/media/receipt1.jpg", fileName: "receipt1.jpg", mimeType: "image/jpeg" }],
      },
      {
        id: "m3",
        timestamp: 3000,
        attachments: [{ type: "document", url: "/api/messages/media/transfer.pdf", fileName: "transfer.pdf", mimeType: "application/pdf" }],
      },
    ]);
    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].fileName, "transfer.pdf");
    assert.equal(candidates[0].isImage, false);
    assert.equal(candidates[1].fileName, "receipt1.jpg");
    assert.equal(candidates[1].isImage, true);
  });

  it("interleaves paid and not_paid markers chronologically without including pending requests", () => {
    const msgs = [
      { id: "m1", timestamp: 1000 },
      { id: "m2", timestamp: 3000 },
    ];
    const payments = [
      {
        id: "p_pending",
        status: "pending",
        requestedAt: new Date(1500).toISOString(),
      },
      {
        id: "p_paid",
        status: "paid",
        reviewedAt: new Date(2000).toISOString(),
      },
      {
        id: "p_not_paid",
        status: "not_paid",
        reviewedAt: new Date(4000).toISOString(),
      },
    ];

    const timeline = interleaveTimelinePayments(msgs, payments);
    assert.deepEqual(
      timeline.map((e) => (e.kind === "message" ? e.msg.id : e.payment.id)),
      ["m1", "p_paid", "m2", "p_not_paid"]
    );
  });

  it("shows Mark as Paid only when a track is >= 75%, exhausted, or overdue (and hides for freshly active or frozen)", () => {
    const makeStudent = (sessionNumber, sessionTotal, overrides = {}) => ({
      studentId: "s1",
      studentName: "Test",
      instrument: "Piano",
      branchLocation: "Riyadh",
      active: "active",
      status: "approved",
      hasActivePackage: false,
      activePackageName: "",
      activePackageMembershipType: "",
      activePackageEndDate: null,
      isFrozen: false,
      isPaused: false,
      freezeStartDate: null,
      freezeEndDate: null,
      scheduledFreezeStartDate: null,
      scheduledFreezeEndDate: null,
      overallStatus:
        sessionNumber > sessionTotal
          ? "overdue"
          : sessionTotal - sessionNumber <= 1
          ? "renewal_due"
          : "active",
      tracks: {
        in_person: {
          track: "in_person",
          label: "In-Person",
          source: "feedback",
          sessionNumber,
          sessionTotal,
          remaining: Math.max(0, sessionTotal - sessionNumber),
          unpaid: Math.max(0, sessionNumber - sessionTotal),
          status:
            sessionNumber > sessionTotal
              ? "overdue"
              : sessionTotal - sessionNumber <= 1
              ? "renewal_due"
              : "active",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: sessionNumber,
        },
        practice: {
          track: "practice",
          label: "Practice",
          source: "none",
          sessionNumber: 0,
          sessionTotal: 0,
          remaining: 0,
          unpaid: 0,
          status: "no_sessions",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: 0,
        },
        theory: {
          track: "theory",
          label: "Theory",
          source: "none",
          sessionNumber: 0,
          sessionTotal: 0,
          remaining: 0,
          unpaid: 0,
          status: "no_sessions",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: 0,
        },
      },
      ...overrides,
    });

    assert.equal(studentNeedsPackageRecharge(makeStudent(3, 8)), false);
    assert.equal(studentNeedsPackageRecharge(makeStudent(8, 12)), false);
    assert.equal(studentNeedsPackageRecharge(makeStudent(9, 12)), true);
    assert.equal(studentNeedsPackageRecharge(makeStudent(11, 12)), true);
    assert.equal(studentNeedsPackageRecharge(makeStudent(12, 12)), true);
    assert.equal(studentNeedsPackageRecharge(makeStudent(14, 8)), true);
    assert.equal(studentNeedsPackageRecharge(makeStudent(15, 20)), true);
    assert.equal(
      studentNeedsPackageRecharge(makeStudent(3, 4, { isFrozen: true, overallStatus: "frozen" })),
      false
    );
    assert.equal(
      studentNeedsPackageRecharge(makeStudent(5, 4, { isFrozen: true, overallStatus: "overdue" })),
      true
    );
  });

  it("switches Mark as Paid to Add another payment after recent submission/Paid, Resubmit on Not paid, and resets next cycle", () => {
    const nowMs = Date.parse("2026-12-21T18:00:00.000Z");
    const studentDec18 = {
      studentId: "s1",
      studentName: "Razan Almas",
      instrument: "Piano",
      branchLocation: "Khobar",
      active: "active",
      status: "approved",
      hasActivePackage: false,
      activePackageName: "",
      activePackageMembershipType: "",
      activePackageEndDate: null,
      isFrozen: false,
      isPaused: false,
      freezeStartDate: null,
      freezeEndDate: null,
      scheduledFreezeStartDate: null,
      scheduledFreezeEndDate: null,
      overallStatus: "renewal_due",
      tracks: {
        in_person: {
          track: "in_person",
          label: "In-Person",
          source: "feedback",
          sessionNumber: 4,
          sessionTotal: 4,
          remaining: 0,
          unpaid: 0,
          status: "renewal_due",
          lastSessionDate: "2026-12-18T12:00:00.000Z",
          lastInstructorId: null,
          lastInstructorName: "Wael",
          feedbackCount: 4,
        },
        practice: {
          track: "practice",
          label: "Practice",
          source: "none",
          sessionNumber: 0,
          sessionTotal: 0,
          remaining: 0,
          unpaid: 0,
          status: "no_sessions",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: 0,
        },
        theory: {
          track: "theory",
          label: "Theory",
          source: "none",
          sessionNumber: 0,
          sessionTotal: 0,
          remaining: 0,
          unpaid: 0,
          status: "no_sessions",
          lastSessionDate: null,
          lastInstructorId: null,
          lastInstructorName: "",
          feedbackCount: 0,
        },
      },
    };

    const makeReq = (status, iso) => ({
      id: `pv_${status}`,
      studentId: "s1",
      studentName: "Razan Almas",
      campus: "Khobar",
      instrument: "Piano",
      conversationId: "op_1",
      conversationName: "Razan Almas",
      groupConversationId: null,
      directConversationId: "op_1",
      amountSar: 800,
      cycleLabel: "Renewal",
      tracks: ["in_person"],
      paymentMethod: "bank_transfer",
      receiptUrl: null,
      receiptFileName: "",
      receiptMimeType: "",
      submittedReference: "",
      operationNote: "",
      status,
      requestedBy: null,
      requestedAt: iso,
      reviewedBy: null,
      reviewedAt: status === "pending" ? null : iso,
      financeReference: "",
      paidDate: status === "paid" ? iso : null,
      financeNote: "",
    });

    // 1. No prior payment -> primary "Mark as Paid"
    const initial = getStudentPaymentActionMeta(studentDec18, [], nowMs);
    assert.equal(initial.label, "Mark as Paid");
    assert.equal(initial.emphasis, "primary");

    // 2. Pending payment -> secondary "Add another payment"
    const pending = getStudentPaymentActionMeta(
      studentDec18,
      [makeReq("pending", "2026-12-21T16:00:00.000Z")],
      nowMs
    );
    assert.equal(pending.label, "Add another payment");
    assert.equal(pending.emphasis, "secondary");

    // 3. Recently confirmed Paid -> secondary "Add another payment"
    const paid = getStudentPaymentActionMeta(
      studentDec18,
      [makeReq("paid", "2026-12-21T17:00:00.000Z")],
      nowMs
    );
    assert.equal(paid.label, "Add another payment");
    assert.equal(paid.emphasis, "secondary");

    // 4. Recently marked Not paid -> primary "Resubmit payment"
    const notPaid = getStudentPaymentActionMeta(
      studentDec18,
      [makeReq("not_paid", "2026-12-21T17:00:00.000Z")],
      nowMs
    );
    assert.equal(notPaid.label, "Resubmit payment");
    assert.equal(notPaid.emphasis, "primary");

    // 5. Previous cycle Paid (> 14 days ago) -> resets to primary "Mark as Paid"
    const oldPaid = getStudentPaymentActionMeta(
      studentDec18,
      [makeReq("paid", "2026-11-20T12:00:00.000Z")],
      nowMs
    );
    assert.equal(oldPaid.label, "Mark as Paid");
    assert.equal(oldPaid.emphasis, "primary");

    // 6. Paid 10 days ago, but student already completed new sessions 5 days after payment -> resets to primary "Mark as Paid"
    const newerCycle = getStudentPaymentActionMeta(
      studentDec18,
      [makeReq("paid", "2026-12-11T12:00:00.000Z")],
      nowMs
    );
    assert.equal(newerCycle.label, "Mark as Paid");
    assert.equal(newerCycle.emphasis, "primary");
  });

  it("filters payments by period/campus/method/search, builds campus & method breakdowns, and exports formula-safe CSV", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    const base = {
      instrument: "Piano",
      conversationId: "op_1",
      conversationName: "Razan",
      groupConversationId: null,
      directConversationId: "op_1",
      tracks: ["in_person"],
      receiptUrl: null,
      receiptFileName: "",
      receiptMimeType: "",
      submittedReference: "",
      operationNote: "",
      requestedBy: { id: "u1", name: "Manal", role: "operation" },
      reviewedBy: { id: "u2", name: "Finance", role: "finance" },
      financeNote: "",
    };
    const payments = [
      {
        ...base,
        id: "p1",
        studentId: "s1",
        studentName: "Razan Almas",
        campus: "Khobar",
        amountSar: 800,
        cycleLabel: "Renewal",
        paymentMethod: "bank_transfer",
        status: "paid",
        requestedAt: "2026-12-20T10:00:00Z",
        reviewedAt: "2026-12-20T12:00:00Z",
        paidDate: "2026-12-20T00:00:00Z",
        financeReference: "ALB-100",
      },
      {
        ...base,
        id: "p2",
        studentId: "s2",
        studentName: "Khatija Mir",
        campus: "Riyadh Park",
        amountSar: 1200,
        cycleLabel: "Overdue settlement",
        paymentMethod: "card_mada",
        status: "pending",
        requestedAt: "2026-12-21T09:00:00Z",
        reviewedAt: null,
        paidDate: null,
        financeReference: "",
      },
      {
        ...base,
        id: "p3",
        studentId: "s3",
        studentName: "=EVIL(1)",
        campus: "Khobar",
        amountSar: 500,
        cycleLabel: "November renewal",
        paymentMethod: "bank_transfer",
        status: "paid",
        requestedAt: "2026-11-15T09:00:00Z",
        reviewedAt: "2026-11-15T10:00:00Z",
        paidDate: "2026-11-15T00:00:00Z",
        financeReference: "",
      },
    ];
    const dueStudents = [
      {
        studentId: "s2",
        studentName: "Khatija Mir",
        crmDisplayName: "Khatija Mir",
        campus: "Riyadh Park",
        instrument: "Piano",
        overallStatus: "overdue",
        unpaidSessions: 3,
        nearestRemaining: 0,
        activePackageName: "Monthly",
        activePackagePrice: 1200,
        activePackageEndDate: null,
        directConversationId: "op_2",
        groupConversationId: null,
        tracks: [],
      },
    ];

    const decOnly = filterPaymentVerifications(payments, { period: "this_month", now });
    assert.deepEqual(decOnly.map((p) => p.id), ["p1", "p2"]);
    assert.equal(summarizePaymentVerifications(decOnly).paidAmountSar, 800);
    assert.equal(summarizePaymentVerifications(decOnly).pendingAmountSar, 1200);

    const campusBreakdown = buildCampusPaymentBreakdown(decOnly, dueStudents);
    assert.equal(campusBreakdown.length, 2);
    assert.equal(campusBreakdown[0].campus, "Khobar");
    assert.equal(campusBreakdown[0].paidAmountSar, 800);
    assert.equal(campusBreakdown[1].campus, "Riyadh Park");
    assert.equal(campusBreakdown[1].overdueStudents, 1);

    const methodBreakdown = buildMethodPaymentBreakdown(decOnly);
    assert.equal(methodBreakdown[0].method, "bank_transfer");
    assert.equal(methodBreakdown[0].sharePct, 100);

    const filteredDue = filterDueStudents(dueStudents, { statusFilter: "overdue", q: "khatija" });
    assert.equal(filteredDue.length, 1);

    const csv = buildPaymentsCsv([payments[2]]);
    assert.ok(csv.includes("'=EVIL(1)"));
  });
});
