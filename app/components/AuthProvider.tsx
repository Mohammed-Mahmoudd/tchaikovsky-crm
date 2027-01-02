"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { clearAllCrmClientCaches } from "../utils/crmCache";
import { clearAgentWorkspaceMemoryCache } from "../utils/agentWorkspaceCache";
import { clearMessageDraftMemoryCache } from "../utils/messageDrafts";
import { areAuthUsersEqual } from "../utils/crmSyncHelpers";
import {
  type ApiRequestInit,
  fetchWithApiFallback,
  isDirectApiBlocked,
  markDirectApiBlocked,
  resolveDirectApiUrl,
  toProxyApiFallbackUrl,
} from "../utils/apiBase";
import { cleanupPushOnLogout } from "../utils/pushNotifications";
import { postPresenceHeartbeat, resetPresenceClientSupportState } from "../utils/presenceClient";
import {
  type LogoutReason,
  mapAuthCodeToLogoutReason,
} from "../utils/authSessionNotice";
import {
  shouldAcceptRefreshedToken,
  shouldCloseSessionOnAuthFailure,
} from "../utils/authTokenRefresh";
import {
  type CanonicalRole,
  type ConfigurableRole,
  type Role,
  type RoleOption,
  type InboxScope,
  type WorkspaceKey,
  type WorkspaceDefinition,
  type PageAccessKey,
  type PageAccessGroup,
  type PageAccessDefinition,
  type RoleAccessPolicySummary,
  type UserAccessSubject,
  ROLE_OPTIONS,
  CONFIGURABLE_ROLES,
  WORKSPACE_DEFINITIONS,
  PAGE_ACCESS_CATALOG,
  CONFIGURABLE_PAGE_KEYS,
  DEFAULT_ROLE_PAGES,
  normalizeRole,
  getRoleDisplayName,
  formatRoleLabel,
  getSystemDefaultPagesForRole,
  resolveEffectivePages,
  getEffectivePagesForUser,
  hasPageAccess,
  getWorkspaceForPath,
  getAccessibleWorkspacesForUser,
  getDefaultRouteForWorkspace,
  isReadOnlyRole,
  canManageTeamRole,
  isDirectorOrChairmanRole,
  isAdmissionRole,
  isOperationRole,
  isFinanceRole,
  canAccessInbox,
  canAccessConversationInboxData,
  isInboxViewOnlyRole,
  canSendChatMessagesRole,
  canDownloadChatRole,
  shouldShowAuditionCardAgentAndBranch,
  canAssignAuditionAgentRole,
  canOpenAuditionChatRole,
  canFilterAuditionsByAgentRole,
  canEditAuditionBranchRole,
  canViewDirectorLeadInfoSidebarRole,
  isAssignableRole,
  isAssignableForInbox,
  canAccessRoute,
  getDefaultRouteForRole,
  getDefaultRouteForUser,
} from "../utils/roles";

export {
  type CanonicalRole,
  type ConfigurableRole,
  type Role,
  type RoleOption,
  type InboxScope,
  type WorkspaceKey,
  type WorkspaceDefinition,
  type PageAccessKey,
  type PageAccessGroup,
  type PageAccessDefinition,
  type RoleAccessPolicySummary,
  type UserAccessSubject,
  type LogoutReason,
  ROLE_OPTIONS,
  CONFIGURABLE_ROLES,
  WORKSPACE_DEFINITIONS,
  PAGE_ACCESS_CATALOG,
  CONFIGURABLE_PAGE_KEYS,
  DEFAULT_ROLE_PAGES,
  normalizeRole,
  getRoleDisplayName,
  formatRoleLabel,
  getSystemDefaultPagesForRole,
  resolveEffectivePages,
  getEffectivePagesForUser,
  hasPageAccess,
  getWorkspaceForPath,
  getAccessibleWorkspacesForUser,
  getDefaultRouteForWorkspace,
  isReadOnlyRole,
  canManageTeamRole,
  isDirectorOrChairmanRole,
  isAdmissionRole,
  isOperationRole,
  isFinanceRole,
  canAccessInbox,
  canAccessConversationInboxData,
  isInboxViewOnlyRole,
  canSendChatMessagesRole,
  canDownloadChatRole,
  shouldShowAuditionCardAgentAndBranch,
  canAssignAuditionAgentRole,
  canOpenAuditionChatRole,
  canFilterAuditionsByAgentRole,
  canEditAuditionBranchRole,
  canViewDirectorLeadInfoSidebarRole,
  isAssignableRole,
  isAssignableForInbox,
  canAccessRoute,
  getDefaultRouteForRole,
  getDefaultRouteForUser,
};

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  branch?: string;
  avatar?: string;
  allowedPages?: PageAccessKey[] | null;
  effectivePages?: PageAccessKey[];
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  roleDisplayName: string;
  isReadOnly: boolean;
  canManageTeam: boolean;
  login: (email: string, password: string) => Promise<string | null>;
  logout: () => void;
  closeSession: (reason?: LogoutReason) => void;
  verifySession: (options?: { force?: boolean; fallbackReason?: LogoutReason }) => Promise<boolean>;
  updateSessionToken: (newToken: string) => void;
  updateCurrentUser: (updates: Partial<AuthUser>) => void;
  authFetch: (url: string, init?: ApiRequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  loading: true,
  roleDisplayName: "Admission Officer",
  isReadOnly: false,
  canManageTeam: false,
  login: async () => "Not ready",
  logout: () => {},
  closeSession: () => {},
  verifySession: async () => false,
  updateSessionToken: () => {},
  updateCurrentUser: () => {},
  authFetch: async (url, init) => fetch(url, init),
});

export function useAuth() {
  return useContext(AuthContext);
}

const TOKEN_KEY = "tchaikovsky-token";
const USER_KEY = "tchaikovsky-user";
const VERIFY_THROTTLE_MS = 5000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const tokenRef = useRef<string | null>(null);
  const loggingOutRef = useRef(false);
  const verifyInFlightRef = useRef<Promise<boolean> | null>(null);
  const lastVerifyAtRef = useRef(0);

  const closeSession = useCallback(
    (reason: LogoutReason = "manual") => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      const activeToken =
        tokenRef.current || (typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null);
      tokenRef.current = null;
      verifyInFlightRef.current = null;

      void cleanupPushOnLogout(activeToken);
      if (activeToken) {
        void postPresenceHeartbeat({
          token: activeToken,
          event: "leave",
          screen: typeof window !== "undefined" ? window.location.pathname : undefined,
          isVisible: false,
          isActive: false,
          idleMs: 0,
          keepalive: true,
        });
      }

      try {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      } catch {}
      clearAllCrmClientCaches();
      clearAgentWorkspaceMemoryCache(null);
      clearMessageDraftMemoryCache();

      setToken(null);
      setUser(null);

      const target =
        reason !== "manual" ? `/login?reason=${encodeURIComponent(reason)}` : "/login";
      router.replace(target);
    },
    [router]
  );

  const logout = useCallback(() => {
    closeSession("manual");
  }, [closeSession]);

  const verifySession = useCallback(
    async (options?: { force?: boolean; fallbackReason?: LogoutReason }): Promise<boolean> => {
      const currentToken =
        tokenRef.current || (typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null);
      if (!currentToken) return false;

      if (verifyInFlightRef.current) {
        return verifyInFlightRef.current;
      }

      const now = Date.now();
      if (!options?.force && now - lastVerifyAtRef.current < VERIFY_THROTTLE_MS) {
        return true;
      }
      lastVerifyAtRef.current = now;

      const run = (async (): Promise<boolean> => {
        try {
          const res = await fetchWithApiFallback(fetch, "/auth/me", {
            headers: { Authorization: `Bearer ${currentToken}` },
            cache: "no-store",
          });
          if (!res) return true;
          const data = await res.json().catch(() => null);

          // Ignore stale responses if the user signed in/out or rotated tokens while /auth/me was in flight
          if (tokenRef.current !== currentToken) {
            return true;
          }

          if (data?.success && data.user) {
            const refreshedToken =
              res.headers.get("X-Refreshed-Token") ||
              (typeof data.refreshedToken === "string" ? data.refreshedToken : "");
            if (
              shouldAcceptRefreshedToken({
                currentToken,
                activeToken: tokenRef.current,
                refreshedToken,
              })
            ) {
              tokenRef.current = refreshedToken;
              try {
                localStorage.setItem(TOKEN_KEY, refreshedToken);
              } catch {}
              setToken(refreshedToken);
            } else {
              setToken((prev) => (prev === currentToken ? prev : currentToken));
              tokenRef.current = currentToken;
            }
            setUser((prev) => {
              const updated: AuthUser = {
                ...data.user,
                avatar: data.user.avatar !== undefined ? data.user.avatar : (prev?.avatar || ""),
              };
              if (areAuthUsersEqual(prev, updated)) {
                return prev;
              }
              try {
                localStorage.setItem(USER_KEY, JSON.stringify(updated));
              } catch {}
              return updated;
            });
            return true;
          }

          if (res.status === 401 || res.status === 403) {
            if (
              shouldCloseSessionOnAuthFailure({
                currentToken,
                activeToken: tokenRef.current,
              })
            ) {
              const reason = mapAuthCodeToLogoutReason(
                data?.code,
                options?.fallbackReason || "session_expired"
              );
              closeSession(reason);
              return false;
            }
            return true;
          }

          return true;
        } catch {
          // Network failure keeps cached session intact until connectivity returns
          return true;
        } finally {
          verifyInFlightRef.current = null;
        }
      })();

      verifyInFlightRef.current = run;
      return run;
    },
    [closeSession]
  );

  // On client mount: restore session from cache instantly, then verify in background
  useEffect(() => {
    let ignore = false;
    const stored = typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
    const storedUser = typeof window !== "undefined" ? localStorage.getItem(USER_KEY) : null;

    if (!stored) {
      queueMicrotask(() => {
        if (!ignore) setLoading(false);
      });
      return () => {
        ignore = true;
      };
    }

    tokenRef.current = stored;
    loggingOutRef.current = false;

    // Instantly hydrate cached session (0ms delay) without SSR hydration mismatch
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed && !ignore) {
          queueMicrotask(() => {
            if (!ignore) {
              setToken(stored);
              setUser(parsed);
              setLoading(false);
            }
          });
        }
      } catch {}
    }

    verifySession({ force: true }).finally(() => {
      if (!ignore) setLoading(false);
    });

    return () => {
      ignore = true;
    };
  }, [verifySession]);

  // Listen for cross-tab auth storage changes, visibility focus, and manual session-revoked events
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== TOKEN_KEY) return;
      if (!e.newValue) {
        if (!loggingOutRef.current) {
          loggingOutRef.current = true;
          tokenRef.current = null;
          clearAllCrmClientCaches();
          clearAgentWorkspaceMemoryCache(null);
          clearMessageDraftMemoryCache();
          setToken(null);
          setUser(null);
          router.replace("/login");
        }
        return;
      }

      if (e.newValue !== tokenRef.current) {
        loggingOutRef.current = false;
        tokenRef.current = e.newValue;
        setToken(e.newValue);
        verifySession({ force: true });
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "hidden") return;
      if (tokenRef.current) {
        verifySession();
      }
    };

    const handleSessionRevoked = (event: Event) => {
      const customEvent = event as CustomEvent<{ reason?: string }>;
      const rawReason = customEvent?.detail?.reason;
      const reason: LogoutReason =
        rawReason === "deactivated" ||
        rawReason === "deleted" ||
        rawReason === "session_revoked" ||
        rawReason === "session_expired"
          ? rawReason
          : "session_revoked";
      closeSession(reason);
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("crm:session-revoked", handleSessionRevoked);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("crm:session-revoked", handleSessionRevoked);
    };
  }, [closeSession, router, verifySession]);

  const login = useCallback(async (email: string, password: string): Promise<string | null> => {
    const cleanEmail = email.toLowerCase().trim();
    try {
      const res = await fetchWithApiFallback(fetch, "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      if (!res) {
        return "Network error. Unable to reach authentication server.";
      }
      const data = await res.json().catch(() => null);
      if (!data) {
        return "Network error. Unable to reach authentication server.";
      }
      if (!data.success) {
        return data.error || "Invalid email or password";
      }
      loggingOutRef.current = false;
      verifyInFlightRef.current = null;
      resetPresenceClientSupportState();
      tokenRef.current = data.token;
      lastVerifyAtRef.current = Date.now();
      localStorage.setItem(TOKEN_KEY, data.token);
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      return null;
    } catch {
      return "Network error. Unable to reach authentication server.";
    }
  }, []);

  const updateSessionToken = useCallback((newToken: string) => {
    if (!newToken) return;
    loggingOutRef.current = false;
    tokenRef.current = newToken;
    try {
      localStorage.setItem(TOKEN_KEY, newToken);
    } catch {}
    setToken(newToken);
  }, []);

  const updateCurrentUser = useCallback((updates: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...updates };
      try {
        localStorage.setItem(USER_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  const authFetch = useCallback(
    async (url: string, init?: ApiRequestInit) => {
      const currentToken =
        tokenRef.current || (typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null);
      const { directOrigin = "auto", ...restInit } = init || {};
      const headers = new Headers(restInit.headers);
      if (currentToken && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${currentToken}`);
      }
      const requestInit: RequestInit = { ...restInit, headers };
      let targetUrl = url;
      let proxyFallbackUrl: string | null = null;
      if (directOrigin !== "proxy-only") {
        if (isDirectApiBlocked()) {
          targetUrl = toProxyApiFallbackUrl(url) ?? url;
        } else {
          targetUrl = resolveDirectApiUrl(url);
          proxyFallbackUrl = targetUrl !== url ? url : toProxyApiFallbackUrl(targetUrl);
        }
      }

      let res: Response;
      try {
        res = await fetch(targetUrl, requestInit);
      } catch (err) {
        if (proxyFallbackUrl && !requestInit.signal?.aborted) {
          const fallbackRes = await fetch(proxyFallbackUrl, requestInit);
          if (fallbackRes.ok) {
            markDirectApiBlocked();
          }
          res = fallbackRes;
        } else {
          throw err;
        }
      }

      const refreshedToken = res.headers.get("X-Refreshed-Token");
      if (
        !url.includes("/auth/login") &&
        shouldAcceptRefreshedToken({
          currentToken,
          activeToken: tokenRef.current,
          refreshedToken,
        }) &&
        refreshedToken
      ) {
        updateSessionToken(refreshedToken);
      }

      if (
        res.status === 401 &&
        !url.includes("/auth/login") &&
        shouldCloseSessionOnAuthFailure({
          currentToken,
          activeToken: tokenRef.current,
        })
      ) {
        let code: string | undefined;
        try {
          const payload = await res.clone().json();
          code = payload?.code;
        } catch {}
        closeSession(mapAuthCodeToLogoutReason(code, "session_expired"));
      }

      return res;
    },
    [closeSession, updateSessionToken]
  );

  const roleDisplayName = getRoleDisplayName(user?.role);
  const isReadOnly = isReadOnlyRole(user?.role);
  const canManageTeam = canManageTeamRole(user?.role);

  const authValue = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      roleDisplayName,
      isReadOnly,
      canManageTeam,
      login,
      logout,
      closeSession,
      verifySession,
      updateSessionToken,
      updateCurrentUser,
      authFetch,
    }),
    [
      user,
      token,
      loading,
      roleDisplayName,
      isReadOnly,
      canManageTeam,
      login,
      logout,
      closeSession,
      verifySession,
      updateSessionToken,
      updateCurrentUser,
      authFetch,
    ]
  );

  return (
    <AuthContext.Provider value={authValue}>
      {children}
    </AuthContext.Provider>
  );
}
