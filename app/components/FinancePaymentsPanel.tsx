"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  Paperclip,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { resolveDirectMediaUrl } from "../utils/apiBase";
import { type PreviewableReceipt } from "./ReceiptPreviewModal";
import {
  formatFullSessionDate,
  formatShortSessionDate,
} from "../utils/operationInstructorSidebar";
import {
  type PaymentVerificationRequest,
  type PaymentVerificationStatus,
  type PaymentVerificationSummary,
  type ReviewPaymentVerificationInput,
  formatPaidTimelineText,
  formatSarAmount,
  getPaymentMethodLabel,
  getPaymentStatusTokenStyle,
} from "../utils/paymentVerifications";

type FinanceQueueFilter = "pending" | "paid" | "not_paid" | "all";

export interface FinancePaymentsPanelProps {
  items: ReadonlyArray<PaymentVerificationRequest>;
  summary: PaymentVerificationSummary;
  loading: boolean;
  error: string | null;
  canReview: boolean;
  title?: string;
  onSwitchToChats?: () => void;
  onRetry: () => void;
  onReview: (
    requestId: string,
    payload: ReviewPaymentVerificationInput
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenReceiptPreview: (receipt: PreviewableReceipt) => void;
}

function getTodayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function ReviewForm({
  request,
  onReview,
}: {
  request: PaymentVerificationRequest;
  onReview: (
    requestId: string,
    payload: ReviewPaymentVerificationInput
  ) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [financeReference, setFinanceReference] = useState(
    request.financeReference || request.submittedReference || ""
  );
  const [paidDate, setPaidDate] = useState(getTodayDateInputValue);
  const [financeNote, setFinanceNote] = useState(request.financeNote || "");
  const [submittingAction, setSubmittingAction] = useState<"paid" | "not_paid" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const handleAction = async (targetStatus: "paid" | "not_paid") => {
    if (submittingAction) return;
    if (targetStatus === "not_paid" && !financeNote.trim()) {
      setError("Please add a short reason before marking this payment as Not Paid.");
      return;
    }

    setError(null);
    setSubmittingAction(targetStatus);
    try {
      const res = await onReview(request.id, {
        status: targetStatus,
        financeReference: financeReference.trim(),
        paidDate: targetStatus === "paid" ? paidDate : undefined,
        financeNote: financeNote.trim(),
      });
      if (!res.ok) {
        setError(res.error || "Could not update payment status.");
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <div
      className="rounded-xl border p-4 space-y-3"
      style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
    >
      <h4
        className="text-[11px] font-bold uppercase tracking-wider"
        style={{ color: "var(--text-muted)" }}
      >
        Finance verification
      </h4>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`fin-ref-${request.id}`}
            className="block text-[11px] font-semibold mb-1"
            style={{ color: "var(--text-secondary)" }}
          >
            Bank / receipt reference
          </label>
          <input
            id={`fin-ref-${request.id}`}
            type="text"
            maxLength={80}
            value={financeReference}
            onChange={(e) => setFinanceReference(e.target.value)}
            placeholder="e.g. #48213"
            className="w-full min-h-[40px] sm:min-h-[34px] px-3 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          />
        </div>

        <div>
          <label
            htmlFor={`fin-date-${request.id}`}
            className="block text-[11px] font-semibold mb-1"
            style={{ color: "var(--text-secondary)" }}
          >
            Payment date
          </label>
          <input
            id={`fin-date-${request.id}`}
            type="date"
            value={paidDate}
            onChange={(e) => setPaidDate(e.target.value)}
            className="w-full min-h-[40px] sm:min-h-[34px] px-3 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          />
        </div>
      </div>

      <div>
        <label
          htmlFor={`fin-note-${request.id}`}
          className="block text-[11px] font-semibold mb-1"
          style={{ color: "var(--text-secondary)" }}
        >
          Finance note (required if Not Paid)
        </label>
        <textarea
          id={`fin-note-${request.id}`}
          rows={2}
          maxLength={500}
          value={financeNote}
          onChange={(e) => {
            setFinanceNote(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Optional note on confirmation, or reason if transfer was not received..."
          className="w-full px-3 py-2 rounded-[6px] border text-base sm:text-[13px] outline-none resize-none focus:border-[var(--bg-banner)]"
          style={{
            background: "var(--bg-input)",
            borderColor: "var(--border-input)",
            color: "var(--text-primary)",
          }}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2 rounded-[6px] border text-[12px]"
          style={{
            background: "var(--label-red-bg)",
            borderColor: "var(--label-red-border)",
            color: "var(--label-red-text)",
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={submittingAction !== null}
          onClick={() => void handleAction("paid")}
          className="flex-1 min-w-[140px] min-h-[42px] sm:min-h-[36px] px-4 rounded-[6px] text-[12.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
          style={{ background: "var(--label-green-dot)" }}
        >
          {submittingAction === "paid" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4" />
          )}
          <span>{submittingAction === "paid" ? "Confirming..." : "Confirm Paid"}</span>
        </button>

        <button
          type="button"
          disabled={submittingAction !== null}
          onClick={() => void handleAction("not_paid")}
          className="min-h-[42px] sm:min-h-[36px] px-4 rounded-[6px] border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
          style={{
            background: "var(--label-red-bg)",
            borderColor: "var(--label-red-border)",
            color: "var(--label-red-text)",
          }}
        >
          {submittingAction === "not_paid" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <XCircle className="w-4 h-4" />
          )}
          <span>{submittingAction === "not_paid" ? "Updating..." : "Mark Not Paid"}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Dedicated Finance Payment Verification Queue mounted inside Finance Inbox:
 * - Left pane: Pending / Paid / Not paid filter chips, search, campus filter, request rows.
 * - Right pane: Full receipt preview + Finance-only Confirm Paid / Mark Not Paid controls.
 * - Live SSE sync pushes updates directly to Operation Inbox with zero page reload.
 */
export function FinancePaymentsPanel({
  items,
  summary,
  loading,
  error,
  canReview,
  title,
  onSwitchToChats,
  onRetry,
  onReview,
  onOpenReceiptPreview,
}: FinancePaymentsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<FinanceQueueFilter>("pending");
  const [campusFilter, setCampusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  useMobileBackLayer({
    id: "finance-payment-detail",
    active: mobileDetailOpen,
    onBack: () => setMobileDetailOpen(false),
    scope: "mobile",
  });

  const campuses = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.campus) set.add(item.campus);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (campusFilter !== "all" && item.campus !== campusFilter) return false;
      if (q) {
        const hay =
          `${item.studentName} ${item.conversationName} ${item.campus} ${item.instrument} ${item.cycleLabel} ${item.submittedReference} ${item.financeReference} ${item.amountSar} ${item.requestedBy?.name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, statusFilter, campusFilter, searchQuery]);

  const activeRequest = useMemo(() => {
    if (selectedId) {
      const found = filteredItems.find((item) => item.id === selectedId);
      if (found) return found;
    }
    return filteredItems[0] ?? null;
  }, [filteredItems, selectedId]);

  const statusChips: ReadonlyArray<{
    id: FinanceQueueFilter;
    label: string;
    count: number;
  }> = [
    { id: "pending", label: "Pending", count: summary.pendingCount },
    { id: "paid", label: "Paid", count: summary.paidCount },
    { id: "not_paid", label: "Not paid", count: summary.notPaidCount },
    { id: "all", label: "All", count: summary.totalCount },
  ];

  const isImageReceipt = (req: PaymentVerificationRequest): boolean =>
    Boolean(req.receiptUrl) &&
    (req.receiptMimeType.startsWith("image/") || !/\.pdf(\?|$)/i.test(req.receiptUrl || ""));

  return (
    <div
      className="flex h-full w-full overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Left Queue Pane */}
      <div
        className={`flex flex-col h-full min-h-0 overflow-hidden w-full md:w-[330px] lg:w-[360px] shrink-0 border-r ${
          mobileDetailOpen ? "hidden md:flex" : "flex"
        }`}
        style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
      >
        {/* Top Header + optional Chats | Payments switch */}
        <div
          className={`px-3.5 pt-3 ${onSwitchToChats ? "pb-0 space-y-2.5" : "pb-3"} shrink-0 border-b`}
          style={{ borderColor: "var(--border-main)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[15px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
              {title || (onSwitchToChats ? "Finance Inbox" : "Payments")}
            </h1>
            {summary.pendingAmountSar > 0 && (
              <span
                className="text-[11px] font-semibold tabular-nums"
                style={{ color: "var(--label-amber-text)" }}
              >
                {formatSarAmount(summary.pendingAmountSar)} pending
              </span>
            )}
          </div>

          {onSwitchToChats && (
            <div role="tablist" aria-label="Finance workspace views" className="flex items-stretch gap-3">
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={onSwitchToChats}
                className="relative pb-2 text-[12.5px] font-semibold transition-colors cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                Chats
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="relative pb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <span>Payments</span>
                {summary.pendingCount > 0 && (
                  <span className="text-[11.5px] font-bold tabular-nums" style={{ color: "var(--label-amber-text)" }}>
                    {summary.pendingCount}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                  style={{ background: "var(--bg-banner)" }}
                />
              </button>
            </div>
          )}
        </div>

        {/* Search + Filter Bar */}
        <div
          className="p-3 space-y-2 shrink-0 border-b"
          style={{ borderColor: "var(--border-main)" }}
        >
          <div className="flex items-center gap-1.5">
            <div
              className="flex-1 min-w-0 flex items-center gap-2 px-2.5 h-[36px] sm:h-[32px] rounded-[6px] border"
              style={{ background: "var(--bg-input)", borderColor: "var(--border-input)" }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, ref, amount..."
                aria-label="Search payment checks"
                className="flex-1 min-w-0 bg-transparent text-base sm:text-[12.5px] outline-none placeholder:text-[var(--text-muted)]"
                style={{ color: "var(--text-primary)" }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {campuses.length > 1 && (
              <select
                value={campusFilter}
                onChange={(e) => setCampusFilter(e.target.value)}
                aria-label="Filter by campus"
                className="h-[36px] sm:h-[32px] px-2 rounded-[6px] border text-[12px] font-medium outline-none cursor-pointer max-w-[120px]"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="all">All campuses</option>
                {campuses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {statusChips.map((chip) => {
              const selected = statusFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className="px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors cursor-pointer"
                  style={
                    selected
                      ? {
                          background: "var(--bg-selected)",
                          borderColor: "var(--label-blue-border)",
                          color: "var(--bg-banner)",
                        }
                      : {
                          background: "transparent",
                          borderColor: "var(--border-main)",
                          color: "var(--text-secondary)",
                        }
                  }
                >
                  <span>{chip.label}</span>
                  <span className="tabular-nums opacity-85">{chip.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Request List */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {loading && items.length === 0 ? (
            <div className="divide-y animate-pulse" style={{ borderColor: "var(--border-main)" }}>
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="p-3.5 space-y-2">
                  <div className="flex justify-between">
                    <div className="h-3.5 w-32 rounded" style={{ background: "var(--bg-pill)" }} />
                    <div className="h-3.5 w-16 rounded" style={{ background: "var(--bg-pill)" }} />
                  </div>
                  <div className="h-3 w-44 rounded" style={{ background: "var(--bg-pill)" }} />
                </div>
              ))}
            </div>
          ) : error && items.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <AlertCircle className="w-5 h-5 mx-auto" style={{ color: "var(--label-red-dot)" }} />
              <p className="text-[13px] font-medium">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="px-3 py-1.5 rounded-[6px] text-[12px] font-semibold cursor-pointer"
                style={{ background: "var(--bg-selected)", color: "var(--bg-banner)" }}
              >
                Retry
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                {statusFilter === "pending"
                  ? "No pending payment checks"
                  : "No matching payment checks"}
              </p>
              <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                When Operations sends a student payment for verification, it appears here immediately.
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--border-main)" }}>
              {filteredItems.map((item) => {
                const isSelected = activeRequest?.id === item.id;
                const pStyle = getPaymentStatusTokenStyle(item.status);
                const dateLabel = formatShortSessionDate(
                  item.paidDate || item.reviewedAt || item.requestedAt
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileDetailOpen(true);
                    }}
                    className={`w-full px-3.5 py-3 text-start transition-colors cursor-pointer space-y-1.5 ${
                      isSelected ? "" : "hover:bg-[var(--bg-hover)]"
                    }`}
                    style={{
                      background: isSelected ? "var(--bg-selected)" : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        dir="auto"
                        className="text-[13.5px] font-semibold truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {item.studentName}
                      </span>
                      <span
                        className="text-[13px] font-bold tabular-nums shrink-0"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {formatSarAmount(item.amountSar)}
                      </span>
                    </div>

                    <p
                      className="text-[11.5px] truncate"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {[item.campus, item.cycleLabel].filter(Boolean).join(" · ")}
                    </p>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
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
                        {item.receiptUrl && (
                          <Paperclip
                            className="w-3 h-3 shrink-0"
                            style={{ color: "var(--text-muted)" }}
                            aria-label="Receipt attached"
                          />
                        )}
                      </div>
                      <span
                        className="text-[11px] truncate tabular-nums"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {[item.requestedBy?.name, dateLabel].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Detail Pane */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden ${
          mobileDetailOpen ? "flex" : "hidden md:flex"
        }`}
        style={{ background: "var(--bg-page)" }}
      >
        {/* Top KPI Summary Bar (desktop) */}
        <div
          className="px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b shrink-0"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              aria-label="Back to payments list"
              className="md:hidden min-w-[36px] min-h-[36px] flex items-center justify-center -ml-1.5 rounded-md"
              style={{ color: "var(--text-secondary)" }}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-[13.5px] font-semibold truncate">
              {activeRequest ? activeRequest.studentName : "Payment verification"}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-4 text-[12px] tabular-nums">
            <span style={{ color: "var(--text-secondary)" }}>
              Pending:{" "}
              <strong style={{ color: "var(--label-amber-text)" }}>
                {summary.pendingCount} ({formatSarAmount(summary.pendingAmountSar)})
              </strong>
            </span>
            <span style={{ color: "var(--text-secondary)" }}>
              Paid:{" "}
              <strong style={{ color: "var(--label-green-text)" }}>
                {summary.paidCount} ({formatSarAmount(summary.paidAmountSar)})
              </strong>
            </span>
            <span style={{ color: "var(--text-secondary)" }}>
              Not paid:{" "}
              <strong style={{ color: "var(--label-red-text)" }}>{summary.notPaidCount}</strong>
            </span>
          </div>
        </div>

        {/* Selected Request Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
          {!activeRequest ? (
            <div className="h-full flex items-center justify-center text-center">
              <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                Select a payment check to review receipt and confirm status.
              </p>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-4">
              {/* Main Details Card */}
              <div
                className="rounded-xl border p-4 sm:p-5 space-y-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2
                        dir="auto"
                        className="text-[16px] font-bold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {activeRequest.studentName}
                      </h2>
                      {(() => {
                        const s = getPaymentStatusTokenStyle(
                          activeRequest.status as PaymentVerificationStatus
                        );
                        return (
                          <span
                            className="px-2 py-0.5 rounded-[5px] text-[11px] font-semibold border"
                            style={{
                              background: s.bg,
                              borderColor: s.border,
                              color: s.text,
                            }}
                          >
                            {s.label}
                          </span>
                        );
                      })()}
                    </div>
                    <p
                      className="text-[12.5px] mt-0.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {[activeRequest.campus, activeRequest.instrument]
                        .filter(Boolean)
                        .join(" · ") || "Student payment check"}
                    </p>
                  </div>

                  <div className="text-end shrink-0">
                    <p
                      className="text-[20px] font-bold tabular-nums leading-none"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {formatSarAmount(activeRequest.amountSar)}
                    </p>
                    <p className="text-[11.5px] mt-1" style={{ color: "var(--text-muted)" }}>
                      {getPaymentMethodLabel(activeRequest.paymentMethod)}
                    </p>
                  </div>
                </div>

                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t text-[12.5px]"
                  style={{ borderColor: "var(--border-main)" }}
                >
                  <div>
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                      Package / cycle
                    </p>
                    <p className="font-medium mt-0.5" style={{ color: "var(--text-primary)" }}>
                      {activeRequest.cycleLabel}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                      Sent by Operations
                    </p>
                    <p className="font-medium mt-0.5" style={{ color: "var(--text-primary)" }}>
                      {[
                        activeRequest.requestedBy?.name || "Operations",
                        formatFullSessionDate(activeRequest.requestedAt),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {activeRequest.submittedReference && (
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                        Submitted reference
                      </p>
                      <p className="font-medium mt-0.5" style={{ color: "var(--text-primary)" }}>
                        {activeRequest.submittedReference}
                      </p>
                    </div>
                  )}
                  {activeRequest.conversationName && (
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                        Operation chat
                      </p>
                      <p className="font-medium mt-0.5 truncate" style={{ color: "var(--text-primary)" }}>
                        {activeRequest.conversationName}
                      </p>
                    </div>
                  )}
                </div>

                {activeRequest.operationNote && (
                  <div
                    className="rounded-lg px-3 py-2 text-[12px] border"
                    style={{
                      background: "var(--bg-panel)",
                      borderColor: "var(--border-main)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                      Operations note:{" "}
                    </span>
                    {activeRequest.operationNote}
                  </div>
                )}
              </div>

              {/* Receipt Preview */}
              {activeRequest.receiptUrl && (
                <div
                  className="rounded-xl border p-4 space-y-2.5"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Attached receipt
                    </h4>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenReceiptPreview({
                            url: activeRequest.receiptUrl as string,
                            fileName: activeRequest.receiptFileName || "Payment receipt",
                            mimeType: activeRequest.receiptMimeType,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11.5px] font-semibold hover:underline cursor-pointer"
                        style={{ color: "var(--bg-banner)" }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Full preview</span>
                      </button>
                      <a
                        href={resolveDirectMediaUrl(activeRequest.receiptUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11.5px] font-medium hover:underline"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <span>Open tab</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  {isImageReceipt(activeRequest) ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenReceiptPreview({
                          url: activeRequest.receiptUrl as string,
                          fileName: activeRequest.receiptFileName || "Payment receipt",
                          mimeType: activeRequest.receiptMimeType,
                        })
                      }
                      className="w-full rounded-lg border overflow-hidden cursor-zoom-in block"
                      style={{
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-main)",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveDirectMediaUrl(activeRequest.receiptUrl)}
                        alt={activeRequest.receiptFileName || "Transfer receipt"}
                        className="w-full max-h-[340px] object-contain mx-auto"
                      />
                    </button>
                  ) : (
                    <div
                      className="rounded-lg border overflow-hidden"
                      style={{
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-main)",
                      }}
                    >
                      <iframe
                        src={resolveDirectMediaUrl(activeRequest.receiptUrl)}
                        title={activeRequest.receiptFileName || "PDF receipt"}
                        className="w-full h-[360px] border-0 bg-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Finance Confirmed Banner OR Review Form */}
              {activeRequest.status === "paid" ? (
                <div
                  className="rounded-xl border p-4 space-y-1.5"
                  style={{
                    background: "var(--label-green-bg)",
                    borderColor: "var(--label-green-border)",
                    color: "var(--label-green-text)",
                  }}
                >
                  <div className="flex items-center gap-2 text-[13px] font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{formatPaidTimelineText(activeRequest)}</span>
                  </div>
                  {activeRequest.reviewedBy?.name && (
                    <p className="text-[12px] opacity-90">
                      Confirmed by {activeRequest.reviewedBy.name}
                      {activeRequest.reviewedAt
                        ? ` on ${formatFullSessionDate(activeRequest.reviewedAt)}`
                        : ""}
                    </p>
                  )}
                  {activeRequest.financeNote && (
                    <p className="text-[12px] opacity-90">{activeRequest.financeNote}</p>
                  )}
                </div>
              ) : (
                <>
                  {activeRequest.status === "not_paid" && (
                    <div
                      className="rounded-xl border p-3.5 space-y-1"
                      style={{
                        background: "var(--label-red-bg)",
                        borderColor: "var(--label-red-border)",
                        color: "var(--label-red-text)",
                      }}
                    >
                      <p className="text-[12.5px] font-semibold">
                        Marked Not Paid
                        {activeRequest.reviewedBy?.name
                          ? ` by ${activeRequest.reviewedBy.name}`
                          : ""}
                      </p>
                      {activeRequest.financeNote && (
                        <p className="text-[12px]">{activeRequest.financeNote}</p>
                      )}
                    </div>
                  )}

                  {canReview && (
                    <ReviewForm
                      key={`${activeRequest.id}:${activeRequest.status}`}
                      request={activeRequest}
                      onReview={onReview}
                    />
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
