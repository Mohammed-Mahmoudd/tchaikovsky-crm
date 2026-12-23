import type { InboxConversationLike, InboxFilter, InboxMode } from "./inboxFilters";

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export interface NormalizedWhatsAppPhone {
  digits: string;
  e164: string;
}

/**
 * Normalizes raw user phone input (including Arabic/Persian digits, spaces,
 * leading `00`, and local Egypt/Saudi/UAE mobile formats) into canonical digits + E.164.
 */
export function normalizeWhatsAppPhone(raw: string): NormalizedWhatsAppPhone | null {
  if (!raw) return null;
  const str = String(raw)
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)));
  let d = str.replace(/\D/g, "");
  if (!d) return null;

  if (d.startsWith("00")) d = d.slice(2);

  if (d.length === 11 && /^01[0125]/.test(d)) {
    d = "20" + d.slice(1);
  } else if (d.length === 10 && /^1[0125]/.test(d)) {
    d = "20" + d;
  } else if (d.length === 13 && /^2001[0125]/.test(d)) {
    d = "20" + d.slice(3);
  } else if (d.length === 10 && d.startsWith("05")) {
    d = "966" + d.slice(1);
  } else if (d.length === 9 && d.startsWith("5")) {
    d = "966" + d;
  } else if (d.length === 13 && d.startsWith("96605")) {
    d = "966" + d.slice(4);
  } else if (d.length === 13 && d.startsWith("97105")) {
    d = "971" + d.slice(4);
  }

  if (d.length < 7 || d.length > 15) return null;
  return { digits: d, e164: `+${d}` };
}

/**
 * Returns a normalized phone when the input is complete enough for automatic
 * real-time WhatsApp lookup, avoiding premature queries while a user is mid-typing
 * local prefixes (e.g. `0101234` or `050123`).
 */
export function isPhoneReadyForLiveLookup(raw: string): NormalizedWhatsAppPhone | null {
  const normalized = normalizeWhatsAppPhone(raw);
  if (!normalized) return null;

  const { digits } = normalized;
  if (digits.startsWith("0")) return null;

  if (/^201[0125]/.test(digits)) {
    return digits.length === 12 ? normalized : null;
  }
  if (/^9665/.test(digits) || /^9715/.test(digits) || /^9627/.test(digits)) {
    return digits.length === 12 ? normalized : null;
  }
  if (/^(?:965|974|973|968)/.test(digits)) {
    return digits.length === 11 ? normalized : null;
  }

  return digits.length >= 10 && digits.length <= 15 ? normalized : null;
}

export function validateWhatsAppContactPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Enter a phone number.";
  }
  if (!normalizeWhatsAppPhone(trimmed)) {
    return "Enter a valid phone number with country code (e.g. 01012345678 or +966501234567).";
  }
  return null;
}

export interface WhatsAppContactCandidate extends InboxConversationLike {
  id: string;
  name?: string | null;
  leadName?: string | null;
  profileName?: string | null;
  phone?: string | null;
  formPhone?: string | null;
}

function resolveCandidateInbox(conv: WhatsAppContactCandidate): InboxMode {
  const rawInbox = String(conv.inbox || "").trim().toLowerCase();
  const rawAccount = String(conv.whatsappAccount || "").trim().toLowerCase();
  const rawId = String(conv.id || conv.senderId || "").trim();
  if (rawInbox === "finance" || rawAccount === "finance" || rawId.startsWith("fin_")) {
    return "finance";
  }
  if (rawInbox === "operation" || rawAccount === "operation" || rawId.startsWith("op_")) {
    return "operation";
  }
  return "admissions";
}

function isGroupCandidate(conv: WhatsAppContactCandidate): boolean {
  if (conv.isGroup) return true;
  const rawId = String(conv.id || conv.senderId || "").trim().toLowerCase();
  return (
    rawId.startsWith("op_grp_") ||
    rawId.startsWith("fin_grp_") ||
    rawId.startsWith("grp_") ||
    rawId.endsWith("@g.us")
  );
}

/**
 * Finds an existing 1-on-1 WhatsApp conversation matching the entered phone number
 * inside the target inbox, preferring an exact canonical senderId match first.
 */
export function findExistingWhatsAppConversation<T extends WhatsAppContactCandidate>(
  conversations: ReadonlyArray<T>,
  phoneInput: string,
  inboxMode: InboxMode = "admissions"
): T | null {
  const normalized = normalizeWhatsAppPhone(phoneInput);
  if (!normalized) return null;

  const { digits, e164 } = normalized;
  const canonicalId =
    inboxMode === "operation"
      ? `op_${digits}`
      : inboxMode === "finance"
      ? `fin_${digits}`
      : digits;

  let fallbackMatch: T | null = null;

  for (let i = 0; i < conversations.length; i += 1) {
    const conv = conversations[i];
    if (!conv || isGroupCandidate(conv)) continue;
    if (resolveCandidateInbox(conv) !== inboxMode) continue;
    if (String(conv.channel || "").trim().toUpperCase() !== "WA") continue;

    if (conv.id === canonicalId || conv.senderId === canonicalId) {
      return conv;
    }

    if (!fallbackMatch) {
      const phoneMatches =
        conv.phone === e164 ||
        conv.phone === digits ||
        (typeof conv.phone === "string" &&
          normalizeWhatsAppPhone(conv.phone)?.digits === digits);
      const formPhoneMatches =
        inboxMode === "admissions" &&
        typeof conv.formPhone === "string" &&
        (conv.formPhone === digits ||
          normalizeWhatsAppPhone(conv.formPhone)?.digits === digits);

      if (phoneMatches || formPhoneMatches) {
        fallbackMatch = conv;
      }
    }
  }

  return fallbackMatch;
}

/**
 * Selects the inbox filter tab that ensures an opened WhatsApp conversation
 * is visible in the conversation list (matching Archived, DONE, or main inbox).
 */
export function resolveInboxFilterForOpenedConversation(
  conv: InboxConversationLike | null | undefined,
  currentFilter: InboxFilter
): InboxFilter {
  if (conv?.isArchived) {
    return "Archived";
  }
  if (conv?.isDone) {
    return "DONE";
  }
  if (currentFilter === "All" || currentFilter === "WA") {
    return currentFilter;
  }
  return "All";
}

export function formatWhatsAppOpenError(
  code?: string | null,
  fallbackMessage?: string | null
): string {
  switch (code) {
    case "NO_WHATSAPP_ACCOUNT":
      return "This phone number does not have a WhatsApp account. Check the number and country code, then try again.";
    case "WHATSAPP_DISCONNECTED":
      return "Admissions WhatsApp is not connected. Reconnect WhatsApp, then try again.";
    case "WHATSAPP_CHECK_TIMEOUT":
    case "WHATSAPP_CHECK_FAILED":
      return "Could not verify this WhatsApp number right now. Please try again.";
    case "INVALID_PHONE":
      return "Enter a valid phone number with country code (e.g. 01012345678 or +966501234567).";
    default: {
      const clean = typeof fallbackMessage === "string" ? fallbackMessage.trim() : "";
      return clean || "Unable to open this WhatsApp conversation right now. Please try again.";
    }
  }
}

