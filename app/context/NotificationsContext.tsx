"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth, canAccessInbox, normalizeRole } from "../components/AuthProvider";
import {
  PROXY_API_BASE,
  fetchWithApiFallback,
  getFallbackApiBase,
  getPreferredApiBase,
} from "../utils/apiBase";
import {
  type FollowUpNotification,
  type NotificationReadEntry,
  type NotificationRecipientOption,
  type NotificationRecipientScope,
  type NotificationResolvedInfo,
  applyNotificationCreated,
  applyNotificationRead,
  applyNotificationReadAll,
  applyNotificationResolved,
} from "../utils/notifications";

const PAGE_LIMIT = 30;
const RECIPIENTS_CACHE_TTL_MS = 60_000;
const VISIBILITY_REFRESH_THROTTLE_MS = 30_000;
const TOAST_AUTO_DISMISS_MS = 8_000;

export interface SendFollowUpNotificationInput {
  conversationId: string;
  recipientScope: NotificationRecipientScope;
  recipientUserIds: string[];
  note: string;
}

export interface SendFollowUpNotificationResult {
  ok: boolean;
  deliveredRecipients?: number;
  error?: string;
}

interface NotificationSseDetail {
  type?: string;
  data?: {
    scope?: string;
    notification?: FollowUpNotification;
    notificationId?: string;
    notificationIds?: string[];
    reader?: NotificationReadEntry;
    readAt?: string;
    isResolved?: boolean;
    resolvedBy?: NotificationResolvedInfo | null;
  };
}

interface NotificationsContextValue {
  canUseNotifications: boolean;
  isChairman: boolean;
  inboxItems: FollowUpNotification[];
  sentItems: FollowUpNotification[];
  unreadCount: number;
  loadingInbox: boolean;
  loadingSent: boolean;
  inboxError: string | null;
  sentError: string | null;
  inboxHasMore: boolean;
  sentHasMore: boolean;
  loadingMoreInbox: boolean;
  loadingMoreSent: boolean;
  refreshInbox: () => Promise<void>;
  refreshSent: () => Promise<void>;
  loadMoreInbox: () => Promise<void>;
  loadMoreSent: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  toggleResolved: (id: string, resolved: boolean) => Promise<void>;
  loadRecipients: (force?: boolean) => Promise<NotificationRecipientOption[]>;
  sendNotification: (
    input: SendFollowUpNotificationInput
  ) => Promise<SendFollowUpNotificationResult>;
  toastNotification: FollowUpNotification | null;
  dismissToast: () => void;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user, token, authFetch } = useAuth();
  const isChairman = normalizeRole(user?.role) === "chairman";
  const canUseNotifications = Boolean(
    user && token && (isChairman || canAccessInbox(user, "admissions"))
  );
  const viewerUserId = user?.id ? String(user.id) : "";

  const [inboxItems, setInboxItems] = useState<FollowUpNotification[]>([]);
  const [sentItems, setSentItems] = useState<FollowUpNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [loadingSent, setLoadingSent] = useState(false);
  const [loadingMoreInbox, setLoadingMoreInbox] = useState(false);
  const [loadingMoreSent, setLoadingMoreSent] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [sentError, setSentError] = useState<string | null>(null);
  const [inboxHasMore, setInboxHasMore] = useState(false);
  const [sentHasMore, setSentHasMore] = useState(false);
  const [inboxCursor, setInboxCursor] = useState<string | null>(null);
  const [sentCursor, setSentCursor] = useState<string | null>(null);
  const [toastNotification, setToastNotification] = useState<FollowUpNotification | null>(null);

  const inboxItemsRef = useRef<FollowUpNotification[]>([]);
  const sentItemsRef = useRef<FollowUpNotification[]>([]);
  const unreadCountRef = useRef(0);
  const sentLoadedRef = useRef(false);
  const lastVisibilityRefreshRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recipientsCacheRef = useRef<{
    items: NotificationRecipientOption[];
    fetchedAt: number;
  } | null>(null);
  const recipientsInFlightRef = useRef<Promise<NotificationRecipientOption[]> | null>(null);

  useEffect(() => {
    inboxItemsRef.current = inboxItems;
  }, [inboxItems]);
  useEffect(() => {
    sentItemsRef.current = sentItems;
  }, [sentItems]);
  useEffect(() => {
    unreadCountRef.current = unreadCount;
  }, [unreadCount]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastNotification(null);
  }, []);

  const showToast = useCallback(
    (notification: FollowUpNotification) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToastNotification(notification);
      toastTimerRef.current = setTimeout(() => {
        setToastNotification(null);
        toastTimerRef.current = null;
      }, TOAST_AUTO_DISMISS_MS);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Reset state cleanly when user logs out or loses admissions access
  useEffect(() => {
    if (canUseNotifications) return;
    queueMicrotask(() => {
      setInboxItems([]);
      setSentItems([]);
      setUnreadCount(0);
      setInboxError(null);
      setSentError(null);
      setInboxHasMore(false);
      setSentHasMore(false);
      setInboxCursor(null);
      setSentCursor(null);
      setToastNotification(null);
      sentLoadedRef.current = false;
      recipientsCacheRef.current = null;
    });
  }, [canUseNotifications]);

  const fetchScope = useCallback(
    async (
      scope: "inbox" | "sent",
      { before = null, append = false }: { before?: string | null; append?: boolean } = {}
    ) => {
      if (!canUseNotifications) return;
      if (scope === "sent" && !isChairman) return;

      const setLoading = scope === "sent" ? setLoadingSent : setLoadingInbox;
      const setLoadingMore = scope === "sent" ? setLoadingMoreSent : setLoadingMoreInbox;
      const setError = scope === "sent" ? setSentError : setInboxError;
      const setItems = scope === "sent" ? setSentItems : setInboxItems;
      const setHasMore = scope === "sent" ? setSentHasMore : setInboxHasMore;
      const setCursor = scope === "sent" ? setSentCursor : setInboxCursor;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const params = new URLSearchParams({ scope, limit: String(PAGE_LIMIT) });
        if (before) params.set("before", before);
        const res = await fetchWithApiFallback(
          authFetch,
          `/notifications?${params.toString()}`,
          { cache: "no-store" }
        );
        const data = res ? await res.json().catch(() => null) : null;
        if (!res || !res.ok || !data?.success || !Array.isArray(data.items)) {
          setError(data?.error || "Could not load notifications.");
          return;
        }

        const fetched = data.items as FollowUpNotification[];
        setItems((prev) => {
          if (!append) return fetched;
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...fetched.filter((i) => !seen.has(i.id))];
        });
        setHasMore(Boolean(data.hasMore));
        setCursor(typeof data.nextCursor === "string" ? data.nextCursor : null);
        if (typeof data.unreadCount === "number") {
          setUnreadCount(Math.max(0, data.unreadCount));
        }
        if (scope === "sent") {
          sentLoadedRef.current = true;
        }
        setError(null);
      } catch {
        setError("Network error while loading notifications.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [authFetch, canUseNotifications, isChairman]
  );

  const refreshInbox = useCallback(() => fetchScope("inbox"), [fetchScope]);
  const refreshSent = useCallback(() => fetchScope("sent"), [fetchScope]);

  const loadMoreInbox = useCallback(async () => {
    if (!inboxHasMore || loadingMoreInbox || !inboxCursor) return;
    await fetchScope("inbox", { before: inboxCursor, append: true });
  }, [fetchScope, inboxCursor, inboxHasMore, loadingMoreInbox]);

  const loadMoreSent = useCallback(async () => {
    if (!sentHasMore || loadingMoreSent || !sentCursor) return;
    await fetchScope("sent", { before: sentCursor, append: true });
  }, [fetchScope, sentCursor, sentHasMore, loadingMoreSent]);

  // Initial load once per authorized session
  useEffect(() => {
    if (!canUseNotifications) return;
    lastVisibilityRefreshRef.current = Date.now();
    queueMicrotask(() => {
      void fetchScope("inbox");
      if (isChairman) {
        void fetchScope("sent");
      }
    });
  }, [canUseNotifications, isChairman, viewerUserId, fetchScope]);

  // Soft refresh when tab returns to foreground after inactivity
  useEffect(() => {
    if (!canUseNotifications || typeof document === "undefined") return;
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastVisibilityRefreshRef.current < VISIBILITY_REFRESH_THROTTLE_MS) return;
      lastVisibilityRefreshRef.current = now;
      void fetchScope("inbox");
      if (isChairman && sentLoadedRef.current) {
        void fetchScope("sent");
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [canUseNotifications, isChairman, fetchScope]);

  const markRead = useCallback(
    async (id: string) => {
      if (!id || !canUseNotifications) return;
      const prevInbox = inboxItemsRef.current;
      const prevUnread = unreadCountRef.current;
      const optimisticReader: NotificationReadEntry = {
        userId: viewerUserId,
        name: user?.name || "",
        readAt: new Date().toISOString(),
      };

      const { list: nextInbox, becameReadForViewer } = applyNotificationRead(
        prevInbox,
        id,
        optimisticReader,
        viewerUserId
      );
      if (becameReadForViewer) {
        setInboxItems(nextInbox);
        setUnreadCount((c) => Math.max(0, c - 1));
      } else if (prevInbox.some((i) => i.id === id && i.isRead)) {
        return;
      }

      const primaryBase = getPreferredApiBase();
      const fallbackBase = getFallbackApiBase();
      try {
        const res = await authFetch(`${primaryBase}/notifications/${encodeURIComponent(id)}/read`, {
          method: "PATCH",
          directOrigin: primaryBase === PROXY_API_BASE ? "proxy-only" : "auto",
        });
        if (!res.ok) {
          throw new Error("mark_read_failed");
        }
      } catch {
        try {
          const fallbackRes = await authFetch(`${fallbackBase}/notifications/${encodeURIComponent(id)}/read`, {
            method: "PATCH",
            directOrigin: fallbackBase === PROXY_API_BASE ? "proxy-only" : "auto",
          });
          if (!fallbackRes.ok) {
            throw new Error("fallback_failed");
          }
        } catch {
          if (becameReadForViewer) {
            setInboxItems(prevInbox);
            setUnreadCount(prevUnread);
          }
        }
      }
    },
    [authFetch, canUseNotifications, user?.name, viewerUserId]
  );

  const markAllRead = useCallback(async () => {
    if (!canUseNotifications || unreadCountRef.current === 0) return;
    const prevInbox = inboxItemsRef.current;
    const prevUnread = unreadCountRef.current;
    const nowIso = new Date().toISOString();

    setInboxItems((prev) => applyNotificationReadAll(prev, nowIso));
    setUnreadCount(0);

    const primaryBase = getPreferredApiBase();
    const fallbackBase = getFallbackApiBase();
    try {
      const res = await authFetch(`${primaryBase}/notifications/read-all`, {
        method: "PATCH",
        directOrigin: primaryBase === PROXY_API_BASE ? "proxy-only" : "auto",
      });
      if (!res.ok) {
        throw new Error("mark_all_failed");
      }
    } catch {
      try {
        const fallbackRes = await authFetch(`${fallbackBase}/notifications/read-all`, {
          method: "PATCH",
          directOrigin: fallbackBase === PROXY_API_BASE ? "proxy-only" : "auto",
        });
        if (!fallbackRes.ok) {
          throw new Error("fallback_failed");
        }
      } catch {
        setInboxItems(prevInbox);
        setUnreadCount(prevUnread);
      }
    }
  }, [authFetch, canUseNotifications]);

  const toggleResolved = useCallback(
    async (id: string, resolved: boolean) => {
      if (!id || !canUseNotifications) return;
      const prevInbox = inboxItemsRef.current;
      const prevSent = sentItemsRef.current;
      const optimisticBy: NotificationResolvedInfo | null = resolved
        ? {
            userId: viewerUserId || null,
            name: user?.name || "",
            resolvedAt: new Date().toISOString(),
          }
        : null;

      setInboxItems((prev) => applyNotificationResolved(prev, id, resolved, optimisticBy));
      setSentItems((prev) => applyNotificationResolved(prev, id, resolved, optimisticBy));

      const body = JSON.stringify({ resolved });
      const headers = { "Content-Type": "application/json" };
      const primaryBase = getPreferredApiBase();
      const fallbackBase = getFallbackApiBase();
      try {
        const res = await authFetch(
          `${primaryBase}/notifications/${encodeURIComponent(id)}/resolve`,
          {
            method: "PATCH",
            headers,
            body,
            directOrigin: primaryBase === PROXY_API_BASE ? "proxy-only" : "auto",
          }
        );
        if (!res.ok) throw new Error("resolve_failed");
      } catch {
        try {
          const fallbackRes = await authFetch(
            `${fallbackBase}/notifications/${encodeURIComponent(id)}/resolve`,
            {
              method: "PATCH",
              headers,
              body,
              directOrigin: fallbackBase === PROXY_API_BASE ? "proxy-only" : "auto",
            }
          );
          if (!fallbackRes.ok) throw new Error("fallback_failed");
        } catch {
          setInboxItems(prevInbox);
          setSentItems(prevSent);
        }
      }
    },
    [authFetch, canUseNotifications, user?.name, viewerUserId]
  );

  const loadRecipients = useCallback(
    async (force = false): Promise<NotificationRecipientOption[]> => {
      if (!isChairman) return [];
      const cached = recipientsCacheRef.current;
      if (!force && cached && Date.now() - cached.fetchedAt < RECIPIENTS_CACHE_TTL_MS) {
        return cached.items;
      }
      if (recipientsInFlightRef.current) {
        return recipientsInFlightRef.current;
      }

      const promise = (async () => {
        const res = await fetchWithApiFallback(authFetch, "/notifications/recipients", {
          cache: "no-store",
        });
        const data = res ? await res.json().catch(() => null) : null;
        if (!res || !res.ok || !data?.success || !Array.isArray(data.recipients)) {
          throw new Error(data?.error || "Could not load Admissions officers.");
        }
        const items = data.recipients as NotificationRecipientOption[];
        recipientsCacheRef.current = { items, fetchedAt: Date.now() };
        return items;
      })().finally(() => {
        recipientsInFlightRef.current = null;
      });

      recipientsInFlightRef.current = promise;
      return promise;
    },
    [authFetch, isChairman]
  );

  const sendNotification = useCallback(
    async (
      input: SendFollowUpNotificationInput
    ): Promise<SendFollowUpNotificationResult> => {
      if (!isChairman) {
        return { ok: false, error: "Only the Chairman can send follow-up notifications." };
      }
      const primaryBase = getPreferredApiBase();
      const fallbackBase = getFallbackApiBase();
      try {
        const res = await authFetch(`${primaryBase}/notifications`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          directOrigin: primaryBase === PROXY_API_BASE ? "proxy-only" : "auto",
        }).catch(() =>
          authFetch(`${fallbackBase}/notifications`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(input),
            directOrigin: fallbackBase === PROXY_API_BASE ? "proxy-only" : "auto",
          })
        );
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          return {
            ok: false,
            error: data?.error || "Could not send notification. Please try again.",
          };
        }
        if (data.notification) {
          setSentItems((prev) =>
            applyNotificationCreated(prev, data.notification as FollowUpNotification)
          );
        }
        return {
          ok: true,
          deliveredRecipients:
            typeof data.deliveredRecipients === "number" ? data.deliveredRecipients : undefined,
        };
      } catch {
        return { ok: false, error: "Network error. Could not send notification." };
      }
    },
    [authFetch, isChairman]
  );

  // Real-time updates relayed from CRMContext's single SSE connection
  useEffect(() => {
    if (!canUseNotifications || typeof window === "undefined") return;

    const handleSseEvent = (event: Event) => {
      const detail = (event as CustomEvent<NotificationSseDetail>).detail;
      if (!detail?.type || !detail.data) return;

      if (detail.type === "notification_created" && detail.data.notification) {
        const notif = detail.data.notification;
        if (detail.data.scope === "sent") {
          setSentItems((prev) => applyNotificationCreated(prev, notif));
          return;
        }
        const existed = inboxItemsRef.current.some((i) => i.id === notif.id);
        setInboxItems((prev) => applyNotificationCreated(prev, notif));
        if (!existed && !notif.isRead) {
          setUnreadCount((c) => c + 1);
          showToast(notif);
        }
        return;
      }

      if (detail.type === "notification_read" && detail.data.reader) {
        const reader = detail.data.reader;
        const ids = Array.isArray(detail.data.notificationIds)
          ? detail.data.notificationIds
          : detail.data.notificationId
          ? [detail.data.notificationId]
          : [];
        if (ids.length === 0) return;

        for (const id of ids) {
          const updated = applyNotificationRead(
            inboxItemsRef.current,
            id,
            reader,
            viewerUserId
          );
          if (updated.becameReadForViewer) {
            setUnreadCount((c) => Math.max(0, c - 1));
          }
          setInboxItems((prev) =>
            applyNotificationRead(prev, id, reader, viewerUserId).list
          );
          setSentItems((prev) =>
            applyNotificationRead(prev, id, reader, viewerUserId).list
          );
        }
        return;
      }

      if (detail.type === "notification_read_all" && detail.data.readAt) {
        setInboxItems((prev) => applyNotificationReadAll(prev, detail.data?.readAt || new Date().toISOString()));
        setUnreadCount(0);
        return;
      }

      if (detail.type === "notification_resolved" && detail.data.notificationId) {
        const nid = detail.data.notificationId;
        const isResolved = Boolean(detail.data.isResolved);
        const resolvedBy = detail.data.resolvedBy || null;
        setInboxItems((prev) => applyNotificationResolved(prev, nid, isResolved, resolvedBy));
        setSentItems((prev) => applyNotificationResolved(prev, nid, isResolved, resolvedBy));
      }
    };

    const handleMarkReadEvent = (event: Event) => {
      const notifId = (event as CustomEvent<{ notificationId?: string }>).detail?.notificationId;
      if (notifId) {
        void markRead(notifId);
      }
    };

    window.addEventListener("crm:notification-event", handleSseEvent);
    window.addEventListener("crm:notification-mark-read", handleMarkReadEvent);
    return () => {
      window.removeEventListener("crm:notification-event", handleSseEvent);
      window.removeEventListener("crm:notification-mark-read", handleMarkReadEvent);
    };
  }, [canUseNotifications, viewerUserId, showToast, markRead]);

  const value = useMemo<NotificationsContextValue>(
    () => ({
      canUseNotifications,
      isChairman,
      inboxItems,
      sentItems,
      unreadCount,
      loadingInbox,
      loadingSent,
      inboxError,
      sentError,
      inboxHasMore,
      sentHasMore,
      loadingMoreInbox,
      loadingMoreSent,
      refreshInbox,
      refreshSent,
      loadMoreInbox,
      loadMoreSent,
      markRead,
      markAllRead,
      toggleResolved,
      loadRecipients,
      sendNotification,
      toastNotification,
      dismissToast,
    }),
    [
      canUseNotifications,
      isChairman,
      inboxItems,
      sentItems,
      unreadCount,
      loadingInbox,
      loadingSent,
      inboxError,
      sentError,
      inboxHasMore,
      sentHasMore,
      loadingMoreInbox,
      loadingMoreSent,
      refreshInbox,
      refreshSent,
      loadMoreInbox,
      loadMoreSent,
      markRead,
      markAllRead,
      toggleResolved,
      loadRecipients,
      sendNotification,
      toastNotification,
      dismissToast,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within a NotificationsProvider");
  }
  return ctx;
}

