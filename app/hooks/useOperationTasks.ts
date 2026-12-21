"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";
import {
  type CreateOperationTaskInput,
  EMPTY_TASK_SUMMARY,
  type OperationTask,
  type OperationTaskAssigneeOption,
  type OperationTaskDueFilter,
  type OperationTaskNotification,
  type OperationTaskView,
  type UpdateOperationTaskInput,
  computeOperationTaskSummary,
  extractTaskCampuses,
  filterAndSortOperationTasks,
  getLocalTodayDateKey,
  recomputeTaskOverdueFlags,
} from "../utils/operationTasks";

export interface UseOperationTasksOptions {
  enabled: boolean;
  view?: OperationTaskView;
  assigneeId?: string;
  campus?: string;
  due?: OperationTaskDueFilter;
  conversationId?: string;
  studentId?: string;
  q?: string;
  loadNotifications?: boolean;
}

interface TasksStoreSnapshot {
  userId: string;
  items: OperationTask[];
  assignees: OperationTaskAssigneeOption[];
  todayKey: string;
  hydrated: boolean;
  fetchedAt: number;
  error: string | null;
}

interface PersistedTasksPayload {
  userId: string;
  updatedAt: number;
  items: OperationTask[];
  assignees: OperationTaskAssigneeOption[];
  todayKey: string;
}

const TASKS_STORAGE_KEY = "crm_operation_tasks_snapshot_v1";
const TASKS_STORAGE_TTL_MS = 10 * 60 * 1000; // 10 minutes stale-while-revalidate snapshot
const TASKS_FRESH_WINDOW_MS = 15_000; // skip redundant fetch if fresh within 15s

const EMPTY_STORE: TasksStoreSnapshot = {
  userId: "",
  items: [],
  assignees: [],
  todayKey: "",
  hydrated: false,
  fetchedAt: 0,
  error: null,
};

let sharedStore: TasksStoreSnapshot = { ...EMPTY_STORE };
let inFlightFetch: Promise<void> | null = null;
const storeListeners = new Set<() => void>();

function emitStoreChange() {
  for (const listener of storeListeners) {
    listener();
  }
}

function broadcastLocalOpenCount(items: ReadonlyArray<OperationTask>) {
  if (typeof window === "undefined") return;
  let openCount = 0;
  for (const t of items) {
    if (t.status !== "done") openCount += 1;
  }
  window.dispatchEvent(
    new CustomEvent("crm:operation-tasks-local-count", { detail: { openCount } })
  );
}

function readPersistedTasksSnapshot(userId: string): TasksStoreSnapshot | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedTasksPayload | null;
    if (
      !parsed ||
      parsed.userId !== userId ||
      !Array.isArray(parsed.items) ||
      typeof parsed.updatedAt !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.updatedAt > TASKS_STORAGE_TTL_MS) return null;
    return {
      userId,
      items: parsed.items,
      assignees: Array.isArray(parsed.assignees) ? parsed.assignees : [],
      todayKey: parsed.todayKey || getLocalTodayDateKey(),
      hydrated: true,
      fetchedAt: parsed.updatedAt,
      error: null,
    };
  } catch {
    return null;
  }
}

function persistTasksSnapshot(store: TasksStoreSnapshot) {
  if (!store.userId || !store.hydrated || typeof window === "undefined") return;
  try {
    const payload: PersistedTasksPayload = {
      userId: store.userId,
      updatedAt: store.fetchedAt || Date.now(),
      items: store.items.filter((t) => !t.id.startsWith("temp_")),
      assignees: store.assignees,
      todayKey: store.todayKey,
    };
    window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

function updateSharedStore(
  updater: (prev: TasksStoreSnapshot) => TasksStoreSnapshot,
  { persist = true, syncBadge = false }: { persist?: boolean; syncBadge?: boolean } = {}
) {
  sharedStore = updater(sharedStore);
  if (persist) persistTasksSnapshot(sharedStore);
  if (syncBadge) broadcastLocalOpenCount(sharedStore.items);
  emitStoreChange();
}

export function clearOperationTasksClientCache(): void {
  sharedStore = { ...EMPTY_STORE };
  inFlightFetch = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(TASKS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  emitStoreChange();
}

/**
 * Prefetches the full Operations tasks list into the shared RAM + localStorage cache
 * (deduped so hovering the sidebar link or opening a chat never double-fetches).
 */
export async function prefetchOperationTasks(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>,
  userId: string,
  { force = false }: { force?: boolean } = {}
): Promise<void> {
  if (!userId) return;

  if (sharedStore.userId !== userId) {
    const persisted = readPersistedTasksSnapshot(userId);
    sharedStore = persisted ?? { ...EMPTY_STORE, userId };
    emitStoreChange();
  }

  const isFresh =
    sharedStore.hydrated &&
    sharedStore.userId === userId &&
    Date.now() - sharedStore.fetchedAt < TASKS_FRESH_WINDOW_MS;
  if (!force && isFresh) return;

  if (inFlightFetch) return inFlightFetch;

  inFlightFetch = (async () => {
    try {
      const res = await fetchWithApiFallback(authFetch, "/operation-tasks", {
        cache: "no-store",
      });
      if (!res) throw new Error("Could not reach the CRM server.");
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: {
          items?: OperationTask[];
          assignees?: OperationTaskAssigneeOption[];
          todayKey?: string;
        };
        error?: string;
      } | null;

      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error || "Could not load Operations tasks.");
      }

      const nextItems = Array.isArray(json.data.items) ? json.data.items : [];
      const nextAssignees = Array.isArray(json.data.assignees) ? json.data.assignees : [];
      const nextToday = json.data.todayKey || getLocalTodayDateKey();

      updateSharedStore(
        () => ({
          userId,
          items: nextItems,
          assignees: nextAssignees,
          todayKey: nextToday,
          hydrated: true,
          fetchedAt: Date.now(),
          error: null,
        }),
        { persist: true, syncBadge: true }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not load Operations tasks.";
      updateSharedStore(
        (prev) => ({
          ...prev,
          userId,
          error: prev.hydrated ? null : msg,
        }),
        { persist: false }
      );
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

/**
 * High-speed Operations Tasks hook backed by a shared RAM + localStorage SWR cache:
 * - Zero network requests when switching `Team board` / `My tasks` / `Overdue`, typing
 *   search queries, or changing Assignee/Campus/Due filters (all computed locally in < 0.2 ms).
 * - Zero-latency optimistic mutations (drag-and-drop, 1-click done/reopen, create, edit,
 *   comment, delete, mark notification read) with automatic rollback on failure.
 * - Live SSE sync across all mounted views (Tasks board, student sidebar, red sidebar badge).
 */
export function useOperationTasks({
  enabled,
  view = "team",
  assigneeId = "all",
  campus = "all",
  due = "all",
  conversationId = "",
  studentId = "",
  q = "",
  loadNotifications = false,
}: UseOperationTasksOptions) {
  const { authFetch, token, user } = useAuth();
  const viewerUserId = user?.id ? String(user.id) : "";

  const [storeVersion, setStoreVersion] = useState(0);
  const [notifications, setNotifications] = useState<OperationTaskNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const onStoreChange = () => {
      if (mountedRef.current) setStoreVersion((v) => v + 1);
    };
    storeListeners.add(onStoreChange);
    return () => {
      mountedRef.current = false;
      storeListeners.delete(onStoreChange);
    };
  }, []);

  const refresh = useCallback(
    async ({ force = true }: { force?: boolean; silent?: boolean } = {}) => {
      if (!enabled || !token || !viewerUserId) return;
      await prefetchOperationTasks(authFetch, viewerUserId, { force });
    },
    [authFetch, enabled, token, viewerUserId]
  );

  const refreshNotifications = useCallback(async () => {
    if (!enabled || !loadNotifications || !token) return;
    try {
      const res = await fetchWithApiFallback(authFetch, "/operation-tasks/notifications?limit=30", {
        cache: "no-store",
      });
      if (!res || !res.ok) return;
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { items?: OperationTaskNotification[]; unreadCount?: number };
      } | null;
      if (!json?.success || !json.data || !mountedRef.current) return;
      setNotifications(Array.isArray(json.data.items) ? json.data.items : []);
      setUnreadNotifications(Number(json.data.unreadCount) || 0);
    } catch {
      // Non-fatal
    }
  }, [authFetch, enabled, loadNotifications, token]);

  useEffect(() => {
    if (!enabled || !token || !viewerUserId) return;

    queueMicrotask(() => {
      void prefetchOperationTasks(authFetch, viewerUserId, { force: false });
      if (loadNotifications) {
        void refreshNotifications();
      }
    });

    if (typeof window === "undefined") return;
    const handleTasksUpdated = () => {
      void prefetchOperationTasks(authFetch, viewerUserId, { force: true });
    };
    const handleTaskNotif = (e: Event) => {
      if (!loadNotifications) return;
      const detail = (e as CustomEvent<{ notification?: OperationTaskNotification }>).detail;
      if (detail?.notification && mountedRef.current) {
        const incoming = detail.notification;
        setNotifications((prev) =>
          prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev].slice(0, 30)
        );
        setUnreadNotifications((prev) => prev + 1);
      } else {
        void refreshNotifications();
      }
    };

    window.addEventListener("crm:operation-tasks-updated", handleTasksUpdated);
    window.addEventListener("crm:operation-task-notification", handleTaskNotif);
    return () => {
      window.removeEventListener("crm:operation-tasks-updated", handleTasksUpdated);
      window.removeEventListener("crm:operation-task-notification", handleTaskNotif);
    };
  }, [authFetch, enabled, loadNotifications, refreshNotifications, token, viewerUserId]);

  const activeStore =
    enabled && token && viewerUserId && sharedStore.userId === viewerUserId
      ? sharedStore
      : EMPTY_STORE;
  const effectiveTodayKey = activeStore.todayKey || getLocalTodayDateKey();

  // Compute filtered list, summary, and campuses instantaneously in RAM (< 0.2 ms)
  const items = useMemo(
    () => {
      void storeVersion;
      if (!enabled || !token) return [];
      return filterAndSortOperationTasks(activeStore.items, {
        view,
        assigneeId,
        campus,
        due,
        conversationId,
        studentId,
        q,
        viewerUserId,
        todayKey: effectiveTodayKey,
      });
    },
    [
      activeStore.items,
      assigneeId,
      campus,
      conversationId,
      due,
      effectiveTodayKey,
      enabled,
      q,
      storeVersion,
      studentId,
      token,
      view,
      viewerUserId,
    ]
  );

  const summary = useMemo(() => {
    void storeVersion;
    if (!enabled || !token) return EMPTY_TASK_SUMMARY;
    const scopedBase =
      conversationId || studentId
        ? activeStore.items.filter(
            (t) =>
              (!conversationId || t.conversationId === conversationId) &&
              (!studentId || t.studentId === studentId)
          )
        : activeStore.items;
    return computeOperationTaskSummary(scopedBase, {
      viewerUserId,
      todayKey: effectiveTodayKey,
    });
  }, [
    activeStore.items,
    conversationId,
    effectiveTodayKey,
    enabled,
    storeVersion,
    studentId,
    token,
    viewerUserId,
  ]);

  const campuses = useMemo(() => {
    void storeVersion;
    return extractTaskCampuses(activeStore.items);
  }, [activeStore.items, storeVersion]);

  const createTask = useCallback(
    async (
      payload: CreateOperationTaskInput
    ): Promise<{ ok: boolean; data?: OperationTask; error?: string }> => {
      if (!token || !viewerUserId) return { ok: false, error: "Not authenticated." };

      const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const matchedAssignee = payload.assigneeId
        ? sharedStore.assignees.find((a) => a.id === payload.assigneeId)
        : null;
      const optimisticTask = recomputeTaskOverdueFlags(
        {
          id: tempId,
          title: payload.title.trim(),
          description: (payload.description || "").trim(),
          assignee: payload.assigneeId
            ? {
                id: payload.assigneeId,
                name: matchedAssignee?.name || payload.assigneeName || "Staff",
                role: matchedAssignee?.role || "operation",
              }
            : null,
          dueDate: payload.dueDate || null,
          isOverdue: false,
          daysOverdue: 0,
          priority: payload.priority || "medium",
          status: payload.status || "todo",
          campus: (payload.campus || "").trim(),
          studentId: (payload.studentId || "").trim(),
          studentName: (payload.studentName || "").trim(),
          conversationId: (payload.conversationId || "").trim(),
          conversationName: (payload.conversationName || "").trim(),
          comments: [],
          commentCount: 0,
          createdBy: user
            ? { id: viewerUserId, name: user.name || "Staff", role: user.role || "" }
            : null,
          completedAt: payload.status === "done" ? nowIso : null,
          completedBy: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        sharedStore.todayKey || getLocalTodayDateKey()
      );

      updateSharedStore(
        (prev) => ({
          ...prev,
          userId: viewerUserId,
          hydrated: true,
          items: [optimisticTask, ...prev.items],
        }),
        { persist: false, syncBadge: true }
      );

      try {
        const res = await fetchWithApiFallback(authFetch, "/operation-tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res) throw new Error("Could not reach the CRM server.");
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: OperationTask;
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error || "Could not create task.");
        }

        const created = json.data;
        updateSharedStore(
          (prev) => ({
            ...prev,
            items: [created, ...prev.items.filter((t) => t.id !== tempId && t.id !== created.id)],
            fetchedAt: Date.now(),
          }),
          { persist: true, syncBadge: true }
        );
        return { ok: true, data: created };
      } catch (err: unknown) {
        updateSharedStore(
          (prev) => ({
            ...prev,
            items: prev.items.filter((t) => t.id !== tempId),
          }),
          { persist: true, syncBadge: true }
        );
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not create task.",
        };
      }
    },
    [authFetch, token, user, viewerUserId]
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      payload: UpdateOperationTaskInput
    ): Promise<{ ok: boolean; data?: OperationTask; error?: string }> => {
      if (!token) return { ok: false, error: "Not authenticated." };

      const prevItems = sharedStore.items;
      const target = prevItems.find((t) => t.id === taskId);
      if (target) {
        const nowIso = new Date().toISOString();
        const nextStatus = payload.status ?? target.status;
        const nextAssignee =
          payload.assigneeId !== undefined
            ? payload.assigneeId
              ? (() => {
                  const found = sharedStore.assignees.find((a) => a.id === payload.assigneeId);
                  return {
                    id: payload.assigneeId,
                    name: found?.name || payload.assigneeName || "Staff",
                    role: found?.role || "operation",
                  };
                })()
              : null
            : target.assignee;

        const optimistic = recomputeTaskOverdueFlags(
          {
            ...target,
            title: payload.title !== undefined ? payload.title.trim() : target.title,
            description:
              payload.description !== undefined ? payload.description.trim() : target.description,
            priority: payload.priority ?? target.priority,
            status: nextStatus,
            dueDate: payload.dueDate !== undefined ? payload.dueDate : target.dueDate,
            campus: payload.campus !== undefined ? payload.campus.trim() : target.campus,
            assignee: nextAssignee,
            completedAt:
              nextStatus === "done" && target.status !== "done"
                ? nowIso
                : nextStatus !== "done" && target.status === "done"
                ? null
                : target.completedAt,
            updatedAt: nowIso,
          },
          sharedStore.todayKey || getLocalTodayDateKey()
        );

        updateSharedStore(
          (prev) => ({
            ...prev,
            items: prev.items.map((t) => (t.id === taskId ? optimistic : t)),
          }),
          { persist: true, syncBadge: true }
        );
      }

      try {
        const res = await fetchWithApiFallback(
          authFetch,
          `/operation-tasks/${encodeURIComponent(taskId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        if (!res) throw new Error("Could not reach the CRM server.");
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: OperationTask;
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error || "Could not update task.");
        }

        const updated = json.data;
        updateSharedStore(
          (prev) => ({
            ...prev,
            items: prev.items.map((t) => (t.id === updated.id ? updated : t)),
            fetchedAt: Date.now(),
          }),
          { persist: true, syncBadge: true }
        );
        return { ok: true, data: updated };
      } catch (err: unknown) {
        updateSharedStore(
          (prev) => ({
            ...prev,
            items: prevItems,
          }),
          { persist: true, syncBadge: true }
        );
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not update task.",
        };
      }
    },
    [authFetch, token]
  );

  const addComment = useCallback(
    async (
      taskId: string,
      text: string
    ): Promise<{ ok: boolean; data?: OperationTask; error?: string }> => {
      if (!token) return { ok: false, error: "Not authenticated." };

      const prevItems = sharedStore.items;
      const cleanText = text.trim();
      const tempCommentId = `temp_cmt_${Date.now()}`;
      const optimisticComment = {
        id: tempCommentId,
        author: user
          ? { id: viewerUserId, name: user.name || "Staff", role: user.role || "" }
          : null,
        text: cleanText,
        createdAt: new Date().toISOString(),
      };

      updateSharedStore(
        (prev) => ({
          ...prev,
          items: prev.items.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  comments: [...t.comments, optimisticComment],
                  commentCount: t.comments.length + 1,
                }
              : t
          ),
        }),
        { persist: false }
      );

      try {
        const res = await fetchWithApiFallback(
          authFetch,
          `/operation-tasks/${encodeURIComponent(taskId)}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: cleanText }),
          }
        );
        if (!res) throw new Error("Could not reach the CRM server.");
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: OperationTask;
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error || "Could not post comment.");
        }

        const updated = json.data;
        updateSharedStore(
          (prev) => ({
            ...prev,
            items: prev.items.map((t) => (t.id === updated.id ? updated : t)),
            fetchedAt: Date.now(),
          }),
          { persist: true }
        );
        return { ok: true, data: updated };
      } catch (err: unknown) {
        updateSharedStore((prev) => ({ ...prev, items: prevItems }), { persist: false });
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not post comment.",
        };
      }
    },
    [authFetch, token, user, viewerUserId]
  );

  const deleteTask = useCallback(
    async (taskId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!token) return { ok: false, error: "Not authenticated." };

      const prevItems = sharedStore.items;
      updateSharedStore(
        (prev) => ({
          ...prev,
          items: prev.items.filter((t) => t.id !== taskId),
        }),
        { persist: true, syncBadge: true }
      );

      try {
        const res = await fetchWithApiFallback(
          authFetch,
          `/operation-tasks/${encodeURIComponent(taskId)}`,
          { method: "DELETE" }
        );
        if (!res) throw new Error("Could not reach the CRM server.");
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || "Could not delete task.");
        }
        return { ok: true };
      } catch (err: unknown) {
        updateSharedStore(
          (prev) => ({ ...prev, items: prevItems }),
          { persist: true, syncBadge: true }
        );
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not delete task.",
        };
      }
    },
    [authFetch, token]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      if (!token || !notificationId) return;
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true, readAt: nowIso } : n))
      );
      setUnreadNotifications((prev) => Math.max(0, prev - 1));
      try {
        await fetchWithApiFallback(
          authFetch,
          `/operation-tasks/notifications/${encodeURIComponent(notificationId)}/read`,
          { method: "POST" }
        );
      } catch {
        void refreshNotifications();
      }
    },
    [authFetch, refreshNotifications, token]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!token) return;
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, readAt: nowIso })));
    setUnreadNotifications(0);
    try {
      await fetchWithApiFallback(authFetch, "/operation-tasks/notifications/read-all", {
        method: "POST",
      });
    } catch {
      void refreshNotifications();
    }
  }, [authFetch, refreshNotifications, token]);

  const isActive = enabled && Boolean(token) && Boolean(viewerUserId);

  return {
    items,
    allItems: isActive ? activeStore.items : [],
    summary,
    assignees: isActive ? activeStore.assignees : [],
    campuses: isActive ? campuses : [],
    todayKey: effectiveTodayKey,
    loading: isActive ? !activeStore.hydrated : false,
    error: isActive ? activeStore.error : null,
    notifications: isActive ? notifications : [],
    unreadNotifications: isActive ? unreadNotifications : 0,
    refresh,
    refreshNotifications,
    createTask,
    updateTask,
    addComment,
    deleteTask,
    markNotificationRead,
    markAllNotificationsRead,
  };
}
