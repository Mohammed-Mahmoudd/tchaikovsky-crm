"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Eye,
  FileText,
  Loader2,
  Paperclip,
  Send,
  X,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import { type PreviewableReceipt, ReceiptPreviewModal } from "./ReceiptPreviewModal";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { fetchWithApiFallback, resolveDirectMediaUrl } from "../utils/apiBase";
import {
  type OperationStudentPanelProgress,
  getStudentPanelTracks,
} from "../utils/operationInstructorSidebar";
import {
  type CreatePaymentVerificationInput,
  PAYMENT_METHOD_OPTIONS,
  type PaymentMethod,
  type ReceiptCandidate,
  buildDefaultCycleLabel,
} from "../utils/paymentVerifications";

export interface SendToFinanceModalProps {
  open: boolean;
  title?: string;
  student: OperationStudentPanelProgress | null;
  conversationId: string;
  conversationName: string;
  receiptCandidates: ReadonlyArray<ReceiptCandidate>;
  onSubmit: (
    payload: CreatePaymentVerificationInput
  ) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export function SendToFinanceModal({
  open,
  title = "Mark as Paid",
  student,
  conversationId,
  conversationName,
  receiptCandidates,
  onSubmit,
  onClose,
}: SendToFinanceModalProps) {
  useMobileBackLayer({
    id: "operation-send-to-finance-modal",
    active: open,
    onBack: onClose,
    scope: "overlay",
  });

  if (!open || !student) return null;

  return (
    <SendToFinanceModalInner
      key={`${conversationId}:${student.studentId}`}
      title={title}
      student={student}
      conversationId={conversationId}
      conversationName={conversationName}
      receiptCandidates={receiptCandidates}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}

function SendToFinanceModalInner({
  title = "Mark as Paid",
  student,
  conversationId,
  conversationName,
  receiptCandidates,
  onSubmit,
  onClose,
}: Omit<SendToFinanceModalProps, "open" | "student"> & {
  student: OperationStudentPanelProgress;
}) {
  const { authFetch } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [amountSar, setAmountSar] = useState<string>(
    student.activePackagePrice && student.activePackagePrice > 0
      ? String(student.activePackagePrice)
      : ""
  );
  const [cycleLabel, setCycleLabel] = useState<string>(() =>
    buildDefaultCycleLabel(student)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [submittedReference, setSubmittedReference] = useState<string>("");
  const [operationNote, setOperationNote] = useState<string>("");
  const [selectedReceipt, setSelectedReceipt] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
    isImage: boolean;
  } | null>(() => {
    const first = receiptCandidates[0];
    return first
      ? {
          url: first.url,
          fileName: first.fileName,
          mimeType: first.mimeType,
          isImage: first.isImage,
        }
      : null;
  });

  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<PreviewableReceipt | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting && !previewReceipt) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, previewReceipt, onClose]);

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isImage && !isPdf) {
      setError("Please upload an image or PDF receipt.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError("Receipt file must be 15 MB or smaller.");
      return;
    }

    setError(null);
    setIsUploading(true);
    try {
      const res = await fetchWithApiFallback(authFetch, "/messages/upload", {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "X-File-Name": encodeURIComponent(file.name),
          "X-Mime-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      if (!res) throw new Error("Could not reach the CRM server.");
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { url?: string; fileName?: string; mimeType?: string };
        error?: string;
      } | null;
      if (!res.ok || !json?.success || !json.data?.url) {
        throw new Error(json?.error || "Could not upload receipt file.");
      }
      setSelectedReceipt({
        url: json.data.url,
        fileName: json.data.fileName || file.name,
        mimeType: json.data.mimeType || file.type,
        isImage,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not upload receipt file.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isUploading) return;

    const parsedAmount = Number(amountSar.replace(/,/g, "").trim());
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter a valid payment amount in SAR.");
      return;
    }
    if (!cycleLabel.trim()) {
      setError("Enter a short package or cycle description.");
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const tracks = getStudentPanelTracks(student).map((t) => t.track);
      const res = await onSubmit({
        studentId: student.studentId,
        studentName: student.studentName,
        campus: student.branchLocation,
        instrument: student.instrument,
        conversationId,
        conversationName,
        groupConversationId: student.groupConversationId ?? null,
        directConversationId: student.directConversationId ?? null,
        amountSar: parsedAmount,
        cycleLabel: cycleLabel.trim(),
        tracks,
        paymentMethod,
        receiptUrl: selectedReceipt?.url ?? null,
        receiptFileName: selectedReceipt?.fileName ?? "",
        receiptMimeType: selectedReceipt?.mimeType ?? "",
        submittedReference: submittedReference.trim(),
        operationNote: operationNote.trim(),
      });
      if (!res.ok) {
        setError(res.error || "Could not send payment request to Finance.");
        return;
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Send payment check to Finance for ${student.studentName}`}
      className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[92dvh] sm:max-w-lg sm:rounded-xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden border"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
          color: "var(--text-primary)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 border-b shrink-0"
          style={{ borderColor: "var(--border-main)" }}
        >
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
              {title}
            </h2>
            <p className="text-[12px] truncate mt-0.5" style={{ color: "var(--text-secondary)" }}>
              {[student.studentName, student.branchLocation, student.instrument]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] sm:min-w-[30px] sm:min-h-[30px] flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Amount & Reference row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="pv-amount-sar"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Amount (SAR)
              </label>
              <input
                id="pv-amount-sar"
                type="text"
                inputMode="decimal"
                autoFocus={!amountSar}
                required
                value={amountSar}
                onChange={(e) => setAmountSar(e.target.value)}
                placeholder="e.g. 1200"
                className="w-full min-h-[42px] sm:min-h-[36px] px-3 rounded-[6px] border text-base sm:text-[13px] font-semibold tabular-nums outline-none focus:border-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <div>
              <label
                htmlFor="pv-ref"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Transfer ref (optional)
              </label>
              <input
                id="pv-ref"
                type="text"
                maxLength={80}
                value={submittedReference}
                onChange={(e) => setSubmittedReference(e.target.value)}
                placeholder="e.g. Albilad 6001"
                className="w-full min-h-[42px] sm:min-h-[36px] px-3 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          </div>

          {/* Package / Cycle label */}
          <div>
            <label
              htmlFor="pv-cycle"
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Package / cycle
            </label>
            <input
              id="pv-cycle"
              type="text"
              required
              maxLength={120}
              value={cycleLabel}
              onChange={(e) => setCycleLabel(e.target.value)}
              placeholder="e.g. Renewal · In-Person (4)"
              className="w-full min-h-[42px] sm:min-h-[36px] px-3 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          {/* Payment Method */}
          <div>
            <span
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Payment method
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_METHOD_OPTIONS.map((opt) => {
                const selected = paymentMethod === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPaymentMethod(opt.value)}
                    className="px-2.5 py-1.5 sm:py-1 rounded-[6px] border text-[11.5px] font-medium transition-colors cursor-pointer"
                    style={
                      selected
                        ? {
                            background: "var(--bg-selected)",
                            borderColor: "var(--label-blue-border)",
                            color: "var(--bg-banner)",
                          }
                        : {
                            background: "var(--bg-input)",
                            borderColor: "var(--border-input)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Receipt Picker (1-click from recent chat screenshots + Upload) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-secondary)" }}
              >
                Transfer receipt (optional)
              </span>
              <div className="flex items-center gap-1.5">
                {selectedReceipt && (
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt(null)}
                    className="text-[11px] font-medium hover:underline cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                  style={{
                    background: "var(--bg-input)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  {isUploading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Paperclip className="w-3 h-3" />
                  )}
                  <span>{isUploading ? "Uploading..." : "Upload file"}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={handleUploadReceipt}
                />
              </div>
            </div>

            {receiptCandidates.length > 0 && (
              <div>
                <p className="text-[11px] mb-1.5" style={{ color: "var(--text-muted)" }}>
                  Recent receipts in this chat:
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {receiptCandidates.map((cand) => {
                    const isPicked = selectedReceipt?.url === cand.url;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() =>
                          setSelectedReceipt(
                            isPicked
                              ? null
                              : {
                                  url: cand.url,
                                  fileName: cand.fileName,
                                  mimeType: cand.mimeType,
                                  isImage: cand.isImage,
                                }
                          )
                        }
                        title={cand.fileName}
                        className="relative w-14 h-14 rounded-lg border overflow-hidden shrink-0 flex items-center justify-center cursor-pointer transition-all"
                        style={{
                          background: "var(--bg-panel)",
                          borderColor: isPicked ? "var(--bg-banner)" : "var(--border-input)",
                          boxShadow: isPicked ? "0 0 0 2px var(--bg-banner)" : undefined,
                        }}
                      >
                        {cand.isImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={resolveDirectMediaUrl(cand.url)}
                            alt={cand.fileName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-0.5">
                            <FileText
                              className="w-4 h-4"
                              style={{ color: "var(--text-secondary)" }}
                            />
                            <span
                              className="text-[8.5px] font-bold uppercase tracking-wide"
                              style={{ color: "var(--text-muted)" }}
                            >
                              PDF
                            </span>
                          </div>
                        )}
                        {isPicked && (
                          <span
                            className="absolute top-1 end-1 w-4 h-4 rounded-full text-white flex items-center justify-center"
                            style={{ background: "var(--bg-banner)" }}
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedReceipt && (
              <div
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[6px] border text-[11.5px]"
                style={{
                  background: "var(--bg-panel)",
                  borderColor: "var(--border-main)",
                }}
              >
                <button
                  type="button"
                  onClick={() =>
                    setPreviewReceipt({
                      url: selectedReceipt.url,
                      fileName: selectedReceipt.fileName,
                      mimeType: selectedReceipt.mimeType,
                    })
                  }
                  title={`Preview ${selectedReceipt.fileName}`}
                  className="truncate font-medium min-w-0 flex-1 text-left hover:underline cursor-pointer"
                  style={{ color: "var(--text-primary)" }}
                >
                  Attached: {selectedReceipt.fileName}
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewReceipt({
                        url: selectedReceipt.url,
                        fileName: selectedReceipt.fileName,
                        mimeType: selectedReceipt.mimeType,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border text-[11px] font-semibold hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-input)",
                      color: "var(--bg-banner)",
                    }}
                  >
                    <Eye className="w-3 h-3 shrink-0" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt(null)}
                    aria-label="Remove attached receipt"
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="pv-note"
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Note for Finance (optional)
            </label>
            <textarea
              id="pv-note"
              rows={2}
              maxLength={500}
              value={operationNote}
              onChange={(e) => setOperationNote(e.target.value)}
              placeholder="Account holder name, partial payment details, etc."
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

          {/* Footer Buttons */}
          <div
            className="pt-2 flex items-center justify-end gap-2 border-t"
            style={{ borderColor: "var(--border-main)" }}
          >
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[40px] sm:min-h-[34px] px-3.5 rounded-[6px] border text-[12.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-input)",
                color: "var(--text-secondary)",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="min-h-[40px] sm:min-h-[34px] px-4 rounded-[6px] text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
              style={{ background: "var(--bg-banner)" }}
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? "Submitting..." : "Submit"}</span>
            </button>
          </div>
        </form>
      </div>

      <ReceiptPreviewModal
        receipt={previewReceipt}
        onClose={() => setPreviewReceipt(null)}
      />
    </div>
  );
}
