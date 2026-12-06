import type {
  SidebarBadge,
  SidebarBadgeCounts,
  SidebarBadgeTone,
  SidebarIconKey,
} from "./sidebarNav";

function isDockRouteActive(pathname: string, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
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
  /** True when the active route lives inside the Menu drawer rather than the primary dock pills. */
  isOverflowRouteActive: boolean;
}

function positiveBadge(count: number, tone: SidebarBadgeTone): SidebarBadge | undefined {
  if (!Number.isFinite(count) || count <= 0) return undefined;
  return { count, tone };
}

/**
 * Builds the compact, role-aware primary route list (up to 4 direct links) for the
 * mobile floating glass dock. The 5th slot is always the Menu button for all remaining
 * routes, secondary inboxes, global search, theme toggle, settings, and account actions.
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
  const items: MobileDockItem[] = [];

  const canAdmissions = canAccess("/");
  const canOperation = canAccess("/operation-inbox");
  const canFinance = canAccess("/finance-inbox");
  const hasAnyInbox = canAdmissions || canOperation || canFinance;

  if (hasAnyInbox) {
    const primaryInboxHref = canAdmissions
      ? "/"
      : canOperation
        ? "/operation-inbox"
        : "/finance-inbox";

    const isOnAdmissions = canAdmissions && isDockRouteActive(pathname, "/");
    const isOnOperation = canOperation && isDockRouteActive(pathname, "/operation-inbox");
    const isOnFinance = canFinance && isDockRouteActive(pathname, "/finance-inbox");
    const isInboxActive = isOnAdmissions || isOnOperation || isOnFinance;

    const totalInboxUnread =
      (canAdmissions ? Math.max(0, badgeCounts.inbox) : 0) +
      (canOperation ? Math.max(0, badgeCounts.operationInbox) : 0) +
      (canFinance ? Math.max(0, badgeCounts.financeInbox ?? 0) : 0);

    const multipleInboxes = [canAdmissions, canOperation, canFinance].filter(Boolean).length > 1;
    const inboxLabel = multipleInboxes
      ? isOnOperation
        ? "Ops"
        : isOnFinance
          ? "Finance"
          : "Inbox"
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
      badge: positiveBadge(totalInboxUnread, "banner"),
    });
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

  // Minimal roles (e.g. Operation or Enrollment Director with 1-2 work pages) get Profile right on the dock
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
    isOverflowRouteActive,
  };
}
