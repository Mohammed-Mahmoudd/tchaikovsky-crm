export interface VirtualWindowInput {
  count: number;
  getItemHeight: (index: number) => number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
  bypassThreshold?: number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number;
  topSpacer: number;
  bottomSpacer: number;
  totalHeight: number;
}

export const DEFAULT_VIRTUAL_OVERSCAN = 8;
export const DEFAULT_VIRTUAL_BYPASS_THRESHOLD = 40;
export const INBOX_CARD_BASE_HEIGHT_PX = 78;
export const INBOX_CARD_WITH_LABELS_HEIGHT_PX = 98;

/**
 * Estimates an Inbox conversation card's rendered height before DOM measurement.
 */
export function estimateInboxCardHeight(hasLabels: boolean): number {
  return hasLabels ? INBOX_CARD_WITH_LABELS_HEIGHT_PX : INBOX_CARD_BASE_HEIGHT_PX;
}

/**
 * Computes the visible item index range plus top/bottom spacer heights for a
 * variable-height virtualized list rendered in normal document flow.
 *
 * Rendering visible rows inside normal flow between top/bottom spacers guarantees
 * variable-height rows (wrapped labels, draft previews, 200% zoom) can never overlap.
 */
export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowResult {
  const {
    count,
    getItemHeight,
    scrollTop,
    viewportHeight,
    overscan = DEFAULT_VIRTUAL_OVERSCAN,
    bypassThreshold = DEFAULT_VIRTUAL_BYPASS_THRESHOLD,
  } = input;

  if (count <= 0) {
    return {
      startIndex: 0,
      endIndex: -1,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    };
  }

  if (count <= bypassThreshold) {
    let totalHeight = 0;
    for (let i = 0; i < count; i += 1) {
      totalHeight += Math.max(1, getItemHeight(i));
    }
    return {
      startIndex: 0,
      endIndex: count - 1,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight,
    };
  }

  const safeScrollTop = Math.max(0, scrollTop);
  const safeViewportHeight = Math.max(320, viewportHeight);
  const viewportBottom = safeScrollTop + safeViewportHeight;

  // Build prefix sums: offsets[i] = top offset of item i, offsets[count] = totalHeight
  const offsets = new Float64Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    offsets[i + 1] = offsets[i] + Math.max(1, getItemHeight(i));
  }
  const totalHeight = offsets[count];

  // Binary search first item whose bottom edge > safeScrollTop
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid + 1] <= safeScrollTop) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const visibleStart = lo;

  // Binary search last item whose top edge < viewportBottom
  lo = visibleStart;
  hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (offsets[mid] < viewportBottom) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const visibleEnd = lo;

  const startIndex = Math.max(0, visibleStart - overscan);
  const endIndex = Math.min(count - 1, visibleEnd + overscan);
  const topSpacer = offsets[startIndex];
  const bottomSpacer = Math.max(0, totalHeight - offsets[endIndex + 1]);

  return {
    startIndex,
    endIndex,
    topSpacer,
    bottomSpacer,
    totalHeight,
  };
}

