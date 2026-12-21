"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  Link2,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../components/AuthProvider";
import { useCRM } from "../context/CRMContext";
import { useOperationTasks } from "../hooks/useOperationTasks";
import {
  prefetchOperationStudentDirectory,
  useOperationStudentDirectory,
} from "../hooks/useOperationStudentDirectory";
import { OperationTaskModal } from "../components/OperationTaskModal";
import { OperationTaskDetailModal } from "../components/OperationTaskDetailModal";
import {
  type CreateOperationTaskInput,
  type OperationTask,
  type OperationTaskDueFilter,
  type OperationTaskStatus,
  type OperationTaskView,
  TASK_DUE_FILTER_OPTIONS,
  TASK_STATUS_COLUMNS,
  type UpdateOperationTaskInput,
  canEditOperationTasksRole,
  getTaskDueDisplayMeta,
  getTaskPriorityMeta,
  groupTasksByStatus,
} from "../utils/operationTasks";

interface TaskBoardCardProps {
  task: OperationTask;
  todayKey: string;
  canEdit: boolean;
  onSelect: (taskId: string) => void;
  onMoveStatus: (taskId: string, nextStatus: OperationTaskStatus) => void;
  onOpenChat: (conversationId: string) => void;
  onDragStart: (e: React.DragEvent, taskId: string) => void;
}

const TaskBoardCard = React.memo(function TaskBoardCard({
  task,
  todayKey,
  canEdit,
  onSelect,
  onMoveStatus,
  onOpenChat,
  onDragStart,
}: TaskBoardCardProps) {
  const priorityMeta = getTaskPriorityMeta(task.priority);
  const dueMeta = getTaskDueDisplayMeta(task, todayKey);
  const isDone = task.status === "done";
  const linkedLabel = [task.studentName || task.conversationName, task.campus]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      draggable={canEdit}
      onDragStart={(e) => onDragStart(e, task.id)}
      onClick={() => onSelect(task.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(task.id);
        }
      }}
      className={`group relative rounded-lg border p-3 pl-3.5 transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${
        isDone ? "opacity-75" : ""
      }`}
      style={{
        background: "var(--bg-card)",
        borderColor: "var(--border-main)",
      }}
    >
      {/* Subtle left priority accent bar */}
      <span
        aria-hidden="true"
        className="absolute inset-y-2 left-1 w-[3px] rounded-full"
        style={{
          background: isDone ? "var(--border-input)" : priorityMeta.accent,
        }}
      />

      {/* Title + quick complete button */}
      <div className="flex items-start justify-between gap-2">
        <h3
          dir="auto"
          className={`text-[13px] font-semibold leading-snug break-words min-w-0 flex-1 ${
            isDone ? "line-through" : ""
          }`}
          style={{ color: isDone ? "var(--text-secondary)" : "var(--text-primary)" }}
        >
          {task.title}
        </h3>

        {canEdit && (
          <button
            type="button"
            title={isDone ? "Reopen task" : "Mark done"}
            aria-label={isDone ? "Reopen task" : "Mark done"}
            onClick={(e) => {
              e.stopPropagation();
              onMoveStatus(task.id, isDone ? "todo" : "done");
            }}
            className="w-6 h-6 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer opacity-70 group-hover:opacity-100"
            style={
              isDone
                ? {
                    background: "var(--label-green-bg)",
                    borderColor: "var(--label-green-border)",
                    color: "var(--label-green-text)",
                  }
                : {
                    background: "var(--bg-panel)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-secondary)",
                  }
            }
          >
            {isDone ? <RotateCcw className="w-3 h-3" /> : <Check className="w-3 h-3" />}
          </button>
        )}
      </div>

      {/* Linked student / campus */}
      {linkedLabel && (
        <div className="mt-1.5 flex items-center gap-1 min-w-0">
          {task.conversationId ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenChat(task.conversationId);
              }}
              title="Open linked Operation chat"
              className="inline-flex items-center gap-1 text-[11.5px] truncate hover:underline cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <Link2 className="w-3 h-3 shrink-0" style={{ color: "var(--bg-banner)" }} />
              <span className="truncate">{linkedLabel}</span>
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-1 text-[11.5px] truncate"
              style={{ color: "var(--text-secondary)" }}
            >
              <Link2 className="w-3 h-3 shrink-0" style={{ color: "var(--text-muted)" }} />
              <span className="truncate">{linkedLabel}</span>
            </span>
          )}
        </div>
      )}

      {/* Footer: assignee + due date + comment count */}
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
        <span
          className="inline-flex items-center gap-1 min-w-0 truncate"
          style={{ color: "var(--text-secondary)" }}
        >
          <User className="w-3 h-3 shrink-0" style={{ color: "var(--text-muted)" }} />
          <span className="truncate">{task.assignee?.name || "Unassigned"}</span>
        </span>

        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          {dueMeta.label && (
            <span
              className={
                dueMeta.tone === "overdue" || dueMeta.tone === "today" ? "font-semibold" : ""
              }
              style={{
                color:
                  dueMeta.tone === "overdue"
                    ? "var(--label-red-text)"
                    : dueMeta.tone === "today"
                    ? "var(--label-amber-text)"
                    : "var(--text-muted)",
              }}
            >
              {dueMeta.label}
            </span>
          )}

          {task.commentCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5"
              style={{ color: "var(--text-muted)" }}
              title={`${task.commentCount} ${task.commentCount === 1 ? "comment" : "comments"}`}
            >
              <MessageSquare className="w-3 h-3" />
              <span>{task.commentCount}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
});

export default function OperationsTasksPage() {
  const { user, isReadOnly, authFetch } = useAuth();
  const { openChat } = useCRM();
  const canEdit = !isReadOnly && canEditOperationTasksRole(user?.role);

  const [view, setView] = useState<OperationTaskView>("team");
  const [assigneeId, setAssigneeId] = useState<string>("all");
  const [campus, setCampus] = useState<string>("all");
  const [due, setDue] = useState<OperationTaskDueFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createDefaultStatus, setCreateDefaultStatus] = useState<OperationTaskStatus>("todo");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<OperationTaskStatus | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [directoryEnabled, setDirectoryEnabled] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const notifButtonRef = useRef<HTMLButtonElement | null>(null);

  // Warm the student directory quietly after initial paint (or immediately on + New task hover)
  // so it never competes with the initial /operation-tasks request.
  useEffect(() => {
    if (!user || directoryEnabled) return;
    const timer = window.setTimeout(() => {
      setDirectoryEnabled(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [directoryEnabled, user]);

  const {
    items,
    allItems,
    summary,
    assignees,
    campuses,
    todayKey,
    loading,
    error,
    notifications,
    unreadNotifications,
    refresh,
    createTask,
    updateTask,
    addComment,
    deleteTask,
    markNotificationRead,
    markAllNotificationsRead,
  } = useOperationTasks({
    enabled: Boolean(user),
    view,
    assigneeId,
    campus,
    due,
    q: deferredSearchQuery,
    loadNotifications: true,
  });

  const { students: directoryStudents, loading: loadingDirectoryStudents } =
    useOperationStudentDirectory({ enabled: Boolean(user) && (directoryEnabled || createModalOpen) });

  const groupedByStatus = useMemo(() => groupTasksByStatus(items), [items]);
  const selectedTask = useMemo(
    () => (selectedTaskId ? allItems.find((t) => t.id === selectedTaskId) ?? null : null),
    [allItems, selectedTaskId]
  );

  const hasActiveFilters =
    assigneeId !== "all" || campus !== "all" || due !== "all" || searchQuery.trim() !== "";

  const handleWarmDirectory = useCallback(() => {
    setDirectoryEnabled(true);
    void prefetchOperationStudentDirectory(authFetch);
  }, [authFetch]);

  const handleSelectTask = useCallback((taskId: string) => {
    setSelectedTaskId(taskId);
  }, []);

  const handleOpenLinkedChat = useCallback(
    (conversationId: string) => {
      openChat(conversationId);
    },
    [openChat]
  );

  const handleMoveStatus = useCallback(
    (taskId: string, nextStatus: OperationTaskStatus) => {
      setActionError(null);
      void updateTask(taskId, { status: nextStatus }).then((res) => {
        if (!res.ok) {
          setActionError(res.error || "Could not update task status.");
        }
      });
    },
    [updateTask]
  );

  const handleCreateTaskOptimistic = useCallback(
    async (payload: CreateOperationTaskInput): Promise<{ ok: boolean; error?: string }> => {
      setActionError(null);
      // Optimistically insert the card immediately and close the modal in 0 ms;
      // surface a top error banner if the background save fails.
      const pendingPromise = createTask(payload);
      void pendingPromise.then((res) => {
        if (!res.ok) {
          setActionError(res.error || "Could not create task.");
        }
      });
      return { ok: true };
    },
    [createTask]
  );

  const handleUpdateTaskFromDetail = useCallback(
    async (taskId: string, payload: UpdateOperationTaskInput) => {
      setActionError(null);
      return updateTask(taskId, payload);
    },
    [updateTask]
  );

  const handleDeleteTaskFromDetail = useCallback(
    async (taskId: string) => {
      setActionError(null);
      const pending = deleteTask(taskId);
      void pending.then((res) => {
        if (!res.ok) {
          setActionError(res.error || "Could not delete task.");
        }
      });
      return { ok: true };
    },
    [deleteTask]
  );

  const handleDragStart = useCallback((e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData("text/plain", taskId);
    e.dataTransfer.effectAllowed = "move";
  }, []);

  const handleDropOnColumn = useCallback(
    (e: React.DragEvent, targetStatus: OperationTaskStatus) => {
      e.preventDefault();
      setDragOverColumn(null);
      if (!canEdit) return;
      const taskId = e.dataTransfer.getData("text/plain");
      if (!taskId) return;
      const found = items.find((t) => t.id === taskId);
      if (!found || found.status === targetStatus) return;
      handleMoveStatus(taskId, targetStatus);
    },
    [canEdit, handleMoveStatus, items]
  );

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Top Header Bar */}
      <header
        className="px-4 sm:px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <h1
            className="text-[16px] sm:text-[17px] font-bold tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            Operations tasks
          </h1>

          {/* View Switcher: Team board | My tasks | Overdue */}
          <div
            role="tablist"
            aria-label="Task views"
            className="inline-flex items-center p-0.5 rounded-[7px] border"
            style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
          >
            {(
              [
                { id: "team", label: "Team board", count: summary.openCount, tone: "neutral" },
                { id: "mine", label: "My tasks", count: summary.myOpenCount, tone: "neutral" },
                { id: "overdue", label: "Overdue", count: summary.overdueCount, tone: "red" },
              ] as const
            ).map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(tab.id)}
                  className="px-2.5 py-1 rounded-[5px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? {
                          background: "var(--bg-card)",
                          color: "var(--text-primary)",
                          boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                        }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className="px-1.5 py-px rounded-full text-[10px] font-bold tabular-nums"
                      style={
                        tab.tone === "red"
                          ? {
                              background: "var(--label-red-bg)",
                              color: "var(--label-red-text)",
                            }
                          : {
                              background: "var(--bg-pill)",
                              color: "var(--text-secondary)",
                            }
                      }
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls: Notifications Bell + New Task */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Task Notifications Bell */}
          <div className="relative">
            <button
              ref={notifButtonRef}
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Task notifications"
              title="Task notifications"
              className="relative min-w-[36px] min-h-[36px] sm:min-w-[34px] sm:min-h-[34px] px-2 rounded-[6px] border inline-flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9.5px] font-bold text-white flex items-center justify-center tabular-nums"
                  style={{ background: "var(--label-red-dot)" }}
                >
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </span>
              )}
            </button>

            {notifOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setNotifOpen(false)}
                />
                <div
                  role="dialog"
                  aria-label="Task notifications"
                  className="absolute right-0 mt-2 w-[320px] sm:w-[360px] max-h-[420px] rounded-xl border shadow-2xl z-40 flex flex-col overflow-hidden"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                  }}
                >
                  <div
                    className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
                    style={{ borderColor: "var(--border-main)" }}
                  >
                    <span className="text-[12.5px] font-bold" style={{ color: "var(--text-primary)" }}>
                      Task notifications
                    </span>
                    {unreadNotifications > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline cursor-pointer"
                        style={{ color: "var(--bg-banner)" }}
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: "var(--border-main)" }}>
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-[12px]" style={{ color: "var(--text-muted)" }}>
                        No task notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.isRead) void markNotificationRead(n.id);
                            setNotifOpen(false);
                            setSelectedTaskId(n.taskId);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer flex items-start gap-2.5"
                          style={{
                            background: n.isRead ? "transparent" : "var(--bg-selected)",
                          }}
                        >
                          <span
                            className="mt-1.5 w-2 h-2 rounded-full shrink-0"
                            style={{
                              background: n.isRead
                                ? "transparent"
                                : n.type === "overdue"
                                ? "var(--label-red-dot)"
                                : "var(--bg-banner)",
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className="text-[12px] leading-snug"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {n.message}
                            </p>
                            {(n.studentName || n.campus) && (
                              <p
                                className="text-[11px] truncate mt-0.5"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {[n.studentName, n.campus].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {canEdit && (
            <button
              type="button"
              onMouseEnter={handleWarmDirectory}
              onFocus={handleWarmDirectory}
              onClick={() => {
                handleWarmDirectory();
                setCreateDefaultStatus("todo");
                setCreateModalOpen(true);
              }}
              className="min-h-[36px] sm:min-h-[34px] px-3.5 rounded-[6px] text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
              style={{ background: "var(--bg-banner)" }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New task</span>
            </button>
          )}
        </div>
      </header>

      {/* Filter Bar */}
      <div
        className="px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
      >
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--text-muted)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks, students..."
            className="w-full h-[32px] pl-8 pr-7 rounded-[6px] border text-[12px] outline-none focus:border-[var(--bg-banner)]"
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-input)",
              color: "var(--text-primary)",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              style={{ color: "var(--text-muted)" }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter by assignee"
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
          className="h-[32px] px-2.5 rounded-[6px] border text-[12px] outline-none cursor-pointer"
          style={{
            background: "var(--bg-card)",
            borderColor: "var(--border-input)",
            color: "var(--text-primary)",
          }}
        >
          <option value="all">Assignee: All</option>
          <option value="unassigned">Unassigned</option>
          {assignees.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by campus"
          value={campus}
          onChange={(e) => setCampus(e.target.value)}
          className="h-[32px] px-2.5 rounded-[6px] border text-[12px] outline-none cursor-pointer"
          style={{
            background: "var(--bg-card)",
            borderColor: "var(--border-input)",
            color: "var(--text-primary)",
          }}
        >
          <option value="all">Campus: All</option>
          {campuses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by due date"
          value={due}
          onChange={(e) => setDue(e.target.value as OperationTaskDueFilter)}
          className="h-[32px] px-2.5 rounded-[6px] border text-[12px] outline-none cursor-pointer"
          style={{
            background: "var(--bg-card)",
            borderColor: "var(--border-input)",
            color: "var(--text-primary)",
          }}
        >
          {TASK_DUE_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              Due: {opt.label}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setAssigneeId("all");
              setCampus("all");
              setDue("all");
              setSearchQuery("");
            }}
            className="h-[32px] px-2.5 rounded-[6px] text-[12px] font-medium hover:underline cursor-pointer"
            style={{ color: "var(--bg-banner)" }}
          >
            Reset
          </button>
        )}
      </div>

      {/* Non-blocking optimistic error notice */}
      {actionError && (
        <div
          role="alert"
          className="mx-4 sm:mx-6 mt-3 px-3 py-2 rounded-[6px] border flex items-center justify-between gap-2 text-[12px] shrink-0"
          style={{
            background: "var(--label-red-bg)",
            borderColor: "var(--label-red-border)",
            color: "var(--label-red-text)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{actionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="p-0.5 rounded hover:opacity-80 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        {error ? (
          <div className="py-12 text-center space-y-2">
            <AlertCircle className="w-6 h-6 mx-auto" style={{ color: "var(--label-red-dot)" }} />
            <p className="text-[13.5px] font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void refresh({ force: true })}
              className="px-3 py-1.5 rounded-[6px] border text-[12px] font-semibold cursor-pointer"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              Retry
            </button>
          </div>
        ) : loading && items.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
            {Array.from({ length: 3 }).map((_, colIdx) => (
              <div
                key={colIdx}
                className="rounded-xl border p-3.5 space-y-3"
                style={{ background: "var(--bg-panel)", borderColor: "var(--border-main)" }}
              >
                <div className="h-4 w-24 rounded" style={{ background: "var(--bg-pill)" }} />
                <div className="h-20 rounded-lg" style={{ background: "var(--bg-card)" }} />
                <div className="h-20 rounded-lg" style={{ background: "var(--bg-card)" }} />
              </div>
            ))}
          </div>
        ) : view === "overdue" ? (
          /* Overdue Focused List View */
          <div className="max-w-4xl mx-auto space-y-2.5">
            {items.length === 0 ? (
              <div
                className="rounded-xl border p-10 text-center space-y-1.5"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
              >
                <p className="text-[14px] font-semibold">No overdue tasks</p>
                <p className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                  Every open Operations task is on schedule.
                </p>
              </div>
            ) : (
              items.map((task) => (
                <TaskBoardCard
                  key={task.id}
                  task={task}
                  todayKey={todayKey}
                  canEdit={canEdit}
                  onSelect={handleSelectTask}
                  onMoveStatus={handleMoveStatus}
                  onOpenChat={handleOpenLinkedChat}
                  onDragStart={handleDragStart}
                />
              ))
            )}
          </div>
        ) : (
          /* 3-Column Team Board / My Tasks Kanban */
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            {TASK_STATUS_COLUMNS.map((col) => {
              const colTasks = groupedByStatus[col.value];
              const isDropActive = dragOverColumn === col.value;
              return (
                <section
                  key={col.value}
                  aria-label={col.label}
                  onDragOver={(e) => {
                    if (!canEdit) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverColumn !== col.value) setDragOverColumn(col.value);
                  }}
                  onDragLeave={() => {
                    if (dragOverColumn === col.value) setDragOverColumn(null);
                  }}
                  onDrop={(e) => handleDropOnColumn(e, col.value)}
                  className="rounded-xl border flex flex-col min-h-[260px] transition-colors"
                  style={{
                    background: isDropActive ? "var(--bg-selected)" : "var(--bg-panel)",
                    borderColor: isDropActive ? "var(--bg-banner)" : "var(--border-main)",
                  }}
                >
                  {/* Column Header */}
                  <div
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b"
                    style={{ borderColor: "var(--border-main)" }}
                  >
                    <div className="flex items-center gap-2">
                      <h2
                        className="text-[12.5px] font-bold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {col.label}
                      </h2>
                      <span
                        className="text-[11px] font-semibold tabular-nums"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {colTasks.length}
                      </span>
                    </div>

                    {canEdit && col.value !== "done" && (
                      <button
                        type="button"
                        title={`Add task to ${col.label}`}
                        aria-label={`Add task to ${col.label}`}
                        onMouseEnter={handleWarmDirectory}
                        onClick={() => {
                          handleWarmDirectory();
                          setCreateDefaultStatus(col.value);
                          setCreateModalOpen(true);
                        }}
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Column Cards */}
                  <div className="p-2.5 space-y-2.5">
                    {colTasks.length === 0 ? (
                      <p
                        className="py-6 text-center text-[12px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {col.value === "done" ? "No completed tasks yet" : "No tasks"}
                      </p>
                    ) : (
                      colTasks.map((task) => (
                        <TaskBoardCard
                          key={task.id}
                          task={task}
                          todayKey={todayKey}
                          canEdit={canEdit}
                          onSelect={handleSelectTask}
                          onMoveStatus={handleMoveStatus}
                          onOpenChat={handleOpenLinkedChat}
                          onDragStart={handleDragStart}
                        />
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Task Modal */}
      <OperationTaskModal
        open={createModalOpen}
        assignees={assignees}
        students={directoryStudents}
        loadingStudents={loadingDirectoryStudents}
        campusSuggestions={campuses}
        initialContext={{
          defaultStatus: createDefaultStatus,
          defaultAssigneeId: view === "mine" && user?.id ? String(user.id) : "",
        }}
        onSubmit={handleCreateTaskOptimistic}
        onClose={() => setCreateModalOpen(false)}
      />

      {/* Detail + Comments Modal */}
      <OperationTaskDetailModal
        task={selectedTask}
        assignees={assignees}
        canEdit={canEdit}
        todayKey={todayKey}
        onUpdate={handleUpdateTaskFromDetail}
        onAddComment={addComment}
        onDelete={handleDeleteTaskFromDetail}
        onOpenChat={handleOpenLinkedChat}
        onClose={() => setSelectedTaskId(null)}
      />
    </div>
  );
}
