"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  BellPlus,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  Download,
  FileText,
  Loader2,
  Mail,
  RotateCcw,
  Search,
} from "lucide-react";

export type InboxBucketAction = "done" | "reopen" | "archive" | "unarchive";

interface InboxBucketActionsProps {
  conversationId: string;
  isDone: boolean;
  isArchived: boolean;
  isSaved?: boolean;
  savedCount?: number;
  canManageBuckets?: boolean;
  canMarkUnseen?: boolean;
  canDownload?: boolean;
  isDownloading?: boolean;
  isBatchDownloading?: boolean;
  isSearchOpen?: boolean;
  onSearch?: () => void;
  onNotifyAdmission?: () => void;
  onAction: (action: InboxBucketAction) => void;
  onMarkUnseen?: () => void;
  onToggleSaved?: () => void;
  onDownload: () => void;
  onDownloadSaved?: (format: "txt" | "zip") => void;
}

/**
 * Dropdown menu combining conversation bucket actions (Mark as done / Archive)
 * and instant conversation transcript export at the bottom.
 * Keyed by `conversationId` so switching conversations resets menu state cleanly.
 */
export function InboxBucketActions(props: InboxBucketActionsProps) {
  return <InboxBucketActionsInner key={props.conversationId} {...props} />;
}

function InboxBucketActionsInner({
  isDone,
  isArchived,
  isSaved = false,
  savedCount = 0,
  canManageBuckets = true,
  canMarkUnseen = false,
  canDownload = true,
  isDownloading = false,
  isBatchDownloading = false,
  isSearchOpen = false,
  onSearch,
  onNotifyAdmission,
  onAction,
  onMarkUnseen,
  onToggleSaved,
  onDownload,
  onDownloadSaved,
}: InboxBucketActionsProps) {
  const [open, setOpen] = useState(false);
  const [downloadExpanded, setDownloadExpanded] = useState(false);
  const menuId = useId();
  const downloadGroupId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const downloadToggleRef = useRef<HTMLButtonElement | null>(null);

  const closeMenu = () => {
    setOpen(false);
    setDownloadExpanded(false);
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setDownloadExpanded(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        setDownloadExpanded(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown, { passive: true });
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const focusMenuItem = (index: number) => {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)'
    );
    if (!items || items.length === 0) return;
    const bounded = ((index % items.length) + items.length) % items.length;
    items[bounded]?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        requestAnimationFrame(() => {
          focusMenuItem(e.key === "ArrowUp" ? -1 : 0);
        });
      } else {
        focusMenuItem(e.key === "ArrowUp" ? -1 : 0);
      }
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)'
    );
    if (!items || items.length === 0) return;
    const list = Array.from(items);
    const activeIndex = list.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusMenuItem(activeIndex < 0 ? 0 : activeIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusMenuItem(activeIndex < 0 ? list.length - 1 : activeIndex - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusMenuItem(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusMenuItem(list.length - 1);
    }
  };

  const handleSearchSelect = () => {
    closeMenu();
    onSearch?.();
  };

  const handleNotifyAdmissionSelect = () => {
    closeMenu();
    onNotifyAdmission?.();
  };

  const handleBucketSelect = (action: InboxBucketAction) => {
    closeMenu();
    onAction(action);
  };

  const handleMarkUnseenSelect = () => {
    closeMenu();
    onMarkUnseen?.();
  };

  const handleSavedToggleSelect = () => {
    closeMenu();
    onToggleSaved?.();
  };

  const handleDownloadSelect = () => {
    if (isDownloading) return;
    closeMenu();
    onDownload();
  };

  const handleDownloadSavedSelect = (format: "txt" | "zip") => {
    if (isBatchDownloading || savedCount <= 0 || !onDownloadSaved) return;
    closeMenu();
    onDownloadSaved(format);
  };

  const handleDownloadToggleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight" && !downloadExpanded) {
      e.preventDefault();
      e.stopPropagation();
      setDownloadExpanded(true);
      requestAnimationFrame(() => {
        const firstSub = menuRef.current?.querySelector<HTMLButtonElement>(
          `#${CSS.escape(downloadGroupId)} [role="menuitem"]:not(:disabled)`
        );
        firstSub?.focus();
      });
    } else if (e.key === "ArrowLeft" && downloadExpanded) {
      e.preventDefault();
      e.stopPropagation();
      setDownloadExpanded(false);
    }
  };

  const handleDownloadSubItemKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      setDownloadExpanded(false);
      downloadToggleRef.current?.focus();
    }
  };

  const menuItemClass =
    "w-full min-h-[44px] sm:min-h-[34px] px-2.5 py-2 sm:py-1.5 rounded-lg text-[12px] font-medium flex items-center gap-2.5 text-start transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]";

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (open) {
            closeMenu();
          } else {
            setOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        title="Conversation actions"
        className="min-h-[44px] sm:min-h-[27px] px-2.5 py-1 rounded-[6px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
        style={{
          background: open ? "var(--bg-selected)" : "var(--bg-input)",
          border: open
            ? "1px solid var(--bg-banner)"
            : "1px solid var(--border-input)",
          color: "var(--text-primary)",
        }}
      >
        <span>Actions</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-75 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Conversation actions"
          onKeyDown={handleMenuKeyDown}
          className="absolute end-0 top-[calc(100%+6px)] z-50 w-64 max-w-[calc(100vw-1rem)] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-main)",
          }}
        >
          {onSearch && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={handleSearchSelect}
                className={menuItemClass}
                style={{
                  color: isSearchOpen ? "var(--bg-banner)" : "var(--text-primary)",
                }}
                title={isSearchOpen ? "Close search in conversation" : "Search messages in this conversation"}
              >
                <Search
                  className="w-3.5 h-3.5 shrink-0"
                  style={{
                    color: isSearchOpen ? "var(--bg-banner)" : "var(--text-secondary)",
                  }}
                />
                <span className="truncate">
                  {isSearchOpen ? "Close search" : "Search in conversation"}
                </span>
              </button>
              {(onNotifyAdmission || canManageBuckets || canDownload) && (
                <div
                  role="separator"
                  className="my-1 border-t"
                  style={{ borderColor: "var(--border-main)" }}
                />
              )}
            </>
          )}

          {onNotifyAdmission && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={handleNotifyAdmissionSelect}
                className={menuItemClass}
                style={{ color: "var(--text-primary)" }}
                title="Notify Admissions to follow up on this conversation"
              >
                <BellPlus
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: "var(--bg-banner)" }}
                  aria-hidden="true"
                />
                <span className="truncate">Notify Admissions</span>
              </button>
              {(canManageBuckets || canDownload) && (
                <div
                  role="separator"
                  className="my-1 border-t"
                  style={{ borderColor: "var(--border-main)" }}
                />
              )}
            </>
          )}

          {canManageBuckets && (
            <>
              {canMarkUnseen && onMarkUnseen && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleMarkUnseenSelect}
                  className={menuItemClass}
                  style={{ color: "var(--text-primary)" }}
                  title="Mark conversation as unseen"
                >
                  <Mail
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--bg-banner)" }}
                  />
                  <span className="truncate">Mark as unseen</span>
                </button>
              )}

              {isDone ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleBucketSelect("reopen")}
                  className={menuItemClass}
                  style={{ color: "var(--text-primary)" }}
                  title="Move conversation back to main Inbox"
                >
                  <RotateCcw
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="truncate">Reopen</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleBucketSelect("done")}
                  className={menuItemClass}
                  style={{ color: "var(--text-primary)" }}
                  title="Mark conversation as Done"
                >
                  <CheckCircle2
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--bg-banner)" }}
                  />
                  <span className="truncate">Mark as done</span>
                </button>
              )}

              {isArchived ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleBucketSelect("unarchive")}
                  className={menuItemClass}
                  style={{ color: "var(--text-primary)" }}
                  title="Restore conversation to main Inbox"
                >
                  <ArchiveRestore
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="truncate">Unarchive</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleBucketSelect("archive")}
                  className={menuItemClass}
                  style={{ color: "var(--text-primary)" }}
                  title="Archive conversation"
                >
                  <Archive
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="truncate">Archive</span>
                </button>
              )}

              {canDownload && (
                <div
                  role="separator"
                  className="my-1 border-t"
                  style={{ borderColor: "var(--border-main)" }}
                />
              )}
            </>
          )}

          {canDownload && onToggleSaved && (
            <button
              type="button"
              role="menuitem"
              onClick={handleSavedToggleSelect}
              className={menuItemClass}
              style={{
                color: isSaved ? "var(--label-purple-text)" : "var(--text-primary)",
              }}
              title={
                isSaved
                  ? "Remove conversation from Saved downloads"
                  : "Save conversation for batch Agent download"
              }
            >
              <Bookmark
                className="w-3.5 h-3.5 shrink-0"
                style={{
                  color: isSaved ? "var(--label-purple-text)" : "var(--text-secondary)",
                }}
                fill={isSaved ? "currentColor" : "none"}
              />
              <span className="truncate">
                {isSaved ? "Saved for download (remove)" : "Save to download"}
              </span>
            </button>
          )}

          {canDownload && !onDownloadSaved && (
            <button
              type="button"
              role="menuitem"
              disabled={isDownloading}
              onClick={handleDownloadSelect}
              className={menuItemClass}
              style={{ color: "var(--text-primary)" }}
              title="Download this conversation transcript (.txt)"
            >
              {isDownloading ? (
                <Loader2
                  className="w-3.5 h-3.5 shrink-0 animate-spin"
                  style={{ color: "var(--bg-banner)" }}
                />
              ) : (
                <Download
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: "var(--text-secondary)" }}
                />
              )}
              <span className="truncate">
                {isDownloading ? "Downloading..." : "Download (.txt)"}
              </span>
            </button>
          )}

          {canDownload && onDownloadSaved && (
            <div>
              <button
                ref={downloadToggleRef}
                type="button"
                role="menuitem"
                aria-expanded={downloadExpanded}
                aria-controls={downloadGroupId}
                onClick={() => setDownloadExpanded((prev) => !prev)}
                onKeyDown={handleDownloadToggleKeyDown}
                className={menuItemClass}
                style={{
                  color: downloadExpanded ? "var(--bg-banner)" : "var(--text-primary)",
                }}
                title="Download options"
              >
                {isDownloading || isBatchDownloading ? (
                  <Loader2
                    className="w-3.5 h-3.5 shrink-0 animate-spin"
                    style={{ color: "var(--bg-banner)" }}
                  />
                ) : (
                  <Download
                    className="w-3.5 h-3.5 shrink-0"
                    style={{
                      color: downloadExpanded ? "var(--bg-banner)" : "var(--text-secondary)",
                    }}
                  />
                )}
                <span className="truncate flex-1">
                  {isDownloading || isBatchDownloading ? "Downloading..." : "Download"}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    downloadExpanded ? "rotate-180" : "-rotate-90 rtl:rotate-90"
                  }`}
                  style={{
                    color: downloadExpanded ? "var(--bg-banner)" : "var(--text-secondary)",
                  }}
                />
              </button>

              {downloadExpanded && (
                <div
                  id={downloadGroupId}
                  className="mt-0.5 ms-3 ps-2 border-s flex flex-col gap-0.5"
                  style={{ borderColor: "var(--border-main)" }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isDownloading}
                    onClick={handleDownloadSelect}
                    onKeyDown={handleDownloadSubItemKeyDown}
                    className={menuItemClass}
                    style={{ color: "var(--text-primary)" }}
                    title="Download this conversation transcript (.txt)"
                  >
                    {isDownloading ? (
                      <Loader2
                        className="w-3.5 h-3.5 shrink-0 animate-spin"
                        style={{ color: "var(--bg-banner)" }}
                      />
                    ) : (
                      <FileText
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: "var(--text-secondary)" }}
                      />
                    )}
                    <span className="truncate flex-1">
                      {isDownloading ? "Downloading..." : "This conversation (.txt)"}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={savedCount <= 0 || isBatchDownloading}
                    onClick={() => handleDownloadSavedSelect("txt")}
                    onKeyDown={handleDownloadSubItemKeyDown}
                    className={menuItemClass}
                    style={{ color: "var(--text-primary)" }}
                    title={
                      savedCount > 0
                        ? `Download ${savedCount} saved conversations as one combined .txt file`
                        : "Save at least one conversation first"
                    }
                  >
                    {isBatchDownloading ? (
                      <Loader2
                        className="w-3.5 h-3.5 shrink-0 animate-spin"
                        style={{ color: "var(--bg-banner)" }}
                      />
                    ) : (
                      <Download
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: "var(--text-secondary)" }}
                      />
                    )}
                    <span className="truncate flex-1">Saved (1 .txt file)</span>
                    {savedCount > 0 && (
                      <span
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {savedCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={savedCount <= 0 || isBatchDownloading}
                    onClick={() => handleDownloadSavedSelect("zip")}
                    onKeyDown={handleDownloadSubItemKeyDown}
                    className={menuItemClass}
                    style={{ color: "var(--text-primary)" }}
                    title={
                      savedCount > 0
                        ? `Download ${savedCount} saved conversations as a .zip archive of .txt files`
                        : "Save at least one conversation first"
                    }
                  >
                    {isBatchDownloading ? (
                      <Loader2
                        className="w-3.5 h-3.5 shrink-0 animate-spin"
                        style={{ color: "var(--bg-banner)" }}
                      />
                    ) : (
                      <Archive
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: "var(--text-secondary)" }}
                      />
                    )}
                    <span className="truncate flex-1">Saved (.zip)</span>
                    {savedCount > 0 && (
                      <span
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {savedCount}
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
