"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart2,
  Bot,
  Calendar,
  Download,
  Inbox,
  Layers,
  LayoutGrid,
  ListTodo,
  LogOut,
  MessageSquare,
  Moon,
  Repeat,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth, canAccessRoute, normalizeRole } from "./AuthProvider";
import { useTheme } from "./ThemeProvider";
import { useCRM } from "../context/CRMContext";
import { useSidebarLayout } from "./SidebarLayoutContext";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import { markMobileBackNavigating } from "../utils/mobileBackStack";
import {
  buildMobileDockNav,
  isMobileRouteActive,
} from "../utils/mobileDockNav";
import {
  isSidebarRouteActive,
  type SidebarBadge,
  type SidebarBadgeTone,
  type SidebarIconKey,
} from "../utils/sidebarNav";
import {
  computeMobileKeyboardViewport,
  type MobileViewportBaseline,
} from "../utils/mobileViewport";
import { markTeamSidebarNavigation } from "../utils/teamAuditNav";

const NON_KEYBOARD_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "range",
  "color",
  "image",
]);

function isEditableKeyboardTarget(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") {
    const type = ((el as HTMLInputElement).type || "text").toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

const TAB_BADGE_STYLES: Record<SidebarBadgeTone, React.CSSProperties> = {
  banner: { background: "#0066FF", color: "#ffffff" },
  green: { background: "#10B981", color: "#ffffff" },
  red: { background: "#EF4444", color: "#ffffff" },
  amber: { background: "#F59E0B", color: "#ffffff" },
  neutral: { background: "#64748B", color: "#ffffff" },
};

function renderNavIcon(icon: SidebarIconKey, active: boolean, size: "sm" | "md" = "md") {
  const strokeWidth = active ? 2.15 : 1.8;
  const cls = size === "sm" ? "w-[16px] h-[16px] shrink-0" : "w-[19px] h-[19px] shrink-0";
  switch (icon) {
    case "inbox":
      return <Inbox className={cls} strokeWidth={strokeWidth} />;
    case "operation-inbox":
      return <MessageSquare className={cls} strokeWidth={strokeWidth} />;
    case "finance-inbox":
      return <Wallet className={cls} strokeWidth={strokeWidth} />;
    case "auditions":
      return <Calendar className={cls} strokeWidth={strokeWidth} />;
    case "pipeline":
      return (
        <svg
          width={size === "sm" ? 16 : 19}
          height={size === "sm" ? 16 : 19}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cls}
        >
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="8" y1="12" x2="20" y2="12" />
          <line x1="12" y1="18" x2="20" y2="18" />
        </svg>
      );
    case "follow-ups":
      return <ListTodo className={cls} strokeWidth={strokeWidth} />;
    case "leads":
      return <Download className={cls} strokeWidth={strokeWidth} />;
    case "reports":
      return <BarChart2 className={cls} strokeWidth={strokeWidth} />;
    case "team-activities":
      return <Activity className={cls} strokeWidth={strokeWidth} />;
    case "agent":
      return <Bot className={cls} strokeWidth={strokeWidth} />;
    case "agent-overview":
      return <ShieldCheck className={cls} strokeWidth={strokeWidth} />;
    case "agent-leads":
      return <Users className={cls} strokeWidth={strokeWidth} />;
    case "agent-studio":
      return <Layers className={cls} strokeWidth={strokeWidth} />;
    case "agent-follow-up":
      return <Repeat className={cls} strokeWidth={strokeWidth} />;
    case "profile":
      return <User className={cls} strokeWidth={strokeWidth} />;
    default:
      return <Inbox className={cls} strokeWidth={strokeWidth} />;
  }
}

function TabBadge({ badge }: { badge: SidebarBadge }) {
  const label = badge.count > 99 ? "99+" : String(badge.count);
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-1 -right-2.5 flex items-center justify-center min-w-[15px] h-[15px] px-1 text-[8.5px] font-bold leading-none tabular-nums rounded-full"
      style={{
        ...TAB_BADGE_STYLES[badge.tone],
        boxShadow: "0 0 0 1.5px var(--bg-card)",
      }}
    >
      {label}
    </span>
  );
}

/**
 * Native docked bottom tab bar + thumb-friendly More bottom sheet for mobile (< 768px).
 * - Renders in-flow below <main> so content never overlaps or smears behind the bar.
 * - Automatically collapses while the mobile soft keyboard is active.
 * - All links inside the More bottom sheet coordinate cleanly with useMobileBackLayer
 *   (`replace` + `markMobileBackNavigating`) so route transitions never cancel.
 */
export function MobileBottomDock() {
  const pathname = usePathname();
  const { user, logout, roleDisplayName, isReadOnly } = useAuth();
  const { theme, toggle: toggleTheme } = useTheme();
  const { badgeCounts } = useCRM();
  const { isMdUp } = useSidebarLayout();

  const baselineRef = useRef<MobileViewportBaseline | null>(null);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const [lastInboxHref, setLastInboxHref] = useState<string | null>(null);

  const closeMore = useCallback(() => {
    setIsMoreOpen(false);
  }, []);

  const handleSheetNavigate = useCallback((willNavigate: boolean) => {
    if (willNavigate) {
      markMobileBackNavigating(600);
    }
    markTeamSidebarNavigation();
    setIsMoreOpen(false);
  }, []);

  useMobileBackLayer({
    id: "mobile-more-sheet",
    active: isMoreOpen,
    onBack: closeMore,
    scope: "mobile",
  });

  // Remember last visited inbox route asynchronously so tapping Inbox tab returns there
  useEffect(() => {
    const inboxHref =
      pathname === "/"
        ? "/"
        : pathname.startsWith("/operation-inbox")
        ? "/operation-inbox"
        : pathname.startsWith("/finance-inbox")
        ? "/finance-inbox"
        : null;
    if (!inboxHref) return;
    const rafId = window.requestAnimationFrame(() => {
      setLastInboxHref((prev) => (prev === inboxHref ? prev : inboxHref));
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname]);

  // Collapse bottom tab bar while mobile soft keyboard or editable input is active
  useEffect(() => {
    if (isMdUp || typeof window === "undefined") return;

    let blurTimer: ReturnType<typeof setTimeout> | null = null;

    const handleFocusIn = (event: FocusEvent) => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isEditableKeyboardTarget(event.target as Element | null)) {
        setIsTextInputFocused(true);
      }
    };

    const handleFocusOut = () => {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        blurTimer = null;
        setIsTextInputFocused(isEditableKeyboardTarget(document.activeElement));
      }, 90);
    };

    const syncViewport = () => {
      const vv = window.visualViewport;
      const result = computeMobileKeyboardViewport(
        {
          visualHeight: vv ? vv.height : window.innerHeight,
          visualOffsetTop: vv ? vv.offsetTop : 0,
          visualWidth: vv ? vv.width : window.innerWidth,
          layoutInnerHeight: window.innerHeight,
        },
        baselineRef.current
      );
      baselineRef.current = result.nextBaseline;
      setIsKeyboardOpen(result.isKeyboardOpen);
    };

    const vv = window.visualViewport;
    document.addEventListener("focusin", handleFocusIn, true);
    document.addEventListener("focusout", handleFocusOut, true);
    window.addEventListener("resize", syncViewport, { passive: true });
    vv?.addEventListener("resize", syncViewport, { passive: true });

    const rafId = window.requestAnimationFrame(() => {
      setIsTextInputFocused(isEditableKeyboardTarget(document.activeElement));
      syncViewport();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (blurTimer) clearTimeout(blurTimer);
      document.removeEventListener("focusin", handleFocusIn, true);
      document.removeEventListener("focusout", handleFocusOut, true);
      window.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("resize", syncViewport);
      baselineRef.current = null;
    };
  }, [isMdUp]);

  // Escape closes More sheet
  useEffect(() => {
    if (!isMoreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMoreOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMoreOpen]);

  const dockModel = useMemo(
    () =>
      buildMobileDockNav({
        canAccess: (href) => canAccessRoute(user, href),
        badgeCounts,
        pathname,
        lastInboxHref,
      }),
    [user, badgeCounts, pathname, lastInboxHref]
  );

  // Build More bottom sheet route groups (all accessible pages in clean categorized tiles)
  const sheetWorkspacePages = useMemo(() => {
    const pages: Array<{
      id: string;
      href: string;
      label: string;
      icon: SidebarIconKey;
      badgeCount?: number;
      badgeTone?: SidebarBadgeTone;
    }> = [
      { id: "sheet-leads", href: "/leads", label: "Leads", icon: "leads", badgeCount: badgeCounts.leads, badgeTone: "amber" },
      { id: "sheet-reports", href: "/reports", label: "Reports", icon: "reports" },
      { id: "sheet-team", href: "/team-performance", label: "Team Activities", icon: "team-activities" },
      { id: "sheet-auditions", href: "/auditions", label: "Auditions", icon: "auditions", badgeCount: badgeCounts.auditions, badgeTone: "green" },
      { id: "sheet-pipeline", href: "/pipeline", label: "Pipeline", icon: "pipeline" },
      { id: "sheet-follow-ups", href: "/follow-ups", label: "Follow-ups", icon: "follow-ups", badgeCount: badgeCounts.followUps, badgeTone: "red" },
    ];
    return pages.filter((page) => canAccessRoute(user, page.href));
  }, [user, badgeCounts]);

  const sheetAgentPages = useMemo(() => {
    if (normalizeRole(user?.role) !== "chairman") return [];
    const pages: Array<{
      id: string;
      href: string;
      label: string;
      icon: SidebarIconKey;
      exact?: boolean;
      activePrefixes?: string[];
    }> = [
      {
        id: "sheet-agent-overview",
        href: "/agent",
        label: "Overview",
        icon: "agent-overview",
        exact: true,
        activePrefixes: ["/agent/activity", "/agent/sandbox"],
      },
      {
        id: "sheet-agent-leads",
        href: "/agent/leads",
        label: "Agent Leads",
        icon: "agent-leads",
        activePrefixes: ["/claude-leads"],
      },
      {
        id: "sheet-agent-studio",
        href: "/agent/studio",
        label: "Studio",
        icon: "agent-studio",
        activePrefixes: ["/agent/skills"],
      },
      {
        id: "sheet-agent-follow-up",
        href: "/agent/follow-up",
        label: "Follow-up",
        icon: "agent-follow-up",
      },
    ];
    return pages.filter((page) => canAccessRoute(user, page.href));
  }, [user]);

  if (isMdUp) return null;

  const isKeyboardCollapsed = !isMoreOpen && (isKeyboardOpen || isTextInputFocused);
  const isMoreHighlighted = isMoreOpen || dockModel.isMoreActive;
  const canAccessSettings = canAccessRoute(user, "/settings");
  const isSettingsActive = isMobileRouteActive(pathname, "/settings");
  const isProfileActive = isMobileRouteActive(pathname, "/profile");

  return (
    <>
      {/* Native Docked Bottom Tab Bar (in-flow below <main>, zero overlap/distortion) */}
      <nav
        aria-label="Mobile navigation"
        className={`md:hidden shrink-0 w-full z-30 select-none ${
          isKeyboardCollapsed ? "hidden" : "block"
        }`}
        style={{
          background: "var(--bg-card)",
          borderTop: "1px solid var(--border-main)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
        }}
      >
        <div className="flex items-stretch h-[50px] w-full max-w-lg mx-auto">
          {dockModel.tabs.map((tab) => {
            const accessibleLabel = tab.badge
              ? `${tab.label} (${tab.badge.count})`
              : tab.label;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                aria-label={accessibleLabel}
                aria-current={tab.active ? "page" : undefined}
                onClick={() => {
                  markTeamSidebarNavigation();
                }}
                className="relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 transition-colors active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF]"
                style={{
                  color: tab.active ? "#0066FF" : "var(--text-secondary)",
                }}
              >
                {tab.active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 w-7 h-[2px] rounded-b-full bg-[#0066FF]"
                  />
                )}
                <span className="relative inline-flex items-center justify-center">
                  {renderNavIcon(tab.icon, tab.active)}
                  {tab.badge && <TabBadge badge={tab.badge} />}
                </span>
                <span
                  className={`text-[10px] leading-none truncate max-w-full px-1 ${
                    tab.active ? "font-semibold" : "font-medium"
                  }`}
                >
                  {tab.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setIsMoreOpen((prev) => !prev)}
            aria-label="More pages and account"
            aria-expanded={isMoreOpen}
            className="relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 transition-colors active:opacity-70 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF]"
            style={{
              color: isMoreHighlighted ? "#0066FF" : "var(--text-secondary)",
            }}
          >
            {isMoreHighlighted && (
              <span
                aria-hidden="true"
                className="absolute top-0 w-7 h-[2px] rounded-b-full bg-[#0066FF]"
              />
            )}
            <LayoutGrid
              className="w-[19px] h-[19px] shrink-0"
              strokeWidth={isMoreHighlighted ? 2.15 : 1.8}
            />
            <span
              className={`text-[10px] leading-none ${
                isMoreHighlighted ? "font-semibold" : "font-medium"
              }`}
            >
              More
            </span>
          </button>
        </div>
      </nav>

      {/* Modern Thumb-Friendly More Bottom Sheet */}
      {isMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/45 animate-in fade-in duration-150"
            style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
            onClick={closeMore}
            aria-hidden="true"
          />

          {/* Sheet Surface */}
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="relative z-10 w-full max-h-[84dvh] rounded-t-[20px] shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200"
            style={{
              background: "var(--bg-card)",
              borderTop: "1px solid var(--border-main)",
              paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)",
            }}
          >
            {/* Drag Handle */}
            <div className="flex justify-center pt-2 pb-1 shrink-0" aria-hidden="true">
              <span
                className="w-9 h-1 rounded-full"
                style={{ background: "var(--border-input)" }}
              />
            </div>

            {/* User Profile Header + Close */}
            <div
              className="px-4 py-2.5 flex items-center justify-between gap-3 shrink-0"
              style={{ borderBottom: "1px solid var(--border-main)" }}
            >
              <Link
                href="/profile"
                replace={!isProfileActive}
                onClick={() => handleSheetNavigate(!isProfileActive)}
                className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl py-0.5 active:opacity-80"
              >
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name || "User"}
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                    style={{ border: "1px solid var(--border-input)" }}
                  />
                ) : (
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center font-semibold text-[13px] shrink-0"
                    style={{
                      background: "var(--bg-pill)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {(user?.name || "U").charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className="text-[13.5px] font-semibold leading-tight truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {user?.name || "User"}
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <p
                      className="text-[11px] font-medium truncate"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {roleDisplayName}
                    </p>
                    {isReadOnly && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full text-[#FF9500] bg-[rgba(255,149,0,0.12)] shrink-0">
                        View Only
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              <button
                type="button"
                onClick={closeMore}
                aria-label="Close navigation menu"
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                style={{
                  background: "var(--bg-pill)",
                  color: "var(--text-secondary)",
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Navigation Sections */}
            <div
              className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-2 space-y-4"
              style={{ WebkitOverflowScrolling: "touch" }}
            >
              {/* Inboxes Section (all accessible inboxes in 1 tap) */}
              {dockModel.inboxes.length > 0 && (
                <section aria-label="Inboxes">
                  <p
                    className="text-[10px] font-bold uppercase tracking-wider mb-1.5 px-0.5"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {dockModel.inboxes.length > 1 ? "Inboxes" : "Inbox"}
                  </p>
                  <div
                    className={`grid gap-2 ${
                      dockModel.inboxes.length === 1
                        ? "grid-cols-1"
                        : dockModel.inboxes.length === 2
                        ? "grid-cols-2"
                        : "grid-cols-3"
                    }`}
                  >
                    {dockModel.inboxes.map((inbox) => (
                      <Link
                        key={inbox.id}
                        href={inbox.href}
                        replace={!inbox.active}
                        onClick={() => handleSheetNavigate(!inbox.active)}
                        className="flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-xl text-[12px] transition-colors active:scale-[0.98]"
                        style={
                          inbox.active
                            ? {
                                background: "var(--bg-selected)",
                                border: "1px solid var(--bg-banner)",
                                color: "var(--bg-banner)",
                                fontWeight: 600,
                              }
                            : {
                                background: "var(--bg-panel)",
                                border: "1px solid var(--border-main)",
                                color: "var(--text-primary)",
                                fontWeight: 500,
                              }
                        }
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {renderNavIcon(inbox.icon, inbox.active, "sm")}
                          <span className="truncate">{inbox.label}</span>
                        </span>
                        {inbox.unreadCount > 0 && (
                          <span
                            className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full text-white tabular-nums shrink-0"
                            style={{ background: "var(--bg-banner)" }}
                          >
                            {inbox.unreadCount > 99 ? "99+" : inbox.unreadCount}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Workspace Pages Section */}
              {sheetWorkspacePages.length > 0 && (
                <section aria-label="Workspace">
                  <p
                    className="text-[10px] font-bold uppercase tracking-wider mb-1.5 px-0.5"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Workspace
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {sheetWorkspacePages.map((page) => {
                      const active = isMobileRouteActive(pathname, page.href);
                      const hasBadge = Boolean(page.badgeCount && page.badgeCount > 0);
                      return (
                        <Link
                          key={page.id}
                          href={page.href}
                          replace={!active}
                          onClick={() => handleSheetNavigate(!active)}
                          className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[12.5px] transition-colors active:scale-[0.98]"
                          style={
                            active
                              ? {
                                  background: "var(--bg-selected)",
                                  border: "1px solid var(--bg-banner)",
                                  color: "var(--bg-banner)",
                                  fontWeight: 600,
                                }
                              : {
                                  background: "var(--bg-panel)",
                                  border: "1px solid var(--border-main)",
                                  color: "var(--text-primary)",
                                  fontWeight: 500,
                                }
                          }
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span style={{ color: active ? "var(--bg-banner)" : "var(--text-secondary)" }}>
                              {renderNavIcon(page.icon, active, "sm")}
                            </span>
                            <span className="truncate">{page.label}</span>
                          </span>
                          {hasBadge && page.badgeTone && (
                            <span
                              className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 text-[10px] font-bold rounded-full tabular-nums shrink-0"
                              style={TAB_BADGE_STYLES[page.badgeTone]}
                            >
                              {(page.badgeCount ?? 0) > 99 ? "99+" : page.badgeCount}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* AI Agent Section (Chairman) */}
              {sheetAgentPages.length > 0 && (
                <section aria-label="AI Agent">
                  <p
                    className="text-[10px] font-bold uppercase tracking-wider mb-1.5 px-0.5"
                    style={{ color: "var(--text-muted)" }}
                  >
                    AI Agent
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {sheetAgentPages.map((page) => {
                      const active = isSidebarRouteActive(pathname, page.href, {
                        exact: page.exact,
                        activePrefixes: page.activePrefixes,
                      });
                      return (
                        <Link
                          key={page.id}
                          href={page.href}
                          replace={!active}
                          onClick={() => handleSheetNavigate(!active)}
                          className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-[12.5px] transition-colors active:scale-[0.98]"
                          style={
                            active
                              ? {
                                  background: "var(--bg-selected)",
                                  border: "1px solid var(--bg-banner)",
                                  color: "var(--bg-banner)",
                                  fontWeight: 600,
                                }
                              : {
                                  background: "var(--bg-panel)",
                                  border: "1px solid var(--border-main)",
                                  color: "var(--text-primary)",
                                  fontWeight: 500,
                                }
                          }
                        >
                          <span style={{ color: active ? "var(--bg-banner)" : "var(--text-secondary)" }}>
                            {renderNavIcon(page.icon, active, "sm")}
                          </span>
                          <span className="truncate">{page.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Account & Preferences Row */}
              <section aria-label="Preferences and account">
                <p
                  className="text-[10px] font-bold uppercase tracking-wider mb-1.5 px-0.5"
                  style={{ color: "var(--text-muted)" }}
                >
                  Account &amp; Preferences
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[12.5px] font-medium cursor-pointer active:scale-[0.98]"
                    style={{
                      background: "var(--bg-panel)",
                      border: "1px solid var(--border-main)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {theme === "dark" ? (
                        <Moon className="w-4 h-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
                      ) : (
                        <Sun className="w-4 h-4 shrink-0" style={{ color: "var(--text-secondary)" }} />
                      )}
                      <span className="truncate">{theme === "dark" ? "Dark" : "Light"}</span>
                    </span>
                    <span
                      className="text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0"
                      style={{ background: "var(--bg-pill)", color: "var(--text-secondary)" }}
                    >
                      Switch
                    </span>
                  </button>

                  {canAccessSettings && (
                    <Link
                      href="/settings"
                      replace={!isSettingsActive}
                      onClick={() => handleSheetNavigate(!isSettingsActive)}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-[12.5px] active:scale-[0.98]"
                      style={
                        isSettingsActive
                          ? {
                              background: "var(--bg-selected)",
                              border: "1px solid var(--bg-banner)",
                              color: "var(--bg-banner)",
                              fontWeight: 600,
                            }
                          : {
                              background: "var(--bg-panel)",
                              border: "1px solid var(--border-main)",
                              color: "var(--text-primary)",
                              fontWeight: 500,
                            }
                      }
                    >
                      <Settings
                        className="w-4 h-4 shrink-0"
                        style={{ color: isSettingsActive ? "var(--bg-banner)" : "var(--text-secondary)" }}
                      />
                      <span className="truncate">Settings</span>
                    </Link>
                  )}

                  <Link
                    href="/profile"
                    replace={!isProfileActive}
                    onClick={() => handleSheetNavigate(!isProfileActive)}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-[12.5px] active:scale-[0.98]"
                    style={
                      isProfileActive
                        ? {
                            background: "var(--bg-selected)",
                            border: "1px solid var(--bg-banner)",
                            color: "var(--bg-banner)",
                            fontWeight: 600,
                          }
                        : {
                            background: "var(--bg-panel)",
                            border: "1px solid var(--border-main)",
                            color: "var(--text-primary)",
                            fontWeight: 500,
                          }
                    }
                  >
                    <User
                      className="w-4 h-4 shrink-0"
                      style={{ color: isProfileActive ? "var(--bg-banner)" : "var(--text-secondary)" }}
                    />
                    <span className="truncate">Profile</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      markMobileBackNavigating(600);
                      setIsMoreOpen(false);
                      logout();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-[12.5px] font-medium cursor-pointer active:scale-[0.98]"
                    style={{
                      background: "rgba(239, 68, 68, 0.08)",
                      border: "1px solid rgba(239, 68, 68, 0.22)",
                      color: "#EF4444",
                    }}
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span className="truncate">Sign out</span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
