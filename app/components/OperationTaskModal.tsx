"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Link2, Loader2, Plus, Search, X } from "lucide-react";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { ConversationAvatar } from "./ConversationAvatar";
import {
  getOperationStatusTokenStyle,
  isDisplayableStudentStatus,
} from "../utils/operationInstructorSidebar";
import {
  type CreateOperationTaskInput,
  type OperationTaskAssigneeOption,
  type OperationTaskPriority,
  type OperationTaskStatus,
  type StudentPickerOption,
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_COLUMNS,
  filterStudentPickerOptions,
  getLocalTodayDateKey,
} from "../utils/operationTasks";

export interface OperationTaskInitialContext {
  studentId?: string;
  studentName?: string;
  campus?: string;
  conversationId?: string;
  conversationName?: string;
  defaultAssigneeId?: string;
  defaultStatus?: OperationTaskStatus;
}

export interface OperationTaskModalProps {
  open: boolean;
  assignees: ReadonlyArray<OperationTaskAssigneeOption>;
  students?: ReadonlyArray<StudentPickerOption>;
  loadingStudents?: boolean;
  campusSuggestions?: ReadonlyArray<string>;
  initialContext?: OperationTaskInitialContext | null;
  onSubmit: (
    payload: CreateOperationTaskInput
  ) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

interface DropdownCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

export function OperationTaskModal({
  open,
  assignees,
  students = [],
  loadingStudents = false,
  campusSuggestions = [],
  initialContext = null,
  onSubmit,
  onClose,
}: OperationTaskModalProps) {
  useMobileBackLayer({
    id: "operation-task-create-modal",
    active: open,
    onBack: onClose,
    scope: "overlay",
  });

  if (!open) return null;

  const instanceKey = `${initialContext?.conversationId || "board"}:${initialContext?.studentId || ""}:${initialContext?.defaultStatus || "todo"}`;

  return (
    <OperationTaskModalInner
      key={instanceKey}
      assignees={assignees}
      students={students}
      loadingStudents={loadingStudents}
      campusSuggestions={campusSuggestions}
      initialContext={initialContext}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}

function OperationTaskModalInner({
  assignees,
  students = [],
  loadingStudents = false,
  campusSuggestions = [],
  initialContext = null,
  onSubmit,
  onClose,
}: Omit<OperationTaskModalProps, "open">) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState(initialContext?.defaultAssigneeId || "");
  const [dueDate, setDueDate] = useState<string>(() => getLocalTodayDateKey());
  const [priority, setPriority] = useState<OperationTaskPriority>("medium");
  const [status, setStatus] = useState<OperationTaskStatus>(
    initialContext?.defaultStatus || "todo"
  );
  const [campus, setCampus] = useState(initialContext?.campus || "");
  const autoFilledCampusRef = useRef<string>(initialContext?.campus || "");

  const [selectedStudent, setSelectedStudent] = useState<StudentPickerOption | null>(() => {
    if (!initialContext?.studentName && !initialContext?.conversationId) return null;
    const displayName =
      initialContext.conversationName || initialContext.studentName || "Linked student";
    return {
      key: initialContext.studentId || initialContext.conversationId || displayName,
      studentId: initialContext.studentId || "",
      studentName: initialContext.studentName || displayName,
      crmDisplayName: displayName,
      campus: initialContext.campus || "",
      instrument: "",
      phone: "",
      conversationId: initialContext.conversationId || "",
      conversationName: initialContext.conversationName || initialContext.studentName || "",
      profilePic: null,
      overallStatus: null,
    };
  });

  const [studentQuery, setStudentQuery] = useState("");
  const [studentMenuOpen, setStudentMenuOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [menuCoords, setMenuCoords] = useState<DropdownCoords | null>(null);

  const studentAnchorRef = useRef<HTMLDivElement | null>(null);
  const studentInputRef = useRef<HTMLInputElement | null>(null);
  const studentMenuRef = useRef<HTMLDivElement | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredStudents = useMemo(
    () => filterStudentPickerOptions(students, studentQuery, 30),
    [students, studentQuery]
  );

  const activeHighlightIdx =
    filteredStudents.length > 0
      ? Math.min(highlightedIdx, filteredStudents.length - 1)
      : -1;

  const updateMenuPosition = useCallback(() => {
    if (typeof window === "undefined" || !studentAnchorRef.current) return;
    const rect = studentAnchorRef.current.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const spaceBelow = viewportH - rect.bottom - 16;
    const spaceAbove = rect.top - 16;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      140,
      Math.min(260, openUpward ? spaceAbove - 8 : spaceBelow - 8)
    );
    setMenuCoords({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left: rect.left,
      width: rect.width,
      maxHeight,
      openUpward,
    });
  }, []);

  useEffect(() => {
    if (!studentMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (studentAnchorRef.current?.contains(target)) return;
      if (studentMenuRef.current?.contains(target)) return;
      setStudentMenuOpen(false);
    };
    const handleReposition = () => updateMenuPosition();
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [studentMenuOpen, updateMenuPosition]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (studentMenuOpen) {
        e.stopPropagation();
        setStudentMenuOpen(false);
        return;
      }
      if (!isSubmitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, onClose, studentMenuOpen]);

  const handleSelectStudent = useCallback(
    (opt: StudentPickerOption) => {
      setSelectedStudent(opt);
      setStudentQuery("");
      setStudentMenuOpen(false);
      setHighlightedIdx(0);

      if (opt.campus && (!campus.trim() || campus.trim() === autoFilledCampusRef.current)) {
        setCampus(opt.campus);
        autoFilledCampusRef.current = opt.campus;
      }
    },
    [campus]
  );

  const handleUseCustomStudentName = useCallback((rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setSelectedStudent({
      key: `custom_${clean}`,
      studentId: "",
      studentName: clean,
      crmDisplayName: clean,
      campus: "",
      instrument: "",
      phone: "",
      conversationId: "",
      conversationName: "",
      profilePic: null,
      overallStatus: null,
    });
    setStudentQuery("");
    setStudentMenuOpen(false);
  }, []);

  const handleClearStudent = () => {
    if (selectedStudent && campus.trim() && campus.trim() === autoFilledCampusRef.current) {
      setCampus("");
      autoFilledCampusRef.current = "";
    }
    setSelectedStudent(null);
    setStudentQuery("");
    setHighlightedIdx(0);
    requestAnimationFrame(() => {
      studentInputRef.current?.focus();
    });
  };

  const handleStudentKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!studentMenuOpen) {
        updateMenuPosition();
        setStudentMenuOpen(true);
        setHighlightedIdx(0);
      } else if (filteredStudents.length > 0) {
        setHighlightedIdx((prev) => (prev + 1) % filteredStudents.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (studentMenuOpen && filteredStudents.length > 0) {
        setHighlightedIdx((prev) =>
          prev <= 0 ? filteredStudents.length - 1 : prev - 1
        );
      }
      return;
    }
    if (e.key === "Enter" && studentMenuOpen) {
      e.preventDefault();
      if (activeHighlightIdx >= 0 && filteredStudents[activeHighlightIdx]) {
        handleSelectStudent(filteredStudents[activeHighlightIdx]);
      } else if (studentQuery.trim()) {
        handleUseCustomStudentName(studentQuery);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!title.trim()) {
      setError("Enter a task title.");
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      const pickedAssignee = assignees.find((a) => a.id === assigneeId);
      const resolvedStudentName =
        selectedStudent?.studentName || studentQuery.trim();
      const res = await onSubmit({
        title: title.trim(),
        description: description.trim(),
        assigneeId: assigneeId || "",
        assigneeName: pickedAssignee?.name || "",
        dueDate: dueDate || null,
        priority,
        status,
        campus: campus.trim(),
        studentId: selectedStudent?.studentId || "",
        studentName: resolvedStudentName,
        conversationId: selectedStudent?.conversationId || "",
        conversationName:
          selectedStudent?.conversationName || selectedStudent?.crmDisplayName || "",
      });
      if (!res.ok) {
        setError(res.error || "Could not create task.");
        return;
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const headerSubtitle = selectedStudent
    ? [selectedStudent.crmDisplayName || selectedStudent.studentName, campus || selectedStudent.campus]
        .filter(Boolean)
        .join(" · ")
    : "";

  const studentDropdownPortal =
    studentMenuOpen &&
    menuCoords &&
    typeof document !== "undefined" &&
    createPortal(
      <div
        ref={studentMenuRef}
        id="op-task-student-listbox"
        role="listbox"
        aria-label="Student search results"
        className="fixed z-[130] rounded-lg border shadow-2xl overflow-hidden flex flex-col"
        style={{
          top: menuCoords.top,
          left: menuCoords.left,
          width: menuCoords.width,
          maxHeight: menuCoords.maxHeight,
          transform: menuCoords.openUpward ? "translateY(-100%)" : undefined,
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
          color: "var(--text-primary)",
        }}
      >
        <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: "var(--border-main)" }}>
          {loadingStudents ? (
            <div
              className="px-3.5 py-5 flex items-center justify-center gap-2 text-[12px]"
              style={{ color: "var(--text-secondary)" }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading students...</span>
            </div>
          ) : filteredStudents.length > 0 ? (
            filteredStudents.map((opt, idx) => {
              const highlighted = idx === activeHighlightIdx;
              const primaryLabel = opt.crmDisplayName || opt.studentName;
              const showAppSubname =
                opt.studentName &&
                opt.studentName.toLowerCase() !== primaryLabel.toLowerCase();
              const metaParts = [
                showAppSubname ? opt.studentName : "",
                opt.campus,
                opt.instrument,
              ].filter(Boolean);
              const statusToken = isDisplayableStudentStatus(opt.overallStatus)
                ? getOperationStatusTokenStyle(opt.overallStatus)
                : null;

              return (
                <button
                  key={opt.key}
                  type="button"
                  role="option"
                  aria-selected={highlighted}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onMouseDown={(e) => {
                    // Prevent input blur before selection completes
                    e.preventDefault();
                    handleSelectStudent(opt);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                  style={{
                    background: highlighted ? "var(--bg-hover)" : "transparent",
                  }}
                >
                  <ConversationAvatar
                    conversationId={opt.conversationId || opt.studentId}
                    src={opt.profilePic}
                    name={primaryLabel}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        dir="auto"
                        className="text-[12.5px] font-semibold truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {primaryLabel}
                      </span>
                      {statusToken && (
                        <span
                          className="px-1.5 py-px rounded-[5px] text-[9.5px] font-semibold border shrink-0 whitespace-nowrap"
                          style={{
                            background: statusToken.bg,
                            borderColor: statusToken.border,
                            color: statusToken.text,
                          }}
                        >
                          {statusToken.label}
                        </span>
                      )}
                    </div>
                    {metaParts.length > 0 && (
                      <p
                        dir="auto"
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {metaParts.join(" · ")}
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="p-3 text-center space-y-2">
              <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>
                {studentQuery.trim()
                  ? `No matching student for "${studentQuery.trim()}"`
                  : "No students loaded yet"}
              </p>
              {studentQuery.trim() && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleUseCustomStudentName(studentQuery);
                  }}
                  className="px-2.5 py-1 rounded-[5px] border text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    background: "var(--bg-panel)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  Use &ldquo;{studentQuery.trim()}&rdquo; as custom name
                </button>
              )}
            </div>
          )}
        </div>
      </div>,
      document.body
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Operations task"
      className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[92dvh] sm:max-w-lg sm:rounded-xl rounded-t-2xl shadow-2xl flex flex-col overflow-hidden border"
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
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
              New task
            </h2>
            {headerSubtitle && (
              <p className="text-[12px] truncate mt-0.5" style={{ color: "var(--text-secondary)" }}>
                {headerSubtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close"
            className="min-w-[40px] min-h-[40px] sm:min-w-[30px] sm:min-h-[30px] flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Title */}
          <div>
            <label
              htmlFor="op-task-title"
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Title
            </label>
            <input
              id="op-task-title"
              type="text"
              required
              autoFocus
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Follow up on renewal payment"
              className="w-full min-h-[42px] sm:min-h-[36px] px-3 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          {/* Searchable Student Selector (auto-links chat & campus) */}
          <div>
            <label
              htmlFor="op-task-student-search"
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Student (optional)
            </label>

            {selectedStudent ? (
              <div
                className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[6px] border"
                style={{
                  background: "var(--bg-panel)",
                  borderColor: "var(--border-main)",
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <ConversationAvatar
                    conversationId={
                      selectedStudent.conversationId || selectedStudent.studentId || selectedStudent.key
                    }
                    src={selectedStudent.profilePic}
                    name={selectedStudent.crmDisplayName || selectedStudent.studentName}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        dir="auto"
                        className="text-[12.5px] font-semibold truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {selectedStudent.crmDisplayName || selectedStudent.studentName}
                      </span>
                      {selectedStudent.conversationId && (
                        <Link2
                          className="w-3 h-3 shrink-0"
                          style={{ color: "var(--bg-banner)" }}
                          aria-label="Linked to Operation chat"
                        />
                      )}
                    </div>
                    {(selectedStudent.campus || selectedStudent.instrument) && (
                      <p
                        className="text-[11px] truncate"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {[selectedStudent.campus, selectedStudent.instrument]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearStudent}
                  aria-label="Clear selected student"
                  title="Change student"
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div ref={studentAnchorRef} className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  ref={studentInputRef}
                  id="op-task-student-search"
                  type="text"
                  role="combobox"
                  aria-controls="op-task-student-listbox"
                  aria-expanded={studentMenuOpen}
                  aria-autocomplete="list"
                  autoComplete="off"
                  maxLength={160}
                  value={studentQuery}
                  onFocus={() => {
                    updateMenuPosition();
                    setStudentMenuOpen(true);
                  }}
                  onChange={(e) => {
                    setStudentQuery(e.target.value);
                    setHighlightedIdx(0);
                    updateMenuPosition();
                    setStudentMenuOpen(true);
                  }}
                  onKeyDown={handleStudentKeyDown}
                  placeholder="Search student by name, phone, or campus..."
                  className="w-full min-h-[42px] sm:min-h-[36px] pl-9 pr-8 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
                  style={{
                    background: "var(--bg-input)",
                    borderColor: "var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                />
                {studentQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudentQuery("");
                      setHighlightedIdx(0);
                      studentInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="op-task-desc"
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Description (optional)
            </label>
            <textarea
              id="op-task-desc"
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Schedule details, context, or next steps..."
              className="w-full px-3 py-2 rounded-[6px] border text-base sm:text-[13px] outline-none resize-none focus:border-[var(--bg-banner)]"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          {/* Assignee & Due date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="op-task-assignee"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Assignee
              </label>
              <select
                id="op-task-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full min-h-[42px] sm:min-h-[36px] px-2.5 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)] cursor-pointer"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">Unassigned</option>
                {assignees.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="op-task-due"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Due date
              </label>
              <input
                id="op-task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[42px] sm:min-h-[36px] px-2.5 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          </div>

          {/* Priority & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Priority
              </span>
              <div className="flex items-center gap-1.5">
                {TASK_PRIORITY_OPTIONS.map((opt) => {
                  const selected = priority === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPriority(opt.value)}
                      className="flex-1 py-1.5 rounded-[6px] border text-[12px] font-semibold transition-colors cursor-pointer"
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

            <div>
              <label
                htmlFor="op-task-status"
                className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                Status
              </label>
              <select
                id="op-task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as OperationTaskStatus)}
                className="w-full min-h-[42px] sm:min-h-[36px] px-2.5 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)] cursor-pointer"
                style={{
                  background: "var(--bg-input)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                {TASK_STATUS_COLUMNS.map((col) => (
                  <option key={col.value} value={col.value}>
                    {col.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Campus */}
          <div>
            <label
              htmlFor="op-task-campus"
              className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              Campus (optional)
            </label>
            <input
              id="op-task-campus"
              type="text"
              list="op-task-campus-suggestions"
              maxLength={120}
              value={campus}
              onChange={(e) => setCampus(e.target.value)}
              placeholder="e.g. Riyadh Park, Jeddah, Khobar"
              className="w-full min-h-[42px] sm:min-h-[36px] px-3 rounded-[6px] border text-base sm:text-[13px] outline-none focus:border-[var(--bg-banner)]"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            />
            {campusSuggestions.length > 0 && (
              <datalist id="op-task-campus-suggestions">
                {campusSuggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            )}
          </div>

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

          {/* Footer */}
          <div
            className="pt-2 flex items-center justify-end gap-2 border-t"
            style={{ borderColor: "var(--border-main)" }}
          >
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[40px] sm:min-h-[34px] px-3.5 rounded-[6px] border text-[12.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-input)",
                color: "var(--text-secondary)",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[40px] sm:min-h-[34px] px-4 rounded-[6px] text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
              style={{ background: "var(--bg-banner)" }}
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{isSubmitting ? "Creating..." : "Create task"}</span>
            </button>
          </div>
        </form>
      </div>

      {studentDropdownPortal}
    </div>
  );
}
