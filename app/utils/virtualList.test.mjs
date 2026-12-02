import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeVirtualWindow,
  estimateInboxCardHeight,
} from "./virtualList.ts";

describe("virtualList", () => {
  it("handles empty lists cleanly", () => {
    const win = computeVirtualWindow({
      count: 0,
      getItemHeight: () => 80,
      scrollTop: 0,
      viewportHeight: 600,
    });
    assert.deepEqual(win, {
      startIndex: 0,
      endIndex: -1,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    });
  });

  it("renders all items directly when count is at or below bypassThreshold", () => {
    const win = computeVirtualWindow({
      count: 25,
      getItemHeight: (i) => (i % 2 === 0 ? 78 : 98),
      scrollTop: 200,
      viewportHeight: 600,
      bypassThreshold: 40,
    });
    assert.equal(win.startIndex, 0);
    assert.equal(win.endIndex, 24);
    assert.equal(win.topSpacer, 0);
    assert.equal(win.bottomSpacer, 0);
  });

  it("computes accurate visible slices and top/bottom spacers for large variable-height lists", () => {
    const heights = Array.from({ length: 1000 }, (_, i) =>
      estimateInboxCardHeight(i % 3 === 0)
    );
    const totalExpected = heights.reduce((sum, h) => sum + h, 0);

    const topWin = computeVirtualWindow({
      count: heights.length,
      getItemHeight: (i) => heights[i],
      scrollTop: 0,
      viewportHeight: 640,
      overscan: 6,
    });
    assert.equal(topWin.startIndex, 0);
    assert.equal(topWin.topSpacer, 0);
    assert.ok(topWin.endIndex < 25, "should only mount top viewport + overscan");
    assert.equal(topWin.totalHeight, totalExpected);

    const midWin = computeVirtualWindow({
      count: heights.length,
      getItemHeight: (i) => heights[i],
      scrollTop: 40_000,
      viewportHeight: 640,
      overscan: 6,
    });
    assert.ok(midWin.startIndex > 400);
    assert.ok(midWin.endIndex - midWin.startIndex < 30);
    let renderedHeight = 0;
    for (let i = midWin.startIndex; i <= midWin.endIndex; i += 1) {
      renderedHeight += heights[i];
    }
    assert.equal(
      midWin.topSpacer + renderedHeight + midWin.bottomSpacer,
      totalExpected
    );

    const bottomWin = computeVirtualWindow({
      count: heights.length,
      getItemHeight: (i) => heights[i],
      scrollTop: totalExpected,
      viewportHeight: 640,
      overscan: 6,
    });
    assert.equal(bottomWin.endIndex, 999);
    assert.equal(bottomWin.bottomSpacer, 0);
  });
});

