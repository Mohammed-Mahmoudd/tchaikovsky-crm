import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  decodeJwtPayload,
  shouldAcceptRefreshedToken,
  shouldCloseSessionOnAuthFailure,
} from "./authTokenRefresh.ts";

function makeFakeJwt(payload, sig = "sig") {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.${sig}`;
}

describe("authTokenRefresh helpers", () => {
  it("decodes valid JWT payloads and rejects malformed tokens", () => {
    const token = makeFakeJwt({ userId: "u1", iat: 1000, exp: 2000, tokenVersion: 0 });
    assert.deepEqual(decodeJwtPayload(token), {
      userId: "u1",
      iat: 1000,
      exp: 2000,
      tokenVersion: 0,
    });
    assert.equal(decodeJwtPayload("not-a-jwt"), null);
    assert.equal(decodeJwtPayload("a.!!!.c"), null);
    assert.equal(decodeJwtPayload(""), null);
    assert.equal(decodeJwtPayload(null), null);
  });

  it("accepts a genuine newer X-Refreshed-Token for the same active user session", () => {
    const legacyToken = makeFakeJwt({ userId: "u1", iat: 1_700_000_000, exp: 1_700_604_800, tokenVersion: 0 }, "old");
    const upgradedToken = makeFakeJwt({ userId: "u1", iat: 1_700_100_000, exp: 1_700_704_800, tokenVersion: 0 }, "new");

    assert.equal(
      shouldAcceptRefreshedToken({
        currentToken: legacyToken,
        activeToken: legacyToken,
        refreshedToken: upgradedToken,
      }),
      true
    );
  });

  it("accepts a same-second legacy secret upgrade with equal iat/exp", () => {
    const legacyToken = makeFakeJwt({ userId: "u1", iat: 1_700_000_000, exp: 1_700_604_800, tokenVersion: 0 }, "legacySig");
    const upgradedToken = makeFakeJwt({ userId: "u1", iat: 1_700_000_000, exp: 1_700_604_800, tokenVersion: 0 }, "activeSig");

    assert.equal(
      shouldAcceptRefreshedToken({
        currentToken: legacyToken,
        activeToken: legacyToken,
        refreshedToken: upgradedToken,
      }),
      true
    );
  });

  it("rejects stale or expired X-Refreshed-Token replayed from HTTP 304 cache after fresh login", () => {
    const freshLoginToken = makeFakeJwt({ userId: "u1", iat: 1_798_880_000, exp: 1_799_484_800, tokenVersion: 0 }, "fresh");
    const cachedExpiredToken = makeFakeJwt({ userId: "u1", iat: 1_798_270_000, exp: 1_798_874_800, tokenVersion: 0 }, "expired");
    const cachedOlderValidToken = makeFakeJwt({ userId: "u1", iat: 1_798_500_000, exp: 1_799_104_800, tokenVersion: 0 }, "older");

    assert.equal(
      shouldAcceptRefreshedToken({
        currentToken: freshLoginToken,
        activeToken: freshLoginToken,
        refreshedToken: cachedExpiredToken,
      }),
      false
    );

    assert.equal(
      shouldAcceptRefreshedToken({
        currentToken: freshLoginToken,
        activeToken: freshLoginToken,
        refreshedToken: cachedOlderValidToken,
      }),
      false
    );
  });

  it("rejects refreshed tokens for a different user, lower tokenVersion, or superseded session", () => {
    const current = makeFakeJwt({ userId: "u1", iat: 1_700_000_000, exp: 1_700_604_800, tokenVersion: 2 }, "cur");
    const newer = makeFakeJwt({ userId: "u1", iat: 1_700_100_000, exp: 1_700_704_800, tokenVersion: 2 }, "newer");
    const otherUser = makeFakeJwt({ userId: "u2", iat: 1_700_100_000, exp: 1_700_704_800, tokenVersion: 2 }, "other");
    const lowerVersion = makeFakeJwt({ userId: "u1", iat: 1_700_100_000, exp: 1_700_704_800, tokenVersion: 1 }, "v1");

    assert.equal(
      shouldAcceptRefreshedToken({ currentToken: current, activeToken: current, refreshedToken: otherUser }),
      false
    );
    assert.equal(
      shouldAcceptRefreshedToken({ currentToken: current, activeToken: current, refreshedToken: lowerVersion }),
      false
    );
    assert.equal(
      shouldAcceptRefreshedToken({ currentToken: current, activeToken: newer, refreshedToken: newer }),
      false
    );
    assert.equal(
      shouldAcceptRefreshedToken({ currentToken: current, activeToken: current, refreshedToken: "garbage" }),
      false
    );
  });

  it("only closes session on 401/403 when the failed request used the currently active token", () => {
    assert.equal(
      shouldCloseSessionOnAuthFailure({ currentToken: "tok-a", activeToken: "tok-a" }),
      true
    );
    assert.equal(
      shouldCloseSessionOnAuthFailure({ currentToken: "tok-old", activeToken: "tok-new" }),
      false
    );
    assert.equal(
      shouldCloseSessionOnAuthFailure({ currentToken: "tok-old", activeToken: null }),
      false
    );
  });
});
