"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Loader2,
  PanelRightClose,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { ConversationAvatar } from "./ConversationAvatar";
import type { InstructorRosterLoadState } from "../hooks/useOperationInboxLinks";
import {
  type InstructorSidebarTab,
  type InstructorSidebarViewState,
  type InstructorTrackFilter,
  type OperationInstructorChatSummary,
  type OperationInstructorRosterStudent,
  TRACK_FILTER_LABELS,
  filterInstructorRosterStudents,
  formatShortSessionDate,
  getTrackProgressPercent,
  resolveStudentRowNames,
  sanitizeInstructorSidebarViewState,
} from "../utils/operationInstructorSidebar";

export interface OperationInstructorSidebarProps {
  instructorSummary: OperationInstructorChatSummary;
  rosterState: InstructorRosterLoadState;
  activeTab: InstructorSidebarTab;
  initialViewState?: InstructorSidebarViewState | null;
  avatarByConversationId: Readonly<Record<string, string | null>>;
  crmNameByConversationId: Readonly<Record<string, string | null>>;
  openingStudentId: string | null;
  isReadOnly: boolean;
  onChangeTab: (tab: InstructorSidebarTab) => void;
  onSnapshotViewState?: (state: InstructorSidebarViewState) => void;
  onRetryLoadRoster: () => void;
  onSelectStudent: (
    student: OperationInstructorRosterStudent,
    viewState: InstructorSidebarViewState
  ) => void;
  onClosePanel: () => void;
  isDocked: boolean;
  detailsContent: React.ReactNode;
}

const RING_RADIUS = 5.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function SessionProgressIndicator({
  sessionNumber,
  sessionTotal,
  isOverdue,
  isPaidSettled = false,
  isFrozen,
  isPaused,
  title,
}: {
  sessionNumber: number;
  sessionTotal: number;
  isOverdue: boolean;
  isPaidSettled?: boolean;
  isFrozen: boolean;
  isPaused: boolean;
  title: string;
}) {
  if (isFrozen || isPaused) {
    return (
      <span
        title={title}
        className="text-[11px] font-medium shrink-0 whitespace-nowrap"
        style={{ color: "var(--text-muted)" }}
      >
        {isFrozen ? "Frozen" : "Paused"}
      </span>
    );
  }

  const hasQuota = sessionTotal > 0;
  const pct = hasQuota ? getTrackProgressPercent(sessionNumber, sessionTotal) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - pct / 100);
  const isExhaustedOrOverdue =
    !isPaidSettled && (isOverdue || (hasQuota && sessionNumber >= sessionTotal));
  const isNearLimit =
    !isPaidSettled &&
    hasQuota &&
    !isExhaustedOrOverdue &&
    (pct >= 75 || sessionTotal - sessionNumber <= 1);
  const strokeColor = isPaidSettled
    ? "var(--label-green-dot)"
    : isExhaustedOrOverdue
    ? "var(--label-red-dot)"
    : isNearLimit
    ? "var(--label-amber-dot)"
    : "var(--text-secondary)";
  const numberColor = isPaidSettled
    ? "var(--text-primary)"
    : isExhaustedOrOverdue
    ? "var(--label-red-text)"
    : isNearLimit
    ? "var(--label-amber-text)"
    : "var(--text-primary)";

  return (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap tabular-nums"
    >
      {hasQuota && (
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="shrink-0 -rotate-90"
        >
          <circle
            cx="8"
            cy="8"
            r={RING_RADIUS}
            fill="none"
            stroke="var(--border-input)"
            strokeWidth="2"
          />
          {pct > 0 && (
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
            />
          )}
        </svg>
      )}
      <span className="text-[12.5px] leading-none">
        <span
          className="font-semibold"
          style={{
            color: numberColor,
          }}
        >
          {hasQuota || sessionNumber > 0 ? sessionNumber : "—"}
        </span>
        {hasQuota && (
          <span className="text-[11px] font-normal" style={{ color: "var(--text-muted)" }}>
            /{sessionTotal}
          </span>
        )}
      </span>
    </span>
  );
}

function StudentRosterRow({
  student,
  whatsappAvatarUrl,
  crmNameByConversationId,
  isOpening,
  isReadOnly,
  onSelectStudent,
}: {
  student: OperationInstructorRosterStudent;
  whatsappAvatarUrl: string | null;
  crmNameByConversationId: Readonly<Record<string, string | null>>;
  isOpening: boolean;
  isReadOnly: boolean;
  onSelectStudent: (student: OperationInstructorRosterStudent) => void;
}) {
  const directConversationId = student.directConversationId || null;
  const canOpen = Boolean(directConversationId) || !isReadOnly;

  const { primaryName, studentSubLabel } = useMemo(
    () => resolveStudentRowNames({ student, crmNameByConversationId }),
    [student, crmNameByConversationId]
  );

  const primaryTrack = student.tracks[0] ?? null;
  const isMultiTrack = student.tracks.length > 1;

  // Clean 1-line subtitle: optional student name (when CRM saved mother's name) + track + instrument + last date
  const subtitleText = useMemo(() => {
    const prefixParts: string[] = [];
    if (studentSubLabel) prefixParts.push(studentSubLabel);

    if (student.isFrozen) {
      const until = formatShortSessionDate(student.freezeEndDate);
      prefixParts.push(until ? `Frozen until ${until}` : "Frozen");
      return prefixParts.join(" · ");
    }
    if (student.isPaused) {
      prefixParts.push("Paused");
      return prefixParts.join(" · ");
    }
    if (isMultiTrack) {
      prefixParts.push(
        ...student.tracks.map((t) =>
          t.sessionTotal > 0
            ? `${t.label} ${t.sessionNumber}/${t.sessionTotal}`
            : `${t.label} ${t.sessionNumber}`
        )
      );
      return prefixParts.join(" · ");
    }
    if (primaryTrack) prefixParts.push(primaryTrack.label);
    if (student.instrument) prefixParts.push(student.instrument);
    const lastDate = formatShortSessionDate(primaryTrack?.lastSessionDate);
    if (lastDate) prefixParts.push(lastDate);
    return prefixParts.join(" · ");
  }, [student, studentSubLabel, primaryTrack, isMultiTrack]);

  const isOverdue = student.status === "overdue";
  const progressTitle = useMemo(() => {
    if (student.isFrozen) return "Frozen";
    if (student.isPaused) return "Paused";
    if (!primaryTrack) return "No sessions logged";
    if (primaryTrack.sessionTotal > 0) {
      return `${primaryTrack.label}: ${primaryTrack.sessionNumber} of ${primaryTrack.sessionTotal} sessions`;
    }
    return `${primaryTrack.label}: ${primaryTrack.sessionNumber} sessions`;
  }, [student.isFrozen, student.isPaused, primaryTrack]);

  // Avatar priority: 1) Student's 1:1 WhatsApp photo -> 2) School App photo -> 3) Normal CRM initials
  const resolvedWaSrc = whatsappAvatarUrl || student.whatsappProfilePic || null;
  const resolvedAppSrc = student.appProfilePicture || null;

  return (
    <div
      role={canOpen ? "button" : undefined}
      tabIndex={canOpen ? 0 : undefined}
      aria-busy={isOpening}
      onClick={() => {
        if (canOpen && !isOpening) {
          onSelectStudent(student);
        }
      }}
      onKeyDown={(e) => {
        if (canOpen && !isOpening && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelectStudent(student);
        }
      }}
      title={
        directConversationId
          ? `Open ${primaryName} in Inbox`
          : !isReadOnly
          ? `Open 1:1 WhatsApp Inbox chat for ${primaryName}`
          : `${primaryName} (no direct WhatsApp chat yet)`
      }
      className={`w-full px-4 py-2.5 flex items-center gap-3 transition-colors text-start ${
        canOpen
          ? "cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
          : "opacity-80"
      }`}
    >
      {/* 3-tier Avatar: WhatsApp 1:1 photo -> School App photo -> Normal CRM initials */}
      <ConversationAvatar
        conversationId={directConversationId || student.studentId}
        src={resolvedWaSrc}
        fallbackSrc={resolvedAppSrc}
        name={primaryName}
        size="md"
      />

      {/* Middle + Right Metadata */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span
            dir="auto"
            className="text-[13.5px] font-medium leading-snug truncate"
            style={{ color: "var(--text-primary)" }}
          >
            {primaryName}
          </span>

          {isOpening ? (
            <Loader2
              className="w-3.5 h-3.5 animate-spin shrink-0"
              style={{ color: "var(--bg-banner)" }}
              aria-label="Opening chat"
            />
          ) : (
            primaryTrack && (
              <SessionProgressIndicator
                sessionNumber={primaryTrack.sessionNumber}
                sessionTotal={primaryTrack.sessionTotal}
                isOverdue={isOverdue}
                isPaidSettled={Boolean(primaryTrack.paidSettlement)}
                isFrozen={student.isFrozen}
                isPaused={student.isPaused}
                title={progressTitle}
              />
            )
          )}
        </div>

        <p
          dir="auto"
          className="text-[12px] leading-snug truncate mt-0.5"
          style={{ color: "var(--text-secondary)" }}
          title={subtitleText}
        >
          {subtitleText || student.branchLocation || "Assigned student"}
        </p>
      </div>
    </div>
  );
}

/**
 * Compact 2-tab Operation right sidebar for linked Instructor chats:
 * - Minimal single-row underline tab bar at the top (`Details` default | `Students N` + close).
 * - Minimal WhatsApp-style flat list of assigned students showing track-scoped
 *   `session_number1 / session_number2` and 1-click `Group` / `Inbox` navigation.
 */
export function OperationInstructorSidebar({
  instructorSummary,
  rosterState,
  activeTab,
  initialViewState,
  avatarByConversationId,
  crmNameByConversationId,
  openingStudentId,
  isReadOnly,
  onChangeTab,
  onSnapshotViewState,
  onRetryLoadRoster,
  onSelectStudent,
  onClosePanel,
  isDocked,
  detailsContent,
}: OperationInstructorSidebarProps) {
  const initialSanitized = sanitizeInstructorSidebarViewState(initialViewState);
  const [searchOpen, setSearchOpen] = useState(initialSanitized.searchOpen);
  const [searchQuery, setSearchQuery] = useState(initialSanitized.searchQuery);
  const [trackFilter, setTrackFilter] = useState<InstructorTrackFilter>(
    initialSanitized.trackFilter
  );
  const [showPausedSection, setShowPausedSection] = useState(
    initialSanitized.showPausedSection
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const studentsScrollRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(initialSanitized.scrollTop);
  const hasRestoredScrollRef = useRef<boolean>(false);

  const roster = rosterState.status === "idle" ? null : rosterState.data;
  const assignedCount =
    roster?.totalAssignedStudents ?? instructorSummary.assignedStudentsCount;

  const effectiveTrackFilter: InstructorTrackFilter =
    roster && trackFilter !== "all" && !roster.availableTracks.includes(trackFilter)
      ? "all"
      : trackFilter;

  const captureViewState = useCallback((): InstructorSidebarViewState => {
    const liveScrollTop = studentsScrollRef.current?.scrollTop ?? savedScrollTopRef.current;
    savedScrollTopRef.current = liveScrollTop;
    return sanitizeInstructorSidebarViewState({
      searchOpen,
      searchQuery,
      trackFilter: effectiveTrackFilter,
      showPausedSection,
      scrollTop: liveScrollTop,
    });
  }, [searchOpen, searchQuery, effectiveTrackFilter, showPausedSection]);

  const latestViewStateRef = useRef<InstructorSidebarViewState>(initialSanitized);
  const onSnapshotViewStateRef = useRef(onSnapshotViewState);
  useEffect(() => {
    onSnapshotViewStateRef.current = onSnapshotViewState;
  }, [onSnapshotViewState]);
  useEffect(() => {
    latestViewStateRef.current = sanitizeInstructorSidebarViewState({
      searchOpen,
      searchQuery,
      trackFilter: effectiveTrackFilter,
      showPausedSection,
      scrollTop: savedScrollTopRef.current,
    });
  }, [searchOpen, searchQuery, effectiveTrackFilter, showPausedSection]);
  useEffect(() => {
    return () => {
      onSnapshotViewStateRef.current?.(latestViewStateRef.current);
    };
  }, []);

  const handleClosePanel = useCallback(() => {
    if (activeTab === "students") {
      onSnapshotViewState?.(captureViewState());
    }
    onClosePanel();
  }, [activeTab, captureViewState, onSnapshotViewState, onClosePanel]);

  const handleTabChange = useCallback(
    (nextTab: InstructorSidebarTab) => {
      if (nextTab === activeTab) return;
      if (activeTab === "students") {
        const snapshot = captureViewState();
        onSnapshotViewState?.(snapshot);
        hasRestoredScrollRef.current = false;
      }
      onChangeTab(nextTab);
    },
    [activeTab, captureViewState, onSnapshotViewState, onChangeTab]
  );

  const handleRowSelectStudent = useCallback(
    (student: OperationInstructorRosterStudent) => {
      const snapshot = captureViewState();
      onSnapshotViewState?.(snapshot);
      onSelectStudent(student, snapshot);
    },
    [captureViewState, onSnapshotViewState, onSelectStudent]
  );

  // Restore saved scrollTop cleanly once the Students tab is visible and roster rows are mounted
  useLayoutEffect(() => {
    if (activeTab !== "students" || !roster || hasRestoredScrollRef.current) return;
    const targetScrollTop = savedScrollTopRef.current;
    hasRestoredScrollRef.current = true;
    if (targetScrollTop <= 0) return;

    const el = studentsScrollRef.current;
    if (!el) return;
    el.scrollTop = targetScrollTop;

    let rafId = 0;
    if (Math.abs(el.scrollTop - targetScrollTop) > 2 && typeof window !== "undefined") {
      rafId = window.requestAnimationFrame(() => {
        if (studentsScrollRef.current) {
          studentsScrollRef.current.scrollTop = targetScrollTop;
        }
      });
    }
    return () => {
      if (rafId && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [activeTab, roster]);

  const filteredActive = useMemo(
    () =>
      roster
        ? filterInstructorRosterStudents({
            students: roster.activeStudents,
            query: searchQuery,
            trackFilter: effectiveTrackFilter,
            statusFilter: "all",
            crmNameByConversationId,
          })
        : [],
    [roster, searchQuery, effectiveTrackFilter, crmNameByConversationId]
  );

  const filteredPausedOrFrozen = useMemo(
    () =>
      roster
        ? filterInstructorRosterStudents({
            students: roster.pausedOrFrozenStudents,
            query: searchQuery,
            trackFilter: effectiveTrackFilter,
            statusFilter: "all",
            crmNameByConversationId,
          })
        : [],
    [roster, searchQuery, effectiveTrackFilter, crmNameByConversationId]
  );

  const isFiltering = Boolean(searchQuery.trim()) || effectiveTrackFilter !== "all";
  const shouldExpandPaused =
    showPausedSection ||
    isFiltering ||
    (roster !== null && roster.activeCount === 0 && roster.pausedOrFrozenCount > 0);

  const resolveStudentDirectWaAvatar = (
    student: OperationInstructorRosterStudent
  ): string | null => {
    if (student.directConversationId && avatarByConversationId[student.directConversationId]) {
      return avatarByConversationId[student.directConversationId] ?? null;
    }
    return null;
  };

  return (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-panel)", color: "var(--text-primary)" }}
    >
      {/* Ultra-Compact Top Underline Tab Bar (single row, minimal vertical footprint) */}
      <div
        className="h-[42px] px-3 flex items-center justify-between gap-2 shrink-0 border-b"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
        }}
      >
        <div
          role="tablist"
          aria-label="Sidebar views"
          className="flex items-stretch h-full gap-1 min-w-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "details"}
            onClick={() => handleTabChange("details")}
            className="relative px-2.5 h-full inline-flex items-center text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{
              color: activeTab === "details" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            <span>Details</span>
            {activeTab === "details" && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-1.5 h-[2px] rounded-full"
                style={{ background: "var(--bg-banner)" }}
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "students"}
            onClick={() => handleTabChange("students")}
            className="relative px-2.5 h-full inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{
              color: activeTab === "students" ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            <span>Students</span>
            <span className="text-[12px] font-bold tabular-nums leading-none">
              {assignedCount}
            </span>
            {activeTab === "students" && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-1.5 h-[2px] rounded-full"
                style={{ background: "var(--bg-banner)" }}
              />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleClosePanel}
          aria-label={isDocked ? "Collapse sidebar" : "Close sidebar"}
          title={isDocked ? "Collapse sidebar" : "Close sidebar"}
          className="min-w-[36px] min-h-[36px] md:min-w-[28px] md:min-h-[28px] flex items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] shrink-0"
          style={{ color: "var(--text-secondary)" }}
        >
          {isDocked ? <PanelRightClose className="w-4 h-4" /> : <X className="w-4 h-4" />}
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === "details" ? (
        <div role="tabpanel" className="flex-1 min-h-0 overflow-y-auto p-5">
          {detailsContent}
        </div>
      ) : (
        <div
          ref={studentsScrollRef}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            savedScrollTopRef.current = top;
            latestViewStateRef.current = {
              ...latestViewStateRef.current,
              scrollTop: Math.round(top),
            };
          }}
          role="tabpanel"
          className="flex-1 min-h-0 overflow-y-auto"
          style={{ background: "var(--bg-card)" }}
        >
          {/* Minimal Header Strip matching GroupInfoPanel ("N students" + Search icon toggle) */}
          {roster && roster.totalAssignedStudents > 0 && (
            <div>
              <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  {roster.totalAssignedStudents}{" "}
                  {roster.totalAssignedStudents === 1 ? "student" : "students"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen((prev) => {
                      const next = !prev;
                      if (!next) setSearchQuery("");
                      else setTimeout(() => searchInputRef.current?.focus(), 20);
                      return next;
                    });
                  }}
                  aria-label="Search assigned students"
                  title="Search students"
                  className="p-1.5 -me-1.5 rounded-full hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    color: searchOpen || searchQuery ? "var(--bg-banner)" : "var(--text-secondary)",
                  }}
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>

              {(searchOpen || searchQuery.length > 0) && (
                <div className="px-4 pb-2.5">
                  <div
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg border"
                    style={{
                      background: "var(--bg-input)",
                      borderColor: "var(--border-input)",
                    }}
                  >
                    <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search students..."
                      aria-label="Search assigned students"
                      className="flex-1 min-w-0 bg-transparent text-base sm:text-[13px] outline-none placeholder:text-[var(--text-muted)]"
                      style={{ color: "var(--text-primary)" }}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear search"
                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Subtle track filter pills only when this instructor teaches 2+ tracks */}
              {roster.availableTracks.length > 1 && (
                <div className="px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(["all", ...roster.availableTracks] as InstructorTrackFilter[]).map((key) => {
                    const selected = effectiveTrackFilter === key;
                    const count =
                      key === "all" ? roster.totalAssignedStudents : roster.trackCounts[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setTrackFilter(key)}
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 shrink-0 whitespace-nowrap border transition-colors cursor-pointer"
                        style={
                          selected
                            ? {
                                background: "var(--bg-selected)",
                                borderColor: "var(--label-blue-border)",
                                color: "var(--bg-banner)",
                              }
                            : {
                                background: "transparent",
                                borderColor: "var(--border-main)",
                                color: "var(--text-secondary)",
                              }
                        }
                      >
                        <span>{TRACK_FILTER_LABELS[key]}</span>
                        <span className="text-[10px] opacity-80 tabular-nums">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* List Body */}
          {rosterState.status === "loading" && !roster ? (
            <div className="divide-y" aria-busy="true" aria-label="Loading assigned students">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="px-4 py-2.5 flex items-center gap-3 animate-pulse">
                  <div
                    className="w-10 h-10 rounded-full shrink-0"
                    style={{ background: "var(--bg-pill)" }}
                  />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="h-3.5 w-32 rounded" style={{ background: "var(--bg-pill)" }} />
                    <div className="h-2.5 w-24 rounded" style={{ background: "var(--bg-pill)" }} />
                  </div>
                </div>
              ))}
            </div>
          ) : rosterState.status === "error" && !roster ? (
            <div className="px-4 py-8 text-center space-y-2">
              <AlertCircle className="w-5 h-5 mx-auto" style={{ color: "var(--label-red-dot)" }} />
              <p className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
                Could not load assigned students.
              </p>
              <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                {rosterState.error}
              </p>
              <button
                type="button"
                onClick={onRetryLoadRoster}
                className="min-h-[34px] px-3 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: "var(--bg-selected)", color: "var(--bg-banner)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : !roster || roster.totalAssignedStudents === 0 ? (
            <div className="px-4 py-8 text-center space-y-1">
              <p className="text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
                No assigned students
              </p>
              <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                Students assigned in the School App appear here automatically.
              </p>
            </div>
          ) : filteredActive.length === 0 && filteredPausedOrFrozen.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-2">
              <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
                No students match your filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setTrackFilter("all");
                }}
                className="text-[12px] font-semibold cursor-pointer hover:underline"
                style={{ color: "var(--bg-banner)" }}
              >
                Reset filter
              </button>
            </div>
          ) : (
            <>
              <div
                className="divide-y border-t"
                style={{ borderColor: "var(--border-main)" }}
              >
                {filteredActive.map((student) => (
                  <StudentRosterRow
                    key={student.studentId}
                    student={student}
                    whatsappAvatarUrl={resolveStudentDirectWaAvatar(student)}
                    crmNameByConversationId={crmNameByConversationId}
                    isOpening={openingStudentId === student.studentId}
                    isReadOnly={isReadOnly}
                    onSelectStudent={handleRowSelectStudent}
                  />
                ))}
              </div>

              {filteredPausedOrFrozen.length > 0 && (
                <>
                  <div className="h-2" style={{ background: "var(--bg-page)" }} />
                  <div
                    className="border-t"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowPausedSection((prev) => !prev)}
                      aria-expanded={shouldExpandPaused}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-[12.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {shouldExpandPaused ? (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        )}
                        <span>Paused &amp; frozen</span>
                      </span>
                      <span className="tabular-nums">{filteredPausedOrFrozen.length}</span>
                    </button>

                    {shouldExpandPaused && (
                      <div
                        className="divide-y border-t"
                        style={{ borderColor: "var(--border-main)" }}
                      >
                        {filteredPausedOrFrozen.map((student) => (
                          <StudentRosterRow
                            key={student.studentId}
                            student={student}
                            whatsappAvatarUrl={resolveStudentDirectWaAvatar(student)}
                            crmNameByConversationId={crmNameByConversationId}
                            isOpening={openingStudentId === student.studentId}
                            isReadOnly={isReadOnly}
                            onSelectStudent={handleRowSelectStudent}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
