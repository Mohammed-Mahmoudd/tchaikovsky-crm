export const CRM_BACK_STATE_KEY = "__crmMobileBack";

export interface CrmBackHistoryMarker {
  sid: string;
  seq: number;
  id: string;
}

export interface BackStackHistoryAdapter {
  getState: () => unknown;
  getHref: () => string;
  pushState: (state: unknown, title: string, url: string) => void;
  replaceState?: (state: unknown, title: string, url: string) => void;
  go: (delta: number) => void;
  addPopStateListener: (listener: (state: unknown) => void) => () => void;
  scheduleFlush: (fn: () => void) => void;
  now?: () => number;
}

interface BackLayerEntry {
  token: symbol;
  seq: number;
  id: string;
  href: string;
  onBack: () => void;
  closedByPopState: boolean;
}

export interface UnregisterOptions {
  skipHistoryBack?: boolean;
}

export function readCrmBackMarker(state: unknown): CrmBackHistoryMarker | null {
  if (!state || typeof state !== "object") return null;
  const record = state as Record<string, unknown>;
  const raw = record[CRM_BACK_STATE_KEY];
  if (!raw || typeof raw !== "object") return null;
  const marker = raw as Record<string, unknown>;
  if (
    typeof marker.sid !== "string" ||
    typeof marker.seq !== "number" ||
    !Number.isFinite(marker.seq) ||
    typeof marker.id !== "string"
  ) {
    return null;
  }
  return {
    sid: marker.sid,
    seq: marker.seq,
    id: marker.id,
  };
}

function createSessionId(): string {
  return `crm-back-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Pure, testable LIFO back-navigation stack backed by History API.
 * Preserves existing Next.js App Router history state fields (__NA, tree, etc.),
 * batches programmatic layer closes into a single history.go(-N), and never calls
 * history.go when a route navigation has already moved history forward.
 */
export class MobileBackStackController {
  private readonly adapter: BackStackHistoryAdapter;
  private readonly sessionId: string;
  private nextSeq = 0;
  private stack: BackLayerEntry[] = [];
  private liveHistorySeqs: number[] = [];
  private flushScheduled = false;
  private navigatingUntil = 0;
  private disposeListener: (() => void) | null = null;

  constructor(adapter: BackStackHistoryAdapter, sessionId?: string) {
    this.adapter = adapter;
    this.sessionId = sessionId || createSessionId();
    this.disposeListener = this.adapter.addPopStateListener((state) => {
      this.handlePopState(state);
    });
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getActiveLayerIds(): string[] {
    return this.stack.map((entry) => entry.id);
  }

  getDepth(): number {
    return this.stack.length;
  }

  /**
   * Call immediately before closing a layer to perform a Next.js route navigation
   * (for example, clicking a Link or calling router.push inside a modal or mobile drawer)
   * so the layer cleanup never issues a competing history.go(-N).
   */
  markNavigatingAway(durationMs = 400): void {
    const now = this.adapter.now ? this.adapter.now() : Date.now();
    this.navigatingUntil = Math.max(this.navigatingUntil, now + durationMs);
  }

  pushLayer(id: string, onBack: () => void): (options?: UnregisterOptions) => void {
    const seq = ++this.nextSeq;
    const token = Symbol(id);
    const currentState = this.adapter.getState();
    const baseState =
      currentState && typeof currentState === "object"
        ? { ...(currentState as Record<string, unknown>) }
        : {};
    const href = this.adapter.getHref();

    // If history moved to an external route since our last live entry, reset tracked history tail.
    const currentMarker = readCrmBackMarker(currentState);
    if (!currentMarker || currentMarker.sid !== this.sessionId) {
      this.liveHistorySeqs = [];
    } else {
      this.liveHistorySeqs = this.liveHistorySeqs.filter((s) => s <= currentMarker.seq);
    }

    const marker: CrmBackHistoryMarker = {
      sid: this.sessionId,
      seq,
      id,
    };

    const nextState = {
      ...baseState,
      [CRM_BACK_STATE_KEY]: marker,
    };

    // If the current history entry is a single dead tail from a layer closed
    // programmatically in the same commit (e.g. closing an overlay while opening
    // a drill-down return layer), replace it in-place so no dead history entry
    // is left behind for future Back presses.
    const activeSeqs = new Set(this.stack.map((item) => item.seq));
    const tailSeq =
      this.liveHistorySeqs.length > 0
        ? this.liveHistorySeqs[this.liveHistorySeqs.length - 1]
        : null;
    const prevSeq =
      this.liveHistorySeqs.length > 1
        ? this.liveHistorySeqs[this.liveHistorySeqs.length - 2]
        : null;
    const replaceState = this.adapter.replaceState;
    const canReplaceSingleDeadTail =
      typeof replaceState === "function" &&
      currentMarker !== null &&
      currentMarker.sid === this.sessionId &&
      tailSeq !== null &&
      currentMarker.seq === tailSeq &&
      !activeSeqs.has(tailSeq) &&
      (prevSeq === null || activeSeqs.has(prevSeq));

    if (canReplaceSingleDeadTail && replaceState) {
      replaceState(nextState, "", href);
      this.liveHistorySeqs[this.liveHistorySeqs.length - 1] = seq;
    } else {
      this.adapter.pushState(nextState, "", href);
      this.liveHistorySeqs.push(seq);
    }

    const entry: BackLayerEntry = {
      token,
      seq,
      id,
      href,
      onBack,
      closedByPopState: false,
    };

    this.stack.push(entry);

    let unregistered = false;
    return (options?: UnregisterOptions) => {
      if (unregistered) return;
      unregistered = true;

      const idx = this.stack.findIndex((item) => item.token === token);
      if (idx !== -1) {
        this.stack.splice(idx, 1);
      }

      if (entry.closedByPopState) {
        return;
      }

      const now = this.adapter.now ? this.adapter.now() : Date.now();
      if (options?.skipHistoryBack || now < this.navigatingUntil) {
        this.liveHistorySeqs = this.liveHistorySeqs.filter((s) => s !== seq);
        return;
      }

      this.scheduleFlush();
    };
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    this.adapter.scheduleFlush(() => {
      this.flushScheduled = false;
      this.flushProgrammaticBacks();
    });
  }

  private flushProgrammaticBacks(): void {
    const now = this.adapter.now ? this.adapter.now() : Date.now();
    if (now < this.navigatingUntil) {
      this.liveHistorySeqs = [];
      return;
    }

    if (this.liveHistorySeqs.length === 0) return;

    const currentMarker = readCrmBackMarker(this.adapter.getState());
    const expectedTailSeq = this.liveHistorySeqs[this.liveHistorySeqs.length - 1];

    // If Next.js or the browser already moved history elsewhere, do not touch history.
    if (
      !currentMarker ||
      currentMarker.sid !== this.sessionId ||
      currentMarker.seq !== expectedTailSeq
    ) {
      this.liveHistorySeqs = [];
      return;
    }

    const activeSeqs = new Set(this.stack.map((entry) => entry.seq));
    let delta = 0;

    while (this.liveHistorySeqs.length > 0) {
      const tailSeq = this.liveHistorySeqs[this.liveHistorySeqs.length - 1];
      if (activeSeqs.has(tailSeq)) {
        break;
      }
      this.liveHistorySeqs.pop();
      delta += 1;
    }

    if (delta > 0) {
      this.adapter.go(-delta);
    }
  }

  private handlePopState(eventState: unknown): void {
    const marker = readCrmBackMarker(eventState);
    const targetSeq =
      marker && marker.sid === this.sessionId ? marker.seq : 0;

    this.liveHistorySeqs = this.liveHistorySeqs.filter((seq) => seq <= targetSeq);

    const toClose: BackLayerEntry[] = [];
    for (let i = this.stack.length - 1; i >= 0; i -= 1) {
      if (this.stack[i].seq > targetSeq) {
        const [removed] = this.stack.splice(i, 1);
        removed.closedByPopState = true;
        toClose.push(removed);
      }
    }

    // Close top-most layer first (LIFO).
    for (const entry of toClose) {
      entry.onBack();
    }
  }

  dispose(): void {
    if (this.disposeListener) {
      this.disposeListener();
      this.disposeListener = null;
    }
    this.stack = [];
    this.liveHistorySeqs = [];
  }
}

let browserSingleton: MobileBackStackController | null = null;

function createBrowserAdapter(): BackStackHistoryAdapter {
  return {
    getState: () => window.history.state,
    getHref: () => window.location.href,
    pushState: (state, title, url) => {
      window.history.pushState(state, title, url);
    },
    replaceState: (state, title, url) => {
      window.history.replaceState(state, title, url);
    },
    go: (delta) => {
      window.history.go(delta);
    },
    addPopStateListener: (listener) => {
      const handler = (event: PopStateEvent) => {
        listener(event.state);
      };
      window.addEventListener("popstate", handler);
      return () => {
        window.removeEventListener("popstate", handler);
      };
    },
    scheduleFlush: (fn) => {
      queueMicrotask(fn);
    },
  };
}

export function getMobileBackStack(): MobileBackStackController | null {
  if (typeof window === "undefined") return null;
  if (!browserSingleton) {
    browserSingleton = new MobileBackStackController(createBrowserAdapter());
  }
  return browserSingleton;
}

export function markMobileBackNavigating(durationMs = 400): void {
  const controller = getMobileBackStack();
  controller?.markNavigatingAway(durationMs);
}

