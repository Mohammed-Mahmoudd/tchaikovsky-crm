import React from "react";
import { findNormalizedMatchRanges, type TextMatchRange } from "./chatMessageSearch";

export interface SearchHighlightOptions {
  query: string;
  isActiveMatch: boolean;
  fallbackToTokens?: boolean;
}

const INACTIVE_MARK_STYLE: React.CSSProperties = {
  background: "var(--label-amber-bg)",
  color: "var(--label-amber-text)",
  boxShadow: "inset 0 0 0 1px var(--label-amber-border)",
};

const ACTIVE_MARK_STYLE: React.CSSProperties = {
  background: "var(--bg-banner)",
};

/**
 * Renders precomputed UTF-16 match ranges as theme-aware `<mark>` elements.
 */
export function renderHighlightedRanges(
  text: string,
  ranges: ReadonlyArray<TextMatchRange>,
  isActiveMatch: boolean,
  keyPrefix = "hl"
): React.ReactNode {
  if (!text || ranges.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < ranges.length; i += 1) {
    const range = ranges[i];
    if (range.start > cursor) {
      nodes.push(text.slice(cursor, range.start));
    }
    if (range.end > range.start) {
      nodes.push(
        <mark
          key={`${keyPrefix}-${i}`}
          data-search-match={isActiveMatch ? "active" : "match"}
          className={
            isActiveMatch
              ? "rounded-sm px-0.5 py-px font-semibold text-white"
              : "rounded-sm px-0.5 py-px"
          }
          style={isActiveMatch ? ACTIVE_MARK_STYLE : INACTIVE_MARK_STYLE}
        >
          {text.slice(range.start, range.end)}
        </mark>
      );
    }
    cursor = Math.max(cursor, range.end);
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

/**
 * Highlights all normalized matches of `highlight.query` inside plain `text`.
 */
export function renderHighlightedText(
  text: string,
  highlight?: SearchHighlightOptions,
  keyPrefix = "hl"
): React.ReactNode {
  if (!text || !highlight || !highlight.query) return text;
  const ranges = findNormalizedMatchRanges(text, highlight.query, {
    fallbackToTokens: highlight.fallbackToTokens,
  });
  if (ranges.length === 0) return text;
  return renderHighlightedRanges(text, ranges, highlight.isActiveMatch, keyPrefix);
}

