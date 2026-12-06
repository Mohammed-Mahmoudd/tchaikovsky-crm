import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_BACK_STATE_KEY,
  MobileBackStackController,
  readCrmBackMarker,
} from "./mobileBackStack.ts";

function createFakeBrowser(initialHref = "https://crm.example.com/") {
  let entries = [
    {
      href: initialHref,
      state: { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["root"] },
    },
  ];
  let index = 0;
  const listeners = new Set();
  const microtasks = [];
  let nowMs = 1000;

  const adapter = {
    getState: () => entries[index]?.state ?? null,
    getHref: () => entries[index]?.href ?? initialHref,
    pushState: (state, _title, url) => {
      entries = entries.slice(0, index + 1);
      entries.push({ href: url, state });
      index = entries.length - 1;
    },
    go: (delta) => {
      const nextIndex = Math.max(0, Math.min(entries.length - 1, index + delta));
      if (nextIndex === index) return;
      index = nextIndex;
      const state = entries[index].state;
      for (const listener of listeners) {
        listener(state);
      }
    },
    addPopStateListener: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    scheduleFlush: (fn) => {
      microtasks.push(fn);
    },
    now: () => nowMs,
  };

  return {
    adapter,
    flushMicrotasks: () => {
      while (microtasks.length > 0) {
        const fn = microtasks.shift();
        fn();
      }
    },
    navigateExternalPush: (href, state = { __NA: true }) => {
      entries = entries.slice(0, index + 1);
      entries.push({ href, state });
      index = entries.length - 1;
    },
    navigateExternalReplace: (href, state = { __NA: true }) => {
      entries[index] = { href, state };
    },
    pressBack: () => adapter.go(-1),
    pressForward: () => adapter.go(1),
    advanceTime: (ms) => {
      nowMs += ms;
    },
    getIndex: () => index,
    getLength: () => entries.length,
    getCurrentEntry: () => entries[index],
  };
}

test("mobileBackStack: LIFO hardware back closes nested layers one by one without losing Next.js state", () => {
  const browser = createFakeBrowser("https://crm.example.com/");
  const controller = new MobileBackStackController(browser.adapter, "sess-1");
  const closed = [];

  controller.pushLayer("inbox-chat", () => closed.push("inbox-chat"));
  controller.pushLayer("inbox-details", () => closed.push("inbox-details"));
  controller.pushLayer("audition-modal", () => closed.push("audition-modal"));

  assert.equal(browser.getLength(), 4);
  assert.equal(browser.getCurrentEntry().state.__NA, true);
  assert.equal(readCrmBackMarker(browser.getCurrentEntry().state)?.id, "audition-modal");

  browser.pressBack();
  assert.deepEqual(closed, ["audition-modal"]);
  assert.deepEqual(controller.getActiveLayerIds(), ["inbox-chat", "inbox-details"]);

  browser.pressBack();
  assert.deepEqual(closed, ["audition-modal", "inbox-details"]);
  assert.deepEqual(controller.getActiveLayerIds(), ["inbox-chat"]);

  browser.pressBack();
  assert.deepEqual(closed, ["audition-modal", "inbox-details", "inbox-chat"]);
  assert.deepEqual(controller.getActiveLayerIds(), []);
  assert.equal(browser.getIndex(), 0);
  assert.equal(browser.getCurrentEntry().state[CRM_BACK_STATE_KEY], undefined);
});

test("mobileBackStack: programmatic close pops history cleanly without closing parent layer", () => {
  const browser = createFakeBrowser("https://crm.example.com/");
  const controller = new MobileBackStackController(browser.adapter, "sess-2");
  const closed = [];

  controller.pushLayer("inbox-chat", () => closed.push("inbox-chat"));
  const closeDetails = controller.pushLayer("inbox-details", () =>
    closed.push("inbox-details")
  );

  // User taps in-app X button on Details
  closeDetails();
  browser.flushMicrotasks();

  assert.deepEqual(closed, []);
  assert.deepEqual(controller.getActiveLayerIds(), ["inbox-chat"]);
  assert.equal(browser.getIndex(), 1);
  assert.equal(readCrmBackMarker(browser.getCurrentEntry().state)?.id, "inbox-chat");

  // Single phone Back press now immediately returns to list
  browser.pressBack();
  assert.deepEqual(closed, ["inbox-chat"]);
  assert.equal(browser.getIndex(), 0);
});

test("mobileBackStack: closing multiple nested layers in one tick batches into a single history.go(-2)", () => {
  const browser = createFakeBrowser("https://crm.example.com/pipeline");
  let goCalls = 0;
  const origGo = browser.adapter.go;
  browser.adapter.go = (delta) => {
    goCalls += 1;
    origGo(delta);
  };

  const controller = new MobileBackStackController(browser.adapter, "sess-3");
  const closed = [];

  const closePanel = controller.pushLayer("pipeline-panel", () =>
    closed.push("pipeline-panel")
  );
  const closeChat = controller.pushLayer("pipeline-chat", () =>
    closed.push("pipeline-chat")
  );

  // Close in either order (parent first, then child) in same React commit
  closePanel();
  closeChat();
  browser.flushMicrotasks();

  assert.equal(goCalls, 1);
  assert.equal(browser.getIndex(), 0);
  assert.deepEqual(closed, []);
  assert.equal(controller.getDepth(), 0);
});

test("mobileBackStack: navigating to another Next.js route while a layer is open NEVER calls history.go", () => {
  const browser = createFakeBrowser("https://crm.example.com/pipeline");
  const controller = new MobileBackStackController(browser.adapter, "sess-4");

  const unregisterPanel = controller.pushLayer("pipeline-panel", () => {
    throw new Error("should not call onBack on forward route navigation");
  });

  // Next.js pushes /auditions before unmounting /pipeline
  browser.navigateExternalPush("https://crm.example.com/auditions");
  unregisterPanel();
  browser.flushMicrotasks();

  assert.equal(browser.getCurrentEntry().href, "https://crm.example.com/auditions");
  assert.equal(controller.getDepth(), 0);
});

test("mobileBackStack: markNavigatingAway prevents competing history.go when Link replace closes drawer before Next.js commits", () => {
  const browser = createFakeBrowser("https://crm.example.com/");
  const controller = new MobileBackStackController(browser.adapter, "sess-5");

  const closeDrawer = controller.pushLayer("mobile-nav-drawer", () => {});
  assert.equal(browser.getIndex(), 1);

  // User taps <Link href="/pipeline" replace> inside open drawer:
  // onClick closes drawer before Next.js async replaceState finishes.
  controller.markNavigatingAway(400);
  closeDrawer();
  browser.flushMicrotasks();

  // History was NOT popped back to index 0; Next.js replaces index 1 cleanly!
  assert.equal(browser.getIndex(), 1);
  browser.navigateExternalReplace("https://crm.example.com/pipeline");
  assert.equal(browser.getCurrentEntry().href, "https://crm.example.com/pipeline");
  assert.equal(browser.getLength(), 2);

  // One phone Back from /pipeline goes directly to /
  browser.pressBack();
  assert.equal(browser.getCurrentEntry().href, "https://crm.example.com/");
  assert.equal(browser.getIndex(), 0);
});

test("mobileBackStack: browser Forward press after closing layer does not crash or reopen stale callbacks", () => {
  const browser = createFakeBrowser("https://crm.example.com/");
  const controller = new MobileBackStackController(browser.adapter, "sess-6");
  let backCount = 0;

  controller.pushLayer("modal", () => {
    backCount += 1;
  });

  browser.pressBack();
  assert.equal(backCount, 1);

  browser.pressForward();
  assert.equal(backCount, 1);
  assert.equal(controller.getDepth(), 0);
});

