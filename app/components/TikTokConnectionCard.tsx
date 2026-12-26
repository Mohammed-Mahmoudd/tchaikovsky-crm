"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import { fetchWithApiFallback } from "../utils/apiBase";
import {
  formatTikTokOAuthCallbackReason,
  type TikTokStatusData,
} from "../utils/tiktokChannel";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: TikTokStatusData };

interface BannerNotice {
  tone: "success" | "error" | "info";
  message: string;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Never";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function readInitialTikTokRedirectNotice(): BannerNotice | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const outcome = params.get("tiktok");
  if (outcome === "connected") {
    return {
      tone: "success",
      message:
        "TikTok Business Account connected to Admissions Inbox. Register the webhook or sync recent chats to begin receiving messages.",
    };
  }
  if (outcome === "error") {
    return {
      tone: "error",
      message: formatTikTokOAuthCallbackReason(params.get("reason")),
    };
  }
  return null;
}

/**
 * Chairman-only Settings card for connecting and managing Tchaikovsky School's
 * TikTok Business Account for Admissions Inbox direct messages.
 */
export function TikTokConnectionCard() {
  const { authFetch } = useAuth();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [notice, setNotice] = useState<BannerNotice | null>(() =>
    readInitialTikTokRedirectNotice()
  );
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    "connect" | "register_webhook" | "sync" | "disconnect" | null
  >(null);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  const fetchStatus = useCallback(async (): Promise<LoadState> => {
    try {
      const res = await fetchWithApiFallback(authFetch, "/tiktok/status", {
        method: "GET",
        cache: "no-store",
      });
      const json = (res ? await res.json().catch(() => null) : null) as {
        success?: boolean;
        data?: TikTokStatusData;
        error?: string;
      } | null;

      if (!res || !res.ok || !json?.success || !json.data) {
        return {
          kind: "error",
          message: json?.error || "Could not load TikTok connection status.",
        };
      }

      return { kind: "ready", data: json.data };
    } catch {
      return {
        kind: "error",
        message: "Unable to reach the server to check TikTok status.",
      };
    }
  }, [authFetch]);

  const loadStatus = useCallback(async () => {
    setState((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    const next = await fetchStatus();
    setState(next);
    if (next.kind === "ready" && !next.data.configured) {
      setShowSetupGuide(true);
    }
  }, [fetchStatus]);

  useEffect(() => {
    let active = true;
    void fetchStatus().then((next) => {
      if (!active) return;
      setState(next);
      if (next.kind === "ready" && !next.data.configured) {
        setShowSetupGuide(true);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchStatus]);

  useEffect(() => {
    if (!confirmDisconnectOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && busyAction !== "disconnect") {
        setConfirmDisconnectOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDisconnectOpen, busyAction]);

  // Strip one-shot OAuth query params from the URL bar after mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("tiktok")) return;
    params.delete("tiktok");
    params.delete("reason");
    const nextSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", cleanUrl);
  }, []);

  const handleCopy = async (field: string, value: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === field ? null : curr));
      }, 2000);
    } catch {
      setNotice({
        tone: "error",
        message: "Could not copy to clipboard. Copy the value manually.",
      });
    }
  };

  const handleStartOAuth = async () => {
    setBusyAction("connect");
    setNotice(null);
    try {
      const res = await authFetch("/api/tiktok/oauth/start", { method: "POST" });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { authorizeUrl?: string };
        error?: string;
      } | null;

      if (!res.ok || !json?.success || !json.data?.authorizeUrl) {
        setNotice({
          tone: "error",
          message:
            json?.error || "Could not start TikTok authorization. Check server credentials.",
        });
        setBusyAction(null);
        return;
      }

      window.location.assign(json.data.authorizeUrl);
    } catch {
      setNotice({
        tone: "error",
        message: "Network error while starting TikTok authorization.",
      });
      setBusyAction(null);
    }
  };

  const handleRegisterWebhook = async () => {
    setBusyAction("register_webhook");
    setNotice(null);
    try {
      const res = await authFetch("/api/tiktok/webhook/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { webhookUrl?: string };
        error?: string;
      } | null;

      if (!res.ok || !json?.success) {
        setNotice({
          tone: "error",
          message: json?.error || "Could not register the TikTok webhook URL.",
        });
      } else {
        setNotice({
          tone: "success",
          message: `TikTok webhook registered at ${json.data?.webhookUrl || "the configured endpoint"}.`,
        });
        await loadStatus();
      }
    } catch {
      setNotice({
        tone: "error",
        message: "Network error while registering the TikTok webhook.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncChats = async () => {
    setBusyAction("sync");
    setNotice(null);
    try {
      const res = await authFetch("/api/tiktok/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxConversations: 30, messagesPerConversation: 40 }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: { conversationsFetched?: number; messagesImported?: number };
        error?: string;
      } | null;

      if (!res.ok || !json?.success) {
        setNotice({
          tone: "error",
          message: json?.error || "Could not sync recent TikTok conversations.",
        });
      } else {
        const convCount = json.data?.conversationsFetched ?? 0;
        const msgCount = json.data?.messagesImported ?? 0;
        setNotice({
          tone: "success",
          message: `Synced ${convCount} TikTok conversation${convCount === 1 ? "" : "s"} (${msgCount} message${msgCount === 1 ? "" : "s"}) into Admissions Inbox.`,
        });
        await loadStatus();
      }
    } catch {
      setNotice({
        tone: "error",
        message: "Network error while syncing TikTok conversations.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    setBusyAction("disconnect");
    setNotice(null);
    try {
      const res = await authFetch("/api/tiktok/disconnect", { method: "POST" });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !json?.success) {
        setNotice({
          tone: "error",
          message: json?.error || "Could not disconnect the TikTok account.",
        });
      } else {
        setConfirmDisconnectOpen(false);
        setNotice({
          tone: "info",
          message:
            "TikTok account disconnected. Existing Admissions Inbox conversations remain preserved.",
        });
        await loadStatus();
      }
    } catch {
      setNotice({
        tone: "error",
        message: "Network error while disconnecting the TikTok account.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const data = state.kind === "ready" ? state.data : null;
  const conn = data?.connection ?? null;
  const cfg = data?.config ?? null;

  const statusBadge = (() => {
    if (!data || !conn) return null;
    if (!data.configured) {
      return {
        label: "Server setup required",
        bg: "var(--label-amber-bg)",
        border: "var(--label-amber-border)",
        text: "var(--label-amber-text)",
      };
    }
    if (conn.connected) {
      return {
        label: "Connected",
        bg: "var(--label-green-bg)",
        border: "var(--label-green-border)",
        text: "var(--label-green-text)",
      };
    }
    if (conn.status === "token_expired" || conn.status === "error") {
      return {
        label: conn.status === "token_expired" ? "Reconnect required" : "Connection error",
        bg: "var(--label-red-bg)",
        border: "var(--label-red-border)",
        text: "var(--label-red-text)",
      };
    }
    return {
      label: "Ready to connect",
      bg: "var(--channel-tt-bg)",
      border: "var(--channel-tt-border)",
      text: "var(--channel-tt-text)",
    };
  })();

  const accountLabel =
    conn?.username
      ? `@${conn.username}`
      : conn?.displayName || conn?.businessId || "Tchaikovsky School TikTok";

  return (
    <section
      aria-labelledby="settings-tiktok-heading"
      className="rounded-xl p-5 mb-5"
      style={{
        background: "var(--bg-card)",
        border: "1px solid var(--border-main)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center flex-wrap gap-2">
            <h2
              id="settings-tiktok-heading"
              className="text-[13px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              TikTok Business Account
            </h2>
            {statusBadge && (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                style={{
                  background: statusBadge.bg,
                  borderColor: statusBadge.border,
                  color: statusBadge.text,
                }}
              >
                {statusBadge.label}
              </span>
            )}
          </div>
          <p className="text-[11px] mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Connect Tchaikovsky School&apos;s TikTok Business Account to receive and answer direct messages in the Admissions Inbox. AI auto-replies stay off for TikTok.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={state.kind === "loading" || busyAction !== null}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[30px] px-3 rounded-[6px] text-[12px] font-medium transition-opacity hover:opacity-85 disabled:opacity-50 cursor-pointer shrink-0 self-start"
          style={{
            background: "var(--bg-panel)",
            border: "1px solid var(--border-input)",
            color: "var(--text-primary)",
          }}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${state.kind === "loading" ? "animate-spin" : ""}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Inline feedback notice */}
      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className="rounded-lg px-3 py-2.5 mb-4 text-[12px] leading-relaxed border flex items-start gap-2"
          style={
            notice.tone === "success"
              ? {
                  background: "var(--label-green-bg)",
                  borderColor: "var(--label-green-border)",
                  color: "var(--label-green-text)",
                }
              : notice.tone === "error"
              ? {
                  background: "var(--label-red-bg)",
                  borderColor: "var(--label-red-border)",
                  color: "var(--label-red-text)",
                }
              : {
                  background: "var(--bg-panel)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }
          }
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{notice.message}</span>
        </div>
      )}

      {/* Loading skeleton */}
      {state.kind === "loading" && (
        <div className="space-y-3" aria-busy="true" aria-label="Loading TikTok connection status">
          <div
            className="h-14 rounded-lg animate-pulse"
            style={{ background: "var(--bg-input)" }}
          />
          <div
            className="h-9 w-48 rounded-lg animate-pulse"
            style={{ background: "var(--bg-input)" }}
          />
        </div>
      )}

      {/* Error state with retry */}
      {state.kind === "error" && (
        <div
          className="rounded-lg p-4 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          style={{
            background: "var(--label-red-bg)",
            borderColor: "var(--label-red-border)",
            color: "var(--label-red-text)",
          }}
        >
          <p className="text-[12px]">{state.message}</p>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="min-h-[44px] sm:min-h-[30px] px-3 rounded-[6px] text-[12px] font-semibold cursor-pointer shrink-0"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-input)",
              color: "var(--text-primary)",
            }}
          >
            Try again
          </button>
        </div>
      )}

      {/* Ready state */}
      {state.kind === "ready" && data && conn && cfg && (
        <div className="space-y-4">
          {cfg.dryRun && (
            <div
              className="rounded-lg px-3 py-2 text-[11px] border"
              style={{
                background: "var(--label-amber-bg)",
                borderColor: "var(--label-amber-border)",
                color: "var(--label-amber-text)",
              }}
            >
              Dry-run mode is enabled on this server. Outbound TikTok replies are blocked safely.
            </div>
          )}

          {/* Connected account summary */}
          {conn.connected ? (
            <div
              className="rounded-lg p-3.5 border space-y-3"
              style={{
                background: "var(--bg-panel)",
                borderColor: "var(--border-main)",
              }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {conn.avatarUrl ? (
                    <img
                      src={conn.avatarUrl}
                      alt={accountLabel}
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                      style={{ border: "1px solid var(--border-input)" }}
                    />
                  ) : (
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0"
                      style={{
                        background: "var(--channel-tt-bg)",
                        color: "var(--channel-tt-text)",
                        border: "1px solid var(--channel-tt-border)",
                      }}
                    >
                      TT
                    </div>
                  )}
                  <div className="min-w-0">
                    <p
                      className="text-[13px] font-semibold truncate"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {conn.displayName || accountLabel}
                    </p>
                    <p
                      className="text-[11px] truncate"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {conn.username ? `@${conn.username} · ` : ""}
                      Business ID: {conn.businessId}
                    </p>
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t text-[11px]" style={{ borderColor: "var(--border-main)" }}>
                <div className="min-w-0">
                  <dt style={{ color: "var(--text-muted)" }}>Access token expires</dt>
                  <dd className="font-medium mt-0.5 truncate" style={{ color: "var(--text-primary)" }}>
                    {formatDateTime(conn.accessTokenExpiresAt)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt style={{ color: "var(--text-muted)" }}>Last webhook event</dt>
                  <dd className="font-medium mt-0.5 truncate" style={{ color: "var(--text-primary)" }}>
                    {conn.lastWebhookAt
                      ? `${formatDateTime(conn.lastWebhookAt)}${conn.lastWebhookEvent ? ` (${conn.lastWebhookEvent})` : ""}`
                      : "None received yet"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt style={{ color: "var(--text-muted)" }}>Last chat sync</dt>
                  <dd className="font-medium mt-0.5 truncate" style={{ color: "var(--text-primary)" }}>
                    {formatDateTime(conn.lastSyncedAt)}
                  </dd>
                </div>
              </dl>

              {conn.lastError && (
                <p
                  className="text-[11px] pt-2 border-t break-words"
                  style={{
                    borderColor: "var(--border-main)",
                    color: "var(--label-red-text)",
                  }}
                >
                  Last error: {conn.lastError}
                </p>
              )}
            </div>
          ) : (
            <div
              className="rounded-lg p-3.5 border text-[12px] leading-relaxed"
              style={{
                background: "var(--bg-panel)",
                borderColor: "var(--border-main)",
                color: "var(--text-secondary)",
              }}
            >
              {data.configured
                ? "TikTok API credentials are configured on the server. Connect Tchaikovsky School's TikTok Business Account to start routing TikTok DMs into Admissions Inbox."
                : "Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET to meta-webhook-server/.env after creating your TikTok API for Business app, then connect the school account here."}
            </div>
          )}

          {/* Action buttons (stack on phone, inline on desktop, >= 44px touch targets on mobile) */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={() => void handleStartOAuth()}
              disabled={!data.configured || busyAction !== null}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-4 rounded-[6px] text-[12px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              style={{
                background: "var(--bg-banner)",
                color: "var(--bg-card)",
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {busyAction === "connect"
                  ? "Redirecting to TikTok…"
                  : conn.connected
                  ? "Reconnect TikTok account"
                  : "Connect TikTok account"}
              </span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </button>

            {conn.connected && (
              <>
                <button
                  type="button"
                  onClick={() => void handleRegisterWebhook()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3.5 rounded-[6px] text-[12px] font-medium transition-opacity hover:opacity-85 disabled:opacity-50 cursor-pointer"
                  style={{
                    background: "var(--bg-panel)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === "register_webhook"
                      ? "Registering webhook…"
                      : "Register webhook"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSyncChats()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3.5 rounded-[6px] text-[12px] font-medium transition-opacity hover:opacity-85 disabled:opacity-50 cursor-pointer"
                  style={{
                    background: "var(--bg-panel)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${busyAction === "sync" ? "animate-spin" : ""}`}
                  />
                  <span>{busyAction === "sync" ? "Syncing chats…" : "Sync recent chats"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmDisconnectOpen(true)}
                  disabled={busyAction !== null}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3.5 rounded-[6px] text-[12px] font-medium transition-opacity hover:opacity-85 disabled:opacity-50 cursor-pointer sm:ms-auto"
                  style={{
                    background: "var(--label-red-bg)",
                    border: "1px solid var(--label-red-border)",
                    color: "var(--label-red-text)",
                  }}
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            )}
          </div>

          {/* Collapsible TikTok Developer Portal Setup Checklist */}
          <div
            className="rounded-lg border"
            style={{
              background: "var(--bg-panel)",
              borderColor: "var(--border-main)",
            }}
          >
            <button
              type="button"
              aria-expanded={showSetupGuide}
              onClick={() => setShowSetupGuide((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] text-left cursor-pointer"
              style={{ color: "var(--text-primary)" }}
            >
              <span className="text-[12px] font-semibold">
                TikTok Developer Portal setup values
              </span>
              {showSetupGuide ? (
                <ChevronUp className="w-4 h-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
              )}
            </button>

            {showSetupGuide && (
              <div
                className="px-3.5 pb-3.5 pt-2 border-t space-y-3 text-[11.5px]"
                style={{
                  borderColor: "var(--border-main)",
                  color: "var(--text-secondary)",
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div
                    className="rounded-md px-2.5 py-2 border"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      TIKTOK_CLIENT_KEY
                    </p>
                    <p
                      className="font-semibold mt-0.5"
                      style={{
                        color: cfg.hasClientKey
                          ? "var(--label-green-text)"
                          : "var(--label-amber-text)",
                      }}
                    >
                      {cfg.hasClientKey ? "Configured" : "Missing"}
                    </p>
                  </div>
                  <div
                    className="rounded-md px-2.5 py-2 border"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      TIKTOK_CLIENT_SECRET
                    </p>
                    <p
                      className="font-semibold mt-0.5"
                      style={{
                        color: cfg.hasClientSecret
                          ? "var(--label-green-text)"
                          : "var(--label-amber-text)",
                      }}
                    >
                      {cfg.hasClientSecret ? "Configured" : "Missing"}
                    </p>
                  </div>
                  <div
                    className="rounded-md px-2.5 py-2 border"
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                    }}
                  >
                    <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      Business ID allowlist
                    </p>
                    <p className="font-semibold mt-0.5 truncate" style={{ color: "var(--text-primary)" }}>
                      {cfg.allowedBusinessIds.length > 0
                        ? `${cfg.allowedBusinessIds.length} configured`
                        : "Any authorized account"}
                    </p>
                  </div>
                </div>

                {/* Copyable URLs */}
                <div className="space-y-2">
                  <div>
                    <p className="text-[11px] font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                      OAuth Redirect URI
                    </p>
                    <div className="flex items-center gap-2 min-w-0">
                      <code
                        className="flex-1 min-w-0 truncate rounded-md px-2.5 py-1.5 text-[11px] border"
                        style={{
                          background: "var(--bg-input)",
                          borderColor: "var(--border-input)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {cfg.redirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopy("redirect", cfg.redirectUri)}
                        aria-label="Copy OAuth redirect URI"
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[30px] px-2.5 rounded-md text-[11px] font-medium border cursor-pointer shrink-0"
                        style={{
                          background: "var(--bg-card)",
                          borderColor: "var(--border-input)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {copiedField === "redirect" ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedField === "redirect" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                      Business Messaging Webhook URL
                    </p>
                    <div className="flex items-center gap-2 min-w-0">
                      <code
                        className="flex-1 min-w-0 truncate rounded-md px-2.5 py-1.5 text-[11px] border"
                        style={{
                          background: "var(--bg-input)",
                          borderColor: "var(--border-input)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {cfg.webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopy("webhook", cfg.webhookUrl)}
                        aria-label="Copy TikTok webhook URL"
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[30px] px-2.5 rounded-md text-[11px] font-medium border cursor-pointer shrink-0"
                        style={{
                          background: "var(--bg-card)",
                          borderColor: "var(--border-input)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {copiedField === "webhook" ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedField === "webhook" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                      Required TikTok API for Business Scopes
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {cfg.scopes.map((scope) => (
                        <code
                          key={scope}
                          className="px-2 py-0.5 rounded text-[10.5px] border"
                          style={{
                            background: "var(--bg-card)",
                            borderColor: "var(--border-main)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {scope}
                        </code>
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed">
                  TikTok limits replies to 48 hours and 10 consecutive messages after each lead reply, and supports plain text and JPG/PNG/WEBP images up to 3 MB.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation dialog before disconnecting */}
      {confirmDisconnectOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disconnect-tiktok-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && busyAction !== "disconnect") {
              setConfirmDisconnectOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50"
        >
          <div
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl p-5 border max-h-[85dvh] overflow-y-auto"
            style={{
              background: "var(--bg-card)",
              borderColor: "var(--border-main)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <h3
              id="disconnect-tiktok-title"
              className="text-[14px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              Disconnect {accountLabel}?
            </h3>
            <p
              className="text-[12px] mt-2 leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              This removes the stored TikTok OAuth tokens and stops Admissions staff from sending replies to TikTok DMs until reconnected. Existing TikTok conversations and lead records in the CRM will not be deleted.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setConfirmDisconnectOpen(false)}
                disabled={busyAction === "disconnect"}
                className="min-h-[44px] sm:min-h-[34px] px-4 rounded-[6px] text-[12px] font-medium border cursor-pointer"
                style={{
                  background: "var(--bg-panel)",
                  borderColor: "var(--border-input)",
                  color: "var(--text-primary)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDisconnect()}
                disabled={busyAction === "disconnect"}
                className="min-h-[44px] sm:min-h-[34px] px-4 rounded-[6px] text-[12px] font-semibold border cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--label-red-bg)",
                  borderColor: "var(--label-red-border)",
                  color: "var(--label-red-text)",
                }}
              >
                {busyAction === "disconnect" ? "Disconnecting…" : "Disconnect TikTok"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
