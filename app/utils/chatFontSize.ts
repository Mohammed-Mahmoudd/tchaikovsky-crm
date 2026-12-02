/** Non-sensitive UI preference key (per-device, preserved across sign-out like `tchaikovsky-theme`). */
export const CHAT_FONT_SIZE_STORAGE_KEY = "tchaikovsky-chat-font-size-v1";

const MAX_STORED_SCOPES = 24;

export type ChatFontSizePreset =
  | "xsmall"
  | "small"
  | "compact"
  | "default"
  | "large"
  | "xlarge"
  | "xxlarge";

export interface ChatFontSizeOption {
  id: ChatFontSizePreset;
  label: string;
  messageSize: string;
  lineHeight: string;
  quoteSize: string;
  deletedSize: string;
}

export const DEFAULT_CHAT_FONT_SIZE: ChatFontSizePreset = "default";

export const CHAT_FONT_SIZE_OPTIONS: ReadonlyArray<ChatFontSizeOption> = [
  {
    id: "xsmall",
    label: "Extra small",
    messageSize: "12px",
    lineHeight: "1.5",
    quoteSize: "10.5px",
    deletedSize: "11.5px",
  },
  {
    id: "small",
    label: "Small",
    messageSize: "13px",
    lineHeight: "1.55",
    quoteSize: "11.5px",
    deletedSize: "12px",
  },
  {
    id: "compact",
    label: "Compact",
    messageSize: "14px",
    lineHeight: "1.58",
    quoteSize: "12px",
    deletedSize: "13px",
  },
  {
    id: "default",
    label: "Default",
    messageSize: "15px",
    lineHeight: "1.6",
    quoteSize: "12px",
    deletedSize: "14px",
  },
  {
    id: "large",
    label: "Large",
    messageSize: "16px",
    lineHeight: "1.6",
    quoteSize: "13px",
    deletedSize: "15px",
  },
  {
    id: "xlarge",
    label: "Extra large",
    messageSize: "18px",
    lineHeight: "1.62",
    quoteSize: "14px",
    deletedSize: "16.5px",
  },
  {
    id: "xxlarge",
    label: "Largest",
    messageSize: "20px",
    lineHeight: "1.65",
    quoteSize: "15.5px",
    deletedSize: "18px",
  },
];

const OPTION_BY_ID: Record<ChatFontSizePreset, ChatFontSizeOption> = {
  xsmall: CHAT_FONT_SIZE_OPTIONS[0],
  small: CHAT_FONT_SIZE_OPTIONS[1],
  compact: CHAT_FONT_SIZE_OPTIONS[2],
  default: CHAT_FONT_SIZE_OPTIONS[3],
  large: CHAT_FONT_SIZE_OPTIONS[4],
  xlarge: CHAT_FONT_SIZE_OPTIONS[5],
  xxlarge: CHAT_FONT_SIZE_OPTIONS[6],
};

export interface ChatFontStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface StylePropertyTarget {
  setProperty(name: string, value: string): void;
}

export function isChatFontSizePreset(value: unknown): value is ChatFontSizePreset {
  return (
    value === "xsmall" ||
    value === "small" ||
    value === "compact" ||
    value === "default" ||
    value === "large" ||
    value === "xlarge" ||
    value === "xxlarge"
  );
}

export function getChatFontSizeOption(preset: ChatFontSizePreset): ChatFontSizeOption {
  return OPTION_BY_ID[preset] ?? OPTION_BY_ID[DEFAULT_CHAT_FONT_SIZE];
}

export function getChatFontSizeIndex(preset: ChatFontSizePreset): number {
  const idx = CHAT_FONT_SIZE_OPTIONS.findIndex((option) => option.id === preset);
  return idx >= 0 ? idx : CHAT_FONT_SIZE_OPTIONS.findIndex((o) => o.id === DEFAULT_CHAT_FONT_SIZE);
}

export function getChatFontSizeByIndex(index: number): ChatFontSizePreset {
  const clamped = Math.max(0, Math.min(CHAT_FONT_SIZE_OPTIONS.length - 1, Math.round(index)));
  return CHAT_FONT_SIZE_OPTIONS[clamped]?.id ?? DEFAULT_CHAT_FONT_SIZE;
}

function parseStoredFontMap(raw: string | null): Record<string, ChatFontSizePreset> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, ChatFontSizePreset> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (isChatFontSizePreset(value)) {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function readStoredChatFontSize(
  storage: ChatFontStorageLike | null | undefined,
  scope: string | null
): ChatFontSizePreset {
  if (!storage || !scope) return DEFAULT_CHAT_FONT_SIZE;
  try {
    const map = parseStoredFontMap(storage.getItem(CHAT_FONT_SIZE_STORAGE_KEY));
    const stored = map[scope];
    return isChatFontSizePreset(stored) ? stored : DEFAULT_CHAT_FONT_SIZE;
  } catch {
    return DEFAULT_CHAT_FONT_SIZE;
  }
}

export function writeStoredChatFontSize(
  storage: ChatFontStorageLike | null | undefined,
  scope: string | null,
  preset: ChatFontSizePreset
): boolean {
  if (!storage || !scope || !isChatFontSizePreset(preset)) return false;
  try {
    const existing = parseStoredFontMap(storage.getItem(CHAT_FONT_SIZE_STORAGE_KEY));
    delete existing[scope];
    existing[scope] = preset;

    const entries = Object.entries(existing);
    const trimmed =
      entries.length > MAX_STORED_SCOPES
        ? Object.fromEntries(entries.slice(entries.length - MAX_STORED_SCOPES))
        : existing;

    storage.setItem(CHAT_FONT_SIZE_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

/**
 * Applies the selected conversation font-size CSS custom properties to a target style
 * declaration (defaults to `document.documentElement.style` in the browser).
 */
export function applyChatFontSizeCssVars(
  preset: ChatFontSizePreset,
  targetStyle?: StylePropertyTarget | null
): ChatFontSizeOption {
  const option = getChatFontSizeOption(preset);
  const style =
    targetStyle !== undefined
      ? targetStyle
      : typeof document !== "undefined"
        ? document.documentElement.style
        : null;

  if (style) {
    style.setProperty("--chat-font-size", option.messageSize);
    style.setProperty("--chat-line-height", option.lineHeight);
    style.setProperty("--chat-quote-font-size", option.quoteSize);
    style.setProperty("--chat-deleted-font-size", option.deletedSize);
  }

  return option;
}
