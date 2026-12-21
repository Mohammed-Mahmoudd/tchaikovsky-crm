import type { InboxFilter, InboxMode } from "./inboxFilters";

/** Non-sensitive UI preference key (per-device & per-user, preserved across sign-out). */
export const INBOX_FILTER_USAGE_STORAGE_KEY = "tchaikovsky-inbox-filter-usage-v1";

const MAX_STORED_SCOPES = 24;
const MAX_COUNT_BEFORE_DECAY = 60;
const PROMOTION_HYSTERESIS_MARGIN = 2;

export const PINNED_DYNAMIC_FILTER_COUNT = 3;

export const DEFAULT_PINNED_OPERATION_FILTERS: ReadonlyArray<InboxFilter> = [
  "Renewals",
  "Unread",
  "Mine",
];

export const DEFAULT_PINNED_FINANCE_FILTERS: ReadonlyArray<InboxFilter> = [
  "Unread",
  "Mine",
  "Groups",
];

export const DEFAULT_PINNED_ADMISSIONS_FILTERS: ReadonlyArray<InboxFilter> = [
  "Mine",
  "Unassigned",
  "WA",
];

export const INBOX_FOLDER_FILTERS: ReadonlySet<InboxFilter> = new Set<InboxFilter>([
  "Saved",
  "DONE",
  "Archived",
]);

export type InboxFilterUsageCounts = Partial<Record<InboxFilter, number>>;

export interface InboxFilterUsageStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface InboxFilterPartitions {
  /** Always starts with `"All"`, followed by up to 3 most frequently used filters. */
  pinnedFilters: InboxFilter[];
  /** Remaining status/channel/view filters placed inside the `More` menu. */
  overflowViewFilters: InboxFilter[];
  /** Remaining folder filters (`Saved`, `DONE`, `Archived`) placed inside the `More` menu. */
  overflowFolderFilters: InboxFilter[];
}

export function getInboxFilterUsageScope(
  userScope: string | null,
  inboxMode: InboxMode
): string | null {
  if (!userScope) return null;
  return `${userScope}::${inboxMode}`;
}

export function getDefaultPinnedFilters(inboxMode: InboxMode): ReadonlyArray<InboxFilter> {
  if (inboxMode === "operation") return DEFAULT_PINNED_OPERATION_FILTERS;
  if (inboxMode === "finance") return DEFAULT_PINNED_FINANCE_FILTERS;
  return DEFAULT_PINNED_ADMISSIONS_FILTERS;
}

function parseUsageStore(
  raw: string | null
): Record<string, Record<string, number>> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, Record<string, number>> = {};
    for (const [scopeKey, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const counts: Record<string, number> = {};
      for (const [filterKey, val] of Object.entries(entry as Record<string, unknown>)) {
        if (typeof val === "number" && Number.isFinite(val) && val > 0) {
          counts[filterKey] = Math.floor(val);
        }
      }
      clean[scopeKey] = counts;
    }
    return clean;
  } catch {
    return {};
  }
}

export function readStoredInboxFilterUsage(
  storage: InboxFilterUsageStorageLike | null | undefined,
  scopeKey: string | null
): InboxFilterUsageCounts {
  if (!storage || !scopeKey) return {};
  try {
    const store = parseUsageStore(storage.getItem(INBOX_FILTER_USAGE_STORAGE_KEY));
    return (store[scopeKey] as InboxFilterUsageCounts) || {};
  } catch {
    return {};
  }
}

export function writeStoredInboxFilterUsage(
  storage: InboxFilterUsageStorageLike | null | undefined,
  scopeKey: string | null,
  counts: InboxFilterUsageCounts
): boolean {
  if (!storage || !scopeKey) return false;
  try {
    const existing = parseUsageStore(storage.getItem(INBOX_FILTER_USAGE_STORAGE_KEY));
    const cleanCounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(counts)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        cleanCounts[k] = Math.floor(v);
      }
    }

    delete existing[scopeKey];
    existing[scopeKey] = cleanCounts;

    const entries = Object.entries(existing);
    const trimmed =
      entries.length > MAX_STORED_SCOPES
        ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_SCOPES))
        : existing;

    storage.setItem(INBOX_FILTER_USAGE_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

/**
 * Increments a filter's usage counter (ignoring `"All"`, which is permanently pinned).
 * Applies gentle half-decay when any counter hits `MAX_COUNT_BEFORE_DECAY` so recent
 * workflow changes can still rise over older habits.
 */
export function recordInboxFilterSelection(
  prevCounts: InboxFilterUsageCounts,
  filter: InboxFilter
): InboxFilterUsageCounts {
  if (filter === "All") return prevCounts;
  const next: InboxFilterUsageCounts = { ...prevCounts };
  const updated = (next[filter] ?? 0) + 1;
  next[filter] = updated;

  if (updated >= MAX_COUNT_BEFORE_DECAY) {
    for (const key of Object.keys(next) as InboxFilter[]) {
      const val = next[key] ?? 0;
      const decayed = Math.floor(val / 2);
      if (decayed > 0) {
        next[key] = decayed;
      } else {
        delete next[key];
      }
    }
  }
  return next;
}

/**
 * Computes the initial pinned dynamic filters (excluding `"All"`) sorted by recorded
 * usage frequency, falling back to role/inbox-mode defaults on ties or first visit.
 */
export function computeInitialPinnedDynamicFilters({
  availableFilters,
  inboxMode,
  usageCounts,
  maxPinned = PINNED_DYNAMIC_FILTER_COUNT,
}: {
  availableFilters: ReadonlyArray<InboxFilter>;
  inboxMode: InboxMode;
  usageCounts: InboxFilterUsageCounts;
  maxPinned?: number;
}): InboxFilter[] {
  const candidates = availableFilters.filter((f) => f !== "All");
  const defaults = getDefaultPinnedFilters(inboxMode);
  const defaultRank = new Map<InboxFilter, number>();
  defaults.forEach((f, idx) => defaultRank.set(f, idx));

  const originalRank = new Map<InboxFilter, number>();
  candidates.forEach((f, idx) => originalRank.set(f, idx));

  const sorted = [...candidates].sort((a, b) => {
    const countA = usageCounts[a] ?? 0;
    const countB = usageCounts[b] ?? 0;
    if (countA !== countB) return countB - countA;

    const defA = defaultRank.has(a) ? (defaultRank.get(a) as number) : Number.MAX_SAFE_INTEGER;
    const defB = defaultRank.has(b) ? (defaultRank.get(b) as number) : Number.MAX_SAFE_INTEGER;
    if (defA !== defB) return defA - defB;

    return (originalRank.get(a) ?? 0) - (originalRank.get(b) ?? 0);
  });

  return sorted.slice(0, Math.max(0, maxPinned));
}

/**
 * Updates the current pinned dynamic slots cleanly without jarring mid-session reshuffles:
 * - Clicking an already-pinned filter keeps every slot in its exact position.
 * - Clicking an overflow filter promotes it into the lowest-usage pinned slot once its
 *   recorded usage beats that slot by `PROMOTION_HYSTERESIS_MARGIN` (preventing one-off
 *   clicks from displacing frequently used filters).
 */
export function reconcilePinnedDynamicFilters({
  currentPinned,
  availableFilters,
  inboxMode,
  usageCounts,
  justSelected,
  maxPinned = PINNED_DYNAMIC_FILTER_COUNT,
}: {
  currentPinned: ReadonlyArray<InboxFilter>;
  availableFilters: ReadonlyArray<InboxFilter>;
  inboxMode: InboxMode;
  usageCounts: InboxFilterUsageCounts;
  justSelected?: InboxFilter;
  maxPinned?: number;
}): InboxFilter[] {
  const availableSet = new Set<InboxFilter>(availableFilters.filter((f) => f !== "All"));
  const validPinned = currentPinned.filter((f) => availableSet.has(f)).slice(0, maxPinned);

  // Fill any missing slots (e.g. initial load or role/filter list change) from frequency-ranked defaults.
  if (validPinned.length < maxPinned) {
    const ranked = computeInitialPinnedDynamicFilters({
      availableFilters,
      inboxMode,
      usageCounts,
      maxPinned: availableSet.size,
    });
    for (const candidate of ranked) {
      if (validPinned.length >= maxPinned) break;
      if (!validPinned.includes(candidate)) {
        validPinned.push(candidate);
      }
    }
  }

  if (
    !justSelected ||
    justSelected === "All" ||
    !availableSet.has(justSelected) ||
    validPinned.includes(justSelected) ||
    validPinned.length === 0
  ) {
    return validPinned;
  }

  // Find the least-used currently pinned filter (preferring rightmost slot on ties).
  let weakestIdx = validPinned.length - 1;
  let weakestCount = usageCounts[validPinned[weakestIdx]] ?? 0;
  for (let i = validPinned.length - 2; i >= 0; i -= 1) {
    const c = usageCounts[validPinned[i]] ?? 0;
    if (c < weakestCount) {
      weakestCount = c;
      weakestIdx = i;
    }
  }

  const selectedCount = usageCounts[justSelected] ?? 0;
  if (selectedCount >= weakestCount + PROMOTION_HYSTERESIS_MARGIN) {
    const next = [...validPinned];
    next[weakestIdx] = justSelected;
    return next;
  }

  return validPinned;
}

/**
 * Splits available inbox filters into the single-row pinned bar (`All` + top dynamic filters)
 * and the grouped `More` dropdown (`Views` + `Folders`).
 */
export function partitionInboxFilters({
  availableFilters,
  pinnedDynamicFilters,
}: {
  availableFilters: ReadonlyArray<InboxFilter>;
  pinnedDynamicFilters: ReadonlyArray<InboxFilter>;
}): InboxFilterPartitions {
  const pinnedSet = new Set<InboxFilter>(["All", ...pinnedDynamicFilters]);
  const pinnedFilters: InboxFilter[] = availableFilters.includes("All")
    ? ["All", ...pinnedDynamicFilters.filter((f) => f !== "All" && availableFilters.includes(f))]
    : pinnedDynamicFilters.filter((f) => availableFilters.includes(f));

  const overflowViewFilters: InboxFilter[] = [];
  const overflowFolderFilters: InboxFilter[] = [];

  for (const filter of availableFilters) {
    if (pinnedSet.has(filter)) continue;
    if (INBOX_FOLDER_FILTERS.has(filter)) {
      overflowFolderFilters.push(filter);
    } else {
      overflowViewFilters.push(filter);
    }
  }

  return {
    pinnedFilters,
    overflowViewFilters,
    overflowFolderFilters,
  };
}

