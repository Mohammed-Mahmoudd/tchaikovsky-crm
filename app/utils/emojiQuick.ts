export const SCHOOL_PRIORITY_EMOJIS = ["👍🏻", "❤️", "🌹", "🙏", "🎹", "✨"];

export const WHATSAPP_QUICK_REACTIONS = ["👍🏻", "❤️", "🌹", "😂", "😮", "🙏"];

export const MESSENGER_QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export const INSTAGRAM_QUICK_REACTIONS = ["❤️"];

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
  if (normalized === "FB") {
    return {
      canReact: true,
      quickReactions: MESSENGER_QUICK_REACTIONS,
      allowFullPicker: true,
      onlyLove: false,
    };
  }
  if (normalized === "IG") {
    return {
      canReact: true,
      quickReactions: INSTAGRAM_QUICK_REACTIONS,
      allowFullPicker: false,
      onlyLove: true,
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

