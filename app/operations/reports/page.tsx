"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  GraduationCap,
  Layers,
  RefreshCw,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { useAuth } from "../../components/AuthProvider";
import {
  type OperationsDashboardTrendPoint,
  useOperationsDashboard,
} from "../../hooks/useOperationsDashboard";

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function DeliveryTrendBars({
  points,
  selectedMonthKey,
  onSelectMonth,
}: {
  points: ReadonlyArray<OperationsDashboardTrendPoint>;
  selectedMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
}) {
  if (points.length === 0) {
    return (
      <div className="h-[170px] flex items-center justify-center text-[12px]" style={{ color: "var(--text-muted)" }}>
        Monthly session history is not available yet.
      </div>
    );
  }
  const maxVal = Math.max(10, ...points.map((p) => p.total));
  return (
    <div className="pt-4">
      <div className="h-[144px] flex items-end justify-between gap-2 sm:gap-2.5 px-1">
        {points.map((pt) => {
          const pct = Math.max(4, Math.round((pt.total / maxVal) * 100));
          const active = selectedMonthKey === pt.monthKey;
          return (
            <button
              key={pt.monthKey}
              type="button"
              onClick={() => onSelectMonth(pt.monthKey)}
              className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group min-w-0"
              aria-label={`${pt.fullLabel}: ${pt.total} sessions`}
            >
              <span
                className="text-[10.5px] font-semibold tabular-nums"
                style={{ color: active ? "var(--text-primary)" : "var(--text-muted)" }}
              >
                {pt.total.toLocaleString()}
              </span>
              <div
                className="w-full max-w-[36px] rounded-t-[6px] border border-b-0 transition-colors"
                style={{
                  height: `${pct}%`,
                  background: active ? "var(--bg-banner)" : "var(--bg-pill)",
                  borderColor: active ? "var(--bg-banner)" : "var(--border-input)",
                }}
              />
              <span
                className={`text-[11px] ${active ? "font-bold" : "font-medium"}`}
                style={{ color: active ? "var(--bg-banner)" : "var(--text-secondary)" }}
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
 * Dedicated Operations Report — existing enrolled students retention, session delivery,
 * campus/branch health, and instructor workload. Strictly zero SAR / revenue figures.
 */
export default function OperationsReportsPage() {
  const { user } = useAuth();
  const [campus, setCampus] = useState<string>("all");
  const [instructorId, setInstructorId] = useState<string>("all");
  const [month, setMonth] = useState<string>("");
  const [locationView, setLocationView] = useState<"campus" | "branch">("campus");
  const [instructorSearch, setInstructorSearch] = useState<string>("");

  const { data, loading, refreshing, error, refresh } = useOperationsDashboard({
    enabled: Boolean(user),
    campus,
    instructorId,
    month,
  });

  const activeMonthKey = month || data?.filters.month || "";
  const hasFilters = campus !== "all" || instructorId !== "all" || month !== "";

  const kpis = useMemo(() => {
    if (!data) {
      return {
        activePct: 0,
        onTrackPct: 0,
        sessionDeltaPct: null as number | null,
        linkedPct: 0,
      };
    }
    const total = data.students.total;
    const activePct = total > 0 ? Math.round((data.students.active / total) * 100) : 0;
    const atRisk = data.students.renewalDue + data.students.overdue;
    const onTrackPct = total > 0 ? Math.max(0, Math.round(((total - atRisk) / total) * 100)) : 0;
    const prev = data.sessions.previousMonthTotal;
    const sessionDeltaPct =
      prev > 0 ? Math.round(((data.sessions.total - prev) / prev) * 100) : null;
    const linkedPct = total > 0 ? Math.round((data.students.linkedToWhatsApp / total) * 100) : 0;
    return { activePct, onTrackPct, sessionDeltaPct, linkedPct };
  }, [data]);

  const visibleInstructors = useMemo(() => {
    const list = data?.instructors ?? [];
    const q = instructorSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (inst) =>
        inst.fullName.toLowerCase().includes(q) ||
        inst.campus.toLowerCase().includes(q) ||
        inst.instruments.some((name) => name.toLowerCase().includes(q))
    );
  }, [data?.instructors, instructorSearch]);

  const handleExportCsv = useCallback(() => {
    if (!data) return;
    const header = [
      "Campus",
      "Total Students",
      "Active",
      "Renewal Due",
      "Overdue",
      "Frozen/Paused",
      "Unpaid Sessions",
      "In-Person Sessions",
      "Practice Sessions",
      "Theory Sessions",
      "Total Sessions",
    ];
    const rows = data.byCampus.map((r) =>
      [
        r.campus,
        r.totalStudents,
        r.activeStudents,
        r.renewalDueStudents,
        r.overdueStudents,
        r.frozenOrPaused,
        r.unpaidSessions,
        r.inPersonSessions,
        r.practiceSessions,
        r.theorySessions,
        r.totalSessions,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tchaikovsky-operations-report-${activeMonthKey || "all"}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [activeMonthKey, data]);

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
              Operations Report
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
            Existing students retention, session delivery, and instructor load (non-financial).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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

          <select
            aria-label="Filter by instructor"
            value={instructorId}
            onChange={(e) => setInstructorId(e.target.value)}
            className="h-[34px] px-2.5 rounded-[6px] border text-[12px] font-medium outline-none cursor-pointer max-w-[200px]"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">Instructor: All</option>
            {(data?.availableInstructors ?? []).map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} ({inst.studentCount})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by month"
            value={activeMonthKey}
            onChange={(e) => setMonth(e.target.value)}
            className="h-[34px] px-2.5 rounded-[6px] border text-[12px] font-medium outline-none cursor-pointer"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            {(data?.availableMonths ?? []).map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
            <option value="all">All time</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setCampus("all");
                setInstructorId("all");
                setMonth("");
              }}
              className="h-[34px] px-2 rounded-[6px] text-[12px] font-semibold hover:underline cursor-pointer"
              style={{ color: "var(--bg-banner)" }}
            >
              Reset
            </button>
          )}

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
        ) : loading || !data ? (
          <div className="space-y-4 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[110px] rounded-xl border"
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
            {/* 4 Executive Student & Delivery KPIs (Zero SAR) */}
            <section
              aria-label="Operations analytical KPIs"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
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
                    Active retention
                  </span>
                  <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--label-green-dot)" }} />
                </div>
                <p className="mt-2 text-[24px] font-bold tabular-nums leading-tight">
                  {kpis.activePct}%
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {data.students.active.toLocaleString()} active of {data.students.total.toLocaleString()} ·{" "}
                  {data.students.frozen + data.students.paused} frozen/paused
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
                    Renewal standing
                  </span>
                  <GraduationCap className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                </div>
                <p className="mt-2 text-[24px] font-bold tabular-nums leading-tight">
                  {kpis.onTrackPct}%
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {data.students.renewalDue} renewal due ·{" "}
                  <span
                    style={{
                      color:
                        data.students.overdue > 0 ? "var(--label-red-text)" : "var(--text-secondary)",
                    }}
                  >
                    {data.students.overdue} overdue
                  </span>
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
                    Sessions delivered
                  </span>
                  <TrendingUp className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                </div>
                <p className="mt-2 text-[24px] font-bold tabular-nums leading-tight">
                  {data.sessions.total.toLocaleString()}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {kpis.sessionDeltaPct !== null
                    ? `${kpis.sessionDeltaPct >= 0 ? "+" : ""}${kpis.sessionDeltaPct}% vs prev month · `
                    : ""}
                  IP {data.sessions.in_person} · Pr {data.sessions.practice} · Th {data.sessions.theory}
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
                    Unpaid sessions backlog
                  </span>
                  <Layers className="w-4 h-4 shrink-0" style={{ color: "var(--label-amber-dot)" }} />
                </div>
                <p
                  className="mt-2 text-[24px] font-bold tabular-nums leading-tight"
                  style={{
                    color:
                      data.students.totalUnpaidSessions > 0
                        ? "var(--label-red-text)"
                        : "var(--text-primary)",
                  }}
                >
                  {data.students.totalUnpaidSessions.toLocaleString()}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {kpis.linkedPct}% WhatsApp linked · {data.activeInstructorsCount} instructors
                </p>
              </div>
            </section>

            {/* Main 2-Column Analytical Layout: Tables (Left) + Sticky Charts (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Column: Student Health & Sessions + Instructor Delivery Workload */}
              <div className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0">
                {/* Campus / Branch Student Health & Delivery Table */}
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
                      Student health &amp; sessions · {data.filters.monthLabel}
                    </h2>
                    <div
                      className="inline-flex items-center p-0.5 rounded-[6px] border"
                      style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
                    >
                      {(
                        [
                          { id: "campus", label: "By campus" },
                          { id: "branch", label: "By branch" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLocationView(opt.id)}
                          className="px-2.5 py-0.5 rounded-[4px] text-[11px] font-semibold cursor-pointer"
                          style={
                            locationView === opt.id
                              ? { background: "var(--bg-card)", color: "var(--text-primary)", boxShadow: "var(--shadow-card)" }
                              : { color: "var(--text-secondary)" }
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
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
                          <th className="py-2.5 pl-4 pr-2 text-start">
                            {locationView === "campus" ? "Campus" : "Branch"}
                          </th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">Students</th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">Active</th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap" title="Renewal due">
                            Due
                          </th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">Overdue</th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap" title="Frozen / paused">
                            Frozen
                          </th>
                          <th className="py-2.5 pl-2 pr-4 w-[1%] text-end whitespace-nowrap">Sessions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                        {locationView === "campus"
                          ? data.byCampus.map((row) => (
                              <tr key={row.campus} className="hover:bg-[var(--bg-hover)]">
                                <td className="py-2.5 pl-4 pr-2 font-semibold max-w-0">
                                  <span className="block truncate" title={row.campus}>
                                    {row.campus}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                  {row.totalStudents}
                                </td>
                                <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                  {row.activeStudents}
                                </td>
                                <td
                                  className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                                  style={{
                                    color:
                                      row.renewalDueStudents > 0
                                        ? "var(--label-amber-text)"
                                        : "var(--text-secondary)",
                                  }}
                                >
                                  {row.renewalDueStudents}
                                </td>
                                <td
                                  className="py-2.5 px-2 w-[1%] text-end tabular-nums font-semibold whitespace-nowrap"
                                  style={{
                                    color:
                                      row.overdueStudents > 0
                                        ? "var(--label-red-text)"
                                        : "var(--text-secondary)",
                                  }}
                                >
                                  {row.overdueStudents}
                                </td>
                                <td
                                  className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  {row.frozenOrPaused}
                                </td>
                                <td className="py-2.5 pl-2 pr-4 w-[1%] text-end tabular-nums font-semibold whitespace-nowrap">
                                  {row.totalSessions.toLocaleString()}
                                </td>
                              </tr>
                            ))
                          : data.byBranch.map((row) => (
                              <tr key={row.branch} className="hover:bg-[var(--bg-hover)]">
                                <td className="py-2.5 pl-4 pr-2 font-semibold max-w-0">
                                  <span className="block truncate" title={row.branch}>
                                    {row.branch}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                  {row.totalStudents}
                                </td>
                                <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                  {row.activeStudents}
                                </td>
                                <td
                                  className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                                  style={{
                                    color:
                                      row.renewalDueStudents > 0
                                        ? "var(--label-amber-text)"
                                        : "var(--text-secondary)",
                                  }}
                                >
                                  {row.renewalDueStudents}
                                </td>
                                <td
                                  className="py-2.5 px-2 w-[1%] text-end tabular-nums font-semibold whitespace-nowrap"
                                  style={{
                                    color:
                                      row.overdueStudents > 0
                                        ? "var(--label-red-text)"
                                        : "var(--text-secondary)",
                                  }}
                                >
                                  {row.overdueStudents}
                                </td>
                                <td
                                  className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  {row.frozenOrPaused}
                                </td>
                                <td className="py-2.5 pl-2 pr-4 w-[1%] text-end tabular-nums font-semibold whitespace-nowrap">
                                  {row.totalSessions.toLocaleString()}
                                </td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Instructor Delivery Load */}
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
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-[13.5px] font-bold truncate">Instructor delivery workload</h2>
                      <span
                        className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0"
                        style={{
                          background: "var(--bg-pill)",
                          border: "1px solid var(--border-main)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {visibleInstructors.length}
                      </span>
                    </div>

                    {data.instructors.length > 0 && (
                      <div className="relative w-full sm:w-56 max-w-full min-w-0 shrink-0">
                        <Search
                          className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          style={{ color: "var(--text-muted)" }}
                        />
                        <input
                          type="text"
                          value={instructorSearch}
                          onChange={(e) => setInstructorSearch(e.target.value)}
                          placeholder="Filter instructors..."
                          aria-label="Filter instructors"
                          className="w-full h-[38px] sm:h-[28px] pl-8 pr-7 text-base sm:text-[11px] rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                          style={{
                            background: "var(--bg-pill)",
                            border: "1px solid var(--border-input)",
                            color: "var(--text-primary)",
                          }}
                        />
                        {instructorSearch && (
                          <button
                            type="button"
                            onClick={() => setInstructorSearch("")}
                            aria-label="Clear instructor filter"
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
                          <th className="py-2.5 pl-4 pr-2 text-start">Instructor</th>
                          <th className="py-2.5 px-2 w-[1%] text-start whitespace-nowrap">Campus</th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">Students</th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap">Active</th>
                          <th className="py-2.5 px-2 w-[1%] text-end whitespace-nowrap" title="Due / overdue">
                            Due
                          </th>
                          <th
                            className="py-2.5 pl-2 pr-4 w-[1%] text-end whitespace-nowrap"
                            title={`Sessions (${data.filters.monthLabel})`}
                          >
                            Sessions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                        {visibleInstructors.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              className="py-8 text-center text-[12px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {instructorSearch.trim()
                                ? `No instructors match "${instructorSearch.trim()}".`
                                : "No instructor data for the selected filters."}
                            </td>
                          </tr>
                        ) : (
                          visibleInstructors.map((inst) => (
                            <tr key={inst.instructorId} className="hover:bg-[var(--bg-hover)]">
                              <td className="py-2.5 pl-4 pr-2 max-w-0">
                                <p className="font-semibold truncate" title={inst.fullName}>
                                  {inst.fullName}
                                </p>
                                {inst.instruments.length > 0 && (
                                  <p
                                    className="text-[11px] truncate"
                                    style={{ color: "var(--text-secondary)" }}
                                    title={inst.instruments.join(", ")}
                                  >
                                    {inst.instruments.join(", ")}
                                  </p>
                                )}
                              </td>
                              <td
                                className="py-2.5 px-2 w-[1%] whitespace-nowrap"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {inst.campus}
                              </td>
                              <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                {inst.totalStudents}
                              </td>
                              <td className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap">
                                {inst.activeStudents}
                              </td>
                              <td
                                className="py-2.5 px-2 w-[1%] text-end tabular-nums whitespace-nowrap"
                                style={{
                                  color:
                                    inst.dueOrOverdueCount > 0
                                      ? "var(--label-amber-text)"
                                      : "var(--text-secondary)",
                                }}
                              >
                                {inst.dueOrOverdueCount}
                              </td>
                              <td className="py-2.5 pl-2 pr-4 w-[1%] text-end tabular-nums font-semibold whitespace-nowrap">
                                {inst.sessionsInMonth.toLocaleString()}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Right Column: Sticky 6-Month Sessions Trend & Instrument Distribution */}
              <div className="lg:col-span-5 xl:col-span-4 space-y-4 min-w-0 lg:sticky lg:top-0">
                <section
                  className="rounded-xl border p-4 flex flex-col justify-between"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-[13.5px] font-bold">6-month session delivery</h2>
                      <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        Click any month column to filter the report
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold shrink-0" style={{ color: "var(--bg-banner)" }}>
                      {data.filters.monthLabel}
                    </span>
                  </div>
                  <DeliveryTrendBars
                    points={data.monthlySessionTrend ?? []}
                    selectedMonthKey={activeMonthKey}
                    onSelectMonth={(mk) => setMonth(mk)}
                  />
                </section>

                <section
                  className="rounded-xl border p-4 space-y-3"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-[13.5px] font-bold">Students by instrument</h2>
                    <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                      {data.byInstrument.length} instruments
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {data.byInstrument.length === 0 ? (
                      <p className="text-[12px] py-6 text-center" style={{ color: "var(--text-muted)" }}>
                        No instrument data available.
                      </p>
                    ) : (
                      data.byInstrument.slice(0, 6).map((row) => (
                        <div key={row.instrument} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-semibold truncate">{row.instrument}</span>
                            <span className="tabular-nums shrink-0">
                              <span className="font-bold">{row.totalStudents}</span>
                              <span className="text-[11px] ms-1.5" style={{ color: "var(--text-muted)" }}>
                                {row.sharePct}% · {row.dueOrOverdue} due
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
                                width: `${Math.max(3, row.sharePct)}%`,
                                background: "var(--bg-banner)",
                              }}
                            />
                          </div>
                        </div>
                      ))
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
