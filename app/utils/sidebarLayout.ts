/** Non-sensitive UI preference keys (preserved across logout just like `tchaikovsky-theme`). */
export const NAV_SIDEBAR_STORAGE_KEY = "tchaikovsky-nav-sidebar-v1";
export const DETAILS_SIDEBAR_STORAGE_KEY = "tchaikovsky-details-sidebar-v1";

const MAX_STORED_SCOPES = 24;

export type SidebarPanelState = "expanded" | "collapsed";

export interface SidebarPreferenceUser {
  id?: string | null;
  email?: string | null;
  role?: string | null;
}

export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type DetailsPanelMode = "docked" | "overlay" | "collapsed";

export interface DetailsPanelPresentation {
  mode: DetailsPanelMode;
  showCollapsedRail: boolean;
  showBackdrop: boolean;
}

/**
 * Returns a stable per-user storage scope so multiple staff accounts sharing a
 * browser keep independent sidebar preferences while inheriting their own role defaults.
 */
export function getSidebarPreferenceScope(
  user?: SidebarPreferenceUser | null
): string | null {
  if (!user) return null;
  const id = typeof user.id === "string" ? user.id.trim() : "";
  if (id) return `id:${id}`;

  const email = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  if (email) return `email:${email}`;

  const role = typeof user.role === "string" ? user.role.trim().toLowerCase() : "";
  if (role) return `role:${role}`;

  return null;
}

/** Operation starts with the left navigation collapsed to an icon rail; all other roles start expanded. */
export function getDefaultNavSidebarCollapsed(isOperation: boolean): boolean {
  return isOperation;
}

/** Operation starts with the right details sidebar collapsed to a rail; all other roles start expanded. */
export function getDefaultDetailsSidebarCollapsed(isOperation: boolean): boolean {
  return isOperation;
}

function parseStoredMap(raw: string | null): Record<string, SidebarPanelState> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, SidebarPanelState> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === "expanded" || value === "collapsed") {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function getBrowserLocalStorage(): KeyValueStorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStoredPanelState(
  storage: KeyValueStorageLike | null | undefined,
  storageKey: string,
  scope: string | null
): SidebarPanelState | null {
  if (!storage || !scope) return null;
  try {
    const map = parseStoredMap(storage.getItem(storageKey));
    const value = map[scope];
    return value === "expanded" || value === "collapsed" ? value : null;
  } catch {
    return null;
  }
}

export function writeStoredPanelState(
  storage: KeyValueStorageLike | null | undefined,
  storageKey: string,
  scope: string | null,
  state: SidebarPanelState
): boolean {
  if (!storage || !scope) return false;
  try {
    const existing = parseStoredMap(storage.getItem(storageKey));
    // Re-insert the active scope at the end so pruning keeps the most recently used entries.
    delete existing[scope];
    existing[scope] = state;

    const entries = Object.entries(existing);
    const trimmed =
      entries.length > MAX_STORED_SCOPES
        ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_SCOPES))
        : existing;

    storage.setItem(storageKey, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

export function resolveNavSidebarCollapsed({
  isOperation,
  storedState,
}: {
  isOperation: boolean;
  storedState: SidebarPanelState | null;
}): boolean {
  if (storedState === "collapsed") return true;
  if (storedState === "expanded") return false;
  return getDefaultNavSidebarCollapsed(isOperation);
}

export function resolveDetailsSidebarCollapsed({
  isOperation,
  storedState,
}: {
  isOperation: boolean;
  storedState: SidebarPanelState | null;
}): boolean {
  if (storedState === "collapsed") return true;
  if (storedState === "expanded") return false;
  return getDefaultDetailsSidebarCollapsed(isOperation);
}

/**
 * Determines whether the right details panel can dock side-by-side without crushing
 * the center chat column:
 * - xl+ (>= 1280px): always room to dock alongside both expanded left nav and inbox list.
 * - lg (1024px-1279px): room to dock only when the left nav is collapsed to its slim rail.
 * - < lg (< 1024px): always uses a slide-over overlay drawer when opened.
 */
export function canDockDetailsSidebar({
  isLgUp,
  isXlUp,
  isNavCollapsed,
}: {
  isLgUp: boolean;
  isXlUp: boolean;
  isNavCollapsed: boolean;
}): boolean {
  if (isXlUp) return true;
  if (isLgUp && isNavCollapsed) return true;
  return false;
}

/**
 * Computes how the right details sidebar should present at the current viewport:
 * - `docked`: in-flow side-by-side panel (`relative`), rail hidden.
 * - `overlay`: slide-over drawer (`fixed` + backdrop), rail remains in-flow on md+ to prevent layout jump.
 * - `collapsed`: closed, slim rail shown on md+ so the panel stays visible and one click away.
 */
export function resolveDetailsPanelPresentation({
  isMdUp,
  canDock,
  isDesktopCollapsed,
  isOverlayOpen,
  isGroupInfoOpen,
}: {
  isMdUp: boolean;
  canDock: boolean;
  isDesktopCollapsed: boolean;
  isOverlayOpen: boolean;
  isGroupInfoOpen: boolean;
}): DetailsPanelPresentation {
  if (canDock) {
    if (!isDesktopCollapsed || isGroupInfoOpen) {
      return {
        mode: "docked",
        showCollapsedRail: false,
        showBackdrop: false,
      };
    }
    return {
      mode: "collapsed",
      showCollapsedRail: true,
      showBackdrop: false,
    };
  }

  if (isOverlayOpen || isGroupInfoOpen) {
    return {
      mode: "overlay",
      showCollapsedRail: isMdUp,
      showBackdrop: true,
    };
  }

  return {
    mode: "collapsed",
    showCollapsedRail: isMdUp,
    showBackdrop: false,
  };
}
