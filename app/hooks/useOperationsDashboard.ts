"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";

export interface OperationsDashboardMonthOption {
  key: string;
  label: string;
}

export interface OperationsDashboardInstructorOption {
  id: string;
  name: string;
  campus: string;
  studentCount: number;
}

export interface OperationsDashboardCampusRow {
  campus: string;
  totalStudents: number;
  activeStudents: number;
  renewalDueStudents: number;
  overdueStudents: number;
  frozenOrPaused: number;
  unpaidSessions: number;
  inPersonSessions: number;
  practiceSessions: number;
  theorySessions: number;
  totalSessions: number;
  waitingReplyChats: number;
}

export interface OperationsDashboardBranchRow {
  branch: string;
  campus: string;
  totalStudents: number;
  activeStudents: number;
  renewalDueStudents: number;
  overdueStudents: number;
  frozenOrPaused: number;
  totalSessions: number;
}

export interface OperationsDashboardInstrumentRow {
  instrument: string;
  totalStudents: number;
  activeStudents: number;
  dueOrOverdue: number;
  sharePct: number;
}

export interface OperationsDashboardMemberRow {
  memberId: string;
  memberName: string;
  openTasks: number;
  overdueTasks: number;
  doneInMonth: number;
  waitingReplyChats: number;
}

export interface OperationsDashboardWaitingChat {
  conversationId: string;
  name: string;
  isGroup: boolean;
  entityType: string;
  campus: string;
  agent: string;
  unreadCount: number;
  lastMessageTime: number | null;
  lastMessage: string;
}

export interface OperationsDashboardInstructorLoadRow {
  instructorId: string;
  fullName: string;
  campus: string;
  instruments: string[];
  totalStudents: number;
  activeStudents: number;
  dueOrOverdueCount: number;
  sessionsInMonth: number;
}

export interface OperationsDashboardTrendPoint {
  monthKey: string;
  label: string;
  fullLabel: string;
  in_person: number;
  practice: number;
  theory: number;
  total: number;
}

export interface OperationsDashboardData {
  configured: boolean;
  progressBuiltAt: number | null;
  filters: {
    campus: string;
    instructorId: string;
    month: string;
    monthLabel: string;
  };
  availableCampuses: string[];
  availableInstructors: OperationsDashboardInstructorOption[];
  availableMonths: OperationsDashboardMonthOption[];
  students: {
    total: number;
    active: number;
    renewalDue: number;
    overdue: number;
    frozen: number;
    paused: number;
    noSessions: number;
    totalUnpaidSessions: number;
    linkedToWhatsApp: number;
  };
  activeInstructorsCount: number;
  sessions: {
    in_person: number;
    practice: number;
    theory: number;
    total: number;
    previousMonthTotal: number;
  };
  monthlySessionTrend?: OperationsDashboardTrendPoint[];
  tasks: {
    open: number;
    overdue: number;
    doneInMonth: number;
    todo: number;
    inProgress: number;
  };
  waitingReplyCount: number;
  waitingReplyChats: OperationsDashboardWaitingChat[];
  byCampus: OperationsDashboardCampusRow[];
  byBranch: OperationsDashboardBranchRow[];
  byInstrument: OperationsDashboardInstrumentRow[];
  tasksPerMember: OperationsDashboardMemberRow[];
  instructors: OperationsDashboardInstructorLoadRow[];
  generatedAt: number;
}

interface CacheEntry {
  data: OperationsDashboardData;
  fetchedAt: number;
}

const STORAGE_PREFIX = "crm_ops_dashboard_v1:";
const STORAGE_TTL_MS = 5 * 60 * 1000;
const FRESH_WINDOW_MS = 15_000;

const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<OperationsDashboardData | null>>();

function buildCacheKey(userId: string, campus: string, instructorId: string, month: string): string {
  return `${userId}|${campus || "all"}|${instructorId || "all"}|${month || "current"}`;
}

function readPersistedEntry(cacheKey: string): CacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry | null;
    if (!parsed?.data || typeof parsed.fetchedAt !== "number") return null;
    if (Date.now() - parsed.fetchedAt > STORAGE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persistEntry(cacheKey: string, entry: CacheEntry) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${cacheKey}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

export async function prefetchOperationsDashboard(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>,
  userId: string,
  {
    campus = "all",
    instructorId = "all",
    month = "",
    force = false,
  }: { campus?: string; instructorId?: string; month?: string; force?: boolean } = {}
): Promise<OperationsDashboardData | null> {
  if (!userId) return null;
  const cacheKey = buildCacheKey(userId, campus, instructorId, month);

  let mem = memoryCache.get(cacheKey);
  if (!mem) {
    const persisted = readPersistedEntry(cacheKey);
    if (persisted) {
      memoryCache.set(cacheKey, persisted);
      mem = persisted;
    }
  }
  if (!force && mem && Date.now() - mem.fetchedAt < FRESH_WINDOW_MS) {
    return mem.data;
  }

  const existing = !force ? inFlightRequests.get(cacheKey) : null;
  if (existing) return existing;

  const params = new URLSearchParams();
  if (campus && campus !== "all") params.set("campus", campus);
  if (instructorId && instructorId !== "all") params.set("instructorId", instructorId);
  if (month) params.set("month", month);
  const qs = params.toString();

  const req = (async () => {
    try {
      const res = await fetchWithApiFallback(
        authFetch,
        `/operations-dashboard${qs ? `?${qs}` : ""}`,
        { cache: "no-store" }
      );
      if (!res) throw new Error("Could not reach the CRM server.");
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: OperationsDashboardData;
        error?: string;
      } | null;
      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error || "Could not load Operations overview.");
      }
      const entry: CacheEntry = { data: json.data, fetchedAt: Date.now() };
      memoryCache.set(cacheKey, entry);
      persistEntry(cacheKey, entry);
      return entry.data;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, req);
  return req;
}

export function useOperationsDashboard({
  enabled,
  campus = "all",
  instructorId = "all",
  month = "",
}: {
  enabled: boolean;
  campus?: string;
  instructorId?: string;
  month?: string;
}) {
  const { authFetch, token, user } = useAuth();
  const userId = user?.id ? String(user.id) : "";
  const cacheKey = buildCacheKey(userId, campus, instructorId, month);

  const [state, setState] = useState<{
    cacheKey: string;
    data: OperationsDashboardData | null;
    loading: boolean;
    error: string | null;
  }>(() => {
    const mem = userId ? memoryCache.get(cacheKey) ?? readPersistedEntry(cacheKey) : null;
    if (mem && userId) memoryCache.set(cacheKey, mem);
    return {
      cacheKey: mem ? cacheKey : "",
      data: mem ? mem.data : null,
      loading: !mem,
      error: null,
    };
  });

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(
    async ({ force = false, silent = false }: { force?: boolean; silent?: boolean } = {}) => {
      if (!enabled || !token || !userId) return;

      const cached = memoryCache.get(cacheKey) ?? readPersistedEntry(cacheKey);
      if (cached) {
        memoryCache.set(cacheKey, cached);
        if (mountedRef.current) {
          setState({
            cacheKey,
            data: cached.data,
            loading: false,
            error: null,
          });
        }
        if (!force && Date.now() - cached.fetchedAt < FRESH_WINDOW_MS) {
          return;
        }
      } else if (!silent && mountedRef.current) {
        // Keep previous data visible while switching filters so there is zero white flash
        setState((prev) => ({
          cacheKey,
          data: prev.data,
          loading: true,
          error: null,
        }));
      }

      try {
        const data = await prefetchOperationsDashboard(authFetch, userId, {
          campus,
          instructorId,
          month,
          force,
        });
        if (mountedRef.current && data) {
          setState({
            cacheKey,
            data,
            loading: false,
            error: null,
          });
        }
      } catch (err: unknown) {
        if (mountedRef.current) {
          const msg = err instanceof Error ? err.message : "Could not load Operations overview.";
          setState((prev) => ({
            cacheKey,
            data: prev.data,
            loading: false,
            error: prev.data ? null : msg,
          }));
        }
      }
    },
    [authFetch, cacheKey, campus, enabled, instructorId, month, token, userId]
  );

  useEffect(() => {
    if (!enabled || !token || !userId) return;
    queueMicrotask(() => {
      void load({ force: false, silent: false });
    });

    if (typeof window === "undefined") return;
    const handleRealtime = () => {
      memoryCache.clear();
      void load({ force: true, silent: true });
    };
    window.addEventListener("crm:operation-progress-updated", handleRealtime);
    window.addEventListener("crm:operation-links-updated", handleRealtime);
    window.addEventListener("crm:operation-tasks-updated", handleRealtime);
    window.addEventListener("crm:payment-verifications-updated", handleRealtime);
    return () => {
      window.removeEventListener("crm:operation-progress-updated", handleRealtime);
      window.removeEventListener("crm:operation-links-updated", handleRealtime);
      window.removeEventListener("crm:operation-tasks-updated", handleRealtime);
      window.removeEventListener("crm:payment-verifications-updated", handleRealtime);
    };
  }, [enabled, load, token, userId]);

  return {
    data: enabled && token ? state.data : null,
    loading: enabled && token ? state.loading && !state.data : false,
    refreshing: enabled && token ? state.loading && Boolean(state.data) : false,
    error: enabled && token ? state.error : null,
    refresh: () => load({ force: true, silent: false }),
  };
}
