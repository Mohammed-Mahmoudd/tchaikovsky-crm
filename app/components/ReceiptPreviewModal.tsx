"use client";

import React, { useEffect } from "react";
import { Download, ExternalLink, FileText, X } from "lucide-react";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { resolveDirectMediaUrl } from "../utils/apiBase";

export interface PreviewableReceipt {
  url: string;
  fileName: string;
  mimeType?: string;
}

export interface ReceiptPreviewModalProps {
  receipt: PreviewableReceipt | null;
  onClose: () => void;
}

export function isPdfReceipt(receipt: PreviewableReceipt): boolean {
  const mime = (receipt.mimeType || "").toLowerCase();
  if (mime === "application/pdf") return true;
  if (/\.pdf(\?|$)/i.test(receipt.url)) return true;
  if (/\.pdf$/i.test(receipt.fileName)) return true;
  return false;
}

export function isImageReceiptFile(receipt: PreviewableReceipt): boolean {
  if (isPdfReceipt(receipt)) return false;
  const mime = (receipt.mimeType || "").toLowerCase();
  if (mime.startsWith("image/")) return true;
  if (/\.(png|jpe?g|webp|gif|bmp|avif|heic)(\?|$)/i.test(receipt.url)) return true;
  if (/\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(receipt.fileName)) return true;
  // Avoid rendering non-image documents (e.g. .docx, .xlsx, .zip) as broken <img> tags
  if (/\.[a-z0-9]{2,6}$/i.test(receipt.fileName)) return false;
  if (/\.[a-z0-9]{2,6}(\?|$)/i.test(receipt.url.split("#")[0])) return false;
  // Extensionless media uploads without explicit non-image mime are typically photos
  return !mime || mime === "application/octet-stream";
}

function buildDownloadUrl(rawUrl: string, fileName: string): string {
  if (!rawUrl || rawUrl.startsWith("blob:") || rawUrl.startsWith("data:")) {
    return rawUrl;
  }
  const isOwnMediaEndpoint =
    /^\/(?:crm-)?api\/messages\/media\//i.test(rawUrl) ||
    /^https?:\/\/[^/]+\/(?:crm-)?api\/messages\/media\//i.test(rawUrl);
  if (!isOwnMediaEndpoint) {
    return rawUrl;
  }
  try {
    const sep = rawUrl.includes("?") ? "&" : "?";
    return `${rawUrl}${sep}download=1&name=${encodeURIComponent(fileName || "receipt")}`;
  } catch {
    return rawUrl;
  }
}

/**
 * Universal fullscreen document & image receipt preview modal:
 * - Renders PDFs inline via same-origin `<iframe>` (with Open/Download fallback for mobile Safari).
 * - Renders images centered with full containment.
 * - Supports Escape key and mobile hardware/swipe Back without closing underlying modals.
 */
export function ReceiptPreviewModal({
  receipt,
  onClose,
}: ReceiptPreviewModalProps) {
  useMobileBackLayer({
    id: "receipt-preview-modal",
    active: Boolean(receipt),
    onBack: onClose,
    scope: "overlay",
  });

  useEffect(() => {
    if (!receipt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [receipt, onClose]);

  if (!receipt) return null;

  const resolvedUrl = resolveDirectMediaUrl(receipt.url);
  const isPdf = isPdfReceipt(receipt);
  const isImg = isImageReceiptFile(receipt);
  const downloadHref = buildDownloadUrl(resolvedUrl, receipt.fileName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${receipt.fileName || "document"}`}
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 animate-in fade-in duration-150"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92dvh] rounded-xl shadow-2xl border flex flex-col overflow-hidden"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-main)",
          color: "var(--text-primary)",
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 flex items-center justify-between gap-3 border-b shrink-0"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-main)" }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <FileText className="w-4 h-4 shrink-0" style={{ color: "var(--bg-banner)" }} />
            <span
              className="text-[13.5px] font-semibold truncate"
              style={{ color: "var(--text-primary)" }}
              title={receipt.fileName}
            >
              {receipt.fileName || "Document preview"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={downloadHref}
              download={receipt.fileName || "receipt"}
              className="min-h-[36px] sm:min-h-[30px] px-2.5 rounded-[6px] border text-[11.5px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Download</span>
            </a>
            <a
              href={resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] sm:min-h-[30px] px-2.5 rounded-[6px] border text-[11.5px] font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] transition-colors"
              style={{
                background: "var(--bg-input)",
                borderColor: "var(--border-input)",
                color: "var(--text-primary)",
              }}
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Open tab</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              title="Close"
              className="min-w-[36px] min-h-[36px] sm:min-w-[30px] sm:min-h-[30px] flex items-center justify-center rounded-[6px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div
          className="flex-1 min-h-0 overflow-auto flex items-center justify-center"
          style={{ background: "var(--bg-page)" }}
        >
          {isPdf ? (
            <iframe
              src={resolvedUrl}
              title={receipt.fileName || "PDF receipt"}
              className="w-full h-[76dvh] border-0 bg-white"
            />
          ) : isImg ? (
            <div className="p-3 sm:p-5 w-full flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedUrl}
                alt={receipt.fileName || "Receipt preview"}
                className="max-w-full max-h-[76dvh] object-contain rounded-lg shadow-sm"
              />
            </div>
          ) : (
            <div className="p-10 text-center space-y-3">
              <FileText
                className="w-10 h-10 mx-auto"
                style={{ color: "var(--text-muted)" }}
              />
              <p className="text-[13.5px] font-semibold">{receipt.fileName}</p>
              <a
                href={downloadHref}
                download={receipt.fileName || "receipt"}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] text-[12.5px] font-semibold text-white"
                style={{ background: "var(--bg-banner)" }}
              >
                <Download className="w-4 h-4" />
                <span>Download document</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
