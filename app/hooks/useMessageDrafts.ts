"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  defaultMessageDraftStore,
  ensureMessageDraftBrowserListeners,
  type MessageDraft,
} from "../utils/messageDrafts";

const getServerDraftSnapshot = (): MessageDraft | null => null;

/**
 * Subscribes a single conversation row to its own unsent message draft without
 * re-rendering parent list views or unrelated conversation cards on keystrokes.
 */
export function useConversationDraft(
  scope: string | null,
  chatId: string | null | undefined
): MessageDraft | null {
  useEffect(() => {
    ensureMessageDraftBrowserListeners();
  }, []);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!scope || !chatId) return () => {};
      return defaultMessageDraftStore.subscribe(scope, chatId, onStoreChange);
    },
    [scope, chatId]
  );

  const getSnapshot = useCallback(
    () => defaultMessageDraftStore.getDraft(scope, chatId),
    [scope, chatId]
  );

  return useSyncExternalStore(subscribe, getSnapshot, getServerDraftSnapshot);
}

