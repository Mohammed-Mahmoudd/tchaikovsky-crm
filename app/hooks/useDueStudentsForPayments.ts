"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";
import type {
  DueStudentPaymentRow,
  DueStudentsSnapshotResponse,
} from "../utils/paymentVerifications";

const DUE_CACHE_TTL_MS = 2 * 60 * 1000;
const DUE_FRESH_WINDOW_MS = 20_000;
const DUE_STORAGE_KEY = "crm_due_students_payments_v1";

interface DueCacheEntry {
  data: DueStudentsSnapshotResponse;
  fetchedAt: number;
}

const EMPTY_DUE_SNAPSHOT: DueStudentsSnapshotResponse = {
  configured: false,
  builtAt: null,
  overdueCount: 0,
  renewalDueCount: 0,
  totalUnpaidSessions: 0,
  estimatedAtRiskSar: 0,
  items: [],
};

let sharedDueCache: DueCacheEntry | null = null;
let inFlightDueFetch: Promise<DueStudentsSnapshotResponse | null> | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const l of listeners) l();
}

function readPersistedDue(): DueCacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DUE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DueCacheEntry | null;
    if (!parsed?.data || typeof parsed.fetchedAt !== "number") return null;
    if (Date.now() - parsed.fetchedAt > DUE_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persistDue(entry: DueCacheEntry) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DUE_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage errors
  }
}

export async function prefetchDueStudentsForPayments(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>,
  { force = false }: { force?: boolean } = {}
): Promise<DueStudentsSnapshotResponse | null> {
  if (!sharedDueCache) {
    sharedDueCache = readPersistedDue();
  }
  if (
    !force &&
    sharedDueCache &&
    Date.now() - sharedDueCache.fetchedAt < DUE_FRESH_WINDOW_MS
  ) {
    return sharedDueCache.data;
  }

  if (inFlightDueFetch) return inFlightDueFetch;

  inFlightDueFetch = (async () => {
    try {
      const res = await fetchWithApiFallback(
        authFetch,
        "/payment-verifications/due-students",
        { cache: "no-store" }
      );
      if (!res || !res.ok) return null;
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: DueStudentsSnapshotResponse;
      } | null;
      if (!json?.success || !json.data) return null;
      const entry: DueCacheEntry = { data: json.data, fetchedAt: Date.now() };
      sharedDueCache = entry;
      persistDue(entry);
      emitChange();
      return entry.data;
    } catch {
      return null;
    } finally {
      inFlightDueFetch = null;
    }
  })();

  return inFlightDueFetch;
}

/**
 * Loads the RAM-backed read-only list of Overdue & Renewal due students for `/payments`
 * with instant local SWR hydration and live SSE updates. Degrades silently if the route
 * is not deployed yet.
 */
export function useDueStudentsForPayments({ enabled }: { enabled: boolean }) {
  const { authFetch, token } = useAuth();
  const [version, setVersion] = useState(0);
  const [loadedOnce, setLoadedOnce] = useState(() => Boolean(sharedDueCache));
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const onChange = () => {
      if (mountedRef.current) setVersion((v) => v + 1);
    };
    listeners.add(onChange);
    return () => {
      mountedRef.current = false;
      listeners.delete(onChange);
    };
  }, []);

  const refresh = useCallback(
    async ({ force = true }: { force?: boolean } = {}) => {
      if (!enabled || !token) return;
      await prefetchDueStudentsForPayments(authFetch, { force });
      if (mountedRef.current) setLoadedOnce(true);
    },
    [authFetch, enabled, token]
  );

  useEffect(() => {
    if (!enabled || !token) return;
    queueMicrotask(() => {
      void refresh({ force: false });
    });

    if (typeof window === "undefined") return;
    const onProgressOrPayment = () => {
      void prefetchDueStudentsForPayments(authFetch, { force: true });
    };
    window.addEventListener("crm:operation-progress-updated", onProgressOrPayment);
    window.addEventListener("crm:payment-verifications-updated", onProgressOrPayment);
    return () => {
      window.removeEventListener("crm:operation-progress-updated", onProgressOrPayment);
      window.removeEventListener("crm:payment-verifications-updated", onProgressOrPayment);
    };
  }, [authFetch, enabled, refresh, token]);

  void version;
  const snapshot: DueStudentsSnapshotResponse =
    enabled && token && sharedDueCache ? sharedDueCache.data : EMPTY_DUE_SNAPSHOT;
  const items: ReadonlyArray<DueStudentPaymentRow> = snapshot.items;

  return {
    snapshot,
    items,
    loading: enabled && Boolean(token) && !loadedOnce && !sharedDueCache,
    refresh,
  };
}
