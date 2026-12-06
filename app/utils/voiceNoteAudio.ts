export type CanPlayAudioMimeFn = (mimeType: string) => string;

export interface VoiceNoteSourcePlan {
  primarySrc: string;
  fallbackSrc: string | null;
  startedWithCompat: boolean;
}

const MEDIA_URL_PATTERN =
  /^((?:https?:\/\/[^/?#]+)?\/(?:crm-api|api)\/messages\/media)\/([^/?#]+)$/i;

const COMPAT_MEDIA_SEGMENT = "/messages/media/compat/";

const AUDIO_EXT_TO_PROBE_MIMES: Record<string, readonly string[]> = {
  ogg: ['audio/ogg; codecs="opus"', "audio/ogg"],
  oga: ['audio/ogg; codecs="opus"', "audio/ogg"],
  opus: ['audio/ogg; codecs="opus"', "audio/opus"],
  webm: ['audio/webm; codecs="opus"', "audio/webm"],
  flac: ["audio/flac"],
};

const ALWAYS_COMPAT_AUDIO_EXTENSIONS = new Set(["amr", "3gp"]);

/**
 * Extract the lowercase file extension (without leading dot) from a media URL path.
 */
export function getAudioExtensionFromUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const withoutHash = rawUrl.split("#")[0] || "";
  const withoutQuery = withoutHash.split("?")[0] || "";
  const lastSegment = withoutQuery.split("/").pop() || "";
  const dotIdx = lastSegment.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === lastSegment.length - 1) return "";
  return lastSegment.slice(dotIdx + 1).toLowerCase();
}

/**
 * Convert a CRM backend media URL (e.g. `/api/messages/media/wa_123.ogg` or
 * `https://api.tchaikovskyschool.com/crm-api/messages/media/wa_123.ogg`) into
 * its Safari/iOS-compatible M4A (AAC-LC) endpoint URL.
 *
 * Returns `null` for `blob:`, `data:`, external Meta CDN URLs, or URLs that are
 * already compat endpoints.
 */
export function buildCompatAudioUrl(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("blob:") || trimmed.startsWith("data:")) {
    return null;
  }

  const withoutHash = trimmed.split("#")[0] || "";
  const withoutQuery = withoutHash.split("?")[0] || "";
  if (withoutQuery.toLowerCase().includes(COMPAT_MEDIA_SEGMENT)) {
    return null;
  }

  const match = withoutQuery.match(MEDIA_URL_PATTERN);
  if (!match) return null;

  const [, mediaPrefix, encodedFileName] = match;
  if (!encodedFileName || encodedFileName.toLowerCase() === "compat") {
    return null;
  }

  return `${mediaPrefix}/compat/${encodedFileName}.m4a`;
}

/**
 * Determine whether the current browser lacks native support for the audio format
 * in `rawUrl` and should proactively load the universal M4A compat endpoint.
 *
 * Doing this upfront (before playback) avoids failed probes and preserves the
 * synchronous user tap gesture required by iOS Safari's `audio.play()`.
 */
export function shouldPreferCompatAudio(
  rawUrl: string,
  canPlayType?: CanPlayAudioMimeFn | null
): boolean {
  if (!buildCompatAudioUrl(rawUrl)) return false;

  const ext = getAudioExtensionFromUrl(rawUrl);
  if (!ext) return false;
  if (ALWAYS_COMPAT_AUDIO_EXTENSIONS.has(ext)) return true;

  const probeMimes = AUDIO_EXT_TO_PROBE_MIMES[ext];
  if (!probeMimes || !canPlayType) return false;

  // Require the specific codec probe (e.g. `audio/ogg; codecs="opus"`) when available.
  // Safari < 18.4 returns "" for Ogg Opus, whereas Chrome, Firefox, Edge, and Safari 18.4+ return "probably".
  const primarySupport = canPlayType(probeMimes[0]);
  return primarySupport === "";
}

/**
 * Resolve the initial audio URL and optional fallback URL for a voice note.
 */
export function resolveInitialVoiceNoteSource(
  rawUrl: string,
  canPlayType?: CanPlayAudioMimeFn | null
): VoiceNoteSourcePlan {
  const compatUrl = buildCompatAudioUrl(rawUrl);
  if (compatUrl && shouldPreferCompatAudio(rawUrl, canPlayType)) {
    return {
      primarySrc: compatUrl,
      fallbackSrc: null,
      startedWithCompat: true,
    };
  }

  return {
    primarySrc: rawUrl,
    fallbackSrc: compatUrl,
    startedWithCompat: false,
  };
}

/**
 * Identify playback rejections caused by an unsupported media format/container
 * rather than user-gesture autoplay restrictions or abort interruptions.
 */
export function isUnsupportedMediaPlayError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "NotSupportedError";
}

let cachedProbeAudio: HTMLAudioElement | null = null;

/**
 * Browser capability probe backed by a single reused detached `<audio>` element.
 */
export function probeBrowserAudioSupport(mimeType: string): string {
  if (typeof document === "undefined") return "";
  try {
    if (!cachedProbeAudio) {
      cachedProbeAudio = document.createElement("audio");
    }
    return cachedProbeAudio.canPlayType(mimeType);
  } catch {
    return "";
  }
}

