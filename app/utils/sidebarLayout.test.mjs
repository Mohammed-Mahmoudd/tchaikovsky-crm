import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearAllCrmClientCaches } from "./crmCache.ts";
import { isOperationRole } from "./roles.ts";
import {
  DETAILS_SIDEBAR_STORAGE_KEY,
  NAV_SIDEBAR_STORAGE_KEY,
  canDockDetailsSidebar,
  getDefaultDetailsSidebarCollapsed,
  getDefaultNavSidebarCollapsed,
  getSidebarPreferenceScope,
  readStoredPanelState,
  resolveDetailsPanelPresentation,
  resolveDetailsSidebarCollapsed,
  resolveNavSidebarCollapsed,
  writeStoredPanelState,
} from "./sidebarLayout.ts";

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

describe("sidebarLayout", () => {
  it("defaults both navigation and details sidebars to collapsed for Operation and expanded for all other roles", () => {
    for (const opRole of ["operation", "operations", "ops", "Operation Team"]) {
      const isOp = isOperationRole(opRole);
      assert.equal(isOp, true);
      assert.equal(getDefaultNavSidebarCollapsed(isOp), true);
      assert.equal(getDefaultDetailsSidebarCollapsed(isOp), true);
      assert.equal(resolveNavSidebarCollapsed({ isOperation: isOp, storedState: null }), true);
      assert.equal(resolveDetailsSidebarCollapsed({ isOperation: isOp, storedState: null }), true);
    }

    for (const otherRole of [
      "chairman",
      "enrollment_director",
      "admission_officer",
      "admission_advanced",
      "finance",
      "marketing",
    ]) {
      const isOp = isOperationRole(otherRole);
      assert.equal(isOp, false);
      assert.equal(getDefaultNavSidebarCollapsed(isOp), false);
      assert.equal(getDefaultDetailsSidebarCollapsed(isOp), false);
      assert.equal(resolveNavSidebarCollapsed({ isOperation: isOp, storedState: null }), false);
      assert.equal(resolveDetailsSidebarCollapsed({ isOperation: isOp, storedState: null }), false);
    }
  });

  it("persists expanded/collapsed choices per user scope across reopenings without cross-account bleed", () => {
    const storage = createMemoryStorage();
    const manalScope = getSidebarPreferenceScope({
      id: "user-manal",
      email: "manal@school.test",
      role: "operation",
    });
    const chairmanScope = getSidebarPreferenceScope({
      id: "user-chair",
      email: "chair@school.test",
      role: "chairman",
    });

    assert.equal(manalScope, "id:user-manal");
    assert.equal(chairmanScope, "id:user-chair");

    // Operation user expands nav and details -> persisted
    assert.equal(writeStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, manalScope, "expanded"), true);
    assert.equal(writeStoredPanelState(storage, DETAILS_SIDEBAR_STORAGE_KEY, manalScope, "expanded"), true);

    assert.equal(
      resolveNavSidebarCollapsed({
        isOperation: isOperationRole("operation"),
        storedState: readStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, manalScope),
      }),
      false
    );
    assert.equal(
      resolveDetailsSidebarCollapsed({
        isOperation: isOperationRole("operation"),
        storedState: readStoredPanelState(storage, DETAILS_SIDEBAR_STORAGE_KEY, manalScope),
      }),
      false
    );

    // Chairman on the same browser keeps their own independent default (expanded) and preference
    assert.equal(readStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, chairmanScope), null);
    assert.equal(writeStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, chairmanScope, "collapsed"), true);
    assert.equal(
      resolveNavSidebarCollapsed({
        isOperation: isOperationRole("chairman"),
        storedState: readStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, chairmanScope),
      }),
      true
    );
    // Manal's saved preference stays untouched
    assert.equal(readStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, manalScope), "expanded");
  });

  it("handles missing, malformed, or throwing storage safely", () => {
    const storage = createMemoryStorage();
    storage.setItem(NAV_SIDEBAR_STORAGE_KEY, "{not-valid-json");
    assert.equal(readStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, "id:1"), null);

    const throwingStorage = {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
    assert.equal(readStoredPanelState(throwingStorage, NAV_SIDEBAR_STORAGE_KEY, "id:1"), null);
    assert.equal(writeStoredPanelState(throwingStorage, NAV_SIDEBAR_STORAGE_KEY, "id:1", "expanded"), false);
  });

  it("preserves sidebar layout preferences when CRM data caches are cleared on logout", () => {
    const storage = createMemoryStorage();
    const scope = getSidebarPreferenceScope({ id: "op-1", role: "operation" });
    writeStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, scope, "expanded");
    writeStoredPanelState(storage, DETAILS_SIDEBAR_STORAGE_KEY, scope, "expanded");
    storage.setItem("crm_conversations_cache_v3", "cached");

    clearAllCrmClientCaches({
      localStorage: storage,
      sessionStorage: createMemoryStorage(),
      deleteDatabase: null,
    });

    assert.equal(storage.getItem("crm_conversations_cache_v3"), null);
    assert.equal(readStoredPanelState(storage, NAV_SIDEBAR_STORAGE_KEY, scope), "expanded");
    assert.equal(readStoredPanelState(storage, DETAILS_SIDEBAR_STORAGE_KEY, scope), "expanded");
  });

  it("prevents chat crowding by docking details only when viewport + nav width leave room", () => {
    // xl+ (>= 1280px): always room to dock
    assert.equal(canDockDetailsSidebar({ isLgUp: true, isXlUp: true, isNavCollapsed: false }), true);
    assert.equal(canDockDetailsSidebar({ isLgUp: true, isXlUp: true, isNavCollapsed: true }), true);

    // lg (1024px-1279px): dock only when left nav is collapsed to its slim rail
    assert.equal(canDockDetailsSidebar({ isLgUp: true, isXlUp: false, isNavCollapsed: true }), true);
    assert.equal(canDockDetailsSidebar({ isLgUp: true, isXlUp: false, isNavCollapsed: false }), false);

    // < lg (< 1024px): never dock
    assert.equal(canDockDetailsSidebar({ isLgUp: false, isXlUp: false, isNavCollapsed: true }), false);
    assert.equal(canDockDetailsSidebar({ isLgUp: false, isXlUp: false, isNavCollapsed: false }), false);
  });

  it("computes right details rail, docked panel, and overlay presentation accurately across breakpoints", () => {
    // Docked mode, collapsed (Operation default at 1024px with collapsed nav, or 1280px+)
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: true,
        canDock: true,
        isDesktopCollapsed: true,
        isOverlayOpen: false,
        isGroupInfoOpen: false,
      }),
      { mode: "collapsed", showCollapsedRail: true, showBackdrop: false }
    );

    // Docked mode, expanded
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: true,
        canDock: true,
        isDesktopCollapsed: false,
        isOverlayOpen: false,
        isGroupInfoOpen: false,
      }),
      { mode: "docked", showCollapsedRail: false, showBackdrop: false }
    );

    // Docked mode, collapsed preference but Group Info clicked -> docks Group Info cleanly
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: true,
        canDock: true,
        isDesktopCollapsed: true,
        isOverlayOpen: false,
        isGroupInfoOpen: true,
      }),
      { mode: "docked", showCollapsedRail: false, showBackdrop: false }
    );

    // 1024px with expanded left nav (cannot dock): stays collapsed with slim rail
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: true,
        canDock: false,
        isDesktopCollapsed: false,
        isOverlayOpen: false,
        isGroupInfoOpen: false,
      }),
      { mode: "collapsed", showCollapsedRail: true, showBackdrop: false }
    );

    // 1024px with expanded left nav, user opens details -> overlay drawer + rail stays in-flow (zero jump)
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: true,
        canDock: false,
        isDesktopCollapsed: false,
        isOverlayOpen: true,
        isGroupInfoOpen: false,
      }),
      { mode: "overlay", showCollapsedRail: true, showBackdrop: true }
    );

    // Phone (< 768px): never renders desktop edge rail
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: false,
        canDock: false,
        isDesktopCollapsed: false,
        isOverlayOpen: false,
        isGroupInfoOpen: false,
      }),
      { mode: "collapsed", showCollapsedRail: false, showBackdrop: false }
    );
    assert.deepEqual(
      resolveDetailsPanelPresentation({
        isMdUp: false,
        canDock: false,
        isDesktopCollapsed: false,
        isOverlayOpen: true,
        isGroupInfoOpen: false,
      }),
      { mode: "overlay", showCollapsedRail: false, showBackdrop: true }
    );
  });
});
