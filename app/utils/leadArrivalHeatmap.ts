export type HeatmapFilterMode = "all" | "day" | "week";

export interface HeatmapConversationInput {
  id: string;
  pipeline?: string;
  isGroup?: boolean;
  firstIncomingAt?: number | null;
  firstMessageAt?: number | null;
  createdAt?: string;
  updatedAt?: string;
  lastMessageAt?: number;
  name?: string;
  leadName?: string;
  profileName?: string;
  phone?: string;
  channel?: string;
  metaChannel?: string;
  agent?: string;
  branch?: string;
  source?:
    | {
        campaign?: string;
        [key: string]: unknown;
      }
    | string;
}

export type ArrivalTimestampSource =
  | "firstIncomingAt"
  | "firstMessageAt"
  | "createdAt"
  | "lastMessageAt"
  | "updatedAt"
  | "none";

export interface HeatmapLeadItem {
  id: string;
  name: string;
  phone: string;
  pipeline: string;
  channel: string;
  campaign: string;
  agent: string;
  createdAtMs: number;
  dayIndex: number; // 0 = Sat .. 6 = Fri (Saudi school week)
  hour: number; // 0..23
}

export interface HeatmapDayMeta {
  index: number; // 0 = Sat .. 6 = Fri
  jsDay: number; // 0 = Sun .. 6 = Sat
  shortLabel: string;
  fullLabel: string;
}

export interface HeatmapCell {
  dayIndex: number;
  hour: number;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  leads: HeatmapLeadItem[];
}

export type DaypartKey = "night" | "morning" | "afternoon" | "evening";

export interface HeatmapDaypartSummary {
  key: DaypartKey;
  label: string;
  rangeLabel: string;
  startHour: number;
  endHour: number; // inclusive
  count: number;
  sharePct: number;
  leads: HeatmapLeadItem[];
}

export interface HeatmapPeakHour {
  hour: number;
  shortLabel: string;
  rangeLabel: string;
  count: number;
  sharePct: number;
}

export interface HeatmapPeakDay {
  dayIndex: number;
  shortLabel: string;
  fullLabel: string;
  count: number;
  sharePct: number;
}

export interface HeatmapPeakSlot {
  dayIndex: number;
  dayShortLabel: string;
  dayFullLabel: string;
  hour: number;
  rangeLabel: string;
  count: number;
}

export interface HeatmapChannelSummary {
  key: string;
  label: string;
  subtitle: string;
  count: number;
  sharePct: number;
  leads: HeatmapLeadItem[];
}

export interface LeadArrivalHeatmapData {
  totalLeads: number;
  unscheduledCount: number;
  exactFirstMessageCount: number;
  fallbackCreatedAtCount: number;
  matrix: HeatmapCell[][]; // 7 days (Sat..Fri) x 24 hours
  dayTotals: number[]; // length 7
  dayLeads: HeatmapLeadItem[][]; // length 7
  hourTotals: number[]; // length 24
  hourLeads: HeatmapLeadItem[][]; // length 24
  maxCellCount: number;
  maxHourCount: number;
  maxDayCount: number;
  dayparts: HeatmapDaypartSummary[];
  channels: HeatmapChannelSummary[];
  peakHour: HeatmapPeakHour | null;
  peakDay: HeatmapPeakDay | null;
  peakSlot: HeatmapPeakSlot | null;
  peakDaypart: HeatmapDaypartSummary | null;
  activeDayIndex: number | null; // set when filterMode === 'day'
}

export interface BuildHeatmapOptions {
  filterMode: HeatmapFilterMode;
  periodStartMs: number;
  periodEndMs: number;
  timeZone?: string;
}

/** Saudi school week order: Saturday (0) through Friday (6). */
export const SAUDI_WEEK_DAYS: ReadonlyArray<HeatmapDayMeta> = [
  { index: 0, jsDay: 6, shortLabel: "Sat", fullLabel: "Saturday" },
  { index: 1, jsDay: 0, shortLabel: "Sun", fullLabel: "Sunday" },
  { index: 2, jsDay: 1, shortLabel: "Mon", fullLabel: "Monday" },
  { index: 3, jsDay: 2, shortLabel: "Tue", fullLabel: "Tuesday" },
  { index: 4, jsDay: 3, shortLabel: "Wed", fullLabel: "Wednesday" },
  { index: 5, jsDay: 4, shortLabel: "Thu", fullLabel: "Thursday" },
  { index: 6, jsDay: 5, shortLabel: "Fri", fullLabel: "Friday" },
];

export const DAYPART_DEFINITIONS: ReadonlyArray<{
  key: DaypartKey;
  label: string;
  rangeLabel: string;
  startHour: number;
  endHour: number;
}> = [
  { key: "night", label: "Night", rangeLabel: "12 AM – 6 AM", startHour: 0, endHour: 5 },
  { key: "morning", label: "Morning", rangeLabel: "6 AM – 12 PM", startHour: 6, endHour: 11 },
  { key: "afternoon", label: "Afternoon", rangeLabel: "12 PM – 6 PM", startHour: 12, endHour: 17 },
  { key: "evening", label: "Evening", rangeLabel: "6 PM – 12 AM", startHour: 18, endHour: 23 },
];

const WEEKDAY_SHORT_TO_JS_DAY: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const tzFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getTzPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = tzFormatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      hourCycle: "h23",
    });
    tzFormatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Converts standard JS Date.getDay() (0=Sun..6=Sat) to Saudi week index (0=Sat..6=Fri). */
export function jsDayToSaudiWeekIndex(jsDay: number): number {
  return jsDay === 6 ? 0 : jsDay + 1;
}

/** Extracts Saudi week day index (0=Sat..6=Fri) and 24-hour clock hour (0..23). */
export function getDayAndHour(
  timestampMs: number,
  timeZone?: string
): { dayIndex: number; hour: number } {
  const date = new Date(timestampMs);
  if (!timeZone) {
    return {
      dayIndex: jsDayToSaudiWeekIndex(date.getDay()),
      hour: date.getHours(),
    };
  }

  const parts = getTzPartsFormatter(timeZone).formatToParts(date);
  let weekdayStr = "";
  let hourStr = "";
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.type === "weekday") weekdayStr = p.value;
    else if (p.type === "hour") hourStr = p.value;
  }

  const jsDay = WEEKDAY_SHORT_TO_JS_DAY[weekdayStr] ?? date.getDay();
  const parsedHour = Number.parseInt(hourStr, 10);
  const hour = Number.isFinite(parsedHour) ? parsedHour % 24 : date.getHours();

  return {
    dayIndex: jsDayToSaudiWeekIndex(jsDay),
    hour,
  };
}

/** Formats hour (0..23) as compact label for dense column headers: "12a", "1a", ..., "12p", "11p". */
export function formatCompactHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12a";
  if (h < 12) return `${h}a`;
  if (h === 12) return "12p";
  return `${h - 12}p`;
}

/** Formats hour (0..23) as short 12-hour label: "12 AM", "1 AM", ..., "11 PM". */
export function formatHourShort(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

/** Formats hour (0..23) in YouTube-style padded tooltip format: "12:00 AM", "03:00 PM". */
export function formatTooltipSlotTime(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h < 12 ? "AM" : "PM";
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${String(displayHour).padStart(2, "0")}:00 ${suffix}`;
}

/** Returns a concise human-readable activity label for a 0..4 heatmap intensity level. */
export function getHeatmapActivityLabel(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 4:
      return "Most leads reach out";
    case 3:
      return "Many leads reach out";
    case 2:
      return "Some leads reach out";
    case 1:
      return "Few leads reach out";
    default:
      return "No leads recorded";
  }
}

/** Formats an hour slot (0..23) as a full range: "8 PM – 9 PM". */
export function formatHourRange(hour: number): string {
  const start = ((hour % 24) + 24) % 24;
  const end = (start + 1) % 24;
  return `${formatHourShort(start)} – ${formatHourShort(end)}`;
}

/**
 * Maps a cell count to a 0..4 heatmap intensity level relative to maxCount.
 * Used directly for small/sparse datasets where quantile ranking would over-amplify 1-2 leads.
 */
export function getHeatmapIntensityLevel(
  count: number,
  maxCount: number
): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || maxCount <= 0) return 0;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

/**
 * Assigns 0..4 intensity levels across a 7x24 matrix.
 * When at least 8 cells are active, uses quartile ranking across non-zero counts so a single
 * bulk-import spike cannot wash out every other hour into the same pale color.
 */
export function assignMatrixIntensityLevels(matrix: HeatmapCell[][]): void {
  const nonZeroCounts: number[] = [];
  let maxCellCount = 0;

  for (let d = 0; d < matrix.length; d++) {
    for (let h = 0; h < matrix[d].length; h++) {
      const count = matrix[d][h].count;
      if (count > 0) {
        nonZeroCounts.push(count);
        if (count > maxCellCount) maxCellCount = count;
      }
    }
  }

  if (nonZeroCounts.length < 8) {
    for (let d = 0; d < matrix.length; d++) {
      for (let h = 0; h < matrix[d].length; h++) {
        matrix[d][h].level = getHeatmapIntensityLevel(matrix[d][h].count, maxCellCount);
      }
    }
    return;
  }

  nonZeroCounts.sort((a, b) => a - b);
  const lastIdx = nonZeroCounts.length - 1;
  const q1 = nonZeroCounts[Math.floor(lastIdx * 0.25)];
  const q2 = nonZeroCounts[Math.floor(lastIdx * 0.5)];
  const q3 = nonZeroCounts[Math.floor(lastIdx * 0.75)];

  // If values are nearly identical (flat distribution), fall back to max-ratio scaling
  if (q1 === maxCellCount) {
    for (let d = 0; d < matrix.length; d++) {
      for (let h = 0; h < matrix[d].length; h++) {
        matrix[d][h].level = getHeatmapIntensityLevel(matrix[d][h].count, maxCellCount);
      }
    }
    return;
  }

  for (let d = 0; d < matrix.length; d++) {
    for (let h = 0; h < matrix[d].length; h++) {
      const cell = matrix[d][h];
      if (cell.count <= 0) {
        cell.level = 0;
      } else if (cell.count <= q1) {
        cell.level = 1;
      } else if (cell.count <= q2) {
        cell.level = 2;
      } else if (cell.count <= q3) {
        cell.level = 3;
      } else {
        cell.level = 4;
      }
    }
  }
}

function getLeadCampaignLabel(c: HeatmapConversationInput): string {
  if (typeof c.source === "object" && c.source !== null && typeof c.source.campaign === "string" && c.source.campaign.trim()) {
    return c.source.campaign.trim();
  }
  if (typeof c.source === "string" && c.source.trim() && c.source.trim() !== "direct") {
    return c.source.trim();
  }
  return "Organic / Direct";
}

function getLeadDisplayName(c: HeatmapConversationInput): string {
  return (
    (typeof c.leadName === "string" && c.leadName.trim()) ||
    (typeof c.profileName === "string" && c.profileName.trim()) ||
    (typeof c.name === "string" && c.name.trim()) ||
    (typeof c.phone === "string" && c.phone.trim()) ||
    c.id
  );
}

/**
 * Formats a UTC offset (in minutes east of UTC, e.g. 120 for GMT+02:00)
 * as a clean GMT label. Defaults to the current runtime's local timezone offset.
 */
export function formatGmtOffsetLabel(offsetEastMinutes?: number): string {
  const rawOffset =
    typeof offsetEastMinutes === "number" && Number.isFinite(offsetEastMinutes)
      ? offsetEastMinutes
      : -new Date().getTimezoneOffset();
  const sign = rawOffset >= 0 ? "+" : "-";
  const absMin = Math.abs(Math.round(rawOffset));
  const hh = String(Math.floor(absMin / 60)).padStart(2, "0");
  const mm = String(absMin % 60).padStart(2, "0");
  return `GMT${sign}${hh}:${mm}`;
}

/** Computes a clean even upper tick for bar chart Y-axes so midpoint is always an integer. */
export function computeChartMaxTick(rawMax: number): number {
  if (rawMax <= 0) return 0;
  if (rawMax <= 2) return 2;
  if (rawMax <= 4) return 4;
  return rawMax % 2 === 0 ? rawMax : rawMax + 1;
}

function getLeadChannelMeta(c: HeatmapConversationInput): {
  key: string;
  label: string;
  subtitle: string;
} {
  const base = (c.channel || "WA").trim().toUpperCase();
  const meta = c.metaChannel ? c.metaChannel.trim().toUpperCase() : "";
  if (base === "WA" && meta === "IG") {
    return {
      key: "ig_to_wa",
      label: "Instagram → WhatsApp",
      subtitle: "Lead Form unified to WhatsApp",
    };
  }
  if (base === "WA" && meta === "FB") {
    return {
      key: "fb_to_wa",
      label: "Facebook → WhatsApp",
      subtitle: "Lead Form unified to WhatsApp",
    };
  }
  if (base === "WA") {
    return {
      key: "wa",
      label: "WhatsApp",
      subtitle: "Direct chat & Click-to-WhatsApp",
    };
  }
  if (base === "IG") {
    return {
      key: "ig",
      label: "Instagram DM",
      subtitle: "Direct Instagram messages",
    };
  }
  if (base === "FB") {
    return {
      key: "fb",
      label: "Facebook Messenger",
      subtitle: "Direct Page messages",
    };
  }
  if (base === "TT") {
    return {
      key: "tt",
      label: "TikTok DM",
      subtitle: "Direct TikTok messages",
    };
  }
  return {
    key: base.toLowerCase(),
    label: base,
    subtitle: "Other messaging channel",
  };
}

function getLeadChannelLabel(c: HeatmapConversationInput): string {
  const base = (c.channel || "WA").trim().toUpperCase();
  const meta = c.metaChannel ? c.metaChannel.trim().toUpperCase() : "";
  if (meta && meta !== base) {
    return `${meta} → ${base}`;
  }
  return base;
}

function computeSharePct(count: number, total: number): number {
  if (total <= 0 || count <= 0) return 0;
  return Math.round((count / total) * 100);
}

/** Formats a share percentage accurately, displaying "<1%" instead of "0%" for small non-zero shares. */
export function formatSharePctLabel(count: number, total: number): string {
  if (total <= 0 || count <= 0) return "0%";
  const exact = (count / total) * 100;
  if (exact < 0.5) return "<1%";
  return `${Math.round(exact)}%`;
}

const SECONDS_THRESHOLD = 10_000_000_000;

function parseValidTimestamp(val?: string | number | null): number {
  if (val === undefined || val === null || val === "") return 0;
  if (typeof val === "number") {
    if (!Number.isFinite(val) || val <= 0) return 0;
    return val < SECONDS_THRESHOLD ? Math.round(val * 1000) : Math.round(val);
  }
  const numeric = Number(val);
  if (Number.isFinite(numeric) && numeric > 0 && /^\d+(\.\d+)?$/.test(val.trim())) {
    return numeric < SECONDS_THRESHOLD ? Math.round(numeric * 1000) : Math.round(numeric);
  }
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function isGroupLeadRecord(c: HeatmapConversationInput): boolean {
  if (c.isGroup) return true;
  const id = (c.id || "").trim().toLowerCase();
  return (
    id.endsWith("@g.us") ||
    id.startsWith("grp_") ||
    id.startsWith("op_grp_") ||
    id.startsWith("fin_grp_")
  );
}

/**
 * Resolves a lead's true first-message arrival timestamp along with its provenance:
 * 1. `firstIncomingAt` (earliest non-deleted incoming lead message)
 * 2. `firstMessageAt` (earliest non-deleted message if staff initiated)
 * 3. `createdAt` (document creation fallback)
 * 4. `lastMessageAt` -> `updatedAt`
 */
export function resolveLeadArrivalTimeWithSource(
  c: Pick<
    HeatmapConversationInput,
    "firstIncomingAt" | "firstMessageAt" | "createdAt" | "lastMessageAt" | "updatedAt"
  >
): { timestampMs: number; source: ArrivalTimestampSource } {
  const firstIn = parseValidTimestamp(c.firstIncomingAt);
  if (firstIn > 0) return { timestampMs: firstIn, source: "firstIncomingAt" };

  const firstAny = parseValidTimestamp(c.firstMessageAt);
  if (firstAny > 0) return { timestampMs: firstAny, source: "firstMessageAt" };

  const created = parseValidTimestamp(c.createdAt);
  if (created > 0) return { timestampMs: created, source: "createdAt" };

  const lastMsg = parseValidTimestamp(c.lastMessageAt);
  if (lastMsg > 0) return { timestampMs: lastMsg, source: "lastMessageAt" };

  const updated = parseValidTimestamp(c.updatedAt);
  if (updated > 0) return { timestampMs: updated, source: "updatedAt" };

  return { timestampMs: 0, source: "none" };
}

/** Resolves a lead's canonical first-message arrival timestamp in epoch milliseconds. */
export function resolveLeadArrivalTime(
  c: Pick<
    HeatmapConversationInput,
    "firstIncomingAt" | "firstMessageAt" | "createdAt" | "lastMessageAt" | "updatedAt"
  >
): number {
  return resolveLeadArrivalTimeWithSource(c).timestampMs;
}

/**
 * Aggregates admissions pipeline leads into a 7x24 (Saudi week Sat..Fri x 0..23h)
 * arrival heatmap based on each lead's first-contact creation timestamp.
 */
export function buildLeadArrivalHeatmap(
  conversations: ReadonlyArray<HeatmapConversationInput>,
  options: BuildHeatmapOptions
): LeadArrivalHeatmapData {
  const { filterMode, periodStartMs, periodEndMs, timeZone } = options;

  const matrix: HeatmapCell[][] = Array.from({ length: 7 }, (_, dayIndex) =>
    Array.from({ length: 24 }, (_, hour) => ({
      dayIndex,
      hour,
      count: 0,
      level: 0 as 0 | 1 | 2 | 3 | 4,
      leads: [],
    }))
  );
  const dayTotals = new Array<number>(7).fill(0);
  const dayLeads: HeatmapLeadItem[][] = Array.from({ length: 7 }, () => []);
  const hourTotals = new Array<number>(24).fill(0);
  const hourLeads: HeatmapLeadItem[][] = Array.from({ length: 24 }, () => []);
  const daypartBuckets: Record<DaypartKey, HeatmapLeadItem[]> = {
    night: [],
    morning: [],
    afternoon: [],
    evening: [],
  };
  const channelMap = new Map<
    string,
    { key: string; label: string; subtitle: string; leads: HeatmapLeadItem[] }
  >();

  let totalLeads = 0;
  let unscheduledCount = 0;
  let exactFirstMessageCount = 0;
  let fallbackCreatedAtCount = 0;

  for (let i = 0; i < conversations.length; i++) {
    const c = conversations[i];
    if (isGroupLeadRecord(c)) continue;
    const isPipelineLead = (c.pipeline || "").toLowerCase().trim() !== "direct";
    if (!isPipelineLead) continue;

    const { timestampMs: arrivalTs, source: tsSource } = resolveLeadArrivalTimeWithSource(c);

    if (filterMode !== "all") {
      if (arrivalTs <= 0 || arrivalTs < periodStartMs || arrivalTs > periodEndMs) {
        continue;
      }
    } else if (arrivalTs <= 0) {
      unscheduledCount += 1;
      continue;
    }

    if (tsSource === "firstIncomingAt" || tsSource === "firstMessageAt") {
      exactFirstMessageCount += 1;
    } else {
      fallbackCreatedAtCount += 1;
    }

    const { dayIndex, hour } = getDayAndHour(arrivalTs, timeZone);
    const leadItem: HeatmapLeadItem = {
      id: c.id,
      name: getLeadDisplayName(c),
      phone: c.phone || "",
      pipeline: c.pipeline || "New",
      channel: getLeadChannelLabel(c),
      campaign: getLeadCampaignLabel(c),
      agent: c.agent || "Unassigned",
      createdAtMs: arrivalTs,
      dayIndex,
      hour,
    };

    const cell = matrix[dayIndex][hour];
    cell.count += 1;
    cell.leads.push(leadItem);
    dayTotals[dayIndex] += 1;
    dayLeads[dayIndex].push(leadItem);
    hourTotals[hour] += 1;
    hourLeads[hour].push(leadItem);
    totalLeads += 1;

    const channelMeta = getLeadChannelMeta(c);
    let channelEntry = channelMap.get(channelMeta.key);
    if (!channelEntry) {
      channelEntry = { ...channelMeta, leads: [] };
      channelMap.set(channelMeta.key, channelEntry);
    }
    channelEntry.leads.push(leadItem);

    if (hour <= 5) daypartBuckets.night.push(leadItem);
    else if (hour <= 11) daypartBuckets.morning.push(leadItem);
    else if (hour <= 17) daypartBuckets.afternoon.push(leadItem);
    else daypartBuckets.evening.push(leadItem);
  }

  let maxCellCount = 0;
  let peakSlot: HeatmapPeakSlot | null = null;

  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const cell = matrix[d][h];
      if (cell.leads.length > 1) {
        cell.leads.sort((a, b) => b.createdAtMs - a.createdAtMs);
      }
      if (cell.count > maxCellCount) {
        maxCellCount = cell.count;
        const dayMeta = SAUDI_WEEK_DAYS[d];
        peakSlot = {
          dayIndex: d,
          dayShortLabel: dayMeta.shortLabel,
          dayFullLabel: dayMeta.fullLabel,
          hour: h,
          rangeLabel: formatHourRange(h),
          count: cell.count,
        };
      }
    }
  }

  // Assign intensity levels (quartile-based when >= 8 active cells to prevent outlier washout)
  assignMatrixIntensityLevels(matrix);

  let maxHourCount = 0;
  let peakHourIdx = -1;
  for (let h = 0; h < 24; h++) {
    if (hourLeads[h].length > 1) {
      hourLeads[h].sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    if (hourTotals[h] > maxHourCount) {
      maxHourCount = hourTotals[h];
      peakHourIdx = h;
    }
  }

  const peakHour: HeatmapPeakHour | null =
    peakHourIdx >= 0 && maxHourCount > 0
      ? {
          hour: peakHourIdx,
          shortLabel: formatHourShort(peakHourIdx),
          rangeLabel: formatHourRange(peakHourIdx),
          count: maxHourCount,
          sharePct: computeSharePct(maxHourCount, totalLeads),
        }
      : null;

  let maxDayCount = 0;
  let peakDayIdx = -1;
  for (let d = 0; d < 7; d++) {
    if (dayLeads[d].length > 1) {
      dayLeads[d].sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    if (dayTotals[d] > maxDayCount) {
      maxDayCount = dayTotals[d];
      peakDayIdx = d;
    }
  }

  const peakDay: HeatmapPeakDay | null =
    peakDayIdx >= 0 && maxDayCount > 0
      ? {
          dayIndex: peakDayIdx,
          shortLabel: SAUDI_WEEK_DAYS[peakDayIdx].shortLabel,
          fullLabel: SAUDI_WEEK_DAYS[peakDayIdx].fullLabel,
          count: maxDayCount,
          sharePct: computeSharePct(maxDayCount, totalLeads),
        }
      : null;

  const dayparts: HeatmapDaypartSummary[] = DAYPART_DEFINITIONS.map((def) => {
    const leads = daypartBuckets[def.key];
    if (leads.length > 1) {
      leads.sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    return {
      ...def,
      count: leads.length,
      sharePct: computeSharePct(leads.length, totalLeads),
      leads,
    };
  });

  let peakDaypart: HeatmapDaypartSummary | null = null;
  for (let i = 0; i < dayparts.length; i++) {
    if (dayparts[i].count > 0 && (!peakDaypart || dayparts[i].count > peakDaypart.count)) {
      peakDaypart = dayparts[i];
    }
  }

  const channels: HeatmapChannelSummary[] = Array.from(channelMap.values())
    .map((entry) => {
      if (entry.leads.length > 1) {
        entry.leads.sort((a, b) => b.createdAtMs - a.createdAtMs);
      }
      return {
        key: entry.key,
        label: entry.label,
        subtitle: entry.subtitle,
        count: entry.leads.length,
        sharePct: computeSharePct(entry.leads.length, totalLeads),
        leads: entry.leads,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const activeDayIndex =
    filterMode === "day" && periodStartMs > 0
      ? getDayAndHour(periodStartMs, timeZone).dayIndex
      : null;

  return {
    totalLeads,
    unscheduledCount,
    exactFirstMessageCount,
    fallbackCreatedAtCount,
    matrix,
    dayTotals,
    dayLeads,
    hourTotals,
    hourLeads,
    maxCellCount,
    maxHourCount,
    maxDayCount,
    dayparts,
    channels,
    peakHour,
    peakDay,
    peakSlot,
    peakDaypart,
    activeDayIndex,
  };
}
