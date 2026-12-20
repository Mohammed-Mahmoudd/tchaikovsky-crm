"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, Check, CheckCheck, X } from "lucide-react";
import { useAuth } from "./AuthProvider";
import { useNotifications } from "../context/NotificationsContext";
import { useCRM } from "../context/CRMContext";
import { RelativeTime } from "./RelativeTime";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import {
  type FollowUpNotification,
  formatNotificationBadgeCount,
  getChannelBadgeLabel,
  summarizeNotificationRecipients,
} from "../utils/notifications";

interface PanelPosition {
  top: number;
  left: number;
  width: number;
}

const DESKTOP_PANEL_WIDTH = 360;
const VIEWPORT_MARGIN = 12;

export function InboxNotificationsBell() {
  const {
    canUseNotifications,
    isChairman,
    inboxItems,
    sentItems,
    unreadCount,
    loadingInbox,
    loadingSent,
    inboxError,
    sentError,
    inboxHasMore,
    sentHasMore,
    loadingMoreInbox,
    loadingMoreSent,
    refreshInbox,
    refreshSent,
    loadMoreInbox,
    loadMoreSent,
    markRead,
    markAllRead,
    toggleResolved,
    toastNotification,
    dismissToast,
  } = useNotifications();
  const { user } = useAuth();
  const { openChat } = useCRM();
  const currentUserId = user?.id ? String(user.id) : "";

  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [desktopPos, setDesktopPos] = useState<PanelPosition | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const [tabOverride, setTabOverride] = useState<"inbox" | "sent" | null>(null);
  const activeTab: "inbox" | "sent" = isChairman ? (tabOverride ?? "sent") : "inbox";

  const closePanel = useCallback(() => {
    setIsOpen(false);
    requestAnimationFrame(() => buttonRef.current?.focus());
  }, []);

  useMobileBackLayer({
    id: "inbox-notifications-panel",
    active: isOpen && !isDesktop,
    onBack: closePanel,
    scope: "overlay",
  });

  const updatePosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const desktop = window.innerWidth >= 768;
    setIsDesktop(desktop);
    if (!desktop || !buttonRef.current) {
      setDesktopPos(null);
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    const width = Math.min(DESKTOP_PANEL_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
    const idealLeft = rect.left;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(idealLeft, window.innerWidth - width - VIEWPORT_MARGIN)
    );
    const top = Math.min(rect.bottom + 8, window.innerHeight - 160);
    setDesktopPos({ top, left: clampedLeft, width });
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closePanel();
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (buttonRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleResize, true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleResize, true);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [isOpen, updatePosition, closePanel]);

  const handleToggleOpen = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    updatePosition();
    setIsOpen(true);
    if (activeTab === "sent" && isChairman) {
      void refreshSent();
    } else {
      void refreshInbox();
    }
  };

  const handleOpenNotification = useCallback(
    (item: FollowUpNotification) => {
      if (activeTab === "inbox" && !item.isRead) {
        void markRead(item.id);
      }
      setIsOpen(false);
      dismissToast();
      openChat(item.conversationId);
    },
    [activeTab, markRead, dismissToast, openChat]
  );

  const handleOpenFromToast = useCallback(
    (item: FollowUpNotification) => {
      if (!item.isRead) {
        void markRead(item.id);
      }
      dismissToast();
      openChat(item.conversationId);
    },
    [markRead, dismissToast, openChat]
  );

  const displayedItems = activeTab === "sent" ? sentItems : inboxItems;

  const isLoading = activeTab === "sent" ? loadingSent : loadingInbox;
  const currentError = activeTab === "sent" ? sentError : inboxError;
  const hasMore = activeTab === "sent" ? sentHasMore : inboxHasMore;
  const isLoadingMore = activeTab === "sent" ? loadingMoreSent : loadingMoreInbox;
  const badgeText = formatNotificationBadgeCount(unreadCount);

  if (!canUseNotifications) return null;

  const panelBody = (
    <div
      className="flex flex-col h-full min-h-0 overflow-hidden"
      style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
        style={{ borderBottom: "1px solid var(--border-main)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h2 id={titleId} className="text-sm font-semibold truncate">
            Notifications
          </h2>
          {unreadCount > 0 && activeTab === "inbox" && (
            <span
              className="text-xs font-semibold px-2 py-0.5 rounded-full text-white tabular-nums shrink-0"
              style={{ background: "var(--bg-banner)" }}
            >
              {badgeText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === "inbox" && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="min-h-[44px] md:min-h-[30px] px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
              style={{ color: "var(--bg-banner)" }}
            >
              <CheckCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
          <button
            type="button"
            onClick={closePanel}
            aria-label="Close notifications"
            className="min-w-[44px] min-h-[44px] md:min-w-[30px] md:min-h-[30px] flex items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Tabs (Chairman only) */}
      {isChairman && (
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 shrink-0"
          style={{ borderBottom: "1px solid var(--border-main)", background: "var(--bg-panel)" }}
        >
          <div className="flex items-center gap-1" role="tablist" aria-label="Notification views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "sent"}
              onClick={() => {
                setTabOverride("sent");
                void refreshSent();
              }}
              className="min-h-[44px] md:min-h-[28px] px-3 rounded-md text-xs font-medium transition-colors cursor-pointer"
              style={
                activeTab === "sent"
                  ? { background: "var(--bg-banner)", color: "#ffffff" }
                  : { background: "var(--bg-pill)", color: "var(--text-secondary)" }
              }
            >
              Sent
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "inbox"}
              onClick={() => {
                setTabOverride("inbox");
                void refreshInbox();
              }}
              className="min-h-[44px] md:min-h-[28px] px-3 rounded-md text-xs font-medium transition-colors cursor-pointer"
              style={
                activeTab === "inbox"
                  ? { background: "var(--bg-banner)", color: "#ffffff" }
                  : { background: "var(--bg-pill)", color: "var(--text-secondary)" }
              }
            >
              Received{unreadCount > 0 ? ` (${badgeText})` : ""}
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {isLoading && displayedItems.length === 0 ? (
          <div className="p-3 space-y-2" aria-label="Loading notifications">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-lg p-3 space-y-2 animate-pulse"
                style={{ background: "var(--bg-panel)", border: "1px solid var(--border-main)" }}
              >
                <div className="h-3.5 w-2/3 rounded" style={{ background: "var(--bg-pill)" }} />
                <div className="h-3 w-full rounded" style={{ background: "var(--bg-pill)" }} />
                <div className="h-3 w-1/3 rounded" style={{ background: "var(--bg-pill)" }} />
              </div>
            ))}
          </div>
        ) : currentError && displayedItems.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {currentError}
            </p>
            <button
              type="button"
              onClick={() => void (activeTab === "sent" ? refreshSent() : refreshInbox())}
              className="min-h-[44px] md:min-h-[32px] px-3 rounded-md text-xs font-medium cursor-pointer"
              style={{
                background: "var(--bg-pill)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-input)",
              }}
            >
              Retry
            </button>
          </div>
        ) : displayedItems.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              {activeTab === "sent"
                ? "No follow-up notifications sent yet."
                : "No follow-up notifications yet."}
            </p>
          </div>
        ) : (
          <ul className="divide-y" style={{ borderColor: "var(--border-main)" }}>
            {displayedItems.map((item) => {
              const isSentView = activeTab === "sent";
              const isUnread = !isSentView && !item.isRead;
              const channelLabel = getChannelBadgeLabel(item.channel);
              const readSummary = isSentView
                ? `${item.readCount}/${item.recipientCount} read`
                : null;
              const recipientSummary = isSentView ? summarizeNotificationRecipients(item) : null;
              const resolverId = item.resolvedBy?.userId ? String(item.resolvedBy.userId) : "";
              const resolverName = item.resolvedBy?.name?.trim() || "";
              const resolvedBySelf = Boolean(currentUserId && resolverId && resolverId === currentUserId);
              const showResolverName = Boolean(
                resolverName &&
                  !resolvedBySelf &&
                  item.recipientCount > 1
              );

              return (
                <li
                  key={item.id}
                  style={{
                    background: isUnread ? "var(--bg-selected)" : "var(--bg-card)",
                    borderColor: "var(--border-main)",
                  }}
                >
                  <div className="flex items-center gap-2 px-3.5 py-2 transition-colors hover:bg-[var(--bg-hover)]">
                    <button
                      type="button"
                      onClick={() => handleOpenNotification(item)}
                      className="flex-1 min-w-0 text-left cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isUnread && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: "var(--bg-banner)" }}
                              aria-label="Unread"
                            />
                          )}
                          <span
                            className={`text-xs truncate ${
                              item.isResolved ? "font-medium" : "font-semibold"
                            }`}
                            style={{
                              color: item.isResolved
                                ? "var(--text-secondary)"
                                : "var(--text-primary)",
                            }}
                          >
                            {item.displayName}
                          </span>
                          <span
                            className="text-[10px] font-medium px-1.5 py-0.5 rounded leading-none shrink-0"
                            style={{
                              background: "var(--bg-pill)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            {channelLabel}
                          </span>
                        </div>
                        <span
                          className="text-[11px] shrink-0 tabular-nums"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <RelativeTime timestamp={item.createdAt} />
                        </span>
                      </div>

                      {item.note && (
                        <p
                          className="mt-0.5 text-xs line-clamp-2 break-words"
                          style={{
                            color: item.isResolved
                              ? "var(--text-secondary)"
                              : "var(--text-primary)",
                          }}
                        >
                          {item.note}
                        </p>
                      )}

                      <div
                        className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {isSentView ? (
                          <>
                            <span className="truncate">To: {recipientSummary}</span>
                            <span aria-hidden="true" style={{ color: "var(--text-muted)" }}>
                              ·
                            </span>
                            <span className="tabular-nums" style={{ color: "var(--text-muted)" }}>
                              {readSummary}
                            </span>
                          </>
                        ) : (
                          <span className="truncate">From {item.senderName}</span>
                        )}

                        {item.isResolved && (
                          <>
                            <span aria-hidden="true" style={{ color: "var(--text-muted)" }}>
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ background: "var(--label-teal-dot)" }}
                                aria-hidden="true"
                              />
                              <span
                                className="font-medium truncate"
                                style={{ color: "var(--label-teal-text)" }}
                              >
                                Done
                              </span>
                              {showResolverName && (
                                <span
                                  className="truncate"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  by {resolverName}
                                </span>
                              )}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleResolved(item.id, !item.isResolved);
                      }}
                      aria-label={item.isResolved ? "Mark as not done" : "Mark as done"}
                      title={item.isResolved ? "Reopen follow-up" : "Mark followed up"}
                      className="min-w-[44px] min-h-[44px] md:min-w-[28px] md:min-h-[28px] shrink-0 flex items-center justify-center rounded-full transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                      style={
                        item.isResolved
                          ? {
                              color: "var(--label-teal-text)",
                              background: "var(--bg-pill)",
                            }
                          : {
                              color: "var(--text-muted)",
                              background: "transparent",
                            }
                      }
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {hasMore && (
          <div className="p-3">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void (activeTab === "sent" ? loadMoreSent() : loadMoreInbox())}
              className="w-full min-h-[44px] md:min-h-[34px] rounded-md text-xs font-medium cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--bg-pill)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-input)",
              }}
            >
              {isLoadingMore ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const portalTarget = typeof document !== "undefined" ? document.body : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Notifications"
        className="relative min-w-[44px] min-h-[44px] md:min-w-[30px] md:min-h-[30px] -my-2 md:my-0 flex items-center justify-center rounded-md transition-colors cursor-pointer shrink-0 hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
        style={
          isOpen
            ? { background: "var(--bg-selected)", color: "var(--bg-banner)" }
            : { color: "var(--text-secondary)" }
        }
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {badgeText && (
          <span
            className="absolute top-1.5 right-1 md:-top-1 md:-right-1 min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-bold leading-none text-white flex items-center justify-center tabular-nums pointer-events-none"
            style={{ background: "var(--bg-banner)" }}
          >
            {badgeText}
          </span>
        )}
      </button>

      {isOpen &&
        portalTarget &&
        createPortal(
          isDesktop && desktopPos ? (
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="false"
              aria-labelledby={titleId}
              className="fixed z-[95] rounded-xl overflow-hidden flex flex-col max-h-[min(520px,calc(100dvh-96px))]"
              style={{
                top: desktopPos.top,
                left: desktopPos.left,
                width: desktopPos.width,
                background: "var(--bg-card)",
                border: "1px solid var(--border-main)",
                boxShadow: "var(--shadow-card), 0 12px 32px rgba(0, 0, 0, 0.16)",
              }}
            >
              {panelBody}
            </div>
          ) : (
            <div
              className="fixed inset-0 z-[100] flex items-end bg-black/50 backdrop-blur-xs"
              onClick={closePanel}
            >
              <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="w-full h-[85dvh] rounded-t-2xl overflow-hidden flex flex-col"
                style={{
                  background: "var(--bg-card)",
                  borderTop: "1px solid var(--border-main)",
                  paddingBottom: "env(safe-area-inset-bottom)",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {panelBody}
              </div>
            </div>
          ),
          portalTarget
        )}

      {/* Subtle real-time toast when a follow-up request arrives */}
      {toastNotification &&
        !isOpen &&
        portalTarget &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed z-[90] right-3 left-3 sm:left-auto sm:right-4 sm:w-[340px] rounded-xl overflow-hidden"
            style={{
              bottom: "calc(env(safe-area-inset-bottom) + 72px)",
              background: "var(--bg-card)",
              border: "1px solid var(--border-main)",
              boxShadow: "var(--shadow-card), 0 10px 28px rgba(0, 0, 0, 0.16)",
            }}
          >
            <div className="flex items-start gap-2 p-3">
              <button
                type="button"
                onClick={() => handleOpenFromToast(toastNotification)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: "var(--bg-banner)" }}
                    aria-hidden="true"
                  />
                  <span
                    className="text-xs font-semibold truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    Follow-up · {toastNotification.displayName}
                  </span>
                </div>
                <p
                  className="mt-0.5 text-xs line-clamp-2 break-words"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {toastNotification.note
                    ? `${toastNotification.senderName}: ${toastNotification.note}`
                    : `${toastNotification.senderName} requested a follow-up`}
                </p>
              </button>
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Dismiss notification"
                className="min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] -my-1 -mr-1 flex items-center justify-center rounded-md cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>,
          portalTarget
        )}
    </>
  );
}
