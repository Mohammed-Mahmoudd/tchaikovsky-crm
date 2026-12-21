"use client";

import React, { useCallback, useDeferredValue, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  MessageSquare,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { canAccessRoute, useAuth } from "../components/AuthProvider";
import { useCRM } from "../context/CRMContext";
import { PaymentReviewDrawer } from "../components/PaymentReviewDrawer";
import {
  type PreviewableReceipt,
  ReceiptPreviewModal,
} from "../components/ReceiptPreviewModal";
import { usePaymentVerifications } from "../hooks/usePaymentVerifications";
import { useDueStudentsForPayments } from "../hooks/useDueStudentsForPayments";
import {
  formatShortSessionDate,
  getOperationStatusTokenStyle,
} from "../utils/operationInstructorSidebar";
import {
  type DueStudentPaymentRow,
  PAYMENT_METHOD_OPTIONS,
  type PaymentMethod,
  type PaymentPeriodFilter,
  type PaymentVerificationRequest,
  type PaymentVerificationStatus,
  buildCampusPaymentBreakdown,
  buildMethodPaymentBreakdown,
  buildPaymentsCsv,
  canReviewPaymentVerificationRole,
  extractPaymentCampuses,
  filterDueStudents,
  filterPaymentVerifications,
  formatSarAmount,
  getPaymentMethodLabel,
  getPaymentStatusTokenStyle,
  summarizePaymentVerifications,
} from "../utils/paymentVerifications";

type PaymentsWorkspaceTab = "checks" | "due_students" | "breakdown";
type CheckStatusFilter = "all" | PaymentVerificationStatus;
type DueStatusFilter = "all" | "overdue" | "renewal_due";

const PaymentCheckRow = React.memo(function PaymentCheckRow({
  item,
  canReview,
  onSelect,
  onPreviewReceipt,
}: {
  item: PaymentVerificationRequest;
  canReview: boolean;
  onSelect: (id: string) => void;
  onPreviewReceipt: (receipt: PreviewableReceipt) => void;
}) {
  const statusToken = getPaymentStatusTokenStyle(item.status);
  const dateLabel = formatShortSessionDate(
    item.status === "paid"
      ? item.paidDate || item.reviewedAt || item.requestedAt
      : item.requestedAt
  );
  const refText = (item.financeReference || item.submittedReference || "").trim();

  return (
    <tr
      onClick={() => onSelect(item.id)}
      className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
    >
      <td className="py-3 px-4 min-w-[180px]">
        <p
          dir="auto"
          className="text-[13px] font-semibold truncate max-w-[220px]"
          style={{ color: "var(--text-primary)" }}
        >
          {item.studentName}
        </p>
        <p
          className="text-[11px] truncate max-w-[220px] mt-0.5"
          style={{ color: "var(--text-secondary)" }}
        >
          {[item.campus, item.instrument].filter(Boolean).join(" · ") || "—"}
        </p>
      </td>

      <td className="py-3 px-3 min-w-[160px]">
        <p
          className="text-[12.5px] font-medium truncate max-w-[220px]"
          title={item.cycleLabel}
          style={{ color: "var(--text-primary)" }}
        >
          {item.cycleLabel}
        </p>
        {item.requestedBy?.name && (
          <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
            By {item.requestedBy.name}
          </p>
        )}
      </td>

      <td className="py-3 px-3 whitespace-nowrap">
        <p className="text-[12.5px] font-medium" style={{ color: "var(--text-primary)" }}>
          {getPaymentMethodLabel(item.paymentMethod)}
        </p>
        {refText && (
          <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: "var(--text-muted)" }}>
            Ref {refText}
          </p>
        )}
      </td>

      <td className="py-3 px-3 whitespace-nowrap tabular-nums">
        <span className="text-[13px] font-bold" style={{ color: "var(--text-primary)" }}>
          {formatSarAmount(item.amountSar)}
        </span>
      </td>

      <td className="py-3 px-3 whitespace-nowrap tabular-nums text-[12px]" style={{ color: "var(--text-secondary)" }}>
        {dateLabel || "—"}
      </td>

      <td className="py-3 px-3 whitespace-nowrap">
        {item.receiptUrl ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPreviewReceipt({
                url: item.receiptUrl as string,
                fileName: item.receiptFileName || "Transfer receipt",
                mimeType: item.receiptMimeType,
              });
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[5px] border text-[11px] font-semibold hover:bg-[var(--bg-panel)] cursor-pointer"
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-input)",
              color: "var(--bg-banner)",
            }}
          >
            <Eye className="w-3 h-3" />
            <span>Receipt</span>
          </button>
        ) : (
          <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
            —
          </span>
        )}
      </td>

      <td className="py-3 px-3 whitespace-nowrap">
        <span
          className="inline-flex items-center px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border"
          style={{
            background: statusToken.bg,
            borderColor: statusToken.border,
            color: statusToken.text,
          }}
        >
          {statusToken.label}
        </span>
      </td>

      <td className="py-3 px-4 text-right whitespace-nowrap">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(item.id);
          }}
          className="px-2.5 py-1 rounded-[6px] border text-[11.5px] font-semibold transition-colors cursor-pointer hover:bg-[var(--bg-panel)]"
          style={
            item.status === "pending" && canReview
              ? {
                  background: "var(--bg-banner)",
                  borderColor: "var(--bg-banner)",
                  color: "#ffffff",
                }
              : {
                  background: "var(--bg-card)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }
          }
        >
          {item.status === "pending" && canReview ? "Review" : "View"}
        </button>
      </td>
    </tr>
  );
});

const DueStudentRow = React.memo(function DueStudentRow({
  student,
  pendingPayment,
  canOpenChat,
  onOpenPending,
  onOpenChat,
}: {
  student: DueStudentPaymentRow;
  pendingPayment: PaymentVerificationRequest | null;
  canOpenChat: boolean;
  onOpenPending: (paymentId: string) => void;
  onOpenChat: (conversationId: string) => void;
}) {
  const statusToken = getOperationStatusTokenStyle(student.overallStatus);
  const chatId = student.directConversationId || student.groupConversationId || "";
  const instructors = Array.from(
    new Set(student.tracks.map((t) => t.lastInstructorName).filter(Boolean))
  ).join(", ");

  return (
    <tr className="transition-colors hover:bg-[var(--bg-hover)]">
      <td className="py-3 px-4 min-w-[180px]">
        <p
          dir="auto"
          className="text-[13px] font-semibold truncate max-w-[230px]"
          style={{ color: "var(--text-primary)" }}
        >
          {student.crmDisplayName || student.studentName}
        </p>
        <p
          className="text-[11px] truncate max-w-[230px] mt-0.5"
          style={{ color: "var(--text-secondary)" }}
        >
          {[student.campus, student.instrument].filter(Boolean).join(" · ") || "—"}
        </p>
      </td>

      <td className="py-3 px-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {student.tracks.map((t) => {
            const isOverdueTrack = t.unpaid > 0 || t.status === "overdue";
            const isDueTrack = !isOverdueTrack && t.status === "renewal_due";
            return (
              <span
                key={t.track}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border text-[11px] font-medium tabular-nums whitespace-nowrap"
                style={
                  isOverdueTrack
                    ? {
                        background: "var(--label-red-bg)",
                        borderColor: "var(--label-red-border)",
                        color: "var(--label-red-text)",
                      }
                    : isDueTrack
                    ? {
                        background: "var(--label-amber-bg)",
                        borderColor: "var(--label-amber-border)",
                        color: "var(--label-amber-text)",
                      }
                    : {
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-main)",
                        color: "var(--text-secondary)",
                      }
                }
              >
                <span>{t.label}</span>
                <span className="font-semibold">
                  {t.sessionNumber}
                  {t.sessionTotal > 0 ? `/${t.sessionTotal}` : ""}
                </span>
              </span>
            );
          })}
        </div>
      </td>

      <td className="py-3 px-3 text-[12px] max-w-[180px] truncate" style={{ color: "var(--text-secondary)" }} title={instructors}>
        {instructors || "—"}
      </td>

      <td className="py-3 px-3 whitespace-nowrap tabular-nums text-[12.5px]">
        {student.unpaidSessions > 0 ? (
          <span className="font-semibold" style={{ color: "var(--label-red-text)" }}>
            {student.unpaidSessions} unpaid
          </span>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>0</span>
        )}
      </td>

      <td className="py-3 px-3 whitespace-nowrap tabular-nums text-[12.5px] font-semibold" style={{ color: "var(--text-primary)" }}>
        {student.activePackagePrice ? formatSarAmount(student.activePackagePrice) : "—"}
      </td>

      <td className="py-3 px-3 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border"
            style={{
              background: statusToken.bg,
              borderColor: statusToken.border,
              color: statusToken.text,
            }}
          >
            {statusToken.label}
          </span>
          {pendingPayment && (
            <button
              type="button"
              onClick={() => onOpenPending(pendingPayment.id)}
              className="px-2 py-0.5 rounded-[5px] text-[10px] font-semibold border cursor-pointer hover:opacity-85"
              style={{
                background: "var(--label-blue-bg)",
                borderColor: "var(--label-blue-border)",
                color: "var(--label-blue-text)",
              }}
            >
              Check pending
            </button>
          )}
        </div>
      </td>

      <td className="py-3 px-4 text-right whitespace-nowrap">
        {pendingPayment ? (
          <button
            type="button"
            onClick={() => onOpenPending(pendingPayment.id)}
            className="px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold text-white cursor-pointer hover:opacity-90"
            style={{ background: "var(--bg-banner)" }}
          >
            Review check
          </button>
        ) : canOpenChat && chatId ? (
          <button
            type="button"
            onClick={() => onOpenChat(chatId)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border text-[11.5px] font-semibold hover:bg-[var(--bg-panel)] cursor-pointer"
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            <MessageSquare className="w-3 h-3" style={{ color: "var(--bg-banner)" }} />
            <span>Chat</span>
          </button>
        ) : (
          <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
            Awaiting Ops
          </span>
        )}
      </td>
    </tr>
  );
});

export default function PaymentsPage() {
  const { user, isReadOnly } = useAuth();
  const { openChat } = useCRM();

  const canReview = !isReadOnly && canReviewPaymentVerificationRole(user?.role);
  const canOpenOpChat = Boolean(user && canAccessRoute(user, "/operation-inbox"));

  const [activeTab, setActiveTab] = useState<PaymentsWorkspaceTab>("checks");
  const [period, setPeriod] = useState<PaymentPeriodFilter>("this_month");
  const [campusFilter, setCampusFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<CheckStatusFilter>("all");
  const [methodFilter, setMethodFilter] = useState<"all" | PaymentMethod>("all");
  const [dueStatusFilter, setDueStatusFilter] = useState<DueStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const deferredSearch = useDeferredValue(searchQuery);

  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<PreviewableReceipt | null>(null);

  const { items: allPayments, loading, error, refresh, reviewRequest } =
    usePaymentVerifications({ enabled: Boolean(user) });

  const { items: allDueStudents, loading: loadingDue } =
    useDueStudentsForPayments({ enabled: Boolean(user) });

  const campuses = useMemo(
    () => extractPaymentCampuses(allPayments, allDueStudents),
    [allPayments, allDueStudents]
  );

  // Payments scoped by global Period + Campus filters (drives KPI cards + status chip counts + breakdown)
  const periodAndCampusPayments = useMemo(
    () =>
      filterPaymentVerifications(allPayments, {
        period,
        campus: campusFilter,
      }),
    [allPayments, campusFilter, period]
  );

  const kpiSummary = useMemo(
    () => summarizePaymentVerifications(periodAndCampusPayments),
    [periodAndCampusPayments]
  );

  // Scoped due students by global Campus filter
  const campusDueStudents = useMemo(
    () => filterDueStudents(allDueStudents, { campus: campusFilter }),
    [allDueStudents, campusFilter]
  );

  const dueKpi = useMemo(() => {
    let overdue = 0;
    let renewalDue = 0;
    let unpaidSessions = 0;
    let estSar = 0;
    for (const st of campusDueStudents) {
      if (st.overallStatus === "overdue") overdue += 1;
      else renewalDue += 1;
      unpaidSessions += st.unpaidSessions || 0;
      if (st.activePackagePrice && st.activePackagePrice > 0) {
        estSar += st.activePackagePrice;
      }
    }
    return { overdue, renewalDue, total: overdue + renewalDue, unpaidSessions, estSar };
  }, [campusDueStudents]);

  // Payment checks table list
  const visiblePayments = useMemo(
    () =>
      filterPaymentVerifications(periodAndCampusPayments, {
        status: statusFilter,
        method: methodFilter,
        q: deferredSearch,
      }),
    [deferredSearch, methodFilter, periodAndCampusPayments, statusFilter]
  );

  // Due students table list
  const visibleDueStudents = useMemo(
    () =>
      filterDueStudents(campusDueStudents, {
        statusFilter: dueStatusFilter,
        q: deferredSearch,
      }),
    [campusDueStudents, deferredSearch, dueStatusFilter]
  );

  // Pending check lookup by studentId so Due & Overdue rows show if Ops already submitted a check
  const pendingByStudentId = useMemo(() => {
    const map = new Map<string, PaymentVerificationRequest>();
    for (const p of allPayments) {
      if (p.status === "pending" && p.studentId && !map.has(p.studentId)) {
        map.set(p.studentId, p);
      }
    }
    return map;
  }, [allPayments]);

  const campusBreakdown = useMemo(
    () => buildCampusPaymentBreakdown(periodAndCampusPayments, campusDueStudents),
    [campusDueStudents, periodAndCampusPayments]
  );

  const methodBreakdown = useMemo(
    () => buildMethodPaymentBreakdown(periodAndCampusPayments),
    [periodAndCampusPayments]
  );

  const selectedPayment = useMemo(
    () =>
      selectedPaymentId
        ? allPayments.find((p) => p.id === selectedPaymentId) ?? null
        : null,
    [allPayments, selectedPaymentId]
  );

  const handleSelectPayment = useCallback((id: string) => {
    setSelectedPaymentId(id);
  }, []);

  const handlePreviewReceipt = useCallback((receipt: PreviewableReceipt) => {
    setPreviewReceipt(receipt);
  }, []);

  const handleOpenChat = useCallback(
    (conversationId: string) => {
      openChat(conversationId);
    },
    [openChat]
  );

  const handleExportCsv = useCallback(() => {
    if (visiblePayments.length === 0) return;
    const csv = buildPaymentsCsv(visiblePayments);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tchaikovsky-payments-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [period, visiblePayments]);

  const hasSubFilters =
    statusFilter !== "all" ||
    methodFilter !== "all" ||
    dueStatusFilter !== "all" ||
    searchQuery.trim() !== "";

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Top Page Header */}
      <header
        className="px-4 sm:px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <h1
            className="text-[16px] sm:text-[17px] font-bold tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            Payments
          </h1>

          {/* Period Switcher */}
          <div
            role="tablist"
            aria-label="Reporting period"
            className="inline-flex items-center p-0.5 rounded-[7px] border"
            style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
          >
            {(
              [
                { id: "this_month", label: "This month" },
                { id: "last_month", label: "Last month" },
                { id: "all", label: "All time" },
              ] as const
            ).map((opt) => {
              const active = period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriod(opt.id)}
                  className="px-2.5 py-1 rounded-[5px] text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? {
                          background: "var(--bg-card)",
                          color: "var(--text-primary)",
                          boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                        }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls: Campus filter + Export CSV */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <select
            aria-label="Filter by campus"
            value={campusFilter}
            onChange={(e) => setCampusFilter(e.target.value)}
            className="h-[34px] px-2.5 rounded-[6px] border text-[12px] font-medium outline-none cursor-pointer"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">Campus: All</option>
            {campuses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={visiblePayments.length === 0}
            onClick={handleExportCsv}
            className="h-[34px] px-3 rounded-[6px] border text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            <Download className="w-3.5 h-3.5" style={{ color: "var(--bg-banner)" }} />
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      {/* Scrollable Workspace Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
        {/* 4 Minimal KPI Summary Cards */}
        <section
          aria-label="Payment summary"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
        >
          {/* Pending Verification */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("checks");
              setStatusFilter("pending");
            }}
            className="rounded-xl border p-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-secondary)" }}
              >
                Pending verification
              </span>
              <Clock className="w-4 h-4 shrink-0" style={{ color: "var(--label-amber-dot)" }} />
            </div>
            <p
              className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {formatSarAmount(kpiSummary.pendingAmountSar)}
            </p>
            <p className="mt-1 text-[12px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
              <span
                className="font-semibold"
                style={{
                  color:
                    kpiSummary.pendingCount > 0
                      ? "var(--label-amber-text)"
                      : "var(--text-secondary)",
                }}
              >
                {kpiSummary.pendingCount}{" "}
                {kpiSummary.pendingCount === 1 ? "check" : "checks"}
              </span>{" "}
              awaiting Finance
            </p>
          </button>

          {/* Confirmed Paid */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("checks");
              setStatusFilter("paid");
            }}
            className="rounded-xl border p-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-secondary)" }}
              >
                Confirmed paid
              </span>
              <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--label-green-dot)" }} />
            </div>
            <p
              className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {formatSarAmount(kpiSummary.paidAmountSar)}
            </p>
            <p className="mt-1 text-[12px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
              <span
                className="font-semibold"
                style={{
                  color:
                    kpiSummary.paidCount > 0
                      ? "var(--label-green-text)"
                      : "var(--text-secondary)",
                }}
              >
                {kpiSummary.paidCount}{" "}
                {kpiSummary.paidCount === 1 ? "payment" : "payments"}
              </span>{" "}
              confirmed
            </p>
          </button>

          {/* Not Paid / Flagged */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("checks");
              setStatusFilter("not_paid");
            }}
            className="rounded-xl border p-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-secondary)" }}
              >
                Not paid / flagged
              </span>
              <XCircle className="w-4 h-4 shrink-0" style={{ color: "var(--label-red-dot)" }} />
            </div>
            <p
              className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {formatSarAmount(kpiSummary.notPaidAmountSar)}
            </p>
            <p className="mt-1 text-[12px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
              <span
                className="font-semibold"
                style={{
                  color:
                    kpiSummary.notPaidCount > 0
                      ? "var(--label-red-text)"
                      : "var(--text-secondary)",
                }}
              >
                {kpiSummary.notPaidCount}{" "}
                {kpiSummary.notPaidCount === 1 ? "check" : "checks"}
              </span>{" "}
              flagged for follow-up
            </p>
          </button>

          {/* Live School App Renewals & Overdue */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("due_students");
              setDueStatusFilter("all");
            }}
            className="rounded-xl border p-4 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-secondary)" }}
              >
                Due &amp; overdue
              </span>
              <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
            </div>
            <p
              className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              {dueKpi.total}{" "}
              <span className="text-[13px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                {dueKpi.total === 1 ? "student" : "students"}
              </span>
            </p>
            <p className="mt-1 text-[12px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
              <span className="font-semibold" style={{ color: "var(--label-red-text)" }}>
                {dueKpi.overdue} overdue
              </span>
              {" · "}
              <span className="font-semibold" style={{ color: "var(--label-amber-text)" }}>
                {dueKpi.renewalDue} renewal due
              </span>
            </p>
          </button>
        </section>

        {/* Main Workspace Card */}
        <section
          className="rounded-xl border overflow-hidden flex flex-col"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
        >
          {/* Workspace Tab Bar + Search / Sub-filters */}
          <div
            className="px-4 pt-3 pb-0 border-b flex flex-wrap items-end justify-between gap-3"
            style={{ borderColor: "var(--border-main)" }}
          >
            <div role="tablist" aria-label="Payments sections" className="flex items-stretch gap-5">
              {(
                [
                  {
                    id: "checks",
                    label: "Payment checks",
                    badge: kpiSummary.pendingCount > 0 ? kpiSummary.pendingCount : kpiSummary.totalCount,
                    badgeTone: kpiSummary.pendingCount > 0 ? "amber" : "neutral",
                  },
                  {
                    id: "due_students",
                    label: "Due & overdue",
                    badge: dueKpi.total,
                    badgeTone: dueKpi.overdue > 0 ? "red" : "neutral",
                  },
                  {
                    id: "breakdown",
                    label: "Breakdown",
                    badge: 0,
                    badgeTone: "neutral",
                  },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className="relative pb-2.5 inline-flex items-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      color: active ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    <span>{tab.label}</span>
                    {tab.badge > 0 && (
                      <span
                        className="px-1.5 py-px rounded-full text-[10px] font-bold tabular-nums"
                        style={
                          tab.badgeTone === "red"
                            ? {
                                background: "var(--label-red-bg)",
                                color: "var(--label-red-text)",
                              }
                            : tab.badgeTone === "amber"
                            ? {
                                background: "var(--label-amber-bg)",
                                color: "var(--label-amber-text)",
                              }
                            : {
                                background: "var(--bg-pill)",
                                color: "var(--text-secondary)",
                              }
                        }
                      >
                        {tab.badge}
                      </span>
                    )}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                        style={{ background: "var(--bg-banner)" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Strip (for Payment checks & Due students tabs) */}
          {activeTab !== "breakdown" && (
            <div
              className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5"
              style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                {activeTab === "checks"
                  ? (
                      [
                        { id: "all", label: "All", count: kpiSummary.totalCount },
                        { id: "pending", label: "Pending", count: kpiSummary.pendingCount },
                        { id: "paid", label: "Paid", count: kpiSummary.paidCount },
                        { id: "not_paid", label: "Not paid", count: kpiSummary.notPaidCount },
                      ] as const
                    ).map((chip) => {
                      const active = statusFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setStatusFilter(chip.id)}
                          className="px-2.5 py-1 rounded-[6px] border text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          style={
                            active
                              ? {
                                  background: "var(--bg-selected)",
                                  borderColor: "var(--label-blue-border)",
                                  color: "var(--bg-banner)",
                                }
                              : {
                                  background: "var(--bg-card)",
                                  borderColor: "var(--border-input)",
                                  color: "var(--text-secondary)",
                                }
                          }
                        >
                          <span>{chip.label}</span>
                          <span className="text-[10.5px] tabular-nums opacity-80">{chip.count}</span>
                        </button>
                      );
                    })
                  : (
                      [
                        { id: "all", label: "All", count: dueKpi.total },
                        { id: "overdue", label: "Overdue", count: dueKpi.overdue },
                        { id: "renewal_due", label: "Renewal due", count: dueKpi.renewalDue },
                      ] as const
                    ).map((chip) => {
                      const active = dueStatusFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setDueStatusFilter(chip.id)}
                          className="px-2.5 py-1 rounded-[6px] border text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          style={
                            active
                              ? {
                                  background: "var(--bg-selected)",
                                  borderColor: "var(--label-blue-border)",
                                  color: "var(--bg-banner)",
                                }
                              : {
                                  background: "var(--bg-card)",
                                  borderColor: "var(--border-input)",
                                  color: "var(--text-secondary)",
                                }
                          }
                        >
                          <span>{chip.label}</span>
                          <span className="text-[10.5px] tabular-nums opacity-80">{chip.count}</span>
                        </button>
                      );
                    })}
              </div>

              <div className="flex items-center gap-2 flex-wrap flex-1 sm:flex-initial justify-end">
                {activeTab === "checks" && (
                  <select
                    aria-label="Filter by payment method"
                    value={methodFilter}
                    onChange={(e) => setMethodFilter(e.target.value as "all" | PaymentMethod)}
                    className="h-[32px] px-2.5 rounded-[6px] border text-[12px] outline-none cursor-pointer"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="all">Method: All</option>
                    {PAYMENT_METHOD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative min-w-[180px] sm:w-[230px]">
                  <Search
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: "var(--text-muted)" }}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeTab === "checks"
                        ? "Search student, ref, amount..."
                        : "Search student, instructor..."
                    }
                    className="w-full h-[32px] pl-8 pr-7 rounded-[6px] border text-[12px] outline-none focus:border-[var(--bg-banner)]"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {hasSubFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("all");
                      setMethodFilter("all");
                      setDueStatusFilter("all");
                      setSearchQuery("");
                    }}
                    className="text-[12px] font-medium hover:underline cursor-pointer"
                    style={{ color: "var(--bg-banner)" }}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 1: PAYMENT CHECKS TABLE */}
          {activeTab === "checks" &&
            (error ? (
              <div className="py-12 text-center space-y-2">
                <AlertCircle className="w-6 h-6 mx-auto" style={{ color: "var(--label-red-dot)" }} />
                <p className="text-[13.5px] font-semibold">{error}</p>
                <button
                  type="button"
                  onClick={() => void refresh({ force: true })}
                  className="px-3 py-1.5 rounded-[6px] border text-[12px] font-semibold cursor-pointer"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  Retry
                </button>
              </div>
            ) : loading && allPayments.length === 0 ? (
              <div className="p-5 space-y-3 animate-pulse">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-12 rounded-lg"
                    style={{ background: "var(--bg-panel)" }}
                  />
                ))}
              </div>
            ) : visiblePayments.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-1.5">
                <FileText className="w-8 h-8 mx-auto opacity-45" style={{ color: "var(--text-muted)" }} />
                <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                  {statusFilter === "pending"
                    ? "No pending payment checks"
                    : "No payment checks match your filters"}
                </p>
                <p className="text-[12.5px] max-w-md mx-auto" style={{ color: "var(--text-secondary)" }}>
                  When Operations submits a student payment via Mark as Paid, it appears here immediately for Finance verification.
                </p>
                {dueKpi.total > 0 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("due_students")}
                      className="px-3.5 py-1.5 rounded-[6px] border text-[12px] font-semibold hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-input)",
                        color: "var(--bg-banner)",
                      }}
                    >
                      View {dueKpi.total} due &amp; overdue students
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-start border-collapse">
                    <thead>
                      <tr
                        className="border-b text-[10.5px] font-semibold uppercase tracking-wide"
                        style={{
                          background: "var(--bg-panel)",
                          borderColor: "var(--border-main)",
                          color: "var(--text-muted)",
                        }}
                      >
                        <th className="py-2.5 px-4 text-start font-semibold">Student</th>
                        <th className="py-2.5 px-3 text-start font-semibold">Package / cycle</th>
                        <th className="py-2.5 px-3 text-start font-semibold">Method &amp; ref</th>
                        <th className="py-2.5 px-3 text-start font-semibold">Amount</th>
                        <th className="py-2.5 px-3 text-start font-semibold">Date</th>
                        <th className="py-2.5 px-3 text-start font-semibold">Receipt</th>
                        <th className="py-2.5 px-3 text-start font-semibold">Status</th>
                        <th className="py-2.5 px-4 text-end font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: "var(--border-main)" }}>
                      {visiblePayments.map((item) => (
                        <PaymentCheckRow
                          key={item.id}
                          item={item}
                          canReview={canReview}
                          onSelect={handleSelectPayment}
                          onPreviewReceipt={handlePreviewReceipt}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y" style={{ borderColor: "var(--border-main)" }}>
                  {visiblePayments.map((item) => {
                    const token = getPaymentStatusTokenStyle(item.status);
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleSelectPayment(item.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleSelectPayment(item.id);
                          }
                        }}
                        className="p-3.5 space-y-1.5 cursor-pointer hover:bg-[var(--bg-hover)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold truncate">{item.studentName}</p>
                            <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                              {[item.campus, item.cycleLabel].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <span
                            className="px-2 py-0.5 rounded-[5px] text-[10px] font-semibold border shrink-0"
                            style={{
                              background: token.bg,
                              borderColor: token.border,
                              color: token.text,
                            }}
                          >
                            {token.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-bold tabular-nums">{formatSarAmount(item.amountSar)}</span>
                          <span style={{ color: "var(--text-muted)" }}>
                            {getPaymentMethodLabel(item.paymentMethod)} ·{" "}
                            {formatShortSessionDate(item.paidDate || item.requestedAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ))}

          {/* TAB 2: LIVE DUE & OVERDUE STUDENTS */}
          {activeTab === "due_students" &&
            (loadingDue && allDueStudents.length === 0 ? (
              <div className="p-5 space-y-3 animate-pulse">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-12 rounded-lg"
                    style={{ background: "var(--bg-panel)" }}
                  />
                ))}
              </div>
            ) : visibleDueStudents.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 mx-auto opacity-55" style={{ color: "var(--label-green-dot)" }} />
                <p className="text-[14px] font-semibold">No due or overdue students</p>
                <p className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                  All matching active students currently have remaining paid sessions.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr
                      className="border-b text-[10.5px] font-semibold uppercase tracking-wide"
                      style={{
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-main)",
                        color: "var(--text-muted)",
                      }}
                    >
                      <th className="py-2.5 px-4 text-start font-semibold">Student</th>
                      <th className="py-2.5 px-3 text-start font-semibold">Sessions</th>
                      <th className="py-2.5 px-3 text-start font-semibold">Instructor</th>
                      <th className="py-2.5 px-3 text-start font-semibold">Unpaid</th>
                      <th className="py-2.5 px-3 text-start font-semibold">Package</th>
                      <th className="py-2.5 px-3 text-start font-semibold">Status</th>
                      <th className="py-2.5 px-4 text-end font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-main)" }}>
                    {visibleDueStudents.map((st) => (
                      <DueStudentRow
                        key={st.studentId}
                        student={st}
                        pendingPayment={pendingByStudentId.get(st.studentId) ?? null}
                        canOpenChat={canOpenOpChat}
                        onOpenPending={handleSelectPayment}
                        onOpenChat={handleOpenChat}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

          {/* TAB 3: CAMPUS & PAYMENT METHOD BREAKDOWN */}
          {activeTab === "breakdown" && (
            <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* By Campus */}
              <div
                className="rounded-xl border overflow-hidden"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div
                  className="px-4 py-2.5 border-b flex items-center justify-between"
                  style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
                >
                  <h2 className="text-[12.5px] font-bold">By campus</h2>
                  <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {campusBreakdown.length} {campusBreakdown.length === 1 ? "campus" : "campuses"}
                  </span>
                </div>
                {campusBreakdown.length === 0 ? (
                  <p className="p-6 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
                    No campus data for the selected period.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr
                          className="border-b text-[10px] font-semibold uppercase tracking-wide"
                          style={{ borderColor: "var(--border-main)", color: "var(--text-muted)" }}
                        >
                          <th className="py-2 px-4 text-start font-semibold">Campus</th>
                          <th className="py-2 px-3 text-end font-semibold">Confirmed</th>
                          <th className="py-2 px-3 text-end font-semibold">Pending</th>
                          <th className="py-2 px-4 text-end font-semibold">Due / Overdue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                        {campusBreakdown.map((row) => (
                          <tr key={row.campus}>
                            <td className="py-2.5 px-4 font-semibold">{row.campus}</td>
                            <td className="py-2.5 px-3 text-end tabular-nums">
                              <span className="font-semibold" style={{ color: row.paidAmountSar > 0 ? "var(--label-green-text)" : "var(--text-muted)" }}>
                                {formatSarAmount(row.paidAmountSar)}
                              </span>
                              {row.paidCount > 0 && (
                                <span className="text-[11px] ms-1" style={{ color: "var(--text-muted)" }}>
                                  ({row.paidCount})
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-end tabular-nums">
                              <span style={{ color: row.pendingAmountSar > 0 ? "var(--label-amber-text)" : "var(--text-muted)" }}>
                                {formatSarAmount(row.pendingAmountSar)}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-end tabular-nums">
                              <span className="font-semibold" style={{ color: row.overdueStudents > 0 ? "var(--label-red-text)" : "var(--text-muted)" }}>
                                {row.overdueStudents}
                              </span>
                              <span style={{ color: "var(--text-muted)" }}> / </span>
                              <span style={{ color: row.renewalDueStudents > 0 ? "var(--label-amber-text)" : "var(--text-muted)" }}>
                                {row.renewalDueStudents}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* By Payment Method */}
              <div
                className="rounded-xl border overflow-hidden"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div
                  className="px-4 py-2.5 border-b flex items-center justify-between"
                  style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
                >
                  <h2 className="text-[12.5px] font-bold">By payment method</h2>
                  <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {kpiSummary.totalCount} {kpiSummary.totalCount === 1 ? "check" : "checks"}
                  </span>
                </div>
                {methodBreakdown.length === 0 ? (
                  <p className="p-6 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
                    No submitted payments for the selected period yet.
                  </p>
                ) : (
                  <div className="p-4 space-y-3.5">
                    {methodBreakdown.map((row) => (
                      <div key={row.method} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[12.5px]">
                          <span className="font-semibold">{row.label}</span>
                          <span className="tabular-nums">
                            <span className="font-bold">{formatSarAmount(row.paidAmountSar > 0 ? row.paidAmountSar : row.totalAmountSar)}</span>
                            <span className="text-[11px] ms-1.5" style={{ color: "var(--text-muted)" }}>
                              {row.count} {row.count === 1 ? "check" : "checks"} · {row.sharePct}%
                            </span>
                          </span>
                        </div>
                        <div
                          className="h-1.5 w-full rounded-full overflow-hidden"
                          style={{ background: "var(--bg-pill)" }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(4, row.sharePct)}%`,
                              background: "var(--bg-banner)",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Right Slide-Over Review Drawer */}
      <PaymentReviewDrawer
        request={selectedPayment}
        canReview={canReview}
        canOpenChat={canOpenOpChat}
        onReview={reviewRequest}
        onOpenReceiptPreview={handlePreviewReceipt}
        onOpenChat={handleOpenChat}
        onClose={() => setSelectedPaymentId(null)}
      />

      {/* Fullscreen PDF & Image Receipt Modal */}
      <ReceiptPreviewModal
        receipt={previewReceipt}
        onClose={() => setPreviewReceipt(null)}
      />
    </div>
  );
}
