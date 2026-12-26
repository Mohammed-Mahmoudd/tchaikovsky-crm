export type NotificationChannel = "FB" | "IG" | "WA" | "TT";
export type NotificationRecipientScope = "all_admissions" | "selected";
export type NotificationFeedScope = "inbox" | "sent";

export const MAX_NOTIFICATION_NOTE_LENGTH = 400;

export interface NotificationRecipientRef {
  userId: string;
  name: string;
}

export interface NotificationReadEntry {
  userId: string;
  name: string;
  readAt: string | null;
}

export interface NotificationResolvedInfo {
  userId: string | null;
  name: string;
  resolvedAt: string | null;
}

export interface FollowUpNotification {
  id: string;
  type: "followup_request";
  senderId: string;
  senderName: string;
  conversationId: string;
  inbox: "admissions";
  displayName: string;
  channel: NotificationChannel;
  note: string;
  recipientScope: NotificationRecipientScope;
  recipientCount: number;
  readCount: number;
  isRead: boolean;
  readAt: string | null;
  isResolved: boolean;
  resolvedBy: NotificationResolvedInfo | null;
  createdAt: string;
  recipients?: NotificationRecipientRef[];
  readBy?: NotificationReadEntry[];
}

export interface NotificationRecipientOption {
  id: string;
  name: string;
  role: string;
  avatar: string;
}

export function formatNotificationBadgeCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  if (count > 99) return "99+";
  return String(Math.floor(count));
}

export function applyNotificationCreated(
  list: FollowUpNotification[],
  incoming: FollowUpNotification,
  maxItems?: number
): FollowUpNotification[] {
  const withoutDup = list.filter((item) => item.id !== incoming.id);
  const next = [incoming, ...withoutDup];
  return typeof maxItems === "number" && maxItems > 0 ? next.slice(0, maxItems) : next;
}

export function applyNotificationRead(
  list: FollowUpNotification[],
  notificationId: string,
  reader: NotificationReadEntry,
  viewerUserId: string
): { list: FollowUpNotification[]; becameReadForViewer: boolean } {
  let becameReadForViewer = false;
  const nextList = list.map((item) => {
    if (item.id !== notificationId) return item;
    const isViewer = Boolean(viewerUserId && reader.userId === viewerUserId);
    const prevReadBy = Array.isArray(item.readBy) ? item.readBy : undefined;
    const alreadyInReadBy = prevReadBy
      ? prevReadBy.some((r) => r.userId === reader.userId)
      : false;
    const nextReadBy = prevReadBy
      ? alreadyInReadBy
        ? prevReadBy
        : [...prevReadBy, reader]
      : undefined;

    const alreadyReadForViewer = item.isRead;
    if (isViewer && !alreadyReadForViewer) {
      becameReadForViewer = true;
    }

    const nextReadCount = nextReadBy
      ? nextReadBy.length
      : isViewer && !alreadyReadForViewer
      ? item.readCount + 1
      : item.readCount;

    return {
      ...item,
      isRead: isViewer ? true : item.isRead,
      readAt: isViewer ? item.readAt || reader.readAt : item.readAt,
      readCount: nextReadCount,
      ...(nextReadBy ? { readBy: nextReadBy } : {}),
    };
  });

  return { list: nextList, becameReadForViewer };
}

export function applyNotificationReadAll(
  list: FollowUpNotification[],
  readAt: string
): FollowUpNotification[] {
  return list.map((item) =>
    item.isRead
      ? item
      : {
          ...item,
          isRead: true,
          readAt,
          readCount: item.readCount + 1,
        }
  );
}

export function applyNotificationResolved(
  list: FollowUpNotification[],
  notificationId: string,
  isResolved: boolean,
  resolvedBy: NotificationResolvedInfo | null
): FollowUpNotification[] {
  return list.map((item) =>
    item.id !== notificationId
      ? item
      : {
          ...item,
          isResolved,
          resolvedBy: isResolved ? resolvedBy : null,
        }
  );
}

export function resolvePreselectedRecipientId(
  recipients: NotificationRecipientOption[],
  assignedAgentName?: string | null
): string | null {
  const clean = typeof assignedAgentName === "string" ? assignedAgentName.trim().toLowerCase() : "";
  if (!clean || clean === "unassigned") return null;
  const match = recipients.find((r) => r.name.trim().toLowerCase() === clean);
  return match ? match.id : null;
}

export function summarizeNotificationRecipients(item: FollowUpNotification): string {
  if (item.recipientScope === "all_admissions") {
    return item.recipientCount > 0
      ? `All Admissions (${item.recipientCount})`
      : "All Admissions";
  }
  const names = (item.recipients || []).map((r) => r.name.trim()).filter(Boolean);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]}, ${names[1]}`;
  if (names.length > 2) return `${names[0]} +${names.length - 1}`;
  if (item.recipientCount === 1) return "1 officer";
  return `${item.recipientCount} officers`;
}

export function getChannelBadgeLabel(channel?: string): string {
  if (channel === "WA") return "WA";
  if (channel === "IG") return "IG";
  if (channel === "TT") return "TT";
  return "FB";
}

