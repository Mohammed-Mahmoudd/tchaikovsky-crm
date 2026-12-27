export const SCHOOL_PRIORITY_EMOJIS = ["👍🏻", "❤️", "🌹", "🙏", "🎹", "✨"];

export const WHATSAPP_QUICK_REACTIONS = ["👍🏻", "❤️", "🌹", "😂", "😮", "🙏"];

export const MESSENGER_QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export const INSTAGRAM_QUICK_REACTIONS = ["❤️"];

const TEXT_DEFAULT_EMOJI_RE: RegExp | null = (() => {
  try {
    return new RegExp("(?:\\p{Emoji})(?!\\uFE0F|\\p{Emoji_Modifier})", "gu");
  } catch {
    return null;
  }
})();

const EMOJI_PRES_OR_COMP_RE: RegExp | null = (() => {
  try {
    return new RegExp("[\\p{Emoji_Presentation}\\p{Emoji_Component}]", "u");
  } catch {
    return null;
  }
})();

/**
 * Ensures text-default emojis (such as Messenger's bare U+2764 ❤ without U+FE0F)
 * render in canonical color emoji presentation (❤️) and group identically.
 */
export function normalizeReactionEmoji(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const cleaned = trimmed
    .replace(/\uFE0E/g, "")
    .replace(/([0-9#*])\u20E3/g, "$1\uFE0F\u20E3");
  if (!TEXT_DEFAULT_EMOJI_RE || !EMOJI_PRES_OR_COMP_RE) {
    return cleaned.replace(/\u2764(?!\uFE0F)/g, "\u2764\uFE0F");
  }
  return cleaned.replace(TEXT_DEFAULT_EMOJI_RE, (ch) =>
    EMOJI_PRES_OR_COMP_RE.test(ch) ? ch : `${ch}\uFE0F`
  );
}

export interface ChannelReactionConfig {
  canReact: boolean;
  quickReactions: readonly string[];
  allowFullPicker: boolean;
  onlyLove: boolean;
}

export function isInstagramLoveEmoji(emoji: string): boolean {
  const normalized = emoji.replace(/\uFE0F/g, "").trim().toLowerCase();
  return normalized === "❤" || normalized === "♥" || normalized === "love";
}

export function getChannelReactionConfig(channel?: string): ChannelReactionConfig {
  const normalized = (channel || "").toUpperCase();
  if (normalized === "WA") {
    return {
      canReact: true,
      quickReactions: WHATSAPP_QUICK_REACTIONS,
      allowFullPicker: true,
      onlyLove: false,
    };
  }
  if (normalized === "FB" || normalized === "IG") {
    return {
      canReact: true,
      quickReactions: MESSENGER_QUICK_REACTIONS,
      allowFullPicker: true,
      onlyLove: false,
    };
  }
  return {
    canReact: false,
    quickReactions: [],
    allowFullPicker: false,
    onlyLove: false,
  };
}

export function canToggleReactionPill(channel: string | undefined, emoji: string): boolean {
  const config = getChannelReactionConfig(channel);
  if (!config.canReact) return false;
  if (config.onlyLove) return isInstagramLoveEmoji(emoji);
  return Boolean(emoji.trim());
}

const RECENT_EMOJIS_KEY = "crm_whatsapp_recent_emojis";
const DEFAULT_RECENT = [
  "👍🏻",
  "❤️",
  "🌹",
  "🙏",
  "🎹",
  "🎵",
  "😊",
  "🎉",
  "🔥",
  "✅",
  "👏",
  "💯",
  "✨",
  "🤝",
  "😍",
  "🙌",
];

export function getRecentEmojis(): string[] {
  if (typeof window === "undefined") return DEFAULT_RECENT;
  try {
    const raw = localStorage.getItem(RECENT_EMOJIS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const nonPriority = parsed.filter((e) => !SCHOOL_PRIORITY_EMOJIS.includes(e));
        return [...SCHOOL_PRIORITY_EMOJIS, ...nonPriority].slice(0, 24);
      }
    }
  } catch {}
  return DEFAULT_RECENT;
}

export function recordRecentEmoji(emoji: string): void {
  if (typeof window === "undefined" || !emoji) return;
  try {
    const current = getRecentEmojis();
    const updated = [emoji, ...current.filter((e) => e !== emoji)].slice(0, 24);
    localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(updated));
  } catch {}
}

