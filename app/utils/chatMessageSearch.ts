export interface TextMatchRange {
  start: number;
  end: number;
}

export interface SearchableAttachment {
  type?: string;
  fileName?: string;
  title?: string;
  payload?: {
    title?: string;
    template_type?: string;
    generic?: unknown;
    button?: unknown;
    elements?: unknown;
  };
  elements?: unknown;
}

export interface SearchableChatMessage {
  id: string;
  text?: string;
  senderName?: string;
  isIncoming: boolean;
  isDeleted?: boolean;
  time?: string;
  timestamp?: number;
  attachments?: ReadonlyArray<SearchableAttachment>;
}

export type ChatSearchMatchKind = "text" | "attachment";

export interface ChatSearchSnippet {
  text: string;
  hasLeadingEllipsis: boolean;
  hasTrailingEllipsis: boolean;
  ranges: TextMatchRange[];
}

export interface ChatSearchMatch {
  messageId: string;
  /** Index of the message in the chronological input array */
  messageIndex: number;
  matchKind: ChatSearchMatchKind;
  /** Matched attachment filename when an attachment name matched the query */
  matchedFileName?: string;
  /** Contextual snippet centered around the match for the clickable results list */
  snippet: ChatSearchSnippet;
  /** Total matched occurrences inside this message */
  occurrenceCount: number;
  isIncoming: boolean;
  senderName?: string;
  time?: string;
  timestamp?: number;
}

export interface SearchConversationMessagesOptions {
  channel?: "WA" | "IG" | "FB" | "TT";
}

const PLACEHOLDER_TEXTS = new Set([
  "📋 [form / template]",
  "[form / template]",
  "form / template",
  "template",
  "📋",
  "shared post/reel",
  "[shared post/reel]",
  "🔗 [shared post/reel]",
  "photo",
  "[photo]",
  "📷 [photo]",
  "voice message",
  "[voice message]",
  "🎤 [voice message]",
  "video",
  "[video]",
  "🎥 [video]",
  "file",
  "[file]",
  "📎 [file]",
  "attachment",
  "[attachment]",
]);

const MEDIA_ATTACHMENT_TYPES = new Set([
  "image",
  "audio",
  "video",
  "file",
  "document",
  "ig_post",
  "ig_reel",
  "share",
]);

const WHATSAPP_INLINE_RE =
  /(^|[\s\p{P}\p{S}])(?:`([^`\n]+)`|([*_~])(?!\s)((?:(?!\3).)*?[^\s])\3)(?=$|[\s\p{P}\p{S}])/u;

interface NormalizedIndexMap {
  normalized: string;
  /** Maps every UTF-16 index in `normalized` back to its source UTF-16 index in `raw`. */
  indexMap: Int32Array;
}

interface CachedAttachmentIndex {
  fileName: string;
  indexed: NormalizedIndexMap;
}

interface CachedMessageSearchEntry {
  textRef: string | undefined;
  attachmentsRef: ReadonlyArray<SearchableAttachment> | undefined;
  isDeleted: boolean;
  isWhatsApp: boolean;
  searchableText: string;
  indexedText: NormalizedIndexMap | null;
  attachments: ReadonlyArray<CachedAttachmentIndex>;
}

const messageSearchIndexCache = new WeakMap<SearchableChatMessage, CachedMessageSearchEntry>();

function isTrailingCombiningMarkCode(code: number): boolean {
  return (
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x0300 && code <= 0x036f)
  );
}

/**
 * Characters stripped during search normalization:
 * - Arabic harakat/tashkeel and tatweel (`ـ`)
 * - Latin combining diacritical marks
 * - Invisible WhatsApp/iOS bidi, zero-width, soft-hyphen, and BOM marks
 */
function isIgnoredSearchCode(code: number): boolean {
  if (code < 0x00ad) return false;
  if (code === 0x00ad) return true; // soft hyphen
  if (code >= 0x0300 && code <= 0x036f) return true; // Latin combining diacritics
  if (code === 0x061c || code === 0x0640 || code === 0x0670) return true; // ALM, tatweel, superscript alef
  if (code >= 0x064b && code <= 0x065f) return true; // Arabic diacritics
  if (code === 0x200b || code === 0x200e || code === 0x200f) return true; // ZWSP, LRM, RLM
  if (code >= 0x202a && code <= 0x202e) return true; // bidi embedding/override
  if (code >= 0x2066 && code <= 0x2069) return true; // bidi isolates
  if (code === 0xfeff) return true; // BOM / ZWNBSP
  return false;
}

function isWhitespaceCode(code: number): boolean {
  if (code <= 0x20) {
    return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0x0c || code === 0x0b;
  }
  if (code < 0x00a0) return false;
  return (
    code === 0x00a0 ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000
  );
}

function normalizeNonAsciiChar(ch: string, code: number): string {
  // Typographic apostrophes / single quotes (iOS/WhatsApp Smart Punctuation) -> ASCII '
  if (
    code === 0x2018 ||
    code === 0x2019 ||
    code === 0x201a ||
    code === 0x201b ||
    code === 0x02bc ||
    code === 0x02b9 ||
    code === 0x2032 ||
    code === 0x00b4 ||
    code === 0xff07
  ) {
    return "'";
  }

  // Typographic double quotes -> ASCII "
  if (
    code === 0x201c ||
    code === 0x201d ||
    code === 0x201e ||
    code === 0x201f ||
    code === 0x00ab ||
    code === 0x00bb ||
    code === 0x2033 ||
    code === 0xff02
  ) {
    return '"';
  }

  // Typographic dashes / hyphens / minus -> ASCII -
  if (
    (code >= 0x2010 && code <= 0x2015) ||
    code === 0x2212 ||
    code === 0xff0d
  ) {
    return "-";
  }

  // Eastern Arabic (٠-٩) and Extended Arabic-Indic (۰-۹) digits -> ASCII 0-9
  if (code >= 0x0660 && code <= 0x0669) {
    return String.fromCharCode(0x30 + (code - 0x0660));
  }
  if (code >= 0x06f0 && code <= 0x06f9) {
    return String.fromCharCode(0x30 + (code - 0x06f0));
  }

  // Arabic & Persian letter equivalence
  if (code === 0x0625 || code === 0x0623 || code === 0x0622 || code === 0x0671) return "ا";
  if (code === 0x0629) return "ه";
  if (code === 0x0649 || code === 0x0626 || code === 0x06cc) return "ي";
  if (code === 0x06a9) return "ك";
  if (code === 0x0624) return "و";

  // Latin accented letters (e.g. café -> cafe, résumé -> resume)
  if ((code >= 0x00c0 && code <= 0x024f) || (code >= 0x1e00 && code <= 0x1eff)) {
    const decomposed = ch.normalize("NFD");
    let stripped = "";
    for (let k = 0; k < decomposed.length; k += 1) {
      const dCode = decomposed.charCodeAt(k);
      if (dCode >= 0x0300 && dCode <= 0x036f) continue;
      stripped += decomposed[k];
    }
    return stripped.toLowerCase();
  }

  return ch.toLowerCase();
}

function buildNormalizedIndexMap(raw: string): NormalizedIndexMap {
  if (!raw) return { normalized: "", indexMap: new Int32Array(0) };

  const len = raw.length;
  let normalized = "";
  const rawIndexMap: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < len; i += 1) {
    const code = raw.charCodeAt(i);

    // Ultra-fast ASCII path (covers >90% of characters without allocations or regexes)
    if (code < 0x80) {
      if (isWhitespaceCode(code)) {
        if (normalized.length === 0 || prevWasSpace) continue;
        normalized += " ";
        rawIndexMap.push(i);
        prevWasSpace = true;
        continue;
      }
      prevWasSpace = false;
      if (code >= 0x41 && code <= 0x5a) {
        normalized += String.fromCharCode(code + 32);
      } else {
        normalized += raw[i];
      }
      rawIndexMap.push(i);
      continue;
    }

    if (isIgnoredSearchCode(code)) {
      continue;
    }

    if (isWhitespaceCode(code)) {
      if (normalized.length === 0 || prevWasSpace) continue;
      normalized += " ";
      rawIndexMap.push(i);
      prevWasSpace = true;
      continue;
    }

    prevWasSpace = false;
    const mapped = normalizeNonAsciiChar(raw[i], code);
    if (mapped.length === 1) {
      normalized += mapped;
      rawIndexMap.push(i);
    } else if (mapped.length > 1) {
      normalized += mapped;
      for (let k = 0; k < mapped.length; k += 1) {
        rawIndexMap.push(i);
      }
    }
  }

  if (normalized.length > 0 && normalized.charCodeAt(normalized.length - 1) === 0x20) {
    normalized = normalized.slice(0, -1);
    rawIndexMap.pop();
  }

  return {
    normalized,
    indexMap: Int32Array.from(rawIndexMap),
  };
}

/**
 * Normalizes a chat search query using Arabic/English/numeral/smart-punctuation rules
 * and collapses consecutive whitespace.
 */
export function normalizeChatSearchQuery(query: string): string {
  if (!query) return "";
  return buildNormalizedIndexMap(query).normalized;
}

function isPlaceholderText(text?: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("📋 [")) return true;
  const lower = trimmed.toLowerCase();
  if (lower.includes("shared post/reel")) return true;
  return PLACEHOLDER_TEXTS.has(lower);
}

function isTemplateAttachment(att: SearchableAttachment | null | undefined): boolean {
  if (!att || typeof att !== "object") return false;
  return Boolean(
    att.type === "template" ||
      att.type === "fallback" ||
      att.payload?.template_type ||
      att.payload?.generic ||
      att.payload?.button ||
      att.payload?.elements ||
      att.elements
  );
}

function isMediaAttachment(att: SearchableAttachment | null | undefined): boolean {
  if (!att || typeof att !== "object") return false;
  return typeof att.type === "string" && MEDIA_ATTACHMENT_TYPES.has(att.type);
}

function stripInlineWhatsAppMarkup(input: string, depth = 0): string {
  let out = "";
  let rest = input;
  while (rest) {
    const match = WHATSAPP_INLINE_RE.exec(rest);
    if (!match) {
      out += rest;
      break;
    }
    const lead = match[1];
    out += rest.slice(0, match.index) + lead;
    if (match[2] !== undefined) {
      out += match[2];
    } else {
      out += depth < 3 ? stripInlineWhatsAppMarkup(match[4], depth + 1) : match[4];
    }
    rest = rest.slice(match.index + match[0].length);
  }
  return out;
}

/**
 * Strips WhatsApp formatting syntax (`*bold*`, `_italic_`, `~strike~`, `` `code` ``,
 * triple backticks, and `> ` quote prefixes) so search matches user-visible text.
 */
export function stripWhatsAppFormattingForSearch(text: string): string {
  if (!text || !/[*_~`>]/.test(text)) return text;
  return text
    .replace(/```([\s\S]*?)```/g, "$1")
    .split("\n")
    .map((line) => stripInlineWhatsAppMarkup(line.replace(/^> /, "")))
    .join("\n");
}

function mergeOverlappingRanges(ranges: TextMatchRange[]): TextMatchRange[] {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TextMatchRange[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      if (curr.end > prev.end) {
        prev.end = curr.end;
      }
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function countNormalizedOccurrences(haystack: string, needle: string): number {
  if (!haystack || !needle) return 0;
  let count = 0;
  let cursor = 0;
  const step = needle.length;
  while (cursor <= haystack.length - step) {
    const foundAt = haystack.indexOf(needle, cursor);
    if (foundAt === -1) break;
    count += 1;
    cursor = foundAt + step;
  }
  return count;
}

function collectNormalizedMatches(
  raw: string,
  indexed: NormalizedIndexMap,
  needle: string
): TextMatchRange[] {
  if (!needle || !indexed.normalized) return [];
  const ranges: TextMatchRange[] = [];
  let cursor = 0;
  const needleLen = needle.length;
  const maxCursor = indexed.normalized.length - needleLen;

  while (cursor <= maxCursor) {
    const foundAt = indexed.normalized.indexOf(needle, cursor);
    if (foundAt === -1) break;

    const rawStart = indexed.indexMap[foundAt];
    let rawEnd = indexed.indexMap[foundAt + needleLen - 1] + 1;
    // Keep trailing combining marks (Arabic harakat, Latin diacritics) attached to the matched base character.
    while (rawEnd < raw.length && isTrailingCombiningMarkCode(raw.charCodeAt(rawEnd))) {
      rawEnd += 1;
    }
    ranges.push({ start: rawStart, end: rawEnd });
    cursor = foundAt + needleLen;
  }

  return ranges;
}

/**
 * Finds all non-overlapping normalized match ranges in `text`, mapped back to exact
 * UTF-16 slice offsets of the original `text` (preserving Arabic harakat, smart punctuation, and casing).
 */
export function findNormalizedMatchRanges(
  text: string,
  query: string,
  options?: { fallbackToTokens?: boolean }
): TextMatchRange[] {
  if (!text || !query) return [];
  const normQuery = normalizeChatSearchQuery(query);
  if (!normQuery) return [];

  const indexed = buildNormalizedIndexMap(text);
  const exactRanges = collectNormalizedMatches(text, indexed, normQuery);
  if (exactRanges.length > 0 || !options?.fallbackToTokens) {
    return exactRanges;
  }

  const tokens = Array.from(new Set(normQuery.split(" ").filter(Boolean)));
  if (tokens.length <= 1) return [];

  const tokenRanges: TextMatchRange[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const matches = collectNormalizedMatches(text, indexed, tokens[i]);
    for (let j = 0; j < matches.length; j += 1) {
      tokenRanges.push(matches[j]);
    }
  }
  return mergeOverlappingRanges(tokenRanges);
}

/**
 * Extracts non-empty attachment filenames / titles from non-template attachments.
 */
export function extractAttachmentFileNames(
  attachments?: ReadonlyArray<SearchableAttachment>
): string[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  const names: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < attachments.length; i += 1) {
    const att = attachments[i];
    if (!att || isTemplateAttachment(att)) continue;
    const candidate = (att.fileName || att.payload?.title || att.title || "").trim();
    if (!candidate) continue;
    const dedupeKey = candidate.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    names.push(candidate);
  }

  return names;
}

function getMessageSearchEntry(
  msg: SearchableChatMessage,
  isWhatsApp: boolean
): CachedMessageSearchEntry {
  const isDeleted = Boolean(msg.isDeleted);
  const cached = messageSearchIndexCache.get(msg);
  if (
    cached &&
    cached.textRef === msg.text &&
    cached.attachmentsRef === msg.attachments &&
    cached.isDeleted === isDeleted &&
    cached.isWhatsApp === isWhatsApp
  ) {
    return cached;
  }

  if (isDeleted) {
    const deletedEntry: CachedMessageSearchEntry = {
      textRef: msg.text,
      attachmentsRef: msg.attachments,
      isDeleted: true,
      isWhatsApp,
      searchableText: "",
      indexedText: null,
      attachments: [],
    };
    messageSearchIndexCache.set(msg, deletedEntry);
    return deletedEntry;
  }

  const rawAttachments = Array.isArray(msg.attachments) ? msg.attachments : [];
  const attachmentNames = extractAttachmentFileNames(rawAttachments);
  const hasMediaAttachment = rawAttachments.some(isMediaAttachment);

  const rawText = typeof msg.text === "string" ? msg.text : "";
  const trimmedText = rawText.trim();
  const textIsDuplicateAttachmentName =
    Boolean(trimmedText) &&
    hasMediaAttachment &&
    attachmentNames.some((name) => name === trimmedText);

  const searchableText =
    trimmedText && !isPlaceholderText(rawText) && !textIsDuplicateAttachmentName
      ? isWhatsApp
        ? stripWhatsAppFormattingForSearch(rawText)
        : rawText
      : "";

  const indexedText = searchableText ? buildNormalizedIndexMap(searchableText) : null;
  const indexedAttachments: CachedAttachmentIndex[] = attachmentNames.map((fileName) => ({
    fileName,
    indexed: buildNormalizedIndexMap(fileName),
  }));

  const entry: CachedMessageSearchEntry = {
    textRef: msg.text,
    attachmentsRef: msg.attachments,
    isDeleted: false,
    isWhatsApp,
    searchableText,
    indexedText,
    attachments: indexedAttachments,
  };
  messageSearchIndexCache.set(msg, entry);
  return entry;
}

/**
 * Pre-warms the WeakMap normalized search index for a conversation's messages
 * so the user's first keystroke runs in sub-millisecond time.
 */
export function warmConversationSearchIndex(
  messages: ReadonlyArray<SearchableChatMessage>,
  options?: SearchConversationMessagesOptions
): void {
  if (!Array.isArray(messages) || messages.length === 0) return;
  const isWhatsApp = options?.channel === "WA";
  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    if (!msg || !msg.id) continue;
    getMessageSearchEntry(msg, isWhatsApp);
  }
}

/**
 * Builds a single-line contextual preview snippet centered around the first match,
 * with highlight ranges shifted to the returned snippet string.
 */
export function buildSearchSnippet(
  rawText: string,
  query: string,
  maxLength = 110
): ChatSearchSnippet {
  const singleLine = rawText.replace(/\s+/g, " ").trim();
  if (!singleLine) {
    return { text: "", hasLeadingEllipsis: false, hasTrailingEllipsis: false, ranges: [] };
  }

  const allRanges = findNormalizedMatchRanges(singleLine, query, { fallbackToTokens: true });
  if (singleLine.length <= maxLength) {
    return {
      text: singleLine,
      hasLeadingEllipsis: false,
      hasTrailingEllipsis: false,
      ranges: allRanges,
    };
  }

  const first = allRanges[0];
  const leadContext = Math.min(32, Math.floor(maxLength * 0.3));
  let winStart = first ? Math.max(0, first.start - leadContext) : 0;

  if (winStart > 0) {
    const nextSpace = singleLine.indexOf(" ", winStart);
    if (nextSpace !== -1 && (!first || nextSpace < first.start) && nextSpace - winStart <= 12) {
      winStart = nextSpace + 1;
    }
  }

  let winEnd = Math.min(singleLine.length, winStart + maxLength);
  if (first && first.end > winEnd) {
    winEnd = Math.min(singleLine.length, first.end + 12);
    winStart = Math.max(0, winEnd - maxLength);
  }

  if (winEnd < singleLine.length) {
    const lastSpace = singleLine.lastIndexOf(" ", winEnd);
    if (lastSpace > winStart + Math.floor(maxLength * 0.65) && (!first || lastSpace >= first.end)) {
      winEnd = lastSpace;
    }
  }

  const sliced = singleLine.slice(winStart, winEnd);
  const shiftedRanges: TextMatchRange[] = [];
  for (let i = 0; i < allRanges.length; i += 1) {
    const r = allRanges[i];
    if (r.end <= winStart || r.start >= winEnd) continue;
    shiftedRanges.push({
      start: Math.max(0, r.start - winStart),
      end: Math.min(sliced.length, r.end - winStart),
    });
  }

  return {
    text: sliced,
    hasLeadingEllipsis: winStart > 0,
    hasTrailingEllipsis: winEnd < singleLine.length,
    ranges: shiftedRanges,
  };
}

/**
 * Searches chronological conversation messages (plain text, media captions, and attachment
 * filenames) using WeakMap-cached normalized strings and returns matches ordered newest-first.
 */
export function searchConversationMessages(
  messages: ReadonlyArray<SearchableChatMessage>,
  query: string,
  options?: SearchConversationMessagesOptions
): ChatSearchMatch[] {
  const normQuery = normalizeChatSearchQuery(query);
  if (!normQuery || !Array.isArray(messages) || messages.length === 0) {
    return [];
  }

  const isWhatsApp = options?.channel === "WA";
  const matches: ChatSearchMatch[] = [];

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (!msg || !msg.id || msg.isDeleted) continue;

    const entry = getMessageSearchEntry(msg, isWhatsApp);
    const textHitCount =
      entry.indexedText && entry.indexedText.normalized.indexOf(normQuery) !== -1
        ? countNormalizedOccurrences(entry.indexedText.normalized, normQuery)
        : 0;

    let matchedFileName: string | undefined;
    let fileNameHitCount = 0;
    for (let j = 0; j < entry.attachments.length; j += 1) {
      const att = entry.attachments[j];
      if (att.indexed.normalized.indexOf(normQuery) !== -1) {
        if (!matchedFileName) matchedFileName = att.fileName;
        fileNameHitCount += countNormalizedOccurrences(att.indexed.normalized, normQuery);
      }
    }

    if (textHitCount === 0 && !matchedFileName) {
      continue;
    }

    const matchKind: ChatSearchMatchKind = textHitCount > 0 ? "text" : "attachment";
    const snippetSource =
      matchKind === "text" ? entry.searchableText : matchedFileName || entry.searchableText;

    matches.push({
      messageId: msg.id,
      messageIndex: i,
      matchKind,
      matchedFileName,
      snippet: buildSearchSnippet(snippetSource, normQuery),
      occurrenceCount: textHitCount + fileNameHitCount,
      isIncoming: msg.isIncoming,
      senderName: msg.senderName,
      time: msg.time,
      timestamp: msg.timestamp,
    });
  }

  return matches;
}

/**
 * Steps through newest-first search matches:
 * - `"older"` (Up arrow / Enter) moves toward older messages (higher index)
 * - `"newer"` (Down arrow / Shift+Enter) moves toward newer messages (lower index)
 */
export function stepSearchMatchIndex(
  currentIndex: number,
  total: number,
  direction: "older" | "newer"
): number {
  if (total <= 0) return -1;
  if (direction === "older") {
    if (currentIndex < 0) return 0;
    return (currentIndex + 1) % total;
  }
  if (currentIndex <= 0) return total - 1;
  return (currentIndex - 1) % total;
}

/**
 * Keeps the user anchored on the same matched message when additional older history
 * loads in the background; otherwise focuses the newest match (`0`).
 */
export function resolveActiveMatchIndex(
  matches: ReadonlyArray<Pick<ChatSearchMatch, "messageId">>,
  previousActiveMessageId: string | null
): number {
  if (matches.length === 0) return -1;
  if (previousActiveMessageId) {
    const preservedIdx = matches.findIndex((m) => m.messageId === previousActiveMessageId);
    if (preservedIdx >= 0) return preservedIdx;
  }
  return 0;
}
