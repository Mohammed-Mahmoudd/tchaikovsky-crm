import type { Conversation } from "../context/CRMContext";
import type { OperationTask } from "./operationTasks";
import type { PaymentVerificationRequest } from "./paymentVerifications";

export type DepartmentTimelineEventKind =
  | "message_sent"
  | "chat_assigned"
  | "note_updated"
  | "task_created"
  | "task_completed"
  | "payment_paid"
  | "payment_flagged"
  | "payment_submitted";

export type DepartmentBadgeTone = "green" | "red" | "amber" | "blue" | "neutral";

export interface DepartmentTimelineEvent {
  id: string;
  kind: DepartmentTimelineEventKind;
  timestamp: number;
  actor: string;
  actorId?: string;
  actionPhrase: string;
  subjectName: string;
  channel: string;
  summary?: string;
  detail?: string;
  badgeLabel?: string;
  badgeTone?: DepartmentBadgeTone;
  conversationId?: string;
  searchableText: string;
}

export interface DepartmentTimelineDayGroup {
  dateKey: string;
  label: string;
  items: DepartmentTimelineEvent[];
}

const TIME_12_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const FULL_DAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank Transfer",
  card_mada: "Card / Mada",
  cash: "Cash",
  tabby_tamara: "Tabby / Tamara",
  other: "Other",
};

function parseEpochMs(raw: string | number | null | undefined): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  if (typeof raw === "string" && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 1_000_000_000_000) return asNum;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  return 0;
}

function isInRange(ts: number, startMs: number, endMs: number): boolean {
  if (!Number.isFinite(ts) || ts <= 0) return false;
  if (startMs > 0 && ts < startMs) return false;
  if (endMs > 0 && ts > endMs) return false;
  return true;
}

function resolveConvDisplayName(c: Conversation): string {
  return (c.leadName || c.profileName || c.name || c.phone || c.id || "Unknown").trim();
}

function formatIsoLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatEventTime12(timestamp: number): string {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp <= 0) return "";
  return TIME_12_FORMATTER.format(new Date(timestamp));
}

export function formatCompactRelativeTime(ts: number, todayStartMs: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return "";
  if (ts >= todayStartMs) {
    return TIME_12_FORMATTER.format(new Date(ts));
  }
  if (ts >= todayStartMs - 86_400_000) {
    return "Yesterday";
  }
  return SHORT_DATE_FORMATTER.format(new Date(ts));
}

export function formatCompactSar(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, "")}M SAR`;
  if (safe >= 10_000) return `${(safe / 1_000).toFixed(1).replace(/\.0$/, "")}k SAR`;
  return `${safe.toLocaleString()} SAR`;
}

export function formatSimpleDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "—";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (totalMin < 60) return remSec > 0 ? `${totalMin}m ${remSec}s` : `${totalMin}m`;
  const totalHr = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHr < 24) return remMin > 0 ? `${totalHr}h ${remMin}m` : `${totalHr}h`;
  const days = Math.floor(totalHr / 24);
  const remHr = totalHr % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
}

function collectConversationEvents({
  conversations,
  startMs,
  endMs,
}: {
  conversations: ReadonlyArray<Conversation>;
  startMs: number;
  endMs: number;
}): DepartmentTimelineEvent[] {
  const out: DepartmentTimelineEvent[] = [];

  for (let i = 0; i < conversations.length; i += 1) {
    const conv = conversations[i];
    if (!conv) continue;
    const displayName = resolveConvDisplayName(conv);
    const channelLabel = conv.isGroup ? "WA Group" : conv.channel || "WA";
    const loggedMsgKeys = new Set<string>();

    const log = Array.isArray(conv.activityLog) ? conv.activityLog : [];
    for (let j = 0; j < log.length; j += 1) {
      const entry = log[j];
      if (!entry) continue;
      if (
        entry.type !== "message_sent" &&
        entry.type !== "lead_assigned" &&
        entry.type !== "note_updated"
      ) {
        continue;
      }
      const actor = String(entry.actor || "").trim();
      if (!actor || actor.toLowerCase() === "system" || actor.toLowerCase() === "unassigned") {
        continue;
      }
      const ts = parseEpochMs(entry.timestamp);
      if (!isInRange(ts, startMs, endMs)) continue;

      if (entry.type === "message_sent") {
        const text = String(entry.detail || entry.summary || "").trim();
        loggedMsgKeys.add(`${Math.floor(ts / 2000)}:${actor.toLowerCase()}:${text.slice(0, 40)}`);
        out.push({
          id: `conv-log-${conv.id}-${entry.id || j}`,
          kind: "message_sent",
          timestamp: ts,
          actor,
          actionPhrase: "replied to",
          subjectName: displayName,
          channel: channelLabel,
          detail: text || "Sent a message",
          conversationId: conv.id,
          searchableText: `${actor} ${displayName} ${conv.phone || ""} ${text} ${channelLabel}`.toLowerCase(),
        });
      } else if (entry.type === "lead_assigned") {
        const target = String(entry.toValue || entry.summary || "").trim();
        out.push({
          id: `conv-log-${conv.id}-${entry.id || j}`,
          kind: "chat_assigned",
          timestamp: ts,
          actor,
          actionPhrase: "assigned chat",
          subjectName: displayName,
          channel: channelLabel,
          summary: target ? `Assigned to ${target}` : entry.summary || "Updated assignee",
          conversationId: conv.id,
          searchableText: `${actor} ${displayName} ${target} assigned ${channelLabel}`.toLowerCase(),
        });
      } else {
        const detail = String(entry.detail || entry.summary || "").trim();
        out.push({
          id: `conv-log-${conv.id}-${entry.id || j}`,
          kind: "note_updated",
          timestamp: ts,
          actor,
          actionPhrase: "updated note on",
          subjectName: displayName,
          channel: channelLabel,
          detail: detail || undefined,
          conversationId: conv.id,
          searchableText: `${actor} ${displayName} ${detail} note ${channelLabel}`.toLowerCase(),
        });
      }
    }

    const msgs = Array.isArray(conv.messages) ? conv.messages : [];
    for (let j = 0; j < msgs.length; j += 1) {
      const m = msgs[j];
      if (!m || m.isIncoming) continue;
      const actor = String(m.senderName || "").trim();
      if (!actor || actor.toLowerCase() === "system") continue;
      const ts = parseEpochMs(m.timestamp);
      if (!isInRange(ts, startMs, endMs)) continue;
      const firstAttachmentType =
        Array.isArray(m.attachments) && m.attachments.length > 0
          ? String((m.attachments[0] as { type?: unknown } | null)?.type || "").trim()
          : "";
      const text = String(m.text || (firstAttachmentType ? `[${firstAttachmentType}]` : "")).trim();
      const dedupeKey = `${Math.floor(ts / 2000)}:${actor.toLowerCase()}:${text.slice(0, 40)}`;
      if (loggedMsgKeys.has(dedupeKey)) continue;
      loggedMsgKeys.add(dedupeKey);

      out.push({
        id: `conv-msg-${conv.id}-${m.id || j}`,
        kind: "message_sent",
        timestamp: ts,
        actor,
        actionPhrase: "replied to",
        subjectName: displayName,
        channel: channelLabel,
        detail: text || "Sent a message",
        conversationId: conv.id,
        searchableText: `${actor} ${displayName} ${conv.phone || ""} ${text} ${channelLabel}`.toLowerCase(),
      });
    }
  }

  return out;
}

/**
 * Builds the Operations department timeline from Operation Inbox conversations and Operation tasks.
 * Strictly contains ZERO SAR / financial amounts.
 */
export function buildOperationTimelineEvents({
  conversations,
  tasks,
  startMs = 0,
  endMs = 0,
}: {
  conversations: ReadonlyArray<Conversation>;
  tasks: ReadonlyArray<OperationTask>;
  startMs?: number;
  endMs?: number;
}): DepartmentTimelineEvent[] {
  const events = collectConversationEvents({ conversations, startMs, endMs });

  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    if (!task) continue;

    const completedTs = task.status === "done" ? parseEpochMs(task.completedAt || task.updatedAt) : 0;
    if (completedTs > 0 && isInRange(completedTs, startMs, endMs)) {
      const actor = String(task.completedBy?.name || task.assignee?.name || task.createdBy?.name || "Operations").trim();
      const actorId = task.completedBy?.id || task.assignee?.id || task.createdBy?.id || undefined;
      const contextBits = [task.studentName, task.campus].filter(Boolean).join(" · ");
      events.push({
        id: `task-done-${task.id}`,
        kind: "task_completed",
        timestamp: completedTs,
        actor,
        actorId,
        actionPhrase: "completed task",
        subjectName: task.title,
        channel: "Task",
        summary: contextBits || undefined,
        detail: task.description || undefined,
        badgeLabel: "Done",
        badgeTone: "green",
        conversationId: task.conversationId || undefined,
        searchableText: `${actor} ${task.title} ${task.studentName} ${task.campus} ${task.description} completed done task`.toLowerCase(),
      });
    }

    const createdTs = parseEpochMs(task.createdAt);
    if (createdTs > 0 && isInRange(createdTs, startMs, endMs)) {
      const actor = String(task.createdBy?.name || task.assignee?.name || "Operations").trim();
      const actorId = task.createdBy?.id || task.assignee?.id || undefined;
      const contextBits = [
        task.studentName,
        task.campus,
        task.assignee?.name ? `Assigned to ${task.assignee.name}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      events.push({
        id: `task-new-${task.id}`,
        kind: "task_created",
        timestamp: createdTs,
        actor,
        actorId,
        actionPhrase: "created task",
        subjectName: task.title,
        channel: "Task",
        summary: contextBits || undefined,
        detail: task.description || undefined,
        badgeLabel: task.isOverdue ? "Overdue" : task.priority === "high" ? "High" : undefined,
        badgeTone: task.isOverdue ? "red" : task.priority === "high" ? "amber" : "neutral",
        conversationId: task.conversationId || undefined,
        searchableText: `${actor} ${task.title} ${task.studentName} ${task.campus} ${task.assignee?.name || ""} ${task.description} created task`.toLowerCase(),
      });
    }
  }

  events.sort((a, b) => b.timestamp - a.timestamp);
  return events;
}

/**
 * Builds the Finance department timeline from Finance Inbox conversations and payment verification reviews.
 */
export function buildFinanceTimelineEvents({
  conversations,
  payments,
  startMs = 0,
  endMs = 0,
}: {
  conversations: ReadonlyArray<Conversation>;
  payments: ReadonlyArray<PaymentVerificationRequest>;
  startMs?: number;
  endMs?: number;
}): DepartmentTimelineEvent[] {
  const events = collectConversationEvents({ conversations, startMs, endMs });

  for (let i = 0; i < payments.length; i += 1) {
    const p = payments[i];
    if (!p) continue;
    const methodLabel = PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod || "Payment";
    const amountLabel = `${Math.round(Number(p.amountSar) || 0).toLocaleString()} SAR`;
    const reqTs = parseEpochMs(p.requestedAt);

    if (p.status === "paid" || p.status === "not_paid") {
      const reviewedTs = parseEpochMs(p.reviewedAt) || parseEpochMs(p.paidDate);
      if (reviewedTs > 0 && isInRange(reviewedTs, startMs, endMs)) {
        const actor = String(p.reviewedBy?.name || "Finance").trim();
        const actorId = p.reviewedBy?.id || undefined;
        const turnaround =
          reqTs > 0 && reviewedTs >= reqTs ? formatSimpleDurationMs(reviewedTs - reqTs) : null;
        const summaryParts = [
          amountLabel,
          methodLabel,
          p.campus,
          p.cycleLabel,
          turnaround ? `Turnaround ${turnaround}` : "",
        ].filter(Boolean);

        events.push({
          id: `pay-rev-${p.id}`,
          kind: p.status === "paid" ? "payment_paid" : "payment_flagged",
          timestamp: reviewedTs,
          actor,
          actorId,
          actionPhrase: p.status === "paid" ? "confirmed payment for" : "flagged payment for",
          subjectName: p.studentName || p.conversationName || "Student",
          channel: "Payment",
          summary: summaryParts.join(" · "),
          detail: p.financeNote || p.financeReference || undefined,
          badgeLabel: p.status === "paid" ? "Paid" : "Flagged",
          badgeTone: p.status === "paid" ? "green" : "red",
          conversationId: p.conversationId || p.directConversationId || p.groupConversationId || undefined,
          searchableText: `${actor} ${p.studentName} ${p.campus} ${p.cycleLabel} ${amountLabel} ${methodLabel} ${p.financeNote || ""} ${p.financeReference || ""} ${p.status}`.toLowerCase(),
        });
      }
    } else if (p.status === "pending" && reqTs > 0 && isInRange(reqTs, startMs, endMs)) {
      const requester = String(p.requestedBy?.name || "Operations").trim();
      const summaryParts = [amountLabel, methodLabel, p.campus, p.cycleLabel].filter(Boolean);
      events.push({
        id: `pay-req-${p.id}`,
        kind: "payment_submitted",
        timestamp: reqTs,
        actor: requester,
        actorId: p.requestedBy?.id || undefined,
        actionPhrase: "submitted payment check for",
        subjectName: p.studentName || p.conversationName || "Student",
        channel: "Payment",
        summary: summaryParts.join(" · "),
        detail: p.operationNote || p.submittedReference || undefined,
        badgeLabel: "Pending",
        badgeTone: "amber",
        conversationId: p.conversationId || p.directConversationId || p.groupConversationId || undefined,
        searchableText: `${requester} ${p.studentName} ${p.campus} ${p.cycleLabel} ${amountLabel} ${methodLabel} ${p.operationNote || ""} pending`.toLowerCase(),
      });
    }
  }

  events.sort((a, b) => b.timestamp - a.timestamp);
  return events;
}

/** Filters department timeline events by optional staff member selection and search query. */
export function filterDepartmentTimeline({
  events,
  selectedAgentName,
  selectedAgentId,
  searchQuery,
}: {
  events: ReadonlyArray<DepartmentTimelineEvent>;
  selectedAgentName?: string | null;
  selectedAgentId?: string | null;
  searchQuery?: string;
}): DepartmentTimelineEvent[] {
  const cleanName = (selectedAgentName || "").trim().toLowerCase();
  const cleanId = (selectedAgentId || "").trim();
  const q = (searchQuery || "").trim().toLowerCase();

  return events.filter((ev) => {
    if (cleanName) {
      const idMatches = Boolean(cleanId && ev.actorId && ev.actorId === cleanId);
      const nameMatches = ev.actor.trim().toLowerCase() === cleanName;
      if (!idMatches && !nameMatches) return false;
    }
    if (q && !ev.searchableText.includes(q)) return false;
    return true;
  });
}

/** Groups newest-first timeline events into calendar day sections (`Today`, `Yesterday`, or full date). */
export function groupDepartmentEventsByDay(
  events: ReadonlyArray<DepartmentTimelineEvent>,
  todayStartMs: number
): DepartmentTimelineDayGroup[] {
  const todayKey = formatIsoLocalDateKey(todayStartMs);
  const yesterdayKey = formatIsoLocalDateKey(todayStartMs - 86_400_000);
  const groups: DepartmentTimelineDayGroup[] = [];
  const byKey = new Map<string, DepartmentTimelineDayGroup>();

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    const dateKey = formatIsoLocalDateKey(ev.timestamp);
    let group = byKey.get(dateKey);
    if (!group) {
      const label =
        dateKey === todayKey
          ? "Today"
          : dateKey === yesterdayKey
            ? "Yesterday"
            : FULL_DAY_FORMATTER.format(new Date(ev.timestamp));
      group = { dateKey, label, items: [] };
      byKey.set(dateKey, group);
      groups.push(group);
    }
    group.items.push(ev);
  }

  return groups;
}

const TASK_STATUS_RANK: Record<string, number> = {
  in_progress: 1,
  todo: 2,
  done: 3,
};

/** Filters Operations tasks for the Team KPIs `Tasks` tab, sorted overdue → active → completed. */
export function filterDepartmentTasks({
  tasks,
  selectedAgentName,
  selectedAgentId,
  assigneeFilter = "all",
  startMs = 0,
  endMs = 0,
  searchQuery = "",
}: {
  tasks: ReadonlyArray<OperationTask>;
  selectedAgentName?: string | null;
  selectedAgentId?: string | null;
  assigneeFilter?: string;
  startMs?: number;
  endMs?: number;
  searchQuery?: string;
}): OperationTask[] {
  const cleanSelectedName = (selectedAgentName || "").trim().toLowerCase();
  const cleanSelectedId = (selectedAgentId || "").trim();
  const cleanFilter = (assigneeFilter || "all").trim().toLowerCase();
  const q = searchQuery.trim().toLowerCase();

  const filtered = tasks.filter((t) => {
    const assigneeName = (t.assignee?.name || "").trim().toLowerCase();
    const assigneeId = (t.assignee?.id || "").trim();

    if (cleanSelectedName) {
      const matchId = Boolean(cleanSelectedId && assigneeId && assigneeId === cleanSelectedId);
      const matchName = assigneeName === cleanSelectedName;
      if (!matchId && !matchName) return false;
    } else if (cleanFilter !== "all") {
      if (assigneeName !== cleanFilter) return false;
    }

    if (startMs > 0 || endMs > 0) {
      const isOpen = t.status !== "done";
      const completedTs = parseEpochMs(t.completedAt || t.updatedAt);
      const createdTs = parseEpochMs(t.createdAt);
      const inWindow =
        (t.status === "done" && isInRange(completedTs, startMs, endMs)) ||
        isInRange(createdTs, startMs, endMs);
      if (!isOpen && !inWindow) return false;
    }

    if (q) {
      const hay = `${t.title} ${t.description} ${t.studentName} ${t.campus} ${t.assignee?.name || ""} ${t.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return filtered.sort((a, b) => {
    const aOverdue = a.status !== "done" && a.isOverdue ? 0 : 1;
    const bOverdue = b.status !== "done" && b.isOverdue ? 0 : 1;
    if (aOverdue !== bOverdue) return aOverdue - bOverdue;
    const aRank = TASK_STATUS_RANK[a.status] ?? 4;
    const bRank = TASK_STATUS_RANK[b.status] ?? 4;
    if (aRank !== bRank) return aRank - bRank;
    const aTs = parseEpochMs(a.completedAt || a.updatedAt || a.createdAt);
    const bTs = parseEpochMs(b.completedAt || b.updatedAt || b.createdAt);
    return bTs - aTs;
  });
}

/** Filters Finance payment verification requests for the Team KPIs `Payments` tab. */
export function filterDepartmentPayments({
  payments,
  selectedAgentName,
  selectedAgentId,
  statusFilter = "all",
  startMs = 0,
  endMs = 0,
  searchQuery = "",
}: {
  payments: ReadonlyArray<PaymentVerificationRequest>;
  selectedAgentName?: string | null;
  selectedAgentId?: string | null;
  statusFilter?: "all" | "pending" | "paid" | "not_paid";
  startMs?: number;
  endMs?: number;
  searchQuery?: string;
}): PaymentVerificationRequest[] {
  const cleanSelectedName = (selectedAgentName || "").trim().toLowerCase();
  const cleanSelectedId = (selectedAgentId || "").trim();
  const q = searchQuery.trim().toLowerCase();

  const filtered = payments.filter((p) => {
    if (cleanSelectedName) {
      const revName = (p.reviewedBy?.name || "").trim().toLowerCase();
      const revId = (p.reviewedBy?.id || "").trim();
      const matchId = Boolean(cleanSelectedId && revId && revId === cleanSelectedId);
      const matchName = revName === cleanSelectedName;
      if (!matchId && !matchName) return false;
    }

    if (statusFilter !== "all" && p.status !== statusFilter) {
      return false;
    }

    if (startMs > 0 || endMs > 0) {
      const primaryTs =
        p.status === "pending"
          ? parseEpochMs(p.requestedAt)
          : parseEpochMs(p.reviewedAt) || parseEpochMs(p.paidDate);
      if (p.status !== "pending" && !isInRange(primaryTs, startMs, endMs)) {
        return false;
      }
      if (p.status === "pending" && cleanSelectedName && !isInRange(primaryTs, startMs, endMs)) {
        return false;
      }
    }

    if (q) {
      const hay = `${p.studentName} ${p.campus} ${p.cycleLabel} ${p.paymentMethod} ${p.reviewedBy?.name || ""} ${p.requestedBy?.name || ""} ${p.financeReference} ${p.submittedReference} ${p.amountSar}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (b.status === "pending" && a.status !== "pending") return 1;
    const aTs = parseEpochMs(a.reviewedAt || a.paidDate || a.requestedAt);
    const bTs = parseEpochMs(b.reviewedAt || b.paidDate || b.requestedAt);
    return bTs - aTs;
  });
}
