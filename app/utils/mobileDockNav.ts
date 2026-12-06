import type {
  SidebarBadge,
  SidebarBadgeCounts,
  SidebarBadgeTone,
  SidebarIconKey,
} from "./sidebarNav";

export interface MobileInboxOption {
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  active: boolean;
  unreadCount: number;
}

export interface MobileDockItem {
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  active: boolean;
  badge?: SidebarBadge;
}

export interface MobileDockModel {
  items: MobileDockItem[];
  /** Accessible inboxes shown in the Chairman-only long-press inbox menu. */
  inboxes: MobileInboxOption[];
  /** True only for Chairman when 2+ inboxes are accessible (long-press switcher enabled). */
  enableInboxLongPress: boolean;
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
 * Builds the compact, role-aware primary route list (up to 4 direct links) for the
 * floating mobile bottom dock.
 * - Chairman: collapses multiple inboxes into one Inbox tab (short tap -> Admission `/`,
 *   long press -> vertical inbox switcher menu above Inbox) to keep Auditions, Pipeline,
 *   and Follow-ups directly on the dock.
 * - All other roles: renders each accessible inbox directly as its own dock tab alongside
 *   Auditions, Pipeline, etc. (no long-press switcher).
 */
export function buildMobileDockNav({
  canAccess,
  isChairman,
  badgeCounts,
  pathname,
}: {
  canAccess: (href: string) => boolean;
  isChairman: boolean;
  badgeCounts: SidebarBadgeCounts;
  pathname: string;
}): MobileDockModel {
  const items: MobileDockItem[] = [];

  const canAdmissions = canAccess("/");
  const canOperation = canAccess("/operation-inbox");
  const canFinance = canAccess("/finance-inbox");

  const inboxes: MobileInboxOption[] = (
    [
      {
        id: "inbox-admission",
        href: "/",
        label: "Admission",
        icon: "inbox" as SidebarIconKey,
        unreadCount: Math.max(0, badgeCounts.inbox),
        allowed: canAdmissions,
      },
      {
        id: "inbox-operation",
        href: "/operation-inbox",
        label: "Operation",
        icon: "operation-inbox" as SidebarIconKey,
        unreadCount: Math.max(0, badgeCounts.operationInbox),
        allowed: canOperation,
      },
      {
        id: "inbox-finance",
        href: "/finance-inbox",
        label: "Finance",
        icon: "finance-inbox" as SidebarIconKey,
        unreadCount: Math.max(0, badgeCounts.financeInbox ?? 0),
        allowed: canFinance,
      },
    ] as const
  )
    .filter((entry) => entry.allowed)
    .map((entry) => ({
      id: entry.id,
      href: entry.href,
      label: entry.label,
      icon: entry.icon,
      unreadCount: entry.unreadCount,
      active: isDockRouteActive(pathname, entry.href),
    }));

  const enableInboxLongPress = isChairman && inboxes.length > 1;

  if (inboxes.length > 0) {
    if (enableInboxLongPress) {
      const primaryInboxHref = canAdmissions
        ? "/"
        : canOperation
          ? "/operation-inbox"
          : "/finance-inbox";

      const isOnAdmissions = canAdmissions && isDockRouteActive(pathname, "/");
      const isOnOperation = canOperation && isDockRouteActive(pathname, "/operation-inbox");
      const isOnFinance = canFinance && isDockRouteActive(pathname, "/finance-inbox");
      const isInboxActive = isOnAdmissions || isOnOperation || isOnFinance;

      const inboxUnread =
        primaryInboxHref === "/"
          ? Math.max(0, badgeCounts.inbox)
          : primaryInboxHref === "/operation-inbox"
            ? Math.max(0, badgeCounts.operationInbox)
            : Math.max(0, badgeCounts.financeInbox ?? 0);

      const inboxLabel = isOnOperation
        ? "Operation"
        : isOnFinance
          ? "Finance"
          : "Inbox";
      const inboxIcon: SidebarIconKey = isOnOperation
        ? "operation-inbox"
        : isOnFinance
          ? "finance-inbox"
          : primaryInboxHref === "/operation-inbox"
            ? "operation-inbox"
            : primaryInboxHref === "/finance-inbox"
              ? "finance-inbox"
              : "inbox";

      items.push({
        id: "dock-inbox",
        href: primaryInboxHref,
        label: inboxLabel,
        icon: inboxIcon,
        active: isInboxActive,
        badge: positiveBadge(inboxUnread, "banner"),
      });
    } else if (inboxes.length === 1) {
      const single = inboxes[0];
      items.push({
        id: "dock-inbox",
        href: single.href,
        label: "Inbox",
        icon: single.icon,
        active: single.active,
        badge: positiveBadge(single.unreadCount, "banner"),
      });
    } else {
      // Non-Chairman roles with multiple inboxes display each accessible inbox as a direct tab
      for (const inbox of inboxes) {
        if (items.length >= 4) break;
        items.push({
          id: `dock-${inbox.id}`,
          href: inbox.href,
          label: inbox.label,
          icon: inbox.icon,
          active: inbox.active,
          badge: positiveBadge(inbox.unreadCount, "banner"),
        });
      }
    }
  }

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

  for (const candidate of workCandidates) {
    if (items.length >= 4) break;
    if (!canAccess(candidate.href)) continue;
    items.push({
      ...candidate,
      active: isDockRouteActive(pathname, candidate.href),
    });
  }

  // Minimal roles (1-2 primary tabs) include Profile directly for a clean, balanced dock
  if (items.length <= 2 && canAccess("/profile")) {
    items.push({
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
    inboxes,
    enableInboxLongPress,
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
  if (maxScrollTop < 48) {
    return {
      lastScrollTop: Math.max(0, metrics.scrollTop),
      downDelta: 0,
      upDelta: 0,
      hidden: false,
    };
  }

  const clampedTop = Math.max(0, Math.min(metrics.scrollTop, maxScrollTop));

  if (clampedTop <= 16) {
    return {
      lastScrollTop: clampedTop,
      downDelta: 0,
      upDelta: 0,
      hidden: false,
    };
  }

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
