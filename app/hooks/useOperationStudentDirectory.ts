"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../components/AuthProvider";
import { useCRM } from "../context/CRMContext";
import { useOperationInboxLinks } from "./useOperationInboxLinks";
import { fetchWithApiFallback } from "../utils/apiBase";
import {
  type DirectoryStudentSnapshot,
  type StudentPickerOption,
  buildStudentPickerOptions,
} from "../utils/operationTasks";

const DIRECTORY_CACHE_TTL_MS = 5 * 60 * 1000;
const DIRECTORY_STORAGE_KEY = "crm_operation_student_directory_v1";

interface DirectoryCacheEntry {
  students: DirectoryStudentSnapshot[];
  fetchedAt: number;
}

let moduleDirectoryCache: DirectoryCacheEntry | null = null;
let inFlightDirectoryRequest: Promise<DirectoryStudentSnapshot[] | null> | null = null;

function readPersistedDirectory(): DirectoryCacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DIRECTORY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DirectoryCacheEntry | null;
    if (!parsed || !Array.isArray(parsed.students) || typeof parsed.fetchedAt !== "number") {
      return null;
    }
    if (Date.now() - parsed.fetchedAt > DIRECTORY_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persistDirectory(entry: DirectoryCacheEntry) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DIRECTORY_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage errors
  }
}

export async function prefetchOperationStudentDirectory(
  authFetch: (url: string, init?: RequestInit) => Promise<Response>
): Promise<DirectoryStudentSnapshot[] | null> {
  if (!moduleDirectoryCache) {
    moduleDirectoryCache = readPersistedDirectory();
  }
  if (
    moduleDirectoryCache &&
    Date.now() - moduleDirectoryCache.fetchedAt < DIRECTORY_CACHE_TTL_MS
  ) {
    return moduleDirectoryCache.students;
  }

  if (!inFlightDirectoryRequest) {
    inFlightDirectoryRequest = (async () => {
      try {
        const res = await fetchWithApiFallback(
          authFetch,
          "/operation-links/directory?type=student&approvedOnly=true&limit=500",
          { cache: "no-store" }
        );
        if (!res || !res.ok) return null;
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          data?: { students?: DirectoryStudentSnapshot[] };
        } | null;
        if (!json?.success || !Array.isArray(json.data?.students)) return null;
        const nextEntry: DirectoryCacheEntry = {
          students: json.data.students,
          fetchedAt: Date.now(),
        };
        moduleDirectoryCache = nextEntry;
        persistDirectory(nextEntry);
        return nextEntry.students;
      } catch {
        return null;
      } finally {
        inFlightDirectoryRequest = null;
      }
    })();
  }

  return inFlightDirectoryRequest;
}

/**
 * Loads the approved School App student list once (cached in RAM + localStorage for 5 min)
 * and merges it with CRM Operation Inbox conversations & live status summaries so Task modals
 * offer instant 0 ms student search + 1-click chat/campus auto-linking.
 */
export function useOperationStudentDirectory({ enabled }: { enabled: boolean }) {
  const { authFetch, token } = useAuth();
  const { operationConversations } = useCRM();
  const { summaryMap } = useOperationInboxLinks({ enabled });

  const [directoryState, setDirectoryState] = useState<{
    students: DirectoryStudentSnapshot[];
    loaded: boolean;
  }>(() => ({
    students: moduleDirectoryCache?.students ?? [],
    loaded: Boolean(moduleDirectoryCache),
  }));

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || !token) return;

    let cancelled = false;
    const load = async () => {
      const fetched = await prefetchOperationStudentDirectory(authFetch);
      if (cancelled || !mountedRef.current) return;
      if (fetched) {
        setDirectoryState({ students: fetched, loaded: true });
      } else {
        setDirectoryState((prev) => ({ ...prev, loaded: true }));
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [authFetch, enabled, token]);

  const students: StudentPickerOption[] = useMemo(
    () =>
      buildStudentPickerOptions({
        directoryStudents: directoryState.students,
        summaryMap,
        operationConversations,
      }),
    [directoryState.students, summaryMap, operationConversations]
  );

  return {
    students,
    loading: enabled && Boolean(token) && !directoryState.loaded && students.length === 0,
  };
}
