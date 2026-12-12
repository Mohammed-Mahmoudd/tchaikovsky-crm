import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSearchSnippet,
  extractAttachmentFileNames,
  findNormalizedMatchRanges,
  normalizeChatSearchQuery,
  resolveActiveMatchIndex,
  searchConversationMessages,
  stepSearchMatchIndex,
  stripWhatsAppFormattingForSearch,
  warmConversationSearchIndex,
} from "./chatMessageSearch.ts";

describe("chatMessageSearch", () => {
  it("normalizes Arabic variants, diacritics, numerals, case, and whitespace", () => {
    assert.equal(normalizeChatSearchQuery("  أَهْلاً  بِكُم  "), "اهلا بكم");
    assert.equal(normalizeChatSearchQuery("مدرسة الموسيقى"), "مدرسه الموسيقي");
    assert.equal(normalizeChatSearchQuery("٠١٠٠١٢٣٤٥٦٧"), "01001234567");
    assert.equal(normalizeChatSearchQuery("Piano\n\t  Lesson"), "piano lesson");
  });

  it("maps normalized match ranges back to exact original UTF-16 slices including trailing harakat", () => {
    const raw = "أَهْلاً وسهلاً في مدرسة الموسيقى";
    const ranges = findNormalizedMatchRanges(raw, "اهلا");
    assert.equal(ranges.length, 1);
    assert.equal(raw.slice(ranges[0].start, ranges[0].end), "أَهْلاً");

    const rawNums = "المبلغ ٥٠٠ جنيه أو 500 EGP";
    const numRanges = findNormalizedMatchRanges(rawNums, "500");
    assert.equal(numRanges.length, 2);
    assert.equal(rawNums.slice(numRanges[0].start, numRanges[0].end), "٥٠٠");
    assert.equal(rawNums.slice(numRanges[1].start, numRanges[1].end), "500");
  });

  it("matches queries across collapsed spaces and newlines", () => {
    const raw = "Piano\n  Lesson at 5pm";
    const ranges = findNormalizedMatchRanges(raw, "piano lesson");
    assert.equal(ranges.length, 1);
    assert.equal(raw.slice(ranges[0].start, ranges[0].end), "Piano\n  Lesson");
  });

  it("supports token fallback for cross-formatting WhatsApp highlights", () => {
    const ranges = findNormalizedMatchRanges("piano", "piano lessons", {
      fallbackToTokens: true,
    });
    assert.deepEqual(ranges, [{ start: 0, end: 5 }]);
  });

  it("strips WhatsApp inline and block formatting markers cleanly", () => {
    assert.equal(
      stripWhatsAppFormattingForSearch("> *Piano* _lessons_ ~old~ `code`"),
      "Piano lessons old code"
    );
    assert.equal(
      stripWhatsAppFormattingForSearch("```schedule\nMon 5pm```"),
      "schedule\nMon 5pm"
    );
  });

  it("searches messages newest-first, skips deleted/placeholders, and includes captions and attachment filenames", () => {
    const messages = [
      {
        id: "m1",
        text: "Welcome to Tchaikovsky School piano lessons",
        isIncoming: false,
        senderName: "Sara",
        time: "10:00",
        timestamp: 1000,
      },
      {
        id: "m2",
        text: "This piano message was deleted",
        isIncoming: false,
        isDeleted: true,
        time: "10:05",
        timestamp: 2000,
      },
      {
        id: "m3",
        text: "📎 [file]",
        isIncoming: true,
        attachments: [{ type: "document", fileName: "Piano_Schedule_2026.pdf" }],
        time: "10:10",
        timestamp: 3000,
      },
      {
        id: "m4",
        text: "Piano_Receipt.pdf",
        isIncoming: false,
        attachments: [{ type: "file", fileName: "Piano_Receipt.pdf" }],
        time: "10:15",
        timestamp: 4000,
      },
      {
        id: "m5",
        text: "*Piano* _level 1_ sheet attached",
        isIncoming: true,
        attachments: [{ type: "image", fileName: "sheet.jpg" }],
        time: "10:20",
        timestamp: 5000,
      },
    ];

    const results = searchConversationMessages(messages, "piano", { channel: "WA" });
    assert.deepEqual(
      results.map((r) => [r.messageId, r.matchKind]),
      [
        ["m5", "text"],
        ["m4", "attachment"],
        ["m3", "attachment"],
        ["m1", "text"],
      ]
    );
    assert.equal(results[1].matchedFileName, "Piano_Receipt.pdf");
    assert.equal(results[1].occurrenceCount, 1);

    // Cross-markup phrase match on WhatsApp message
    const phraseResults = searchConversationMessages(messages, "piano level 1", {
      channel: "WA",
    });
    assert.deepEqual(
      phraseResults.map((r) => r.messageId),
      ["m5"]
    );
  });

  it("ignores template attachment boilerplate when extracting filenames", () => {
    const names = extractAttachmentFileNames([
      { type: "template", payload: { title: "Lead form", template_type: "generic" } },
      { type: "document", fileName: "  Contract.pdf  " },
      { type: "file", fileName: "contract.pdf" },
    ]);
    assert.deepEqual(names, ["Contract.pdf"]);
  });

  it("builds centered contextual snippets with shifted highlight ranges for long messages", () => {
    const longText =
      "Hello parent, thank you for contacting Tchaikovsky Music School regarding the upcoming autumn term. Your child's piano audition is confirmed for Thursday at 4:00 PM in Zamalek branch. Please arrive ten minutes early.";
    const snippet = buildSearchSnippet(longText, "piano audition", 80);
    assert.equal(snippet.hasLeadingEllipsis, true);
    assert.equal(snippet.hasTrailingEllipsis, true);
    assert.ok(snippet.ranges.length >= 1);
    const matchedPart = snippet.text.slice(snippet.ranges[0].start, snippet.ranges[0].end);
    assert.equal(matchedPart.toLowerCase(), "piano audition");
  });

  it("steps older/newer with wrap-around and preserves active match ID after history load", () => {
    assert.equal(stepSearchMatchIndex(-1, 0, "older"), -1);
    assert.equal(stepSearchMatchIndex(0, 3, "older"), 1);
    assert.equal(stepSearchMatchIndex(2, 3, "older"), 0);
    assert.equal(stepSearchMatchIndex(0, 3, "newer"), 2);
    assert.equal(stepSearchMatchIndex(2, 3, "newer"), 1);

    const expanded = [{ messageId: "m5" }, { messageId: "m4" }, { messageId: "m1" }];
    assert.equal(resolveActiveMatchIndex(expanded, "m4"), 1);
    assert.equal(resolveActiveMatchIndex(expanded, "missing"), 0);
    assert.equal(resolveActiveMatchIndex([], "m4"), -1);
  });

  it("handles regex special characters, empty/whitespace queries, and Arabic multi-word snippets safely", () => {
    const messages = [
      {
        id: "r1",
        text: "Price is (1,500 EGP) + 10% [discount]? $50.00",
        isIncoming: false,
        timestamp: 1000,
      },
      {
        id: "r2",
        text: "مرحباً يا فندم، حجزنا حصة البيانو يوم الخميس الساعة ٥ مساءً في فرع الزمالك",
        isIncoming: true,
        timestamp: 2000,
      },
    ];

    assert.deepEqual(searchConversationMessages(messages, "   "), []);
    assert.deepEqual(
      searchConversationMessages(messages, "(1,500 EGP) + 10% [discount]? $50.00").map((m) => m.messageId),
      ["r1"]
    );
    const arabicMatches = searchConversationMessages(messages, "حصة البيانو يوم الخميس الساعه 5");
    assert.deepEqual(
      arabicMatches.map((m) => m.messageId),
      ["r2"]
    );
    assert.ok(arabicMatches[0].snippet.ranges.length >= 1);
  });

  it("matches iOS/WhatsApp smart apostrophes, curly quotes, dashes, bidi marks, tatweel, and accented Latin", () => {
    const messages = [
      {
        id: "staff-1",
        text: "Just letting you know that I've reassigned a student named Hayat to you. I've added you to her group.",
        isIncoming: false,
        senderName: "Manal",
        timestamp: 1000,
      },
      {
        id: "lead-1",
        text: "Yeah I\u2019ve noticed",
        isIncoming: true,
        timestamp: 2000,
      },
      {
        id: "lead-2",
        text: "\u201CPiano\u201D \u2014 level\u20131 at caf\u00E9 \u200E+201140530884\u202C مـــرحبا کورس",
        isIncoming: true,
        timestamp: 3000,
      },
    ];

    // Straight ASCII apostrophe query matches BOTH straight and curly iPhone apostrophes
    const straightResults = searchConversationMessages(messages, "I've", { channel: "WA" });
    assert.deepEqual(
      straightResults.map((m) => m.messageId),
      ["lead-1", "staff-1"]
    );
    const leadSnippet = straightResults[0].snippet;
    assert.equal(
      leadSnippet.text.slice(leadSnippet.ranges[0].start, leadSnippet.ranges[0].end),
      "I\u2019ve"
    );

    // Curly apostrophe query typed on iOS also matches both messages
    const curlyResults = searchConversationMessages(messages, "I\u2019ve", { channel: "WA" });
    assert.deepEqual(
      curlyResults.map((m) => m.messageId),
      ["lead-1", "staff-1"]
    );

    // Curly quotes, en/em dashes, accented Latin, bidi marks, Arabic tatweel, and Persian Kaf
    assert.deepEqual(
      searchConversationMessages(messages, '"piano" - level-1 at cafe', { channel: "WA" }).map(
        (m) => m.messageId
      ),
      ["lead-2"]
    );
    assert.deepEqual(
      searchConversationMessages(messages, "+201140530884", { channel: "WA" }).map(
        (m) => m.messageId
      ),
      ["lead-2"]
    );
    assert.deepEqual(
      searchConversationMessages(messages, "مرحبا كورس", { channel: "WA" }).map(
        (m) => m.messageId
      ),
      ["lead-2"]
    );
  });

  it("searches 2,000 messages in low/sub-millisecond time once WeakMap index is warmed", () => {
    const messages = Array.from({ length: 2000 }, (_, i) => ({
      id: `msg-${i}`,
      text: i % 50 === 0 ? `Yeah I\u2019ve confirmed piano audition #${i}` : `Regular chat message number ${i}`,
      isIncoming: i % 2 === 0,
      timestamp: 1_700_000_000_000 + i * 1000,
    }));

    warmConversationSearchIndex(messages, { channel: "WA" });

    const start = performance.now();
    const results = searchConversationMessages(messages, "I've confirmed", { channel: "WA" });
    const elapsedMs = performance.now() - start;

    assert.equal(results.length, 40);
    assert.equal(results[0].messageId, "msg-1950");
    assert.equal(results[results.length - 1].messageId, "msg-0");
    assert.ok(elapsedMs < 30, `Expected warm search to be ultra-fast, took ${elapsedMs.toFixed(2)}ms`);
  });
});
