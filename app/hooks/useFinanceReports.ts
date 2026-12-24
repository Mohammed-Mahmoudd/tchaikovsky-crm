"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";

export type FinanceReportPeriod =
  | "this_month"
  | "last_month"
  | "last_3_months"
  | "this_year"
  | "all";

export interface FinanceReportSummary {
  totalCollectedSar: number;
  renewalsPaidSar: number;
  renewalsPaidCount: number;
  admissionsCashSar: number;
  admissionsPaidCount: number;
  admissionsConvertedLeads: number;
  pendingVerificationSar: number;
  pendingVerificationCount: number;
  flaggedSar: number;
  flaggedCount: number;
  receivablesExposureSar: number;
  overdueStudents: number;
  renewalDueStudents: number;
  totalDueStudents: number;
  unpaidSessions: number;
  confirmationRatePct: number | null;
  avgVerificationTurnaroundMs: number | null;
}

export interface FinanceReportTrendPoint {
  monthKey: string;
  label: string;
  fullLabel: string;
  renewalsSar: number;
  renewalsCount: number;
  admissionsSar: number;
  admissionsCount: number;
  totalSar: number;
}

export interface FinanceReportCampusRow {
  campus: string;
  renewalsSar: number;
  renewalsCount: number;
  admissionsSar: number;
  admissionsCount: number;
  totalSar: number;
  pendingSar: number;
  pendingCount: number;
  flaggedSar: number;
  flaggedCount: number;
  dueStudentsCount: number;
  overdueStudentsCount: number;
  exposureSar: number;
}

export interface FinanceReportMethodRow {
  method: string;
  label: string;
  paidSar: number;
  paidCount: number;
  pendingSar: number;
  pendingCount: number;
  flaggedCount: number;
  sharePct: number;
}

export interface FinanceReportAdmissionsCashItem {
  id: string;
  conversationId: string;
  leadName: string;
  campus: string;
  branch: string;
  instrument: string;
  amountSar: number;
  recordedBy: string;
  note: string;
  timestamp: number;
}

export interface FinanceReportData {
  filters: {
    period: string;
    periodLabel: string;
    startMs: number;
    endMs: number;
    campus: string;
  };
  availableCampuses: string[];
  summary: FinanceReportSummary;
  monthlyTrend: FinanceReportTrendPoint[];
  byCampus: FinanceReportCampusRow[];
  byMethod: FinanceReportMethodRow[];
  recentAdmissionsCash: FinanceReportAdmissionsCashItem[];
  generatedAt: number;
}

interface CacheEntry {
  data: FinanceReportData;
  fetchedAt: number;
}

const STORAGE_PREFIX = "crm_finance_report_v1:";
const STORAGE_TTL_MS = 5 * 60 * 1000;
const FRESH_WINDOW_MS = 15_000;

const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<FinanceReportData | null>>();

function buildCacheKey(userId: string, period: FinanceReportPeriod, campus: string): string {
  return `${userId}|${period || "this_month"}|${campus || "all"}`;
}

function readPersistedEntry(cacheKey: string): CacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed?.data || !parsed.fetchedAt) return null;
    if (Date.now() - parsed.fetchedAt > STORAGE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePersistedEntry(cacheKey: string, entry: CacheEntry): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${cacheKey}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearFinanceReportsCache(): void {
  memoryCache.clear();
  inFlightRequests.clear();
}

export async function prefetchFinanceReports(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>,
  userId: string,
  {
    period = "this_month",
    campus = "all",
    force = false,
  }: {
    period?: FinanceReportPeriod;
    campus?: string;
    force?: boolean;
  } = {}
): Promise<FinanceReportData | null> {
  if (!userId) return null;
  const cacheKey = buildCacheKey(userId, period, campus);

  if (!force) {
    const mem = memoryCache.get(cacheKey);
    if (mem && Date.now() - mem.fetchedAt < FRESH_WINDOW_MS) {
      return mem.data;
    }
  }

  const existing = inFlightRequests.get(cacheKey);
  if (existing && !force) return existing;

  const params = new URLSearchParams();
  if (period) params.set("period", period);
  if (campus && campus !== "all") params.set("campus", campus);
  const qs = params.toString() ? `?${params.toString()}` : "";

  const promise = (async () => {
    try {
      const res = await fetchWithApiFallback(authFetch, `/finance-reports${qs}`, {
        cache: "no-store",
      });
      if (!res || !res.ok) return null;
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: FinanceReportData;
      } | null;
      if (!json?.success || !json.data) return null;
      const entry: CacheEntry = { data: json.data, fetchedAt: Date.now() };
      memoryCache.set(cacheKey, entry);
      writePersistedEntry(cacheKey, entry);
      return json.data;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

export function useFinanceReports({
  enabled = true,
  period = "this_month",
  campus = "all",
}: {
  enabled?: boolean;
  period?: FinanceReportPeriod;
  campus?: string;
} = {}) {
  const { user, authFetch } = useAuth();
  const userId = user?.id ? String(user.id) : "";
  const cacheKey = userId ? buildCacheKey(userId, period, campus) : "";

  const [fetched, setFetched] = useState<{ key: string; data: FinanceReportData } | null>(null);
  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const activeKeyRef = useRef<string>(cacheKey);

  const cachedData =
    cacheKey
      ? memoryCache.get(cacheKey)?.data ?? readPersistedEntry(cacheKey)?.data ?? null
      : null;
  const data = fetched && fetched.key === cacheKey ? fetched.data : cachedData;
  const error = errorState && errorState.key === cacheKey ? errorState.message : null;
  const loading = Boolean(enabled && cacheKey && !data && !error);
  const refreshing = Boolean(refreshingKey && refreshingKey === cacheKey && data);

  const runFetch = useCallback(
    async ({ force = false, silent = false } = {}) => {
      if (!enabled || !userId) return;
      const keyAtStart = buildCacheKey(userId, period, campus);
      activeKeyRef.current = keyAtStart;

      const existing = memoryCache.get(keyAtStart) ?? readPersistedEntry(keyAtStart);
      if (existing && !force && Date.now() - existing.fetchedAt < FRESH_WINDOW_MS) {
        return;
      }

      if (!silent && existing) {
        setRefreshingKey(keyAtStart);
      }

      try {
        const params = new URLSearchParams();
        if (period) params.set("period", period);
        if (campus && campus !== "all") params.set("campus", campus);
        const qs = params.toString() ? `?${params.toString()}` : "";

        const res = await fetchWithApiFallback(authFetch, `/finance-reports${qs}`, {
          cache: "no-store",
        });

        if (activeKeyRef.current !== keyAtStart) return;

        if (!res) {
          if (!existing) {
            setErrorState({ key: keyAtStart, message: "Unable to load Finance report." });
          }
          return;
        }
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: FinanceReportData;
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          if (!existing) {
            setErrorState({
              key: keyAtStart,
              message: json?.error || "Unable to load Finance report.",
            });
          }
          return;
        }

        const entry: CacheEntry = { data: json.data, fetchedAt: Date.now() };
        memoryCache.set(keyAtStart, entry);
        writePersistedEntry(keyAtStart, entry);
        setFetched({ key: keyAtStart, data: json.data });
        setErrorState(null);
      } catch {
        if (activeKeyRef.current === keyAtStart && !existing) {
          setErrorState({ key: keyAtStart, message: "Unable to load Finance report." });
        }
      } finally {
        if (activeKeyRef.current === keyAtStart) {
          setRefreshingKey(null);
        }
      }
    },
    [authFetch, campus, enabled, period, userId]
  );

  useEffect(() => {
    if (!enabled || !userId) return;
    let cancelled = false;
    const keyAtStart = buildCacheKey(userId, period, campus);
    activeKeyRef.current = keyAtStart;

    const existing = memoryCache.get(keyAtStart) ?? readPersistedEntry(keyAtStart);
    if (existing && Date.now() - existing.fetchedAt < FRESH_WINDOW_MS) {
      return;
    }

    void prefetchFinanceReports(authFetch, userId, {
      period,
      campus,
      force: false,
    }).then((result) => {
      if (cancelled || activeKeyRef.current !== keyAtStart) return;
      if (result) {
        setFetched({ key: keyAtStart, data: result });
        setErrorState(null);
      } else if (!existing) {
        setErrorState({ key: keyAtStart, message: "Unable to load Finance report." });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authFetch, campus, enabled, period, userId]);

  // Refresh quietly when payments update via SSE
  useEffect(() => {
    if (!enabled || !userId || typeof window === "undefined") return;
    const onPaymentChange = () => {
      void runFetch({ force: true, silent: true });
    };
    window.addEventListener("crm:payment-verifications-updated", onPaymentChange);
    return () => {
      window.removeEventListener("crm:payment-verifications-updated", onPaymentChange);
    };
  }, [enabled, runFetch, userId]);

  const refresh = useCallback(() => runFetch({ force: true }), [runFetch]);

  return { data, loading, refreshing, error, refresh };
}
