"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import type {
  Conversation,
  LookupWhatsAppContactPreview,
  LookupWhatsAppContactResult,
  OpenWhatsAppContactInput,
  OpenWhatsAppContactResult,
} from "../context/CRMContext";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { ConversationAvatar } from "./ConversationAvatar";
import { RelativeTime } from "./RelativeTime";
import { getConversationAvatarUrl } from "../utils/conversationAvatar";
import { isConversationArchived, isConversationDone } from "../utils/inboxFilters";
import {
  findExistingWhatsAppConversation,
  isPhoneReadyForLiveLookup,
  normalizeWhatsAppPhone,
  validateWhatsAppContactPhone,
} from "../utils/whatsappContactLookup";

const LIVE_LOOKUP_DEBOUNCE_MS = 450;

export interface NewWhatsAppContactModalProps {
  conversations: ReadonlyArray<Conversation>;
  onLookupWhatsAppContact: (input: {
    phone: string;
    inbox?: "admissions" | "operation" | "finance";
    signal?: AbortSignal;
  }) => Promise<LookupWhatsAppContactResult | null>;
  onOpenWhatsAppContact: (
    input: OpenWhatsAppContactInput
  ) => Promise<OpenWhatsAppContactResult>;
  onSuccess: (result: OpenWhatsAppContactResult) => void;
  onClose: () => void;
}

type LiveLookupEntry =
  | { digits: string; phase: "checking" }
  | { digits: string; phase: "done"; result: LookupWhatsAppContactResult };

interface MatchedChatPreview {
  id: string;
  displayName: string;
  leadName?: string;
  phone: string;
  avatarUrl: string | null;
  agent?: string;
  bucketLabel: "Archived" | "Done" | null;
  lastMessageAt?: number | null;
  lastMessageText?: string;
}

function buildMatchedChatPreviewFromLocal(conv: Conversation): MatchedChatPreview {
  const displayName =
    conv.leadName?.trim() ||
    conv.profileName?.trim() ||
    conv.name?.trim() ||
    conv.phone ||
    conv.id;
  const bucketLabel = isConversationArchived(conv)
    ? "Archived"
    : isConversationDone(conv)
    ? "Done"
    : null;
  const rawAgent = (conv.agent || "").trim();
  const agent =
    rawAgent && rawAgent.toLowerCase() !== "unassigned" ? rawAgent : undefined;
  const lastMsgText =
    conv.lastMessageText?.trim() ||
    conv.messages?.[conv.messages.length - 1]?.text?.trim() ||
    "";

  return {
    id: conv.id,
    displayName,
    leadName: conv.leadName,
    phone: conv.phone || `+${conv.id}`,
    avatarUrl: getConversationAvatarUrl(conv),
    agent,
    bucketLabel,
    lastMessageAt: conv.lastMessageAt || null,
    lastMessageText: lastMsgText,
  };
}

function buildMatchedChatPreviewFromRemote(
  preview: LookupWhatsAppContactPreview
): MatchedChatPreview {
  const displayName =
    preview.leadName?.trim() ||
    preview.profileName?.trim() ||
    preview.name?.trim() ||
    preview.phone ||
    preview.id;
  const bucketLabel = preview.isArchived
    ? "Archived"
    : preview.isDone
    ? "Done"
    : null;
  const rawAgent = (preview.agent || "").trim();
  const agent =
    rawAgent && rawAgent.toLowerCase() !== "unassigned" ? rawAgent : undefined;

  return {
    id: preview.id,
    displayName,
    leadName: preview.leadName,
    phone: preview.phone,
    avatarUrl: preview.profilePic || null,
    agent,
    bucketLabel,
    lastMessageAt: preview.lastMessageAt || null,
    lastMessageText: preview.lastMessageText?.trim() || "",
  };
}

export function NewWhatsAppContactModal({
  conversations,
  onLookupWhatsAppContact,
  onOpenWhatsAppContact,
  onSuccess,
  onClose,
}: NewWhatsAppContactModalProps) {
  const titleId = useId();
  const phoneInputId = useId();
  const phoneErrorId = useId();
  const nameInputId = useId();

  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const lookupCacheRef = useRef<Map<string, LookupWhatsAppContactResult>>(new Map());
  const lookupAbortRef = useRef<AbortController | null>(null);

  const [phoneInput, setPhoneInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [liveLookup, setLiveLookup] = useState<LiveLookupEntry | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const handleClose = useCallback(() => {
    if (isSubmitting) return;
    lookupAbortRef.current?.abort();
    onClose();
  }, [isSubmitting, onClose]);

  useMobileBackLayer({
    id: "admissions-new-whatsapp-contact-modal",
    active: !isSubmitting,
    onBack: handleClose,
    scope: "overlay",
  });

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      const timer = setTimeout(() => {
        phoneInputRef.current?.focus();
      }, 30);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        lookupAbortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  const normalizedPhone = useMemo(
    () => normalizeWhatsAppPhone(phoneInput),
    [phoneInput]
  );

  const liveLookupTarget = useMemo(
    () => isPhoneReadyForLiveLookup(phoneInput),
    [phoneInput]
  );

  // Instant 0ms local lookup in Admissions conversations
  const localMatch = useMemo(
    () => findExistingWhatsAppConversation(conversations, phoneInput, "admissions"),
    [conversations, phoneInput]
  );

  const liveDigits = liveLookupTarget?.digits || "";
  const liveE164 = liveLookupTarget?.e164 || "";
  const hasLocalMatch = Boolean(localMatch);

  // Real-time debounced read-only server lookup when number is complete and not already matched locally
  useEffect(() => {
    lookupAbortRef.current?.abort();
    lookupAbortRef.current = null;

    if (!liveDigits || !liveE164 || hasLocalMatch || isSubmitting) {
      return;
    }

    const cached = lookupCacheRef.current.get(liveDigits);
    if (cached && cached.status !== "unavailable") {
      const microTimer = setTimeout(() => {
        setLiveLookup({ digits: liveDigits, phase: "done", result: cached });
      }, 0);
      return () => clearTimeout(microTimer);
    }

    const controller = new AbortController();
    lookupAbortRef.current = controller;

    const timer = setTimeout(async () => {
      if (controller.signal.aborted) return;
      setLiveLookup({ digits: liveDigits, phase: "checking" });
      const res = await onLookupWhatsAppContact({
        phone: liveE164,
        inbox: "admissions",
        signal: controller.signal,
      });
      if (controller.signal.aborted || !res) return;
      if (res.status !== "unavailable") {
        lookupCacheRef.current.set(liveDigits, res);
      }
      setLiveLookup({ digits: liveDigits, phase: "done", result: res });
    }, LIVE_LOOKUP_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [liveDigits, liveE164, hasLocalMatch, isSubmitting, retryCounter, onLookupWhatsAppContact]);

  const activeLiveEntry =
    liveLookup && liveDigits && liveLookup.digits === liveDigits && !hasLocalMatch
      ? liveLookup
      : null;

  const remoteResult =
    activeLiveEntry?.phase === "done" ? activeLiveEntry.result : null;

  const isCheckingLive = activeLiveEntry?.phase === "checking";

  const matchedChatPreview: MatchedChatPreview | null = useMemo(() => {
    if (localMatch) {
      return buildMatchedChatPreviewFromLocal(localMatch);
    }
    if (remoteResult?.status === "existing") {
      return buildMatchedChatPreviewFromRemote(remoteResult.conversation);
    }
    return null;
  }, [localMatch, remoteResult]);

  const isConfirmedNotOnWhatsApp =
    !matchedChatPreview && remoteResult?.status === "not_on_whatsapp";
  const isConfirmedOnWhatsApp =
    !matchedChatPreview && remoteResult?.status === "available";
  const isWhatsAppOffline =
    !matchedChatPreview && remoteResult?.status === "disconnected";
  const isLookupUnavailable =
    !matchedChatPreview && remoteResult?.status === "unavailable";

  const submitConversation = useCallback(async () => {
    if (isSubmitting) return;

    setPhoneTouched(true);
    const validationErr = validateWhatsAppContactPhone(phoneInput);
    if (validationErr) {
      setPhoneError(validationErr);
      setSubmitError(null);
      phoneInputRef.current?.focus();
      return;
    }

    if (isConfirmedNotOnWhatsApp || isWhatsAppOffline) {
      return;
    }

    lookupAbortRef.current?.abort();
    setPhoneError(null);
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const targetPhone =
        matchedChatPreview?.phone || normalizedPhone?.e164 || phoneInput.trim();
      const result = await onOpenWhatsAppContact({
        phone: targetPhone,
        name: matchedChatPreview ? undefined : nameInput.trim() || undefined,
        inbox: "admissions",
      });

      if (!result.ok || !result.conversationId) {
        if (result.code === "NO_WHATSAPP_ACCOUNT" && liveDigits && liveE164) {
          const notOnWa: LookupWhatsAppContactResult = {
            status: "not_on_whatsapp",
            digits: liveDigits,
            e164: liveE164,
          };
          lookupCacheRef.current.set(liveDigits, notOnWa);
          setLiveLookup({ digits: liveDigits, phase: "done", result: notOnWa });
          setSubmitError(null);
          return;
        }
        setSubmitError(
          result.error ||
            "Unable to open this WhatsApp conversation right now. Please try again."
        );
        return;
      }

      onSuccess(result);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    phoneInput,
    isConfirmedNotOnWhatsApp,
    isWhatsAppOffline,
    matchedChatPreview,
    normalizedPhone,
    nameInput,
    liveDigits,
    liveE164,
    onOpenWhatsAppContact,
    onSuccess,
  ]);

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitConversation();
  };

  const handleClearPhone = () => {
    lookupAbortRef.current?.abort();
    setPhoneInput("");
    setPhoneTouched(false);
    setPhoneError(null);
    setSubmitError(null);
    setLiveLookup(null);
    phoneInputRef.current?.focus();
  };

  const portalTarget = typeof document !== "undefined" ? document.body : null;
  if (!portalTarget) return null;

  const isPrimaryDisabled =
    isSubmitting ||
    !phoneInput.trim() ||
    isConfirmedNotOnWhatsApp ||
    isWhatsAppOffline;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs animate-backdrop-in"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full sm:max-w-[440px] max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl animate-panel-fade"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-main)",
          color: "var(--text-primary)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0"
          style={{ borderBottom: "1px solid var(--border-main)" }}
        >
          <h2
            id={titleId}
            className="text-sm font-semibold truncate"
            style={{ color: "var(--text-primary)" }}
          >
            New WhatsApp contact
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] -mr-2 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleFormSubmit}
          noValidate
          className="flex-1 min-h-0 overflow-y-auto px-5 py-4 flex flex-col gap-4"
        >
          {/* Phone Number Field */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 min-h-[22px]">
              <label
                htmlFor={phoneInputId}
                className="text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Phone number
              </label>

              {/* Live Status Indicator */}
              {!phoneError && (
                <div aria-live="polite" className="flex items-center gap-1.5">
                  {matchedChatPreview ? (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--label-blue-bg)",
                        border: "1px solid var(--label-blue-border)",
                        color: "var(--label-blue-text)",
                      }}
                    >
                      Existing chat
                    </span>
                  ) : isCheckingLive ? (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--bg-pill)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      <span>Checking…</span>
                    </span>
                  ) : isConfirmedOnWhatsApp ? (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--label-green-bg)",
                        border: "1px solid var(--label-green-border)",
                        color: "var(--label-green-text)",
                      }}
                    >
                      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>On WhatsApp</span>
                    </span>
                  ) : isConfirmedNotOnWhatsApp ? (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--label-red-bg)",
                        border: "1px solid var(--label-red-border)",
                        color: "var(--label-red-text)",
                      }}
                    >
                      <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Not on WhatsApp</span>
                    </span>
                  ) : isWhatsAppOffline ? (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--label-amber-bg)",
                        border: "1px solid var(--label-amber-border)",
                        color: "var(--label-amber-text)",
                      }}
                    >
                      <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>WhatsApp offline</span>
                    </span>
                  ) : normalizedPhone && !normalizedPhone.digits.startsWith("0") ? (
                    <span
                      className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--bg-pill)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {normalizedPhone.e164}
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            <div className="relative flex items-center">
              <input
                id={phoneInputId}
                ref={phoneInputRef}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                disabled={isSubmitting}
                value={phoneInput}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setPhoneInput(nextVal);
                  if (submitError) setSubmitError(null);
                  if (phoneTouched) {
                    setPhoneError(validateWhatsAppContactPhone(nextVal));
                  }
                }}
                onBlur={() => {
                  setPhoneTouched(true);
                  setPhoneError(validateWhatsAppContactPhone(phoneInput));
                }}
                placeholder="e.g. 01012345678 or +966501234567"
                aria-invalid={Boolean(phoneError || isConfirmedNotOnWhatsApp)}
                aria-describedby={phoneError ? phoneErrorId : undefined}
                className="w-full min-h-[44px] sm:min-h-[40px] ps-3 pe-10 text-[16px] sm:text-[13px] rounded-lg outline-none transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  border:
                    phoneError || isConfirmedNotOnWhatsApp
                      ? "1px solid var(--label-red-border)"
                      : isConfirmedOnWhatsApp
                      ? "1px solid var(--label-green-border)"
                      : matchedChatPreview
                      ? "1px solid var(--label-blue-border)"
                      : "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
              {phoneInput && !isSubmitting && (
                <button
                  type="button"
                  onClick={handleClearPhone}
                  aria-label="Clear phone number"
                  className="absolute end-1 min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--bg-banner)]"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {phoneError && (
              <p
                id={phoneErrorId}
                role="alert"
                className="mt-1.5 text-xs font-medium"
                style={{ color: "var(--label-red-text)" }}
              >
                {phoneError}
              </p>
            )}
          </div>

          {/* Real-Time Interactive Existing Conversation Card */}
          {matchedChatPreview && !phoneError && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitConversation()}
              className="group w-full text-left flex items-center gap-3 rounded-xl px-3.5 py-3 transition-colors cursor-pointer disabled:opacity-60 animate-panel-fade hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
              style={{
                background: "var(--bg-selected)",
                border: "1px solid var(--label-blue-border)",
              }}
            >
              <ConversationAvatar
                conversationId={matchedChatPreview.id}
                src={matchedChatPreview.avatarUrl}
                name={matchedChatPreview.displayName}
                leadName={matchedChatPreview.leadName}
                size="md"
                isActive
                eager
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-xs font-semibold truncate"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {matchedChatPreview.displayName}
                    </span>
                    {matchedChatPreview.bucketLabel && (
                      <span
                        className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          background: "var(--bg-card)",
                          border: "1px solid var(--border-main)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {matchedChatPreview.bucketLabel}
                      </span>
                    )}
                  </div>
                  {matchedChatPreview.lastMessageAt ? (
                    <span
                      className="text-[11px] tabular-nums shrink-0"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <RelativeTime timestamp={matchedChatPreview.lastMessageAt} />
                    </span>
                  ) : null}
                </div>

                <div
                  className="mt-0.5 flex items-center gap-1.5 text-[11px] truncate"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span className="font-mono shrink-0">{matchedChatPreview.phone}</span>
                  {matchedChatPreview.agent && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{matchedChatPreview.agent}</span>
                    </>
                  )}
                </div>

                {matchedChatPreview.lastMessageText && (
                  <p
                    className="mt-1 text-[11px] truncate"
                    style={{ color: "var(--text-secondary)" }}
                    dir="auto"
                  >
                    {matchedChatPreview.lastMessageText}
                  </p>
                )}
              </div>
              <ArrowUpRight
                className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                style={{ color: "var(--label-blue-text)" }}
                aria-hidden="true"
              />
            </button>
          )}

          {/* Real-Time Status Callouts */}
          {!phoneError && isConfirmedNotOnWhatsApp && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs animate-panel-fade"
              style={{
                background: "var(--label-red-bg)",
                border: "1px solid var(--label-red-border)",
                color: "var(--label-red-text)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>This number does not have a WhatsApp account.</span>
            </div>
          )}

          {!phoneError && isWhatsAppOffline && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs animate-panel-fade"
              style={{
                background: "var(--label-amber-bg)",
                border: "1px solid var(--label-amber-border)",
                color: "var(--label-amber-text)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Admissions WhatsApp is disconnected.</span>
            </div>
          )}

          {!phoneError && isLookupUnavailable && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs animate-panel-fade"
              style={{
                background: "var(--bg-pill)",
                border: "1px solid var(--border-main)",
                color: "var(--text-secondary)",
              }}
            >
              <span>Could not verify right now.</span>
              <button
                type="button"
                onClick={() => {
                  if (liveDigits) lookupCacheRef.current.delete(liveDigits);
                  setRetryCounter((c) => c + 1);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-[var(--bg-banner)]"
                style={{ color: "var(--bg-banner)" }}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Optional Contact Name Field (only when not opening an existing chat and not rejected) */}
          {!matchedChatPreview && !isConfirmedNotOnWhatsApp && (
            <div>
              <label
                htmlFor={nameInputId}
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--text-primary)" }}
              >
                Contact name{" "}
                <span style={{ color: "var(--text-secondary)" }}>(optional)</span>
              </label>
              <input
                id={nameInputId}
                type="text"
                autoComplete="name"
                disabled={isSubmitting}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Student or guardian name"
                className="w-full min-h-[44px] sm:min-h-[40px] px-3 text-[16px] sm:text-[13px] rounded-lg outline-none transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          )}

          {/* Submit Error Banner */}
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs leading-relaxed animate-panel-fade"
              style={{
                background: "var(--label-red-bg)",
                border: "1px solid var(--label-red-border)",
                color: "var(--label-red-text)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] px-4 rounded-lg text-xs font-medium transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
              style={{
                background: "var(--bg-pill)",
                border: "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPrimaryDisabled}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] px-4 rounded-lg text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
              style={{ background: "var(--bg-banner)" }}
            >
              {isSubmitting && (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              )}
              <span>
                {isSubmitting
                  ? "Opening…"
                  : matchedChatPreview
                  ? "Open conversation"
                  : "Start chat"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    portalTarget
  );
}
