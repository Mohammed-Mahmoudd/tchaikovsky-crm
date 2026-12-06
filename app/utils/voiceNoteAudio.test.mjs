import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCompatAudioUrl,
  getAudioExtensionFromUrl,
  isUnsupportedMediaPlayError,
  resolveInitialVoiceNoteSource,
  shouldPreferCompatAudio,
} from "./voiceNoteAudio.ts";

describe("voiceNoteAudio", () => {
  it("extracts lowercase extensions ignoring query strings and hashes", () => {
    assert.equal(getAudioExtensionFromUrl("/api/messages/media/wa_123.ogg"), "ogg");
    assert.equal(getAudioExtensionFromUrl("/api/messages/media/wa_123.OGG?download=1#t=2"), "ogg");
    assert.equal(getAudioExtensionFromUrl("/api/messages/media/noext"), "");
  });

  it("builds Safari-compatible M4A URLs for CRM media paths and skips blob/external/compat URLs", () => {
    assert.equal(
      buildCompatAudioUrl("/api/messages/media/wa_operation_ABC.ogg"),
      "/api/messages/media/compat/wa_operation_ABC.ogg.m4a"
    );
    assert.equal(
      buildCompatAudioUrl("/crm-api/messages/media/att_1.webm?foo=1"),
      "/crm-api/messages/media/compat/att_1.webm.m4a"
    );
    assert.equal(
      buildCompatAudioUrl("https://api.tchaikovskyschool.com/crm-api/messages/media/wa_1.ogg"),
      "https://api.tchaikovskyschool.com/crm-api/messages/media/compat/wa_1.ogg.m4a"
    );
    assert.equal(buildCompatAudioUrl("/api/messages/media/compat/wa_1.ogg.m4a"), null);
    assert.equal(buildCompatAudioUrl("blob:https://crm.tchaikovskyschool.com/123"), null);
    assert.equal(buildCompatAudioUrl("data:audio/ogg;base64,T2dnUw=="), null);
    assert.equal(buildCompatAudioUrl("https://cdn.fbsbx.com/v/t59.3654-21/123.mp4"), null);
  });

  it("proactively selects compat M4A on Safari < 18.4 when Ogg Opus is unsupported", () => {
    const safari17Probe = (mime) => (mime.includes("ogg") || mime.includes("webm") ? "" : "probably");

    assert.equal(shouldPreferCompatAudio("/api/messages/media/wa_1.ogg", safari17Probe), true);
    assert.equal(shouldPreferCompatAudio("/api/messages/media/att_1.webm", safari17Probe), true);
    assert.equal(shouldPreferCompatAudio("/api/messages/media/att_1.mp3", safari17Probe), false);
    assert.equal(shouldPreferCompatAudio("/api/messages/media/att_1.m4a", safari17Probe), false);

    assert.deepEqual(resolveInitialVoiceNoteSource("/api/messages/media/wa_1.ogg", safari17Probe), {
      primarySrc: "/api/messages/media/compat/wa_1.ogg.m4a",
      fallbackSrc: null,
      startedWithCompat: true,
    });
  });

  it("keeps direct Ogg playback on Chrome/Firefox/Edge/Safari 18.4+ with automatic M4A error fallback", () => {
    const modernBrowserProbe = (mime) => (mime.includes("ogg") ? "probably" : "");

    assert.equal(shouldPreferCompatAudio("/api/messages/media/wa_1.ogg", modernBrowserProbe), false);
    assert.deepEqual(resolveInitialVoiceNoteSource("/api/messages/media/wa_1.ogg", modernBrowserProbe), {
      primarySrc: "/api/messages/media/wa_1.ogg",
      fallbackSrc: "/api/messages/media/compat/wa_1.ogg.m4a",
      startedWithCompat: false,
    });

    // WebM still proactively upgrades on Safari 18.4+ where webm/opus returns ""
    assert.deepEqual(resolveInitialVoiceNoteSource("/api/messages/media/att_1.webm", modernBrowserProbe), {
      primarySrc: "/api/messages/media/compat/att_1.webm.m4a",
      fallbackSrc: null,
      startedWithCompat: true,
    });
  });

  it("leaves external Meta CDN audio untouched", () => {
    const safari17Probe = () => "";
    assert.deepEqual(
      resolveInitialVoiceNoteSource("https://cdn.fbsbx.com/v/t59.3654-21/voice.mp4", safari17Probe),
      {
        primarySrc: "https://cdn.fbsbx.com/v/t59.3654-21/voice.mp4",
        fallbackSrc: null,
        startedWithCompat: false,
      }
    );
  });

  it("identifies NotSupportedError rejections without misclassifying autoplay errors", () => {
    assert.equal(isUnsupportedMediaPlayError({ name: "NotSupportedError" }), true);
    assert.equal(isUnsupportedMediaPlayError({ name: "NotAllowedError" }), false);
    assert.equal(isUnsupportedMediaPlayError({ name: "AbortError" }), false);
    assert.equal(isUnsupportedMediaPlayError(null), false);
  });
});
