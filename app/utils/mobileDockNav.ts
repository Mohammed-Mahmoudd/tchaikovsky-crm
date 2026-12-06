import type {
  SidebarBadge,
  SidebarBadgeCounts,
  SidebarBadgeTone,
  SidebarIconKey,
} from "./sidebarNav";

export interface MobileDockInboxOption {
  id: string;
  href: string;
  label: string;
  shortLabel: string;
  icon: SidebarIconKey;
  active: boolean;
  badge?: SidebarBadge;
}

export interface MobileDockLinkItem {
  kind: "link";
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  active: boolean;
  badge?: SidebarBadge;
}

export interface MobileDockInboxGroupItem {
  kind: "inbox-group";
  id: "dock-inbox-group";
  label: string;
  icon: SidebarIconKey;
  active: boolean;
  badge?: SidebarBadge;
  inboxes: MobileDockInboxOption[];
}

export type MobileDockItem = MobileDockLinkItem | MobileDockInboxGroupItem;

export interface MobileDockModel {
  items: MobileDockItem[];
  /** True when the active route lives inside the Menu drawer rather than the primary dock pills. */
  isOverflowRouteActive: boolean;
}

function isDockRouteActive(pathname: string, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function positiveBadge(count: number, tone: SidebarBadgeTone): SidebarBadge | undefined {
  if (!Number.isFinite(count) || count <= 0) return undefined;
  return { count, tone };
}

/**
 * Builds the compact, role-aware navigation model for the ultra-slim mobile glass dock.
 *
 * Multi-inbox behavior:
 * - If a user has 2+ accessible inboxes AND total accessible work routes (inboxes + other pages)
 *   fit within 4 slots (e.g. Operation with Admission + Operation inboxes), every accessible
 *   inbox renders directly as its own 1-tap tab on the dock.
 * - If a user has 2+ accessible inboxes AND > 4 total work routes (e.g. Chairman), the Inbox slot
 *   becomes a compact switcher (`kind: "inbox-group"`) that opens a floating glass inbox pill
 *   listing all accessible inboxes right above the dock.
 * - Single-inbox roles render a single direct Inbox link.
 */
export function buildMobileDockNav({
  canAccess,
  badgeCounts,
  pathname,
}: {
  canAccess: (href: string) => boolean;
  badgeCounts: SidebarBadgeCounts;
  pathname: string;
}): MobileDockModel {
  const inboxCandidates: Array<{
    id: string;
    href: string;
    label: string;
    shortLabel: string;
    icon: SidebarIconKey;
    unread: number;
  }> = [
    {
      id: "dock-inbox-admission",
      href: "/",
      label: "Admission",
      shortLabel: "Admission",
      icon: "inbox",
      unread: Math.max(0, badgeCounts.inbox),
    },
    {
      id: "dock-inbox-operation",
      href: "/operation-inbox",
      label: "Operation",
      shortLabel: "Operation",
      icon: "operation-inbox",
      unread: Math.max(0, badgeCounts.operationInbox),
    },
    {
      id: "dock-inbox-finance",
      href: "/finance-inbox",
      label: "Finance",
      shortLabel: "Finance",
      icon: "finance-inbox",
      unread: Math.max(0, badgeCounts.financeInbox ?? 0),
    },
  ];

  const accessibleInboxes: MobileDockInboxOption[] = inboxCandidates
    .filter((candidate) => canAccess(candidate.href))
    .map((candidate) => ({
      id: candidate.id,
      href: candidate.href,
      label: candidate.label,
      shortLabel: candidate.shortLabel,
      icon: candidate.icon,
      active: isDockRouteActive(pathname, candidate.href),
      badge: positiveBadge(candidate.unread, "banner"),
    }));

  const workCandidates: Array<{
    id: string;
    href: string;
    label: string;
    icon: SidebarIconKey;
    badge?: SidebarBadge;
  }> = [
    {
      id: "dock-auditions",
      href: "/auditions",
      label: "Auditions",
      icon: "auditions",
      badge: positiveBadge(badgeCounts.auditions, "green"),
    },
    {
      id: "dock-pipeline",
      href: "/pipeline",
      label: "Pipeline",
      icon: "pipeline",
    },
    {
      id: "dock-follow-ups",
      href: "/follow-ups",
      label: "Follow-ups",
      icon: "follow-ups",
      badge: positiveBadge(badgeCounts.followUps, "red"),
    },
    {
      id: "dock-leads",
      href: "/leads",
      label: "Leads",
      icon: "leads",
      badge: positiveBadge(badgeCounts.leads, "amber"),
    },
    {
      id: "dock-reports",
      href: "/reports",
      label: "Reports",
      icon: "reports",
    },
    {
      id: "dock-team",
      href: "/team-performance",
      label: "Team",
      icon: "team-activities",
    },
  ];

  const accessibleWork = workCandidates.filter((candidate) => canAccess(candidate.href));
  const items: MobileDockItem[] = [];

  if (accessibleInboxes.length === 1) {
    const onlyInbox = accessibleInboxes[0];
    items.push({
      kind: "link",
      id: "dock-inbox",
      href: onlyInbox.href,
      label: "Inbox",
      icon: onlyInbox.icon,
      active: onlyInbox.active,
      badge: onlyInbox.badge,
    });
  } else if (accessibleInboxes.length > 1) {
    const showAllInboxesDirectly = accessibleInboxes.length + accessibleWork.length <= 4;
    if (showAllInboxesDirectly) {
      for (const inbox of accessibleInboxes) {
        items.push({
          kind: "link",
          id: inbox.id,
          href: inbox.href,
          label: inbox.shortLabel,
          icon: inbox.icon,
          active: inbox.active,
          badge: inbox.badge,
        });
      }
    } else {
      const activeInbox = accessibleInboxes.find((inbox) => inbox.active) ?? null;
      const totalInboxUnread = accessibleInboxes.reduce(
        (sum, inbox) => sum + (inbox.badge?.count ?? 0),
        0
      );
      items.push({
        kind: "inbox-group",
        id: "dock-inbox-group",
        label: activeInbox ? activeInbox.shortLabel : "Inbox",
        icon: activeInbox ? activeInbox.icon : accessibleInboxes[0].icon,
        active: Boolean(activeInbox),
        badge: positiveBadge(totalInboxUnread, "banner"),
        inboxes: accessibleInboxes,
      });
    }
  }

  for (const candidate of accessibleWork) {
    if (items.length >= 4) break;
    items.push({
      kind: "link",
      ...candidate,
      active: isDockRouteActive(pathname, candidate.href),
    });
  }

  // Minimal roles (1-2 primary tabs) include Profile directly for a clean, balanced dock
  if (items.length <= 2 && canAccess("/profile")) {
    items.push({
      kind: "link",
      id: "dock-profile",
      href: "/profile",
      label: "Profile",
      icon: "profile",
      active: isDockRouteActive(pathname, "/profile"),
    });
  }

  const hasActivePrimary = items.some((item) => item.active);
  const isOverflowRouteActive = Boolean(pathname) && !hasActivePrimary;

  return {
    items,
    isOverflowRouteActive,
  };
}

export interface DockScrollTrackerState {
  lastScrollTop: number;
  downDelta: number;
  upDelta: number;
  hidden: boolean;
}

export interface DockScrollEventMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

export const DOCK_HIDE_SCROLL_DOWN_PX = 28;
export const DOCK_SHOW_SCROLL_UP_PX = 14;

/**
 * Pure scroll-direction state machine for hiding the mobile dock while reading downward
 * and smoothly revealing it on a small upward scroll, near the top, or at the bottom.
 * Guards against iOS overscroll rubber-band bounce at both ends.
 */
export function computeDockScrollState(
  prev: DockScrollTrackerState,
  metrics: DockScrollEventMetrics
): DockScrollTrackerState {
  const maxScrollTop = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
  // Ignore non-scrollable containers
  if (maxScrollTop < 48) {
    return {
      lastScrollTop: Math.max(0, metrics.scrollTop),
      downDelta: 0,
      upDelta: 0,
      hidden: false,
    };
  }

  // Clamp to ignore iOS top/bottom rubber-band overscroll bounce
  const clampedTop = Math.max(0, Math.min(metrics.scrollTop, maxScrollTop));

  // Always reveal near the very top
  if (clampedTop <= 16) {
    return {
      lastScrollTop: clampedTop,
      downDelta: 0,
      upDelta: 0,
      hidden: false,
    };
  }

  // Reveal cleanly when reaching the bottom so users can navigate away without scrolling back up
  if (maxScrollTop - clampedTop <= 20) {
    return {
      lastScrollTop: clampedTop,
      downDelta: 0,
      upDelta: 0,
      hidden: false,
    };
  }

  const delta = clampedTop - prev.lastScrollTop;
  if (delta === 0) {
    return prev;
  }

  if (delta > 0) {
    const nextDown = prev.downDelta + delta;
    return {
      lastScrollTop: clampedTop,
      downDelta: nextDown,
      upDelta: 0,
      hidden: prev.hidden || nextDown >= DOCK_HIDE_SCROLL_DOWN_PX,
    };
  }

  const nextUp = prev.upDelta + Math.abs(delta);
  return {
    lastScrollTop: clampedTop,
    downDelta: 0,
    upDelta: nextUp,
    hidden: prev.hidden ? nextUp < DOCK_SHOW_SCROLL_UP_PX : false,
  };
}
