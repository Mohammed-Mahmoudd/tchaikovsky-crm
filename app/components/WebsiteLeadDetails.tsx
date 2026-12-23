"use client";

import React from "react";
import { ExternalLink } from "lucide-react";
import type { WebsiteLeadLike } from "../utils/websiteLead";
import { resolveWebsiteLeadMeta } from "../utils/websiteLead";

interface WebsiteLeadFieldsProps {
  conversation: WebsiteLeadLike;
  /** Compact size matches Inbox/ConversationDetails sidebars; comfortable matches Pipeline drawer. */
  size?: "compact" | "comfortable";
}

/**
 * Displays structured Website Lead fields (program, language, page, submission time/count)
 * inside existing Form Answers sections using CRM theme tokens only.
 */
export function WebsiteLeadFormFields({
  conversation,
  size = "compact",
}: WebsiteLeadFieldsProps) {
  const meta = resolveWebsiteLeadMeta(conversation);
  if (
    !meta.isWebsiteLead &&
    !meta.program &&
    !meta.languageLabel &&
    !meta.pageDisplay &&
    !meta.submittedAtLabel
  ) {
    return null;
  }

  const labelClass = size === "comfortable" ? "text-[11px] mb-0.5" : "text-[10px]";
  const valueClass =
    size === "comfortable" ? "text-[13px] break-words" : "text-[11px] font-medium break-words";
  const rowGap = size === "comfortable" ? "mb-1.5" : "mb-2";

  return (
    <>
      {meta.program && (
        <div className={rowGap}>
          <p className={labelClass} style={{ color: "var(--text-secondary)" }}>
            program
          </p>
          <p className={valueClass} style={{ color: "var(--text-primary)" }}>
            {meta.program}
          </p>
        </div>
      )}
      {meta.languageLabel && (
        <div className={rowGap}>
          <p className={labelClass} style={{ color: "var(--text-secondary)" }}>
            language
          </p>
          <p className={valueClass} style={{ color: "var(--text-primary)" }}>
            {meta.languageLabel}
          </p>
        </div>
      )}
      {meta.pageDisplay && (
        <div className={rowGap}>
          <p className={labelClass} style={{ color: "var(--text-secondary)" }}>
            page
          </p>
          {meta.pageHref ? (
            <a
              href={meta.pageHref}
              target="_blank"
              rel="noopener noreferrer"
              title={meta.pageHref}
              className={`inline-flex items-center gap-1 max-w-full hover:underline ${valueClass}`}
              style={{ color: "var(--label-blue-text)" }}
            >
              <span className="truncate">{meta.pageDisplay}</span>
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <p className={valueClass} style={{ color: "var(--text-primary)" }}>
              {meta.pageDisplay}
            </p>
          )}
        </div>
      )}
      {meta.submittedAtLabel && (
        <div>
          <p className={labelClass} style={{ color: "var(--text-secondary)" }}>
            website submission
          </p>
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className={valueClass} style={{ color: "var(--text-primary)" }}>
              {meta.submittedAtLabel}
            </p>
            {meta.submissionCount > 1 && (
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full border"
                style={{
                  background: "var(--label-teal-bg)",
                  borderColor: "var(--label-teal-border)",
                  color: "var(--label-teal-text)",
                }}
              >
                {meta.submissionCount} submissions
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
}
