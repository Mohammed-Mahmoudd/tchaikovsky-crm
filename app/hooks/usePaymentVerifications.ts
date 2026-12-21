"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";
import {
  type CreatePaymentVerificationInput,
  EMPTY_PAYMENT_SUMMARY,
  type PaymentVerificationRequest,
  type PaymentVerificationSummary,
  type ReviewPaymentVerificationInput,
  summarizePaymentVerifications,
} from "../utils/paymentVerifications";

export interface UsePaymentVerificationsOptions {
  enabled: boolean;
  studentId?: string | null;
  conversationId?: string | null;
}

export interface PaymentActionResult<T = PaymentVerificationRequest> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface SharedPaymentsStore {
  userId: string;
  items: PaymentVerificationRequest[];
  hydrated: boolean;
  fetchedAt: number;
  error: string | null;
}

interface PersistedPaymentsPayload {
  userId: string;
  updatedAt: number;
  items: PaymentVerificationRequest[];
}

const PAYMENTS_STORAGE_KEY = "crm_payment_verifications_snapshot_v1";
const PAYMENTS_STORAGE_TTL_MS = 10 * 60 * 1000;
const PAYMENTS_FRESH_WINDOW_MS = 15_000;

const EMPTY_STORE: SharedPaymentsStore = {
  userId: "",
  items: [],
  hydrated: false,
  fetchedAt: 0,
  error: null,
};

let sharedStore: SharedPaymentsStore = { ...EMPTY_STORE };
let inFlightFetch: Promise<void> | null = null;
const storeListeners = new Set<() => void>();

function emitStoreChange() {
  for (const listener of storeListeners) {
    listener();
  }
}

function broadcastLocalPendingCount(items: ReadonlyArray<PaymentVerificationRequest>) {
  if (typeof window === "undefined") return;
  let pendingCount = 0;
  for (const p of items) {
    if (p.status === "pending") pendingCount += 1;
  }
  window.dispatchEvent(
    new CustomEvent("crm:payment-verifications-local-count", {
      detail: { pendingCount },
    })
  );
}

function readPersistedSnapshot(userId: string): SharedPaymentsStore | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PAYMENTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedPaymentsPayload | null;
    if (
      !parsed ||
      parsed.userId !== userId ||
      !Array.isArray(parsed.items) ||
      typeof parsed.updatedAt !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.updatedAt > PAYMENTS_STORAGE_TTL_MS) return null;
    return {
      userId,
      items: parsed.items,
      hydrated: true,
      fetchedAt: parsed.updatedAt,
      error: null,
    };
  } catch {
    return null;
  }
}

function persistSnapshot(store: SharedPaymentsStore) {
  if (!store.userId || !store.hydrated || typeof window === "undefined") return;
  try {
    const payload: PersistedPaymentsPayload = {
      userId: store.userId,
      updatedAt: store.fetchedAt || Date.now(),
      items: store.items,
    };
    window.localStorage.setItem(PAYMENTS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

function updateSharedStore(
  updater: (prev: SharedPaymentsStore) => SharedPaymentsStore,
  { persist = true, syncBadge = false }: { persist?: boolean; syncBadge?: boolean } = {}
) {
  sharedStore = updater(sharedStore);
  if (persist) persistSnapshot(sharedStore);
  if (syncBadge) broadcastLocalPendingCount(sharedStore.items);
  emitStoreChange();
}

/**
 * Prefetches all payment verification requests into the shared RAM + localStorage cache
 * (deduped so expanding the sidebar or opening `/payments` renders in 0 ms).
 */
export async function prefetchPaymentVerifications(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>,
  userId: string,
  { force = false }: { force?: boolean } = {}
): Promise<void> {
  if (!userId) return;

  if (sharedStore.userId !== userId) {
    const persisted = readPersistedSnapshot(userId);
    sharedStore = persisted ?? { ...EMPTY_STORE, userId };
    emitStoreChange();
  }

  const isFresh =
    sharedStore.hydrated &&
    sharedStore.userId === userId &&
    Date.now() - sharedStore.fetchedAt < PAYMENTS_FRESH_WINDOW_MS;
  if (!force && isFresh) return;

  if (inFlightFetch) return inFlightFetch;

  inFlightFetch = (async () => {
    try {
      const res = await fetchWithApiFallback(authFetch, "/payment-verifications?limit=1000", {
        cache: "no-store",
      });
      if (!res) throw new Error("Could not reach the CRM server.");
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: {
          items?: PaymentVerificationRequest[];
        };
        error?: string;
      } | null;

      if (!res.ok || !json?.success || !json.data) {
        throw new Error(json?.error || "Could not load payment verifications.");
      }

      const nextItems = Array.isArray(json.data.items) ? json.data.items : [];
      updateSharedStore(
        () => ({
          userId,
          items: nextItems,
          hydrated: true,
          fetchedAt: Date.now(),
          error: null,
        }),
        { persist: true, syncBadge: true }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not load payment verifications.";
      updateSharedStore(
        (prev) => ({
          ...prev,
          userId,
          error: prev.hydrated ? null : msg,
        }),
        { persist: false }
      );
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

/**
 * Loads and stays live-synced (via SSE `crm:payment-verifications-updated`) with
 * Operations -> Finance payment verification requests using a shared RAM + localStorage
 * SWR store and zero-latency optimistic Finance review / cancel mutations.
 */
export function usePaymentVerifications({
  enabled,
  studentId = null,
  conversationId = null,
}: UsePaymentVerificationsOptions) {
  const { authFetch, token, user } = useAuth();
  const viewerUserId = user?.id ? String(user.id) : "";

  const [storeVersion, setStoreVersion] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const onStoreChange = () => {
      if (mountedRef.current) setStoreVersion((v) => v + 1);
    };
    storeListeners.add(onStoreChange);
    return () => {
      mountedRef.current = false;
      storeListeners.delete(onStoreChange);
    };
  }, []);

  const refresh = useCallback(
    async ({ force = true }: { force?: boolean } = {}) => {
      if (!enabled || !token || !viewerUserId) return;
      await prefetchPaymentVerifications(authFetch, viewerUserId, { force });
    },
    [authFetch, enabled, token, viewerUserId]
  );

  useEffect(() => {
    if (!enabled || !token || !viewerUserId) return;

    queueMicrotask(() => {
      void prefetchPaymentVerifications(authFetch, viewerUserId, { force: false });
    });

    if (typeof window === "undefined") return;
    const handleRealtime = () => {
      void prefetchPaymentVerifications(authFetch, viewerUserId, { force: true });
    };
    window.addEventListener("crm:payment-verifications-updated", handleRealtime);
    return () => {
      window.removeEventListener("crm:payment-verifications-updated", handleRealtime);
    };
  }, [authFetch, enabled, token, viewerUserId]);

  const activeStore =
    enabled && token && viewerUserId && sharedStore.userId === viewerUserId
      ? sharedStore
      : EMPTY_STORE;

  const items = useMemo(() => {
    void storeVersion;
    if (!enabled || !token) return [];
    if (!studentId && !conversationId) return activeStore.items;
    return activeStore.items.filter((item) => {
      if (studentId && item.studentId === studentId) return true;
      if (
        conversationId &&
        (item.conversationId === conversationId ||
          item.groupConversationId === conversationId ||
          item.directConversationId === conversationId)
      ) {
        return true;
      }
      return false;
    });
  }, [activeStore.items, conversationId, enabled, storeVersion, studentId, token]);

  const summary: PaymentVerificationSummary = useMemo(() => {
    void storeVersion;
    if (!enabled || !token) return EMPTY_PAYMENT_SUMMARY;
    return summarizePaymentVerifications(items);
  }, [enabled, items, storeVersion, token]);

  const createRequest = useCallback(
    async (
      payload: CreatePaymentVerificationInput
    ): Promise<PaymentActionResult<PaymentVerificationRequest>> => {
      if (!token || !viewerUserId) return { ok: false, error: "Not authenticated." };
      try {
        const res = await fetchWithApiFallback(authFetch, "/payment-verifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res) return { ok: false, error: "Could not reach the CRM server." };
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: PaymentVerificationRequest;
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          return {
            ok: false,
            error: json?.error || "Could not send payment request to Finance.",
          };
        }
        const created = json.data;
        updateSharedStore(
          (prev) => ({
            ...prev,
            userId: viewerUserId,
            hydrated: true,
            items: [created, ...prev.items.filter((p) => p.id !== created.id)],
            fetchedAt: Date.now(),
          }),
          { persist: true, syncBadge: true }
        );
        return { ok: true, data: created };
      } catch (err: unknown) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not send payment request to Finance.",
        };
      }
    },
    [authFetch, token, viewerUserId]
  );

  const reviewRequest = useCallback(
    async (
      requestId: string,
      payload: ReviewPaymentVerificationInput
    ): Promise<PaymentActionResult<PaymentVerificationRequest>> => {
      if (!token) return { ok: false, error: "Not authenticated." };

      const prevItems = sharedStore.items;
      const nowIso = new Date().toISOString();
      updateSharedStore(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === requestId
              ? {
                  ...item,
                  status: payload.status,
                  financeReference:
                    payload.financeReference !== undefined
                      ? payload.financeReference
                      : item.financeReference || item.submittedReference,
                  financeNote: payload.financeNote ?? item.financeNote,
                  paidDate:
                    payload.status === "paid"
                      ? payload.paidDate || nowIso
                      : null,
                  reviewedBy: user
                    ? {
                        id: viewerUserId,
                        name: user.name || "Finance",
                        role: user.role || "finance",
                      }
                    : item.reviewedBy,
                  reviewedAt: nowIso,
                }
              : item
          ),
        }),
        { persist: true, syncBadge: true }
      );

      try {
        const res = await fetchWithApiFallback(
          authFetch,
          `/payment-verifications/${encodeURIComponent(requestId)}/review`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        if (!res) throw new Error("Could not reach the CRM server.");
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: PaymentVerificationRequest;
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error || "Could not update payment status.");
        }
        const updated = json.data;
        updateSharedStore(
          (prev) => ({
            ...prev,
            items: prev.items.map((p) => (p.id === updated.id ? updated : p)),
            fetchedAt: Date.now(),
          }),
          { persist: true, syncBadge: true }
        );
        return { ok: true, data: updated };
      } catch (err: unknown) {
        updateSharedStore(
          (prev) => ({ ...prev, items: prevItems }),
          { persist: true, syncBadge: true }
        );
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not update payment status.",
        };
      }
    },
    [authFetch, token, user, viewerUserId]
  );

  const cancelRequest = useCallback(
    async (requestId: string): Promise<PaymentActionResult<{ deletedId: string }>> => {
      if (!token) return { ok: false, error: "Not authenticated." };

      const prevItems = sharedStore.items;
      updateSharedStore(
        (prev) => ({
          ...prev,
          items: prev.items.filter((p) => p.id !== requestId),
        }),
        { persist: true, syncBadge: true }
      );

      try {
        const res = await fetchWithApiFallback(
          authFetch,
          `/payment-verifications/${encodeURIComponent(requestId)}`,
          { method: "DELETE" }
        );
        if (!res) throw new Error("Could not reach the CRM server.");
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: { deletedId: string };
          error?: string;
        } | null;
        if (!res.ok || !json?.success || !json.data) {
          throw new Error(json?.error || "Could not cancel payment request.");
        }
        return { ok: true, data: json.data };
      } catch (err: unknown) {
        updateSharedStore(
          (prev) => ({ ...prev, items: prevItems }),
          { persist: true, syncBadge: true }
        );
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Could not cancel payment request.",
        };
      }
    },
    [authFetch, token]
  );

  const isActive = enabled && Boolean(token) && Boolean(viewerUserId);

  return {
    items,
    summary,
    loading: isActive ? !activeStore.hydrated : false,
    error: isActive ? activeStore.error : null,
    refresh,
    createRequest,
    reviewRequest,
    cancelRequest,
  };
}
