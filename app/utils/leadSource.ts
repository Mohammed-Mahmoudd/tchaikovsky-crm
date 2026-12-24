export type AttributionConfidence = "verified" | "high" | "medium" | "organic";
export type AttributionLevel = "ad" | "adset" | "campaign" | "direct";

export interface SourceAttributionMeta {
  confidence: AttributionConfidence;
  accuracyPct: number | null;
  badgeLabel: string;
  compactBadgeLabel: string;
  methodLabel: string;
  level: AttributionLevel;
  evidence: string;
}

export interface AttributionSummary {
  total: number;
  verified: number;
  high: number;
  medium: number;
  organic: number;
  attributedPct: number;
  verifiedPct: number;
}

export interface ConversationSourceObject {
  adId?: string;
  campaign?: string;
  adset?: string;
  ad?: string;
  attributionConfidence?: AttributionConfidence;
  attributionAccuracy?: number | null;
  attributionMethod?: string;
  attributionLevel?: AttributionLevel;
  attributionEvidence?: string;
  attributedAt?: string;
  [key: string]: unknown;
}

export type ConversationSourceInput = ConversationSourceObject | string | null | undefined;

export interface FormattedLeadSource {
  campaign: string;
  adset: string;
  ad: string;
  display: string;
  shortDisplay: string;
  isUnresolvedId: boolean;
  attribution: SourceAttributionMeta;
}

export interface CampaignFilterOption {
  value: string;
  label: string;
  count: number;
}

export interface CampaignFilterList {
  totalCount: number;
  options: CampaignFilterOption[];
}

const PLACEHOLDER_ADSETS = new Set([
  "Facebook",
  "Facebook Ad",
  "Instagram",
  "Manual Lead",
  "Website Form",
]);

const PLACEHOLDER_ADS = new Set([
  "OPEN_THREAD",
  "Lead Form → WhatsApp",
  "WhatsApp Manual Lead",
  "Website Lead",
  "Ad",
]);

const BOILERPLATE_SEGMENT_RE =
  /^(?:TCH(?:\s+SAU)?|SAU|KSA|MSG(?:\s+IG\+MSGR\+WA)?|ABO|CBO|ADV\+?\s*PL)$/i;

function cleanStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function isNumericId(val: string): boolean {
  return /^\d{5,}$/.test(val);
}

/**
 * Strips boilerplate media-buyer codes (`TCH`, `SAU`, `MSG`, `ABO`, `ADV+ PL`, `DLY`)
 * from pipe- or dash-delimited Meta names while leaving meaningful campaign/ad info intact.
 */
export function simplifyMetaLabel(raw: string): string {
  const input = raw.trim().replace(/\s{2,}/g, " ");
  if (!input) return "";

  const cleanSubToken = (seg: string): string =>
    seg
      .replace(/^TCH(?:\s+SAU)?\s+/i, "")
      .replace(/\s+DLY$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();

  if (input.includes("|")) {
    const kept = input
      .split("|")
      .map((s) => cleanSubToken(s.trim()))
      .filter((s) => s && !BOILERPLATE_SEGMENT_RE.test(s));
    if (kept.length > 0) return kept.join(" | ");
  }

  if (input.includes(" - ")) {
    const kept = input
      .split(" - ")
      .map((s) => cleanSubToken(s.trim()))
      .filter((s) => s && !BOILERPLATE_SEGMENT_RE.test(s));
    if (kept.length > 0) return kept.join(" - ");
  }

  return cleanSubToken(input) || input;
}

function stripSharedPipeSuffix(target: string, parent: string): string {
  if (!target || !parent) return target;
  const lastPipeIdx = parent.lastIndexOf("|");
  if (lastPipeIdx < 0) return target;
  const suffix = parent.slice(lastPipeIdx).trim();
  if (suffix.length < 3) return target;
  if (target.toLowerCase().endsWith(suffix.toLowerCase())) {
    const trimmed = target.slice(0, target.length - suffix.length).trim();
    if (trimmed) return trimmed;
  }
  return target;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 4) return Math.abs(m - n);
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[n];
}

function stripRedundantAdPrefix(ad: string, adset: string): string {
  if (!ad || !adset) return ad;
  const cleanAd = ad.trim();
  const cleanAdset = adset.trim();
  const adsetStem = cleanAdset
    .replace(/(?:\s*[-–—]\s*)+Copy$/i, "")
    .replace(/\s*[-–—]+\s*$/, "")
    .trim();

  const candidates = [cleanAdset, adsetStem].filter(Boolean);
  for (const prefix of candidates) {
    for (const sep of [" - ", " — ", " – ", " | ", ": "]) {
      const fullPrefix = prefix + sep;
      if (cleanAd.toLowerCase().startsWith(fullPrefix.toLowerCase())) {
        const rest = cleanAd.slice(fullPrefix.length).trim();
        if (rest) return rest;
      }
    }
    if (prefix.length >= 10 && cleanAd.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) {
      const rest = cleanAd.slice(prefix.length).trim();
      if (rest) return rest;
    }
  }

  // Handle minor single-typo differences between adset stem and ad stem (e.g. BROAF vs BROAD)
  const lastSepIdx = cleanAd.lastIndexOf(" - ");
  if (lastSepIdx > 0 && adsetStem.length >= 12) {
    const adPrefix = cleanAd.slice(0, lastSepIdx).trim();
    const adTail = cleanAd.slice(lastSepIdx + 3).trim();
    if (adTail && levenshtein(adPrefix.toLowerCase(), adsetStem.toLowerCase()) <= 2) {
      return adTail;
    }
  }

  return cleanAd;
}

const ATTRIBUTION_METHOD_LABELS: Record<string, string> = {
  meta_referral: "Meta ad referral",
  meta_referral_event: "Meta referral event",
  meta_postback_referral: "Meta postback referral",
  meta_referral_title_resolved: "Meta ad ID (title resolved)",
  wa_ad_referral: "WhatsApp ad referral",
  lead_form: "Meta lead form",
  website_form: "Website form",
  manual_referral: "Recorded manually",
  ad_creative_media: "Matched ad creative",
  ad_icebreaker_branch: "Matched branch ad prompt",
  ad_auto_greeting: "Matched Meta ad greeting",
  ad_icebreaker_campaign: "Matched campaign ad prompt",
  organic_direct: "Organic / Direct",
};

function parseConfidence(raw: unknown): AttributionConfidence | null {
  if (raw === "verified" || raw === "high" || raw === "medium" || raw === "organic") {
    return raw;
  }
  return null;
}

function parseLevel(raw: unknown): AttributionLevel | null {
  if (raw === "ad" || raw === "adset" || raw === "campaign" || raw === "direct") {
    return raw;
  }
  return null;
}

function buildBadgeLabels(
  confidence: AttributionConfidence,
  accuracyPct: number | null,
  level: AttributionLevel
): { badgeLabel: string; compactBadgeLabel: string } {
  const pctSuffix =
    typeof accuracyPct === "number" && Number.isFinite(accuracyPct) && accuracyPct > 0
      ? ` ${Math.round(accuracyPct)}%`
      : "";

  if (confidence === "verified") {
    return {
      badgeLabel: `Verified${pctSuffix || " 100%"}`,
      compactBadgeLabel: "Verified",
    };
  }
  if (confidence === "high") {
    return {
      badgeLabel: `High match${pctSuffix}`,
      compactBadgeLabel: `High${pctSuffix}`,
    };
  }
  if (confidence === "medium") {
    const prefix = level === "campaign" ? "Campaign match" : "Estimated";
    return {
      badgeLabel: `${prefix}${pctSuffix}`,
      compactBadgeLabel: level === "campaign" ? `Campaign${pctSuffix}` : `Est.${pctSuffix}`,
    };
  }
  return {
    badgeLabel: "Direct",
    compactBadgeLabel: "Direct",
  };
}

/**
 * Resolves attribution accuracy, confidence tier, granularity level, and human-readable
 * provenance for both newly-enriched and legacy `Conversation.source` records.
 */
export function resolveSourceAttribution(source: ConversationSourceInput): SourceAttributionMeta {
  if (!source || typeof source === "string") {
    const raw = cleanStr(source);
    if (!raw || raw.toLowerCase() === "direct" || raw.toLowerCase() === "organic / direct") {
      return {
        confidence: "organic",
        accuracyPct: null,
        ...buildBadgeLabels("organic", null, "direct"),
        methodLabel: "Organic / Direct",
        level: "direct",
        evidence: "No ad referral or campaign signal detected",
      };
    }
    if (isNumericId(raw)) {
      return {
        confidence: "verified",
        accuracyPct: 100,
        ...buildBadgeLabels("verified", 100, "ad"),
        methodLabel: "Meta ad referral",
        level: "ad",
        evidence: `Verified Meta Ad ID ${raw}`,
      };
    }
    return {
      confidence: "verified",
      accuracyPct: 100,
      ...buildBadgeLabels("verified", 100, "campaign"),
      methodLabel: "Recorded source",
      level: "campaign",
      evidence: `Source recorded as ${raw}`,
    };
  }

  const rawCampaign = cleanStr(source.campaign);
  const rawAdset = cleanStr(source.adset);
  const rawAd = cleanStr(source.ad);
  const rawAdId = cleanStr(source.adId);
  const explicitConfidence = parseConfidence(source.attributionConfidence);
  const explicitLevel = parseLevel(source.attributionLevel);
  const explicitMethod = cleanStr(source.attributionMethod);
  const explicitEvidence = cleanStr(source.attributionEvidence);
  const explicitAccuracy =
    typeof source.attributionAccuracy === "number" && Number.isFinite(source.attributionAccuracy)
      ? Math.max(0, Math.min(100, Math.round(source.attributionAccuracy)))
      : null;

  if (explicitConfidence) {
    const level: AttributionLevel =
      explicitLevel ||
      (explicitConfidence === "organic"
        ? "direct"
        : rawAdId
          ? "ad"
          : rawAdset
            ? "adset"
            : "campaign");
    const accuracyPct =
      explicitAccuracy !== null
        ? explicitAccuracy
        : explicitConfidence === "verified"
          ? 100
          : explicitConfidence === "high"
            ? 96
            : explicitConfidence === "medium"
              ? 90
              : null;
    const methodLabel =
      ATTRIBUTION_METHOD_LABELS[explicitMethod] ||
      (explicitConfidence === "verified"
        ? "Verified source"
        : explicitConfidence === "organic"
          ? "Organic / Direct"
          : "Matched ad signal");

    return {
      confidence: explicitConfidence,
      accuracyPct,
      ...buildBadgeLabels(explicitConfidence, accuracyPct, level),
      methodLabel,
      level,
      evidence: explicitEvidence || methodLabel,
    };
  }

  // Backward-compatible inference for historical DB records without explicit attribution fields
  const lowerCampaign = rawCampaign.toLowerCase();
  if (!rawCampaign || lowerCampaign === "direct" || lowerCampaign === "organic / direct") {
    if (!rawAdId) {
      return {
        confidence: "organic",
        accuracyPct: null,
        ...buildBadgeLabels("organic", null, "direct"),
        methodLabel: "Organic / Direct",
        level: "direct",
        evidence: "No ad referral or campaign signal detected",
      };
    }
  }

  if (rawAdId || isNumericId(rawCampaign)) {
    const effectiveAdId = rawAdId || rawCampaign;
    const level: AttributionLevel =
      rawAd && !PLACEHOLDER_ADS.has(rawAd)
        ? "ad"
        : rawAdset && !PLACEHOLDER_ADSETS.has(rawAdset)
          ? "adset"
          : "ad";
    return {
      confidence: "verified",
      accuracyPct: 100,
      ...buildBadgeLabels("verified", 100, level),
      methodLabel: "Meta ad referral",
      level,
      evidence: `Verified by Meta Ad ID ${effectiveAdId}`,
    };
  }

  if (lowerCampaign === "website") {
    return {
      confidence: "verified",
      accuracyPct: 100,
      ...buildBadgeLabels("verified", 100, "campaign"),
      methodLabel: "Website form",
      level: "campaign",
      evidence: "Submitted via website lead form",
    };
  }

  if (lowerCampaign.includes("lead form")) {
    return {
      confidence: "verified",
      accuracyPct: 100,
      ...buildBadgeLabels("verified", 100, "campaign"),
      methodLabel: "Meta lead form",
      level: "campaign",
      evidence: `Submitted via ${rawCampaign}`,
    };
  }

  return {
    confidence: "verified",
    accuracyPct: 100,
    ...buildBadgeLabels("verified", 100, "campaign"),
    methodLabel: "Recorded source",
    level: "campaign",
    evidence: `Source recorded as ${rawCampaign}`,
  };
}

/**
 * Aggregates attribution confidence counts and percentages across a list of sources.
 */
export function summarizeAttributionAccuracy(
  sources: ReadonlyArray<ConversationSourceInput>
): AttributionSummary {
  let verified = 0;
  let high = 0;
  let medium = 0;
  let organic = 0;

  for (let i = 0; i < sources.length; i += 1) {
    const { confidence } = resolveSourceAttribution(sources[i]);
    if (confidence === "verified") verified += 1;
    else if (confidence === "high") high += 1;
    else if (confidence === "medium") medium += 1;
    else organic += 1;
  }

  const total = sources.length;
  const attributed = verified + high + medium;
  return {
    total,
    verified,
    high,
    medium,
    organic,
    attributedPct: total > 0 ? Math.round((attributed / total) * 100) : 0,
    verifiedPct: total > 0 ? Math.round((verified / total) * 100) : 0,
  };
}

/**
 * Normalizes `Conversation.source` for the Leads view, returning both the full
 * unmodified `Campaign Name - Ad set Name - Ad name` (`display`), a concise,
 * deduplicated label (`shortDisplay`), and structured attribution accuracy metadata.
 */
export function formatLeadSource(source: ConversationSourceInput): FormattedLeadSource {
  const attribution = resolveSourceAttribution(source);

  if (!source || typeof source === "string") {
    const raw = cleanStr(source);
    if (!raw || raw.toLowerCase() === "direct") {
      return {
        campaign: "Direct",
        adset: "",
        ad: "",
        display: "Direct",
        shortDisplay: "Direct",
        isUnresolvedId: false,
        attribution,
      };
    }
    if (isNumericId(raw)) {
      const fallback = `Campaign #${raw}`;
      return {
        campaign: raw,
        adset: "",
        ad: "",
        display: fallback,
        shortDisplay: fallback,
        isUnresolvedId: true,
        attribution,
      };
    }
    return {
      campaign: raw,
      adset: "",
      ad: "",
      display: raw,
      shortDisplay: raw,
      isUnresolvedId: false,
      attribution,
    };
  }

  const rawCampaign = cleanStr(source.campaign);
  const rawAdset = cleanStr(source.adset);
  const rawAd = cleanStr(source.ad);
  const rawAdId = cleanStr(source.adId);

  const campaign = rawCampaign && rawCampaign.toLowerCase() !== "direct" ? rawCampaign : "Direct";

  if (isNumericId(campaign)) {
    const realAdTitle = rawAd && !PLACEHOLDER_ADS.has(rawAd) ? rawAd : "";
    const fallback = realAdTitle ? `Campaign #${campaign} - ${realAdTitle}` : `Campaign #${campaign}`;
    return {
      campaign,
      adset: rawAdset,
      ad: rawAd,
      display: fallback,
      shortDisplay: fallback,
      isUnresolvedId: true,
      attribution,
    };
  }

  if (campaign === "Direct" || campaign === "Organic / Direct") {
    return {
      campaign,
      adset: rawAdset,
      ad: rawAd,
      display: campaign,
      shortDisplay: campaign,
      isUnresolvedId: false,
      attribution,
    };
  }

  // Group all Website leads under one unified "Website" campaign in dropdown filters
  if (campaign.toLowerCase() === "website") {
    return {
      campaign: "Website",
      adset: "",
      ad: "",
      display: "Website",
      shortDisplay: "Website",
      isUnresolvedId: false,
      attribution,
    };
  }

  const hasResolvedAdId = Boolean(rawAdId);
  const adsetPart =
    rawAdset && (hasResolvedAdId || !PLACEHOLDER_ADSETS.has(rawAdset)) ? rawAdset : "";
  const adPart = rawAd && (hasResolvedAdId || !PLACEHOLDER_ADS.has(rawAd)) ? rawAd : "";

  const display = [campaign, adsetPart, adPart].filter(Boolean).join(" - ");

  const cleanCampaign = hasResolvedAdId || (adsetPart && adPart) ? simplifyMetaLabel(campaign) : campaign;
  const cleanAdsetRaw = adsetPart ? simplifyMetaLabel(stripSharedPipeSuffix(adsetPart, campaign)) : "";
  const cleanAdNoSuffix = adPart ? simplifyMetaLabel(stripSharedPipeSuffix(adPart, campaign)) : "";
  const cleanAd = cleanAdNoSuffix ? stripRedundantAdPrefix(cleanAdNoSuffix, cleanAdsetRaw) : "";
  const cleanAdset = cleanAdsetRaw.replace(/\s+-\s+–\s+Copy$/i, " – Copy");

  const shortDisplay = [cleanCampaign, cleanAdset, cleanAd].filter(Boolean).join(" - ");

  return {
    campaign,
    adset: adsetPart,
    ad: adPart,
    display,
    shortDisplay: shortDisplay || display,
    isUnresolvedId: false,
    attribution,
  };
}

/**
 * Builds a flat, count-sorted list of campaign/source options for the Leads dropdown,
 * using `sourceKey` (full string) as `value` and `sourceLabel` (concise string) as `label`.
 */
export function buildCampaignFilterList(
  leads: ReadonlyArray<{ sourceDisplay: string; sourceLabel?: string }>
): CampaignFilterList {
  const counts = new Map<string, { label: string; count: number }>();
  for (const lead of leads) {
    const value = lead.sourceDisplay || "Direct";
    const label = lead.sourceLabel || value;
    const existing = counts.get(value);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(value, { label, count: 1 });
    }
  }

  const options: CampaignFilterOption[] = [];
  const websiteEntry = counts.get("Website");
  if (websiteEntry) {
    options.push({ value: "Website", label: websiteEntry.label, count: websiteEntry.count });
  }

  const directEntry = counts.get("Direct");
  if (directEntry) {
    options.push({ value: "Direct", label: directEntry.label, count: directEntry.count });
  }

  const sortedOthers = Array.from(counts.entries())
    .filter(([key]) => key !== "Website" && key !== "Direct")
    .sort((a, b) => b[1].count - a[1].count);

  for (const [value, info] of sortedOthers) {
    options.push({ value, label: info.label, count: info.count });
  }

  return {
    totalCount: leads.length,
    options,
  };
}

/**
 * Returns the concise trigger label and full tooltip text for the active campaign filter.
 */
export function getSelectedCampaignLabel(
  filterValue: string,
  list: CampaignFilterList
): { label: string; title: string } {
  if (!filterValue || filterValue === "All campaigns") {
    const text = `All campaigns (${list.totalCount})`;
    return { label: text, title: text };
  }
  const match = list.options.find((opt) => opt.value === filterValue);
  if (match) {
    return {
      label: `${match.label} (${match.count})`,
      title: `${match.value} (${match.count})`,
    };
  }
  return { label: filterValue, title: filterValue };
}
