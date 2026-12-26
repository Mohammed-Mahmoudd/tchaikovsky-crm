export type CanonicalRole =
  | "chairman"
  | "enrollment_director"
  | "admission_officer"
  | "admission_advanced"
  | "finance"
  | "marketing"
  | "operation";

export type ConfigurableRole = Exclude<CanonicalRole, "chairman">;

export type Role =
  | CanonicalRole
  | "owner"
  | "manager"
  | "agent"
  | "analyst";

export type InboxScope = "admissions" | "operation" | "finance";

export type WorkspaceKey = "admissions" | "operation" | "finance";

export interface WorkspaceDefinition {
  key: WorkspaceKey;
  label: string;
  shortLabel: string;
  description: string;
}

export const WORKSPACE_DEFINITIONS: ReadonlyArray<WorkspaceDefinition> = [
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

export type TeamActivityGroup = "admissions" | "operation" | "finance" | "other";

export interface TeamActivityGroupOption {
  id: TeamActivityGroup;
  label: string;
  description: string;
}

export const TEAM_ACTIVITY_GROUP_OPTIONS: ReadonlyArray<TeamActivityGroupOption> = [
  {
    id: "admissions",
    label: "Admissions",
    description: "Chairman and Admissions staff (Admissions Inbox)",
  },
  {
    id: "operation",
    label: "Operations",
    description: "Operations team inbox SLA, tasks, and online activity",
  },
  {
    id: "finance",
    label: "Finance",
    description: "Finance team verification SLA, inbox replies, and activity",
  },
  {
    id: "other",
    label: "Other Roles",
    description: "Enrollment Director and Marketing",
  },
];

export type PageAccessKey =
  | "inbox_admissions"
  | "auditions"
  | "pipeline"
  | "leads"
  | "follow_ups"
  | "reports"
  | "team_activities"
  | "inbox_operation"
  | "tasks"
  | "operations_reports"
  | "operations_team"
  | "inbox_finance"
  | "payments"
  | "finance_reports"
  | "finance_team";

export type PageAccessGroup = "Admissions" | "Operations" | "Finance";

export interface PageAccessDefinition {
  key: PageAccessKey;
  label: string;
  group: PageAccessGroup;
  workspace: WorkspaceKey;
  route: string;
  description: string;
}

export interface RoleAccessPolicySummary {
  role: ConfigurableRole;
  pages: PageAccessKey[];
  systemDefaultPages: PageAccessKey[];
  isCustom: boolean;
  inheritingUsersCount: number;
  customUsersCount: number;
}

export interface UserAccessSubject {
  role?: string | null;
  allowedPages?: ReadonlyArray<string> | null;
  effectivePages?: ReadonlyArray<string> | null;
}

export type RoleOrUserSubject = string | UserAccessSubject | null | undefined;

export interface RoleOption {
  value: CanonicalRole;
  label: string;
  chairmanOnly?: boolean;
}

export const ROLE_OPTIONS: ReadonlyArray<RoleOption> = [
  { value: "admission_officer", label: "Admission Officer" },
  { value: "admission_advanced", label: "Admission (Advanced)" },
  { value: "operation", label: "Operation" },
  { value: "enrollment_director", label: "Enrollment Director" },
  { value: "finance", label: "Finance" },
  { value: "marketing", label: "Marketing" },
  { value: "chairman", label: "Chairman", chairmanOnly: true },
];

export const CONFIGURABLE_ROLES: ReadonlyArray<ConfigurableRole> = [
  "admission_officer",
  "admission_advanced",
  "operation",
  "enrollment_director",
  "finance",
  "marketing",
];

export const PAGE_ACCESS_CATALOG: ReadonlyArray<PageAccessDefinition> = [
  // Admissions workspace
  {
    key: "inbox_admissions",
    label: "Admission Inbox",
    group: "Admissions",
    workspace: "admissions",
    route: "/",
    description: "Messenger, Instagram, TikTok, and Admissions WhatsApp chats",
  },
  {
    key: "auditions",
    label: "Auditions",
    group: "Admissions",
    workspace: "admissions",
    route: "/auditions",
    description: "Audition calendar, attendance, and outcomes",
  },
  {
    key: "pipeline",
    label: "Pipeline",
    group: "Admissions",
    workspace: "admissions",
    route: "/pipeline",
    description: "Lead stages board and conversions",
  },
  {
    key: "leads",
    label: "Leads",
    group: "Admissions",
    workspace: "admissions",
    route: "/leads",
    description: "Full leads table, filters, and manual lead entry",
  },
  {
    key: "follow_ups",
    label: "Follow-ups",
    group: "Admissions",
    workspace: "admissions",
    route: "/follow-ups",
    description: "Scheduled callbacks, joining later, and pending follow-ups",
  },
  {
    key: "reports",
    label: "Admissions Report",
    group: "Admissions",
    workspace: "admissions",
    route: "/reports",
    description: "Lead funnel, arrival heatmap, campaign ROI, and new enrollment cash",
  },
  {
    key: "team_activities",
    label: "Admissions Team KPIs",
    group: "Admissions",
    workspace: "admissions",
    route: "/team-performance",
    description: "Admissions response SLA, funnel attribution, and live presence",
  },

  // Operations (Student Management) workspace — existing enrolled students, zero revenue
  {
    key: "inbox_operation",
    label: "Operation Inbox",
    group: "Operations",
    workspace: "operation",
    route: "/operation-inbox",
    description: "Dedicated Operation WhatsApp student chats and parent/instructor groups",
  },
  {
    key: "tasks",
    label: "Tasks",
    group: "Operations",
    workspace: "operation",
    route: "/tasks",
    description: "Operations team task board, personal tasks, and overdue tracking",
  },
  {
    key: "operations_reports",
    label: "Operations Report",
    group: "Operations",
    workspace: "operation",
    route: "/operations/reports",
    description: "Existing-student retention, session delivery trends, campus & instructor analytics",
  },
  {
    key: "operations_team",
    label: "Operations Team KPIs",
    group: "Operations",
    workspace: "operation",
    route: "/operations/team",
    description: "Operation Inbox reply SLA, task completion rate, and team presence",
  },

  // Finance workspace — payments, receivables & revenue
  {
    key: "inbox_finance",
    label: "Finance Inbox",
    group: "Finance",
    workspace: "finance",
    route: "/finance-inbox",
    description: "Dedicated Finance WhatsApp chats and finance labels",
  },
  {
    key: "payments",
    label: "Payments",
    group: "Finance",
    workspace: "finance",
    route: "/payments",
    description: "Student payment verification queue, receipts, and due/overdue tracking",
  },
  {
    key: "finance_reports",
    label: "Finance Report",
    group: "Finance",
    workspace: "finance",
    route: "/finance/reports",
    description: "Unified revenue (new enrollments + renewals), receivables exposure, and method split",
  },
  {
    key: "finance_team",
    label: "Finance Team KPIs",
    group: "Finance",
    workspace: "finance",
    route: "/finance/team",
    description: "Payment verification turnaround SLA, Finance Inbox reply SLA, and presence",
  },
];

export const CONFIGURABLE_PAGE_KEYS: ReadonlyArray<PageAccessKey> = PAGE_ACCESS_CATALOG.map(
  (p) => p.key
);
const CONFIGURABLE_PAGE_KEY_SET = new Set<string>(CONFIGURABLE_PAGE_KEYS);

const ADMISSIONS_DATA_PAGE_KEYS = new Set<PageAccessKey>([
  "inbox_admissions",
  "auditions",
  "pipeline",
  "leads",
  "follow_ups",
  "reports",
  "team_activities",
]);

export const DEFAULT_ROLE_PAGES: Readonly<Record<CanonicalRole, ReadonlyArray<PageAccessKey>>> = {
  chairman: [...CONFIGURABLE_PAGE_KEYS],
  admission_officer: ["inbox_admissions", "auditions", "pipeline", "leads", "follow_ups"],
  admission_advanced: [
    "inbox_admissions",
    "auditions",
    "pipeline",
    "leads",
    "follow_ups",
    "reports",
    "team_activities",
  ],
  operation: ["inbox_operation", "tasks"],
  enrollment_director: ["auditions"],
  finance: ["inbox_finance", "payments", "finance_reports"],
  marketing: [
    "inbox_admissions",
    "auditions",
    "pipeline",
    "leads",
    "follow_ups",
    "reports",
    "team_activities",
  ],
};

const ROLE_DISPLAY_NAMES: Record<CanonicalRole, string> = {
  chairman: "Chairman",
  enrollment_director: "Enrollment Director",
  admission_officer: "Admission Officer",
  admission_advanced: "Admission (Advanced)",
  operation: "Operation",
  finance: "Finance",
  marketing: "Marketing",
};

/** Maps legacy or display-formatted role strings to a canonical CRM role. */
export function normalizeRole(role?: string | null): CanonicalRole {
  if (!role) return "admission_officer";
  const r = role.toLowerCase().trim();
  if (r === "chairman" || r === "owner" || r === "manager") return "chairman";
  if (r === "enrollment_director") return "enrollment_director";
  if (r === "admission_officer" || r === "agent") return "admission_officer";
  if (r === "admission_advanced" || r === "admission (advanced)") return "admission_advanced";
  if (r === "operation" || r === "operations" || r === "operation team" || r === "operation_team" || r === "ops") {
    return "operation";
  }
  if (r === "finance" || r === "analyst") return "finance";
  if (r === "marketing") return "marketing";
  return "admission_officer";
}

function extractRole(subject: RoleOrUserSubject): CanonicalRole {
  if (subject && typeof subject === "object") {
    return normalizeRole(subject.role ?? undefined);
  }
  return normalizeRole(subject ?? undefined);
}

const DISALLOWED_PAGES_BY_ROLE: Readonly<
  Partial<Record<CanonicalRole, ReadonlySet<PageAccessKey>>>
> = {
  finance: new Set<PageAccessKey>(["reports"]),
};

/** Returns true when a configurable page key is permanently disallowed for the given role. */
export function isPageDisallowedForRole(
  role: string | null | undefined,
  pageKey: PageAccessKey
): boolean {
  const disallowed = DISALLOWED_PAGES_BY_ROLE[normalizeRole(role)];
  return Boolean(disallowed && disallowed.has(pageKey));
}

function filterPagesForRole(role: CanonicalRole, pages: PageAccessKey[]): PageAccessKey[] {
  const disallowed = DISALLOWED_PAGES_BY_ROLE[role];
  if (!disallowed) return pages;
  return pages.filter((k) => !disallowed.has(k));
}

/** Deduplicates and canonically orders valid configurable page keys. */
export function sanitizePageKeys(raw: ReadonlyArray<string> | null | undefined): PageAccessKey[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (CONFIGURABLE_PAGE_KEY_SET.has(trimmed)) {
      seen.add(trimmed);
    }
  }
  return CONFIGURABLE_PAGE_KEYS.filter((k) => seen.has(k));
}

/** Returns built-in system default pages for a role. */
export function getSystemDefaultPagesForRole(role?: string | null): PageAccessKey[] {
  const norm = normalizeRole(role);
  return [...DEFAULT_ROLE_PAGES[norm]];
}

/** Resolves effective page keys from a role, optional per-user override, and optional role policy map. */
export function resolveEffectivePages(
  role?: string | null,
  allowedPages?: ReadonlyArray<string> | null,
  rolePolicies?: Readonly<Partial<Record<CanonicalRole, ReadonlyArray<string>>>> | null
): PageAccessKey[] {
  const norm = normalizeRole(role);
  if (norm === "chairman") {
    return [...CONFIGURABLE_PAGE_KEYS];
  }
  const cleanUser = sanitizePageKeys(allowedPages);
  if (cleanUser) {
    const filteredUser = filterPagesForRole(norm, cleanUser);
    if (filteredUser.length > 0) return filteredUser;
  }
  const policyPages = rolePolicies ? sanitizePageKeys(rolePolicies[norm]) : null;
  if (policyPages) {
    const filteredPolicy = filterPagesForRole(norm, policyPages);
    if (filteredPolicy.length > 0) return filteredPolicy;
  }
  return getSystemDefaultPagesForRole(norm);
}

/** Extracts effective page keys from either a user object or a role string. */
export function getEffectivePagesForUser(subject: RoleOrUserSubject): PageAccessKey[] {
  if (subject && typeof subject === "object") {
    const norm = normalizeRole(subject.role ?? undefined);
    if (norm === "chairman") return [...CONFIGURABLE_PAGE_KEYS];
    const fromEffective = sanitizePageKeys(subject.effectivePages);
    if (fromEffective) {
      const filteredEffective = filterPagesForRole(norm, fromEffective);
      if (filteredEffective.length > 0) return filteredEffective;
    }
    const fromAllowed = sanitizePageKeys(subject.allowedPages);
    if (fromAllowed) {
      const filteredAllowed = filterPagesForRole(norm, fromAllowed);
      if (filteredAllowed.length > 0) return filteredAllowed;
    }
    return getSystemDefaultPagesForRole(norm);
  }
  return getSystemDefaultPagesForRole(subject ?? undefined);
}

/** Returns true when a user (or role) has access to a canonical page key. */
export function hasPageAccess(subject: RoleOrUserSubject, pageKey: PageAccessKey | "agent"): boolean {
  const norm = extractRole(subject);
  if (norm === "chairman") return true;
  if (pageKey === "agent") return false;
  if (isPageDisallowedForRole(norm, pageKey)) return false;
  return getEffectivePagesForUser(subject).includes(pageKey);
}

/** Maps a Next.js pathname to its canonical page key, or null for always-accessible system routes. */
export function getPageKeyForPath(pathname: string): PageAccessKey | "agent" | null {
  if (!pathname || pathname === "/login" || pathname === "/profile" || pathname === "/settings") {
    return null;
  }
  if (pathname === "/") return "inbox_admissions";
  if (pathname === "/operation-inbox" || pathname.startsWith("/operation-inbox/")) {
    return "inbox_operation";
  }
  if (pathname === "/finance-inbox" || pathname.startsWith("/finance-inbox/")) {
    return "inbox_finance";
  }
  if (pathname === "/auditions" || pathname.startsWith("/auditions/")) return "auditions";
  if (pathname === "/pipeline" || pathname.startsWith("/pipeline/")) return "pipeline";
  if (pathname === "/leads" || pathname.startsWith("/leads/")) return "leads";
  if (pathname === "/follow-ups" || pathname.startsWith("/follow-ups/")) return "follow_ups";
  if (pathname === "/operations/reports" || pathname.startsWith("/operations/reports/")) {
    return "operations_reports";
  }
  if (pathname === "/operations/team" || pathname.startsWith("/operations/team/")) {
    return "operations_team";
  }
  if (pathname === "/tasks" || pathname.startsWith("/tasks/")) return "tasks";
  if (pathname === "/payments" || pathname.startsWith("/payments/")) return "payments";
  if (pathname === "/finance/reports" || pathname.startsWith("/finance/reports/")) {
    return "finance_reports";
  }
  if (pathname === "/finance/team" || pathname.startsWith("/finance/team/")) {
    return "finance_team";
  }
  if (pathname === "/reports" || pathname.startsWith("/reports/")) return "reports";
  if (pathname === "/team-performance" || pathname.startsWith("/team-performance/")) {
    return "team_activities";
  }
  if (
    pathname === "/agent" ||
    pathname.startsWith("/agent/") ||
    pathname === "/claude-leads" ||
    pathname.startsWith("/claude-leads/")
  ) {
    return "agent";
  }
  return null;
}

/** Returns the human-readable UI label for a CRM role, defaulting unknown inputs to Admission Officer. */
export function getRoleDisplayName(role?: string): string {
  return ROLE_DISPLAY_NAMES[normalizeRole(role)] || "Admission Officer";
}

/** Formats a staff role for display while preserving unrecognized historical role strings. */
export function formatRoleLabel(role?: string): string {
  if (!role) return "Admission Officer";
  const r = role.toLowerCase().trim();
  if (r === "chairman" || r === "owner" || r === "manager") return "Chairman";
  if (r === "enrollment_director") return "Enrollment Director";
  if (r === "admission_officer" || r === "agent") return "Admission Officer";
  if (r === "admission_advanced" || r === "admission (advanced)") return "Admission (Advanced)";
  if (r === "operation" || r === "operations" || r === "operation team" || r === "operation_team" || r === "ops") {
    return "Operation";
  }
  if (r === "finance" || r === "analyst") return "Finance";
  if (r === "marketing") return "Marketing";
  return role.replace(/_/g, " ");
}

/** Returns true if the role is restricted to view-only CRM access. */
export function isReadOnlyRole(role?: string): boolean {
  return normalizeRole(role) === "marketing";
}

/** Returns true if the role can create, edit, or remove team members and branches. */
export function canManageTeamRole(role?: string): boolean {
  return normalizeRole(role) === "chairman";
}

/** Returns true for Chairman or Enrollment Director roles (unrestricted lead assignment). */
export function isDirectorOrChairmanRole(role?: string): boolean {
  if (!role) return false;
  const norm = normalizeRole(role);
  return norm === "chairman" || norm === "enrollment_director";
}

/** Returns true for Admission roles (standard or advanced) that handle inbox/self-assignment. */
export function isAdmissionRole(role?: string): boolean {
  if (!role) return false;
  const norm = normalizeRole(role);
  return norm === "admission_officer" || norm === "admission_advanced";
}

/** Returns true if users with this role belong to the dedicated Operations team. */
export function isOperationRole(role?: string): boolean {
  if (!role) return false;
  return normalizeRole(role) === "operation";
}

/** Returns true if users with this role belong to the Finance team. */
export function isFinanceRole(role?: string): boolean {
  if (!role) return false;
  return normalizeRole(role) === "finance";
}

/** Normalizes any stored or query role-group string into a valid TeamActivityGroup, defaulting to `"admissions"`. */
export function normalizeTeamActivityGroup(raw?: string | null): TeamActivityGroup {
  if (typeof raw !== "string") return "admissions";
  const clean = raw.toLowerCase().trim();
  if (clean === "operation" || clean === "operations" || clean === "ops") return "operation";
  if (clean === "finance" || clean === "analyst") return "finance";
  if (clean === "other" || clean === "others" || clean === "other_roles" || clean === "director" || clean === "marketing") {
    return "other";
  }
  return "admissions";
}

/**
 * Maps a CRM staff role to its Team Activities navigation group:
 * - `"admissions"`: Chairman, Admission (Advanced), Admission Officer
 * - `"operation"`: Operations team
 * - `"finance"`: Finance team
 * - `"other"`: Enrollment Director, Marketing
 */
export function getTeamActivityGroupForRole(role?: string | null): TeamActivityGroup {
  const norm = normalizeRole(role);
  if (norm === "chairman" || norm === "admission_officer" || norm === "admission_advanced") {
    return "admissions";
  }
  if (norm === "operation") {
    return "operation";
  }
  if (norm === "finance") {
    return "finance";
  }
  return "other";
}

/** Returns true when a staff role belongs to the specified Team Activities group. */
export function matchesTeamActivityGroup(
  role: string | null | undefined,
  group: TeamActivityGroup
): boolean {
  return getTeamActivityGroupForRole(role) === group;
}

/** Returns true if the user/role can view the specified inbox (`admissions`, `operation`, or `finance`). */
export function canAccessInbox(
  subject: RoleOrUserSubject,
  inbox: InboxScope = "admissions"
): boolean {
  if (inbox === "operation") return hasPageAccess(subject, "inbox_operation");
  if (inbox === "finance") return hasPageAccess(subject, "inbox_finance");
  return hasPageAccess(subject, "inbox_admissions");
}

/** Returns true if this role accesses the Inbox strictly in view-only mode (cannot message or mutate Inbox state). */
export function isInboxViewOnlyRole(role?: string): boolean {
  const norm = normalizeRole(role);
  return norm === "marketing" || norm === "enrollment_director";
}

/** Returns true if the user/role can receive CRM conversation data for the given inbox. */
export function canAccessConversationInboxData(
  subject: RoleOrUserSubject,
  inbox: InboxScope = "admissions"
): boolean {
  const norm = extractRole(subject);
  if (norm === "chairman") return true;
  const pages = getEffectivePagesForUser(subject);
  if (inbox === "operation") {
    return (
      pages.includes("inbox_operation") ||
      pages.includes("operations_reports") ||
      pages.includes("operations_team")
    );
  }
  if (inbox === "finance") {
    return (
      pages.includes("inbox_finance") ||
      pages.includes("finance_reports") ||
      pages.includes("finance_team")
    );
  }
  return pages.some((p) => ADMISSIONS_DATA_PAGE_KEYS.has(p));
}

/** Returns true if this role may send, edit, unsend, react to, or sync chat messages. */
export function canSendChatMessagesRole(role?: string): boolean {
  const norm = normalizeRole(role);
  return norm !== "marketing" && norm !== "enrollment_director";
}

/** Returns true if this role may export or download full chat transcripts from the Inbox (Chairman roles only). */
export function canDownloadChatRole(role?: string): boolean {
  return Boolean(role) && normalizeRole(role) === "chairman";
}

/**
 * Returns true if this user/role may create, rename, recolor, or delete labels in the given catalog scope.
 * Marketing is view-only; Chairman manages both; Finance label scope requires Finance Inbox access.
 */
export function canManageLabelScopeRole(
  subject: RoleOrUserSubject,
  scope: "default" | "finance" = "default"
): boolean {
  const norm = extractRole(subject);
  if (norm === "marketing") return false;
  if (norm === "chairman") return true;
  if (scope === "finance") {
    return canAccessInbox(subject, "finance");
  }
  if (subject && typeof subject === "object" && Array.isArray(subject.effectivePages)) {
    return (
      canAccessConversationInboxData(subject, "admissions") ||
      canAccessConversationInboxData(subject, "operation")
    );
  }
  return norm !== "finance";
}

/** Returns true if this role sees Agent Name and Branch pills inside Audition calendar cards. */
export function shouldShowAuditionCardAgentAndBranch(role?: string): boolean {
  return normalizeRole(role) !== "enrollment_director";
}

/** Returns true if this role sees and can edit Assigned Agent controls inside Audition modals and forms. */
export function canAssignAuditionAgentRole(role?: string): boolean {
  return normalizeRole(role) !== "enrollment_director";
}

/** Returns true if this role sees and can open conversation chat from Audition cards and modals. */
export function canOpenAuditionChatRole(role?: string): boolean {
  return normalizeRole(role) !== "enrollment_director";
}

/** Returns true if this role sees and can filter the Auditions calendar by agent. */
export function canFilterAuditionsByAgentRole(role?: string): boolean {
  return normalizeRole(role) !== "enrollment_director";
}

/** Returns true if this role can choose or edit a lead's branch inside the Audition details modal. */
export function canEditAuditionBranchRole(role?: string): boolean {
  return normalizeRole(role) !== "enrollment_director";
}

/** Returns true if this role gets the view-only Lead Info sidebar trigger on Audition cards. */
export function canViewDirectorLeadInfoSidebarRole(role?: string): boolean {
  return normalizeRole(role) === "enrollment_director";
}

/** Returns true if users with this role should appear in assignment dropdowns for Admissions. */
export function isAssignableRole(role?: string): boolean {
  return isDirectorOrChairmanRole(role) || isAdmissionRole(role);
}

/** Returns true if users with this role can be assigned inside the given inbox. */
export function isAssignableForInbox(role?: string, inbox: InboxScope = "admissions"): boolean {
  if (inbox === "operation") {
    const norm = normalizeRole(role);
    return Boolean(role) && (norm === "chairman" || norm === "operation");
  }
  if (inbox === "finance") {
    const norm = normalizeRole(role);
    return Boolean(role) && (norm === "chairman" || norm === "finance");
  }
  return isAssignableRole(role);
}

/** Enforces route-level RBAC for sidebar navigation and page guards (accepts role string or user object). */
export function canAccessRoute(subject: RoleOrUserSubject, pathname: string): boolean {
  const pageKey = getPageKeyForPath(pathname);
  if (pageKey === null) return true;
  return hasPageAccess(subject, pageKey);
}

/** Returns the workspace (`admissions` | `operation` | `finance`) owning a route, or null for neutral routes (`/settings`, `/profile`, `/login`). */
export function getWorkspaceForPath(pathname: string): WorkspaceKey | null {
  if (!pathname || pathname === "/login" || pathname === "/profile" || pathname === "/settings") {
    return null;
  }
  const pageKey = getPageKeyForPath(pathname);
  if (pageKey === "agent") return "admissions";
  if (!pageKey) return null;
  const def = PAGE_ACCESS_CATALOG.find((p) => p.key === pageKey);
  return def ? def.workspace : null;
}

/** Returns ordered workspaces in which the user/role has at least one accessible page. */
export function getAccessibleWorkspacesForUser(subject: RoleOrUserSubject): WorkspaceKey[] {
  const norm = extractRole(subject);
  if (norm === "chairman") return ["admissions", "operation", "finance"];
  const pages = new Set(getEffectivePagesForUser(subject));
  const out: WorkspaceKey[] = [];
  for (const ws of WORKSPACE_DEFINITIONS) {
    if (PAGE_ACCESS_CATALOG.some((p) => p.workspace === ws.key && pages.has(p.key))) {
      out.push(ws.key);
    }
  }
  return out;
}

/** Returns the primary landing route for a user inside a specific workspace, or null if inaccessible. */
export function getDefaultRouteForWorkspace(
  subject: RoleOrUserSubject,
  workspace: WorkspaceKey
): string | null {
  const workspacePages = PAGE_ACCESS_CATALOG.filter((p) => p.workspace === workspace);
  for (const page of workspacePages) {
    if (canAccessRoute(subject, page.route)) {
      return page.route;
    }
  }
  return null;
}

/** Returns the default landing route for a role (without per-user overrides). */
export function getDefaultRouteForRole(role?: string): string {
  const norm = normalizeRole(role);
  switch (norm) {
    case "operation":
      return "/operation-inbox";
    case "finance":
      return "/finance-inbox";
    case "enrollment_director":
      return "/auditions";
    case "admission_officer":
    case "admission_advanced":
    case "chairman":
    case "marketing":
    default:
      return "/";
  }
}

/**
 * Returns a guaranteed-accessible landing route for the given user or role,
 * preventing redirect loops when a user's default role route was removed via custom page access.
 */
export function getDefaultRouteForUser(subject: RoleOrUserSubject): string {
  const roleDefault = getDefaultRouteForRole(extractRole(subject));
  if (canAccessRoute(subject, roleDefault)) {
    return roleDefault;
  }
  for (const page of PAGE_ACCESS_CATALOG) {
    if (canAccessRoute(subject, page.route)) {
      return page.route;
    }
  }
  return "/settings";
}

export type SettingsTeamGroupKey = "chairman" | "admissions" | "operation" | "other";

export interface SettingsTeamGroup<T> {
  key: SettingsTeamGroupKey;
  label: string;
  members: T[];
}

export interface RoleSortableMember {
  name?: string;
  email?: string;
  role?: string;
  active?: boolean;
}

const SETTINGS_ROLE_SORT_RANK: Record<CanonicalRole, number> = {
  chairman: 0,
  admission_advanced: 1,
  admission_officer: 2,
  operation: 3,
  enrollment_director: 4,
  finance: 5,
  marketing: 6,
};

const SETTINGS_GROUP_META: ReadonlyArray<{ key: SettingsTeamGroupKey; label: string }> = [
  { key: "chairman", label: "Chairman" },
  { key: "admissions", label: "Admissions" },
  { key: "operation", label: "Operation" },
  { key: "other", label: "Other Roles" },
];

/** Compares two team members by active state (active first), role hierarchy, and name. */
export function compareTeamMembersByRole(a: RoleSortableMember, b: RoleSortableMember): number {
  const aActive = a.active !== false;
  const bActive = b.active !== false;
  if (aActive !== bActive) return aActive ? -1 : 1;

  const rankDiff =
    SETTINGS_ROLE_SORT_RANK[normalizeRole(a.role)] - SETTINGS_ROLE_SORT_RANK[normalizeRole(b.role)];
  if (rankDiff !== 0) return rankDiff;

  const nameCompare = (a.name || "").trim().localeCompare((b.name || "").trim(), undefined, {
    sensitivity: "base",
  });
  if (nameCompare !== 0) return nameCompare;

  return (a.email || "").trim().localeCompare((b.email || "").trim(), undefined, {
    sensitivity: "base",
  });
}

/** Groups Settings team members into Chairman, Admissions, Operation, and Other Roles with deactivated accounts at the end of their own group. */
export function organizeTeamMembersByRole<T extends RoleSortableMember>(
  members: ReadonlyArray<T>
): SettingsTeamGroup<T>[] {
  const buckets: Record<SettingsTeamGroupKey, T[]> = {
    chairman: [],
    admissions: [],
    operation: [],
    other: [],
  };

  for (const member of [...members].sort(compareTeamMembersByRole)) {
    const norm = normalizeRole(member.role);
    if (norm === "chairman") {
      buckets.chairman.push(member);
    } else if (norm === "admission_advanced" || norm === "admission_officer") {
      buckets.admissions.push(member);
    } else if (norm === "operation") {
      buckets.operation.push(member);
    } else {
      buckets.other.push(member);
    }
  }

  return SETTINGS_GROUP_META.filter(({ key }) => buckets[key].length > 0).map(({ key, label }) => ({
    key,
    label,
    members: buckets[key],
  }));
}

export interface PatchableTeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  branch?: string;
  avatar?: string;
  allowedPages?: PageAccessKey[] | null;
  effectivePages?: PageAccessKey[];
  active: boolean;
}

export interface MemberPatchResponsePayload {
  success?: boolean;
  error?: string;
  user?: {
    id?: string;
    name?: string;
    email?: string;
    role?: string;
    branch?: string;
    avatar?: string;
    allowedPages?: string[] | null;
    effectivePages?: string[];
    active?: boolean;
  };
}

export type ReconcileMemberPatchResult<T extends PatchableTeamMember> =
  | { ok: true; member: T }
  | { ok: false; member: T; error: string };

/**
 * Reconciles a team-member PATCH response against the requested changes so
 * silent backend rejections or unrecognized roles never leave stale UI state.
 */
export function reconcileMemberPatchResponse<T extends PatchableTeamMember>({
  previousMember,
  requestedRole,
  requestedBranch,
  resOk,
  payload,
}: {
  previousMember: T;
  requestedRole?: Role;
  requestedBranch?: string;
  resOk: boolean;
  payload: MemberPatchResponsePayload | null | undefined;
}): ReconcileMemberPatchResult<T> {
  if (!resOk || !payload?.success || !payload.user) {
    return {
      ok: false,
      member: previousMember,
      error: payload?.error || "Failed to update member.",
    };
  }

  const persistedRole = normalizeRole(payload.user.role || previousMember.role);
  const persistedBranch =
    persistedRole === "enrollment_director"
      ? typeof payload.user.branch === "string"
        ? payload.user.branch.trim()
        : previousMember.branch || ""
      : "";
  const rawAllowed =
    persistedRole === "chairman"
      ? null
      : payload.user.allowedPages !== undefined
        ? sanitizePageKeys(payload.user.allowedPages)
        : previousMember.allowedPages ?? null;
  const persistedAllowedPages =
    rawAllowed !== null
      ? (() => {
          const filtered = filterPagesForRole(persistedRole, rawAllowed);
          return filtered.length > 0 ? filtered : null;
        })()
      : null;
  const rawEffective =
    payload.user.effectivePages !== undefined
      ? sanitizePageKeys(payload.user.effectivePages)
      : null;
  const filteredEffective = rawEffective ? filterPagesForRole(persistedRole, rawEffective) : null;
  const persistedEffectivePages =
    filteredEffective && filteredEffective.length > 0
      ? filteredEffective
      : resolveEffectivePages(persistedRole, persistedAllowedPages);

  const persistedMember: T = {
    ...previousMember,
    name: typeof payload.user.name === "string" ? payload.user.name : previousMember.name,
    email: typeof payload.user.email === "string" ? payload.user.email : previousMember.email,
    role: persistedRole,
    branch: persistedBranch,
    avatar: payload.user.avatar !== undefined ? payload.user.avatar : previousMember.avatar,
    allowedPages: persistedAllowedPages,
    effectivePages: persistedEffectivePages,
    active: payload.user.active !== undefined ? Boolean(payload.user.active) : previousMember.active,
  };

  if (requestedRole !== undefined && persistedRole !== normalizeRole(requestedRole)) {
    return {
      ok: false,
      member: persistedMember,
      error: `Role did not change to "${getRoleDisplayName(requestedRole)}" (server kept "${getRoleDisplayName(persistedRole)}"). Ensure the latest backend is deployed.`,
    };
  }

  if (
    requestedBranch !== undefined &&
    persistedRole === "enrollment_director" &&
    persistedBranch !== requestedBranch.trim()
  ) {
    return {
      ok: false,
      member: persistedMember,
      error: `Branch did not change to "${requestedBranch.trim()}" (server kept "${persistedBranch || "Unassigned"}").`,
    };
  }

  return { ok: true, member: persistedMember };
}
