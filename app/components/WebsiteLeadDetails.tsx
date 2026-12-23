"use client";

import React from "react";
import { ExternalLink, Globe } from "lucide-react";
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

/**
 * Compact summary card rendered inside empty WhatsApp threads for Website leads
 * so Admissions staff immediately see program, instrument, language, and page before messaging.
 */
export function WebsiteLeadEmptyThreadSummary({
  conversation,
}: {
  conversation: WebsiteLeadLike;
}) {
  const meta = resolveWebsiteLeadMeta(conversation);
  if (!meta.isWebsiteLead) return null;

  const rows: Array<{ label: string; value: string; href?: string | null }> = [];
  if (meta.program) rows.push({ label: "Program", value: meta.program });
  if (meta.instrument) rows.push({ label: "Instrument", value: meta.instrument });
  if (meta.languageLabel) rows.push({ label: "Language", value: meta.languageLabel });
  if (meta.pageDisplay) {
    rows.push({ label: "Page", value: meta.pageDisplay, href: meta.pageHref });
  }
  if (meta.submittedAtLabel) {
    rows.push({ label: "Submitted", value: meta.submittedAtLabel });
  }

  return (
    <div
      className="mt-3 pt-3 text-start"
      style={{ borderTop: "1px solid var(--border-main)" }}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span
          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border"
          style={{
            background: "var(--label-teal-bg)",
            borderColor: "var(--label-teal-border)",
            color: "var(--label-teal-text)",
          }}
        >
          <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{meta.sourceLabel || "Website"}</span>
        </span>
        {meta.submissionCount > 1 && (
          <span className="text-[10px] font-medium" style={{ color: "var(--text-secondary)" }}>
            Updated {meta.submissionCount} times
          </span>
        )}
      </div>
      {rows.length > 0 && (
        <dl className="grid grid-cols-1 gap-1.5 text-[11px]">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3 min-w-0">
              <dt className="shrink-0" style={{ color: "var(--text-secondary)" }}>
                {row.label}
              </dt>
              <dd className="min-w-0 truncate font-medium" style={{ color: "var(--text-primary)" }}>
                {row.href ? (
                  <a
                    href={row.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={row.href}
                    className="inline-flex items-center gap-1 max-w-full hover:underline"
                    style={{ color: "var(--label-blue-text)" }}
                  >
                    <span className="truncate">{row.value}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  row.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
