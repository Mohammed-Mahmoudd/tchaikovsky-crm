export type OperationTrackKey = "in_person" | "practice" | "theory";

export type OperationProgressStatus =
  | "overdue"
  | "renewal_due"
  | "active"
  | "no_sessions"
  | "frozen"
  | "paused";

export type InstructorSidebarTab = "students" | "details";
export type StudentSidebarTab = "package" | "details";
export type OperationRenewalSubFilter = "all" | "overdue" | "renewal_due" | "frozen";
export type InstructorTrackFilter = "all" | OperationTrackKey;
export type InstructorStatusFilter = "all" | "overdue" | "renewal_due" | "active";

export interface InstructorSidebarViewState {
  searchOpen: boolean;
  searchQuery: string;
  trackFilter: InstructorTrackFilter;
  showPausedSection: boolean;
  scrollTop: number;
}

export interface InstructorReturnContext<TFilter extends string = string> {
  instructorConvId: string;
  instructorDisplayName: string;
  studentConvId: string;
  previousFilter: TFilter;
  restoreOverlayPanel: boolean;
}

export const DEFAULT_INSTRUCTOR_SIDEBAR_VIEW_STATE: Readonly<InstructorSidebarViewState> = {
  searchOpen: false,
  searchQuery: "",
  trackFilter: "all",
  showPausedSection: false,
  scrollTop: 0,
};

export interface OperationPaidSettlement {
  paymentId: string;
  amountSar: number;
  paidDate: string | null;
  financeReference: string;
  cycleLabel: string;
}

export interface OperationTrackProgress {
  track: OperationTrackKey;
  label: string;
  source: "package" | "feedback" | "none";
  sessionNumber: number;
  sessionTotal: number;
  remaining: number;
  unpaid: number;
  status: "overdue" | "renewal_due" | "active" | "no_sessions";
  paidSettlement?: OperationPaidSettlement | null;
  lastSessionDate: string | null;
  lastInstructorId: string | null;
  lastInstructorName: string;
  assignedInstructorNames?: string[];
  feedbackCount: number;
}

export interface OperationInstructorRosterStudent {
  studentId: string;
  studentName: string;
  crmDisplayName?: string;
  instrument: string;
  branchLocation: string;
  active: string;
  isFrozen: boolean;
  isPaused: boolean;
  freezeEndDate: string | null;
  scheduledFreezeStartDate: string | null;
  hasActivePackage: boolean;
  status: OperationProgressStatus;
  groupConversationId: string | null;
  directConversationId: string | null;
  whatsappProfilePic: string | null;
  appProfilePicture: string | null;
  tracks: OperationTrackProgress[];
}

export interface OperationInstructorInfo {
  instructorId: string;
  fullName: string;
  primaryInstrument: string[];
  teachingModes: string[];
  branchLocation: string;
  status: string;
  conversationId: string | null;
}

export interface OperationInstructorRoster {
  instructor: OperationInstructorInfo;
  totalAssignedStudents: number;
  activeCount: number;
  pausedOrFrozenCount: number;
  availableTracks: OperationTrackKey[];
  trackCounts: Record<OperationTrackKey, number>;
  statusCounts: Record<OperationProgressStatus, number>;
  activeStudents: OperationInstructorRosterStudent[];
  pausedOrFrozenStudents: OperationInstructorRosterStudent[];
  builtAt: number | null;
}

export interface OperationInstructorChatSummary {
  conversationId: string;
  entityType: "instructor";
  matchStatus: string;
  instructorId: string;
  instructorName: string;
  primaryInstrument: string[];
  teachingModes: string[];
  branchLocation: string;
  assignedStudentsCount: number;
  activeStudentsCount: number;
  overdueCount: number;
  renewalDueCount: number;
}

export interface OperationStudentChatSummary {
  conversationId: string;
  entityType: "student";
  matchStatus: string;
  studentIds: string[];
  studentNames: string[];
  overallStatus: OperationProgressStatus | null;
  isFrozen: boolean;
  isPaused: boolean;
  unpaidSessions?: number;
  nearestRemaining?: number | null;
}

export interface OperationStudentPanelProgress {
  studentId: string;
  studentName: string;
  crmDisplayName?: string;
  instrument: string;
  branchLocation: string;
  active: string;
  status: string;
  hasActivePackage: boolean;
  activePackageName: string;
  activePackageMembershipType: string;
  activePackagePrice?: number | null;
  activePackageStartDate?: string | null;
  activePackageEndDate: string | null;
  isFrozen: boolean;
  isPaused: boolean;
  freezeStartDate: string | null;
  freezeEndDate: string | null;
  scheduledFreezeStartDate: string | null;
  scheduledFreezeEndDate: string | null;
  totalUnpaidSessions?: number;
  totalRemainingSessions?: number;
  nearestRemaining?: number | null;
  overallStatus: OperationProgressStatus;
  paidSettlement?: OperationPaidSettlement | null;
  groupConversationId?: string | null;
  directConversationId?: string | null;
  whatsappProfilePic?: string | null;
  appProfilePicture?: string | null;
  tracks: Record<OperationTrackKey, OperationTrackProgress>;
  activeTracks?: OperationTrackProgress[];
}

export interface OperationConversationPanelResponse {
  conversationId: string;
  entityType: "instructor" | "student" | "internal" | "unclassified";
  matchStatus: string;
  instructorId?: string;
  studentIds?: string[];
  instructorRoster: OperationInstructorRoster | null;
  students: OperationStudentPanelProgress[];
  builtAt: number | null;
}

export interface OperationStudentHistorySession {
  id: string;
  sessionNumber: number;
  sessionTotal: number;
  sessionLabel: string;
  date: string | null;
  instructorName: string;
  isUnpaid: boolean;
}

export interface OperationStudentHistoryTrack {
  track: OperationTrackKey;
  label: string;
  sessionNumber: number;
  sessionTotal: number;
  remaining: number;
  unpaid: number;
  status: "overdue" | "renewal_due" | "active" | "no_sessions";
  paidSettlement?: OperationPaidSettlement | null;
  sessions: OperationStudentHistorySession[];
}

export interface OperationStudentHistoryCycle {
  cycleId: string;
  title: string;
  kind: "active_package" | "previous_package" | "expired_package" | "feedback_cycle";
  status: OperationProgressStatus | "completed";
  startDate: string | null;
  endDate: string | null;
  price: number | null;
  membershipType: string;
  tracks: OperationStudentHistoryTrack[];
}

export interface OperationStudentFullHistory {
  studentId: string;
  studentName: string;
  instrument: string;
  branchLocation: string;
  overallStatus: OperationProgressStatus;
  isFrozen: boolean;
  isPaused: boolean;
  freezeStartDate: string | null;
  freezeEndDate: string | null;
  scheduledFreezeStartDate: string | null;
  scheduledFreezeEndDate: string | null;
  hasActivePackage: boolean;
  activePackageName: string;
  activePackagePrice: number | null;
  totalUnpaidSessions: number;
  totalRemainingSessions: number;
  totalSessionsLogged: number;
  summaryTracks: OperationTrackProgress[];
  cycles: OperationStudentHistoryCycle[];
  builtAt?: number | null;
}

export interface OperationRenewalCounts {
  total: number;
  overdue: number;
  renewalDue: number;
  frozen: number;
}

export type OperationChatSummaryEntry =
  | OperationInstructorChatSummary
  | OperationStudentChatSummary;

export interface OperationSummaryMapResponse {
  configured: boolean;
  builtAt: number | null;
  items: Record<string, OperationChatSummaryEntry>;
}

export interface StatusTokenStyle {
  label: string;
  bg: string;
  border: string;
  text: string;
  dot: string;
}

const STATUS_TOKEN_MAP: Readonly<Record<OperationProgressStatus, StatusTokenStyle>> = {
  overdue: {
    label: "Overdue",
    bg: "var(--label-red-bg)",
    border: "var(--label-red-border)",
    text: "var(--label-red-text)",
    dot: "var(--label-red-dot)",
  },
  renewal_due: {
    label: "Renewal due",
    bg: "var(--label-amber-bg)",
    border: "var(--label-amber-border)",
    text: "var(--label-amber-text)",
    dot: "var(--label-amber-dot)",
  },
  active: {
    label: "Active",
    bg: "var(--label-green-bg)",
    border: "var(--label-green-border)",
    text: "var(--label-green-text)",
    dot: "var(--label-green-dot)",
  },
  frozen: {
    label: "Frozen",
    bg: "var(--label-blue-bg)",
    border: "var(--label-blue-border)",
    text: "var(--label-blue-text)",
    dot: "var(--label-blue-dot)",
  },
  paused: {
    label: "Paused",
    bg: "var(--label-slate-bg)",
    border: "var(--label-slate-border)",
    text: "var(--label-slate-text)",
    dot: "var(--label-slate-dot)",
  },
  no_sessions: {
    label: "No sessions",
    bg: "var(--label-slate-bg)",
    border: "var(--label-slate-border)",
    text: "var(--label-slate-text)",
    dot: "var(--label-slate-dot)",
  },
};

export const TRACK_FILTER_LABELS: Readonly<Record<InstructorTrackFilter, string>> = {
  all: "All",
  in_person: "In-Person",
  practice: "Practice",
  theory: "Theory",
};

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function getOperationStatusTokenStyle(status: OperationProgressStatus): StatusTokenStyle {
  return STATUS_TOKEN_MAP[status] || STATUS_TOKEN_MAP.no_sessions;
}

export function isInstructorChatSummary(
  entry: OperationChatSummaryEntry | null | undefined
): entry is OperationInstructorChatSummary {
  return Boolean(entry && entry.entityType === "instructor" && entry.instructorId);
}

export function isStudentChatSummary(
  entry: OperationChatSummaryEntry | null | undefined
): entry is OperationStudentChatSummary {
  return Boolean(
    entry &&
      entry.entityType === "student" &&
      Array.isArray(entry.studentIds) &&
      entry.studentIds.length > 0
  );
}

/** Returns true when a student status should render a visible status badge on chat cards. */
export function isDisplayableStudentStatus(
  status: OperationProgressStatus | null | undefined
): status is Exclude<OperationProgressStatus, "no_sessions"> {
  return (
    status === "overdue" ||
    status === "renewal_due" ||
    status === "active" ||
    status === "frozen" ||
    status === "paused"
  );
}

/**
 * Resolves the active sidebar tab for a linked student conversation.
 * Defaults to `"details"` to stay consistent with Instructor chats (`Details` | `Package`).
 */
export function resolveStudentSidebarTab(
  overridesByConvId: Readonly<Record<string, StudentSidebarTab>>,
  conversationId: string
): StudentSidebarTab {
  return overridesByConvId[conversationId] ?? "details";
}

/** Returns whether a linked conversation summary matches the Renewals filter & sub-filter. */
export function matchesOperationRenewalFilter(
  entry: OperationChatSummaryEntry | null | undefined,
  subFilter: OperationRenewalSubFilter = "all"
): boolean {
  if (!isStudentChatSummary(entry)) return false;
  if (subFilter === "overdue") return entry.overallStatus === "overdue";
  if (subFilter === "renewal_due") return entry.overallStatus === "renewal_due";
  if (subFilter === "frozen") return entry.overallStatus === "frozen" || Boolean(entry.isFrozen);
  return entry.overallStatus === "overdue" || entry.overallStatus === "renewal_due";
}

/** Computes main-inbox renewal counts (`total = overdue + renewalDue`, plus `frozen`). */
export function computeOperationRenewalCounts(
  conversations: ReadonlyArray<{ id: string; isDone?: boolean | null; isArchived?: boolean | null }>,
  summaryMap: Readonly<Record<string, OperationChatSummaryEntry>>
): OperationRenewalCounts {
  let overdue = 0;
  let renewalDue = 0;
  let frozen = 0;

  for (let i = 0; i < conversations.length; i++) {
    const conv = conversations[i];
    if (conv.isArchived || conv.isDone) continue;
    const entry = summaryMap[conv.id];
    if (!isStudentChatSummary(entry)) continue;
    if (entry.overallStatus === "overdue") overdue += 1;
    else if (entry.overallStatus === "renewal_due") renewalDue += 1;
    if (entry.overallStatus === "frozen" || entry.isFrozen) frozen += 1;
  }

  return {
    total: overdue + renewalDue,
    overdue,
    renewalDue,
    frozen,
  };
}

/** Comparator sorting Renewals view by urgency: Overdue (most unpaid) -> Renewal due (0 left -> 1 left) -> Frozen -> recent. */
export function compareOperationRenewalUrgency(
  a: { id: string; lastMessageAt?: number },
  b: { id: string; lastMessageAt?: number },
  summaryMap: Readonly<Record<string, OperationChatSummaryEntry>>
): number {
  const rank = (entry: OperationChatSummaryEntry | undefined): number => {
    if (!isStudentChatSummary(entry)) return 99;
    if (entry.overallStatus === "overdue") return 0;
    if (entry.overallStatus === "renewal_due") return 1;
    if (entry.overallStatus === "frozen" || entry.isFrozen) return 2;
    return 3;
  };

  const entryA = summaryMap[a.id];
  const entryB = summaryMap[b.id];
  const rDiff = rank(entryA) - rank(entryB);
  if (rDiff !== 0) return rDiff;

  if (isStudentChatSummary(entryA) && isStudentChatSummary(entryB)) {
    if (entryA.overallStatus === "overdue" && entryB.overallStatus === "overdue") {
      const unpaidDiff = (entryB.unpaidSessions ?? 0) - (entryA.unpaidSessions ?? 0);
      if (unpaidDiff !== 0) return unpaidDiff;
    }
    if (entryA.overallStatus === "renewal_due" && entryB.overallStatus === "renewal_due") {
      const remA = typeof entryA.nearestRemaining === "number" ? entryA.nearestRemaining : 99;
      const remB = typeof entryB.nearestRemaining === "number" ? entryB.nearestRemaining : 99;
      if (remA !== remB) return remA - remB;
    }
  }

  return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
}

/** Extracts ordered tracks to show in a Student Status Panel (activeTracks fallback -> non-empty tracks map). */
export function getStudentPanelTracks(
  student: OperationStudentPanelProgress
): OperationTrackProgress[] {
  if (Array.isArray(student.activeTracks) && student.activeTracks.length > 0) {
    return student.activeTracks;
  }
  const order: OperationTrackKey[] = ["in_person", "practice", "theory"];
  return order
    .map((key) => student.tracks?.[key])
    .filter(
      (t): t is OperationTrackProgress =>
        Boolean(
          t &&
            (t.sessionTotal > 0 ||
              t.sessionNumber > 0 ||
              (Array.isArray(t.assignedInstructorNames) && t.assignedInstructorNames.length > 0))
        )
    );
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** Formats an ISO date as `Fri, 20-Nov-26` for the Block 6 Full History table. */
export function formatHistorySessionDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const weekday = SHORT_WEEKDAYS[d.getUTCDay()];
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS[d.getUTCMonth()];
  const yr = String(d.getUTCFullYear()).slice(-2);
  return `${weekday}, ${day}-${month}-${yr}`;
}

/** Formats an ISO date as `20-Nov-2026` for cycle headers and freeze dates. */
export function formatFullSessionDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS[d.getUTCMonth()];
  return `${day}-${month}-${d.getUTCFullYear()}`;
}

/**
 * Resolves the active sidebar tab for a linked instructor conversation.
 * Defaults to `"details"` without needing a reset `useEffect`.
 */
export function resolveInstructorSidebarTab(
  overridesByConvId: Readonly<Record<string, InstructorSidebarTab>>,
  conversationId: string
): InstructorSidebarTab {
  return overridesByConvId[conversationId] ?? "details";
}

/**
 * Returns the active instructor return context only when the currently opened
 * conversation matches the student chat navigated to from the instructor sidebar.
 */
export function getActiveInstructorReturnContext<TFilter extends string>(
  returnContext: InstructorReturnContext<TFilter> | null,
  activeConversationId: string | null | undefined
): InstructorReturnContext<TFilter> | null {
  if (!returnContext || !activeConversationId) return null;
  if (returnContext.studentConvId !== activeConversationId) return null;
  if (returnContext.instructorConvId === activeConversationId) return null;
  return returnContext;
}

/** Normalizes a captured sidebar view state (clamps scrollTop, keeps valid fields). */
export function sanitizeInstructorSidebarViewState(
  state: Partial<InstructorSidebarViewState> | null | undefined
): InstructorSidebarViewState {
  if (!state) return { ...DEFAULT_INSTRUCTOR_SIDEBAR_VIEW_STATE };
  const scrollTop =
    typeof state.scrollTop === "number" && Number.isFinite(state.scrollTop) && state.scrollTop > 0
      ? Math.round(state.scrollTop)
      : 0;
  const searchQuery = typeof state.searchQuery === "string" ? state.searchQuery : "";
  return {
    searchOpen: Boolean(state.searchOpen || searchQuery.length > 0),
    searchQuery,
    trackFilter: state.trackFilter ?? "all",
    showPausedSection: Boolean(state.showPausedSection),
    scrollTop,
  };
}

/** Extracts 1–2 uppercase initials from a student name for circular fallback avatars. */
export function getStudentInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

/** Formats an ISO date string into compact `DD-Mon` (e.g. `27-Nov`), or empty string if invalid. */
export function formatShortSessionDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS[d.getUTCMonth()];
  return `${day}-${month}`;
}

/** Computes a bounded 0–100 percentage for a track's progress bar. */
export function getTrackProgressPercent(sessionNumber: number, sessionTotal: number): number {
  if (!Number.isFinite(sessionTotal) || sessionTotal <= 0) return 0;
  if (!Number.isFinite(sessionNumber) || sessionNumber <= 0) return 0;
  return Math.min(100, Math.round((sessionNumber / sessionTotal) * 100));
}

/** Formats concise 1-line subtitle metadata for an instructor header. */
export function formatInstructorSubtitle(
  primaryInstrument: ReadonlyArray<string>,
  teachingModes: ReadonlyArray<string>
): string {
  const parts: string[] = [];
  const instruments = primaryInstrument.map((s) => s.trim()).filter(Boolean);
  const modes = teachingModes.map((s) => s.trim()).filter(Boolean);
  if (instruments.length > 0) parts.push(instruments.join(", "));
  if (modes.length > 0) parts.push(modes.join(" · "));
  return parts.join(" · ");
}

/** Returns true when a name string is empty or just a raw phone / senderId placeholder. */
export function isPhoneLikeDisplayName(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^(op_|fin_)/i.test(trimmed)) return true;
  const stripped = trimmed.replace(/[\s\-()+]/g, "");
  return /^\d{7,16}$/.test(stripped);
}

function pickCleanName(raw: string | null | undefined): string | null {
  if (!raw || isPhoneLikeDisplayName(raw)) return null;
  return raw.trim();
}

/**
 * Resolves the primary display name (CRM-saved contact name first!) and optional
 * subtle student sub-label when the CRM contact is saved under a parent/mother name
 * that differs from the School App student name.
 */
export function resolveStudentRowNames({
  student,
  crmNameByConversationId,
}: {
  student: OperationInstructorRosterStudent;
  crmNameByConversationId?: Readonly<Record<string, string | null>>;
}): { primaryName: string; studentSubLabel: string | null } {
  const liveDirectName = student.directConversationId
    ? pickCleanName(crmNameByConversationId?.[student.directConversationId])
    : null;
  const liveGroupName = student.groupConversationId
    ? pickCleanName(crmNameByConversationId?.[student.groupConversationId])
    : null;
  const serverCrmName = pickCleanName(student.crmDisplayName);
  const appStudentName = student.studentName.trim();

  const primaryName = liveDirectName || liveGroupName || serverCrmName || appStudentName;

  // Show the School App student name quietly in the subtitle only when the CRM contact name
  // does not already contain the student's first name (e.g. mother's saved contact name)
  let studentSubLabel: string | null = null;
  if (appStudentName && primaryName) {
    const normPrimary = primaryName.toLowerCase();
    const firstToken = appStudentName.toLowerCase().split(/\s+/)[0] || "";
    if (firstToken.length >= 2 && !normPrimary.includes(firstToken)) {
      studentSubLabel = appStudentName;
    }
  }

  return { primaryName, studentSubLabel };
}

/**
 * Client-side filter for an instructor's assigned student list.
 * Filters by search query (CRM saved name, student name, instrument, branch), selected track, and status.
 */
export function filterInstructorRosterStudents({
  students,
  query = "",
  trackFilter = "all",
  statusFilter = "all",
  crmNameByConversationId,
}: {
  students: ReadonlyArray<OperationInstructorRosterStudent>;
  query?: string;
  trackFilter?: InstructorTrackFilter;
  statusFilter?: InstructorStatusFilter;
  crmNameByConversationId?: Readonly<Record<string, string | null>>;
}): OperationInstructorRosterStudent[] {
  const cleanQuery = query.trim().toLowerCase();

  return students
    .map((student) => {
      if (trackFilter !== "all") {
        const matchingTracks = student.tracks.filter((t) => t.track === trackFilter);
        if (matchingTracks.length === 0) return null;
        return { ...student, tracks: matchingTracks };
      }
      return student;
    })
    .filter((student): student is OperationInstructorRosterStudent => {
      if (!student) return false;

      if (statusFilter !== "all") {
        const matchesStatus =
          student.status === statusFilter ||
          student.tracks.some((t) => t.status === statusFilter);
        if (!matchesStatus) return false;
      }

      if (cleanQuery) {
        const { primaryName } = resolveStudentRowNames({
          student,
          crmNameByConversationId,
        });
        const haystack =
          `${primaryName} ${student.studentName} ${student.crmDisplayName || ""} ${student.instrument} ${student.branchLocation}`.toLowerCase();
        if (!haystack.includes(cleanQuery)) return false;
      }

      return true;
    });
}
