"use client";

import React from "react";
import { Check, Lock } from "lucide-react";
import {
  CONFIGURABLE_PAGE_KEYS,
  PAGE_ACCESS_CATALOG,
  isPageDisallowedForRole,
  type CanonicalRole,
  type PageAccessGroup,
  type PageAccessKey,
} from "../utils/roles";

const PAGE_GROUPS: ReadonlyArray<PageAccessGroup> = [
  "Admissions",
  "Operations",
  "Finance",
];

export interface PageAccessSelectorProps {
  selectedPages: ReadonlyArray<PageAccessKey>;
  onChange: (nextPages: PageAccessKey[]) => void;
  role?: CanonicalRole;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Grouped, keyboard- and touch-accessible checkbox grid for selecting CRM pages.
 * Uses CRM theme tokens exclusively so light and dark modes work automatically.
 */
export function PageAccessSelector({
  selectedPages,
  onChange,
  role,
  disabled = false,
  compact = false,
}: PageAccessSelectorProps) {
  const availableKeys = role
    ? CONFIGURABLE_PAGE_KEYS.filter((k) => !isPageDisallowedForRole(role, k))
    : CONFIGURABLE_PAGE_KEYS;
  const availableKeySet = new Set<PageAccessKey>(availableKeys);
  const selectedSet = new Set<PageAccessKey>(selectedPages.filter((k) => availableKeySet.has(k)));
  const allSelected = selectedSet.size === availableKeys.length;

  const togglePage = (key: PageAccessKey) => {
    if (disabled || !availableKeySet.has(key)) return;
    const next = new Set(selectedSet);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(availableKeys.filter((k) => next.has(k)));
  };

  const handleSelectAll = () => {
    if (disabled) return;
    onChange([...availableKeys]);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-medium" style={{ color: "var(--text-secondary)" }}>
          {selectedSet.size} of {availableKeys.length} pages selected
        </span>
        {!disabled && !allSelected && (
          <button
            type="button"
            onClick={handleSelectAll}
            className="text-[11px] font-semibold transition-opacity hover:opacity-80 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)] rounded"
            style={{ color: "var(--bg-banner)" }}
          >
            Select all
          </button>
        )}
      </div>

      <div className={compact ? "space-y-3" : "space-y-4"}>
        {PAGE_GROUPS.map((group) => {
          const items = PAGE_ACCESS_CATALOG.filter(
            (p) => p.group === group && availableKeySet.has(p.key)
          );
          if (items.length === 0) return null;
          return (
            <fieldset key={group} className="space-y-1.5 min-w-0">
              <legend
                className="text-[10px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: "var(--text-muted)" }}
              >
                {group}
              </legend>
              <div
                className={
                  compact
                    ? "grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                    : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
                }
              >
                {items.map((page) => {
                  const checked = selectedSet.has(page.key);
                  return (
                    <label
                      key={page.key}
                      className={`flex items-start gap-2.5 rounded-lg px-3 py-2.5 min-h-[44px] transition-colors select-none ${disabled ? "opacity-55 cursor-not-allowed" : "cursor-pointer hover:bg-[var(--bg-hover)]"
                        }`}
                      style={{
                        background: checked ? "var(--bg-selected)" : "var(--bg-input)",
                        border: `1px solid ${checked ? "var(--bg-banner)" : "var(--border-input)"}`,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => togglePage(page.key)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="mt-0.5 w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center transition-colors"
                        style={{
                          background: checked ? "var(--bg-banner)" : "var(--bg-card)",
                          border: `1px solid ${checked ? "var(--bg-banner)" : "var(--border-input)"}`,
                          color: "var(--bg-card)",
                        }}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block text-[12px] font-semibold leading-snug"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {page.label}
                        </span>
                        {!compact && (
                          <span
                            className="block text-[11px] leading-snug mt-0.5"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {page.description}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>

      {/* Contextual role capability reminders & fixed security boundaries */}
      <div
        className="rounded-lg px-3 py-2 text-[11px] leading-relaxed space-y-1"
        style={{
          background: "var(--bg-panel)",
          border: "1px solid var(--border-main)",
          color: "var(--text-secondary)",
        }}
      >
        <p className="flex items-start gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: "var(--text-muted)" }} />
          <span>
            AI Agent pages remain Chairman-only. Profile and personal Settings are always available.
          </span>
        </p>
        {role === "marketing" && (
          <p style={{ color: "var(--label-amber-text)" }}>
            Marketing accounts remain view-only on all selected pages.
          </p>
        )}
        {role === "enrollment_director" && (
          <p style={{ color: "var(--label-amber-text)" }}>
            Enrollment Directors remain scoped to their assigned branch on Admissions pages.
          </p>
        )}
      </div>
    </div>
  );
}

