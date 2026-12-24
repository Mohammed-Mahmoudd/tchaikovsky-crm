import type { SidebarBadge, SidebarGroupItem, SidebarNavEntry } from "./sidebarNav";

export type SeenBadgeCountsMap = Record<string, number>;

const STORAGE_PREFIX = "tchaikovsky_seen_badges_v1_";

function normalizePositiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

/** Builds a stable per-user localStorage key for acknowledged sidebar badge counts. */
export function getSeenBadgesStorageKey(userId?: string | number | null): string {
  const clean = userId !== undefined && userId !== null ? String(userId).trim() : "";
  return `${STORAGE_PREFIX}${clean || "anon"}`;
}

/** Parses a persisted JSON map of `{ [entryId]: lastSeenCount }` safely. */
export function parseSeenBadgeCounts(raw: string | null | undefined): SeenBadgeCountsMap {
  if (!raw || typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: SeenBadgeCountsMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      const cleanKey = key.trim();
      const num = normalizePositiveInt(val);
      if (cleanKey && num !== null) {
        out[cleanKey] = num;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Returns true when a sidebar leaf badge should highlight in brand blue:
 * - Inbox unread badges (`tone === "banner"`) always stay blue while count > 0.
 * - Non-inbox badges (`Tasks`, `Payments`, `Auditions`, `Leads`, `Follow-ups`, etc.)
 *   highlight blue when the user has not yet opened the page for the current count,
 *   and turn gray as soon as the page is open or previously acknowledged at >= count.
 */
export function isSidebarBadgeHighlighted({
  entryId,
  badge,
  active,
  seenCounts,
}: {
  entryId: string;
  badge?: SidebarBadge;
  active: boolean;
  seenCounts: Readonly<SeenBadgeCountsMap>;
}): boolean {
  if (!badge || !Number.isFinite(badge.count) || badge.count <= 0) return false;
  if (badge.tone === "banner") return true;
  if (active) return false;
  const seen = seenCounts[entryId];
  if (seen === undefined) return true;
  return badge.count > seen;
}

/**
 * Returns true when a collapsed sidebar group badge (e.g. `Leads Management`)
 * should highlight in brand blue because at least one child has an unseen badge.
 */
export function isSidebarGroupBadgeHighlighted({
  group,
  isRouteActive,
  seenCounts,
}: {
  group: SidebarGroupItem;
  isRouteActive: (href: string, options?: { exact?: boolean; activePrefixes?: ReadonlyArray<string> }) => boolean;
  seenCounts: Readonly<SeenBadgeCountsMap>;
}): boolean {
  if (!group.collapsedBadge || group.collapsedBadge.count <= 0) return false;
  return group.children.some((child) =>
    isSidebarBadgeHighlighted({
      entryId: child.id,
      badge: child.badge,
      active: isRouteActive(child.href, {
        exact: child.exact,
        activePrefixes: child.activePrefixes,
      }),
      seenCounts,
    })
  );
}

/**
 * Reconciles acknowledged badge watermarks for the active route and live counts:
 * - Visiting a non-inbox page records its current count (including 0) as seen.
 * - When a previously seen count decreases (while non-zero, or to 0 after having been
 *   positive in this live session), the watermark lowers cleanly so future increases
 *   re-highlight blue without causing false alerts on page reload.
 */
export function reconcileSeenBadgeCounts({
  prev,
  entries,
  isRouteActive,
  hadPositiveInSession,
}: {
  prev: Readonly<SeenBadgeCountsMap>;
  entries: ReadonlyArray<SidebarNavEntry>;
  isRouteActive: (href: string, options?: { exact?: boolean; activePrefixes?: ReadonlyArray<string> }) => boolean;
  hadPositiveInSession?: ReadonlySet<string>;
}): { next: SeenBadgeCountsMap; changed: boolean } {
  const next: SeenBadgeCountsMap = { ...prev };
  let changed = false;

  const processLeaf = (leaf: {
    id: string;
    href: string;
    exact?: boolean;
    activePrefixes?: ReadonlyArray<string>;
    badge?: SidebarBadge;
  }) => {
    if (leaf.badge?.tone === "banner") return;
    const count = leaf.badge && Number.isFinite(leaf.badge.count) && leaf.badge.count > 0
      ? Math.floor(leaf.badge.count)
      : 0;
    const active = isRouteActive(leaf.href, {
      exact: leaf.exact,
      activePrefixes: leaf.activePrefixes,
    });
    const prevSeen = next[leaf.id];

    if (active) {
      if (prevSeen !== count) {
        next[leaf.id] = count;
        changed = true;
      }
      return;
    }

    if (prevSeen !== undefined) {
      if (count > 0 && count < prevSeen) {
        next[leaf.id] = count;
        changed = true;
      } else if (count === 0 && prevSeen > 0 && hadPositiveInSession?.has(leaf.id)) {
        next[leaf.id] = 0;
        changed = true;
      }
    }
  };

  for (const entry of entries) {
    if (entry.kind === "link") {
      processLeaf(entry);
    } else {
      for (const child of entry.children) {
        processLeaf(child);
      }
    }
  }

  return { next, changed };
}
