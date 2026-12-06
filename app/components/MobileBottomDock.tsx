"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart2,
  Calendar,
  ChevronUp,
  Download,
  Inbox,
  LayoutGrid,
  ListTodo,
  MessageSquare,
  User,
  Wallet,
} from "lucide-react";
import { useAuth, canAccessRoute } from "./AuthProvider";
import { useCRM } from "../context/CRMContext";
import { useSidebarLayout } from "./SidebarLayoutContext";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";
import {
  buildMobileDockNav,
  computeDockScrollState,
  type DockScrollTrackerState,
  type MobileDockInboxGroupItem,
} from "../utils/mobileDockNav";
import type { SidebarBadge, SidebarBadgeTone, SidebarIconKey } from "../utils/sidebarNav";
import {
  computeMobileKeyboardViewport,
  type MobileViewportBaseline,
} from "../utils/mobileViewport";
import { markTeamSidebarNavigation } from "../utils/teamAuditNav";

interface MobileBottomDockProps {
  isMenuOpen: boolean;
  onOpenMenu: () => void;
}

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

function getOverflowShortLabel(pathname: string): string {
  if (pathname.startsWith("/leads")) return "Leads";
  if (pathname.startsWith("/reports")) return "Reports";
  if (pathname.startsWith("/team-performance")) return "Team";
  if (pathname.startsWith("/agent") || pathname.startsWith("/claude-leads")) return "Agent";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/profile")) return "Profile";
  return "Menu";
}

const DOCK_BADGE_STYLES: Record<SidebarBadgeTone, React.CSSProperties> = {
  banner: {
    background: "#0066FF",
    color: "#ffffff",
  },
  green: {
    background: "#10B981",
    color: "#ffffff",
  },
  red: {
    background: "#EF4444",
    color: "#ffffff",
  },
  amber: {
    background: "#F59E0B",
    color: "#ffffff",
  },
  neutral: {
    background: "#64748B",
    color: "#ffffff",
  },
};

function renderDockIcon(icon: SidebarIconKey, active: boolean, size: "sm" | "md" = "md") {
  const strokeWidth = active ? 2.15 : 1.85;
  const cls = size === "sm" ? "w-[15px] h-[15px] shrink-0" : "w-[17px] h-[17px] shrink-0";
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
          width={size === "sm" ? 15 : 17}
          height={size === "sm" ? 15 : 17}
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
    case "profile":
      return <User className={cls} strokeWidth={strokeWidth} />;
    default:
      return <Inbox className={cls} strokeWidth={strokeWidth} />;
  }
}

function CornerDotBadge({ badge }: { badge: SidebarBadge }) {
  const label = badge.count > 99 ? "99+" : String(badge.count);
  return (
    <span
      aria-hidden="true"
      className="mobile-dock-badge-ring pointer-events-none absolute top-[2px] right-[2px] flex items-center justify-center min-w-[14px] h-[14px] px-1 text-[8px] font-bold leading-none tabular-nums rounded-full"
      style={DOCK_BADGE_STYLES[badge.tone]}
    >
      {label}
    </span>
  );
}

function InlinePillBadge({ badge }: { badge: SidebarBadge }) {
  const label = badge.count > 99 ? "99+" : String(badge.count);
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 text-[9px] font-bold leading-none tabular-nums rounded-full shrink-0"
      style={DOCK_BADGE_STYLES[badge.tone]}
    >
      {label}
    </span>
  );
}

/**
 * Ultra-slim floating frosted-white glass navigation dock for mobile (< 768px).
 * - Shows crisp icons for inactive items and expands only the active pill with its label.
 * - Surfaces every accessible inbox directly when <= 4 work tabs fit, or via a floating
 *   frosted-glass inbox switcher pill right above the Inbox icon for multi-page roles.
 * - Auto-hides smoothly while scrolling downward or when the mobile keyboard is open,
 *   and reappears immediately on a slight upward scroll, at top/bottom, or on route change.
 */
export function MobileBottomDock({ isMenuOpen, onOpenMenu }: MobileBottomDockProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { badgeCounts } = useCRM();
  const { isMdUp } = useSidebarLayout();

  const dockContainerRef = useRef<HTMLDivElement>(null);
  const baselineRef = useRef<MobileViewportBaseline | null>(null);
  const scrollTrackersRef = useRef<WeakMap<HTMLElement, DockScrollTrackerState>>(new WeakMap());

  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const [scrollHiddenPath, setScrollHiddenPath] = useState<string | null>(null);
  const [inboxSwitcherOpenPath, setInboxSwitcherOpenPath] = useState<string | null>(null);

  const isScrollHidden = scrollHiddenPath === pathname;
  const isHidden = isMenuOpen || isKeyboardOpen || isTextInputFocused || isScrollHidden;
  const isInboxSwitcherOpen = inboxSwitcherOpenPath === pathname && !isHidden;

  useMobileBackLayer({
    id: "mobile-dock-inbox-switcher",
    active: isInboxSwitcherOpen,
    onBack: () => setInboxSwitcherOpenPath(null),
    scope: "mobile",
  });

  // Reset per-container scroll tracker when route changes
  useEffect(() => {
    scrollTrackersRef.current = new WeakMap();
  }, [pathname]);

  // Hide dock while soft keyboard or editable text field is active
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
        setInboxSwitcherOpenPath(null);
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

  // Capture vertical scroll events inside <main> to auto-hide on scroll down & reveal on scroll up
  useEffect(() => {
    if (isMdUp || typeof document === "undefined") return;

    const handleCaptureScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.closest("main")) return;
      // Ignore compact internal dropdown/popover scrollers
      if (target.clientHeight < 200) return;

      const trackers = scrollTrackersRef.current;
      const prev = trackers.get(target) ?? {
        lastScrollTop: Math.max(0, target.scrollTop),
        downDelta: 0,
        upDelta: 0,
        hidden: false,
      };
      const next = computeDockScrollState(prev, {
        scrollTop: target.scrollTop,
        clientHeight: target.clientHeight,
        scrollHeight: target.scrollHeight,
      });
      trackers.set(target, next);

      if (next.hidden !== prev.hidden) {
        setScrollHiddenPath(next.hidden ? pathname : null);
        if (next.hidden) {
          setInboxSwitcherOpenPath(null);
        }
      }
    };

    document.addEventListener("scroll", handleCaptureScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", handleCaptureScroll, true);
    };
  }, [isMdUp, pathname]);

  // Dismiss floating inbox switcher on outside tap or Escape
  useEffect(() => {
    if (!isInboxSwitcherOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (dockContainerRef.current && target && !dockContainerRef.current.contains(target)) {
        setInboxSwitcherOpenPath(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInboxSwitcherOpenPath(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isInboxSwitcherOpen]);

  const dockModel = useMemo(
    () =>
      buildMobileDockNav({
        canAccess: (href) => canAccessRoute(user, href),
        badgeCounts,
        pathname,
      }),
    [user, badgeCounts, pathname]
  );

  const inboxGroupItem = useMemo(
    (): MobileDockInboxGroupItem | null =>
      dockModel.items.find(
        (item): item is MobileDockInboxGroupItem => item.kind === "inbox-group"
      ) ?? null,
    [dockModel.items]
  );

  if (isMdUp) return null;

  const isMenuHighlighted = isMenuOpen || dockModel.isOverflowRouteActive;
  const menuActiveLabel = dockModel.isOverflowRouteActive
    ? getOverflowShortLabel(pathname)
    : "Menu";

  return (
    <div
      aria-hidden={isHidden ? true : undefined}
      className={`md:hidden fixed inset-x-0 bottom-0 z-30 pointer-events-none flex flex-col items-center px-3 transition-all duration-200 ease-out ${
        isHidden ? "opacity-0 translate-y-14" : "opacity-100 translate-y-0"
      }`}
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)",
      }}
    >
      <div
        ref={dockContainerRef}
        className="flex flex-col items-center max-w-full"
      >
        {/* Floating Frosted-Glass Multi-Inbox Switcher (for roles with 2+ inboxes & > 4 pages) */}
        {isInboxSwitcherOpen && inboxGroupItem && (
          <div
            role="menu"
            aria-label="Switch inbox"
            className="mobile-glass-dock pointer-events-auto mb-2 inline-flex items-center gap-1 p-1 rounded-full max-w-[calc(100vw-24px)] overflow-x-auto no-scrollbar animate-in fade-in slide-in-from-bottom-2 duration-150"
            style={{
              touchAction: "manipulation",
              WebkitTapHighlightColor: "transparent",
            }}
          >
            {inboxGroupItem.inboxes.map((inbox) => (
              <Link
                key={inbox.id}
                href={inbox.href}
                role="menuitem"
                aria-current={inbox.active ? "page" : undefined}
                onClick={() => {
                  markTeamSidebarNavigation();
                  setInboxSwitcherOpenPath(null);
                }}
                className={`inline-flex items-center gap-1.5 h-[34px] px-3 rounded-full text-[11.5px] whitespace-nowrap transition-all duration-150 active:scale-95 shrink-0 ${
                  inbox.active
                    ? "mobile-dock-item-active font-semibold"
                    : "mobile-dock-item font-medium"
                }`}
              >
                {renderDockIcon(inbox.icon, inbox.active, "sm")}
                <span>{inbox.label}</span>
                {inbox.badge && <InlinePillBadge badge={inbox.badge} />}
              </Link>
            ))}
          </div>
        )}

        {/* Ultra-Slim Floating White Glass Dock Capsule */}
        <nav
          aria-label="Mobile navigation"
          className={`mobile-glass-dock inline-flex items-center gap-0.5 p-[3px] rounded-full max-w-full ${
            isHidden ? "pointer-events-none" : "pointer-events-auto"
          }`}
          style={{
            touchAction: "manipulation",
            WebkitTapHighlightColor: "transparent",
          }}
        >
          {dockModel.items.map((item) => {
            if (item.kind === "inbox-group") {
              const highlighted = item.active || isInboxSwitcherOpen;
              const accessibleLabel = item.badge
                ? `Inboxes — ${item.label} (${item.badge.count} unread)`
                : `Inboxes — ${item.label}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setInboxSwitcherOpenPath((prev) => (prev === pathname ? null : pathname))
                  }
                  aria-label={accessibleLabel}
                  aria-haspopup="menu"
                  aria-expanded={isInboxSwitcherOpen}
                  className={`relative inline-flex items-center justify-center h-9 rounded-full transition-all duration-150 active:scale-95 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
                    highlighted
                      ? "mobile-dock-item-active px-2.5 gap-1.5 font-semibold"
                      : "mobile-dock-item w-9 font-medium"
                  }`}
                >
                  {renderDockIcon(item.icon, highlighted)}
                  {highlighted ? (
                    <>
                      <span className="text-[11.5px] leading-none whitespace-nowrap">
                        {item.label}
                      </span>
                      {item.badge && <InlinePillBadge badge={item.badge} />}
                      <ChevronUp
                        className={`w-3 h-3 opacity-75 shrink-0 transition-transform duration-150 ${
                          isInboxSwitcherOpen ? "rotate-180" : ""
                        }`}
                      />
                    </>
                  ) : (
                    item.badge && <CornerDotBadge badge={item.badge} />
                  )}
                </button>
              );
            }

            const accessibleLabel = item.badge
              ? `${item.label} (${item.badge.count})`
              : item.label;
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-label={accessibleLabel}
                aria-current={item.active ? "page" : undefined}
                onClick={() => {
                  markTeamSidebarNavigation();
                  setInboxSwitcherOpenPath(null);
                }}
                className={`relative inline-flex items-center justify-center h-9 rounded-full transition-all duration-150 active:scale-95 select-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
                  item.active
                    ? "mobile-dock-item-active px-3 gap-1.5 font-semibold"
                    : "mobile-dock-item w-9 font-medium"
                }`}
              >
                {renderDockIcon(item.icon, item.active)}
                {item.active ? (
                  <>
                    <span className="text-[11.5px] leading-none whitespace-nowrap">
                      {item.label}
                    </span>
                    {item.badge && <InlinePillBadge badge={item.badge} />}
                  </>
                ) : (
                  item.badge && <CornerDotBadge badge={item.badge} />
                )}
              </Link>
            );
          })}

          {dockModel.items.length > 0 && (
            <span
              aria-hidden="true"
              className="w-px h-4 mx-0.5 shrink-0 bg-black/10 dark:bg-white/15"
            />
          )}

          <button
            type="button"
            onClick={() => {
              setInboxSwitcherOpenPath(null);
              onOpenMenu();
            }}
            aria-label="Open full navigation menu"
            aria-expanded={isMenuOpen}
            className={`relative inline-flex items-center justify-center h-9 rounded-full transition-all duration-150 active:scale-95 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
              isMenuHighlighted
                ? "mobile-dock-item-active px-3 gap-1.5 font-semibold"
                : "mobile-dock-item w-9 font-medium"
            }`}
          >
            <LayoutGrid
              className="w-[17px] h-[17px] shrink-0"
              strokeWidth={isMenuHighlighted ? 2.15 : 1.85}
            />
            {isMenuHighlighted && (
              <span className="text-[11.5px] leading-none whitespace-nowrap">
                {menuActiveLabel}
              </span>
            )}
          </button>
        </nav>
      </div>
    </div>
  );
}
