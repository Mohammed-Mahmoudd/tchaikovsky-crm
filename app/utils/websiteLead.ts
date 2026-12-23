export interface WebsiteLeadSubmission {
  source?: string;
  program?: string;
  instrument?: string;
  page?: string;
  language?: string;
  notes?: string;
  submittedAt?: string;
  receivedAt?: string;
  dedupeKey?: string;
}

export interface WebsiteLeadInfo {
  source?: string;
  program?: string;
  instrument?: string;
  page?: string;
  language?: string;
  submittedAt?: string;
  firstSubmittedAt?: string;
  lastSubmittedAt?: string;
  submissionCount?: number;
  lastDedupeKey?: string;
  submissions?: WebsiteLeadSubmission[];
}

export interface WebsiteLeadLike {
  source?:
    | {
        campaign?: string;
        origin?: string;
        websiteSource?: string;
        websiteSubmittedAt?: string;
        page?: string;
        language?: string;
        program?: string;
        [key: string]: unknown;
      }
    | string
    | null;
  formAnswers?: {
    instrument?: string;
    studentAge?: string;
    program?: string;
    page?: string;
    language?: string;
    submittedAt?: string;
  } | null;
  websiteLead?: WebsiteLeadInfo | null;
}

export interface ResolvedWebsiteLeadMeta {
  isWebsiteLead: boolean;
  sourceLabel: string;
  program: string;
  instrument: string;
  page: string;
  pageHref: string | null;
  pageDisplay: string;
  languageRaw: string;
  languageLabel: string;
  submittedAt: string;
  submittedAtLabel: string;
  submissionCount: number;
}

const WEBSITE_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function cleanStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

/**
 * Formats a language code or name (e.g. "ar", "ar-SA", "en", "English") into a clean display label.
 */
export function formatWebsiteLanguage(raw?: string | null): string {
  const clean = cleanStr(raw);
  if (!clean) return "";
  const lower = clean.toLowerCase();
  if (lower === "ar" || lower.startsWith("ar-") || lower.startsWith("ar_") || lower === "arabic") {
    return "Arabic";
  }
  if (lower === "en" || lower.startsWith("en-") || lower.startsWith("en_") || lower === "english") {
    return "English";
  }
  return clean;
}

/**
 * Validates that a page URL uses a safe http/https scheme before rendering as a clickable link,
 * and derives a concise human-readable label (path + query or hostname).
 */
export function parseSafeWebsitePage(raw?: string | null): {
  href: string | null;
  display: string;
} {
  const clean = cleanStr(raw);
  if (!clean) return { href: null, display: "" };

  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const pathLabel =
          parsed.pathname && parsed.pathname !== "/"
            ? `${parsed.pathname}${parsed.search || ""}`
            : parsed.hostname;
        return {
          href: parsed.toString(),
          display: pathLabel,
        };
      }
    } catch {
      return { href: null, display: clean };
    }
  }

  // Reject unsafe URI schemes (e.g. javascript:, data:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean)) {
    return { href: null, display: "" };
  }

  return { href: null, display: clean };
}

export function formatWebsiteSubmittedAt(iso?: string | null): string {
  const clean = cleanStr(iso);
  if (!clean) return "";
  const ts = Date.parse(clean);
  if (Number.isNaN(ts)) return clean;
  return WEBSITE_DATE_FORMATTER.format(new Date(ts));
}

/**
 * Returns true when a conversation originated from or received a submission from the website.
 */
export function isWebsiteLead(conv?: WebsiteLeadLike | null): boolean {
  if (!conv) return false;
  const wl = conv.websiteLead;
  if (wl && typeof wl === "object") {
    if (
      (typeof wl.submissionCount === "number" && wl.submissionCount > 0) ||
      Boolean(cleanStr(wl.source)) ||
      Boolean(cleanStr(wl.submittedAt)) ||
      Boolean(cleanStr(wl.lastSubmittedAt))
    ) {
      return true;
    }
  }
  const src = conv.source;
  if (typeof src === "string") {
    return src.trim().toLowerCase() === "website";
  }
  if (src && typeof src === "object") {
    if (cleanStr(src.origin).toLowerCase() === "website") return true;
    if (cleanStr(src.websiteSource)) return true;
    if (cleanStr(src.campaign).toLowerCase() === "website") return true;
  }
  return false;
}

/**
 * Resolves unified website lead metadata across `websiteLead`, `formAnswers`, and `source`.
 */
export function resolveWebsiteLeadMeta(conv?: WebsiteLeadLike | null): ResolvedWebsiteLeadMeta {
  const flag = isWebsiteLead(conv);
  const wl = conv?.websiteLead && typeof conv.websiteLead === "object" ? conv.websiteLead : undefined;
  const fa = conv?.formAnswers && typeof conv.formAnswers === "object" ? conv.formAnswers : undefined;
  const srcObj = conv?.source && typeof conv.source === "object" ? conv.source : undefined;

  const sourceLabel =
    cleanStr(wl?.source) ||
    cleanStr(srcObj?.websiteSource) ||
    (cleanStr(srcObj?.campaign).toLowerCase() === "website" ? cleanStr(srcObj?.campaign) : "") ||
    (flag ? "Website" : "");

  const program = cleanStr(wl?.program) || cleanStr(fa?.program) || cleanStr(srcObj?.program);
  const instrument = cleanStr(fa?.instrument) || cleanStr(wl?.instrument);
  const page = cleanStr(wl?.page) || cleanStr(fa?.page) || cleanStr(srcObj?.page);
  const parsedPage = parseSafeWebsitePage(page);
  const languageRaw = cleanStr(wl?.language) || cleanStr(fa?.language) || cleanStr(srcObj?.language);
  const languageLabel = formatWebsiteLanguage(languageRaw);
  const submittedAt =
    cleanStr(wl?.lastSubmittedAt) ||
    cleanStr(wl?.submittedAt) ||
    cleanStr(fa?.submittedAt) ||
    cleanStr(srcObj?.websiteSubmittedAt);
  const submittedAtLabel = formatWebsiteSubmittedAt(submittedAt);
  const submissionCount =
    typeof wl?.submissionCount === "number" && wl.submissionCount > 0
      ? wl.submissionCount
      : flag
      ? 1
      : 0;

  return {
    isWebsiteLead: flag,
    sourceLabel,
    program,
    instrument,
    page,
    pageHref: parsedPage.href,
    pageDisplay: parsedPage.display,
    languageRaw,
    languageLabel,
    submittedAt,
    submittedAtLabel,
    submissionCount,
  };
}
