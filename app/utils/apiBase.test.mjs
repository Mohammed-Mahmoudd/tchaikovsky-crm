import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  DIRECT_API_BASE,
  PROXY_API_BASE,
  fetchWithApiFallback,
  getFallbackApiBase,
  getPreferredApiBase,
  getSseStreamBase,
  isDirectApiBlocked,
  markDirectApiBlocked,
  resetApiBaseState,
  resolveDirectApiUrl,
  resolveDirectMediaUrl,
  toProxyApiFallbackUrl,
} from "./apiBase.ts";

describe("apiBase", () => {
  beforeEach(() => {
    resetApiBaseState();
  });

  it("prefers direct backend origin by default, keeps SSE direct, and falls back to /api on network error", async () => {
    assert.equal(getPreferredApiBase(), DIRECT_API_BASE);
    assert.equal(getFallbackApiBase(), PROXY_API_BASE);
    assert.equal(getSseStreamBase(), DIRECT_API_BASE);
    assert.equal(isDirectApiBlocked(), false);

    const calls = [];
    const res = await fetchWithApiFallback(async (url, init) => {
      calls.push({ url, directOrigin: init?.directOrigin });
      if (url.startsWith(DIRECT_API_BASE)) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }, "/messages?slim=1");

    assert.equal(res?.status, 200);
    assert.deepEqual(calls, [
      { url: `${DIRECT_API_BASE}/messages?slim=1`, directOrigin: undefined },
      { url: `${PROXY_API_BASE}/messages?slim=1`, directOrigin: "proxy-only" },
    ]);
    // After network block on direct origin, subsequent calls stay on same-origin /api proxy
    assert.equal(isDirectApiBlocked(), true);
    assert.equal(getPreferredApiBase(), PROXY_API_BASE);
    assert.equal(getFallbackApiBase(), DIRECT_API_BASE);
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
    assert.equal(calls[0], `${DIRECT_API_BASE}/messages?slim=1`);
  });

  it("resolves relative /api and /crm-api paths to DIRECT_API_BASE unless direct is blocked", () => {
    assert.equal(
      resolveDirectApiUrl("/api/messages/upload"),
      `${DIRECT_API_BASE}/messages/upload`
    );
    assert.equal(
      resolveDirectApiUrl("/crm-api/claude/status?includePlatform=0"),
      `${DIRECT_API_BASE}/claude/status?includePlatform=0`
    );
    assert.equal(
      resolveDirectApiUrl("https://api.tchaikovskyschool.com/crm-api/health"),
      "https://api.tchaikovskyschool.com/crm-api/health"
    );
    assert.equal(resolveDirectApiUrl("/login"), "/login");
    assert.equal(resolveDirectApiUrl("/api-docs"), "/api-docs");

    markDirectApiBlocked();
    assert.equal(resolveDirectApiUrl("/api/messages/upload"), "/api/messages/upload");
    assert.equal(resolveDirectApiUrl("/crm-api/claude/status"), "/crm-api/claude/status");
  });

  it("maps DIRECT_API_BASE URLs back to same-origin /api fallback and ignores external hosts", () => {
    assert.equal(
      toProxyApiFallbackUrl(`${DIRECT_API_BASE}/messages/123?limit=80`),
      "/api/messages/123?limit=80"
    );
    assert.equal(toProxyApiFallbackUrl(DIRECT_API_BASE), "/api");
    assert.equal(toProxyApiFallbackUrl(`${DIRECT_API_BASE}-other/x`), null);
    assert.equal(toProxyApiFallbackUrl("/api/messages"), null);
    assert.equal(toProxyApiFallbackUrl("https://example.com/crm-api/messages"), null);
  });

  it("resolves relative CRM media URLs directly to VPS and preserves external/blob/data URLs", () => {
    assert.equal(
      resolveDirectMediaUrl("/api/messages/media/photo_1.jpg"),
      `${DIRECT_API_BASE}/messages/media/photo_1.jpg`
    );
    assert.equal(
      resolveDirectMediaUrl("/crm-api/messages/media/receipt.pdf?download=1&name=r.pdf"),
      `${DIRECT_API_BASE}/messages/media/receipt.pdf?download=1&name=r.pdf`
    );
    assert.equal(
      resolveDirectMediaUrl("https://cdn.fbsbx.com/photo.jpg"),
      "https://cdn.fbsbx.com/photo.jpg"
    );
    assert.equal(
      resolveDirectMediaUrl("blob:https://crm.tchaikovskyschool.com/abc"),
      "blob:https://crm.tchaikovskyschool.com/abc"
    );
    assert.equal(resolveDirectMediaUrl("data:image/png;base64,AAA"), "data:image/png;base64,AAA");
    assert.equal(resolveDirectMediaUrl(null), "");
    assert.equal(resolveDirectMediaUrl(undefined), "");

    markDirectApiBlocked();
    assert.equal(
      resolveDirectMediaUrl("/api/messages/media/photo_1.jpg"),
      "/api/messages/media/photo_1.jpg"
    );
  });
});

