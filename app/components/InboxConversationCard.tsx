"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  CheckCircle2,
  Clock,
  Mail,
  RotateCcw,
} from "lucide-react";
import type { Conversation, LeadLabel } from "../context/CRMContext";
import type { InboxBucketAction } from "./InboxBucketActions";
import { ConversationAvatar } from "./ConversationAvatar";
import { LeadLabelBadges } from "./LeadLabelBadges";
import { RelativeTime } from "./RelativeTime";
import { useConversationDraft } from "../hooks/useMessageDrafts";
import { getInboxCardDisplayName } from "../utils/leadName";
import { formatDraftPreviewText } from "../utils/messageDrafts";
import { CHANNEL_CAPABILITIES } from "../utils/messageFormatting";
import {
  type OperationProgressStatus,
  getOperationStatusTokenStyle,
  isDisplayableStudentStatus,
} from "../utils/operationInstructorSidebar";
import { normalizeTimestampMs } from "../utils/time";
import { isWebsiteLead } from "../utils/websiteLead";

export interface InboxConversationCardProps {
  conv: Conversation;
  isActive: boolean;
  lastMessageAt?: number;
  showLeadTimer: boolean;
  convDone: boolean;
  convArchived: boolean;
  convSaved: boolean;
  subtitle: string;
  draftScope?: string | null;
  hideDraftPreview?: boolean;
  avatarUrl: string | null;
  isAvatarFailed: boolean;
  isReadOnly: boolean;
  canDownloadChat: boolean;
  labels: ReadonlyArray<LeadLabel>;
  operationStatus?: OperationProgressStatus | null;
  onSelect: (convId: string) => void;
  onPrefetch?: (convId: string) => void;
  onMeasureHeight?: (convId: string, height: number) => void;
  onApplyBucketChange: (convId: string, action: InboxBucketAction) => void;
  onMarkAsUnread?: (convId: string) => void;
  onAvatarError: (convId: string, failedUrl: string) => void;
  registerAvatarObserver: (
    convId: string,
    el: HTMLElement | null,
    needsAvatar: boolean
  ) => void;
}

const HOVER_PREFETCH_DELAY_MS = 80;

/**
 * Memoized Inbox conversation row with circular profile picture,
 * viewport-driven avatar registration, hover-intent chat prefetch,
 * isolated live relative timestamp, and quick bucket actions.
 */
export const InboxConversationCard = React.memo(function InboxConversationCard({
  conv,
  isActive,
  lastMessageAt,
  showLeadTimer,
  convDone,
  convArchived,
  convSaved,
  subtitle,
  draftScope = null,
  hideDraftPreview = false,
  avatarUrl,
  isAvatarFailed,
  isReadOnly,
  canDownloadChat,
  labels,
  operationStatus = null,
  onSelect,
  onPrefetch,
  onMeasureHeight,
  onApplyBucketChange,
  onMarkAsUnread,
  onAvatarError,
  registerAvatarObserver,
}: InboxConversationCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const prefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const needsAvatar = !avatarUrl;
  const hasTimestamp = normalizeTimestampMs(lastMessageAt) !== null;
  const draft = useConversationDraft(
    isReadOnly || hideDraftPreview ? null : draftScope,
    conv.id
  );
  const draftPreview = useMemo(() => {
    if (!draft?.text) return "";
    const supportsFormatting = CHANNEL_CAPABILITIES[conv.channel]?.formatting ?? false;
    return formatDraftPreviewText(draft.text, supportsFormatting);
  }, [draft?.text, conv.channel]);

  useEffect(() => {
    registerAvatarObserver(conv.id, cardRef.current, needsAvatar);
    return () => {
      registerAvatarObserver(conv.id, null, false);
    };
  }, [conv.id, needsAvatar, registerAvatarObserver]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || !onMeasureHeight) return;
    const reportHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) onMeasureHeight(conv.id, h);
    };
    reportHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reportHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [conv.id, onMeasureHeight, draftPreview, conv.labels, operationStatus]);

  useEffect(() => {
    return () => {
      if (prefetchTimerRef.current !== null) {
        clearTimeout(prefetchTimerRef.current);
        prefetchTimerRef.current = null;
      }
    };
  }, []);

  const handlePointerEnter = useCallback(() => {
    if (!onPrefetch || isActive) return;
    if (prefetchTimerRef.current !== null) {
      clearTimeout(prefetchTimerRef.current);
    }
    prefetchTimerRef.current = setTimeout(() => {
      prefetchTimerRef.current = null;
      onPrefetch(conv.id);
    }, HOVER_PREFETCH_DELAY_MS);
  }, [onPrefetch, isActive, conv.id]);

  const handlePointerLeave = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!onPrefetch || isActive) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("button")) return;
      if (prefetchTimerRef.current !== null) {
        clearTimeout(prefetchTimerRef.current);
        prefetchTimerRef.current = null;
      }
      onPrefetch(conv.id);
    },
    [onPrefetch, isActive, conv.id]
  );

  const displayName = getInboxCardDisplayName(conv.name, Boolean(conv.isGroup));
  const statusStyle = isDisplayableStudentStatus(operationStatus)
    ? getOperationStatusTokenStyle(operationStatus)
    : null;
  const hasLabels = Boolean(conv.labels && conv.labels.length > 0);
  const showWebsiteBadge = !conv.isGroup && isWebsiteLead(conv);

  return (
    <div
      ref={cardRef}
      data-conv-avatar-id={needsAvatar ? conv.id : undefined}
      onClick={() => onSelect(conv.id)}
      onPointerDown={handlePointerDown}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={`group relative flex items-start gap-3 px-3.5 py-3.5 cursor-pointer transition-colors ${
        isActive ? "" : "hover:bg-[var(--bg-hover)]"
      }`}
      style={{
        borderBottom: "1px solid var(--border-main)",
        background: isActive ? "var(--bg-selected)" : undefined,
      }}
    >
      {/* Floating quick actions on desktop hover/focus — never squeezes the title or labels */}
      {!isReadOnly && (
        <div
          className="hidden md:flex items-center gap-0.5 absolute top-2 end-2.5 z-10 px-1 py-0.5 rounded-lg shadow-sm opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-input)",
          }}
        >
          {onMarkAsUnread && !convDone && !convArchived && (Number(conv.unreadCount) || 0) === 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMarkAsUnread(conv.id);
              }}
              aria-label={`Mark ${conv.name} as unseen`}
              title="Mark as unseen"
              className="p-1 rounded transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <Mail className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onApplyBucketChange(conv.id, convDone ? "reopen" : "done");
            }}
            aria-label={convDone ? `Reopen ${conv.name}` : `Mark ${conv.name} as done`}
            title={convDone ? "Reopen to Inbox" : "Mark as done"}
            className="p-1 rounded transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: convDone ? "#34C759" : "var(--text-secondary)" }}
          >
            {convDone ? (
              <RotateCcw className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onApplyBucketChange(conv.id, convArchived ? "unarchive" : "archive");
            }}
            aria-label={convArchived ? `Unarchive ${conv.name}` : `Archive ${conv.name}`}
            title={convArchived ? "Unarchive" : "Archive"}
            className="p-1 rounded transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-secondary)" }}
          >
            {convArchived ? (
              <ArchiveRestore className="w-3.5 h-3.5" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      )}

      <ConversationAvatar
        conversationId={conv.id}
        src={avatarUrl}
        name={conv.name}
        leadName={conv.leadName}
        isGroup={Boolean(conv.isGroup)}
        isActive={isActive}
        isFailed={isAvatarFailed}
        onImageError={onAvatarError}
      />

      <div className="min-w-0 flex-1">
        {/* Top Row: Full-width Name + Compact Timestamp */}
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <h3
            title={conv.name}
            className="text-[14px] font-semibold leading-snug truncate flex items-center gap-1.5 min-w-0 flex-1"
            style={{ color: "var(--text-primary)" }}
          >
            {conv.isGroup && (
              <svg
                className="w-3.5 h-3.5 shrink-0 opacity-75"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-label="WhatsApp Group"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            )}
            <span className="truncate" dir="auto">
              {displayName}
            </span>
          </h3>

          {hasTimestamp && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] whitespace-nowrap tabular-nums shrink-0 transition-opacity ${
                showLeadTimer ? "font-bold" : "font-medium"
              } ${!isReadOnly ? "md:group-hover:opacity-0 md:group-focus-within:opacity-0" : ""}`}
              style={{
                color: isActive ? "var(--bg-banner)" : "var(--text-muted)",
                opacity: showLeadTimer ? 1 : isActive ? 0.9 : 0.85,
              }}
              title={showLeadTimer ? "Waiting for reply — last message from lead" : undefined}
            >
              {showLeadTimer && (
                <Clock
                  className="w-3 h-3 shrink-0 stroke-[2.5]"
                  role="img"
                  aria-label="Waiting for reply — last message from lead"
                />
              )}
              <span>
                <RelativeTime timestamp={lastMessageAt} />
              </span>
            </span>
          )}
        </div>

        {/* Middle Row: Subtitle + Channel/Saved/Unread Badges */}
        <div className="flex items-center justify-between gap-2">
          <p
            className="text-[12px] leading-snug truncate min-w-0 flex-1"
            style={{ color: isActive ? "var(--bg-banner)" : "var(--text-secondary)" }}
          >
            {subtitle}
          </p>

          <div className="flex items-center gap-1 shrink-0">
            {canDownloadChat && convSaved && (
              <span
                title="Saved for download"
                aria-label="Saved for download"
                className="inline-flex items-center justify-center px-1 py-0.5 rounded shrink-0 border"
                style={{
                  background: "var(--label-purple-bg)",
                  borderColor: "var(--label-purple-border)",
                  color: "var(--label-purple-text)",
                }}
              >
                <Bookmark className="w-3 h-3" fill="currentColor" />
              </span>
            )}
            {showWebsiteBadge && (
              <span
                title="Website lead"
                className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded whitespace-nowrap border"
                style={{
                  background: "var(--label-teal-bg)",
                  borderColor: "var(--label-teal-border)",
                  color: "var(--label-teal-text)",
                }}
              >
                Web
              </span>
            )}
            <span
              className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded whitespace-nowrap"
              style={{
                background: isActive ? "var(--bg-card)" : "var(--bg-pill)",
                color: isActive ? "var(--bg-banner)" : "var(--text-secondary)",
              }}
            >
              {conv.isGroup
                ? "WA Group"
                : conv.metaChannel
                ? `${conv.channel} · ${conv.metaChannel}`
                : conv.channel}
            </span>
            {Boolean(conv.unreadCount && conv.unreadCount > 0) && (
              <span
                className="flex items-center justify-center min-w-[18px] h-[18px] px-1.5 text-white text-[10px] font-bold rounded-full tabular-nums"
                style={{ background: "var(--bg-banner)" }}
              >
                {conv.unreadCount}
              </span>
            )}
          </div>
        </div>

        {/* Unsent Message Draft Preview */}
        {draftPreview && (
          <p
            title={`Draft: ${draftPreview}`}
            className="mt-1 text-[12px] leading-snug truncate min-w-0"
          >
            <span
              className="font-semibold me-1"
              style={{ color: "var(--label-green-text)" }}
            >
              Draft:
            </span>
            <bdi
              style={{
                color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              {draftPreview}
            </bdi>
          </p>
        )}

        {/* Bottom Row: Student Package Status Badge + Labels */}
        {(statusStyle || hasLabels) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1 min-w-0">
            {statusStyle && (
              <span
                title={`Package status: ${statusStyle.label}`}
                className="inline-flex items-center px-1.5 py-px rounded-[5px] text-[9.5px] font-semibold leading-tight border shrink-0 whitespace-nowrap"
                style={{
                  background: statusStyle.bg,
                  borderColor: statusStyle.border,
                  color: statusStyle.text,
                }}
              >
                {statusStyle.label}
              </span>
            )}
            <LeadLabelBadges
              labelIds={conv.labels}
              catalog={labels}
              maxVisible={3}
            />
          </div>
        )}
      </div>
    </div>
  );
});

