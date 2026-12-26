import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  TIKTOK_WINDOW_MS,
  TIKTOK_MAX_IMAGE_BYTES,
  computeTikTokWindowStatus,
  validateTikTokComposerFile,
  getTikTokWindowClosedMessage,
  formatTikTokOAuthCallbackReason,
} from "./tiktokChannel.ts";
import { formatMetaErrorMessage } from "./errorParser.ts";
import { resolveConversationLeadNames } from "./leadName.ts";
import { getChannelBadgeLabel } from "./notifications.ts";
import { formatConversationTranscript } from "./conversationExport.ts";

describe("tiktokChannel", () => {
  const now = 1_800_000_000_000;

  it("computes active, expired, and 10-message capped TikTok windows", () => {
    const empty = computeTikTokWindowStatus([], now);
    assert.equal(empty.canReply, false);
    assert.equal(empty.blockReason, "no_incoming_message");

    const active = computeTikTokWindowStatus(
      [
        { isIncoming: true, timestamp: now - 3 * 60 * 60 * 1000 },
        { isIncoming: false, timestamp: now - 60 * 60 * 1000 },
      ],
      now
    );
    assert.equal(active.canReply, true);
    assert.equal(active.consecutiveOutgoingCount, 1);
    assert.equal(active.consecutiveRemaining, 9);
    assert.ok(active.badgeText.includes("45h left"));
    assert.ok(active.badgeText.includes("9/10"));

    const expired = computeTikTokWindowStatus(
      [{ isIncoming: true, timestamp: now - TIKTOK_WINDOW_MS - 5000 }],
      now
    );
    assert.equal(expired.canReply, false);
    assert.equal(expired.blockReason, "window_expired_48h");
    assert.ok(getTikTokWindowClosedMessage(expired.blockReason).includes("48-hour"));

    const capped = computeTikTokWindowStatus(
      [
        { isIncoming: true, timestamp: now - 60_000 },
        ...Array.from({ length: 10 }, (_, idx) => ({
          isIncoming: false,
          timestamp: now - 50_000 + idx * 1000,
        })),
      ],
      now
    );
    assert.equal(capped.canReply, false);
    assert.equal(capped.blockReason, "consecutive_limit_10");
    assert.ok(getTikTokWindowClosedMessage(capped.blockReason).includes("10 consecutive"));
  });

  it("validates TikTok composer attachments (JPG/PNG/WEBP <= 3MB only)", () => {
    assert.equal(
      validateTikTokComposerFile({ name: "flyer.jpg", type: "image/jpeg", size: 500_000 }).ok,
      true
    );
    assert.equal(
      validateTikTokComposerFile({
        name: "huge.png",
        type: "image/png",
        size: TIKTOK_MAX_IMAGE_BYTES + 10,
      }).ok,
      false
    );
    assert.equal(
      validateTikTokComposerFile({ name: "brochure.pdf", type: "application/pdf", size: 10_000 }).ok,
      false
    );
    assert.equal(
      validateTikTokComposerFile({ name: "voice.ogg", type: "audio/ogg", size: 10_000 }).ok,
      false
    );
  });

  it("formats TikTok errors, names, badges, transcripts, and OAuth callback reasons", () => {
    const parsedErr = formatMetaErrorMessage({
      error: "48h window expired",
      details: { reason: "tiktok_window_expired" },
    });
    assert.equal(parsedErr.title, "48-hour TikTok reply window expired");

    const resolvedName = resolveConversationLeadNames({ channel: "TT", name: "" });
    assert.equal(resolvedName.name, "TikTok User");

    assert.equal(getChannelBadgeLabel("TT"), "TT");

    const transcript = formatConversationTranscript({
      id: "tt_conv_1",
      name: "Noura",
      channel: "TT",
      inbox: "admissions",
      messages: [{ id: "m1", text: "Hello", isIncoming: true, timestamp: now }],
    });
    assert.ok(transcript.includes("Channel: TikTok"));

    assert.ok(formatTikTokOAuthCallbackReason("business_not_allowed").includes("ALLOWED_TIKTOK_BUSINESS_IDS"));
  });
});
