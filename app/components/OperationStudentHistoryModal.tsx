"use client";

import React, { useEffect } from "react";
import { AlertCircle, FileText, RotateCcw, Snowflake, X } from "lucide-react";
import type { PreviewableReceipt } from "./ReceiptPreviewModal";
import { resolveDirectMediaUrl } from "../utils/apiBase";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import type { StudentHistoryLoadState } from "../hooks/useOperationInboxLinks";
import {
  type OperationProgressStatus,
  type OperationStudentHistoryCycle,
  type OperationStudentHistoryTrack,
  formatFullSessionDate,
  formatHistorySessionDate,
  getOperationStatusTokenStyle,
} from "../utils/operationInstructorSidebar";
import {
  type PaymentVerificationRequest,
  formatSarAmount,
  getPaymentMethodLabel,
  getPaymentStatusTokenStyle,
} from "../utils/paymentVerifications";

export interface OperationStudentHistoryModalProps {
  open: boolean;
  historyState: StudentHistoryLoadState;
  paymentRequests?: ReadonlyArray<PaymentVerificationRequest>;
  fallbackStudentName?: string;
  onOpenReceiptPreview?: (receipt: PreviewableReceipt) => void;
  onRetry: () => void;
  onClose: () => void;
}

const MAX_EMPTY_SLOTS_RENDERED = 8;

function getCycleBadgeStyle(status: OperationStudentHistoryCycle["status"]) {
  if (status === "overdue") {
    return {
      bg: "var(--label-red-bg)",
      border: "var(--label-red-border)",
      text: "var(--label-red-text)",
      label: "Overdue",
    };
  }
  if (status === "renewal_due") {
    return {
      bg: "var(--label-amber-bg)",
      border: "var(--label-amber-border)",
      text: "var(--label-amber-text)",
      label: "Renewal due",
    };
  }
  if (status === "frozen") {
    return {
      bg: "var(--label-blue-bg)",
      border: "var(--label-blue-border)",
      text: "var(--label-blue-text)",
      label: "Frozen",
    };
  }
  if (status === "active") {
    return {
      bg: "var(--label-green-bg)",
      border: "var(--label-green-border)",
      text: "var(--label-green-text)",
      label: "Active",
    };
  }
  if (status === "completed") {
    return {
      bg: "var(--bg-card)",
      border: "var(--border-main)",
      text: "var(--text-secondary)",
      label: "Completed",
    };
  }
  return {
    bg: "var(--bg-card)",
    border: "var(--border-main)",
    text: "var(--text-secondary)",
    label: "History",
  };
}

function StatusChip({ status }: { status: OperationProgressStatus }) {
  const token = getOperationStatusTokenStyle(status);
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-[6px] text-[10.5px] font-semibold leading-tight border shrink-0 whitespace-nowrap"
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

function TrackHistoryTable({
  track,
  showRemainingSlots,
  showTrackHeader,
}: {
  track: OperationStudentHistoryTrack;
  showRemainingSlots: boolean;
  showTrackHeader: boolean;
}) {
  const remainingSlotsCount =
    showRemainingSlots && track.sessionTotal > 0
      ? Math.max(0, track.sessionTotal - track.sessionNumber)
      : 0;
  const renderExplicitEmptySlots =
    remainingSlotsCount > 0 && remainingSlotsCount <= MAX_EMPTY_SLOTS_RENDERED;
  const startEmptyNo = track.sessionNumber + 1;

  return (
    <div className="flex flex-col min-w-0" style={{ background: "var(--bg-card)" }}>
      {showTrackHeader && (
        <div
          className="px-4 py-2 flex items-center justify-between gap-2 border-b"
          style={{ borderColor: "var(--border-main)" }}
        >
          <span
            className="text-[12px] font-semibold truncate"
            style={{ color: "var(--text-primary)" }}
          >
            {track.label}
          </span>
          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
            <span
              className="text-[12px] font-semibold"
              style={{
                color: track.unpaid > 0 ? "var(--label-red-text)" : "var(--text-primary)",
              }}
            >
              {track.sessionNumber}
              {track.sessionTotal > 0 ? (
                <span className="font-normal" style={{ color: "var(--text-muted)" }}>
                  /{track.sessionTotal}
                </span>
              ) : null}
            </span>
            {track.unpaid > 0 && (
              <span
                className="text-[10px] font-semibold px-1.5 py-px rounded"
                style={{
                  background: "var(--label-red-bg)",
                  color: "var(--label-red-text)",
                }}
              >
                {track.unpaid} unpaid
              </span>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-start border-collapse">
          <thead>
            <tr
              className="border-b text-[10px] font-semibold uppercase tracking-wide"
              style={{
                borderColor: "var(--border-main)",
                color: "var(--text-muted)",
              }}
            >
              <th className="py-2 px-4 text-start font-semibold whitespace-nowrap">
                Session
              </th>
              <th className="py-2 px-3 text-start font-semibold whitespace-nowrap">
                Date
              </th>
              <th className="py-2 px-4 text-start font-semibold">Instructor</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--border-main)" }}>
            {track.sessions.map((session) => (
              <tr
                key={session.id}
                style={
                  session.isUnpaid
                    ? { background: "var(--label-red-bg)" }
                    : undefined
                }
              >
                <td
                  className="py-2 px-4 text-[12px] font-medium tabular-nums whitespace-nowrap"
                  style={{
                    color: session.isUnpaid
                      ? "var(--label-red-text)"
                      : "var(--text-primary)",
                  }}
                >
                  <span>{session.sessionLabel}</span>
                  {session.isUnpaid && (
                    <span className="ms-1.5 text-[9.5px] font-semibold uppercase">
                      Unpaid
                    </span>
                  )}
                </td>
                <td
                  className="py-2 px-3 text-[12px] tabular-nums whitespace-nowrap"
                  style={{
                    color: session.isUnpaid
                      ? "var(--label-red-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  {formatHistorySessionDate(session.date)}
                </td>
                <td
                  dir="auto"
                  className="py-2 px-4 text-[12px] truncate max-w-[160px]"
                  style={{
                    color: session.isUnpaid
                      ? "var(--label-red-text)"
                      : "var(--text-primary)",
                  }}
                  title={session.instructorName || undefined}
                >
                  {session.instructorName || "—"}
                </td>
              </tr>
            ))}

            {renderExplicitEmptySlots &&
              Array.from({ length: remainingSlotsCount }).map((_, idx) => {
                const slotNum = startEmptyNo + idx;
                const label = `${String(slotNum).padStart(2, "0")} of ${String(
                  track.sessionTotal
                ).padStart(2, "0")}`;
                return (
                  <tr key={`rem_${slotNum}`} className="opacity-55">
                    <td
                      className="py-2 px-4 text-[12px] tabular-nums whitespace-nowrap"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {label}
                    </td>
                    <td
                      className="py-2 px-3 text-[11.5px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Remaining
                    </td>
                    <td
                      className="py-2 px-4 text-[11.5px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      —
                    </td>
                  </tr>
                );
              })}

            {!renderExplicitEmptySlots && remainingSlotsCount > 0 && (
              <tr>
                <td
                  colSpan={3}
                  className="py-2 px-4 text-[11.5px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  +{remainingSlotsCount} remaining paid sessions
                </td>
              </tr>
            )}

            {track.sessions.length === 0 && remainingSlotsCount === 0 && (
              <tr>
                <td
                  colSpan={3}
                  className="py-4 px-4 text-[12px] text-center"
                  style={{ color: "var(--text-muted)" }}
                >
                  No sessions recorded
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Block 6 — Student Full History modal:
 * Minimal neutral surfaces with semantic color reserved strictly for status pills
 * and unpaid spillover rows. Newest package cycle first with per-track session tables.
 */
export function OperationStudentHistoryModal({
  open,
  historyState,
  paymentRequests = [],
  fallbackStudentName = "",
  onOpenReceiptPreview,
  onRetry,
  onClose,
}: OperationStudentHistoryModalProps) {
  useMobileBackLayer({
    id: "operation-student-history-modal",
    active: open,
    onBack: onClose,
    scope: "overlay",
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const data = historyState.status === "idle" ? null : historyState.data;
  const studentName = data?.studentName || fallbackStudentName || "Student history";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Session history for ${studentName}`}
      className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] sm:h-auto sm:max-h-[88dvh] sm:max-w-4xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
          color: "var(--text-primary)",
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 border-b shrink-0"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                dir="auto"
                className="text-[15px] sm:text-[16px] font-bold truncate"
                style={{ color: "var(--text-primary)" }}
              >
                {studentName}
              </h2>
              {data && <StatusChip status={data.overallStatus} />}
            </div>
            <p
              className="text-[12px] mt-0.5 truncate"
              style={{ color: "var(--text-secondary)" }}
            >
              {[
                data?.branchLocation,
                data?.instrument,
                data ? `${data.totalSessionsLogged} sessions logged` : "",
              ]
                .filter(Boolean)
                .join(" · ") || "Full session & package history"}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close full history"
            className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] shrink-0"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Compact Summary Strip (neutral chips; semantic color only for unpaid/overdue or freeze) */}
        {data && (data.summaryTracks.length > 0 || data.isFrozen) && (
          <div
            className="px-4 sm:px-5 py-2.5 flex flex-wrap items-center gap-2 border-b shrink-0"
            style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
          >
            {data.summaryTracks.map((t) => {
              const hasIssue = t.unpaid > 0 || t.status === "renewal_due";
              const issueColor =
                t.unpaid > 0
                  ? "var(--label-red-text)"
                  : t.status === "renewal_due"
                  ? "var(--label-amber-text)"
                  : "var(--text-secondary)";
              return (
                <span
                  key={t.track}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-[11.5px] font-medium tabular-nums"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span style={{ color: "var(--text-secondary)" }}>{t.label}</span>
                  <span className="font-semibold">
                    {t.sessionNumber}
                    {t.sessionTotal > 0 ? (
                      <span className="font-normal" style={{ color: "var(--text-muted)" }}>
                        /{t.sessionTotal}
                      </span>
                    ) : null}
                  </span>
                  {t.paidSettlement ? (
                    <span
                      className="text-[11px] font-medium"
                      style={{ color: "var(--label-green-text)" }}
                    >
                      · Paid
                    </span>
                  ) : t.unpaid > 0 ? (
                    <span className="text-[11px] font-semibold" style={{ color: issueColor }}>
                      · {t.unpaid} unpaid
                    </span>
                  ) : t.sessionTotal > 0 ? (
                    <span
                      className={`text-[11px] ${hasIssue ? "font-medium" : ""}`}
                      style={{ color: issueColor }}
                    >
                      · {t.remaining} left
                    </span>
                  ) : null}
                </span>
              );
            })}

            {data.isFrozen && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border text-[11.5px] font-medium"
                style={{
                  background: "var(--label-blue-bg)",
                  borderColor: "var(--label-blue-border)",
                  color: "var(--label-blue-text)",
                }}
              >
                <Snowflake className="w-3 h-3 shrink-0" />
                <span>
                  Frozen
                  {data.freezeEndDate
                    ? ` until ${formatFullSessionDate(data.freezeEndDate)}`
                    : ""}
                </span>
              </span>
            )}
          </div>
        )}

        {/* Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4"
          style={{ background: "var(--bg-page)" }}
        >
          {/* Payment Verifications Table (when Operations/Finance records exist) */}
          {paymentRequests.length > 0 && (
            <section
              className="rounded-xl border overflow-hidden"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-main)",
              }}
            >
              <div
                className="px-4 py-2.5 flex items-center justify-between gap-2 border-b"
                style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
              >
                <span className="text-[12.5px] font-semibold" style={{ color: "var(--text-primary)" }}>
                  Payment verifications
                </span>
                <span className="text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {paymentRequests.length}{" "}
                  {paymentRequests.length === 1 ? "record" : "records"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr
                      className="border-b text-[10px] font-semibold uppercase tracking-wide"
                      style={{ borderColor: "var(--border-main)", color: "var(--text-muted)" }}
                    >
                      <th className="py-2 px-4 text-start font-semibold whitespace-nowrap">Date</th>
                      <th className="py-2 px-3 text-start font-semibold">Package / cycle</th>
                      <th className="py-2 px-3 text-start font-semibold whitespace-nowrap">Amount</th>
                      <th className="py-2 px-3 text-start font-semibold whitespace-nowrap">Ref</th>
                      <th className="py-2 px-4 text-end font-semibold whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-main)" }}>
                    {paymentRequests.map((req) => {
                      const pStyle = getPaymentStatusTokenStyle(req.status);
                      const dateText = formatFullSessionDate(
                        req.paidDate || req.reviewedAt || req.requestedAt
                      );
                      const refText = (req.financeReference || req.submittedReference || "").trim();
                      return (
                        <tr key={req.id}>
                          <td
                            className="py-2 px-4 text-[12px] tabular-nums whitespace-nowrap"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {dateText || "—"}
                          </td>
                          <td className="py-2 px-3 text-[12px] min-w-[140px]">
                            <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                              {req.cycleLabel}
                            </p>
                            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                              {getPaymentMethodLabel(req.paymentMethod)}
                              {req.reviewedBy?.name
                                ? ` · Reviewed by ${req.reviewedBy.name}`
                                : req.requestedBy?.name
                                ? ` · Sent by ${req.requestedBy.name}`
                                : ""}
                            </p>
                            {req.financeNote && (
                              <p
                                className="text-[11px] mt-0.5"
                                style={{
                                  color:
                                    req.status === "not_paid"
                                      ? "var(--label-red-text)"
                                      : "var(--text-secondary)",
                                }}
                              >
                                {req.financeNote}
                              </p>
                            )}
                          </td>
                          <td
                            className="py-2 px-3 text-[12px] font-semibold tabular-nums whitespace-nowrap"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {formatSarAmount(req.amountSar)}
                          </td>
                          <td
                            className="py-2 px-3 text-[11.5px] whitespace-nowrap"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            <div className="flex items-center gap-1.5">
                              <span>{refText || "—"}</span>
                              {req.receiptUrl &&
                                (onOpenReceiptPreview ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenReceiptPreview({
                                        url: req.receiptUrl as string,
                                        fileName: req.receiptFileName || "Payment receipt",
                                        mimeType: req.receiptMimeType,
                                      })
                                    }
                                    title="Preview receipt"
                                    className="inline-flex items-center cursor-pointer hover:opacity-80"
                                    style={{ color: "var(--bg-banner)" }}
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <a
                                    href={resolveDirectMediaUrl(req.receiptUrl)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open receipt"
                                    className="inline-flex items-center hover:opacity-80"
                                    style={{ color: "var(--bg-banner)" }}
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                  </a>
                                ))}
                            </div>
                          </td>
                          <td className="py-2 px-4 text-end whitespace-nowrap">
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border"
                              style={{
                                background: pStyle.bg,
                                borderColor: pStyle.border,
                                color: pStyle.text,
                              }}
                            >
                              {pStyle.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {historyState.status === "loading" && !data ? (
            <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading full history">
              {Array.from({ length: 2 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border overflow-hidden"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                >
                  <div className="h-10" style={{ background: "var(--bg-panel)" }} />
                  <div className="p-4 space-y-2">
                    <div className="h-6 rounded" style={{ background: "var(--bg-pill)" }} />
                    <div className="h-6 rounded" style={{ background: "var(--bg-pill)" }} />
                    <div className="h-6 rounded" style={{ background: "var(--bg-pill)" }} />
                  </div>
                </div>
              ))}
            </div>
          ) : historyState.status === "error" && !data ? (
            <div className="py-12 text-center space-y-2.5">
              <AlertCircle
                className="w-6 h-6 mx-auto"
                style={{ color: "var(--label-red-dot)" }}
              />
              <p className="text-[13.5px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Could not load session history
              </p>
              <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                {historyState.error}
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[36px] px-3.5 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: "var(--bg-selected)", color: "var(--bg-banner)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : !data || data.cycles.length === 0 ? (
            <div
              className="rounded-xl border p-8 text-center space-y-1.5"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            >
              <p className="text-[13.5px] font-semibold" style={{ color: "var(--text-primary)" }}>
                No attendance history yet
              </p>
              <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                Sessions logged by instructors in the School App appear here automatically.
              </p>
            </div>
          ) : (
            data.cycles.map((cycle, cycleIdx) => {
              const badgeStyle = getCycleBadgeStyle(cycle.status);
              const dateRangeText =
                cycle.startDate && cycle.endDate && cycle.startDate !== cycle.endDate
                  ? `${formatFullSessionDate(cycle.startDate)} – ${formatFullSessionDate(
                      cycle.endDate
                    )}`
                  : cycle.startDate
                  ? formatFullSessionDate(cycle.startDate)
                  : "";
              const singleTrack = cycle.tracks.length === 1 ? cycle.tracks[0] : null;
              const gridColsClass =
                cycle.tracks.length >= 3
                  ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 md:divide-x divide-y md:divide-y-0"
                  : cycle.tracks.length === 2
                  ? "grid-cols-1 md:grid-cols-2 md:divide-x divide-y md:divide-y-0"
                  : "grid-cols-1";
              const isCurrentCycle = cycleIdx === 0;

              return (
                <section
                  key={cycle.cycleId}
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: "var(--bg-card)",
                    borderColor:
                      cycle.status === "overdue"
                        ? "var(--label-red-border)"
                        : "var(--border-main)",
                  }}
                >
                  {/* Calm Neutral Cycle Header Bar (semantic color reserved for badge only) */}
                  <div
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b"
                    style={{
                      background: "var(--bg-panel)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span
                        className="text-[12.5px] font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {cycle.title}
                      </span>
                      {dateRangeText && (
                        <span
                          className="text-[11.5px] tabular-nums"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          · {dateRangeText}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {singleTrack && (
                        <span
                          className="text-[12px] font-semibold tabular-nums"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {singleTrack.label}{" "}
                          <span
                            style={{
                              color:
                                singleTrack.unpaid > 0
                                  ? "var(--label-red-text)"
                                  : "var(--text-primary)",
                            }}
                          >
                            {singleTrack.sessionNumber}
                          </span>
                          {singleTrack.sessionTotal > 0 && (
                            <span style={{ color: "var(--text-muted)" }}>
                              /{singleTrack.sessionTotal}
                            </span>
                          )}
                        </span>
                      )}
                      {cycle.price !== null && cycle.price > 0 && (
                        <span
                          className="text-[12px] font-semibold tabular-nums"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {cycle.price.toLocaleString()} SAR
                        </span>
                      )}
                      <span
                        className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border"
                        style={{
                          background: badgeStyle.bg,
                          borderColor: badgeStyle.border,
                          color: badgeStyle.text,
                        }}
                      >
                        {badgeStyle.label}
                      </span>
                    </div>
                  </div>

                  {/* Flush Per-track Session Table(s) — zero nested boxes */}
                  <div
                    className={`grid ${gridColsClass}`}
                    style={{ borderColor: "var(--border-main)" }}
                  >
                    {cycle.tracks.map((track) => (
                      <TrackHistoryTable
                        key={track.track}
                        track={track}
                        showRemainingSlots={isCurrentCycle}
                        showTrackHeader={!singleTrack}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
