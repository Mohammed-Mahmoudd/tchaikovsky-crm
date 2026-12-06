import type { InboxMode } from "./inboxFilters";

const INBOX_ID_PREFIX_RE = /^(?:fin_grp_|op_grp_|fin_|op_|grp_)/;
const HEX_ID_QUERY_RE = /^[0-9a-f]{6,}$/;
const PHONE_LIKE_QUERY_RE = /^[\d+\-().\s]+$/;

/**
 * Converts Eastern Arabic (`٠-٩`) and Extended Arabic-Indic (`۰-۹`) numerals to ASCII `0-9`
 * so phone numbers typed on Arabic keyboards match stored E.164 / local digits cleanly.
 */
export function normalizeNumerals(str: string): string {
  if (!str) return "";
  return str
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * Normalizes Arabic and Latin text for lightning-fast, fault-tolerant search.
 * Handles Arabic hamzas, ta marbuta, alef maksura, diacritics, Arabic numerals, and case variations.
 */
export function normalizeSearchText(str: string): string {
  if (!str) return "";
  return normalizeNumerals(str)
    .toLowerCase()
    .trim()
    .replace(/[إأآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىي]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[\u064B-\u065F\u0670]/g, ""); // Arabic tashkeel / harakat
}

export interface LeadSearchable {
  id?: string;
  _id?: string;
  metaSenderId?: string;
  inbox?: string | null;
  whatsappAccount?: string | null;
  isGroup?: boolean | null;
  name?: string;
  profileName?: string;
  leadName?: string;
  phone?: string;
  formPhone?: string;
  agent?: string;
  channel?: string;
  labels?: ReadonlyArray<string>;
}

interface CachedLeadSearchIndex {
  id: string | undefined;
  _id: string | undefined;
  metaSenderId: string | undefined;
  name: string | undefined;
  profileName: string | undefined;
  leadName: string | undefined;
  phone: string | undefined;
  formPhone: string | undefined;
  idLower: string;
  strippedIdLower: string;
  strippedIdDigits: string;
  mongoIdLower: string;
  metaIdLower: string;
  nameNorm: string;
  profileNameNorm: string;
  leadNameNorm: string;
  combinedNamesNorm: string;
  phoneDigits: string;
  formPhoneDigits: string;
}

export interface ParsedSearchQuery {
  raw: string;
  rawLower: string;
  normQ: string;
  tokens: string[];
  qDigits: string;
  strippedZero: string;
  hasExplicitIdPrefix: boolean;
  isHexIdQuery: boolean;
  isPhoneLikeQuery: boolean;
}

export type LeadSearchScore = 0 | 1 | 2 | 3;

const leadIndexCache = new WeakMap<LeadSearchable, CachedLeadSearchIndex>();
const normalizedLabelMapCache = new WeakMap<
  ReadonlyMap<string, string>,
  Map<string, string>
>();
let lastParsedQuery: ParsedSearchQuery | null = null;

function extractAsciiDigits(value?: string): string {
  if (!value) return "";
  return normalizeNumerals(value).replace(/[^\d]/g, "");
}

function getLeadSearchIndex(conv: LeadSearchable): CachedLeadSearchIndex {
  const cached = leadIndexCache.get(conv);
  if (
    cached &&
    cached.id === conv.id &&
    cached._id === conv._id &&
    cached.metaSenderId === conv.metaSenderId &&
    cached.name === conv.name &&
    cached.profileName === conv.profileName &&
    cached.leadName === conv.leadName &&
    cached.phone === conv.phone &&
    cached.formPhone === conv.formPhone
  ) {
    return cached;
  }

  const nameNorm = conv.name ? normalizeSearchText(conv.name) : "";
  const profileNameNorm = conv.profileName ? normalizeSearchText(conv.profileName) : "";
  const leadNameNorm = conv.leadName ? normalizeSearchText(conv.leadName) : "";

  const nameParts: string[] = [];
  if (nameNorm) nameParts.push(nameNorm);
  if (profileNameNorm && profileNameNorm !== nameNorm) nameParts.push(profileNameNorm);
  if (leadNameNorm && leadNameNorm !== nameNorm && leadNameNorm !== profileNameNorm) {
    nameParts.push(leadNameNorm);
  }

  const idLower = String(conv.id || "").trim().toLowerCase();
  const strippedIdLower = idLower.replace(INBOX_ID_PREFIX_RE, "");

  const next: CachedLeadSearchIndex = {
    id: conv.id,
    _id: conv._id,
    metaSenderId: conv.metaSenderId,
    name: conv.name,
    profileName: conv.profileName,
    leadName: conv.leadName,
    phone: conv.phone,
    formPhone: conv.formPhone,
    idLower,
    strippedIdLower,
    strippedIdDigits: strippedIdLower.replace(/[^\d]/g, ""),
    mongoIdLower: conv._id ? String(conv._id).trim().toLowerCase() : "",
    metaIdLower: conv.metaSenderId ? String(conv.metaSenderId).trim().toLowerCase() : "",
    nameNorm,
    profileNameNorm,
    leadNameNorm,
    combinedNamesNorm: nameParts.join(" "),
    phoneDigits: extractAsciiDigits(conv.phone),
    formPhoneDigits: extractAsciiDigits(conv.formPhone),
  };
  leadIndexCache.set(conv, next);
  return next;
}

function getNormalizedLabelMap(
  labelNameMap: ReadonlyMap<string, string>
): Map<string, string> {
  const cached = normalizedLabelMapCache.get(labelNameMap);
  if (cached && cached.size === labelNameMap.size) {
    return cached;
  }
  const normalized = new Map<string, string>();
  labelNameMap.forEach((name, id) => {
    const norm = normalizeSearchText(name);
    if (norm) normalized.set(id, norm);
  });
  normalizedLabelMapCache.set(labelNameMap, normalized);
  return normalized;
}

/** Parses and caches a search query once so scanning thousands of conversations allocates nothing. */
export function compileLeadSearchQuery(query: string): ParsedSearchQuery {
  if (lastParsedQuery && lastParsedQuery.raw === query) {
    return lastParsedQuery;
  }
  const cleanQ = normalizeNumerals(query).trim();
  const rawLower = cleanQ.toLowerCase();
  const normQ = normalizeSearchText(cleanQ);
  const tokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];
  const qDigits = cleanQ.replace(/[^\d]/g, "");
  const strippedZero =
    qDigits.startsWith("0") && qDigits.length >= 4
      ? qDigits.replace(/^0+/, "")
      : "";

  const parsed: ParsedSearchQuery = {
    raw: query,
    rawLower,
    normQ,
    tokens,
    qDigits,
    strippedZero,
    hasExplicitIdPrefix: rawLower.includes("_"),
    isHexIdQuery: HEX_ID_QUERY_RE.test(rawLower),
    isPhoneLikeQuery: qDigits.length >= 3 && PHONE_LIKE_QUERY_RE.test(cleanQ),
  };
  lastParsedQuery = parsed;
  return parsed;
}

/**
 * Builds a fast ID -> label name lookup map for `matchLeadSearch`.
 */
export function buildLabelNameMap(
  catalog: ReadonlyArray<{ id: string; name: string }>
): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < catalog.length; i += 1) {
    const item = catalog[i];
    if (!item || !item.id || !item.name) continue;
    map.set(item.id, item.name);
  }
  return map;
}

function matchesWordOrStartPrefix(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return haystack.startsWith(needle) || haystack.includes(` ${needle}`);
}

/**
 * Evaluates how strongly a conversation matches a parsed search query:
 * - `3`: Exact ID, exact normalized name, or exact phone match
 * - `2`: Word/name prefix match, phone digit match, ID prefix match, or exact label match
 * - `1`: Substring or multi-token match across name, ID, or assigned labels
 * - `0`: No match
 *
 * Pre-indexes normalized fields via WeakMap for sub-millisecond filtering across thousands of leads.
 */
export function scoreLeadSearchMatch(
  conv: LeadSearchable,
  parsed: ParsedSearchQuery,
  normLabelMap?: ReadonlyMap<string, string>
): LeadSearchScore {
  if (!parsed.rawLower) return 1;

  const idx = getLeadSearchIndex(conv);
  let bestScore: LeadSearchScore = 0;

  // 1. Lead ID / senderId / Mongo _id / unified Meta PSID
  // Internal inbox routing prefixes (`fin_`, `op_`, `grp_`) only match when the user explicitly includes `_`
  // so typing "fin" in Finance Inbox or "op" in Operation Inbox does not falsely match every conversation.
  if (
    idx.strippedIdLower === parsed.rawLower ||
    (parsed.hasExplicitIdPrefix && idx.idLower === parsed.rawLower) ||
    (idx.metaIdLower && idx.metaIdLower === parsed.rawLower) ||
    (idx.mongoIdLower && idx.mongoIdLower === parsed.rawLower)
  ) {
    return 3;
  }

  if (
    idx.strippedIdLower.startsWith(parsed.rawLower) ||
    (parsed.hasExplicitIdPrefix && idx.idLower.startsWith(parsed.rawLower)) ||
    (idx.metaIdLower && idx.metaIdLower.startsWith(parsed.rawLower))
  ) {
    bestScore = 2;
  } else if (
    idx.strippedIdLower.includes(parsed.rawLower) ||
    (parsed.hasExplicitIdPrefix && idx.idLower.includes(parsed.rawLower)) ||
    (idx.metaIdLower && idx.metaIdLower.includes(parsed.rawLower)) ||
    (parsed.isHexIdQuery && idx.mongoIdLower && idx.mongoIdLower.includes(parsed.rawLower))
  ) {
    bestScore = 1;
  }

  // 2. Normalized Name match across display name, WA profileName, and Meta form leadName
  if (parsed.normQ) {
    if (
      idx.nameNorm === parsed.normQ ||
      idx.leadNameNorm === parsed.normQ ||
      idx.profileNameNorm === parsed.normQ
    ) {
      return 3;
    }
    if (bestScore < 2 && matchesWordOrStartPrefix(idx.combinedNamesNorm, parsed.normQ)) {
      bestScore = 2;
    } else if (bestScore < 1 && idx.combinedNamesNorm.includes(parsed.normQ)) {
      bestScore = 1;
    }
  }

  // 3. Phone number match (digits-only comparison + local leading-zero normalization)
  if (parsed.isPhoneLikeQuery) {
    const matchesExactDigits =
      idx.phoneDigits === parsed.qDigits ||
      (idx.formPhoneDigits !== "" && idx.formPhoneDigits === parsed.qDigits) ||
      (idx.strippedIdDigits !== "" && idx.strippedIdDigits === parsed.qDigits) ||
      (parsed.strippedZero.length >= 8 &&
        (idx.phoneDigits.endsWith(parsed.strippedZero) ||
          (idx.formPhoneDigits !== "" && idx.formPhoneDigits.endsWith(parsed.strippedZero)) ||
          (idx.strippedIdDigits !== "" && idx.strippedIdDigits.endsWith(parsed.strippedZero))));
    if (matchesExactDigits) {
      return 3;
    }

    if (bestScore < 2) {
      const matchesPartialDigits =
        idx.phoneDigits.includes(parsed.qDigits) ||
        (idx.formPhoneDigits !== "" && idx.formPhoneDigits.includes(parsed.qDigits)) ||
        (idx.strippedIdDigits !== "" && idx.strippedIdDigits.includes(parsed.qDigits)) ||
        (parsed.strippedZero.length >= 3 &&
          (idx.phoneDigits.includes(parsed.strippedZero) ||
            (idx.formPhoneDigits !== "" && idx.formPhoneDigits.includes(parsed.strippedZero)) ||
            (idx.strippedIdDigits !== "" && idx.strippedIdDigits.includes(parsed.strippedZero))));
      if (matchesPartialDigits) {
        bestScore = 2;
      }
    }
  }

  // 4. Assigned label match + multi-token match across name, labels, and phone digits
  let labelNames: string[] | null = null;
  if (normLabelMap && Array.isArray(conv.labels) && conv.labels.length > 0) {
    for (let i = 0; i < conv.labels.length; i += 1) {
      const normLabel = normLabelMap.get(conv.labels[i]);
      if (!normLabel) continue;
      if (parsed.normQ) {
        if (normLabel === parsed.normQ) {
          if (bestScore < 2) bestScore = 2;
        } else if (bestScore < 1 && normLabel.includes(parsed.normQ)) {
          bestScore = 1;
        }
      }
      if (bestScore === 0 && parsed.tokens.length > 1) {
        if (!labelNames) labelNames = [];
        labelNames.push(normLabel);
      }
    }
  }

  // Multi-token match across name + assigned labels + phone digits (e.g. "mohammed ali", "vip ahmed", "ahmed 6134")
  if (bestScore === 0 && parsed.tokens.length > 1) {
    const combinedParts = [idx.combinedNamesNorm];
    if (labelNames && labelNames.length > 0) {
      combinedParts.push(labelNames.join(" "));
    }
    if (idx.phoneDigits) combinedParts.push(idx.phoneDigits);
    if (idx.formPhoneDigits && idx.formPhoneDigits !== idx.phoneDigits) {
      combinedParts.push(idx.formPhoneDigits);
    }
    if (idx.strippedIdDigits && idx.strippedIdDigits !== idx.phoneDigits) {
      combinedParts.push(idx.strippedIdDigits);
    }
    const combinedSearchable = combinedParts.join(" ").trim();
    if (
      parsed.tokens.every((token) => {
        if (combinedSearchable.includes(token)) return true;
        if (token.startsWith("0") && token.length >= 4 && /^\d+$/.test(token)) {
          const stripped = token.replace(/^0+/, "");
          return stripped.length >= 3 && combinedSearchable.includes(stripped);
        }
        return false;
      })
    ) {
      bestScore = 1;
    }
  }

  return bestScore;
}

/**
 * Checks if a conversation / lead matches a search query by:
 * 1. Exact or partial Lead ID (conv.id, conv._id, or conv.metaSenderId)
 * 2. Lead Name, Profile Name, Form Lead Name, or assigned Label names (case-insensitive & Arabic normalized, word-by-word matching)
 * 3. Lead Phone Number (raw, E.164, Eastern Arabic numerals, or local format with leading 0)
 * Pre-indexes normalized conversation fields via WeakMap for sub-millisecond filtering across thousands of leads.
 */
export function matchLeadSearch(
  conv: LeadSearchable,
  query: string,
  labelNameMap?: ReadonlyMap<string, string>
): boolean {
  if (!query) return true;
  const parsed = compileLeadSearchQuery(query);
  if (!parsed.rawLower) return true;
  const normLabelMap = labelNameMap ? getNormalizedLabelMap(labelNameMap) : undefined;
  return scoreLeadSearchMatch(conv, parsed, normLabelMap) > 0;
}

export interface ScopedConversationBuckets<T extends LeadSearchable> {
  all: ReadonlyArray<T>;
  admissions: ReadonlyArray<T>;
  operation: ReadonlyArray<T>;
  finance: ReadonlyArray<T>;
}

export interface SearchScopedConversationsInput<T extends LeadSearchable> {
  query: string;
  activeInboxMode: InboxMode | null;
  buckets: ScopedConversationBuckets<T>;
  resolveInbox: (conv: T) => InboxMode;
  canAccessInbox: (inbox: InboxMode) => boolean;
  defaultLabelNameMap: ReadonlyMap<string, string>;
  financeLabelNameMap: ReadonlyMap<string, string>;
  limit?: number;
}

export interface ScopedSearchResult<T extends LeadSearchable> {
  matches: T[];
  totalCount: number;
  scope: InboxMode | null;
}

const ALL_INBOX_MODES: ReadonlyArray<InboxMode> = ["admissions", "operation", "finance"];

function isAllowedChannelForInbox(conv: LeadSearchable, inboxMode: InboxMode): boolean {
  if (inboxMode === "operation" || inboxMode === "finance") {
    if (conv.channel && conv.channel.trim().toUpperCase() !== "WA") {
      return false;
    }
  }
  return true;
}

/**
 * Fast, single-pass O(N) inbox-scoped conversation search with 3-tier relevance ranking
 * (exact > prefix/phone > substring/multi-token, preserving newest-first recency inside each tier).
 *
 * - On an inbox route (`activeInboxMode !== null`), strictly scans ONLY that inbox's pre-partitioned
 *   conversation list and isolated label catalog — never leaking leads or labels from other inboxes.
 * - On non-inbox routes (`activeInboxMode === null`), scans only inboxes authorized for the user
 *   (automatically narrowing to a single bucket when the user has access to only one inbox).
 */
export function searchScopedConversations<T extends LeadSearchable>({
  query,
  activeInboxMode,
  buckets,
  resolveInbox,
  canAccessInbox,
  defaultLabelNameMap,
  financeLabelNameMap,
  limit = 6,
}: SearchScopedConversationsInput<T>): ScopedSearchResult<T> {
  const parsed = compileLeadSearchQuery(query);
  if (!parsed.rawLower || limit <= 0) {
    return { matches: [], totalCount: 0, scope: activeInboxMode };
  }

  // Determine effective single-inbox scope (active inbox route, or single authorized inbox on non-inbox routes)
  let targetInbox: InboxMode | null = activeInboxMode;
  if (targetInbox !== null) {
    if (!canAccessInbox(targetInbox)) {
      return { matches: [], totalCount: 0, scope: activeInboxMode };
    }
  } else {
    const accessible = ALL_INBOX_MODES.filter((mode) => canAccessInbox(mode));
    if (accessible.length === 0) {
      return { matches: [], totalCount: 0, scope: null };
    }
    if (accessible.length === 1) {
      targetInbox = accessible[0];
    }
  }

  const tier3: T[] = [];
  const tier2: T[] = [];
  const tier1: T[] = [];
  let totalCount = 0;

  if (targetInbox !== null) {
    const source = buckets[targetInbox];
    const normLabelMap = getNormalizedLabelMap(
      targetInbox === "finance" ? financeLabelNameMap : defaultLabelNameMap
    );

    for (let i = 0; i < source.length; i += 1) {
      const conv = source[i];
      if (resolveInbox(conv) !== targetInbox || !isAllowedChannelForInbox(conv, targetInbox)) {
        continue;
      }
      const score = scoreLeadSearchMatch(conv, parsed, normLabelMap);
      if (score === 0) continue;
      totalCount += 1;
      if (score === 3) {
        if (tier3.length < limit) tier3.push(conv);
      } else if (score === 2) {
        if (tier2.length < limit) tier2.push(conv);
      } else if (tier1.length < limit) {
        tier1.push(conv);
      }
    }
  } else {
    const normDefaultLabels = getNormalizedLabelMap(defaultLabelNameMap);
    const normFinanceLabels = getNormalizedLabelMap(financeLabelNameMap);
    const source = buckets.all;

    for (let i = 0; i < source.length; i += 1) {
      const conv = source[i];
      const convInbox = resolveInbox(conv);
      if (!canAccessInbox(convInbox) || !isAllowedChannelForInbox(conv, convInbox)) {
        continue;
      }
      const normLabelMap = convInbox === "finance" ? normFinanceLabels : normDefaultLabels;
      const score = scoreLeadSearchMatch(conv, parsed, normLabelMap);
      if (score === 0) continue;
      totalCount += 1;
      if (score === 3) {
        if (tier3.length < limit) tier3.push(conv);
      } else if (score === 2) {
        if (tier2.length < limit) tier2.push(conv);
      } else if (tier1.length < limit) {
        tier1.push(conv);
      }
    }
  }

  const matches: T[] = [];
  for (let i = 0; i < tier3.length && matches.length < limit; i += 1) matches.push(tier3[i]);
  for (let i = 0; i < tier2.length && matches.length < limit; i += 1) matches.push(tier2[i]);
  for (let i = 0; i < tier1.length && matches.length < limit; i += 1) matches.push(tier1[i]);

  return {
    matches,
    totalCount,
    scope: activeInboxMode,
  };
}
