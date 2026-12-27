import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WHATSAPP_QUICK_REACTIONS,
  MESSENGER_QUICK_REACTIONS,
  INSTAGRAM_QUICK_REACTIONS,
  normalizeReactionEmoji,
  isInstagramLoveEmoji,
  getChannelReactionConfig,
  canToggleReactionPill,
} from "./emojiQuick.ts";

describe("emojiQuick channel reaction config", () => {
  it("enables full reactions for WhatsApp and Facebook Messenger", () => {
    const wa = getChannelReactionConfig("WA");
    assert.equal(wa.canReact, true);
    assert.equal(wa.allowFullPicker, true);
    assert.equal(wa.onlyLove, false);
    assert.deepEqual(wa.quickReactions, WHATSAPP_QUICK_REACTIONS);

    const fb = getChannelReactionConfig("FB");
    assert.equal(fb.canReact, true);
    assert.equal(fb.allowFullPicker, true);
    assert.equal(fb.onlyLove, false);
    assert.deepEqual(fb.quickReactions, MESSENGER_QUICK_REACTIONS);
  });

  it("enables full Messenger-style reactions for Instagram and blocks unsupported channels", () => {
    const ig = getChannelReactionConfig("IG");
    assert.equal(ig.canReact, true);
    assert.equal(ig.allowFullPicker, true);
    assert.equal(ig.onlyLove, false);
    assert.deepEqual(ig.quickReactions, MESSENGER_QUICK_REACTIONS);

    assert.equal(isInstagramLoveEmoji("❤️"), true);
    assert.equal(isInstagramLoveEmoji("❤"), true);
    assert.equal(isInstagramLoveEmoji("😂"), false);

    assert.equal(canToggleReactionPill("IG", "❤️"), true);
    assert.equal(canToggleReactionPill("IG", "😂"), true);
    assert.equal(canToggleReactionPill("FB", "😂"), true);
    assert.equal(canToggleReactionPill("TT", "❤️"), false);
  });

  it("normalizes bare text-default emojis (U+2764 ❤) to color emoji presentation (❤️)", () => {
    assert.equal(normalizeReactionEmoji("\u2764"), "\u2764\uFE0F");
    assert.equal(normalizeReactionEmoji("\u2764\uFE0F"), "\u2764\uFE0F");
    assert.equal(normalizeReactionEmoji("\u270C"), "\u270C\uFE0F");
    assert.equal(normalizeReactionEmoji("\u270C\uD83C\uDFFB"), "\u270C\uD83C\uDFFB");
    assert.equal(normalizeReactionEmoji("👍🏻"), "👍🏻");
  });
});
