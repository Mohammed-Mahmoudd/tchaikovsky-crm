"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart2,
  Calendar,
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
import { buildMobileDockNav } from "../utils/mobileDockNav";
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

function renderDockIcon(icon: SidebarIconKey, active: boolean) {
  const strokeWidth = active ? 2.2 : 1.85;
  const cls = "w-[18px] h-[18px] shrink-0";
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
          width="18"
          height="18"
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

function DockBadge({ badge }: { badge: SidebarBadge }) {
  const label = badge.count > 99 ? "99+" : String(badge.count);
  return (
    <span
      aria-hidden="true"
      className="mobile-dock-badge-ring pointer-events-none absolute top-[3px] right-[7px] flex items-center justify-center min-w-[15px] h-[15px] px-1 text-[8.5px] font-bold leading-none tabular-nums rounded-full"
      style={DOCK_BADGE_STYLES[badge.tone]}
    >
      {label}
    </span>
  );
}

/**
 * Compact floating frosted-white glass bottom navigation capsule for mobile (< 768px).
 * Replaces the full-width top burger header so pages gain full vertical screen height.
 * Automatically tucks away while the mobile soft keyboard or menu drawer is open,
 * and sits below z-40/z-50 full-screen chat & modal overlays so it never blocks them.
 */
export function MobileBottomDock({ isMenuOpen, onOpenMenu }: MobileBottomDockProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { badgeCounts } = useCRM();
  const { isMdUp } = useSidebarLayout();

  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const baselineRef = useRef<MobileViewportBaseline | null>(null);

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

  const dockModel = useMemo(
    () =>
      buildMobileDockNav({
        canAccess: (href) => canAccessRoute(user, href),
        badgeCounts,
        pathname,
      }),
    [user, badgeCounts, pathname]
  );

  if (isMdUp) return null;

  const isHidden = isMenuOpen || isKeyboardOpen || isTextInputFocused;
  const isMenuHighlighted = isMenuOpen || dockModel.isOverflowRouteActive;

  return (
    <div
      aria-hidden={isHidden ? true : undefined}
      className={`md:hidden fixed inset-x-0 bottom-0 z-30 pointer-events-none flex justify-center px-3 transition-all duration-200 ease-out ${
        isHidden ? "opacity-0 translate-y-6" : "opacity-100 translate-y-0"
      }`}
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)",
      }}
    >
      <nav
        aria-label="Mobile navigation"
        className={`mobile-glass-dock inline-flex items-center gap-0.5 p-1 rounded-full max-w-full ${
          isHidden ? "pointer-events-none" : "pointer-events-auto"
        }`}
        style={{
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
        }}
      >
        {dockModel.items.map((item) => {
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
              }}
              className={`relative flex flex-col items-center justify-center min-w-[52px] h-[44px] px-2.5 rounded-full transition-all duration-150 active:scale-95 select-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
                item.active
                  ? "mobile-dock-item-active font-semibold"
                  : "mobile-dock-item font-medium"
              }`}
            >
              {renderDockIcon(item.icon, item.active)}
              <span className="text-[9.5px] leading-none mt-1 tracking-[-0.01em] truncate max-w-[54px]">
                {item.label}
              </span>
              {item.badge && <DockBadge badge={item.badge} />}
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
          onClick={onOpenMenu}
          aria-label="Open full navigation menu"
          aria-expanded={isMenuOpen}
          className={`relative flex flex-col items-center justify-center min-w-[52px] h-[44px] px-2.5 rounded-full transition-all duration-150 active:scale-95 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0066FF] ${
            isMenuHighlighted
              ? "mobile-dock-item-active font-semibold"
              : "mobile-dock-item font-medium"
          }`}
        >
          <LayoutGrid
            className="w-[18px] h-[18px] shrink-0"
            strokeWidth={isMenuHighlighted ? 2.2 : 1.85}
          />
          <span className="text-[9.5px] leading-none mt-1 tracking-[-0.01em]">
            Menu
          </span>
        </button>
      </nav>
    </div>
  );
}

