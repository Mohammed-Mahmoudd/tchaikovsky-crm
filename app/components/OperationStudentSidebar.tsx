"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  PanelRightClose,
  PauseCircle,
  Plus,
  RotateCcw,
  Snowflake,
  X,
} from "lucide-react";
import type { PreviewableReceipt } from "./ReceiptPreviewModal";
import type { ConversationPanelLoadState } from "../hooks/useOperationInboxLinks";
import {
  type OperationProgressStatus,
  type OperationStudentChatSummary,
  type OperationStudentPanelProgress,
  type OperationTrackProgress,
  type StudentSidebarTab,
  formatFullSessionDate,
  formatShortSessionDate,
  getOperationStatusTokenStyle,
  getStudentPanelTracks,
  getTrackProgressPercent,
  isDisplayableStudentStatus,
} from "../utils/operationInstructorSidebar";
import {
  type PaymentVerificationRequest,
  formatSarAmount,
  getPaymentStatusTokenStyle,
  getStudentPaymentActionMeta,
  studentNeedsPackageRecharge,
} from "../utils/paymentVerifications";
import {
  type OperationTask,
  getTaskDueDisplayMeta,
  getTaskPriorityMeta,
} from "../utils/operationTasks";

export interface OperationStudentSidebarProps {
  studentSummary: OperationStudentChatSummary;
  panelState: ConversationPanelLoadState;
  activeTab: StudentSidebarTab;
  paymentRequests?: ReadonlyArray<PaymentVerificationRequest>;
  openTasks?: ReadonlyArray<OperationTask>;
  canSendToFinance?: boolean;
  canCreateTask?: boolean;
  cancellingPaymentId?: string | null;
  onChangeTab: (tab: StudentSidebarTab) => void;
  onRetryLoadPanel: () => void;
  onOpenFullHistory: (studentId: string) => void;
  onOpenSendToFinance?: (student: OperationStudentPanelProgress) => void;
  onOpenCreateTask?: (student: OperationStudentPanelProgress) => void;
  onSelectTask?: (task: OperationTask) => void;
  onCancelPaymentRequest?: (requestId: string) => void;
  onOpenReceiptPreview?: (receipt: PreviewableReceipt) => void;
  onClosePanel: () => void;
  isDocked: boolean;
  detailsContent: React.ReactNode;
}

const RING_RADIUS = 6;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function StudentStatusPill({
  status,
  size = "sm",
}: {
  status: OperationProgressStatus;
  size?: "xs" | "sm";
}) {
  const token = getOperationStatusTokenStyle(status);
  return (
    <span
      className={`inline-flex items-center font-semibold leading-tight border shrink-0 whitespace-nowrap ${
        size === "xs"
          ? "px-1.5 py-px rounded-[5px] text-[9.5px]"
          : "px-2 py-0.5 rounded-[6px] text-[10.5px]"
      }`}
      style={{
        background: token.bg,
        borderColor: token.border,
        color: token.text,
      }}
    >
      {token.label}
    </span>
  );
}

function TrackProgressRing({
  sessionNumber,
  sessionTotal,
  status,
  isPaidSettled = false,
}: {
  sessionNumber: number;
  sessionTotal: number;
  status: OperationTrackProgress["status"];
  isPaidSettled?: boolean;
}) {
  const hasQuota = sessionTotal > 0;
  const pct = hasQuota ? getTrackProgressPercent(sessionNumber, sessionTotal) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - pct / 100);
  const isExhaustedOrOverdue =
    !isPaidSettled && (status === "overdue" || (hasQuota && sessionNumber >= sessionTotal));
  const isNearLimit =
    !isPaidSettled &&
    !isExhaustedOrOverdue &&
    (status === "renewal_due" || (hasQuota && pct >= 75));
  const strokeColor = isPaidSettled
    ? "var(--label-green-dot)"
    : isExhaustedOrOverdue
    ? "var(--label-red-dot)"
    : isNearLimit
    ? "var(--label-amber-dot)"
    : status === "active"
    ? "var(--label-green-dot)"
    : "var(--text-muted)";
  const numberColor = isPaidSettled
    ? "var(--text-primary)"
    : isExhaustedOrOverdue
    ? "var(--label-red-text)"
    : isNearLimit
    ? "var(--label-amber-text)"
    : "var(--text-primary)";

  return (
    <span className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums">
      {hasQuota && (
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="shrink-0 -rotate-90"
        >
          <circle
            cx="8"
            cy="8"
            r={RING_RADIUS}
            fill="none"
            stroke="var(--border-input)"
            strokeWidth="2"
          />
          {pct > 0 && (
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          )}
        </svg>
      )}
      <span className="text-[13.5px] leading-none">
        <span
          className="font-semibold"
          style={{
            color: numberColor,
          }}
        >
          {hasQuota || sessionNumber > 0 ? sessionNumber : "—"}
        </span>
        {hasQuota && (
          <span className="text-[11.5px] font-normal" style={{ color: "var(--text-muted)" }}>
            /{sessionTotal}
          </span>
        )}
      </span>
    </span>
  );
}

function StudentTrackCard({
  track,
  isFrozen,
  isPaused,
}: {
  track: OperationTrackProgress;
  isFrozen: boolean;
  isPaused: boolean;
}) {
  const statusLine = useMemo(() => {
    if (track.paidSettlement) {
      const paidShort = formatShortSessionDate(track.paidSettlement.paidDate);
      return {
        text: paidShort ? `Paid · ${paidShort}` : "Paid",
        color: "var(--label-green-text)",
      };
    }
    if (track.unpaid > 0) {
      return {
        text: `${track.unpaid} ${track.unpaid === 1 ? "session" : "sessions"} taken unpaid`,
        color: "var(--label-red-text)",
      };
    }
    if (isFrozen) {
      return { text: "Package frozen", color: "var(--label-blue-text)" };
    }
    if (isPaused) {
      return { text: "Student paused", color: "var(--text-secondary)" };
    }
    if (track.sessionTotal > 0) {
      if (track.remaining === 0) {
        return {
          text: "0 remaining · Renewal due",
          color: "var(--label-amber-text)",
        };
      }
      if (track.remaining === 1) {
        return {
          text: "1 session remaining · Renewal due",
          color: "var(--label-amber-text)",
        };
      }
      return {
        text: `${track.remaining} sessions remaining`,
        color: "var(--label-green-text)",
      };
    }
    return {
      text: "No sessions logged yet",
      color: "var(--text-muted)",
    };
  }, [track, isFrozen, isPaused]);

  const metaLine = useMemo(() => {
    const lastDate = formatShortSessionDate(track.lastSessionDate);
    const instructor =
      track.lastInstructorName || track.assignedInstructorNames?.[0] || "";
    if (lastDate && instructor) return `Last: ${lastDate} · ${instructor}`;
    if (lastDate) return `Last session: ${lastDate}`;
    if (instructor) return `Instructor: ${instructor}`;
    return "";
  }, [track]);

  return (
    <div
      className="rounded-lg p-3 border transition-colors"
      style={{
        background: "var(--bg-card)",
        borderColor:
          track.unpaid > 0 ? "var(--label-red-border)" : "var(--border-main)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[12.5px] font-semibold truncate"
          style={{ color: "var(--text-primary)" }}
        >
          {track.label}
        </span>
        <TrackProgressRing
          sessionNumber={track.sessionNumber}
          sessionTotal={track.sessionTotal}
          status={track.status}
          isPaidSettled={Boolean(track.paidSettlement)}
        />
      </div>

      <p
        className="mt-1.5 text-[11.5px] font-medium leading-snug"
        style={{ color: statusLine.color }}
      >
        {statusLine.text}
      </p>

      {metaLine && (
        <p
          dir="auto"
          className="mt-1 text-[11px] leading-snug truncate"
          style={{ color: "var(--text-secondary)" }}
          title={metaLine}
        >
          {metaLine}
        </p>
      )}
    </div>
  );
}

/**
 * Compact 2-tab Operation right sidebar for linked Student chats (1:1 and Groups):
 * - Minimal single-row underline tab bar (`Details` default | `Package` + close).
 * - Displays live Block 3/5 status badge, freeze/pause state, per-track progress cards
 *   (`Consumed / Paid`, remaining/unpaid, last session date & instructor), and
 *   1-click `View full history` (Block 6).
 */
export function OperationStudentSidebar({
  studentSummary,
  panelState,
  activeTab,
  paymentRequests = [],
  openTasks = [],
  canSendToFinance = false,
  canCreateTask = false,
  cancellingPaymentId = null,
  onChangeTab,
  onRetryLoadPanel,
  onOpenFullHistory,
  onOpenSendToFinance,
  onOpenCreateTask,
  onSelectTask,
  onCancelPaymentRequest,
  onOpenReceiptPreview,
  onClosePanel,
  isDocked,
  detailsContent,
}: OperationStudentSidebarProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const panelData = panelState.status === "idle" ? null : panelState.data;
  const students: ReadonlyArray<OperationStudentPanelProgress> = useMemo(
    () => panelData?.students ?? [],
    [panelData]
  );

  const activeStudent: OperationStudentPanelProgress | null = useMemo(() => {
    if (students.length === 0) return null;
    if (selectedStudentId) {
      const found = students.find((s) => s.studentId === selectedStudentId);
      if (found) return found;
    }
    return students[0];
  }, [students, selectedStudentId]);

  const activeTracks = useMemo(
    () => (activeStudent ? getStudentPanelTracks(activeStudent) : []),
    [activeStudent]
  );

  const studentPayments = useMemo(() => {
    if (!activeStudent) return [];
    return paymentRequests.filter((p) => p.studentId === activeStudent.studentId);
  }, [paymentRequests, activeStudent]);

  const paymentActionMeta = useMemo(
    () => getStudentPaymentActionMeta(activeStudent, studentPayments),
    [activeStudent, studentPayments]
  );

  const totalUnpaid = useMemo(() => {
    if (!activeStudent) return 0;
    if (typeof activeStudent.totalUnpaidSessions === "number") {
      return activeStudent.totalUnpaidSessions;
    }
    return activeTracks.reduce((sum, t) => sum + (t.unpaid || 0), 0);
  }, [activeStudent, activeTracks]);

  const headerStatus: OperationProgressStatus | null =
    activeStudent?.overallStatus ?? studentSummary.overallStatus ?? null;

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-panel)", color: "var(--text-primary)" }}
    >
      {/* Compact Top Underline Tab Bar (`Details` default | `Package` + collapse/close) */}
      <div
        className="h-[42px] px-3 flex items-center justify-between gap-2 shrink-0 border-b"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
        }}
      >
        <div
          role="tablist"
          aria-label="Student sidebar views"
          className="flex items-stretch h-full gap-1 min-w-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "details"}
            onClick={() => onChangeTab("details")}
            className="relative px-2.5 h-full inline-flex items-center text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{
              color: activeTab === "details" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            <span>Details</span>
            {activeTab === "details" && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-1.5 h-[2px] rounded-full"
                style={{ background: "var(--bg-banner)" }}
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "package"}
            onClick={() => onChangeTab("package")}
            className="relative px-2.5 h-full inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{
              color: activeTab === "package" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            <span>Package</span>
            {activeTab === "package" && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-1.5 h-[2px] rounded-full"
                style={{ background: "var(--bg-banner)" }}
              />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onClosePanel}
          aria-label={isDocked ? "Collapse sidebar" : "Close sidebar"}
          title={isDocked ? "Collapse sidebar" : "Close sidebar"}
          className="min-w-[36px] min-h-[36px] md:min-w-[28px] md:min-h-[28px] flex items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] shrink-0"
          style={{ color: "var(--text-secondary)" }}
        >
          {isDocked ? <PanelRightClose className="w-4 h-4" /> : <X className="w-4 h-4" />}
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === "details" ? (
        <div role="tabpanel" className="flex-1 min-h-0 overflow-y-auto p-5">
          {detailsContent}
        </div>
      ) : (
        <div
          role="tabpanel"
          className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5"
          style={{ background: "var(--bg-panel)" }}
        >
          {panelState.status === "loading" && !activeStudent ? (
            <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading package status">
              <div
                className="rounded-xl p-3.5 border space-y-2"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="h-4 w-32 rounded" style={{ background: "var(--bg-pill)" }} />
                <div className="h-3 w-24 rounded" style={{ background: "var(--bg-pill)" }} />
              </div>
              {Array.from({ length: 2 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl p-3 border space-y-2"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                >
                  <div className="flex justify-between">
                    <div className="h-3.5 w-20 rounded" style={{ background: "var(--bg-pill)" }} />
                    <div className="h-3.5 w-12 rounded" style={{ background: "var(--bg-pill)" }} />
                  </div>
                  <div className="h-3 w-36 rounded" style={{ background: "var(--bg-pill)" }} />
                  <div className="h-2.5 w-28 rounded" style={{ background: "var(--bg-pill)" }} />
                </div>
              ))}
            </div>
          ) : panelState.status === "error" && !activeStudent ? (
            <div className="py-8 text-center space-y-2">
              <AlertCircle
                className="w-5 h-5 mx-auto"
                style={{ color: "var(--label-red-dot)" }}
              />
              <p className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
                Could not load package status.
              </p>
              <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                {panelState.error}
              </p>
              <button
                type="button"
                onClick={onRetryLoadPanel}
                className="min-h-[34px] px-3 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: "var(--bg-selected)", color: "var(--bg-banner)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : !activeStudent ? (
            <div
              className="rounded-xl p-4 border text-center space-y-1.5"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            >
              <p className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
                No School App record loaded
              </p>
              <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                {studentSummary.studentNames.length > 0
                  ? `Linked to ${studentSummary.studentNames.join(", ")}.`
                  : "Package progress syncs automatically from the School App."}
              </p>
              {isDisplayableStudentStatus(headerStatus) && (
                <div className="pt-1 flex justify-center">
                  <StudentStatusPill status={headerStatus} />
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Multi-sibling switcher (when parent's 1:1 WhatsApp chat covers 2+ students) */}
              {students.length > 1 && (
                <div
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                  role="tablist"
                  aria-label="Linked students"
                >
                  {students.map((st) => {
                    const selected = st.studentId === activeStudent.studentId;
                    return (
                      <button
                        key={st.studentId}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setSelectedStudentId(st.studentId)}
                        className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 border shrink-0 whitespace-nowrap transition-colors cursor-pointer"
                        style={
                          selected
                            ? {
                                background: "var(--bg-selected)",
                                borderColor: "var(--label-blue-border)",
                                color: "var(--bg-banner)",
                              }
                            : {
                                background: "var(--bg-card)",
                                borderColor: "var(--border-main)",
                                color: "var(--text-secondary)",
                              }
                        }
                      >
                        <span className="truncate max-w-[130px]" dir="auto">
                          {st.studentName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Flat Editorial Student Header (distinct from the session cards below) */}
              <div
                className="pb-3 border-b space-y-1.5"
                style={{ borderColor: "var(--border-main)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3
                      dir="auto"
                      className="text-[15px] font-bold leading-snug truncate"
                      style={{ color: "var(--text-primary)" }}
                      title={activeStudent.studentName}
                    >
                      {activeStudent.studentName}
                    </h3>
                    {(activeStudent.branchLocation || activeStudent.instrument) && (
                      <p
                        className="text-[12px] leading-snug truncate mt-0.5"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {[activeStudent.branchLocation, activeStudent.instrument]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <StudentStatusPill status={activeStudent.overallStatus} />
                </div>

                {activeStudent.hasActivePackage && (
                  <div
                    className="pt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span className="font-medium truncate" style={{ color: "var(--text-primary)" }}>
                      {activeStudent.activePackageName ||
                        activeStudent.activePackageMembershipType ||
                        "Active package"}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {[
                        activeStudent.activePackagePrice
                          ? `${activeStudent.activePackagePrice.toLocaleString()} SAR`
                          : "",
                        activeStudent.activePackageEndDate
                          ? `Ends ${formatShortSessionDate(activeStudent.activePackageEndDate)}`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                )}
              </div>

              {/* Active / Scheduled Freeze or Pause Notice */}
              {(activeStudent.isFrozen ||
                activeStudent.isPaused ||
                activeStudent.scheduledFreezeStartDate) && (
                <div
                  className="rounded-xl px-3 py-2.5 border flex items-start gap-2"
                  style={
                    activeStudent.isFrozen || activeStudent.scheduledFreezeStartDate
                      ? {
                          background: "var(--label-blue-bg)",
                          borderColor: "var(--label-blue-border)",
                          color: "var(--label-blue-text)",
                        }
                      : {
                          background: "var(--label-slate-bg)",
                          borderColor: "var(--label-slate-border)",
                          color: "var(--label-slate-text)",
                        }
                  }
                >
                  {activeStudent.isFrozen || activeStudent.scheduledFreezeStartDate ? (
                    <Snowflake className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <PauseCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0 text-[11.5px] leading-snug">
                    {activeStudent.isFrozen ? (
                      <>
                        <p className="font-semibold">Package frozen</p>
                        {activeStudent.freezeEndDate && (
                          <p className="opacity-90 mt-0.5">
                            Until {formatFullSessionDate(activeStudent.freezeEndDate)}
                          </p>
                        )}
                      </>
                    ) : activeStudent.scheduledFreezeStartDate ? (
                      <>
                        <p className="font-semibold">Freeze scheduled</p>
                        <p className="opacity-90 mt-0.5">
                          {formatShortSessionDate(activeStudent.scheduledFreezeStartDate)}
                          {activeStudent.scheduledFreezeEndDate
                            ? ` – ${formatShortSessionDate(activeStudent.scheduledFreezeEndDate)}`
                            : ""}
                        </p>
                      </>
                    ) : (
                      <p className="font-semibold">Student paused in School App</p>
                    )}
                  </div>
                </div>
              )}

              {/* Sessions by Track */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h4
                    className="text-[9px] font-bold uppercase tracking-widest"
                    style={{ color: "var(--bg-banner)" }}
                  >
                    Sessions · Consumed / Paid
                  </h4>
                </div>

                {activeTracks.length > 0 ? (
                  <div className="space-y-2">
                    {activeTracks.map((track) => (
                      <StudentTrackCard
                        key={track.track}
                        track={track}
                        isFrozen={activeStudent.isFrozen}
                        isPaused={activeStudent.isPaused}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    className="rounded-xl p-3.5 border text-center"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                  >
                    <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      No sessions recorded yet in the School App.
                    </p>
                  </div>
                )}
              </div>

              {/* Unpaid Sessions Summary Strip */}
              {totalUnpaid > 0 && (
                <div
                  className="rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-[12px]"
                  style={{
                    background: "var(--label-red-bg)",
                    borderColor: "var(--label-red-border)",
                    color: "var(--label-red-text)",
                  }}
                >
                  <span className="font-medium">Unpaid sessions</span>
                  <span className="font-bold tabular-nums">{totalUnpaid}</span>
                </div>
              )}

              {/* Finance Payment Checks */}
              {studentPayments.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h4
                      className="text-[9px] font-bold uppercase tracking-widest"
                      style={{ color: "var(--bg-banner)" }}
                    >
                      Payment checks
                    </h4>
                  </div>
                  <div
                    className="rounded-xl border divide-y overflow-hidden"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    {studentPayments.slice(0, 4).map((req) => {
                      const pStyle = getPaymentStatusTokenStyle(req.status);
                      const dateLabel = formatShortSessionDate(
                        req.paidDate || req.reviewedAt || req.requestedAt
                      );
                      const refText = (req.financeReference || req.submittedReference || "").trim();

                      return (
                        <div key={req.id} className="p-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[12.5px] font-semibold tabular-nums"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {formatSarAmount(req.amountSar)}
                            </span>
                            <span
                              className="px-1.5 py-px rounded-[5px] text-[9.5px] font-semibold border shrink-0 whitespace-nowrap"
                              style={{
                                background: pStyle.bg,
                                borderColor: pStyle.border,
                                color: pStyle.text,
                              }}
                            >
                              {pStyle.label}
                            </span>
                          </div>

                          <p
                            className="text-[11px] truncate"
                            style={{ color: "var(--text-secondary)" }}
                            title={req.cycleLabel}
                          >
                            {[req.cycleLabel, dateLabel, refText ? `Ref ${refText}` : ""]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>

                          {req.status === "not_paid" && req.financeNote && (
                            <p
                              className="text-[11px] leading-snug"
                              style={{ color: "var(--label-red-text)" }}
                            >
                              {req.financeNote}
                            </p>
                          )}

                          {(req.receiptUrl || (req.status === "pending" && canSendToFinance && onCancelPaymentRequest)) && (
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              {req.receiptUrl ? (
                                onOpenReceiptPreview ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenReceiptPreview({
                                        url: req.receiptUrl as string,
                                        fileName: req.receiptFileName || "Payment receipt",
                                        mimeType: req.receiptMimeType,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-[10.5px] font-medium hover:underline cursor-pointer"
                                    style={{ color: "var(--bg-banner)" }}
                                  >
                                    <FileText className="w-3 h-3 shrink-0" />
                                    <span>Preview receipt</span>
                                  </button>
                                ) : (
                                  <a
                                    href={req.receiptUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[10.5px] font-medium hover:underline"
                                    style={{ color: "var(--bg-banner)" }}
                                  >
                                    <FileText className="w-3 h-3 shrink-0" />
                                    <span>Open receipt</span>
                                  </a>
                                )
                              ) : (
                                <span />
                              )}

                              {req.status === "pending" &&
                                canSendToFinance &&
                                onCancelPaymentRequest && (
                                  <button
                                    type="button"
                                    disabled={cancellingPaymentId === req.id}
                                    onClick={() => onCancelPaymentRequest(req.id)}
                                    className="text-[10.5px] font-medium hover:underline cursor-pointer disabled:opacity-50"
                                    style={{ color: "var(--text-muted)" }}
                                  >
                                    {cancellingPaymentId === req.id ? "Cancelling..." : "Cancel"}
                                  </button>
                                )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Open Operations Tasks linked to this student/chat */}
              {openTasks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h4
                      className="text-[9px] font-bold uppercase tracking-widest"
                      style={{ color: "var(--bg-banner)" }}
                    >
                      Open tasks ({openTasks.length})
                    </h4>
                  </div>
                  <div
                    className="rounded-xl border divide-y overflow-hidden"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    {openTasks.slice(0, 4).map((task) => {
                      const priorityMeta = getTaskPriorityMeta(task.priority);
                      const dueMeta = getTaskDueDisplayMeta(task);
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onSelectTask?.(task)}
                          className="w-full relative p-2.5 pl-3 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer space-y-0.5"
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-2 left-1 w-[2.5px] rounded-full"
                            style={{ background: priorityMeta.accent }}
                          />
                          <p
                            dir="auto"
                            className="text-[12px] font-semibold truncate"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {task.title}
                          </p>
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span
                              className="truncate"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {task.assignee?.name || "Unassigned"}
                            </span>
                            {dueMeta.label && (
                              <span
                                className="shrink-0 tabular-nums font-medium"
                                style={{
                                  color:
                                    dueMeta.tone === "overdue"
                                      ? "var(--label-red-text)"
                                      : dueMeta.tone === "today"
                                      ? "var(--label-amber-text)"
                                      : "var(--text-muted)",
                                }}
                              >
                                {dueMeta.label}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="space-y-2">
                {canSendToFinance &&
                  onOpenSendToFinance &&
                  studentNeedsPackageRecharge(activeStudent) && (
                    <button
                      type="button"
                      onClick={() => onOpenSendToFinance(activeStudent)}
                      className={
                        paymentActionMeta.emphasis === "primary"
                          ? "w-full min-h-[42px] sm:min-h-[34px] px-3 rounded-[6px] text-[12px] font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-opacity cursor-pointer hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                          : "w-full min-h-[42px] sm:min-h-[34px] px-3 rounded-[6px] border text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                      }
                      style={
                        paymentActionMeta.emphasis === "primary"
                          ? { background: "var(--bg-banner)" }
                          : {
                              background: "var(--bg-card)",
                              borderColor: "var(--border-input)",
                              color: "var(--text-primary)",
                            }
                      }
                    >
                      {paymentActionMeta.mode === "add_another" ? (
                        <Plus
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: "var(--bg-banner)" }}
                        />
                      ) : paymentActionMeta.mode === "resubmit" ? (
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{paymentActionMeta.label}</span>
                    </button>
                  )}

                <div
                  className={
                    canCreateTask && onOpenCreateTask
                      ? "grid grid-cols-[1fr_auto] gap-1.5"
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() => onOpenFullHistory(activeStudent.studentId)}
                    className="w-full min-h-[42px] sm:min-h-[34px] px-3 rounded-[6px] border text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--bg-banner)" }} />
                    <span>View full history</span>
                  </button>

                  {canCreateTask && onOpenCreateTask && (
                    <button
                      type="button"
                      onClick={() => onOpenCreateTask(activeStudent)}
                      className="min-h-[42px] sm:min-h-[34px] px-3 rounded-[6px] border text-[12px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer hover:bg-[var(--bg-hover)] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                      style={{
                        background: "var(--bg-card)",
                        borderColor: "var(--border-input)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--bg-banner)" }} />
                      <span>Task</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
