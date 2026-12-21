"use client";

import React, { useEffect, useRef, useState } from "react";
import { User, Users } from "lucide-react";
import { getChatAvatarInitials } from "../utils/conversationAvatar";

export type ConversationAvatarSize = "sm" | "md" | "lg";

export interface ConversationAvatarProps {
  conversationId: string;
  src?: string | null;
  fallbackSrc?: string | null;
  name?: string | null;
  leadName?: string | null;
  isGroup?: boolean;
  isActive?: boolean;
  eager?: boolean;
  isFailed?: boolean;
  size?: ConversationAvatarSize;
  onImageError?: (conversationId: string, failedUrl: string) => void;
  className?: string;
}

const AVATAR_SIZE_CLASSES: Record<
  ConversationAvatarSize,
  { container: string; icon: string }
> = {
  sm: { container: "w-8 h-8 text-[11px]", icon: "w-4 h-4" },
  md: { container: "w-10 h-10 text-[13px]", icon: "w-[18px] h-[18px]" },
  lg: { container: "w-12 h-12 text-[14px]", icon: "w-5 h-5" },
};

/**
 * Circular contact/group avatar using CRM theme tokens with zero layout shift:
 * displays crisp initials or an icon immediately, cross-fades the photo once decoded,
 * and falls back seamlessly if a remote CDN URL has expired.
 */
export const ConversationAvatar = React.memo(function ConversationAvatar({
  conversationId,
  src,
  fallbackSrc,
  name,
  leadName,
  isGroup = false,
  isActive = false,
  eager = false,
  isFailed = false,
  size = "lg",
  onImageError,
  className = "",
}: ConversationAvatarProps) {
  const primarySrc = typeof src === "string" && src.trim() && !isFailed ? src.trim() : null;
  const secondarySrc =
    typeof fallbackSrc === "string" && fallbackSrc.trim() && fallbackSrc.trim() !== primarySrc
      ? fallbackSrc.trim()
      : null;
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const cleanSrc =
    primarySrc && !failedUrls[primarySrc]
      ? primarySrc
      : secondarySrc && !failedUrls[secondarySrc]
      ? secondarySrc
      : null;

  useEffect(() => {
    if (!cleanSrc) return;
    let cancelled = false;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      Promise.resolve().then(() => {
        if (!cancelled) setLoadedSrc(cleanSrc);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [cleanSrc]);

  const isLoaded = Boolean(cleanSrc && loadedSrc === cleanSrc);
  const initials = isGroup
    ? ""
    : getChatAvatarInitials(name) || getChatAvatarInitials(leadName);

  const sizeStyles = AVATAR_SIZE_CLASSES[size];

  return (
    <div
      aria-hidden="true"
      className={`relative ${sizeStyles.container} rounded-full shrink-0 overflow-hidden border flex items-center justify-center font-semibold select-none ${className}`}
      style={{
        background: isActive ? "var(--bg-card)" : "var(--bg-pill)",
        borderColor: "var(--border-main)",
        color: isGroup
          ? "var(--bg-banner)"
          : isActive
            ? "var(--bg-banner)"
            : "var(--text-secondary)",
      }}
    >
      {isGroup ? (
        <Users className={sizeStyles.icon} />
      ) : initials ? (
        <span>{initials}</span>
      ) : (
        <User className={sizeStyles.icon} />
      )}

      {cleanSrc && (
        <img
          key={cleanSrc}
          ref={imgRef}
          src={cleanSrc}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoadedSrc(cleanSrc)}
          onError={() => {
            setLoadedSrc(null);
            setFailedUrls((prev) => (prev[cleanSrc] ? prev : { ...prev, [cleanSrc]: true }));
            if (cleanSrc === primarySrc) {
              onImageError?.(conversationId, cleanSrc);
            }
          }}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 ${isLoaded ? "opacity-100" : "opacity-0"
            }`}
        />
      )}
    </div>
  );
});
