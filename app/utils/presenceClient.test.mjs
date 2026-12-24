import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Resolve extensionless TypeScript sibling imports (used by Next.js bundler) under Node's test runner.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("./") && !/\.[a-z]+$/i.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {}
    }
    return nextResolve(specifier, context);
  },
});

const {
  DIRECT_API_BASE,
  PROXY_API_BASE,
  isDirectApiBlocked,
  resetApiBaseState,
} = await import("./apiBase.ts");
const {
  postPresenceHeartbeat,
  resetPresenceClientSupportState,
} = await import("./presenceClient.ts");

describe("presenceClient", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetApiBaseState();
    resetPresenceClientSupportState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("sends presence heartbeats directly to DIRECT_API_BASE without hitting Vercel /api proxy", async () => {
    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    };

    const ok = await postPresenceHeartbeat({
      token: "test-jwt",
      event: "ping",
      screen: "/",
      isVisible: true,
      isActive: true,
      idleMs: 1200,
    });

    assert.equal(ok, true);
    assert.deepEqual(calls, [`${DIRECT_API_BASE}/presence/heartbeat`]);
    assert.equal(isDirectApiBlocked(), false);
  });

  it("falls back to /api/presence/heartbeat on direct network error and remembers direct block", async () => {
    const calls = [];
    globalThis.fetch = async (url) => {
      const target = String(url);
      calls.push(target);
      if (target.startsWith(DIRECT_API_BASE)) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    };

    const ok = await postPresenceHeartbeat({
      token: "test-jwt",
      event: "open",
      screen: "/pipeline",
      isVisible: true,
      isActive: true,
      idleMs: 0,
    });

    assert.equal(ok, true);
    assert.deepEqual(calls, [
      `${DIRECT_API_BASE}/presence/heartbeat`,
      `${PROXY_API_BASE}/presence/heartbeat`,
    ]);
    assert.equal(isDirectApiBlocked(), true);
  });
});
