"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Loader2, MessageSquare, X } from "lucide-react";
import type {
  Conversation,
  OpenWhatsAppContactInput,
  OpenWhatsAppContactResult,
} from "../context/CRMContext";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import {
  findExistingWhatsAppConversation,
  normalizeWhatsAppPhone,
  validateWhatsAppContactPhone,
} from "../utils/whatsappContactLookup";
import { isConversationArchived, isConversationDone } from "../utils/inboxFilters";

export interface NewWhatsAppContactModalProps {
  conversations: ReadonlyArray<Conversation>;
  isWhatsAppDisconnected: boolean;
  onOpenWhatsAppContact: (
    input: OpenWhatsAppContactInput
  ) => Promise<OpenWhatsAppContactResult>;
  onSuccess: (result: OpenWhatsAppContactResult) => void;
  onClose: () => void;
}

export function NewWhatsAppContactModal({
  conversations,
  isWhatsAppDisconnected,
  onOpenWhatsAppContact,
  onSuccess,
  onClose,
}: NewWhatsAppContactModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const phoneInputId = useId();
  const phoneErrorId = useId();
  const nameInputId = useId();

  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  const [phoneInput, setPhoneInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleClose = useCallback(() => {
    if (isSubmitting) return;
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

  const existingMatch = useMemo(
    () =>
      findExistingWhatsAppConversation(
        conversations,
        phoneInput,
        "admissions"
      ),
    [conversations, phoneInput]
  );

  const existingDisplayName = useMemo(() => {
    if (!existingMatch) return "";
    return (
      existingMatch.leadName?.trim() ||
      existingMatch.profileName?.trim() ||
      existingMatch.name?.trim() ||
      existingMatch.phone ||
      existingMatch.id
    );
  }, [existingMatch]);

  const existingBucketLabel = useMemo(() => {
    if (!existingMatch) return null;
    if (isConversationArchived(existingMatch)) return "Archived";
    if (isConversationDone(existingMatch)) return "Done";
    return null;
  }, [existingMatch]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setPhoneTouched(true);
    const validationErr = validateWhatsAppContactPhone(phoneInput);
    if (validationErr) {
      setPhoneError(validationErr);
      setSubmitError(null);
      phoneInputRef.current?.focus();
      return;
    }

    setPhoneError(null);
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const result = await onOpenWhatsAppContact({
        phone: normalizedPhone?.e164 || phoneInput.trim(),
        name: existingMatch ? undefined : nameInput.trim() || undefined,
        inbox: "admissions",
      });

      if (!result.ok || !result.conversationId) {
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
  };

  const portalTarget = typeof document !== "undefined" ? document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full sm:max-w-[440px] max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl"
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
          className="flex items-start justify-between gap-3 px-5 py-4 shrink-0"
          style={{ borderBottom: "1px solid var(--border-main)" }}
        >
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-sm font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              New WhatsApp contact
            </h2>
            <p
              id={descriptionId}
              className="text-xs mt-0.5 leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              Enter a phone number to open an existing chat or start a new WhatsApp conversation.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] -mr-2 -mt-1 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 min-h-0 overflow-y-auto px-5 py-4 flex flex-col gap-4"
        >
          {isWhatsAppDisconnected && !existingMatch && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs leading-relaxed"
              style={{
                background: "var(--label-amber-bg)",
                border: "1px solid var(--label-amber-border)",
                color: "var(--label-amber-text)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Admissions WhatsApp is currently disconnected. Existing chats can still be opened, but starting a new chat requires reconnecting WhatsApp.
              </span>
            </div>
          )}

          {/* Phone Number Field */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
              <label
                htmlFor={phoneInputId}
                className="text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Phone number
              </label>
              {normalizedPhone && !phoneError && (
                <span
                  className="text-[11px] font-mono font-medium px-2 py-0.5 rounded"
                  style={{
                    background: "var(--label-green-bg)",
                    border: "1px solid var(--label-green-border)",
                    color: "var(--label-green-text)",
                  }}
                >
                  {normalizedPhone.e164}
                </span>
              )}
            </div>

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
              aria-invalid={Boolean(phoneError)}
              aria-describedby={phoneError ? phoneErrorId : undefined}
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 text-[16px] sm:text-[13px] rounded-lg outline-none transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--bg-banner)]"
              style={{
                background: "var(--bg-input)",
                border: phoneError
                  ? "1px solid var(--label-red-border)"
                  : "1px solid var(--border-input)",
                color: "var(--text-primary)",
              }}
            />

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

            {existingMatch && !phoneError && (
              <div
                className="mt-2.5 flex items-center gap-2.5 rounded-lg px-3 py-2.5"
                style={{
                  background: "var(--bg-selected)",
                  border: "1px solid var(--label-blue-border)",
                }}
              >
                <MessageSquare
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--label-blue-text)" }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="text-xs font-semibold truncate"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {existingDisplayName}
                    </span>
                    {existingBucketLabel && (
                      <span
                        className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          background: "var(--bg-pill)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {existingBucketLabel}
                      </span>
                    )}
                  </div>
                  <p
                    className="text-[11px] truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Existing WhatsApp conversation found. Opening directly.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Optional Contact Name Field (only needed when creating a new contact) */}
          {!existingMatch && (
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
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 text-[16px] sm:text-[13px] rounded-lg outline-none transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--bg-banner)]"
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-input)",
                  color: "var(--text-primary)",
                }}
              />
              <p
                className="mt-1.5 text-[11px] leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                If this number is new, we verify that it has a WhatsApp account before opening a conversation.
              </p>
            </div>
          )}

          {/* Server / Verification Error Banner */}
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs leading-relaxed"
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
              disabled={isSubmitting || !phoneInput.trim()}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] px-4 rounded-lg text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
              style={{ background: "var(--bg-banner)" }}
            >
              {isSubmitting && (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              )}
              <span>
                {isSubmitting
                  ? existingMatch
                    ? "Opening…"
                    : "Checking WhatsApp…"
                  : existingMatch
                  ? "Open conversation"
                  : "Start WhatsApp chat"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    portalTarget
  );
}
