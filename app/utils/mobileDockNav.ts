import type { WorkspaceKey } from "./roles";
import type {
  SidebarBadge,
  SidebarBadgeCounts,
  SidebarBadgeTone,
  SidebarIconKey,
} from "./sidebarNav";

const WORKSPACE_ROUTE_DEFAULTS: Readonly<Record<WorkspaceKey, ReadonlyArray<string>>> = {
  admissions: ["/", "/auditions", "/pipeline", "/leads", "/follow-ups", "/reports", "/team-performance"],
  operation: ["/operation-inbox", "/tasks", "/operations/reports", "/operations/team"],
  finance: ["/finance-inbox", "/payments", "/finance/reports", "/finance/team"],
};

function inferWorkspaceFromPath(pathname: string): WorkspaceKey | null {
  if (!pathname || pathname === "/login" || pathname === "/profile" || pathname === "/settings") {
    return null;
  }
  if (
    pathname === "/operation-inbox" ||
    pathname.startsWith("/operation-inbox/") ||
    pathname.startsWith("/operations/") ||
    pathname === "/tasks" ||
    pathname.startsWith("/tasks/")
  ) {
    return "operation";
  }
  if (
    pathname === "/finance-inbox" ||
    pathname.startsWith("/finance-inbox/") ||
    pathname === "/payments" ||
    pathname.startsWith("/payments/") ||
    pathname === "/finance" ||
    pathname.startsWith("/finance/")
  ) {
    return "finance";
  }
  return "admissions";
}

function resolveDockWorkspace(
  preferred: WorkspaceKey | null | undefined,
  canAccess: (href: string) => boolean
): WorkspaceKey {
  const order: ReadonlyArray<WorkspaceKey> = ["admissions", "operation", "finance"];
  if (preferred && WORKSPACE_ROUTE_DEFAULTS[preferred].some((r) => canAccess(r))) {
    return preferred;
  }
  for (const ws of order) {
    if (WORKSPACE_ROUTE_DEFAULTS[ws].some((r) => canAccess(r))) {
      return ws;
    }
  }
  return "admissions";
}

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
  workspace: WorkspaceKey;
  items: MobileDockItem[];
  /** Accessible workspace inboxes shown in the multi-workspace long-press switcher menu. */
  inboxes: MobileInboxOption[];
  /** True for Chairman / multi-workspace users when 2+ workspace inboxes are accessible. */
  enableInboxLongPress: boolean;
  /** True when the active route lives inside the Menu drawer rather than the primary dock pills. */
  isOverflowRouteActive: boolean;
}

function isDockRouteActive(pathname: string, href: string, exact = false): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function positiveBadge(count: number, tone: SidebarBadgeTone): SidebarBadge | undefined {
  if (!Number.isFinite(count) || count <= 0) return undefined;
  return { count, tone };
}

/**
 * Builds the compact, workspace-aware primary route list (up to 4 direct links) for the
 * floating mobile bottom dock.
 * - Adapts automatically to the active department (`Admissions`, `Operations`, or `Finance`).
 * - Chairman (or multi-workspace users) can long-press the Inbox tab to jump cleanly between
 *   Admissions, Operations, and Finance workspaces, or switch via the Menu drawer.
 */
export function buildMobileDockNav({
  canAccess,
  isChairman,
  badgeCounts,
  pathname,
  workspace,
}: {
  canAccess: (href: string) => boolean;
  isChairman: boolean;
  badgeCounts: SidebarBadgeCounts;
  pathname: string;
  workspace?: WorkspaceKey | null;
}): MobileDockModel {
  const pathWorkspace = inferWorkspaceFromPath(pathname);
  const activeWorkspace = resolveDockWorkspace(workspace ?? pathWorkspace, canAccess);

  const inboxes: MobileInboxOption[] = (
    [
      {
        id: "inbox-admission",
        href: "/",
        label: "Admissions",
        icon: "inbox" as SidebarIconKey,
        unreadCount: Math.max(0, badgeCounts.inbox),
        allowed: canAccess("/"),
      },
      {
        id: "inbox-operation",
        href: "/operation-inbox",
        label: "Operations",
        icon: "operation-inbox" as SidebarIconKey,
        unreadCount: Math.max(0, badgeCounts.operationInbox),
        allowed: canAccess("/operation-inbox"),
      },
      {
        id: "inbox-finance",
        href: "/finance-inbox",
        label: "Finance",
        icon: "finance-inbox" as SidebarIconKey,
        unreadCount: Math.max(0, badgeCounts.financeInbox ?? 0),
        allowed: canAccess("/finance-inbox"),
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
  const items: MobileDockItem[] = [];

  type DockCandidate = {
    id: string;
    href: string;
    label: string;
    icon: SidebarIconKey;
    badge?: SidebarBadge;
    exact?: boolean;
  };

  let candidates: DockCandidate[] = [];

  if (activeWorkspace === "operation") {
    candidates = [
      {
        id: "dock-inbox",
        href: "/operation-inbox",
        label: "Inbox",
        icon: "operation-inbox",
        badge: positiveBadge(badgeCounts.operationInbox, "banner"),
      },
      {
        id: "dock-tasks",
        href: "/tasks",
        label: "Tasks",
        icon: "tasks",
        badge: positiveBadge(badgeCounts.operationTasks ?? 0, "red"),
      },
      {
        id: "dock-operations-reports",
        href: "/operations/reports",
        label: "Report",
        icon: "reports",
      },
      {
        id: "dock-operations-team",
        href: "/operations/team",
        label: "Team",
        icon: "team-activities",
      },
    ];
  } else if (activeWorkspace === "finance") {
    candidates = [
      {
        id: "dock-inbox",
        href: "/finance-inbox",
        label: "Inbox",
        icon: "finance-inbox",
        badge: positiveBadge(badgeCounts.financeInbox ?? 0, "banner"),
      },
      {
        id: "dock-payments",
        href: "/payments",
        label: "Payments",
        icon: "payments",
        badge: positiveBadge(badgeCounts.pendingPayments ?? 0, "amber"),
      },
      {
        id: "dock-finance-reports",
        href: "/finance/reports",
        label: "Report",
        icon: "reports",
      },
      {
        id: "dock-finance-team",
        href: "/finance/team",
        label: "Team",
        icon: "team-activities",
      },
    ];
  } else {
    candidates = [
      {
        id: "dock-inbox",
        href: "/",
        label: "Inbox",
        icon: "inbox",
        badge: positiveBadge(badgeCounts.inbox, "banner"),
      },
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
  }

  for (const candidate of candidates) {
    if (items.length >= 4) break;
    if (!canAccess(candidate.href)) continue;
    items.push({
      id: candidate.id,
      href: candidate.href,
      label: candidate.label,
      icon: candidate.icon,
      badge: candidate.badge,
      active: isDockRouteActive(pathname, candidate.href, candidate.exact),
    });
  }

  // Minimal roles (1-2 primary tabs) include Profile directly for a clean, balanced dock
  if (!isChairman && items.length <= 2 && canAccess("/profile")) {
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
    workspace: activeWorkspace,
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
