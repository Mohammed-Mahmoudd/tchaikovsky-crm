export const SCHOOL_PRIORITY_EMOJIS = ["👍🏻", "❤️", "🌹", "🙏", "🎹", "✨"];

export const WHATSAPP_QUICK_REACTIONS = ["👍🏻", "❤️", "🌹", "😂", "😮", "🙏"];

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

