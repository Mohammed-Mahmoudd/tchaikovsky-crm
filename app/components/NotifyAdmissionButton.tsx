"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, BellPlus, Check, Users, X } from "lucide-react";
import { useNotifications } from "../context/NotificationsContext";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { getRoleDisplayName } from "./AuthProvider";
import {
  MAX_NOTIFICATION_NOTE_LENGTH,
  type NotificationRecipientOption,
  type NotificationRecipientScope,
  getChannelBadgeLabel,
  resolvePreselectedRecipientId,
} from "../utils/notifications";

export interface NotifyAdmissionConversationSummary {
  id: string;
  name?: string;
  leadName?: string;
  profileName?: string;
  phone?: string;
  channel?: string;
  agent?: string;
}

export interface NotifyAdmissionModalProps {
  conversation: NotifyAdmissionConversationSummary;
  onClose: () => void;
  onSent?: (deliveredCount: number) => void;
}

export interface NotifyAdmissionButtonProps {
  conversation: NotifyAdmissionConversationSummary;
  compact?: boolean;
}

function getConversationLabel(conv: NotifyAdmissionConversationSummary): string {
  const candidates = [conv.leadName, conv.name, conv.profileName, conv.phone];
  for (const val of candidates) {
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return "Lead";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function NotifyAdmissionModal({
  conversation,
  onClose,
  onSent,
}: NotifyAdmissionModalProps) {
  const { isChairman, loadRecipients, sendNotification } = useNotifications();
  const titleId = useId();
  const noteId = useId();
  const errorId = useId();

  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const isMountedRef = useRef(true);

  const [recipients, setRecipients] = useState<NotificationRecipientOption[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scope, setScope] = useState<NotificationRecipientScope>("selected");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const closeModal = useCallback(() => {
    if (submitting) return;
    onClose();
  }, [submitting, onClose]);

  useMobileBackLayer({
    id: `notify-admission-modal-${conversation.id}`,
    active: !submitting,
    onBack: closeModal,
    scope: "overlay",
  });

  const fetchRecipientList = useCallback(
    async (force = false) => {
      setLoadingRecipients(true);
      setLoadError(null);
      try {
        const list = await loadRecipients(force);
        if (!isMountedRef.current) return;
        setRecipients(list);
        const preselected = resolvePreselectedRecipientId(list, conversation.agent);
        setSelectedIds((prev) => {
          if (prev.length > 0) {
            return prev.filter((id) => list.some((r) => r.id === id));
          }
          return preselected ? [preselected] : [];
        });
      } catch (err) {
        if (!isMountedRef.current) return;
        setLoadError(
          err instanceof Error ? err.message : "Could not load Admissions officers."
        );
      } finally {
        if (isMountedRef.current) {
          setLoadingRecipients(false);
        }
      }
    },
    [conversation.agent, loadRecipients]
  );

  useEffect(() => {
    let active = true;
    loadRecipients(false)
      .then((list) => {
        if (!active || !isMountedRef.current) return;
        setRecipients(list);
        const preselected = resolvePreselectedRecipientId(list, conversation.agent);
        setSelectedIds(preselected ? [preselected] : []);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active || !isMountedRef.current) return;
        setLoadError(
          err instanceof Error ? err.message : "Could not load Admissions officers."
        );
      })
      .finally(() => {
        if (active && isMountedRef.current) {
          setLoadingRecipients(false);
        }
      });
    return () => {
      active = false;
    };
  }, [conversation.agent, loadRecipients]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        closeModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [submitting, closeModal]);

  const toggleRecipient = (id: string) => {
    setFormError(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (scope === "selected" && selectedIds.length === 0) {
      setFormError("Select at least one Admission officer, or choose All Admissions.");
      return;
    }

    if (note.trim().length > MAX_NOTIFICATION_NOTE_LENGTH) {
      setFormError(`Note must be ${MAX_NOTIFICATION_NOTE_LENGTH} characters or fewer.`);
      noteRef.current?.focus();
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const res = await sendNotification({
        conversationId: conversation.id,
        recipientScope: scope,
        recipientUserIds: scope === "selected" ? selectedIds : [],
        note: note.trim(),
      });
      if (!isMountedRef.current) return;
      if (!res.ok) {
        setFormError(res.error || "Could not send notification. Please try again.");
        return;
      }
      const count =
        res.deliveredRecipients ??
        (scope === "selected" ? selectedIds.length : recipients.length);
      onClose();
      onSent?.(count);
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  };

  if (!isChairman) return null;

  const displayName = getConversationLabel(conversation);
  const channelLabel = getChannelBadgeLabel(conversation.channel);
  const portalTarget = typeof document !== "undefined" ? document.body : null;
  if (!portalTarget) return null;

  return createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={closeModal}
          >
            <form
              onSubmit={(e) => void handleSubmit(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md max-h-[90dvh] rounded-t-2xl sm:rounded-xl overflow-hidden flex flex-col"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-main)",
                boxShadow: "var(--shadow-card), 0 18px 40px rgba(0, 0, 0, 0.2)",
                color: "var(--text-primary)",
                paddingBottom: "env(safe-area-inset-bottom)",
              }}
            >
              {/* Header */}
              <div
                className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
                style={{ borderBottom: "1px solid var(--border-main)" }}
              >
                <div className="min-w-0">
                  <h2 id={titleId} className="text-sm font-semibold">
                    Notify Admissions
                  </h2>
                  <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                    <span
                      className="text-xs truncate"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {displayName}
                    </span>
                    <span
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0"
                      style={{
                        background: "var(--bg-pill)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {channelLabel}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={closeModal}
                  aria-label="Close dialog"
                  className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center rounded-md cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 space-y-4 overflow-y-auto min-h-0">
                {/* Recipient scope */}
                <fieldset className="space-y-2">
                  <legend className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    Recipients
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setScope("selected");
                        setFormError(null);
                      }}
                      className="min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                      style={
                        scope === "selected"
                          ? {
                              background: "var(--bg-selected)",
                              color: "var(--bg-banner)",
                              border: "1px solid var(--bg-banner)",
                            }
                          : {
                              background: "var(--bg-input)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-input)",
                            }
                      }
                    >
                      Specific officers
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScope("all_admissions");
                        setFormError(null);
                      }}
                      className="min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      style={
                        scope === "all_admissions"
                          ? {
                              background: "var(--bg-selected)",
                              color: "var(--bg-banner)",
                              border: "1px solid var(--bg-banner)",
                            }
                          : {
                              background: "var(--bg-input)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-input)",
                            }
                      }
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        All Admissions{recipients.length > 0 ? ` (${recipients.length})` : ""}
                      </span>
                    </button>
                  </div>
                </fieldset>

                {/* Officer checklist */}
                {scope === "selected" && (
                  <div className="space-y-1.5">
                    {loadingRecipients && recipients.length === 0 ? (
                      <div className="space-y-1.5">
                        {[0, 1, 2].map((i) => (
                          <div
                            key={i}
                            className="h-11 rounded-lg animate-pulse"
                            style={{ background: "var(--bg-pill)" }}
                          />
                        ))}
                      </div>
                    ) : loadError ? (
                      <div
                        className="rounded-lg p-3 flex items-center justify-between gap-2 text-xs"
                        style={{
                          background: "var(--label-red-bg)",
                          color: "var(--label-red-text)",
                          border: "1px solid var(--label-red-border)",
                        }}
                      >
                        <span className="truncate">{loadError}</span>
                        <button
                          type="button"
                          onClick={() => void fetchRecipientList(true)}
                          className="font-semibold underline shrink-0 cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : recipients.length === 0 ? (
                      <p className="text-xs py-2" style={{ color: "var(--text-secondary)" }}>
                        No active Admissions officers found.
                      </p>
                    ) : (
                      <ul
                        className="max-h-48 overflow-y-auto rounded-lg divide-y"
                        style={{
                          border: "1px solid var(--border-main)",
                          background: "var(--bg-panel)",
                        }}
                      >
                        {recipients.map((officer) => {
                          const checked = selectedIds.includes(officer.id);
                          const isAssignedOfficer =
                            typeof conversation.agent === "string" &&
                            conversation.agent.trim().toLowerCase() ===
                              officer.name.trim().toLowerCase();

                          return (
                            <li key={officer.id} style={{ borderColor: "var(--border-main)" }}>
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={checked}
                                onClick={() => toggleRecipient(officer.id)}
                                className="w-full min-h-[44px] px-3 py-2 flex items-center gap-2.5 text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                                style={{
                                  background: checked ? "var(--bg-selected)" : "transparent",
                                }}
                              >
                                <span
                                  className="w-4 h-4 rounded flex items-center justify-center shrink-0"
                                  style={
                                    checked
                                      ? {
                                          background: "var(--bg-banner)",
                                          border: "1px solid var(--bg-banner)",
                                          color: "#ffffff",
                                        }
                                      : {
                                          background: "var(--bg-card)",
                                          border: "1px solid var(--border-input)",
                                        }
                                  }
                                >
                                  {checked && <Check className="w-3 h-3" aria-hidden="true" />}
                                </span>
                                <span
                                  className="w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 overflow-hidden"
                                  style={{
                                    background: "var(--bg-pill)",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  {officer.avatar ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={officer.avatar}
                                      alt=""
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    getInitials(officer.name)
                                  )}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="text-xs font-medium truncate"
                                      style={{ color: "var(--text-primary)" }}
                                    >
                                      {officer.name}
                                    </span>
                                    {isAssignedOfficer && (
                                      <span
                                        className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
                                        style={{
                                          background: "var(--bg-pill)",
                                          color: "var(--text-secondary)",
                                        }}
                                      >
                                        Assigned
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    className="text-[11px] truncate"
                                    style={{ color: "var(--text-muted)" }}
                                  >
                                    {getRoleDisplayName(officer.role)}
                                  </div>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                {/* Note */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={noteId}
                      className="text-xs font-medium"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Note (optional)
                    </label>
                    <span
                      className="text-[11px] tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {note.length}/{MAX_NOTIFICATION_NOTE_LENGTH}
                    </span>
                  </div>
                  <textarea
                    ref={noteRef}
                    id={noteId}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    rows={3}
                    maxLength={MAX_NOTIFICATION_NOTE_LENGTH}
                    placeholder="What should Admissions follow up on?"
                    className="w-full px-3 py-2 rounded-lg text-base sm:text-sm outline-none resize-none focus:ring-2 focus:ring-[var(--bg-banner)]"
                    style={{
                      background: "var(--bg-input)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>

                {formError && (
                  <p
                    id={errorId}
                    role="alert"
                    className="flex items-start gap-1.5 text-xs"
                    style={{ color: "var(--label-red-text)" }}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{formError}</span>
                  </p>
                )}
              </div>

              {/* Footer */}
              <div
                className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 py-3 shrink-0"
                style={{
                  borderTop: "1px solid var(--border-main)",
                  background: "var(--bg-panel)",
                }}
              >
                <button
                  type="button"
                  disabled={submitting}
                  onClick={closeModal}
                  className="min-h-[44px] sm:min-h-[36px] px-4 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-50"
                  style={{
                    background: "var(--bg-card)",
                    color: "var(--text-primary)",
                    border: "1px solid var(--border-input)",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || (scope === "all_admissions" && recipients.length === 0 && !loadingRecipients)}
                  className="min-h-[44px] sm:min-h-[36px] px-4 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ background: "var(--bg-banner)" }}
                >
                  {submitting ? "Sending…" : "Send notification"}
                </button>
              </div>
            </form>
          </div>,
          portalTarget
  );
}

export function NotifyAdmissionButton({
  conversation,
  compact = false,
}: NotifyAdmissionButtonProps) {
  const { isChairman } = useNotifications();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  if (!isChairman) return null;
  const portalTarget = typeof document !== "undefined" ? document.body : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Notify Admissions about this conversation"
        title="Notify Admissions"
        className={`min-w-[44px] min-h-[44px] md:min-w-[32px] md:min-h-[32px] flex items-center justify-center gap-1.5 rounded-md transition-colors cursor-pointer shrink-0 hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${
          compact ? "p-1.5" : "px-2 py-1.5"
        }`}
        style={{ color: "var(--text-secondary)" }}
      >
        <BellPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
        {!compact && (
          <span className="hidden lg:inline text-xs font-medium">Notify</span>
        )}
      </button>

      {sentNotice &&
        portalTarget &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed z-[95] right-4 bottom-20 md:bottom-5 px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2"
            style={{
              background: "var(--bg-card)",
              color: "var(--label-teal-text)",
              border: "1px solid var(--border-main)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{sentNotice}</span>
          </div>,
          portalTarget
        )}

      {isOpen && (
        <NotifyAdmissionModal
          conversation={conversation}
          onClose={() => {
            setIsOpen(false);
            requestAnimationFrame(() => triggerRef.current?.focus());
          }}
          onSent={(count) => {
            setSentNotice(
              count === 1
                ? "Notification sent to 1 officer."
                : `Notification sent to ${count} officers.`
            );
            if (successTimerRef.current) clearTimeout(successTimerRef.current);
            successTimerRef.current = setTimeout(() => {
              setSentNotice(null);
            }, 3500);
          }}
        />
      )}
    </>
  );
}

