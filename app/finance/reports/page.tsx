"use client";

import React, { useCallback, useState } from "react";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "../../components/AuthProvider";
import {
  type FinanceReportPeriod,
  type FinanceReportTrendPoint,
  useFinanceReports,
} from "../../hooks/useFinanceReports";
import { formatResponseDuration } from "../../utils/agentMetrics";
import { formatSarAmount } from "../../utils/paymentVerifications";

const PERIOD_OPTIONS: ReadonlyArray<{ id: FinanceReportPeriod; label: string }> = [
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "last_3_months", label: "Last 3 months" },
  { id: "this_year", label: "This year" },
  { id: "all", label: "All time" },
];

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function formatDateShort(ts: number): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function RevenueTrendChart({
  points,
}: {
  points: ReadonlyArray<FinanceReportTrendPoint>;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  if (points.length === 0) {
    return (
      <div className="h-[180px] flex items-center justify-center text-[12px]" style={{ color: "var(--text-muted)" }}>
        Monthly cash trend will appear once payments are recorded.
      </div>
    );
  }

  const maxTotal = Math.max(1000, ...points.map((p) => p.totalSar));
  const hovered = hoveredKey ? points.find((p) => p.monthKey === hoveredKey) ?? null : null;

  return (
    <div className="space-y-3">
      <div className="h-5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
        {hovered ? (
          <>
            <span className="font-semibold truncate">
              {hovered.fullLabel} · {formatSarAmount(hovered.totalSar)}
            </span>
            <span className="shrink-0" style={{ color: "var(--text-secondary)" }}>
              Renewals {formatSarAmount(hovered.renewalsSar)} · New {formatSarAmount(hovered.admissionsSar)}
            </span>
          </>
        ) : (
          <div className="flex items-center gap-4" style={{ color: "var(--text-secondary)" }}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[3px] inline-block"
                style={{ background: "var(--bg-banner)" }}
              />
              Renewals
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[3px] inline-block"
                style={{ background: "var(--label-green-dot)" }}
              />
              New enrollments
            </span>
          </div>
        )}
      </div>

      <div className="h-[156px] flex items-end justify-between gap-2 sm:gap-4 px-1 pt-4">
        {points.map((pt) => {
          const totalPct = pt.totalSar > 0 ? Math.max(4, Math.round((pt.totalSar / maxTotal) * 100)) : 2;
          const renewPctOfBar =
            pt.totalSar > 0 ? Math.round((pt.renewalsSar / pt.totalSar) * 100) : 0;
          const newPctOfBar = pt.totalSar > 0 ? Math.max(0, 100 - renewPctOfBar) : 0;
          const isHovered = hoveredKey === pt.monthKey;

          return (
            <button
              key={pt.monthKey}
              type="button"
              onMouseEnter={() => setHoveredKey(pt.monthKey)}
              onMouseLeave={() => setHoveredKey(null)}
              onFocus={() => setHoveredKey(pt.monthKey)}
              onBlur={() => setHoveredKey(null)}
              aria-label={`${pt.fullLabel}: ${formatSarAmount(pt.totalSar)}`}
              className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer focus:outline-none"
            >
              <span
                className="text-[10.5px] font-semibold tabular-nums whitespace-nowrap"
                style={{ color: isHovered ? "var(--text-primary)" : "var(--text-muted)" }}
              >
                {pt.totalSar > 0 ? pt.totalSar.toLocaleString() : "0"}
              </span>
              <div
                className="w-full max-w-[46px] rounded-t-[6px] overflow-hidden flex flex-col justify-end border border-b-0 transition-opacity"
                style={{
                  height: `${totalPct}%`,
                  borderColor: isHovered ? "var(--bg-banner)" : "var(--border-input)",
                  background: "var(--bg-pill)",
                }}
              >
                {newPctOfBar > 0 && (
                  <div
                    style={{
                      height: `${newPctOfBar}%`,
                      background: "var(--label-green-dot)",
                    }}
                  />
                )}
                {renewPctOfBar > 0 && (
                  <div
                    style={{
                      height: `${renewPctOfBar}%`,
                      background: "var(--bg-banner)",
                    }}
                  />
                )}
              </div>
              <span
                className="text-[11px] font-medium"
                style={{ color: isHovered ? "var(--text-primary)" : "var(--text-secondary)" }}
              >
                {pt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Dedicated Finance Report — unified school revenue combining Admissions New Enrollment Cash,
 * Finance-confirmed student renewals, pending verification queue, and due/overdue receivables.
 */
export default function FinanceReportsPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState<FinanceReportPeriod>("this_month");
  const [campus, setCampus] = useState<string>("all");

  const { data, loading, refreshing, error, refresh } = useFinanceReports({
    enabled: Boolean(user),
    period,
    campus,
  });

  const handleExportCsv = useCallback(() => {
    if (!data) return;
    const header = [
      "Campus",
      "New Enrollments SAR",
      "New Enrollments Count",
      "Renewals Confirmed SAR",
      "Renewals Confirmed Count",
      "Total Collected SAR",
      "Pending Verification SAR",
      "Due/Overdue Students",
      "Receivables Exposure SAR",
    ];
    const rows = data.byCampus.map((r) =>
      [
        r.campus,
        r.admissionsSar,
        r.admissionsCount,
        r.renewalsSar,
        r.renewalsCount,
        r.totalSar,
        r.pendingSar,
        r.dueStudentsCount,
        r.exposureSar,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tchaikovsky-finance-report-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [data, period]);

  const summary = data?.summary;

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Header & Filters */}
      <header
        className="px-4 sm:px-6 py-3.5 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[16px] sm:text-[17px] font-bold tracking-tight">
              Finance Report
            </h1>
            {refreshing && (
              <RefreshCw
                className="w-3.5 h-3.5 animate-spin shrink-0"
                style={{ color: "var(--text-muted)" }}
                aria-label="Refreshing"
              />
            )}
          </div>
          <p className="text-[12px] mt-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
            Unified collections across new enrollments, confirmed student renewals, and due receivables.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            role="tablist"
            aria-label="Reporting period"
            className="inline-flex items-center p-0.5 rounded-[7px] border flex-wrap"
            style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriod(opt.id)}
                  className="px-2.5 py-1 rounded-[5px] text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? {
                          background: "var(--bg-card)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-card)",
                        }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by campus"
            value={campus}
            onChange={(e) => setCampus(e.target.value)}
            className="h-[34px] px-2.5 rounded-[6px] border text-[12px] font-medium outline-none cursor-pointer"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">Campus: All</option>
            {(data?.availableCampuses ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!data || data.byCampus.length === 0}
            onClick={handleExportCsv}
            className="h-[34px] px-3 rounded-[6px] border text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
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

      {/* Scrollable Body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5 mobile-dock-pad"
        style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 0px))" }}
      >
        {error ? (
          <div
            className="rounded-xl border p-8 text-center space-y-2.5"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
          >
            <AlertCircle className="w-6 h-6 mx-auto" style={{ color: "var(--label-red-dot)" }} />
            <p className="text-[13.5px] font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="px-3.5 py-1.5 rounded-[6px] border text-[12px] font-semibold cursor-pointer"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              Retry
            </button>
          </div>
        ) : loading || !data || !summary ? (
          <div className="space-y-4 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[116px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
              ))}
            </div>
            <div
              className="h-[260px] rounded-xl border"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            />
          </div>
        ) : (
          <>
            {/* 4 Executive Finance KPI Cards */}
            <section
              aria-label="Finance summary"
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
            >
              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Total collected
                  </span>
                  <Banknote className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                </div>
                <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                  {formatSarAmount(summary.totalCollectedSar)}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {data.filters.periodLabel} ·{" "}
                  {summary.renewalsPaidCount + summary.admissionsPaidCount} payments
                </p>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Renewals confirmed
                  </span>
                  <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--label-green-dot)" }} />
                </div>
                <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                  {formatSarAmount(summary.renewalsPaidSar)}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {summary.renewalsPaidCount} paid
                  {summary.confirmationRatePct !== null ? ` · ${summary.confirmationRatePct}% confirmed` : ""}
                  {summary.avgVerificationTurnaroundMs
                    ? ` · avg ${formatResponseDuration(summary.avgVerificationTurnaroundMs)}`
                    : ""}
                </p>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    New enrollments cash
                  </span>
                  <TrendingUp className="w-4 h-4 shrink-0" style={{ color: "var(--label-teal-dot)" }} />
                </div>
                <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                  {formatSarAmount(summary.admissionsCashSar)}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {summary.admissionsConvertedLeads} converted leads · {summary.admissionsPaidCount} entries
                </p>
              </div>

              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Pending & receivables
                  </span>
                  <Clock className="w-4 h-4 shrink-0" style={{ color: "var(--label-amber-dot)" }} />
                </div>
                <p
                  className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
                  style={{
                    color:
                      summary.pendingVerificationSar > 0
                        ? "var(--label-amber-text)"
                        : "var(--text-primary)",
                  }}
                >
                  {formatSarAmount(summary.pendingVerificationSar)}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {summary.pendingVerificationCount} pending · Exposure{" "}
                  <strong style={{ color: "var(--label-red-text)" }}>
                    {formatSarAmount(summary.receivablesExposureSar)}
                  </strong>{" "}
                  ({summary.totalDueStudents} due)
                </p>
              </div>
            </section>

            {/* 6-Month Cash Trend + Payment Method Split */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <section
                className="xl:col-span-7 rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <h2 className="text-[13.5px] font-bold mb-1">6-month collections trajectory</h2>
                <RevenueTrendChart points={data.monthlyTrend} />
              </section>

              <section
                className="xl:col-span-5 rounded-xl border p-4 space-y-3"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-[13.5px] font-bold">Renewals by payment method</h2>
                  <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {data.filters.periodLabel}
                  </span>
                </div>
                {data.byMethod.length === 0 ? (
                  <p className="text-[12px] py-8 text-center" style={{ color: "var(--text-muted)" }}>
                    No renewal payments recorded in this period.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.byMethod.map((m) => (
                      <div key={m.method} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold truncate">{m.label}</span>
                          <span className="tabular-nums shrink-0">
                            <span className="font-bold">{formatSarAmount(m.paidSar)}</span>
                            <span className="text-[11px] ms-1.5" style={{ color: "var(--text-muted)" }}>
                              {m.sharePct}% ({m.paidCount})
                            </span>
                          </span>
                        </div>
                        <div
                          className="h-1.5 w-full rounded-full overflow-hidden"
                          style={{ background: "var(--bg-pill)" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(3, m.sharePct)}%`,
                              background: "var(--bg-banner)",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Campus Revenue & Exposure Breakdown */}
            <section
              className="rounded-xl border overflow-hidden"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            >
              <div
                className="px-4 py-3 border-b flex items-center justify-between gap-2"
                style={{ borderColor: "var(--border-main)" }}
              >
                <h2 className="text-[13.5px] font-bold">
                  Campus collections & receivables · {data.filters.periodLabel}
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse min-w-[740px]">
                  <thead>
                    <tr
                      className="border-b text-[10px] font-semibold uppercase tracking-wide"
                      style={{
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-main)",
                        color: "var(--text-muted)",
                      }}
                    >
                      <th className="py-2.5 px-4 text-start">Campus</th>
                      <th className="py-2.5 px-3 text-end">New enrollments</th>
                      <th className="py-2.5 px-3 text-end">Renewals confirmed</th>
                      <th className="py-2.5 px-3 text-end">Total collected</th>
                      <th className="py-2.5 px-3 text-end">Pending checks</th>
                      <th className="py-2.5 px-4 text-end">Due/overdue exposure</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                    {data.byCampus.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-8 text-center text-[12px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          No financial data recorded for the selected filters.
                        </td>
                      </tr>
                    ) : (
                      data.byCampus.map((row) => (
                        <tr key={row.campus} className="hover:bg-[var(--bg-hover)]">
                          <td className="py-2.5 px-4 font-semibold">{row.campus}</td>
                          <td className="py-2.5 px-3 text-end tabular-nums">
                            {formatSarAmount(row.admissionsSar)}
                            <span
                              className="block text-[10.5px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {row.admissionsCount} entries
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-end tabular-nums">
                            {formatSarAmount(row.renewalsSar)}
                            <span
                              className="block text-[10.5px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {row.renewalsCount} paid
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-end tabular-nums font-bold">
                            {formatSarAmount(row.totalSar)}
                          </td>
                          <td
                            className="py-2.5 px-3 text-end tabular-nums"
                            style={{
                              color:
                                row.pendingSar > 0
                                  ? "var(--label-amber-text)"
                                  : "var(--text-secondary)",
                            }}
                          >
                            {formatSarAmount(row.pendingSar)}
                            <span
                              className="block text-[10.5px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {row.pendingCount} pending
                            </span>
                          </td>
                          <td
                            className="py-2.5 px-4 text-end tabular-nums font-semibold"
                            style={{
                              color:
                                row.exposureSar > 0
                                  ? "var(--label-red-text)"
                                  : "var(--text-secondary)",
                            }}
                          >
                            {formatSarAmount(row.exposureSar)}
                            <span
                              className="block text-[10.5px] font-normal"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {row.dueStudentsCount} due ({row.overdueStudentsCount} overdue)
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* New Enrollment Cash Ledger (Audit view replacing Admissions Pipeline access) */}
            <section
              className="rounded-xl border overflow-hidden"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            >
              <div
                className="px-4 py-3 border-b flex items-center justify-between gap-2"
                style={{ borderColor: "var(--border-main)" }}
              >
                <div>
                  <h2 className="text-[13.5px] font-bold">New enrollment cash ledger</h2>
                  <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                    First payments recorded on newly enrolled students ({data.filters.periodLabel})
                  </p>
                </div>
                <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                  Showing {data.recentAdmissionsCash.length} of {summary.admissionsPaidCount}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse min-w-[640px]">
                  <thead>
                    <tr
                      className="border-b text-[10px] font-semibold uppercase tracking-wide"
                      style={{
                        background: "var(--bg-panel)",
                        borderColor: "var(--border-main)",
                        color: "var(--text-muted)",
                      }}
                    >
                      <th className="py-2.5 px-4 text-start">Student / Lead</th>
                      <th className="py-2.5 px-3 text-start">Campus</th>
                      <th className="py-2.5 px-3 text-start">Recorded by</th>
                      <th className="py-2.5 px-3 text-start">Date</th>
                      <th className="py-2.5 px-4 text-end">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                    {data.recentAdmissionsCash.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 text-center text-[12px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          No new enrollment payments recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      data.recentAdmissionsCash.map((item) => (
                        <tr key={item.id} className="hover:bg-[var(--bg-hover)]">
                          <td className="py-2.5 px-4">
                            <p className="font-semibold truncate max-w-[220px]">{item.leadName}</p>
                            {(item.instrument || item.note) && (
                              <p
                                className="text-[11px] truncate max-w-[240px]"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {[item.instrument, item.note].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>
                            {item.campus}
                          </td>
                          <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>
                            {item.recordedBy || "—"}
                          </td>
                          <td
                            className="py-2.5 px-3 tabular-nums"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {formatDateShort(item.timestamp)}
                          </td>
                          <td className="py-2.5 px-4 text-end tabular-nums font-bold">
                            {formatSarAmount(item.amountSar)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
