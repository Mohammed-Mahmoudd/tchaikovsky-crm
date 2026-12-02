/**
 * Normalizes Arabic and Latin text for lightning-fast, fault-tolerant search.
 * Handles Arabic hamzas, ta marbuta, alef maksura, diacritics, and case variations.
 */
export function normalizeSearchText(str: string): string {
  if (!str) return "";
  return str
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
  mongoIdLower: string;
  metaIdLower: string;
  combinedNamesNorm: string;
  phoneDigits: string;
  formPhoneDigits: string;
}

interface ParsedSearchQuery {
  raw: string;
  rawLower: string;
  normQ: string;
  tokens: string[];
  qDigits: string;
  strippedZero: string;
}

const leadIndexCache = new WeakMap<LeadSearchable, CachedLeadSearchIndex>();
const normalizedLabelMapCache = new WeakMap<
  ReadonlyMap<string, string>,
  Map<string, string>
>();
let lastParsedQuery: ParsedSearchQuery | null = null;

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

  const nameParts: string[] = [];
  if (conv.name) nameParts.push(normalizeSearchText(conv.name));
  if (conv.profileName) nameParts.push(normalizeSearchText(conv.profileName));
  if (conv.leadName) nameParts.push(normalizeSearchText(conv.leadName));

  const next: CachedLeadSearchIndex = {
    id: conv.id,
    _id: conv._id,
    metaSenderId: conv.metaSenderId,
    name: conv.name,
    profileName: conv.profileName,
    leadName: conv.leadName,
    phone: conv.phone,
    formPhone: conv.formPhone,
    idLower: String(conv.id || "").toLowerCase(),
    mongoIdLower: conv._id ? String(conv._id).toLowerCase() : "",
    metaIdLower: conv.metaSenderId ? String(conv.metaSenderId).toLowerCase() : "",
    combinedNamesNorm: nameParts.join(" "),
    phoneDigits: (conv.phone || "").replace(/[^\d]/g, ""),
    formPhoneDigits: (conv.formPhone || "").replace(/[^\d]/g, ""),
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

function getParsedQuery(query: string): ParsedSearchQuery {
  if (lastParsedQuery && lastParsedQuery.raw === query) {
    return lastParsedQuery;
  }
  const cleanQ = query.trim();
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

/**
 * Checks if a conversation / lead matches a search query by:
 * 1. Exact or partial Lead ID (conv.id, conv._id, or conv.metaSenderId)
 * 2. Lead Name, Profile Name, Form Lead Name, or assigned Label names (case-insensitive & Arabic normalized, word-by-word matching)
 * 3. Lead Phone Number (raw, E.164, or local format with leading 0)
 * Pre-indexes normalized conversation fields via WeakMap for sub-millisecond filtering across thousands of leads.
 */
export function matchLeadSearch(
  conv: LeadSearchable,
  query: string,
  labelNameMap?: ReadonlyMap<string, string>
): boolean {
  if (!query) return true;
  const parsed = getParsedQuery(query);
  if (!parsed.rawLower) return true;

  const idx = getLeadSearchIndex(conv);

  // 1. Fast match on lead ID / senderId / Mongo ID / unified Meta PSID
  if (
    idx.idLower.includes(parsed.rawLower) ||
    (idx.mongoIdLower && idx.mongoIdLower.includes(parsed.rawLower)) ||
    (idx.metaIdLower && idx.metaIdLower.includes(parsed.rawLower))
  ) {
    return true;
  }

  // 2. Normalized Name & Label match across display name, WA profileName, Meta form leadName, and assigned labels
  if (parsed.normQ && idx.combinedNamesNorm.includes(parsed.normQ)) {
    return true;
  }

  let labelNames: string[] | null = null;
  if (labelNameMap && Array.isArray(conv.labels) && conv.labels.length > 0) {
    const normLabelMap = getNormalizedLabelMap(labelNameMap);
    for (let i = 0; i < conv.labels.length; i += 1) {
      const normLabel = normLabelMap.get(conv.labels[i]);
      if (!normLabel) continue;
      if (parsed.normQ && normLabel.includes(parsed.normQ)) {
        return true;
      }
      if (parsed.tokens.length > 1) {
        if (!labelNames) labelNames = [];
        labelNames.push(normLabel);
      }
    }
  }

  // Multi-token match across name + assigned labels (e.g. "mohammed ali" or "vip ahmed")
  if (parsed.tokens.length > 1) {
    const combinedNamesAndLabels =
      labelNames && labelNames.length > 0
        ? `${idx.combinedNamesNorm} ${labelNames.join(" ")}`.trim()
        : idx.combinedNamesNorm;
    if (parsed.tokens.every((token) => combinedNamesAndLabels.includes(token))) {
      return true;
    }
  }

  // 3. Phone number match (digits-only comparison + local leading-zero normalization)
  if (parsed.qDigits.length >= 3) {
    if (
      idx.phoneDigits.includes(parsed.qDigits) ||
      (idx.formPhoneDigits && idx.formPhoneDigits.includes(parsed.qDigits))
    ) {
      return true;
    }
    // Support local numbers with leading 0 (e.g. "011 51426156" -> "1151426156" matching "+201151426156",
    // or "055 381 2736" -> "553812736" matching "+966553812736")
    if (
      parsed.strippedZero.length >= 3 &&
      (idx.phoneDigits.includes(parsed.strippedZero) ||
        (idx.formPhoneDigits && idx.formPhoneDigits.includes(parsed.strippedZero)))
    ) {
      return true;
    }
  }

  return false;
}
