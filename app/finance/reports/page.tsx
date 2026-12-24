"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Search,
  TrendingUp,
  X,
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
  { id: "all", label: "All time" },
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "last_3_months", label: "Last 3 months" },
  { id: "this_year", label: "This year" },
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
      <div
        className="h-[170px] flex items-center justify-center text-[12px]"
        style={{ color: "var(--text-muted)" }}
      >
        Monthly cash trend will appear once payments are recorded.
      </div>
    );
  }

  const maxTotal = Math.max(1000, ...points.map((p) => p.totalSar));
  const hovered = hoveredKey ? points.find((p) => p.monthKey === hoveredKey) ?? null : null;

  return (
    <div className="space-y-2.5 pt-2">
      <div className="min-h-[20px] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] tabular-nums">
        {hovered ? (
          <>
            <span className="font-semibold">
              {hovered.fullLabel} · {formatSarAmount(hovered.totalSar)}
            </span>
            <span style={{ color: "var(--text-secondary)" }}>
              Admissions {formatSarAmount(hovered.admissionsSar)} · Renewals{" "}
              {formatSarAmount(hovered.renewalsSar)}
            </span>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1" style={{ color: "var(--text-secondary)" }}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[3px] inline-block shrink-0"
                style={{ background: "var(--label-green-dot)" }}
              />
              Admissions cash
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[3px] inline-block shrink-0"
                style={{ background: "var(--bg-banner)" }}
              />
              Renewals
            </span>
          </div>
        )}
      </div>

      <div className="h-[148px] flex items-end justify-between gap-2 sm:gap-2.5 px-1 pt-4">
        {points.map((pt) => {
          const totalPct =
            pt.totalSar > 0 ? Math.max(4, Math.round((pt.totalSar / maxTotal) * 100)) : 2;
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
              aria-label={`${pt.fullLabel}: ${formatSarAmount(pt.totalSar)} (Admissions ${formatSarAmount(pt.admissionsSar)}, Renewals ${formatSarAmount(pt.renewalsSar)})`}
              className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer focus:outline-none min-w-0"
            >
              <span
                className="text-[10px] font-semibold tabular-nums whitespace-nowrap"
                style={{ color: isHovered ? "var(--text-primary)" : "var(--text-muted)" }}
              >
                {pt.totalSar > 0 ? pt.totalSar.toLocaleString() : "0"}
              </span>
              <div
                className="w-full max-w-[36px] rounded-t-[6px] overflow-hidden flex flex-col justify-end border border-b-0 transition-opacity"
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
                className={`text-[11px] ${isHovered ? "font-bold" : "font-medium"}`}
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
  const [period, setPeriod] = useState<FinanceReportPeriod>("all");
  const [campus, setCampus] = useState<string>("all");
  const [ledgerSearch, setLedgerSearch] = useState<string>("");

  const { data, loading, refreshing, error, refresh } = useFinanceReports({
    enabled: Boolean(user),
    period,
    campus,
  });

  const visibleAdmissionsCash = useMemo(() => {
    const list = data?.recentAdmissionsCash ?? [];
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.leadName.toLowerCase().includes(q) ||
        item.campus.toLowerCase().includes(q) ||
        item.recordedBy.toLowerCase().includes(q) ||
        item.instrument.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q)
    );
  }, [data?.recentAdmissionsCash, ledgerSearch]);

  const filteredAdmissionsTotal = useMemo(
    () =>
      Math.round(
        visibleAdmissionsCash.reduce((acc, item) => acc + (Number(item.amountSar) || 0), 0) * 100
      ) / 100,
    [visibleAdmissionsCash]
  );

  const revenueMix = useMemo(() => {
    const summary = data?.summary;
    if (!summary) {
      return {
        admissionsSharePct: 0,
        renewalsSharePct: 0,
      };
    }
    const total = summary.totalCollectedSar;
    const admissionsSharePct =
      total > 0 ? Math.round((summary.admissionsCashSar / total) * 100) : 0;
    const renewalsSharePct =
      total > 0 ? Math.max(0, 100 - admissionsSharePct) : 0;
    return { admissionsSharePct, renewalsSharePct };
  }, [data?.summary]);

  const handleExportCsv = useCallback(() => {
    if (!data) return;
    const header = [
      "Campus",
      "Admissions Cash SAR",
      "Admissions Entries",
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
        className="px-4 sm:px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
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
            Unified collections across Admissions cash, confirmed student renewals, and due receivables.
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
                  className={`px-2.5 py-1 rounded-[5px] text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active ? "text-white" : ""
                  }`}
                  style={
                    active
                      ? { background: "var(--bg-banner)" }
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
            className="h-[34px] px-3 rounded-[6px] border text-[12px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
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
                  className="h-[112px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 xl:col-span-8 space-y-4">
                <div
                  className="h-[240px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
                <div
                  className="h-[280px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
              </div>
              <div className="lg:col-span-5 xl:col-span-4 space-y-4">
                <div
                  className="h-[220px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
                <div
                  className="h-[210px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* 4 Executive Finance KPI Cards */}
            <section
              aria-label="Finance summary"
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
            >
              <div
                className="rounded-xl border p-4 min-w-0"
                style={{
                  background: "var(--bg-card)",
                  borderColor: "var(--border-main)",
                  boxShadow: "var(--shadow-card)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Total collected
                  </span>
                  <Banknote className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                </div>
                <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight truncate">
                  {formatSarAmount(summary.totalCollectedSar)}
                </p>
                <p
                  className="mt-1 text-[11.5px] tabular-nums leading-snug"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {data.filters.periodLabel} ·{" "}
                  {summary.renewalsPaidCount + summary.admissionsPaidCount} payments
                </p>
              </div>

              <div
                className="rounded-xl border p-4 min-w-0"
                style={{
                  background: "var(--bg-card)",
                  borderColor: "var(--border-main)",
                  boxShadow: "var(--shadow-card)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Admissions cash
                  </span>
                  <TrendingUp className="w-4 h-4 shrink-0" style={{ color: "var(--label-green-dot)" }} />
                </div>
                <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight truncate">
                  {formatSarAmount(summary.admissionsCashSar)}
                </p>
                <p
                  className="mt-1 text-[11.5px] tabular-nums leading-snug"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {summary.admissionsConvertedLeads} converted leads · {summary.admissionsPaidCount} entries
                </p>
              </div>

              <div
                className="rounded-xl border p-4 min-w-0"
                style={{
                  background: "var(--bg-card)",
                  borderColor: "var(--border-main)",
                  boxShadow: "var(--shadow-card)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Renewals confirmed
                  </span>
                  <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                </div>
                <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight truncate">
                  {formatSarAmount(summary.renewalsPaidSar)}
                </p>
                <p
                  className="mt-1 text-[11.5px] tabular-nums leading-snug"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {summary.renewalsPaidCount} paid
                  {summary.confirmationRatePct !== null
                    ? ` · ${summary.confirmationRatePct}% confirmed`
                    : ""}
                  {summary.avgVerificationTurnaroundMs
                    ? ` · avg ${formatResponseDuration(summary.avgVerificationTurnaroundMs)}`
                    : ""}
                </p>
              </div>

              <div
                className="rounded-xl border p-4 min-w-0"
                style={{
                  background: "var(--bg-card)",
                  borderColor: "var(--border-main)",
                  boxShadow: "var(--shadow-card)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Pending &amp; receivables
                  </span>
                  <Clock className="w-4 h-4 shrink-0" style={{ color: "var(--label-amber-dot)" }} />
                </div>
                <p
                  className="mt-2 text-[22px] font-bold tabular-nums leading-tight truncate"
                  style={{
                    color:
                      summary.pendingVerificationSar > 0
                        ? "var(--label-amber-text)"
                        : "var(--text-primary)",
                  }}
                >
                  {formatSarAmount(summary.pendingVerificationSar)}
                </p>
                <p
                  className="mt-1 text-[11.5px] tabular-nums leading-snug"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {summary.pendingVerificationCount} pending · Exposure{" "}
                  <strong style={{ color: "var(--label-red-text)" }}>
                    {formatSarAmount(summary.receivablesExposureSar)}
                  </strong>{" "}
                  ({summary.totalDueStudents} due)
                </p>
              </div>
            </section>

            {/* Main 2-Column Analytical Layout: Tables (Left) + Sticky Charts (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Column: Campus Collections & Receivables + Admissions Cash Ledger */}
              <div className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0">
                {/* Campus Revenue & Exposure Breakdown */}
                <section
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div
                    className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--border-main)" }}
                  >
                    <h2 className="text-[13.5px] font-bold">
                      Campus collections &amp; receivables · {data.filters.periodLabel}
                    </h2>
                    <span
                      className="text-[11px] tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {data.byCampus.length} {data.byCampus.length === 1 ? "campus" : "campuses"}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr
                          className="border-b text-[10px] font-semibold uppercase tracking-wide"
                          style={{
                            background: "var(--bg-panel)",
                            borderColor: "var(--border-main)",
                            color: "var(--text-muted)",
                          }}
                        >
                          <th className="py-2.5 pl-4 pr-2 text-start">Campus</th>
                          <th
                            className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap"
                            title="Admissions new enrollment cash"
                          >
                            Admissions
                          </th>
                          <th
                            className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap"
                            title="Finance-confirmed student renewals"
                          >
                            Renewals
                          </th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">
                            Collected
                          </th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">
                            Pending
                          </th>
                          <th
                            className="py-2.5 pl-2 pr-4 w-[1%] text-end whitespace-nowrap"
                            title="Due and overdue student receivables exposure"
                          >
                            Exposure
                          </th>
                        </tr>
                      </thead>
                      <tbody
                        className="divide-y text-[12.5px]"
                        style={{ borderColor: "var(--border-main)" }}
                      >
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
                              <td className="py-2.5 pl-4 pr-2 font-semibold max-w-0">
                                <span className="block truncate" title={row.campus}>
                                  {row.campus}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                <span
                                  className="font-medium"
                                  style={{
                                    color:
                                      row.admissionsSar > 0
                                        ? "var(--label-green-text)"
                                        : "var(--text-secondary)",
                                  }}
                                >
                                  {formatSarAmount(row.admissionsSar)}
                                </span>
                                <span
                                  className="block text-[10.5px]"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {row.admissionsCount}{" "}
                                  {row.admissionsCount === 1 ? "entry" : "entries"}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                <span>{formatSarAmount(row.renewalsSar)}</span>
                                <span
                                  className="block text-[10.5px]"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {row.renewalsCount} paid
                                </span>
                              </td>
                              <td className="py-2.5 px-2 w-[1%] text-end tabular-nums font-bold whitespace-nowrap">
                                {formatSarAmount(row.totalSar)}
                              </td>
                              <td
                                className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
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
                                className="py-2.5 pl-2 pr-4 w-[1%] text-end tabular-nums font-semibold whitespace-nowrap"
                                style={{
                                  color:
                                    row.exposureSar > 0
                                      ? "var(--label-red-text)"
                                      : "var(--text-secondary)",
                                }}
                                title={`${row.dueStudentsCount} due (${row.overdueStudentsCount} overdue)`}
                              >
                                {formatSarAmount(row.exposureSar)}
                                <span
                                  className="block text-[10.5px] font-normal"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {row.dueStudentsCount} due
                                  {row.overdueStudentsCount > 0
                                    ? ` · ${row.overdueStudentsCount} late`
                                    : ""}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {data.byCampus.length > 1 && (
                        <tfoot>
                          <tr
                            className="border-t text-[12px] font-bold"
                            style={{
                              background: "var(--bg-panel)",
                              borderColor: "var(--border-main)",
                            }}
                          >
                            <td className="py-2.5 pl-4 pr-2">Total</td>
                            <td
                              className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                              style={{ color: "var(--label-green-text)" }}
                            >
                              {formatSarAmount(summary.admissionsCashSar)}
                            </td>
                            <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                              {formatSarAmount(summary.renewalsPaidSar)}
                            </td>
                            <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                              {formatSarAmount(summary.totalCollectedSar)}
                            </td>
                            <td
                              className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                              style={{
                                color:
                                  summary.pendingVerificationSar > 0
                                    ? "var(--label-amber-text)"
                                    : "var(--text-secondary)",
                              }}
                            >
                              {formatSarAmount(summary.pendingVerificationSar)}
                            </td>
                            <td
                              className="py-2.5 pl-2 pr-4 w-[1%] text-end tabular-nums whitespace-nowrap"
                              style={{
                                color:
                                  summary.receivablesExposureSar > 0
                                    ? "var(--label-red-text)"
                                    : "var(--text-secondary)",
                              }}
                            >
                              {formatSarAmount(summary.receivablesExposureSar)}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </section>

                {/* Admissions Cash Ledger */}
                <section
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div
                    className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--border-main)" }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-[13.5px] font-bold">Admissions cash ledger</h2>
                        <span
                          className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0"
                          style={{
                            background: "var(--bg-pill)",
                            border: "1px solid var(--border-main)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {visibleAdmissionsCash.length}
                        </span>
                        <span
                          className="text-[11px] font-semibold tabular-nums"
                          style={{ color: "var(--label-green-text)" }}
                        >
                          {formatSarAmount(
                            ledgerSearch.trim()
                              ? filteredAdmissionsTotal
                              : summary.admissionsCashSar
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        New enrollment payments recorded by Admissions ({data.filters.periodLabel})
                      </p>
                    </div>

                    {data.recentAdmissionsCash.length > 0 && (
                      <div className="relative w-full sm:w-56 max-w-full min-w-0 shrink-0">
                        <Search
                          className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          style={{ color: "var(--text-muted)" }}
                        />
                        <input
                          type="text"
                          value={ledgerSearch}
                          onChange={(e) => setLedgerSearch(e.target.value)}
                          placeholder="Filter student, campus, staff..."
                          aria-label="Filter Admissions cash ledger"
                          className="w-full h-[38px] sm:h-[28px] pl-8 pr-7 text-base sm:text-[11px] rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                          style={{
                            background: "var(--bg-pill)",
                            border: "1px solid var(--border-input)",
                            color: "var(--text-primary)",
                          }}
                        />
                        {ledgerSearch && (
                          <button
                            type="button"
                            onClick={() => setLedgerSearch("")}
                            aria-label="Clear ledger filter"
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded cursor-pointer hover:opacity-75"
                            style={{ color: "var(--text-muted)" }}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr
                          className="border-b text-[10px] font-semibold uppercase tracking-wide"
                          style={{
                            background: "var(--bg-panel)",
                            borderColor: "var(--border-main)",
                            color: "var(--text-muted)",
                          }}
                        >
                          <th className="py-2.5 pl-4 pr-2 text-start">Student / Lead</th>
                          <th className="py-2.5 px-2 w-[1%] text-start whitespace-nowrap">Campus</th>
                          <th className="py-2.5 px-2 w-[1%] text-start whitespace-nowrap">
                            Recorded by
                          </th>
                          <th className="py-2.5 px-2 w-[1%] text-start whitespace-nowrap">Date</th>
                          <th className="py-2.5 pl-2 pr-4 w-[1%] text-end whitespace-nowrap">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody
                        className="divide-y text-[12.5px]"
                        style={{ borderColor: "var(--border-main)" }}
                      >
                        {visibleAdmissionsCash.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-8 text-center text-[12px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {ledgerSearch.trim()
                                ? `No Admissions cash entries match "${ledgerSearch.trim()}".`
                                : "No Admissions cash payments recorded in this period."}
                            </td>
                          </tr>
                        ) : (
                          visibleAdmissionsCash.map((item) => (
                            <tr key={item.id} className="hover:bg-[var(--bg-hover)]">
                              <td className="py-2.5 pl-4 pr-2 max-w-0">
                                <p className="font-semibold truncate" title={item.leadName}>
                                  {item.leadName}
                                </p>
                                {(item.instrument || item.note) && (
                                  <p
                                    className="text-[11px] truncate"
                                    style={{ color: "var(--text-secondary)" }}
                                    title={[item.instrument, item.note].filter(Boolean).join(" · ")}
                                  >
                                    {[item.instrument, item.note].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </td>
                              <td
                                className="py-2.5 px-2 w-[1%] whitespace-nowrap"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {item.campus}
                              </td>
                              <td
                                className="py-2.5 px-2 w-[1%] whitespace-nowrap"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {item.recordedBy || "—"}
                              </td>
                              <td
                                className="py-2.5 px-2 w-[1%] whitespace-nowrap tabular-nums"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {formatDateShort(item.timestamp)}
                              </td>
                              <td
                                className="py-2.5 pl-2 pr-4 w-[1%] text-end whitespace-nowrap tabular-nums font-bold"
                                style={{ color: "var(--label-green-text)" }}
                              >
                                {formatSarAmount(item.amountSar)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Right Column: Sticky 6-Month Trajectory & Collections Breakdown */}
              <div className="lg:col-span-5 xl:col-span-4 space-y-4 min-w-0 lg:sticky lg:top-0">
                <section
                  className="rounded-xl border p-4"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-[13.5px] font-bold">6-month collections trajectory</h2>
                      <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        Hover any month for Admissions vs renewals split
                      </p>
                    </div>
                    <span
                      className="text-[11px] font-semibold shrink-0"
                      style={{ color: "var(--bg-banner)" }}
                    >
                      {data.filters.periodLabel}
                    </span>
                  </div>
                  <RevenueTrendChart points={data.monthlyTrend} />
                </section>

                <section
                  className="rounded-xl border p-4 space-y-4"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-[13.5px] font-bold">Collections breakdown</h2>
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {data.filters.periodLabel}
                    </span>
                  </div>

                  {/* Revenue Source Split: Admissions Cash vs Confirmed Renewals */}
                  <div className="space-y-2.5">
                    <p
                      className="text-[10px] font-semibold uppercase tracking-wide"
                      style={{ color: "var(--text-muted)" }}
                    >
                      By revenue source
                    </p>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold truncate">Admissions cash</span>
                        <span className="tabular-nums shrink-0">
                          <span className="font-bold">
                            {formatSarAmount(summary.admissionsCashSar)}
                          </span>
                          <span
                            className="text-[11px] ms-1.5"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {revenueMix.admissionsSharePct}% · {summary.admissionsPaidCount}{" "}
                            {summary.admissionsPaidCount === 1 ? "entry" : "entries"}
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-1.5 w-full rounded-full overflow-hidden"
                        style={{ background: "var(--bg-pill)" }}
                      >
                        {summary.admissionsCashSar > 0 && (
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(3, revenueMix.admissionsSharePct)}%`,
                              background: "var(--label-green-dot)",
                            }}
                          />
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold truncate">Renewals confirmed</span>
                        <span className="tabular-nums shrink-0">
                          <span className="font-bold">
                            {formatSarAmount(summary.renewalsPaidSar)}
                          </span>
                          <span
                            className="text-[11px] ms-1.5"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {revenueMix.renewalsSharePct}% · {summary.renewalsPaidCount} paid
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-1.5 w-full rounded-full overflow-hidden"
                        style={{ background: "var(--bg-pill)" }}
                      >
                        {summary.renewalsPaidSar > 0 && (
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(3, revenueMix.renewalsSharePct)}%`,
                              background: "var(--bg-banner)",
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Renewal Payment Methods */}
                  <div
                    className="pt-3.5 border-t space-y-2.5"
                    style={{ borderColor: "var(--border-main)" }}
                  >
                    <p
                      className="text-[10px] font-semibold uppercase tracking-wide"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Renewals by payment method
                    </p>

                    {data.byMethod.length === 0 ? (
                      <p
                        className="text-[12px] py-2 text-center"
                        style={{ color: "var(--text-muted)" }}
                      >
                        No renewal checks recorded in this period.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {data.byMethod.map((m) => (
                          <div key={m.method} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[12px]">
                              <span className="font-semibold truncate">{m.label}</span>
                              <span className="tabular-nums shrink-0 text-end">
                                <span className="font-bold">{formatSarAmount(m.paidSar)}</span>
                                <span
                                  className="text-[11px] ms-1.5"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {m.paidCount > 0 ? `${m.sharePct}% (${m.paidCount})` : "0 paid"}
                                </span>
                              </span>
                            </div>
                            {m.pendingCount > 0 && (
                              <p
                                className="text-[10.5px] tabular-nums"
                                style={{ color: "var(--label-amber-text)" }}
                              >
                                {formatSarAmount(m.pendingSar)} pending verification (
                                {m.pendingCount}{" "}
                                {m.pendingCount === 1 ? "check" : "checks"})
                              </p>
                            )}
                            <div
                              className="h-1.5 w-full rounded-full overflow-hidden"
                              style={{ background: "var(--bg-pill)" }}
                            >
                              {m.paidSar > 0 ? (
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(3, m.sharePct)}%`,
                                    background: "var(--bg-banner)",
                                  }}
                                />
                              ) : m.pendingSar > 0 ? (
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: "100%",
                                    background: "var(--label-amber-dot)",
                                    opacity: 0.35,
                                  }}
                                />
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
