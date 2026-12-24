"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Clock,
  CreditCard,
  MessageSquare,
  RefreshCw,
  Timer,
  Users,
} from "lucide-react";
import { useTeamPerformanceMetrics } from "../hooks/useTeamPerformanceMetrics";
import {
  formatOnlineDuration,
  formatPresenceWithScreen,
  formatResponseDuration,
  getPresenceStatusMeta,
  getResponseSpeedTone,
  type AgentPerformanceStats,
} from "../utils/agentMetrics";
import { formatSarAmount } from "../utils/paymentVerifications";
import {
  addDays,
  getDayEnd,
  getDayStart,
  getWeekEnd,
  getWeekStart,
} from "../utils/teamDateRange";

type DepartmentKpiPeriod = "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "all";

const PERIOD_OPTIONS: ReadonlyArray<{ id: DepartmentKpiPeriod; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "this_week", label: "This week" },
  { id: "last_week", label: "Last week" },
  { id: "this_month", label: "This month" },
  { id: "all", label: "All time" },
];

function resolvePeriodBounds(period: DepartmentKpiPeriod): { startMs: number; endMs: number; label: string } {
  const now = new Date();
  if (period === "all") {
    return { startMs: 0, endMs: 0, label: "All time" };
  }
  if (period === "today") {
    return {
      startMs: getDayStart(now).getTime(),
      endMs: getDayEnd(now).getTime(),
      label: "Today",
    };
  }
  if (period === "yesterday") {
    const y = addDays(getDayStart(now), -1);
    return {
      startMs: getDayStart(y).getTime(),
      endMs: getDayEnd(y).getTime(),
      label: "Yesterday",
    };
  }
  if (period === "this_week") {
    const start = getWeekStart(now);
    return {
      startMs: start.getTime(),
      endMs: getWeekEnd(start).getTime(),
      label: "This week",
    };
  }
  if (period === "last_week") {
    const start = addDays(getWeekStart(now), -7);
    return {
      startMs: start.getTime(),
      endMs: getWeekEnd(start).getTime(),
      label: "Last week",
    };
  }
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return {
    startMs: monthStart.getTime(),
    endMs: monthEnd.getTime(),
    label: monthStart.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
  };
}

function getSpeedStyle(ms: number | null | undefined): React.CSSProperties {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) {
    return { color: "var(--text-muted)" };
  }
  const tone = getResponseSpeedTone(ms);
  return { color: tone.textVar };
}

function MemberAvatar({ agent }: { agent: AgentPerformanceStats }) {
  const presenceMeta = getPresenceStatusMeta(agent.status);
  return (
    <div className="relative shrink-0">
      {agent.avatar ? (
        <img
          src={agent.avatar}
          alt={agent.name}
          className="w-8 h-8 rounded-full object-cover"
          style={{ border: "1px solid var(--border-input)" }}
        />
      ) : (
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-semibold"
          style={{
            background: "var(--bg-pill)",
            border: "1px solid var(--border-input)",
            color: "var(--text-secondary)",
          }}
        >
          {agent.name.charAt(0).toUpperCase()}
        </div>
      )}
      <span
        aria-label={presenceMeta.label}
        title={presenceMeta.label}
        className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full"
        style={{
          background: presenceMeta.dotVar,
          boxShadow: "0 0 0 2px var(--bg-card)",
        }}
      />
    </div>
  );
}

export function DepartmentTeamKpisView({
  department,
}: {
  department: "operation" | "finance";
}) {
  const isOperation = department === "operation";
  const [period, setPeriod] = useState<DepartmentKpiPeriod>("this_month");
  const [showInactive, setShowInactive] = useState(false);

  const bounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const { metrics, loading, isPeriodUpdating, error, refresh } = useTeamPerformanceMetrics({
    startMs: bounds.startMs,
    endMs: bounds.endMs,
    inbox: department,
    group: department,
    enabled: true,
  });

  const visibleAgents = useMemo(() => {
    const list = metrics?.agents ?? [];
    if (showInactive) return list;
    return list.filter((a) => a.isActiveAccount);
  }, [metrics?.agents, showInactive]);

  const inactiveCount = useMemo(
    () => (metrics?.agents ?? []).filter((a) => !a.isActiveAccount).length,
    [metrics?.agents]
  );

  const team = metrics?.team;
  const opTeam = team?.operationKpis;
  const finTeam = team?.financeKpis;

  const title = isOperation ? "Operations Team KPIs" : "Finance Team KPIs";
  const subtitle = isOperation
    ? "Operation Inbox response speed, task completion, billing handoff quality, and CRM activity."
    : "Payment verification turnaround SLA, Finance Inbox response speed, and CRM activity.";

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Header */}
      <header
        className="px-4 sm:px-6 py-3.5 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[16px] sm:text-[17px] font-bold tracking-tight">
              {title}
            </h1>
            {isPeriodUpdating && (
              <RefreshCw
                className="w-3.5 h-3.5 animate-spin shrink-0"
                style={{ color: "var(--text-muted)" }}
                aria-label="Updating metrics"
              />
            )}
          </div>
          <p className="text-[12px] mt-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
            {subtitle}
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

          <button
            type="button"
            onClick={() => void refresh()}
            aria-label="Refresh team KPIs"
            className="h-[32px] px-2.5 rounded-[6px] border text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPeriodUpdating ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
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
              className="px-3.5 py-1.5 rounded-[6px] border text-[12px] font-semibold cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              Retry
            </button>
          </div>
        ) : loading && !metrics ? (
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
            <div
              className="h-[280px] rounded-xl border"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            />
          </div>
        ) : (
          <>
            {/* Top 4 Department KPI Cards */}
            {isOperation ? (
              <section
                aria-label="Operations team KPI summary"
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
                      Operation Inbox reply
                    </span>
                    <MessageSquare className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                  </div>
                  <p
                    className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
                    style={getSpeedStyle(team?.medianReplyMs ?? team?.avgReplyMs)}
                  >
                    {formatResponseDuration(team?.medianReplyMs ?? team?.avgReplyMs)}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {team?.replyTurnsCount ?? 0} replies · {team?.fastReply15mPct ?? 0}% under 15m ·{" "}
                    {team?.currentlyWaitingCount ?? 0} waiting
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
                      Tasks completed
                    </span>
                    <CheckSquare className="w-4 h-4 shrink-0" style={{ color: "var(--label-green-dot)" }} />
                  </div>
                  <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                    {(opTeam?.completedTasksInPeriod ?? 0).toLocaleString()}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {opTeam?.onTimeCompletionPct !== null && opTeam?.onTimeCompletionPct !== undefined
                      ? `${opTeam.onTimeCompletionPct}% on time`
                      : "No completed tasks"}{" "}
                    · {opTeam?.openTasks ?? 0} open
                    {(opTeam?.overdueTasks ?? 0) > 0 && (
                      <span style={{ color: "var(--label-red-text)" }}>
                        {" "}
                        ({opTeam?.overdueTasks} overdue)
                      </span>
                    )}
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
                      Payment checks handed off
                    </span>
                    <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: "var(--label-teal-dot)" }} />
                  </div>
                  <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                    {(opTeam?.paymentChecksSubmitted ?? 0).toLocaleString()}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {opTeam?.cleanSubmissionRatePct !== null && opTeam?.cleanSubmissionRatePct !== undefined
                      ? `${opTeam.cleanSubmissionRatePct}% clean approval`
                      : "Awaiting review"}{" "}
                    · {opTeam?.paymentChecksPending ?? 0} pending · {opTeam?.paymentChecksFlagged ?? 0} flagged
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
                      Team active time
                    </span>
                    <Users className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                  </div>
                  <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                    {formatOnlineDuration(team?.activeMs ?? 0)}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    <span style={{ color: "var(--label-green-text)" }}>
                      {team?.onlineCount ?? 0} online
                    </span>{" "}
                    · {team?.awayCount ?? 0} away · {visibleAgents.length} staff
                  </p>
                </div>
              </section>
            ) : (
              <section
                aria-label="Finance team KPI summary"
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
                      Verification turnaround
                    </span>
                    <Timer className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                  </div>
                  <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                    {formatResponseDuration(finTeam?.medianTurnaroundMs ?? finTeam?.avgTurnaroundMs)}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    Avg {formatResponseDuration(finTeam?.avgTurnaroundMs)} ·{" "}
                    {finTeam?.pendingQueueCount ?? 0} pending
                    {finTeam?.oldestPendingAgeMs ? ` (oldest ${formatResponseDuration(finTeam.oldestPendingAgeMs)})` : ""}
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
                      Payments verified
                    </span>
                    <CreditCard className="w-4 h-4 shrink-0" style={{ color: "var(--label-green-dot)" }} />
                  </div>
                  <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                    {formatSarAmount(finTeam?.confirmedPaidSar ?? 0)}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {finTeam?.confirmedPaidCount ?? 0} confirmed · {finTeam?.flaggedNotPaidCount ?? 0} flagged ·{" "}
                    {formatSarAmount(finTeam?.pendingQueueSar ?? 0)} in queue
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
                      Finance Inbox reply
                    </span>
                    <Clock className="w-4 h-4 shrink-0" style={{ color: "var(--label-amber-dot)" }} />
                  </div>
                  <p
                    className="mt-2 text-[22px] font-bold tabular-nums leading-tight"
                    style={getSpeedStyle(team?.medianReplyMs ?? team?.avgReplyMs)}
                  >
                    {formatResponseDuration(team?.medianReplyMs ?? team?.avgReplyMs)}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {team?.replyTurnsCount ?? 0} replies · {team?.fastReply15mPct ?? 0}% under 15m ·{" "}
                    {team?.currentlyWaitingCount ?? 0} waiting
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
                      Team active time
                    </span>
                    <Users className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
                  </div>
                  <p className="mt-2 text-[22px] font-bold tabular-nums leading-tight">
                    {formatOnlineDuration(team?.activeMs ?? 0)}
                  </p>
                  <p className="mt-1 text-[11.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    <span style={{ color: "var(--label-green-text)" }}>
                      {team?.onlineCount ?? 0} online
                    </span>{" "}
                    · {team?.awayCount ?? 0} away · {visibleAgents.length} staff
                  </p>
                </div>
              </section>
            )}

            {/* Per-Member Performance Table / Mobile Cards */}
            <section
              className="rounded-xl border overflow-hidden"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
            >
              <div
                className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2"
                style={{ borderColor: "var(--border-main)" }}
              >
                <div>
                  <h2 className="text-[13.5px] font-bold">
                    {isOperation ? "Operations staff performance" : "Finance staff performance"}
                  </h2>
                  <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                    Period: {bounds.label}
                  </p>
                </div>

                {inactiveCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowInactive((prev) => !prev)}
                    className="text-[11.5px] font-semibold px-2.5 py-1 rounded-[6px] border cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={{
                      background: "var(--bg-panel)",
                      borderColor: "var(--border-main)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {showInactive ? "Hide deactivated" : `Show deactivated (${inactiveCount})`}
                  </button>
                )}
              </div>

              {visibleAgents.length === 0 ? (
                <div className="p-10 text-center text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                  No {isOperation ? "Operations" : "Finance"} team members found. Add staff under Settings → Team.
                </div>
              ) : (
                <>
                  {/* Mobile Stacked Cards (< md) */}
                  <div className="md:hidden divide-y" style={{ borderColor: "var(--border-main)" }}>
                    {visibleAgents.map((agent) => {
                      const presenceText = formatPresenceWithScreen(
                        agent.status,
                        agent.currentScreenLabel
                      );
                      return (
                        <div key={agent.userId || agent.name} className="p-4 space-y-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MemberAvatar agent={agent} />
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-semibold truncate">{agent.name}</p>
                              <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                                {presenceText}
                              </p>
                            </div>
                            <span
                              className="text-[11.5px] font-semibold tabular-nums shrink-0"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {formatOnlineDuration(agent.activeMs)}
                            </span>
                          </div>

                          {isOperation ? (
                            <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                              <div className="rounded-lg p-2.5" style={{ background: "var(--bg-panel)" }}>
                                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                  Inbox Reply (Median)
                                </p>
                                <p
                                  className="font-bold tabular-nums mt-0.5"
                                  style={getSpeedStyle(agent.medianReplyMs ?? agent.avgReplyMs)}
                                >
                                  {formatResponseDuration(agent.medianReplyMs ?? agent.avgReplyMs)}
                                </p>
                                <p className="text-[10.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                                  {agent.replyTurnsCount} replies · {agent.fastReply15mPct}% ≤15m
                                </p>
                              </div>
                              <div className="rounded-lg p-2.5" style={{ background: "var(--bg-panel)" }}>
                                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                  Tasks (Done / Open)
                                </p>
                                <p className="font-bold tabular-nums mt-0.5">
                                  {agent.operationKpis?.completedTasksInPeriod ?? 0} /{" "}
                                  {agent.operationKpis?.openTasks ?? 0}
                                </p>
                                <p className="text-[10.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                                  {agent.operationKpis?.overdueTasks ?? 0} overdue ·{" "}
                                  {agent.operationKpis?.paymentChecksSubmitted ?? 0} checks sent
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                              <div className="rounded-lg p-2.5" style={{ background: "var(--bg-panel)" }}>
                                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                  Verified (Paid / Flagged)
                                </p>
                                <p className="font-bold tabular-nums mt-0.5">
                                  {formatSarAmount(agent.financeKpis?.confirmedPaidSar ?? 0)}
                                </p>
                                <p className="text-[10.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                                  {agent.financeKpis?.confirmedPaidCount ?? 0} paid ·{" "}
                                  {agent.financeKpis?.flaggedNotPaidCount ?? 0} flagged
                                </p>
                              </div>
                              <div className="rounded-lg p-2.5" style={{ background: "var(--bg-panel)" }}>
                                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                  Turnaround / Inbox Reply
                                </p>
                                <p className="font-bold tabular-nums mt-0.5">
                                  {formatResponseDuration(agent.financeKpis?.avgTurnaroundMs)}
                                </p>
                                <p className="text-[10.5px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
                                  Inbox: {formatResponseDuration(agent.medianReplyMs ?? agent.avgReplyMs)} ({agent.replyTurnsCount})
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (md+) */}
                  <div className="hidden md:block overflow-x-auto">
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
                          <th className="py-2.5 px-4 text-start">Staff member</th>
                          {isOperation ? (
                            <>
                              <th className="py-2.5 px-3 text-end">Inbox median reply</th>
                              <th className="py-2.5 px-3 text-end">Replies (≤15m)</th>
                              <th className="py-2.5 px-3 text-end">Tasks done</th>
                              <th className="py-2.5 px-3 text-end">Open / overdue</th>
                              <th className="py-2.5 px-3 text-end">Checks handed off</th>
                            </>
                          ) : (
                            <>
                              <th className="py-2.5 px-3 text-end">Checks reviewed</th>
                              <th className="py-2.5 px-3 text-end">Confirmed SAR</th>
                              <th className="py-2.5 px-3 text-end">Avg turnaround</th>
                              <th className="py-2.5 px-3 text-end">Inbox median reply</th>
                              <th className="py-2.5 px-3 text-end">Replies (≤15m)</th>
                            </>
                          )}
                          <th className="py-2.5 px-4 text-end">CRM active time</th>
                        </tr>
                      </thead>
                      <tbody
                        className="divide-y text-[12.5px]"
                        style={{ borderColor: "var(--border-main)" }}
                      >
                        {visibleAgents.map((agent) => {
                          const presenceText = formatPresenceWithScreen(
                            agent.status,
                            agent.currentScreenLabel
                          );
                          return (
                            <tr
                              key={agent.userId || agent.name}
                              className="transition-colors hover:bg-[var(--bg-hover)]"
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <MemberAvatar agent={agent} />
                                  <div className="min-w-0">
                                    <p className="font-semibold truncate max-w-[200px]">
                                      {agent.name}
                                    </p>
                                    <p
                                      className="text-[11px] truncate max-w-[220px]"
                                      style={{ color: "var(--text-secondary)" }}
                                    >
                                      {presenceText}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              {isOperation ? (
                                <>
                                  <td
                                    className="py-3 px-3 text-end tabular-nums font-semibold"
                                    style={getSpeedStyle(agent.medianReplyMs ?? agent.avgReplyMs)}
                                  >
                                    {formatResponseDuration(agent.medianReplyMs ?? agent.avgReplyMs)}
                                  </td>
                                  <td
                                    className="py-3 px-3 text-end tabular-nums"
                                    style={{ color: "var(--text-secondary)" }}
                                  >
                                    {agent.replyTurnsCount} ({agent.fastReply15mPct}%)
                                  </td>
                                  <td className="py-3 px-3 text-end tabular-nums font-semibold">
                                    {agent.operationKpis?.completedTasksInPeriod ?? 0}
                                    {agent.operationKpis?.onTimeCompletionPct !== null &&
                                    agent.operationKpis?.onTimeCompletionPct !== undefined ? (
                                      <span
                                        className="block text-[10.5px] font-normal"
                                        style={{ color: "var(--text-secondary)" }}
                                      >
                                        {agent.operationKpis.onTimeCompletionPct}% on time
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="py-3 px-3 text-end tabular-nums">
                                    <span>{agent.operationKpis?.openTasks ?? 0}</span>
                                    {(agent.operationKpis?.overdueTasks ?? 0) > 0 && (
                                      <span
                                        className="ms-1 font-semibold"
                                        style={{ color: "var(--label-red-text)" }}
                                      >
                                        ({agent.operationKpis?.overdueTasks} overdue)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-end tabular-nums">
                                    <span>{agent.operationKpis?.paymentChecksSubmitted ?? 0}</span>
                                    {agent.operationKpis?.cleanSubmissionRatePct !== null &&
                                    agent.operationKpis?.cleanSubmissionRatePct !== undefined ? (
                                      <span
                                        className="block text-[10.5px]"
                                        style={{ color: "var(--text-secondary)" }}
                                      >
                                        {agent.operationKpis.cleanSubmissionRatePct}% clean
                                      </span>
                                    ) : null}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="py-3 px-3 text-end tabular-nums font-semibold">
                                    {agent.financeKpis?.reviewedTotal ?? 0}
                                    <span
                                      className="block text-[10.5px] font-normal"
                                      style={{ color: "var(--text-secondary)" }}
                                    >
                                      {agent.financeKpis?.confirmedPaidCount ?? 0} paid ·{" "}
                                      {agent.financeKpis?.flaggedNotPaidCount ?? 0} flagged
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-end tabular-nums font-semibold">
                                    {formatSarAmount(agent.financeKpis?.confirmedPaidSar ?? 0)}
                                  </td>
                                  <td className="py-3 px-3 text-end tabular-nums font-medium">
                                    {formatResponseDuration(agent.financeKpis?.avgTurnaroundMs)}
                                  </td>
                                  <td
                                    className="py-3 px-3 text-end tabular-nums font-semibold"
                                    style={getSpeedStyle(agent.medianReplyMs ?? agent.avgReplyMs)}
                                  >
                                    {formatResponseDuration(agent.medianReplyMs ?? agent.avgReplyMs)}
                                  </td>
                                  <td
                                    className="py-3 px-3 text-end tabular-nums"
                                    style={{ color: "var(--text-secondary)" }}
                                  >
                                    {agent.replyTurnsCount} ({agent.fastReply15mPct}%)
                                  </td>
                                </>
                              )}

                              <td className="py-3 px-4 text-end tabular-nums font-medium">
                                {formatOnlineDuration(agent.activeMs)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            {/* Team Screen Time Breakdown */}
            {team?.screens && team.screens.length > 0 && (
              <section
                className="rounded-xl border p-4 space-y-3"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[13.5px] font-bold">Time spent by screen</h2>
                  <span className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                    Total {formatOnlineDuration(team.activeMs)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {team.screens.slice(0, 6).map((sc) => {
                    const sharePct =
                      team.activeMs > 0 ? Math.round((sc.activeMs / team.activeMs) * 100) : 0;
                    return (
                      <div
                        key={sc.screen}
                        className="rounded-lg border px-3 py-2.5 space-y-1.5"
                        style={{
                          background: "var(--bg-panel)",
                          borderColor: "var(--border-main)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold truncate">{sc.label}</span>
                          <span className="tabular-nums shrink-0 font-medium">
                            {formatOnlineDuration(sc.activeMs)}{" "}
                            <span className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>
                              ({sharePct}%)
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
                              width: `${Math.max(3, sharePct)}%`,
                              background: "var(--bg-banner)",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
