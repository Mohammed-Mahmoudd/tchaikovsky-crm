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

export interface MobileDockTab {
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  active: boolean;
  badge?: SidebarBadge;
}

export interface MobileDockModel {
  tabs: MobileDockTab[];
  inboxes: MobileInboxOption[];
  /** True when the active route lives inside the More sheet rather than the primary bottom tabs. */
  isMoreActive: boolean;
}

export function isMobileRouteActive(pathname: string, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function positiveBadge(count: number, tone: SidebarBadgeTone): SidebarBadge | undefined {
  if (!Number.isFinite(count) || count <= 0) return undefined;
  return { count, tone };
}

/**
 * Returns all inbox routes accessible to the current user in canonical order
 * (Admission -> Operation -> Finance) with active state and unread counts.
 * Shared by the inline top Inbox segmented switcher and the More bottom sheet.
 */
export function buildAccessibleInboxes({
  canAccess,
  badgeCounts,
  pathname,
}: {
  canAccess: (href: string) => boolean;
  badgeCounts: SidebarBadgeCounts;
  pathname: string;
}): MobileInboxOption[] {
  const candidates: Array<{
    id: string;
    href: string;
    label: string;
    icon: SidebarIconKey;
    unreadCount: number;
  }> = [
    {
      id: "inbox-admission",
      href: "/",
      label: "Admission",
      icon: "inbox",
      unreadCount: Math.max(0, badgeCounts.inbox),
    },
    {
      id: "inbox-operation",
      href: "/operation-inbox",
      label: "Operation",
      icon: "operation-inbox",
      unreadCount: Math.max(0, badgeCounts.operationInbox),
    },
    {
      id: "inbox-finance",
      href: "/finance-inbox",
      label: "Finance",
      icon: "finance-inbox",
      unreadCount: Math.max(0, badgeCounts.financeInbox ?? 0),
    },
  ];

  return candidates
    .filter((item) => canAccess(item.href))
    .map((item) => ({
      ...item,
      active: isMobileRouteActive(pathname, item.href),
    }));
}

/**
 * Builds the native docked mobile bottom tab bar model (up to 4 primary tabs + More).
 * Multi-inbox switching happens directly via the inline top segmented bar inside Inbox
 * and inside the More bottom sheet; the Inbox tab remembers the user's last visited inbox.
 */
export function buildMobileDockNav({
  canAccess,
  badgeCounts,
  pathname,
  lastInboxHref,
}: {
  canAccess: (href: string) => boolean;
  badgeCounts: SidebarBadgeCounts;
  pathname: string;
  lastInboxHref?: string | null;
}): MobileDockModel {
  const inboxes = buildAccessibleInboxes({ canAccess, badgeCounts, pathname });
  const tabs: MobileDockTab[] = [];

  if (inboxes.length > 0) {
    const activeInbox = inboxes.find((inbox) => inbox.active) ?? null;
    const rememberedInbox =
      lastInboxHref ? inboxes.find((inbox) => inbox.href === lastInboxHref) ?? null : null;
    const targetInbox = activeInbox ?? rememberedInbox ?? inboxes[0];
    const totalInboxUnread = inboxes.reduce((sum, inbox) => sum + inbox.unreadCount, 0);

    tabs.push({
      id: "tab-inbox",
      href: targetInbox.href,
      label: "Inbox",
      icon: targetInbox.icon,
      active: Boolean(activeInbox),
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
      id: "tab-auditions",
      href: "/auditions",
      label: "Auditions",
      icon: "auditions",
      badge: positiveBadge(badgeCounts.auditions, "green"),
    },
    {
      id: "tab-pipeline",
      href: "/pipeline",
      label: "Pipeline",
      icon: "pipeline",
    },
    {
      id: "tab-follow-ups",
      href: "/follow-ups",
      label: "Follow-ups",
      icon: "follow-ups",
      badge: positiveBadge(badgeCounts.followUps, "red"),
    },
    {
      id: "tab-leads",
      href: "/leads",
      label: "Leads",
      icon: "leads",
      badge: positiveBadge(badgeCounts.leads, "amber"),
    },
    {
      id: "tab-reports",
      href: "/reports",
      label: "Reports",
      icon: "reports",
    },
    {
      id: "tab-team",
      href: "/team-performance",
      label: "Team",
      icon: "team-activities",
    },
  ];

  for (const candidate of workCandidates) {
    if (tabs.length >= 4) break;
    if (!canAccess(candidate.href)) continue;
    tabs.push({
      ...candidate,
      active: isMobileRouteActive(pathname, candidate.href),
    });
  }

  // Minimal roles (1-2 primary tabs) get Profile directly on the bottom bar
  if (tabs.length <= 2 && canAccess("/profile")) {
    tabs.push({
      id: "tab-profile",
      href: "/profile",
      label: "Profile",
      icon: "profile",
      active: isMobileRouteActive(pathname, "/profile"),
    });
  }

  const hasActivePrimary = tabs.some((tab) => tab.active);
  const isMoreActive = Boolean(pathname) && !hasActivePrimary;

  return {
    tabs,
    inboxes,
    isMoreActive,
  };
}
