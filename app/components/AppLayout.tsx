"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { SidebarLayoutProvider } from "./SidebarLayoutContext";
import { useAuth, canAccessRoute, getDefaultRouteForUser } from "./AuthProvider";
import { CRMProvider } from "../context/CRMContext";
import { AvatarPromptAlert } from "./AvatarPromptAlert";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";

function getMobileHeaderTitle(pathname: string): string {
  if (pathname === "/") return "Inbox";
  if (pathname.startsWith("/operation-inbox")) return "Operation Inbox";
  if (pathname.startsWith("/finance-inbox")) return "Finance Inbox";
  if (pathname.startsWith("/pipeline")) return "Pipeline";
  if (pathname.startsWith("/auditions")) return "Auditions";
  if (pathname.startsWith("/leads")) return "Leads";
  if (pathname.startsWith("/follow-ups")) return "Follow-ups";
  if (pathname.startsWith("/reports")) return "Reports";
  if (pathname.startsWith("/team-performance")) return "Team Activities";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/profile")) return "Profile";
  if (pathname.startsWith("/agent")) return "AI Agent";
  return "CRM";
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, isReadOnly } = useAuth();

  const isLoginPage = pathname === "/login";
  const mobileTitle = getMobileHeaderTitle(pathname);

  const closeMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  useMobileBackLayer({
    id: "mobile-nav-drawer",
    active: isMobileMenuOpen,
    onBack: closeMenu,
    scope: "mobile",
  });

  // Redirect unauthenticated users away from protected pages, and enforce RBAC
  useEffect(() => {
    if (!loading && !user && !isLoginPage) {
      router.replace("/login");
      return;
    }

    if (!loading && user && !isLoginPage) {
      if (!canAccessRoute(user, pathname)) {
        const target = getDefaultRouteForUser(user);
        if (target !== pathname) {
          router.replace(target);
        }
      }
    }
  }, [loading, user, isLoginPage, pathname, router]);

  const openMenu = useCallback(() => {
    setIsMobileMenuOpen(true);
  }, []);

  // Login page: standalone clean layout
  if (isLoginPage) {
    return (
      <main className="flex-1 overflow-y-auto w-full h-full" style={{ background: "var(--bg-page)" }}>
        {children}
      </main>
    );
  }

  // Session verification in progress
  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 w-full h-[100dvh]" style={{ background: "var(--bg-page)" }}>
        <div className="w-8 h-8 border-2 border-[#0066FF] border-t-transparent rounded-full animate-spin" />
        <p className="text-[12px] font-medium" style={{ color: "var(--text-secondary)" }}>
          Loading CRM…
        </p>
      </div>
    );
  }

  // Not authenticated: wait for router redirect
  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center w-full h-[100dvh]" style={{ background: "var(--bg-page)" }}>
        <div className="w-6 h-6 border-2 border-[#0066FF] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Authenticated CRM layout
  return (
    <CRMProvider>
      <SidebarLayoutProvider>
        <div className="flex flex-col h-[100dvh] flex-1 overflow-hidden">
        {/* Profile picture requirement prompt (top alert bar & login modal) */}
        <AvatarPromptAlert />

        <div className="flex flex-1 overflow-hidden relative flex-col md:flex-row min-h-0">
          {/* Mobile Header — compact so pages retain maximum vertical room */}
          <div
            className="md:hidden flex items-center shrink-0"
            style={{
              position: "relative",
              zIndex: 30,
              background: "var(--bg-sidebar)",
              borderBottom: "1px solid var(--border-sidebar)",
              paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.25rem)",
              paddingBottom: "0.25rem",
              paddingLeft: "0.75rem",
              paddingRight: "0.75rem",
            }}
          >
            {/* Burger button */}
            <button
              type="button"
              onClick={openMenu}
              aria-label="Open navigation menu"
              aria-expanded={isMobileMenuOpen}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minWidth: "40px",
                minHeight: "36px",
                marginLeft: "-6px",
                marginRight: "6px",
                padding: "0",
                border: "none",
                borderRadius: "8px",
                background: "transparent",
                color: "var(--text-primary)",
                cursor: "pointer",
                touchAction: "manipulation",
                WebkitTapHighlightColor: "transparent",
                WebkitTouchCallout: "none",
                userSelect: "none",
                WebkitUserSelect: "none",
                position: "relative",
                zIndex: 31,
                outline: "none",
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ pointerEvents: "none" }}
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <span className="text-[15px] font-bold tracking-tight truncate" style={{ color: "var(--text-primary)" }}>
              {mobileTitle}
            </span>
            {isReadOnly && (
              <span className="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full text-[#FF9500] bg-[rgba(255,149,0,0.12)] border border-[rgba(255,149,0,0.25)] shrink-0">
                View Only
              </span>
            )}
          </div>

          <Sidebar
            isMobileOpen={isMobileMenuOpen}
            onCloseMobile={closeMenu}
          />

          <main className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden relative" style={{ background: "var(--bg-page)" }}>
            {children}
          </main>
        </div>
      </div>
      </SidebarLayoutProvider>
    </CRMProvider>
  );
}

