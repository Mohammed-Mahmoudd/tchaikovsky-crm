import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isWebsiteLead,
  formatWebsiteLanguage,
  parseSafeWebsitePage,
  resolveWebsiteLeadMeta,
} from "./websiteLead.ts";

describe("websiteLead helpers", () => {
  it("formats language codes cleanly", () => {
    assert.equal(formatWebsiteLanguage("ar"), "Arabic");
    assert.equal(formatWebsiteLanguage("ar-SA"), "Arabic");
    assert.equal(formatWebsiteLanguage("en"), "English");
    assert.equal(formatWebsiteLanguage("en-US"), "English");
    assert.equal(formatWebsiteLanguage("French"), "French");
    assert.equal(formatWebsiteLanguage(""), "");
  });

  it("validates safe http/https page URLs and rejects unsafe schemes", () => {
    const full = parseSafeWebsitePage("https://tchaikovskyschool.com/en/piano-lessons");
    assert.equal(full.href, "https://tchaikovskyschool.com/en/piano-lessons");
    assert.equal(full.display, "/en/piano-lessons");

    const rel = parseSafeWebsitePage("/ar/violin");
    assert.equal(rel.href, null);
    assert.equal(rel.display, "/ar/violin");

    const xss = parseSafeWebsitePage("javascript:alert(1)");
    assert.equal(xss.href, null);
    assert.equal(xss.display, "");
  });

  it("detects website leads and resolves unified metadata across websiteLead, formAnswers, and source", () => {
    assert.equal(isWebsiteLead({ source: "direct" }), false);
    assert.equal(isWebsiteLead({ source: { campaign: "Website" } }), true);

    const meta = resolveWebsiteLeadMeta({
      source: {
        campaign: "TCH | SAU | PIANO",
        origin: "website",
        websiteSource: "Website",
      },
      formAnswers: {
        instrument: "Piano",
        program: "Kids Program",
      },
      websiteLead: {
        source: "Website",
        program: "Kids Program",
        instrument: "Piano",
        page: "https://tchaikovskyschool.com/ar/piano",
        language: "ar",
        lastSubmittedAt: "2026-12-23T15:30:00.000Z",
        submissionCount: 2,
      },
    });

    assert.equal(meta.isWebsiteLead, true);
    assert.equal(meta.sourceLabel, "Website");
    assert.equal(meta.program, "Kids Program");
    assert.equal(meta.instrument, "Piano");
    assert.equal(meta.languageLabel, "Arabic");
    assert.equal(meta.pageHref, "https://tchaikovskyschool.com/ar/piano");
    assert.equal(meta.pageDisplay, "/ar/piano");
    assert.equal(meta.submissionCount, 2);
    assert.ok(meta.submittedAtLabel.length > 0);
  });
});
