import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WHATSAPP_QUICK_REACTIONS,
  MESSENGER_QUICK_REACTIONS,
  INSTAGRAM_QUICK_REACTIONS,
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

  it("limits Instagram outbound reactions to heart only and disables unsupported pills", () => {
    const ig = getChannelReactionConfig("IG");
    assert.equal(ig.canReact, true);
    assert.equal(ig.allowFullPicker, false);
    assert.equal(ig.onlyLove, true);
    assert.deepEqual(ig.quickReactions, INSTAGRAM_QUICK_REACTIONS);

    assert.equal(isInstagramLoveEmoji("❤️"), true);
    assert.equal(isInstagramLoveEmoji("❤"), true);
    assert.equal(isInstagramLoveEmoji("😂"), false);

    assert.equal(canToggleReactionPill("IG", "❤️"), true);
    assert.equal(canToggleReactionPill("IG", "😂"), false);
    assert.equal(canToggleReactionPill("FB", "😂"), true);
    assert.equal(canToggleReactionPill("TT", "❤️"), false);
  });
});
