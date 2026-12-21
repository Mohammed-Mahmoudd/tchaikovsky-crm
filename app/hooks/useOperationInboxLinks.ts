"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";
import type {
  OperationChatSummaryEntry,
  OperationConversationPanelResponse,
  OperationInstructorRoster,
  OperationStudentFullHistory,
  OperationSummaryMapResponse,
} from "../utils/operationInstructorSidebar";

const SUMMARY_CACHE_TTL_MS = 60_000;
const ROSTER_CACHE_TTL_MS = 60_000;
const PANEL_CACHE_TTL_MS = 60_000;
const HISTORY_CACHE_TTL_MS = 60_000;

interface CachedSummaryState {
  configured: boolean;
  builtAt: number | null;
  items: Record<string, OperationChatSummaryEntry>;
  fetchedAt: number;
}

interface CachedRosterEntry {
  data: OperationInstructorRoster;
  fetchedAt: number;
}

interface CachedPanelEntry {
  data: OperationConversationPanelResponse;
  fetchedAt: number;
}

interface CachedHistoryEntry {
  data: OperationStudentFullHistory;
  fetchedAt: number;
}

export type InstructorRosterLoadState =
  | { status: "idle" }
  | { status: "loading"; data: OperationInstructorRoster | null }
  | { status: "error"; error: string; data: OperationInstructorRoster | null }
  | { status: "success"; data: OperationInstructorRoster };

export type ConversationPanelLoadState =
  | { status: "idle" }
  | { status: "loading"; data: OperationConversationPanelResponse | null }
  | { status: "error"; error: string; data: OperationConversationPanelResponse | null }
  | { status: "success"; data: OperationConversationPanelResponse };

export type StudentHistoryLoadState =
  | { status: "idle" }
  | { status: "loading"; data: OperationStudentFullHistory | null }
  | { status: "error"; error: string; data: OperationStudentFullHistory | null }
  | { status: "success"; data: OperationStudentFullHistory };

let moduleSummaryCache: CachedSummaryState | null = null;
const moduleRosterCache = new Map<string, CachedRosterEntry>();
const inFlightRosterRequests = new Map<string, Promise<OperationInstructorRoster | null>>();
const modulePanelCache = new Map<string, CachedPanelEntry>();
const inFlightPanelRequests = new Map<string, Promise<OperationConversationPanelResponse | null>>();
const moduleHistoryCache = new Map<string, CachedHistoryEntry>();
const inFlightHistoryRequests = new Map<string, Promise<OperationStudentFullHistory | null>>();

export function clearOperationInboxLinksCache(): void {
  moduleSummaryCache = null;
  moduleRosterCache.clear();
  inFlightRosterRequests.clear();
  modulePanelCache.clear();
  inFlightPanelRequests.clear();
  moduleHistoryCache.clear();
  inFlightHistoryRequests.clear();
}

/**
 * Loads the RAM-backed Operation Inbox School App link summary map once on mount,
 * keeps it fresh via SSE custom events, and serves per-instructor assigned student
 * rosters with instant client caching and hover prefetching.
 */
export function useOperationInboxLinks({ enabled }: { enabled: boolean }) {
  const { authFetch, token } = useAuth();

  const [summaryMap, setSummaryMap] = useState<Record<string, OperationChatSummaryEntry>>(
    () => moduleSummaryCache?.items ?? {}
  );
  const [configured, setConfigured] = useState<boolean>(
    () => moduleSummaryCache?.configured ?? false
  );
  const [rosterStates, setRosterStates] = useState<Record<string, InstructorRosterLoadState>>({});
  const [panelStates, setPanelStates] = useState<Record<string, ConversationPanelLoadState>>({});
  const [historyStates, setHistoryStates] = useState<Record<string, StudentHistoryLoadState>>({});

  const loadedRosterIdsRef = useRef<Set<string>>(new Set());
  const loadedPanelIdsRef = useRef<Set<string>>(new Set());
  const loadedHistoryIdsRef = useRef<Set<string>>(new Set());

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchSummaryMap = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (!enabled || !token) return;
      const now = Date.now();
      if (!force && moduleSummaryCache && now - moduleSummaryCache.fetchedAt < SUMMARY_CACHE_TTL_MS) {
        setSummaryMap(moduleSummaryCache.items);
        setConfigured(moduleSummaryCache.configured);
        return;
      }

      try {
        const res = await fetchWithApiFallback(authFetch, "/operation-links/summary-map", {
          cache: "no-store",
        });
        if (!res || !res.ok) return;
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: OperationSummaryMapResponse;
        } | null;
        if (!json?.success || !json.data) return;

        const nextCache: CachedSummaryState = {
          configured: Boolean(json.data.configured),
          builtAt: json.data.builtAt ?? null,
          items: json.data.items || {},
          fetchedAt: Date.now(),
        };
        moduleSummaryCache = nextCache;
        if (mountedRef.current) {
          setSummaryMap(nextCache.items);
          setConfigured(nextCache.configured);
        }
      } catch {
        // Non-fatal: Operation Inbox continues working normally without School App metadata
      }
    },
    [authFetch, enabled, token]
  );

  const loadInstructorRoster = useCallback(
    async (
      instructorId: string,
      { force = false, silent = false }: { force?: boolean; silent?: boolean } = {}
    ): Promise<OperationInstructorRoster | null> => {
      if (!enabled || !token || !instructorId) return null;

      const cached = moduleRosterCache.get(instructorId);
      const isFresh = Boolean(cached && Date.now() - cached.fetchedAt < ROSTER_CACHE_TTL_MS);

      if (!force && isFresh && cached) {
        if (!silent && mountedRef.current) {
          setRosterStates((prev) => {
            const current = prev[instructorId];
            if (current?.status === "success" && current.data === cached.data) return prev;
            return { ...prev, [instructorId]: { status: "success", data: cached.data } };
          });
        }
        return cached.data;
      }

      if (!silent && mountedRef.current) {
        setRosterStates((prev) => ({
          ...prev,
          [instructorId]: { status: "loading", data: cached?.data ?? null },
        }));
      }

      const existingPromise = !force ? inFlightRosterRequests.get(instructorId) : null;
      if (existingPromise) {
        return existingPromise;
      }

      const reqPromise = (async (): Promise<OperationInstructorRoster | null> => {
        try {
          const res = await fetchWithApiFallback(
            authFetch,
            `/operation-links/instructors/${encodeURIComponent(instructorId)}/students`,
            { cache: "no-store" }
          );
          if (!res) {
            throw new Error("Could not reach the CRM server.");
          }
          const json = (await res.json().catch(() => null)) as {
            success?: boolean;
            data?: OperationInstructorRoster;
            error?: string;
          } | null;

          if (!res.ok || !json?.success || !json.data) {
            throw new Error(json?.error || "Could not load assigned students.");
          }

          const rosterData = json.data;
          loadedRosterIdsRef.current.add(instructorId);
          moduleRosterCache.set(instructorId, { data: rosterData, fetchedAt: Date.now() });
          if (mountedRef.current) {
            setRosterStates((prev) => ({
              ...prev,
              [instructorId]: { status: "success", data: rosterData },
            }));
          }
          return rosterData;
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : "Could not load assigned students.";
          if (!silent && mountedRef.current) {
            setRosterStates((prev) => ({
              ...prev,
              [instructorId]: {
                status: "error",
                error: message,
                data: cached?.data ?? null,
              },
            }));
          }
          return null;
        } finally {
          inFlightRosterRequests.delete(instructorId);
        }
      })();

      inFlightRosterRequests.set(instructorId, reqPromise);
      return reqPromise;
    },
    [authFetch, enabled, token]
  );

  const prefetchInstructorRoster = useCallback(
    (instructorId: string) => {
      if (!enabled || !token || !instructorId) return;
      void loadInstructorRoster(instructorId, { force: false, silent: true });
    },
    [enabled, loadInstructorRoster, token]
  );

  const loadConversationPanel = useCallback(
    async (
      conversationId: string,
      { force = false, silent = false }: { force?: boolean; silent?: boolean } = {}
    ): Promise<OperationConversationPanelResponse | null> => {
      if (!enabled || !token || !conversationId) return null;

      const cached = modulePanelCache.get(conversationId);
      const isFresh = Boolean(cached && Date.now() - cached.fetchedAt < PANEL_CACHE_TTL_MS);

      if (!force && isFresh && cached) {
        if (!silent && mountedRef.current) {
          setPanelStates((prev) => {
            const current = prev[conversationId];
            if (current?.status === "success" && current.data === cached.data) return prev;
            return { ...prev, [conversationId]: { status: "success", data: cached.data } };
          });
        }
        return cached.data;
      }

      if (!silent && mountedRef.current) {
        setPanelStates((prev) => ({
          ...prev,
          [conversationId]: { status: "loading", data: cached?.data ?? null },
        }));
      }

      const existingPromise = !force ? inFlightPanelRequests.get(conversationId) : null;
      if (existingPromise) {
        return existingPromise;
      }

      const reqPromise = (async (): Promise<OperationConversationPanelResponse | null> => {
        try {
          const res = await fetchWithApiFallback(
            authFetch,
            `/operation-links/conversations/${encodeURIComponent(conversationId)}/panel`,
            { cache: "no-store" }
          );
          if (!res) {
            throw new Error("Could not reach the CRM server.");
          }
          const json = (await res.json().catch(() => null)) as {
            success?: boolean;
            data?: OperationConversationPanelResponse;
            error?: string;
          } | null;

          if (!res.ok || !json?.success || !json.data) {
            throw new Error(json?.error || "Could not load student package status.");
          }

          const panelData = json.data;
          loadedPanelIdsRef.current.add(conversationId);
          modulePanelCache.set(conversationId, { data: panelData, fetchedAt: Date.now() });
          if (mountedRef.current) {
            setPanelStates((prev) => ({
              ...prev,
              [conversationId]: { status: "success", data: panelData },
            }));
          }
          return panelData;
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : "Could not load student package status.";
          if (!silent && mountedRef.current) {
            setPanelStates((prev) => ({
              ...prev,
              [conversationId]: {
                status: "error",
                error: message,
                data: cached?.data ?? null,
              },
            }));
          }
          return null;
        } finally {
          inFlightPanelRequests.delete(conversationId);
        }
      })();

      inFlightPanelRequests.set(conversationId, reqPromise);
      return reqPromise;
    },
    [authFetch, enabled, token]
  );

  const prefetchConversationPanel = useCallback(
    (conversationId: string) => {
      if (!enabled || !token || !conversationId) return;
      void loadConversationPanel(conversationId, { force: false, silent: true });
    },
    [enabled, loadConversationPanel, token]
  );

  const loadStudentHistory = useCallback(
    async (
      studentId: string,
      { force = false }: { force?: boolean } = {}
    ): Promise<OperationStudentFullHistory | null> => {
      if (!enabled || !token || !studentId) return null;

      const cached = moduleHistoryCache.get(studentId);
      const isFresh = Boolean(cached && Date.now() - cached.fetchedAt < HISTORY_CACHE_TTL_MS);

      if (!force && isFresh && cached) {
        if (mountedRef.current) {
          setHistoryStates((prev) => {
            const current = prev[studentId];
            if (current?.status === "success" && current.data === cached.data) return prev;
            return { ...prev, [studentId]: { status: "success", data: cached.data } };
          });
        }
        return cached.data;
      }

      if (mountedRef.current) {
        setHistoryStates((prev) => ({
          ...prev,
          [studentId]: { status: "loading", data: cached?.data ?? null },
        }));
      }

      const existingPromise = !force ? inFlightHistoryRequests.get(studentId) : null;
      if (existingPromise) {
        return existingPromise;
      }

      const reqPromise = (async (): Promise<OperationStudentFullHistory | null> => {
        try {
          const res = await fetchWithApiFallback(
            authFetch,
            `/operation-links/students/${encodeURIComponent(studentId)}/history`,
            { cache: "no-store" }
          );
          if (!res) {
            throw new Error("Could not reach the CRM server.");
          }
          const json = (await res.json().catch(() => null)) as {
            success?: boolean;
            data?: OperationStudentFullHistory;
            error?: string;
          } | null;

          if (!res.ok || !json?.success || !json.data) {
            throw new Error(json?.error || "Could not load student session history.");
          }

          const historyData = json.data;
          loadedHistoryIdsRef.current.add(studentId);
          moduleHistoryCache.set(studentId, { data: historyData, fetchedAt: Date.now() });
          if (mountedRef.current) {
            setHistoryStates((prev) => ({
              ...prev,
              [studentId]: { status: "success", data: historyData },
            }));
          }
          return historyData;
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : "Could not load student session history.";
          if (mountedRef.current) {
            setHistoryStates((prev) => ({
              ...prev,
              [studentId]: {
                status: "error",
                error: message,
                data: cached?.data ?? null,
              },
            }));
          }
          return null;
        } finally {
          inFlightHistoryRequests.delete(studentId);
        }
      })();

      inFlightHistoryRequests.set(studentId, reqPromise);
      return reqPromise;
    },
    [authFetch, enabled, token]
  );

  // Fetch summary map on mount and stay synced on SSE broadcasts
  useEffect(() => {
    if (!enabled || !token) return;
    queueMicrotask(() => {
      void fetchSummaryMap({ force: false });
    });

    if (typeof window === "undefined") return;

    const handleRealtimeRefresh = () => {
      moduleSummaryCache = null;
      moduleRosterCache.clear();
      modulePanelCache.clear();
      moduleHistoryCache.clear();
      void fetchSummaryMap({ force: true });
      for (const convId of loadedPanelIdsRef.current) {
        void loadConversationPanel(convId, { force: true, silent: true });
      }
      for (const instId of loadedRosterIdsRef.current) {
        void loadInstructorRoster(instId, { force: true, silent: true });
      }
      for (const studentId of loadedHistoryIdsRef.current) {
        void loadStudentHistory(studentId, { force: true });
      }
    };

    window.addEventListener("crm:operation-links-updated", handleRealtimeRefresh);
    window.addEventListener("crm:operation-progress-updated", handleRealtimeRefresh);
    window.addEventListener("crm:payment-verifications-updated", handleRealtimeRefresh);
    return () => {
      window.removeEventListener("crm:operation-links-updated", handleRealtimeRefresh);
      window.removeEventListener("crm:operation-progress-updated", handleRealtimeRefresh);
      window.removeEventListener("crm:payment-verifications-updated", handleRealtimeRefresh);
    };
  }, [
    enabled,
    fetchSummaryMap,
    loadConversationPanel,
    loadInstructorRoster,
    loadStudentHistory,
    token,
  ]);

  const getInstructorRosterState = useCallback(
    (instructorId: string | null | undefined): InstructorRosterLoadState => {
      if (!instructorId) return { status: "idle" };
      const state = rosterStates[instructorId];
      if (state) return state;
      const cached = moduleRosterCache.get(instructorId);
      if (cached) return { status: "success", data: cached.data };
      return { status: "idle" };
    },
    [rosterStates]
  );

  const getConversationPanelState = useCallback(
    (conversationId: string | null | undefined): ConversationPanelLoadState => {
      if (!conversationId) return { status: "idle" };
      const state = panelStates[conversationId];
      if (state) return state;
      const cached = modulePanelCache.get(conversationId);
      if (cached) return { status: "success", data: cached.data };
      return { status: "idle" };
    },
    [panelStates]
  );

  const getStudentHistoryState = useCallback(
    (studentId: string | null | undefined): StudentHistoryLoadState => {
      if (!studentId) return { status: "idle" };
      const state = historyStates[studentId];
      if (state) return state;
      const cached = moduleHistoryCache.get(studentId);
      if (cached) return { status: "success", data: cached.data };
      return { status: "idle" };
    },
    [historyStates]
  );

  return {
    summaryMap,
    configured,
    loadInstructorRoster,
    prefetchInstructorRoster,
    getInstructorRosterState,
    loadConversationPanel,
    prefetchConversationPanel,
    getConversationPanelState,
    loadStudentHistory,
    getStudentHistoryState,
    refreshSummaryMap: () => fetchSummaryMap({ force: true }),
  };
}
