const PLACEHOLDER_LEAD_NAMES = new Set([
  "WhatsApp User",
  "WhatsApp Contact",
  "Messenger User",
  "Instagram User",
  "TikTok User",
]);

const E164_PHONE_REGEX = /^\+\d{7,13}$/;
const DIGITS_ONLY_REGEX = /^\+?\d+$/;
const MAX_LEAD_NAME_LENGTH = 120;

/**
 * Matches a redundant leading school prefix on WhatsApp group titles (including common
 * spelling variations and Arabic forms) followed by a separator (`|`, `-`, `:`, `/`, etc.).
 * Used purely for compact card display without altering stored group names.
 */
const GROUP_SCHOOL_PREFIX_REGEX =
  /^(?:(?:t?cha?i?kov?e?sk[iy]+)(?:\s+(?:music\s+)?(?:school|academy|music))?|(?:(?:مدرسة|أكاديمية|اكاديمية)\s+)?تشايكوفسك[يى])\s*[|｜:\-/–—•·]+\s*/i;

export interface RawConversationLeadFields {
  channel?: unknown;
  inbox?: unknown;
  whatsappAccount?: unknown;
  name?: unknown;
  leadName?: unknown;
  phone?: unknown;
  senderId?: unknown;
  id?: unknown;
  isGroup?: boolean | null;
  source?: unknown;
}

export interface ResolvedConversationLeadNames {
  name: string;
  leadName?: string;
  profileName?: string;
}

export interface LeadNameSource {
  leadName?: string;
  profileName?: string;
  name?: string;
  phone?: string;
  id?: string;
}

export type LeadNameValidationResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Return true if the value is empty, a generic channel placeholder, or pure digits/phone.
 */
export function isPlaceholderLeadName(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_LEAD_NAMES.has(trimmed)) return true;
  if (DIGITS_ONLY_REGEX.test(trimmed)) return true;
  return false;
}

function cleanRealLeadName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || isPlaceholderLeadName(trimmed)) return undefined;
  return trimmed;
}

/**
 * Return true when an agent explicitly edited/confirmed this conversation's lead name.
 */
export function hasAgentEditedLeadName(source: unknown): boolean {
  if (!source || typeof source !== "object") return false;
  const record = source as Record<string, unknown>;
  if (cleanRealLeadName(record.editedLeadName)) return true;
  return record.leadNameEdited === true;
}

/**
 * Extract the agent-edited lead name stored on `source` (if any).
 */
export function getAgentEditedLeadName(raw: RawConversationLeadFields): string | undefined {
  if (!raw.source || typeof raw.source !== "object") return undefined;
  const record = raw.source as Record<string, unknown>;
  const fromSource = cleanRealLeadName(record.editedLeadName);
  if (fromSource) return fromSource;
  if (record.leadNameEdited === true) {
    return cleanRealLeadName(raw.leadName) || cleanRealLeadName(raw.name);
  }
  return undefined;
}

function isDedicatedWhatsAppLead(raw: RawConversationLeadFields): boolean {
  const inboxVal =
    typeof raw.inbox === "string"
      ? raw.inbox.trim().toLowerCase()
      : typeof raw.whatsappAccount === "string"
      ? raw.whatsappAccount.trim().toLowerCase()
      : "";
  if (inboxVal === "operation" || inboxVal === "finance") return true;

  const rawSenderStr = String(raw.senderId || raw.id || "").trim().toLowerCase();
  return rawSenderStr.startsWith("op_") || rawSenderStr.startsWith("fin_");
}

/**
 * Resolve normalized `name`, `leadName`, and `profileName` fields for a conversation.
 *
 * On Admissions WhatsApp, unedited leads always display their phone number across Inbox list,
 * Pipeline cards, and Audition slots—even when a Meta Lead Form, Adham AI, or WhatsApp push-name
 * populated `leadName`/`name`. Only when an agent explicitly edits the lead name does the edited
 * name replace the phone number across all screens.
 *
 * On dedicated WhatsApp inboxes (Operation & Finance), neither Meta Lead Forms nor Adham AI run,
 * and WhatsApp push-names only populate `name` (never `leadName`). Therefore any real `leadName`
 * on Operation/Finance came from staff and is promoted directly to the primary display name.
 */
export function resolveConversationLeadNames(
  raw: RawConversationLeadFields
): ResolvedConversationLeadNames {
  const agentEditedName = getAgentEditedLeadName(raw);
  if (agentEditedName) {
    return {
      name: agentEditedName,
      leadName: agentEditedName,
      profileName: agentEditedName,
    };
  }

  const realLeadName = cleanRealLeadName(raw.leadName);
  const channel = typeof raw.channel === "string" ? raw.channel : "";

  if (channel === "WA") {
    const rawSenderStr = String(raw.senderId || raw.id || "").trim().toLowerCase();
    const isGroup =
      Boolean(raw.isGroup) ||
      rawSenderStr.startsWith("op_grp_") ||
      rawSenderStr.startsWith("fin_grp_") ||
      rawSenderStr.startsWith("grp_") ||
      rawSenderStr.endsWith("@g.us");

    if (isGroup) {
      const rawGroupName = typeof raw.name === "string" ? raw.name.trim() : "";
      const groupName =
        cleanRealLeadName(rawGroupName) ||
        realLeadName ||
        (rawGroupName && rawGroupName !== "WhatsApp Group" ? rawGroupName : "") ||
        "WhatsApp Group";
      return {
        name: groupName,
        profileName: undefined,
        leadName: realLeadName,
      };
    }

    if (realLeadName && isDedicatedWhatsAppLead(raw)) {
      return {
        name: realLeadName,
        leadName: realLeadName,
        profileName: realLeadName,
      };
    }

    const phoneStr = typeof raw.phone === "string" ? raw.phone.trim() : "";
    const senderDigits = String(raw.senderId || "")
      .replace(/^op_/, "")
      .replace(/\D/g, "");
    const pushName = cleanRealLeadName(raw.name);

    let resolvedName = "WhatsApp Contact";
    if (E164_PHONE_REGEX.test(phoneStr)) {
      resolvedName = phoneStr;
    } else if (senderDigits.length >= 7 && senderDigits.length <= 13) {
      resolvedName = `+${senderDigits}`;
    } else if (pushName) {
      resolvedName = pushName;
    }

    return {
      name: resolvedName,
      profileName: realLeadName || pushName,
      leadName: realLeadName,
    };
  }

  const rawName = typeof raw.name === "string" ? raw.name.trim() : "";
  const isFakeLid = /^\+\d{13,}$/.test(rawName);
  const isNonHuman =
    !rawName || PLACEHOLDER_LEAD_NAMES.has(rawName) || isFakeLid || DIGITS_ONLY_REGEX.test(rawName);

  if (!isNonHuman) {
    return {
      name: rawName,
      profileName: realLeadName,
      leadName: realLeadName,
    };
  }

  if (channel === "FB") {
    return {
      name: realLeadName || rawName || "Messenger User",
      profileName: realLeadName,
      leadName: realLeadName,
    };
  }
  if (channel === "IG") {
    return {
      name: realLeadName || rawName || "Instagram User",
      profileName: realLeadName,
      leadName: realLeadName,
    };
  }
  if (channel === "TT") {
    return {
      name: realLeadName || rawName || "TikTok User",
      profileName: realLeadName,
      leadName: realLeadName,
    };
  }

  const validPhone =
    typeof raw.phone === "string" && E164_PHONE_REGEX.test(raw.phone.trim())
      ? raw.phone.trim()
      : null;
  const senderStr = typeof raw.senderId === "string" ? raw.senderId.replace(/^op_/, "") : "";
  const derivedDigits = senderStr.replace(/\D/g, "");
  const derivedPhone =
    senderStr && senderStr.length <= 13 && derivedDigits.length >= 7 ? `+${derivedDigits}` : null;
  const fallbackPhone = typeof raw.phone === "string" && raw.phone.trim() ? raw.phone.trim() : null;

  return {
    name:
      realLeadName ||
      validPhone ||
      (!isFakeLid && !PLACEHOLDER_LEAD_NAMES.has(rawName) && rawName ? rawName : null) ||
      derivedPhone ||
      fallbackPhone ||
      "WhatsApp Contact",
    profileName: realLeadName,
    leadName: realLeadName,
  };
}

/**
 * Compute the display name shown and edited in the lead details header.
 */
export function getEditableLeadDisplayName(source: LeadNameSource): string {
  return (
    cleanRealLeadName(source.leadName) ||
    cleanRealLeadName(source.profileName) ||
    cleanRealLeadName(source.name) ||
    (typeof source.name === "string" && source.name.trim()) ||
    (typeof source.phone === "string" && source.phone.trim()) ||
    (typeof source.id === "string" && source.id.trim()) ||
    ""
  );
}

/**
 * Validate and normalize an edited lead name before saving.
 */
export function validateLeadNameInput(raw: string): LeadNameValidationResult {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return { ok: false, error: "Lead name cannot be empty." };
  }
  if (trimmed.length > MAX_LEAD_NAME_LENGTH) {
    return {
      ok: false,
      error: `Lead name must be ${MAX_LEAD_NAME_LENGTH} characters or fewer.`,
    };
  }
  if (isPlaceholderLeadName(trimmed)) {
    return {
      ok: false,
      error: "Enter a real lead name rather than a phone number or placeholder.",
    };
  }
  return { ok: true, value: trimmed };
}

/**
 * Compute the display name shown inside Inbox list cards without mutating the
 * underlying conversation/group name. For WhatsApp groups that begin with a repeated
 * school prefix (e.g. `Tchaikovsky | Rayana Alajmi`), strips only that leading prefix
 * so staff can immediately identify the student or topic.
 */
export function getInboxCardDisplayName(
  name: string | null | undefined,
  isGroup = false
): string {
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed || !isGroup) return trimmed;

  const stripped = trimmed.replace(GROUP_SCHOOL_PREFIX_REGEX, "").trim();
  return stripped || trimmed;
}

export interface EditedLeadNameSource extends Record<string, unknown> {
  campaign?: string;
  leadNameEdited: true;
  editedLeadName: string;
  leadNameEditedAt: string;
}

/**
 * Merge staff-edited lead name metadata onto a conversation `source` value safely,
 * promoting string sources (e.g. `"direct"`) to an object while preserving existing fields.
 */
export function stampEditedLeadNameOnSource(
  currentSource: unknown,
  editedLeadName: string,
  editedAtIso: string
): EditedLeadNameSource {
  const base: Record<string, unknown> =
    typeof currentSource === "object" && currentSource !== null && !Array.isArray(currentSource)
      ? { ...(currentSource as Record<string, unknown>) }
      : {
          campaign:
            typeof currentSource === "string" &&
            currentSource.trim() &&
            currentSource.trim().toLowerCase() !== "direct"
              ? currentSource.trim()
              : "Organic / Direct",
        };
  return {
    ...base,
    leadNameEdited: true,
    editedLeadName,
    leadNameEditedAt: editedAtIso,
  };
}

/**
 * Build the update payload when an agent explicitly edits a lead name.
 */
export function buildLeadNamePatchUpdates(newName: string): {
  name: string;
  leadName: string;
  leadNameEdited: true;
} {
  return {
    name: newName,
    leadName: newName,
    leadNameEdited: true,
  };
}
