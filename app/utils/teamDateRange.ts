/**
 * Pure, DST-safe calendar date and custom range utilities for Team Activities (`/team-performance`).
 * Week boundaries follow the school's Saudi / Cairo week (Saturday–Friday).
 */

export type TeamDateFilterMode = "all" | "day" | "week" | "range";

export type CustomRangeShortcutId =
  | "month_to_date"
  | "last_7_days"
  | "last_14_days"
  | "last_30_days"
  | "this_month"
  | "last_month";

export interface NormalizedCustomRange {
  startIso: string;
  endIso: string;
  startDate: Date;
  endDate: Date;
  startMs: number;
  endMs: number;
  dayCount: number;
}

export interface TeamDateQueryState {
  filterMode: TeamDateFilterMode;
  currentDateIso: string;
  customStartDate: string;
  customEndDate: string;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const FULL_DAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function getDayStart(from: Date): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate(), 0, 0, 0, 0);
}

export function getDayEnd(from: Date): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate(), 23, 59, 59, 999);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0);
}

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatIsoDateFromMs(timestamp: number): string {
  return formatIsoDate(new Date(timestamp));
}

/**
 * Parses a strict `YYYY-MM-DD` calendar date string in local time.
 * Rejects impossible calendar dates such as `2026-02-30` or `2026-13-01`.
 */
export function parseIsoDateLocal(val?: string | null): Date | null {
  if (!val) return null;
  const match = ISO_DATE_RE.exec(val.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const parsed = new Date(y, m - 1, d, 0, 0, 0, 0);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

export function isValidIsoDate(val?: string | null): boolean {
  return parseIsoDateLocal(val) !== null;
}

export function parseIsoDateOrFallback(val: string | null | undefined, fallback: Date): Date {
  return parseIsoDateLocal(val) ?? getDayStart(fallback);
}

/** Returns Saturday 00:00:00.000 of the Saudi / Cairo week containing `from`. */
export function getWeekStart(from: Date): Date {
  const day = from.getDay();
  const diff = day === 6 ? 0 : day + 1;
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - diff, 0, 0, 0, 0);
}

/** Returns Friday 23:59:59.999 of the week starting at `weekStart`. */
export function getWeekEnd(weekStart: Date): Date {
  return new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 6,
    23,
    59,
    59,
    999
  );
}

/**
 * Counts inclusive calendar days between `startDate` and `endDate` using UTC midnight
 * arithmetic so Daylight Saving Time transitions never produce off-by-one counts.
 */
export function countInclusiveDays(startDate: Date, endDate: Date): number {
  const startUtc = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const endUtc = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const diffDays = Math.round(Math.abs(endUtc - startUtc) / MS_PER_DAY);
  return diffDays + 1;
}

export function formatRangeDayCount(dayCount: number): string {
  const safe = Math.max(1, Math.floor(dayCount));
  return safe === 1 ? "1 day" : `${safe} days`;
}

export function formatDayLabel(d: Date): string {
  return FULL_DAY_FORMATTER.format(d);
}

export function formatRangeLabel(start: Date, end: Date): string {
  const startYr = start.getFullYear() !== end.getFullYear() ? `, ${start.getFullYear()}` : "";
  const endYr = `, ${end.getFullYear()}`;
  return `${SHORT_DATE_FORMATTER.format(start)}${startYr} – ${SHORT_DATE_FORMATTER.format(end)}${endYr}`;
}

export function formatCustomRangeSummary(start: Date, end: Date): string {
  if (formatIsoDate(start) === formatIsoDate(end)) {
    return formatDayLabel(start);
  }
  return formatRangeLabel(start, end);
}

/**
 * Normalizes a custom `[startIso, endIso]` range into ordered, full-day `[00:00:00.000, 23:59:59.999]`
 * bounds with inclusive calendar day count.
 */
export function normalizeCustomRange(
  startIso: string,
  endIso: string,
  fallbackDate: Date = new Date()
): NormalizedCustomRange {
  const safeFallback = getDayStart(fallbackDate);
  const parsedA = parseIsoDateLocal(startIso);
  const parsedB = parseIsoDateLocal(endIso);
  const a = parsedA ?? parsedB ?? safeFallback;
  const b = parsedB ?? parsedA ?? safeFallback;

  const startDay = a.getTime() <= b.getTime() ? a : b;
  const endDay = a.getTime() <= b.getTime() ? b : a;
  const startDate = getDayStart(startDay);
  const endDate = getDayEnd(endDay);

  return {
    startIso: formatIsoDate(startDate),
    endIso: formatIsoDate(endDay),
    startDate,
    endDate,
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
    dayCount: countInclusiveDays(startDate, endDay),
  };
}

/**
 * Resolves a quick range shortcut relative to `today`.
 */
export function resolveRangeShortcut(
  shortcut: CustomRangeShortcutId,
  today: Date = new Date()
): { startIso: string; endIso: string } {
  const todayDay = getDayStart(today);
  const y = todayDay.getFullYear();
  const m = todayDay.getMonth();

  switch (shortcut) {
    case "month_to_date": {
      const start = new Date(y, m, 1, 0, 0, 0, 0);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(todayDay) };
    }
    case "this_month": {
      const start = new Date(y, m, 1, 0, 0, 0, 0);
      const end = new Date(y, m + 1, 0, 0, 0, 0, 0);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(end) };
    }
    case "last_month": {
      const start = new Date(y, m - 1, 1, 0, 0, 0, 0);
      const end = new Date(y, m, 0, 0, 0, 0, 0);
      return { startIso: formatIsoDate(start), endIso: formatIsoDate(end) };
    }
    case "last_7_days": {
      return { startIso: formatIsoDate(addDays(todayDay, -6)), endIso: formatIsoDate(todayDay) };
    }
    case "last_14_days": {
      return { startIso: formatIsoDate(addDays(todayDay, -13)), endIso: formatIsoDate(todayDay) };
    }
    case "last_30_days": {
      return { startIso: formatIsoDate(addDays(todayDay, -29)), endIso: formatIsoDate(todayDay) };
    }
  }
}

/**
 * Parses URL search parameters (`period`, `date`, `from`, `to`) into an initial Team Activities date state.
 * Returns `null` when no valid date filter parameters are present.
 */
export function parseTeamDateQueryParams(
  params: Pick<URLSearchParams, "get">,
  today: Date = new Date()
): TeamDateQueryState | null {
  const todayDay = getDayStart(today);
  const todayIso = formatIsoDate(todayDay);
  const defaultRange = resolveRangeShortcut("month_to_date", todayDay);

  const rawPeriod = (params.get("period") || "").trim().toLowerCase();
  const rawFrom = (params.get("from") || "").trim();
  const rawTo = (params.get("to") || "").trim();
  const rawDate = (params.get("date") || "").trim();

  if (rawPeriod === "range" || rawPeriod === "custom" || rawFrom || rawTo) {
    const validFrom = isValidIsoDate(rawFrom) ? rawFrom : null;
    const validTo = isValidIsoDate(rawTo) ? rawTo : null;
    if (!validFrom && !validTo) {
      return rawPeriod === "range" || rawPeriod === "custom"
        ? {
            filterMode: "range",
            currentDateIso: todayIso,
            customStartDate: defaultRange.startIso,
            customEndDate: defaultRange.endIso,
          }
        : null;
    }
    const norm = normalizeCustomRange(validFrom || validTo || todayIso, validTo || validFrom || todayIso, todayDay);
    return {
      filterMode: "range",
      currentDateIso: todayIso,
      customStartDate: norm.startIso,
      customEndDate: norm.endIso,
    };
  }

  if (rawPeriod === "day" || rawPeriod === "week") {
    const validDate = isValidIsoDate(rawDate) ? rawDate : todayIso;
    return {
      filterMode: rawPeriod,
      currentDateIso: validDate,
      customStartDate: defaultRange.startIso,
      customEndDate: defaultRange.endIso,
    };
  }

  if (rawPeriod === "all") {
    return {
      filterMode: "all",
      currentDateIso: todayIso,
      customStartDate: defaultRange.startIso,
      customEndDate: defaultRange.endIso,
    };
  }

  return null;
}

/**
 * Serializes the active date filter into URL query parameters while preserving unrelated params (e.g. `agent`).
 */
export function buildTeamDateQueryString(
  currentSearch: string,
  state: TeamDateQueryState
): string {
  const params = new URLSearchParams(currentSearch.startsWith("?") ? currentSearch.slice(1) : currentSearch);
  params.delete("period");
  params.delete("date");
  params.delete("from");
  params.delete("to");
  params.delete("restore");

  if (state.filterMode === "range") {
    params.set("period", "range");
    if (isValidIsoDate(state.customStartDate)) params.set("from", state.customStartDate);
    if (isValidIsoDate(state.customEndDate)) params.set("to", state.customEndDate);
  } else if (state.filterMode === "day" || state.filterMode === "week") {
    params.set("period", state.filterMode);
    if (isValidIsoDate(state.currentDateIso)) params.set("date", state.currentDateIso);
  }

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}
