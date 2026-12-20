import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  DIRECT_API_BASE,
  PROXY_API_BASE,
  fetchWithApiFallback,
  getFallbackApiBase,
  getPreferredApiBase,
  getSseStreamBase,
  resetApiBaseState,
} from "./apiBase.ts";

describe("apiBase", () => {
  beforeEach(() => {
    resetApiBaseState();
  });

  it("prefers same-origin /api proxy by default, keeps SSE direct, and falls back to direct origin on network error", async () => {
    assert.equal(getPreferredApiBase(), PROXY_API_BASE);
    assert.equal(getFallbackApiBase(), DIRECT_API_BASE);
    assert.equal(getSseStreamBase(), DIRECT_API_BASE);

    const calls = [];
    const res = await fetchWithApiFallback(async (url) => {
      calls.push(url);
      if (url.startsWith(PROXY_API_BASE)) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }, "/messages?slim=1");

    assert.equal(res?.status, 200);
    assert.deepEqual(calls, [
      `${PROXY_API_BASE}/messages?slim=1`,
      `${DIRECT_API_BASE}/messages?slim=1`,
    ]);
    // After network block on proxy origin, subsequent calls go directly to backend
    assert.equal(getPreferredApiBase(), DIRECT_API_BASE);
    assert.equal(getSseStreamBase(), DIRECT_API_BASE);
  });

  it("never retries 401 or 403 auth responses on fallback", async () => {
    const calls = [];
    const res = await fetchWithApiFallback(async (url) => {
      calls.push(url);
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    }, "/messages?slim=1");

    assert.equal(res?.status, 401);
    assert.equal(calls.length, 1);
  });
});

