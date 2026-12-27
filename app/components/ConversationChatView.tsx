"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ArrowLeft,
  X,
  AlertCircle,
  Pencil,
  Reply,
  Copy,
  Check,
  CheckCheck,
  Plus,
  FileText,
  Download,
  ExternalLink,
  Clock,
  Trash2,
  UploadCloud,
  SmilePlus,
  Users,
  ChevronRight,
  Search,
} from "lucide-react";
import { useCRM, Message, Conversation } from "../context/CRMContext";
import { resolveDirectMediaUrl } from "../utils/apiBase";
import {
  useAuth,
  normalizeRole,
  isDirectorOrChairmanRole,
  isAdmissionRole,
  canAccessInbox,
  canSendChatMessagesRole,
} from "./AuthProvider";
import { resolveConvInboxMode } from "../utils/inboxFilters";
import { computeTikTokWindowStatus } from "../utils/tiktokChannel";
import { ChatInputBar, OutgoingAttachmentPayload, formatFileSize } from "./ChatInputBar";
import { ChatSearchBar } from "./ChatSearchBar";
import { DraftMessageBubble } from "./DraftMessageBubble";
import { GroupInfoPanel } from "./GroupInfoPanel";
import {
  type ChatTimelineDraft,
  type ComposerAgentId,
  resolveChatDraftState,
} from "../utils/composerAgent";
import { renderWhatsAppText } from "../utils/messageFormatting";
import { findNormalizedMatchRanges } from "../utils/chatMessageSearch";
import { renderHighlightedText, type SearchHighlightOptions } from "../utils/searchHighlight";
import type { MessageMention } from "../utils/groupMentions";
import { EmojiPicker, recordRecentEmoji } from "./EmojiPicker";
import {
  canToggleReactionPill,
  getChannelReactionConfig,
  normalizeReactionEmoji,
} from "../utils/emojiQuick";
import { formatMetaErrorMessage, ParsedMetaError } from "../utils/errorParser";
import { useChatMessageSearch } from "../hooks/useChatMessageSearch";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import MessageTemplate, { parseTemplateAttachment } from "./MessageTemplate";
import InstagramMedia from "./InstagramMedia";
import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { ChatDateDivider } from "./ChatDateDivider";
import { isWebsiteLead } from "../utils/websiteLead";
import { NotifyAdmissionButton } from "./NotifyAdmissionButton";
import { buildChatDateDividerLabels, formatChatMessageTooltip } from "../utils/time";
import type { LeadAgentScope } from "../utils/followupAgent";
import {
  buildConfirmedReplyMessages,
  getWhatsAppEditEligibility,
  getWhatsAppGhostDisplayMode,
  isMediaAttachmentLike,
  isPlaceholderMessageText,
  isTemplateAttachmentLike,
  shouldRenderLegacyTemplateFallback,
} from "../utils/conversationMessages";

// ─── Helper Functions ────────────────────────────────────────────────────────

const isRealPhone = (p?: string): boolean => {
  if (!p) return false;
  const s = p.trim().toLowerCase();
  if (s.startsWith("live ") || s === "live") return false;
  const digits = p.replace(/[^\d]/g, "");
  return digits.length >= 7;
};

interface AttachmentItem {
  type?: string;
  url?: string;
  previewUrl?: string;
  fileName?: string;
  title?: string;
  fileSize?: number;
  mimeType?: string;
  payload?: {
    url?: string;
    title?: string;
    template_type?: string;
    generic?: unknown;
    button?: unknown;
    elements?: unknown;
    ig_post_media_id?: string;
  };
  elements?: unknown;
  caption?: string;
  author?: string;
  username?: string;
  timestamp?: number;
  mediaUrl?: string;
}

const extractPhoneFromConversation = (conv?: Conversation | null): string => {
  if (!conv) return "";
  if (conv.isGroup || /^(?:op_)?grp_/i.test(String(conv.id || ""))) return "";
  if (isRealPhone(conv.phone)) return conv.phone;
  if (conv.formPhone && isRealPhone(conv.formPhone)) return `+${String(conv.formPhone).replace(/\D/g, "")}`;
  const fa = conv.formAnswers as Record<string, unknown> | undefined;
  if (fa && typeof fa.phone === "string" && isRealPhone(fa.phone)) {
    return fa.phone;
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

// ─── Component Props ─────────────────────────────────────────────────────────

export interface ConversationChatViewProps {
  conversationId: string;
  onClose?: () => void;
  onBackToDetails?: () => void;
  showBackToDetails?: boolean;
  extraHeaderActions?: React.ReactNode;
  className?: string;
  agentScope?: LeadAgentScope;
}

export const ConversationChatView = React.memo(function ConversationChatView({
  conversationId,
  onClose,
  onBackToDetails,
  showBackToDetails = false,
  extraHeaderActions,
  className = "",
  agentScope = "both",
}: ConversationChatViewProps) {
  const {
    conversations,
    operationConversations,
    financeConversations,
    setActiveChatId,
    fetchChatMessages,
    fetchFullChatMessages,
    chatPaginationById,
    patchConversation,
    editMessage,
    unsendMessage,
    reactToMessage,
    addOptimisticMessages,
    finalizeOptimisticMessages,
    openChat,
    fetchGroupParticipants,
    fetchGroupMemberProfile,
    fetchGroupMemberAvatars,
    openGroupMemberChat,
    updateConversationClaude,
  } = useCRM();

  const { user, token, authFetch, isReadOnly } = useAuth();

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === conversationId) ?? null,
    [conversations, conversationId]
  );

  const userClean = (user?.name || "").trim().toLowerCase();
  const agentClean = (activeConv?.agent || "").trim().toLowerCase();
  const isAssigned = !!agentClean && agentClean !== "unassigned";
  const isAssignedToMe = isAssigned && !!userClean && userClean === agentClean;
  const isChairman = isDirectorOrChairmanRole(user?.role);
  const isAdmission = isAdmissionRole(user?.role);
  const isAssignedToOther = isAssigned && !isAssignedToMe;
  const canSendMessages = !isReadOnly && canSendChatMessagesRole(user?.role);
  const canOpenFullInbox = activeConv ? canAccessInbox(user, resolveConvInboxMode(activeConv)) : false;
  const chatViewOnlyReason = isReadOnly
    ? "View-only mode (Marketing role)"
    : !canSendMessages
    ? "View-only chat · Enrollment Director cannot send messages"
    : undefined;

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [sendError, setSendError] = useState<ParsedMetaError | null>(null);
  const [isLoadingParticipants, setIsLoadingParticipants] = useState(false);
  const [groupInfoModalOpen, setGroupInfoModalOpen] = useState(false);
  const [touchActionsMsgId, setTouchActionsMsgId] = useState<string | null>(null);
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
    time: string;
  } | null>(null);
  const [isUnsending, setIsUnsending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    text: string;
    senderName?: string;
    isIncoming?: boolean;
    attachments?: AttachmentItem[];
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

  useMobileBackLayer({
    id: "chat-view-lightbox",
    active: Boolean(lightboxImage),
    onBack: () => setLightboxImage(null),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "chat-view-group-info",
    active: groupInfoModalOpen,
    onBack: () => setGroupInfoModalOpen(false),
    scope: "overlay",
  });
  useMobileBackLayer({
    id: "chat-view-unsend",
    active: Boolean(unsendingMessage && !isUnsending),
    onBack: () => setUnsendingMessage(null),
    scope: "overlay",
  });
  const [isDraggingOverChat, setIsDraggingOverChat] = useState(false);
  const [droppedFilesForInput, setDroppedFilesForInput] = useState<{
    chatId: string;
    files: File[];
    timestamp: number;
  } | null>(null);
  const handleClearDroppedFiles = useCallback(() => {
    setDroppedFilesForInput(null);
  }, []);
  const activeChatIdRef = useRef<string | null>(conversationId || null);
  useEffect(() => {
    const currentId = conversationId || null;
    activeChatIdRef.current = currentId;
    return () => {
      if (activeChatIdRef.current === currentId) {
        activeChatIdRef.current = null;
      }
    };
  }, [conversationId]);
  const dragDepthRef = useRef(0);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const isNavigatingToFullChatRef = useRef<boolean>(false);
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
    if (!activeConv || !isStrictChairman || activeConv.isGroup) return null;
    if (resolveConvInboxMode(activeConv) !== "admissions") return null;
    return resolveChatDraftState({
      chatId: activeConv.id,
      localDraft: localTimelineDraft,
      serverDraftText: activeConv.claudeDraftText,
      dismissedServerDraft,
    });
  }, [activeConv, dismissedServerDraft, isStrictChairman, localTimelineDraft]);

  const activeServerPagination = activeConv ? chatPaginationById[activeConv.id] : undefined;
  const hasMoreServerMessages = Boolean(activeServerPagination?.hasMore);

  const visibleMessages = useMemo(() => {
    if (!activeConv || !Array.isArray(activeConv.messages) || activeConv.messages.length === 0) {
      return [];
    }
    return activeConv.messages.filter(
      (m) => getWhatsAppGhostDisplayMode(m, activeConv.channel) !== "hide"
    );
  }, [activeConv]);

  const dateDividerLabels = useMemo(
    () => buildChatDateDividerLabels(visibleMessages),
    [visibleMessages]
  );

  // Scroll only the inner chat container so outer modal/drawer/page containers never jump
  const scrollChildIntoChatContainer = useCallback(
    (el: HTMLElement, behavior: ScrollBehavior = "smooth") => {
      const container = chatScrollContainerRef.current;
      if (!container) {
        el.scrollIntoView({ behavior, block: "center" });
        return;
      }
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const delta = eRect.top - cRect.top - (cRect.height - eRect.height) / 2;
      const effectiveBehavior: ScrollBehavior =
        behavior === "smooth" && Math.abs(delta) > cRect.height * 3 ? "auto" : behavior;
      container.scrollBy({ top: delta, behavior: effectiveBehavior });
    },
    []
  );

  // Smooth-scroll viewport to referenced original message (fetching older history on demand)
  const scrollToMessage = useCallback(
    async (targetId: string) => {
      if (!targetId) return;
      const highlightEl = (el: HTMLElement) => {
        scrollChildIntoChatContainer(el, "smooth");
        const bubble = (el.querySelector("[data-msg-bubble]") || el) as HTMLElement;
        if (bubble) {
          bubble.classList.remove("msg-jump-highlight");
          void bubble.offsetWidth;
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

      if (conversationId && hasMoreServerMessages) {
        const originChatId = conversationId;
        await fetchFullChatMessages(originChatId);
        if (activeChatIdRef.current !== originChatId) return;
        waitAndHighlight(targetId);
      }
    },
    [conversationId, fetchFullChatMessages, hasMoreServerMessages, scrollChildIntoChatContainer]
  );

  const chatSearch = useChatMessageSearch({
    conversationId: activeConv?.id ?? null,
    messages: visibleMessages,
    channel: activeConv?.channel,
    hasMoreServerMessages,
    fetchFullHistory: fetchFullChatMessages,
    onJumpToMessage: scrollToMessage,
  });

  useMobileBackLayer({
    id: "chat-view-search",
    active: chatSearch.isOpen,
    onBack: chatSearch.closeSearch,
    scope: "overlay",
  });

  // Compute clamped fixed coordinates for reaction bars
  const computeReactionBarStyle = useCallback(
    (anchorRect: DOMRect, isIncoming: boolean, barWidth = 284): React.CSSProperties => {
      const BAR_W = barWidth;
      const BAR_H = 46;
      const containerRect = chatScrollContainerRef.current?.getBoundingClientRect();
      const minTop = (containerRect ? containerRect.top : 64) + 8;
      const maxBottom = (containerRect ? containerRect.bottom : window.innerHeight - 70) - 8;
      const minLeft = (containerRect ? containerRect.left : 0) + 12;
      const maxRight = (containerRect ? containerRect.right : window.innerWidth) - 12;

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

  // Clear delivery error, reply context and active menus on conversation change
  useEffect(() => {
    setSendError(null);
    setEditingMessage(null);
    setReplyingTo(null);
    setActiveReactionMenu(null);
    setFullEmojiMenu(null);
    setDroppedFilesForInput(null);
    setIsDraggingOverChat(false);
    dragDepthRef.current = 0;
  }, [conversationId]);

  // Activate chat in CRM context & load message history
  useEffect(() => {
    if (!conversationId) return;

    setActiveChatId(conversationId);

    const hasCached = Boolean(activeConv?.messages && activeConv.messages.length > 0);
    if (!hasCached) {
      setIsLoadingMessages(true);
    }

    let isSubscribed = true;
    fetchChatMessages(conversationId)
      .catch((err) => {
        console.warn("Failed to fetch messages for conversation:", conversationId, err);
      })
      .finally(() => {
        if (isSubscribed) {
          setIsLoadingMessages(false);
        }
      });

    return () => {
      isSubscribed = false;
      if (!isNavigatingToFullChatRef.current) {
        setActiveChatId(null);
      }
    };
  }, [conversationId, setActiveChatId, fetchChatMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dismiss quick reaction menu on outside click
  useEffect(() => {
    if (!activeReactionMenu) return;
    const handleClickOutside = () => {
      setActiveReactionMenu(null);
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, [activeReactionMenu]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const container = chatScrollContainerRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior });
  }, []);

  // Scroll to bottom only on chat switch or when a new message arrives at the tail —
  // never when older paginated messages are prepended at the top (e.g. during search).
  const lastActiveMsgId =
    activeConv?.messages && activeConv.messages.length > 0
      ? activeConv.messages[activeConv.messages.length - 1].id
      : null;
  const prevChatScrollSigRef = useRef<{ chatId: string | null; lastMsgId: string | null }>({
    chatId: null,
    lastMsgId: null,
  });
  useEffect(() => {
    if (!conversationId || !lastActiveMsgId) {
      prevChatScrollSigRef.current = { chatId: conversationId || null, lastMsgId: null };
      return;
    }
    const prev = prevChatScrollSigRef.current;
    if (prev.chatId !== conversationId || prev.lastMsgId !== lastActiveMsgId) {
      prevChatScrollSigRef.current = { chatId: conversationId, lastMsgId: lastActiveMsgId };
      scrollToBottom("auto");
    }
  }, [conversationId, lastActiveMsgId, scrollToBottom]);

  const isNearBottomRef = useRef(true);

  const handleChatScroll = useCallback(() => {
    if (!chatScrollContainerRef.current) return;
    if (activeReactionMenu) setActiveReactionMenu(null);
    if (fullEmojiMenu) setFullEmojiMenu(null);

    const c = chatScrollContainerRef.current;
    isNearBottomRef.current = c.scrollHeight - c.scrollTop - c.clientHeight <= 140;
  }, [activeReactionMenu, fullEmojiMenu]);

  // On narrow/mobile screens, keep the latest messages visible whenever the chat container shrinks
  // (soft keyboard opening, multiline composer growth, or reply preview opening).
  useEffect(() => {
    if (typeof window === "undefined" || typeof ResizeObserver === "undefined") return;
    const container = chatScrollContainerRef.current;
    if (!container) return;

    let prevHeight = container.clientHeight;
    const observer = new ResizeObserver(() => {
      if (window.innerWidth >= 768) {
        prevHeight = container.clientHeight;
        return;
      }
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
  }, [conversationId]);

  useEffect(() => {
    if (!chatScrollContainerRef.current) return;

    const timer = setTimeout(() => {
      if (replyingTo?.id) {
        if (isNearBottomRef.current) {
          messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        } else {
          const targetEl = document.getElementById(`msg-${replyingTo.id}`);
          if (targetEl) {
            targetEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      } else if (isNearBottomRef.current) {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    }, 60);

    return () => clearTimeout(timer);
  }, [replyingTo]);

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

  // Sending reply with 0ms optimistic message insertion & server sync
  const handleRefreshParticipants = useCallback(async () => {
    if (!activeConv || !activeConv.isGroup || activeConv.channel !== "WA") return;
    setIsLoadingParticipants(true);
    try {
      await fetchGroupParticipants(activeConv.id, { forceRefresh: true });
    } finally {
      setIsLoadingParticipants(false);
    }
  }, [activeConv, fetchGroupParticipants]);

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

      if ((isAdmission || isChairman) && !isAssigned && user?.name) {
        patchConversation(chatId, { agent: user.name });
      }

      setSendError(null);
      setReplyingTo(null);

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

        const serverAttachments = hasAttachments
          ? attachments!.map((att) => {
              const copy = { ...att };
              delete copy.previewUrl;
              return copy;
            })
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
      isChairman,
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
      if (!activeConv || !canSendMessages) return false;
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
    [activeConv, canSendMessages, editMessage]
  );

  const handleConfirmUnsendMessage = useCallback(async () => {
    if (!activeConv || !unsendingMessage || !canSendMessages || isUnsending) return;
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
  }, [activeConv, unsendingMessage, canSendMessages, isUnsending, editingMessage?.id, replyingTo?.id, unsendMessage]);

  const handleReactToMessage = useCallback(
    async (messageId: string, emoji: string) => {
      if (!activeConv || !canSendMessages) return;
      const originChatId = activeConv.id;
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
    [activeConv, canSendMessages, reactToMessage]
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
    (msg: Message) => {
      if (!activeConv || !canSendMessages || isReadOnly) return;
      setActiveReactionMenu(null);
      setFullEmojiMenu(null);
      setEditingMessage(null);
      const isIncoming = Boolean(msg.isIncoming);
      const quoteAuthor = isIncoming
        ? activeConv.isGroup
          ? msg.senderName || "Group Member"
          : activeConv.leadName || activeConv.profileName || activeConv.name || "Customer"
        : "You";

      setReplyingTo({
        id: msg.id,
        text: msg.text || (msg.attachments?.length ? "Attachment" : ""),
        senderName: quoteAuthor,
        isIncoming,
        attachments: msg.attachments,
      });

      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }

      const el = document.getElementById(`msg-${msg.id}`);
      if (el) {
        const bubble = (el.querySelector("[data-msg-bubble]") || el) as HTMLElement;
        bubble.classList.add("scale-[0.985]", "ring-2", "ring-[#0066FF]/60", "transition-all", "duration-100");
        setTimeout(() => {
          bubble.classList.remove("scale-[0.985]", "ring-2", "ring-[#0066FF]/60");
        }, 180);
      }
    },
    [activeConv, canSendMessages, isReadOnly]
  );

  if (!activeConv) {
    return (
      <div className={`flex-1 flex flex-col items-center justify-center p-6 text-center ${className}`}>
        <div className="w-8 h-8 rounded-full border-2 border-[#0066FF] border-t-transparent animate-spin mb-3" />
        <p className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
          Loading conversation...
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-3 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#0066FF] text-white hover:bg-[#0055d4] transition-colors cursor-pointer"
          >
            Close
          </button>
        )}
      </div>
    );
  }

  const convPhone = extractPhoneFromConversation(activeConv);

  return (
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
      className={`relative flex-1 flex flex-col min-w-0 h-full overflow-hidden ${className}`}
      style={{ background: "var(--bg-page)" }}
    >
      {/* Drag & Drop File Overlay */}
      {isDraggingOverChat && (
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

      {/* Header Bar */}
      <div
        className="flex items-center justify-between px-4 sm:px-5 py-3 gap-2 shrink-0 select-none"
        style={{ background: "var(--bg-card)", borderBottom: "1px solid var(--border-main)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {showBackToDetails && onBackToDetails && (
            <button
              type="button"
              onClick={onBackToDetails}
              className="p-1 -ml-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
              title="Back to lead details"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <div className="min-w-0">
            {activeConv.isGroup && activeConv.channel === "WA" ? (
              <button
                type="button"
                onClick={() => {
                  setGroupInfoModalOpen(true);
                  if (!activeConv.groupParticipants || activeConv.groupParticipants.length === 0) {
                    handleRefreshParticipants();
                  }
                }}
                title="View group info and members"
                className="text-left min-w-0 max-w-full rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 shrink-0 text-[#0066FF]" aria-label="WhatsApp Group" />
                  <h2
                    className="text-[14px] sm:text-[15px] font-bold truncate group-hover:underline"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {activeConv.name}
                  </h2>
                  <ChevronRight
                    className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                    style={{ color: "var(--text-secondary)" }}
                  />
                </div>
                <div className="flex items-center text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  <span className="truncate">
                    WhatsApp Group
                    {(activeConv.groupParticipants?.length || activeConv.groupMeta?.size || 0) > 0
                      ? ` · ${activeConv.groupParticipants?.length || activeConv.groupMeta?.size} members`
                      : ""}
                    {" · Tap for members"}
                  </span>
                </div>
              </button>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] sm:text-[15px] font-bold truncate" style={{ color: "var(--text-primary)" }}>
                    {activeConv.name}
                    {activeConv.leadName && activeConv.leadName !== activeConv.name ? ` · ${activeConv.leadName}` : ""}
                  </h2>
                </div>
                <div className="flex items-center text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  <span className="truncate">
                    {activeConv.channel === "WA"
                      ? activeConv.metaChannel === "FB"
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
                  {convPhone && (
                    <>
                      <span className="mx-1 shrink-0">•</span>
                      <span className="truncate font-medium">{convPhone}</span>
                    </>
                  )}
                  {activeConv.channel === "WA" && activeConv.windowLeft && (
                    <>
                      <span className="mx-1 shrink-0">•</span>
                      <span
                        className={`shrink-0 ${
                          activeConv.windowLeft === "Closed" ? "text-[#FF9500]" : "text-[#34C759]"
                        }`}
                      >
                        {activeConv.windowLeft === "Closed" ? "Window closed" : `${activeConv.windowLeft}`}
                      </span>
                    </>
                  )}
                  {activeConv.channel === "TT" && (() => {
                    const ttWindow = computeTikTokWindowStatus(activeConv.messages);
                    return (
                      <>
                        <span className="mx-1 shrink-0">•</span>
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
              </>
            )}
          </div>
        </div>

        {/* Right side header actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {extraHeaderActions}

          {isStrictChairman && resolveConvInboxMode(activeConv) === "admissions" && (
            <NotifyAdmissionButton conversation={activeConv} compact />
          )}

          {/* In-chat Search Toggle Button */}
          <button
            type="button"
            onClick={chatSearch.toggleSearch}
            aria-label={chatSearch.isOpen ? "Close search in conversation" : "Search in conversation"}
            aria-expanded={chatSearch.isOpen}
            title={chatSearch.isOpen ? "Close search" : "Search in conversation"}
            className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center p-1.5 rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={
              chatSearch.isOpen
                ? { color: "var(--bg-banner)", background: "var(--bg-selected)" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Search className="w-4 h-4" aria-hidden="true" />
          </button>

          {/* Optional Open in full inbox link (hidden for roles without Inbox access) */}
          {canOpenFullInbox && (
            <button
              type="button"
              onClick={() => {
                isNavigatingToFullChatRef.current = true;
                openChat(activeConv.id);
              }}
              title="Open full conversation in Inbox"
              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[#0066FF] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              title="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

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

      {/* Message History Container */}
      <div
        ref={chatScrollContainerRef}
        onScroll={handleChatScroll}
        className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-5 flex flex-col gap-3.5"
      >
        {isLoadingMessages && (!activeConv.messages || activeConv.messages.length === 0) ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12">
            <div className="w-8 h-8 rounded-full border-2 border-[#0066FF] border-t-transparent animate-spin mb-3" />
            <p className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
              Loading message history...
            </p>
          </div>
        ) : activeConv.messages.length === 0 ? (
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
                {isWebsiteLead(activeConv)
                  ? "No messages in this conversation yet. Send a WhatsApp message below to start chatting with this lead."
                  : "No messages in this conversation yet. Send a message below to start chatting with this lead."}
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
        ) : null}

        {visibleMessages.length > 0 && (
          <div className="flex-1 min-h-0 md:hidden" aria-hidden="true" />
        )}
        {visibleMessages.map((msg, msgIdx) => {
            const dateDividerLabel = dateDividerLabels[msgIdx];
            const isSearchMatch =
              chatSearch.isOpen && chatSearch.matchedMessageIds.has(msg.id);
            const isActiveSearchMatch =
              isSearchMatch && chatSearch.activeMessageId === msg.id;
            const searchHighlight: SearchHighlightOptions | undefined =
              isSearchMatch && chatSearch.activeQuery
                ? { query: chatSearch.activeQuery, isActiveMatch: isActiveSearchMatch }
                : undefined;
            const timeTooltip = formatChatMessageTooltip(msg.timestamp, msg.time);
          const ghostMode = getWhatsAppGhostDisplayMode(msg, activeConv.channel);
          const msgAttachments = (msg.attachments || []) as AttachmentItem[];
          const hasTemplateAttachment = msgAttachments.some(isTemplateAttachmentLike);
          const hasSharedPostAttachment = msgAttachments.some(
            (a) => a.type === "ig_post" || a.type === "ig_reel" || a.type === "share"
          );
          const hasMediaAttachment = msgAttachments.some(isMediaAttachmentLike);
          const shouldRenderFallbackCard = shouldRenderLegacyTemplateFallback(msg, activeConv.channel);

          let showPlainText = Boolean(msg.text && !isPlaceholderMessageText(msg.text));
          if (showPlainText && hasMediaAttachment && msgAttachments.length > 0) {
            const trimmedMsgText = msg.text.trim();
            const matchesAttachmentFileName = msgAttachments.some(
              (a) => a.fileName && a.fileName.trim() === trimmedMsgText
            );
            if (matchesAttachmentFileName) {
              showPlainText = false;
            }
          }
          if (hasSharedPostAttachment && msg.text) {
            const lowerText = msg.text.trim().toLowerCase();
            if (
              lowerText === "shared post/reel" ||
              lowerText === "[shared post/reel]" ||
              lowerText === "🔗 [shared post/reel]" ||
              lowerText.includes("shared post/reel")
            ) {
              showPlainText = false;
            }
          }
          if (showPlainText && hasTemplateAttachment) {
            const firstTemplateAtt = msg.attachments?.find(isTemplateAttachmentLike);
            const parsed = parseTemplateAttachment(firstTemplateAtt, msg.isIncoming, convPhone);
            if (parsed.length > 0 && parsed[0].title.trim() === msg.text.trim()) {
              showPlainText = false;
            }
          }

          const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
          const isDeletedMsg = Boolean(msg.isDeleted);
          const editEligibility = getWhatsAppEditEligibility(msg, activeConv.channel);
          const canEditThisMessage = canSendMessages && editEligibility.canEdit;
          const editButtonLabel = editEligibility.isMediaCaption
            ? editEligibility.initialText
              ? "Edit caption (within 15m)"
              : "Add caption (within 15m)"
            : "Edit message (within 15m)";
          const canUnsendThisMessage =
            canSendMessages &&
            !isDeletedMsg &&
            !msg.isIncoming &&
            !msg.id.startsWith("temp_") &&
            activeConv.channel === "WA" &&
            (!msg.timestamp || Date.now() - msg.timestamp <= FORTY_EIGHT_HOURS_MS);
          const canReplyToThisMessage = canSendMessages && !isDeletedMsg;
          const reactionConfig = getChannelReactionConfig(activeConv.channel);
          const canReactToThisMessage =
            canSendMessages && !isDeletedMsg && !msg.id.startsWith("temp_") && reactionConfig.canReact;
          const isEditingThis = editingMessage?.id === msg.id;
          const isReplyingToThis = replyingTo?.id === msg.id;
          const isReactionOpen = activeReactionMenu?.msgId === msg.id;
          const isFullPickerOpen = fullEmojiMenu?.msgId === msg.id;
          const reactions = msg.reactions || [];
          const rawSelfEmoji = reactions.find((r) => r.fromMe)?.emoji || null;
          const myReactionEmoji = rawSelfEmoji ? normalizeReactionEmoji(rawSelfEmoji) : null;

          const groupedReactions = reactions.reduce<
            { emoji: string; count: number; hasMe: boolean; senders: string[] }[]
          >((acc, r) => {
            const emoji = normalizeReactionEmoji(r.emoji);
            if (!emoji) return acc;
            const existing = acc.find((item) => item.emoji === emoji);
            const senderLabel = r.fromMe ? "You" : r.sender || activeConv.name || "Contact";
            if (existing) {
              existing.count += 1;
              if (r.fromMe) existing.hasMe = true;
              existing.senders.push(senderLabel);
            } else {
              acc.push({
                emoji,
                count: 1,
                hasMe: Boolean(r.fromMe),
                senders: [senderLabel],
              });
            }
            return acc;
          }, []);

          return (
            <React.Fragment key={msg.id}>
              {dateDividerLabel && <ChatDateDivider label={dateDividerLabel} />}
              <div
                id={`msg-${msg.id}`}
                onClick={(e) => {
                  if (typeof window === "undefined") return;
                  if (!window.matchMedia("(hover: none), (pointer: coarse)").matches) return;
                  const targetEl = e.target as HTMLElement | null;
                  if (targetEl?.closest("button, a, audio, video, input, textarea, select, [data-no-row-reply]")) {
                    return;
                  }
                  setTouchActionsMsgId((prev) => (prev === msg.id ? null : msg.id));
                }}
              onDoubleClick={(e) => {
                if (!canReplyToThisMessage) return;
                const targetEl = e.target as HTMLElement | null;
                if (
                  targetEl?.closest(
                    "[data-msg-bubble], button, a, audio, video, img, input, textarea, select, [data-no-row-reply]"
                  )
                ) {
                  return;
                }
                handleStartReply(msg);
              }}
              className={`group relative flex flex-col w-full py-0.5 select-none ${
                msg.isIncoming ? "items-start" : "items-end"
              } ${groupedReactions.length > 0 ? "mb-2" : ""}`}
              title={canReplyToThisMessage ? "Double-click row to reply" : undefined}
            >
              {activeConv.isGroup && msg.isIncoming && (
                <span
                  className="text-[11px] font-semibold mb-1 px-1.5"
                  style={{ color: "#0066FF" }}
                >
                  {msg.senderName || "Group Member"}
                </span>
              )}
              {!msg.isIncoming && msg.senderName && (
                <span
                  className="text-[11px] font-medium mb-1 px-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {msg.senderName}
                </span>
              )}

              <div
                data-msg-bubble-row
                className={`relative flex items-center gap-1.5 max-w-full ${
                  msg.isIncoming ? "flex-row" : "flex-row-reverse"
                }`}
              >
                {/* Floating Quick Reaction Bar */}
                {isReactionOpen && activeReactionMenu && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="fixed z-[65] flex items-center gap-1 px-2.5 py-1.5 rounded-full shadow-2xl border select-none animate-in fade-in zoom-in-95 duration-100"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                      boxShadow: "0 10px 28px rgba(0,0,0,0.28)",
                      ...activeReactionMenu.style,
                    }}
                  >
                    {reactionConfig.quickReactions.map((emoji) => {
                      const isSelected = myReactionEmoji === emoji;
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleReactToMessage(msg.id, emoji)}
                          className={`w-8 h-8 flex items-center justify-center text-[20px] rounded-full border transition-colors cursor-pointer ${
                            isSelected
                              ? "border-[#0066FF] bg-[var(--bg-selected)]"
                              : "border-transparent hover:border-[#0066FF]"
                          }`}
                          title={isSelected ? `Remove ${emoji} reaction` : `React with ${emoji}`}
                        >
                          {emoji}
                        </button>
                      );
                    })}
                    {reactionConfig.allowFullPicker && (
                      <button
                        type="button"
                        onClick={() => {
                          const pickerStyle = computeFullPickerStyle(
                            activeReactionMenu.anchorRect,
                            activeReactionMenu.isIncoming
                          );
                          setActiveReactionMenu(null);
                          setFullEmojiMenu({ msgId: msg.id, style: pickerStyle });
                        }}
                        title="More emojis"
                        className="w-7 h-7 flex items-center justify-center rounded-full border transition-colors cursor-pointer ml-0.5"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-primary)",
                          borderColor: "var(--border-input)",
                        }}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}

                {/* Full Emoji Picker */}
                {isFullPickerOpen && fullEmojiMenu && (
                  <EmojiPicker
                    onSelect={(emoji) => handleReactToMessage(msg.id, emoji)}
                    onClose={() => setFullEmojiMenu(null)}
                    fixedStyle={fullEmojiMenu.style}
                  />
                )}

                {/* Message Bubble */}
                <div
                  data-msg-bubble
                  className={`relative select-text ${
                    hasTemplateAttachment || shouldRenderFallbackCard || hasSharedPostAttachment
                      ? "max-w-[88%] sm:max-w-[300px] p-2 sm:p-2.5"
                      : "max-w-[85%] md:max-w-[460px] lg:max-w-[540px] px-3.5 py-2.5 sm:px-4 sm:py-3"
                  } rounded-2xl transition-all ${
                    msg.isIncoming ? "rounded-tl-sm" : "rounded-tr-sm"
                  } ${
                    isEditingThis
                      ? "ring-2 ring-[#0066FF]"
                      : isActiveSearchMatch
                      ? "ring-2 ring-[var(--bg-banner)]"
                      : ""
                  }`}
                  style={{
                    background: msg.isIncoming ? "var(--bg-chat-incoming)" : "var(--bg-chat-outgoing)",
                    border: msg.isIncoming ? "1px solid var(--border-main)" : "none",
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  {/* Quoted Message Card */}
                  {msg.replyTo && (() => {
                    const referencedMsg = msg.replyTo.id
                      ? activeConv.messages.find((m) => m.id === msg.replyTo!.id)
                      : null;
                    const isQuotingIncoming = referencedMsg
                      ? referencedMsg.isIncoming
                      : msg.replyTo.isIncoming !== false &&
                        msg.replyTo.senderName !== "You" &&
                        msg.replyTo.senderName !== "Staff";

                    const incomingFallbackAuthor = activeConv.isGroup
                      ? "Group Member"
                      : activeConv.leadName || activeConv.profileName || activeConv.name || "Customer";
                    const authorName = isQuotingIncoming
                      ? referencedMsg
                        ? referencedMsg.senderName || incomingFallbackAuthor
                        : msg.replyTo.senderName || incomingFallbackAuthor
                      : "You";
                    const quoteText =
                      msg.replyTo.text && msg.replyTo.text !== "Attachment"
                        ? msg.replyTo.text
                        : referencedMsg?.text || (referencedMsg?.attachments?.length ? "Attachment" : msg.replyTo.text || "Message");

                    return (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          scrollToMessage(msg.replyTo!.id);
                        }}
                        className="mb-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-all hover:opacity-90 select-none flex flex-col gap-0.5 border-s-[3px] text-left"
                        style={{
                          background: msg.isIncoming ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.18)",
                          borderInlineStartColor:
                            activeConv.channel === "WA"
                              ? "#25D366"
                              : activeConv.channel === "IG"
                              ? "#E1306C"
                              : activeConv.channel === "TT"
                              ? "var(--channel-tt-accent)"
                              : "#0066FF",
                        }}
                        title="Click to view quoted message"
                      >
                        <p
                          className="text-[11px] font-semibold leading-tight truncate"
                          style={{
                            color:
                              activeConv.channel === "WA"
                                ? msg.isIncoming ? "#128C7E" : "var(--text-chat-outgoing)"
                                : activeConv.channel === "IG"
                                ? "#E1306C"
                                : activeConv.channel === "TT"
                                ? "var(--channel-tt-text)"
                                : "#0066FF",
                          }}
                        >
                          {authorName}
                        </p>
                        <p
                          className="chat-quote-text line-clamp-2 break-words"
                          style={{
                            color: msg.isIncoming ? "var(--text-chat-incoming)" : "var(--text-chat-outgoing)",
                            opacity: 0.92,
                          }}
                          dir="auto"
                        >
                          {activeConv.channel === "WA" && activeConv.isGroup
                            ? renderWhatsAppText(quoteText, {
                                mentions: referencedMsg?.mentions,
                                mentionAll: referencedMsg?.mentionAll,
                                participants: activeConv.groupParticipants,
                              })
                            : quoteText}
                        </p>
                      </div>
                    );
                  })()}

                  {/* Deleted Message Placeholder */}
                  {isDeletedMsg ? (
                    <p
                      className="chat-deleted-text italic flex items-center gap-1.5 select-none opacity-80"
                      style={{
                        color: msg.isIncoming ? "var(--text-secondary)" : "var(--text-chat-outgoing)",
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span>This message was deleted</span>
                    </p>
                  ) : (
                    <>
                      {/* Media Attachments */}
                      {msgAttachments && msgAttachments.length > 0 && (
                        <div className="flex flex-col gap-2 mb-1.5">
                          {msgAttachments.map((att, idx) => {
                            if (isTemplateAttachmentLike(att)) return null;
                            const rawUrl = att.previewUrl || att.payload?.url || att.url;
                            const url = rawUrl ? resolveDirectMediaUrl(rawUrl) : rawUrl;
                            const fileName =
                              att.fileName ||
                              att.payload?.title ||
                              att.title ||
                              (att.type === "file" && msg.text && !isPlaceholderMessageText(msg.text)
                                ? msg.text
                                : undefined);
                            const fileSizeStr = formatFileSize(att.fileSize);
                            const downloadUrl =
                              url && !url.startsWith("blob:")
                                ? `${url}${url.includes("?") ? "&" : "?"}download=1&name=${encodeURIComponent(
                                    fileName || "attachment"
                                  )}`
                                : url;

                            const hasMatchedMediaFileName = Boolean(
                              searchHighlight &&
                                fileName &&
                                att.type !== "file" &&
                                att.type !== "document" &&
                                findNormalizedMatchRanges(fileName, searchHighlight.query).length > 0
                            );

                            if (att.type === "image") {
                              if (url) {
                                return (
                                  <div key={idx} className="flex flex-col gap-1 max-w-[300px]">
                                    <div className="relative group/img overflow-hidden rounded-xl max-w-[300px]">
                                      <img
                                        src={url}
                                        alt={fileName || "Photo"}
                                        onClick={() => setLightboxImage({ url, fileName })}
                                        className="max-h-[260px] w-auto object-cover rounded-xl cursor-pointer hover:opacity-95 transition-opacity"
                                        loading="lazy"
                                      />
                                      {downloadUrl && (
                                        <a
                                          href={downloadUrl}
                                          download={fileName || "photo.jpg"}
                                          onClick={(e) => e.stopPropagation()}
                                          title="Download photo"
                                          className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white opacity-0 group-hover/img:opacity-100 transition-opacity cursor-pointer shadow-md"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                        </a>
                                      )}
                                    </div>
                                    {hasMatchedMediaFileName && fileName && (
                                      <p
                                        className="text-[11px] font-medium truncate px-1"
                                        style={{
                                          color: msg.isIncoming
                                            ? "var(--text-secondary)"
                                            : "var(--text-chat-outgoing)",
                                        }}
                                        title={fileName}
                                      >
                                        {renderHighlightedText(
                                          fileName,
                                          searchHighlight,
                                          `cv-img-fn-${msg.id}-${idx}`
                                        )}
                                      </p>
                                    )}
                                  </div>
                                );
                              }
                            }

                            if (att.type === "audio" && url) {
                              return (
                                <div key={idx} className="flex flex-col gap-1">
                                  <VoiceNotePlayer
                                    url={url}
                                    fileName={fileName}
                                    isIncoming={msg.isIncoming}
                                    channel={activeConv.channel}
                                  />
                                  {hasMatchedMediaFileName && fileName && (
                                    <p
                                      className="text-[11px] font-medium truncate px-1"
                                      style={{
                                        color: msg.isIncoming
                                          ? "var(--text-secondary)"
                                          : "var(--text-chat-outgoing)",
                                      }}
                                      title={fileName}
                                    >
                                      {renderHighlightedText(
                                        fileName,
                                        searchHighlight,
                                        `cv-aud-fn-${msg.id}-${idx}`
                                      )}
                                    </p>
                                  )}
                                </div>
                              );
                            }

                            if (att.type === "video") {
                              return (
                                <div key={idx} className="flex flex-col gap-1 max-w-[300px]">
                                  <div className="rounded-xl overflow-hidden max-w-[300px] border border-black/10">
                                    <video
                                      src={url}
                                      controls
                                      playsInline
                                      preload="metadata"
                                      className="w-full max-h-[260px] bg-black rounded-xl"
                                    />
                                  </div>
                                  {hasMatchedMediaFileName && fileName && (
                                    <p
                                      className="text-[11px] font-medium truncate px-1"
                                      style={{
                                        color: msg.isIncoming
                                          ? "var(--text-secondary)"
                                          : "var(--text-chat-outgoing)",
                                      }}
                                      title={fileName}
                                    >
                                      {renderHighlightedText(
                                        fileName,
                                        searchHighlight,
                                        `cv-vid-fn-${msg.id}-${idx}`
                                      )}
                                    </p>
                                  )}
                                </div>
                              );
                            }

                            if (att.type === "ig_post" || att.type === "ig_reel" || att.type === "share") {
                              return (
                                <InstagramMedia
                                  key={idx}
                                  url={att.payload?.url || att.url}
                                  title={att.payload?.title || att.title}
                                  type={att.type}
                                  mediaId={att.payload?.ig_post_media_id}
                                />
                              );
                            }

                            if (att.type === "file" || att.type === "document" || (!att.type && url)) {
                              return (
                                <div
                                  key={idx}
                                  className="flex items-center gap-3 p-2.5 rounded-xl border max-w-[320px] transition-colors"
                                  style={{
                                    background: msg.isIncoming ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.16)",
                                    borderColor: msg.isIncoming ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.25)",
                                  }}
                                >
                                  <div
                                    className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                                    style={{
                                      background: msg.isIncoming ? "#0066FF" : "#ffffff",
                                      color: msg.isIncoming ? "#ffffff" : "#0066FF",
                                    }}
                                  >
                                    <FileText className="w-5 h-5" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p
                                      className="text-[13px] font-semibold truncate leading-tight"
                                      style={{
                                        color: msg.isIncoming ? "var(--text-primary)" : "var(--text-chat-outgoing)",
                                      }}
                                    >
                                      {searchHighlight
                                        ? renderHighlightedText(
                                            fileName || "Document",
                                            searchHighlight,
                                            `cv-doc-fn-${msg.id}-${idx}`
                                          )
                                        : fileName || "Document"}
                                    </p>
                                    {fileSizeStr && (
                                      <p
                                        className="text-[11px] mt-0.5"
                                        style={{
                                          color: msg.isIncoming ? "var(--text-secondary)" : "var(--text-chat-outgoing)",
                                          opacity: 0.8,
                                        }}
                                      >
                                        {fileSizeStr}
                                      </p>
                                    )}
                                  </div>
                                  {downloadUrl && (
                                    <a
                                      href={downloadUrl}
                                      download={fileName || "document"}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                                      style={{
                                        color: msg.isIncoming ? "var(--text-primary)" : "var(--text-chat-outgoing)",
                                      }}
                                      title="Download document"
                                    >
                                      <Download className="w-4 h-4" />
                                    </a>
                                  )}
                                </div>
                              );
                            }

                            return null;
                          })}
                        </div>
                      )}

                      {/* Interactive Templates */}
                      {hasTemplateAttachment && (
                        <div className="flex flex-col gap-2">
                          {msgAttachments
                            .filter(isTemplateAttachmentLike)
                            .map((att, idx) => (
                              <MessageTemplate
                                key={idx}
                                attachment={att}
                                isIncoming={msg.isIncoming}
                                senderPhone={convPhone}
                              />
                            ))}
                        </div>
                      )}

                      {/* Neutral placeholder when a legacy empty WA message still has replies or reactions */}
                      {ghostMode === "unavailable" && (
                        <p
                          className="text-[12px] italic opacity-80 select-none"
                          style={{
                            color: msg.isIncoming ? "var(--text-secondary)" : "var(--text-chat-outgoing)",
                          }}
                        >
                          Message unavailable in CRM
                        </p>
                      )}

                      {/* Graceful fallback card for legacy Meta messages that stored template placeholder text */}
                      {shouldRenderFallbackCard && (
                        <MessageTemplate
                          attachment={{ type: "template" }}
                          isIncoming={msg.isIncoming}
                          senderPhone={convPhone}
                        />
                      )}

                      {/* Plain Text Message */}
                      {showPlainText && (
                        <>
                          {msg.mentionAll && !/(?:^|[\s(\[{"'«*_~])@(?:all|everyone|الكل|الجميع)(?=$|[\s.,!?:;،؛؟)\]}"'»*_~])/i.test(msg.text || "") && (
                            <div className="mb-1">
                              <span
                                className="inline-block text-[10.5px] font-semibold px-1.5 py-0.5 rounded border"
                                style={{
                                  background: "var(--label-amber-bg)",
                                  color: "var(--label-amber-text)",
                                  borderColor: "var(--label-amber-border)",
                                }}
                              >
                                @all
                              </span>
                            </div>
                          )}
                          <p
                            className="chat-message-text break-words whitespace-pre-wrap select-text"
                            style={{
                              color: msg.isIncoming ? "var(--text-chat-incoming)" : "var(--text-chat-outgoing)",
                            }}
                            dir="auto"
                          >
                            {activeConv.channel === "WA"
                              ? renderWhatsAppText(
                                  msg.text,
                                  activeConv.isGroup
                                    ? {
                                        mentions: msg.mentions,
                                        mentionAll: msg.mentionAll,
                                        participants: activeConv.groupParticipants,
                                      }
                                    : undefined,
                                  searchHighlight
                                )
                              : searchHighlight
                              ? renderHighlightedText(msg.text, searchHighlight, `cv-txt-${msg.id}`)
                              : msg.text}
                          </p>
                        </>
                      )}
                    </>
                  )}

                  {/* Message Footer */}
                  <div
                    className={`text-[10px] mt-1.5 flex items-center gap-1 ${
                      msg.dir === "rtl" ? "justify-start" : "justify-end"
                    }`}
                    style={{
                      color: msg.isIncoming ? "var(--text-muted)" : "var(--text-chat-outgoing)",
                      opacity: msg.isIncoming ? 1 : 0.78,
                    }}
                  >
                    {!msg.isIncoming && msg.senderName && !isDeletedMsg && (
                      <span className="font-semibold">{msg.senderName} ·</span>
                    )}
                    {isDeletedMsg && (() => {
                      const realDeletedBy =
                        msg.deletedBy && msg.deletedBy !== "Staff" ? msg.deletedBy : null;
                      const realSenderName =
                        msg.senderName && msg.senderName !== "Staff" ? msg.senderName : null;
                      const deletedByName =
                        realDeletedBy ||
                        (!msg.isIncoming
                          ? realSenderName || user?.name || "Staff"
                          : activeConv.isGroup
                          ? realSenderName || "Group Member"
                          : activeConv.leadName ||
                            activeConv.profileName ||
                            activeConv.name ||
                            "Customer");
                      return (
                        <span className="italic font-medium opacity-90">
                          Deleted by {deletedByName} ·
                        </span>
                      );
                    })()}
                    {!isDeletedMsg && msg.isEdited && <span className="italic opacity-90">Edited ·</span>}
                    <span title={timeTooltip || undefined}>{msg.time}</span>
                    {!msg.isIncoming && !isDeletedMsg && (
                      <span className="inline-flex items-center ml-0.5" title={msg.status || "sent"}>
                        {msg.status === "pending" ? (
                          <Clock className="w-3 h-3 opacity-80 animate-pulse" />
                        ) : activeConv.channel === "WA" ? (
                          msg.status === "read" || msg.isRead ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[#0088FF] dark:text-[#34B7F1] stroke-[2.4]" />
                          ) : msg.status === "delivered" ? (
                            <CheckCheck className="w-3.5 h-3.5 opacity-75 stroke-[2.2]" />
                          ) : (
                            <Check className="w-3.5 h-3.5 opacity-70 stroke-[2.2]" />
                          )
                        ) : null}
                      </span>
                    )}
                  </div>

                  {/* Reaction Pill Badges */}
                  {groupedReactions.length > 0 && (
                    <div
                      className={`absolute -bottom-3 flex items-center gap-1 z-10 ${
                        msg.isIncoming ? "left-2.5" : "right-2.5"
                      }`}
                    >
                      {groupedReactions.map((g) => {
                        const canTogglePill =
                          canReactToThisMessage && canToggleReactionPill(activeConv.channel, g.emoji);
                        return (
                          <button
                            key={g.emoji}
                            type="button"
                            disabled={!canTogglePill}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (canTogglePill) {
                                handleReactToMessage(msg.id, g.emoji);
                              }
                            }}
                            title={`${g.senders.join(", ")} reacted with ${g.emoji}${
                              g.hasMe && canTogglePill ? " (Click to remove)" : ""
                            }`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[12px] leading-none shadow-sm border transition-colors ${
                              canTogglePill ? "hover:border-[#0066FF] cursor-pointer" : "cursor-default"
                            } ${g.hasMe ? "ring-1 ring-[#0066FF]/40" : ""}`}
                            style={{
                              background: "var(--bg-card)",
                              borderColor: g.hasMe ? "#0066FF" : "var(--border-main)",
                              color: "var(--text-primary)",
                            }}
                          >
                            <span>{g.emoji}</span>
                            {g.count > 1 && (
                              <span className="text-[10px] font-bold" style={{ color: "var(--text-secondary)" }}>
                                {g.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Hover Action Bar (desktop hover; tap-to-reveal on touch) */}
                <div
                  className={`items-center gap-0.5 px-1 py-0.5 rounded-full border shadow-xs transition-opacity shrink-0 ${
                    touchActionsMsgId === msg.id || isReactionOpen || isFullPickerOpen || isEditingThis || isReplyingToThis
                      ? "flex opacity-100"
                      : "hidden md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100"
                  }`}
                  style={{
                    background: "var(--bg-card)",
                    borderColor: "var(--border-main)",
                  }}
                >
                  {/* Threaded Reply */}
                  {canReplyToThisMessage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartReply(msg);
                      }}
                      title="Reply to message"
                      className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                      style={{ color: isReplyingToThis ? "#0066FF" : "var(--text-secondary)" }}
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Reactions Button */}
                  {canReactToThisMessage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFullEmojiMenu(null);
                        if (activeReactionMenu?.msgId === msg.id) {
                          setActiveReactionMenu(null);
                          return;
                        }
                        const rowEl = e.currentTarget.closest("[data-msg-bubble-row]") as HTMLElement | null;
                        const rect = (rowEl || e.currentTarget).getBoundingClientRect();
                        const style = computeReactionBarStyle(rect, msg.isIncoming);
                        setActiveReactionMenu({
                          msgId: msg.id,
                          style,
                          anchorRect: rect,
                          isIncoming: msg.isIncoming,
                        });
                      }}
                      title="React with emoji"
                      className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                      style={{ color: isReactionOpen ? "#0066FF" : "var(--text-secondary)" }}
                    >
                      <SmilePlus className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Edit Message Button */}
                  {canEditThisMessage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setReplyingTo(null);
                        setSendError(null);
                        setEditingMessage({
                          id: msg.id,
                          text: editEligibility.initialText,
                          isMediaCaption: editEligibility.isMediaCaption,
                          mediaLabel: editEligibility.mediaLabel,
                          mentions: msg.mentions,
                          mentionAll: msg.mentionAll,
                        });
                      }}
                      title={editButtonLabel}
                      aria-label={editButtonLabel}
                      className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                      style={{ color: isEditingThis ? "#0066FF" : "var(--text-secondary)" }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Unsend / Delete Message */}
                  {canUnsendThisMessage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setUnsendingMessage({ id: msg.id, text: msg.text, time: msg.time });
                      }}
                      title="Delete message for everyone (within 48h)"
                      className="p-1.5 rounded-full border border-transparent hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Copy Text Button */}
                  {showPlainText && !isDeletedMsg && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyMessage(msg.id, msg.text);
                      }}
                      title="Copy text"
                      className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                      style={{
                        color: copiedMsgId === msg.id ? "#34C759" : "var(--text-secondary)",
                      }}
                    >
                      {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
            </React.Fragment>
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
          className="mx-3 sm:mx-4 mb-2 p-3 rounded-lg flex items-start justify-between gap-3 text-xs shrink-0"
          style={{
            background: "rgba(239, 68, 68, 0.08)",
            border: "1px solid rgba(239, 68, 68, 0.25)",
            color: "var(--text-primary)",
          }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-red-600 dark:text-red-400">{sendError.title}</p>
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

      {/* Chat Input Bar */}
      <ChatInputBar
        chatId={activeConv.id}
        channel={activeConv.channel}
        isGroup={Boolean(activeConv.isGroup)}
        groupParticipants={activeConv.groupParticipants}
        groupMeta={activeConv.groupMeta}
        isLoadingParticipants={isLoadingParticipants}
        onRefreshParticipants={handleRefreshParticipants}
        token={token}
        isReadOnly={isReadOnly}
        canSendMessages={canSendMessages}
        readOnlyReason={chatViewOnlyReason}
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
        isAdmission={(isAdmission || isChairman) && canSendMessages}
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
        inboxMode={resolveConvInboxMode(activeConv)}
        agentScope={agentScope}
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

      {/* Photo Lightbox */}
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

      {/* Delete Message Confirmation Modal */}
      {unsendingMessage && activeConv && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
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
                  This will delete the message from the WhatsApp chat for all recipients.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnsendingMessage(null)}
                className="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className="p-3 rounded-xl border text-[13px] italic line-clamp-3"
              style={{ background: "var(--bg-pill)", borderColor: "var(--border-input)", color: "var(--text-primary)" }}
            >
              &ldquo;{unsendingMessage.text || "Attachment"}&rdquo;
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUnsendingMessage(null)}
                className="px-4 py-2 rounded-xl text-[13px] font-medium transition-colors cursor-pointer"
                style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUnsending}
                onClick={handleConfirmUnsendMessage}
                className="px-4 py-2 rounded-xl text-[13px] font-semibold text-white bg-[#FF3B30] hover:bg-[#E0352B] transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {isUnsending ? "Deleting..." : "Delete for everyone"}
              </button>
            </div>
          </div>
        </div>
      )}
      {groupInfoModalOpen && activeConv.isGroup && activeConv.channel === "WA" && (
        <aside
          aria-label="WhatsApp Group Info"
          className="absolute inset-y-0 right-0 z-30 w-full sm:w-[360px] shadow-2xl border-l flex flex-col overflow-hidden animate-in slide-in-from-right-4 duration-150"
          style={{
            background: "var(--bg-panel)",
            borderColor: "var(--border-main)",
          }}
        >
          <GroupInfoPanel
            groupConv={activeConv}
            allInboxConversations={
              resolveConvInboxMode(activeConv) === "finance"
                ? financeConversations
                : operationConversations
            }
            isLoadingParticipants={isLoadingParticipants}
            isReadOnly={isReadOnly}
            onClose={() => setGroupInfoModalOpen(false)}
            onRefreshParticipants={handleRefreshParticipants}
            onFetchMemberProfile={fetchGroupMemberProfile}
            onFetchMemberAvatars={fetchGroupMemberAvatars}
            onOpenMemberChat={(member) =>
              openGroupMemberChat(activeConv.id, member, activeConv.name)
            }
            onSelectConversation={(targetConvId) => {
              setGroupInfoModalOpen(false);
              isNavigatingToFullChatRef.current = true;
              openChat(targetConvId);
              onClose?.();
            }}
          />
        </aside>
      )}
    </div>
  );
});
