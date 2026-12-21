import type {
  OperationChatSummaryEntry,
  OperationProgressStatus,
} from "./operationInstructorSidebar";

export type OperationTaskPriority = "high" | "medium" | "low";
export type OperationTaskStatus = "todo" | "in_progress" | "done";
export type OperationTaskView = "team" | "mine" | "overdue";
export type OperationTaskDueFilter = "all" | "overdue" | "today" | "this_week" | "no_date";

export interface OperationTaskActor {
  id: string;
  name: string;
  role: string;
}

export interface OperationTaskComment {
  id: string;
  author: OperationTaskActor | null;
  text: string;
  createdAt: string | null;
}

export interface OperationTask {
  id: string;
  title: string;
  description: string;
  assignee: OperationTaskActor | null;
  dueDate: string | null;
  isOverdue: boolean;
  daysOverdue: number;
  priority: OperationTaskPriority;
  status: OperationTaskStatus;
  campus: string;
  studentId: string;
  studentName: string;
  conversationId: string;
  conversationName: string;
  comments: OperationTaskComment[];
  commentCount: number;
  createdBy: OperationTaskActor | null;
  completedAt: string | null;
  completedBy: OperationTaskActor | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OperationTaskAssigneeOption {
  id: string;
  name: string;
  role: string;
  avatar: string;
}

export interface OperationTaskSummary {
  totalCount: number;
  openCount: number;
  myOpenCount: number;
  overdueCount: number;
  todoCount: number;
  inProgressCount: number;
  doneCount: number;
}

export interface OperationTaskNotification {
  id: string;
  recipientUserId: string;
  type: "assigned" | "commented" | "overdue";
  taskId: string;
  taskTitle: string;
  studentName: string;
  campus: string;
  conversationId: string;
  actorId: string;
  actorName: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string | null;
}

export interface CreateOperationTaskInput {
  title: string;
  description?: string;
  assigneeId?: string;
  assigneeName?: string;
  dueDate?: string | null;
  priority?: OperationTaskPriority;
  status?: OperationTaskStatus;
  campus?: string;
  studentId?: string;
  studentName?: string;
  conversationId?: string;
  conversationName?: string;
}

export interface UpdateOperationTaskInput {
  title?: string;
  description?: string;
  assigneeId?: string;
  assigneeName?: string;
  dueDate?: string | null;
  priority?: OperationTaskPriority;
  status?: OperationTaskStatus;
  campus?: string;
}

export const EMPTY_TASK_SUMMARY: Readonly<OperationTaskSummary> = {
  totalCount: 0,
  openCount: 0,
  myOpenCount: 0,
  overdueCount: 0,
  todoCount: 0,
  inProgressCount: 0,
  doneCount: 0,
};

export const TASK_PRIORITY_OPTIONS: ReadonlyArray<{
  value: OperationTaskPriority;
  label: string;
  accent: string;
  bg: string;
  border: string;
  text: string;
}> = [
  {
    value: "high",
    label: "High",
    accent: "var(--label-red-dot)",
    bg: "var(--label-red-bg)",
    border: "var(--label-red-border)",
    text: "var(--label-red-text)",
  },
  {
    value: "medium",
    label: "Medium",
    accent: "var(--label-amber-dot)",
    bg: "var(--label-amber-bg)",
    border: "var(--label-amber-border)",
    text: "var(--label-amber-text)",
  },
  {
    value: "low",
    label: "Low",
    accent: "var(--label-green-dot)",
    bg: "var(--label-green-bg)",
    border: "var(--label-green-border)",
    text: "var(--label-green-text)",
  },
];

export const TASK_STATUS_COLUMNS: ReadonlyArray<{
  value: OperationTaskStatus;
  label: string;
}> = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

export const TASK_DUE_FILTER_OPTIONS: ReadonlyArray<{
  value: OperationTaskDueFilter;
  label: string;
}> = [
  { value: "all", label: "All dates" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "this_week", label: "This week" },
  { value: "no_date", label: "No due date" },
];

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

function normalizeTaskRole(role?: string | null): string {
  if (!role) return "";
  const r = role.toLowerCase().trim();
  if (r === "chairman" || r === "owner" || r === "manager") return "chairman";
  if (
    r === "operation" ||
    r === "operations" ||
    r === "operation team" ||
    r === "operation_team" ||
    r === "ops"
  ) {
    return "operation";
  }
  return r;
}

export function canEditOperationTasksRole(role?: string | null): boolean {
  const norm = normalizeTaskRole(role);
  return norm === "operation" || norm === "chairman";
}

export function getTaskPriorityMeta(priority: OperationTaskPriority) {
  return (
    TASK_PRIORITY_OPTIONS.find((p) => p.value === priority) || TASK_PRIORITY_OPTIONS[1]
  );
}

export function getTaskStatusLabel(status: OperationTaskStatus): string {
  const found = TASK_STATUS_COLUMNS.find((s) => s.value === status);
  return found ? found.label : "To do";
}

export function getLocalTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatShortDueDate(dateKey: string | null | undefined): string {
  if (!dateKey) return "";
  const match = dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateKey;
  const monthIdx = Number(match[2]) - 1;
  const day = match[3];
  const month = SHORT_MONTHS[monthIdx];
  if (!month) return dateKey;
  return `${day}-${month}`;
}

export interface TaskDueDisplayMeta {
  label: string;
  tone: "overdue" | "today" | "normal" | "done" | "none";
}

export function getTaskDueDisplayMeta(
  task: Pick<OperationTask, "dueDate" | "status" | "isOverdue" | "daysOverdue">,
  todayKey: string = getLocalTodayDateKey()
): TaskDueDisplayMeta {
  if (!task.dueDate) {
    return { label: "", tone: "none" };
  }
  if (task.status === "done") {
    return { label: formatShortDueDate(task.dueDate), tone: "done" };
  }
  if (task.isOverdue || task.dueDate < todayKey) {
    const days = task.daysOverdue > 0 ? task.daysOverdue : 1;
    return { label: `Overdue ${days}d`, tone: "overdue" };
  }
  if (task.dueDate === todayKey) {
    return { label: "Due today", tone: "today" };
  }
  return { label: formatShortDueDate(task.dueDate), tone: "normal" };
}

export function groupTasksByStatus(
  tasks: ReadonlyArray<OperationTask>
): Record<OperationTaskStatus, OperationTask[]> {
  const grouped: Record<OperationTaskStatus, OperationTask[]> = {
    todo: [],
    in_progress: [],
    done: [],
  };
  for (const t of tasks) {
    if (t.status === "in_progress") grouped.in_progress.push(t);
    else if (t.status === "done") grouped.done.push(t);
    else grouped.todo.push(t);
  }
  return grouped;
}

export interface DirectoryStudentSnapshot {
  studentId: string;
  studentName: string;
  instrument?: string;
  branchLocation?: string;
  active?: string;
  status?: string;
}

export interface MinimalOperationConvForPicker {
  id: string;
  name?: string;
  leadName?: string;
  phone?: string;
  isGroup?: boolean;
  profilePic?: string | null;
  branch?: string;
}

export interface StudentPickerOption {
  key: string;
  studentId: string;
  studentName: string;
  crmDisplayName: string;
  campus: string;
  instrument: string;
  phone: string;
  conversationId: string;
  conversationName: string;
  profilePic: string | null;
  overallStatus: OperationProgressStatus | null;
}

function normalizePickerText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .trim()
    .replace(/[إأآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىي]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[\u064B-\u065F\u0670]/g, "");
}

function isPhoneLikeString(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^(op_|fin_)/i.test(trimmed)) return true;
  const stripped = trimmed.replace(/[\s\-()+]/g, "");
  return /^\d{7,16}$/.test(stripped);
}

function extractCleanConvLabel(conv: MinimalOperationConvForPicker | undefined): string {
  if (!conv) return "";
  for (const cand of [conv.leadName, conv.name]) {
    if (typeof cand === "string" && cand.trim() && !isPhoneLikeString(cand)) {
      return cand.trim();
    }
  }
  return "";
}

/**
 * Merges read-only School App directory students with linked Operation Inbox
 * conversations and live progress statuses so Operations staff can search any
 * student by CRM contact name, School App name, phone, campus, or instrument
 * and automatically link their chat & campus in one click.
 */
export function buildStudentPickerOptions({
  directoryStudents = [],
  summaryMap = {},
  operationConversations = [],
}: {
  directoryStudents?: ReadonlyArray<DirectoryStudentSnapshot>;
  summaryMap?: Readonly<Record<string, OperationChatSummaryEntry>>;
  operationConversations?: ReadonlyArray<MinimalOperationConvForPicker>;
}): StudentPickerOption[] {
  const convById = new Map<string, MinimalOperationConvForPicker>();
  for (const conv of operationConversations) {
    if (conv?.id) convById.set(conv.id, conv);
  }

  // Map studentId -> best linked Operation conversation (prefer 1:1 direct chat, then group)
  const linkedByStudentId = new Map<
    string,
    {
      directConv: MinimalOperationConvForPicker | null;
      groupConv: MinimalOperationConvForPicker | null;
      overallStatus: OperationProgressStatus | null;
      fallbackName: string;
    }
  >();

  for (const entry of Object.values(summaryMap)) {
    if (!entry || entry.entityType !== "student" || !Array.isArray(entry.studentIds)) {
      continue;
    }
    const conv = convById.get(entry.conversationId) || {
      id: entry.conversationId,
      isGroup: /^(?:op_)?grp_/i.test(entry.conversationId),
    };
    const isGroup = Boolean(conv.isGroup || /^(?:op_)?grp_/i.test(conv.id));

    entry.studentIds.forEach((sid, idx) => {
      if (!sid) return;
      const existing = linkedByStudentId.get(sid) || {
        directConv: null,
        groupConv: null,
        overallStatus: null,
        fallbackName: entry.studentNames?.[idx] || entry.studentNames?.[0] || "",
      };
      if (isGroup) {
        if (!existing.groupConv) existing.groupConv = conv;
      } else if (!existing.directConv) {
        existing.directConv = conv;
      }
      if (!existing.overallStatus && entry.overallStatus) {
        existing.overallStatus = entry.overallStatus;
      }
      if (!existing.fallbackName && entry.studentNames?.[idx]) {
        existing.fallbackName = entry.studentNames[idx];
      }
      linkedByStudentId.set(sid, existing);
    });
  }

  const result: StudentPickerOption[] = [];
  const seenStudentIds = new Set<string>();

  for (const st of directoryStudents) {
    if (!st?.studentId) continue;
    const sid = String(st.studentId);
    if (seenStudentIds.has(sid)) continue;
    seenStudentIds.add(sid);

    const linked = linkedByStudentId.get(sid);
    const bestConv = linked?.directConv || linked?.groupConv || null;
    const crmDisplayName =
      extractCleanConvLabel(linked?.directConv || undefined) ||
      extractCleanConvLabel(linked?.groupConv || undefined) ||
      "";
    const studentName = String(st.studentName || crmDisplayName || "").trim();
    if (!studentName) continue;

    result.push({
      key: sid,
      studentId: sid,
      studentName,
      crmDisplayName: crmDisplayName || studentName,
      campus: String(st.branchLocation || bestConv?.branch || "").trim(),
      instrument: String(st.instrument || "").trim(),
      phone: String(linked?.directConv?.phone || "").trim(),
      conversationId: bestConv?.id || "",
      conversationName: crmDisplayName || studentName,
      profilePic:
        linked?.directConv?.profilePic && !linked.directConv.isGroup
          ? linked.directConv.profilePic
          : null,
      overallStatus: linked?.overallStatus ?? null,
    });
  }

  // Fallback for linked Operation students if School App directory hasn't loaded yet
  for (const [sid, linked] of linkedByStudentId.entries()) {
    if (seenStudentIds.has(sid)) continue;
    seenStudentIds.add(sid);
    const bestConv = linked.directConv || linked.groupConv;
    const crmDisplayName =
      extractCleanConvLabel(linked.directConv || undefined) ||
      extractCleanConvLabel(linked.groupConv || undefined) ||
      "";
    const studentName = String(linked.fallbackName || crmDisplayName || "").trim();
    if (!studentName) continue;

    result.push({
      key: sid,
      studentId: sid,
      studentName,
      crmDisplayName: crmDisplayName || studentName,
      campus: String(bestConv?.branch || "").trim(),
      instrument: "",
      phone: String(linked.directConv?.phone || "").trim(),
      conversationId: bestConv?.id || "",
      conversationName: crmDisplayName || studentName,
      profilePic:
        linked.directConv?.profilePic && !linked.directConv.isGroup
          ? linked.directConv.profilePic
          : null,
      overallStatus: linked.overallStatus ?? null,
    });
  }

  result.sort((a, b) => {
    const linkedDiff = Number(Boolean(b.conversationId)) - Number(Boolean(a.conversationId));
    if (linkedDiff !== 0) return linkedDiff;
    return (a.crmDisplayName || a.studentName).localeCompare(
      b.crmDisplayName || b.studentName,
      undefined,
      { sensitivity: "base" }
    );
  });

  return result;
}

/**
 * Ranks and filters student picker options by CRM name, School App name, phone digits,
 * campus, and instrument (with Arabic & numeral normalization).
 */
export function filterStudentPickerOptions(
  options: ReadonlyArray<StudentPickerOption>,
  rawQuery: string,
  limit = 25
): StudentPickerOption[] {
  const normQ = normalizePickerText(rawQuery);
  const qDigits = normQ.replace(/\D/g, "");
  const qDigitsNoZero = qDigits.replace(/^0+/, "");

  if (!normQ) {
    return options.slice(0, limit);
  }

  const tokens = normQ.split(/\s+/).filter(Boolean);
  const scored: Array<{ opt: StudentPickerOption; score: number }> = [];

  for (const opt of options) {
    const primaryNorm = normalizePickerText(opt.crmDisplayName);
    const appNorm = normalizePickerText(opt.studentName);
    const campusNorm = normalizePickerText(opt.campus);
    const instrumentNorm = normalizePickerText(opt.instrument);
    const phoneDigits = opt.phone.replace(/\D/g, "");
    const combined = `${primaryNorm} ${appNorm} ${campusNorm} ${instrumentNorm}`;

    const matchesAllTokens = tokens.every((tok) => {
      if (combined.includes(tok)) return true;
      const tokDigits = tok.replace(/\D/g, "");
      const tokNoZero = tokDigits.replace(/^0+/, "");
      if (tokDigits.length >= 3 && phoneDigits.includes(tokDigits)) return true;
      if (tokNoZero.length >= 3 && phoneDigits.includes(tokNoZero)) return true;
      return false;
    });
    if (!matchesAllTokens) continue;

    let score = 1;
    if (primaryNorm.startsWith(normQ) || appNorm.startsWith(normQ)) {
      score = 4;
    } else if (
      primaryNorm.split(/\s+/).some((w) => w.startsWith(normQ)) ||
      appNorm.split(/\s+/).some((w) => w.startsWith(normQ))
    ) {
      score = 3;
    } else if (
      primaryNorm.includes(normQ) ||
      appNorm.includes(normQ) ||
      (qDigits.length >= 4 && phoneDigits.includes(qDigits)) ||
      (qDigitsNoZero.length >= 4 && phoneDigits.includes(qDigitsNoZero))
    ) {
      score = 2;
    }

    if (opt.conversationId) score += 0.25;
    scored.push({ opt, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (a.opt.crmDisplayName || a.opt.studentName).localeCompare(
        b.opt.crmDisplayName || b.opt.studentName,
        undefined,
        { sensitivity: "base" }
      )
  );

  return scored.slice(0, limit).map((s) => s.opt);
}

const PRIORITY_SORT_RANK: Readonly<Record<OperationTaskPriority, number>> = {
  high: 0,
  medium: 1,
  low: 2,
};

function addDaysToIsoDateKey(dateKey: string, days: number): string | null {
  const m = dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function diffIsoDateKeys(earlierKey: string, laterKey: string): number {
  const m1 = earlierKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const m2 = laterKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m1 || !m2) return 0;
  const ms1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const ms2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((ms2 - ms1) / (24 * 60 * 60 * 1000));
}

/** Recomputes `isOverdue` and `daysOverdue` locally after optimistic status/date edits. */
export function recomputeTaskOverdueFlags(
  task: OperationTask,
  todayKey: string = getLocalTodayDateKey()
): OperationTask {
  const overdue =
    task.status !== "done" && Boolean(task.dueDate && task.dueDate < todayKey);
  const daysOverdue =
    overdue && task.dueDate ? Math.max(1, diffIsoDateKeys(task.dueDate, todayKey)) : 0;
  if (task.isOverdue === overdue && task.daysOverdue === daysOverdue) {
    return task;
  }
  return { ...task, isOverdue: overdue, daysOverdue };
}

export function compareOperationTasksForBoard(
  a: OperationTask,
  b: OperationTask
): number {
  if (a.status === "done" && b.status === "done") {
    const tA = new Date(a.completedAt || a.updatedAt || 0).getTime() || 0;
    const tB = new Date(b.completedAt || b.updatedAt || 0).getTime() || 0;
    return tB - tA;
  }
  if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
  if (a.isOverdue && b.isOverdue && a.daysOverdue !== b.daysOverdue) {
    return b.daysOverdue - a.daysOverdue;
  }
  if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
    return a.dueDate.localeCompare(b.dueDate);
  }
  if (Boolean(a.dueDate) !== Boolean(b.dueDate)) {
    return a.dueDate ? -1 : 1;
  }
  const pDiff = (PRIORITY_SORT_RANK[a.priority] ?? 1) - (PRIORITY_SORT_RANK[b.priority] ?? 1);
  if (pDiff !== 0) return pDiff;
  const cA = new Date(a.createdAt || 0).getTime() || 0;
  const cB = new Date(b.createdAt || 0).getTime() || 0;
  return cB - cA;
}

export function extractTaskCampuses(tasks: ReadonlyArray<OperationTask>): string[] {
  const set = new Set<string>();
  for (const t of tasks) {
    if (t.campus) set.add(t.campus);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/** Computes live open/mine/overdue/column summary counts locally in < 0.1 ms. */
export function computeOperationTaskSummary(
  tasks: ReadonlyArray<OperationTask>,
  {
    viewerUserId = "",
    todayKey = getLocalTodayDateKey(),
  }: { viewerUserId?: string; todayKey?: string } = {}
): OperationTaskSummary {
  const cleanViewer = viewerUserId.trim();
  let totalCount = 0;
  let openCount = 0;
  let myOpenCount = 0;
  let overdueCount = 0;
  let todoCount = 0;
  let inProgressCount = 0;
  let doneCount = 0;

  for (const t of tasks) {
    totalCount += 1;
    const isDone = t.status === "done";
    const overdue = !isDone && Boolean(t.dueDate && t.dueDate < todayKey);
    const isMine = Boolean(cleanViewer && t.assignee?.id === cleanViewer);

    if (t.status === "todo") todoCount += 1;
    else if (t.status === "in_progress") inProgressCount += 1;
    else if (isDone) doneCount += 1;

    if (!isDone) {
      openCount += 1;
      if (isMine) myOpenCount += 1;
      if (overdue) overdueCount += 1;
    }
  }

  return {
    totalCount,
    openCount,
    myOpenCount,
    overdueCount,
    todoCount,
    inProgressCount,
    doneCount,
  };
}

/**
 * Pure client-side filter + sort engine so switching views (`Team board`, `My tasks`,
 * `Overdue`), typing search queries, and changing Assignee/Campus/Due filters happen
 * instantaneously in RAM with zero network round-trips.
 */
export function filterAndSortOperationTasks(
  tasks: ReadonlyArray<OperationTask>,
  {
    view = "team",
    assigneeId = "all",
    campus = "all",
    due = "all",
    conversationId = "",
    studentId = "",
    q = "",
    viewerUserId = "",
    todayKey = getLocalTodayDateKey(),
  }: {
    view?: OperationTaskView;
    assigneeId?: string;
    campus?: string;
    due?: OperationTaskDueFilter;
    conversationId?: string;
    studentId?: string;
    q?: string;
    viewerUserId?: string;
    todayKey?: string;
  } = {}
): OperationTask[] {
  const cleanViewer = viewerUserId.trim();
  const cleanConv = conversationId.trim();
  const cleanStudent = studentId.trim();
  const cleanCampus = campus && campus !== "all" ? campus.trim().toLowerCase() : "";
  const normQ = normalizePickerText(q);
  const tokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];
  const weekEnd = due === "this_week" ? addDaysToIsoDateKey(todayKey, 7) : null;

  const matched: OperationTask[] = [];

  for (const raw of tasks) {
    const task = recomputeTaskOverdueFlags(raw, todayKey);
    if (cleanConv && task.conversationId !== cleanConv) continue;
    if (cleanStudent && task.studentId !== cleanStudent) continue;

    if (view === "mine" && cleanViewer && task.assignee?.id !== cleanViewer) continue;
    if (view === "overdue" && !task.isOverdue) continue;

    if (assigneeId && assigneeId !== "all") {
      if (assigneeId === "unassigned") {
        if (task.assignee?.id) continue;
      } else if (task.assignee?.id !== assigneeId) {
        continue;
      }
    }

    if (cleanCampus && task.campus.toLowerCase() !== cleanCampus) continue;

    if (due && due !== "all") {
      if (due === "overdue" && !task.isOverdue) continue;
      if (due === "today" && task.dueDate !== todayKey) continue;
      if (due === "this_week") {
        if (!task.dueDate || !weekEnd || task.dueDate < todayKey || task.dueDate > weekEnd) {
          continue;
        }
      }
      if (due === "no_date" && task.dueDate) continue;
    }

    if (tokens.length > 0) {
      const hay = normalizePickerText(
        `${task.title} ${task.description} ${task.studentName} ${task.conversationName} ${task.campus} ${task.assignee?.name || ""}`
      );
      if (!tokens.every((tok) => hay.includes(tok))) continue;
    }

    matched.push(task);
  }

  matched.sort(compareOperationTasksForBoard);
  return matched;
}
