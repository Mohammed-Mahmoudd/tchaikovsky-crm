"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  normalizeChatSearchQuery,
  resolveActiveMatchIndex,
  searchConversationMessages,
  stepSearchMatchIndex,
  warmConversationSearchIndex,
  type ChatSearchMatch,
  type SearchableChatMessage,
} from "../utils/chatMessageSearch";

const AUTO_JUMP_SETTLE_MS = 80;

type FullHistoryStatus = "idle" | "loading" | "error";

interface ScopedSearchState {
  chatId: string | null;
  isOpen: boolean;
  query: string;
  selectedMessageId: string | null;
  isResultsListOpen: boolean;
  fullHistoryStatus: FullHistoryStatus;
}

function createInitialSearchState(chatId: string | null): ScopedSearchState {
  return {
    chatId,
    isOpen: false,
    query: "",
    selectedMessageId: null,
    isResultsListOpen: true,
    fullHistoryStatus: "idle",
  };
}

export interface UseChatMessageSearchInput {
  conversationId: string | null;
  messages: ReadonlyArray<SearchableChatMessage>;
  channel?: "WA" | "IG" | "FB" | "TT";
  hasMoreServerMessages: boolean;
  fetchFullHistory: (chatId: string) => Promise<void>;
  onJumpToMessage: (messageId: string) => void | Promise<void>;
}

export interface ChatMessageSearchController {
  isOpen: boolean;
  query: string;
  activeQuery: string;
  matches: ReadonlyArray<ChatSearchMatch>;
  matchedMessageIds: ReadonlySet<string>;
  activeIndex: number;
  activeMessageId: string | null;
  isResultsListOpen: boolean;
  isLoadingFullHistory: boolean;
  hasFullHistoryError: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  toggleSearch: () => void;
  setQuery: (value: string) => void;
  clearQuery: () => void;
  handleSubmitEnter: (shiftKey: boolean) => void;
  stepOlder: () => void;
  stepNewer: () => void;
  selectMatch: (messageId: string) => void;
  toggleResultsList: () => void;
  retryFullHistory: () => void;
}

export function useChatMessageSearch({
  conversationId,
  messages,
  channel,
  hasMoreServerMessages,
  fetchFullHistory,
  onJumpToMessage,
}: UseChatMessageSearchInput): ChatMessageSearchController {
  const [rawState, setRawState] = useState<ScopedSearchState>(() =>
    createInitialSearchState(conversationId)
  );

  // Scope state synchronously to the active conversationId without setState-in-effect cascades
  const state: ScopedSearchState =
    rawState.chatId === conversationId ? rawState : createInitialSearchState(conversationId);

  const effectiveFullHistoryStatus: FullHistoryStatus = hasMoreServerMessages
    ? state.fullHistoryStatus
    : "idle";

  // React deferred value gives instant zero-delay feedback while keeping typing smooth at 60fps
  const deferredQuery = useDeferredValue(state.query);

  const conversationIdRef = useRef<string | null>(conversationId);
  const hasMoreRef = useRef<boolean>(hasMoreServerMessages);
  const onJumpToMessageRef = useRef(onJumpToMessage);
  const autoJumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutoJumpedSigRef = useRef<string>("");
  const historyFetchInFlightForRef = useRef<string | null>(null);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    hasMoreRef.current = hasMoreServerMessages;
  }, [hasMoreServerMessages]);

  useEffect(() => {
    onJumpToMessageRef.current = onJumpToMessage;
  }, [onJumpToMessage]);

  const clearAutoJumpTimer = useCallback(() => {
    if (autoJumpTimerRef.current !== null) {
      clearTimeout(autoJumpTimerRef.current);
      autoJumpTimerRef.current = null;
    }
  }, []);

  // Cancel timers and clear jump tracking when switching conversations or unmounting
  useEffect(() => {
    clearAutoJumpTimer();
    lastAutoJumpedSigRef.current = "";
    historyFetchInFlightForRef.current = null;
    return clearAutoJumpTimer;
  }, [conversationId, clearAutoJumpTimer]);

  // Pre-warm WeakMap normalized search index as soon as search opens or history expands
  useEffect(() => {
    if (!state.isOpen || messages.length === 0) return;
    warmConversationSearchIndex(messages, { channel });
  }, [state.isOpen, messages, channel]);

  const updateScopedState = useCallback(
    (updater: (prev: ScopedSearchState) => ScopedSearchState) => {
      setRawState((prev) => {
        const current =
          prev.chatId === conversationIdRef.current
            ? prev
            : createInitialSearchState(conversationIdRef.current);
        return updater(current);
      });
    },
    []
  );

  const loadFullHistoryIfNeeded = useCallback(async () => {
    const targetChatId = conversationIdRef.current;
    if (!targetChatId || !hasMoreRef.current) {
      updateScopedState((prev) =>
        prev.fullHistoryStatus === "idle" ? prev : { ...prev, fullHistoryStatus: "idle" }
      );
      return;
    }
    if (historyFetchInFlightForRef.current === targetChatId) {
      return;
    }

    historyFetchInFlightForRef.current = targetChatId;
    updateScopedState((prev) => ({ ...prev, fullHistoryStatus: "loading" }));
    try {
      await fetchFullHistory(targetChatId);
    } finally {
      if (historyFetchInFlightForRef.current === targetChatId) {
        historyFetchInFlightForRef.current = null;
      }
      setTimeout(() => {
        if (conversationIdRef.current !== targetChatId) return;
        updateScopedState((prev) => ({
          ...prev,
          fullHistoryStatus: hasMoreRef.current ? "error" : "idle",
        }));
      }, 0);
    }
  }, [fetchFullHistory, updateScopedState]);

  const activeQuery = state.isOpen ? deferredQuery.trim() : "";
  const normalizedActiveQuery = useMemo(
    () => (activeQuery ? normalizeChatSearchQuery(activeQuery) : ""),
    [activeQuery]
  );

  const matches = useMemo(() => {
    if (!state.isOpen || !normalizedActiveQuery) return [];
    return searchConversationMessages(messages, activeQuery, { channel });
  }, [state.isOpen, normalizedActiveQuery, messages, activeQuery, channel]);

  const matchedMessageIds = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < matches.length; i += 1) {
      set.add(matches[i].messageId);
    }
    return set;
  }, [matches]);

  const activeIndex = useMemo(
    () => resolveActiveMatchIndex(matches, state.selectedMessageId),
    [matches, state.selectedMessageId]
  );

  const activeMessageId =
    activeIndex >= 0 && activeIndex < matches.length ? matches[activeIndex].messageId : null;

  // Settle auto-jump slightly while typing so results update instantly without scroll jitter
  useEffect(() => {
    clearAutoJumpTimer();
    if (!state.isOpen || !normalizedActiveQuery) {
      lastAutoJumpedSigRef.current = "";
      return;
    }
    if (matches.length === 0) return;

    const jumpSig = `${conversationId || ""}:${normalizedActiveQuery}`;
    if (lastAutoJumpedSigRef.current === jumpSig) return;

    const targetId = activeMessageId ?? matches[0].messageId;
    autoJumpTimerRef.current = setTimeout(() => {
      autoJumpTimerRef.current = null;
      lastAutoJumpedSigRef.current = jumpSig;
      void onJumpToMessageRef.current(targetId);
    }, AUTO_JUMP_SETTLE_MS);

    return clearAutoJumpTimer;
  }, [state.isOpen, conversationId, normalizedActiveQuery, matches, activeMessageId, clearAutoJumpTimer]);

  const openSearch = useCallback(() => {
    updateScopedState((prev) => ({
      ...prev,
      isOpen: true,
      isResultsListOpen: true,
    }));
    void loadFullHistoryIfNeeded();
  }, [loadFullHistoryIfNeeded, updateScopedState]);

  const closeSearch = useCallback(() => {
    clearAutoJumpTimer();
    lastAutoJumpedSigRef.current = "";
    updateScopedState((prev) => ({
      ...createInitialSearchState(prev.chatId),
    }));
  }, [clearAutoJumpTimer, updateScopedState]);

  const toggleSearch = useCallback(() => {
    if (state.isOpen) {
      closeSearch();
    } else {
      openSearch();
    }
  }, [state.isOpen, closeSearch, openSearch]);

  const setQuery = useCallback(
    (value: string) => {
      clearAutoJumpTimer();
      lastAutoJumpedSigRef.current = "";
      const trimmed = value.trim();

      if (!trimmed) {
        updateScopedState((prev) => ({
          ...prev,
          query: value,
          selectedMessageId: null,
          isResultsListOpen: true,
        }));
        return;
      }

      updateScopedState((prev) => ({
        ...prev,
        query: value,
        selectedMessageId: null,
      }));

      if (hasMoreRef.current && effectiveFullHistoryStatus === "idle") {
        void loadFullHistoryIfNeeded();
      }
    },
    [clearAutoJumpTimer, effectiveFullHistoryStatus, loadFullHistoryIfNeeded, updateScopedState]
  );

  const clearQuery = useCallback(() => {
    clearAutoJumpTimer();
    lastAutoJumpedSigRef.current = "";
    updateScopedState((prev) => ({
      ...prev,
      query: "",
      selectedMessageId: null,
      isResultsListOpen: true,
    }));
  }, [clearAutoJumpTimer, updateScopedState]);

  const stepMatch = useCallback(
    (direction: "older" | "newer") => {
      if (matches.length === 0) return;
      clearAutoJumpTimer();
      const nextIndex = stepSearchMatchIndex(activeIndex, matches.length, direction);
      if (nextIndex < 0 || nextIndex >= matches.length) return;
      const target = matches[nextIndex];
      lastAutoJumpedSigRef.current = `${conversationId || ""}:${normalizedActiveQuery}`;
      updateScopedState((prev) => ({ ...prev, selectedMessageId: target.messageId }));
      void onJumpToMessageRef.current(target.messageId);
    },
    [matches, activeIndex, conversationId, normalizedActiveQuery, clearAutoJumpTimer, updateScopedState]
  );

  const stepOlder = useCallback(() => stepMatch("older"), [stepMatch]);
  const stepNewer = useCallback(() => stepMatch("newer"), [stepMatch]);

  const handleSubmitEnter = useCallback(
    (shiftKey: boolean) => {
      const trimmed = state.query.trim();
      if (!trimmed || matches.length === 0) return;

      const jumpSig = `${conversationId || ""}:${normalizedActiveQuery}`;
      // If user hit Enter before the 80ms auto-jump settled, jump straight to match #1 now
      if (lastAutoJumpedSigRef.current !== jumpSig) {
        clearAutoJumpTimer();
        lastAutoJumpedSigRef.current = jumpSig;
        const firstId = activeMessageId ?? matches[0].messageId;
        void onJumpToMessageRef.current(firstId);
        return;
      }

      stepMatch(shiftKey ? "newer" : "older");
    },
    [
      state.query,
      matches,
      conversationId,
      normalizedActiveQuery,
      activeMessageId,
      clearAutoJumpTimer,
      stepMatch,
    ]
  );

  const selectMatch = useCallback(
    (messageId: string) => {
      if (!messageId) return;
      clearAutoJumpTimer();
      lastAutoJumpedSigRef.current = `${conversationId || ""}:${normalizedActiveQuery}`;
      const shouldCollapseOnPhone =
        typeof window !== "undefined" && window.innerWidth < 768;
      updateScopedState((prev) => ({
        ...prev,
        selectedMessageId: messageId,
        isResultsListOpen: shouldCollapseOnPhone ? false : prev.isResultsListOpen,
      }));
      void onJumpToMessageRef.current(messageId);
    },
    [conversationId, normalizedActiveQuery, clearAutoJumpTimer, updateScopedState]
  );

  const toggleResultsList = useCallback(() => {
    updateScopedState((prev) => ({
      ...prev,
      isResultsListOpen: !prev.isResultsListOpen,
    }));
  }, [updateScopedState]);

  const retryFullHistory = useCallback(() => {
    void loadFullHistoryIfNeeded();
  }, [loadFullHistoryIfNeeded]);

  return {
    isOpen: state.isOpen,
    query: state.query,
    activeQuery,
    matches,
    matchedMessageIds,
    activeIndex,
    activeMessageId,
    isResultsListOpen: state.isResultsListOpen,
    isLoadingFullHistory: effectiveFullHistoryStatus === "loading",
    hasFullHistoryError: effectiveFullHistoryStatus === "error",
    openSearch,
    closeSearch,
    toggleSearch,
    setQuery,
    clearQuery,
    handleSubmitEnter,
    stepOlder,
    stepNewer,
    selectMatch,
    toggleResultsList,
    retryFullHistory,
  };
}
