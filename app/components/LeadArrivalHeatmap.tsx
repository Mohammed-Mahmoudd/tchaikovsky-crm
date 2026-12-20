"use client";

import React, { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MessageSquare, X } from "lucide-react";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import {
  SAUDI_WEEK_DAYS,
  computeChartMaxTick,
  formatCompactHour,
  formatGmtOffsetLabel,
  formatHourRange,
  formatHourShort,
  formatSharePctLabel,
  formatTooltipSlotTime,
  getHeatmapActivityLabel,
  type HeatmapCell,
  type HeatmapChannelSummary,
  type HeatmapFilterMode,
  type HeatmapLeadItem,
  type LeadArrivalHeatmapData,
} from "../utils/leadArrivalHeatmap";

interface LeadArrivalHeatmapProps {
  data: LeadArrivalHeatmapData;
  filterMode: HeatmapFilterMode;
  periodDescription: string;
  loading?: boolean;
  onOpenChat: (conversationId: string) => void;
  onViewAllTime?: () => void;
}

type CompanionTab = "hour" | "day" | "channel";

interface DrilldownSelection {
  title: string;
  subtitle: string;
  leads: HeatmapLeadItem[];
}

interface HoveredHeatmapCell {
  dayIndex: number;
  hour: number;
}

interface TooltipState<T> {
  target: T | null;
  visible: boolean;
  animatePos: boolean;
}

const HOURS = Array.from({ length: 24 }, (_, idx) => idx);
const LEGEND_LEVELS: ReadonlyArray<0 | 1 | 2 | 3 | 4> = [0, 1, 2, 3, 4];
const LABELED_HOURS = new Set([0, 6, 12, 18, 23]);

const CAPSULE_BG_BY_LEVEL: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "var(--bg-pill)",
  1: "color-mix(in srgb, var(--bg-banner) 24%, var(--bg-pill))",
  2: "color-mix(in srgb, var(--bg-banner) 48%, var(--bg-pill))",
  3: "color-mix(in srgb, var(--bg-banner) 74%, var(--bg-pill))",
  4: "var(--bg-banner)",
};

const BAR_ACTIVE_BG = "color-mix(in srgb, var(--bg-banner) 52%, var(--bg-pill))";

const HEATMAP_SPOTLIGHT_CLASS =
  "flex flex-col gap-0.5 [&:has([data-slot]:hover)_[data-slot]:not(:hover)]:opacity-30 [&:has([data-slot]:focus-visible)_[data-slot]:not(:focus-visible)]:opacity-30";

const BAR_SPOTLIGHT_CLASS =
  "relative z-10 h-full grid items-end [&:has([data-bar]:hover)_[data-bar]:not(:hover)]:opacity-35 [&:has([data-bar]:focus-visible)_[data-bar]:not(:focus-visible)]:opacity-35";

const subscribeNoop = () => () => {};

function getClientGmtOffset(): string {
  try {
    return formatGmtOffsetLabel();
  } catch {
    return "";
  }
}

function getServerGmtOffset(): string {
  return "";
}

function formatLeadTimestamp(ms: number): string {
  if (!ms || ms <= 0) return "";
  return new Date(ms).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Memoized 7x24 capsule grid so sweeping across 168 cells never re-renders the grid.
 * Sibling dimming runs purely in CSS on the GPU compositor.
 */
const HeatmapCapsuleGrid = memo(function HeatmapCapsuleGrid({
  matrix,
  onSelectCell,
}: {
  matrix: HeatmapCell[][];
  onSelectCell: (dayIndex: number, hour: number) => void;
}) {
  return (
    <div className={HEATMAP_SPOTLIGHT_CLASS} role="grid" aria-label="Hourly lead heatmap">
      {HOURS.map((hour) => {
        const showLabel = LABELED_HOURS.has(hour);
        return (
          <div
            key={hour}
            role="row"
            className="grid items-center gap-x-1 sm:gap-x-1.5"
            style={{ gridTemplateColumns: "36px repeat(7, minmax(0, 1fr))" }}
          >
            <div
              className="text-end pe-1 text-[9px] font-medium whitespace-nowrap tabular-nums leading-none select-none"
              style={{ color: "var(--text-secondary)" }}
            >
              {showLabel ? formatHourShort(hour) : ""}
            </div>

            {SAUDI_WEEK_DAYS.map((day) => {
              const cell = matrix[day.index][hour];
              const clickable = cell.count > 0;
              return (
                <button
                  key={day.index}
                  type="button"
                  role="gridcell"
                  data-slot="1"
                  data-day={day.index}
                  data-hour={hour}
                  aria-disabled={!clickable}
                  onClick={clickable ? () => onSelectCell(day.index, hour) : undefined}
                  aria-label={`${day.fullLabel}, ${formatHourRange(hour)}: ${cell.count} lead${cell.count !== 1 ? "s" : ""}`}
                  className={`h-2 w-full rounded-full transition-opacity duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] ${
                    clickable ? "cursor-pointer" : "cursor-default"
                  }`}
                  style={{ background: CAPSULE_BG_BY_LEVEL[cell.level] }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
});

/** Memoized 24-hour vertical bar chart with CSS-only spotlight dimming. */
const HourlyBarGrid = memo(function HourlyBarGrid({
  hourTotals,
  maxHourCount,
  maxTick,
  onSelectHour,
}: {
  hourTotals: number[];
  maxHourCount: number;
  maxTick: number;
  onSelectHour: (hour: number) => void;
}) {
  return (
    <div
      className={`${BAR_SPOTLIGHT_CLASS} gap-0.5 sm:gap-1`}
      style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}
    >
      {HOURS.map((hour) => {
        const count = hourTotals[hour];
        const heightPct = maxTick > 0 && count > 0 ? Math.max(4, (count / maxTick) * 100) : 0;
        const isPeak = count > 0 && count === maxHourCount;
        const clickable = count > 0;

        return (
          <button
            key={hour}
            type="button"
            data-bar="1"
            data-idx={hour}
            aria-disabled={!clickable}
            onClick={clickable ? () => onSelectHour(hour) : undefined}
            aria-label={`${formatHourRange(hour)}: ${count} lead${count !== 1 ? "s" : ""}`}
            className={`h-full flex flex-col items-center justify-end rounded-t-md transition-opacity duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] ${
              clickable ? "cursor-pointer" : "cursor-default"
            }`}
          >
            <span
              className="w-full max-w-[12px] rounded-t-full transition-[height] duration-200 ease-out"
              style={{
                height: count > 0 ? `${heightPct}%` : "2px",
                background: count <= 0 ? "var(--bg-pill)" : isPeak ? "var(--bg-banner)" : BAR_ACTIVE_BG,
              }}
            />
          </button>
        );
      })}
    </div>
  );
});

/** Memoized 7-day vertical bar chart with CSS-only spotlight dimming. */
const DailyBarGrid = memo(function DailyBarGrid({
  dayTotals,
  maxDayCount,
  maxTick,
  onSelectDay,
}: {
  dayTotals: number[];
  maxDayCount: number;
  maxTick: number;
  onSelectDay: (dayIndex: number) => void;
}) {
  return (
    <div
      className={`${BAR_SPOTLIGHT_CLASS} gap-2 sm:gap-3 px-1`}
      style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}
    >
      {SAUDI_WEEK_DAYS.map((day) => {
        const count = dayTotals[day.index];
        const heightPct = maxTick > 0 && count > 0 ? Math.max(6, (count / maxTick) * 100) : 0;
        const isPeak = count > 0 && count === maxDayCount;
        const clickable = count > 0;

        return (
          <button
            key={day.index}
            type="button"
            data-bar="1"
            data-idx={day.index}
            aria-disabled={!clickable}
            onClick={clickable ? () => onSelectDay(day.index) : undefined}
            aria-label={`${day.fullLabel}: ${count} lead${count !== 1 ? "s" : ""}`}
            className={`h-full flex flex-col items-center justify-end gap-1 rounded-t-lg transition-opacity duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] ${
              clickable ? "cursor-pointer" : "cursor-default"
            }`}
          >
            <span
              className="text-[10px] font-bold tabular-nums leading-none"
              style={{ color: isPeak ? "var(--bg-banner)" : "var(--text-secondary)" }}
            >
              {count > 0 ? count : ""}
            </span>
            <span
              className="w-full max-w-[32px] rounded-t-lg transition-[height] duration-200 ease-out"
              style={{
                height: count > 0 ? `${Math.min(86, heightPct)}%` : "2px",
                background: count <= 0 ? "var(--bg-pill)" : isPeak ? "var(--bg-banner)" : BAR_ACTIVE_BG,
              }}
            />
          </button>
        );
      })}
    </div>
  );
});

export function LeadArrivalHeatmap({
  data,
  filterMode,
  periodDescription,
  loading = false,
  onOpenChat,
  onViewAllTime,
}: LeadArrivalHeatmapProps) {
  const [companionTab, setCompanionTab] = useState<CompanionTab>("day");
  const [heatmapTooltip, setHeatmapTooltip] = useState<TooltipState<HoveredHeatmapCell>>({
    target: null,
    visible: false,
    animatePos: false,
  });
  const [barTooltip, setBarTooltip] = useState<TooltipState<number>>({
    target: null,
    visible: false,
    animatePos: false,
  });
  const [drilldown, setDrilldown] = useState<DrilldownSelection | null>(null);

  const gmtOffset = useSyncExternalStore(
    subscribeNoop,
    getClientGmtOffset,
    getServerGmtOffset
  );

  useEffect(() => {
    if (!drilldown) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrilldown(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drilldown]);

  useMobileBackLayer({
    id: "reports-heatmap-drilldown-modal",
    active: drilldown !== null,
    onBack: () => setDrilldown(null),
    scope: "overlay",
  });

  const isSingleDay = filterMode === "day";

  const hourChartMaxTick = useMemo(
    () => computeChartMaxTick(data.maxHourCount),
    [data.maxHourCount]
  );

  const dayChartMaxTick = useMemo(
    () => computeChartMaxTick(data.maxDayCount),
    [data.maxDayCount]
  );

  const hideTooltips = useCallback(() => {
    setHeatmapTooltip((prev) => (prev.visible ? { ...prev, visible: false, animatePos: false } : prev));
    setBarTooltip((prev) => (prev.visible ? { ...prev, visible: false, animatePos: false } : prev));
  }, []);

  const openCellDrilldown = useCallback(
    (dayIndex: number, hour: number) => {
      const cell = data.matrix[dayIndex][hour];
      if (cell.count <= 0) return;
      hideTooltips();
      const dayMeta = SAUDI_WEEK_DAYS[dayIndex];
      setDrilldown({
        title: `${dayMeta.fullLabel} · ${formatHourRange(hour)}`,
        subtitle: `${cell.count} lead${cell.count !== 1 ? "s" : ""} · ${periodDescription}`,
        leads: cell.leads,
      });
    },
    [data.matrix, hideTooltips, periodDescription]
  );

  const openDayDrilldown = useCallback(
    (dayIndex: number) => {
      const leads = data.dayLeads[dayIndex];
      if (leads.length === 0) return;
      hideTooltips();
      const dayMeta = SAUDI_WEEK_DAYS[dayIndex];
      setDrilldown({
        title: dayMeta.fullLabel,
        subtitle: `${leads.length} lead${leads.length !== 1 ? "s" : ""} (${formatSharePctLabel(leads.length, data.totalLeads)}) · ${periodDescription}`,
        leads,
      });
    },
    [data.dayLeads, data.totalLeads, hideTooltips, periodDescription]
  );

  const openHourDrilldown = useCallback(
    (hour: number) => {
      const leads = data.hourLeads[hour];
      if (leads.length === 0) return;
      hideTooltips();
      setDrilldown({
        title: isSingleDay ? formatHourRange(hour) : `${formatHourRange(hour)} (All days)`,
        subtitle: `${leads.length} lead${leads.length !== 1 ? "s" : ""} (${formatSharePctLabel(leads.length, data.totalLeads)}) · ${periodDescription}`,
        leads,
      });
    },
    [data.hourLeads, data.totalLeads, hideTooltips, isSingleDay, periodDescription]
  );

  const openChannelDrilldown = useCallback(
    (channel: HeatmapChannelSummary) => {
      if (channel.count <= 0) return;
      hideTooltips();
      setDrilldown({
        title: channel.label,
        subtitle: `${channel.count} lead${channel.count !== 1 ? "s" : ""} (${formatSharePctLabel(channel.count, data.totalLeads)}) · ${periodDescription}`,
        leads: channel.leads,
      });
    },
    [data.totalLeads, hideTooltips, periodDescription]
  );

  const updateHeatmapHoverFromEvent = useCallback((target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return;
    const slotEl = target.closest<HTMLElement>("[data-slot]");
    if (!slotEl) return;
    const dayIndex = Number(slotEl.dataset.day);
    const hour = Number(slotEl.dataset.hour);
    if (!Number.isInteger(dayIndex) || !Number.isInteger(hour)) return;
    setHeatmapTooltip((prev) => {
      if (
        prev.visible &&
        prev.target?.dayIndex === dayIndex &&
        prev.target?.hour === hour
      ) {
        return prev;
      }
      return {
        target: { dayIndex, hour },
        visible: true,
        animatePos: prev.visible,
      };
    });
  }, []);

  const clearHeatmapHover = useCallback(() => {
    setHeatmapTooltip((prev) => (prev.visible ? { ...prev, visible: false, animatePos: false } : prev));
  }, []);

  const updateBarHoverFromEvent = useCallback((target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return;
    const barEl = target.closest<HTMLElement>("[data-bar]");
    if (!barEl) return;
    const idx = Number(barEl.dataset.idx);
    if (!Number.isInteger(idx)) return;
    setBarTooltip((prev) => {
      if (prev.visible && prev.target === idx) return prev;
      return {
        target: idx,
        visible: true,
        animatePos: prev.visible,
      };
    });
  }, []);

  const clearBarHover = useCallback(() => {
    setBarTooltip((prev) => (prev.visible ? { ...prev, visible: false, animatePos: false } : prev));
  }, []);

  const handleTabChange = (nextTab: CompanionTab) => {
    setCompanionTab(nextTab);
    setBarTooltip({ target: null, visible: false, animatePos: false });
  };

  const heatmapDefaultReadout = useMemo(() => {
    if (data.totalLeads === 0) return "";
    if (!isSingleDay && data.peakSlot) {
      return `Peak: ${data.peakSlot.dayShortLabel}, ${formatHourShort(data.peakSlot.hour)} (${data.peakSlot.count})`;
    }
    if (data.peakHour) {
      return `Peak: ${formatHourShort(data.peakHour.hour)} (${data.peakHour.count})`;
    }
    return "";
  }, [data.peakHour, data.peakSlot, data.totalLeads, isSingleDay]);

  const companionDefaultReadout = useMemo(() => {
    if (data.totalLeads === 0) return "";
    if (companionTab === "hour" && data.peakHour) {
      return `Peak: ${data.peakHour.rangeLabel} (${data.peakHour.count} · ${formatSharePctLabel(data.peakHour.count, data.totalLeads)})`;
    }
    if (companionTab === "day" && data.peakDay) {
      return `Peak: ${data.peakDay.fullLabel} (${data.peakDay.count} · ${formatSharePctLabel(data.peakDay.count, data.totalLeads)})`;
    }
    if (companionTab === "channel" && data.channels.length > 0) {
      const top = data.channels[0];
      return `Top: ${top.label} (${top.count} · ${formatSharePctLabel(top.count, data.totalLeads)})`;
    }
    return "";
  }, [companionTab, data.channels, data.peakDay, data.peakHour, data.totalLeads]);

  const activeHeatmapTooltipData = useMemo(() => {
    const t = heatmapTooltip.target;
    if (!t) return null;
    const dayMeta = SAUDI_WEEK_DAYS[t.dayIndex];
    const cell = data.matrix[t.dayIndex][t.hour];
    const dayTotal = data.dayTotals[t.dayIndex];
    const pctOfDayLabel = formatSharePctLabel(cell.count, dayTotal);
    const xPct = (t.dayIndex / 6) * 100;
    const rowCenterPct = ((t.hour + 0.5) / 24) * 100;
    const openBelow = t.hour < 12;

    return {
      title: `${dayMeta.shortLabel} ${formatTooltipSlotTime(t.hour)}`,
      countLine:
        cell.count > 0
          ? `${cell.count.toLocaleString()} lead${cell.count !== 1 ? "s" : ""} · ${pctOfDayLabel} of ${dayMeta.shortLabel}`
          : "0 leads",
      activity: getHeatmapActivityLabel(cell.level),
      style: {
        left: `${xPct}%`,
        top: openBelow ? `calc(${rowCenterPct}% + 10px)` : `calc(${rowCenterPct}% - 10px)`,
        transform: openBelow
          ? `translate3d(-${xPct}%, 0, 0)`
          : `translate3d(-${xPct}%, -100%, 0)`,
        transition: heatmapTooltip.animatePos
          ? "left 120ms cubic-bezier(0.22, 1, 0.36, 1), top 120ms cubic-bezier(0.22, 1, 0.36, 1), transform 120ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease-out"
          : "opacity 140ms ease-out",
      } as React.CSSProperties,
    };
  }, [data.dayTotals, data.matrix, heatmapTooltip.animatePos, heatmapTooltip.target]);

  const activeBarTooltipData = useMemo(() => {
    const idx = barTooltip.target;
    if (idx === null) return null;

    if (companionTab === "hour") {
      if (idx < 0 || idx > 23) return null;
      const count = data.hourTotals[idx];
      const pctLabel = formatSharePctLabel(count, data.totalLeads);
      const xPct = (idx / 23) * 100;
      return {
        title: `${formatTooltipSlotTime(idx)} – ${formatTooltipSlotTime((idx + 1) % 24)}`,
        subtitle:
          count > 0
            ? `${count.toLocaleString()} lead${count !== 1 ? "s" : ""} · ${pctLabel} of total`
            : "No leads recorded",
        style: {
          left: `${xPct}%`,
          top: "0px",
          transform: `translate3d(-${xPct}%, 0, 0)`,
          transition: barTooltip.animatePos
            ? "left 120ms cubic-bezier(0.22, 1, 0.36, 1), transform 120ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease-out"
            : "opacity 140ms ease-out",
        } as React.CSSProperties,
      };
    }

    if (companionTab === "day") {
      if (idx < 0 || idx > 6) return null;
      const dayMeta = SAUDI_WEEK_DAYS[idx];
      const count = data.dayTotals[idx];
      const pctLabel = formatSharePctLabel(count, data.totalLeads);
      const xPct = (idx / 6) * 100;
      return {
        title: dayMeta.fullLabel,
        subtitle:
          count > 0
            ? `${count.toLocaleString()} lead${count !== 1 ? "s" : ""} · ${pctLabel} of total`
            : "No leads recorded",
        style: {
          left: `${xPct}%`,
          top: "0px",
          transform: `translate3d(-${xPct}%, 0, 0)`,
          transition: barTooltip.animatePos
            ? "left 120ms cubic-bezier(0.22, 1, 0.36, 1), transform 120ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease-out"
            : "opacity 140ms ease-out",
        } as React.CSSProperties,
      };
    }

    return null;
  }, [barTooltip.animatePos, barTooltip.target, companionTab, data.dayTotals, data.hourTotals, data.totalLeads]);

  const timeSubtitle = gmtOffset ? `${gmtOffset} · ${periodDescription}` : periodDescription;
  const isLoadingEmpty = loading && data.totalLeads === 0;

  return (
    <>
      <section
        aria-label="Lead arrival timing analytics"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-5 items-stretch"
      >
        {/* Left Card: Compact YouTube Studio-style 7x24 Capsule Heatmap */}
        <article
          aria-label="When leads reach out heatmap"
          className="lg:col-span-5 xl:col-span-4 rounded-xl p-3.5 sm:p-4 flex flex-col min-w-0"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-main)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div className="mb-2.5 flex items-baseline justify-between gap-2 min-w-0">
            <h2
              className="text-[13px] font-bold tracking-tight truncate"
              style={{ color: "var(--text-primary)" }}
            >
              When leads reach out
            </h2>
            <span
              className="text-[10px] font-medium whitespace-nowrap shrink-0"
              style={{ color: "var(--text-secondary)" }}
              title={`Local time (${timeSubtitle})`}
            >
              {timeSubtitle}
            </span>
          </div>

          {isLoadingEmpty ? (
            <div className="w-full max-w-xs mx-auto flex-1 flex flex-col gap-0.5 animate-pulse" aria-busy="true">
              <div className="h-3.5 w-full rounded mb-1" style={{ background: "var(--bg-pill)" }} />
              {Array.from({ length: 24 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-2 w-full rounded-full"
                  style={{ background: "var(--bg-pill)" }}
                />
              ))}
            </div>
          ) : data.totalLeads === 0 ? (
            <div
              className="flex-1 min-h-[200px] px-4 py-6 rounded-lg flex flex-col items-center justify-center text-center"
              style={{
                background: "var(--bg-panel)",
                border: "1px solid var(--border-main)",
              }}
            >
              <p className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>
                No arrival data for {periodDescription}.
              </p>
              {filterMode !== "all" && onViewAllTime && (
                <button
                  type="button"
                  onClick={onViewAllTime}
                  className="mt-2.5 min-h-[44px] sm:min-h-0 px-3 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                  style={{
                    background: "var(--bg-pill)",
                    border: "1px solid var(--border-input)",
                    color: "var(--bg-banner)",
                  }}
                >
                  View All Time
                </button>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-2.5 min-w-0">
              <div className="w-full max-w-xs mx-auto">
                {/* Day Column Headers */}
                <div
                  className="grid items-center gap-x-1 sm:gap-x-1.5 mb-1"
                  style={{ gridTemplateColumns: "36px repeat(7, minmax(0, 1fr))" }}
                >
                  <span aria-hidden="true" />
                  {SAUDI_WEEK_DAYS.map((day) => {
                    const count = data.dayTotals[day.index];
                    const isFocusedDay = isSingleDay && data.activeDayIndex === day.index;
                    const isDimmedDay = isSingleDay && data.activeDayIndex !== day.index;
                    return (
                      <button
                        key={day.shortLabel}
                        type="button"
                        disabled={count <= 0}
                        onClick={() => openDayDrilldown(day.index)}
                        aria-label={`${day.fullLabel}: ${count} lead${count !== 1 ? "s" : ""}`}
                        title={`${day.fullLabel} (${count})`}
                        className={`py-0.5 text-center text-[10px] font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] ${
                          count > 0 ? "cursor-pointer hover:bg-[var(--bg-hover)]" : "cursor-default"
                        }`}
                        style={{
                          color: isFocusedDay
                            ? "var(--bg-banner)"
                            : isDimmedDay
                              ? "var(--text-muted)"
                              : "var(--text-secondary)",
                        }}
                      >
                        {day.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* 24x7 Grid + Floating YouTube-style Tooltip Overlay */}
                <div
                  className="relative"
                  onPointerOver={(e) => updateHeatmapHoverFromEvent(e.target)}
                  onFocus={(e) => updateHeatmapHoverFromEvent(e.target)}
                  onPointerLeave={clearHeatmapHover}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      clearHeatmapHover();
                    }
                  }}
                >
                  <HeatmapCapsuleGrid matrix={data.matrix} onSelectCell={openCellDrilldown} />

                  {activeHeatmapTooltipData && (
                    <div
                      role="tooltip"
                      aria-hidden={!heatmapTooltip.visible}
                      className={`pointer-events-none absolute z-30 rounded-xl px-3.5 py-2.5 shadow-lg min-w-[172px] max-w-[240px] ${
                        heatmapTooltip.visible ? "opacity-100" : "opacity-0"
                      }`}
                      style={{
                        ...activeHeatmapTooltipData.style,
                        background: "var(--bg-card)",
                        border: "1px solid var(--border-input)",
                      }}
                    >
                      <p
                        className="text-[13px] font-bold leading-snug whitespace-nowrap tabular-nums"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {activeHeatmapTooltipData.title}
                      </p>
                      <p
                        className="text-[11px] font-medium mt-0.5 leading-snug whitespace-nowrap tabular-nums"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {activeHeatmapTooltipData.countLine}
                      </p>
                      <p
                        className="text-[11px] mt-0.5 leading-snug whitespace-nowrap"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {activeHeatmapTooltipData.activity}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Compact Footer */}
              <div
                className="mt-auto pt-2 flex items-center justify-between gap-2 text-[10px] min-h-[24px]"
                style={{ borderTop: "1px solid var(--border-main)" }}
              >
                <span className="min-w-0 truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {heatmapDefaultReadout}
                </span>

                <div
                  className="flex items-center gap-1 shrink-0"
                  style={{ color: "var(--text-muted)" }}
                  aria-label="Intensity scale from fewer leads to more leads"
                >
                  <span>Less</span>
                  <div className="flex items-center gap-0.5">
                    {LEGEND_LEVELS.map((level) => (
                      <span
                        key={level}
                        className="w-2 h-1.5 rounded-full inline-block"
                        style={{ background: CAPSULE_BG_BY_LEVEL[level] }}
                      />
                    ))}
                  </div>
                  <span>More</span>
                </div>
              </div>
            </div>
          )}
        </article>

        {/* Right Card: Minimal Compact Arrival Distribution Chart */}
        <article
          aria-label="Arrival distribution chart"
          className="lg:col-span-7 xl:col-span-8 rounded-xl p-3.5 sm:p-4 flex flex-col min-w-0"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-main)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          {/* Minimal Header + Segmented Switcher */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h2
              className="text-[13px] font-bold tracking-tight truncate"
              style={{ color: "var(--text-primary)" }}
            >
              Arrival distribution
            </h2>

            <div
              className="inline-flex items-center p-0.5 rounded-lg shrink-0"
              role="tablist"
              aria-label="Distribution chart view"
              style={{
                background: "var(--bg-pill)",
                border: "1px solid var(--border-main)",
              }}
            >
              {(
                [
                  { id: "hour", label: "Hour" },
                  { id: "day", label: "Day" },
                  { id: "channel", label: "Channel" },
                ] as const
              ).map((tab) => {
                const active = companionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleTabChange(tab.id)}
                    className="min-h-[36px] sm:min-h-0 sm:h-6 px-2.5 rounded-[6px] text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                    style={
                      active
                        ? {
                            background: "var(--bg-card)",
                            color: "var(--text-primary)",
                            boxShadow: "var(--shadow-card)",
                          }
                        : {
                            background: "transparent",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isLoadingEmpty ? (
            <div className="flex-1 min-h-[200px] rounded-lg animate-pulse" style={{ background: "var(--bg-pill)" }} />
          ) : data.totalLeads === 0 ? (
            <div
              className="flex-1 min-h-[200px] px-4 py-6 rounded-lg flex items-center justify-center text-center"
              style={{
                background: "var(--bg-panel)",
                border: "1px solid var(--border-main)",
              }}
            >
              <p className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>
                No leads recorded for {periodDescription}.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-2.5 min-w-0">
              {/* Chart Canvas */}
              <div className="flex-1 flex flex-col justify-end min-h-[196px] min-w-0 pt-2">
                {companionTab === "hour" && (
                  <div className="flex-1 flex flex-col justify-end min-w-0">
                    <div className="relative flex-1 min-h-[172px] flex items-stretch gap-2">
                      {/* Y-axis ticks */}
                      <div
                        className="w-7 flex flex-col justify-between text-end text-[9px] tabular-nums pb-0.5 select-none shrink-0"
                        style={{ color: "var(--text-muted)" }}
                        aria-hidden="true"
                      >
                        <span>{hourChartMaxTick}</span>
                        <span>{Math.round(hourChartMaxTick / 2)}</span>
                        <span>0</span>
                      </div>

                      {/* Plot + Smooth Floating Tooltip */}
                      <div
                        className="relative flex-1 min-w-0"
                        onPointerOver={(e) => updateBarHoverFromEvent(e.target)}
                        onFocus={(e) => updateBarHoverFromEvent(e.target)}
                        onPointerLeave={clearBarHover}
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            clearBarHover();
                          }
                        }}
                      >
                        <div className="absolute inset-0 flex flex-col justify-between pointer-events-none" aria-hidden="true">
                          <div className="w-full border-t border-dashed" style={{ borderColor: "var(--border-main)" }} />
                          <div className="w-full border-t border-dashed" style={{ borderColor: "var(--border-main)" }} />
                          <div className="w-full border-t" style={{ borderColor: "var(--border-main)" }} />
                        </div>

                        <HourlyBarGrid
                          hourTotals={data.hourTotals}
                          maxHourCount={data.maxHourCount}
                          maxTick={hourChartMaxTick}
                          onSelectHour={openHourDrilldown}
                        />

                        {activeBarTooltipData && (
                          <div
                            role="tooltip"
                            aria-hidden={!barTooltip.visible}
                            className={`pointer-events-none absolute z-30 rounded-xl px-3 py-2 shadow-lg whitespace-nowrap ${
                              barTooltip.visible ? "opacity-100" : "opacity-0"
                            }`}
                            style={{
                              ...activeBarTooltipData.style,
                              background: "var(--bg-card)",
                              border: "1px solid var(--border-input)",
                            }}
                          >
                            <p
                              className="text-[12px] font-bold leading-snug tabular-nums"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {activeBarTooltipData.title}
                            </p>
                            <p
                              className="text-[11px] mt-0.5 leading-snug tabular-nums"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {activeBarTooltipData.subtitle}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Sparse X-axis labels */}
                    <div className="flex items-center gap-2 mt-1.5" aria-hidden="true">
                      <span className="w-7 shrink-0" />
                      <div
                        className="flex-1 grid gap-0.5 sm:gap-1"
                        style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}
                      >
                        {HOURS.map((hour) => (
                          <span
                            key={hour}
                            className={`text-[9px] font-medium tabular-nums whitespace-nowrap overflow-visible ${
                              hour === 0 ? "text-start" : hour === 23 ? "text-end" : "text-center"
                            }`}
                            style={{ color: "var(--text-muted)" }}
                          >
                            {LABELED_HOURS.has(hour) ? formatCompactHour(hour) : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {companionTab === "day" && (
                  <div className="flex-1 flex flex-col justify-end min-w-0">
                    <div className="relative flex-1 min-h-[172px] flex items-stretch gap-2">
                      <div
                        className="w-7 flex flex-col justify-between text-end text-[9px] tabular-nums pb-0.5 select-none shrink-0"
                        style={{ color: "var(--text-muted)" }}
                        aria-hidden="true"
                      >
                        <span>{dayChartMaxTick}</span>
                        <span>{Math.round(dayChartMaxTick / 2)}</span>
                        <span>0</span>
                      </div>

                      <div
                        className="relative flex-1 min-w-0"
                        onPointerOver={(e) => updateBarHoverFromEvent(e.target)}
                        onFocus={(e) => updateBarHoverFromEvent(e.target)}
                        onPointerLeave={clearBarHover}
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            clearBarHover();
                          }
                        }}
                      >
                        <div className="absolute inset-0 flex flex-col justify-between pointer-events-none" aria-hidden="true">
                          <div className="w-full border-t border-dashed" style={{ borderColor: "var(--border-main)" }} />
                          <div className="w-full border-t border-dashed" style={{ borderColor: "var(--border-main)" }} />
                          <div className="w-full border-t" style={{ borderColor: "var(--border-main)" }} />
                        </div>

                        <DailyBarGrid
                          dayTotals={data.dayTotals}
                          maxDayCount={data.maxDayCount}
                          maxTick={dayChartMaxTick}
                          onSelectDay={openDayDrilldown}
                        />

                        {activeBarTooltipData && (
                          <div
                            role="tooltip"
                            aria-hidden={!barTooltip.visible}
                            className={`pointer-events-none absolute z-30 rounded-xl px-3 py-2 shadow-lg whitespace-nowrap ${
                              barTooltip.visible ? "opacity-100" : "opacity-0"
                            }`}
                            style={{
                              ...activeBarTooltipData.style,
                              background: "var(--bg-card)",
                              border: "1px solid var(--border-input)",
                            }}
                          >
                            <p
                              className="text-[12px] font-bold leading-snug"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {activeBarTooltipData.title}
                            </p>
                            <p
                              className="text-[11px] mt-0.5 leading-snug tabular-nums"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {activeBarTooltipData.subtitle}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 mt-1.5" aria-hidden="true">
                      <span className="w-7 shrink-0" />
                      <div
                        className="flex-1 grid gap-2 sm:gap-3 px-1"
                        style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}
                      >
                        {SAUDI_WEEK_DAYS.map((day) => {
                          const isPeak =
                            data.dayTotals[day.index] > 0 &&
                            data.dayTotals[day.index] === data.maxDayCount;
                          return (
                            <span
                              key={day.index}
                              className="text-center text-[10px] font-semibold"
                              style={{ color: isPeak ? "var(--text-primary)" : "var(--text-muted)" }}
                            >
                              {day.shortLabel}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {companionTab === "channel" && (
                  <div className="flex-1 flex flex-col justify-center gap-2 py-1">
                    {data.channels.map((ch, idx) => {
                      const isTop = idx === 0;
                      return (
                        <button
                          key={ch.key}
                          type="button"
                          onClick={() => openChannelDrilldown(ch)}
                          className="w-full text-start px-2 py-1.5 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className="text-[12px] font-semibold truncate"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {ch.label}
                            </span>
                            <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                              <span
                                className="text-[12px] font-bold"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {ch.count}
                              </span>
                              <span
                                className="text-[10px] font-semibold w-8 text-end"
                                style={{ color: isTop ? "var(--bg-banner)" : "var(--text-secondary)" }}
                              >
                                {formatSharePctLabel(ch.count, data.totalLeads)}
                              </span>
                            </div>
                          </div>
                          <div
                            className="w-full h-2 rounded-full overflow-hidden"
                            style={{ background: "var(--bg-pill)" }}
                          >
                            <div
                              className="h-full rounded-full transition-all duration-200 ease-out"
                              style={{
                                width: `${ch.count > 0 ? Math.max(4, ch.sharePct) : 0}%`,
                                background: isTop ? "var(--bg-banner)" : BAR_ACTIVE_BG,
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Minimal Matching Footer */}
              <div
                className="mt-auto pt-2 flex items-center justify-between gap-2 text-[10px] min-h-[24px]"
                style={{ borderTop: "1px solid var(--border-main)" }}
              >
                <span className="min-w-0 truncate tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {companionDefaultReadout}
                </span>

                {data.unscheduledCount > 0 && (
                  <span className="shrink-0" style={{ color: "var(--text-muted)" }}>
                    {data.unscheduledCount} undated
                  </span>
                )}
              </div>
            </div>
          )}
        </article>
      </section>

      {/* Shared Drill-Down Modal */}
      {drilldown && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          onClick={() => setDrilldown(null)}
        >
          <div className="absolute inset-0 bg-black/35" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={drilldown.title}
            className="relative w-full sm:max-w-[560px] max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-main)",
              boxShadow: "var(--shadow-card)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-5 py-3.5 flex items-center justify-between gap-3 shrink-0"
              style={{ borderBottom: "1px solid var(--border-main)" }}
            >
              <div className="min-w-0">
                <h2 className="text-[14px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
                  {drilldown.title}
                </h2>
                <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
                  {drilldown.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7 flex items-center justify-center rounded-md transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-pill)",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border-input)",
                }}
                aria-label="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-main)]">
              {drilldown.leads.map((lead, idx) => (
                <div
                  key={`${lead.id}-${idx}`}
                  className="px-5 py-2.5 flex items-center justify-between gap-3"
                  style={{ background: idx % 2 === 0 ? "transparent" : "var(--bg-table-alt)" }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold"
                      style={{ background: "var(--bg-selected)", color: "var(--bg-banner)" }}
                    >
                      {(lead.name || "?").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                        {lead.name}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[10px] font-medium tabular-nums" style={{ color: "var(--text-secondary)" }}>
                          {formatLeadTimestamp(lead.createdAtMs)}
                        </span>
                        <span
                          className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded"
                          style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
                        >
                          {lead.channel}
                        </span>
                        <span
                          className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded"
                          style={{ background: "var(--bg-selected)", color: "var(--bg-banner)" }}
                        >
                          {lead.pipeline}
                        </span>
                        {lead.campaign && (
                          <span className="text-[10px] truncate max-w-[160px]" style={{ color: "var(--text-muted)" }}>
                            · {lead.campaign}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrilldown(null);
                      onOpenChat(lead.id);
                    }}
                    className="min-h-[44px] sm:min-h-0 sm:h-7 px-3 sm:px-2.5 rounded-md text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                    style={{
                      background: "var(--bg-pill)",
                      color: "var(--bg-banner)",
                      border: "1px solid var(--border-input)",
                    }}
                  >
                    <MessageSquare className="w-3 h-3" />
                    Chat
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
