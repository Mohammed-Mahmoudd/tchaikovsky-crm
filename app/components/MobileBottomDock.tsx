"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart2,
  Calendar,
  CheckSquare,
  CreditCard,
  Download,
  Inbox,
  LayoutGrid,
  ListTodo,
  MessageSquare,
  User,
  Wallet,
} from "lucide-react";
import { useAuth, canAccessRoute, normalizeRole } from "./AuthProvider";
import { useCRM } from "../context/CRMContext";
import { useSidebarLayout } from "./SidebarLayoutContext";
import {
  buildMobileDockNav,
  computeDockScrollState,
  type DockScrollTrackerState,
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

const LONG_PRESS_MS = 380;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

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

function getOverflowPageTitle(pathname: string): string {
  if (pathname.startsWith("/leads")) return "Leads";
  if (pathname.startsWith("/operations/reports")) return "Report";
  if (pathname.startsWith("/operations/team")) return "Team";
  if (pathname.startsWith("/tasks")) return "Tasks";
  if (pathname.startsWith("/finance/reports")) return "Report";
  if (pathname.startsWith("/finance/team")) return "Team";
  if (pathname.startsWith("/payments")) return "Payments";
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
  const strokeWidth = active ? 2.15 : 1.8;
  const cls = size === "sm" ? "w-[15px] h-[15px] shrink-0" : "w-[16px] h-[16px] shrink-0";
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
          width={size === "sm" ? 15 : 16}
          height={size === "sm" ? 15 : 16}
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
    case "tasks":
      return <CheckSquare className={cls} strokeWidth={strokeWidth} />;
    case "payments":
      return <CreditCard className={cls} strokeWidth={strokeWidth} />;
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
      className="mobile-dock-badge-ring pointer-events-none absolute top-[2px] right-[6px] flex items-center justify-center min-w-[14px] h-[14px] px-1 text-[8px] font-bold leading-none tabular-nums rounded-full"
      style={DOCK_BADGE_STYLES[badge.tone]}
    >
      {label}
    </span>
  );
}

/**
 * Compact floating white frosted bottom navigation capsule for mobile (< 768px).
 * - Short tap on Inbox navigates directly to the primary inbox (Admission `/` when accessible).
 * - Long press (~380ms) on Inbox opens an upper floating menu to switch between all accessible
 *   inboxes (Admission, Operation, Finance) without interfering with browser back history.
 * - Auto-hides smoothly while scrolling downward or when the mobile keyboard is open.
 */
export function MobileBottomDock({ isMenuOpen, onOpenMenu }: MobileBottomDockProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { badgeCounts } = useCRM();
  const { isMdUp } = useSidebarLayout();

  const dockContainerRef = useRef<HTMLDivElement>(null);
  const baselineRef = useRef<MobileViewportBaseline | null>(null);
  const scrollTrackersRef = useRef<WeakMap<HTMLElement, DockScrollTrackerState>>(new WeakMap());
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextInboxClickRef = useRef(false);

  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const [scrollHiddenPath, setScrollHiddenPath] = useState<string | null>(null);
  const [inboxMenuOpenPath, setInboxMenuOpenPath] = useState<string | null>(null);

  const isScrollHidden = scrollHiddenPath === pathname;
  const isHidden = isMenuOpen || isKeyboardOpen || isTextInputFocused || isScrollHidden;
  const isInboxMenuOpen = inboxMenuOpenPath === pathname && !isHidden;

  const cancelLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelLongPressTimer();
    };
  }, [cancelLongPressTimer]);

  useEffect(() => {
    scrollTrackersRef.current = new WeakMap();
  }, [pathname]);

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
        setInboxMenuOpenPath(null);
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

  useEffect(() => {
    if (isMdUp || typeof document === "undefined") return;

    const handleCaptureScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.closest("main")) return;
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
          setInboxMenuOpenPath(null);
        }
      }
    };

    document.addEventListener("scroll", handleCaptureScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", handleCaptureScroll, true);
    };
  }, [isMdUp, pathname]);

  // Dismiss upper inbox menu on outside tap or Escape
  useEffect(() => {
    if (!isInboxMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (dockContainerRef.current && target && !dockContainerRef.current.contains(target)) {
        setInboxMenuOpenPath(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInboxMenuOpenPath(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isInboxMenuOpen]);

  const dockModel = useMemo(
    () =>
      buildMobileDockNav({
        canAccess: (href) => canAccessRoute(user, href),
        isChairman: normalizeRole(user?.role) === "chairman",
        badgeCounts,
        pathname,
      }),
    [user, badgeCounts, pathname]
  );

  if (isMdUp) return null;

  const hasLongPressInboxMenu = dockModel.enableInboxLongPress;
  const isMenuHighlighted = isMenuOpen || dockModel.isOverflowRouteActive;
  const menuLabel = dockModel.isOverflowRouteActive ? getOverflowPageTitle(pathname) : "Menu";

  const handleInboxPointerDown = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (!hasLongPressInboxMenu) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    suppressNextInboxClickRef.current = false;
    cancelLongPressTimer();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };

    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
      suppressNextInboxClickRef.current = true;
      setInboxMenuOpenPath(pathname);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(12);
        } catch {}
      }
    }, LONG_PRESS_MS);
  };

  const handleInboxPointerMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    const distance = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (distance > LONG_PRESS_MOVE_TOLERANCE_PX) {
      cancelLongPressTimer();
    }
  };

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
      <div ref={dockContainerRef} className="relative flex flex-col items-center max-w-full">
        {/* Compact Multi-Inbox Menu Container anchored directly above Inbox (Chairman only) */}
        {isInboxMenuOpen && hasLongPressInboxMenu && (
          <div
            role="menu"
            aria-label="Choose inbox"
            className="mobile-glass-dock pointer-events-auto absolute left-0 bottom-[calc(100%+8px)] min-w-[168px] max-w-[220px] p-1.5 rounded-2xl flex flex-col gap-0.5 animate-in fade-in slide-in-from-bottom-1 duration-150"
            style={{
              touchAction: "manipulation",
              WebkitTapHighlightColor: "transparent",
            }}
          >
            {dockModel.inboxes.map((inbox) => (
              <Link
                key={inbox.id}
                href={inbox.href}
                role="menuitem"
                aria-current={inbox.active ? "page" : undefined}
                onClick={() => {
                  markTeamSidebarNavigation();
                  setInboxMenuOpenPath(null);
                }}
                className={`flex items-center justify-between gap-2.5 h-[36px] px-2.5 rounded-xl text-[12px] transition-colors active:scale-[0.98] select-none ${
                  inbox.active
                    ? "mobile-dock-item-active font-semibold"
                    : "mobile-dock-item font-medium"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {renderDockIcon(inbox.icon, inbox.active, "sm")}
                  <span className="truncate">{inbox.label}</span>
                </span>
                {inbox.unreadCount > 0 && (
                  <span
                    className="inline-flex items-center justify-center min-w-[18px] h-[17px] px-1 text-[9.5px] font-bold leading-none tabular-nums rounded-full text-white shrink-0"
                    style={{ background: "#0066FF" }}
                  >
                    {inbox.unreadCount > 99 ? "99+" : inbox.unreadCount}
                  </span>
                )}
              </Link>
            ))}
          </div>
        )}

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
            const isInboxItem = item.id === "dock-inbox" && hasLongPressInboxMenu;
            const accessibleLabel = item.badge
              ? `${item.label} (${item.badge.count})${isInboxItem ? " — Hold to switch inbox" : ""}`
              : `${item.label}${isInboxItem ? " — Hold to switch inbox" : ""}`;
            return (
              <Link
                key={item.id}
                href={item.href}
                draggable={false}
                aria-label={accessibleLabel}
                title={accessibleLabel}
                aria-current={item.active ? "page" : undefined}
                onPointerDown={isInboxItem ? handleInboxPointerDown : undefined}
                onPointerMove={isInboxItem ? handleInboxPointerMove : undefined}
                onPointerUp={isInboxItem ? cancelLongPressTimer : undefined}
                onPointerCancel={isInboxItem ? cancelLongPressTimer : undefined}
                onPointerLeave={isInboxItem ? cancelLongPressTimer : undefined}
                onContextMenu={
                  isInboxItem
                    ? (e) => {
                        e.preventDefault();
                      }
                    : undefined
                }
                onClick={(e) => {
                  if (isInboxItem && suppressNextInboxClickRef.current) {
                    suppressNextInboxClickRef.current = false;
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  if (isInboxItem && isInboxMenuOpen) {
                    e.preventDefault();
                    setInboxMenuOpenPath(null);
                    return;
                  }
                  markTeamSidebarNavigation();
                  setInboxMenuOpenPath(null);
                }}
                style={
                  isInboxItem
                    ? {
                        WebkitTouchCallout: "none",
                        WebkitUserSelect: "none",
                        userSelect: "none",
                      }
                    : undefined
                }
                className={`relative flex flex-col items-center justify-center min-w-[48px] h-[42px] px-2 rounded-full transition-all duration-150 active:scale-95 select-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
                  item.active || (isInboxItem && isInboxMenuOpen)
                    ? "mobile-dock-item-active font-semibold"
                    : "mobile-dock-item font-medium"
                }`}
              >
                {renderDockIcon(item.icon, item.active || (isInboxItem && isInboxMenuOpen))}
                <span className="text-[9px] leading-none mt-[3px] tracking-[-0.01em] truncate max-w-[52px]">
                  {item.label}
                </span>
                {item.badge && <CornerDotBadge badge={item.badge} />}
              </Link>
            );
          })}

          {dockModel.items.length > 0 && (
            <span
              aria-hidden="true"
              className="w-px h-5 mx-0.5 shrink-0 bg-black/10 dark:bg-white/15"
            />
          )}

          <button
            type="button"
            onClick={() => {
              setInboxMenuOpenPath(null);
              onOpenMenu();
            }}
            aria-label="Open full navigation menu"
            title={menuLabel}
            aria-expanded={isMenuOpen}
            className={`relative flex flex-col items-center justify-center min-w-[48px] h-[42px] px-2 rounded-full transition-all duration-150 active:scale-95 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
              isMenuHighlighted
                ? "mobile-dock-item-active font-semibold"
                : "mobile-dock-item font-medium"
            }`}
          >
            <LayoutGrid
              className="w-[16px] h-[16px] shrink-0"
              strokeWidth={isMenuHighlighted ? 2.15 : 1.8}
            />
            <span className="text-[9px] leading-none mt-[3px] tracking-[-0.01em] truncate max-w-[52px]">
              {menuLabel}
            </span>
          </button>
        </nav>
      </div>
    </div>
  );
}
