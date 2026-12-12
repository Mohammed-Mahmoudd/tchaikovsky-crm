"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  List,
  Loader2,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import type { ChatSearchMatch } from "../utils/chatMessageSearch";
import { renderHighlightedRanges } from "../utils/searchHighlight";
import { formatChatDateDivider } from "../utils/time";

const RESULTS_PAGE_SIZE = 50;

export interface ChatSearchBarProps {
  query: string;
  activeQuery: string;
  matches: ReadonlyArray<ChatSearchMatch>;
  activeIndex: number;
  isResultsListOpen: boolean;
  isLoadingFullHistory: boolean;
  hasFullHistoryError: boolean;
  isGroup: boolean;
  contactLabel: string;
  currentUserName?: string;
  onQueryChange: (value: string) => void;
  onClearQuery: () => void;
  onSubmitEnter: (shiftKey: boolean) => void;
  onStepOlder: () => void;
  onStepNewer: () => void;
  onSelectMatch: (messageId: string) => void;
  onToggleResultsList: () => void;
  onRetryFullHistory: () => void;
  onClose: () => void;
}

function formatResultDateLabel(timestamp?: number, time?: string): string {
  const dateLabel = formatChatDateDivider(timestamp);
  const cleanTime = time?.trim() || "";
  if (dateLabel && cleanTime) {
    return `${dateLabel} · ${cleanTime}`;
  }
  return dateLabel || cleanTime;
}

export const ChatSearchBar = React.memo(function ChatSearchBar({
  query,
  activeQuery,
  matches,
  activeIndex,
  isResultsListOpen,
  isLoadingFullHistory,
  hasFullHistoryError,
  isGroup,
  contactLabel,
  currentUserName,
  onQueryChange,
  onClearQuery,
  onSubmitEnter,
  onStepOlder,
  onStepNewer,
  onSelectMatch,
  onToggleResultsList,
  onRetryFullHistory,
  onClose,
}: ChatSearchBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsListRef = useRef<HTMLDivElement | null>(null);
  const activeOptionRef = useRef<HTMLButtonElement | null>(null);
  const [limitState, setLimitState] = useState<{ query: string; limit: number }>({
    query: activeQuery,
    limit: RESULTS_PAGE_SIZE,
  });

  const baseLimit = limitState.query === activeQuery ? limitState.limit : RESULTS_PAGE_SIZE;
  const visibleLimit =
    activeIndex >= baseLimit
      ? Math.ceil((activeIndex + 1) / RESULTS_PAGE_SIZE) * RESULTS_PAGE_SIZE
      : baseLimit;

  // Focus the search field immediately when the bar opens
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, []);

  // Keep the active row visible strictly inside the results list container (never scrolling ancestor/chat containers)
  useEffect(() => {
    if (!isResultsListOpen || activeIndex < 0) return;
    const listEl = resultsListRef.current;
    const optionEl = activeOptionRef.current;
    if (!listEl || !optionEl) return;

    const listRect = listEl.getBoundingClientRect();
    const optRect = optionEl.getBoundingClientRect();
    if (optRect.top < listRect.top) {
      listEl.scrollTop -= listRect.top - optRect.top;
    } else if (optRect.bottom > listRect.bottom) {
      listEl.scrollTop += optRect.bottom - listRect.bottom;
    }
  }, [activeIndex, isResultsListOpen]);

  const hasActiveQuery = activeQuery.length > 0;
  const totalMatches = matches.length;
  const canStep = totalMatches > 1;
  const visibleMatches =
    totalMatches > visibleLimit ? matches.slice(0, visibleLimit) : matches;
  const remainingCount = Math.max(0, totalMatches - visibleMatches.length);
  const showResultsDrawer =
    hasActiveQuery && isResultsListOpen && (totalMatches > 0 || !isLoadingFullHistory);

  const statusText = !hasActiveQuery
    ? isLoadingFullHistory
      ? "Loading history..."
      : ""
    : totalMatches > 0
    ? `${activeIndex + 1} / ${totalMatches}`
    : isLoadingFullHistory
    ? "Searching..."
    : "No matches";

  const showMobileControlsRow =
    query.length > 0 || hasActiveQuery || isLoadingFullHistory || hasFullHistoryError;

  return (
    <div
      role="search"
      aria-label="Search within conversation"
      className="shrink-0 z-20 animate-panel-fade"
      style={{
        background: "var(--bg-card)",
        borderBottom: "1px solid var(--border-main)",
      }}
    >
      {/* Inline Search Bar Row */}
      <div className="px-3 sm:px-4 md:px-6 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <div
            className="relative flex items-center flex-1 min-w-0 rounded-lg border transition-colors focus-within:border-[var(--bg-banner)]"
            style={{
              background: "var(--bg-input)",
              borderColor: "var(--border-input)",
            }}
          >
            <Search
              className="w-4 h-4 ms-2.5 shrink-0 pointer-events-none"
              style={{ color: "var(--text-secondary)" }}
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  onClose();
                  return;
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSubmitEnter(e.shiftKey);
                }
              }}
              placeholder="Search in conversation"
              aria-label="Search messages in conversation"
              className="w-full min-w-0 bg-transparent border-0 outline-none ps-2 pe-2 py-2 sm:py-1.5 text-base sm:text-sm"
              style={{ color: "var(--text-primary)" }}
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearQuery();
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                title="Clear search"
                className="min-w-[40px] min-h-[40px] sm:min-w-[28px] sm:min-h-[28px] me-0.5 flex items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] shrink-0"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Mobile Close button stays on the top row alongside the input */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            title="Close search (Esc)"
            className="sm:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] shrink-0"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Counter, Navigation & Toggle Controls */}
        <div
          className={`${
            showMobileControlsRow ? "flex" : "hidden sm:flex"
          } items-center justify-between sm:justify-end gap-1.5 shrink-0`}
        >
          <div
            aria-live="polite"
            className="flex items-center gap-1.5 text-xs font-medium tabular-nums min-w-0 me-1"
            style={{ color: "var(--text-secondary)" }}
          >
            {isLoadingFullHistory && (
              <Loader2
                className="w-3.5 h-3.5 animate-spin shrink-0"
                style={{ color: "var(--bg-banner)" }}
                aria-hidden="true"
              />
            )}
            {statusText && <span className="truncate">{statusText}</span>}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {hasActiveQuery && totalMatches > 0 && (
              <button
                type="button"
                onClick={onToggleResultsList}
                aria-label={isResultsListOpen ? "Hide search results" : "Show search results"}
                aria-expanded={isResultsListOpen}
                title={isResultsListOpen ? "Hide results list" : "Show results list"}
                className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] px-2 flex items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                style={
                  isResultsListOpen
                    ? { background: "var(--bg-selected)", color: "var(--bg-banner)" }
                    : { background: "var(--bg-pill)", color: "var(--text-secondary)" }
                }
              >
                <List className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Results</span>
              </button>
            )}

            <button
              type="button"
              onClick={onStepOlder}
              disabled={!canStep}
              aria-label="Older match"
              title="Older match (Enter)"
              className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
              style={{ color: "var(--text-primary)" }}
            >
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onStepNewer}
              disabled={!canStep}
              aria-label="Newer match"
              title="Newer match (Shift+Enter)"
              className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
              style={{ color: "var(--text-primary)" }}
            >
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            </button>

            {/* Desktop Close button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              title="Close search (Esc)"
              className="hidden sm:flex min-w-[32px] min-h-[32px] items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Full-History Error Strip with Retry */}
      {hasFullHistoryError && (
        <div
          role="alert"
          className="px-3 sm:px-4 md:px-6 py-2 flex items-center justify-between gap-2 text-xs border-t"
          style={{
            background: "var(--label-red-bg)",
            borderColor: "var(--label-red-border)",
            color: "var(--label-red-text)",
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Could not load earlier messages. Showing results from recent messages only.
            </span>
          </div>
          <button
            type="button"
            onClick={onRetryFullHistory}
            className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 shrink-0 min-h-[32px] px-1.5 rounded focus-visible:outline-2 focus-visible:outline-[var(--bg-banner)]"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Expandable Clickable Results List */}
      {showResultsDrawer && (
        <div
          className="border-t"
          style={{
            background: "var(--bg-panel)",
            borderColor: "var(--border-main)",
          }}
        >
          {totalMatches === 0 ? (
            <div
              className="px-4 md:px-6 py-3 text-xs text-center"
              style={{ color: "var(--text-secondary)" }}
            >
              No messages matched &ldquo;{activeQuery}&rdquo;. Try a shorter word or check spelling.
            </div>
          ) : (
            <>
              <div
                className="px-3 sm:px-4 md:px-6 py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium border-b"
                style={{
                  borderColor: "var(--border-main)",
                  color: "var(--text-secondary)",
                }}
              >
                <span>
                  {totalMatches === 1
                    ? "1 matching message"
                    : `${totalMatches} matching messages`}
                  {isLoadingFullHistory ? " · Loading earlier messages..." : ""}
                </span>
                <button
                  type="button"
                  onClick={onToggleResultsList}
                  className="font-semibold hover:underline cursor-pointer shrink-0 py-0.5 px-1 rounded focus-visible:outline-2 focus-visible:outline-[var(--bg-banner)]"
                  style={{ color: "var(--bg-banner)" }}
                >
                  Hide
                </button>
              </div>

              <div
                ref={resultsListRef}
                role="listbox"
                aria-label="Matching messages"
                className="max-h-[176px] sm:max-h-[224px] overflow-y-auto divide-y"
              >
                {visibleMatches.map((match, idx) => {
                  const isActive = idx === activeIndex;
                  const senderLabel = !match.isIncoming
                    ? match.senderName || currentUserName || "You"
                    : isGroup
                    ? match.senderName || "Group member"
                    : contactLabel || "Customer";
                  const dateLabel = formatResultDateLabel(match.timestamp, match.time);

                  return (
                    <button
                      key={match.messageId}
                      ref={isActive ? activeOptionRef : null}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        inputRef.current?.blur();
                        onSelectMatch(match.messageId);
                      }}
                      className="w-full text-start px-3 sm:px-4 md:px-6 py-2.5 min-h-[44px] flex flex-col gap-1 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] cursor-pointer"
                      style={
                        isActive
                          ? {
                              background: "var(--bg-selected)",
                              borderInlineStart: "3px solid var(--bg-banner)",
                            }
                          : {
                              borderInlineStart: "3px solid transparent",
                            }
                      }
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                        <span
                          className="text-xs font-semibold truncate min-w-0"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {senderLabel}
                        </span>
                        {dateLabel && (
                          <span
                            className="text-[11px] shrink-0 tabular-nums"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {dateLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex items-start gap-1.5 min-w-0 w-full">
                        {match.matchKind === "attachment" && (
                          <FileText
                            className="w-3.5 h-3.5 mt-0.5 shrink-0"
                            style={{ color: "var(--text-secondary)" }}
                            aria-hidden="true"
                          />
                        )}
                        <p
                          dir="auto"
                          className="text-xs leading-relaxed line-clamp-2 break-words min-w-0 flex-1"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {match.snippet.hasLeadingEllipsis ? "..." : ""}
                          {renderHighlightedRanges(
                            match.snippet.text,
                            match.snippet.ranges,
                            isActive,
                            `sr-${match.messageId}`
                          )}
                          {match.snippet.hasTrailingEllipsis ? "..." : ""}
                        </p>
                      </div>
                    </button>
                  );
                })}

                {remainingCount > 0 && (
                  <div className="p-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() =>
                        setLimitState({
                          query: activeQuery,
                          limit: visibleLimit + RESULTS_PAGE_SIZE,
                        })
                      }
                      className="min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--bg-banner)]"
                      style={{
                        color: "var(--bg-banner)",
                        background: "var(--bg-card)",
                        border: "1px solid var(--border-main)",
                      }}
                    >
                      Show more results ({remainingCount} remaining)
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
});
