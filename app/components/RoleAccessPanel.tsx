"use client";

import React, { useMemo, useState } from "react";
import { RotateCcw, ShieldCheck } from "lucide-react";
import {
  CONFIGURABLE_ROLES,
  getRoleDisplayName,
  getSystemDefaultPagesForRole,
  normalizeRole,
  organizeTeamMembersByRole,
  type ConfigurableRole,
  type PageAccessKey,
  type Role,
  type RoleAccessPolicySummary,
} from "../utils/roles";
import { PageAccessSelector } from "./PageAccessSelector";

export interface RoleAccessTeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  branch?: string;
  avatar?: string;
  allowedPages?: PageAccessKey[] | null;
  effectivePages?: PageAccessKey[];
  active: boolean;
}

export interface RoleAccessPanelProps {
  policies: ReadonlyArray<RoleAccessPolicySummary>;
  loadingPolicies: boolean;
  policiesError: string | null;
  onRetryLoad: () => void;
  onSaveRolePolicy: (
    role: ConfigurableRole,
    pages: PageAccessKey[]
  ) => Promise<{ ok: boolean; error?: string; affectedUsers?: number }>;
  onResetRolePolicy: (
    role: ConfigurableRole
  ) => Promise<{ ok: boolean; error?: string; affectedUsers?: number }>;
  team: ReadonlyArray<RoleAccessTeamMember>;
  onEditMemberAccess: (member: RoleAccessTeamMember) => void;
}

function areSamePageLists(a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Chairman-only Access Control workspace for managing Role default pages
 * and auditing/launching per-user page overrides.
 */
export function RoleAccessPanel({
  policies,
  loadingPolicies,
  policiesError,
  onRetryLoad,
  onSaveRolePolicy,
  onResetRolePolicy,
  team,
  onEditMemberAccess,
}: RoleAccessPanelProps) {
  const [selectedRole, setSelectedRole] = useState<ConfigurableRole>("admission_officer");
  const [draftByRole, setDraftByRole] = useState<Partial<Record<ConfigurableRole, PageAccessKey[]>>>({});
  const [savingRole, setSavingRole] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const policyMap = useMemo(() => {
    const map: Partial<Record<ConfigurableRole, RoleAccessPolicySummary>> = {};
    for (const p of policies) {
      map[p.role] = p;
    }
    return map;
  }, [policies]);

  const activePolicy = policyMap[selectedRole];
  const savedPages: PageAccessKey[] = useMemo(
    () => activePolicy?.pages ?? getSystemDefaultPagesForRole(selectedRole),
    [activePolicy, selectedRole]
  );
  const systemDefaults: PageAccessKey[] = useMemo(
    () => activePolicy?.systemDefaultPages ?? getSystemDefaultPagesForRole(selectedRole),
    [activePolicy, selectedRole]
  );
  const draftPages = draftByRole[selectedRole] ?? savedPages;
  const isDirty = !areSamePageLists(draftPages, savedPages);
  const differsFromSystem = Boolean(activePolicy?.isCustom) || !areSamePageLists(draftPages, systemDefaults);

  const nonChairmanGroups = useMemo(
    () =>
      organizeTeamMembersByRole(
        team.filter((m) => normalizeRole(m.role) !== "chairman")
      ),
    [team]
  );

  const handleSelectRole = (role: ConfigurableRole) => {
    setSelectedRole(role);
    setStatusMsg(null);
  };

  const handleDraftChange = (nextPages: PageAccessKey[]) => {
    setDraftByRole((prev) => ({ ...prev, [selectedRole]: nextPages }));
    setStatusMsg(null);
  };

  const handleSave = async () => {
    if (savingRole) return;
    if (draftPages.length === 0) {
      setStatusMsg({ ok: false, text: "Select at least one page for this role." });
      return;
    }
    setSavingRole(true);
    setStatusMsg(null);
    const res = await onSaveRolePolicy(selectedRole, draftPages);
    setSavingRole(false);
    if (!res.ok) {
      setStatusMsg({ ok: false, text: res.error || "Could not update role access." });
      return;
    }
    setDraftByRole((prev) => {
      const next = { ...prev };
      delete next[selectedRole];
      return next;
    });
    const affected = res.affectedUsers ?? 0;
    setStatusMsg({
      ok: true,
      text:
        affected > 0
          ? `${getRoleDisplayName(selectedRole)} default pages saved and applied to ${affected} ${affected === 1 ? "user" : "users"}.`
          : `${getRoleDisplayName(selectedRole)} default pages saved.`,
    });
  };

  const handleReset = async () => {
    if (savingRole) return;
    setSavingRole(true);
    setStatusMsg(null);
    const res = await onResetRolePolicy(selectedRole);
    setSavingRole(false);
    if (!res.ok) {
      setStatusMsg({ ok: false, text: res.error || "Could not reset role defaults." });
      return;
    }
    setDraftByRole((prev) => {
      const next = { ...prev };
      delete next[selectedRole];
      return next;
    });
    setStatusMsg({
      ok: true,
      text: `${getRoleDisplayName(selectedRole)} reset to system default pages.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Card 1: Role default pages */}
      <section
        className="rounded-xl p-5"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-main)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-4 mb-4" style={{ borderBottom: "1px solid var(--border-main)" }}>
          <div>
            <h2 className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
              Role default pages
            </h2>
            <p className="text-[12px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Choose which pages each role accesses by default. Users without custom overrides update immediately.
            </p>
          </div>
          <span
            className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0"
            style={{
              background: "var(--bg-pill)",
              border: "1px solid var(--border-main)",
              color: "var(--text-secondary)",
            }}
          >
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: "var(--bg-banner)" }} />
            Chairman always has full access
          </span>
        </div>

        {loadingPolicies ? (
          <div className="space-y-3 py-4">
            <div className="h-9 rounded-lg animate-pulse" style={{ background: "var(--bg-pill)" }} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-14 rounded-lg animate-pulse" style={{ background: "var(--bg-pill)" }} />
              ))}
            </div>
          </div>
        ) : policiesError ? (
          <div
            className="rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{
              background: "var(--label-red-bg)",
              border: "1px solid var(--label-red-border)",
              color: "var(--label-red-text)",
            }}
          >
            <p className="text-[12px] font-medium">{policiesError}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="min-h-[36px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer shrink-0"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--label-red-border)",
                color: "var(--label-red-text)",
              }}
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Role selector tabs */}
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Configurable CRM roles">
              {CONFIGURABLE_ROLES.map((roleKey) => {
                const isSelected = roleKey === selectedRole;
                const info = policyMap[roleKey];
                return (
                  <button
                    key={roleKey}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectRole(roleKey)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-3 rounded-lg text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bg-banner)]"
                    style={
                      isSelected
                        ? {
                            background: "var(--bg-banner)",
                            color: "#ffffff",
                            border: "1px solid var(--bg-banner)",
                          }
                        : {
                            background: "var(--bg-input)",
                            color: "var(--text-primary)",
                            border: "1px solid var(--border-input)",
                          }
                    }
                  >
                    <span>{getRoleDisplayName(roleKey)}</span>
                    {info?.isCustom && (
                      <span
                        className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded"
                        style={
                          isSelected
                            ? { background: "rgba(255,255,255,0.22)", color: "#ffffff" }
                            : { background: "var(--bg-selected)", color: "var(--bg-banner)" }
                        }
                      >
                        Edited
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected role context line */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
                  {getRoleDisplayName(selectedRole)}
                </h3>
                <p className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  {activePolicy
                    ? `${activePolicy.inheritingUsersCount} active ${
                        activePolicy.inheritingUsersCount === 1 ? "user inherits" : "users inherit"
                      } these defaults${
                        activePolicy.customUsersCount > 0
                          ? ` · ${activePolicy.customUsersCount} ${
                              activePolicy.customUsersCount === 1 ? "uses" : "use"
                            } custom pages`
                          : ""
                      }`
                    : "System default access"}
                </p>
              </div>
            </div>

            <PageAccessSelector
              selectedPages={draftPages}
              onChange={handleDraftChange}
              role={selectedRole}
              disabled={savingRole}
            />

            {statusMsg && (
              <p
                role="status"
                className="text-[12px] font-medium"
                style={{
                  color: statusMsg.ok ? "var(--label-green-text)" : "var(--label-red-text)",
                }}
              >
                {statusMsg.text}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2" style={{ borderTop: "1px solid var(--border-main)" }}>
              {differsFromSystem && (
                <button
                  type="button"
                  disabled={savingRole}
                  onClick={handleReset}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-3 rounded-lg text-[12px] font-medium transition-opacity hover:opacity-85 cursor-pointer disabled:opacity-50"
                  style={{
                    background: "var(--bg-pill)",
                    border: "1px solid var(--border-input)",
                    color: "var(--text-primary)",
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset to system default
                </button>
              )}
              <button
                type="button"
                disabled={savingRole || !isDirty || draftPages.length === 0}
                onClick={handleSave}
                className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-4 rounded-lg text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  background: "var(--bg-banner)",
                  color: "#ffffff",
                }}
              >
                {savingRole ? "Saving..." : "Save role defaults"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Card 2: Per-user page overrides summary */}
      <section
        className="rounded-xl p-5"
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-main)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div className="pb-3 mb-3" style={{ borderBottom: "1px solid var(--border-main)" }}>
          <h2 className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
            User-specific page access
          </h2>
          <p className="text-[12px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Override pages for individual staff members without changing their role.
          </p>
        </div>

        {nonChairmanGroups.length === 0 ? (
          <p className="text-[12px] py-4" style={{ color: "var(--text-secondary)" }}>
            No non-Chairman team members found. Add staff in the General tab first.
          </p>
        ) : (
          <div className="space-y-4">
            {nonChairmanGroups.map((group) => (
              <div key={group.key} className="space-y-1.5">
                <p
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: "var(--text-muted)" }}
                >
                  {group.label}
                </p>
                <div className="divide-y" style={{ borderColor: "var(--border-main)" }}>
                  {group.members.map((member) => {
                    const isCustom = Array.isArray(member.allowedPages) && member.allowedPages.length > 0;
                    const effectiveCount = member.effectivePages?.length ?? 0;
                    return (
                      <div
                        key={member.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 ${
                          member.active ? "" : "opacity-55"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="text-[13px] font-medium truncate"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {member.name}
                            </span>
                            <span
                              className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                              style={
                                isCustom
                                  ? {
                                      background: "var(--bg-selected)",
                                      color: "var(--bg-banner)",
                                      border: "1px solid var(--label-blue-border)",
                                    }
                                  : {
                                      background: "var(--bg-pill)",
                                      color: "var(--text-secondary)",
                                      border: "1px solid var(--border-main)",
                                    }
                              }
                            >
                              {isCustom
                                ? `Custom · ${effectiveCount} ${effectiveCount === 1 ? "page" : "pages"}`
                                : `Role default · ${effectiveCount} ${effectiveCount === 1 ? "page" : "pages"}`}
                            </span>
                            {!member.active && (
                              <span
                                className="text-[10px] font-medium px-1.5 py-0.5 rounded"
                                style={{ background: "var(--bg-pill)", color: "var(--text-muted)" }}
                              >
                                Deactivated
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] truncate mt-0.5" style={{ color: "var(--text-secondary)" }}>
                            {getRoleDisplayName(member.role)} · {member.email}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditMemberAccess(member)}
                          className="self-start sm:self-center min-h-[44px] sm:min-h-[30px] px-3 rounded-lg text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{
                            background: "var(--bg-input)",
                            border: "1px solid var(--border-input)",
                            color: "var(--text-primary)",
                          }}
                        >
                          Edit access
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

