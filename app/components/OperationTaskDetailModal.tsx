"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  Link2,
  Loader2,
  MessageSquare,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import {
  type OperationTask,
  type OperationTaskAssigneeOption,
  type OperationTaskPriority,
  type OperationTaskStatus,
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_COLUMNS,
  type UpdateOperationTaskInput,
  getTaskDueDisplayMeta,
} from "../utils/operationTasks";

export interface OperationTaskDetailModalProps {
  task: OperationTask | null;
  assignees: ReadonlyArray<OperationTaskAssigneeOption>;
  canEdit: boolean;
  todayKey?: string;
  onUpdate: (
    taskId: string,
    payload: UpdateOperationTaskInput
  ) => Promise<{ ok: boolean; error?: string }>;
  onAddComment: (
    taskId: string,
    text: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDelete: (taskId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenChat?: (conversationId: string) => void;
  onClose: () => void;
}

function formatCommentTimestamp(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function OperationTaskDetailModal(props: OperationTaskDetailModalProps) {
  useMobileBackLayer({
    id: "operation-task-detail-modal",
    active: Boolean(props.task),
    onBack: props.onClose,
    scope: "overlay",
  });

  if (!props.task) return null;

  return <OperationTaskDetailModalInner key={props.task.id} {...props} task={props.task} />;
}

function OperationTaskDetailModalInner({
  task,
  assignees,
  canEdit,
  todayKey,
  onUpdate,
  onAddComment,
  onDelete,
  onOpenChat,
  onClose,
}: Omit<OperationTaskDetailModalProps, "task"> & { task: OperationTask }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [assigneeId, setAssigneeId] = useState(task.assignee?.id || "");
  const [dueDate, setDueDate] = useState(task.dueDate || "");
  const [priority, setPriority] = useState<OperationTaskPriority>(task.priority);
  const [status, setStatus] = useState<OperationTaskStatus>(task.status);
  const [campus, setCampus] = useState(task.campus);

  const [commentText, setCommentText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving && !isDeleting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDeleting, isSaving, onClose]);

  const hasChanges =
    title.trim() !== task.title ||
    description.trim() !== task.description ||
    assigneeId !== (task.assignee?.id || "") ||
    (dueDate || null) !== task.dueDate ||
    priority !== task.priority ||
    status !== task.status ||
    campus.trim() !== task.campus;

  const dueMeta = getTaskDueDisplayMeta(
    {
      dueDate: dueDate || null,
      status,
      isOverdue: task.isOverdue,
      daysOverdue: task.daysOverdue,
    },
    todayKey
  );

  const handleSave = async () => {
    if (!canEdit || isSaving || !hasChanges) return;
    if (!title.trim()) {
      setError("Task title cannot be empty.");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const picked = assignees.find((a) => a.id === assigneeId);
      const res = await onUpdate(task.id, {
        title: title.trim(),
        description: description.trim(),
        assigneeId,
        assigneeName: picked?.name || "",
        dueDate: dueDate || null,
        priority,
        status,
        campus: campus.trim(),
      });
      if (!res.ok) {
        setError(res.error || "Could not save task changes.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickStatus = async (nextStatus: OperationTaskStatus) => {
    setStatus(nextStatus);
    if (!canEdit) return;
    setError(null);
    const res = await onUpdate(task.id, { status: nextStatus });
    if (!res.ok) {
      setStatus(task.status);
      setError(res.error || "Could not change status.");
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const draft = commentText.trim();
    if (!canEdit || isPostingComment || !draft) return;
    setError(null);
    setCommentText("");
    setIsPostingComment(true);
    try {
      const res = await onAddComment(task.id, draft);
      if (!res.ok) {
        setCommentText(draft);
        setError(res.error || "Could not post comment.");
      }
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canEdit || isDeleting) return;
    setError(null);
    setIsDeleting(true);
    try {
      const res = await onDelete(task.id);
      if (!res.ok) {
        setError(res.error || "Could not delete task.");
        return;
      }
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Task details: ${task.title}`}
      className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!isSaving && !isDeleting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[92dvh] sm:max-w-2xl sm:rounded-xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden border"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
          color: "var(--text-primary)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 border-b shrink-0"
          style={{ borderColor: "var(--border-main)" }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
            {TASK_STATUS_COLUMNS.map((col) => {
              const active = status === col.value;
              return (
                <button
                  key={col.value}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => void handleQuickStatus(col.value)}
                  className="px-2.5 py-1 rounded-[6px] border text-[11.5px] font-semibold transition-colors cursor-pointer disabled:cursor-default"
                  style={
                    active
                      ? col.value === "done"
                        ? {
                            background: "var(--label-green-bg)",
                            borderColor: "var(--label-green-border)",
                            color: "var(--label-green-text)",
                          }
                        : {
                            background: "var(--bg-selected)",
                            borderColor: "var(--label-blue-border)",
                            color: "var(--bg-banner)",
                          }
                      : {
                          background: "var(--bg-input)",
                          borderColor: "var(--border-input)",
                          color: "var(--text-secondary)",
                        }
                  }
                >
                  {col.label}
                </button>
              );
            })}
            {dueMeta.label && (
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-[5px]"
                style={
                  dueMeta.tone === "overdue"
                    ? {
                        background: "var(--label-red-bg)",
                        color: "var(--label-red-text)",
                      }
                    : dueMeta.tone === "today"
                    ? {
                        background: "var(--label-amber-bg)",
                        color: "var(--label-amber-text)",
                      }
                    : {
                        background: "var(--bg-panel)",
                        color: "var(--text-secondary)",
                      }
                }
              >
                {dueMeta.label}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[38px] min-h-[38px] sm:min-w-[30px] sm:min-h-[30px] flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Linked student / chat bar */}
          {(task.conversationId || task.studentName) && (
            <div
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] border text-[12px]"
              style={{
                background: "var(--bg-panel)",
                borderColor: "var(--border-main)",
              }}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--bg-banner)" }} />
                <span className="truncate font-medium" style={{ color: "var(--text-primary)" }}>
                  {[task.studentName || task.conversationName, task.campus]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {task.conversationId && onOpenChat && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenChat(task.conversationId);
                  }}
                  className="inline-flex items-center gap-1 text-[11.5px] font-semibold hover:underline cursor-pointer shrink-0"
                  style={{ color: "var(--bg-banner)" }}
                >
                  <span>Open chat</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Title & Description */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="td-title"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Title
              </label>
              <input
                id="td-title"
                type="text"
                readOnly={!canEdit}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[40px] sm:min-h-[36px] px-3 rounded-[6px] border text-[14px] font-semibold outline-none focus:border-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <div>
              <label
                htmlFor="td-desc"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Description
              </label>
              <textarea
                id="td-desc"
                rows={3}
                readOnly={!canEdit}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="No description added."
                className="w-full px-3 py-2 rounded-[6px] border text-[13px] outline-none resize-none focus:border-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          </div>

          {/* Metadata grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="td-assignee"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Assignee
              </label>
              <select
                id="td-assignee"
                disabled={!canEdit}
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full min-h-[38px] sm:min-h-[34px] px-2.5 rounded-[6px] border text-[12.5px] outline-none cursor-pointer disabled:opacity-75"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">Unassigned</option>
                {assignees.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="td-due"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Due date
              </label>
              <input
                id="td-due"
                type="date"
                readOnly={!canEdit}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[38px] sm:min-h-[34px] px-2.5 rounded-[6px] border text-[12.5px] outline-none"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <div>
              <label
                htmlFor="td-campus"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Campus
              </label>
              <input
                id="td-campus"
                type="text"
                readOnly={!canEdit}
                maxLength={120}
                value={campus}
                onChange={(e) => setCampus(e.target.value)}
                placeholder="Campus"
                className="w-full min-h-[38px] sm:min-h-[34px] px-2.5 rounded-[6px] border text-[12.5px] outline-none"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          </div>

          {/* Priority pills */}
          <div>
            <span
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Priority
            </span>
            <div className="flex items-center gap-1.5 max-w-xs">
              {TASK_PRIORITY_OPTIONS.map((opt) => {
                const selected = priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setPriority(opt.value)}
                    className="flex-1 py-1 rounded-[6px] border text-[12px] font-semibold transition-colors cursor-pointer disabled:cursor-default"
                    style={
                      selected
                        ? {
                            background: opt.bg,
                            borderColor: opt.border,
                            color: opt.text,
                          }
                        : {
                            background: "var(--bg-input)",
                            borderColor: "var(--border-input)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Save bar (shown when modified) */}
          {canEdit && hasChanges && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="min-h-[34px] px-3.5 rounded-[6px] text-[12px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                style={{ background: "var(--bg-banner)" }}
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{isSaving ? "Saving..." : "Save changes"}</span>
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2 rounded-[6px] border text-[12px]"
              style={{
                background: "var(--label-red-bg)",
                borderColor: "var(--label-red-border)",
                color: "var(--label-red-text)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Comments Section */}
          <div className="pt-3 border-t space-y-3" style={{ borderColor: "var(--border-main)" }}>
            <div className="flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" style={{ color: "var(--text-secondary)" }} />
              <h3
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--text-secondary)" }}
              >
                Comments ({task.comments.length})
              </h3>
            </div>

            {task.comments.length > 0 ? (
              <div className="space-y-2">
                {task.comments.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="rounded-lg px-3 py-2 border space-y-1"
                    style={{
                      background: "var(--bg-panel)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        {cmt.author?.name || "Staff"}
                      </span>
                      <span style={{ color: "var(--text-muted)" }}>
                        {formatCommentTimestamp(cmt.createdAt)}
                      </span>
                    </div>
                    <p
                      dir="auto"
                      className="text-[12.5px] leading-relaxed whitespace-pre-wrap break-words"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {cmt.text}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                No comments yet.
              </p>
            )}

            {canEdit && (
              <form onSubmit={handlePostComment} className="flex items-end gap-2">
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a comment..."
                  className="flex-1 px-3 py-2 rounded-[6px] border text-[12.5px] outline-none resize-none focus:border-[var(--bg-banner)]"
                  style={{
                    background: "var(--bg-input)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="submit"
                  disabled={isPostingComment || !commentText.trim()}
                  className="min-h-[36px] px-3 rounded-[6px] text-[12px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50 shrink-0"
                  style={{ background: "var(--bg-banner)" }}
                >
                  {isPostingComment ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Post</span>
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Footer metadata & delete */}
        <div
          className="px-4 sm:px-5 py-2.5 border-t flex items-center justify-between gap-2 text-[11px] shrink-0"
          style={{
            background: "var(--bg-panel)",
            borderColor: "var(--border-main)",
            color: "var(--text-muted)",
          }}
        >
          <span className="truncate">
            {task.createdBy?.name ? `Created by ${task.createdBy.name}` : "Operations task"}
          </span>

          {canEdit &&
            (confirmDelete ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span style={{ color: "var(--label-red-text)" }}>Delete task?</span>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleConfirmDelete()}
                  className="px-2 py-0.5 rounded-[5px] text-[11px] font-semibold text-white cursor-pointer"
                  style={{ background: "var(--label-red-dot)" }}
                >
                  {isDeleting ? "Deleting..." : "Confirm"}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-0.5 rounded-[5px] border text-[11px] font-medium cursor-pointer"
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-secondary)",
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium hover:underline cursor-pointer shrink-0"
                style={{ color: "var(--label-red-text)" }}
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
