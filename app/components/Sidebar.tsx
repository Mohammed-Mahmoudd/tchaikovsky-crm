"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback, useId, useDeferredValue } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from './ThemeProvider';
import { useAuth, canAccessRoute, canAccessInbox, isOperationRole, isFinanceRole, normalizeRole } from './AuthProvider';
import { useSidebarLayout } from './SidebarLayoutContext';
import {
  Search,
  X,
  Inbox,
  MessageSquare,
  Wallet,
  Download,
  Calendar,
  CheckSquare,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  ListTodo,
  BarChart2,
  Settings,
  Sun,
  Moon,
  Activity,
  User,
  Users,
  ChevronDown,
  Bot,
  ShieldCheck,
  Layers,
  Repeat,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from 'lucide-react';

import { useCRM, useCRMSearch, type Conversation } from '../context/CRMContext';
import { markMobileBackNavigating } from '../utils/mobileBackStack';
import { buildLabelNameMap, searchScopedConversations } from '../utils/search';
import { LeadLabelBadges } from './LeadLabelBadges';
import { markTeamSidebarNavigation } from '../utils/teamAuditNav';
import {
  getInboxDisplayTitle,
  getInboxModeForPath,
  isConversationArchived,
  isConversationDone,
  resolveConvInboxMode,
  type InboxMode,
} from '../utils/inboxFilters';
import {
  AGENT_CACHE_KEYS,
  dedupeAgentRequest,
  isAgentCacheFresh,
  writeAgentActivityCache,
  writeAgentLeadsCache,
  writeAgentStatusCache,
} from '../utils/agentWorkspaceCache';
import {
  buildSidebarNav,
  getNextSidebarGroupToggles,
  isSidebarGroupActive,
  isSidebarGroupExpanded,
  isSidebarRouteActive,
  type SidebarBadge,
  type SidebarBadgeTone,
  type SidebarGroupItem,
  type SidebarGroupToggleMap,
  type SidebarIconKey,
} from '../utils/sidebarNav';
import { prefetchOperationTasks } from '../hooks/useOperationTasks';
import { prefetchPaymentVerifications } from '../hooks/usePaymentVerifications';
import { prefetchDueStudentsForPayments } from '../hooks/useDueStudentsForPayments';
import { prefetchOperationsDashboard } from '../hooks/useOperationsDashboard';

interface SidebarProps {
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const EMPTY_CONVERSATIONS: ReadonlyArray<Conversation> = [];

export function Sidebar({ isMobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const { user, logout, roleDisplayName, isReadOnly, authFetch } = useAuth();
  const {
    isNavCollapsed,
    isTabletNavOpen,
    isMdUp,
    isLgUp,
    toggleNavCollapsed,
    setTabletNavOpen,
    toggleTabletNavOpen,
  } = useSidebarLayout();
  const {
    badgeCounts,
    conversations,
    admissionsConversations,
    operationConversations,
    financeConversations,
    labels: defaultLabels,
    financeLabels,
    openChat,
  } = useCRM();
  const { searchQuery, setSearchQuery } = useCRMSearch();
  const closeTouchedRef = useRef(false);
  const agentWarmStartedRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const railSearchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const railFlyoutRef = useRef<HTMLDivElement>(null);
  const [dropdownOpenPath, setDropdownOpenPath] = useState<string | null>(null);
  const [railSearchOpenPath, setRailSearchOpenPath] = useState<string | null>(null);
  const [railFlyout, setRailFlyout] = useState<{ groupId: string; top: number; left: number } | null>(null);
  const [groupToggles, setGroupToggles] = useState<SidebarGroupToggleMap>({});
  const navIdPrefix = useId();

  const showTabletOverlay = isMdUp && !isLgUp && isTabletNavOpen;
  const isRailMode = isMdUp && (isLgUp ? isNavCollapsed : !isTabletNavOpen);
  const activeRailFlyout = isRailMode ? railFlyout : null;
  const isDropdownOpen = dropdownOpenPath === pathname;
  const activeRailSearchOpen = isRailMode && railSearchOpenPath === pathname;

  const activeInboxMode = useMemo(() => getInboxModeForPath(pathname), [pathname]);
  const activeInboxLabel = activeInboxMode ? getInboxDisplayTitle(activeInboxMode) : null;

  const effectiveSearchInbox: InboxMode | null = useMemo(() => {
    if (activeInboxMode !== null) return activeInboxMode;
    const accessible: InboxMode[] = [];
    if (canAccessInbox(user, 'admissions')) accessible.push('admissions');
    if (canAccessInbox(user, 'operation')) accessible.push('operation');
    if (canAccessInbox(user, 'finance')) accessible.push('finance');
    return accessible.length === 1 ? accessible[0] : null;
  }, [activeInboxMode, user]);

  const scopedConversations =
    effectiveSearchInbox === 'finance'
      ? financeConversations
      : effectiveSearchInbox === 'operation'
        ? operationConversations
        : effectiveSearchInbox === 'admissions'
          ? admissionsConversations
          : conversations;

  const defaultLabelNameMap = useMemo(() => buildLabelNameMap(defaultLabels), [defaultLabels]);
  const financeLabelNameMap = useMemo(() => buildLabelNameMap(financeLabels), [financeLabels]);

  const navEntries = useMemo(
    () =>
      buildSidebarNav({
        canAccess: (href) => canAccessRoute(user, href),
        isChairman: normalizeRole(user?.role) === 'chairman',
        badgeCounts,
      }),
    [user, badgeCounts]
  );

  const warmAgentWorkspace = useCallback(() => {
    if (normalizeRole(user?.role) !== 'chairman' || agentWarmStartedRef.current) return;
    agentWarmStartedRef.current = true;

    const agentRoutes = ['/agent', '/agent/leads', '/agent/studio', '/agent/follow-up'];
    for (const route of agentRoutes) {
      router.prefetch(route);
    }

    if (!isAgentCacheFresh(AGENT_CACHE_KEYS.status)) {
      void dedupeAgentRequest('agent:status', async () => {
        const res = await authFetch('/crm-api/claude/status', { cache: 'no-store' });
        const json = res.ok ? await res.json().catch(() => null) : null;
        if (json?.success && json.data) {
          writeAgentStatusCache(json.data);
          return json.data;
        }
        return null;
      }).catch(() => { });
    }
    if (!isAgentCacheFresh(AGENT_CACHE_KEYS.leads)) {
      void dedupeAgentRequest('agent:leads', async () => {
        const res = await authFetch('/crm-api/claude/leads', { cache: 'no-store' });
        const json = res.ok ? await res.json().catch(() => null) : null;
        if (json?.success && Array.isArray(json.data)) {
          writeAgentLeadsCache(json.data);
          return json.data;
        }
        return null;
      }).catch(() => { });
    }
    if (!isAgentCacheFresh(AGENT_CACHE_KEYS.activity)) {
      void dedupeAgentRequest('agent:activity:all:all:40:', async () => {
        const res = await authFetch('/crm-api/claude/activity?outcome=all&window=all&limit=40', { cache: 'no-store' });
        const json = res.ok ? await res.json().catch(() => null) : null;
        if (json?.success && json.data) {
          const payload = {
            items: Array.isArray(json.data.items) ? json.data.items : [],
            summary: json.data.summary,
          };
          if (payload.summary) writeAgentActivityCache(payload);
          return payload;
        }
        return null;
      }).catch(() => { });
    }
  }, [authFetch, router, user?.role]);

  const warmStudentManagement = useCallback(() => {
    if (!user?.id) return;
    if (canAccessRoute(user, '/operations')) {
      router.prefetch('/operations');
      void prefetchOperationsDashboard(authFetch, String(user.id), { force: false });
    }
    if (canAccessRoute(user, '/tasks')) {
      router.prefetch('/tasks');
      void prefetchOperationTasks(authFetch, String(user.id), { force: false });
    }
    if (canAccessRoute(user, '/payments')) {
      router.prefetch('/payments');
      void prefetchPaymentVerifications(authFetch, String(user.id), { force: false });
      void prefetchDueStudentsForPayments(authFetch, { force: false });
    }
  }, [authFetch, router, user]);

  const handleToggleGroup = useCallback(
    (group: SidebarGroupItem, currentlyOpen: boolean, hasActiveChild: boolean) => {
      if (group.id === 'agent' && !currentlyOpen) {
        warmAgentWorkspace();
      } else if (group.id === 'student-management' && !currentlyOpen) {
        warmStudentManagement();
      }
      setGroupToggles((prev) =>
        getNextSidebarGroupToggles({
          prev,
          groupId: group.id,
          currentlyOpen,
          hasActiveChild,
          pathname,
        })
      );
    },
    [pathname, warmAgentWorkspace, warmStudentManagement]
  );

  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Fast, inbox-scoped quick search: when on an inbox route, strictly searches ONLY
  // that inbox's pre-partitioned conversation list and isolated label catalog.
  const sidebarSearchResult = useMemo(
    () =>
      searchScopedConversations({
        query: deferredSearchQuery,
        activeInboxMode: effectiveSearchInbox,
        buckets: {
          all: scopedConversations,
          admissions: effectiveSearchInbox === 'admissions' ? scopedConversations : EMPTY_CONVERSATIONS,
          operation: effectiveSearchInbox === 'operation' ? scopedConversations : EMPTY_CONVERSATIONS,
          finance: effectiveSearchInbox === 'finance' ? scopedConversations : EMPTY_CONVERSATIONS,
        },
        resolveInbox: resolveConvInboxMode,
        canAccessInbox: (inbox) => canAccessInbox(user, inbox),
        defaultLabelNameMap,
        financeLabelNameMap,
        limit: 6,
      }),
    [
      deferredSearchQuery,
      effectiveSearchInbox,
      scopedConversations,
      user,
      defaultLabelNameMap,
      financeLabelNameMap,
    ]
  );
  const sidebarMatches = sidebarSearchResult.matches;
  const sidebarTotalMatches = sidebarSearchResult.totalCount;

  // Close dropdowns/flyouts on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setDropdownOpenPath(null);
        setRailSearchOpenPath(null);
      }
      if (railFlyoutRef.current && !railFlyoutRef.current.contains(target)) {
        const trigger = (e.target as HTMLElement | null)?.closest?.('[data-rail-group-trigger]');
        if (!trigger) {
          setRailFlyout(null);
        }
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  // Global keyboard shortcuts: ⌘K / Ctrl+K to focus search; Escape to dismiss rail popovers & mobile/tablet overlays
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isRailMode) {
          setRailFlyout(null);
          setRailSearchOpenPath(pathname);
          requestAnimationFrame(() => {
            railSearchInputRef.current?.focus();
            railSearchInputRef.current?.select();
          });
        } else {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
          setDropdownOpenPath(pathname);
        }
      } else if (e.key === 'Escape') {
        setRailFlyout(null);
        setRailSearchOpenPath(null);
        setDropdownOpenPath(null);
        if (showTabletOverlay) {
          setTabletNavOpen(false);
        }
        if (isMobileOpen) {
          onCloseMobile?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRailMode, pathname, showTabletOverlay, setTabletNavOpen, isMobileOpen, onCloseMobile]);

  const handleCloseNavigationOverlays = useCallback(
    (navigating = false) => {
      if (navigating && isMobileOpen) {
        markMobileBackNavigating();
      }
      onCloseMobile?.();
      setTabletNavOpen(false);
      setRailFlyout(null);
      setRailSearchOpenPath(null);
      setDropdownOpenPath(null);
    },
    [isMobileOpen, onCloseMobile, setTabletNavOpen]
  );

  const handleToggleCollapse = useCallback(() => {
    setRailFlyout(null);
    setRailSearchOpenPath(null);
    setDropdownOpenPath(null);
    if (isLgUp) {
      toggleNavCollapsed();
    } else if (isMdUp) {
      toggleTabletNavOpen();
    }
  }, [isLgUp, isMdUp, toggleNavCollapsed, toggleTabletNavOpen]);

  const handleOpenRailSearch = useCallback(() => {
    setRailFlyout(null);
    setRailSearchOpenPath((prev) => {
      const nextOpen = prev !== pathname;
      if (nextOpen) {
        requestAnimationFrame(() => {
          railSearchInputRef.current?.focus();
          railSearchInputRef.current?.select();
        });
      }
      return nextOpen ? pathname : null;
    });
  }, [pathname]);

  const handleToggleRailGroup = useCallback(
    (group: SidebarGroupItem, buttonEl: HTMLButtonElement) => {
      if (group.id === 'agent') {
        warmAgentWorkspace();
      } else if (group.id === 'student-management') {
        warmStudentManagement();
      }
      setRailSearchOpenPath(null);
      setRailFlyout((prev) => {
        if (prev?.groupId === group.id) return null;
        const rect = buttonEl.getBoundingClientRect();
        const estimatedHeight = Math.min(340, 56 + group.children.length * 42);
        const maxTop = Math.max(8, window.innerHeight - estimatedHeight - 12);
        return {
          groupId: group.id,
          top: Math.max(8, Math.min(rect.top, maxTop)),
          left: rect.right + 8,
        };
      });
    },
    [warmAgentWorkspace, warmStudentManagement]
  );

  const handleSelectLead = useCallback(
    (id: string) => {
      markTeamSidebarNavigation();
      if (isMobileOpen) {
        markMobileBackNavigating();
      }
      openChat(id);
      setDropdownOpenPath(null);
      handleCloseNavigationOverlays(true);
    },
    [isMobileOpen, openChat, handleCloseNavigationOverlays]
  );

  const resolveDefaultInboxPath = () => {
    if (isOperationRole(user?.role) && canAccessRoute(user, '/operation-inbox')) return '/operation-inbox';
    if (isFinanceRole(user?.role) && canAccessRoute(user, '/finance-inbox')) return '/finance-inbox';
    if (canAccessRoute(user, '/')) return '/';
    if (canAccessRoute(user, '/operation-inbox')) return '/operation-inbox';
    if (canAccessRoute(user, '/finance-inbox')) return '/finance-inbox';
    return '/';
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const defaultInboxPath = resolveDefaultInboxPath();
    if (e.key === 'Enter') {
      if (sidebarMatches.length > 0) {
        handleSelectLead(sidebarMatches[0].id);
      } else if (activeInboxMode !== null) {
        setDropdownOpenPath(null);
        setRailSearchOpenPath(null);
      } else if (pathname !== defaultInboxPath && canAccessRoute(user, defaultInboxPath)) {
        markTeamSidebarNavigation();
        if (isMobileOpen) {
          markMobileBackNavigating();
        }
        router.push(defaultInboxPath);
        setDropdownOpenPath(null);
        handleCloseNavigationOverlays(true);
      }
    } else if (e.key === 'Escape') {
      setSearchQuery('');
      setDropdownOpenPath(null);
      setRailSearchOpenPath(null);
      searchInputRef.current?.blur();
      railSearchInputRef.current?.blur();
    }
  };

  const handleCloseTouchEnd = useCallback((e: React.TouchEvent) => {
    e.preventDefault();
    closeTouchedRef.current = true;
    onCloseMobile?.();
    setTimeout(() => { closeTouchedRef.current = false; }, 400);
  }, [onCloseMobile]);

  const handleCloseClick = useCallback(() => {
    if (closeTouchedRef.current) return;
    onCloseMobile?.();
  }, [onCloseMobile]);

  const activeRailFlyoutGroup = useMemo(() => {
    if (!activeRailFlyout) return null;
    const match = navEntries.find(
      (entry): entry is SidebarGroupItem =>
        entry.kind === 'group' && entry.id === activeRailFlyout.groupId
    );
    return match ?? null;
  }, [activeRailFlyout, navEntries]);

  const fallbackInboxPath = resolveDefaultInboxPath();
  const canOpenFallbackInbox = canAccessRoute(user, fallbackInboxPath);
  const searchPlaceholder = activeInboxLabel
    ? `Search ${activeInboxLabel}…`
    : 'Search lead, label, or ID…';
  const searchAriaLabel = activeInboxLabel ? `Search ${activeInboxLabel}` : 'Search leads';

  const renderSearchResults = () => (
    <>
      {sidebarMatches.length > 0 ? (
        <div>
          {activeInboxLabel && (
            <div
              className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold"
              style={{
                background: 'var(--bg-panel)',
                borderBottom: '1px solid var(--border-main)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="truncate">{activeInboxLabel}</span>
              <span className="tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                {sidebarTotalMatches === 1 ? '1 match' : `${sidebarTotalMatches} matches`}
              </span>
            </div>
          )}
          <div className="max-h-[260px] overflow-y-auto divide-y divide-[var(--border-main)]">
            {sidebarMatches.map((lead) => {
              const leadInboxMode = resolveConvInboxMode(lead);
              const showPhoneSubtitle =
                !lead.isGroup &&
                Boolean(lead.phone) &&
                lead.phone !== lead.name &&
                !lead.phone.startsWith('Live ');
              return (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => handleSelectLead(lead.id)}
                  className="w-full min-h-[44px] md:min-h-0 text-left p-2 hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-1.5 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold truncate leading-tight" style={{ color: 'var(--text-primary)' }}>
                      {lead.name}
                    </p>
                    <p className="text-[10px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {showPhoneSubtitle
                        ? `${lead.phone} · ${lead.agent || 'Unassigned'}`
                        : lead.agent || 'Unassigned'}
                    </p>
                    <LeadLabelBadges
                      labelIds={lead.labels}
                      catalog={leadInboxMode === 'finance' ? financeLabels : defaultLabels}
                      maxVisible={2}
                      className="mt-1"
                    />
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {activeInboxMode === null && leadInboxMode === 'operation' && canAccessRoute(user, '/') && (
                      <span
                        className="text-[9px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-selected)',
                          color: 'var(--bg-banner)',
                        }}
                      >
                        Ops
                      </span>
                    )}
                    {activeInboxMode === null && leadInboxMode === 'finance' && canAccessRoute(user, '/') && (
                      <span
                        className="text-[9px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-selected)',
                          color: 'var(--bg-banner)',
                        }}
                      >
                        Fin
                      </span>
                    )}
                    {isConversationArchived(lead) ? (
                      <span
                        className="text-[9px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-pill)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Archived
                      </span>
                    ) : isConversationDone(lead) ? (
                      <span
                        className="text-[9px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-pill)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        DONE
                      </span>
                    ) : null}
                    <span
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                      style={{
                        background: 'var(--bg-pill)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {lead.isGroup ? 'Group' : lead.channel}
                    </span>
                  </div>
                </button>
              );
            })}
            {activeInboxLabel ? (
              sidebarTotalMatches > sidebarMatches.length && (
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpenPath(null);
                    handleCloseNavigationOverlays();
                  }}
                  className="w-full text-center py-1.5 px-2 text-[11px] font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--bg-banner)', background: 'var(--bg-panel)' }}
                >
                  Show all {sidebarTotalMatches} in {activeInboxLabel}
                </button>
              )
            ) : (
              pathname !== fallbackInboxPath &&
              canOpenFallbackInbox && (
                <button
                  type="button"
                  onClick={() => {
                    if (isMobileOpen) {
                      markMobileBackNavigating();
                    }
                    router.push(fallbackInboxPath);
                    setDropdownOpenPath(null);
                    handleCloseNavigationOverlays(true);
                  }}
                  className="w-full text-center py-1.5 text-[11px] font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--bg-banner)', background: 'var(--bg-panel)' }}
                >
                  View all in {fallbackInboxPath === '/operation-inbox' ? 'Operation Inbox' : fallbackInboxPath === '/finance-inbox' ? 'Finance Inbox' : 'Inbox'} →
                </button>
              )
            )}
          </div>
        </div>
      ) : (
        <div className="p-3 text-center text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          {activeInboxLabel
            ? `No matches in ${activeInboxLabel} for "${searchQuery}"`
            : `No leads matching "${searchQuery}"`}
        </div>
      )}
    </>
  );

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden"
          style={{
            background: 'rgba(0,0,0,0.5)',
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
          }}
          onTouchEnd={handleCloseTouchEnd}
          onClick={handleCloseClick}
        />
      )}

      {/* Tablet Expanded Overlay Backdrop + In-Flow Rail Spacer (zero layout shift on md) */}
      {showTabletOverlay && (
        <>
          <div
            className="fixed inset-0 z-40 hidden md:block lg:hidden bg-black/40"
            onClick={() => setTabletNavOpen(false)}
          />
          <div className="hidden md:block lg:hidden w-[60px] shrink-0" aria-hidden="true" />
        </>
      )}

      {/* Sidebar Panel */}
      <div
        aria-hidden={!isMobileOpen && !isMdUp ? true : undefined}
        className={`flex flex-col h-full inset-y-0 left-0 z-50 transition-[width,transform] duration-150 ease-out ${showTabletOverlay
          ? 'fixed w-[244px] translate-x-0 shadow-2xl'
          : `fixed md:relative md:shrink-0 w-[260px] ${isRailMode ? 'md:w-[60px]' : 'md:w-[244px]'
          } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`
          }`}
        style={{
          background: 'var(--bg-sidebar)',
          borderRight: '1px solid var(--border-sidebar)',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.5rem)',
        }}
      >
        {/* Header */}
        <div
          className={`flex items-center ${isRailMode ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-4 py-3 mb-2'
            }`}
          style={{ borderBottom: '1px solid var(--border-sidebar)' }}
        >
          {!isRailMode && (
            <div className="min-w-0">
              <h2
                className="text-[10px] font-bold tracking-widest uppercase truncate"
                style={{ color: 'var(--bg-banner)' }}
              >
                Tchaikovsky School
              </h2>
              <p className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                CRM
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleCloseClick}
            aria-label="Close navigation menu"
            className="md:hidden flex items-center justify-center w-9 h-9 -mr-1.5 rounded-lg transition-colors cursor-pointer shrink-0 hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={handleToggleCollapse}
            aria-label={isRailMode ? 'Expand navigation' : 'Collapse navigation'}
            aria-expanded={!isRailMode}
            title={isRailMode ? 'Expand navigation' : 'Collapse navigation'}
            className={`hidden md:flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${isRailMode ? 'w-10 h-10' : 'w-8 h-8'
              }`}
            style={{ color: 'var(--text-secondary)' }}
          >
            {isRailMode ? (
              <PanelLeftOpen className="w-[18px] h-[18px]" />
            ) : (
              <PanelLeftClose className="w-[17px] h-[17px]" />
            )}
          </button>
        </div>

        {/* Search */}
        <div ref={searchContainerRef} className={`relative ${isRailMode ? 'px-2 pt-3 pb-1 flex justify-center' : 'px-3 pb-3'}`}>
          {isRailMode ? (
            <>
              <button
                type="button"
                onClick={handleOpenRailSearch}
                aria-label={searchAriaLabel}
                aria-expanded={activeRailSearchOpen}
                title={
                  searchQuery.trim()
                    ? `${activeInboxLabel ? `${activeInboxLabel}: ` : 'Search: '}${searchQuery} (⌘K)`
                    : `${activeInboxLabel ? `Search ${activeInboxLabel}` : 'Search lead, label, or ID'} (⌘K)`
                }
                className="relative flex items-center justify-center w-10 h-10 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                style={{
                  background: activeRailSearchOpen ? 'var(--bg-selected)' : 'var(--bg-input)',
                  border: `1px solid ${searchQuery.trim() || activeRailSearchOpen ? 'var(--bg-banner)' : 'var(--border-input)'
                    }`,
                  color: searchQuery.trim() || activeRailSearchOpen ? 'var(--bg-banner)' : 'var(--text-secondary)',
                }}
              >
                <Search className="w-4 h-4" />
                {searchQuery.trim() && (
                  <span
                    className="absolute top-1.5 end-1.5 w-2 h-2 rounded-full"
                    style={{ background: 'var(--bg-banner)' }}
                    aria-hidden="true"
                  />
                )}
              </button>

              {activeRailSearchOpen && (
                <div
                  className="absolute start-[calc(100%+8px)] top-0 z-[60] w-[280px] rounded-xl shadow-xl overflow-hidden"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-input)',
                  }}
                >
                  <div className="p-2" style={{ borderBottom: searchQuery.trim() ? '1px solid var(--border-main)' : undefined }}>
                    <div
                      className="flex items-center w-full h-[32px] px-2 rounded-[6px]"
                      style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)' }}
                    >
                      <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                      <input
                        ref={railSearchInputRef}
                        type="text"
                        placeholder={searchPlaceholder}
                        aria-label={searchAriaLabel}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        className="flex-1 w-full h-full px-1.5 text-[12px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
                        style={{ color: 'var(--text-primary)' }}
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="flex items-center justify-center w-4 h-4 rounded transition-colors cursor-pointer"
                          style={{ color: 'var(--text-secondary)' }}
                          title="Clear search"
                          aria-label="Clear search"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  {searchQuery.trim() && renderSearchResults()}
                </div>
              )}
            </>
          ) : (
            <>
              <div
                className="relative flex items-center w-full h-[40px] md:h-[28px] px-2 rounded-[6px]"
                style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)' }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder={searchPlaceholder}
                  aria-label={searchAriaLabel}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setDropdownOpenPath(pathname);
                  }}
                  onFocus={() => {
                    if (searchQuery.trim()) setDropdownOpenPath(pathname);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  className="flex-1 w-full h-full px-1.5 text-[16px] md:text-[12px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
                  style={{ color: 'var(--text-primary)' }}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setDropdownOpenPath(null);
                    }}
                    className="flex items-center justify-center w-7 h-7 md:w-4 md:h-4 rounded transition-opacity hover:opacity-75 cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5 md:w-3 md:h-3" />
                  </button>
                ) : (
                  <div
                    className="hidden md:flex items-center justify-center shrink-0 h-[18px] px-1.5 rounded-[4px] text-[10px] font-medium"
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    ⌘K
                  </div>
                )}
              </div>

              {/* Quick Search Popover / Dropdown for Sidebar */}
              {isDropdownOpen && searchQuery.trim() && (
                <div
                  className="absolute left-3 right-3 top-[44px] md:top-[32px] z-50 rounded-lg overflow-hidden shadow-lg"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-input)',
                  }}
                >
                  {renderSearchResults()}
                </div>
              )}
            </>
          )}
        </div>

        {/* Navigation */}
        <nav
          aria-label="Main navigation"
          className={`flex-1 overflow-y-auto ${isRailMode
            ? 'px-2 pt-3 pb-3 flex flex-col items-center gap-3 no-scrollbar'
            : 'px-2.5 mt-2 pb-2 space-y-2.5'
            }`}
        >
          {navEntries.map((entry) => {
            if (entry.kind === 'link') {
              const active = isSidebarRouteActive(pathname, entry.href, {
                exact: entry.exact,
                activePrefixes: entry.activePrefixes,
              });
              if (isRailMode) {
                return (
                  <RailNavItem
                    key={entry.id}
                    href={entry.href}
                    icon={renderSidebarIcon(entry.icon)}
                    label={entry.label}
                    badge={entry.badge}
                    active={active}
                    onClick={handleCloseNavigationOverlays}
                  />
                );
              }
              return (
                <NavItem
                  key={entry.id}
                  href={entry.href}
                  icon={renderSidebarIcon(entry.icon)}
                  label={entry.label}
                  badge={entry.badge}
                  active={active}
                  replace={isMobileOpen && !active}
                  onClick={() => handleCloseNavigationOverlays(!active)}
                />
              );
            }

            const hasActiveChild = isSidebarGroupActive(entry, pathname);
            if (isRailMode) {
              const isFlyoutOpen = activeRailFlyout?.groupId === entry.id;
              return (
                <RailNavGroupButton
                  key={entry.id}
                  group={entry}
                  isActive={hasActiveChild}
                  isOpen={isFlyoutOpen}
                  onHoverGroup={entry.id === 'agent' ? warmAgentWorkspace : undefined}
                  onToggle={(el) => handleToggleRailGroup(entry, el)}
                />
              );
            }

            const isExpanded = isSidebarGroupExpanded({
              group: entry,
              pathname,
              toggles: groupToggles,
            });

            return (
              <NavGroup
                key={entry.id}
                group={entry}
                panelId={`${navIdPrefix}-${entry.id}`}
                pathname={pathname}
                isExpanded={isExpanded}
                hasActiveChild={hasActiveChild}
                replaceOnMobile={isMobileOpen}
                onToggle={() => handleToggleGroup(entry, isExpanded, hasActiveChild)}
                onHoverGroup={entry.id === 'agent' ? warmAgentWorkspace : undefined}
                onSelectChild={(navigating) => handleCloseNavigationOverlays(navigating)}
              />
            );
          })}
        </nav>

        {/* Footer */}
        <div
          className={isRailMode ? 'p-2 flex flex-col items-center gap-1.5' : 'p-3'}
          style={{ borderTop: '1px solid var(--border-sidebar)' }}
        >
          {isRailMode ? (
            <>
              <button
                type="button"
                onClick={toggle}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={`Appearance: ${theme === 'dark' ? 'Dark' : 'Light'}`}
                className="w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {theme === 'dark' ? <Moon className="w-[17px] h-[17px]" /> : <Sun className="w-[17px] h-[17px]" />}
              </button>

              {canAccessRoute(user, '/settings') && (
                <Link
                  href="/settings"
                  onClick={() => {
                    markTeamSidebarNavigation();
                    handleCloseNavigationOverlays();
                  }}
                  aria-label="Settings"
                  title="Settings"
                  className="w-10 h-10 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                  style={
                    isSidebarRouteActive(pathname, '/settings')
                      ? { background: 'var(--bg-selected)', color: 'var(--text-primary)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Settings className="w-[17px] h-[17px]" />
                </Link>
              )}

              <Link
                href="/profile"
                onClick={() => {
                  markTeamSidebarNavigation();
                  handleCloseNavigationOverlays();
                }}
                aria-label={`${user?.name || 'User'} (${roleDisplayName}) — Profile`}
                title={`${user?.name || 'User'} · ${roleDisplayName}`}
                className={`w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${pathname === '/profile' ? 'bg-[var(--bg-selected)]' : 'hover:bg-[var(--bg-hover)]'
                  }`}
              >
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name || 'User'}
                    className="w-7 h-7 rounded-full object-cover shrink-0 shadow-xs"
                    style={{ border: '1px solid var(--border-input)' }}
                  />
                ) : (
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center font-semibold text-[12px] shrink-0"
                    style={{
                      background: 'var(--bg-pill)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {(user?.name || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
              </Link>

              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <LogOut className="w-[16px] h-[16px]" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggle}
                className="flex items-center justify-between min-h-[44px] md:min-h-[32px] mb-3 px-1 w-full rounded-md transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <div className="flex items-center" style={{ color: 'var(--text-secondary)' }}>
                  {theme === 'dark' ? <Moon className="w-4 h-4 mr-2" /> : <Sun className="w-4 h-4 mr-2" />}
                  <span className="text-[13px]">Appearance</span>
                </div>
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-md" style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}>
                  {theme === 'dark' ? 'DARK' : 'LIGHT'}
                </span>
              </button>

              <div className="mb-3 flex items-center gap-1">
                <Link
                  href="/profile"
                  replace={isMobileOpen && pathname !== '/profile'}
                  onClick={() => {
                    markTeamSidebarNavigation();
                    handleCloseNavigationOverlays(pathname !== '/profile');
                  }}
                  className={`flex-1 min-w-0 p-1.5 flex items-center gap-2.5 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${pathname === '/profile' ? 'bg-[var(--bg-selected)]' : 'hover:bg-[var(--bg-hover)]'
                    }`}
                >
                  {user?.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.name || 'User'}
                      className="w-8 h-8 rounded-full object-cover shrink-0 shadow-xs"
                      style={{ border: '1px solid var(--border-input)' }}
                    />
                  ) : (
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center font-semibold text-[13px] shrink-0"
                      style={{
                        background: 'var(--bg-pill)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {(user?.name || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium leading-snug truncate" style={{ color: 'var(--text-primary)' }}>
                      {user?.name || 'User'}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <p className="text-[11px] truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {roleDisplayName}
                      </p>
                      {isReadOnly && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded text-[#FF9500] bg-[rgba(255,149,0,0.12)] shrink-0">
                          View Only
                        </span>
                      )}
                    </div>
                  </div>
                </Link>

                {canAccessRoute(user, '/settings') && (
                  <Link
                    href="/settings"
                    replace={isMobileOpen && !isSidebarRouteActive(pathname, '/settings')}
                    onClick={() => {
                      markTeamSidebarNavigation();
                      handleCloseNavigationOverlays(!isSidebarRouteActive(pathname, '/settings'));
                    }}
                    aria-label="Settings"
                    title="Settings"
                    className="min-w-[44px] min-h-[44px] md:min-w-[32px] md:min-h-[32px] flex items-center justify-center rounded-lg transition-colors shrink-0 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
                    style={
                      isSidebarRouteActive(pathname, '/settings')
                        ? { background: 'var(--bg-selected)', color: 'var(--text-primary)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Settings className="w-[17px] h-[17px]" />
                  </Link>
                )}
              </div>

              <button
                type="button"
                onClick={logout}
                className="w-full py-1.5 text-[12px] font-medium transition-colors rounded-lg hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-input)', background: 'transparent' }}
              >
                Sign out
              </button>
            </>
          )}
        </div>
      </div>

      {/* Collapsed Rail Group Flyout Menu (fixed-positioned to avoid nav scroll clipping) */}
      {activeRailFlyout && activeRailFlyoutGroup && (
        <div
          ref={railFlyoutRef}
          role="menu"
          aria-label={activeRailFlyoutGroup.label}
          className="fixed z-[60] w-[216px] rounded-xl shadow-xl p-1.5"
          style={{
            top: `${activeRailFlyout.top}px`,
            left: `${activeRailFlyout.left}px`,
            background: 'var(--bg-card)',
            border: '1px solid var(--border-input)',
          }}
        >
          <div
            className="px-2.5 py-1.5 text-[10px] font-bold tracking-wider uppercase"
            style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-main)' }}
          >
            {activeRailFlyoutGroup.label}
          </div>
          <div className="pt-1 space-y-0.5">
            {activeRailFlyoutGroup.children.map((child) => (
              <div
                key={child.id}
                className={child.separatorBefore ? 'mt-1.5 pt-1.5' : undefined}
                style={
                  child.separatorBefore
                    ? { borderTop: '1px solid var(--border-main)' }
                    : undefined
                }
              >
                <NavItem
                  href={child.href}
                  icon={renderSidebarIcon(child.icon, 'sm')}
                  label={child.label}
                  badge={child.badge}
                  active={isSidebarRouteActive(pathname, child.href, {
                    exact: child.exact,
                    activePrefixes: child.activePrefixes,
                  })}
                  onClick={handleCloseNavigationOverlays}
                  nested
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

const BADGE_TONE_STYLES: Record<SidebarBadgeTone, React.CSSProperties> = {
  banner: {
    background: 'var(--bg-banner)',
  },
  amber: {
    background: 'var(--label-amber-bg)',
    border: '1px solid var(--label-amber-border)',
    color: 'var(--label-amber-text)',
  },
  green: {
    background: 'var(--label-green-bg)',
    border: '1px solid var(--label-green-border)',
    color: 'var(--label-green-text)',
  },
  red: {
    background: 'var(--label-red-bg)',
    border: '1px solid var(--label-red-border)',
    color: 'var(--label-red-text)',
  },
  neutral: {
    background: 'var(--bg-pill)',
    border: '1px solid var(--border-main)',
    color: 'var(--text-secondary)',
  },
};

function renderSidebarIcon(icon: SidebarIconKey, size: 'md' | 'sm' = 'md') {
  const cls = size === 'sm' ? 'w-[15px] h-[15px]' : 'w-[17px] h-[17px]';
  switch (icon) {
    case 'inbox':
      return <Inbox className={cls} />;
    case 'operation-inbox':
      return <MessageSquare className={cls} />;
    case 'finance-inbox':
      return <Wallet className={cls} />;
    case 'leads-management':
      return <Users className={cls} />;
    case 'student-management':
      return <GraduationCap className={cls} />;
    case 'operations-overview':
      return <LayoutDashboard className={cls} />;
    case 'tasks':
      return <CheckSquare className={cls} />;
    case 'payments':
      return <CreditCard className={cls} />;
    case 'auditions':
      return <Calendar className={cls} />;
    case 'pipeline':
      return <FilterIcon className={cls} />;
    case 'leads':
      return <Download className={cls} />;
    case 'reports':
      return <BarChart2 className={cls} />;
    case 'team-activities':
      return <Activity className={cls} />;
    case 'follow-ups':
      return <ListTodo className={cls} />;
    case 'agent':
      return <Bot className={cls} />;
    case 'agent-overview':
      return <ShieldCheck className={cls} />;
    case 'agent-leads':
      return <Users className={cls} />;
    case 'agent-studio':
      return <Layers className={cls} />;
    case 'agent-follow-up':
      return <Repeat className={cls} />;
    case 'profile':
      return <User className={cls} />;
  }
}

function NavBadge({ badge }: { badge: SidebarBadge }) {
  const isSolidBanner = badge.tone === 'banner';
  return (
    <span
      title={badge.title}
      className={`flex items-center justify-center min-w-[20px] h-4 px-1.5 text-[10px] font-bold rounded-full shrink-0 ${isSolidBanner ? 'text-white' : ''
        }`}
      style={BADGE_TONE_STYLES[badge.tone]}
    >
      {badge.count}
    </span>
  );
}

function NavGroup({
  group,
  panelId,
  pathname,
  isExpanded,
  hasActiveChild,
  replaceOnMobile = false,
  onToggle,
  onHoverGroup,
  onSelectChild,
}: {
  group: SidebarGroupItem;
  panelId: string;
  pathname: string;
  isExpanded: boolean;
  hasActiveChild: boolean;
  replaceOnMobile?: boolean;
  onToggle: () => void;
  onHoverGroup?: () => void;
  onSelectChild?: (navigating: boolean) => void;
}) {
  const highlightParent = hasActiveChild && !isExpanded;

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        onMouseEnter={onHoverGroup}
        onFocus={onHoverGroup}
        aria-expanded={isExpanded}
        aria-controls={panelId}
        className={`w-full flex items-center justify-between gap-2 min-h-[44px] md:min-h-[34px] px-2.5 py-1.5 text-[13px] rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${hasActiveChild ? 'font-medium' : ''
          }`}
        style={
          highlightParent
            ? { background: 'var(--bg-selected)', color: 'var(--text-primary)' }
            : { color: hasActiveChild ? 'var(--text-primary)' : 'var(--text-secondary)' }
        }
      >
        <div className="min-w-0 flex items-center gap-2">
          <span
            className="shrink-0"
            style={{ color: hasActiveChild ? 'var(--text-primary)' : 'var(--text-muted)' }}
          >
            {renderSidebarIcon(group.icon, 'md')}
          </span>
          <span className="truncate">{group.label}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!isExpanded && group.collapsedBadge && <NavBadge badge={group.collapsedBadge} />}
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''
              }`}
            style={{ color: 'var(--text-muted)' }}
          />
        </div>
      </button>

      {isExpanded && (
        <div
          id={panelId}
          role="region"
          aria-label={group.label}
          className="mt-1 pb-1 ms-3.5 ps-2 space-y-1"
          style={{ borderInlineStart: '1px solid var(--border-main)' }}
        >
          {group.children.map((child) => {
            const childActive = isSidebarRouteActive(pathname, child.href, {
              exact: child.exact,
              activePrefixes: child.activePrefixes,
            });
            return (
              <div
                key={child.id}
                className={child.separatorBefore ? 'mt-2.5 pt-2' : undefined}
                style={
                  child.separatorBefore
                    ? { borderTop: '1px solid var(--border-main)' }
                    : undefined
                }
              >
                <NavItem
                  href={child.href}
                  icon={renderSidebarIcon(child.icon, 'sm')}
                  label={child.label}
                  badge={child.badge}
                  active={childActive}
                  replace={replaceOnMobile && !childActive}
                  onClick={() => onSelectChild?.(!childActive)}
                  nested
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NavItem({
  icon,
  label,
  active,
  badge,
  href,
  replace = false,
  onClick,
  nested = false,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: SidebarBadge;
  href: string;
  replace?: boolean;
  onClick?: () => void;
  nested?: boolean;
}) {
  return (
    <Link
      href={href}
      replace={replace}
      onClick={() => {
        markTeamSidebarNavigation();
        onClick?.();
      }}
      className={`flex items-center justify-between gap-2 rounded-lg transition-colors text-[13px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)] ${nested
        ? 'min-h-[44px] md:min-h-[32px] px-2 py-1.5'
        : 'min-h-[44px] md:min-h-[34px] px-2.5 py-1.5'
        } ${active ? 'font-medium' : ''}`}
      style={active ? { background: 'var(--bg-selected)', color: 'var(--text-primary)' } : { color: 'var(--text-secondary)' }}
    >
      <div className="min-w-0 flex items-center gap-2">
        <span className="shrink-0" style={active ? { color: 'var(--text-primary)' } : { color: 'var(--text-muted)' }}>
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </div>
      {badge && <NavBadge badge={badge} />}
    </Link>
  );
}

function RailCornerBadge({ badge }: { badge: SidebarBadge }) {
  const isSolidBanner = badge.tone === 'banner';
  const label = badge.count > 99 ? '99+' : String(badge.count);
  const baseStyle: React.CSSProperties =
    badge.tone === 'neutral'
      ? {
        background: 'var(--bg-card)',
        border: '1px solid var(--border-input)',
        color: 'var(--text-secondary)',
      }
      : BADGE_TONE_STYLES[badge.tone];

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -top-1.5 -end-0.5 flex items-center justify-center min-w-[15px] h-[15px] px-1 text-[9px] font-semibold tracking-tight tabular-nums leading-none rounded-full ${isSolidBanner ? 'text-white' : ''
        }`}
      style={{
        ...baseStyle,
        boxShadow: '0 0 0 2px var(--bg-sidebar)',
      }}
    >
      {label}
    </span>
  );
}

function RailNavItem({
  icon,
  label,
  active,
  badge,
  href,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: SidebarBadge;
  href: string;
  onClick?: () => void;
}) {
  const accessibleLabel = badge ? `${label} (${badge.title || badge.count})` : label;
  return (
    <Link
      href={href}
      onClick={() => {
        markTeamSidebarNavigation();
        onClick?.();
      }}
      aria-label={accessibleLabel}
      aria-current={active ? 'page' : undefined}
      title={accessibleLabel}
      className="relative w-10 h-10 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
      style={
        active
          ? { background: 'var(--bg-selected)', color: 'var(--text-primary)' }
          : { color: 'var(--text-secondary)' }
      }
    >
      <span className="shrink-0" style={active ? { color: 'var(--text-primary)' } : { color: 'var(--text-muted)' }}>
        {icon}
      </span>
      {badge && <RailCornerBadge badge={badge} />}
    </Link>
  );
}

function RailNavGroupButton({
  group,
  isActive,
  isOpen,
  onHoverGroup,
  onToggle,
}: {
  group: SidebarGroupItem;
  isActive: boolean;
  isOpen: boolean;
  onHoverGroup?: () => void;
  onToggle: (buttonEl: HTMLButtonElement) => void;
}) {
  const badge = group.collapsedBadge;
  const accessibleLabel = badge ? `${group.label} (${badge.title || badge.count})` : group.label;
  const highlighted = isActive || isOpen;

  return (
    <button
      type="button"
      data-rail-group-trigger="true"
      onClick={(e) => onToggle(e.currentTarget)}
      onMouseEnter={onHoverGroup}
      onFocus={onHoverGroup}
      aria-label={accessibleLabel}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      title={accessibleLabel}
      className="relative w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--bg-banner)]"
      style={
        highlighted
          ? { background: 'var(--bg-selected)', color: 'var(--text-primary)' }
          : { color: 'var(--text-secondary)' }
      }
    >
      <span className="shrink-0" style={highlighted ? { color: 'var(--text-primary)' } : { color: 'var(--text-muted)' }}>
        {renderSidebarIcon(group.icon, 'md')}
      </span>
      {badge && <RailCornerBadge badge={badge} />}
    </button>
  );
}

function FilterIcon({ className = 'w-[17px] h-[17px]' }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <line x1="4" y1="6" x2="20" y2="6"></line>
      <line x1="8" y1="12" x2="20" y2="12"></line>
      <line x1="12" y1="18" x2="20" y2="18"></line>
    </svg>
  );
}
