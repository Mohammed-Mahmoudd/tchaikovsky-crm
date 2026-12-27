"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Pencil,
  Plus,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import type { Channel, Message } from "../context/CRMContext";
import type { GroupParticipant } from "../utils/groupMentions";
import { formatFileSize } from "../utils/attachmentTypes";
import { resolveDirectMediaUrl } from "../utils/apiBase";
import {
  canToggleReactionPill,
  getChannelReactionConfig,
  normalizeReactionEmoji,
} from "../utils/emojiQuick";
import { formatChatMessageTooltip } from "../utils/time";
import { renderWhatsAppText } from "../utils/messageFormatting";
import { findNormalizedMatchRanges } from "../utils/chatMessageSearch";
import { renderHighlightedText, type SearchHighlightOptions } from "../utils/searchHighlight";
import {
  getWhatsAppEditEligibility,
  getWhatsAppGhostDisplayMode,
  isMediaAttachmentLike,
  isPlaceholderMessageText,
  isTemplateAttachmentLike,
  shouldRenderLegacyTemplateFallback,
} from "../utils/conversationMessages";
import { ChatDateDivider } from "./ChatDateDivider";
import MessageTemplate, { parseTemplateAttachment } from "./MessageTemplate";

const EmojiPicker = dynamic(
  () => import("./EmojiPicker").then((mod) => mod.EmojiPicker),
  { ssr: false }
);
const InstagramMedia = dynamic(() => import("./InstagramMedia"), { ssr: false });
const VoiceNotePlayer = dynamic(
  () => import("./VoiceNotePlayer").then((mod) => mod.VoiceNotePlayer),
  { ssr: false }
);

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

interface MessageAttachmentRecord {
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
    ig_post_media_id?: string;
  };
}

export interface ChatMessageRowReactionMenu {
  style: React.CSSProperties;
  anchorRect: DOMRect;
  isIncoming: boolean;
}

export interface ChatMessageRowProps {
  msg: Message;
  referencedMsg: Message | null;
  dateDividerLabel: string | null;
  channel: Channel;
  isGroup: boolean;
  groupParticipants?: GroupParticipant[];
  convName: string;
  convLeadName?: string;
  convProfileName?: string;
  convPhone: string;
  currentUserName?: string;
  isReadOnly: boolean;
  isEditingThis: boolean;
  isReplyingToThis: boolean;
  isCopied: boolean;
  reactionMenu: ChatMessageRowReactionMenu | null;
  fullEmojiMenuStyle: React.CSSProperties | null;
  onStartReply: (msg: Message) => void;
  onReact: (messageId: string, emoji: string) => void;
  onToggleReactionMenu: (msgId: string, anchorRect: DOMRect, isIncoming: boolean) => void;
  onOpenFullEmojiPicker: (msgId: string, anchorRect: DOMRect, isIncoming: boolean) => void;
  onCloseFullEmojiPicker: () => void;
  onStartEdit: (msg: Message) => void;
  onStartUnsend: (msg: Message) => void;
  onCopy: (messageId: string, text: string) => void;
  onScrollToMessage: (targetId: string) => void;
  onOpenLightbox: (img: { url: string; fileName: string }) => void;
  onPreviewDocument?: (doc: { url: string; fileName: string; mimeType?: string }) => void;
  searchHighlightQuery?: string;
  isActiveSearchMatch?: boolean;
}

/**
 * Memoized single chat message bubble row.
 * Receives row-scoped booleans and nullable menu objects so interactions on one
 * message (copy, reaction bar, edit, reply, or new arrivals) never re-render
 * sibling message bubbles in the thread.
 */
export const ChatMessageRow = React.memo(function ChatMessageRow({
  msg,
  referencedMsg,
  dateDividerLabel,
  channel,
  isGroup,
  groupParticipants,
  convName,
  convLeadName,
  convProfileName,
  convPhone,
  currentUserName,
  isReadOnly,
  isEditingThis,
  isReplyingToThis,
  isCopied,
  reactionMenu,
  fullEmojiMenuStyle,
  onStartReply,
  onReact,
  onToggleReactionMenu,
  onOpenFullEmojiPicker,
  onCloseFullEmojiPicker,
  onStartEdit,
  onStartUnsend,
  onCopy,
  onScrollToMessage,
  onOpenLightbox,
  onPreviewDocument,
  searchHighlightQuery,
  isActiveSearchMatch = false,
}: ChatMessageRowProps) {
  const searchHighlight: SearchHighlightOptions | undefined = searchHighlightQuery
    ? { query: searchHighlightQuery, isActiveMatch: isActiveSearchMatch }
    : undefined;
  const attachments = (msg.attachments || []) as MessageAttachmentRecord[];
  const timeTooltip = formatChatMessageTooltip(msg.timestamp, msg.time);
  const ghostMode = getWhatsAppGhostDisplayMode(msg, channel);
  const hasTemplateAttachment = attachments.some(isTemplateAttachmentLike);
  const hasSharedPostAttachment = attachments.some(
    (a) => a.type === "ig_post" || a.type === "ig_reel" || a.type === "share"
  );
  const hasMediaAttachment = attachments.some(isMediaAttachmentLike);
  const shouldRenderFallbackCard = shouldRenderLegacyTemplateFallback(msg, channel);

  let showPlainText = Boolean(msg.text && !isPlaceholderMessageText(msg.text));
  if (showPlainText && hasMediaAttachment && attachments.length > 0) {
    const trimmedMsgText = msg.text.trim();
    const matchesAttachmentFileName = attachments.some(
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
    const firstTemplateAtt = attachments.find(isTemplateAttachmentLike);
    const parsed = parseTemplateAttachment(firstTemplateAtt, msg.isIncoming, convPhone);
    if (parsed.length > 0 && parsed[0].title.trim() === msg.text.trim()) {
      showPlainText = false;
    }
  }

  const isDeletedMsg = Boolean(msg.isDeleted);
  const now = Date.now();
  const editEligibility = getWhatsAppEditEligibility(msg, channel, now);
  const canEditThisMessage = !isReadOnly && editEligibility.canEdit;
  const editButtonLabel = editEligibility.isMediaCaption
    ? editEligibility.initialText
      ? "Edit caption"
      : "Add caption"
    : "Edit message";
  const canUnsendThisMessage =
    !isReadOnly &&
    !isDeletedMsg &&
    !msg.isIncoming &&
    !msg.id.startsWith("temp_") &&
    channel === "WA" &&
    (!msg.timestamp || now - msg.timestamp <= FORTY_EIGHT_HOURS_MS);
  const canReplyToThisMessage = !isReadOnly && !isDeletedMsg;
  const reactionConfig = getChannelReactionConfig(channel);
  const canReactToThisMessage =
    !isReadOnly && !isDeletedMsg && !msg.id.startsWith("temp_") && reactionConfig.canReact;
  const isReactionOpen = Boolean(reactionMenu);
  const isFullPickerOpen = Boolean(fullEmojiMenuStyle);
  const reactions = msg.reactions || [];
  const rawSelfEmoji = reactions.find((r) => r.fromMe)?.emoji || null;
  const myReactionEmoji = rawSelfEmoji ? normalizeReactionEmoji(rawSelfEmoji) : null;

  const groupedReactions = reactions.reduce<
    { emoji: string; count: number; hasMe: boolean; senders: string[] }[]
  >((acc, r) => {
    const emoji = normalizeReactionEmoji(r.emoji);
    if (!emoji) return acc;
    const existing = acc.find((item) => item.emoji === emoji);
    const senderLabel = r.fromMe ? "You" : r.sender || convName || "Contact";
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

  const deletedByName = isDeletedMsg
    ? (() => {
        const realDeletedBy =
          msg.deletedBy && msg.deletedBy !== "Staff" ? msg.deletedBy : null;
        const realSenderName =
          msg.senderName && msg.senderName !== "Staff" ? msg.senderName : null;
        return (
          realDeletedBy ||
          (!msg.isIncoming
            ? realSenderName || currentUserName || "Staff"
            : isGroup
            ? realSenderName || "Group Member"
            : convLeadName || convProfileName || convName || "Customer")
        );
      })()
    : "";

  const quotedInfo = msg.replyTo
    ? (() => {
        const isQuotingIncoming = referencedMsg
          ? referencedMsg.isIncoming
          : msg.replyTo.isIncoming !== false &&
            msg.replyTo.senderName !== "You" &&
            msg.replyTo.senderName !== "Staff";
        const incomingFallbackAuthor = isGroup
          ? "Group Member"
          : convLeadName || convProfileName || convName || "Customer";
        const authorName = isQuotingIncoming
          ? referencedMsg
            ? referencedMsg.senderName || incomingFallbackAuthor
            : msg.replyTo.senderName || incomingFallbackAuthor
          : "You";
        const quoteText =
          msg.replyTo.text && msg.replyTo.text !== "Attachment"
            ? msg.replyTo.text
            : referencedMsg?.text ||
              (referencedMsg?.attachments?.length ? "Attachment" : msg.replyTo.text || "Message");
        return { authorName, quoteText, replyId: msg.replyTo.id };
      })()
    : null;

  const [touchActionsOpen, setTouchActionsOpen] = useState(false);

  useEffect(() => {
    if (!touchActionsOpen) return;
    const handleOtherOpen = (event: Event) => {
      const detailId = (event as CustomEvent<string>).detail;
      if (detailId !== msg.id) {
        setTouchActionsOpen(false);
      }
    };
    const handleOutsideTap = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(`#msg-${CSS.escape(msg.id)}`)) return;
      setTouchActionsOpen(false);
    };
    window.addEventListener("crm:msg-actions-open", handleOtherOpen);
    document.addEventListener("pointerdown", handleOutsideTap, true);
    return () => {
      window.removeEventListener("crm:msg-actions-open", handleOtherOpen);
      document.removeEventListener("pointerdown", handleOutsideTap, true);
    };
  }, [touchActionsOpen, msg.id]);

  const handleRowTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(hover: none), (pointer: coarse)").matches) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("button, a, audio, video, input, textarea, select, [data-no-row-reply]")) {
      return;
    }
    setTouchActionsOpen((prev) => {
      const next = !prev;
      if (next) {
        window.dispatchEvent(new CustomEvent("crm:msg-actions-open", { detail: msg.id }));
      }
      return next;
    });
  };

  return (
    <>
      {dateDividerLabel && <ChatDateDivider label={dateDividerLabel} />}
      <div
        id={`msg-${msg.id}`}
        onClick={handleRowTap}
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
          onStartReply(msg);
        }}
        className={`group relative flex flex-col w-full py-0.5 select-none ${
          msg.isIncoming ? "items-start" : "items-end"
        } ${groupedReactions.length > 0 ? "mb-2" : ""}`}
        title={canReplyToThisMessage ? "Double-click row to reply" : undefined}
      >
        {isGroup && msg.isIncoming && (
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
          {reactionMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed z-[65] flex items-center gap-1 px-2.5 py-1.5 rounded-full shadow-2xl border select-none animate-in fade-in zoom-in-95 duration-100"
              style={{
                background: "var(--bg-card)",
                borderColor: "var(--border-main)",
                boxShadow: "0 10px 28px rgba(0,0,0,0.28)",
                ...reactionMenu.style,
              }}
            >
              {reactionConfig.quickReactions.map((emoji) => {
                const isSelected = myReactionEmoji === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact(msg.id, emoji)}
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
                  onClick={() =>
                    onOpenFullEmojiPicker(msg.id, reactionMenu.anchorRect, reactionMenu.isIncoming)
                  }
                  title="More emojis"
                  className="w-7 h-7 flex items-center justify-center rounded-full border transition-colors cursor-pointer ml-0.5"
                  style={{
                    background: "var(--bg-pill)",
                    color: "var(--text-primary)",
                    borderColor: "var(--border-input)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "#0066FF";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "var(--border-input)";
                  }}
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Full Emoji Picker */}
          {fullEmojiMenuStyle && (
            <EmojiPicker
              onSelect={(emoji) => onReact(msg.id, emoji)}
              onClose={onCloseFullEmojiPicker}
              fixedStyle={fullEmojiMenuStyle}
            />
          )}

          {/* Message Bubble */}
          <div
            data-msg-bubble
            className={`relative select-text ${
              hasTemplateAttachment || shouldRenderFallbackCard || hasSharedPostAttachment
                ? "max-w-[88%] sm:max-w-[300px] p-2 sm:p-2.5"
                : "max-w-[85%] md:max-w-[460px] lg:max-w-[540px] px-4 py-3"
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
            {/* Threaded Quoted Message Card */}
            {quotedInfo && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onScrollToMessage(quotedInfo.replyId);
                }}
                className="mb-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-all hover:opacity-90 select-none flex flex-col gap-0.5 border-s-[3px] text-left"
                style={{
                  background: msg.isIncoming ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.18)",
                  borderInlineStartColor:
                    channel === "WA"
                      ? "#25D366"
                      : channel === "IG"
                      ? "#E1306C"
                      : channel === "TT"
                      ? "var(--channel-tt-accent)"
                      : "#0066FF",
                }}
                title="Click to view quoted message"
              >
                <p
                  className="text-[11px] font-semibold leading-tight truncate"
                  style={{
                    color:
                      channel === "WA"
                        ? msg.isIncoming
                          ? "#128C7E"
                          : "var(--text-chat-outgoing)"
                        : channel === "IG"
                        ? "#E1306C"
                        : channel === "TT"
                        ? "var(--channel-tt-text)"
                        : "#0066FF",
                  }}
                >
                  {quotedInfo.authorName}
                </p>
                <p
                  className="chat-quote-text line-clamp-2 break-words"
                  style={{
                    color: msg.isIncoming
                      ? "var(--text-chat-incoming)"
                      : "var(--text-chat-outgoing)",
                    opacity: 0.92,
                  }}
                  dir="auto"
                >
                  {channel === "WA" && isGroup
                    ? renderWhatsAppText(quotedInfo.quoteText, {
                        mentions: referencedMsg?.mentions,
                        mentionAll: referencedMsg?.mentionAll,
                        participants: groupParticipants,
                      })
                    : quotedInfo.quoteText}
                </p>
              </div>
            )}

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
                {/* Media attachments */}
                {attachments.length > 0 && (
                  <div className="flex flex-col gap-2 mb-1.5">
                    {attachments.map((att, idx) => {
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
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={url}
                                  alt={fileName || "Photo"}
                                  loading="lazy"
                                  decoding="async"
                                  onClick={() =>
                                    onOpenLightbox({ url, fileName: fileName || "Photo.jpg" })
                                  }
                                  className="max-w-full rounded-xl max-h-72 object-cover cursor-zoom-in transition-transform duration-150 hover:scale-[1.01]"
                                />
                                <a
                                  href={downloadUrl}
                                  download={fileName || "Photo.jpg"}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Download photo"
                                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center opacity-0 group-hover/img:opacity-100 transition-opacity shadow-sm"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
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
                                    `img-fn-${msg.id}-${idx}`
                                  )}
                                </p>
                              )}
                            </div>
                          );
                        }
                        return (
                          <div key={idx} className="flex flex-col gap-1">
                            <div
                              className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-medium border border-black/10 dark:border-white/10 ${
                                msg.isIncoming
                                  ? "bg-[var(--bg-pill)] text-[var(--text-primary)]"
                                  : "bg-white/85 dark:bg-white/5 text-[var(--text-chat-outgoing)]"
                              }`}
                            >
                              <ImageIcon className="w-4 h-4 shrink-0 opacity-80" />
                              <span>Photo</span>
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
                                  `img-fn-${msg.id}-${idx}`
                                )}
                              </p>
                            )}
                          </div>
                        );
                      }

                      if (att.type === "file" || att.type === "document") {
                        const displayFileName = fileName || "Document";
                        const ext = displayFileName.includes(".")
                          ? displayFileName.split(".").pop()?.toUpperCase().slice(0, 5) || "FILE"
                          : "FILE";
                        const canPreviewDoc = Boolean(url && onPreviewDocument);
                        const handlePreviewDoc = () => {
                          if (!url || !onPreviewDocument) return;
                          onPreviewDocument({
                            url,
                            fileName: displayFileName,
                            mimeType: att.mimeType,
                          });
                        };
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl border min-w-[210px] max-w-[320px] transition-colors"
                            style={{
                              background: msg.isIncoming ? "var(--bg-pill)" : "var(--file-card-bg)",
                              borderColor: "var(--file-card-border)",
                            }}
                          >
                            {canPreviewDoc ? (
                              <button
                                type="button"
                                onClick={handlePreviewDoc}
                                title={`Preview ${displayFileName}`}
                                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85 transition-opacity"
                              >
                                <div
                                  className="w-10 h-10 rounded-lg flex flex-col items-center justify-center shrink-0 border"
                                  style={{
                                    background: "var(--file-icon-bg)",
                                    borderColor: "var(--file-icon-border)",
                                    color: "var(--file-icon-color)",
                                  }}
                                >
                                  <FileText className="w-4 h-4" />
                                  <span className="text-[8px] font-extrabold leading-none mt-0.5">
                                    {ext}
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p
                                    className="text-[12px] font-semibold truncate"
                                    style={{
                                      color: msg.isIncoming
                                        ? "var(--text-chat-incoming)"
                                        : "var(--text-chat-outgoing)",
                                    }}
                                    title={displayFileName}
                                  >
                                    {searchHighlight
                                      ? renderHighlightedText(
                                          displayFileName,
                                          searchHighlight,
                                          `doc-fn-${msg.id}-${idx}`
                                        )
                                      : displayFileName}
                                  </p>
                                  <p
                                    className="text-[10px] mt-0.5 opacity-80"
                                    style={{
                                      color: msg.isIncoming
                                        ? "var(--text-secondary)"
                                        : "var(--text-chat-outgoing)",
                                    }}
                                  >
                                    {fileSizeStr ? `${ext} · ${fileSizeStr}` : `${ext} Document`}
                                  </p>
                                </div>
                              </button>
                            ) : (
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div
                                  className="w-10 h-10 rounded-lg flex flex-col items-center justify-center shrink-0 border"
                                  style={{
                                    background: "var(--file-icon-bg)",
                                    borderColor: "var(--file-icon-border)",
                                    color: "var(--file-icon-color)",
                                  }}
                                >
                                  <FileText className="w-4 h-4" />
                                  <span className="text-[8px] font-extrabold leading-none mt-0.5">
                                    {ext}
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p
                                    className="text-[12px] font-semibold truncate"
                                    style={{
                                      color: msg.isIncoming
                                        ? "var(--text-chat-incoming)"
                                        : "var(--text-chat-outgoing)",
                                    }}
                                    title={displayFileName}
                                  >
                                    {searchHighlight
                                      ? renderHighlightedText(
                                          displayFileName,
                                          searchHighlight,
                                          `doc-fn-${msg.id}-${idx}`
                                        )
                                      : displayFileName}
                                  </p>
                                  <p
                                    className="text-[10px] mt-0.5 opacity-80"
                                    style={{
                                      color: msg.isIncoming
                                        ? "var(--text-secondary)"
                                        : "var(--text-chat-outgoing)",
                                    }}
                                  >
                                    {fileSizeStr ? `${ext} · ${fileSizeStr}` : `${ext} Document`}
                                  </p>
                                </div>
                              </div>
                            )}

                            {url && (
                              <div className="flex items-center gap-1 shrink-0">
                                {canPreviewDoc ? (
                                  <button
                                    type="button"
                                    onClick={handlePreviewDoc}
                                    title="Preview document"
                                    className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/15 transition-colors cursor-pointer"
                                    style={{
                                      color: msg.isIncoming
                                        ? "var(--text-primary)"
                                        : "var(--text-chat-outgoing)",
                                    }}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open file"
                                    className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/15 transition-colors"
                                    style={{
                                      color: msg.isIncoming
                                        ? "var(--text-primary)"
                                        : "var(--text-chat-outgoing)",
                                    }}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <a
                                  href={downloadUrl}
                                  download={displayFileName}
                                  title="Download file"
                                  className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/15 transition-colors"
                                  style={{
                                    color: msg.isIncoming
                                      ? "var(--text-primary)"
                                      : "var(--text-chat-outgoing)",
                                  }}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (att.type === "audio" && url) {
                        return (
                          <div key={idx} className="flex flex-col gap-1">
                            <VoiceNotePlayer
                              url={url}
                              fileName={fileName}
                              isIncoming={msg.isIncoming}
                              channel={channel}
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
                                  `aud-fn-${msg.id}-${idx}`
                                )}
                              </p>
                            )}
                          </div>
                        );
                      }
                      if (att.type === "video" && url) {
                        return (
                          <div key={idx} className="flex flex-col gap-1">
                            <video
                              controls
                              playsInline
                              preload="metadata"
                              className="max-w-full rounded-xl max-h-64 my-1"
                            >
                              <source src={url} />
                            </video>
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
                                  `vid-fn-${msg.id}-${idx}`
                                )}
                              </p>
                            )}
                          </div>
                        );
                      }
                      if (
                        att.type === "ig_post" ||
                        att.type === "ig_reel" ||
                        att.type === "share"
                      ) {
                        return (
                          <InstagramMedia
                            key={idx}
                            url={att.payload?.url || att.url || ""}
                            title={att.payload?.title || att.title}
                            type={att.type}
                            mediaId={att.payload?.ig_post_media_id}
                          />
                        );
                      }
                      return null;
                    })}
                  </div>
                )}

                {/* Text content */}
                {showPlainText && (
                  <>
                    {msg.mentionAll &&
                      !/(?:^|[\s(\[{"'«*_~])@(?:all|everyone|الكل|الجميع)(?=$|[\s.,!?:;،؛؟)\]}"'»*_~])/i.test(
                        msg.text || ""
                      ) && (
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
                      className={`chat-message-text whitespace-pre-wrap break-words ${
                        hasTemplateAttachment || shouldRenderFallbackCard ? "mb-3" : ""
                      } ${msg.dir === "rtl" ? "text-right" : "text-left"}`}
                      style={{
                        color: msg.isIncoming
                          ? "var(--text-chat-incoming)"
                          : "var(--text-chat-outgoing)",
                      }}
                      dir={msg.dir}
                    >
                      {channel === "WA"
                        ? renderWhatsAppText(
                            msg.text,
                            isGroup
                              ? {
                                  mentions: msg.mentions,
                                  mentionAll: msg.mentionAll,
                                  participants: groupParticipants,
                                }
                              : undefined,
                            searchHighlight
                          )
                        : searchHighlight
                        ? renderHighlightedText(msg.text, searchHighlight, `txt-${msg.id}`)
                        : msg.text}
                    </p>
                  </>
                )}

                {/* Template card attachments */}
                {hasTemplateAttachment && (
                  <div className="flex flex-col gap-2.5">
                    {attachments.filter(isTemplateAttachmentLike).map((att, idx) => (
                      <MessageTemplate
                        key={idx}
                        attachment={att}
                        isIncoming={msg.isIncoming}
                        senderPhone={convPhone}
                      />
                    ))}
                  </div>
                )}

                {/* Unavailable placeholder */}
                {ghostMode === "unavailable" && (
                  <p
                    className="text-[12px] italic opacity-80 select-none"
                    style={{
                      color: msg.isIncoming
                        ? "var(--text-secondary)"
                        : "var(--text-chat-outgoing)",
                    }}
                  >
                    Message unavailable in CRM
                  </p>
                )}

                {/* Legacy Meta template fallback */}
                {shouldRenderFallbackCard && (
                  <MessageTemplate
                    attachment={{ type: "template" }}
                    isIncoming={msg.isIncoming}
                    senderPhone={convPhone}
                  />
                )}
              </>
            )}

            {/* Message Footer: Sender · Edited · Time · Read Ticks */}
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
              {isDeletedMsg && (
                <span className="italic font-medium opacity-90">
                  Deleted by {deletedByName} ·
                </span>
              )}
              {!isDeletedMsg && msg.isEdited && (
                <span className="italic opacity-90">Edited ·</span>
              )}
              <span title={timeTooltip || undefined}>{msg.time}</span>
              {!msg.isIncoming && !isDeletedMsg && (
                <span className="inline-flex items-center ml-0.5" title={msg.status || "sent"}>
                  {msg.status === "pending" ? (
                    <Clock className="w-3 h-3 opacity-80 animate-pulse" />
                  ) : channel === "WA" ? (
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
                  const canTogglePill = canReactToThisMessage && canToggleReactionPill(channel, g.emoji);
                  return (
                    <button
                      key={g.emoji}
                      type="button"
                      disabled={!canTogglePill}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (canTogglePill) {
                          onReact(msg.id, g.emoji);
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
                        <span
                          className="text-[10px] font-bold"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {g.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unified Hover Action Bar (desktop hover; tap-to-reveal on touch so mobile bubbles keep full width) */}
          <div
            className={`items-center gap-0.5 px-1 py-0.5 rounded-full border shadow-xs transition-opacity shrink-0 ${
              touchActionsOpen || isReactionOpen || isFullPickerOpen || isEditingThis || isReplyingToThis
                ? "flex opacity-100"
                : "hidden md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100"
            }`}
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-main)",
            }}
          >
            {canReplyToThisMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartReply(msg);
                }}
                title="Reply to message"
                className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                style={{ color: isReplyingToThis ? "#0066FF" : "var(--text-secondary)" }}
              >
                <Reply className="w-3.5 h-3.5" />
              </button>
            )}

            {canReactToThisMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const rowEl = e.currentTarget.closest(
                    "[data-msg-bubble-row]"
                  ) as HTMLElement | null;
                  const rect = (rowEl || e.currentTarget).getBoundingClientRect();
                  onToggleReactionMenu(msg.id, rect, msg.isIncoming);
                }}
                title="React with emoji"
                className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                style={{ color: isReactionOpen ? "#0066FF" : "var(--text-secondary)" }}
              >
                <SmilePlus className="w-3.5 h-3.5" />
              </button>
            )}

            {canEditThisMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartEdit(msg);
                }}
                title={editButtonLabel}
                aria-label={editButtonLabel}
                className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                style={{ color: isEditingThis ? "#0066FF" : "var(--text-secondary)" }}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}

            {canUnsendThisMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartUnsend(msg);
                }}
                title="Delete for everyone"
                className="p-1.5 rounded-full border border-transparent hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {showPlainText && !isDeletedMsg && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(msg.id, msg.text);
                }}
                title="Copy text"
                className="p-1.5 rounded-full border border-transparent hover:border-[#0066FF] transition-colors cursor-pointer"
                style={{
                  color: isCopied ? "#34C759" : "var(--text-secondary)",
                }}
              >
                {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
});

