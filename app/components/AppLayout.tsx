"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { SidebarLayoutProvider } from "./SidebarLayoutContext";
import { MobileBottomDock } from "./MobileBottomDock";
import { useAuth, canAccessRoute, getDefaultRouteForUser } from "./AuthProvider";
import { CRMProvider } from "../context/CRMContext";
import { NotificationsProvider } from "../context/NotificationsContext";
import { AvatarPromptAlert } from "./AvatarPromptAlert";
import { useMobileBackLayer } from "../hooks/useMobileBackLayer";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();

  const isLoginPage = pathname === "/login";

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
      <NotificationsProvider>
        <SidebarLayoutProvider>
          <div className="flex flex-col h-[100dvh] flex-1 overflow-hidden mobile-safe-top" style={{ background: "var(--bg-page)" }}>
            {/* Profile picture requirement prompt (top alert bar & login modal) */}
            <AvatarPromptAlert />

            <div className="flex flex-1 overflow-hidden relative flex-col md:flex-row min-h-0">
              <Sidebar
                isMobileOpen={isMobileMenuOpen}
                onCloseMobile={closeMenu}
              />

              <main className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden relative" style={{ background: "var(--bg-page)" }}>
                {children}
              </main>

              <MobileBottomDock
                isMenuOpen={isMobileMenuOpen}
                onOpenMenu={openMenu}
              />
            </div>
          </div>
        </SidebarLayoutProvider>
      </NotificationsProvider>
    </CRMProvider>
  );
}

