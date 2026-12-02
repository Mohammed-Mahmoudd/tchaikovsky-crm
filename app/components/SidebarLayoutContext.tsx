"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isOperationRole, useAuth } from "./AuthProvider";
import { useMediaQuery } from "../hooks/useMediaQuery";
import {
  NAV_SIDEBAR_STORAGE_KEY,
  type SidebarPanelState,
  getBrowserLocalStorage,
  getSidebarPreferenceScope,
  readStoredPanelState,
  resolveNavSidebarCollapsed,
  writeStoredPanelState,
} from "../utils/sidebarLayout";
import {
  type ChatFontSizePreset,
  DEFAULT_CHAT_FONT_SIZE,
  applyChatFontSizeCssVars,
  readStoredChatFontSize,
  writeStoredChatFontSize,
} from "../utils/chatFontSize";
import {
  readStoredHideAssignedBanner,
  writeStoredHideAssignedBanner,
} from "../utils/assignedReplyBanner";

interface SidebarLayoutContextValue {
  /** Whether the desktop (lg+) left navigation sidebar is collapsed to its icon rail. */
  isNavCollapsed: boolean;
  /** Whether the tablet (md only, 768px-1023px) expanded navigation overlay is open. */
  isTabletNavOpen: boolean;
  /** True at Tailwind `md` and up (>= 768px). */
  isMdUp: boolean;
  /** True at Tailwind `lg` and up (>= 1024px). */
  isLgUp: boolean;
  /** True at Tailwind `xl` and up (>= 1280px). */
  isXlUp: boolean;
  /** Active per-device conversation message font size preset. */
  chatFontSize: ChatFontSizePreset;
  /** Chairman global preference for hiding the "Assigned to ... · Sending as ..." composer notice. */
  hideAssignedReplyBanner: boolean;
  setNavCollapsed: (collapsed: boolean) => void;
  toggleNavCollapsed: () => void;
  setTabletNavOpen: (open: boolean) => void;
  toggleTabletNavOpen: () => void;
  setChatFontSize: (preset: ChatFontSizePreset) => void;
  setHideAssignedReplyBanner: (hidden: boolean) => void;
}

const SidebarLayoutContext = createContext<SidebarLayoutContextValue>({
  isNavCollapsed: false,
  isTabletNavOpen: false,
  isMdUp: true,
  isLgUp: true,
  isXlUp: true,
  chatFontSize: DEFAULT_CHAT_FONT_SIZE,
  hideAssignedReplyBanner: false,
  setNavCollapsed: () => {},
  toggleNavCollapsed: () => {},
  setTabletNavOpen: () => {},
  toggleTabletNavOpen: () => {},
  setChatFontSize: () => {},
  setHideAssignedReplyBanner: () => {},
});

export function useSidebarLayout(): SidebarLayoutContextValue {
  return useContext(SidebarLayoutContext);
}

export function SidebarLayoutProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const isMdUp = useMediaQuery("(min-width: 768px)", true);
  const isLgUp = useMediaQuery("(min-width: 1024px)", true);
  const isXlUp = useMediaQuery("(min-width: 1280px)", true);

  const scope = useMemo(() => getSidebarPreferenceScope(user), [user]);
  const [sessionOverrides, setSessionOverrides] = useState<Record<string, SidebarPanelState>>({});
  const [fontSizeOverrides, setFontSizeOverrides] = useState<Record<string, ChatFontSizePreset>>({});
  const [assignedBannerOverrides, setAssignedBannerOverrides] = useState<Record<string, boolean>>({});
  const [isTabletNavOpen, setIsTabletNavOpen] = useState(false);

  const persistedNavState = useMemo(
    () => readStoredPanelState(getBrowserLocalStorage(), NAV_SIDEBAR_STORAGE_KEY, scope),
    [scope]
  );

  const storedState: SidebarPanelState | null =
    scope && sessionOverrides[scope] ? sessionOverrides[scope] : persistedNavState;

  const isNavCollapsed = resolveNavSidebarCollapsed({
    isOperation: isOperationRole(user?.role),
    storedState,
  });

  const persistedFontSize = useMemo(
    () => readStoredChatFontSize(getBrowserLocalStorage(), scope),
    [scope]
  );

  const chatFontSize: ChatFontSizePreset =
    scope && fontSizeOverrides[scope] ? fontSizeOverrides[scope] : persistedFontSize;

  const persistedHideAssignedBanner = useMemo(
    () => readStoredHideAssignedBanner(getBrowserLocalStorage(), scope),
    [scope]
  );

  const hideAssignedReplyBanner: boolean =
    scope && scope in assignedBannerOverrides
      ? assignedBannerOverrides[scope]
      : persistedHideAssignedBanner;

  // Sync CSS custom properties onto :root whenever the active account or preset changes.
  useEffect(() => {
    applyChatFontSizeCssVars(chatFontSize);
  }, [chatFontSize]);

  const setNavCollapsed = useCallback(
    (collapsed: boolean) => {
      if (!scope) return;
      const nextState: SidebarPanelState = collapsed ? "collapsed" : "expanded";
      writeStoredPanelState(getBrowserLocalStorage(), NAV_SIDEBAR_STORAGE_KEY, scope, nextState);
      setSessionOverrides((prev) =>
        prev[scope] === nextState ? prev : { ...prev, [scope]: nextState }
      );
    },
    [scope]
  );

  const setChatFontSize = useCallback(
    (preset: ChatFontSizePreset) => {
      applyChatFontSizeCssVars(preset);
      if (!scope) return;
      writeStoredChatFontSize(getBrowserLocalStorage(), scope, preset);
      setFontSizeOverrides((prev) =>
        prev[scope] === preset ? prev : { ...prev, [scope]: preset }
      );
    },
    [scope]
  );

  const setHideAssignedReplyBanner = useCallback(
    (hidden: boolean) => {
      if (!scope) return;
      writeStoredHideAssignedBanner(getBrowserLocalStorage(), scope, hidden);
      setAssignedBannerOverrides((prev) =>
        prev[scope] === hidden ? prev : { ...prev, [scope]: hidden }
      );
    },
    [scope]
  );

  const toggleNavCollapsed = useCallback(() => {
    setNavCollapsed(!isNavCollapsed);
  }, [isNavCollapsed, setNavCollapsed]);

  const toggleTabletNavOpen = useCallback(() => {
    setIsTabletNavOpen((prev) => !prev);
  }, []);

  const value = useMemo<SidebarLayoutContextValue>(
    () => ({
      isNavCollapsed,
      isTabletNavOpen,
      isMdUp,
      isLgUp,
      isXlUp,
      chatFontSize,
      hideAssignedReplyBanner,
      setNavCollapsed,
      toggleNavCollapsed,
      setTabletNavOpen: setIsTabletNavOpen,
      toggleTabletNavOpen,
      setChatFontSize,
      setHideAssignedReplyBanner,
    }),
    [
      isNavCollapsed,
      isTabletNavOpen,
      isMdUp,
      isLgUp,
      isXlUp,
      chatFontSize,
      hideAssignedReplyBanner,
      setNavCollapsed,
      toggleNavCollapsed,
      toggleTabletNavOpen,
      setChatFontSize,
      setHideAssignedReplyBanner,
    ]
  );

  return (
    <SidebarLayoutContext.Provider value={value}>
      {children}
    </SidebarLayoutContext.Provider>
  );
}
