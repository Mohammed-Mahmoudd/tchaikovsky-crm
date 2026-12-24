"use client";

import React from "react";
import {
  formatLeadSource,
  type AttributionConfidence,
  type ConversationSourceInput,
  type SourceAttributionMeta,
} from "../utils/leadSource";

interface ConfidenceStyleTokens {
  bg: string;
  border: string;
  text: string;
  dot: string;
}

const CONFIDENCE_TOKENS: Record<AttributionConfidence, ConfidenceStyleTokens> = {
  verified: {
    bg: "var(--label-green-bg)",
    border: "var(--label-green-border)",
    text: "var(--label-green-text)",
    dot: "var(--label-green-dot)",
  },
  high: {
    bg: "var(--label-blue-bg)",
    border: "var(--label-blue-border)",
    text: "var(--label-blue-text)",
    dot: "var(--label-blue-dot)",
  },
  medium: {
    bg: "var(--label-amber-bg)",
    border: "var(--label-amber-border)",
    text: "var(--label-amber-text)",
    dot: "var(--label-amber-dot)",
  },
  organic: {
    bg: "var(--label-slate-bg)",
    border: "var(--label-slate-border)",
    text: "var(--label-slate-text)",
    dot: "var(--label-slate-dot)",
  },
};

export function SourceAttributionBadge({
  attribution,
  compact = false,
}: {
  attribution: SourceAttributionMeta;
  compact?: boolean;
}) {
  const tokens = CONFIDENCE_TOKENS[attribution.confidence] || CONFIDENCE_TOKENS.organic;
  const label = compact ? attribution.compactBadgeLabel : attribution.badgeLabel;

  return (
    <span
      className={
        compact
          ? "inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap leading-none"
          : "inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap leading-tight"
      }
      style={{
        background: tokens.bg,
        color: tokens.text,
        border: `1px solid ${tokens.border}`,
      }}
      title={attribution.evidence}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ background: tokens.dot }}
      />
      <span>{label}</span>
    </span>
  );
}

/**
 * Shared formal Source + Attribution Accuracy block used in the Inbox sidebar
 * and the Pipeline lead detail panel so source and confidence display identically.
 */
export function LeadSourceSection({
  source,
  variant = "sidebar",
}: {
  source: ConversationSourceInput;
  variant?: "sidebar" | "panel";
}) {
  const formatted = formatLeadSource(source);
  const { attribution } = formatted;
  const isDirect = attribution.confidence === "organic";
  const isWebsite = formatted.campaign.toLowerCase() === "website";
  const showAdHierarchy = !isDirect && !isWebsite;

  const headingClass =
    variant === "panel"
      ? "text-[10px] font-bold tracking-widest uppercase"
      : "text-[9px] font-bold tracking-widest uppercase";
  const containerClass = variant === "panel" ? "mb-6" : "mb-5";

  return (
    <div className={containerClass}>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <h3 className={headingClass} style={{ color: "var(--bg-banner)" }}>
          Source
        </h3>
        <SourceAttributionBadge attribution={attribution} />
      </div>

      <div
        className="rounded-[6px] p-2.5 min-w-0"
        style={{ background: "var(--bg-input)" }}
      >
        <p
          className={
            variant === "panel"
              ? "text-[12px] font-semibold break-words mb-0.5"
              : "text-[11px] font-bold break-words mb-0.5"
          }
          style={{ color: "var(--text-primary)" }}
          title={formatted.display}
        >
          {formatted.campaign || "Organic / Direct"}
        </p>

        {showAdHierarchy && (
          <>
            {formatted.adset ? (
              <p
                className="text-[10px] break-words"
                style={{ color: "var(--text-secondary)" }}
              >
                {formatted.adset}
              </p>
            ) : attribution.level === "campaign" ? (
              <p
                className="text-[10px] break-words"
                style={{ color: "var(--text-muted)" }}
              >
                Ad set not provided by Meta
              </p>
            ) : null}

            {formatted.ad ? (
              <p
                className="text-[10px] break-words"
                style={{ color: "var(--text-secondary)" }}
              >
                {formatted.ad}
              </p>
            ) : null}
          </>
        )}

        <p
          className="text-[10px] break-words mt-1.5 pt-1.5"
          style={{
            color: "var(--text-muted)",
            borderTop: "1px solid var(--border-main)",
          }}
          title={attribution.evidence}
        >
          {attribution.methodLabel}
          {attribution.level === "campaign" && attribution.confidence === "medium"
            ? " · Campaign only"
            : ""}
        </p>
      </div>
    </div>
  );
}
