"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback, useSyncExternalStore, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquare, Trash2, AlertTriangle, Calendar, CheckCircle2, Clock, X, ChevronLeft, ChevronRight, ArrowLeft } from "lucide-react";
import { useCRM } from "../context/CRMContext";
import { useAuth, isDirectorOrChairmanRole, isAdmissionRole } from "../components/AuthProvider";
import { formatLastMessageTime } from "../utils/time";
import { useBranches } from "../lib/branches";
import { BranchSelect } from "../components/BranchSelect";
import { ConversationChatView } from "../components/ConversationChatView";
import { ConversationDetailsSidebar } from "../components/ConversationDetailsSidebar";
import { WebsiteLeadFormFields } from "../components/WebsiteLeadDetails";
import LeadCashInSection from "../components/LeadCashInSection";
import { LostReasonPanel } from "../components/PipelineStageSection";
import LostReasonModal from "../components/LostReasonModal";
import { PipelineFilterBar } from "../components/PipelineFilters";
import { PipelineTableView } from "../components/PipelineTableView";
import { formatLostReasonDisplay, getLostReasonLabel } from "../utils/lostReasons";
import { formatLeadSource, simplifyMetaLabel } from "../utils/leadSource";
import { getCreatedTime } from "../utils/teamMetrics";
import {
  DEFAULT_PIPELINE_TABLE_SORT,
  DEFAULT_PIPELINE_TIME_FILTER,
  PIPELINE_STAGE_LIST,
  countActivePipelineFilters,
  evaluatePipelineFilters,
  getNextTableSort,
  sortPipelineTableLeads,
  type PipelineStage,
  type PipelineTableSort,
  type PipelineTableSortField,
  type PipelineTimeFilter,
} from "../utils/pipelineFilters";
import { Conversation } from "../context/CRMContext";
import { getTeamReturnBannerInfo, navigateBackToTeamActivities } from "../utils/teamAuditNav";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { useMobileKeyboardViewport } from "../hooks/useMobileKeyboardViewport";
import {
  buildAuditionBookingPatch,
  buildBookingModalDefaults,
  extractExplicitAuditionTime,
  getAuditionTimeSelectOptions,
  syncAuditionSlotCacheOnUpdate,
} from "../utils/auditionSchedule";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCorners,
  pointerWithin,
  rectIntersection,
  CollisionDetection,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
  useDroppable,
  useDraggable,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";

// ─── Types ──────────────────────────────────────────────────────────────────

type Stage = PipelineStage;

type Lead = {
  id: string;
  name: string;
  campaign: string;
  campaignKey: string;
  campaignLabel: string;
  campaignFull: string;
  sourceDisplay: string;
  sourceChannel: string;
  date: string;
  stage: Stage;
  lostReason?: string;
  lostReasonNote?: string;
  phone?: string;
  agent: string;
  channel?: string;
  rawCreatedAt: number;
  lastMessageAt?: number;
};

const STAGES: Stage[] = [...PIPELINE_STAGE_LIST];
const STAGES_SET = new Set<string>(STAGES);

// How many cards to render initially per column
const INITIAL_VISIBLE_COUNT = 30;
const TABLE_PAGE_SIZE = 50;

// Shared singleton formatter — avoids allocating Intl.DateTimeFormat per lead
const RECEIVED_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatPipelineDate(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return "—";
  return RECEIVED_DATE_FORMATTER.format(new Date(ts));
}

function buildLeadFromConversation(c: Conversation, stageOverride?: Stage): Lead {
  const formattedSource = formatLeadSource(c.source);
  const campaignKey = formattedSource.campaign || "Direct";
  const campaignLabel = formattedSource.isUnresolvedId
    ? `Campaign #${campaignKey}`
    : campaignKey === "Direct" || campaignKey === "Organic / Direct"
      ? campaignKey
      : simplifyMetaLabel(campaignKey) || campaignKey;
  const campaignFull = formattedSource.isUnresolvedId
    ? `Campaign #${campaignKey}`
    : campaignKey;
  const rawCreatedAt = getCreatedTime(c);
  const channel = c.channel || (typeof c.source === "object" ? "Meta" : "Direct");
  const sourceChannel = channel || (campaignKey !== "Direct" ? "Meta" : "Direct");
  const resolvedStage =
    stageOverride ||
    ((c.pipeline && c.pipeline !== "direct" ? c.pipeline : "New") as Stage);

  return {
    id: c.id,
    name: c.name,
    campaign: campaignFull,
    campaignKey,
    campaignLabel,
    campaignFull,
    sourceDisplay: formattedSource.display,
    sourceChannel,
    date: formatPipelineDate(rawCreatedAt),
    rawCreatedAt,
    stage: resolvedStage,
    lostReason: c.lostReason || "",
    lostReasonNote: c.lostReasonNote || "",
    phone: c.phone,
    agent: c.agent || "Unassigned",
    channel,
    lastMessageAt:
      c.lastMessageAt ||
      (c.updatedAt ? new Date(c.updatedAt).getTime() : undefined) ||
      (rawCreatedAt || undefined),
  };
}

// ─── "Move to" Popover (Fixed viewport-clamped positioning so it never clips) ─

const MoveToPopover = React.memo(function MoveToPopover({
  currentStage,
  anchorRect,
  onMove,
  onClose,
}: {
  currentStage: Stage;
  anchorRect: { top: number; bottom: number; right: number; left: number };
  onMove: (stage: Stage) => void;
  onClose: () => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = (e: Event) => {
      if (popoverRef.current && popoverRef.current.contains(e.target as Node)) {
        return;
      }
      onClose();
    };
    const handleResize = () => onClose();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", handler, true);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("pointerdown", handler, true);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose]);

  const menuWidth = 184;
  const estimatedHeight = 396;
  const vw = typeof window !== "undefined" ? window.visualViewport?.width ?? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.visualViewport?.height ?? window.innerHeight : 768;

  const left = Math.max(8, Math.min(anchorRect.right - menuWidth, vw - menuWidth - 8));
  const spaceBelow = vh - anchorRect.bottom - 12;
  const spaceAbove = anchorRect.top - 12;
  const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
  const maxHeight = Math.max(180, Math.min(estimatedHeight, openUpward ? spaceAbove - 4 : spaceBelow - 4));
  const top = openUpward
    ? Math.max(8, anchorRect.top - maxHeight - 4)
    : anchorRect.bottom + 4;

  return (
    <div
      ref={popoverRef}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        top: `${top}px`,
        left: `${left}px`,
        width: `${menuWidth}px`,
        maxHeight: `${maxHeight}px`,
        overflowY: "auto",
        zIndex: 200,
        background: "var(--bg-card)",
        border: "1px solid var(--border-main)",
        borderRadius: "10px",
        boxShadow: "0 8px 28px rgba(0,0,0,0.14)",
      }}
    >
      <div
        style={{
          padding: "7px 12px",
          borderBottom: "1px solid var(--border-main)",
        }}
      >
        <span
          style={{
            fontSize: "10px",
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "var(--text-muted)",
          }}
        >
          Move to stage
        </span>
      </div>
      {STAGES.map((stage) => {
        const isCurrent = stage === currentStage;
        return (
          <button
            key={stage}
            type="button"
            disabled={isCurrent}
            onClick={(e) => {
              e.stopPropagation();
              onMove(stage);
              onClose();
            }}
            className="w-full flex items-center justify-between px-3 py-2 text-left text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              border: "none",
              background: isCurrent ? "var(--bg-selected)" : "transparent",
              cursor: isCurrent ? "default" : "pointer",
              fontWeight: isCurrent ? 600 : 500,
              color: isCurrent ? "#0066FF" : "var(--text-primary)",
            }}
          >
            <span>{stage}</span>
            {isCurrent && (
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: 600,
                  color: "#0066FF",
                }}
              >
                Current
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});

// ─── Column Drop Zone ───────────────────────────────────────────────────────

const ColumnDropZone = React.memo(function ColumnDropZone() {
  return (
    <div
      style={{
        height: "44px",
        borderRadius: "10px",
        border: "1.5px dashed #0066FF",
        background: "var(--bg-selected)",
        opacity: 0.65,
        flexShrink: 0,
      }}
    />
  );
});

// ─── Lead Card (Clean neutral styling + quick Move menu on all devices) ─────

const LeadCard = React.memo(function LeadCard({
  lead,
  isDragging,
  isHighlighted,
  onSelectLead,
  onMoveLead,
  isReadOnly,
}: {
  lead: Lead;
  isDragging?: boolean;
  isHighlighted?: boolean;
  onSelectLead?: (id: string) => void;
  onMoveLead?: (id: string, stage: Stage) => void;
  isReadOnly?: boolean;
}) {
  const [anchorRect, setAnchorRect] = useState<{
    top: number;
    bottom: number;
    right: number;
    left: number;
  } | null>(null);

  const handleCardClick = useCallback(() => {
    onSelectLead?.(lead.id);
  }, [onSelectLead, lead.id]);

  const handleMoveToStage = useCallback(
    (targetStage: Stage) => {
      onMoveLead?.(lead.id, targetStage);
    },
    [onMoveLead, lead.id]
  );

  const handleMoveClick = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setAnchorRect((prev) =>
      prev
        ? null
        : {
            top: rect.top,
            bottom: rect.bottom,
            right: rect.right,
            left: rect.left,
          }
    );
  }, []);

  const handleClosePopover = useCallback(() => setAnchorRect(null), []);

  return (
    <div
      data-lead-id={!isDragging ? lead.id : undefined}
      onClick={onSelectLead ? handleCardClick : undefined}
      className={`group rounded-xl px-3 py-2.5 transition-shadow select-none relative ${
        isDragging
          ? "shadow-xl opacity-95 scale-[1.02] cursor-grabbing"
          : "hover:shadow-md cursor-pointer"
      }`}
      style={{
        background: isHighlighted ? "var(--bg-selected)" : "var(--bg-card)",
        border: isDragging || isHighlighted ? "1.5px solid #0066FF" : "1px solid var(--border-main)",
        boxShadow: isHighlighted
          ? "0 0 0 2px rgba(0, 102, 255, 0.25), 0 6px 18px rgba(0, 102, 255, 0.16)"
          : "var(--shadow-card)",
      }}
    >
      <div className="flex items-start justify-between gap-1.5">
        <p
          className="text-[13px] font-bold leading-snug truncate flex-1 min-w-0"
          style={{ color: "var(--text-primary)" }}
          title={lead.name}
        >
          {lead.name}
        </p>
        {!isReadOnly && onMoveLead && !isDragging && (
          <button
            type="button"
            onClick={handleMoveClick}
            onPointerDown={(e) => e.stopPropagation()}
            title="Move to stage"
            aria-label={`Move ${lead.name} to another stage`}
            className="shrink-0 inline-flex items-center gap-0.5 px-2 py-1 sm:px-1.5 sm:py-0.5 rounded text-[11px] sm:text-[10px] font-semibold transition-opacity opacity-80 sm:opacity-0 sm:group-hover:opacity-100 touch-visible focus:opacity-100 cursor-pointer"
            style={{
              background: "var(--bg-pill)",
              border: "1px solid var(--border-input)",
              color: "var(--text-secondary)",
            }}
          >
            <span>Move</span>
          </button>
        )}
      </div>
      <p
        className="text-[11px] mt-0.5 leading-snug truncate"
        style={{ color: "var(--text-secondary)" }}
        title={lead.sourceDisplay || lead.campaignFull}
      >
        {lead.campaignLabel}
      </p>
      {lead.stage === "Lost" && lead.lostReason && (
        <p
          className="text-[10px] mt-1 font-medium truncate"
          style={{ color: "var(--label-red-text)" }}
          title={formatLostReasonDisplay(lead.lostReason, lead.lostReasonNote)}
        >
          {getLostReasonLabel(lead.lostReason)}
        </p>
      )}
      <div className="flex items-center justify-between mt-2 gap-1.5">
        <span
          className="text-[10px] truncate"
          style={{ color: "var(--text-muted)" }}
        >
          {lead.date.split(",")[0]}
        </span>
        {lead.lastMessageAt && (
          <span
            className="text-[10px] shrink-0 font-medium"
            style={{ color: "var(--text-muted)" }}
            title="Last message sent"
          >
            {formatLastMessageTime(lead.lastMessageAt)}
          </span>
        )}
      </div>

      {anchorRect && onMoveLead && (
        <MoveToPopover
          currentStage={lead.stage}
          anchorRect={anchorRect}
          onMove={handleMoveToStage}
          onClose={handleClosePopover}
        />
      )}
    </div>
  );
});

const DraggableLeadCard = React.memo(function DraggableLeadCard({
  lead,
  isHighlighted,
  onSelectLead,
  onMoveLead,
  isReadOnly,
}: {
  lead: Lead;
  isHighlighted?: boolean;
  onSelectLead: (id: string) => void;
  onMoveLead: (id: string, stage: Stage) => void;
  isReadOnly?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: lead.id,
      disabled: isReadOnly,
      data: { stage: lead.stage },
    });

  const style: React.CSSProperties = {
    transform: transform ? CSS.Translate.toString(transform) : undefined,
    cursor: isReadOnly ? "default" : isDragging ? "grabbing" : "grab",
    WebkitUserSelect: "none",
    userSelect: "none",
  };

  if (isDragging) {
    return (
      <div ref={setNodeRef} style={{ height: "68px" }} {...attributes} {...listeners}>
        <div
          style={{
            height: "100%",
            borderRadius: "12px",
            border: "1.5px dashed var(--border-input)",
            background: "var(--bg-pill)",
            opacity: 0.45,
          }}
        />
      </div>
    );
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <LeadCard
        lead={lead}
        isHighlighted={isHighlighted}
        onSelectLead={onSelectLead}
        onMoveLead={onMoveLead}
        isReadOnly={isReadOnly}
      />
    </div>
  );
});

// ─── Unified Responsive Column (Pinned Header + Independent Vertical Scroll) ─

const Column = React.memo(function Column({
  stage,
  leads,
  visibleLimit,
  isTargetColumn,
  highlightedLeadId,
  onSelectLead,
  onMoveLead,
  onShowMore,
  isReadOnly,
}: {
  stage: Stage;
  leads: Lead[];
  visibleLimit: number;
  isTargetColumn: boolean;
  highlightedLeadId?: string | null;
  onSelectLead: (id: string) => void;
  onMoveLead: (id: string, stage: Stage) => void;
  onShowMore: (stage: Stage) => void;
  isReadOnly?: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: stage });
  const visibleLeads = useMemo(
    () => (leads.length > visibleLimit ? leads.slice(0, visibleLimit) : leads),
    [leads, visibleLimit]
  );
  const totalCount = leads.length;
  const hasMore = visibleLeads.length < totalCount;
  const handleShowMoreClick = useCallback(() => {
    onShowMore(stage);
  }, [onShowMore, stage]);

  return (
    <div
      ref={setNodeRef}
      className="flex flex-col h-full shrink-0 snap-start w-[78vw] max-w-[264px] sm:w-[216px] md:w-[204px] xl:min-w-[186px] 2xl:min-w-[174px] xl:w-auto xl:flex-1"
    >
      <div
        className="flex flex-col flex-1 rounded-2xl overflow-hidden h-full max-h-full"
        style={{
          background: isTargetColumn ? "var(--bg-column-hover, var(--bg-column))" : "var(--bg-column)",
          border: isTargetColumn ? "1.5px solid #0066FF" : "1px solid transparent",
          transition: "background 120ms ease, border-color 120ms ease",
        }}
      >
        {/* Pinned neutral column header */}
        <div className="flex items-center justify-between px-3 pt-3.5 pb-2.5 shrink-0 select-none">
          <span
            className="text-[13px] font-bold leading-tight truncate mr-1.5"
            style={{ color: "var(--text-primary)" }}
            title={stage}
          >
            {stage}
          </span>
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
            style={{
              background: "var(--bg-card)",
              color: "var(--text-secondary)",
            }}
          >
            {totalCount}
          </span>
        </div>

        {/* Independent vertical card scroll inside each column */}
        <div
          className="flex flex-col gap-2 flex-1 min-h-0 px-2 pb-3 overflow-y-auto overflow-x-hidden mobile-dock-pad"
          style={{ WebkitOverflowScrolling: "touch", overscrollBehaviorY: "contain" }}
        >
          {visibleLeads.map((lead) => (
            <DraggableLeadCard
              key={lead.id}
              lead={lead}
              isHighlighted={highlightedLeadId === lead.id}
              onSelectLead={onSelectLead}
              onMoveLead={onMoveLead}
              isReadOnly={isReadOnly}
            />
          ))}

          {isTargetColumn && <ColumnDropZone />}

          {hasMore && (
            <button
              onClick={handleShowMoreClick}
              className="text-[11px] font-semibold py-1.5 rounded-lg transition-colors shrink-0"
              style={{
                background: "var(--bg-pill)",
                color: "#0066FF",
                border: "1px solid var(--border-input)",
              }}
            >
              + More ({totalCount - visibleLeads.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

// ─── Main Page ───────────────────────────────────────────────────────────────

const subscribeNoop = () => () => {};

function PipelinePageInner() {
  const { admissionsConversations: conversations, patchConversation, addConversationCash, voidConversationCash, openChat, setPollPaused, assignableAgents } = useCRM();
  const { isReadOnly, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlLeadId = searchParams.get("id");
  const fromSource = searchParams.get("from");
  const isChairman = isDirectorOrChairmanRole(user?.role);
  const isAdmission = isAdmissionRole(user?.role);
  const userClean = (user?.name || "").trim().toLowerCase();

  const [view, setView] = useState<"pipeline" | "table">("pipeline");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [panelLeadId, setPanelLeadId] = useState<string | null>(() => urlLeadId || null);
  const [highlightedLeadId, setHighlightedLeadId] = useState<string | null>(() => urlLeadId || null);
  const returnLabel = useSyncExternalStore(
    subscribeNoop,
    () => (fromSource === "team-performance" ? getTeamReturnBannerInfo().label : "Back to Funnel Audit"),
    () => "Back to Funnel Audit"
  );
  const handledDeepLinkRef = useRef<string | null>(null);
  const [panelTab, setPanelTab] = useState<"details" | "chat">("details");
  const [showChatDetails, setShowChatDetails] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // Audition booking modal state
  const [showAuditionModal, setShowAuditionModal] = useState(false);
  const [auditionDate, setAuditionDate] = useState("");
  const [auditionTime, setAuditionTime] = useState("05:00 PM");
  const [auditionNotes, setAuditionNotes] = useState("");
  const [auditionBranch, setAuditionBranch] = useState("");
  const { branchGroups } = useBranches();
  const [isBookingAudition, setIsBookingAudition] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [pendingLostModalLead, setPendingLostModalLead] = useState<{ id: string; name: string } | null>(null);
  const [isPanelLostTransition, setIsPanelLostTransition] = useState(false);

  const handleOpenPanel = useCallback((leadId: string, tab: "details" | "chat" = "details") => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setPanelLeadId(leadId);
    setPanelTab(tab);
    setShowChatDetails(false);
    setIsClosing(false);
    setIsPanelLostTransition(false);
  }, []);

  const handleClosePanel = useCallback(() => {
    if (!panelLeadId || isClosing) return;
    setIsClosing(true);
    setShowChatDetails(false);
    setShowDeleteConfirm(false);
    setIsPanelLostTransition(false);
    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    closeTimeoutRef.current = setTimeout(() => {
      setPanelLeadId(null);
      setIsClosing(false);
      setPanelTab("details");
      setShowChatDetails(false);
    }, 240);
  }, [panelLeadId, isClosing]);

  const handlePanelAnimationEnd = useCallback((e: React.AnimationEvent) => {
    if (e.target === panelRef.current && isClosing) {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
        closeTimeoutRef.current = null;
      }
      setPanelLeadId(null);
      setIsClosing(false);
      setPanelTab("details");
      setShowChatDetails(false);
      setShowDeleteConfirm(false);
    }
  }, [isClosing]);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };
  }, []);

  // Periodic refresh every 30s to keep relative timestamps live on Kanban cards
  const [, setTimeTick] = useState(0);
  useEffect(() => {
    if (view !== "pipeline") return;
    const timer = setInterval(() => setTimeTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, [view]);
  // Instant synchronous stage overrides for immediate 0ms UI drop feedback
  const [stageOverrides, setStageOverrides] = useState<Record<string, Stage | "direct">>({});
  const [filterAgent, setFilterAgent] = useState("Everyone");
  const [filterCampaigns, setFilterCampaigns] = useState<string[]>([]);
  const [filterTime, setFilterTime] = useState<PipelineTimeFilter>(DEFAULT_PIPELINE_TIME_FILTER);
  const [filterStages, setFilterStages] = useState<Stage[]>([]);
  const [filterSource, setFilterSource] = useState("All sources");
  const [tableSort, setTableSort] = useState<PipelineTableSort>(DEFAULT_PIPELINE_TABLE_SORT);
  const [tablePage, setTablePage] = useState(1);
  const [hiddenStages, setHiddenStages] = useState<Set<Stage>>(new Set());
  // Track how many cards are visible per stage (for "show more" pagination)
  const [visibleCounts, setVisibleCounts] = useState<Record<Stage, number>>(() => {
    const initial: Record<string, number> = {};
    STAGES.forEach(s => { initial[s] = INITIAL_VISIBLE_COUNT; });
    return initial as Record<Stage, number>;
  });

  // Reconcile and clear stage overrides once conversations reflect the updated stage
  useEffect(() => {
    setStageOverrides((prev) => {
      let hasChanges = false;
      const next = { ...prev };
      for (const [id, stage] of Object.entries(prev)) {
        const conv = conversations.find((c) => c.id === id);
        if (conv && conv.pipeline === stage) {
          delete next[id];
          hasChanges = true;
        }
      }
      return hasChanges ? next : prev;
    });
  }, [conversations]);

  // Two-stage memoization: format dates & Meta campaign metadata once per conversations update,
  // then apply optimistic drag/stage overrides without re-formatting every lead.
  const baseLeads: Lead[] = useMemo(() => {
    const list: Lead[] = [];
    for (let i = 0; i < conversations.length; i += 1) {
      const c = conversations[i];
      if (c.pipeline === "direct") continue;
      list.push(buildLeadFromConversation(c));
    }
    return list;
  }, [conversations]);

  const leads: Lead[] = useMemo(() => {
    const overrideKeys = Object.keys(stageOverrides);
    if (overrideKeys.length === 0) return baseLeads;

    const list: Lead[] = [];
    for (let i = 0; i < baseLeads.length; i += 1) {
      const lead = baseLeads[i];
      const override = stageOverrides[lead.id];
      if (override === "direct") continue;
      if (override && override !== lead.stage) {
        list.push({ ...lead, stage: override });
      } else {
        list.push(lead);
      }
    }
    return list;
  }, [baseLeads, stageOverrides]);

  const assignableAgentNames = useMemo(
    () => assignableAgents.map((a) => a.name),
    [assignableAgents]
  );

  const filterState = useMemo(
    () => ({
      time: filterTime,
      campaigns: filterCampaigns,
      stages: filterStages,
      agent: filterAgent,
      source: filterSource,
    }),
    [filterTime, filterCampaigns, filterStages, filterAgent, filterSource]
  );

  // Single-pass O(N) filtering + faceted counts for both Pipeline board & Table view
  const filterEval = useMemo(
    () =>
      evaluatePipelineFilters(leads, filterState, {
        assignableAgentNames,
        applyStageFilterToFacets: view === "table",
      }),
    [leads, filterState, assignableAgentNames, view]
  );

  const sortedTableLeads = useMemo(
    () => sortPipelineTableLeads(filterEval.tableLeads, tableSort),
    [filterEval.tableLeads, tableSort]
  );

  const groupedLeads = filterEval.groupedByStage;
  const activeLeadsCount =
    view === "table" ? filterEval.tableLeads.length : filterEval.boardLeads.length;
  const hasActiveFilters =
    countActivePipelineFilters(filterState, view === "table") > 0;

  const handleTimeChange = useCallback((next: PipelineTimeFilter) => {
    setFilterTime(next);
    setTablePage(1);
  }, []);

  const handleCampaignsChange = useCallback((next: string[]) => {
    setFilterCampaigns(next);
    setTablePage(1);
  }, []);

  const handleStagesChange = useCallback((next: Stage[]) => {
    setFilterStages(next);
    setTablePage(1);
  }, []);

  const handleAgentChange = useCallback((next: string) => {
    setFilterAgent(next);
    setTablePage(1);
  }, []);

  const handleSourceChange = useCallback((next: string) => {
    setFilterSource(next);
    setTablePage(1);
  }, []);

  const handleToggleSort = useCallback(
    (field: Exclude<PipelineTableSortField, "default">) => {
      setTableSort((prev) => getNextTableSort(prev, field));
      setTablePage(1);
    },
    []
  );

  const clearFilters = useCallback(() => {
    setFilterTime(DEFAULT_PIPELINE_TIME_FILTER);
    setFilterCampaigns([]);
    setFilterStages([]);
    setFilterAgent("Everyone");
    setFilterSource("All sources");
    setTablePage(1);
  }, []);

  // Dedicated collision detection strategy: pointer-first with rect intersection fallback
  const collisionDetectionStrategy: CollisionDetection = useCallback((args) => {
    // 1. Direct pointer collision with a column or card
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    // 2. Intersecting bounding rectangles
    const rectCollisions = rectIntersection(args);
    if (rectCollisions.length > 0) {
      return rectCollisions;
    }
    // 3. Fallback to closestCorners
    return closestCorners(args);
  }, []);

  // Mouse + Touch sensors: 6px drag on desktop mouse, 200ms press-and-hold on touch
  // so normal scrolling and horizontal swiping on phones/tablets are never hijacked.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } })
  );

  const leadById = useMemo(() => {
    const map = new Map<string, Lead>();
    for (let i = 0; i < leads.length; i += 1) {
      map.set(leads[i].id, leads[i]);
    }
    return map;
  }, [leads]);

  const activeLead = useMemo(
    () => (activeId ? leadById.get(activeId) ?? null : null),
    [activeId, leadById]
  );
  const panelLead = useMemo(() => {
    if (!panelLeadId) return null;
    const found = leadById.get(panelLeadId);
    if (found) return found;
    const conv = conversations.find((c) => c.id === panelLeadId);
    if (!conv) return null;
    return buildLeadFromConversation(conv);
  }, [panelLeadId, leadById, conversations]);

  useEffect(() => {
    if (!urlLeadId) {
      handledDeepLinkRef.current = null;
      return;
    }
    if (conversations.length === 0 || handledDeepLinkRef.current === urlLeadId) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || handledDeepLinkRef.current === urlLeadId) return;
      handledDeepLinkRef.current = urlLeadId;

      setPanelLeadId(urlLeadId);
      setPanelTab("details");
      setShowChatDetails(false);
      setIsClosing(false);
      setHighlightedLeadId(urlLeadId);

      const targetLead = leads.find((l) => l.id === urlLeadId);
      if (targetLead) {
        if (hiddenStages.has(targetLead.stage)) {
          setHiddenStages((prev) => {
            const next = new Set(prev);
            next.delete(targetLead.stage);
            return next;
          });
        }
        const activeViewList =
          view === "table" ? sortedTableLeads : filterEval.boardLeads;
        const inFiltered = activeViewList.some((l) => l.id === urlLeadId);
        if (!inFiltered && hasActiveFilters) {
          setFilterTime(DEFAULT_PIPELINE_TIME_FILTER);
          setFilterCampaigns([]);
          setFilterStages([]);
          setFilterAgent("Everyone");
          setFilterSource("All sources");
        }
        if (view === "table") {
          const tableSource = inFiltered ? sortedTableLeads : leads;
          const idxInTable = tableSource.findIndex((l) => l.id === urlLeadId);
          if (idxInTable >= 0) {
            setTablePage(Math.floor(idxInTable / TABLE_PAGE_SIZE) + 1);
          }
        }
        const stageList = inFiltered
          ? groupedLeads[targetLead.stage]
          : leads.filter((l) => l.stage === targetLead.stage);
        const idxInStage = stageList.findIndex((l) => l.id === urlLeadId);
        if (idxInStage >= 0) {
          setVisibleCounts((prev) => {
            const curr = prev[targetLead.stage] || INITIAL_VISIBLE_COUNT;
            if (idxInStage < curr) return prev;
            return { ...prev, [targetLead.stage]: idxInStage + 5 };
          });
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    urlLeadId,
    conversations.length,
    leads,
    hiddenStages,
    view,
    sortedTableLeads,
    filterEval.boardLeads,
    hasActiveFilters,
    groupedLeads,
  ]);

  useEffect(() => {
    if (!highlightedLeadId) return;
    const cssEscape = typeof window !== "undefined" ? window.CSS?.escape : undefined;
    const esc = typeof cssEscape === "function"
      ? cssEscape(highlightedLeadId)
      : highlightedLeadId.replace(/["\\]/g, "\\$&");
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-lead-id="${esc}"]`) as HTMLElement | null;
      el?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    });
    const t = setTimeout(() => setHighlightedLeadId(null), 4500);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [highlightedLeadId, visibleCounts, view]);
  const panelConv = useMemo(() => panelLeadId ? conversations.find(c => c.id === panelLeadId) ?? null : null, [panelLeadId, conversations]);
  const effectiveConv = useMemo(() => {
    if (panelConv) return panelConv;
    if (!panelLead) return null;
    return {
      id: panelLead.id,
      name: panelLead.name,
      leadName: panelLead.name,
      phone: panelLead.phone,
      pipeline: panelLead.stage,
      agent: panelLead.agent,
      channel: "WA" as const,
      unreadCount: 0,
      messages: [],
    } as unknown as Conversation;
  }, [panelConv, panelLead]);

  // Pre-compute which column is the hover target in O(1) so React.memo skips non-targeted columns
  const targetColumnInfo = useMemo(() => {
    if (!activeLead || !overId) return { targetStage: null as Stage | null };
    const overStage = STAGES_SET.has(overId) ? (overId as Stage) : undefined;
    const overLead = overStage ? undefined : leadById.get(overId);
    const targetStage: Stage | null = overStage ?? overLead?.stage ?? null;
    if (!targetStage || targetStage === activeLead.stage) return { targetStage: null };
    return { targetStage };
  }, [activeLead, overId, leadById]);

  const visibleStages = useMemo(() => STAGES.filter(s => !hiddenStages.has(s)), [hiddenStages]);

  // Horizontal board scroll state & controls
  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = boardScrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    const el = boardScrollRef.current;
    if (!el) return;
    updateScrollIndicators();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScrollIndicators) : null;
    ro?.observe(el);
    window.addEventListener("resize", updateScrollIndicators);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateScrollIndicators);
    };
  }, [updateScrollIndicators, visibleStages.length, view]);

  const scrollBoard = useCallback((dir: "left" | "right") => {
    const el = boardScrollRef.current;
    if (!el) return;
    const step = Math.max(380, Math.round(el.clientWidth * 0.55));
    el.scrollBy({ left: dir === "left" ? -step : step, behavior: "smooth" });
  }, []);

  const toggleStage = useCallback((stage: Stage) => {
    setHiddenStages(prev => {
      const next = new Set(prev);
      if (next.has(stage)) next.delete(stage);
      else next.add(stage);
      return next;
    });
  }, []);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string);
    setOverId(null);
    // Fix D: pause the 3s background poll for the entire drag gesture so it
    // cannot fire between dragEnd and the PATCH response arriving.
    setPollPaused(true);
  }, [setPollPaused]);

  // Guard setOverId to avoid continuous re-rendering when dragging across the same card/column
  const handleDragOver = useCallback((event: DragOverEvent) => {
    const nextOverId = event.over?.id ? String(event.over.id) : null;
    setOverId((prev) => (prev === nextOverId ? prev : nextOverId));
  }, []);

  const handleDragCancel = useCallback(() => {
    setActiveId(null);
    setOverId(null);
    // Resume polling 3s after cancel (gives any in-flight PATCH time to land)
    setTimeout(() => setPollPaused(false), 3000);
  }, [setPollPaused]);

  const handleSelectLeadDetails = useCallback(
    (id: string) => {
      handleOpenPanel(id, "details");
    },
    [handleOpenPanel]
  );

  // Move a lead to any stage (used by "Move to" popover and Stage dropdown) — instant 0ms optimistic UI with rollback
  const moveLeadToStage = useCallback((id: string, stage: Stage) => {
    if (isReadOnly) return;
    const currentLead = leadById.get(id);
    if (stage === "Lost" && currentLead?.stage !== "Lost") {
      setPendingLostModalLead({ id, name: currentLead?.name || "this lead" });
      return;
    }
    setStageOverrides((prev) => ({ ...prev, [id]: stage }));
    void patchConversation(id, { pipeline: stage }).then((res) => {
      if (res && res.ok === false) {
        setStageOverrides((prev) => {
          if (prev[id] !== stage) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    });
  }, [leadById, patchConversation, isReadOnly]);

  // Delete a lead from the pipeline only — preserves inbox conversation, messages & contact data
  const handleDeleteLeadFromPipeline = useCallback(async () => {
    if (!panelLead || isReadOnly || isDeleting) return;
    const targetId = panelLead.id;
    setIsDeleting(true);
    try {
      // 1. Instant 0ms optimistic removal from pipeline view
      setStageOverrides((prev) => ({ ...prev, [targetId]: "direct" }));
      // 2. Close confirmation modal & side panel immediately
      setShowDeleteConfirm(false);
      setPanelLeadId(null);
      setPanelTab("details");
      // 3. Persist pipeline removal to backend: setting pipeline to "direct"
      // removes it from the pipeline, but keeps conversation, contact and all messages intact
      await patchConversation(targetId, { pipeline: "direct" });
    } catch (err) {
      console.error("Failed to delete lead from pipeline:", err);
    } finally {
      setIsDeleting(false);
    }
  }, [panelLead, isReadOnly, isDeleting, patchConversation]);

  // Handle Escape key to dismiss modal or panel (defer to LostReasonModal when open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pendingLostModalLead) return;
        if (showAuditionModal) {
          setShowAuditionModal(false);
        } else if (showDeleteConfirm) {
          setShowDeleteConfirm(false);
        } else if (showChatDetails) {
          setShowChatDetails(false);
        } else if (panelLeadId) {
          handleClosePanel();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingLostModalLead, showAuditionModal, showDeleteConfirm, showChatDetails, panelLeadId, handleClosePanel]);

  // Mobile hardware/gesture Back stack for Pipeline overlays
  useMobileBackLayer({
    id: "pipeline-panel",
    active: Boolean(panelLeadId && !isClosing),
    onBack: handleClosePanel,
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "pipeline-panel-chat",
    active: Boolean(panelLeadId && !isClosing && panelTab === "chat"),
    onBack: () => {
      setPanelTab("details");
      setShowChatDetails(false);
    },
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "pipeline-chat-details",
    active: Boolean(panelLeadId && !isClosing && panelTab === "chat" && showChatDetails),
    onBack: () => setShowChatDetails(false),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "pipeline-audition-modal",
    active: Boolean(showAuditionModal && !isBookingAudition),
    onBack: () => setShowAuditionModal(false),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "pipeline-delete-confirm",
    active: Boolean(showDeleteConfirm && !isDeleting),
    onBack: () => setShowDeleteConfirm(false),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "pipeline-lost-modal",
    active: Boolean(pendingLostModalLead),
    onBack: () => setPendingLostModalLead(null),
    scope: "overlay",
  });

  const mobilePanelViewport = useMobileKeyboardViewport({
    enabled: Boolean(panelLeadId && !isClosing && panelTab === "chat"),
  });

  const handleOpenBookingModal = useCallback(() => {
    if (!panelLead) return;
    const defaults = buildBookingModalDefaults(
      panelConv || {
        id: panelLead.id,
      }
    );
    setAuditionDate(defaults.date);
    setAuditionTime(defaults.time);
    setAuditionNotes(defaults.notes);
    setAuditionBranch(defaults.branch);
    setBookingError(null);
    setShowAuditionModal(true);
  }, [panelLead, panelConv]);

  const handleConfirmBooking = useCallback(async () => {
    if (!panelLead || isReadOnly || isBookingAudition) return;
    setIsBookingAudition(true);
    setBookingError(null);
    try {
      const bookingPatch = buildAuditionBookingPatch(panelConv, {
        date: auditionDate,
        time: auditionTime,
        notes: auditionNotes,
        branch: auditionBranch,
      });
      const res = await patchConversation(panelLead.id, bookingPatch);
      if (!res.ok) {
        setBookingError(res.error || "Could not save audition schedule. Please try again.");
        return;
      }
      syncAuditionSlotCacheOnUpdate(panelLead.id, {
        auditionDate: bookingPatch.auditionDate,
        clearStatusOverride: true,
        clearClosedSlot: true,
      });
      setFollowUpDate(bookingPatch.followUpDate);
      setFollowUpNote(bookingPatch.followUpNote);
      setShowAuditionModal(false);
    } catch (err) {
      console.error("Failed to book audition:", err);
      setBookingError("Could not save audition schedule. Please try again.");
    } finally {
      setIsBookingAudition(false);
    }
  }, [panelLead, panelConv, isReadOnly, isBookingAudition, auditionDate, auditionTime, auditionNotes, auditionBranch, patchConversation]);

  // Follow-up states for side panel
  const [followUpNote, setFollowUpNote] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpSaved, setFollowUpSaved] = useState(false);

  // Sync inputs when selected lead changes
  useEffect(() => {
    if (panelConv) {
      setFollowUpNote(panelConv.followUpNote || "");
      setFollowUpDate(panelConv.followUpDate || "");
      setFollowUpSaved(false);
    }
  }, [panelConv?.id, panelConv?.followUpNote, panelConv?.followUpDate]);

  const handleSaveFollowUp = useCallback(async () => {
    if (!panelLead || isReadOnly) return;
    await patchConversation(panelLead.id, {
      followUpNote,
      followUpDate,
    });
    setFollowUpSaved(true);
    setTimeout(() => setFollowUpSaved(false), 2000);
  }, [panelLead, isReadOnly, followUpNote, followUpDate, patchConversation]);

  // "Show more" handler for a specific stage
  const handleShowMore = useCallback((stage: Stage) => {
    setVisibleCounts(prev => ({
      ...prev,
      [stage]: prev[stage] + INITIAL_VISIBLE_COUNT,
    }));
  }, []);

  // Drag end — instant synchronous UI transfer (0ms) + background DB persistence
  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    const effectiveOverId = over?.id ? String(over.id) : overId;

    setActiveId(null);
    setOverId(null);

    // Fix D: always resume polling 3s after drop so the PATCH has time to
    // land and the pendingPatch guard in fetchConversations can clear cleanly.
    setTimeout(() => setPollPaused(false), 3000);

    if (isReadOnly || !effectiveOverId) return;

    const activeLeadId = active.id as string;
    const overStage = STAGES_SET.has(effectiveOverId) ? (effectiveOverId as Stage) : undefined;
    const overLead = overStage ? undefined : leadById.get(effectiveOverId);
    const targetStage: Stage | undefined = overStage ?? overLead?.stage;

    if (targetStage) {
      const currentLead = leadById.get(activeLeadId);
      if (currentLead && currentLead.stage !== targetStage) {
        if (targetStage === "Lost") {
          setPendingLostModalLead({ id: activeLeadId, name: currentLead.name });
          return;
        }
        // 1. Instant 0ms synchronous local state update (eliminates any transfer lag)
        setStageOverrides((prev) => ({ ...prev, [activeLeadId]: targetStage }));
        // 2. Persist to shared context & backend in background, rolling back override on failure
        void patchConversation(activeLeadId, { pipeline: targetStage }).then((res) => {
          if (res && res.ok === false) {
            setStageOverrides((prev) => {
              if (prev[activeLeadId] !== targetStage) return prev;
              const next = { ...prev };
              delete next[activeLeadId];
              return next;
            });
          }
        });
      }
    }
  }, [leadById, overId, patchConversation, isReadOnly, setPollPaused]);

  return (
    <div className="flex flex-col h-full min-h-0 min-w-0 relative overflow-hidden" style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}>

      {/* Top bar: view switcher + lead count */}
      <div className="px-3 md:px-6 py-1.5 md:py-2.5 flex items-center gap-1.5 md:gap-2 flex-wrap shrink-0" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border-main)' }}>
        {fromSource === "team-performance" && (
          <button
            type="button"
            onClick={() => navigateBackToTeamActivities(router)}
            className="text-[12px] font-semibold px-2.5 py-1.5 rounded-[8px] inline-flex items-center gap-1.5 transition-colors cursor-pointer bg-[var(--bg-pill)] border border-[var(--border-input)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] mr-1"
            title={returnLabel}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="truncate max-w-[220px]">{returnLabel}</span>
          </button>
        )}
        <button
          onClick={() => setView("pipeline")}
          className={`text-[12px] font-semibold px-3 py-1.5 rounded-[8px] transition-colors cursor-pointer touch-manipulation`}
          style={view === "pipeline" ? { background: 'var(--bg-selected)', color: '#0066FF' } : { color: 'var(--text-secondary)' }}
        >
          Pipeline
        </button>
        <button
          onClick={() => setView("table")}
          className={`text-[12px] font-semibold px-3 py-1.5 rounded-[8px] transition-colors cursor-pointer touch-manipulation`}
          style={view === "table" ? { background: 'var(--bg-selected)', color: '#0066FF' } : { color: 'var(--text-secondary)' }}
        >
          Table
        </button>
        <span className="text-[12px] ml-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {activeLeadsCount} {activeLeadsCount === 1 ? "lead" : "leads"}
        </span>
        {isReadOnly && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full text-[#FF9500] bg-[rgba(255,149,0,0.12)] border border-[rgba(255,149,0,0.25)] ml-2">
            View Only Mode
          </span>
        )}

        <div className="ml-auto flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-[11px] font-semibold rounded-[6px] px-2.5 py-1 transition-colors cursor-pointer hover:opacity-85"
              style={{
                border: "1px solid var(--label-red-border)",
                background: "var(--label-red-bg)",
                color: "var(--label-red-text)",
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Unified Filter Bar (Time, Campaigns, Stage [Table view], Agent, Source) */}
      <PipelineFilterBar
        view={view}
        filterState={filterState}
        campaignOptions={filterEval.campaignOptions}
        campaignTotal={filterEval.campaignTotal}
        stageCounts={filterEval.stageCounts}
        stageTotal={filterEval.stageTotal}
        agentOptions={filterEval.agentOptions}
        sourceOptions={filterEval.sourceOptions}
        matchedCount={activeLeadsCount}
        onChangeTime={handleTimeChange}
        onChangeCampaigns={handleCampaignsChange}
        onChangeStages={handleStagesChange}
        onChangeAgent={handleAgentChange}
        onChangeSource={handleSourceChange}
        onClearAll={clearFilters}
      />

      {/* Main Content Area */}
      {view === "table" ? (
        <PipelineTableView
          leads={sortedTableLeads}
          hasActiveFilters={hasActiveFilters}
          highlightedLeadId={highlightedLeadId}
          sort={tableSort}
          page={tablePage}
          pageSize={TABLE_PAGE_SIZE}
          onToggleSort={handleToggleSort}
          onPageChange={setTablePage}
          onSelectLead={(id) => handleOpenPanel(id, "details")}
          onClearFilters={clearFilters}
        />
      ) : (
        <>
          {/* Stage summary pills (clean neutral/theme styling) + horizontal scroll controls */}
          <div className="px-3 md:px-6 py-1.5 md:py-2 flex items-center gap-1.5 md:gap-2 overflow-x-auto flex-nowrap shrink-0" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border-main)', WebkitOverflowScrolling: 'touch' }}>
            <span className="text-[10px] font-bold tracking-widest mr-2 uppercase shrink-0" style={{ color: 'var(--text-muted)' }}>STAGES</span>
            {STAGES.map(stage => {
              const isHidden = hiddenStages.has(stage);
              const count = groupedLeads[stage].length;
              return (
                <button
                  key={stage}
                  onClick={() => toggleStage(stage)}
                  className={`text-[12px] font-medium px-2.5 py-0.5 rounded-full transition-colors shrink-0 cursor-pointer touch-manipulation ${isHidden ? 'line-through' : ''}`}
                  style={isHidden ? { background: 'var(--bg-pill)', color: 'var(--text-muted)' } : { background: 'var(--bg-selected)', color: '#0066FF' }}
                >
                  {stage} {count}
                </button>
              );
            })}

            {(canScrollLeft || canScrollRight) && (
              <div className="ml-auto flex items-center gap-1 pl-2 shrink-0">
                <button
                  type="button"
                  onClick={() => scrollBoard("left")}
                  disabled={!canScrollLeft}
                  title="Scroll board left"
                  aria-label="Scroll board left"
                  className="w-6 h-6 rounded-md flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default hover:bg-[var(--bg-hover)]"
                  style={{ border: '1px solid var(--border-main)', color: 'var(--text-primary)', background: 'var(--bg-card)' }}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollBoard("right")}
                  disabled={!canScrollRight}
                  title="Scroll board right"
                  aria-label="Scroll board right"
                  className="w-6 h-6 rounded-md flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default hover:bg-[var(--bg-hover)]"
                  style={{ border: '1px solid var(--border-main)', color: 'var(--text-primary)', background: 'var(--bg-card)' }}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Unified Kanban board across all devices (Phone, Tablet, Laptop, Desktop) */}
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetectionStrategy}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
              {canScrollLeft && (
                <button
                  type="button"
                  onClick={() => scrollBoard("left")}
                  title="Scroll left"
                  aria-label="Scroll left"
                  className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full items-center justify-center transition-all cursor-pointer opacity-85 hover:opacity-100"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-main)',
                    color: 'var(--text-primary)',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              {canScrollRight && (
                <button
                  type="button"
                  onClick={() => scrollBoard("right")}
                  title="Scroll right"
                  aria-label="Scroll right"
                  className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full items-center justify-center transition-all cursor-pointer opacity-85 hover:opacity-100"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-main)',
                    color: 'var(--text-primary)',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                  }}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              <div
                ref={boardScrollRef}
                onScroll={updateScrollIndicators}
                className="pipeline-board-scroll flex-1 min-h-0 min-w-0 overflow-x-auto overflow-y-hidden py-3.5 md:py-4 snap-x snap-mandatory sm:snap-none"
                style={{
                  touchAction: 'pan-x pan-y',
                  WebkitOverflowScrolling: 'touch',
                  overscrollBehaviorX: 'contain',
                }}
              >
                <div className="flex gap-2.5 lg:gap-3 h-full items-stretch min-w-full w-max px-3 md:px-4 lg:px-6">
                  {visibleStages.map(stage => {
                    const allStageLeads = groupedLeads[stage];
                    const isTarget = targetColumnInfo.targetStage === stage;
                    return (
                      <Column
                        key={stage}
                        stage={stage}
                        leads={allStageLeads}
                        visibleLimit={visibleCounts[stage]}
                        isTargetColumn={isTarget}
                        highlightedLeadId={highlightedLeadId}
                        onSelectLead={handleSelectLeadDetails}
                        onMoveLead={moveLeadToStage}
                        onShowMore={handleShowMore}
                        isReadOnly={isReadOnly}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Drag overlay – the floating "ghost" card (instant 0ms drop, no animation delay) */}
            <DragOverlay dropAnimation={null}>
              {activeLead ? (
                <div className="w-[200px] max-w-[220px] pointer-events-none">
                  <LeadCard lead={activeLead} isDragging />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </>
      )}

      {/* Mobile backdrop for instant tap-outside dismissal */}
      {panelLead && (
        <div
          className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] sm:hidden ${
            isClosing ? "animate-backdrop-out pointer-events-none" : "animate-backdrop-in"
          }`}
          onClick={handleClosePanel}
        />
      )}

      {/* Side Panel Overlay */}
      {panelLead && (
        <div
          ref={panelRef}
          data-keyboard-open={mobilePanelViewport.isKeyboardOpen ? "true" : undefined}
          onAnimationEnd={handlePanelAnimationEnd}
          className={`fixed md:absolute right-0 top-0 h-[100dvh] md:h-full z-50 flex flex-col transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[width,transform] shadow-2xl ${
            isClosing ? "animate-drawer-out pointer-events-none" : "animate-drawer-in"
          } ${
            panelTab === "chat"
              ? showChatDetails
                ? "w-full sm:w-[820px] md:w-[860px] xl:w-[900px] sm:max-w-[96vw]"
                : "w-full sm:w-[500px] md:w-[540px] xl:w-[580px]"
              : "w-full sm:w-[360px]"
          }`}
          style={{
            background: 'var(--bg-panel)',
            borderLeft: '1px solid var(--border-main)',
            boxShadow: '-10px 0 25px rgba(0,0,0,0.12)',
            paddingTop: 'env(safe-area-inset-top, 0px)',
            ...(mobilePanelViewport.containerStyle || {}),
          }}
        >
          {panelTab === "chat" ? (
            <div className="flex h-full w-full overflow-hidden relative animate-panel-fade">
              <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
                <ConversationChatView
                  conversationId={panelLead.id}
                  onClose={handleClosePanel}
                  onBackToDetails={() => {
                    setPanelTab("details");
                    setShowChatDetails(false);
                  }}
                  showBackToDetails={true}
                  extraHeaderActions={
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={handleOpenBookingModal}
                        className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 text-[11px] sm:text-[12px] font-semibold rounded-[6px] text-white bg-[#0066FF] hover:bg-[#0055d4] active:scale-95 transition-all duration-150 cursor-pointer disabled:opacity-50 select-none"
                        title="Book audition"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Audition</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowChatDetails((prev) => !prev)}
                        className={`px-2.5 py-1 text-[11px] sm:text-[12px] font-semibold rounded-[6px] active:scale-95 transition-all duration-150 cursor-pointer select-none ${
                          showChatDetails
                            ? "bg-[#0066FF] text-white shadow-xs"
                            : "hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                        }`}
                        style={{
                          border: showChatDetails ? "1px solid #0066FF" : "1px solid var(--border-input)",
                          background: showChatDetails ? "#0066FF" : "var(--bg-pill)",
                        }}
                        title={showChatDetails ? "Hide lead details" : "View lead details"}
                      >
                        Details
                      </button>
                    </div>
                  }
                />
              </div>

              {/* Right Sidebar Details Panel (Exact Inbox Screen Design) */}
              <div
                className={`
                  shrink-0 h-full flex flex-col overflow-hidden
                  transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[transform,width,opacity]
                  absolute sm:relative inset-0 sm:inset-auto z-20 sm:z-auto
                  border-l
                  ${
                    showChatDetails
                      ? "w-full sm:w-[320px] opacity-100 translate-x-0"
                      : "w-full sm:w-0 opacity-0 sm:opacity-0 translate-x-full sm:translate-x-0 pointer-events-none border-l-0"
                  }
                `}
                style={{
                  borderColor: "var(--border-main)",
                  background: "var(--bg-panel)",
                }}
              >
                <div className="w-full sm:w-[320px] h-full flex flex-col min-w-[300px] sm:min-w-[320px]">
                  {effectiveConv && (
                    <ConversationDetailsSidebar
                      conversation={effectiveConv}
                      showOpenConversationButton={false}
                      onOpenBookingModal={handleOpenBookingModal}
                      onClose={() => setShowChatDetails(false)}
                    />
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col overflow-hidden animate-panel-fade">
              {/* Header */}
              <div className="px-6 py-4 flex items-start justify-between" style={{ borderBottom: '1px solid var(--border-main)' }}>
                <div>
                  <h2 className="text-lg font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>{panelLead.name}</h2>
                  <p className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {panelLead.phone && panelLead.phone !== panelLead.name ? `${panelLead.phone} · ` : ""}
                    Lead added {panelLead.date.split(",")[0]}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    title="Delete from Pipeline"
                    aria-label="Delete from Pipeline"
                    disabled={isReadOnly}
                    onClick={() => setShowDeleteConfirm(true)}
                    className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 sm:p-1 rounded-md transition-colors cursor-pointer text-[var(--text-secondary)] hover:text-[#FF3B30] hover:bg-[rgba(255,59,48,0.1)] disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Close lead panel"
                    onClick={handleClosePanel}
                    className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 sm:p-1 rounded-md transition-colors cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                  </button>
                </div>
              </div>

              {/* Content */}
              <div
                className="p-6 flex-1 overflow-y-auto"
                style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))' }}
              >
                {(panelLead.stage === "Audition Booked" || panelConv?.auditionDate || (panelConv?.auditionOutcome && panelConv.auditionOutcome !== "joining-later")) ? (
                  <div
                    className="mb-5 p-3.5 rounded-xl border"
                    style={{
                      background: 'var(--bg-pill)',
                      borderColor: 'var(--border-input)',
                    }}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[12px] font-bold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                        <CheckCircle2 className="w-4 h-4" style={{ color: '#0066FF' }} />
                        {panelConv?.auditionOutcome === 'registered' && 'Registered'}
                        {panelConv?.auditionOutcome === 'schedule-followup' && 'Schedule Follow up'}
                        {panelConv?.auditionOutcome === 'paid-trial' && 'Paid Trial'}
                        {panelConv?.auditionOutcome === 'joining-later' && 'Joining Later'}
                        {panelConv?.auditionOutcome === 'no-show' && 'No Show'}
                        {!panelConv?.auditionOutcome && 'Audition Booked'}
                      </span>
                      <Link
                        href={`/auditions?date=${panelConv?.auditionDate || panelConv?.followUpDate || ''}&id=${panelLead.id}`}
                        className="text-[11px] font-semibold text-[#0066FF] hover:underline flex items-center gap-1"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        Calendar →
                      </Link>
                    </div>
                    {(() => {
                      const storedDate = panelConv?.auditionDate || followUpDate || panelConv?.followUpDate;
                      const storedTime = extractExplicitAuditionTime(panelConv);
                      return (
                        <div className="flex items-center gap-2 flex-wrap">
                          {storedDate && (
                            <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                              {storedDate}
                              {storedTime ? ` · ${storedTime}` : ""}
                            </span>
                          )}
                          {!storedDate && storedTime && (
                            <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                              {storedTime}
                            </span>
                          )}
                          {panelConv?.branch && (
                            <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                              · {panelConv.branch}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={handleOpenBookingModal}
                        className="mt-2 text-[11px] font-semibold text-[#0066FF] hover:underline cursor-pointer block text-left"
                      >
                        Reschedule or edit audition details
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={handleOpenBookingModal}
                    className="w-full bg-[#0066FF] text-white font-semibold py-2.5 rounded-lg mb-4 hover:bg-[#0055d4] transition-colors shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 text-[13px]"
                  >
                    <Calendar className="w-4 h-4" />
                    Book audition
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPanelTab("chat")}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 mb-5 rounded-lg bg-[#0066FF] text-white text-[13px] font-semibold hover:bg-[#0055d4] transition-colors shadow-sm cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  Open Conversation
                </button>

                <div className="mb-6">
                  <h3 className="text-[10px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Contact</h3>
                  <p className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{panelLead.phone || "—"}</p>
                </div>

                <div className="mb-6">
                  <h3 className="text-[10px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Lead Management</h3>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1">
                      <label className="text-[11px] block mb-1" style={{ color: 'var(--text-secondary)' }}>Assigned to</label>
                      {(() => {
                        const agentClean = (panelLead.agent || "").trim().toLowerCase();
                        const isLeadUnassigned = !agentClean || agentClean === "unassigned";
                        const isAssignedToMe = !isLeadUnassigned && !!userClean && userClean === agentClean;
                        const isAssignedToOther = !isLeadUnassigned && !isAssignedToMe;
                        const canAssignToSelf = !isReadOnly && isAdmission && (isLeadUnassigned || isAssignedToMe);
                        const canEditPanelAgent = !isReadOnly && (isChairman || canAssignToSelf);

                        return (
                          <div className="space-y-1.5">
                            <select
                              disabled={!canEditPanelAgent}
                              title={
                                !canEditPanelAgent
                                  ? isAssignedToOther
                                    ? `Assigned to ${panelLead.agent}. Only Chairman can reassign.`
                                    : "Only Chairman or Admission can assign leads"
                                  : undefined
                              }
                              value={panelLead.agent || "Unassigned"}
                              onChange={(e) => patchConversation(panelLead.id, { agent: e.target.value })}
                              className="w-full rounded-[6px] text-base sm:text-[13px] min-h-[44px] sm:min-h-[34px] py-1.5 px-2 outline-none disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed font-medium transition-colors"
                              style={{ border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
                            >
                              {isChairman ? (
                                <>
                                  <option value="Unassigned">Unassigned</option>
                                  {panelLead.agent && panelLead.agent !== "Unassigned" && !assignableAgents.some(a => a.name === panelLead.agent) && (
                                    <option value={panelLead.agent}>{panelLead.agent}</option>
                                  )}
                                  {assignableAgents.map((a) => (
                                    <option key={a.name} value={a.name}>
                                      {a.name}
                                    </option>
                                  ))}
                                </>
                              ) : isAdmission ? (
                                <>
                                  {isLeadUnassigned ? (
                                    <>
                                      <option value="Unassigned">Unassigned</option>
                                      {user?.name && <option value={user.name}>{user.name} (Assign to me)</option>}
                                    </>
                                  ) : isAssignedToMe ? (
                                    <>
                                      <option value={user?.name || panelLead.agent}>{user?.name || panelLead.agent}</option>
                                      <option value="Unassigned">Unassigned</option>
                                    </>
                                  ) : (
                                    <option value={panelLead.agent}>{panelLead.agent}</option>
                                  )}
                                </>
                              ) : (
                                <option value={panelLead.agent || "Unassigned"}>{panelLead.agent || "Unassigned"}</option>
                              )}
                            </select>
                            {isLeadUnassigned && isAdmission && user?.name && !isReadOnly && (
                              <button
                                type="button"
                                onClick={() => patchConversation(panelLead.id, { agent: user.name })}
                                className="w-full text-center text-[11px] font-semibold text-[#0066FF] hover:underline cursor-pointer py-0.5"
                              >
                                + Assign to me
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <label className="text-[11px] block mb-1" style={{ color: 'var(--text-secondary)' }}>Stage</label>
                      <select
                        disabled={isReadOnly}
                        value={isPanelLostTransition ? "Lost" : panelLead.stage}
                        onChange={(e) => {
                          const nextStage = e.target.value as Stage;
                          if (nextStage === "Lost" && panelLead.stage !== "Lost") {
                            setIsPanelLostTransition(true);
                            return;
                          }
                          setIsPanelLostTransition(false);
                          if (nextStage !== panelLead.stage) {
                            moveLeadToStage(panelLead.id, nextStage);
                          }
                        }}
                        className="w-full rounded-[6px] text-base sm:text-[13px] py-1.5 px-2 min-h-[44px] sm:min-h-[34px] outline-none disabled:opacity-60 cursor-pointer"
                        style={{ border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
                      >
                        {STAGES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <LostReasonPanel
                    conversationId={panelLead.id}
                    pipeline={panelLead.stage}
                    lostReason={panelConv?.lostReason ?? panelLead.lostReason}
                    lostReasonNote={panelConv?.lostReasonNote ?? panelLead.lostReasonNote}
                    lostAt={panelConv?.lostAt}
                    lostBy={panelConv?.lostBy}
                    isTransitionDraft={isPanelLostTransition}
                    isReadOnly={isReadOnly}
                    variant="panel"
                    onCancelTransition={() => setIsPanelLostTransition(false)}
                    onConfirmLost={async ({ lostReason: reason, lostReasonNote: note }) => {
                      const prevStage = panelLead.stage;
                      setStageOverrides((prev) => ({ ...prev, [panelLead.id]: "Lost" }));
                      const res = await patchConversation(panelLead.id, {
                        pipeline: "Lost",
                        lostReason: reason,
                        lostReasonNote: note,
                      });
                      if (res && res.ok === false) {
                        setStageOverrides((prev) => ({ ...prev, [panelLead.id]: prevStage }));
                        return res;
                      }
                      setIsPanelLostTransition(false);
                      return res;
                    }}
                    onSaveLostDetails={async ({ lostReason: reason, lostReasonNote: note }) =>
                      patchConversation(panelLead.id, {
                        lostReason: reason,
                        lostReasonNote: note,
                      })
                    }
                  />
                </div>

                <LeadCashInSection
                  variant="panel"
                  conversationId={panelLead.id}
                  cashIn={panelConv?.cashIn}
                  cashRecordedBy={panelConv?.cashRecordedBy}
                  cashEntries={panelConv?.cashEntries}
                  enrolledBy={panelConv?.enrolledBy}
                  paidAt={panelConv?.paidAt}
                  activityLog={panelConv?.activityLog}
                  isReadOnly={isReadOnly}
                  onAddCash={(input) => addConversationCash(panelLead.id, input)}
                  onVoidCash={(entryId, reason) => voidConversationCash(panelLead.id, entryId, reason)}
                />

                <div className="mb-6">
                  <h3 className="text-[10px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Source</h3>
                  <p className="text-[13px] break-words" style={{ color: 'var(--text-primary)' }} title={panelLead.sourceDisplay}>
                    {panelLead.sourceDisplay || panelLead.campaignFull}
                  </p>
                </div>

                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-[10px] font-bold tracking-widest text-[#0066FF] uppercase">Follow-up</h3>
                      {(panelLead.stage === 'Joining Later' || panelConv?.auditionOutcome === 'joining-later') && (
                        <span
                          className="text-[9px] font-medium px-1.5 py-0.5 rounded-full"
                          style={{
                            background: 'var(--bg-pill)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-main)',
                          }}
                        >
                          Joining Later
                        </span>
                      )}
                    </div>
                    <Link
                      href="/follow-ups"
                      className="text-[11px] font-semibold text-[#0066FF] hover:underline flex items-center gap-0.5"
                    >
                      Follow-ups →
                    </Link>
                  </div>

                  <div className="flex items-center gap-2 mb-2">
                    <input
                      type="text"
                      placeholder={(panelLead.stage === 'Joining Later' || panelConv?.auditionOutcome === 'joining-later') ? "e.g. Joining in summer" : "e.g. Call back about Sunday"}
                      value={followUpNote}
                      onChange={(e) => setFollowUpNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveFollowUp();
                        }
                      }}
                      className="flex-1 min-w-0 rounded-[6px] text-[13px] py-1.5 px-3 outline-none placeholder-gray-400"
                      style={{ border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
                    />
                    <label
                      className="flex items-center gap-1.5 shrink-0 cursor-pointer select-none py-1.5 px-2.5 rounded-[6px] border transition-colors h-[32px]"
                      style={{
                        background: (panelLead.stage === 'Joining Later' || panelConv?.auditionOutcome === 'joining-later') ? 'var(--bg-pill)' : 'var(--bg-input)',
                        borderColor: 'var(--border-input)',
                      }}
                      title="Mark as joining later"
                    >
                      <input
                        type="checkbox"
                        checked={panelLead.stage === 'Joining Later' || panelConv?.auditionOutcome === 'joining-later'}
                        disabled={isReadOnly}
                        onChange={async () => {
                          if (isReadOnly || !panelLead) return;
                          const isJL = panelLead.stage === 'Joining Later' || panelConv?.auditionOutcome === 'joining-later';
                          if (isJL) {
                            const fallbackStage: Stage = panelConv?.auditionDate ? 'Audition Booked' : 'Contacted';
                            if (panelLead.stage === 'Joining Later') {
                              setStageOverrides((prev) => ({ ...prev, [panelLead.id]: fallbackStage }));
                            }
                            await patchConversation(panelLead.id, {
                              auditionOutcome: '',
                              pipeline: panelLead.stage === 'Joining Later' ? fallbackStage : panelLead.stage,
                            });
                          } else {
                            const d = new Date();
                            d.setDate(d.getDate() + 14);
                            const y = d.getFullYear();
                            const m = String(d.getMonth() + 1).padStart(2, '0');
                            const day = String(d.getDate()).padStart(2, '0');
                            const defaultDate = `${y}-${m}-${day}`;

                            const updates: Record<string, any> = {
                              pipeline: 'Joining Later',
                              auditionOutcome: 'joining-later',
                              followUpCompleted: false,
                            };
                            if (!followUpDate) {
                              updates.followUpDate = defaultDate;
                              setFollowUpDate(defaultDate);
                            }
                            if (!followUpNote || !followUpNote.trim()) {
                              updates.followUpNote = 'Joining Later - Follow up';
                              setFollowUpNote('Joining Later - Follow up');
                            }
                            setStageOverrides((prev) => ({ ...prev, [panelLead.id]: 'Joining Later' }));
                            await patchConversation(panelLead.id, updates);
                          }
                        }}
                        className="w-3.5 h-3.5 rounded cursor-pointer accent-[#0066FF]"
                      />
                      <span
                        className="text-[12px] font-medium whitespace-nowrap"
                        style={{
                          color: (panelLead.stage === 'Joining Later' || panelConv?.auditionOutcome === 'joining-later') ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        Joining later
                      </span>
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveFollowUp();
                        }
                      }}
                      className="flex-1 rounded-[6px] px-3 py-1.5 text-[13px] outline-none cursor-pointer"
                      style={{ border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
                    />
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={handleSaveFollowUp}
                      className="bg-[#0066FF] text-white font-semibold text-[13px] px-4 rounded-[6px] shadow-sm hover:bg-[#0055d4] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {followUpSaved ? "Saved ✓" : "Add"}
                    </button>
                  </div>
                </div>

                <div className="mb-6">
                  <h3 className="text-[10px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Form Answers</h3>
                  <div className="mb-1">
                    <p className="text-[11px] mb-0.5" style={{ color: 'var(--text-secondary)' }}>full name</p>
                    <p className="text-[13px]" style={{ color: 'var(--text-primary)' }}>{panelConv?.leadName || panelConv?.profileName || panelLead.name}</p>
                  </div>
                  {panelConv?.formAnswers?.instrument && (
                    <div className="mb-1">
                      <p className="text-[11px] mb-0.5" style={{ color: 'var(--text-secondary)' }}>instrument</p>
                      <p className="text-[13px]" style={{ color: 'var(--text-primary)' }}>{panelConv.formAnswers.instrument}</p>
                    </div>
                  )}
                  {panelConv?.formAnswers?.studentAge && (
                    <div className="mb-1.5">
                      <p className="text-[11px] mb-0.5" style={{ color: 'var(--text-secondary)' }}>student age</p>
                      <p className="text-[13px]" style={{ color: 'var(--text-primary)' }}>{panelConv.formAnswers.studentAge}</p>
                    </div>
                  )}
                  {panelConv && (
                    <WebsiteLeadFormFields conversation={panelConv} size="comfortable" />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Book / Reschedule Audition Modal */}
      {showAuditionModal && panelLead && (() => {
        const isReschedule = Boolean(panelConv?.auditionDate);
        const timeOptions = getAuditionTimeSelectOptions(auditionTime);
        return (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pipeline-audition-modal-title"
            onClick={() => !isBookingAudition && setShowAuditionModal(false)}
          >
            <div
              className="w-full max-w-[440px] rounded-2xl p-6 shadow-2xl relative border animate-in fade-in zoom-in-95 duration-150 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
              style={{
                background: 'var(--bg-card)',
                borderColor: 'var(--border-main)',
                color: 'var(--text-primary)',
                paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
                    Auditions Calendar
                  </p>
                  <h3 id="pipeline-audition-modal-title" className="text-[16px] font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {isReschedule ? "Reschedule Audition" : "Book Audition"} for {panelLead.name}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isBookingAudition}
                  onClick={() => setShowAuditionModal(false)}
                  aria-label="Close audition modal"
                  className="p-1.5 rounded-lg transition-colors hover:opacity-70 cursor-pointer disabled:opacity-50"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col gap-3.5">
                <div>
                  <label className="text-[12px] font-bold mb-1 block" style={{ color: 'var(--text-primary)' }}>
                    Branch *
                  </label>
                  <BranchSelect
                    value={auditionBranch}
                    onChange={setAuditionBranch}
                    branchGroups={branchGroups}
                  />
                </div>

                <div>
                  <label className="text-[12px] font-semibold mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                    Audition Date *
                  </label>
                  <input
                    type="date"
                    value={auditionDate}
                    onChange={(e) => setAuditionDate(e.target.value)}
                    className="w-full min-h-[42px] sm:h-[38px] px-3 text-base sm:text-[13px] rounded-xl outline-none cursor-pointer"
                    style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                  />
                </div>

                <div>
                  <label className="text-[12px] font-semibold mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                    Audition Time *
                  </label>
                  <select
                    value={auditionTime}
                    onChange={(e) => setAuditionTime(e.target.value)}
                    className="w-full min-h-[42px] sm:h-[38px] px-3 text-base sm:text-[13px] rounded-xl outline-none cursor-pointer"
                    style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                  >
                    {timeOptions.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[12px] font-semibold mb-1 block" style={{ color: 'var(--text-secondary)' }}>
                    Instrument / Notes (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Piano, Violin, Vocal"
                    value={auditionNotes}
                    onChange={(e) => setAuditionNotes(e.target.value)}
                    className="w-full min-h-[42px] sm:h-[38px] px-3 text-base sm:text-[13px] rounded-xl outline-none"
                    style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                  />
                </div>
              </div>

              {bookingError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg text-[12px] font-medium border"
                  style={{
                    background: "var(--label-red-bg)",
                    borderColor: "var(--label-red-border)",
                    color: "var(--label-red-text)",
                  }}
                >
                  {bookingError}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={isBookingAudition || !auditionDate || !auditionBranch}
                  onClick={handleConfirmBooking}
                  className="flex-1 h-[40px] text-[13px] font-semibold text-white rounded-xl cursor-pointer hover:bg-[#0055d4] transition-colors disabled:opacity-50"
                  style={{ background: '#0066FF' }}
                >
                  {isBookingAudition
                    ? (isReschedule ? "Saving..." : "Booking...")
                    : (isReschedule ? "Save Reschedule" : "Confirm Audition Booking")}
                </button>
                <button
                  type="button"
                  disabled={isBookingAudition}
                  onClick={() => setShowAuditionModal(false)}
                  className="h-[40px] px-5 text-[13px] font-medium rounded-xl cursor-pointer hover:opacity-80 transition-colors disabled:opacity-50"
                  style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', color: 'var(--text-secondary)' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirmation Alert Popup Before Deleting Lead */}
      {showDeleteConfirm && panelLead && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs transition-opacity"
          onClick={() => !isDeleting && setShowDeleteConfirm(false)}
        >
          <div
            className="w-full max-w-[420px] max-h-[90dvh] overflow-y-auto rounded-2xl p-6 shadow-2xl relative border animate-in fade-in zoom-in-95 duration-150"
            style={{
              background: 'var(--bg-card)',
              borderColor: 'var(--border-main)',
              color: 'var(--text-primary)',
              paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Alert Icon Badge */}
            <div className="w-12 h-12 rounded-full flex items-center justify-center mb-4 mx-auto bg-[rgba(255,59,48,0.12)] text-[#FF3B30]">
              <AlertTriangle className="w-6 h-6" />
            </div>

            {/* Title */}
            <h3 className="text-[16px] font-bold text-center mb-2" style={{ color: 'var(--text-primary)' }}>
              Delete Lead from Pipeline?
            </h3>

            {/* Message */}
            <p className="text-[13px] text-center mb-4 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Are you sure you want to remove <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{panelLead.name}</span> from the pipeline?
            </p>

            {/* Safety callout note */}
            <div
              className="p-3 rounded-lg mb-6 text-[12px] leading-relaxed"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-main)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="font-semibold text-[#0066FF]">Safety Note:</span> This lead will only be deleted from the pipeline board and table view. All chat history, messages, and contact details will remain completely safe in your Inbox.
            </div>

            {/* Actions */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2 px-4 rounded-lg text-[13px] font-semibold border transition-colors cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: 'var(--border-main)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isDeleting || isReadOnly}
                onClick={handleDeleteLeadFromPipeline}
                className="flex-1 py-2 px-4 rounded-lg text-[13px] font-semibold text-white bg-[#FF3B30] hover:bg-[#e0342a] transition-colors cursor-pointer shadow-sm disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isDeleting ? (
                  <span>Deleting...</span>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingLostModalLead && (
        <LostReasonModal
          leadName={pendingLostModalLead.name}
          onClose={() => setPendingLostModalLead(null)}
          onConfirm={async ({ lostReason, lostReasonNote }) => {
            const targetId = pendingLostModalLead.id;
            const prevStage = leads.find((l) => l.id === targetId)?.stage;
            setStageOverrides((prev) => ({ ...prev, [targetId]: "Lost" }));
            const res = await patchConversation(targetId, {
              pipeline: "Lost",
              lostReason,
              lostReasonNote,
            });
            if (res && res.ok === false) {
              if (prevStage) {
                setStageOverrides((prev) => ({ ...prev, [targetId]: prevStage }));
              }
              return res;
            }
            return res;
          }}
        />
      )}
    </div>
  );
}

export default function PipelinePage() {
  return (
    <Suspense fallback={null}>
      <PipelinePageInner />
    </Suspense>
  );
}

