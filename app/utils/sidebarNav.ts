import type { WorkspaceKey } from "./roles";

const WORKSPACE_SWITCHER_META: ReadonlyArray<{
  key: WorkspaceKey;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    key: "admissions",
    label: "Admissions",
    shortLabel: "Admissions",
    description: "Leads, auditions, pipeline, and enrollment",
  },
  {
    key: "operation",
    label: "Operations",
    shortLabel: "Operations",
    description: "Existing students, sessions, and tasks",
  },
  {
    key: "finance",
    label: "Finance",
    shortLabel: "Finance",
    description: "Payment checks, receivables, and revenue",
  },
];

export type SidebarIconKey =
  | "inbox"
  | "operation-inbox"
  | "finance-inbox"
  | "leads-management"
  | "student-management"
  | "tasks"
  | "payments"
  | "auditions"
  | "pipeline"
  | "leads"
  | "reports"
  | "team-activities"
  | "follow-ups"
  | "agent"
  | "agent-overview"
  | "agent-leads"
  | "agent-studio"
  | "agent-follow-up"
  | "profile";

export type SidebarBadgeTone = "banner" | "amber" | "green" | "red" | "neutral";

export interface SidebarBadge {
  count: number;
  tone: SidebarBadgeTone;
  title?: string;
}

export interface SidebarBadgeCounts {
  inbox: number;
  operationInbox: number;
  financeInbox?: number;
  leads: number;
  auditions: number;
  followUps: number;
  operationTasks?: number;
  pendingPayments?: number;
}

export interface SidebarLeafItem {
  kind: "link";
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  badge?: SidebarBadge;
  exact?: boolean;
  activePrefixes?: ReadonlyArray<string>;
  separatorBefore?: boolean;
}

export interface SidebarGroupItem {
  kind: "group";
  id: string;
  label: string;
  icon: SidebarIconKey;
  children: SidebarLeafItem[];
  collapsedBadge?: SidebarBadge;
}

export type SidebarNavEntry = SidebarLeafItem | SidebarGroupItem;

export interface SidebarWorkspaceItem {
  key: WorkspaceKey;
  label: string;
  shortLabel: string;
  description: string;
  href: string;
  icon: SidebarIconKey;
  active: boolean;
  badge?: SidebarBadge;
}

export interface SidebarGroupToggleEntry {
  open: boolean;
  /** Route path where an active group was manually collapsed; cleared when arriving at another route. */
  collapsedOnPath: string | null;
}

export type SidebarGroupToggleMap = Record<string, SidebarGroupToggleEntry>;

interface CandidateChild {
  id: string;
  href: string;
  label: string;
  standaloneLabel: string;
  icon: SidebarIconKey;
  badge?: SidebarBadge;
  exact?: boolean;
  activePrefixes?: ReadonlyArray<string>;
  separatorBefore?: boolean;
}

const WORKSPACE_ROUTE_CANDIDATES: Readonly<Record<WorkspaceKey, ReadonlyArray<string>>> = {
  admissions: ["/", "/auditions", "/pipeline", "/leads", "/follow-ups", "/reports", "/team-performance"],
  operation: ["/operation-inbox", "/tasks", "/operations/reports", "/operations/team"],
  finance: ["/finance-inbox", "/payments", "/finance/reports", "/finance/team"],
};

const WORKSPACE_ICONS: Readonly<Record<WorkspaceKey, SidebarIconKey>> = {
  admissions: "inbox",
  operation: "student-management",
  finance: "finance-inbox",
};

function buildPositiveBadge(
  count: number,
  tone: SidebarBadgeTone,
  title?: string
): SidebarBadge | undefined {
  if (!Number.isFinite(count) || count <= 0) return undefined;
  return { count, tone, title };
}

function formatSummaryTitle(parts: Array<{ count: number; singular: string; plural: string }>): string {
  return parts
    .filter((p) => p.count > 0)
    .map((p) => `${p.count} ${p.count === 1 ? p.singular : p.plural}`)
    .join(" · ");
}

function resolveGroupOrLeaf({
  id,
  label,
  icon,
  candidates,
  canAccess,
  collapsedBadge,
}: {
  id: string;
  label: string;
  icon: SidebarIconKey;
  candidates: CandidateChild[];
  canAccess: (href: string) => boolean;
  collapsedBadge?: SidebarBadge;
}): SidebarNavEntry | null {
  const accessible = candidates.filter((item) => canAccess(item.href));
  if (accessible.length === 0) return null;

  if (accessible.length === 1) {
    const single = accessible[0];
    return {
      kind: "link",
      id: single.id,
      href: single.href,
      label: single.standaloneLabel,
      icon: single.icon,
      badge: single.badge,
      exact: single.exact,
      activePrefixes: single.activePrefixes,
    };
  }

  return {
    kind: "group",
    id,
    label,
    icon,
    children: accessible.map((child) => ({
      kind: "link",
      id: child.id,
      href: child.href,
      label: child.label,
      icon: child.icon,
      badge: child.badge,
      exact: child.exact,
      activePrefixes: child.activePrefixes,
      separatorBefore: child.separatorBefore,
    })),
    collapsedBadge,
  };
}

/** Returns true if the given pathname matches a sidebar route or nested sub-route. */
export function isSidebarRouteActive(
  pathname: string,
  href: string,
  options?: { exact?: boolean; activePrefixes?: ReadonlyArray<string> }
): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";

  const matchesExactOrNested = options?.exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
  if (matchesExactOrNested) return true;

  if (options?.activePrefixes?.length) {
    return options.activePrefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
  }
  return false;
}

/** Returns true if any child inside a sidebar group matches the active pathname. */
export function isSidebarGroupActive(group: SidebarGroupItem, pathname: string): boolean {
  return group.children.some((child) =>
    isSidebarRouteActive(pathname, child.href, {
      exact: child.exact,
      activePrefixes: child.activePrefixes,
    })
  );
}

/**
 * Computes whether a dropdown group should render expanded.
 * Active groups open automatically when entering a route inside them while still
 * allowing the user to collapse them on the current route.
 */
export function isSidebarGroupExpanded({
  group,
  pathname,
  toggles,
}: {
  group: SidebarGroupItem;
  pathname: string;
  toggles: SidebarGroupToggleMap;
}): boolean {
  const hasActiveChild = isSidebarGroupActive(group, pathname);
  const override = toggles[group.id];

  if (hasActiveChild) {
    if (override && override.collapsedOnPath === pathname) {
      return override.open;
    }
    return true;
  }

  return override ? override.open : false;
}

/** Returns the updated group toggle map when a user clicks a dropdown group header. */
export function getNextSidebarGroupToggles({
  prev,
  groupId,
  currentlyOpen,
  hasActiveChild,
  pathname,
}: {
  prev: SidebarGroupToggleMap;
  groupId: string;
  currentlyOpen: boolean;
  hasActiveChild: boolean;
  pathname: string;
}): SidebarGroupToggleMap {
  const nextOpen = !currentlyOpen;
  return {
    ...prev,
    [groupId]: {
      open: nextOpen,
      collapsedOnPath: !nextOpen && hasActiveChild ? pathname : null,
    },
  };
}

function isValidWorkspaceRoute(workspace: WorkspaceKey, route: string): boolean {
  if (!route) return false;
  if (workspace === "admissions") {
    return (
      route === "/" ||
      route === "/auditions" ||
      route.startsWith("/auditions/") ||
      route === "/pipeline" ||
      route.startsWith("/pipeline/") ||
      route === "/leads" ||
      route.startsWith("/leads/") ||
      route === "/follow-ups" ||
      route.startsWith("/follow-ups/") ||
      route === "/reports" ||
      route.startsWith("/reports/") ||
      route === "/team-performance" ||
      route.startsWith("/team-performance/") ||
      route === "/agent" ||
      route.startsWith("/agent/") ||
      route === "/claude-leads" ||
      route.startsWith("/claude-leads/")
    );
  }
  if (workspace === "operation") {
    return (
      route === "/operation-inbox" ||
      route.startsWith("/operation-inbox/") ||
      route === "/tasks" ||
      route.startsWith("/tasks/") ||
      route === "/operations/reports" ||
      route.startsWith("/operations/reports/") ||
      route === "/operations/team" ||
      route.startsWith("/operations/team/")
    );
  }
  return (
    route === "/finance-inbox" ||
    route.startsWith("/finance-inbox/") ||
    route === "/payments" ||
    route.startsWith("/payments/") ||
    route === "/finance/reports" ||
    route.startsWith("/finance/reports/") ||
    route === "/finance/team" ||
    route.startsWith("/finance/team/")
  );
}

/** Resolves the best landing route for a workspace given `canAccess` and an optional last-visited route map. */
export function resolveWorkspaceLandingHref({
  workspace,
  canAccess,
  lastRouteByWorkspace,
}: {
  workspace: WorkspaceKey;
  canAccess: (href: string) => boolean;
  lastRouteByWorkspace?: Readonly<Partial<Record<WorkspaceKey, string>>>;
}): string | null {
  const remembered = lastRouteByWorkspace?.[workspace];
  if (remembered && isValidWorkspaceRoute(workspace, remembered) && canAccess(remembered)) {
    return remembered;
  }
  for (const route of WORKSPACE_ROUTE_CANDIDATES[workspace]) {
    if (canAccess(route)) return route;
  }
  return null;
}

/**
 * Builds the 3-workspace switcher entries (`Admissions`, `Operations`, `Finance`)
 * filtered to workspaces the current user can access. Single-workspace staff
 * receive an array of length 1 (so the switcher UI stays hidden for them).
 */
export function buildWorkspaceSwitcher({
  canAccess,
  badgeCounts,
  activeWorkspace,
  lastRouteByWorkspace,
}: {
  canAccess: (href: string) => boolean;
  badgeCounts: SidebarBadgeCounts;
  activeWorkspace: WorkspaceKey;
  lastRouteByWorkspace?: Readonly<Partial<Record<WorkspaceKey, string>>>;
}): SidebarWorkspaceItem[] {
  const items: SidebarWorkspaceItem[] = [];

  for (const def of WORKSPACE_SWITCHER_META) {
    const landingHref = resolveWorkspaceLandingHref({
      workspace: def.key,
      canAccess,
      lastRouteByWorkspace,
    });
    if (!landingHref) continue;

    let badge: SidebarBadge | undefined;
    if (def.key === "admissions") {
      const unread = Math.max(0, badgeCounts.inbox);
      badge = buildPositiveBadge(
        unread,
        "banner",
        formatSummaryTitle([{ count: unread, singular: "admission unread", plural: "admission unread" }])
      );
    } else if (def.key === "operation") {
      const opUnread = Math.max(0, badgeCounts.operationInbox);
      const opTasks = Math.max(0, badgeCounts.operationTasks ?? 0);
      const total = opUnread + opTasks;
      badge = buildPositiveBadge(
        total,
        opTasks > 0 ? "red" : "banner",
        formatSummaryTitle([
          { count: opUnread, singular: "operation unread", plural: "operation unread" },
          { count: opTasks, singular: "open task", plural: "open tasks" },
        ])
      );
    } else if (def.key === "finance") {
      const finUnread = Math.max(0, badgeCounts.financeInbox ?? 0);
      const pending = Math.max(0, badgeCounts.pendingPayments ?? 0);
      const total = finUnread + pending;
      badge = buildPositiveBadge(
        total,
        pending > 0 ? "amber" : "banner",
        formatSummaryTitle([
          { count: finUnread, singular: "finance unread", plural: "finance unread" },
          { count: pending, singular: "pending payment", plural: "pending payments" },
        ])
      );
    }

    items.push({
      key: def.key,
      label: def.label,
      shortLabel: def.shortLabel,
      description: def.description,
      href: landingHref,
      icon: WORKSPACE_ICONS[def.key],
      active: activeWorkspace === def.key,
      badge,
    });
  }

  return items;
}

/** Resolves the active workspace when none is explicitly provided (falls back to first accessible workspace). */
export function resolveActiveWorkspace({
  preferred,
  canAccess,
}: {
  preferred?: WorkspaceKey | null;
  canAccess: (href: string) => boolean;
}): WorkspaceKey {
  if (
    preferred &&
    resolveWorkspaceLandingHref({ workspace: preferred, canAccess }) !== null
  ) {
    return preferred;
  }
  for (const def of WORKSPACE_SWITCHER_META) {
    if (resolveWorkspaceLandingHref({ workspace: def.key, canAccess }) !== null) {
      return def.key;
    }
  }
  return "admissions";
}

/**
 * Builds the sidebar navigation tree:
 * - For Chairman: workspace-scoped navigation across the 3 isolated department workspaces
 *   (`Admissions`, `Operations`, `Finance`).
 * - For all other roles: a single unified sidebar with all accessible pages (grouping
 *   multiple accessible inboxes cleanly under one `Inbox` dropdown with no workspace transfer).
 */
export function buildSidebarNav({
  canAccess,
  isChairman,
  badgeCounts,
  workspace,
}: {
  canAccess: (href: string) => boolean;
  isChairman: boolean;
  badgeCounts: SidebarBadgeCounts;
  workspace?: WorkspaceKey | null;
}): SidebarNavEntry[] {
  const entries: SidebarNavEntry[] = [];

  if (!isChairman) {
    const admUnread = canAccess("/") ? Math.max(0, badgeCounts.inbox) : 0;
    const opUnread = canAccess("/operation-inbox") ? Math.max(0, badgeCounts.operationInbox) : 0;
    const finUnread = canAccess("/finance-inbox") ? Math.max(0, badgeCounts.financeInbox ?? 0) : 0;
    const totalInboxUnread = admUnread + opUnread + finUnread;

    const inboxEntry = resolveGroupOrLeaf({
      id: "inbox",
      label: "Inbox",
      icon: "inbox",
      canAccess,
      candidates: [
        {
          id: "inbox-admission",
          href: "/",
          label: "Admission",
          standaloneLabel: "Inbox",
          icon: "inbox",
          badge: buildPositiveBadge(badgeCounts.inbox, "banner"),
        },
        {
          id: "inbox-operation",
          href: "/operation-inbox",
          label: "Operation",
          standaloneLabel: "Operation Inbox",
          icon: "operation-inbox",
          badge: buildPositiveBadge(badgeCounts.operationInbox, "banner"),
        },
        {
          id: "inbox-finance",
          href: "/finance-inbox",
          label: "Finance",
          standaloneLabel: "Finance Inbox",
          icon: "finance-inbox",
          badge: buildPositiveBadge(badgeCounts.financeInbox ?? 0, "banner"),
        },
      ],
      collapsedBadge: buildPositiveBadge(
        totalInboxUnread,
        "banner",
        formatSummaryTitle([
          { count: admUnread, singular: "admission unread", plural: "admission unread" },
          { count: opUnread, singular: "operation unread", plural: "operation unread" },
          { count: finUnread, singular: "finance unread", plural: "finance unread" },
        ])
      ),
    });
    if (inboxEntry) entries.push(inboxEntry);

    const leadsTotal =
      (canAccess("/auditions") ? Math.max(0, badgeCounts.auditions) : 0) +
      (canAccess("/leads") ? Math.max(0, badgeCounts.leads) : 0) +
      (canAccess("/follow-ups") ? Math.max(0, badgeCounts.followUps) : 0);
    const leadsManagementEntry = resolveGroupOrLeaf({
      id: "leads-management",
      label: "Leads Management",
      icon: "leads-management",
      canAccess,
      candidates: [
        {
          id: "auditions",
          href: "/auditions",
          label: "Auditions",
          standaloneLabel: "Auditions",
          icon: "auditions",
          badge: buildPositiveBadge(badgeCounts.auditions, "green"),
        },
        {
          id: "pipeline",
          href: "/pipeline",
          label: "Pipeline",
          standaloneLabel: "Pipeline",
          icon: "pipeline",
        },
        {
          id: "leads",
          href: "/leads",
          label: "Leads",
          standaloneLabel: "Leads",
          icon: "leads",
          badge: buildPositiveBadge(badgeCounts.leads, "amber"),
        },
        {
          id: "follow-ups",
          href: "/follow-ups",
          label: "Follow-ups",
          standaloneLabel: "Follow-ups",
          icon: "follow-ups",
          badge: buildPositiveBadge(badgeCounts.followUps, "red"),
        },
      ],
      collapsedBadge: buildPositiveBadge(
        leadsTotal,
        "neutral",
        formatSummaryTitle([
          { count: canAccess("/auditions") ? badgeCounts.auditions : 0, singular: "booked audition", plural: "booked auditions" },
          { count: canAccess("/leads") ? badgeCounts.leads : 0, singular: "new lead", plural: "new leads" },
          { count: canAccess("/follow-ups") ? badgeCounts.followUps : 0, singular: "follow-up", plural: "follow-ups" },
        ])
      ),
    });
    if (leadsManagementEntry) entries.push(leadsManagementEntry);

    const operationTasksCount = Math.max(0, badgeCounts.operationTasks ?? 0);
    if (canAccess("/tasks")) {
      entries.push({
        kind: "link",
        id: "tasks",
        href: "/tasks",
        label: "Tasks",
        icon: "tasks",
        badge: buildPositiveBadge(
          operationTasksCount,
          "red",
          formatSummaryTitle([{ count: operationTasksCount, singular: "open task", plural: "open tasks" }])
        ),
      });
    }

    const pendingPaymentsCount = Math.max(0, badgeCounts.pendingPayments ?? 0);
    if (canAccess("/payments")) {
      entries.push({
        kind: "link",
        id: "payments",
        href: "/payments",
        label: "Payments",
        icon: "payments",
        badge: buildPositiveBadge(
          pendingPaymentsCount,
          "amber",
          formatSummaryTitle([
            { count: pendingPaymentsCount, singular: "pending payment", plural: "pending payments" },
          ])
        ),
      });
    }

    const accessibleTeamKpiCount = [
      "/team-performance",
      "/operations/team",
      "/finance/team",
    ].filter((route) => canAccess(route)).length;
    const qualifyTeamLabels = accessibleTeamKpiCount > 1;

    const reportsEntry = resolveGroupOrLeaf({
      id: "reports",
      label: "Reports",
      icon: "reports",
      canAccess,
      candidates: [
        {
          id: "reports-admissions",
          href: "/reports",
          label: "Admissions Report",
          standaloneLabel: "Admissions Report",
          icon: "reports",
        },
        {
          id: "team-admissions",
          href: "/team-performance",
          label: qualifyTeamLabels ? "Admissions Team KPIs" : "Team KPIs",
          standaloneLabel: qualifyTeamLabels ? "Admissions Team KPIs" : "Team KPIs",
          icon: "team-activities",
        },
        {
          id: "reports-operation-overview",
          href: "/operations/reports",
          label: "Operations Report",
          standaloneLabel: "Operations Report",
          icon: "reports",
        },
        {
          id: "team-operation",
          href: "/operations/team",
          label: qualifyTeamLabels ? "Operations Team KPIs" : "Team KPIs",
          standaloneLabel: qualifyTeamLabels ? "Operations Team KPIs" : "Team KPIs",
          icon: "team-activities",
        },
        {
          id: "reports-finance-overview",
          href: "/finance/reports",
          label: "Finance Report",
          standaloneLabel: "Finance Report",
          icon: "reports",
        },
        {
          id: "team-finance",
          href: "/finance/team",
          label: qualifyTeamLabels ? "Finance Team KPIs" : "Team KPIs",
          standaloneLabel: qualifyTeamLabels ? "Finance Team KPIs" : "Team KPIs",
          icon: "team-activities",
        },
      ],
    });
    if (reportsEntry) entries.push(reportsEntry);

    if (canAccess("/profile")) {
      entries.push({
        kind: "link",
        id: "profile",
        href: "/profile",
        label: "Profile",
        icon: "profile",
      });
    }

    return entries;
  }

  const activeWorkspace = resolveActiveWorkspace({ preferred: workspace, canAccess });

  if (activeWorkspace === "admissions") {
    if (canAccess("/")) {
      entries.push({
        kind: "link",
        id: "inbox-admission",
        href: "/",
        label: "Inbox",
        icon: "inbox",
        badge: buildPositiveBadge(badgeCounts.inbox, "banner"),
      });
    }

    const leadsTotal =
      Math.max(0, badgeCounts.auditions) +
      Math.max(0, badgeCounts.leads) +
      Math.max(0, badgeCounts.followUps);
    const leadsManagementEntry = resolveGroupOrLeaf({
      id: "leads-management",
      label: "Leads Management",
      icon: "leads-management",
      canAccess,
      candidates: [
        {
          id: "auditions",
          href: "/auditions",
          label: "Auditions",
          standaloneLabel: "Auditions",
          icon: "auditions",
          badge: buildPositiveBadge(badgeCounts.auditions, "green"),
        },
        {
          id: "pipeline",
          href: "/pipeline",
          label: "Pipeline",
          standaloneLabel: "Pipeline",
          icon: "pipeline",
        },
        {
          id: "leads",
          href: "/leads",
          label: "Leads",
          standaloneLabel: "Leads",
          icon: "leads",
          badge: buildPositiveBadge(badgeCounts.leads, "amber"),
        },
        {
          id: "follow-ups",
          href: "/follow-ups",
          label: "Follow-ups",
          standaloneLabel: "Follow-ups",
          icon: "follow-ups",
          badge: buildPositiveBadge(badgeCounts.followUps, "red"),
        },
      ],
      collapsedBadge: buildPositiveBadge(
        leadsTotal,
        "neutral",
        formatSummaryTitle([
          { count: badgeCounts.auditions, singular: "booked audition", plural: "booked auditions" },
          { count: badgeCounts.leads, singular: "new lead", plural: "new leads" },
          { count: badgeCounts.followUps, singular: "follow-up", plural: "follow-ups" },
        ])
      ),
    });
    if (leadsManagementEntry) entries.push(leadsManagementEntry);

    const admissionsReportsEntry = resolveGroupOrLeaf({
      id: "reports",
      label: "Reports",
      icon: "reports",
      canAccess,
      candidates: [
        {
          id: "reports-admissions",
          href: "/reports",
          label: "Admissions Report",
          standaloneLabel: "Admissions Report",
          icon: "reports",
        },
        {
          id: "team-admissions",
          href: "/team-performance",
          label: "Team KPIs",
          standaloneLabel: "Team KPIs",
          icon: "team-activities",
        },
      ],
    });
    if (admissionsReportsEntry) entries.push(admissionsReportsEntry);

    const agentEntry = resolveGroupOrLeaf({
      id: "agent",
      label: "Agent",
      icon: "agent",
      canAccess,
      candidates: [
        {
          id: "agent-overview",
          href: "/agent",
          label: "Overview",
          standaloneLabel: "Agent",
          icon: "agent-overview",
          exact: true,
          activePrefixes: ["/agent/activity", "/agent/sandbox"],
        },
        {
          id: "agent-leads",
          href: "/agent/leads",
          label: "Leads",
          standaloneLabel: "Agent Leads",
          icon: "agent-leads",
          activePrefixes: ["/claude-leads"],
        },
        {
          id: "agent-studio",
          href: "/agent/studio",
          label: "Studio",
          standaloneLabel: "Agent Studio",
          icon: "agent-studio",
          activePrefixes: ["/agent/skills"],
        },
        {
          id: "agent-follow-up",
          href: "/agent/follow-up",
          label: "Follow-up",
          standaloneLabel: "Agent Follow-up",
          icon: "agent-follow-up",
          separatorBefore: true,
        },
      ],
    });
    if (agentEntry) entries.push(agentEntry);
  } else if (activeWorkspace === "operation") {
    const operationTasksCount = Math.max(0, badgeCounts.operationTasks ?? 0);

    if (canAccess("/operation-inbox")) {
      entries.push({
        kind: "link",
        id: "inbox-operation",
        href: "/operation-inbox",
        label: "Operation Inbox",
        icon: "operation-inbox",
        badge: buildPositiveBadge(badgeCounts.operationInbox, "banner"),
      });
    }

    if (canAccess("/tasks")) {
      entries.push({
        kind: "link",
        id: "tasks",
        href: "/tasks",
        label: "Tasks",
        icon: "tasks",
        badge: buildPositiveBadge(
          operationTasksCount,
          "red",
          formatSummaryTitle([{ count: operationTasksCount, singular: "open task", plural: "open tasks" }])
        ),
      });
    }

    const operationReportsEntry = resolveGroupOrLeaf({
      id: "reports-operation",
      label: "Reports",
      icon: "reports",
      canAccess,
      candidates: [
        {
          id: "reports-operation-overview",
          href: "/operations/reports",
          label: "Operations Report",
          standaloneLabel: "Operations Report",
          icon: "reports",
        },
        {
          id: "team-operation",
          href: "/operations/team",
          label: "Team KPIs",
          standaloneLabel: "Team KPIs",
          icon: "team-activities",
        },
      ],
    });
    if (operationReportsEntry) entries.push(operationReportsEntry);
  } else if (activeWorkspace === "finance") {
    const financeInboxCount = Math.max(0, badgeCounts.financeInbox ?? 0);
    const pendingPaymentsCount = Math.max(0, badgeCounts.pendingPayments ?? 0);

    if (canAccess("/finance-inbox")) {
      entries.push({
        kind: "link",
        id: "inbox-finance",
        href: "/finance-inbox",
        label: "Finance Inbox",
        icon: "finance-inbox",
        badge: buildPositiveBadge(financeInboxCount, "banner"),
      });
    }

    if (canAccess("/payments")) {
      entries.push({
        kind: "link",
        id: "payments",
        href: "/payments",
        label: "Payments",
        icon: "payments",
        badge: buildPositiveBadge(
          pendingPaymentsCount,
          "amber",
          formatSummaryTitle([
            { count: pendingPaymentsCount, singular: "pending payment", plural: "pending payments" },
          ])
        ),
      });
    }

    const financeReportsEntry = resolveGroupOrLeaf({
      id: "reports-finance",
      label: "Reports",
      icon: "reports",
      canAccess,
      candidates: [
        {
          id: "reports-finance-overview",
          href: "/finance/reports",
          label: "Finance Report",
          standaloneLabel: "Finance Report",
          icon: "reports",
        },
        {
          id: "team-finance",
          href: "/finance/team",
          label: "Team KPIs",
          standaloneLabel: "Team KPIs",
          icon: "team-activities",
        },
      ],
    });
    if (financeReportsEntry) entries.push(financeReportsEntry);
  }

  if (!isChairman && canAccess("/profile")) {
    entries.push({
      kind: "link",
      id: "profile",
      href: "/profile",
      label: "Profile",
      icon: "profile",
    });
  }

  return entries;
}
