"use client";

import React, { memo, useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Mail,
  MessageSquare,
  Search,
  Timer,
  TrendingUp,
  UserCheck,
  Users,
  X,
  Zap,
} from "lucide-react";
import { formatRoleLabel, useAuth } from "./AuthProvider";
import { useCRM } from "../context/CRMContext";
import { useTeamPerformanceMetrics } from "../hooks/useTeamPerformanceMetrics";
import { useOperationTasks } from "../hooks/useOperationTasks";
import { usePaymentVerifications } from "../hooks/usePaymentVerifications";
import { ScreenTimeBreakdownCard } from "./ScreenTimeBreakdownCard";
import { ScreenTimeAuditModal } from "./ScreenTimeAuditModal";
import { ResponseAuditModal, type ResponseAuditTarget } from "./ResponseAuditModal";
import { SlideOverChatDrawer, useSlideOverChatDrawer } from "./SlideOverChatDrawer";
import {
  formatOnlineDuration,
  formatPresenceWithScreen,
  formatResponseDuration,
  getPresenceStatusMeta,
  getResponseSpeedTone,
  pickHeadlineDurationMs,
  type AgentPerformanceStats,
} from "../utils/agentMetrics";
import {
  buildFinanceTimelineEvents,
  buildOperationTimelineEvents,
  filterDepartmentPayments,
  filterDepartmentTasks,
  filterDepartmentTimeline,
  formatCompactRelativeTime,
  formatCompactSar,
  formatEventTime12,
  formatSimpleDurationMs,
  groupDepartmentEventsByDay,
  type DepartmentBadgeTone,
  type DepartmentTimelineEvent,
} from "../utils/departmentTeamHelpers";
import { formatSarAmount } from "../utils/paymentVerifications";
import {
  addDays,
  formatCustomRangeSummary,
  formatDayLabel,
  formatIsoDate,
  formatRangeDayCount,
  formatRangeLabel,
  getDayEnd,
  getDayStart,
  getWeekEnd,
  getWeekStart,
  isValidIsoDate,
  normalizeCustomRange,
  parseIsoDateOrFallback,
  resolveRangeShortcut,
  type TeamDateFilterMode,
} from "../utils/teamDateRange";

const ALL_TEAM_ID = "__all__";
const TIMELINE_BATCH_SIZE = 50;

type DepartmentTab = "timeline" | "kpis" | "work" | "response";

function getBadgeToneStyle(tone?: DepartmentBadgeTone): React.CSSProperties {
  switch (tone) {
    case "green":
      return {
        background: "var(--label-green-bg)",
        color: "var(--label-green-text)",
        border: "1px solid var(--label-green-border)",
      };
    case "red":
      return {
        background: "var(--label-red-bg)",
        color: "var(--label-red-text)",
        border: "1px solid var(--label-red-border)",
      };
    case "amber":
      return {
        background: "var(--label-amber-bg)",
        color: "var(--label-amber-text)",
        border: "1px solid var(--label-amber-border)",
      };
    case "blue":
      return {
        background: "var(--label-blue-bg)",
        color: "var(--label-blue-text)",
        border: "1px solid var(--label-blue-border)",
      };
    default:
      return {
        background: "var(--bg-pill)",
        color: "var(--text-secondary)",
        border: "1px solid var(--border-input)",
      };
  }
}

const PAYMENT_METHOD_TEXT: Record<string, string> = {
  bank_transfer: "Bank Transfer",
  card_mada: "Card / Mada",
  cash: "Cash",
  tabby_tamara: "Tabby / Tamara",
  other: "Other",
};

const TimelineSkeleton = memo(function TimelineSkeleton() {
  return (
    <div className="w-full space-y-6" aria-busy="true" aria-label="Loading timeline activities">
      <div className="flex items-center gap-3">
        <div className="h-5 w-20 rounded-md animate-pulse" style={{ background: "var(--bg-pill)" }} />
        <div className="h-[1px] flex-1" style={{ background: "var(--border-main)" }} />
      </div>
      <div className="space-y-4 pl-1 sm:pl-2">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="relative pl-8 sm:pl-10">
            <div
              className="absolute left-0 top-0.5 w-[26px] sm:w-[28px] h-[26px] sm:h-[28px] rounded-full animate-pulse"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
            />
            <div
              className="p-3.5 rounded-xl space-y-2.5 animate-pulse"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="h-3.5 w-48 rounded" style={{ background: "var(--bg-pill)" }} />
                <div className="h-4 w-16 rounded" style={{ background: "var(--bg-pill)" }} />
              </div>
              <div className="h-7 w-2/3 rounded-lg" style={{ background: "var(--bg-pill)" }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

const DepartmentTimelineCard = memo(function DepartmentTimelineCard({
  ev,
  showActor,
  canSelectActor,
  onSelectActor,
  onOpenChat,
}: {
  ev: DepartmentTimelineEvent;
  showActor: boolean;
  canSelectActor: boolean;
  onSelectActor: (actorName: string) => void;
  onOpenChat: (conversationId: string) => void;
}) {
  const phraseText = showActor
    ? ev.actionPhrase
    : ev.actionPhrase.charAt(0).toUpperCase() + ev.actionPhrase.slice(1);

  let NodeIcon = Clock;
  if (ev.kind === "message_sent") NodeIcon = MessageSquare;
  else if (ev.kind === "chat_assigned") NodeIcon = UserCheck;
  else if (ev.kind === "task_completed") NodeIcon = CheckCircle2;
  else if (ev.kind === "task_created") NodeIcon = CheckSquare;
  else if (ev.kind === "payment_paid") NodeIcon = CheckCircle2;
  else if (ev.kind === "payment_flagged") NodeIcon = AlertCircle;
  else if (ev.kind === "payment_submitted") NodeIcon = CreditCard;

  return (
    <div
      className="relative pl-8 sm:pl-10 group"
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 88px" }}
    >
      {/* Vertical connecting spine */}
      <div
        className="absolute left-[13px] sm:left-[15px] top-7 bottom-[-16px] w-[1.5px] group-last:hidden"
        style={{ background: "var(--border-main)" }}
      />

      {/* Node icon pill on the spine */}
      <div
        className="absolute left-0 top-0.5 w-[26px] sm:w-[28px] h-[26px] sm:h-[28px] rounded-full flex items-center justify-center shrink-0 z-10 transition-colors"
        style={{
          background: "var(--bg-card)",
          color: "var(--text-secondary)",
          border: "1px solid var(--border-main)",
        }}
      >
        <NodeIcon className="w-3.5 h-3.5" />
      </div>

      {/* Event Main Card */}
      <div
        className="p-3.5 rounded-xl transition-all"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-main)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div className="flex items-start sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-[12px]">
            {showActor &&
              (canSelectActor ? (
                <button
                  type="button"
                  onClick={() => onSelectActor(ev.actor)}
                  className="text-[11px] font-bold px-2 py-0.5 rounded-md hover:underline cursor-pointer shrink-0"
                  style={{
                    background: "var(--bg-pill)",
                    color: "var(--text-primary)",
                    border: "1px solid var(--border-input)",
                  }}
                  title={`Filter by ${ev.actor}`}
                >
                  {ev.actor}
                </button>
              ) : (
                <span
                  className="text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0"
                  style={{
                    background: "var(--bg-pill)",
                    color: "var(--text-secondary)",
                    border: "1px solid var(--border-main)",
                  }}
                >
                  {ev.actor}
                </span>
              ))}

            <span style={{ color: "var(--text-secondary)" }}>{phraseText}</span>

            {ev.conversationId ? (
              <button
                type="button"
                onClick={() => onOpenChat(ev.conversationId!)}
                className="font-bold hover:underline cursor-pointer truncate max-w-[240px]"
                style={{ color: "var(--text-primary)" }}
              >
                {ev.subjectName}
              </button>
            ) : (
              <span className="font-bold truncate max-w-[260px]" style={{ color: "var(--text-primary)" }}>
                {ev.subjectName}
              </span>
            )}

            <span
              className="text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0"
              style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
            >
              {ev.channel}
            </span>

            {ev.badgeLabel && (
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                style={getBadgeToneStyle(ev.badgeTone)}
              >
                {ev.badgeLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className="text-[10.5px] font-mono tabular-nums whitespace-nowrap"
              style={{ color: "var(--text-muted)" }}
            >
              {formatEventTime12(ev.timestamp)}
            </span>

            {ev.conversationId && (
              <button
                type="button"
                onClick={() => onOpenChat(ev.conversationId!)}
                className="h-6 px-2 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-opacity opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                style={{
                  background: "var(--bg-pill)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                <MessageSquare className="w-2.5 h-2.5" />
                Chat
              </button>
            )}
          </div>
        </div>

        {ev.summary && (
          <p className="mt-2 text-[11.5px] font-medium tabular-nums" style={{ color: "var(--text-secondary)" }}>
            {ev.summary}
          </p>
        )}

        {ev.detail && (
          <div
            className="mt-2 px-3 py-2 rounded-lg text-[11.5px] leading-relaxed break-words"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-main)",
              color: "var(--text-primary)",
            }}
          >
            {ev.kind === "message_sent" ? `“${ev.detail}”` : ev.detail}
          </div>
        )}
      </div>
    </div>
  );
});

const DepartmentStaffSidebarRow = memo(function DepartmentStaffSidebarRow({
  agent,
  department,
  activityCount,
  isSelected,
  periodDescription,
  todayStartMs,
  onSelect,
}: {
  agent: AgentPerformanceStats;
  department: "operation" | "finance";
  activityCount: number;
  isSelected: boolean;
  periodDescription: string;
  todayStartMs: number;
  onSelect: (name: string) => void;
}) {
  const statusMeta = getPresenceStatusMeta(agent.status);
  const lastTs = Math.max(agent.lastSeenAt || 0, agent.lastActiveAt || 0);
  const lastTimeStr = formatCompactRelativeTime(lastTs, todayStartMs);
  const isOperation = department === "operation";

  const secondaryMetric = !agent.isActiveAccount
    ? `Deactivated · ${formatRoleLabel(agent.role)}`
    : isOperation
      ? `${formatRoleLabel(agent.role)} · ${agent.operationKpis?.openTasks ?? 0} open`
      : `${formatRoleLabel(agent.role)} · ${agent.financeKpis?.reviewedTotal ?? 0} verified`;

  const badgeText =
    activityCount > 0 ? `${activityCount} act` : formatOnlineDuration(agent.activeMs);

  return (
    <button
      type="button"
      onClick={() => onSelect(agent.name)}
      className={`w-full text-left flex items-center justify-between px-3 py-2.5 cursor-pointer transition-colors ${
        agent.isActiveAccount ? "" : "opacity-70"
      }`}
      style={{
        borderBottom: "1px solid var(--border-main)",
        background: isSelected ? "var(--bg-selected)" : undefined,
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0 pr-2 flex-1">
        <div className="relative shrink-0">
          <img
            src={agent.avatar || "/logo.png"}
            alt={agent.name}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = "/logo.png";
            }}
            className="w-9 h-9 rounded-xl object-cover shadow-xs"
            style={{ border: "1px solid var(--border-input)" }}
          />
          {agent.isActiveAccount && agent.status !== "offline" && (
            <span
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
              style={{
                background: statusMeta.dotVar,
                border: "2px solid var(--bg-panel)",
              }}
              title={formatPresenceWithScreen(agent.status, agent.currentScreenLabel)}
              aria-label={formatPresenceWithScreen(agent.status, agent.currentScreenLabel)}
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span
            className="block text-[12px] font-semibold leading-tight truncate"
            style={{ color: "var(--text-primary)" }}
          >
            {agent.name}
          </span>
          <span
            className="block text-[10px] truncate mt-0.5"
            style={{ color: "var(--text-secondary)" }}
          >
            {secondaryMetric}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-end justify-between shrink-0 self-stretch gap-1">
        <span
          className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded tabular-nums"
          style={{
            background: isSelected ? "var(--bg-card)" : "var(--bg-pill)",
            color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
          }}
          title={
            activityCount > 0
              ? `${activityCount} events in ${periodDescription}`
              : `${formatOnlineDuration(agent.activeMs)} active CRM time in ${periodDescription}`
          }
        >
          {badgeText}
        </span>
        {lastTs > 0 && (
          <span className="text-[9px] font-medium mt-auto" style={{ color: "var(--text-muted)" }}>
            {lastTimeStr}
          </span>
        )}
      </div>
    </button>
  );
});

export function DepartmentTeamKpisView({
  department,
}: {
  department: "operation" | "finance";
}) {
  const isOperation = department === "operation";
  const { user } = useAuth();
  const { operationConversations, financeConversations } = useCRM();

  const todayStart = useMemo(() => getDayStart(new Date()), []);
  const todayStartMs = todayStart.getTime();
  const yesterdayStart = useMemo(() => addDays(todayStart, -1), [todayStart]);
  const thisWeekStart = useMemo(() => getWeekStart(todayStart), [todayStart]);
  const lastWeekStart = useMemo(() => addDays(thisWeekStart, -7), [thisWeekStart]);
  const defaultMonthToDateRange = useMemo(
    () => resolveRangeShortcut("month_to_date", todayStart),
    [todayStart]
  );

  // Date filter state (exact parity with Admissions Team KPIs)
  const [filterMode, setFilterMode] = useState<TeamDateFilterMode>("all");
  const [currentDate, setCurrentDate] = useState<Date>(() => getDayStart(new Date()));
  const [customStartDate, setCustomStartDate] = useState<string>(defaultMonthToDateRange.startIso);
  const [customEndDate, setCustomEndDate] = useState<string>(defaultMonthToDateRange.endIso);
  const [customStartInput, setCustomStartInput] = useState<string | null>(null);
  const [customEndInput, setCustomEndInput] = useState<string | null>(null);

  // Navigation, selection & search state
  const [selectedStaffKey, setSelectedStaffKey] = useState<string>(ALL_TEAM_ID);
  const [mainTab, setMainTab] = useState<DepartmentTab>("timeline");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [staffSearch, setStaffSearch] = useState<string>("");
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState<string>("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "pending" | "paid" | "not_paid">("all");
  const [visibleTimelineCount, setVisibleTimelineCount] = useState<number>(TIMELINE_BATCH_SIZE);
  const [mobileStaffOpen, setMobileStaffOpen] = useState<boolean>(false);

  // Audit modals & chat drawer
  const [responseAuditTarget, setResponseAuditTarget] = useState<ResponseAuditTarget | null>(null);
  const [screenAuditTarget, setScreenAuditTarget] = useState<{ agentName?: string } | null>(null);
  const {
    chatId: drawerChatId,
    showDetails: drawerShowDetails,
    setShowDetails: setDrawerShowDetails,
    isClosing: drawerIsClosing,
    panelRef: drawerPanelRef,
    open: openDrawerChat,
    close: closeDrawerChat,
    handleAnimationEnd: handleDrawerAnimationEnd,
  } = useSlideOverChatDrawer();

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const deferredSearch = useDeferredValue(searchQuery);
  const deferredStaffSearch = useDeferredValue(staffSearch);

  // Date bounds calculation
  const dayStart = useMemo(() => getDayStart(currentDate), [currentDate]);
  const dayEnd = useMemo(() => getDayEnd(currentDate), [currentDate]);
  const weekStart = useMemo(() => getWeekStart(currentDate), [currentDate]);
  const weekEnd = useMemo(() => getWeekEnd(weekStart), [weekStart]);
  const normalizedCustomRange = useMemo(
    () => normalizeCustomRange(customStartDate, customEndDate, todayStart),
    [customStartDate, customEndDate, todayStart]
  );

  const isToday = filterMode === "day" && dayStart.getTime() === todayStartMs;
  const isYesterday = filterMode === "day" && dayStart.getTime() === yesterdayStart.getTime();
  const isThisWeek = filterMode === "week" && weekStart.getTime() === thisWeekStart.getTime();
  const isLastWeek = filterMode === "week" && weekStart.getTime() === lastWeekStart.getTime();

  const periodStartMs = useMemo(() => {
    if (filterMode === "day") return dayStart.getTime();
    if (filterMode === "week") return weekStart.getTime();
    if (filterMode === "range") return normalizedCustomRange.startMs;
    return 0;
  }, [filterMode, dayStart, weekStart, normalizedCustomRange.startMs]);

  const periodEndMs = useMemo(() => {
    if (filterMode === "day") return dayEnd.getTime();
    if (filterMode === "week") return weekEnd.getTime();
    if (filterMode === "range") return normalizedCustomRange.endMs;
    return 0;
  }, [filterMode, dayEnd, weekEnd, normalizedCustomRange.endMs]);

  const rangeDayCount = normalizedCustomRange.dayCount;
  const rangeDayCountLabel = formatRangeDayCount(rangeDayCount);

  const periodDescription = useMemo(() => {
    if (filterMode === "all") return "All Time";
    if (filterMode === "day") {
      if (isToday) return "Today";
      if (isYesterday) return "Yesterday";
      return formatDayLabel(dayStart);
    }
    if (filterMode === "week") {
      if (isThisWeek) return "This Week";
      if (isLastWeek) return "Last Week";
      return formatRangeLabel(weekStart, weekEnd);
    }
    return formatCustomRangeSummary(normalizedCustomRange.startDate, normalizedCustomRange.endDate);
  }, [
    filterMode,
    isToday,
    isYesterday,
    isThisWeek,
    isLastWeek,
    dayStart,
    weekStart,
    weekEnd,
    normalizedCustomRange,
  ]);

  // Period handlers
  const resetTimelineWindow = useCallback(() => {
    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
  }, []);

  const goAllTime = useCallback(() => {
    setFilterMode("all");
    resetTimelineWindow();
  }, [resetTimelineWindow]);

  const goToday = useCallback(() => {
    setCurrentDate(todayStart);
    setFilterMode("day");
    resetTimelineWindow();
  }, [todayStart, resetTimelineWindow]);

  const goYesterday = useCallback(() => {
    setCurrentDate(yesterdayStart);
    setFilterMode("day");
    resetTimelineWindow();
  }, [yesterdayStart, resetTimelineWindow]);

  const goThisWeek = useCallback(() => {
    setCurrentDate(thisWeekStart);
    setFilterMode("week");
    resetTimelineWindow();
  }, [thisWeekStart, resetTimelineWindow]);

  const goLastWeek = useCallback(() => {
    setCurrentDate(lastWeekStart);
    setFilterMode("week");
    resetTimelineWindow();
  }, [lastWeekStart, resetTimelineWindow]);

  const goCustomRange = useCallback(() => {
    setFilterMode("range");
    resetTimelineWindow();
  }, [resetTimelineWindow]);

  const stepPeriod = useCallback(
    (delta: number) => {
      setCurrentDate((prev) => addDays(prev, filterMode === "day" ? delta : delta * 7));
      resetTimelineWindow();
    },
    [filterMode, resetTimelineWindow]
  );

  const handleCustomStartChange = useCallback(
    (raw: string) => {
      setCustomStartInput(raw);
      if (isValidIsoDate(raw)) {
        setCustomStartDate(raw);
        if (raw > customEndDate) setCustomEndDate(raw);
        resetTimelineWindow();
      }
    },
    [customEndDate, resetTimelineWindow]
  );

  const handleCustomEndChange = useCallback(
    (raw: string) => {
      setCustomEndInput(raw);
      if (isValidIsoDate(raw)) {
        setCustomEndDate(raw);
        if (raw < customStartDate) setCustomStartDate(raw);
        resetTimelineWindow();
      }
    },
    [customStartDate, resetTimelineWindow]
  );

  // Data hooks (strict isolation: Operations never loads payments; Finance never loads tasks)
  const {
    metrics,
    loading: metricsLoading,
    isPeriodUpdating,
    error: metricsError,
    unsupported: perfUnsupported,
    refresh: refreshMetrics,
  } = useTeamPerformanceMetrics({
    startMs: periodStartMs,
    endMs: periodEndMs,
    inbox: department,
    group: department,
    enabled: Boolean(user),
  });

  const { allItems: operationTasks, loading: tasksLoading } = useOperationTasks({
    enabled: isOperation && Boolean(user),
  });

  const { items: paymentRequests, loading: paymentsLoading } = usePaymentVerifications({
    enabled: !isOperation && Boolean(user),
  });

  // Department staff list & selected staff resolution
  const allAgents = useMemo(() => metrics?.agents ?? [], [metrics?.agents]);
  const activeAgents = useMemo(
    () => allAgents.filter((a) => a.isActiveAccount),
    [allAgents]
  );
  const deactivatedAgents = useMemo(
    () => allAgents.filter((a) => !a.isActiveAccount),
    [allAgents]
  );

  const agentsByLower = useMemo(() => {
    const map = new Map<string, AgentPerformanceStats>();
    for (const a of allAgents) {
      map.set(a.name.trim().toLowerCase(), a);
    }
    return map;
  }, [allAgents]);

  const isAllTeam = selectedStaffKey === ALL_TEAM_ID;
  const selectedAgent: AgentPerformanceStats | null = useMemo(() => {
    if (isAllTeam) return null;
    return agentsByLower.get(selectedStaffKey.trim().toLowerCase()) ?? null;
  }, [agentsByLower, isAllTeam, selectedStaffKey]);

  const effectiveIsAllTeam = isAllTeam || !selectedAgent;

  // Department conversations & timeline events
  const departmentConversations = isOperation ? operationConversations : financeConversations;

  const allTimelineEvents = useMemo(() => {
    if (isOperation) {
      return buildOperationTimelineEvents({
        conversations: departmentConversations,
        tasks: operationTasks,
        startMs: periodStartMs,
        endMs: periodEndMs,
      });
    }
    return buildFinanceTimelineEvents({
      conversations: departmentConversations,
      payments: paymentRequests,
      startMs: periodStartMs,
      endMs: periodEndMs,
    });
  }, [
    isOperation,
    departmentConversations,
    operationTasks,
    paymentRequests,
    periodStartMs,
    periodEndMs,
  ]);

  const activityCountByAgentLower = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of allTimelineEvents) {
      const lower = ev.actor.trim().toLowerCase();
      counts.set(lower, (counts.get(lower) ?? 0) + 1);
    }
    return counts;
  }, [allTimelineEvents]);

  const scopedTimelineEvents = useMemo(
    () =>
      filterDepartmentTimeline({
        events: allTimelineEvents,
        selectedAgentName: effectiveIsAllTeam ? null : selectedAgent?.name,
        selectedAgentId: effectiveIsAllTeam ? null : selectedAgent?.userId,
        searchQuery: deferredSearch,
      }),
    [allTimelineEvents, effectiveIsAllTeam, selectedAgent, deferredSearch]
  );

  const displayedTimelineEvents = useMemo(
    () => scopedTimelineEvents.slice(0, visibleTimelineCount),
    [scopedTimelineEvents, visibleTimelineCount]
  );
  const hasMoreTimeline = scopedTimelineEvents.length > visibleTimelineCount;

  const groupedTimeline = useMemo(
    () => groupDepartmentEventsByDay(displayedTimelineEvents, todayStartMs),
    [displayedTimelineEvents, todayStartMs]
  );

  // Department work items (Tasks for Operations, Payments for Finance)
  const filteredTasks = useMemo(
    () =>
      isOperation
        ? filterDepartmentTasks({
            tasks: operationTasks,
            selectedAgentName: effectiveIsAllTeam ? null : selectedAgent?.name,
            selectedAgentId: effectiveIsAllTeam ? null : selectedAgent?.userId,
            assigneeFilter: effectiveIsAllTeam ? taskAssigneeFilter : "all",
            startMs: periodStartMs,
            endMs: periodEndMs,
            searchQuery: deferredSearch,
          })
        : [],
    [
      isOperation,
      operationTasks,
      effectiveIsAllTeam,
      selectedAgent,
      taskAssigneeFilter,
      periodStartMs,
      periodEndMs,
      deferredSearch,
    ]
  );

  const filteredPayments = useMemo(
    () =>
      !isOperation
        ? filterDepartmentPayments({
            payments: paymentRequests,
            selectedAgentName: effectiveIsAllTeam ? null : selectedAgent?.name,
            selectedAgentId: effectiveIsAllTeam ? null : selectedAgent?.userId,
            statusFilter: paymentStatusFilter,
            startMs: periodStartMs,
            endMs: periodEndMs,
            searchQuery: deferredSearch,
          })
        : [],
    [
      isOperation,
      paymentRequests,
      effectiveIsAllTeam,
      selectedAgent,
      paymentStatusFilter,
      periodStartMs,
      periodEndMs,
      deferredSearch,
    ]
  );

  const taskAssigneeOptions = useMemo(() => {
    if (!isOperation) return [];
    const counts = new Map<string, number>();
    for (const t of operationTasks) {
      const name = (t.assignee?.name || "").trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [isOperation, operationTasks]);

  // Filtered staff list for right sidebar
  const filteredSidebarStaff = useMemo(() => {
    const q = deferredStaffSearch.trim().toLowerCase();
    const filterFn = (a: AgentPerformanceStats) =>
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      formatRoleLabel(a.role).toLowerCase().includes(q);
    return {
      active: activeAgents.filter(filterFn),
      deactivated: deactivatedAgents.filter(filterFn),
    };
  }, [activeAgents, deactivatedAgents, deferredStaffSearch]);

  // Team aggregate header helpers
  const team = metrics?.team;
  const opScope = effectiveIsAllTeam ? team?.operationKpis : selectedAgent?.operationKpis;
  const finScope = effectiveIsAllTeam ? team?.financeKpis : selectedAgent?.financeKpis;
  const respScope = effectiveIsAllTeam ? team : selectedAgent;

  const teamLastActiveAt = useMemo(() => {
    let maxTs = allTimelineEvents[0]?.timestamp ?? 0;
    for (const a of allAgents) {
      if (a.lastSeenAt > maxTs) maxTs = a.lastSeenAt;
      if (a.lastActiveAt > maxTs) maxTs = a.lastActiveAt;
    }
    return maxTs;
  }, [allAgents, allTimelineEvents]);

  const activeStaffInPeriodCount = useMemo(() => {
    let count = 0;
    for (const a of activeAgents) {
      const hasActivity =
        a.activeMs > 0 ||
        a.replyTurnsCount > 0 ||
        (activityCountByAgentLower.get(a.name.trim().toLowerCase()) ?? 0) > 0;
      if (hasActivity) count += 1;
    }
    return count;
  }, [activeAgents, activityCountByAgentLower]);

  // Headline badges for top-right tabs
  const kpiTabBadge = useMemo(() => {
    if (isOperation) {
      if (opScope?.onTimeCompletionPct !== null && opScope?.onTimeCompletionPct !== undefined) {
        return `${opScope.onTimeCompletionPct}%`;
      }
      return String(opScope?.completedTasksInPeriod ?? 0);
    }
    return formatCompactSar(finScope?.confirmedPaidSar ?? 0);
  }, [isOperation, opScope, finScope]);

  const responseTabBadge = useMemo(() => {
    const replyMs = pickHeadlineDurationMs(respScope?.medianReplyMs, respScope?.avgReplyMs);
    if (!perfUnsupported && replyMs !== null) {
      return formatResponseDuration(replyMs);
    }
    if (!perfUnsupported && respScope && respScope.activeMs > 0) {
      return formatOnlineDuration(respScope.activeMs);
    }
    return null;
  }, [perfUnsupported, respScope]);

  const handleSelectStaff = useCallback((name: string) => {
    setSelectedStaffKey(name);
    setMobileStaffOpen(false);
    setTaskAssigneeFilter("all");
    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, []);

  const handleOpenChat = useCallback(
    (conversationId: string) => {
      setMobileStaffOpen(false);
      openDrawerChat(conversationId);
    },
    [openDrawerChat]
  );

  const deptInboxTitle = isOperation ? "Operation Inbox" : "Finance Inbox";
  const deptShortLabel = isOperation ? "Operations" : "Finance";
  const scopedAgentArg = effectiveIsAllTeam ? undefined : selectedAgent?.name;
  const workCount = isOperation ? filteredTasks.length : filteredPayments.length;
  const isInitialLoading = metricsLoading && !metrics && (isOperation ? tasksLoading : paymentsLoading);

  return (
    <div
      className="flex h-full min-h-0 overflow-hidden relative"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* ── MAIN PAGE (LEFT / CENTER): Profile Card, Tabs, Sticky Filters & Content ── */}
      <div
        ref={scrollContainerRef}
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto mobile-dock-pad"
        style={{ background: "var(--bg-page)", color: "var(--text-primary)", WebkitOverflowScrolling: "touch" }}
      >
        {/* ── Top Container: Outside Top-Right Tabs + Profile Card ── */}
        <div className="px-5 sm:px-7 lg:px-8 pt-4 sm:pt-5 shrink-0 space-y-3">
          {/* ── TOP-RIGHT NAVIGATION TABS (Outside the profile container) ── */}
          <div className="flex justify-end">
            <div
              role="tablist"
              aria-label={`${deptShortLabel} Team KPI views`}
              className="flex items-center gap-0.5 p-1 rounded-xl overflow-x-auto max-w-full"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-input)",
                WebkitOverflowScrolling: "touch",
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={mainTab === "timeline"}
                onClick={() => setMainTab("timeline")}
                className="min-h-[34px] sm:h-[30px] px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={
                  mainTab === "timeline"
                    ? { background: "var(--bg-pill)", color: "var(--text-primary)", border: "1px solid var(--border-main)" }
                    : { background: "transparent", color: "var(--text-secondary)", border: "1px solid transparent" }
                }
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Timeline</span>
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                  style={{
                    background: mainTab === "timeline" ? "var(--bg-card)" : "transparent",
                    color: mainTab === "timeline" ? "var(--text-primary)" : "var(--text-secondary)",
                    border: mainTab === "timeline" ? "1px solid var(--border-input)" : "none",
                  }}
                >
                  {scopedTimelineEvents.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mainTab === "kpis"}
                onClick={() => setMainTab("kpis")}
                className="min-h-[34px] sm:h-[30px] px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={
                  mainTab === "kpis"
                    ? { background: "var(--bg-pill)", color: "var(--text-primary)", border: "1px solid var(--border-main)" }
                    : { background: "transparent", color: "var(--text-secondary)", border: "1px solid transparent" }
                }
              >
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>{isOperation ? "Operations KPIs" : "Finance KPIs"}</span>
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                  style={{
                    background: mainTab === "kpis" ? "var(--bg-card)" : "transparent",
                    color: mainTab === "kpis" ? "var(--text-primary)" : "var(--text-secondary)",
                    border: mainTab === "kpis" ? "1px solid var(--border-input)" : "none",
                  }}
                >
                  {kpiTabBadge}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mainTab === "work"}
                onClick={() => setMainTab("work")}
                className="min-h-[34px] sm:h-[30px] px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={
                  mainTab === "work"
                    ? { background: "var(--bg-pill)", color: "var(--text-primary)", border: "1px solid var(--border-main)" }
                    : { background: "transparent", color: "var(--text-secondary)", border: "1px solid transparent" }
                }
              >
                {isOperation ? (
                  <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{isOperation ? "Tasks" : "Payments"}</span>
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                  style={{
                    background: mainTab === "work" ? "var(--bg-card)" : "transparent",
                    color: mainTab === "work" ? "var(--text-primary)" : "var(--text-secondary)",
                    border: mainTab === "work" ? "1px solid var(--border-input)" : "none",
                  }}
                >
                  {workCount}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mainTab === "response"}
                onClick={() => setMainTab("response")}
                className="min-h-[34px] sm:h-[30px] px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={
                  mainTab === "response"
                    ? { background: "var(--bg-pill)", color: "var(--text-primary)", border: "1px solid var(--border-main)" }
                    : { background: "transparent", color: "var(--text-secondary)", border: "1px solid transparent" }
                }
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>Response Time</span>
                {responseTabBadge && (
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                    style={{
                      background: mainTab === "response" ? "var(--bg-card)" : "transparent",
                      color: mainTab === "response" ? "var(--text-primary)" : "var(--text-secondary)",
                      border: mainTab === "response" ? "1px solid var(--border-input)" : "none",
                    }}
                  >
                    {responseTabBadge}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* ── DEPARTMENT / STAFF PROFILE CARD ── */}
          <div
            className="w-full rounded-2xl p-5 sm:p-6 transition-all"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-main)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4 sm:gap-5 min-w-0 flex-1">
                {/* Team Logo or Selected Staff Photo */}
                <div className="shrink-0">
                  <img
                    src={effectiveIsAllTeam ? "/logo.png" : selectedAgent?.avatar || "/logo.png"}
                    alt={effectiveIsAllTeam ? "Tchaikovsky School" : selectedAgent?.name || deptInboxTitle}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/logo.png";
                    }}
                    className="w-16 h-16 sm:w-[80px] sm:h-[80px] md:w-[88px] md:h-[88px] rounded-2xl object-cover shrink-0 shadow-xs"
                    style={{ border: "1px solid var(--border-main)" }}
                  />
                </div>

                {/* Identity & Summary */}
                <div className="min-w-0 flex-1 flex flex-col justify-center gap-1 sm:gap-1.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1
                      className="text-[20px] sm:text-[23px] font-bold tracking-tight leading-tight"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {effectiveIsAllTeam ? deptInboxTitle : selectedAgent?.name}
                    </h1>

                    {!effectiveIsAllTeam && selectedAgent && !selectedAgent.isActiveAccount && (
                      <span
                        className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-secondary)",
                          border: "1px solid var(--border-input)",
                        }}
                      >
                        Deactivated
                      </span>
                    )}

                    {!effectiveIsAllTeam && selectedAgent && selectedAgent.isActiveAccount && (() => {
                      const statusMeta = getPresenceStatusMeta(selectedAgent.status);
                      return (
                        <span
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                          style={{
                            background: statusMeta.bgVar,
                            color: statusMeta.textVar,
                            border: `1px solid ${statusMeta.borderVar}`,
                          }}
                        >
                          {selectedAgent.status !== "offline" && (
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ background: statusMeta.dotVar }}
                            />
                          )}
                          {formatPresenceWithScreen(
                            selectedAgent.status,
                            selectedAgent.currentScreenLabel
                          )}
                        </span>
                      );
                    })()}
                  </div>

                  {effectiveIsAllTeam ? (
                    <p
                      className="text-[13px] font-medium leading-none"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {deptShortLabel} · {activeAgents.length} staff
                      {(team?.onlineCount ?? 0) > 0 && <span> · {team?.onlineCount} online</span>}
                    </p>
                  ) : (
                    selectedAgent && (
                      <p
                        className="text-[13px] font-medium leading-none"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {formatRoleLabel(selectedAgent.role)}
                      </p>
                    )
                  )}

                  <div
                    className="flex items-center gap-2.5 text-[12px] flex-wrap mt-0.5"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {effectiveIsAllTeam ? (
                      <>
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
                          <span>
                            {activeStaffInPeriodCount} active in {periodDescription}
                          </span>
                        </span>
                        <span style={{ color: "var(--border-input)" }}>•</span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
                          <span>
                            {teamLastActiveAt > 0
                              ? `Last active ${formatCompactRelativeTime(teamLastActiveAt, todayStartMs)}`
                              : "No recent activity"}
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        {selectedAgent?.email && (
                          <a
                            href={`mailto:${selectedAgent.email}`}
                            className="inline-flex items-center gap-1.5 hover:underline truncate"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
                            <span className="truncate">{selectedAgent.email}</span>
                          </a>
                        )}
                        {selectedAgent?.email && (
                          <span style={{ color: "var(--border-input)" }}>•</span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
                          <span>
                            {(() => {
                              const ts = Math.max(
                                selectedAgent?.lastSeenAt || 0,
                                selectedAgent?.lastActiveAt || 0
                              );
                              return ts > 0
                                ? `Last seen ${formatCompactRelativeTime(ts, todayStartMs)}`
                                : "No recent activity";
                            })()}
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Mobile Staff drawer button */}
              <button
                type="button"
                onClick={() => setMobileStaffOpen(true)}
                className="md:hidden self-start min-h-[38px] px-3 text-[11px] font-semibold rounded-[8px] flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{
                  background: "var(--bg-pill)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                <Users className="w-3.5 h-3.5" />
                Staff ({allAgents.length})
              </button>
            </div>
          </div>
        </div>

        {/* ── STICKY DATE FILTER & SEARCH BAR (Exact Admissions Team KPIs design) ── */}
        <div
          className="sticky top-0 z-20 px-5 sm:px-7 lg:px-8 py-3 flex flex-wrap items-center gap-2 shrink-0"
          style={{
            background: "var(--bg-page)",
            borderBottom: "1px solid var(--border-main)",
          }}
        >
          {/* Quick Date Presets */}
          <div
            className="flex items-center gap-0.5 p-1 rounded-xl flex-wrap shrink-0"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border-input)" }}
          >
            {[
              { id: "all", label: "All Time", active: filterMode === "all", onClick: goAllTime },
              { id: "today", label: "Today", active: isToday, onClick: goToday },
              { id: "yesterday", label: "Yesterday", active: isYesterday, onClick: goYesterday },
              { id: "this_week", label: "This Week", active: isThisWeek, onClick: goThisWeek },
              { id: "last_week", label: "Last Week", active: isLastWeek, onClick: goLastWeek },
              { id: "range", label: "Custom", active: filterMode === "range", onClick: goCustomRange },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={preset.onClick}
                className={`min-h-[36px] sm:min-h-0 sm:h-[26px] px-2.5 sm:px-2 text-xs sm:text-[11px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] ${
                  preset.active ? "text-white" : ""
                }`}
                style={
                  preset.active
                    ? { background: "var(--bg-banner)" }
                    : { background: "transparent", color: "var(--text-secondary)" }
                }
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Unified White Custom Date Range OR Day/Week Stepper */}
          {filterMode === "range" ? (
            <div
              className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:h-[36px] px-2.5 py-1.5 sm:py-0 rounded-xl w-full sm:w-auto shrink-0"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <input
                type="date"
                value={customStartInput ?? normalizedCustomRange.startIso}
                onChange={(e) => handleCustomStartChange(e.target.value)}
                onBlur={() => setCustomStartInput(null)}
                className="flex-1 sm:flex-initial min-w-0 min-h-[40px] sm:min-h-0 sm:h-[28px] text-base sm:text-[11px] font-medium bg-transparent border-0 px-0.5 rounded-md outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{ color: "var(--text-primary)" }}
                aria-label="Start date"
                title="Range start date"
              />
              <ArrowRight className="w-3 h-3 shrink-0" style={{ color: "var(--text-muted)" }} />
              <input
                type="date"
                value={customEndInput ?? normalizedCustomRange.endIso}
                min={normalizedCustomRange.startIso}
                onChange={(e) => handleCustomEndChange(e.target.value)}
                onBlur={() => setCustomEndInput(null)}
                className="flex-1 sm:flex-initial min-w-0 min-h-[40px] sm:min-h-0 sm:h-[28px] text-base sm:text-[11px] font-medium bg-transparent border-0 px-0.5 rounded-md outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{ color: "var(--text-primary)" }}
                aria-label="End date"
                title="Range end date"
              />
              <span
                className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 whitespace-nowrap"
                style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
                title={rangeDayCountLabel}
              >
                {rangeDayCount}d
              </span>
            </div>
          ) : filterMode !== "all" ? (
            <div
              className="flex flex-wrap sm:flex-nowrap items-center gap-1 sm:h-[36px] px-1.5 py-1 sm:py-0 rounded-xl w-full sm:w-auto shrink-0"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <button
                type="button"
                onClick={() => stepPeriod(-1)}
                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 sm:h-[26px] sm:w-[26px] flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{ color: "var(--text-secondary)" }}
                title={filterMode === "day" ? "Previous Day" : "Previous Week"}
                aria-label={filterMode === "day" ? "Previous Day" : "Previous Week"}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <div
                className="px-1.5 flex items-center gap-1.5 text-xs sm:text-[11px] font-semibold"
                style={{ color: "var(--text-primary)" }}
                title={periodDescription}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-secondary)" }} />
                <span className="whitespace-nowrap">
                  {filterMode === "day"
                    ? formatDayLabel(dayStart)
                    : formatRangeLabel(weekStart, weekEnd)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => stepPeriod(1)}
                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 sm:h-[26px] sm:w-[26px] flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{ color: "var(--text-secondary)" }}
                title={filterMode === "day" ? "Next Day" : "Next Week"}
                aria-label={filterMode === "day" ? "Next Day" : "Next Week"}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <span
                className="hidden sm:block h-4 w-px mx-0.5 shrink-0"
                style={{ background: "var(--border-main)" }}
                aria-hidden="true"
              />

              <input
                type="date"
                value={formatIsoDate(currentDate)}
                onChange={(e) => {
                  if (e.target.value) {
                    setCurrentDate(parseIsoDateOrFallback(e.target.value, todayStart));
                    resetTimelineWindow();
                  }
                }}
                className="min-h-[36px] sm:min-h-0 sm:h-[28px] text-base sm:text-[11px] font-medium bg-transparent border-0 px-1 rounded-md outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{ color: "var(--text-primary)" }}
                title={filterMode === "day" ? "Jump to date" : "Jump to week containing date"}
                aria-label="Pick date"
              />
            </div>
          ) : null}

          {/* Secondary Filter on Tasks / Payments tab */}
          {mainTab === "work" && isOperation && effectiveIsAllTeam && taskAssigneeOptions.length > 0 && (
            <select
              value={taskAssigneeFilter}
              onChange={(e) => setTaskAssigneeFilter(e.target.value)}
              aria-label="Filter tasks by assignee"
              className="h-[40px] sm:h-[36px] px-2.5 text-base sm:text-[11px] font-medium rounded-xl outline-none cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
              style={{
                background: taskAssigneeFilter !== "all" ? "var(--bg-selected)" : "var(--bg-card)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <option value="all">All staff ({operationTasks.length})</option>
              {taskAssigneeOptions.map((opt) => (
                <option key={opt.name} value={opt.name}>
                  {opt.name} ({opt.count})
                </option>
              ))}
            </select>
          )}

          {mainTab === "work" && !isOperation && (
            <select
              value={paymentStatusFilter}
              onChange={(e) =>
                setPaymentStatusFilter(e.target.value as "all" | "pending" | "paid" | "not_paid")
              }
              aria-label="Filter payments by status"
              className="h-[40px] sm:h-[36px] px-2.5 text-base sm:text-[11px] font-medium rounded-xl outline-none cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
              style={{
                background: paymentStatusFilter !== "all" ? "var(--bg-selected)" : "var(--bg-card)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="paid">Confirmed Paid</option>
              <option value="not_paid">Flagged Not Paid</option>
            </select>
          )}

          {/* Search bar directly beside filter */}
          {(mainTab === "timeline" || mainTab === "work") && (
            <div className="relative w-full sm:flex-1 sm:min-w-[145px] sm:max-w-[240px] max-w-full min-w-0">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
                }}
                placeholder={
                  mainTab === "timeline"
                    ? effectiveIsAllTeam
                      ? "Search event, student, staff..."
                      : "Search event, student..."
                    : isOperation
                      ? "Search task, student, campus..."
                      : "Search student, campus, ref..."
                }
                aria-label="Search department activities"
                className="w-full h-[40px] sm:h-[36px] pl-9 pr-8 text-base sm:text-[12px] rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-card)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer hover:opacity-75"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── MAIN TAB CONTENT BODY ── */}
        <div className="flex-1 px-5 sm:px-7 lg:px-8 py-6">
          {metricsError && !metrics && !metricsLoading && (
            <div
              className="mb-5 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
            >
              <div className="flex items-center gap-2.5 text-[12.5px]">
                <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--label-red-dot)" }} />
                <span>{metricsError}</span>
              </div>
              <button
                type="button"
                onClick={() => void refreshMetrics()}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer"
                style={{
                  background: "var(--bg-pill)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                Retry
              </button>
            </div>
          )}

          {isInitialLoading ? (
            <TimelineSkeleton />
          ) : mainTab === "timeline" ? (
            /* ── TAB 1: TIMELINE STREAM ── */
            groupedTimeline.length === 0 ? (
              <div
                className="w-full rounded-2xl p-12 text-center"
                style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
              >
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3"
                  style={{ background: "var(--bg-pill)", color: "var(--text-muted)" }}
                >
                  <Clock className="w-5 h-5" />
                </div>
                <p className="text-[14px] font-bold" style={{ color: "var(--text-primary)" }}>
                  No activities recorded
                </p>
                <p className="text-[12px] mt-1" style={{ color: "var(--text-secondary)" }}>
                  No actions recorded for{" "}
                  {effectiveIsAllTeam ? `the ${deptShortLabel} team` : selectedAgent?.name} in{" "}
                  {periodDescription}.
                </p>
                <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                  {filterMode !== "all" && (
                    <button
                      type="button"
                      onClick={goAllTime}
                      className="text-[11px] font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                      style={{
                        background: "var(--bg-pill)",
                        border: "1px solid var(--border-input)",
                        color: "var(--text-primary)",
                      }}
                    >
                      View All Time
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMainTab("kpis")}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    style={{
                      background: "var(--bg-pill)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    View {isOperation ? "Operations KPIs" : "Finance KPIs"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="w-full space-y-8">
                {groupedTimeline.map((group) => (
                  <div key={group.dateKey}>
                    <div className="flex items-center gap-3 mb-5">
                      <span
                        className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-primary)",
                          border: "1px solid var(--border-input)",
                        }}
                      >
                        {group.label}
                      </span>
                      <div className="h-[1px] flex-1" style={{ background: "var(--border-main)" }} />
                      <span className="text-[10px] font-medium" style={{ color: "var(--text-muted)" }}>
                        {group.items.length} {group.items.length === 1 ? "event" : "events"}
                      </span>
                    </div>

                    <div className="space-y-4 pl-1 sm:pl-2">
                      {group.items.map((ev) => (
                        <DepartmentTimelineCard
                          key={ev.id}
                          ev={ev}
                          showActor={effectiveIsAllTeam}
                          canSelectActor={agentsByLower.has(ev.actor.trim().toLowerCase())}
                          onSelectActor={handleSelectStaff}
                          onOpenChat={handleOpenChat}
                        />
                      ))}
                    </div>
                  </div>
                ))}

                <div
                  className="pt-2 pb-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span>
                    Showing {displayedTimelineEvents.length} of {scopedTimelineEvents.length}{" "}
                    {scopedTimelineEvents.length === 1 ? "event" : "events"}
                  </span>
                  {hasMoreTimeline && (
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleTimelineCount((prev) =>
                          Math.min(prev + TIMELINE_BATCH_SIZE, scopedTimelineEvents.length)
                        )
                      }
                      className="h-8 px-3.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                      style={{
                        background: "var(--bg-card)",
                        border: "1px solid var(--border-input)",
                        color: "var(--text-primary)",
                      }}
                    >
                      Show{" "}
                      {Math.min(
                        TIMELINE_BATCH_SIZE,
                        scopedTimelineEvents.length - visibleTimelineCount
                      )}{" "}
                      more ({scopedTimelineEvents.length - visibleTimelineCount} remaining)
                    </button>
                  )}
                </div>
              </div>
            )
          ) : mainTab === "kpis" ? (
            /* ── TAB 2: DEPARTMENT KPIS & STAFF COMPARISON ── */
            <div
              className={`w-full space-y-5 transition-opacity duration-150 ${
                isPeriodUpdating ? "opacity-70" : "opacity-100"
              }`}
              aria-busy={isPeriodUpdating}
            >
              {/* 4 Clean Minimal KPI Cards (Admissions card styling) */}
              {isOperation ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                  <button
                    type="button"
                    disabled={perfUnsupported}
                    onClick={() => setResponseAuditTarget({ kind: "all", agentName: scopedAgentArg })}
                    className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">Inbox Reply</span>
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {formatResponseDuration(
                          pickHeadlineDurationMs(respScope?.medianReplyMs, respScope?.avgReplyMs)
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {respScope?.replyTurnsCount ?? 0} replies · {respScope?.fastReply15mPct ?? 0}% ≤15m
                      </p>
                      {!perfUnsupported && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                          Audit <ChevronRight className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMainTab("work")}
                    className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">Tasks Completed</span>
                        <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {(opScope?.completedTasksInPeriod ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {opScope?.onTimeCompletionPct !== null && opScope?.onTimeCompletionPct !== undefined
                          ? `${opScope.onTimeCompletionPct}% on time`
                          : "No completed"}{" "}
                        · {opScope?.openTasks ?? 0} open
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                        Tasks <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>

                  <div
                    className="p-4 rounded-xl text-left w-full shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">Checks Handed Off</span>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {(opScope?.paymentChecksSubmitted ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <p className="text-[11px] truncate mt-2 tabular-nums" style={{ color: "var(--text-secondary)" }}>
                      {opScope?.cleanSubmissionRatePct !== null && opScope?.cleanSubmissionRatePct !== undefined
                        ? `${opScope.cleanSubmissionRatePct}% clean`
                        : "Awaiting review"}{" "}
                      · {opScope?.paymentChecksPending ?? 0} pending · {opScope?.paymentChecksFlagged ?? 0} flagged
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={perfUnsupported}
                    onClick={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                    className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">CRM Active Time</span>
                        <Activity className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {formatOnlineDuration(respScope?.activeMs ?? 0)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {effectiveIsAllTeam
                          ? `${team?.onlineCount ?? 0} online · ${activeAgents.length} staff`
                          : `${formatOnlineDuration(selectedAgent?.connectedMs ?? 0)} open`}
                      </p>
                      {!perfUnsupported && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                          Screens <ChevronRight className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                  <button
                    type="button"
                    onClick={() => setMainTab("work")}
                    className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">Turnaround SLA</span>
                        <Timer className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {formatResponseDuration(
                          finScope?.medianTurnaroundMs ?? finScope?.avgTurnaroundMs
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        Avg {formatResponseDuration(finScope?.avgTurnaroundMs)}
                        {effectiveIsAllTeam && team?.financeKpis
                          ? ` · ${team.financeKpis.pendingQueueCount} pending`
                          : ""}
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                        Queue <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMainTab("work")}
                    className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">Payments Verified</span>
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {formatSarAmount(finScope?.confirmedPaidSar ?? 0)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {finScope?.confirmedPaidCount ?? 0} paid · {finScope?.flaggedNotPaidCount ?? 0} flagged
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                        List <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={perfUnsupported}
                    onClick={() => setResponseAuditTarget({ kind: "all", agentName: scopedAgentArg })}
                    className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">Finance Inbox Reply</span>
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {formatResponseDuration(
                          pickHeadlineDurationMs(respScope?.medianReplyMs, respScope?.avgReplyMs)
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {respScope?.replyTurnsCount ?? 0} replies · {respScope?.fastReply15mPct ?? 0}% ≤15m
                      </p>
                      {!perfUnsupported && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                          Audit <ChevronRight className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={perfUnsupported}
                    onClick={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                    className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase tracking-wider truncate">CRM Active Time</span>
                        <Activity className="w-3.5 h-3.5 shrink-0" />
                      </div>
                      <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                        {formatOnlineDuration(respScope?.activeMs ?? 0)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <p className="text-[11px] truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {effectiveIsAllTeam
                          ? `${team?.onlineCount ?? 0} online · ${activeAgents.length} staff`
                          : `${formatOnlineDuration(selectedAgent?.connectedMs ?? 0)} open`}
                      </p>
                      {!perfUnsupported && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                          Screens <ChevronRight className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </button>
                </div>
              )}

              {/* Staff Performance Comparison Table (Team view) OR Individual Breakdown */}
              {effectiveIsAllTeam ? (
                <div
                  className="rounded-xl overflow-hidden shadow-xs"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                >
                  <div
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-2"
                    style={{ borderBottom: "1px solid var(--border-main)" }}
                  >
                    <div>
                      <h3 className="text-[13px] font-bold" style={{ color: "var(--text-primary)" }}>
                        {isOperation ? "Operations Staff Performance" : "Finance Staff Performance"}
                      </h3>
                      <p className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        {periodDescription} · Click a staff member to inspect their profile
                      </p>
                    </div>
                    <span
                      className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full"
                      style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
                    >
                      {activeAgents.length} active staff
                    </span>
                  </div>

                  {allAgents.length === 0 ? (
                    <div className="p-10 text-center text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      No {deptShortLabel} team members found. Add staff under Settings → Team.
                    </div>
                  ) : (
                    <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch" }}>
                      <table className="w-full text-left border-collapse min-w-[680px]">
                        <thead
                          className="text-[10px] uppercase tracking-widest font-bold"
                          style={{ background: "var(--bg-table-header)", color: "var(--text-secondary)" }}
                        >
                          <tr>
                            <th className="py-2.5 px-4">Staff Member</th>
                            <th className="py-2.5 px-3">Status</th>
                            {isOperation ? (
                              <>
                                <th className="py-2.5 px-3 text-right">Inbox Reply</th>
                                <th className="py-2.5 px-3 text-right">Tasks Done</th>
                                <th className="py-2.5 px-3 text-right">Open / Overdue</th>
                                <th className="py-2.5 px-3 text-right">Checks Sent</th>
                              </>
                            ) : (
                              <>
                                <th className="py-2.5 px-3 text-right">Checks Reviewed</th>
                                <th className="py-2.5 px-3 text-right">Confirmed SAR</th>
                                <th className="py-2.5 px-3 text-right">Avg Turnaround</th>
                                <th className="py-2.5 px-3 text-right">Inbox Reply</th>
                              </>
                            )}
                            <th className="py-2.5 px-4 text-right">CRM Online</th>
                          </tr>
                        </thead>
                        <tbody className="text-[12px] divide-y" style={{ borderColor: "var(--border-main)" }}>
                          {allAgents.map((agent, idx) => {
                            const statusMeta = getPresenceStatusMeta(agent.status);
                            const replyMs = pickHeadlineDurationMs(agent.medianReplyMs, agent.avgReplyMs);
                            return (
                              <tr
                                key={agent.userId || agent.name}
                                className="hover:bg-[var(--bg-hover)] transition-colors"
                                style={{ background: idx % 2 === 0 ? "transparent" : "var(--bg-table-alt)" }}
                              >
                                <td className="py-2.5 px-4">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectStaff(agent.name)}
                                    className="font-semibold text-left hover:underline cursor-pointer"
                                    style={{ color: "var(--text-primary)" }}
                                  >
                                    {agent.name}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3">
                                  {!agent.isActiveAccount ? (
                                    <span
                                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                      style={{ background: "var(--bg-pill)", color: "var(--text-muted)" }}
                                    >
                                      Deactivated
                                    </span>
                                  ) : (
                                    <span
                                      className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                      style={{
                                        background: statusMeta.bgVar,
                                        color: statusMeta.textVar,
                                        border: `1px solid ${statusMeta.borderVar}`,
                                      }}
                                    >
                                      {agent.status !== "offline" && (
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusMeta.dotVar }} />
                                      )}
                                      {formatPresenceWithScreen(agent.status, agent.currentScreenLabel)}
                                    </span>
                                  )}
                                </td>

                                {isOperation ? (
                                  <>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={agent.replyTurnsCount === 0}
                                        onClick={() => setResponseAuditTarget({ kind: "all", agentName: agent.name })}
                                        className="inline-flex flex-col items-end px-2 py-0.5 rounded hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                                      >
                                        <span className="font-semibold">{formatResponseDuration(replyMs)}</span>
                                        {agent.replyTurnsCount > 0 && (
                                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                            {agent.replyTurnsCount} ({agent.fastReply15mPct}%)
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                                      {agent.operationKpis?.completedTasksInPeriod ?? 0}
                                      {agent.operationKpis?.onTimeCompletionPct !== null &&
                                      agent.operationKpis?.onTimeCompletionPct !== undefined && (
                                        <span className="block text-[10px] font-normal" style={{ color: "var(--text-muted)" }}>
                                          {agent.operationKpis.onTimeCompletionPct}% on time
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <span>{agent.operationKpis?.openTasks ?? 0}</span>
                                      {(agent.operationKpis?.overdueTasks ?? 0) > 0 && (
                                        <span className="ms-1 font-semibold" style={{ color: "var(--label-red-text)" }}>
                                          ({agent.operationKpis?.overdueTasks})
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      {agent.operationKpis?.paymentChecksSubmitted ?? 0}
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                                      {agent.financeKpis?.reviewedTotal ?? 0}
                                      <span className="block text-[10px] font-normal" style={{ color: "var(--text-muted)" }}>
                                        {agent.financeKpis?.confirmedPaidCount ?? 0} paid · {agent.financeKpis?.flaggedNotPaidCount ?? 0} flagged
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                                      {formatSarAmount(agent.financeKpis?.confirmedPaidSar ?? 0)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      {formatResponseDuration(agent.financeKpis?.avgTurnaroundMs)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={agent.replyTurnsCount === 0}
                                        onClick={() => setResponseAuditTarget({ kind: "all", agentName: agent.name })}
                                        className="inline-flex flex-col items-end px-2 py-0.5 rounded hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                                      >
                                        <span className="font-semibold">{formatResponseDuration(replyMs)}</span>
                                        {agent.replyTurnsCount > 0 && (
                                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                            {agent.replyTurnsCount} ({agent.fastReply15mPct}%)
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                  </>
                                )}

                                <td className="py-2.5 px-4 text-right tabular-nums">
                                  <button
                                    type="button"
                                    disabled={perfUnsupported}
                                    onClick={() => setScreenAuditTarget({ agentName: agent.name })}
                                    className="inline-flex flex-col items-end px-2 py-0.5 rounded hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                                  >
                                    <span className="font-semibold underline decoration-dotted underline-offset-2">
                                      {formatOnlineDuration(agent.activeMs)}
                                    </span>
                                    {agent.connectedMs > 0 && (
                                      <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                        {formatOnlineDuration(agent.connectedMs)} open
                                      </span>
                                    )}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <ScreenTimeBreakdownCard
                  title="Screen Activity"
                  activeMs={selectedAgent?.activeMs ?? 0}
                  connectedMs={selectedAgent?.connectedMs ?? 0}
                  screens={selectedAgent?.screens}
                  unsupported={perfUnsupported}
                  onOpenAudit={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                />
              )}
            </div>
          ) : mainTab === "work" ? (
            /* ── TAB 3: TASKS (OPERATIONS) OR PAYMENTS (FINANCE) ── */
            <div
              className="w-full rounded-xl overflow-hidden shadow-xs"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
            >
              {isOperation ? (
                filteredTasks.length === 0 ? (
                  <div className="p-12 text-center">
                    <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                      No matching tasks
                    </p>
                    <p className="text-[11px] mt-1" style={{ color: "var(--text-secondary)" }}>
                      No Operations tasks found for {effectiveIsAllTeam ? "the team" : selectedAgent?.name} in {periodDescription}.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch" }}>
                    <table className="w-full text-left border-collapse min-w-[660px]">
                      <thead
                        className="text-[10px] uppercase tracking-widest font-bold"
                        style={{ background: "var(--bg-table-header)", color: "var(--text-secondary)" }}
                      >
                        <tr>
                          <th className="py-2.5 px-4">Task</th>
                          <th className="py-2.5 px-3">Assignee</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Priority</th>
                          <th className="py-2.5 px-3">Due</th>
                          <th className="py-2.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="text-[12px] divide-y" style={{ borderColor: "var(--border-main)" }}>
                        {filteredTasks.map((t, idx) => {
                          const statusTone: DepartmentBadgeTone =
                            t.status === "done" ? "green" : t.isOverdue ? "red" : t.status === "in_progress" ? "blue" : "neutral";
                          const statusLabel =
                            t.status === "done" ? "Done" : t.isOverdue ? "Overdue" : t.status === "in_progress" ? "In Progress" : "To Do";
                          const priorityTone: DepartmentBadgeTone =
                            t.priority === "high" ? "red" : t.priority === "medium" ? "amber" : "neutral";
                          return (
                            <tr
                              key={t.id}
                              className="hover:bg-[var(--bg-hover)] transition-colors"
                              style={{ background: idx % 2 === 0 ? "transparent" : "var(--bg-table-alt)" }}
                            >
                              <td className="py-2.5 px-4 max-w-[300px]">
                                <p className="font-semibold truncate" style={{ color: "var(--text-primary)" }} title={t.title}>
                                  {t.title}
                                </p>
                                {(t.studentName || t.campus) && (
                                  <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                                    {[t.studentName, t.campus].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                                {t.assignee?.name || "Unassigned"}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                  style={getBadgeToneStyle(statusTone)}
                                >
                                  {statusLabel}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize"
                                  style={getBadgeToneStyle(priorityTone)}
                                >
                                  {t.priority}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[11.5px]" style={{ color: t.isOverdue && t.status !== "done" ? "var(--label-red-text)" : "var(--text-secondary)" }}>
                                {t.dueDate || "—"}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                {t.conversationId ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenChat(t.conversationId)}
                                    className="h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    style={{
                                      background: "var(--bg-pill)",
                                      border: "1px solid var(--border-input)",
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    <MessageSquare className="w-3 h-3" />
                                    Chat
                                  </button>
                                ) : (
                                  <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              ) : filteredPayments.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                    No payment verifications
                  </p>
                  <p className="text-[11px] mt-1" style={{ color: "var(--text-secondary)" }}>
                    No payment records match this filter for{" "}
                    {effectiveIsAllTeam ? "the Finance team" : selectedAgent?.name} in {periodDescription}.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch" }}>
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead
                      className="text-[10px] uppercase tracking-widest font-bold"
                      style={{ background: "var(--bg-table-header)", color: "var(--text-secondary)" }}
                    >
                      <tr>
                        <th className="py-2.5 px-4">Student</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Method</th>
                        <th className="py-2.5 px-3">Reviewed By</th>
                        <th className="py-2.5 px-3 text-right">Turnaround</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="text-[12px] divide-y" style={{ borderColor: "var(--border-main)" }}>
                      {filteredPayments.map((p, idx) => {
                        const statusTone: DepartmentBadgeTone =
                          p.status === "paid" ? "green" : p.status === "not_paid" ? "red" : "amber";
                        const statusLabel =
                          p.status === "paid" ? "Paid" : p.status === "not_paid" ? "Flagged" : "Pending";
                        const reqMs = p.requestedAt ? Date.parse(p.requestedAt) : 0;
                        const revMs = p.reviewedAt ? Date.parse(p.reviewedAt) : 0;
                        const turnaroundMs = reqMs > 0 && revMs >= reqMs ? revMs - reqMs : null;
                        const chatId = p.conversationId || p.directConversationId || p.groupConversationId;
                        return (
                          <tr
                            key={p.id}
                            className="hover:bg-[var(--bg-hover)] transition-colors"
                            style={{ background: idx % 2 === 0 ? "transparent" : "var(--bg-table-alt)" }}
                          >
                            <td className="py-2.5 px-4 max-w-[240px]">
                              <p className="font-semibold truncate" style={{ color: "var(--text-primary)" }} title={p.studentName}>
                                {p.studentName || p.conversationName || "Student"}
                              </p>
                              <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                                {[p.campus, p.cycleLabel].filter(Boolean).join(" · ") || "—"}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap">
                              {formatSarAmount(p.amountSar)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                style={getBadgeToneStyle(statusTone)}
                              >
                                {statusLabel}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                              {PAYMENT_METHOD_TEXT[p.paymentMethod] || p.paymentMethod}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                              {p.reviewedBy?.name || (p.status === "pending" ? "In queue" : "—")}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                              {formatSimpleDurationMs(turnaroundMs)}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              {chatId ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenChat(chatId)}
                                  className="h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  style={{
                                    background: "var(--bg-pill)",
                                    border: "1px solid var(--border-input)",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  Chat
                                </button>
                              ) : (
                                <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* ── TAB 4: RESPONSE TIME & SCREEN ACTIVITY (Exact Admissions parity) ── */
            <div
              className={`w-full space-y-5 transition-opacity duration-150 ${
                isPeriodUpdating ? "opacity-70" : "opacity-100"
              }`}
              aria-busy={isPeriodUpdating || metricsLoading}
            >
              {(() => {
                const firstHeadlineMs = pickHeadlineDurationMs(
                  respScope?.firstResponseMedianMs,
                  respScope?.firstResponseAvgMs
                );
                const replyHeadlineMs = pickHeadlineDurationMs(
                  respScope?.medianReplyMs,
                  respScope?.avgReplyMs
                );
                const firstTone = getResponseSpeedTone(firstHeadlineMs);
                const replyTone = getResponseSpeedTone(replyHeadlineMs);
                const activeMs = respScope?.activeMs ?? 0;
                const connectedMs = respScope?.connectedMs ?? 0;

                return (
                  <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                      {/* First Response */}
                      <button
                        type="button"
                        disabled={perfUnsupported}
                        onClick={() => setResponseAuditTarget({ kind: "first", agentName: scopedAgentArg })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                            <span className="uppercase tracking-wider truncate">First Response</span>
                            <Timer className="w-3.5 h-3.5 shrink-0" />
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                              {formatResponseDuration(firstHeadlineMs)}
                            </span>
                            {respScope && respScope.firstResponseCount > 0 && (
                              <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                style={{
                                  background: firstTone.bgVar,
                                  color: firstTone.textVar,
                                  border: `1px solid ${firstTone.borderVar}`,
                                }}
                              >
                                {firstTone.label}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                            Avg {formatResponseDuration(respScope?.firstResponseAvgMs)} · {respScope?.firstResponseCount || 0} chats
                          </p>
                          {!perfUnsupported && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                              Audit <ChevronRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </button>

                      {/* Median Reply Time */}
                      <button
                        type="button"
                        disabled={perfUnsupported}
                        onClick={() => setResponseAuditTarget({ kind: "all", agentName: scopedAgentArg })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                            <span className="uppercase tracking-wider truncate">Median Reply Time</span>
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                              {formatResponseDuration(replyHeadlineMs)}
                            </span>
                            {respScope && respScope.replyTurnsCount > 0 && (
                              <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                style={{
                                  background: replyTone.bgVar,
                                  color: replyTone.textVar,
                                  border: `1px solid ${replyTone.borderVar}`,
                                }}
                              >
                                {replyTone.label}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                            Avg {formatResponseDuration(respScope?.avgReplyMs)} · {respScope?.replyTurnsCount || 0} replies
                          </p>
                          {!perfUnsupported && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                              Audit <ChevronRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </button>

                      {/* Replies Within 15m */}
                      <button
                        type="button"
                        disabled={perfUnsupported}
                        onClick={() => setResponseAuditTarget({ kind: "all", agentName: scopedAgentArg })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                            <span className="uppercase tracking-wider truncate">Replies Within 15m</span>
                            <Zap className="w-3.5 h-3.5 shrink-0" />
                          </div>
                          <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                            {respScope && respScope.replyTurnsCount > 0 ? `${respScope.fastReply15mPct}%` : "—"}
                          </div>
                        </div>
                        <p className="text-[11px] truncate mt-2" style={{ color: "var(--text-secondary)" }}>
                          {respScope?.fastReply15mCount || 0} of {respScope?.replyTurnsCount || 0} replies
                          {(respScope?.currentlyWaitingCount || 0) > 0
                            ? ` · ${respScope?.currentlyWaitingCount} waiting`
                            : ""}
                        </p>
                      </button>

                      {/* CRM Online Time */}
                      <button
                        type="button"
                        disabled={perfUnsupported}
                        onClick={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                            <span className="uppercase tracking-wider truncate">CRM Online Time</span>
                            <Activity className="w-3.5 h-3.5 shrink-0" />
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: "var(--text-primary)" }}>
                              {perfUnsupported ? "—" : formatOnlineDuration(activeMs)}
                            </span>
                            <span className="text-[11px] font-medium" style={{ color: "var(--text-secondary)" }}>
                              active
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                            {effectiveIsAllTeam
                              ? `${formatOnlineDuration(connectedMs)} open · ${team?.onlineCount || 0} online`
                              : `${formatOnlineDuration(connectedMs)} open${selectedAgent?.daysActiveCount ? ` · ${selectedAgent.daysActiveCount}d` : ""}`}
                          </p>
                          {!perfUnsupported && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "var(--text-muted)" }}>
                              Screens <ChevronRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </button>
                    </div>

                    <ScreenTimeBreakdownCard
                      title={effectiveIsAllTeam ? "Team Screen Activity" : "Screen Activity"}
                      activeMs={activeMs}
                      connectedMs={connectedMs}
                      screens={effectiveIsAllTeam ? team?.screens : selectedAgent?.screens}
                      unsupported={perfUnsupported}
                      onOpenAudit={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                    />

                    {effectiveIsAllTeam && allAgents.length > 0 && (
                      <div
                        className="rounded-xl overflow-hidden shadow-xs"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                      >
                        <div
                          className="px-5 py-4 flex flex-wrap items-center justify-between gap-2"
                          style={{ borderBottom: "1px solid var(--border-main)" }}
                        >
                          <div>
                            <h3 className="text-[13px] font-bold" style={{ color: "var(--text-primary)" }}>
                              Staff Response &amp; Screen Time
                            </h3>
                            <p className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                              Verified {deptInboxTitle} response speed and active screen time ({periodDescription})
                            </p>
                          </div>
                          <span
                            className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full"
                            style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
                          >
                            Click a metric to audit
                          </span>
                        </div>

                        <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: "touch" }}>
                          <table className="w-full text-left border-collapse min-w-[680px]">
                            <thead
                              className="text-[10px] uppercase tracking-widest font-bold"
                              style={{ background: "var(--bg-table-header)", color: "var(--text-secondary)" }}
                            >
                              <tr>
                                <th className="py-2.5 px-4">Staff Member</th>
                                <th className="py-2.5 px-3">Status</th>
                                <th className="py-2.5 px-3 text-right">CRM Online</th>
                                <th className="py-2.5 px-3 text-right">First Response</th>
                                <th className="py-2.5 px-3 text-right">Median Reply</th>
                                <th className="py-2.5 px-3 text-right">Within 15m</th>
                                <th className="py-2.5 px-4 text-right">Top Screen</th>
                              </tr>
                            </thead>
                            <tbody className="text-[12px] divide-y" style={{ borderColor: "var(--border-main)" }}>
                              {allAgents.map((st, idx) => {
                                const statusMeta = getPresenceStatusMeta(st.status);
                                const stFirstMs = pickHeadlineDurationMs(st.firstResponseMedianMs, st.firstResponseAvgMs);
                                const stReplyMs = pickHeadlineDurationMs(st.medianReplyMs, st.avgReplyMs);
                                const topScreen = st.screens?.[0];
                                return (
                                  <tr
                                    key={`${st.name}_resp`}
                                    className="hover:bg-[var(--bg-hover)] transition-colors"
                                    style={{ background: idx % 2 === 0 ? "transparent" : "var(--bg-table-alt)" }}
                                  >
                                    <td className="py-2.5 px-4">
                                      <button
                                        type="button"
                                        onClick={() => handleSelectStaff(st.name)}
                                        className="font-semibold text-left hover:underline cursor-pointer"
                                        style={{ color: "var(--text-primary)" }}
                                      >
                                        {st.name}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      {!st.isActiveAccount ? (
                                        <span
                                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                          style={{ background: "var(--bg-pill)", color: "var(--text-muted)" }}
                                        >
                                          Deactivated
                                        </span>
                                      ) : (
                                        <span
                                          className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                          style={{
                                            background: statusMeta.bgVar,
                                            color: statusMeta.textVar,
                                            border: `1px solid ${statusMeta.borderVar}`,
                                          }}
                                        >
                                          {st.status !== "offline" && (
                                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusMeta.dotVar }} />
                                          )}
                                          {formatPresenceWithScreen(st.status, st.currentScreenLabel)}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={perfUnsupported}
                                        onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] cursor-pointer disabled:cursor-default"
                                      >
                                        <span className="font-semibold underline decoration-dotted underline-offset-2">
                                          {formatOnlineDuration(st.activeMs)}
                                        </span>
                                        {st.connectedMs > 0 && (
                                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                            {formatOnlineDuration(st.connectedMs)} open
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={st.firstResponseCount === 0}
                                        onClick={() => setResponseAuditTarget({ kind: "first", agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] cursor-pointer disabled:cursor-default"
                                      >
                                        <span className={st.firstResponseCount > 0 ? "font-semibold underline decoration-dotted underline-offset-2" : "font-semibold"}>
                                          {formatResponseDuration(stFirstMs)}
                                        </span>
                                        {st.firstResponseCount > 0 && (
                                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                            avg {formatResponseDuration(st.firstResponseAvgMs)}
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={st.replyTurnsCount === 0}
                                        onClick={() => setResponseAuditTarget({ kind: "all", agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] cursor-pointer disabled:cursor-default"
                                      >
                                        <span className={st.replyTurnsCount > 0 ? "font-semibold underline decoration-dotted underline-offset-2" : "font-semibold"}>
                                          {formatResponseDuration(stReplyMs)}
                                        </span>
                                        {st.replyTurnsCount > 0 && (
                                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                            {st.replyTurnsCount} replies
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                                      {st.replyTurnsCount > 0 ? `${st.fastReply15mPct}%` : "—"}
                                    </td>
                                    <td className="py-2.5 px-4 text-right tabular-nums">
                                      {topScreen ? (
                                        <button
                                          type="button"
                                          onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                          className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] cursor-pointer"
                                        >
                                          <span className="font-medium">{topScreen.label}</span>
                                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                            {topScreen.activeMs > 0 ? formatOnlineDuration(topScreen.activeMs) : "Visited"}
                                          </span>
                                        </button>
                                      ) : (
                                        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* ── RIGHT SIDEBAR: Department Team & Staff (Matches Admissions Team KPIs) ── */}
      {mobileStaffOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={() => setMobileStaffOpen(false)}
        />
      )}

      <aside
        className={`
          flex flex-col h-full shrink-0 overflow-hidden
          fixed md:relative right-0 top-0 z-50 md:z-auto
          w-[270px] lg:w-[285px]
          transform transition-transform duration-200 ease-in-out
          ${mobileStaffOpen ? "translate-x-0" : "translate-x-full md:translate-x-0"}
        `}
        style={{
          background: "var(--bg-panel)",
          borderLeft: "1px solid var(--border-main)",
          paddingTop: "env(safe-area-inset-top, 0px)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Right Sidebar Header */}
        <div
          className="p-3 shrink-0"
          style={{ background: "var(--bg-card)", borderBottom: "1px solid var(--border-main)" }}
        >
          <div className="flex items-center justify-between mb-2">
            <span
              className="text-[10px] font-bold uppercase tracking-widest"
              style={{ color: "var(--text-secondary)" }}
            >
              Team &amp; Staff ({allAgents.length})
            </span>
            <button
              type="button"
              onClick={() => setMobileStaffOpen(false)}
              className="md:hidden p-1 rounded cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
              aria-label="Close staff drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Search
              className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="text"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="Filter staff..."
              className="w-full h-[28px] pl-7 pr-6 text-[11px] rounded-[6px] outline-none"
              style={{
                background: "var(--bg-input)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            />
            {staffSearch && (
              <button
                type="button"
                onClick={() => setStaffSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                style={{ color: "var(--text-muted)" }}
                aria-label="Clear staff search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Staff List */}
        <div
          className="flex-1 min-h-0 overflow-y-auto mobile-dock-pad"
          style={{ WebkitOverflowScrolling: "touch", overscrollBehavior: "contain" }}
        >
          {/* Pinned Department Team Summary Row */}
          <button
            type="button"
            onClick={() => handleSelectStaff(ALL_TEAM_ID)}
            className="w-full text-left flex items-center justify-between px-3 py-2.5 cursor-pointer transition-colors"
            style={{
              borderBottom: "1px solid var(--border-main)",
              background: effectiveIsAllTeam ? "var(--bg-selected)" : undefined,
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0 pr-2 flex-1">
              <div
                aria-hidden="true"
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs text-white"
                style={{ background: "var(--bg-banner)" }}
              >
                <Activity className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </div>
              <div className="min-w-0 flex-1">
                <span
                  className="block text-[12px] font-bold leading-tight truncate"
                  style={{ color: "var(--text-primary)" }}
                >
                  {deptInboxTitle}
                </span>
                <span
                  className="block text-[10px] truncate mt-0.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {activeAgents.length} staff · {(team?.onlineCount ?? 0) > 0 ? `${team?.onlineCount} online` : `${activeStaffInPeriodCount} active`}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end justify-between shrink-0 self-stretch gap-1">
              <span
                className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded tabular-nums"
                style={{
                  background: effectiveIsAllTeam ? "var(--bg-card)" : "var(--bg-pill)",
                  color: effectiveIsAllTeam ? "var(--text-primary)" : "var(--text-secondary)",
                }}
                title={`${allTimelineEvents.length} team events in ${periodDescription}`}
              >
                {allTimelineEvents.length > 0
                  ? `${allTimelineEvents.length} act`
                  : formatOnlineDuration(team?.activeMs ?? 0)}
              </span>
              {teamLastActiveAt > 0 && (
                <span className="text-[9px] font-medium mt-auto" style={{ color: "var(--text-muted)" }}>
                  {formatCompactRelativeTime(teamLastActiveAt, todayStartMs)}
                </span>
              )}
            </div>
          </button>

          {/* Individual Staff Rows */}
          {filteredSidebarStaff.active.length === 0 && filteredSidebarStaff.deactivated.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                {allAgents.length === 0 ? `No ${deptShortLabel} staff configured` : "No staff match filter"}
              </p>
            </div>
          ) : (
            <>
              {filteredSidebarStaff.active.map((agent) => (
                <DepartmentStaffSidebarRow
                  key={agent.userId || agent.name}
                  agent={agent}
                  department={department}
                  activityCount={activityCountByAgentLower.get(agent.name.trim().toLowerCase()) ?? 0}
                  isSelected={
                    !effectiveIsAllTeam &&
                    selectedAgent?.name.trim().toLowerCase() === agent.name.trim().toLowerCase()
                  }
                  periodDescription={periodDescription}
                  todayStartMs={todayStartMs}
                  onSelect={handleSelectStaff}
                />
              ))}

              {filteredSidebarStaff.deactivated.length > 0 && (
                <>
                  <div
                    className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest"
                    style={{
                      background: "var(--bg-table-header)",
                      color: "var(--text-muted)",
                      borderBottom: "1px solid var(--border-main)",
                    }}
                  >
                    Deactivated Accounts ({filteredSidebarStaff.deactivated.length})
                  </div>
                  {filteredSidebarStaff.deactivated.map((agent) => (
                    <DepartmentStaffSidebarRow
                      key={agent.userId || agent.name}
                      agent={agent}
                      department={department}
                      activityCount={activityCountByAgentLower.get(agent.name.trim().toLowerCase()) ?? 0}
                      isSelected={
                        !effectiveIsAllTeam &&
                        selectedAgent?.name.trim().toLowerCase() === agent.name.trim().toLowerCase()
                      }
                      periodDescription={periodDescription}
                      todayStartMs={todayStartMs}
                      onSelect={handleSelectStaff}
                    />
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Slide-Over Chat Drawer */}
      <SlideOverChatDrawer
        chatId={drawerChatId}
        showDetails={drawerShowDetails}
        isClosing={drawerIsClosing}
        panelRef={drawerPanelRef}
        onToggleDetails={() => setDrawerShowDetails((prev) => !prev)}
        onCloseDetails={() => setDrawerShowDetails(false)}
        onClose={closeDrawerChat}
        onAnimationEnd={handleDrawerAnimationEnd}
        enableEscapeClose={!responseAuditTarget && !screenAuditTarget && !mobileStaffOpen}
      />

      {/* Screen Time Audit Modal */}
      {screenAuditTarget && metrics && (
        <ScreenTimeAuditModal
          agents={metrics.agents}
          teamSummary={metrics.team}
          initialAgentName={screenAuditTarget.agentName}
          periodDescription={periodDescription}
          onClose={() => setScreenAuditTarget(null)}
        />
      )}

      {/* Response Time Audit Modal (scoped to department inbox & role group) */}
      {responseAuditTarget && (
        <ResponseAuditModal
          target={responseAuditTarget}
          startMs={periodStartMs}
          endMs={periodEndMs}
          periodDescription={periodDescription}
          inbox={department}
          roleGroup={department}
          onChangeTarget={setResponseAuditTarget}
          onClose={() => setResponseAuditTarget(null)}
        />
      )}
    </div>
  );
}
