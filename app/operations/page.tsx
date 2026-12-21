"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Clock,
  GraduationCap,
  MessageSquare,
  RefreshCw,
  Users,
} from "lucide-react";
import { canAccessRoute, useAuth } from "../components/AuthProvider";
import { useCRM } from "../context/CRMContext";
import {
  type OperationsDashboardTrendPoint,
  useOperationsDashboard,
} from "../hooks/useOperationsDashboard";

function formatWaitingDuration(lastMessageMs: number | null): string {
  if (!lastMessageMs) return "Waiting";
  const diffMin = Math.max(1, Math.floor((Date.now() - lastMessageMs) / 60_000));
  if (diffMin < 60) return `${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * Calm, minimal, interactive 6-month column chart built with CRM theme tokens
 * (zero rainbow fills, zero charting-library overhead).
 * Clicking any bar focuses the dashboard on that month.
 */
function MonthlySessionsTrendChart({
  points,
  selectedMonthKey,
  onSelectMonth,
}: {
  points: ReadonlyArray<OperationsDashboardTrendPoint>;
  selectedMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  if (points.length === 0) {
    return (
      <div className="h-[190px] flex items-center justify-center text-[12px]" style={{ color: "var(--text-muted)" }}>
        Monthly trend appears once the backend is updated.
      </div>
    );
  }

  const maxVal = Math.max(10, ...points.map((p) => p.total));
  // Round ceiling up to a clean multiple of 4 so grid intervals are exact whole numbers
  const step = maxVal <= 40 ? 20 : maxVal <= 200 ? 40 : maxVal <= 600 ? 200 : 400;
  const yMax = Math.ceil(maxVal / step) * step;
  const gridRatios = [0, 0.25, 0.5, 0.75, 1];

  const hoveredPoint = hoveredKey ? points.find((p) => p.monthKey === hoveredKey) ?? null : null;

  return (
    <div className="space-y-2">
      {/* Subtle hover readout bar (fixed height so zero layout jump) */}
      <div className="h-5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
        {hoveredPoint ? (
          <>
            <span className="font-semibold truncate" style={{ color: "var(--text-primary)" }}>
              {hoveredPoint.fullLabel} · {hoveredPoint.total.toLocaleString()} sessions
            </span>
            <span className="truncate shrink-0" style={{ color: "var(--text-secondary)" }}>
              In-Person {hoveredPoint.in_person} · Practice {hoveredPoint.practice} · Theory{" "}
              {hoveredPoint.theory}
            </span>
          </>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>
            Click a month bar to filter · Hover for track breakdown
          </span>
        )}
      </div>

      {/* Pixel-aligned column chart (top headroom for value labels above 100% bar) */}
      <div className="pt-5 select-none">
        <div className="relative h-[136px] w-full">
          {/* Horizontal gridlines anchored by exact percentage */}
          {gridRatios.map((ratio) => {
            const tickVal = Math.round(yMax * ratio);
            return (
              <div
                key={ratio}
                className="absolute inset-x-0 flex items-center gap-2 pointer-events-none"
                style={{ bottom: `${ratio * 100}%`, transform: "translateY(50%)" }}
              >
                <span
                  className="w-8 text-right text-[10px] tabular-nums shrink-0 leading-none"
                  style={{ color: "var(--text-muted)" }}
                >
                  {tickVal}
                </span>
                <div
                  className={`flex-1 border-t ${ratio === 0 ? "" : "border-dashed"}`}
                  style={{
                    borderColor: "var(--border-main)",
                    opacity: ratio === 0 ? 0.9 : 0.45,
                  }}
                />
              </div>
            );
          })}

          {/* Bar columns aligned strictly to plot 0%..100% */}
          <div className="absolute inset-0 pl-10 pr-2 flex items-end justify-between gap-2 sm:gap-4">
            {points.map((pt) => {
              const heightPct = yMax > 0 ? (pt.total / yMax) * 100 : 0;
              const isSelected = selectedMonthKey === pt.monthKey;
              const isHovered = hoveredKey === pt.monthKey;

              return (
                <button
                  key={pt.monthKey}
                  type="button"
                  onMouseEnter={() => setHoveredKey(pt.monthKey)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onFocus={() => setHoveredKey(pt.monthKey)}
                  onBlur={() => setHoveredKey(null)}
                  onClick={() => onSelectMonth(pt.monthKey)}
                  aria-label={`${pt.fullLabel}: ${pt.total} sessions`}
                  className="relative flex-1 h-full flex items-end justify-center cursor-pointer focus:outline-none"
                >
                  <span
                    className="absolute left-1/2 -translate-x-1/2 text-[10.5px] font-semibold tabular-nums leading-none whitespace-nowrap transition-opacity pointer-events-none"
                    style={{
                      bottom: `calc(${heightPct}% + 5px)`,
                      color: isSelected || isHovered ? "var(--text-primary)" : "var(--text-muted)",
                      opacity: pt.total > 0 ? 1 : 0.45,
                    }}
                  >
                    {pt.total.toLocaleString()}
                  </span>
                  <div
                    className="w-full max-w-[44px] rounded-t-[6px] border border-b-0 transition-all duration-200"
                    style={{
                      height: `${heightPct}%`,
                      minHeight: pt.total > 0 ? "3px" : "2px",
                      background: isSelected
                        ? "var(--bg-banner)"
                        : isHovered
                        ? "var(--label-blue-dot)"
                        : "var(--bg-pill)",
                      borderColor:
                        isSelected || isHovered
                          ? "var(--bg-banner)"
                          : "var(--border-input)",
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* X-axis month labels */}
        <div className="mt-2 pl-10 pr-2 flex items-center justify-between gap-2 sm:gap-4">
          {points.map((pt) => {
            const isSelected = selectedMonthKey === pt.monthKey;
            return (
              <button
                key={pt.monthKey}
                type="button"
                onMouseEnter={() => setHoveredKey(pt.monthKey)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onSelectMonth(pt.monthKey)}
                className={`flex-1 text-center text-[11px] leading-4 cursor-pointer ${
                  isSelected ? "font-bold" : "font-medium"
                }`}
                style={{
                  color: isSelected ? "var(--bg-banner)" : "var(--text-secondary)",
                }}
              >
                {pt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function OperationsOverviewPage() {
  const { user } = useAuth();
  const { openChat } = useCRM();

  const [campus, setCampus] = useState<string>("all");
  const [instructorId, setInstructorId] = useState<string>("all");
  const [month, setMonth] = useState<string>("");
  const [campusTableView, setCampusTableView] = useState<"city" | "branch">("city");
  const [opsDetailTab, setOpsDetailTab] = useState<"tasks" | "waiting" | "instructors">("tasks");

  const canOpenOpInbox = Boolean(user && canAccessRoute(user, "/operation-inbox"));
  const canOpenTasks = Boolean(user && canAccessRoute(user, "/tasks"));

  const { data, loading, refreshing, error, refresh } = useOperationsDashboard({
    enabled: Boolean(user),
    campus,
    instructorId,
    month,
  });

  const hasFilters = campus !== "all" || instructorId !== "all" || month !== "";

  const healthBarSegments = useMemo(() => {
    if (!data || data.students.total <= 0) return [];
    const total = data.students.total;
    return [
      { id: "active", label: "Active", count: data.students.active, color: "var(--label-green-dot)" },
      { id: "due", label: "Renewal due", count: data.students.renewalDue, color: "var(--label-amber-dot)" },
      { id: "overdue", label: "Overdue", count: data.students.overdue, color: "var(--label-red-dot)" },
      { id: "frozen", label: "Frozen", count: data.students.frozen, color: "var(--label-blue-dot)" },
      { id: "paused", label: "Paused", count: data.students.paused, color: "var(--text-muted)" },
      { id: "none", label: "No sessions", count: data.students.noSessions, color: "var(--border-input)" },
    ]
      .filter((s) => s.count > 0)
      .map((s) => ({ ...s, pct: (s.count / total) * 100 }));
  }, [data]);

  const campusTotals = useMemo(() => {
    if (!data) {
      return { students: 0, inPerson: 0, practice: 0, theory: 0, totalSessions: 0 };
    }
    return data.byCampus.reduce(
      (acc, row) => ({
        students: acc.students + row.totalStudents,
        inPerson: acc.inPerson + row.inPersonSessions,
        practice: acc.practice + row.practiceSessions,
        theory: acc.theory + row.theorySessions,
        totalSessions: acc.totalSessions + row.totalSessions,
      }),
      { students: 0, inPerson: 0, practice: 0, theory: 0, totalSessions: 0 }
    );
  }, [data]);

  const activeMonthKey = month || data?.filters.month || "";

  const activeSharePct =
    data && data.students.total > 0
      ? Math.round((data.students.active / data.students.total) * 100)
      : 0;
  const dueSharePct =
    data && data.students.total > 0
      ? Math.round((data.students.renewalDue / data.students.total) * 100)
      : 0;
  const linkedSharePct =
    data && data.students.total > 0
      ? Math.round((data.students.linkedToWhatsApp / data.students.total) * 100)
      : 0;

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Header & Global Filters */}
      <header
        className="px-4 sm:px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <h1
            className="text-[16px] sm:text-[17px] font-bold tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            Operations overview
          </h1>
          {refreshing && (
            <RefreshCw
              className="w-3.5 h-3.5 animate-spin shrink-0"
              style={{ color: "var(--text-muted)" }}
              aria-label="Refreshing"
            />
          )}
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
              className="h-[34px] px-2.5 rounded-[6px] text-[12px] font-semibold hover:underline cursor-pointer"
              style={{ color: "var(--bg-banner)" }}
            >
              Reset
            </button>
          )}
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5">
        {error ? (
          <div className="py-14 text-center space-y-2.5">
            <AlertCircle className="w-6 h-6 mx-auto" style={{ color: "var(--label-red-dot)" }} />
            <p className="text-[14px] font-semibold">{error}</p>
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
          <div className="space-y-5 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[108px] rounded-xl border"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div
                className="xl:col-span-7 h-[270px] rounded-xl border"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              />
              <div
                className="xl:col-span-5 h-[270px] rounded-xl border"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              />
            </div>
          </div>
        ) : (
          <>
            {/* Row 1: 4 Clean KPI Cards (Zero Duplication, Zero Revenue) */}
            <section
              aria-label="Key student counts"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
            >
              {/* Total Enrolled Students + Thin Inline Health Bar */}
              <div
                className="rounded-xl border p-4 flex flex-col justify-between"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wide"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Total students
                    </span>
                    <GraduationCap
                      className="w-4 h-4 shrink-0"
                      style={{ color: "var(--bg-banner)" }}
                    />
                  </div>
                  <p className="mt-1.5 text-[24px] font-bold tabular-nums leading-tight">
                    {data.students.total.toLocaleString()}
                  </p>
                  <p
                    className="mt-1 text-[11.5px] tabular-nums truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {data.activeInstructorsCount} instructors · {linkedSharePct}% WhatsApp linked
                  </p>
                </div>

                {healthBarSegments.length > 0 && (
                  <div
                    className="mt-2.5 h-1.5 w-full rounded-full overflow-hidden flex gap-[1.5px]"
                    style={{ background: "var(--bg-panel)" }}
                  >
                    {healthBarSegments.map((seg) => (
                      <div
                        key={seg.id}
                        title={`${seg.label}: ${seg.count}`}
                        style={{ width: `${seg.pct}%`, background: seg.color }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Active Students */}
              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Active
                  </span>
                  <CheckCircle2
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--label-green-dot)" }}
                  />
                </div>
                <p className="mt-1.5 text-[24px] font-bold tabular-nums leading-tight">
                  {data.students.active.toLocaleString()}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums truncate" style={{ color: "var(--text-secondary)" }}>
                  {activeSharePct}% of school · {data.students.frozen + data.students.paused} paused/frozen
                </p>
              </div>

              {/* Renewal Due */}
              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Renewal due
                  </span>
                  <Clock
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--label-amber-dot)" }}
                  />
                </div>
                <p
                  className="mt-1.5 text-[24px] font-bold tabular-nums leading-tight"
                  style={{
                    color:
                      data.students.renewalDue > 0
                        ? "var(--label-amber-text)"
                        : "var(--text-primary)",
                  }}
                >
                  {data.students.renewalDue.toLocaleString()}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums truncate" style={{ color: "var(--text-secondary)" }}>
                  {dueSharePct}% · 1 or fewer paid sessions left
                </p>
              </div>

              {/* Overdue */}
              <div
                className="rounded-xl border p-4"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Overdue
                  </span>
                  <AlertCircle
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--label-red-dot)" }}
                  />
                </div>
                <p
                  className="mt-1.5 text-[24px] font-bold tabular-nums leading-tight"
                  style={{
                    color:
                      data.students.overdue > 0 ? "var(--label-red-text)" : "var(--text-primary)",
                  }}
                >
                  {data.students.overdue.toLocaleString()}
                </p>
                <p className="mt-1 text-[11.5px] tabular-nums truncate" style={{ color: "var(--text-secondary)" }}>
                  <span
                    className="font-semibold"
                    style={{
                      color:
                        data.students.totalUnpaidSessions > 0
                          ? "var(--label-red-text)"
                          : "var(--text-secondary)",
                    }}
                  >
                    {data.students.totalUnpaidSessions} sessions
                  </span>{" "}
                  taken unpaid
                </p>
              </div>
            </section>

            {/* Row 2: Calm Visual Charts (6-Month Sessions Trend | Students by Instrument) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
              {/* 6-Month Minimal Sessions Trend Chart */}
              <section
                className="xl:col-span-7 rounded-xl border p-4 flex flex-col justify-between gap-3"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-[13.5px] font-bold">Sessions trend</h2>
                    <p className="text-[11.5px] tabular-nums mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        {data.sessions.total.toLocaleString()}
                      </span>{" "}
                      sessions in {data.filters.monthLabel}
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-3 text-[11.5px] tabular-nums"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span>
                      In-Person{" "}
                      <strong style={{ color: "var(--text-primary)" }}>
                        {data.sessions.in_person}
                      </strong>
                    </span>
                    <span>
                      Practice{" "}
                      <strong style={{ color: "var(--text-primary)" }}>
                        {data.sessions.practice}
                      </strong>
                    </span>
                    <span>
                      Theory{" "}
                      <strong style={{ color: "var(--text-primary)" }}>
                        {data.sessions.theory}
                      </strong>
                    </span>
                  </div>
                </div>

                <MonthlySessionsTrendChart
                  points={data.monthlySessionTrend ?? []}
                  selectedMonthKey={activeMonthKey}
                  onSelectMonth={(mk) => setMonth(mk)}
                />
              </section>

              {/* Students by Instrument Horizontal Bars */}
              <section
                className="xl:col-span-5 rounded-xl border p-4 flex flex-col gap-3"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-[13.5px] font-bold">Students by instrument</h2>
                  <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {data.byInstrument.length} instruments
                  </span>
                </div>

                <div className="space-y-2.5 flex-1 flex flex-col justify-center">
                  {data.byInstrument.length === 0 ? (
                    <p className="text-[12px] text-center py-8" style={{ color: "var(--text-muted)" }}>
                      No instrument data available.
                    </p>
                  ) : (
                    data.byInstrument.slice(0, 6).map((row) => (
                      <div key={row.instrument} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold truncate">{row.instrument}</span>
                          <span className="tabular-nums shrink-0">
                            <span className="font-bold">{row.totalStudents}</span>
                            <span
                              className="text-[11px] ms-1.5"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {row.sharePct}%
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

            {/* Row 3: Operations Tables (Campus / Branch Breakdown | Unified Team & Queue Card) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              {/* Campus / Branch Breakdown (No duplicate Waiting Reply column) */}
              <section
                className="xl:col-span-7 rounded-xl border overflow-hidden"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div
                  className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
                  style={{ borderColor: "var(--border-main)" }}
                >
                  <h2 className="text-[13.5px] font-bold">
                    Campus breakdown · {data.filters.monthLabel}
                  </h2>

                  <div
                    className="inline-flex items-center p-0.5 rounded-[6px] border"
                    style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
                  >
                    {(
                      [
                        { id: "city", label: "By campus" },
                        { id: "branch", label: "By branch" },
                      ] as const
                    ).map((opt) => {
                      const active = campusTableView === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCampusTableView(opt.id)}
                          className="px-2 py-0.5 rounded-[4px] text-[11px] font-semibold transition-colors cursor-pointer"
                          style={
                            active
                              ? { background: "var(--bg-card)", color: "var(--text-primary)" }
                              : { color: "var(--text-secondary)" }
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {campusTableView === "city" ? (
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
                          <th className="py-2.5 px-4 text-start font-semibold">Campus</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">Students</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">In-Person</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">Practice</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">Theory</th>
                          <th className="py-2.5 px-4 text-end font-semibold">Total</th>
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
                              No campus data for the selected filters.
                            </td>
                          </tr>
                        ) : (
                          <>
                            {data.byCampus.map((row) => (
                              <tr
                                key={row.campus}
                                onClick={() =>
                                  setCampus((prev) => (prev === row.campus ? "all" : row.campus))
                                }
                                title={`Filter by ${row.campus}`}
                                className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                              >
                                <td className="py-2.5 px-4">
                                  <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                                    {row.campus}
                                  </span>
                                  {(row.overdueStudents > 0 || row.renewalDueStudents > 0) && (
                                    <span
                                      className="block text-[10.5px] tabular-nums mt-0.5"
                                      style={{ color: "var(--text-secondary)" }}
                                    >
                                      {row.overdueStudents > 0 && (
                                        <span style={{ color: "var(--label-red-text)" }}>
                                          {row.overdueStudents} overdue
                                        </span>
                                      )}
                                      {row.overdueStudents > 0 && row.renewalDueStudents > 0
                                        ? " · "
                                        : ""}
                                      {row.renewalDueStudents > 0 && (
                                        <span style={{ color: "var(--label-amber-text)" }}>
                                          {row.renewalDueStudents} due
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums font-semibold">
                                  {row.totalStudents}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {row.inPersonSessions}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {row.practiceSessions}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {row.theorySessions}
                                </td>
                                <td className="py-2.5 px-4 text-end tabular-nums font-semibold">
                                  {row.totalSessions}
                                </td>
                              </tr>
                            ))}

                            {data.byCampus.length > 1 && (
                              <tr
                                className="font-semibold"
                                style={{ background: "var(--bg-panel)" }}
                              >
                                <td className="py-2.5 px-4 text-[12px]">Total</td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {campusTotals.students}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {campusTotals.inPerson}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {campusTotals.practice}
                                </td>
                                <td className="py-2.5 px-2.5 text-end tabular-nums">
                                  {campusTotals.theory}
                                </td>
                                <td className="py-2.5 px-4 text-end tabular-nums">
                                  {campusTotals.totalSessions}
                                </td>
                              </tr>
                            )}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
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
                          <th className="py-2.5 px-4 text-start font-semibold">Branch</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">Total</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">Active</th>
                          <th className="py-2.5 px-2.5 text-end font-semibold">Due / Overdue</th>
                          <th className="py-2.5 px-4 text-end font-semibold">Sessions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                        {data.byBranch.map((row) => (
                          <tr key={row.branch}>
                            <td className="py-2.5 px-4 font-semibold">{row.branch}</td>
                            <td className="py-2.5 px-2.5 text-end tabular-nums font-semibold">
                              {row.totalStudents}
                            </td>
                            <td
                              className="py-2.5 px-2.5 text-end tabular-nums"
                              style={{ color: "var(--label-green-text)" }}
                            >
                              {row.activeStudents}
                            </td>
                            <td className="py-2.5 px-2.5 text-end tabular-nums">
                              <span
                                style={{
                                  color:
                                    row.renewalDueStudents > 0
                                      ? "var(--label-amber-text)"
                                      : "var(--text-muted)",
                                }}
                              >
                                {row.renewalDueStudents}
                              </span>
                              <span style={{ color: "var(--text-muted)" }}> / </span>
                              <span
                                className={row.overdueStudents > 0 ? "font-semibold" : ""}
                                style={{
                                  color:
                                    row.overdueStudents > 0
                                      ? "var(--label-red-text)"
                                      : "var(--text-muted)",
                                }}
                              >
                                {row.overdueStudents}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-end tabular-nums font-semibold">
                              {row.totalSessions}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Unified Operations Detail Card: Tasks | Waiting reply | Instructors */}
              <section
                className="xl:col-span-5 rounded-xl border overflow-hidden"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div
                  className="px-4 pt-3 pb-0 border-b flex items-end justify-between gap-2"
                  style={{ borderColor: "var(--border-main)" }}
                >
                  <div
                    role="tablist"
                    aria-label="Operations activity tabs"
                    className="flex items-stretch gap-4 overflow-x-auto no-scrollbar"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsDetailTab === "tasks"}
                      onClick={() => setOpsDetailTab("tasks")}
                      className="relative pb-2.5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                      style={{
                        color:
                          opsDetailTab === "tasks"
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                      }}
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Tasks</span>
                      {data.tasks.open > 0 && (
                        <span
                          className="px-1.5 py-px rounded-full text-[10px] font-bold tabular-nums"
                          style={
                            data.tasks.overdue > 0
                              ? {
                                  background: "var(--label-red-bg)",
                                  color: "var(--label-red-text)",
                                }
                              : {
                                  background: "var(--bg-pill)",
                                  color: "var(--text-secondary)",
                                }
                          }
                        >
                          {data.tasks.open}
                        </span>
                      )}
                      {opsDetailTab === "tasks" && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                          style={{ background: "var(--bg-banner)" }}
                        />
                      )}
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsDetailTab === "waiting"}
                      onClick={() => setOpsDetailTab("waiting")}
                      className="relative pb-2.5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                      style={{
                        color:
                          opsDetailTab === "waiting"
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                      }}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Waiting reply</span>
                      <span
                        className="px-1.5 py-px rounded-full text-[10px] font-bold tabular-nums"
                        style={
                          data.waitingReplyCount > 0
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
                        {data.waitingReplyCount}
                      </span>
                      {opsDetailTab === "waiting" && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                          style={{ background: "var(--bg-banner)" }}
                        />
                      )}
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsDetailTab === "instructors"}
                      onClick={() => setOpsDetailTab("instructors")}
                      className="relative pb-2.5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
                      style={{
                        color:
                          opsDetailTab === "instructors"
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                      }}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Instructors</span>
                      <span
                        className="px-1.5 py-px rounded-full text-[10px] font-bold tabular-nums"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {data.activeInstructorsCount}
                      </span>
                      {opsDetailTab === "instructors" && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                          style={{ background: "var(--bg-banner)" }}
                        />
                      )}
                    </button>
                  </div>

                  {opsDetailTab === "tasks" && canOpenTasks && (
                    <Link
                      href="/tasks"
                      className="pb-2.5 inline-flex items-center gap-1 text-[11.5px] font-semibold hover:underline shrink-0"
                      style={{ color: "var(--bg-banner)" }}
                    >
                      <span>Board</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                {/* Tab 1: Team Tasks (Strictly Open | Overdue | Done — zero chat confusion) */}
                {opsDetailTab === "tasks" && (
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
                          <th className="py-2.5 px-4 text-start font-semibold">Member</th>
                          <th className="py-2.5 px-3 text-end font-semibold">Open</th>
                          <th className="py-2.5 px-3 text-end font-semibold">Overdue</th>
                          <th className="py-2.5 px-4 text-end font-semibold">Done</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                        {data.tasksPerMember.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-10 text-center text-[12px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              No tasks logged yet.
                            </td>
                          </tr>
                        ) : (
                          data.tasksPerMember.map((m) => (
                            <tr key={m.memberName}>
                              <td className="py-2.5 px-4 font-semibold truncate max-w-[160px]">
                                {m.memberName}
                              </td>
                              <td className="py-2.5 px-3 text-end tabular-nums font-medium">
                                {m.openTasks}
                              </td>
                              <td className="py-2.5 px-3 text-end tabular-nums">
                                <span
                                  className={m.overdueTasks > 0 ? "font-bold" : ""}
                                  style={{
                                    color:
                                      m.overdueTasks > 0
                                        ? "var(--label-red-text)"
                                        : "var(--text-muted)",
                                  }}
                                >
                                  {m.overdueTasks}
                                </span>
                              </td>
                              <td
                                className="py-2.5 px-4 text-end tabular-nums"
                                style={{
                                  color:
                                    m.doneInMonth > 0
                                      ? "var(--label-green-text)"
                                      : "var(--text-muted)",
                                }}
                              >
                                {m.doneInMonth}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Tab 2: Chats Waiting for Reply */}
                {opsDetailTab === "waiting" &&
                  (data.waitingReplyChats.length === 0 ? (
                    <div className="py-12 px-4 text-center space-y-1.5">
                      <CheckCircle2
                        className="w-7 h-7 mx-auto opacity-60"
                        style={{ color: "var(--label-green-dot)" }}
                      />
                      <p className="text-[13px] font-semibold">All caught up</p>
                      <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                        No Operation Inbox chats are waiting for a reply.
                      </p>
                    </div>
                  ) : (
                    <div
                      className="divide-y max-h-[340px] overflow-y-auto"
                      style={{ borderColor: "var(--border-main)" }}
                    >
                      {data.waitingReplyChats.map((chat) => (
                        <div
                          key={chat.conversationId}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p
                                dir="auto"
                                className="text-[12.5px] font-semibold truncate"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {chat.name}
                              </p>
                              <span
                                className="px-1.5 py-px rounded-full text-[9.5px] font-bold text-white tabular-nums shrink-0"
                                style={{ background: "var(--bg-banner)" }}
                              >
                                {chat.unreadCount}
                              </span>
                            </div>
                            <p
                              className="text-[11px] truncate mt-0.5"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {[
                                chat.agent,
                                chat.campus !== "Unspecified" ? chat.campus : "",
                                formatWaitingDuration(chat.lastMessageTime),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>

                          {canOpenOpInbox && (
                            <button
                              type="button"
                              onClick={() => openChat(chat.conversationId)}
                              className="px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold hover:bg-[var(--bg-panel)] cursor-pointer shrink-0"
                              style={{
                                background: "var(--bg-card)",
                                borderColor: "var(--border-input)",
                                color: "var(--text-primary)",
                              }}
                            >
                              Open
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}

                {/* Tab 3: Instructors Workload */}
                {opsDetailTab === "instructors" && (
                  <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                    <table className="w-full text-start border-collapse">
                      <thead>
                        <tr
                          className="border-b text-[10px] font-semibold uppercase tracking-wide sticky top-0"
                          style={{
                            background: "var(--bg-panel)",
                            borderColor: "var(--border-main)",
                            color: "var(--text-muted)",
                          }}
                        >
                          <th className="py-2 px-4 text-start font-semibold">Instructor</th>
                          <th className="py-2 px-2.5 text-end font-semibold">Students</th>
                          <th className="py-2 px-2.5 text-end font-semibold">Due</th>
                          <th className="py-2 px-4 text-end font-semibold">Sessions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-[12.5px]" style={{ borderColor: "var(--border-main)" }}>
                        {data.instructors.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-8 text-center text-[12px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              No instructors match the selected filters.
                            </td>
                          </tr>
                        ) : (
                          data.instructors.map((inst) => (
                            <tr
                              key={inst.instructorId}
                              onClick={() =>
                                setInstructorId((prev) =>
                                  prev === inst.instructorId ? "all" : inst.instructorId
                                )
                              }
                              title={`Filter by ${inst.fullName}`}
                              className="cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                            >
                              <td className="py-2 px-4">
                                <p className="font-semibold truncate max-w-[165px]">
                                  {inst.fullName}
                                </p>
                                <p
                                  className="text-[10.5px] truncate max-w-[165px]"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  {[inst.campus, inst.instruments.join(", ")]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </td>
                              <td className="py-2 px-2.5 text-end tabular-nums font-semibold">
                                {inst.totalStudents}
                              </td>
                              <td className="py-2 px-2.5 text-end tabular-nums">
                                <span
                                  className={inst.dueOrOverdueCount > 0 ? "font-semibold" : ""}
                                  style={{
                                    color:
                                      inst.dueOrOverdueCount > 0
                                        ? "var(--label-amber-text)"
                                        : "var(--text-muted)",
                                  }}
                                >
                                  {inst.dueOrOverdueCount}
                                </span>
                              </td>
                              <td className="py-2 px-4 text-end tabular-nums font-semibold">
                                {inst.sessionsInMonth}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
