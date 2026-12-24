"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  MessageSquare,
  Paperclip,
  X,
  XCircle,
} from "lucide-react";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { resolveDirectMediaUrl } from "../utils/apiBase";
import { type PreviewableReceipt, isImageReceiptFile, isPdfReceipt } from "./ReceiptPreviewModal";
import { formatFullSessionDate } from "../utils/operationInstructorSidebar";
import {
  type PaymentVerificationRequest,
  type ReviewPaymentVerificationInput,
  formatPaidTimelineText,
  formatSarAmount,
  getPaymentMethodLabel,
  getPaymentStatusTokenStyle,
} from "../utils/paymentVerifications";

export interface PaymentReviewDrawerProps {
  request: PaymentVerificationRequest | null;
  canReview: boolean;
  canOpenChat: boolean;
  onReview: (
    requestId: string,
    payload: ReviewPaymentVerificationInput
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenReceiptPreview: (receipt: PreviewableReceipt) => void;
  onOpenChat?: (conversationId: string) => void;
  onClose: () => void;
}

function getTodayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function PaymentReviewDrawer(props: PaymentReviewDrawerProps) {
  useMobileBackLayer({
    id: "payment-review-drawer",
    active: Boolean(props.request),
    onBack: props.onClose,
    scope: "overlay",
  });

  if (!props.request) return null;

  return <PaymentReviewDrawerInner key={props.request.id} {...props} request={props.request} />;
}

function PaymentReviewDrawerInner({
  request,
  canReview,
  canOpenChat,
  onReview,
  onOpenReceiptPreview,
  onOpenChat,
  onClose,
}: Omit<PaymentReviewDrawerProps, "request"> & { request: PaymentVerificationRequest }) {
  const [financeReference, setFinanceReference] = useState<string>(
    request.financeReference || request.submittedReference || ""
  );
  const [paidDate, setPaidDate] = useState<string>(() =>
    request.paidDate ? request.paidDate.slice(0, 10) : getTodayDateInputValue()
  );
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState<string>(request.financeNote || "");
  const [submittingAction, setSubmittingAction] = useState<"paid" | "not_paid" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submittingAction) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submittingAction]);

  const statusToken = getPaymentStatusTokenStyle(request.status);
  const receiptObj: PreviewableReceipt | null = request.receiptUrl
    ? {
        url: resolveDirectMediaUrl(request.receiptUrl),
        fileName: request.receiptFileName || "Transfer receipt",
        mimeType: request.receiptMimeType,
      }
    : null;
  const receiptIsPdf = receiptObj ? isPdfReceipt(receiptObj) : false;
  const receiptIsImg = receiptObj ? isImageReceiptFile(receiptObj) : false;
  const targetChatId =
    request.directConversationId || request.conversationId || request.groupConversationId || "";

  const handleConfirmPaid = async () => {
    if (!canReview || submittingAction) return;
    setError(null);
    setSubmittingAction("paid");
    try {
      const res = await onReview(request.id, {
        status: "paid",
        financeReference: financeReference.trim(),
        paidDate,
        financeNote: "",
      });
      if (!res.ok) {
        setError(res.error || "Could not confirm payment.");
        return;
      }
      setShowRejectBox(false);
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleMarkNotPaid = async () => {
    if (!canReview || submittingAction) return;
    if (!rejectReason.trim()) {
      setError("Enter a short reason why this payment could not be confirmed.");
      return;
    }
    setError(null);
    setSubmittingAction("not_paid");
    try {
      const res = await onReview(request.id, {
        status: "not_paid",
        financeNote: rejectReason.trim(),
      });
      if (!res.ok) {
        setError(res.error || "Could not mark payment as not paid.");
        return;
      }
      setShowRejectBox(false);
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Review payment for ${request.studentName}`}
      className="fixed inset-0 z-[105] bg-black/45 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
      onClick={() => {
        if (!submittingAction) onClose();
      }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-full border-l shadow-2xl flex flex-col overflow-hidden"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
          color: "var(--text-primary)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Drawer Header */}
        <div
          className="px-5 py-4 border-b flex items-start justify-between gap-3 shrink-0"
          style={{ borderColor: "var(--border-main)" }}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
                {request.studentName}
              </h2>
              <span
                className="px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border whitespace-nowrap"
                style={{
                  background: statusToken.bg,
                  borderColor: statusToken.border,
                  color: statusToken.text,
                }}
              >
                {statusToken.label}
              </span>
            </div>
            <p className="text-[12px] truncate" style={{ color: "var(--text-secondary)" }}>
              {[request.campus, request.instrument, request.cycleLabel]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canOpenChat && targetChatId && onOpenChat && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenChat(targetChatId);
                }}
                className="min-h-[32px] px-2.5 rounded-[6px] border text-[11.5px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                <MessageSquare className="w-3.5 h-3.5" style={{ color: "var(--bg-banner)" }} />
                <span className="hidden sm:inline">Open chat</span>
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(submittingAction)}
              onClick={onClose}
              aria-label="Close review drawer"
              className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-[6px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4"
          style={{ background: "var(--bg-page)" }}
        >
          {/* Amount & Summary Card */}
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <div className="flex items-baseline justify-between gap-2 pb-3 border-b" style={{ borderColor: "var(--border-main)" }}>
              <div>
                <p
                  className="text-[10px] font-semibold uppercase tracking-wide"
                  style={{ color: "var(--text-muted)" }}
                >
                  Amount
                </p>
                <p
                  className="text-[22px] font-bold tabular-nums leading-tight mt-0.5"
                  style={{ color: "var(--text-primary)" }}
                >
                  {formatSarAmount(request.amountSar)}
                </p>
              </div>
              <div className="text-right">
                <p
                  className="text-[10px] font-semibold uppercase tracking-wide"
                  style={{ color: "var(--text-muted)" }}
                >
                  Payment method
                </p>
                <p className="text-[13px] font-semibold mt-1" style={{ color: "var(--text-primary)" }}>
                  {getPaymentMethodLabel(request.paymentMethod)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12px]">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                  Submitted by
                </p>
                <p className="font-medium mt-0.5" style={{ color: "var(--text-primary)" }}>
                  {request.requestedBy?.name || "Operations"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                  Submitted date
                </p>
                <p className="font-medium tabular-nums mt-0.5" style={{ color: "var(--text-primary)" }}>
                  {formatFullSessionDate(request.requestedAt) || "—"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                  Reference
                </p>
                <p className="font-medium mt-0.5" style={{ color: "var(--text-primary)" }}>
                  {request.financeReference || request.submittedReference || "—"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                  Package / cycle
                </p>
                <p className="font-medium mt-0.5 truncate" title={request.cycleLabel} style={{ color: "var(--text-primary)" }}>
                  {request.cycleLabel}
                </p>
              </div>
            </div>

            {request.operationNote && (
              <div
                className="rounded-lg px-3 py-2 border text-[12px]"
                style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wide block mb-0.5" style={{ color: "var(--text-muted)" }}>
                  Note from Operations
                </span>
                <p style={{ color: "var(--text-primary)" }}>{request.operationNote}</p>
              </div>
            )}
          </div>

          {/* Transfer Receipt */}
          <div
            className="rounded-xl border overflow-hidden"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
              style={{ borderColor: "var(--border-main)" }}
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
                <Paperclip className="w-3.5 h-3.5" />
                <span>Transfer receipt</span>
              </span>

              {receiptObj && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenReceiptPreview(receiptObj)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold hover:underline cursor-pointer"
                    style={{ color: "var(--bg-banner)" }}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Full preview</span>
                  </button>
                  <a
                    href={receiptObj.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium hover:underline"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open tab</span>
                  </a>
                </div>
              )}
            </div>

            {receiptObj ? (
              receiptIsPdf ? (
                <div className="p-3" style={{ background: "var(--bg-panel)" }}>
                  <iframe
                    src={receiptObj.url}
                    title={receiptObj.fileName}
                    className="w-full h-[320px] rounded-lg border bg-white"
                    style={{ borderColor: "var(--border-main)" }}
                  />
                </div>
              ) : receiptIsImg ? (
                <button
                  type="button"
                  onClick={() => onOpenReceiptPreview(receiptObj)}
                  className="block w-full p-3 cursor-zoom-in text-center"
                  style={{ background: "var(--bg-panel)" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receiptObj.url}
                    alt={receiptObj.fileName}
                    className="max-h-[300px] mx-auto rounded-lg object-contain"
                  />
                </button>
              ) : (
                <div className="p-4 flex items-center justify-between gap-2 text-[12px]">
                  <span className="truncate font-medium">{receiptObj.fileName}</span>
                  <button
                    type="button"
                    onClick={() => onOpenReceiptPreview(receiptObj)}
                    className="px-2.5 py-1 rounded-[6px] border text-[11.5px] font-semibold cursor-pointer"
                    style={{
                      background: "var(--bg-input)",
                      borderColor: "var(--border-input)",
                      color: "var(--bg-banner)",
                    }}
                  >
                    Preview
                  </button>
                </div>
              )
            ) : (
              <div className="p-5 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
                No receipt file attached to this payment check.
              </div>
            )}
          </div>

          {/* Finance Review Status Banner (when already reviewed) */}
          {request.status !== "pending" && (
            <div
              className="rounded-xl border p-3.5 space-y-1 text-[12px]"
              style={{
                background: statusToken.bg,
                borderColor: statusToken.border,
                color: statusToken.text,
              }}
            >
              <p className="font-semibold">{formatPaidTimelineText(request)}</p>
              {request.reviewedBy?.name && (
                <p className="text-[11.5px] opacity-90">
                  Reviewed by {request.reviewedBy.name}
                  {request.reviewedAt ? ` · ${formatFullSessionDate(request.reviewedAt)}` : ""}
                </p>
              )}
              {request.status === "not_paid" && request.financeNote && (
                <p className="text-[12px] pt-1 font-medium">Reason: {request.financeNote}</p>
              )}
            </div>
          )}

          {/* Finance Review Controls */}
          {canReview && (
            <div
              className="rounded-xl border p-4 space-y-3"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            >
              <p
                className="text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: "var(--text-secondary)" }}
              >
                {request.status === "pending" ? "Finance confirmation" : "Update Finance decision"}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="drawer-fin-ref"
                    className="block text-[10.5px] font-semibold uppercase tracking-wide mb-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Transfer ref
                  </label>
                  <input
                    id="drawer-fin-ref"
                    type="text"
                    maxLength={80}
                    value={financeReference}
                    onChange={(e) => setFinanceReference(e.target.value)}
                    placeholder="e.g. #48213"
                    className="w-full min-h-[36px] px-2.5 rounded-[6px] border text-[12.5px] outline-none focus:border-[var(--bg-banner)]"
                    style={{
                      background: "var(--bg-input)",
                      borderColor: "var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="drawer-fin-date"
                    className="block text-[10.5px] font-semibold uppercase tracking-wide mb-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Payment date
                  </label>
                  <input
                    id="drawer-fin-date"
                    type="date"
                    value={paidDate}
                    onChange={(e) => setPaidDate(e.target.value)}
                    className="w-full min-h-[36px] px-2.5 rounded-[6px] border text-[12.5px] outline-none focus:border-[var(--bg-banner)]"
                    style={{
                      background: "var(--bg-input)",
                      borderColor: "var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              </div>

              {showRejectBox && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="drawer-fin-reject"
                    className="block text-[10.5px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--label-red-text)" }}
                  >
                    Reason not received (shown to Operations)
                  </label>
                  <textarea
                    id="drawer-fin-reject"
                    rows={2}
                    maxLength={500}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g. Transfer not received in Albilad account yet"
                    className="w-full px-2.5 py-2 rounded-[6px] border text-[12.5px] outline-none resize-none"
                    style={{
                      background: "var(--bg-input)",
                      borderColor: "var(--label-red-border)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              )}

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
                  disabled={Boolean(submittingAction)}
                  onClick={() => void handleConfirmPaid()}
                  className="flex-1 min-w-[140px] min-h-[38px] px-4 rounded-[6px] text-[12.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                  style={{ background: "var(--label-green-dot)" }}
                >
                  {submittingAction === "paid" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{submittingAction === "paid" ? "Confirming..." : "Confirm Paid"}</span>
                </button>

                {!showRejectBox ? (
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => {
                      setError(null);
                      setShowRejectBox(true);
                    }}
                    className="min-h-[38px] px-3.5 rounded-[6px] border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--label-red-border)",
                      color: "var(--label-red-text)",
                    }}
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Mark Not Paid</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => void handleMarkNotPaid()}
                    className="min-h-[38px] px-3.5 rounded-[6px] text-[12.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                    style={{ background: "var(--label-red-dot)" }}
                  >
                    {submittingAction === "not_paid" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    <span>
                      {submittingAction === "not_paid" ? "Saving..." : "Confirm Not Paid"}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
