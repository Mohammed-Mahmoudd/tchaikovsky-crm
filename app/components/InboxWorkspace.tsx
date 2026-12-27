"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue, startTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  X,
  Calendar,
  CheckCircle2,
  Trash2,
  Search,
  AlertCircle,
  Check,
  CheckCheck,
  Plus,
  Download,
  ExternalLink,
  UploadCloud,
  ChevronDown,
  ChevronRight,
  Archive,
  Loader2,
  RotateCcw,
  Users,
  Tag,
  Layers,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import { useSidebarLayout } from "./SidebarLayoutContext";
import {
  DETAILS_SIDEBAR_STORAGE_KEY,
  type SidebarPanelState,
  canDockDetailsSidebar,
  getBrowserLocalStorage,
  getSidebarPreferenceScope,
  readStoredPanelState,
  resolveDetailsPanelPresentation,
  resolveDetailsSidebarCollapsed,
  writeStoredPanelState,
} from "../utils/sidebarLayout";
import {
  type InboxFilterUsageCounts,
  computeInitialPinnedDynamicFilters,
  getInboxFilterUsageScope,
  partitionInboxFilters,
  readStoredInboxFilterUsage,
  reconcilePinnedDynamicFilters,
  recordInboxFilterSelection,
  writeStoredInboxFilterUsage,
} from "../utils/inboxFilterPreferences";
import { useBranches } from "../lib/branches";
import { BranchSelect } from "./BranchSelect";
import { type OutgoingAttachmentPayload } from "../utils/attachmentTypes";
import { DraftMessageBubble } from "./DraftMessageBubble";
import {
  type ChatTimelineDraft,
  type ComposerAgentId,
  resolveChatDraftState,
} from "../utils/composerAgent";
import type { GroupParticipant, MessageMention } from "../utils/groupMentions";
import { recordRecentEmoji } from "../utils/emojiQuick";
import { ChatMessageRow } from "./ChatMessageRow";
import { ChatSearchBar } from "./ChatSearchBar";
import { WebsiteLeadFormFields } from "./WebsiteLeadDetails";
import { isWebsiteLead } from "../utils/websiteLead";
import { fetchWithApiFallback, resolveDirectMediaUrl } from "../utils/apiBase";
import { useChatMessageSearch } from "../hooks/useChatMessageSearch";
import { useOperationInboxLinks } from "../hooks/useOperationInboxLinks";
import { usePaymentVerifications } from "../hooks/usePaymentVerifications";
import { useOperationTasks } from "../hooks/useOperationTasks";
import { OperationInstructorSidebar } from "./OperationInstructorSidebar";
import { OperationStudentSidebar } from "./OperationStudentSidebar";
import { OperationStudentHistoryModal } from "./OperationStudentHistoryModal";
import { SendToFinanceModal } from "./SendToFinanceModal";
import { OperationTaskDetailModal } from "./OperationTaskDetailModal";
import { FinancePaymentsPanel } from "./FinancePaymentsPanel";
import { type PreviewableReceipt, ReceiptPreviewModal } from "./ReceiptPreviewModal";
import {
  type OperationTask,
  canEditOperationTasksRole,
} from "../utils/operationTasks";
import {
  type OperationStudentPanelProgress,
  type InstructorReturnContext,
  type InstructorSidebarTab,
  type InstructorSidebarViewState,
  type OperationInstructorRosterStudent,
  type OperationRenewalSubFilter,
  type StudentSidebarTab,
  compareOperationRenewalUrgency,
  computeOperationRenewalCounts,
  getActiveInstructorReturnContext,
  getOperationStatusTokenStyle,
  isDisplayableStudentStatus,
  isInstructorChatSummary,
  isPhoneLikeDisplayName,
  isStudentChatSummary,
  matchesOperationRenewalFilter,
  resolveInstructorSidebarTab,
  resolveStudentSidebarTab,
} from "../utils/operationInstructorSidebar";
import {
  type CreatePaymentVerificationInput,
  type ReviewPaymentVerificationInput,
  canReviewPaymentVerificationRole,
  canSubmitPaymentVerificationRole,
  extractRecentReceiptCandidates,
  formatPaidTimelineText,
  getStudentPaymentActionMeta,
  interleaveTimelinePayments,
} from "../utils/paymentVerifications";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { useMobileKeyboardViewport } from "../hooks/useMobileKeyboardViewport";
import {
  blurActiveTextInput,
  canAutoFocusChatComposerInBrowser,
} from "../utils/mobileViewport";

const ChatInputBar = dynamic(
  () => import("./ChatInputBar").then((mod) => mod.ChatInputBar),
  { ssr: false }
);
const GroupInfoPanel = dynamic(
  () => import("./GroupInfoPanel").then((mod) => mod.GroupInfoPanel),
  { ssr: false }
);
import { formatMetaErrorMessage, ParsedMetaError } from "../utils/errorParser";
import EditableLeadName from "./EditableLeadName";
import { InboxBucketActions, type InboxBucketAction } from "./InboxBucketActions";
import { InboxNotificationsBell } from "./InboxNotificationsBell";
import { NewWhatsAppContactModal } from "./NewWhatsAppContactModal";
import { resolveInboxFilterForOpenedConversation } from "../utils/whatsappContactLookup";
import {
  NotifyAdmissionModal,
  type NotifyAdmissionConversationSummary,
} from "./NotifyAdmissionButton";
import { ConversationAvatar } from "./ConversationAvatar";
import { InboxConversationCard } from "./InboxConversationCard";
import { getConversationAvatarUrl } from "../utils/conversationAvatar";
import { getMessageDraftScope } from "../utils/messageDrafts";
import {
  buildBatchConversationExportFilename,
  buildConversationExportFilename,
  formatCombinedConversationsTranscript,
  formatConversationTranscript,
  triggerConversationsZipDownload,
  triggerTextFileDownload,
  type BatchExportFormat,
  type ExportConversationInput,
} from "../utils/conversationExport";
import LeadLabelsSection from "./LeadLabelsSection";
import LeadCashInSection from "./LeadCashInSection";
import PipelineStageSection from "./PipelineStageSection";
import {
  buildLeadNamePatchUpdates,
  getEditableLeadDisplayName,
  hasAgentEditedLeadName,
} from "../utils/leadName";
import {
  buildAuditionBookingPatch,
  buildBookingModalDefaults,
  extractExplicitAuditionTime,
  getAuditionTimeSelectOptions,
  syncAuditionSlotCacheOnUpdate,
} from "../utils/auditionSchedule";
import {
  buildConfirmedReplyMessages,
  getWhatsAppEditEligibility,
  getWhatsAppGhostDisplayMode,
} from "../utils/conversationMessages";
import {
  appendWhatsAppPortalTicket,
  buildWhatsAppPortalUrl,
  getWhatsAppDisconnectedNotice,
  shouldShowWhatsAppDisconnectedBanner,
} from "../utils/whatsappPortal";
import {
  getInboxFilters,
  getSavedConversationCount,
  type InboxFilter,
  type InboxMode,
  isConvUnassigned,
  isConversationArchived,
  isConversationDone,
  matchesInboxFilter,
  getInboxBucketCounts,
  getFilterBucketTotal,
  getGroupConversationCount,
  getUnreadConversationCount,
  isGroupConversation,
  isHiddenEmptyWhatsAppChat,
  buildMarkAsDonePatch,
  buildReopenDonePatch,
  buildArchivePatch,
  buildUnarchivePatch,
} from "../utils/inboxFilters";
import { computeTikTokWindowStatus } from "../utils/tiktokChannel";

type Channel = "WA" | "IG" | "FB" | "TT";

type Message = {
  id: string;
  text: string;
  attachments?: any[];
  time: string;
  timestamp?: number;
  isIncoming: boolean;
  isRead?: boolean;
  dir?: "rtl" | "ltr";
  senderName?: string;
  isEdited?: boolean;
  editedAt?: number;
  isDeleted?: boolean;
  deletedAt?: number;
  deletedBy?: string;
};

type Conversation = {
  id: string;
  name: string;
  phone: string;
  agent: string;
  channel: Channel;
  status: string;
  unreadCount?: number;
  windowLeft: string;
  pipeline: string | "direct";
  source:
  | {
    campaign: string;
    adset: string;
    ad: string;
  }
  | "direct";
  formAnswers?: {
    instrument?: string;
    studentAge?: string;
    followUpNote?: string;
    notes?: string;
  };
  lastMessageAt?: number;
  messages: Message[];
};

// Removed dummy data

import {
  useCRM,
  useCRMSearch,
  isLastMessageFromLead,
  type Conversation as CRMConversation,
  type Message as CRMMessage,
  type OpenWhatsAppContactResult,
} from "../context/CRMContext";
import {
  useAuth,
  normalizeRole,
  canAccessRoute,
  isDirectorOrChairmanRole,
  isAdmissionRole,
  isOperationRole,
  isFinanceRole,
  isInboxViewOnlyRole,
  canDownloadChatRole,
} from "./AuthProvider";
import {
  buildChatDateDividerLabels,
  normalizeTimestampMs,
} from "../utils/time";
import {
  computeVirtualWindow,
  estimateInboxCardHeight,
} from "../utils/virtualList";

const INITIAL_VISIBLE_MESSAGES = 80;
const LOAD_MORE_MESSAGES_STEP = 80;
import { buildLabelNameMap, matchLeadSearch } from "../utils/search";
import {
  filterLeadLabels,
  getLabelConversationCounts,
  getLabelFilterDisplayText,
  getLabelScopeForInbox,
  getLeadLabelCssVars,
  matchesLabelFilter,
  resolveConversationLabels,
  toggleLeadLabelId,
} from "../utils/leadLabels";

const isRealPhone = (p?: string): boolean => {
  if (!p) return false;
  const s = p.trim().toLowerCase();
  if (s.startsWith("live ") || s === "live") return false;
  const digits = p.replace(/[^\d]/g, "");
  return digits.length >= 7;
};

const extractPhoneFromConversation = (conv?: any | null): string => {
  if (!conv) return "";
  if (conv.isGroup || /^(?:op_|fin_)?grp_/i.test(String(conv.id || conv.senderId || ""))) return "";
  if (isRealPhone(conv.phone)) return conv.phone;
  if (conv.formPhone && isRealPhone(conv.formPhone)) return `+${String(conv.formPhone).replace(/\D/g, "")}`;
  if (conv.formAnswers && isRealPhone((conv.formAnswers as any).phone)) {
    return (conv.formAnswers as any).phone;
  }
  for (const m of conv.messages || []) {
    if (!m.text) continue;
    const match = m.text.match(
      /(?:phone(?:\s*number)?|mobile|tel|رقم(?:\s*الهاتف|\s*الجوال)?|هاتف|جوال|واتس)?[:\s]*(\+?966[\d\s-]{8,}|05[\d\s-]{8,}|\+?201[0125][\d\s-]{7,}|01[0125][\d\s-]{7,})/i
    );
    if (match && match[1]) {
      return match[1].trim();
    }
    const digitMatch = m.text.match(
      /\b(05\d[\d\s-]{6,}\d|\+?966[\d\s-]{7,}\d|01[0125][\d\s-]{6,}\d|\+?201[0125][\d\s-]{6,}\d)\b/
    );
    if (digitMatch && digitMatch[1]) {
      return digitMatch[1].trim();
    }
    const genMatch = m.text.match(/(?:^|\s)(?:\+?\d{1,3}[\s-]?)?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}(?:\s|$)/);
    if (genMatch && genMatch[0].replace(/[^\d]/g, "").length >= 7) {
      return genMatch[0].trim();
    }
  }
  return "";
};

type MobileView = "list" | "chat" | "details";
type DateFilterPreset = "ALL" | "TODAY" | "YESTERDAY" | "LAST_7D" | "CUSTOM";

function parseLocalDayBounds(isoDate: string): { start: number; end: number } | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const end = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return { start, end };
}

function formatShortIsoDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const isUnassignedNewLead = (conv: any): boolean => {
  if (!isConvUnassigned(conv?.agent)) return false;
  if (conv?.status === "Resolved") return false;
  if (conv?.lastOutgoingAt && Number(conv.lastOutgoingAt) > 0) return false;
  if (conv?.lastMessageDirection === "outgoing") return false;
  if (Array.isArray(conv?.messages) && conv.messages.some((m: any) => !m.isIncoming)) return false;
  const pipe = (conv?.pipeline || "New").trim();
  if (pipe !== "New") return false;
  return true;
};

type InboxToastState = {
  type: "success" | "error";
  message: string;
  onUndo?: () => void;
};

export interface InboxWorkspaceProps {
  inboxMode?: InboxMode;
}

export default function InboxWorkspace({ inboxMode = "admissions" }: InboxWorkspaceProps) {
  const isOperationInbox = inboxMode === "operation";
  const isFinanceInbox = inboxMode === "finance";
  const isDedicatedWaInbox = isOperationInbox || isFinanceInbox;
  const inboxTitle = isOperationInbox ? "Operation Inbox" : isFinanceInbox ? "Finance Inbox" : "Inbox";
  const inboxAccountLabel = isFinanceInbox ? "Finance" : "Operation";
  const [activeFilter, setActiveFilter] = useState<InboxFilter>("All");
  const [datePreset, setDatePreset] = useState<DateFilterPreset>("ALL");
  const [customDateFrom, setCustomDateFrom] = useState<string>("");
  const [customDateTo, setCustomDateTo] = useState<string>("");
  const [showDatePopover, setShowDatePopover] = useState(false);
  const datePopoverRef = useRef<HTMLDivElement | null>(null);
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [showLabelPopover, setShowLabelPopover] = useState(false);
  const [labelFilterSearch, setLabelFilterSearch] = useState("");
  const labelPopoverRef = useRef<HTMLDivElement | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>("list");
  const [showDetailsPanel, setShowDetailsPanel] = useState(false);
  const [inboxToast, setInboxToast] = useState<InboxToastState | null>(null);
  const [notifyModalConv, setNotifyModalConv] =
    useState<NotifyAdmissionConversationSummary | null>(null);
  const [downloadingConvId, setDownloadingConvId] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<BatchExportFormat>("txt");
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [confirmClearSaved, setConfirmClearSaved] = useState(false);
  const [syncingGroupHistory, setSyncingGroupHistory] = useState(false);
  const [isLoadingParticipants, setIsLoadingParticipants] = useState(false);
  const [showGroupHistorySync, setShowGroupHistorySync] = useState(false);
  const [groupInfoModalState, setGroupInfoModalState] = useState<{
    open: boolean;
    initialMember?: GroupParticipant | null;
  }>({ open: false, initialMember: null });
  const [groupHistoryNotice, setGroupHistoryNotice] = useState<{
    convId: string;
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [instructorSidebarTabs, setInstructorSidebarTabs] = useState<
    Record<string, InstructorSidebarTab>
  >({});
  const [studentSidebarTabs, setStudentSidebarTabs] = useState<
    Record<string, StudentSidebarTab>
  >({});
  const [renewalSubFilter, setRenewalSubFilter] =
    useState<OperationRenewalSubFilter>("all");
  const [historyModalStudent, setHistoryModalStudent] = useState<{
    studentId: string;
    studentName: string;
  } | null>(null);
  const [sendToFinanceStudent, setSendToFinanceStudent] =
    useState<OperationStudentPanelProgress | null>(null);
  const [selectedSidebarTaskId, setSelectedSidebarTaskId] = useState<string | null>(null);
  const [previewReceiptDoc, setPreviewReceiptDoc] =
    useState<PreviewableReceipt | null>(null);
  const [cancellingPaymentId, setCancellingPaymentId] = useState<string | null>(null);
  const [financeView, setFinanceView] = useState<"chats" | "payments">("chats");
  const [instructorViewStates, setInstructorViewStates] = useState<
    Record<string, InstructorSidebarViewState>
  >({});
  const [instructorReturnContext, setInstructorReturnContext] =
    useState<InstructorReturnContext<InboxFilter> | null>(null);
  const [openingStudentId, setOpeningStudentId] = useState<string | null>(null);
  const {
    summaryMap: operationSummaryMap,
    loadInstructorRoster,
    prefetchInstructorRoster,
    getInstructorRosterState,
    loadConversationPanel,
    prefetchConversationPanel,
    getConversationPanelState,
    loadStudentHistory,
    getStudentHistoryState,
  } = useOperationInboxLinks({ enabled: isOperationInbox });
  const { isReadOnly: isGlobalReadOnly, user, token, authFetch } = useAuth();
  const { isNavCollapsed, isMdUp, isLgUp, isXlUp } = useSidebarLayout();
  const layoutScope = useMemo(() => getSidebarPreferenceScope(user), [user]);
  const draftScope = useMemo(() => getMessageDraftScope(user), [user]);
  const [detailsPrefOverrides, setDetailsPrefOverrides] = useState<Record<string, SidebarPanelState>>({});
  const persistedDetailsState = useMemo(
    () => readStoredPanelState(getBrowserLocalStorage(), DETAILS_SIDEBAR_STORAGE_KEY, layoutScope),
    [layoutScope]
  );
  const storedDetailsState: SidebarPanelState | null =
    layoutScope && detailsPrefOverrides[layoutScope]
      ? detailsPrefOverrides[layoutScope]
      : persistedDetailsState;
  const isDesktopDetailsCollapsed = resolveDetailsSidebarCollapsed({
    isOperation: isOperationRole(user?.role),
    storedState: storedDetailsState,
  });
  const canDockDetails = canDockDetailsSidebar({
    isLgUp,
    isXlUp,
    isNavCollapsed,
  });
  const setPersistedDetailsCollapsed = useCallback(
    (collapsed: boolean) => {
      if (!layoutScope) return;
      const nextState: SidebarPanelState = collapsed ? "collapsed" : "expanded";
      writeStoredPanelState(
        getBrowserLocalStorage(),
        DETAILS_SIDEBAR_STORAGE_KEY,
        layoutScope,
        nextState
      );
      setDetailsPrefOverrides((prev) =>
        prev[layoutScope] === nextState ? prev : { ...prev, [layoutScope]: nextState }
      );
    },
    [layoutScope]
  );
  const handleExpandDetailsPanel = useCallback(() => {
    setGroupInfoModalState({ open: false, initialMember: null });
    if (canDockDetails) {
      setPersistedDetailsCollapsed(false);
    } else {
      setShowDetailsPanel(true);
    }
  }, [canDockDetails, setPersistedDetailsCollapsed]);
  const handleCollapseDetailsPanel = useCallback(() => {
    setGroupInfoModalState({ open: false, initialMember: null });
    setShowDetailsPanel(false);
    if (canDockDetails) {
      setPersistedDetailsCollapsed(true);
    }
  }, [canDockDetails, setPersistedDetailsCollapsed]);
  const isEnrollmentDirector = !isDedicatedWaInbox && normalizeRole(user?.role) === "enrollment_director";
  const isReadOnly = isGlobalReadOnly || isInboxViewOnlyRole(user?.role);
  const canDownloadChat = canDownloadChatRole(user?.role);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement | null>(null);

  const filters = useMemo(
    () => getInboxFilters(inboxMode, canDownloadChat),
    [inboxMode, canDownloadChat]
  );

  const [showMoreFiltersPopover, setShowMoreFiltersPopover] = useState(false);
  const moreFiltersPopoverRef = useRef<HTMLDivElement | null>(null);
  const filterUsageScope = useMemo(
    () => getInboxFilterUsageScope(layoutScope, inboxMode),
    [layoutScope, inboxMode]
  );
  const [filterUsageOverrides, setFilterUsageOverrides] = useState<
    Record<string, InboxFilterUsageCounts>
  >({});
  const [pinnedFiltersByScope, setPinnedFiltersByScope] = useState<Record<string, InboxFilter[]>>(
    {}
  );

  const currentFilterUsageCounts = useMemo<InboxFilterUsageCounts>(() => {
    if (filterUsageScope && filterUsageOverrides[filterUsageScope]) {
      return filterUsageOverrides[filterUsageScope];
    }
    return readStoredInboxFilterUsage(getBrowserLocalStorage(), filterUsageScope);
  }, [filterUsageScope, filterUsageOverrides]);

  const pinnedDynamicFilters = useMemo<InboxFilter[]>(() => {
    const existing = filterUsageScope ? pinnedFiltersByScope[filterUsageScope] : undefined;
    if (existing && existing.length > 0) {
      return reconcilePinnedDynamicFilters({
        currentPinned: existing,
        availableFilters: filters,
        inboxMode,
        usageCounts: currentFilterUsageCounts,
      });
    }
    return computeInitialPinnedDynamicFilters({
      availableFilters: filters,
      inboxMode,
      usageCounts: currentFilterUsageCounts,
    });
  }, [filterUsageScope, pinnedFiltersByScope, filters, inboxMode, currentFilterUsageCounts]);

  const { pinnedFilters, overflowViewFilters, overflowFolderFilters } = useMemo(
    () =>
      partitionInboxFilters({
        availableFilters: filters,
        pinnedDynamicFilters,
      }),
    [filters, pinnedDynamicFilters]
  );

  const isOverflowFilterActive =
    activeFilter !== "All" && !pinnedFilters.includes(activeFilter);

  const handleSelectInboxFilter = useCallback(
    (filter: InboxFilter) => {
      setConfirmClearSaved(false);
      setShowMoreFiltersPopover(false);
      startTransition(() => {
        setActiveFilter(filter);
      });

      if (filter === "All" || !filterUsageScope) return;
      const nextCounts = recordInboxFilterSelection(currentFilterUsageCounts, filter);
      writeStoredInboxFilterUsage(getBrowserLocalStorage(), filterUsageScope, nextCounts);
      setFilterUsageOverrides((prev) => ({ ...prev, [filterUsageScope]: nextCounts }));

      const nextPinned = reconcilePinnedDynamicFilters({
        currentPinned: pinnedDynamicFilters,
        availableFilters: filters,
        inboxMode,
        usageCounts: nextCounts,
        justSelected: filter,
      });
      setPinnedFiltersByScope((prev) => ({ ...prev, [filterUsageScope]: nextPinned }));
    },
    [filterUsageScope, currentFilterUsageCounts, pinnedDynamicFilters, filters, inboxMode]
  );

  const {
    admissionsConversations,
    operationConversations,
    financeConversations,
    loading: crmLoading,
    labels: defaultLabels,
    financeLabels,
    activeChatId,
    setActiveChatId,
    assignableAgents,
    operationAssignableAgents,
    financeAssignableAgents,
    patchConversation,
    addConversationCash,
    voidConversationCash,
    bulkUpdateSavedForAgent,
    fetchConversationsForBatchExport,
    markConversationAsRead,
    markConversationAsUnread,
    createManualLead,
    lookupWhatsAppContact,
    openWhatsAppContact,
    deleteConversation,
    editMessage,
    unsendMessage,
    reactToMessage,
    addOptimisticMessages,
    finalizeOptimisticMessages,
    fetchFullChatMessages,
    loadOlderChatMessages,
    chatPaginationById,
    loadingOlderChatId,
    loadedChatIds,
    prefetchChatMessages,
    fetchGroupParticipants,
    fetchGroupMemberProfile,
    fetchGroupMemberAvatars,
    fetchConversationAvatar,
    queueConversationAvatars,
    openGroupMemberChat,
    openOperationStudentInbox,
    updateConversationClaude,
    whatsappStatuses,
    whatsappStatusLoaded,
    refreshWhatsAppStatuses,
  } = useCRM();
  const { searchQuery, setSearchQuery } = useCRMSearch();

  const activeLabelScope = getLabelScopeForInbox(inboxMode);
  const labels = activeLabelScope === "finance" ? financeLabels : defaultLabels;

  const showWaDisconnectedBanner = useMemo(
    () =>
      shouldShowWhatsAppDisconnectedBanner({
        inboxMode,
        statuses: whatsappStatuses,
        loaded: whatsappStatusLoaded,
      }),
    [inboxMode, whatsappStatuses, whatsappStatusLoaded]
  );

  const [openingWaPortal, setOpeningWaPortal] = useState(false);

  const waDisconnectedNotice = useMemo(
    () =>
      showWaDisconnectedBanner
        ? getWhatsAppDisconnectedNotice(inboxMode, whatsappStatuses?.[inboxMode] ?? null)
        : null,
    [showWaDisconnectedBanner, inboxMode, whatsappStatuses]
  );

  const handleOpenWhatsAppPortal = useCallback(async () => {
    if (openingWaPortal) return;
    setOpeningWaPortal(true);
    const popup = typeof window !== "undefined" ? window.open("", "_blank") : null;
    if (popup) {
      popup.opener = null;
    }
    try {
      const res = await fetchWithApiFallback(authFetch, "/whatsapp/portal-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: inboxMode }),
      });
      const payload = (await res?.json().catch(() => null)) as {
        success?: boolean;
        ticket?: string;
        error?: string;
      } | null;

      if (!res || !res.ok || !payload?.success || !payload.ticket) {
        popup?.close();
        setInboxToast({
          type: "error",
          message: payload?.error || "Unable to open the WhatsApp portal. Please try again.",
        });
        return;
      }

      const authenticatedUrl = appendWhatsAppPortalTicket(
        buildWhatsAppPortalUrl(inboxMode),
        payload.ticket
      );
      if (popup && !popup.closed) {
        popup.location.href = authenticatedUrl;
      } else if (typeof window !== "undefined") {
        window.open(authenticatedUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      popup?.close();
      setInboxToast({
        type: "error",
        message: "Unable to open the WhatsApp portal. Check your connection and try again.",
      });
    } finally {
      setOpeningWaPortal(false);
    }
  }, [authFetch, inboxMode, openingWaPortal]);

  const conversations = isOperationInbox
    ? operationConversations
    : isFinanceInbox
    ? financeConversations
    : admissionsConversations;
  const effectiveAssignableAgents = isOperationInbox
    ? operationAssignableAgents
    : isFinanceInbox
    ? financeAssignableAgents
    : assignableAgents;
  const [failedAvatarUrls, setFailedAvatarUrls] = useState<Record<string, boolean>>({});
  const headerAvatarFetchRef = useRef<Set<string>>(new Set());
  const convListScrollRef = useRef<HTMLDivElement | null>(null);
  const avatarObserverRef = useRef<IntersectionObserver | null>(null);
  const observedAvatarNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const pendingMeasuredHeightsRef = useRef<Map<string, number>>(new Map());
  const scrollRafRef = useRef<number | null>(null);
  const measureRafRef = useRef<number | null>(null);
  const [listScrollState, setListScrollState] = useState<{ key: string; top: number }>({
    key: "",
    top: 0,
  });
  const [listViewportHeight, setListViewportHeight] = useState(800);
  const [measuredCardHeights, setMeasuredCardHeights] = useState<Record<string, number>>({});

  // Measure the scrollable conversation list viewport for windowing/virtualization
  useEffect(() => {
    const el = convListScrollRef.current;
    if (!el) return;
    const syncHeight = () => {
      const nextHeight = el.clientHeight;
      if (nextHeight > 0) {
        setListViewportHeight((prev) => (Math.abs(prev - nextHeight) > 4 ? nextHeight : prev));
      }
    };
    syncHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (measureRafRef.current !== null) cancelAnimationFrame(measureRafRef.current);
    };
  }, []);

  const handleMeasureCardHeight = useCallback((convId: string, height: number) => {
    const prevPending = pendingMeasuredHeightsRef.current.get(convId);
    if (prevPending !== undefined && Math.abs(prevPending - height) <= 1) return;
    pendingMeasuredHeightsRef.current.set(convId, height);
    if (measureRafRef.current !== null) return;
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = null;
      const updates = pendingMeasuredHeightsRef.current;
      if (updates.size === 0) return;
      setMeasuredCardHeights((prev) => {
        let changed = false;
        let next = prev;
        updates.forEach((h, id) => {
          const existing = prev[id];
          if (existing === undefined || Math.abs(existing - h) > 1) {
            if (!changed) {
              next = { ...prev };
              changed = true;
            }
            next[id] = h;
          }
        });
        return changed ? next : prev;
      });
    });
  }, []);

  // Close date filter popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!showDatePopover) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (datePopoverRef.current && !datePopoverRef.current.contains(e.target as Node)) {
        setShowDatePopover(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowDatePopover(false);
    };
    document.addEventListener("pointerdown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showDatePopover]);

  // Close label filter popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!showLabelPopover) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (labelPopoverRef.current && !labelPopoverRef.current.contains(e.target as Node)) {
        setShowLabelPopover(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowLabelPopover(false);
    };
    document.addEventListener("pointerdown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showLabelPopover]);

  // Close More filters menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!showMoreFiltersPopover) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (moreFiltersPopoverRef.current && !moreFiltersPopoverRef.current.contains(e.target as Node)) {
        setShowMoreFiltersPopover(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowMoreFiltersPopover(false);
    };
    document.addEventListener("pointerdown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showMoreFiltersPopover]);

  // Listen for CRMContext patch error toasts and auto-dismiss Inbox toasts
  useEffect(() => {
    const handleToastEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; message?: string }>).detail;
      if (!detail?.message) return;
      setInboxToast({
        type: detail.type === "error" ? "error" : "success",
        message: detail.message,
      });
    };
    window.addEventListener("crm:toast", handleToastEvent);
    return () => window.removeEventListener("crm:toast", handleToastEvent);
  }, []);

  useEffect(() => {
    if (!inboxToast) return;
    const timer = window.setTimeout(() => setInboxToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [inboxToast]);

  // WhatsApp-like behavior: hide empty 0-message 1:1 chats from Operation/Finance
  // inbox lists & counts until the first message is sent or received.
  const listConversations = useMemo(
    () =>
      isDedicatedWaInbox
        ? conversations.filter((conv) => !isHiddenEmptyWhatsAppChat(conv, inboxMode))
        : conversations,
    [isDedicatedWaInbox, conversations, inboxMode]
  );

  const bucketCounts = useMemo(
    () => getInboxBucketCounts(listConversations),
    [listConversations]
  );
  const groupCount = useMemo(
    () => (isDedicatedWaInbox ? getGroupConversationCount(listConversations) : 0),
    [isDedicatedWaInbox, listConversations]
  );
  const unreadConvCount = useMemo(
    () => (isDedicatedWaInbox ? getUnreadConversationCount(listConversations) : 0),
    [isDedicatedWaInbox, listConversations]
  );
  const savedConvCount = useMemo(
    () => (canDownloadChat ? getSavedConversationCount(listConversations) : 0),
    [canDownloadChat, listConversations]
  );
  const operationRenewalCounts = useMemo(
    () =>
      isOperationInbox
        ? computeOperationRenewalCounts(listConversations, operationSummaryMap)
        : { total: 0, overdue: 0, renewalDue: 0, frozen: 0 },
    [isOperationInbox, listConversations, operationSummaryMap]
  );
  const activeBucketTotal = useMemo(() => {
    if (isOperationInbox && activeFilter === "Renewals") {
      if (renewalSubFilter === "overdue") return operationRenewalCounts.overdue;
      if (renewalSubFilter === "renewal_due") return operationRenewalCounts.renewalDue;
      if (renewalSubFilter === "frozen") return operationRenewalCounts.frozen;
      return operationRenewalCounts.total;
    }
    return activeFilter === "Groups"
      ? groupCount
      : getFilterBucketTotal(bucketCounts, activeFilter, savedConvCount);
  }, [
    isOperationInbox,
    activeFilter,
    renewalSubFilter,
    operationRenewalCounts,
    bucketCounts,
    groupCount,
    savedConvCount,
  ]);

  const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const labelNameMap = useMemo(() => buildLabelNameMap(labels), [labels]);
  const effectiveSelectedLabelIds = useMemo(
    () => selectedLabelIds.filter((id) => labelMap.has(id)),
    [selectedLabelIds, labelMap]
  );
  const selectedLabelObjects = useMemo(
    () =>
      effectiveSelectedLabelIds
        .map((id) => labelMap.get(id))
        .filter((l): l is NonNullable<typeof l> => Boolean(l)),
    [effectiveSelectedLabelIds, labelMap]
  );
  const isLabelFiltered = effectiveSelectedLabelIds.length > 0;
  const labelFilterDisplayText = useMemo(
    () => getLabelFilterDisplayText(selectedLabelObjects),
    [selectedLabelObjects]
  );
  const filteredLabelOptions = useMemo(
    () => filterLeadLabels(labels, labelFilterSearch),
    [labels, labelFilterSearch]
  );
  const resetLabelFilter = useCallback(() => {
    setSelectedLabelIds([]);
    setLabelFilterSearch("");
  }, []);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  // ── Pre-date filter conversations (tab filter + search query) for live preset badge counts ──
  const tabAndSearchFilteredConvs = useMemo(() => {
    const q = deferredSearchQuery.trim();
    return listConversations.filter((conv) => {
      if (!matchesInboxFilter(conv, activeFilter, user?.name)) {
        return false;
      }

      if (isOperationInbox && activeFilter === "Renewals") {
        if (!matchesOperationRenewalFilter(operationSummaryMap[conv.id], renewalSubFilter)) {
          return false;
        }
      }

      if (q && !matchLeadSearch(conv, q, labelNameMap)) {
        return false;
      }
      return true;
    });
  }, [
    listConversations,
    activeFilter,
    isOperationInbox,
    operationSummaryMap,
    renewalSubFilter,
    deferredSearchQuery,
    user?.name,
    labelNameMap,
  ]);

  // Compute label popover counts lazily — skip scanning the entire list while popover is closed
  const labelFilterCounts = useMemo(() => {
    if (!showLabelPopover) return new Map<string, number>();
    return getLabelConversationCounts(tabAndSearchFilteredConvs, labels);
  }, [showLabelPopover, tabAndSearchFilteredConvs, labels]);

  const dateBounds = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0).getTime();
    const yesterdayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999).getTime();
    const last7dStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0).getTime();
    return { todayStart, todayEnd, yesterdayStart, yesterdayEnd, last7dStart };
  }, []);

  // Compute date preset counts lazily — skip scanning the entire list while popover is closed
  const datePresetCounts = useMemo(() => {
    if (!showDatePopover) {
      return {
        ALL: tabAndSearchFilteredConvs.length,
        TODAY: 0,
        YESTERDAY: 0,
        LAST_7D: 0,
      };
    }
    let today = 0;
    let yesterday = 0;
    let last7d = 0;
    for (const c of tabAndSearchFilteredConvs) {
      const ts = c.lastMessageAt || 0;
      if (!ts) continue;
      if (ts >= dateBounds.todayStart && ts <= dateBounds.todayEnd) today++;
      if (ts >= dateBounds.yesterdayStart && ts <= dateBounds.yesterdayEnd) yesterday++;
      if (ts >= dateBounds.last7dStart && ts <= dateBounds.todayEnd) last7d++;
    }
    return {
      ALL: tabAndSearchFilteredConvs.length,
      TODAY: today,
      YESTERDAY: yesterday,
      LAST_7D: last7d,
    };
  }, [showDatePopover, tabAndSearchFilteredConvs, dateBounds]);

  // ── Filter logic (memoized to avoid re-calculating on unrelated renders) ──
  const filteredConversations = useMemo(() => {
    const base =
      effectiveSelectedLabelIds.length === 0
        ? tabAndSearchFilteredConvs
        : tabAndSearchFilteredConvs.filter((conv) =>
            matchesLabelFilter(conv.labels, effectiveSelectedLabelIds)
          );

    const result =
      datePreset === "ALL"
        ? base
        : (() => {
            let rangeStart: number | null = null;
            let rangeEnd: number | null = null;

            if (datePreset === "TODAY") {
              rangeStart = dateBounds.todayStart;
              rangeEnd = dateBounds.todayEnd;
            } else if (datePreset === "YESTERDAY") {
              rangeStart = dateBounds.yesterdayStart;
              rangeEnd = dateBounds.yesterdayEnd;
            } else if (datePreset === "LAST_7D") {
              rangeStart = dateBounds.last7dStart;
              rangeEnd = dateBounds.todayEnd;
            } else if (datePreset === "CUSTOM") {
              const fromBounds = customDateFrom ? parseLocalDayBounds(customDateFrom) : null;
              const toBounds = customDateTo ? parseLocalDayBounds(customDateTo) : null;
              if (fromBounds && toBounds) {
                rangeStart = Math.min(fromBounds.start, toBounds.start);
                rangeEnd = Math.max(fromBounds.end, toBounds.end);
              } else if (fromBounds) {
                rangeStart = fromBounds.start;
                rangeEnd = fromBounds.end;
              } else if (toBounds) {
                rangeStart = toBounds.start;
                rangeEnd = toBounds.end;
              } else {
                return base;
              }
            }

            return base.filter((conv) => {
              const ts = conv.lastMessageAt || 0;
              if (!ts) return false;
              if (rangeStart !== null && ts < rangeStart) return false;
              if (rangeEnd !== null && ts > rangeEnd) return false;
              return true;
            });
          })();

    if (isOperationInbox && activeFilter === "Renewals") {
      return [...result].sort((a, b) =>
        compareOperationRenewalUrgency(a, b, operationSummaryMap)
      );
    }

    return result;
  }, [
    tabAndSearchFilteredConvs,
    effectiveSelectedLabelIds,
    datePreset,
    dateBounds,
    customDateFrom,
    customDateTo,
    isOperationInbox,
    activeFilter,
    operationSummaryMap,
  ]);

  // Only compute cross-bucket search hints when the current view is actually empty
  const crossBucketSearchCounts = useMemo(() => {
    const q = deferredSearchQuery.trim();
    if (!q || filteredConversations.length > 0) return { done: 0, archived: 0 };
    let done = 0;
    let archived = 0;
    for (const conv of listConversations) {
      if (!matchLeadSearch(conv, q, labelNameMap)) continue;
      if (isConversationArchived(conv)) archived += 1;
      else if (isConversationDone(conv)) done += 1;
    }
    return { done, archived };
  }, [listConversations, deferredSearchQuery, labelNameMap, filteredConversations.length]);

  const listFilterResetKey = `${activeFilter}|${datePreset}|${customDateFrom}|${customDateTo}|${deferredSearchQuery}|${effectiveSelectedLabelIds.join(",")}`;
  const effectiveListScrollTop =
    listScrollState.key === listFilterResetKey ? listScrollState.top : 0;

  const handleConvListScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const nextTop = convListScrollRef.current?.scrollTop ?? 0;
      setListScrollState((prev) =>
        prev.key === listFilterResetKey && Math.abs(prev.top - nextTop) < 8 && nextTop !== 0
          ? prev
          : { key: listFilterResetKey, top: nextTop }
      );
    });
  }, [listFilterResetKey]);

  // Reset DOM scroll position when filter criteria change (effectiveListScrollTop resets via key)
  useEffect(() => {
    if (convListScrollRef.current && convListScrollRef.current.scrollTop !== 0) {
      convListScrollRef.current.scrollTop = 0;
    }
  }, [listFilterResetKey]);

  const virtualListWindow = useMemo(() => {
    return computeVirtualWindow({
      count: filteredConversations.length,
      getItemHeight: (index) => {
        const conv = filteredConversations[index];
        return (
          measuredCardHeights[conv.id] ??
          estimateInboxCardHeight(Boolean(conv.labels && conv.labels.length > 0))
        );
      },
      scrollTop: effectiveListScrollTop,
      viewportHeight: listViewportHeight,
    });
  }, [filteredConversations, effectiveListScrollTop, listViewportHeight, measuredCardHeights]);

  const visibleConversationSlice = useMemo(() => {
    if (virtualListWindow.endIndex < virtualListWindow.startIndex) return [];
    return filteredConversations.slice(
      virtualListWindow.startIndex,
      virtualListWindow.endIndex + 1
    );
  }, [filteredConversations, virtualListWindow.startIndex, virtualListWindow.endIndex]);

  const isDateFiltered =
    datePreset !== "ALL" &&
    (datePreset !== "CUSTOM" || Boolean(customDateFrom || customDateTo));

  const dateFilterDisplayLabel = useMemo(() => {
    if (datePreset === "TODAY") return "Today";
    if (datePreset === "YESTERDAY") return "Yesterday";
    if (datePreset === "LAST_7D") return "Last 7 Days";
    if (datePreset === "CUSTOM") {
      if (customDateFrom && customDateTo && customDateFrom !== customDateTo) {
        return `${formatShortIsoDate(customDateFrom)} – ${formatShortIsoDate(customDateTo)}`;
      }
      if (customDateFrom) return formatShortIsoDate(customDateFrom);
      if (customDateTo) return formatShortIsoDate(customDateTo);
    }
    return "All Dates";
  }, [datePreset, customDateFrom, customDateTo]);

  const resetDateFilter = useCallback(() => {
    setDatePreset("ALL");
    setCustomDateFrom("");
    setCustomDateTo("");
  }, []);

  // Use activeChatId directly — memoized lookup
  const activeConv = useMemo(() => {
    return conversations.find((c) => c.id === activeChatId);
  }, [conversations, activeChatId]);

  // Pre-warm the code-split composer chunk during browser idle time right after initial paint
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => {
        void import("./ChatInputBar");
      }, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(() => {
      void import("./ChatInputBar");
    }, 350);
    return () => clearTimeout(timer);
  }, []);

  // Pre-warm the top 3 conversations in the visible inbox during browser idle time
  // so opening the newest chats feels instantaneous without competing with initial paint.
  // Only inspect the top 4 slots (not the entire list) so loaded chats never cascade
  // prefetching down through the rest of the inbox.
  const prewarmedTopChatsRef = useRef<Set<string>>(new Set());
  const topVisibleChatIdsKey = useMemo(() => {
    const ids: string[] = [];
    const maxScan = Math.min(filteredConversations.length, 4);
    for (let i = 0; i < maxScan && ids.length < 3; i += 1) {
      const c = filteredConversations[i];
      if (c && c.id && c.id !== activeChatId && c.messages.length === 0) {
        ids.push(c.id);
      }
    }
    return ids.join("|");
  }, [filteredConversations, activeChatId]);

  useEffect(() => {
    if (typeof window === "undefined" || !topVisibleChatIdsKey) return;
    const candidates = topVisibleChatIdsKey
      .split("|")
      .filter((id) => id && !prewarmedTopChatsRef.current.has(id));
    if (candidates.length === 0) return;

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const scheduleWarm = () => {
      if (cancelled || (typeof document !== "undefined" && document.hidden)) return;
      candidates.forEach((id, idx) => {
        const t = setTimeout(() => {
          if (cancelled || (typeof document !== "undefined" && document.hidden)) return;
          if (prewarmedTopChatsRef.current.has(id)) return;
          prewarmedTopChatsRef.current.add(id);
          prefetchChatMessages(id);
        }, idx * 220);
        timers.push(t);
      });
    };

    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(scheduleWarm, { timeout: 1800 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
        timers.forEach(clearTimeout);
      };
    }

    const startTimer = setTimeout(scheduleWarm, 900);
    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      timers.forEach(clearTimeout);
    };
  }, [topVisibleChatIdsKey, prefetchChatMessages]);

  const [messageLimitState, setMessageLimitState] = useState<{
    chatId: string | null;
    limit: number;
  }>({ chatId: null, limit: INITIAL_VISIBLE_MESSAGES });
  const visibleMessageLimit =
    messageLimitState.chatId === activeChatId
      ? messageLimitState.limit
      : INITIAL_VISIBLE_MESSAGES;

  const activeConvPhone = useMemo(
    () => extractPhoneFromConversation(activeConv),
    [activeConv]
  );

  const activeMessages = activeConv?.messages;
  const activeChannel = activeConv?.channel;

  const activeMessagesById = useMemo(() => {
    const map = new Map<string, CRMConversation["messages"][number]>();
    if (!activeMessages) return map;
    for (let i = 0; i < activeMessages.length; i += 1) {
      map.set(activeMessages[i].id, activeMessages[i]);
    }
    return map;
  }, [activeMessages]);

  const visibleActiveMessages = useMemo(() => {
    if (!activeMessages || activeMessages.length === 0 || !activeChannel) return [];
    return activeMessages.filter(
      (m) => getWhatsAppGhostDisplayMode(m, activeChannel) !== "hide"
    );
  }, [activeMessages, activeChannel]);

  const hiddenEarlierMessagesCount = Math.max(
    0,
    visibleActiveMessages.length - visibleMessageLimit
  );

  const activeServerPagination = activeChatId ? chatPaginationById[activeChatId] : undefined;
  const hasMoreServerMessages = Boolean(activeServerPagination?.hasMore);
  const isLoadingOlderMessages = Boolean(activeChatId && loadingOlderChatId === activeChatId);
  const serverUnloadedMessagesCount = activeServerPagination?.hasMore
    ? Math.max(0, (activeServerPagination.totalMessages || 0) - (activeMessages?.length || 0))
    : 0;
  const totalEarlierMessagesCount = hiddenEarlierMessagesCount + serverUnloadedMessagesCount;
  const canLoadEarlierMessages = hiddenEarlierMessagesCount > 0 || hasMoreServerMessages;

  const renderedActiveMessages = useMemo(() => {
    if (hiddenEarlierMessagesCount <= 0) return visibleActiveMessages;
    return visibleActiveMessages.slice(hiddenEarlierMessagesCount);
  }, [visibleActiveMessages, hiddenEarlierMessagesCount]);

  const activeDateDividerLabels = useMemo(
    () => buildChatDateDividerLabels(renderedActiveMessages),
    [renderedActiveMessages]
  );

  const activeChatIdRef = useRef<string | null>(activeConv?.id ?? null);
  useEffect(() => {
    const currentId = activeConv?.id ?? null;
    activeChatIdRef.current = currentId;
    return () => {
      if (activeChatIdRef.current === currentId) {
        activeChatIdRef.current = null;
      }
    };
  }, [activeConv?.id]);

  const activeConvRef = useRef(activeConv);
  const visibleActiveMessagesRef = useRef(visibleActiveMessages);
  useEffect(() => {
    activeConvRef.current = activeConv;
  }, [activeConv]);
  useEffect(() => {
    visibleActiveMessagesRef.current = visibleActiveMessages;
  }, [visibleActiveMessages]);

  const handleLoadEarlierMessages = useCallback(async () => {
    if (!activeChatId) return;
    const container = chatScrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    if (hiddenEarlierMessagesCount > 0) {
      setMessageLimitState((prev) => ({
        chatId: activeChatId,
        limit:
          (prev.chatId === activeChatId ? prev.limit : INITIAL_VISIBLE_MESSAGES) +
          LOAD_MORE_MESSAGES_STEP,
      }));
      if (container) {
        requestAnimationFrame(() => {
          const nextScrollHeight = container.scrollHeight;
          container.scrollTop = prevScrollTop + (nextScrollHeight - prevScrollHeight);
        });
      }
      return;
    }

    if (!hasMoreServerMessages || isLoadingOlderMessages) return;
    const originChatId = activeChatId;
    const addedCount = await loadOlderChatMessages(originChatId);
    if (addedCount > 0 && activeChatIdRef.current === originChatId) {
      const currentVisibleLen = visibleActiveMessagesRef.current.length;
      setMessageLimitState((prev) => ({
        chatId: originChatId,
        limit:
          Math.max(
            prev.chatId === originChatId ? prev.limit : INITIAL_VISIBLE_MESSAGES,
            currentVisibleLen
          ) + addedCount,
      }));
      if (container) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const nextScrollHeight = container.scrollHeight;
            container.scrollTop = prevScrollTop + (nextScrollHeight - prevScrollHeight);
          });
        });
      }
    }
  }, [
    activeChatId,
    hasMoreServerMessages,
    hiddenEarlierMessagesCount,
    isLoadingOlderMessages,
    loadOlderChatMessages,
  ]);

  // Sync mobileView when navigated from another page (e.g. Pipeline, Leads, Follow-ups),
  // but never trap mobile users on a blank chat view when activeChatId belongs to the other inbox.
  const prevActiveChatId = useRef<string | null>(null);
  const hasActiveConvInInbox = Boolean(activeConv);
  useEffect(() => {
    if (activeChatId && hasActiveConvInInbox) {
      if (activeChatId !== prevActiveChatId.current) {
        prevActiveChatId.current = activeChatId;
        setMobileView("chat");
      }
      return;
    }
    prevActiveChatId.current = null;
    setMobileView((prev) => (prev === "list" ? prev : "list"));
    setShowDetailsPanel(false);
  }, [activeChatId, hasActiveConvInInbox]);

  const rawHeaderAvatarUrl = getConversationAvatarUrl(activeConv);
  const isHeaderAvatarFailed = Boolean(rawHeaderAvatarUrl && failedAvatarUrls[rawHeaderAvatarUrl]);

  const handleAvatarImageError = useCallback(
    (convId: string, failedUrl: string) => {
      if (failedUrl) {
        setFailedAvatarUrls((prev) => (prev[failedUrl] ? prev : { ...prev, [failedUrl]: true }));
      }
      queueConversationAvatars([convId], { force: true });
    },
    [queueConversationAvatars]
  );

  // Eagerly resolve the top visible cards on mount, filter changes, or search updates
  useEffect(() => {
    const topMissingIds: string[] = [];
    const limit = Math.min(filteredConversations.length, 16);
    for (let i = 0; i < limit; i += 1) {
      const conv = filteredConversations[i];
      if (!getConversationAvatarUrl(conv)) {
        topMissingIds.push(conv.id);
      }
    }
    if (topMissingIds.length > 0) {
      queueConversationAvatars(topMissingIds);
    }
  }, [filteredConversations, queueConversationAvatars]);

  // Shared IntersectionObserver for cards scrolled into view
  useEffect(() => {
    const rootEl = convListScrollRef.current;
    if (!rootEl || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleIds: string[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const convId = (entry.target as HTMLElement).dataset.convAvatarId;
          if (convId) {
            visibleIds.push(convId);
            observer.unobserve(entry.target);
          }
        }
        if (visibleIds.length > 0) {
          queueConversationAvatars(visibleIds);
        }
      },
      { root: rootEl, rootMargin: "220px 0px", threshold: 0.01 }
    );

    avatarObserverRef.current = observer;
    for (const node of observedAvatarNodesRef.current.values()) {
      observer.observe(node);
    }

    return () => {
      observer.disconnect();
      if (avatarObserverRef.current === observer) {
        avatarObserverRef.current = null;
      }
    };
  }, [queueConversationAvatars]);

  const registerAvatarObserver = useCallback(
    (convId: string, el: HTMLElement | null, needsAvatar: boolean) => {
      const prevEl = observedAvatarNodesRef.current.get(convId);
      if (prevEl && prevEl !== el) {
        avatarObserverRef.current?.unobserve(prevEl);
        observedAvatarNodesRef.current.delete(convId);
      }
      if (el && needsAvatar) {
        observedAvatarNodesRef.current.set(convId, el);
        avatarObserverRef.current?.observe(el);
      } else if (prevEl && !needsAvatar) {
        avatarObserverRef.current?.unobserve(prevEl);
        observedAvatarNodesRef.current.delete(convId);
      }
    },
    []
  );

  useEffect(() => {
    if (!activeConv) return;
    if (getConversationAvatarUrl(activeConv)) return;
    if (headerAvatarFetchRef.current.has(activeConv.id)) return;
    headerAvatarFetchRef.current.add(activeConv.id);
    if (activeConv.isGroup && activeConv.channel === "WA") {
      fetchGroupParticipants(activeConv.id).catch(() => {});
    } else if (!activeConv.isGroup) {
      fetchConversationAvatar(activeConv.id).catch(() => {});
    }
  }, [activeConv, fetchGroupParticipants, fetchConversationAvatar]);

  // ── Assignment & Permission Logic ─────────────────────────────────
  const userClean = (user?.name || "").trim().toLowerCase();
  const agentClean = (activeConv?.agent || "").trim().toLowerCase();
  const isAssigned = !!agentClean && agentClean !== "unassigned";
  const isAssignedToMe = isAssigned && !!userClean && userClean === agentClean;
  const isChairman = isDirectorOrChairmanRole(user?.role);
  const isAdmission = isAdmissionRole(user?.role);
  const isOperation = isOperationRole(user?.role);
  const isFinance = isFinanceRole(user?.role);
  const canHandleAssignment = isOperationInbox
    ? isOperation || isChairman
    : isFinanceInbox
    ? isFinance || isChairman
    : isAdmission || isChairman;
  const isAssignedToOther = isAssigned && !isAssignedToMe;
  const canSendMessages = !isReadOnly;
  const canAssignToSelf = !isReadOnly && canHandleAssignment && (!isAssigned || isAssignedToMe);
  const canEditAgent = !isReadOnly && (isChairman || canAssignToSelf);
  const canViewTeamActivity = isChairman || canAccessRoute(user, "/team-performance");

  // New Operation WhatsApp chat modal state
  const [showNewOpChatModal, setShowNewOpChatModal] = useState(false);
  const [opChatPhone, setOpChatPhone] = useState("");
  const [opChatName, setOpChatName] = useState("");
  const [opChatBranch, setOpChatBranch] = useState("");
  const [opChatAgent, setOpChatAgent] = useState("Unassigned");
  const [opChatNotes, setOpChatNotes] = useState("");
  const [opChatError, setOpChatError] = useState<string | null>(null);
  const [opChatCreating, setOpChatCreating] = useState(false);

  // New Admissions WhatsApp contact modal state
  const [showNewAdmissionsWaModal, setShowNewAdmissionsWaModal] = useState(false);
  const newAdmissionsWaBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleAdmissionsWhatsAppContactOpened = useCallback(
    (result: OpenWhatsAppContactResult) => {
      setShowNewAdmissionsWaModal(false);
      if (!result.conversationId) return;

      const nextFilter = resolveInboxFilterForOpenedConversation(
        result.conversation,
        activeFilter
      );
      if (nextFilter !== activeFilter) {
        setActiveFilter(nextFilter);
      }
      if (searchQuery.trim()) {
        setSearchQuery("");
      }
      if (selectedLabelIds.length > 0) {
        setSelectedLabelIds([]);
      }
      if (datePreset !== "ALL") {
        resetDateFilter();
      }

      setActiveChatId(result.conversationId);
      setMobileView("chat");
      setShowDetailsPanel(false);
      setInboxToast({
        type: "success",
        message: result.existed
          ? "Opened existing WhatsApp conversation."
          : "WhatsApp conversation ready.",
      });
    },
    [
      activeFilter,
      searchQuery,
      setSearchQuery,
      selectedLabelIds.length,
      datePreset,
      resetDateFilter,
      setActiveChatId,
    ]
  );

  // Audition booking modal state
  const [showAuditionModal, setShowAuditionModal] = useState(false);
  const [auditionDate, setAuditionDate] = useState("");
  const [auditionTime, setAuditionTime] = useState("05:00 PM");
  const [auditionNotes, setAuditionNotes] = useState("");
  const [auditionBranch, setAuditionBranch] = useState("");
  const { branchGroups } = useBranches();
  const [isBookingAudition, setIsBookingAudition] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // Delivery error state for active chat
  const [sendError, setSendError] = useState<ParsedMetaError | null>(null);

  // WhatsApp Message Edit, Unsend & Reaction UI state
  const [editingMessage, setEditingMessage] = useState<{
    id: string;
    text: string;
    isMediaCaption?: boolean;
    mediaLabel?: "Photo" | "Video" | "Document";
    mentions?: MessageMention[];
    mentionAll?: boolean;
  } | null>(null);
  const [unsendingMessage, setUnsendingMessage] = useState<{
    id: string;
    text: string;
    hasAttachments: boolean;
  } | null>(null);
  const [isUnsending, setIsUnsending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    text: string;
    senderName?: string;
    isIncoming?: boolean;
    attachments?: any[];
  } | null>(null);
  const [activeReactionMenu, setActiveReactionMenu] = useState<{
    msgId: string;
    style: React.CSSProperties;
    anchorRect: DOMRect;
    isIncoming: boolean;
  } | null>(null);
  const [fullEmojiMenu, setFullEmojiMenu] = useState<{
    msgId: string;
    style: React.CSSProperties;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; fileName?: string } | null>(null);
  const [isDraggingOverChat, setIsDraggingOverChat] = useState(false);
  const [droppedFilesForInput, setDroppedFilesForInput] = useState<{
    chatId: string;
    files: File[];
    timestamp: number;
  } | null>(null);
  const handleClearDroppedFiles = useCallback(() => {
    setDroppedFilesForInput(null);
  }, []);
  const dragDepthRef = useRef(0);

  // Scroll only the inner chat container so outer <main>/layout containers can never be scrolled
  const [localTimelineDraft, setLocalTimelineDraft] = useState<ChatTimelineDraft | null>(null);
  const [dismissedServerDraft, setDismissedServerDraft] = useState<{
    chatId: string;
    text: string;
  } | null>(null);
  const [agentGenerating, setAgentGenerating] = useState<ComposerAgentId | null>(null);
  const [isSendingTimelineDraft, setIsSendingTimelineDraft] = useState(false);
  const [agentRewriteRequest, setAgentRewriteRequest] = useState<{
    id: number;
    agent: ComposerAgentId;
  } | null>(null);

  const isStrictChairman = normalizeRole(user?.role) === "chairman";
  const activeTimelineDraft = useMemo(() => {
    if (!activeConv || !isStrictChairman || activeConv.isGroup || isDedicatedWaInbox) {
      return null;
    }
    return resolveChatDraftState({
      chatId: activeConv.id,
      localDraft: localTimelineDraft,
      serverDraftText: activeConv.claudeDraftText,
      dismissedServerDraft,
    });
  }, [activeConv, dismissedServerDraft, isDedicatedWaInbox, isStrictChairman, localTimelineDraft]);

  const scrollChildIntoChatContainer = useCallback(
    (el: HTMLElement, block: "center" | "nearest", behavior: ScrollBehavior = "smooth") => {
      const container = chatScrollContainerRef.current;
      if (!container) return;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      if (block === "nearest") {
        if (eRect.top >= cRect.top && eRect.bottom <= cRect.bottom) return;
        const delta = eRect.top < cRect.top ? eRect.top - cRect.top : eRect.bottom - cRect.bottom;
        container.scrollBy({ top: delta, behavior });
        return;
      }
      const delta = eRect.top - cRect.top - (cRect.height - eRect.height) / 2;
      const effectiveBehavior: ScrollBehavior =
        behavior === "smooth" && Math.abs(delta) > cRect.height * 3 ? "auto" : behavior;
      container.scrollBy({ top: delta, behavior: effectiveBehavior });
    },
    []
  );

  // Smooth-scroll viewport to referenced original message and flash highlight the message bubble (WhatsApp / Telegram style)
  const scrollToMessage = useCallback(
    async (targetId: string) => {
      if (!targetId) return;
      const highlightEl = (el: HTMLElement) => {
        scrollChildIntoChatContainer(el, "center", "smooth");
        const bubble = (el.querySelector("[data-msg-bubble]") || el) as HTMLElement;
        if (bubble) {
          bubble.classList.remove("msg-jump-highlight");
          void bubble.offsetWidth; // Force reflow to cleanly restart the animation if clicked repeatedly
          bubble.classList.add("msg-jump-highlight");
          setTimeout(() => {
            bubble.classList.remove("msg-jump-highlight");
          }, 1500);
        }
      };

      const findMessageEl = (id: string): HTMLElement | null => {
        const container = chatScrollContainerRef.current;
        if (container && typeof CSS !== "undefined" && typeof CSS.escape === "function") {
          const scoped = container.querySelector<HTMLElement>(`#msg-${CSS.escape(id)}`);
          if (scoped) return scoped;
        }
        return document.getElementById(`msg-${id}`);
      };

      const waitAndHighlight = (id: string, attemptsLeft = 12) => {
        requestAnimationFrame(() => {
          const targetEl = findMessageEl(id);
          if (targetEl) {
            highlightEl(targetEl);
            return;
          }
          if (attemptsLeft > 1) {
            waitAndHighlight(id, attemptsLeft - 1);
          }
        });
      };

      const el = findMessageEl(targetId);
      if (el) {
        highlightEl(el);
        return;
      }

      // If the quoted message is in an older collapsed slice, expand the window to include it first
      const currentVisible = visibleActiveMessagesRef.current;
      const targetIdx = currentVisible.findIndex((m) => m.id === targetId);
      if (targetIdx >= 0) {
        const neededLimit = currentVisible.length - targetIdx + 10;
        setMessageLimitState((prev) => ({
          chatId: activeChatId,
          limit: Math.max(
            prev.chatId === activeChatId ? prev.limit : INITIAL_VISIBLE_MESSAGES,
            neededLimit
          ),
        }));
        waitAndHighlight(targetId);
        return;
      }

      // If the quoted message predates the server-paginated slice, fetch full history and jump
      if (activeChatId && hasMoreServerMessages) {
        const originChatId = activeChatId;
        await fetchFullChatMessages(originChatId);
        if (activeChatIdRef.current !== originChatId) return;
        setMessageLimitState({
          chatId: originChatId,
          limit: Number.MAX_SAFE_INTEGER,
        });
        waitAndHighlight(targetId);
      }
    },
    [activeChatId, fetchFullChatMessages, hasMoreServerMessages, scrollChildIntoChatContainer]
  );

  const chatSearch = useChatMessageSearch({
    conversationId: activeConv?.id ?? null,
    messages: visibleActiveMessages,
    channel: activeConv?.channel,
    hasMoreServerMessages,
    fetchFullHistory: fetchFullChatMessages,
    onJumpToMessage: scrollToMessage,
  });

  // Compute clamped fixed coordinates so reaction bars & emoji pickers NEVER clip under the header or edges
  const computeReactionBarStyle = useCallback(
    (anchorRect: DOMRect, isIncoming: boolean, barWidth = 284): React.CSSProperties => {
      const BAR_W = barWidth;
      const BAR_H = 46;
      const containerRect = chatScrollContainerRef.current?.getBoundingClientRect();
      const minTop = (containerRect ? containerRect.top : 64) + 8;
      const maxBottom = (containerRect ? containerRect.bottom : window.innerHeight - 70) - 8;
      const minLeft = (containerRect ? containerRect.left : 0) + 12;
      const maxRight = (containerRect ? containerRect.right : window.innerWidth) - 12;

      // Place above if there's enough room below the chat header; otherwise flip below the message!
      let top = anchorRect.top - BAR_H - 8;
      if (top < minTop) {
        top = Math.min(maxBottom - BAR_H, anchorRect.bottom + 8);
      }

      let left = isIncoming ? anchorRect.left : anchorRect.right - BAR_W;
      left = Math.max(minLeft, Math.min(left, maxRight - BAR_W));

      return { top, left };
    },
    []
  );

  const computeFullPickerStyle = useCallback((anchorRect: DOMRect, isIncoming: boolean): React.CSSProperties => {
    const PICKER_W = typeof window !== "undefined" && window.innerWidth < 640 ? 300 : 330;
    const PICKER_H = 304;
    const containerRect = chatScrollContainerRef.current?.getBoundingClientRect();
    const minTop = (containerRect ? containerRect.top : 64) + 8;
    const maxBottom = (containerRect ? containerRect.bottom : window.innerHeight - 70) - 8;
    const minLeft = (containerRect ? containerRect.left : 0) + 12;
    const maxRight = (containerRect ? containerRect.right : window.innerWidth) - 12;

    const spaceAbove = anchorRect.top - minTop;
    const spaceBelow = maxBottom - anchorRect.bottom;

    let top: number;
    if (spaceAbove >= PICKER_H + 8) {
      top = anchorRect.top - PICKER_H - 8;
    } else if (spaceBelow >= PICKER_H + 8) {
      top = anchorRect.bottom + 8;
    } else {
      top = Math.max(minTop, Math.min(anchorRect.bottom + 8, maxBottom - PICKER_H));
    }

    let left = isIncoming ? anchorRect.left : anchorRect.right - PICKER_W;
    left = Math.max(minLeft, Math.min(left, maxRight - PICKER_W));

    return { top, left };
  }, []);

  // Clear delivery error, reply context, and active message menus when switching chats
  useEffect(() => {
    setSendError(null);
    setEditingMessage(null);
    setReplyingTo(null);
    setActiveReactionMenu(null);
    setFullEmojiMenu(null);
    setDroppedFilesForInput(null);
    setIsDraggingOverChat(false);
    dragDepthRef.current = 0;
    setShowGroupHistorySync(false);
    setGroupInfoModalState({ open: false, initialMember: null });
  }, [activeChatId]);

  // Dismiss quick reaction pill when clicking outside
  useEffect(() => {
    if (!activeReactionMenu) return;
    const handleClickOutside = () => {
      setActiveReactionMenu(null);
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, [activeReactionMenu]);

  useEffect(() => {
    if (!showAuditionModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isBookingAudition) {
        setShowAuditionModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showAuditionModal, isBookingAudition]);

  const handleOpenBookingModal = () => {
    if (!activeConv) return;
    const defaults = buildBookingModalDefaults(activeConv);
    setAuditionDate(defaults.date);
    setAuditionTime(defaults.time);
    setAuditionNotes(defaults.notes);
    setAuditionBranch(defaults.branch);
    setBookingError(null);
    setShowAuditionModal(true);
  };

  const handleConfirmBooking = async () => {
    if (!activeConv || isReadOnly || isBookingAudition) return;
    setIsBookingAudition(true);
    setBookingError(null);
    try {
      const bookingPatch = buildAuditionBookingPatch(activeConv, {
        date: auditionDate,
        time: auditionTime,
        notes: auditionNotes,
        branch: auditionBranch,
      });
      const res = await patchConversation(activeConv.id, bookingPatch);
      if (!res.ok) {
        setBookingError(res.error || "Could not save audition schedule. Please try again.");
        return;
      }
      syncAuditionSlotCacheOnUpdate(activeConv.id, {
        auditionDate: bookingPatch.auditionDate,
        clearStatusOverride: true,
        clearClosedSlot: true,
      });
      setShowAuditionModal(false);
    } catch (err) {
      console.error("Failed to book audition:", err);
      setBookingError("Could not save audition schedule. Please try again.");
    } finally {
      setIsBookingAudition(false);
    }
  };

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const container = chatScrollContainerRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior });
  }, []);

  // Scroll to bottom only on chat switch or when a new message arrives at the tail —
  // never when older paginated messages are prepended at the top.
  const lastActiveMsgId =
    activeMessages && activeMessages.length > 0
      ? activeMessages[activeMessages.length - 1].id
      : null;
  const prevChatScrollSigRef = useRef<{ chatId: string | null; lastMsgId: string | null }>({
    chatId: null,
    lastMsgId: null,
  });
  useEffect(() => {
    if (!activeChatId || !lastActiveMsgId) {
      prevChatScrollSigRef.current = { chatId: activeChatId, lastMsgId: null };
      return;
    }
    const prev = prevChatScrollSigRef.current;
    if (prev.chatId !== activeChatId || prev.lastMsgId !== lastActiveMsgId) {
      prevChatScrollSigRef.current = { chatId: activeChatId, lastMsgId: lastActiveMsgId };
      scrollToBottom("auto");
    }
  }, [activeChatId, lastActiveMsgId, scrollToBottom]);

  // Context-aware scroll anchor: preserves reading position for top messages, and keeps bottom in view
  const isNearBottomRef = useRef(true);

  const handleChatScroll = useCallback(() => {
    if (!chatScrollContainerRef.current) return;
    if (activeReactionMenu) setActiveReactionMenu(null);
    if (fullEmojiMenu) setFullEmojiMenu(null);

    const c = chatScrollContainerRef.current;
    isNearBottomRef.current = c.scrollHeight - c.scrollTop - c.clientHeight <= 140;
  }, [activeReactionMenu, fullEmojiMenu]);

  const pinChatToBottomIfNear = useCallback(() => {
    const container = chatScrollContainerRef.current;
    if (!container || !isNearBottomRef.current) return;
    container.scrollTop = container.scrollHeight;
  }, []);

  const mobileChatViewport = useMobileKeyboardViewport({
    enabled: !isMdUp && mobileView === "chat" && Boolean(activeConv),
    onViewportChange: ({ isKeyboardOpen }) => {
      if (!isNearBottomRef.current && !isKeyboardOpen) return;
      pinChatToBottomIfNear();
      if (isKeyboardOpen) {
        requestAnimationFrame(pinChatToBottomIfNear);
        setTimeout(pinChatToBottomIfNear, 120);
      }
    },
  });

  // On mobile, keep the latest messages pinned when the message list height shrinks
  // (keyboard opening, composer growing to multiline, or reply/attachment bar appearing).
  useEffect(() => {
    if (isMdUp || mobileView !== "chat" || !activeConv) return;
    const container = chatScrollContainerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    let prevHeight = container.clientHeight;
    const observer = new ResizeObserver(() => {
      const nextHeight = container.clientHeight;
      if (nextHeight !== prevHeight) {
        const shrunk = nextHeight < prevHeight;
        prevHeight = nextHeight;
        if (shrunk && isNearBottomRef.current) {
          container.scrollTop = container.scrollHeight;
        }
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [isMdUp, mobileView, activeConv]);

  useEffect(() => {
    if (!chatScrollContainerRef.current) return;

    const timer = setTimeout(() => {
      if (replyingTo?.id) {
        if (isNearBottomRef.current) {
          // If the user was already watching the latest messages at the bottom, keep bottom in view
          scrollToBottom("smooth");
        } else {
          // If the user replied to an older message at the top/middle, anchor to THAT message so it never jumps
          const targetEl = document.getElementById(`msg-${replyingTo.id}`);
          if (targetEl) {
            scrollChildIntoChatContainer(targetEl, "nearest", "smooth");
          }
        }
      } else if (isNearBottomRef.current) {
        scrollToBottom("smooth");
      }
    }, 60);

    return () => clearTimeout(timer);
  }, [replyingTo, scrollToBottom, scrollChildIntoChatContainer]);

  const prevTimelineDraftSigRef = useRef<string>("");
  useEffect(() => {
    const sig = activeTimelineDraft ? `${activeTimelineDraft.chatId}:${activeTimelineDraft.text}` : "";
    if (!sig || sig === prevTimelineDraftSigRef.current) {
      prevTimelineDraftSigRef.current = sig;
      return;
    }
    prevTimelineDraftSigRef.current = sig;
    const t = setTimeout(() => {
      scrollToBottom("smooth");
    }, 40);
    return () => clearTimeout(t);
  }, [activeTimelineDraft, scrollToBottom]);

  const handleRefreshParticipants = useCallback(async () => {
    if (!activeConv || !activeConv.isGroup || activeConv.channel !== "WA") return;
    setIsLoadingParticipants(true);
    try {
      await fetchGroupParticipants(activeConv.id, { forceRefresh: true });
    } finally {
      setIsLoadingParticipants(false);
    }
  }, [activeConv, fetchGroupParticipants]);

  const handleOpenGroupInfo = useCallback(
    (initialMember: GroupParticipant | null = null) => {
      if (!activeConv || !activeConv.isGroup || activeConv.channel !== "WA") return;
      setGroupInfoModalState({ open: true, initialMember });
      setShowDetailsPanel(true);
      if (!activeConv.groupParticipants || activeConv.groupParticipants.length === 0) {
        handleRefreshParticipants();
      }
    },
    [activeConv, handleRefreshParticipants]
  );

  const handleSelectMemberConversation = useCallback(
    (targetConvId: string, options?: { preserveInstructorReturn?: boolean }) => {
      if (!targetConvId) return;
      if (!options?.preserveInstructorReturn) {
        setInstructorReturnContext(null);
      }
      if (activeFilter !== "All") {
        setActiveFilter("All");
      }
      setGroupInfoModalState({ open: false, initialMember: null });
      setActiveChatId(targetConvId);
      setMobileView("chat");
      setShowDetailsPanel(false);
      if (isDedicatedWaInbox) {
        markConversationAsRead(targetConvId);
      }
    },
    [activeFilter, setActiveChatId, isDedicatedWaInbox, markConversationAsRead]
  );

  const handleSendReply = useCallback(
    async (
      textToSend: string,
      attachments?: OutgoingAttachmentPayload[],
      replyTo?: { id: string; text: string; senderName?: string; isIncoming?: boolean },
      mentionPayload?: { mentions?: MessageMention[]; mentionAll?: boolean }
    ): Promise<boolean> => {
      const hasText = Boolean(textToSend && textToSend.trim());
      const hasAttachments = Boolean(attachments && attachments.length > 0);
      if (isReadOnly || (!hasText && !hasAttachments) || !activeConv || !canSendMessages) return false;

      const chatId = activeConv.id;

      // Auto-assign to staff on first reply to unassigned conversation (optimistic 0ms update)
      if (canHandleAssignment && !isAssigned && user?.name) {
        patchConversation(chatId, { agent: user.name });
      }

      setSendError(null);
      setReplyingTo(null);

      // 0ms Synchronous Threaded Reply context resolution: ensure text, author and direction are 100% complete immediately
      let resolvedReplyTo = replyTo;
      if (replyTo) {
        const refMsg = activeConv.messages.find((m) => m.id === replyTo.id);
        const quoteAuthor =
          replyTo.senderName ||
          (replyTo.isIncoming !== false
            ? refMsg?.senderName || activeConv.leadName || activeConv.profileName || activeConv.name || "Customer"
            : "You");
        const quoteText =
          replyTo.text && replyTo.text !== "Attachment"
            ? replyTo.text
            : refMsg?.text || (refMsg?.attachments?.length ? "Attachment" : replyTo.text || "Message");
        resolvedReplyTo = {
          id: replyTo.id,
          text: quoteText,
          senderName: quoteAuthor,
          isIncoming: replyTo.isIncoming !== undefined ? replyTo.isIncoming : Boolean(refMsg?.isIncoming),
        };
      }

      // 1. Insert 0ms optimistic message(s) so photos/files/text appear in the thread immediately
      const now = Date.now();
      const timeStr = new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const tempIds: string[] = [];

      if (hasAttachments && attachments) {
        const optimisticMsgs = attachments.map((att, idx) => {
          const tempId = `temp_${now}_${idx}`;
          tempIds.push(tempId);
          const captionForThis = idx === 0 ? textToSend.trim() : "";
          const displayText =
            captionForThis ||
            (att.type === "image"
              ? "Photo"
              : att.type === "video"
              ? "Video"
              : att.type === "audio"
              ? "Voice message"
              : att.fileName || "File");
          return {
            id: tempId,
            text: displayText,
            attachments: [
              {
                type: att.type,
                url: att.previewUrl || att.url,
                fileName: att.fileName,
                mimeType: att.mimeType,
                fileSize: att.fileSize,
              },
            ],
            time: timeStr,
            timestamp: now + idx,
            isIncoming: false,
            status: "pending" as const,
            senderName: user?.name || "Staff",
            mentions: idx === 0 ? mentionPayload?.mentions : undefined,
            mentionAll: idx === 0 ? Boolean(mentionPayload?.mentionAll) : undefined,
            replyTo: idx === 0 && resolvedReplyTo ? resolvedReplyTo : undefined,
          };
        });
        addOptimisticMessages(chatId, optimisticMsgs);
      } else {
        const tempId = `temp_${now}_0`;
        tempIds.push(tempId);
        addOptimisticMessages(chatId, [
          {
            id: tempId,
            text: textToSend.trim(),
            attachments: [],
            time: timeStr,
            timestamp: now,
            isIncoming: false,
            status: "pending" as const,
            senderName: user?.name || "Staff",
            mentions: mentionPayload?.mentions,
            mentionAll: Boolean(mentionPayload?.mentionAll),
            replyTo: resolvedReplyTo || undefined,
          },
        ]);
      }

      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };

        // Strip local blob previewUrl before sending JSON to server
        const serverAttachments = hasAttachments
          ? attachments!.map(({ previewUrl: _p, ...rest }) => rest)
          : undefined;

        const res = await authFetch(`/api/messages/${chatId}/reply`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            text: textToSend,
            channel: activeConv.channel,
            attachments: serverAttachments,
            replyTo: resolvedReplyTo || undefined,
            mentions: mentionPayload?.mentions,
            mentionAll: Boolean(mentionPayload?.mentionAll),
          }),
        });
        if (res.ok) {
          const json = await res.json().catch(() => null);
          const confirmedList = buildConfirmedReplyMessages(
            json,
            textToSend,
            user?.name,
            resolvedReplyTo
          );
          finalizeOptimisticMessages(chatId, tempIds, confirmedList);
          return true;
        } else {
          finalizeOptimisticMessages(chatId, tempIds);
          const data = await res.json().catch(() => null);
          const parsed = formatMetaErrorMessage(data || { error: `Request failed (HTTP ${res.status})` });
          if (activeChatIdRef.current === chatId) {
            setSendError(parsed);
          }
          return false;
        }
      } catch (err) {
        console.error("Failed to send reply:", err);
        finalizeOptimisticMessages(chatId, tempIds);
        if (activeChatIdRef.current === chatId) {
          setSendError({
            title: "Network error",
            message: "Could not reach the server to send your reply.",
            actionHint: "Please check your internet connection and try again.",
          });
        }
        return false;
      }
    },
    [
      isReadOnly,
      activeConv,
      canSendMessages,
      isAdmission,
      isAssigned,
      user?.name,
      patchConversation,
      authFetch,
      addOptimisticMessages,
      finalizeOptimisticMessages,
    ]
  );

  const handleSendTimelineDraft = useCallback(
    async (draftTextToSend: string) => {
      if (!activeConv || !draftTextToSend.trim() || isSendingTimelineDraft) return;
      const targetChatId = activeConv.id;
      const prevLocal = localTimelineDraft;
      const prevServerDraft = activeConv.claudeDraftText || "";
      const draftAgent = activeTimelineDraft?.agent || "admissions";

      setIsSendingTimelineDraft(true);
      if (prevServerDraft) {
        setDismissedServerDraft({ chatId: targetChatId, text: prevServerDraft });
      }
      setLocalTimelineDraft(null);

      const ok = await handleSendReply(draftTextToSend);
      setIsSendingTimelineDraft(false);

      if (ok) {
        if (prevServerDraft) {
          void updateConversationClaude(targetChatId, { clearDraft: true });
        }
      } else {
        setDismissedServerDraft(null);
        setLocalTimelineDraft(
          prevLocal && prevLocal.chatId === targetChatId
            ? prevLocal
            : { chatId: targetChatId, agent: draftAgent, text: draftTextToSend }
        );
      }
    },
    [
      activeConv,
      activeTimelineDraft?.agent,
      handleSendReply,
      isSendingTimelineDraft,
      localTimelineDraft,
      updateConversationClaude,
    ]
  );

  const handleDiscardTimelineDraft = useCallback(() => {
    if (!activeConv) return;
    const targetChatId = activeConv.id;
    setLocalTimelineDraft(null);
    if (activeConv.claudeDraftText) {
      setDismissedServerDraft({ chatId: targetChatId, text: activeConv.claudeDraftText });
      void updateConversationClaude(targetChatId, { clearDraft: true });
    }
  }, [activeConv, updateConversationClaude]);

  const handleSaveEditMessage = useCallback(
    async (
      messageId: string,
      newText: string,
      mentionPayload?: { mentions?: MessageMention[]; mentionAll?: boolean }
    ): Promise<boolean> => {
      if (!activeConv || isReadOnly) return false;
      const originChatId = activeConv.id;
      setSendError(null);
      const res = await editMessage(originChatId, messageId, newText, mentionPayload);
      if (!res.ok) {
        if (activeChatIdRef.current === originChatId) {
          setSendError({
            title: "Could not edit message",
            message: res.error || "WhatsApp could not apply this edit.",
            actionHint: res.actionHint,
          });
        }
        return false;
      }
      if (activeChatIdRef.current === originChatId) {
        setEditingMessage((prev) => (prev?.id === messageId ? null : prev));
      }
      return true;
    },
    [activeConv, isReadOnly, editMessage, setEditingMessage, setSendError]
  );

  const handleConfirmUnsendMessage = useCallback(async () => {
    if (!activeConv || !unsendingMessage || isReadOnly || isUnsending) return;
    const originChatId = activeConv.id;
    const targetId = unsendingMessage.id;
    setIsUnsending(true);
    setSendError(null);
    if (editingMessage?.id === targetId) setEditingMessage(null);
    if (replyingTo?.id === targetId) setReplyingTo(null);
    setUnsendingMessage(null);

    try {
      const res = await unsendMessage(originChatId, targetId);
      if (!res.ok && activeChatIdRef.current === originChatId) {
        setSendError({
          title: "Could not delete message",
          message: res.error || "WhatsApp only allows deleting messages within 48 hours of sending.",
        });
      }
    } finally {
      setIsUnsending(false);
    }
  }, [activeConv, unsendingMessage, isReadOnly, isUnsending, editingMessage?.id, replyingTo?.id, unsendMessage]);

  const handleReactToMessage = useCallback(
    async (messageId: string, emoji: string) => {
      const currConv = activeConvRef.current;
      if (!currConv || isReadOnly) return;
      const originChatId = currConv.id;
      setActiveReactionMenu(null);
      setFullEmojiMenu(null);
      setSendError(null);
      if (emoji) recordRecentEmoji(emoji);
      const res = await reactToMessage(originChatId, messageId, emoji);
      if (!res.ok && activeChatIdRef.current === originChatId) {
        setSendError({
          title: "Could not update reaction",
          message: res.error || "Failed to send reaction.",
          actionHint: res.actionHint,
        });
      }
    },
    [isReadOnly, reactToMessage, setSendError]
  );

  const handleToggleReactionMenu = useCallback(
    (msgId: string, anchorRect: DOMRect, isIncoming: boolean) => {
      setFullEmojiMenu(null);
      setActiveReactionMenu((prev) => {
        if (prev?.msgId === msgId) return null;
        const barWidth = activeConvRef.current?.channel === "IG" ? 56 : 284;
        const style = computeReactionBarStyle(anchorRect, isIncoming, barWidth);
        return { msgId, style, anchorRect, isIncoming };
      });
    },
    [computeReactionBarStyle]
  );

  const handleOpenFullEmojiPicker = useCallback(
    (msgId: string, anchorRect: DOMRect, isIncoming: boolean) => {
      const style = computeFullPickerStyle(anchorRect, isIncoming);
      setActiveReactionMenu(null);
      setFullEmojiMenu({ msgId, style });
    },
    [computeFullPickerStyle]
  );

  const handleCloseFullEmojiPicker = useCallback(() => {
    setFullEmojiMenu(null);
  }, []);

  const handleStartEditMessage = useCallback(
    (msg: CRMMessage) => {
      setActiveReactionMenu(null);
      setFullEmojiMenu(null);
      setReplyingTo(null);
      setSendError(null);
      const eligibility = getWhatsAppEditEligibility(msg, activeConvRef.current?.channel || "WA");
      setEditingMessage({
        id: msg.id,
        text: eligibility.initialText,
        isMediaCaption: eligibility.isMediaCaption,
        mediaLabel: eligibility.mediaLabel,
        mentions: msg.mentions,
        mentionAll: msg.mentionAll,
      });
    },
    [setEditingMessage, setReplyingTo, setSendError]
  );

  const handleStartUnsendMessage = useCallback(
    (msg: CRMMessage) => {
      setActiveReactionMenu(null);
      setFullEmojiMenu(null);
      setUnsendingMessage({
        id: msg.id,
        text: msg.text || "",
        hasAttachments: Boolean(msg.attachments && msg.attachments.length > 0),
      });
    },
    [setUnsendingMessage]
  );

  const handleOpenLightbox = useCallback(
    (img: { url: string; fileName: string }) => {
      setLightboxImage(img);
    },
    [setLightboxImage]
  );

  const handleOpenReceiptPreview = useCallback(
    (doc: PreviewableReceipt) => {
      setPreviewReceiptDoc(doc);
    },
    []
  );

  const handleCopyMessage = useCallback((messageId: string, text: string) => {
    if (!text || typeof navigator === "undefined") return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsgId(messageId);
    setTimeout(() => {
      setCopiedMsgId((prev) => (prev === messageId ? null : prev));
    }, 1500);
  }, []);

  const handleStartReply = useCallback(
    (msg: CRMMessage) => {
      const currConv = activeConvRef.current;
      if (!currConv || !canSendMessages || isReadOnly) return;
      setActiveReactionMenu(null);
      setFullEmojiMenu(null);
      setEditingMessage(null);
      const isIncoming = Boolean(msg.isIncoming);
      const quoteAuthor = isIncoming
        ? currConv.isGroup
          ? msg.senderName || "Group Member"
          : currConv.leadName || currConv.profileName || currConv.name || "Customer"
        : "You";

      setReplyingTo({
        id: msg.id,
        text: msg.text || (msg.attachments?.length ? "Attachment" : ""),
        senderName: quoteAuthor,
        isIncoming,
        attachments: msg.attachments,
      });

      // Clear any accidental text selection caused by double clicking
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }

      // Smooth micro-pulse for 0ms tactile visual feedback on the quoted bubble
      const el = document.getElementById(`msg-${msg.id}`);
      if (el) {
        const bubble = (el.querySelector("[data-msg-bubble]") || el) as HTMLElement;
        bubble.classList.add("scale-[0.985]", "ring-2", "ring-[#0066FF]/60", "transition-all", "duration-100");
        setTimeout(() => {
          bubble.classList.remove("scale-[0.985]", "ring-2", "ring-[#0066FF]/60");
        }, 180);
      }
    },
    [canSendMessages, isReadOnly, setEditingMessage, setReplyingTo]
  );

  const handleSelectConv = useCallback(
    (id: string) => {
      if (!canAutoFocusChatComposerInBrowser()) {
        blurActiveTextInput();
      }
      setInstructorReturnContext(null);
      setActiveChatId(id);
      setMobileView("chat");
      setShowDetailsPanel(false);
      if (isDedicatedWaInbox) {
        markConversationAsRead(id);
      }
      if (isOperationInbox) {
        const summary = operationSummaryMap[id];
        if (isInstructorChatSummary(summary)) {
          void loadInstructorRoster(summary.instructorId);
        } else if (isStudentChatSummary(summary)) {
          void loadConversationPanel(id);
        }
      }
    },
    [
      setActiveChatId,
      isDedicatedWaInbox,
      markConversationAsRead,
      isOperationInbox,
      operationSummaryMap,
      loadInstructorRoster,
      loadConversationPanel,
    ]
  );

  const handlePrefetchConv = useCallback(
    (id: string) => {
      prefetchChatMessages(id);
      if (isOperationInbox) {
        const summary = operationSummaryMap[id];
        if (isInstructorChatSummary(summary)) {
          prefetchInstructorRoster(summary.instructorId);
        } else if (isStudentChatSummary(summary)) {
          prefetchConversationPanel(id);
        }
      }
    },
    [
      prefetchChatMessages,
      isOperationInbox,
      operationSummaryMap,
      prefetchInstructorRoster,
      prefetchConversationPanel,
    ]
  );

  const operationAvatarByConvId = useMemo(() => {
    if (!isOperationInbox) return {} as Record<string, string | null>;
    const map: Record<string, string | null> = {};
    for (const c of operationConversations) {
      if (c.isGroup) continue;
      const url = getConversationAvatarUrl(c);
      if (url && !failedAvatarUrls[url]) {
        map[c.id] = url;
      }
    }
    return map;
  }, [isOperationInbox, operationConversations, failedAvatarUrls]);

  const operationNameByConvId = useMemo(() => {
    if (!isOperationInbox) return {} as Record<string, string | null>;
    const map: Record<string, string | null> = {};
    for (const c of operationConversations) {
      const preferred =
        c.leadName && !isPhoneLikeDisplayName(c.leadName)
          ? c.leadName.trim()
          : c.name && !isPhoneLikeDisplayName(c.name)
          ? c.name.trim()
          : null;
      if (preferred) {
        map[c.id] = preferred;
      }
    }
    return map;
  }, [isOperationInbox, operationConversations]);

  const activeOperationSummary =
    isOperationInbox && activeConv ? operationSummaryMap[activeConv.id] ?? null : null;
  const activeInstructorSummary = isInstructorChatSummary(activeOperationSummary)
    ? activeOperationSummary
    : null;
  const activeStudentSummary = isStudentChatSummary(activeOperationSummary)
    ? activeOperationSummary
    : null;
  const activeInstructorId = activeInstructorSummary?.instructorId ?? null;
  const activeInstructorRosterState = getInstructorRosterState(activeInstructorId);
  const activeStudentPanelState = getConversationPanelState(
    activeStudentSummary && activeConv ? activeConv.id : null
  );
  const activeHistoryState = getStudentHistoryState(historyModalStudent?.studentId);
  const activeInstructorReturn = useMemo(
    () => getActiveInstructorReturnContext(instructorReturnContext, activeConv?.id),
    [instructorReturnContext, activeConv?.id]
  );

  const saveInstructorViewState = useCallback(
    (convId: string, nextState: InstructorSidebarViewState) => {
      setInstructorViewStates((prev) => {
        const curr = prev[convId];
        if (
          curr &&
          curr.searchOpen === nextState.searchOpen &&
          curr.searchQuery === nextState.searchQuery &&
          curr.trackFilter === nextState.trackFilter &&
          curr.showPausedSection === nextState.showPausedSection &&
          curr.scrollTop === nextState.scrollTop
        ) {
          return prev;
        }
        return { ...prev, [convId]: nextState };
      });
    },
    []
  );

  const handleSelectInstructorStudent = useCallback(
    async (
      student: OperationInstructorRosterStudent,
      viewState: InstructorSidebarViewState
    ) => {
      const originConv = activeConv;
      const originConvId = originConv?.id ?? null;
      const originDisplayName = originConv
        ? getEditableLeadDisplayName(originConv)
        : activeInstructorSummary?.instructorName ?? "Instructor";
      const originPreviousFilter = activeFilter;
      const originOverlayOpen = !canDockDetails;

      if (originConvId) {
        saveInstructorViewState(originConvId, viewState);
        setInstructorSidebarTabs((prev) =>
          prev[originConvId] === "students" ? prev : { ...prev, [originConvId]: "students" }
        );
      }

      const navigateToStudent = (targetConvId: string) => {
        handleSelectMemberConversation(targetConvId, { preserveInstructorReturn: true });
        if (originConvId && targetConvId !== originConvId) {
          setInstructorReturnContext({
            instructorConvId: originConvId,
            instructorDisplayName: originDisplayName,
            studentConvId: targetConvId,
            previousFilter: originPreviousFilter,
            restoreOverlayPanel: originOverlayOpen,
          });
        } else {
          setInstructorReturnContext(null);
        }
      };

      if (student.directConversationId) {
        navigateToStudent(student.directConversationId);
        return;
      }
      if (isReadOnly || openingStudentId) return;

      setOpeningStudentId(student.studentId);
      try {
        const res = await openOperationStudentInbox(student.studentId);
        if (!res.ok || !res.conversationId) {
          setInboxToast({
            type: "error",
            message: res.error || "Could not open 1:1 WhatsApp chat for this student.",
          });
          return;
        }
        // Only navigate if the user is still on the originating instructor chat
        if (originConvId && activeConvRef.current?.id !== originConvId) {
          return;
        }
        navigateToStudent(res.conversationId);
        if (activeInstructorId) {
          void loadInstructorRoster(activeInstructorId, { force: true, silent: true });
        }
      } finally {
        setOpeningStudentId(null);
      }
    },
    [
      activeConv,
      activeInstructorSummary?.instructorName,
      activeFilter,
      canDockDetails,
      saveInstructorViewState,
      handleSelectMemberConversation,
      isReadOnly,
      openingStudentId,
      openOperationStudentInbox,
      activeInstructorId,
      loadInstructorRoster,
    ]
  );

  // Trigger initial load when an instructor chat is already selected as summaryMap hydrates
  useEffect(() => {
    if (!isOperationInbox || !activeInstructorId) return;
    if (activeInstructorRosterState.status === "idle") {
      void loadInstructorRoster(activeInstructorId);
    }
  }, [
    isOperationInbox,
    activeInstructorId,
    activeInstructorRosterState.status,
    loadInstructorRoster,
  ]);

  // Trigger initial load when a student chat is selected or summaryMap hydrates
  const activeStudentConvId = activeStudentSummary && activeConv ? activeConv.id : null;
  const activePrimaryStudentId = activeStudentSummary?.studentIds?.[0] ?? null;
  const canSendPaymentToFinance =
    isOperationInbox && !isReadOnly && canSubmitPaymentVerificationRole(user?.role);
  const canCreateOperationTask =
    isOperationInbox && !isReadOnly && canEditOperationTasksRole(user?.role);
  const canReviewFinancePayments =
    isFinanceInbox && !isReadOnly && canReviewPaymentVerificationRole(user?.role);

  const studentPaymentVerifications = usePaymentVerifications({
    enabled: isOperationInbox && Boolean(activeStudentConvId),
    studentId:
      activeStudentSummary && activeStudentSummary.studentIds.length === 1
        ? activePrimaryStudentId
        : null,
    conversationId:
      activeStudentSummary && activeStudentSummary.studentIds.length > 1
        ? activeStudentConvId
        : null,
  });

  const activeChatTasks = useOperationTasks({
    enabled: isOperationInbox && Boolean(activeStudentConvId),
    conversationId: activeStudentConvId || "",
  });

  const activeOpenChatTasks = useMemo(
    () => activeChatTasks.items.filter((t) => t.status !== "done"),
    [activeChatTasks.items]
  );

  const selectedSidebarTask: OperationTask | null = useMemo(
    () =>
      selectedSidebarTaskId
        ? activeChatTasks.items.find((t) => t.id === selectedSidebarTaskId) ?? null
        : null,
    [activeChatTasks.items, selectedSidebarTaskId]
  );

  const financePaymentQueue = usePaymentVerifications({
    enabled: isFinanceInbox,
  });

  const activeReceiptCandidates = useMemo(
    () =>
      isOperationInbox && activeConv
        ? extractRecentReceiptCandidates(activeConv.messages || [])
        : [],
    [isOperationInbox, activeConv]
  );

  const handleCreatePaymentVerification = useCallback(
    async (payload: CreatePaymentVerificationInput) => {
      const res = await studentPaymentVerifications.createRequest(payload);
      if (res.ok) {
        setInboxToast({
          type: "success",
          message: `Payment check (${payload.amountSar.toLocaleString()} SAR) sent to Finance`,
        });
      }
      return res;
    },
    [studentPaymentVerifications]
  );

  const handleCancelPaymentVerification = useCallback(
    async (requestId: string) => {
      if (cancellingPaymentId) return;
      setCancellingPaymentId(requestId);
      try {
        const res = await studentPaymentVerifications.cancelRequest(requestId);
        if (res.ok) {
          setInboxToast({ type: "success", message: "Pending payment check cancelled" });
        } else {
          setInboxToast({
            type: "error",
            message: res.error || "Could not cancel payment check.",
          });
        }
      } finally {
        setCancellingPaymentId(null);
      }
    },
    [cancellingPaymentId, studentPaymentVerifications]
  );

  const handleReviewFinancePayment = useCallback(
    async (requestId: string, payload: ReviewPaymentVerificationInput) => {
      const res = await financePaymentQueue.reviewRequest(requestId, payload);
      if (res.ok) {
        setInboxToast({
          type: "success",
          message:
            payload.status === "paid"
              ? "Payment confirmed as Paid — Operations updated automatically"
              : "Payment marked as Not Paid — Operations notified",
        });
      }
      return res;
    },
    [financePaymentQueue]
  );

  useEffect(() => {
    if (!isOperationInbox || !activeStudentConvId) return;
    if (activeStudentPanelState.status === "idle") {
      void loadConversationPanel(activeStudentConvId);
    }
  }, [
    isOperationInbox,
    activeStudentConvId,
    activeStudentPanelState.status,
    loadConversationPanel,
  ]);

  const handleOpenStudentFullHistory = useCallback(
    (studentId: string) => {
      if (!studentId) return;
      const panelData =
        activeStudentPanelState.status === "idle" ? null : activeStudentPanelState.data;
      const foundStudent = panelData?.students?.find((s) => s.studentId === studentId);
      const fallbackName =
        foundStudent?.studentName ||
        activeStudentSummary?.studentNames?.[0] ||
        (activeConv ? getEditableLeadDisplayName(activeConv) : "");
      setHistoryModalStudent({ studentId, studentName: fallbackName });
      void loadStudentHistory(studentId);
    },
    [activeStudentPanelState, activeStudentSummary, activeConv, loadStudentHistory]
  );

  // Queue WhatsApp 1:1 profile picture resolution for assigned students missing a cached WA photo
  const activeInstructorTab =
    activeConv && activeInstructorSummary
      ? resolveInstructorSidebarTab(instructorSidebarTabs, activeConv.id)
      : "details";
  useEffect(() => {
    if (!isOperationInbox || !activeInstructorId || activeInstructorTab !== "students") return;
    const rosterData =
      activeInstructorRosterState.status === "idle" ? null : activeInstructorRosterState.data;
    if (!rosterData) return;

    const missingDirectIds: string[] = [];
    for (const student of [...rosterData.activeStudents, ...rosterData.pausedOrFrozenStudents]) {
      const cid = student.directConversationId;
      if (!cid) continue;
      if (!operationAvatarByConvId[cid] && !student.whatsappProfilePic) {
        missingDirectIds.push(cid);
      }
    }
    if (missingDirectIds.length > 0) {
      queueConversationAvatars(missingDirectIds);
    }
  }, [
    isOperationInbox,
    activeInstructorId,
    activeInstructorTab,
    activeInstructorRosterState,
    operationAvatarByConvId,
    queueConversationAvatars,
  ]);

  const handleBackToList = useCallback(() => {
    setInstructorReturnContext(null);
    setMobileView("list");
    setShowDetailsPanel(false);
    setGroupInfoModalState({ open: false, initialMember: null });
    setActiveChatId(null);
  }, [setActiveChatId]);

  const bucketCtxRef = useRef({ conversations, activeChatId, activeFilter });
  useEffect(() => {
    bucketCtxRef.current = { conversations, activeChatId, activeFilter };
  }, [conversations, activeChatId, activeFilter]);

  const handleReturnToInstructor = useCallback(() => {
    const ctx = activeInstructorReturn;
    if (!ctx) return;

    if (!canAutoFocusChatComposerInBrowser()) {
      blurActiveTextInput();
    }

    const { conversations: currConvs, activeFilter: currFilter } = bucketCtxRef.current;
    const instructorConv = currConvs.find((c) => c.id === ctx.instructorConvId);
    if (
      ctx.previousFilter !== currFilter &&
      instructorConv &&
      matchesInboxFilter(instructorConv, ctx.previousFilter, user?.name)
    ) {
      setActiveFilter(ctx.previousFilter);
    }

    setInstructorReturnContext(null);
    setGroupInfoModalState({ open: false, initialMember: null });
    setInstructorSidebarTabs((prev) =>
      prev[ctx.instructorConvId] === "students"
        ? prev
        : { ...prev, [ctx.instructorConvId]: "students" }
    );
    setActiveChatId(ctx.instructorConvId);
    setMobileView("chat");
    if (canDockDetails) {
      setPersistedDetailsCollapsed(false);
      setShowDetailsPanel(false);
    } else if (ctx.restoreOverlayPanel) {
      setShowDetailsPanel(true);
    }
  }, [
    activeInstructorReturn,
    user?.name,
    setActiveChatId,
    canDockDetails,
    setPersistedDetailsCollapsed,
  ]);

  const applyInboxBucketChange = useCallback(
    (
      convId: string,
      action: InboxBucketAction
    ) => {
      if (isReadOnly) return;
      const { conversations: currConvs, activeChatId: currActiveId, activeFilter: currFilter } =
        bucketCtxRef.current;
      const target = currConvs.find((c) => c.id === convId);
      if (!target) return;

      const prevState = {
        isArchived: Boolean(target.isArchived),
        archivedAt: target.archivedAt || null,
        archivedBy: target.archivedBy || "",
        isDone: Boolean(target.isDone),
        doneAt: target.doneAt || null,
        doneBy: target.doneBy || "",
      };

      const updates =
        action === "done"
          ? buildMarkAsDonePatch(user?.name)
          : action === "reopen"
          ? buildReopenDonePatch()
          : action === "archive"
          ? buildArchivePatch(user?.name)
          : buildUnarchivePatch();

      const nextSimulated = { ...target, ...updates };
      if (
        currActiveId === convId &&
        !matchesInboxFilter(nextSimulated, currFilter, user?.name)
      ) {
        setActiveChatId(null);
        setShowDetailsPanel(false);
        setMobileView("list");
      }

      patchConversation(convId, updates);

      const displayLabel = target.leadName || target.name || "Conversation";
      const toastMsg =
        action === "done"
          ? `${displayLabel} marked as done`
          : action === "reopen"
          ? `${displayLabel} moved back to Inbox`
          : action === "archive"
          ? `${displayLabel} archived`
          : `${displayLabel} unarchived`;

      setInboxToast({
        type: "success",
        message: toastMsg,
        onUndo: () => {
          patchConversation(convId, prevState);
          setInboxToast(null);
        },
      });
    },
    [isReadOnly, user?.name, setActiveChatId, patchConversation]
  );

  const handleMarkAsUnread = useCallback(
    async (convId: string) => {
      if (!isDedicatedWaInbox || isReadOnly || !convId) return;
      const { conversations: currConvs, activeChatId: currActiveId } = bucketCtxRef.current;
      const target = currConvs.find((c) => c.id === convId);
      if (!target || isConversationDone(target) || isConversationArchived(target)) return;

      const wasActive = currActiveId === convId;
      if (wasActive) {
        setActiveChatId(null);
        setShowDetailsPanel(false);
        setMobileView("list");
      }

      const displayLabel = target.leadName || target.name || "Conversation";
      const res = await markConversationAsUnread(convId);
      if (!res.ok) {
        if (wasActive) {
          setActiveChatId(convId);
        }
        setInboxToast({
          type: "error",
          message: res.error || "Could not mark conversation as unseen.",
        });
        return;
      }

      setInboxToast({
        type: "success",
        message: `${displayLabel} marked as unseen`,
        onUndo: () => {
          setInboxToast(null);
          if (wasActive) {
            handleSelectConv(convId);
          } else {
            void markConversationAsRead(convId);
          }
        },
      });
    },
    [
      isDedicatedWaInbox,
      isReadOnly,
      markConversationAsUnread,
      markConversationAsRead,
      handleSelectConv,
      setActiveChatId,
    ]
  );

  const handleDownloadConversation = useCallback(
    async (targetConv: CRMConversation) => {
      if (!canDownloadChat || !targetConv || downloadingConvId === targetConv.id) return;

      let exportTarget: ExportConversationInput = targetConv;
      const hasMoreOnServer = Boolean(chatPaginationById[targetConv.id]?.hasMore);
      const hasLoadedMessages =
        Array.isArray(targetConv.messages) && targetConv.messages.length > 0 && !hasMoreOnServer;

      if (!hasLoadedMessages) {
        setDownloadingConvId(targetConv.id);
        try {
          const encodedId = encodeURIComponent(targetConv.id);
          const res = await fetchWithApiFallback(authFetch, `/messages/${encodedId}`, {
            cache: "no-store",
          });
          if (!res || !res.ok) {
            throw new Error("Could not load conversation messages.");
          }
          const json = await res.json().catch(() => null);
          if (!json?.success || !json?.data) {
            throw new Error("Could not load conversation messages.");
          }
          const remoteData = json.data as Record<string, unknown>;
          exportTarget = {
            ...(remoteData as ExportConversationInput),
            ...targetConv,
            messages: Array.isArray(remoteData.messages)
              ? (remoteData.messages as ExportConversationInput["messages"])
              : targetConv.messages,
          };
        } catch {
          setInboxToast({
            type: "error",
            message: "Could not download conversation. Please try again.",
          });
          setDownloadingConvId((prev) => (prev === targetConv.id ? null : prev));
          return;
        }
        setDownloadingConvId((prev) => (prev === targetConv.id ? null : prev));
      }

      const transcript = formatConversationTranscript(exportTarget, {
        labels,
        inboxMode,
        origin: typeof window !== "undefined" ? window.location.origin : "",
      });
      const filename = buildConversationExportFilename(exportTarget);
      triggerTextFileDownload(filename, transcript);

      const displayLabel = targetConv.leadName || targetConv.name || "Conversation";
      setInboxToast({
        type: "success",
        message: `Downloaded conversation for ${displayLabel}`,
      });
    },
    [authFetch, canDownloadChat, chatPaginationById, downloadingConvId, inboxMode, labels]
  );

  const handleToggleSavedSingle = useCallback(
    async (targetConv: CRMConversation) => {
      if (!canDownloadChat || isReadOnly || !targetConv) return;
      const nextSaved = !Boolean(targetConv.savedForAgent);
      const displayLabel = targetConv.leadName || targetConv.name || "Conversation";
      const res = await patchConversation(targetConv.id, { savedForAgent: nextSaved });
      if (!res.ok) {
        setInboxToast({
          type: "error",
          message: res.error || "Could not update saved state.",
        });
        return;
      }
      setInboxToast({
        type: "success",
        message: nextSaved
          ? `Saved "${displayLabel}" for Agent download`
          : `Removed "${displayLabel}" from Saved`,
        onUndo: () => {
          void patchConversation(targetConv.id, { savedForAgent: !nextSaved });
          setInboxToast(null);
        },
      });
    },
    [canDownloadChat, isReadOnly, patchConversation]
  );

  const handleClearAllSaved = useCallback(async () => {
    if (!canDownloadChat || isReadOnly || isBulkSaving) return;
    const prevSavedIds = conversations
      .filter((c) => Boolean(c.savedForAgent))
      .map((c) => c.id);
    if (prevSavedIds.length === 0) return;

    setIsBulkSaving(true);
    try {
      const res = await bulkUpdateSavedForAgent({
        clearAll: true,
        inbox: inboxMode,
      });
      if (!res.ok) {
        setInboxToast({
          type: "error",
          message: res.error || "Could not clear saved conversations.",
        });
        return;
      }
      setConfirmClearSaved(false);
      const count = prevSavedIds.length;
      setInboxToast({
        type: "success",
        message: `Cleared ${count} saved ${count === 1 ? "conversation" : "conversations"}`,
        onUndo: () => {
          void bulkUpdateSavedForAgent({
            senderIds: prevSavedIds,
            saved: true,
            inbox: inboxMode,
          });
          setInboxToast(null);
        },
      });
    } finally {
      setIsBulkSaving(false);
    }
  }, [bulkUpdateSavedForAgent, canDownloadChat, conversations, inboxMode, isBulkSaving, isReadOnly]);

  const handleDownloadBatchConversations = useCallback(
    async (options: {
      savedOnly?: boolean;
      title?: string;
      prefix?: string;
      format?: BatchExportFormat;
    }) => {
      if (!canDownloadChat || isBatchDownloading) return;
      const targetFormat = options.format ?? exportFormat;
      setIsBatchDownloading(true);
      try {
        const res = await fetchConversationsForBatchExport({
          savedOnly: options.savedOnly ?? true,
          inbox: inboxMode,
        });
        if (!res.ok) {
          setInboxToast({
            type: "error",
            message: res.error || "Could not download conversations.",
          });
          return;
        }
        if (res.conversations.length === 0) {
          setInboxToast({
            type: "error",
            message: "No conversations found for this download.",
          });
          return;
        }

        const filename = buildBatchConversationExportFilename(
          targetFormat,
          options.prefix || `${inboxMode}-saved-conversations`
        );
        const transcriptOptions = {
          labels,
          inboxMode,
          origin: typeof window !== "undefined" ? window.location.origin : "",
        };

        if (targetFormat === "zip") {
          await triggerConversationsZipDownload(filename, res.conversations, transcriptOptions);
        } else {
          const combined = formatCombinedConversationsTranscript(res.conversations, {
            ...transcriptOptions,
            title: options.title,
          });
          triggerTextFileDownload(filename, combined);
        }

        setInboxToast({
          type: "success",
          message: `Downloaded ${res.conversations.length} ${
            res.conversations.length === 1 ? "conversation" : "conversations"
          } (${targetFormat === "zip" ? ".zip archive" : "combined .txt"})`,
        });
      } catch (err: unknown) {
        setInboxToast({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : "Could not build batch download. Please try again.",
        });
      } finally {
        setIsBatchDownloading(false);
      }
    },
    [canDownloadChat, exportFormat, fetchConversationsForBatchExport, inboxMode, isBatchDownloading, labels]
  );

  const showGroupInfoSide = Boolean(
    activeConv && groupInfoModalState.open && activeConv.isGroup && activeConv.channel === "WA"
  );
  const detailsPresentation = resolveDetailsPanelPresentation({
    isMdUp,
    canDock: canDockDetails,
    isDesktopCollapsed: isDesktopDetailsCollapsed,
    isOverlayOpen: showDetailsPanel,
    isGroupInfoOpen: showGroupInfoSide,
  });
  const isDetailsPanelOpen = detailsPresentation.mode !== "collapsed";

  const handleToggleDetailsPanel = useCallback(() => {
    if (isDetailsPanelOpen) {
      handleCollapseDetailsPanel();
    } else {
      handleExpandDetailsPanel();
    }
  }, [isDetailsPanelOpen, handleCollapseDetailsPanel, handleExpandDetailsPanel]);

  useEffect(() => {
    if (detailsPresentation.mode !== "overlay" || showGroupInfoSide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowDetailsPanel(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailsPresentation.mode, showGroupInfoSide]);

  // Mobile hardware / gesture Back stack (strictly inactive on desktop mouse split-view)
  useMobileBackLayer({
    id: `inbox-chat-${inboxMode}`,
    active: mobileView === "chat" && Boolean(activeConv),
    onBack: handleBackToList,
    scope: "mobile",
  });
  // Instructor -> Student return layer works on desktop browser Back AND mobile hardware/swipe Back
  useMobileBackLayer({
    id: `inbox-instructor-return-${inboxMode}`,
    active: Boolean(activeInstructorReturn),
    onBack: handleReturnToInstructor,
    scope: "always",
  });
  useMobileBackLayer({
    id: `inbox-details-${inboxMode}`,
    active: detailsPresentation.mode === "overlay" && !showGroupInfoSide,
    onBack: () => setShowDetailsPanel(false),
    scope: "mobile",
  });
  useMobileBackLayer({
    id: `inbox-group-info-${inboxMode}`,
    active: Boolean(showGroupInfoSide && detailsPresentation.mode === "overlay"),
    onBack: () => {
      setGroupInfoModalState({ open: false, initialMember: null });
      setShowDetailsPanel(false);
    },
    scope: "mobile",
  });
  useMobileBackLayer({
    id: `inbox-chat-search-${inboxMode}`,
    active: chatSearch.isOpen,
    onBack: chatSearch.closeSearch,
    scope: "overlay",
  });
  useMobileBackLayer({
    id: `inbox-lightbox-${inboxMode}`,
    active: Boolean(lightboxImage),
    onBack: () => setLightboxImage(null),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: `inbox-audition-modal-${inboxMode}`,
    active: Boolean(showAuditionModal && !isBookingAudition),
    onBack: () => setShowAuditionModal(false),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: `inbox-unsend-modal-${inboxMode}`,
    active: Boolean(unsendingMessage && !isUnsending),
    onBack: () => setUnsendingMessage(null),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: `inbox-new-op-chat-${inboxMode}`,
    active: Boolean(isDedicatedWaInbox && showNewOpChatModal && !opChatCreating),
    onBack: () => setShowNewOpChatModal(false),
    scope: "overlay",
  });

  return (
    <div
      className="flex h-full overflow-hidden"
      style={{ background: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {isFinanceInbox && financeView === "payments" ? (
        <FinancePaymentsPanel
          items={financePaymentQueue.items}
          summary={financePaymentQueue.summary}
          loading={financePaymentQueue.loading}
          error={financePaymentQueue.error}
          canReview={canReviewFinancePayments}
          onSwitchToChats={() => setFinanceView("chats")}
          onRetry={() => void financePaymentQueue.refresh()}
          onReview={handleReviewFinancePayment}
          onOpenReceiptPreview={(receipt) => setPreviewReceiptDoc(receipt)}
        />
      ) : (
      <>
      {/* ── LEFT: Conversations List ── */}
      <div
        className={`
          flex flex-col h-full min-h-0 overflow-hidden
          w-full md:w-[276px] lg:w-[288px] xl:w-[316px] 2xl:w-[340px] shrink-0
          ${mobileView === "list" ? "flex" : "hidden md:flex"}
        `}
        style={{ background: "var(--bg-card)", borderRight: "1px solid var(--border-main)" }}
      >
        <div className="px-3 md:px-3.5 py-2 md:py-3 space-y-1.5 md:space-y-2 shrink-0" style={{ borderBottom: "1px solid var(--border-main)" }}>
          {/* Row 1: Title, Count, and Primary Action (visible on both mobile & desktop) */}
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[15px] font-bold flex items-center gap-1.5 min-w-0" style={{ color: "var(--text-primary)" }}>
              <span className="truncate">{inboxTitle}</span>
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 tabular-nums"
                style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
              >
                {crmLoading && conversations.length === 0 ? "…" : filteredConversations.length}
                {!(crmLoading && conversations.length === 0) &&
                  (searchQuery.trim() || isDateFiltered || isLabelFiltered) &&
                  ` / ${activeBucketTotal}`}
              </span>
              {isReadOnly && (
                <span className="md:hidden text-[9.5px] font-bold px-1.5 py-0.5 rounded-full text-[#FF9500] bg-[rgba(255,149,0,0.12)] border border-[rgba(255,149,0,0.25)] shrink-0">
                  View Only
                </span>
              )}
            </h1>

            {!isDedicatedWaInbox && (
              <div className="flex items-center gap-1 shrink-0">
                <InboxNotificationsBell />
                {!isReadOnly && (
                  <button
                    ref={newAdmissionsWaBtnRef}
                    type="button"
                    onClick={() => setShowNewAdmissionsWaModal(true)}
                    aria-label="New WhatsApp contact"
                    title="New WhatsApp contact"
                    className="min-w-[44px] min-h-[44px] md:min-w-[30px] md:min-h-[30px] -my-2 md:my-0 flex items-center justify-center rounded-md transition-opacity hover:opacity-90 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                  >
                    <span
                      className="w-[28px] h-[28px] md:w-[26px] md:h-[26px] rounded-md text-white inline-flex items-center justify-center"
                      style={{ background: "var(--bg-banner)" }}
                    >
                      <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </div>
            )}

            {isDedicatedWaInbox && !isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  setOpChatPhone("");
                  setOpChatName("");
                  setOpChatBranch("");
                  setOpChatAgent(
                    ((isOperationInbox && isOperation) || (isFinanceInbox && isFinance)) && user?.name
                      ? user.name
                      : "Unassigned"
                  );
                  setOpChatNotes("");
                  setOpChatError(null);
                  setShowNewOpChatModal(true);
                }}
                title={`Start new ${inboxAccountLabel} WhatsApp chat`}
                className="h-[26px] px-2.5 rounded-md text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-opacity hover:opacity-90 cursor-pointer shrink-0"
                style={{ background: "var(--bg-banner)" }}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>New chat</span>
              </button>
            )}
          </div>

          {/* Finance Inbox Workspace Switch: Chats | Payments */}
          {isFinanceInbox && (
            <div
              role="tablist"
              aria-label="Finance workspace views"
              className="flex items-stretch gap-3 border-b -mx-3 md:-mx-3.5 px-3 md:px-3.5"
              style={{ borderColor: "var(--border-main)" }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="relative pb-2 text-[12.5px] font-semibold cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <span>Chats</span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                  style={{ background: "var(--bg-banner)" }}
                />
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => setFinanceView("payments")}
                className="relative pb-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer hover:text-[var(--text-primary)]"
                style={{ color: "var(--text-secondary)" }}
              >
                <span>Payments</span>
                {financePaymentQueue.summary.pendingCount > 0 && (
                  <span
                    className="text-[11.5px] font-bold tabular-nums"
                    style={{ color: "var(--label-amber-text)" }}
                  >
                    {financePaymentQueue.summary.pendingCount}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Row 2: Mobile inline Search + Labels + Dates on one compact line; Desktop keeps full 2-column Labels + Dates */}
          <div className="relative flex items-center gap-1.5">
            {/* Mobile-only compact Search input (Desktop uses persistent Sidebar search box) */}
            <div
              className="md:hidden relative flex items-center flex-1 min-w-0 h-[30px] px-2 rounded-md"
              style={{ background: "var(--bg-input)", border: "1px solid var(--border-input)" }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-secondary)" }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search…"
                aria-label={`Search ${inboxTitle}`}
                className="flex-1 min-w-0 w-full h-full px-1.5 text-[13px] leading-none bg-transparent outline-none placeholder:text-[var(--text-muted)]"
                style={{ color: "var(--text-primary)" }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="flex items-center justify-center w-5 h-5 -mr-0.5 rounded cursor-pointer hover:opacity-75"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Label Filter Popover */}
            <div className="shrink-0 md:min-w-0 md:flex-1" ref={labelPopoverRef}>
              <div
                className="flex items-center md:w-full rounded-md overflow-hidden"
                style={{
                  background: isLabelFiltered ? "var(--bg-selected)" : "var(--bg-pill)",
                  border: isLabelFiltered ? "1px solid var(--bg-banner)" : "1px solid var(--border-input)",
                  color: isLabelFiltered ? "var(--bg-banner)" : "var(--text-secondary)",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowDatePopover(false);
                    setShowMoreFiltersPopover(false);
                    setShowLabelPopover((prev) => !prev);
                  }}
                  aria-expanded={showLabelPopover}
                  aria-haspopup="dialog"
                  title="Filter conversations by label"
                  className="md:flex-1 min-w-0 h-[30px] md:h-[26px] px-2 text-[11px] font-medium flex items-center justify-between gap-1 transition-opacity cursor-pointer select-none hover:opacity-90"
                >
                  <span className="flex items-center gap-1 md:gap-1.5 min-w-0">
                    <Tag className="w-3 h-3 shrink-0" />
                    <span className="md:hidden truncate max-w-[64px] font-semibold leading-none">
                      {isLabelFiltered ? labelFilterDisplayText : "Labels"}
                    </span>
                    <span className="hidden md:inline truncate font-semibold leading-none">
                      {labelFilterDisplayText}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 opacity-70 transition-transform duration-150 shrink-0 ${
                      showLabelPopover ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isLabelFiltered && (
                  <button
                    type="button"
                    onClick={resetLabelFilter}
                    aria-label="Clear label filter"
                    title="Clear label filter"
                    className="h-[30px] md:h-[26px] px-1.5 flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer shrink-0"
                    style={{ borderInlineStart: "1px solid var(--border-input)" }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {showLabelPopover && (
                <div
                  role="dialog"
                  aria-label="Filter inbox by labels"
                  className="absolute right-0 md:right-auto md:left-0 top-[calc(100%+4px)] z-50 w-[245px] max-w-full rounded-xl shadow-2xl p-2 flex flex-col gap-1.5"
                    style={{
                      background: "var(--bg-card)",
                      border: "1px solid var(--border-main)",
                    }}
                  >
                    <div
                      className="flex items-center gap-1.5 rounded-lg px-2 h-[36px] sm:h-[28px]"
                      style={{
                        background: "var(--bg-input)",
                        border: "1px solid var(--border-input)",
                      }}
                    >
                      <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
                      <input
                        type="text"
                        value={labelFilterSearch}
                        onChange={(e) => setLabelFilterSearch(e.target.value)}
                        placeholder="Search labels…"
                        aria-label="Search labels"
                        className="w-full min-w-0 bg-transparent text-[16px] sm:text-[11px] outline-none"
                        style={{ color: "var(--text-primary)" }}
                      />
                      {labelFilterSearch && (
                        <button
                          type="button"
                          onClick={() => setLabelFilterSearch("")}
                          aria-label="Clear label search"
                          className="shrink-0 hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="max-h-[240px] overflow-y-auto space-y-1 pe-1 py-0.5">
                      {labels.length === 0 ? (
                        <p className="text-[11px] px-2 py-3 text-center" style={{ color: "var(--text-muted)" }}>
                          {isFinanceInbox
                            ? "No Finance labels yet. Add labels from any chat\u2019s details panel."
                            : isOperationInbox
                            ? "No labels yet. Add labels from any student or instructor details panel."
                            : "No labels yet. Add labels from any lead\u2019s details panel."}
                        </p>
                      ) : filteredLabelOptions.length === 0 ? (
                        <p className="text-[11px] px-2 py-3 text-center" style={{ color: "var(--text-muted)" }}>
                          No labels match &ldquo;{labelFilterSearch.trim()}&rdquo;.
                        </p>
                      ) : (
                        filteredLabelOptions.map((label) => {
                          const active = effectiveSelectedLabelIds.includes(label.id);
                          const count = labelFilterCounts.get(label.id) ?? 0;
                          const labelVars = getLeadLabelCssVars(label.color);
                          return (
                            <button
                              key={label.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                setSelectedLabelIds(toggleLeadLabelId(effectiveSelectedLabelIds, label.id))
                              }
                              className="w-full shrink-0 min-h-[44px] sm:min-h-[30px] px-2.5 py-2 sm:py-1.5 rounded-lg text-start text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                              style={{
                                background: active ? "var(--bg-selected)" : "transparent",
                                color: active ? "var(--text-primary)" : "var(--text-secondary)",
                              }}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded flex items-center justify-center shrink-0"
                                style={{
                                  background: active ? "var(--bg-banner)" : "transparent",
                                  border: active ? "1px solid var(--bg-banner)" : "1px solid var(--border-input)",
                                }}
                              >
                                {active && <Check className="w-2.5 h-2.5 text-white" />}
                              </span>
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ background: labelVars.dotColor }}
                              />
                              <span className="truncate flex-1" style={{ color: "var(--text-primary)" }}>
                                {label.name}
                              </span>
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded-md font-bold shrink-0"
                                style={{
                                  background: active ? "var(--bg-selected)" : "var(--bg-pill)",
                                  color: count > 0 || active ? "var(--bg-banner)" : "var(--text-muted)",
                                }}
                              >
                                {count}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {isLabelFiltered && (
                      <div
                        className="pt-1.5 flex items-center justify-between gap-2 px-1"
                        style={{ borderTop: "1px solid var(--border-main)" }}
                      >
                        <span className="text-[10px] truncate" style={{ color: "var(--text-secondary)" }}>
                          Selected:{" "}
                          <strong style={{ color: "var(--text-primary)" }}>
                            {effectiveSelectedLabelIds.length}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={resetLabelFilter}
                          className="text-[10px] font-bold hover:underline cursor-pointer shrink-0"
                          style={{ color: "var(--bg-banner)" }}
                        >
                          Reset
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

            {/* Date Filter Popover */}
            <div className="shrink-0 md:min-w-0 md:flex-1" ref={datePopoverRef}>
              <div
                className="flex items-center md:w-full rounded-md overflow-hidden"
                style={{
                  background: isDateFiltered ? "var(--bg-selected)" : "var(--bg-pill)",
                  border: isDateFiltered ? "1px solid var(--bg-banner)" : "1px solid var(--border-input)",
                  color: isDateFiltered ? "var(--bg-banner)" : "var(--text-secondary)",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowLabelPopover(false);
                    setShowMoreFiltersPopover(false);
                    setShowDatePopover((prev) => !prev);
                  }}
                  aria-expanded={showDatePopover}
                  aria-haspopup="dialog"
                  className="md:flex-1 min-w-0 h-[30px] md:h-[26px] px-2 text-[11px] font-medium flex items-center justify-between gap-1 transition-opacity cursor-pointer select-none hover:opacity-90"
                  title="Filter conversations by date"
                >
                  <span className="flex items-center gap-1 md:gap-1.5 min-w-0">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span className="md:hidden truncate max-w-[64px] font-semibold leading-none">
                      {isDateFiltered ? dateFilterDisplayLabel : "Dates"}
                    </span>
                    <span className="hidden md:inline truncate font-semibold leading-none">
                      {dateFilterDisplayLabel}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 opacity-70 transition-transform duration-150 shrink-0 ${
                      showDatePopover ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isDateFiltered && (
                  <button
                    type="button"
                    onClick={resetDateFilter}
                    aria-label="Reset date filter"
                    title="Reset date filter"
                    className="h-[30px] md:h-[26px] px-1.5 flex items-center justify-center transition-opacity hover:opacity-75 cursor-pointer shrink-0"
                    style={{ borderInlineStart: "1px solid var(--border-input)" }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {showDatePopover && (
                <div
                  className="absolute right-0 top-[calc(100%+4px)] z-50 w-[245px] max-w-full rounded-xl shadow-2xl p-2 flex flex-col gap-1.5 animate-in fade-in zoom-in-95 duration-150"
                  style={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-main)",
                    backdropFilter: "blur(16px)",
                  }}
                >
                  {/* Quick Presets */}
                  <div className="flex flex-col gap-0.5">
                    {(
                      [
                        { id: "ALL", label: "All Dates", count: datePresetCounts.ALL },
                        { id: "TODAY", label: "Today", count: datePresetCounts.TODAY },
                        { id: "YESTERDAY", label: "Yesterday", count: datePresetCounts.YESTERDAY },
                        { id: "LAST_7D", label: "Last 7 Days", count: datePresetCounts.LAST_7D },
                      ] as const
                    ).map((preset) => {
                      const active = datePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setDatePreset(preset.id);
                            setCustomDateFrom("");
                            setCustomDateTo("");
                            setShowDatePopover(false);
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                            active
                              ? "bg-[#0066FF] text-white"
                              : "hover:bg-[var(--bg-pill)] text-[var(--text-primary)]"
                          }`}
                        >
                          <span>{preset.label}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                              active
                                ? "bg-white/20 text-white"
                                : preset.count > 0
                                ? "text-[#0066FF] bg-[#0066FF]/10"
                                : "bg-[var(--bg-pill)] text-[var(--text-muted)]"
                            }`}
                          >
                            {preset.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Date / Range */}
                  <div
                    className="pt-2 flex flex-col gap-2"
                    style={{ borderTop: "1px solid var(--border-main)" }}
                  >
                    <p
                      className="text-[10px] font-bold uppercase tracking-wider px-1"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Custom Date or Range
                    </p>
                    <div className="flex flex-col gap-1.5 px-1">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          className="text-[11px] font-medium shrink-0 w-10"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          Date
                        </label>
                        <input
                          type="date"
                          value={customDateFrom}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomDateFrom(val);
                            if (val || customDateTo) {
                              setDatePreset("CUSTOM");
                            } else {
                              setDatePreset("ALL");
                            }
                          }}
                          className="flex-1 h-[28px] px-2 text-[11px] font-medium rounded-lg outline-none cursor-pointer"
                          style={{
                            background: "var(--bg-input)",
                            border: "1px solid var(--border-input)",
                            color: "var(--text-primary)",
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label
                          className="text-[11px] font-medium shrink-0 w-10"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          To
                        </label>
                        <input
                          type="date"
                          value={customDateTo}
                          min={customDateFrom || undefined}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomDateTo(val);
                            if (val || customDateFrom) {
                              setDatePreset("CUSTOM");
                            } else {
                              setDatePreset("ALL");
                            }
                          }}
                          placeholder="Optional"
                          className="flex-1 h-[28px] px-2 text-[11px] font-medium rounded-lg outline-none cursor-pointer"
                          style={{
                            background: "var(--bg-input)",
                            border: "1px solid var(--border-input)",
                            color: "var(--text-primary)",
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {isDateFiltered && (
                    <div
                      className="pt-1.5 flex items-center justify-between px-1"
                      style={{ borderTop: "1px solid var(--border-main)" }}
                    >
                      <span
                        className="text-[10px] truncate max-w-[140px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Showing: <strong style={{ color: "var(--text-primary)" }}>{dateFilterDisplayLabel}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          resetDateFilter();
                          setShowDatePopover(false);
                        }}
                        className="text-[10px] font-bold hover:underline cursor-pointer shrink-0 ml-2"
                        style={{ color: "var(--bg-banner)" }}
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Adaptive Single-Row Quick Filters (All + Top 3 Most-Used) + Grouped More Menu */}
          {(() => {
            const getFilterPillCount = (filter: InboxFilter): number | null => {
              if (filter === "Renewals") return operationRenewalCounts.total;
              if (filter === "Saved") return savedConvCount;
              if (filter === "DONE") return bucketCounts.done;
              if (filter === "Archived") return bucketCounts.archived;
              if (filter === "Groups") return groupCount;
              if (filter === "Unread") return unreadConvCount;
              return null;
            };
            const activeOverflowCount = isOverflowFilterActive
              ? getFilterPillCount(activeFilter)
              : null;
            const hasOverflowFilters =
              overflowViewFilters.length > 0 || overflowFolderFilters.length > 0;

            return (
              <div className="relative flex items-center gap-1">
                <div
                  className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar"
                  role="tablist"
                  aria-label="Inbox filters"
                >
                  {pinnedFilters.map((filter) => {
                    const isSelected = activeFilter === filter;
                    const pillCount = getFilterPillCount(filter);
                    return (
                      <button
                        key={filter}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => handleSelectInboxFilter(filter)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 h-[26px] sm:h-auto sm:py-1 sm:min-h-[24px] rounded-full transition-colors cursor-pointer shrink-0 whitespace-nowrap hover:opacity-90"
                        style={
                          isSelected
                            ? { background: "var(--bg-banner)", color: "#ffffff" }
                            : { background: "var(--bg-pill)", color: "var(--text-secondary)" }
                        }
                      >
                        <span>{filter}</span>
                        {pillCount !== null && pillCount > 0 && (
                          <span
                            className="text-[9px] font-bold px-1 rounded-full leading-tight tabular-nums"
                            style={{
                              background: isSelected ? "rgba(255,255,255,0.22)" : "var(--bg-card)",
                              color: isSelected ? "#ffffff" : "var(--text-secondary)",
                            }}
                          >
                            {pillCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {hasOverflowFilters && (
                  <div className="shrink-0" ref={moreFiltersPopoverRef}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLabelPopover(false);
                        setShowDatePopover(false);
                        setShowMoreFiltersPopover((prev) => !prev);
                      }}
                      aria-expanded={showMoreFiltersPopover}
                      aria-haspopup="menu"
                      title={
                        isOverflowFilterActive
                          ? `Filtered by ${activeFilter} — click for more filters`
                          : "More filters and folders"
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 h-[26px] sm:h-auto sm:py-1 sm:min-h-[24px] rounded-full transition-colors cursor-pointer whitespace-nowrap hover:opacity-90"
                      style={
                        isOverflowFilterActive
                          ? { background: "var(--bg-banner)", color: "#ffffff" }
                          : {
                              background: "var(--bg-pill)",
                              border: "1px solid var(--border-input)",
                              color: "var(--text-secondary)",
                            }
                      }
                    >
                      <span>{isOverflowFilterActive ? activeFilter : "More"}</span>
                      {isOverflowFilterActive &&
                        activeOverflowCount !== null &&
                        activeOverflowCount > 0 && (
                          <span
                            className="text-[9px] font-bold px-1 rounded-full leading-tight tabular-nums"
                            style={{ background: "rgba(255,255,255,0.22)", color: "#ffffff" }}
                          >
                            {activeOverflowCount}
                          </span>
                        )}
                      <ChevronDown
                        className={`w-3 h-3 opacity-75 transition-transform duration-150 shrink-0 ${
                          showMoreFiltersPopover ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {showMoreFiltersPopover && (
                      <div
                        role="menu"
                        aria-label="More inbox filters"
                        className="absolute right-0 top-[calc(100%+6px)] z-50 w-[212px] rounded-xl shadow-2xl p-1.5 flex flex-col gap-1"
                        style={{
                          background: "var(--bg-card)",
                          border: "1px solid var(--border-main)",
                        }}
                      >
                        {overflowViewFilters.length > 0 && (
                          <div className="space-y-0.5">
                            <p
                              className="px-2 pt-1 pb-0.5 text-[9px] font-bold uppercase tracking-wider"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Filters
                            </p>
                            {overflowViewFilters.map((filter) => {
                              const isSelected = activeFilter === filter;
                              const pillCount = getFilterPillCount(filter);
                              return (
                                <button
                                  key={filter}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={isSelected}
                                  onClick={() => handleSelectInboxFilter(filter)}
                                  className="w-full min-h-[38px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                                  style={
                                    isSelected
                                      ? { background: "var(--bg-selected)", color: "var(--text-primary)" }
                                      : { color: "var(--text-primary)" }
                                  }
                                >
                                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                                    {isSelected && (
                                      <Check
                                        className="w-3.5 h-3.5 shrink-0"
                                        style={{ color: "var(--bg-banner)" }}
                                      />
                                    )}
                                    <span className="truncate">{filter}</span>
                                  </span>
                                  {pillCount !== null && pillCount > 0 && (
                                    <span
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0"
                                      style={{
                                        background: "var(--bg-pill)",
                                        color: "var(--text-secondary)",
                                      }}
                                    >
                                      {pillCount}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {overflowFolderFilters.length > 0 && (
                          <div
                            className={`space-y-0.5 ${
                              overflowViewFilters.length > 0 ? "pt-1 mt-0.5" : ""
                            }`}
                            style={
                              overflowViewFilters.length > 0
                                ? { borderTop: "1px solid var(--border-main)" }
                                : undefined
                            }
                          >
                            <p
                              className="px-2 pt-1 pb-0.5 text-[9px] font-bold uppercase tracking-wider"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Folders
                            </p>
                            {overflowFolderFilters.map((filter) => {
                              const isSelected = activeFilter === filter;
                              const pillCount = getFilterPillCount(filter);
                              return (
                                <button
                                  key={filter}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={isSelected}
                                  onClick={() => handleSelectInboxFilter(filter)}
                                  className="w-full min-h-[38px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                                  style={
                                    isSelected
                                      ? { background: "var(--bg-selected)", color: "var(--text-primary)" }
                                      : { color: "var(--text-primary)" }
                                  }
                                >
                                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                                    {isSelected && (
                                      <Check
                                        className="w-3.5 h-3.5 shrink-0"
                                        style={{ color: "var(--bg-banner)" }}
                                      />
                                    )}
                                    <span className="truncate">{filter}</span>
                                  </span>
                                  {pillCount !== null && pillCount > 0 && (
                                    <span
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0"
                                      style={{
                                        background: "var(--bg-pill)",
                                        color: "var(--text-secondary)",
                                      }}
                                    >
                                      {pillCount}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Row 4 (Renewals sub-filters): Overdue · Renewal due · Frozen */}
          {isOperationInbox && activeFilter === "Renewals" && (
            <div
              className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5"
              role="tablist"
              aria-label="Renewal status filters"
            >
              {(
                [
                  {
                    id: "all" as const,
                    label: "All",
                    count: operationRenewalCounts.total,
                    activeStyle: {
                      background: "var(--bg-selected)",
                      borderColor: "var(--label-blue-border)",
                      color: "var(--bg-banner)",
                    },
                  },
                  {
                    id: "overdue" as const,
                    label: "Overdue",
                    count: operationRenewalCounts.overdue,
                    activeStyle: {
                      background: "var(--label-red-bg)",
                      borderColor: "var(--label-red-border)",
                      color: "var(--label-red-text)",
                    },
                  },
                  {
                    id: "renewal_due" as const,
                    label: "Renewal due",
                    count: operationRenewalCounts.renewalDue,
                    activeStyle: {
                      background: "var(--label-amber-bg)",
                      borderColor: "var(--label-amber-border)",
                      color: "var(--label-amber-text)",
                    },
                  },
                  {
                    id: "frozen" as const,
                    label: "Frozen",
                    count: operationRenewalCounts.frozen,
                    activeStyle: {
                      background: "var(--label-blue-bg)",
                      borderColor: "var(--label-blue-border)",
                      color: "var(--label-blue-text)",
                    },
                  },
                ]
              ).map((chip) => {
                const selected = renewalSubFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setRenewalSubFilter(chip.id)}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 min-h-[24px] rounded-md border transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    style={
                      selected
                        ? chip.activeStyle
                        : {
                            background: "transparent",
                            borderColor: "var(--border-main)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    <span>{chip.label}</span>
                    <span className="text-[10px] font-bold tabular-nums opacity-85">
                      {chip.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Persistent Batch Export Bar on Saved Tab */}
        {canDownloadChat && activeFilter === "Saved" && savedConvCount > 0 && (
          <div
            className="px-3.5 py-2.5 space-y-2 shrink-0"
            style={{
              background: "var(--bg-panel)",
              borderBottom: "1px solid var(--border-main)",
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div
                className="inline-flex rounded-lg overflow-hidden border"
                style={{
                  background: "var(--bg-card)",
                  borderColor: "var(--border-input)",
                }}
                role="group"
                aria-label="Download format"
              >
                <button
                  type="button"
                  onClick={() => setExportFormat("txt")}
                  className="min-h-[38px] sm:min-h-[28px] px-2.5 text-[10px] font-semibold cursor-pointer"
                  style={
                    exportFormat === "txt"
                      ? { background: "var(--bg-selected)", color: "var(--text-primary)" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  Combined .txt
                </button>
                <button
                  type="button"
                  onClick={() => setExportFormat("zip")}
                  className="min-h-[38px] sm:min-h-[28px] px-2.5 text-[10px] font-semibold cursor-pointer"
                  style={
                    exportFormat === "zip"
                      ? { background: "var(--bg-selected)", color: "var(--text-primary)" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  .zip archive
                </button>
              </div>

              <button
                type="button"
                disabled={isBatchDownloading}
                onClick={() =>
                  void handleDownloadBatchConversations({
                    savedOnly: true,
                    prefix: `${inboxMode}-saved-conversations`,
                  })
                }
                className="min-h-[40px] sm:min-h-[30px] px-3 rounded-lg text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{ background: "var(--bg-banner)" }}
              >
                {isBatchDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {isBatchDownloading ? "Preparing..." : `Download all (${savedConvCount})`}
                </span>
              </button>
            </div>

            {!isReadOnly && (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span style={{ color: "var(--text-muted)" }}>
                  Saved marks stay after download.
                </span>
                {confirmClearSaved ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBulkSaving}
                      onClick={() => void handleClearAllSaved()}
                      className="min-h-[32px] sm:min-h-[22px] px-2 rounded-md font-semibold cursor-pointer"
                      style={{
                        background: "var(--label-red-bg)",
                        color: "var(--label-red-text)",
                      }}
                    >
                      Confirm clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearSaved(false)}
                      className="min-h-[32px] sm:min-h-[22px] px-2 rounded-md font-medium cursor-pointer"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearSaved(true)}
                    className="min-h-[32px] sm:min-h-[22px] px-2 rounded-md font-medium cursor-pointer hover:underline"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Clear saved
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {showWaDisconnectedBanner && waDisconnectedNotice && (
          <div
            role="status"
            aria-live="polite"
            className="px-3.5 py-2.5 shrink-0 flex flex-col gap-2"
            style={{
              background: "var(--label-amber-bg)",
              borderBottom: "1px solid var(--label-amber-border)",
            }}
          >
            <div className="flex items-start gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="mt-1 w-2 h-2 rounded-full shrink-0"
                style={{ background: "var(--label-amber-dot)" }}
              />
              <div className="min-w-0 flex-1">
                <p
                  className="text-[12px] font-semibold leading-tight"
                  style={{ color: "var(--label-amber-text)" }}
                >
                  {waDisconnectedNotice.title}
                </p>
                <p
                  className="text-[11px] leading-snug mt-0.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {waDisconnectedNotice.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void refreshWhatsAppStatuses();
                }}
                aria-label="Refresh WhatsApp connection status"
                title="Check connection status"
                className="min-w-[32px] min-h-[32px] sm:min-w-[24px] sm:min-h-[24px] rounded-md flex items-center justify-center shrink-0 hover:opacity-75 transition-opacity cursor-pointer"
                style={{ color: "var(--label-amber-text)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            {!isReadOnly && (
              <button
                type="button"
                disabled={openingWaPortal}
                onClick={() => {
                  void handleOpenWhatsAppPortal();
                }}
                className="min-h-[44px] sm:min-h-[30px] px-3 py-1.5 rounded-md text-[12px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-white transition-opacity hover:opacity-90 disabled:opacity-60 w-full cursor-pointer disabled:cursor-not-allowed"
                style={{ background: "var(--bg-banner)" }}
              >
                <span>{openingWaPortal ? "Opening portal…" : waDisconnectedNotice.actionLabel}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        )}

        <div
          ref={convListScrollRef}
          onScroll={handleConvListScroll}
          className="flex-1 min-h-0 overflow-y-auto relative mobile-dock-pad"
        >
          {filteredConversations.length === 0 ? (
            crmLoading && conversations.length === 0 ? (
              <div className="p-3 space-y-2.5" aria-busy="true" aria-label="Loading conversations">
                <p className="text-[11px] font-medium px-1" style={{ color: "var(--text-secondary)" }}>
                  Loading conversations…
                </p>
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 p-2.5 rounded-lg animate-pulse"
                    style={{
                      background: "var(--bg-panel)",
                      border: "1px solid var(--border-main)",
                    }}
                  >
                    <div
                      className="w-9 h-9 rounded-full shrink-0"
                      style={{ background: "var(--bg-pill)" }}
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div
                        className="h-3 rounded w-2/3"
                        style={{ background: "var(--bg-pill)" }}
                      />
                      <div
                        className="h-2.5 rounded w-5/6"
                        style={{ background: "var(--bg-pill)" }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
            <div className="p-6 text-center">
              <div className="w-10 h-10 mx-auto mb-2 rounded-full flex items-center justify-center" style={{ background: "var(--bg-pill)" }}>
                {activeFilter === "DONE" ? (
                  <CheckCircle2 className="w-5 h-5 opacity-50" style={{ color: "var(--text-secondary)" }} />
                ) : activeFilter === "Archived" ? (
                  <Archive className="w-5 h-5 opacity-50" style={{ color: "var(--text-secondary)" }} />
                ) : activeFilter === "Groups" ? (
                  <Users className="w-5 h-5 opacity-50" style={{ color: "var(--text-secondary)" }} />
                ) : activeFilter === "Unread" ? (
                  <CheckCheck className="w-5 h-5 opacity-50" style={{ color: "var(--text-secondary)" }} />
                ) : (
                  <Search className="w-5 h-5 opacity-40" style={{ color: "var(--text-secondary)" }} />
                )}
              </div>
              <p className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                {searchQuery || isLabelFiltered
                  ? isDedicatedWaInbox
                    ? "No conversations found"
                    : "No leads found"
                  : activeFilter === "Renewals"
                  ? renewalSubFilter === "overdue"
                    ? "No overdue students"
                    : renewalSubFilter === "renewal_due"
                    ? "No renewals due"
                    : renewalSubFilter === "frozen"
                    ? "No frozen students"
                    : "No renewals needed"
                  : activeFilter === "Saved"
                  ? "No saved conversations"
                  : activeFilter === "Groups"
                  ? "No WhatsApp groups"
                  : activeFilter === "Unread"
                  ? "No unread messages"
                  : activeFilter === "DONE"
                  ? "No done conversations"
                  : activeFilter === "Archived"
                  ? "No archived conversations"
                  : "No conversations"}
              </p>
              <p className="text-[11px] mt-1 mb-3" style={{ color: "var(--text-secondary)" }}>
                {searchQuery && isLabelFiltered
                  ? `No conversations match "${searchQuery}" with ${labelFilterDisplayText} in ${activeFilter}`
                  : searchQuery
                  ? `No conversations match "${searchQuery}" in ${activeFilter}`
                  : isLabelFiltered && isDateFiltered
                  ? `No conversations in ${activeFilter} with ${labelFilterDisplayText} for ${dateFilterDisplayLabel}`
                  : isLabelFiltered
                  ? `No conversations in ${activeFilter} with ${labelFilterDisplayText}`
                  : isDateFiltered
                  ? `No conversations in ${activeFilter} for ${dateFilterDisplayLabel}`
                  : activeFilter === "Renewals"
                  ? "Linked student chats that are overdue, due for renewal, or frozen appear here automatically."
                  : activeFilter === "Saved"
                  ? "Open a conversation and choose Save to download from the Actions menu."
                  : activeFilter === "Groups"
                  ? `WhatsApp groups connected to ${inboxAccountLabel} WhatsApp appear here.`
                  : activeFilter === "Unread"
                  ? "Conversations with unread incoming messages appear here."
                  : activeFilter === "DONE"
                  ? "Conversations you mark as done appear here and leave the main list."
                  : activeFilter === "Archived"
                  ? "Archived conversations appear here and stay muted until unarchived."
                  : `No conversations in ${activeFilter}`}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {searchQuery && activeFilter !== "DONE" && crossBucketSearchCounts.done > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter("DONE")}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      background: "var(--bg-pill)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Show in DONE ({crossBucketSearchCounts.done})
                  </button>
                )}
                {searchQuery && activeFilter !== "Archived" && crossBucketSearchCounts.archived > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter("Archived")}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      background: "var(--bg-pill)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Show in Archived ({crossBucketSearchCounts.archived})
                  </button>
                )}
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      background: "#0066FF",
                      color: "#ffffff",
                    }}
                  >
                    Clear search
                  </button>
                )}
                {isLabelFiltered && (
                  <button
                    type="button"
                    onClick={resetLabelFilter}
                    className="min-h-[44px] sm:min-h-0 text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      background: "var(--bg-pill)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Reset label filter
                  </button>
                )}
                {isDateFiltered && (
                  <button
                    type="button"
                    onClick={resetDateFilter}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      background: "var(--bg-pill)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Reset date filter
                  </button>
                )}
              </div>
            </div>
            )
          ) : (
            <>
              {virtualListWindow.topSpacer > 0 && (
                <div style={{ height: virtualListWindow.topSpacer }} aria-hidden="true" />
              )}
              {visibleConversationSlice.map((conv) => {
                const isActive = conv.id === activeChatId;
                const hasTimestamp = normalizeTimestampMs(conv.lastMessageAt) !== null;
                const hasGroupActivity = Boolean(
                  (conv.lastMessageText && conv.lastMessageText.trim()) ||
                  Number(conv.unreadCount) > 0 ||
                  (Array.isArray(conv.messages) && conv.messages.length > 0)
                );
                const showLeadTimer = hasTimestamp && (!conv.isGroup || hasGroupActivity) && isLastMessageFromLead(conv);
                const convDone = isConversationDone(conv);
                const convArchived = isConversationArchived(conv);
                const convSaved = Boolean(conv.savedForAgent);
                const cardAvatarUrl = getConversationAvatarUrl(conv);
                const isCardAvatarFailed = Boolean(cardAvatarUrl && failedAvatarUrls[cardAvatarUrl]);
                const cardOpSummary = isOperationInbox ? operationSummaryMap[conv.id] : null;
                const cardOperationStatus =
                  isStudentChatSummary(cardOpSummary) &&
                  isDisplayableStudentStatus(cardOpSummary.overallStatus)
                    ? cardOpSummary.overallStatus
                    : null;
                const subtitle = conv.isGroup
                  ? `Group · ${conv.agent}`
                  : conv.leadName && conv.leadName !== conv.name
                  ? `${conv.leadName} · ${conv.agent}`
                  : conv.phone && isRealPhone(conv.phone) && conv.phone !== conv.name
                  ? `${conv.phone} · ${conv.agent}`
                  : conv.agent;

                return (
                  <InboxConversationCard
                    key={conv.id}
                    conv={conv}
                    isActive={isActive}
                    lastMessageAt={conv.lastMessageAt}
                    showLeadTimer={showLeadTimer}
                    convDone={convDone}
                    convArchived={convArchived}
                    convSaved={convSaved}
                    subtitle={subtitle}
                    draftScope={isReadOnly ? null : draftScope}
                    hideDraftPreview={isActive && (isMdUp || mobileView === "chat")}
                    avatarUrl={cardAvatarUrl}
                    isAvatarFailed={isCardAvatarFailed}
                    isReadOnly={isReadOnly}
                    canDownloadChat={canDownloadChat}
                    labels={labels}
                    operationStatus={cardOperationStatus}
                    onSelect={handleSelectConv}
                    onPrefetch={handlePrefetchConv}
                    onMeasureHeight={handleMeasureCardHeight}
                    onApplyBucketChange={applyInboxBucketChange}
                    onMarkAsUnread={
                      isDedicatedWaInbox && !isReadOnly ? handleMarkAsUnread : undefined
                    }
                    onAvatarError={handleAvatarImageError}
                    registerAvatarObserver={registerAvatarObserver}
                  />
                );
              })}
              {virtualListWindow.bottomSpacer > 0 && (
                <div style={{ height: virtualListWindow.bottomSpacer }} aria-hidden="true" />
              )}
            </>
          )}
        </div>
      </div>

      {/* ── MIDDLE: Conversation Detail ── */}
      <div
        onDragEnter={(e) => {
          if (!activeConv || isReadOnly || !canSendMessages || editingMessage) return;
          if (e.dataTransfer?.types?.includes("Files")) {
            e.preventDefault();
            dragDepthRef.current += 1;
            setIsDraggingOverChat(true);
          }
        }}
        onDragOver={(e) => {
          if (!activeConv || isReadOnly || !canSendMessages || editingMessage) return;
          if (e.dataTransfer?.types?.includes("Files")) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }
        }}
        onDragLeave={(e) => {
          if (!activeConv || isReadOnly || !canSendMessages || editingMessage) return;
          if (e.dataTransfer?.types?.includes("Files")) {
            e.preventDefault();
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
            if (dragDepthRef.current === 0) {
              setIsDraggingOverChat(false);
            }
          }
        }}
        onDrop={(e) => {
          if (!activeConv || isReadOnly || !canSendMessages || editingMessage) return;
          e.preventDefault();
          dragDepthRef.current = 0;
          setIsDraggingOverChat(false);
          const dropped = Array.from(e.dataTransfer?.files || []);
          if (dropped.length > 0) {
            setDroppedFilesForInput({ chatId: activeConv.id, files: dropped, timestamp: Date.now() });
          }
        }}
        data-keyboard-open={mobileChatViewport.isKeyboardOpen ? "true" : undefined}
        className={`
          flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden
          ${
            mobileView === "list"
              ? "hidden md:flex md:relative md:h-full"
              : "fixed inset-x-0 top-0 h-[100dvh] z-40 flex md:static md:inset-auto md:relative md:h-full md:z-auto"
          }
        `}
        style={{
          background: "var(--bg-page)",
          ...(mobileChatViewport.containerStyle || {}),
        }}
      >
        {/* Drag & Drop File Overlay */}
        {isDraggingOverChat && activeConv && (
          <div className="absolute inset-3 z-[70] rounded-2xl border-2 border-dashed border-[#0066FF] bg-[#0066FF]/10 backdrop-blur-xs flex flex-col items-center justify-center gap-2 pointer-events-none animate-in fade-in duration-100">
            <div className="w-14 h-14 rounded-full bg-[#0066FF] text-white flex items-center justify-center shadow-lg">
              <UploadCloud className="w-7 h-7" />
            </div>
            <p className="text-[15px] font-bold" style={{ color: "var(--text-primary)" }}>
              Drop photos or files here to attach
            </p>
            <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
              Images, PDFs, Documents, Audio & Videos
            </p>
          </div>
        )}
        {activeConv ? (
          <>
            {/* Chat Header */}
            <div
              className="flex flex-wrap items-center justify-between px-2.5 sm:px-4 md:px-6 pb-2 md:py-3 gap-2 shrink-0"
              style={{
                background: "var(--bg-card)",
                borderBottom: "1px solid var(--border-main)",
                paddingTop: !isMdUp ? "calc(env(safe-area-inset-top, 0px) + 0.375rem)" : undefined,
              }}
            >
              {/* Mobile back button */}
              <div className="flex items-center gap-1.5 md:gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={activeInstructorReturn ? handleReturnToInstructor : handleBackToList}
                  aria-label={
                    activeInstructorReturn
                      ? `Back to ${activeInstructorReturn.instructorDisplayName}`
                      : "Back to conversations"
                  }
                  className="md:hidden min-w-[36px] min-h-[36px] flex items-center justify-center -ml-1.5 shrink-0 rounded-md transition-colors"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  {(() => {
                    const headerAvatarEl = (
                      <ConversationAvatar
                        conversationId={activeConv.id}
                        src={rawHeaderAvatarUrl}
                        name={activeConv.name}
                        leadName={activeConv.leadName}
                        isGroup={Boolean(activeConv.isGroup)}
                        size="md"
                        eager
                        isFailed={isHeaderAvatarFailed}
                        onImageError={handleAvatarImageError}
                      />
                    );

                    return activeConv.isGroup && activeConv.channel === "WA" ? (
                      <button
                        type="button"
                        onClick={() => handleOpenGroupInfo(null)}
                        title="View group info and members"
                        className="text-left min-w-0 max-w-full rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer group flex items-center gap-2.5"
                      >
                        {headerAvatarEl}
                        <div className="min-w-0">
                          <h2
                            className="text-[15px] font-bold truncate flex items-center gap-1.5"
                            style={{ color: "var(--text-primary)" }}
                          >
                            <span className="truncate group-hover:underline">{activeConv.name}</span>
                            <ChevronRight
                              className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                              style={{ color: "var(--text-secondary)" }}
                            />
                          </h2>
                          <div
                            className="flex items-center text-[11px] mt-0.5 min-w-0"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            <span className="truncate">
                              WhatsApp Group
                              {(activeConv.groupParticipants?.length || activeConv.groupMeta?.size || 0) > 0
                                ? ` · ${activeConv.groupParticipants?.length || activeConv.groupMeta?.size} members`
                                : ""}
                              {" · Tap for members"}
                            </span>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2.5 min-w-0">
                        {headerAvatarEl}
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-bold truncate flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}>
                            <span className="truncate">
                              {activeConv.name}
                              {!activeConv.isGroup && activeConv.leadName && activeConv.leadName !== activeConv.name
                                ? ` · ${activeConv.leadName}`
                                : ""}
                            </span>
                          </h2>
                          <div className="flex items-center text-[11px] mt-0.5 min-w-0" style={{ color: "var(--text-secondary)" }}>
                            <span className="truncate">
                              {activeConv.channel === "WA"
                                ? activeConv.isGroup
                                  ? "WhatsApp Group"
                                  : activeConv.metaChannel === "FB"
                                  ? "WhatsApp · Facebook Form"
                                  : activeConv.metaChannel === "IG"
                                  ? "WhatsApp · Instagram Form"
                                  : "WhatsApp"
                                : activeConv.channel === "IG"
                                ? "Instagram"
                                : activeConv.channel === "TT"
                                ? activeConv.tiktokUsername
                                  ? `TikTok · @${activeConv.tiktokUsername}`
                                  : "TikTok"
                                : "Messenger"}
                            </span>
                            {!activeConv.isGroup && isRealPhone(activeConv.phone) && activeConv.phone !== activeConv.name && (
                              <>
                                <span className="mx-1.5 shrink-0">•</span>
                                <span className="truncate">{activeConv.phone}</span>
                              </>
                            )}
                            {activeConv.channel === "WA" && (
                              <>
                                <span className="mx-1.5 shrink-0">•</span>
                                <span
                                  className={`shrink-0 ${activeConv.windowLeft === "Closed" ? "text-[#FF9500]" : "text-[#34C759]"}`}
                                >
                                  {activeConv.windowLeft === "Closed" ? "Window closed" : `${activeConv.windowLeft}`}
                                </span>
                              </>
                            )}
                            {activeConv.channel === "TT" && (() => {
                              const ttWindow = computeTikTokWindowStatus(activeConv.messages);
                              return (
                                <>
                                  <span className="mx-1.5 shrink-0">•</span>
                                  <span
                                    className="shrink-0 font-medium"
                                    style={{
                                      color: ttWindow.canReply
                                        ? "var(--label-green-text)"
                                        : "var(--label-amber-text)",
                                    }}
                                  >
                                    {ttWindow.badgeText}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 shrink-0">
                {/* 1-click Quick "Assign to me" button for unassigned conversations */}
                {!isReadOnly && !isAssigned && canHandleAssignment && user?.name && (
                  <button
                    type="button"
                    onClick={() => patchConversation(activeConv.id, { agent: user.name })}
                    className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-semibold rounded-[6px] text-white bg-[#0066FF] hover:bg-[#0055D6] transition-colors cursor-pointer"
                    title="Assign this conversation to yourself"
                  >
                    Assign to me
                  </button>
                )}

                {/* Dropdowns — hidden on small mobile, shown on sm+ */}
                <div className="hidden sm:flex items-center gap-1.5">
                  <select
                    disabled={!canEditAgent}
                    title={
                      !canEditAgent
                        ? isAssignedToOther
                          ? `Assigned to ${activeConv.agent}. Only Chairman can reassign.`
                          : "Only authorized staff can assign conversations"
                        : undefined
                    }
                    value={activeConv.agent}
                    onChange={(e) => patchConversation(activeConv.id, { agent: e.target.value })}
                    className="rounded-[6px] text-[12px] py-1 px-2 outline-none disabled:opacity-60 disabled:cursor-not-allowed font-medium transition-colors"
                    style={{ border: "1px solid var(--border-input)", color: "var(--text-primary)", background: "var(--bg-input)" }}
                  >
                    {isChairman ? (
                      <>
                        <option value="Unassigned">Unassigned</option>
                        {activeConv.agent &&
                          activeConv.agent !== "Unassigned" &&
                          !effectiveAssignableAgents.some((a) => a.name === activeConv.agent) && (
                            <option value={activeConv.agent}>{activeConv.agent}</option>
                          )}
                        {effectiveAssignableAgents.map((a) => (
                          <option key={a.name} value={a.name}>{a.name}</option>
                        ))}
                      </>
                    ) : canHandleAssignment ? (
                      <>
                        {!isAssigned ? (
                          <>
                            <option value="Unassigned">Unassigned</option>
                            {user?.name && <option value={user.name}>{user.name} (Assign to me)</option>}
                          </>
                        ) : isAssignedToMe ? (
                          <>
                            <option value={user?.name || activeConv.agent}>{user?.name || activeConv.agent}</option>
                            <option value="Unassigned">Unassigned</option>
                          </>
                        ) : (
                          <option value={activeConv.agent}>{activeConv.agent}</option>
                        )}
                      </>
                    ) : (
                      <option value={activeConv.agent || "Unassigned"}>{activeConv.agent || "Unassigned"}</option>
                    )}
                  </select>
                  <select
                    disabled={isReadOnly}
                    value={activeConv.status}
                    onChange={(e) => patchConversation(activeConv.id, { status: e.target.value })}
                    className="rounded-[6px] text-[12px] py-1 px-2 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{ border: "1px solid var(--border-input)", color: "var(--text-primary)", background: "var(--bg-input)" }}
                  >
                    <option value="Open">Open</option>
                    <option value="Pending">Pending</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>

                {/* Conversation Actions Dropdown (Search, Notify, Mark as done, Archive, Save, Download) */}
                <InboxBucketActions
                  conversationId={activeConv.id}
                  isDone={isConversationDone(activeConv)}
                  isArchived={isConversationArchived(activeConv)}
                  isSaved={Boolean(activeConv.savedForAgent)}
                  savedCount={savedConvCount}
                  canManageBuckets={!isReadOnly}
                  canMarkUnseen={
                    isDedicatedWaInbox &&
                    !isReadOnly &&
                    !isConversationDone(activeConv) &&
                    !isConversationArchived(activeConv) &&
                    (Number(activeConv.unreadCount) || 0) === 0
                  }
                  canDownload={canDownloadChat}
                  isDownloading={downloadingConvId === activeConv.id}
                  isBatchDownloading={isBatchDownloading}
                  isSearchOpen={chatSearch.isOpen}
                  onSearch={chatSearch.toggleSearch}
                  onNotifyAdmission={
                    !isDedicatedWaInbox && isStrictChairman
                      ? () =>
                          setNotifyModalConv({
                            id: activeConv.id,
                            name: activeConv.name,
                            leadName: activeConv.leadName,
                            profileName: activeConv.profileName,
                            phone: activeConv.phone,
                            channel: activeConv.channel,
                            agent: activeConv.agent,
                          })
                      : undefined
                  }
                  onAction={(action) => applyInboxBucketChange(activeConv.id, action)}
                  onMarkUnseen={() => void handleMarkAsUnread(activeConv.id)}
                  onToggleSaved={
                    canDownloadChat && !isReadOnly
                      ? () => void handleToggleSavedSingle(activeConv)
                      : undefined
                  }
                  onDownload={() => void handleDownloadConversation(activeConv)}
                  onDownloadSaved={(fmt) =>
                    void handleDownloadBatchConversations({
                      savedOnly: true,
                      format: fmt,
                      prefix: `${inboxMode}-saved-conversations`,
                    })
                  }
                />

                {/* Details panel toggle button — phones only (md+ uses the right rail / panel header control) */}
                <button
                  type="button"
                  onClick={handleToggleDetailsPanel}
                  aria-label={isDetailsPanelOpen ? "Collapse contact details" : "Expand contact details"}
                  aria-expanded={isDetailsPanelOpen}
                  className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center p-1.5 rounded-md transition-colors cursor-pointer hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                  style={
                    isDetailsPanelOpen
                      ? { color: "var(--bg-banner)", background: "var(--bg-selected)" }
                      : { color: "var(--text-secondary)", background: "var(--bg-pill)" }
                  }
                  title={isDetailsPanelOpen ? "Collapse details" : "Expand details"}
                >
                  {isDetailsPanelOpen ? (
                    <PanelRightClose className="w-4 h-4" />
                  ) : (
                    <PanelRightOpen className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Return to Instructor Sidebar Bar */}
            {activeInstructorReturn && (
              <div
                className="px-2.5 sm:px-4 md:px-6 min-h-[44px] sm:min-h-[34px] flex items-center justify-between gap-2 shrink-0"
                style={{
                  background: "var(--bg-panel)",
                  borderBottom: "1px solid var(--border-main)",
                }}
              >
                <button
                  type="button"
                  onClick={handleReturnToInstructor}
                  title={`Return to ${activeInstructorReturn.instructorDisplayName} · Students`}
                  className="group min-w-0 flex-1 min-h-[44px] sm:min-h-[34px] flex items-center gap-1.5 text-start cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                >
                  <ArrowLeft
                    className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:-translate-x-0.5"
                    style={{ color: "var(--bg-banner)" }}
                    aria-hidden="true"
                  />
                  <span
                    className="text-[12px] font-medium shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Back to
                  </span>
                  <span
                    dir="auto"
                    className="text-[12.5px] font-semibold truncate group-hover:underline"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {activeInstructorReturn.instructorDisplayName}
                  </span>
                  <span
                    className="text-[12px] shrink-0"
                    style={{ color: "var(--text-muted)" }}
                    aria-hidden="true"
                  >
                    ·
                  </span>
                  <span
                    className="text-[12px] font-medium shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Students
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setInstructorReturnContext(null)}
                  aria-label="Dismiss return bar"
                  title="Dismiss"
                  className="min-w-[44px] min-h-[44px] sm:min-w-[26px] sm:min-h-[26px] -me-1.5 flex items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] shrink-0"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Done / Archived State Strip */}
            {(isConversationArchived(activeConv) || isConversationDone(activeConv)) && (
              <div
                className="px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
                style={{
                  background: "var(--bg-panel)",
                  borderBottom: "1px solid var(--border-main)",
                  color: "var(--text-secondary)",
                }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {isConversationArchived(activeConv) ? (
                    <>
                      <Archive className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        Archived
                      </span>
                      {activeConv.archivedBy && <span>by {activeConv.archivedBy}</span>}
                      <span>· Hidden from the main list and muted for new replies</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#34C759]" />
                      <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        Marked as done
                      </span>
                      {activeConv.doneBy && <span>by {activeConv.doneBy}</span>}
                      <span>· Reopens on new customer reply</span>
                    </>
                  )}
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      applyInboxBucketChange(
                        activeConv.id,
                        isConversationArchived(activeConv) ? "unarchive" : "reopen"
                      )
                    }
                    className="text-[11px] font-semibold text-[#0066FF] hover:underline cursor-pointer shrink-0"
                  >
                    {isConversationArchived(activeConv) ? "Unarchive" : "Move back to Inbox"}
                  </button>
                )}
              </div>
            )}

            {/* In-Chat Search Bar & Expandable Results List */}
            {chatSearch.isOpen && (
              <ChatSearchBar
                query={chatSearch.query}
                activeQuery={chatSearch.activeQuery}
                matches={chatSearch.matches}
                activeIndex={chatSearch.activeIndex}
                isResultsListOpen={chatSearch.isResultsListOpen}
                isLoadingFullHistory={chatSearch.isLoadingFullHistory}
                hasFullHistoryError={chatSearch.hasFullHistoryError}
                isGroup={Boolean(activeConv.isGroup)}
                contactLabel={activeConv.leadName || activeConv.profileName || activeConv.name || "Customer"}
                currentUserName={user?.name}
                onQueryChange={chatSearch.setQuery}
                onClearQuery={chatSearch.clearQuery}
                onSubmitEnter={chatSearch.handleSubmitEnter}
                onStepOlder={chatSearch.stepOlder}
                onStepNewer={chatSearch.stepNewer}
                onSelectMatch={chatSearch.selectMatch}
                onToggleResultsList={chatSearch.toggleResultsList}
                onRetryFullHistory={chatSearch.retryFullHistory}
                onClose={chatSearch.closeSearch}
              />
            )}

            {/* Chat Messages */}
            <div
              ref={chatScrollContainerRef}
              onScroll={handleChatScroll}
              className="flex-1 min-h-0 overflow-y-auto relative p-4 md:p-6 flex flex-col gap-4"
            >
              {activeConv.messages.length === 0 ? (
                !loadedChatIds[activeConv.id] ? (
                  <div
                    role="status"
                    aria-label="Loading conversation messages"
                    className="flex-1 flex flex-col justify-end gap-4 py-4"
                  >
                    <div className="flex flex-col items-start gap-1.5">
                      <div
                        className="h-12 w-56 sm:w-64 rounded-2xl rounded-tl-sm animate-pulse"
                        style={{
                          background: "var(--bg-card)",
                          border: "1px solid var(--border-main)",
                        }}
                      />
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div
                        className="h-14 w-64 sm:w-80 rounded-2xl rounded-tr-sm animate-pulse"
                        style={{ background: "var(--bg-pill)" }}
                      />
                    </div>
                    <div className="flex flex-col items-start gap-1.5">
                      <div
                        className="h-10 w-44 sm:w-52 rounded-2xl rounded-tl-sm animate-pulse"
                        style={{
                          background: "var(--bg-card)",
                          border: "1px solid var(--border-main)",
                        }}
                      />
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div
                        className="h-11 w-48 sm:w-60 rounded-2xl rounded-tr-sm animate-pulse"
                        style={{ background: "var(--bg-pill)" }}
                      />
                    </div>
                    <span className="sr-only">Loading conversation messages...</span>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12">
                    <div
                      className="max-w-sm w-full rounded-xl p-5"
                      style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
                    >
                      <p className="text-[13px] font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
                        {activeConv.leadName && activeConv.leadName !== activeConv.name
                          ? `${activeConv.leadName} (${activeConv.name})`
                          : activeConv.name}
                      </p>
                      <p className="text-[12px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                        {isReadOnly
                          ? "No messages in this conversation yet."
                          : activeConv.isGroup
                          ? "No messages synced in this group yet. Send a message below, or new group messages will appear here live."
                          : isOperationInbox
                          ? `No messages in this conversation yet. Send a WhatsApp message below to start chatting with this ${
                              activeInstructorSummary
                                ? "instructor"
                                : activeStudentSummary
                                ? "student"
                                : "contact"
                            }.`
                          : "No messages in this conversation yet. Send a WhatsApp message below to start chatting with this lead."}
                      </p>
                      {activeConv.notes && !isWebsiteLead(activeConv) && (
                        <div
                          className="mt-3 pt-3 text-left text-[11px] whitespace-pre-wrap"
                          style={{ borderTop: "1px solid var(--border-main)", color: "var(--text-secondary)" }}
                        >
                          {activeConv.notes}
                        </div>
                      )}
                    </div>
                  </div>
                )
              ) : null}
              {renderedActiveMessages.length > 0 && (
                <div className="flex-1 min-h-0 md:hidden" aria-hidden="true" />
              )}
              {canLoadEarlierMessages && (
                <div className="flex justify-center pb-1">
                  <button
                    type="button"
                    disabled={isLoadingOlderMessages}
                    onClick={() => {
                      void handleLoadEarlierMessages();
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-60 disabled:cursor-wait inline-flex items-center gap-1.5"
                    style={{
                      background: "var(--bg-card)",
                      border: "1px solid var(--border-main)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {isLoadingOlderMessages ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Loading earlier messages...</span>
                      </>
                    ) : totalEarlierMessagesCount > 0 ? (
                      `Load earlier messages (${totalEarlierMessagesCount} older)`
                    ) : (
                      "Load earlier messages"
                    )}
                  </button>
                </div>
              )}
              {interleaveTimelinePayments(
                renderedActiveMessages,
                isOperationInbox ? studentPaymentVerifications.items : []
              ).map((entry) => {
                if (entry.kind === "payment") {
                  const p = entry.payment;
                  const isPaid = p.status === "paid";
                  return (
                    <div key={`pv-marker-${p.id}`} className="flex justify-center py-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeConv) {
                            setStudentSidebarTabs((prev) => ({
                              ...prev,
                              [activeConv.id]: "package",
                            }));
                            handleExpandDetailsPanel();
                          }
                        }}
                        title="Open Package tab to view payment details"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11.5px] font-semibold transition-opacity hover:opacity-85 cursor-pointer max-w-full"
                        style={
                          isPaid
                            ? {
                                background: "var(--label-green-bg)",
                                borderColor: "var(--label-green-border)",
                                color: "var(--label-green-text)",
                              }
                            : {
                                background: "var(--label-red-bg)",
                                borderColor: "var(--label-red-border)",
                                color: "var(--label-red-text)",
                              }
                        }
                      >
                        {isPaid ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {formatPaidTimelineText(p)}
                          {!isPaid && p.financeNote ? ` · ${p.financeNote}` : ""}
                        </span>
                      </button>
                    </div>
                  );
                }

                const { msg, msgIdx } = entry;
                const isSearchMatch =
                  chatSearch.isOpen && chatSearch.matchedMessageIds.has(msg.id);
                return (
                <ChatMessageRow
                  key={msg.id}
                  msg={msg}
                  referencedMsg={
                    msg.replyTo?.id ? activeMessagesById.get(msg.replyTo.id) ?? null : null
                  }
                  dateDividerLabel={activeDateDividerLabels[msgIdx]}
                  channel={activeConv.channel}
                  isGroup={Boolean(activeConv.isGroup)}
                  groupParticipants={activeConv.groupParticipants}
                  convName={activeConv.name}
                  convLeadName={activeConv.leadName}
                  convProfileName={activeConv.profileName}
                  convPhone={activeConvPhone}
                  currentUserName={user?.name}
                  isReadOnly={isReadOnly}
                  isEditingThis={editingMessage?.id === msg.id}
                  isReplyingToThis={replyingTo?.id === msg.id}
                  isCopied={copiedMsgId === msg.id}
                  reactionMenu={
                    activeReactionMenu?.msgId === msg.id ? activeReactionMenu : null
                  }
                  fullEmojiMenuStyle={
                    fullEmojiMenu?.msgId === msg.id ? fullEmojiMenu.style : null
                  }
                  searchHighlightQuery={isSearchMatch ? chatSearch.activeQuery : undefined}
                  isActiveSearchMatch={isSearchMatch && chatSearch.activeMessageId === msg.id}
                  onStartReply={handleStartReply}
                  onReact={handleReactToMessage}
                  onToggleReactionMenu={handleToggleReactionMenu}
                  onOpenFullEmojiPicker={handleOpenFullEmojiPicker}
                  onCloseFullEmojiPicker={handleCloseFullEmojiPicker}
                  onStartEdit={handleStartEditMessage}
                  onStartUnsend={handleStartUnsendMessage}
                  onCopy={handleCopyMessage}
                  onScrollToMessage={scrollToMessage}
                  onOpenLightbox={handleOpenLightbox}
                  onPreviewDocument={handleOpenReceiptPreview}
                />
                );
              })}
              {activeTimelineDraft && (
                <DraftMessageBubble
                  agent={activeTimelineDraft.agent}
                  text={activeTimelineDraft.text}
                  channel={activeConv.channel}
                  isRewriting={agentGenerating === activeTimelineDraft.agent}
                  isSending={isSendingTimelineDraft}
                  canSend={canSendMessages && !isReadOnly}
                  onUpdateText={(nextText) =>
                    setLocalTimelineDraft({
                      chatId: activeConv.id,
                      agent: activeTimelineDraft.agent,
                      text: nextText,
                    })
                  }
                  onSend={handleSendTimelineDraft}
                  onRewrite={() =>
                    setAgentRewriteRequest((prev) => ({
                      id: (prev?.id || 0) + 1,
                      agent: activeTimelineDraft.agent,
                    }))
                  }
                  onDiscard={handleDiscardTimelineDraft}
                />
              )}
              <div ref={messagesEndRef} className="h-3 shrink-0" />
            </div>

            {/* Delivery error banner */}
            {sendError && (
              <div
                role="alert"
                className="mx-4 md:mx-6 mb-2 p-3 rounded-lg flex items-start justify-between gap-3 text-xs shrink-0"
                style={{
                  background: "rgba(239, 68, 68, 0.08)",
                  border: "1px solid rgba(239, 68, 68, 0.25)",
                  color: "var(--text-primary)",
                }}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold text-red-600 dark:text-red-400">
                      {sendError.title}
                    </p>
                    <p className="mt-0.5 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      {sendError.message}
                    </p>
                    {sendError.actionHint && (
                      <p className="mt-1 font-medium text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                        {sendError.actionHint}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSendError(null)}
                  className="p-1 -mr-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted transition-colors shrink-0"
                  aria-label="Dismiss error"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {showWaDisconnectedBanner && waDisconnectedNotice && activeConv.channel === "WA" && (
              <div
                role="status"
                aria-live="polite"
                className="px-3.5 py-2 shrink-0 flex flex-wrap items-center justify-between gap-2"
                style={{
                  background: "var(--label-amber-bg)",
                  borderTop: "1px solid var(--label-amber-border)",
                }}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: "var(--label-amber-dot)" }}
                  />
                  <p
                    className="text-[12px] font-medium leading-snug min-w-0"
                    style={{ color: "var(--label-amber-text)" }}
                  >
                    {waDisconnectedNotice.compactText}
                  </p>
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    disabled={openingWaPortal}
                    onClick={() => {
                      void handleOpenWhatsAppPortal();
                    }}
                    className="min-h-[44px] sm:min-h-[28px] px-3 py-1 rounded-md text-[12px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-white transition-opacity hover:opacity-90 disabled:opacity-60 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                    style={{ background: "var(--bg-banner)" }}
                  >
                    <span>{openingWaPortal ? "Opening portal…" : waDisconnectedNotice.actionLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </button>
                )}
              </div>
            )}

            {/* Chat Input Bar (isolated state for zero-latency typing & file/photo attachments) */}
            <ChatInputBar
              chatId={activeConv.id}
              isActiveView={isMdUp || mobileView === "chat"}
              channel={activeConv.channel}
              isGroup={Boolean(activeConv.isGroup)}
              groupParticipants={activeConv.groupParticipants}
              groupMeta={activeConv.groupMeta}
              isLoadingParticipants={isLoadingParticipants}
              onRefreshParticipants={handleRefreshParticipants}
              token={token}
              isReadOnly={isReadOnly}
              canSendMessages={canSendMessages}
              readOnlyReason={
                isEnrollmentDirector
                  ? "View-only inbox · Enrollment Director cannot send messages"
                  : undefined
              }
              isAssignedToOther={isAssignedToOther}
              assignedAgent={activeConv.agent}
              userName={user?.name}
              windowLeft={activeConv.windowLeft}
              tiktokBlockReason={
                activeConv.channel === "TT"
                  ? computeTikTokWindowStatus(activeConv.messages).blockReason
                  : null
              }
              isUnassigned={!isAssigned}
              isAdmission={canHandleAssignment && !isReadOnly}
              onAssignToMe={user?.name ? () => patchConversation(activeConv.id, { agent: user.name }) : undefined}
              onSendMessage={handleSendReply}
              editingMessage={editingMessage}
              onCancelEdit={() => setEditingMessage(null)}
              onSaveEdit={handleSaveEditMessage}
              replyingTo={replyingTo}
              onCancelReply={() => setReplyingTo(null)}
              onJumpToMessage={scrollToMessage}
              externalDroppedFiles={droppedFilesForInput}
              onExternalDroppedFilesConsumed={handleClearDroppedFiles}
              inboxMode={inboxMode}
              agentScope="both"
              claudeEnabled={Boolean(activeConv.claudeEnabled)}
              claudePaused={Boolean(activeConv.claudePaused)}
              pipeline={activeConv.pipeline}
              onDraftGenerated={(agent, draftText) => {
                setLocalTimelineDraft({
                  chatId: activeConv.id,
                  agent,
                  text: draftText,
                });
              }}
              onAgentGeneratingChange={setAgentGenerating}
              agentRewriteRequest={agentRewriteRequest}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
              Select a conversation
            </p>
          </div>
        )}
      </div>

      {/* ── RIGHT: Collapsible Details Rail & Panel / WhatsApp Group Info Side View ── */}
      {activeConv && (
        <>
          {/* Collapsed Right Edge Rail (md+): keeps details one click away without crushing chat */}
          {detailsPresentation.showCollapsedRail && (
            <aside
              aria-label={
                isGroupConversation(activeConv)
                  ? "Group details rail"
                  : isOperationInbox
                  ? activeInstructorSummary
                    ? "Instructor details rail"
                    : activeStudentSummary
                    ? "Student details rail"
                    : "Contact details rail"
                  : "Lead details rail"
              }
              className="hidden md:flex flex-col items-center w-[44px] shrink-0 py-3 gap-2.5 select-none"
              style={{
                background: "var(--bg-panel)",
                borderInlineStart: "1px solid var(--border-main)",
              }}
            >
              <button
                type="button"
                onClick={handleExpandDetailsPanel}
                aria-label="Expand contact details"
                aria-expanded={isDetailsPanelOpen}
                title={(() => {
                  const activeLabelCount = resolveConversationLabels(activeConv.labels, labels).length;
                  return activeLabelCount > 0
                    ? `Expand details (${activeLabelCount} ${
                        activeLabelCount === 1 ? "label" : "labels"
                      })`
                    : "Expand details";
                })()}
                className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                style={{ color: "var(--text-secondary)" }}
              >
                <PanelRightOpen className="w-4 h-4" />
              </button>

              {Boolean(activeConv.isGroup && activeConv.channel === "WA") && (
                <div className="w-5 h-px" style={{ background: "var(--border-main)" }} aria-hidden="true" />
              )}

              {activeConv.isGroup && activeConv.channel === "WA" && (
                <button
                  type="button"
                  onClick={() => handleOpenGroupInfo(null)}
                  aria-label="Open WhatsApp group info"
                  title="Group info & members"
                  className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <Users className="w-4 h-4" />
                </button>
              )}

              {activeInstructorSummary && (
                <>
                  <div className="w-5 h-px" style={{ background: "var(--border-main)" }} aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      setInstructorSidebarTabs((prev) => ({ ...prev, [activeConv.id]: "students" }));
                      handleExpandDetailsPanel();
                    }}
                    aria-label={`View ${activeInstructorSummary.assignedStudentsCount} assigned students`}
                    title={`Assigned students (${activeInstructorSummary.assignedStudentsCount})`}
                    className="relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Users className="w-4 h-4" />
                    {activeInstructorSummary.assignedStudentsCount > 0 && (
                      <span
                        className="absolute -top-0.5 -end-0.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center tabular-nums"
                        style={{
                          background: "var(--bg-banner)",
                        }}
                      >
                        {activeInstructorSummary.assignedStudentsCount}
                      </span>
                    )}
                  </button>
                </>
              )}

              {activeStudentSummary && !activeInstructorSummary && (
                <>
                  <div className="w-5 h-px" style={{ background: "var(--border-main)" }} aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      setStudentSidebarTabs((prev) => ({ ...prev, [activeConv.id]: "package" }));
                      handleExpandDetailsPanel();
                    }}
                    aria-label="View student package status"
                    title={
                      isDisplayableStudentStatus(activeStudentSummary.overallStatus)
                        ? `Package status: ${
                            getOperationStatusTokenStyle(activeStudentSummary.overallStatus).label
                          }`
                        : "Package status"
                    }
                    className="relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                    style={{
                      color: isDisplayableStudentStatus(activeStudentSummary.overallStatus)
                        ? getOperationStatusTokenStyle(activeStudentSummary.overallStatus).dot
                        : "var(--text-secondary)",
                    }}
                  >
                    <Layers className="w-4 h-4" />
                  </button>
                </>
              )}
            </aside>
          )}

          {/* Overlay backdrop when details opens over narrow/tablet/phone viewports */}
          {detailsPresentation.showBackdrop && (
            <div
              className="fixed inset-0 z-40 bg-black/40"
              onClick={() => {
                setShowDetailsPanel(false);
                if (showGroupInfoSide) {
                  setGroupInfoModalState({ open: false, initialMember: null });
                }
              }}
            />
          )}

          {/* Expanded Details Panel (docked side-by-side or slide-over overlay) */}
          {isDetailsPanelOpen && (() => {
            const showInstructorTabs = Boolean(!showGroupInfoSide && activeInstructorSummary);
            const showStudentTabs = Boolean(
              !showGroupInfoSide && !showInstructorTabs && activeStudentSummary
            );
            const useFullBleedSidebar =
              showGroupInfoSide || showInstructorTabs || showStudentTabs;

            const crmDetailsBody = (
                <>
                  <EditableLeadName
              conversationId={activeConv.id}
              label={
                isGroupConversation(activeConv)
                  ? "Group Name"
                  : isOperationInbox
                  ? activeInstructorSummary
                    ? "Instructor Name"
                    : activeStudentSummary
                    ? "Student Name"
                    : "Contact Name"
                  : "Lead Name"
              }
              displayName={getEditableLeadDisplayName(activeConv)}
              secondaryText={
                isGroupConversation(activeConv) || isGroupConversation(activeConv.phone)
                  ? undefined
                  : activeConv.phone || activeConv.id
              }
              isNameCustomized={
                activeConv.channel !== "WA" || hasAgentEditedLeadName(activeConv.source)
              }
              isReadOnly={isReadOnly || isGroupConversation(activeConv)}
              onSaveName={(newName) =>
                patchConversation(activeConv.id, buildLeadNamePatchUpdates(newName))
              }
              rightSlot={
                showInstructorTabs || showStudentTabs ? undefined : (
                  <button
                    type="button"
                    onClick={handleCollapseDetailsPanel}
                    aria-label={detailsPresentation.mode === "docked" ? "Collapse contact details" : "Close contact details"}
                    title={detailsPresentation.mode === "docked" ? "Collapse details" : "Close details"}
                    className="min-w-[44px] min-h-[44px] md:min-w-[30px] md:min-h-[30px] flex items-center justify-center -mr-1.5 rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {detailsPresentation.mode === "docked" ? (
                      <PanelRightClose className="w-4 h-4" />
                    ) : (
                      <X className="w-5 h-5" />
                    )}
                  </button>
                )
              }
            />

            <LeadLabelsSection
              conversationId={activeConv.id}
              labelIds={activeConv.labels}
              labelScope={activeLabelScope}
              entityNoun={isOperationInbox ? "chat" : "lead"}
              leadingBadge={
                isOperationInbox &&
                activeStudentSummary &&
                isDisplayableStudentStatus(activeStudentSummary.overallStatus)
                  ? (() => {
                      const statusStyle = getOperationStatusTokenStyle(
                        activeStudentSummary.overallStatus
                      );
                      return (
                        <span
                          title={`Package status: ${statusStyle.label}`}
                          className="inline-flex items-center px-2.5 py-0.5 min-h-[24px] rounded-[6px] text-[11px] font-semibold leading-tight border shrink-0 whitespace-nowrap"
                          style={{
                            background: statusStyle.bg,
                            borderColor: statusStyle.border,
                            color: statusStyle.text,
                          }}
                        >
                          {statusStyle.label}
                        </span>
                      );
                    })()
                  : null
              }
              isReadOnly={isReadOnly}
              onUpdateLabels={(nextIds) => patchConversation(activeConv.id, { labels: nextIds })}
            />

            <div className="mb-5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase">Assigned to</h3>
                {isAssignedToMe && (
                  <span className="text-[10px] font-semibold text-[#34C759]">Assigned to you</span>
                )}
              </div>
              <div className="rounded-[6px] p-2.5 flex items-center justify-between gap-2" style={{ background: "var(--bg-input)", border: "1px solid var(--border-input)" }}>
                {isChairman && !isReadOnly ? (
                  <>
                    <select
                      value={activeConv.agent || "Unassigned"}
                      onChange={(e) => patchConversation(activeConv.id, { agent: e.target.value })}
                      className={`${isDedicatedWaInbox ? "flex-1" : "flex-1 sm:hidden"} min-w-0 bg-transparent text-base sm:text-[12px] font-medium outline-none cursor-pointer`}
                      style={{ color: "var(--text-primary)" }}
                    >
                      <option value="Unassigned">Unassigned</option>
                      {activeConv.agent &&
                        activeConv.agent !== "Unassigned" &&
                        !effectiveAssignableAgents.some((a) => a.name === activeConv.agent) && (
                          <option value={activeConv.agent}>{activeConv.agent}</option>
                        )}
                      {effectiveAssignableAgents.map((a) => (
                        <option key={a.name} value={a.name}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    {!isDedicatedWaInbox && (
                      <span className="hidden sm:inline text-[12px] font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {activeConv.agent || "Unassigned"}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[12px] font-medium truncate" style={{ color: "var(--text-primary)" }}>
                    {activeConv.agent || "Unassigned"}
                  </span>
                )}
                {!isReadOnly && !isAssigned && canHandleAssignment && user?.name && (
                  <button
                    type="button"
                    onClick={() => patchConversation(activeConv.id, { agent: user.name })}
                    className="text-[11px] font-semibold text-[#0066FF] hover:underline cursor-pointer shrink-0"
                  >
                    Assign to me →
                  </button>
                )}
                {!isReadOnly && isAssignedToMe && canHandleAssignment && !isChairman && (
                  <button
                    type="button"
                    onClick={() => patchConversation(activeConv.id, { agent: "Unassigned" })}
                    className="text-[11px] font-medium hover:underline cursor-pointer shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Unassign
                  </button>
                )}
                {!isDedicatedWaInbox && isAssigned && canViewTeamActivity && (
                  <Link
                    href={`/team-performance?agent=${encodeURIComponent(activeConv.agent)}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded text-[#0066FF] bg-[#0066FF]/10 hover:bg-[#0066FF]/20 transition-colors shrink-0 cursor-pointer"
                    title={`View ${activeConv.agent} in Team Activities`}
                  >
                    <span>View</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            </div>

            {isDedicatedWaInbox && (
              <>
                {/* Phone / Chat Type display */}
                {!activeConv.isGroup && (
                  <div className="mb-5">
                    <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">
                      Phone
                    </h3>
                    <div
                      className="rounded-[6px] p-2.5 flex items-center justify-between gap-2"
                      style={{ background: "var(--bg-input)", border: "1px solid var(--border-input)" }}
                    >
                      <span className="text-[12px] font-mono font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {isRealPhone(activeConv.phone)
                          ? activeConv.phone
                          : activeConvPhone || "Not available"}
                      </span>
                    </div>
                  </div>
                )}

                {/* Group History On-Demand Sync (WhatsApp Groups in Right Sidebar Only — Collapsed by Default) */}
                {activeConv.isGroup && (
                  <div className="mb-5">
                    <button
                      type="button"
                      onClick={() => setShowGroupHistorySync((prev) => !prev)}
                      className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-1"
                    >
                      <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase">
                        Group History Sync
                      </h3>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeConv.messages.length === 0 && (
                          <span
                            className="text-[10px] font-semibold"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            Waiting for 1st msg
                          </span>
                        )}
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform shrink-0 ${
                            showGroupHistorySync ? "rotate-180" : ""
                          }`}
                          style={{ color: "var(--text-muted)" }}
                        />
                      </div>
                    </button>

                    {showGroupHistorySync && (
                      <div
                        className="mt-2 rounded-[6px] p-2.5 space-y-2"
                        style={{
                          background: "var(--bg-input)",
                          border: "1px solid var(--border-input)",
                        }}
                      >
                        <p
                          className="text-[11px] leading-relaxed"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {activeConv.messages.length > 0
                            ? "Load up to 50 older messages from WhatsApp."
                            : "Send or receive 1 message first to load older history."}
                        </p>
                        {!isReadOnly && (
                          <button
                            type="button"
                            disabled={syncingGroupHistory || activeConv.messages.length === 0}
                            onClick={async () => {
                              if (syncingGroupHistory || activeConv.messages.length === 0) return;
                              const targetConvId = activeConv.id;
                              setSyncingGroupHistory(true);
                              setGroupHistoryNotice(null);
                              try {
                                const res = await authFetch(
                                  `/api/messages/${encodeURIComponent(targetConvId)}/sync-history`,
                                  {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ count: 50 }),
                                  }
                                );
                                const json = await res.json().catch(() => null);
                                if (!res.ok || !json?.success) {
                                  throw new Error(
                                    json?.error || "Could not request earlier group messages."
                                  );
                                }
                                setGroupHistoryNotice({
                                  convId: targetConvId,
                                  type: "success",
                                  message:
                                    "Requested earlier messages from WhatsApp. Any available messages will appear here in a few seconds.",
                                });
                              } catch (err: any) {
                                setGroupHistoryNotice({
                                  convId: targetConvId,
                                  type: "error",
                                  message:
                                    err?.message || "Could not request earlier group messages.",
                                });
                              } finally {
                                setSyncingGroupHistory(false);
                              }
                            }}
                            className="w-full py-1.5 px-2.5 rounded-md text-[11px] font-semibold bg-[#0066FF] hover:bg-[#0055D6] text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <RotateCcw
                              className={`w-3 h-3 shrink-0 ${syncingGroupHistory ? "animate-spin" : ""}`}
                            />
                            <span>
                              {syncingGroupHistory
                                ? "Loading from WhatsApp..."
                                : activeConv.messages.length > 0
                                ? "Load Earlier Messages"
                                : "Waiting for 1st Message"}
                            </span>
                          </button>
                        )}
                        {groupHistoryNotice && groupHistoryNotice.convId === activeConv.id && (
                          <p
                            className="text-[10px] leading-snug"
                            style={{
                              color: groupHistoryNotice.type === "error" ? "#FF3B30" : "#34C759",
                            }}
                          >
                            {groupHistoryNotice.message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Branch selector */}
                <div className="mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase">
                      Branch
                    </h3>
                    {!isReadOnly && activeConv.branch && (
                      <button
                        type="button"
                        onClick={() => patchConversation(activeConv.id, { branch: "" })}
                        className="text-[10px] font-medium hover:underline cursor-pointer"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <BranchSelect
                    value={activeConv.branch || ""}
                    onChange={(val) => patchConversation(activeConv.id, { branch: val })}
                    branchGroups={branchGroups}
                    disabled={isReadOnly}
                  />
                </div>

                {/* Status */}
                <div className="mb-5">
                  <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">
                    Status
                  </h3>
                  <select
                    disabled={isReadOnly}
                    value={activeConv.status}
                    onChange={(e) => patchConversation(activeConv.id, { status: e.target.value })}
                    className="w-full rounded-[6px] text-base sm:text-[12px] min-h-[40px] sm:min-h-0 py-1.5 px-2 outline-none disabled:opacity-60 cursor-pointer font-medium transition-colors"
                    style={{
                      border: "1px solid var(--border-input)",
                      background: "var(--bg-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="Open">Open</option>
                    <option value="Pending">Pending</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
              </>
            )}

            {/* Mobile-only Status selector for Admissions Inbox (header dropdown is hidden on < sm) */}
            {!isDedicatedWaInbox && (
              <div className="sm:hidden mb-5">
                <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">
                  Status
                </h3>
                <select
                  disabled={isReadOnly}
                  value={activeConv.status}
                  onChange={(e) => patchConversation(activeConv.id, { status: e.target.value })}
                  className="w-full rounded-[6px] text-base min-h-[40px] py-1.5 px-2 outline-none disabled:opacity-60 cursor-pointer font-medium transition-colors"
                  style={{
                    border: "1px solid var(--border-input)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  <option value="Open">Open</option>
                  <option value="Pending">Pending</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
            )}

            {!isOperationInbox && (
              <LeadCashInSection
                conversationId={activeConv.id}
                cashIn={activeConv.cashIn}
                cashRecordedBy={activeConv.cashRecordedBy}
                cashEntries={activeConv.cashEntries}
                enrolledBy={activeConv.enrolledBy}
                paidAt={activeConv.paidAt}
                activityLog={activeConv.activityLog}
                isReadOnly={isReadOnly}
                onAddCash={(input) => addConversationCash(activeConv.id, input)}
                onVoidCash={(entryId, reason) => voidConversationCash(activeConv.id, entryId, reason)}
              />
            )}

            {!isDedicatedWaInbox && (
              <>
            <div className="mb-5">
              <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Source</h3>
              {typeof activeConv.source !== "object" || !activeConv.source ? (
                <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>{String(activeConv.source || "Direct / unknown")}</p>
              ) : (
                <div className="rounded-[6px] p-2.5" style={{ background: "var(--bg-input)" }}>
                  <p className="text-[11px] font-bold mb-0.5" style={{ color: "var(--text-primary)" }}>
                    {activeConv.source.campaign || "Ad Campaign"}
                  </p>
                  <p className="text-[10px]" style={{ color: "var(--text-secondary)" }}>
                    {activeConv.source.adset || "—"}
                  </p>
                  <p className="text-[10px]" style={{ color: "var(--text-secondary)" }}>
                    {activeConv.source.ad || "—"}
                  </p>
                </div>
              )}
            </div>

            <PipelineStageSection
              conversationId={activeConv.id}
              pipeline={activeConv.pipeline}
              lostReason={activeConv.lostReason}
              lostReasonNote={activeConv.lostReasonNote}
              lostAt={activeConv.lostAt}
              lostBy={activeConv.lostBy}
              isReadOnly={isReadOnly}
              onSavePatch={(updates) => patchConversation(activeConv.id, updates)}
            />

            <div className="mb-5">
              <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Audition</h3>
              {(activeConv.pipeline === "Audition Booked" || activeConv.auditionDate || (activeConv.auditionOutcome && activeConv.auditionOutcome !== "joining-later")) ? (
                <div
                  className="p-3 rounded-lg border mb-2"
                  style={{
                    background: 'var(--bg-pill)',
                    borderColor: 'var(--border-input)',
                  }}
                >
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: '#0066FF' }} />
                      <select
                        disabled={isReadOnly}
                        value={activeConv.auditionOutcome === "booked" ? "" : (activeConv.auditionOutcome || '')}
                        onChange={(e) => {
                          const nextOutcome = e.target.value;
                          syncAuditionSlotCacheOnUpdate(activeConv.id, { clearStatusOverride: true });
                          void patchConversation(activeConv.id, { auditionOutcome: nextOutcome });
                        }}
                        className="text-[11px] font-bold rounded px-1.5 py-0.5 outline-none cursor-pointer border transition-colors flex-1 min-w-0"
                        style={{
                          borderColor: 'var(--border-input)',
                          background: 'var(--bg-input)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="">Audition Booked</option>
                        <option value="schedule-followup">Schedule Follow up</option>
                        <option value="registered">Registered</option>
                        <option value="paid-trial">Paid Trial</option>
                        <option value="joining-later">Joining Later</option>
                        <option value="no-show">No Show</option>
                      </select>
                    </div>
                    <Link
                      href={`/auditions?date=${activeConv.auditionDate || activeConv.followUpDate || ''}&id=${activeConv.id}`}
                      className="text-[10px] font-semibold text-[#0066FF] hover:underline flex items-center gap-0.5 shrink-0"
                    >
                      <Calendar className="w-3 h-3" /> Calendar →
                    </Link>
                  </div>
                  {(() => {
                    const storedDate = activeConv.auditionDate || activeConv.followUpDate;
                    const storedTime = extractExplicitAuditionTime(activeConv);
                    return (
                      <div className="flex items-center gap-2 flex-wrap">
                        {storedDate && (
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                            {storedDate}
                            {storedTime ? ` · ${storedTime}` : ""}
                          </span>
                        )}
                        {!storedDate && storedTime && (
                          <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                            {storedTime}
                          </span>
                        )}
                        {activeConv.branch && (
                          <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                            · {activeConv.branch}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={handleOpenBookingModal}
                      className="mt-1.5 text-[10px] font-semibold text-[#0066FF] hover:underline cursor-pointer block text-left"
                    >
                      {activeConv.auditionDate ? "Reschedule" : "Book audition"}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <p className="text-[11px] mb-2" style={{ color: "var(--text-secondary)" }}>No booking yet.</p>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={handleOpenBookingModal}
                    className="w-full bg-[#0066FF] text-white font-semibold text-[12px] py-2 rounded-[6px] hover:bg-[#0055d4] transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Book audition
                  </button>
                </>
              )}
            </div>

            <div className="mb-5">
              <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Form Answers</h3>
              <div className="mb-2">
                <p className="text-[10px]" style={{ color: "var(--text-secondary)" }}>full name</p>
                <p className="text-[11px] font-medium" style={{ color: "var(--text-primary)" }}>
                  {activeConv.leadName || activeConv.profileName || activeConv.name}
                </p>
              </div>
              {activeConv.formAnswers?.instrument && (
                <div className="mb-2">
                  <p className="text-[10px]" style={{ color: "var(--text-secondary)" }}>instrument</p>
                  <p className="text-[11px] font-medium" style={{ color: "var(--text-primary)" }}>{activeConv.formAnswers.instrument}</p>
                </div>
              )}
              {activeConv.formAnswers?.studentAge && (
                <div className="mb-2">
                  <p className="text-[10px]" style={{ color: "var(--text-secondary)" }}>student age</p>
                  <p className="text-[11px] font-medium" style={{ color: "var(--text-primary)" }}>{activeConv.formAnswers.studentAge}</p>
                </div>
              )}
              <WebsiteLeadFormFields conversation={activeConv} size="compact" />
            </div>

            {/* Follow-up */}
            {(() => {
              const isJoiningLater = activeConv.pipeline === 'Joining Later' || activeConv.auditionOutcome === 'joining-later';
              const tags = activeConv.followUpTags || [];
              const isPaymentPending = tags.includes('payment-pending');
              const isTrialSession = tags.includes('trial-session');
              const hasFollowUp = Boolean(activeConv.followUpDate || activeConv.followUpNote || isJoiningLater || isPaymentPending || isTrialSession);

              const handleToggleJoiningLater = () => {
                if (isReadOnly) return;
                if (isJoiningLater) {
                  // Revert Joining Later outcome & pipeline stage back to regular follow-up
                  const nextPipeline =
                    activeConv.pipeline === 'Joining Later'
                      ? (activeConv.auditionDate ? 'Audition Booked' : 'Contacted')
                      : activeConv.pipeline;
                  patchConversation(activeConv.id, {
                    auditionOutcome: '',
                    pipeline: nextPipeline,
                  });
                } else {
                  // Turn ON Joining Later with smart defaults (+14 days) and move to Joining Later pipeline stage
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
                  if (!activeConv.followUpDate) {
                    updates.followUpDate = defaultDate;
                  }
                  if (!activeConv.followUpNote || !activeConv.followUpNote.trim()) {
                    updates.followUpNote = 'Joining Later - Follow up';
                  }
                  patchConversation(activeConv.id, updates);
                }
              };

              const handleToggleTag = (tag: string, defaultNote: string) => {
                if (isReadOnly) return;
                const currentTags = activeConv.followUpTags || [];
                const hasTag = currentTags.includes(tag);
                const newTags = hasTag
                  ? currentTags.filter((t: string) => t !== tag)
                  : [...currentTags, tag];

                const updates: Record<string, any> = {
                  followUpTags: newTags,
                  followUpCompleted: false,
                };

                // When turning ON a tag (payment-pending or trial-session):
                // User requirement: make it schedule in audition options as Schedule follow up
                if (!hasTag) {
                  updates.auditionOutcome = 'schedule-followup';

                  if (!activeConv.followUpDate) {
                    const d = new Date();
                    d.setDate(d.getDate() + 3);
                    const y = d.getFullYear();
                    const m = String(d.getMonth() + 1).padStart(2, '0');
                    const day = String(d.getDate()).padStart(2, '0');
                    updates.followUpDate = `${y}-${m}-${day}`;
                  }
                  if (!activeConv.auditionDate) {
                    updates.auditionDate = updates.followUpDate || activeConv.followUpDate;
                  }
                  if (!activeConv.followUpNote || !activeConv.followUpNote.trim()) {
                    updates.followUpNote = defaultNote;
                  }
                } else {
                  // When turning OFF, if no follow-up tags remain and auditionOutcome was schedule-followup, reset it
                  const remainingTags = newTags;
                  if (!remainingTags.includes('payment-pending') && !remainingTags.includes('trial-session')) {
                    if (activeConv.auditionOutcome === 'schedule-followup') {
                      updates.auditionOutcome = '';
                    }
                  }
                }

                patchConversation(activeConv.id, updates);
              };

              const handleClearFollowUp = () => {
                if (isReadOnly) return;
                const nextPipeline =
                  activeConv.pipeline === 'Joining Later'
                    ? (activeConv.auditionDate ? 'Audition Booked' : 'Contacted')
                    : activeConv.pipeline;
                patchConversation(activeConv.id, {
                  followUpDate: '',
                  followUpNote: '',
                  followUpCompleted: false,
                  followUpCompletedAt: null,
                  followUpTags: [],
                  pipeline: nextPipeline,
                  auditionOutcome: (isJoiningLater || activeConv.auditionOutcome === 'schedule-followup') ? '' : activeConv.auditionOutcome,
                });
              };

              return (
                <div className="mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase">Follow-up</h3>
                      {isJoiningLater && (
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
                      {isPaymentPending && (
                        <span
                          className="text-[9px] font-medium px-1.5 py-0.5 rounded-full"
                          style={{
                            background: 'rgba(239,68,68,0.08)',
                            color: '#EF4444',
                            border: '1px solid rgba(239,68,68,0.2)',
                          }}
                        >
                          Payment Pending
                        </span>
                      )}
                      {isTrialSession && (
                        <span
                          className="text-[9px] font-medium px-1.5 py-0.5 rounded-full"
                          style={{
                            background: 'rgba(139,92,246,0.08)',
                            color: '#8B5CF6',
                            border: '1px solid rgba(139,92,246,0.2)',
                          }}
                        >
                          Trial Session
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {activeConv.followUpCompleted && (
                        <span
                          className="text-[9px] font-medium px-2 py-0.5 rounded-full"
                          style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)', border: '1px solid var(--border-main)' }}
                        >
                          Ended
                        </span>
                      )}
                      {canAccessRoute(user, "/follow-ups") && (
                        <Link
                          href="/follow-ups"
                          className="text-[10px] font-semibold text-[#0066FF] hover:underline flex items-center gap-0.5"
                        >
                          Follow-ups →
                        </Link>
                      )}
                      {hasFollowUp && !isReadOnly && (
                        <button
                          type="button"
                          title="Clear follow-up"
                          onClick={handleClearFollowUp}
                          className="text-gray-400 hover:text-red-500 transition-colors p-0.5 cursor-pointer ml-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mb-2">
                    <input
                      key={`fn-${activeConv.id}-${activeConv.followUpNote || ''}-${activeConv.auditionOutcome || ''}-${(activeConv.followUpTags || []).join(',')}`}
                      type="text"
                      disabled={isReadOnly}
                      defaultValue={activeConv.followUpNote || ""}
                      placeholder={isJoiningLater ? "e.g. Joining in summer" : isPaymentPending ? "e.g. Waiting for transfer" : isTrialSession ? "e.g. Trial on Saturday" : "e.g. Call back about Sunday"}
                      className={`flex-1 min-w-0 rounded-[6px] text-[11px] py-1.5 px-2 outline-none placeholder-gray-400 transition-colors disabled:opacity-60 ${
                        activeConv.followUpCompleted ? 'line-through' : ''
                      }`}
                      style={{
                        border: "1px solid var(--border-input)",
                        background: "var(--bg-input)",
                        color: activeConv.followUpCompleted ? "var(--text-muted)" : "var(--text-primary)"
                      }}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val !== (activeConv.followUpNote || '')) {
                          patchConversation(activeConv.id, { followUpNote: val, followUpCompleted: false });
                        }
                      }}
                    />
                  </div>
                  {/* Tag checkboxes row */}
                  <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                    <label
                      className="flex items-center gap-1.5 shrink-0 cursor-pointer select-none py-1.5 px-2 rounded-[6px] border transition-colors h-[29px]"
                      style={{
                        background: isJoiningLater ? 'rgba(245,158,11,0.06)' : 'var(--bg-input)',
                        borderColor: isJoiningLater ? 'rgba(245,158,11,0.25)' : 'var(--border-input)',
                      }}
                      title="Mark as joining later"
                    >
                      <input
                        type="checkbox"
                        checked={isJoiningLater}
                        disabled={isReadOnly}
                        onChange={handleToggleJoiningLater}
                        className="w-3.5 h-3.5 rounded cursor-pointer accent-[#F59E0B]"
                      />
                      <span
                        className="text-[10px] font-medium whitespace-nowrap"
                        style={{
                          color: isJoiningLater ? '#F59E0B' : 'var(--text-secondary)',
                        }}
                      >
                        Joining later
                      </span>
                    </label>
                    <label
                      className="flex items-center gap-1.5 shrink-0 cursor-pointer select-none py-1.5 px-2 rounded-[6px] border transition-colors h-[29px]"
                      style={{
                        background: isPaymentPending ? 'rgba(239,68,68,0.06)' : 'var(--bg-input)',
                        borderColor: isPaymentPending ? 'rgba(239,68,68,0.25)' : 'var(--border-input)',
                      }}
                      title="Mark as payment pending"
                    >
                      <input
                        type="checkbox"
                        checked={isPaymentPending}
                        disabled={isReadOnly}
                        onChange={() => handleToggleTag('payment-pending', 'Payment Pending - Follow up')}
                        className="w-3.5 h-3.5 rounded cursor-pointer accent-[#EF4444]"
                      />
                      <span
                        className="text-[10px] font-medium whitespace-nowrap"
                        style={{
                          color: isPaymentPending ? '#EF4444' : 'var(--text-secondary)',
                        }}
                      >
                        Payment pending
                      </span>
                    </label>
                    <label
                      className="flex items-center gap-1.5 shrink-0 cursor-pointer select-none py-1.5 px-2 rounded-[6px] border transition-colors h-[29px]"
                      style={{
                        background: isTrialSession ? 'rgba(139,92,246,0.06)' : 'var(--bg-input)',
                        borderColor: isTrialSession ? 'rgba(139,92,246,0.25)' : 'var(--border-input)',
                      }}
                      title="Mark as trial session"
                    >
                      <input
                        type="checkbox"
                        checked={isTrialSession}
                        disabled={isReadOnly}
                        onChange={() => handleToggleTag('trial-session', 'Trial Session - Follow up')}
                        className="w-3.5 h-3.5 rounded cursor-pointer accent-[#8B5CF6]"
                      />
                      <span
                        className="text-[10px] font-medium whitespace-nowrap"
                        style={{
                          color: isTrialSession ? '#8B5CF6' : 'var(--text-secondary)',
                        }}
                      >
                        Trial session
                      </span>
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      key={`fd-${activeConv.id}-${activeConv.followUpDate || ''}-${activeConv.auditionOutcome || ''}-${(activeConv.followUpTags || []).join(',')}`}
                      type="date"
                      disabled={isReadOnly}
                      defaultValue={activeConv.followUpDate || ""}
                      className={`flex-1 rounded-[6px] px-2 py-1.5 text-[11px] outline-none cursor-pointer transition-colors disabled:opacity-60 ${
                        activeConv.followUpCompleted ? 'line-through' : ''
                      }`}
                      style={{
                        border: "1px solid var(--border-input)",
                        background: "var(--bg-input)",
                        color: activeConv.followUpCompleted ? "var(--text-muted)" : "var(--text-primary)"
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== (activeConv.followUpDate || '')) {
                          patchConversation(activeConv.id, { followUpDate: val, followUpCompleted: false });
                        }
                      }}
                    />
                  </div>
                </div>
              );
            })()}
              </>
            )}

            <div>
              <h3 className="text-[9px] font-bold tracking-widest text-[#0066FF] uppercase mb-2">Notes</h3>
              <textarea
                rows={isDedicatedWaInbox ? 4 : 3}
                disabled={isReadOnly}
                key={`notes-${activeConv.id}-${activeConv.notes || ''}`}
                defaultValue={activeConv.notes || ""}
                placeholder={
                  isFinanceInbox
                    ? "Finance notes, payment receipts, billing follow-up..."
                    : isOperationInbox
                    ? "Operational notes, schedule changes, follow-up context..."
                    : "Instrument, age, follow-up promises..."
                }
                className="w-full rounded-[6px] text-[11px] p-2 outline-none placeholder-gray-400 resize-y disabled:opacity-60"
                style={{ border: "1px solid var(--border-input)", background: "var(--bg-input)", color: "var(--text-primary)" }}
                onBlur={(e) => patchConversation(activeConv.id, { notes: e.target.value })}
              />
            </div>

            <div className="mt-8 text-[9px]" style={{ color: "var(--text-muted)" }}>
              Conversation cv-{activeConv.name.toLowerCase()}
            </div>
                </>
            );

            return (
            <div
              className={
                detailsPresentation.mode === "docked"
                  ? `flex flex-col h-full shrink-0 relative ${
                      useFullBleedSidebar ? "overflow-hidden p-0" : "overflow-y-auto p-5"
                    } ${
                      showGroupInfoSide
                        ? "w-[320px] xl:w-[340px] 2xl:w-[360px]"
                        : "w-[292px] xl:w-[300px]"
                    }`
                  : `flex flex-col h-full shrink-0 fixed right-0 top-0 bottom-0 z-50 shadow-2xl animate-panel-fade ${
                      useFullBleedSidebar ? "overflow-hidden p-0" : "overflow-y-auto p-5"
                    } ${
                      showGroupInfoSide
                        ? "w-[92vw] sm:w-[360px]"
                        : "w-[85vw] sm:w-[320px]"
                    }`
              }
              style={{
                background: "var(--bg-panel)",
                borderInlineStart: "1px solid var(--border-main)",
                ...(detailsPresentation.mode === "overlay"
                  ? {
                      paddingTop: useFullBleedSidebar
                        ? "env(safe-area-inset-top, 0px)"
                        : "calc(env(safe-area-inset-top, 0px) + 1.25rem)",
                      paddingBottom: useFullBleedSidebar
                        ? "env(safe-area-inset-bottom, 0px)"
                        : "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)",
                    }
                  : {}),
              }}
            >
              {showGroupInfoSide ? (
                <GroupInfoPanel
                  groupConv={activeConv}
                  allInboxConversations={operationConversations}
                  initialMember={groupInfoModalState.initialMember}
                  isLoadingParticipants={isLoadingParticipants}
                  isExporting={downloadingConvId === activeConv.id}
                  isReadOnly={isReadOnly}
                  onClose={() => {
                    setGroupInfoModalState({ open: false, initialMember: null });
                    setShowDetailsPanel(false);
                  }}
                  onSwitchToCrmDetails={handleExpandDetailsPanel}
                  onExportChat={canDownloadChat ? () => handleDownloadConversation(activeConv) : undefined}
                  onRefreshParticipants={handleRefreshParticipants}
                  onFetchMemberProfile={fetchGroupMemberProfile}
                  onFetchMemberAvatars={fetchGroupMemberAvatars}
                  onOpenMemberChat={(member) =>
                    openGroupMemberChat(activeConv.id, member, activeConv.name)
                  }
                  onSelectConversation={handleSelectMemberConversation}
                />
              ) : showInstructorTabs && activeInstructorSummary ? (
                <OperationInstructorSidebar
                  key={activeConv.id}
                  instructorSummary={activeInstructorSummary}
                  rosterState={activeInstructorRosterState}
                  activeTab={resolveInstructorSidebarTab(instructorSidebarTabs, activeConv.id)}
                  initialViewState={instructorViewStates[activeConv.id] ?? null}
                  avatarByConversationId={operationAvatarByConvId}
                  crmNameByConversationId={operationNameByConvId}
                  openingStudentId={openingStudentId}
                  isReadOnly={isReadOnly}
                  onChangeTab={(nextTab) =>
                    setInstructorSidebarTabs((prev) => ({ ...prev, [activeConv.id]: nextTab }))
                  }
                  onSnapshotViewState={(viewState) =>
                    saveInstructorViewState(activeConv.id, viewState)
                  }
                  onRetryLoadRoster={() => {
                    void loadInstructorRoster(activeInstructorSummary.instructorId, { force: true });
                  }}
                  onSelectStudent={(student, viewState) => {
                    void handleSelectInstructorStudent(student, viewState);
                  }}
                  onClosePanel={handleCollapseDetailsPanel}
                  isDocked={detailsPresentation.mode === "docked"}
                  detailsContent={crmDetailsBody}
                />
              ) : showStudentTabs && activeStudentSummary ? (
                <OperationStudentSidebar
                  key={activeConv.id}
                  studentSummary={activeStudentSummary}
                  panelState={activeStudentPanelState}
                  activeTab={resolveStudentSidebarTab(studentSidebarTabs, activeConv.id)}
                  paymentRequests={studentPaymentVerifications.items}
                  openTasks={activeOpenChatTasks}
                  canSendToFinance={canSendPaymentToFinance}
                  cancellingPaymentId={cancellingPaymentId}
                  onChangeTab={(nextTab) =>
                    setStudentSidebarTabs((prev) => ({ ...prev, [activeConv.id]: nextTab }))
                  }
                  onRetryLoadPanel={() => {
                    void loadConversationPanel(activeConv.id, { force: true });
                  }}
                  onOpenFullHistory={handleOpenStudentFullHistory}
                  onOpenSendToFinance={(student) => setSendToFinanceStudent(student)}
                  onSelectTask={(task) => setSelectedSidebarTaskId(task.id)}
                  onCancelPaymentRequest={(requestId) => {
                    void handleCancelPaymentVerification(requestId);
                  }}
                  onOpenReceiptPreview={(receipt) => setPreviewReceiptDoc(receipt)}
                  onClosePanel={handleCollapseDetailsPanel}
                  isDocked={detailsPresentation.mode === "docked"}
                  detailsContent={crmDetailsBody}
                />
              ) : (
                crmDetailsBody
              )}
            </div>
            );
          })()}
        </>
      )}

      </>
      )}

      {/* Block 6: Operation Student Full History Modal */}
      {isOperationInbox && (
        <OperationStudentHistoryModal
          open={Boolean(historyModalStudent)}
          historyState={activeHistoryState}
          paymentRequests={
            historyModalStudent
              ? studentPaymentVerifications.items.filter(
                  (p) => p.studentId === historyModalStudent.studentId
                )
              : []
          }
          fallbackStudentName={historyModalStudent?.studentName}
          onOpenReceiptPreview={(receipt) => setPreviewReceiptDoc(receipt)}
          onRetry={() => {
            if (historyModalStudent) {
              void loadStudentHistory(historyModalStudent.studentId, { force: true });
            }
          }}
          onClose={() => setHistoryModalStudent(null)}
        />
      )}

      {/* Operations -> Finance Payment Verification Request Modal */}
      {isOperationInbox && activeConv && (
        <SendToFinanceModal
          open={Boolean(sendToFinanceStudent)}
          title={
            sendToFinanceStudent
              ? getStudentPaymentActionMeta(
                  sendToFinanceStudent,
                  studentPaymentVerifications.items.filter(
                    (p) => p.studentId === sendToFinanceStudent.studentId
                  )
                ).modalTitle
              : "Mark as Paid"
          }
          student={sendToFinanceStudent}
          conversationId={activeConv.id}
          conversationName={getEditableLeadDisplayName(activeConv)}
          receiptCandidates={activeReceiptCandidates}
          onSubmit={handleCreatePaymentVerification}
          onClose={() => setSendToFinanceStudent(null)}
        />
      )}

      {/* Block 7: Task Detail + Comments Modal opened from Operation Student Sidebar */}
      {isOperationInbox && (
        <OperationTaskDetailModal
          task={selectedSidebarTask}
          assignees={activeChatTasks.assignees}
          canEdit={canCreateOperationTask}
          todayKey={activeChatTasks.todayKey}
          onUpdate={activeChatTasks.updateTask}
          onAddComment={activeChatTasks.addComment}
          onDelete={activeChatTasks.deleteTask}
          onClose={() => setSelectedSidebarTaskId(null)}
        />
      )}

      {/* Universal PDF & Image Receipt Document Preview Modal */}
      <ReceiptPreviewModal
        receipt={previewReceiptDoc}
        onClose={() => setPreviewReceiptDoc(null)}
      />

      {/* Full-Screen Photo Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center p-4 animate-in fade-in duration-150"
          style={{
            paddingTop: "max(1rem, env(safe-area-inset-top, 0px))",
            paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
          }}
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="flex items-center justify-between w-full max-w-4xl mb-3 px-2"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-white text-[13px] font-medium truncate">
              {lightboxImage.fileName || "Photo"}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={(() => {
                  const directUrl = resolveDirectMediaUrl(lightboxImage.url);
                  return directUrl.startsWith("blob:")
                    ? directUrl
                    : `${directUrl}${directUrl.includes("?") ? "&" : "?"}download=1&name=${encodeURIComponent(
                        lightboxImage.fileName || "Photo.jpg"
                      )}`;
                })()}
                download={lightboxImage.fileName || "Photo.jpg"}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                Download
              </a>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
                title="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <img
            src={resolveDirectMediaUrl(lightboxImage.url)}
            alt={lightboxImage.fileName || "Photo preview"}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82dvh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}

      {/* Book / Reschedule Audition Modal */}
      {showAuditionModal && activeConv && (() => {
        const isReschedule = Boolean(activeConv.auditionDate);
        const timeOptions = getAuditionTimeSelectOptions(auditionTime);
        return (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inbox-audition-modal-title"
            onClick={() => !isBookingAudition && setShowAuditionModal(false)}
          >
            <div
              className="w-full max-w-[420px] rounded-2xl p-6 shadow-2xl relative border animate-in fade-in zoom-in-95 duration-150 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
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
                  <h3 id="inbox-audition-modal-title" className="text-[16px] font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {isReschedule ? "Reschedule Audition" : "Book Audition"} for {activeConv.name}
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

      {/* ── Delete Message Confirmation Modal (WhatsApp) ── */}
      {unsendingMessage && activeConv && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setUnsendingMessage(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl p-5 shadow-2xl flex flex-col gap-4"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border-main)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-bold" style={{ color: "var(--text-primary)" }}>
                  Delete message for everyone?
                </h3>
                <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  This will delete the message for everyone in the WhatsApp chat. A &ldquo;This message was deleted&rdquo; notice will remain in the conversation history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnsendingMessage(null)}
                className="p-1.5 rounded-lg transition-colors hover:opacity-70 cursor-pointer shrink-0"
                style={{ color: "var(--text-secondary)" }}
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(unsendingMessage.text || unsendingMessage.hasAttachments) && (
              <div
                className="px-3.5 py-2.5 rounded-xl text-[13px] line-clamp-3 break-words"
                style={{
                  background: "var(--bg-pill)",
                  border: "1px solid var(--border-main)",
                  color: "var(--text-primary)",
                }}
                dir="auto"
              >
                {unsendingMessage.text || "Attachment"}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setUnsendingMessage(null)}
                className="h-[36px] px-4 text-[12px] font-medium rounded-xl cursor-pointer hover:opacity-80 transition-colors"
                style={{
                  background: "var(--bg-pill)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-secondary)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUnsending}
                onClick={handleConfirmUnsendMessage}
                className="h-[36px] px-4 text-[12px] font-semibold text-white rounded-xl cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-50"
                style={{ background: "#EF4444" }}
              >
                {isUnsending ? "Deleting..." : "Delete for everyone"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── New Dedicated WhatsApp Chat Modal (Operation / Finance) ── */}
      {isDedicatedWaInbox && showNewOpChatModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => !opChatCreating && setShowNewOpChatModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`New ${inboxAccountLabel} WhatsApp Chat`}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl p-5 shadow-2xl flex flex-col gap-3.5"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-main)",
              paddingBottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[16px] font-bold" style={{ color: "var(--text-primary)" }}>
                  New {inboxAccountLabel} Chat
                </h3>
                <p className="text-[12px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  Start or open a WhatsApp conversation on the {inboxAccountLabel} number.
                </p>
              </div>
              <button
                type="button"
                disabled={opChatCreating}
                onClick={() => setShowNewOpChatModal(false)}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-lg hover:opacity-75 cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              className="flex flex-col gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (opChatCreating) return;
                setOpChatError(null);
                setOpChatCreating(true);
                try {
                  const res = await createManualLead({
                    phone: opChatPhone,
                    name: opChatName || undefined,
                    branch: opChatBranch || undefined,
                    agent: opChatAgent || "Unassigned",
                    notes: opChatNotes || undefined,
                    inbox: isFinanceInbox ? "finance" : "operation",
                  });
                  if (!res.ok) {
                    setOpChatError(res.error || "Could not create chat.");
                    return;
                  }
                  setShowNewOpChatModal(false);
                  if (res.conversationId) {
                    setActiveChatId(res.conversationId);
                    setMobileView("chat");
                  }
                } finally {
                  setOpChatCreating(false);
                }
              }}
            >
              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={opChatPhone}
                  onChange={(e) => setOpChatPhone(e.target.value)}
                  placeholder="e.g. +966501234567 or 01012345678"
                  className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg px-3 text-[16px] sm:text-[13px] outline-none"
                  style={{
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Name (Optional)
                </label>
                <input
                  type="text"
                  value={opChatName}
                  onChange={(e) => setOpChatName(e.target.value)}
                  placeholder="Student or parent name"
                  className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg px-3 text-[16px] sm:text-[13px] outline-none"
                  style={{
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Branch (Optional)
                  </label>
                  <BranchSelect
                    value={opChatBranch}
                    onChange={setOpChatBranch}
                    branchGroups={branchGroups}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                    Assigned To
                  </label>
                  <select
                    value={opChatAgent}
                    onChange={(e) => setOpChatAgent(e.target.value)}
                    disabled={!canHandleAssignment}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg px-2.5 text-[14px] sm:text-[12px] outline-none"
                    style={{
                      background: "var(--bg-input)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="Unassigned">Unassigned</option>
                    {isChairman ? (
                      effectiveAssignableAgents.map((a) => (
                        <option key={a.name} value={a.name}>
                          {a.name}
                        </option>
                      ))
                    ) : user?.name ? (
                      <option value={user.name}>{user.name}</option>
                    ) : null}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={opChatNotes}
                  onChange={(e) => setOpChatNotes(e.target.value)}
                  placeholder={
                    isFinanceInbox
                      ? "Payment note, invoice reference, or context..."
                      : "Schedule note, request, or context..."
                  }
                  className="w-full rounded-lg p-2.5 text-[14px] sm:text-[12px] outline-none resize-y"
                  style={{
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>

              {opChatError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg text-[12px] font-medium border"
                  style={{
                    background: "var(--label-red-bg)",
                    borderColor: "var(--label-red-border)",
                    color: "var(--label-red-text)",
                  }}
                >
                  {opChatError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={opChatCreating}
                  onClick={() => setShowNewOpChatModal(false)}
                  className="min-h-[44px] sm:min-h-[36px] px-4 text-[12px] font-medium rounded-xl cursor-pointer hover:opacity-80"
                  style={{
                    background: "var(--bg-pill)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-secondary)",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={opChatCreating || !opChatPhone.trim()}
                  className="min-h-[44px] sm:min-h-[36px] px-4 text-[12px] font-semibold text-white rounded-xl bg-[#0066FF] hover:bg-[#0055D6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {opChatCreating ? "Opening..." : "Start Chat"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inbox action & error toast */}
      {inboxToast && (
        <div
          role={inboxToast.type === "error" ? "alert" : "status"}
          className="fixed left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-[110] rounded-xl px-3.5 py-2.5 shadow-xl flex items-center gap-2.5 border"
          style={{
            bottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
            background: "var(--bg-card)",
            borderColor: inboxToast.type === "error" ? "rgba(239, 68, 68, 0.45)" : "var(--border-main)",
            color: "var(--text-primary)",
          }}
        >
          {inboxToast.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-[#FF3B30]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#34C759]" />
          )}
          <span className="text-[12.5px] font-medium flex-1 leading-snug truncate">
            {inboxToast.message}
          </span>
          {inboxToast.onUndo && (
            <button
              type="button"
              onClick={inboxToast.onUndo}
              className="min-h-[36px] sm:min-h-0 px-2 py-1 text-[12px] font-semibold text-[#0066FF] hover:underline cursor-pointer shrink-0"
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={() => setInboxToast(null)}
            aria-label="Dismiss notification"
            className="min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] -mr-1 rounded-lg flex items-center justify-center hover:opacity-75 cursor-pointer shrink-0"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {notifyModalConv && (
        <NotifyAdmissionModal
          conversation={notifyModalConv}
          onClose={() => setNotifyModalConv(null)}
          onSent={(count) =>
            setInboxToast({
              type: "success",
              message:
                count === 1
                  ? "Notification sent to 1 officer."
                  : `Notification sent to ${count} officers.`,
            })
          }
        />
      )}

      {!isDedicatedWaInbox && !isReadOnly && showNewAdmissionsWaModal && (
        <NewWhatsAppContactModal
          conversations={admissionsConversations}
          onLookupWhatsAppContact={lookupWhatsAppContact}
          onOpenWhatsAppContact={openWhatsAppContact}
          onSuccess={handleAdmissionsWhatsAppContactOpened}
          onClose={() => {
            setShowNewAdmissionsWaModal(false);
            requestAnimationFrame(() => newAdmissionsWaBtnRef.current?.focus());
          }}
        />
      )}
    </div>
  );
}
