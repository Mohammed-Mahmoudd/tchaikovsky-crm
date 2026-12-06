import test from "node:test";
import assert from "node:assert/strict";
import {
  computeMobileKeyboardViewport,
  shouldAutoFocusChatComposer,
} from "./mobileViewport.ts";

test("mobileViewport: resting mobile viewport reports keyboard closed", () => {
  const state = computeMobileKeyboardViewport(
    {
      visualHeight: 844,
      visualOffsetTop: 0,
      visualWidth: 390,
      layoutInnerHeight: 844,
    },
    null
  );

  assert.equal(state.isKeyboardOpen, false);
  assert.equal(state.keyboardInset, 0);
  assert.equal(state.viewportHeight, 844);
  assert.equal(state.offsetTop, 0);
});

test("mobileViewport: detects iOS Safari keyboard open with scrolled visualOffsetTop", () => {
  const initial = computeMobileKeyboardViewport(
    {
      visualHeight: 844,
      visualOffsetTop: 0,
      visualWidth: 390,
      layoutInnerHeight: 844,
    },
    null
  );

  const withKeyboard = computeMobileKeyboardViewport(
    {
      visualHeight: 508,
      visualOffsetTop: 336,
      visualWidth: 390,
      layoutInnerHeight: 844,
    },
    initial.nextBaseline
  );

  assert.equal(withKeyboard.isKeyboardOpen, true);
  assert.equal(withKeyboard.keyboardInset, 336);
  assert.equal(withKeyboard.viewportHeight, 508);
  assert.equal(withKeyboard.offsetTop, 336);
});

test("mobileViewport: detects Android resizes-content keyboard open even when layoutInnerHeight shrinks too", () => {
  const initial = computeMobileKeyboardViewport(
    {
      visualHeight: 800,
      visualOffsetTop: 0,
      visualWidth: 360,
      layoutInnerHeight: 800,
    },
    null
  );

  const withKeyboard = computeMobileKeyboardViewport(
    {
      visualHeight: 460,
      visualOffsetTop: 0,
      visualWidth: 360,
      layoutInnerHeight: 460,
    },
    initial.nextBaseline
  );

  assert.equal(withKeyboard.isKeyboardOpen, true);
  assert.equal(withKeyboard.keyboardInset, 340);
  assert.equal(withKeyboard.viewportHeight, 460);
  assert.equal(withKeyboard.offsetTop, 0);
});

test("mobileViewport: ignores small Safari address bar transitions (< 100px)", () => {
  const initial = computeMobileKeyboardViewport(
    {
      visualHeight: 740,
      visualOffsetTop: 0,
      visualWidth: 390,
      layoutInnerHeight: 740,
    },
    null
  );

  const addressBarExpanded = computeMobileKeyboardViewport(
    {
      visualHeight: 684,
      visualOffsetTop: 0,
      visualWidth: 390,
      layoutInnerHeight: 684,
    },
    initial.nextBaseline
  );

  assert.equal(addressBarExpanded.isKeyboardOpen, false);
  assert.equal(addressBarExpanded.keyboardInset, 56);
});

test("mobileViewport: resets baseline cleanly on device rotation", () => {
  const portrait = computeMobileKeyboardViewport(
    {
      visualHeight: 844,
      visualOffsetTop: 0,
      visualWidth: 390,
      layoutInnerHeight: 844,
    },
    null
  );

  const landscape = computeMobileKeyboardViewport(
    {
      visualHeight: 390,
      visualOffsetTop: 0,
      visualWidth: 844,
      layoutInnerHeight: 390,
    },
    portrait.nextBaseline
  );

  assert.equal(landscape.isKeyboardOpen, false);
  assert.equal(landscape.keyboardInset, 0);
  assert.equal(landscape.nextBaseline.maxHeight, 390);
});

test("mobileViewport: disables chat composer auto-focus on mobile phones (portrait, landscape, and desktop-site mode) while keeping desktop enabled", () => {
  // Portrait phone
  assert.equal(
    shouldAutoFocusChatComposer({ innerWidth: 390, isCoarseTouchOnly: true }),
    false
  );
  // Narrow viewport regardless of pointer
  assert.equal(
    shouldAutoFocusChatComposer({ innerWidth: 640, isCoarseTouchOnly: false }),
    false
  );
  // Landscape phone (>= 768px wide, touch-only coarse pointer)
  assert.equal(
    shouldAutoFocusChatComposer({ innerWidth: 844, isCoarseTouchOnly: true }),
    false
  );
  // Mobile browser with "Desktop site" enabled (980px wide, touch-only coarse pointer)
  assert.equal(
    shouldAutoFocusChatComposer({ innerWidth: 980, isCoarseTouchOnly: true }),
    false
  );
  // Standard desktop / laptop (including touchscreen laptops with fine primary pointer)
  assert.equal(
    shouldAutoFocusChatComposer({ innerWidth: 1280, isCoarseTouchOnly: false }),
    true
  );
  // Desktop split-pane at exact md breakpoint
  assert.equal(
    shouldAutoFocusChatComposer({ innerWidth: 768, isCoarseTouchOnly: false }),
    true
  );
});

