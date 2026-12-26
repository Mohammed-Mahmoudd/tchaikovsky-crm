"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  useId,
  useSyncExternalStore,
} from "react";
import { Play, Pause, Loader2, Mic, AlertCircle, RotateCcw } from "lucide-react";
import {
  isUnsupportedMediaPlayError,
  probeBrowserAudioSupport,
  resolveInitialVoiceNoteSource,
} from "../utils/voiceNoteAudio";
import { resolveDirectMediaUrl } from "../utils/apiBase";

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

interface VoiceNotePlayerProps {
  url: string;
  fileName?: string;
  isIncoming: boolean;
  channel?: "WA" | "IG" | "FB" | "TT";
}

function formatAudioTime(seconds: number): string {
  if (!seconds || !isFinite(seconds) || isNaN(seconds) || seconds < 0) {
    return "0:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

// Deterministically generate realistic, speech-like waveform bars from the audio URL
function generateWaveformBars(seedStr: string, count = 30): number[] {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash + seedStr.charCodeAt(i)) | 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const pseudo = Math.abs(Math.sin((hash + i * 17) * 0.42));
    const height = Math.round(22 + pseudo * 73);
    bars.push(height);
  }
  return bars;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  url,
  fileName,
  isIncoming,
  channel = "WA",
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const pendingPlayAfterFallbackRef = useRef(false);
  const instanceId = useId();

  const isClient = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [fallbackForUrl, setFallbackForUrl] = useState<string | null>(null);
  const [errorForUrl, setErrorForUrl] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const resolvedUrl = useMemo(() => resolveDirectMediaUrl(url), [url]);

  const sourcePlan = useMemo(
    () => resolveInitialVoiceNoteSource(resolvedUrl, isClient ? probeBrowserAudioSupport : null),
    [resolvedUrl, isClient]
  );

  const isUsingFallback = fallbackForUrl === url && Boolean(sourcePlan.fallbackSrc);
  const hasError = errorForUrl === url;
  const activeSrc = isClient
    ? isUsingFallback
      ? sourcePlan.fallbackSrc || sourcePlan.primarySrc
      : sourcePlan.primarySrc
    : undefined;

  // Generate waveform bars once per audio URL
  const bars = useMemo(() => generateWaveformBars(url || fileName || "audio", 32), [url, fileName]);

  // Coordinate so only 1 voice note plays at any time
  useEffect(() => {
    const handleOtherPlay = (e: Event) => {
      const customEvent = e as CustomEvent<{ id: string }>;
      if (customEvent.detail?.id !== instanceId && isPlaying) {
        audioRef.current?.pause();
        setIsPlaying(false);
      }
    };

    window.addEventListener("crm:voice-note-play", handleOtherPlay);
    return () => {
      window.removeEventListener("crm:voice-note-play", handleOtherPlay);
    };
  }, [isPlaying, instanceId]);

  // Cleanup on unmount or when the audio element remounts
  useEffect(() => {
    const audioEl = audioRef.current;
    return () => {
      audioEl?.pause();
    };
  }, [activeSrc, retryNonce]);

  const togglePlay = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!audioRef.current || hasError || !activeSrc) return;

      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        window.dispatchEvent(
          new CustomEvent("crm:voice-note-play", { detail: { id: instanceId } })
        );
        setIsLoading(true);
        audioRef.current.playbackRate = playbackRate;
        audioRef.current
          .play()
          .then(() => {
            setIsPlaying(true);
            setIsLoading(false);
          })
          .catch((err) => {
            if (
              !isUsingFallback &&
              sourcePlan.fallbackSrc &&
              (isUnsupportedMediaPlayError(err) || Boolean(audioRef.current?.error))
            ) {
              pendingPlayAfterFallbackRef.current = true;
              setFallbackForUrl(url);
              setIsPlaying(false);
              setIsLoading(true);
              return;
            }
            console.warn("Audio playback failed:", err);
            setIsPlaying(false);
            setIsLoading(false);
          });
      }
    },
    [isPlaying, hasError, activeSrc, playbackRate, isUsingFallback, sourcePlan.fallbackSrc, url, instanceId]
  );

  const cycleSpeed = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      const nextSpeed = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
      setPlaybackRate(nextSpeed);
      if (audioRef.current) {
        audioRef.current.playbackRate = nextSpeed;
      }
    },
    [playbackRate]
  );

  const handleSeekFromClientX = useCallback((clientX: number) => {
    if (!waveformRef.current || !audioRef.current) return;
    const rect = waveformRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clickX = clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    const d = audioRef.current.duration;
    if (isFinite(d) && d > 0) {
      const targetTime = pct * d;
      audioRef.current.currentTime = targetTime;
      setCurrentTime(targetTime);
    }
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.pointerType === "mouse") {
        e.preventDefault();
      }
      isDraggingRef.current = true;
      handleSeekFromClientX(e.clientX);

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (isDraggingRef.current) {
          handleSeekFromClientX(moveEvent.clientX);
        }
      };

      const handlePointerEnd = () => {
        isDraggingRef.current = false;
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerEnd);
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
    },
    [handleSeekFromClientX]
  );

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
      const d = audioRef.current.duration;
      if (isFinite(d) && d > 0) {
        setDuration(d);
      }
    }
  };

  const handleCanPlay = () => {
    if (!pendingPlayAfterFallbackRef.current || !audioRef.current) return;
    pendingPlayAfterFallbackRef.current = false;
    audioRef.current.playbackRate = playbackRate;
    audioRef.current
      .play()
      .then(() => {
        setIsPlaying(true);
        setIsLoading(false);
      })
      .catch(() => {
        // Autoplay policy may block deferred play on iOS; keep player ready for one tap
        setIsPlaying(false);
        setIsLoading(false);
      });
  };

  const handleDurationChange = () => {
    if (audioRef.current) {
      const d = audioRef.current.duration;
      if (isFinite(d) && d > 0) {
        setDuration(d);
      }
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
      if ((!isFinite(duration) || duration === 0) && isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
        setDuration(audioRef.current.duration);
      }
      if (isLoading) {
        setIsLoading(false);
      }
    }
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
    }
  };

  const handleError = () => {
    if (!activeSrc) return;
    if (!isUsingFallback && sourcePlan.fallbackSrc) {
      setFallbackForUrl(url);
      setIsPlaying(false);
      if (!pendingPlayAfterFallbackRef.current) {
        setIsLoading(false);
      }
      return;
    }
    pendingPlayAfterFallbackRef.current = false;
    setErrorForUrl(url);
    setIsLoading(false);
    setIsPlaying(false);
  };

  const handleRetry = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      pendingPlayAfterFallbackRef.current = false;
      setErrorForUrl(null);
      setCurrentTime(0);
      setDuration(0);
      setRetryNonce((prev) => prev + 1);
    },
    []
  );

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  // Visual styling tuned for WhatsApp / chat bubbles
  const accentColor =
    channel === "WA"
      ? "#25D366"
      : channel === "IG"
      ? "#E1306C"
      : channel === "TT"
      ? "var(--channel-tt-accent)"
      : "#0066FF";

  const playBtnBg = accentColor;
  const playBtnColor = "#FFFFFF";
  const activeWaveColor = isIncoming ? accentColor : "var(--text-chat-outgoing)";
  const inactiveWaveColor = isIncoming
    ? "rgba(100, 116, 139, 0.28)"
    : "color-mix(in srgb, var(--text-chat-outgoing) 28%, transparent)";

  const textColor = isIncoming ? "var(--text-primary)" : "var(--text-chat-outgoing)";
  const mutedTextColor = isIncoming
    ? "var(--text-secondary)"
    : "color-mix(in srgb, var(--text-chat-outgoing) 72%, transparent)";
  const speedBtnBg = isIncoming
    ? "rgba(0, 0, 0, 0.06)"
    : "color-mix(in srgb, var(--text-chat-outgoing) 12%, transparent)";
  const speedBtnColor = isIncoming ? "var(--text-secondary)" : "var(--text-chat-outgoing)";

  if (hasError) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl text-[12px] max-w-full"
        style={{
          background: isIncoming ? "var(--bg-pill)" : "rgba(255,255,255,0.15)",
          color: textColor,
        }}
      >
        <div className="flex items-center gap-2 min-w-0 opacity-85">
          <AlertCircle className="w-4 h-4 shrink-0" style={{ color: "var(--label-red-text)" }} />
          <span className="truncate">Voice note unavailable</span>
        </div>
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 transition-opacity hover:opacity-80 cursor-pointer"
          style={{
            background: speedBtnBg,
            color: speedBtnColor,
          }}
        >
          <RotateCcw className="w-3 h-3 shrink-0" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex items-center gap-3 py-1 px-0.5 w-full min-w-[200px] sm:min-w-[230px] max-w-[320px] select-none"
    >
      {/* Play / Pause Circular Button */}
      <button
        type="button"
        onClick={togglePlay}
        disabled={isLoading}
        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-xs cursor-pointer hover:opacity-95"
        style={{
          background: playBtnBg,
          color: playBtnColor,
        }}
        title={isPlaying ? "Pause voice note" : "Play voice note"}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Center Waveform & Times */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
        {/* Waveform Scrubber */}
        <div
          ref={waveformRef}
          onPointerDown={handlePointerDown}
          className="h-7 sm:h-6 flex items-center gap-[2px] sm:gap-[2.5px] cursor-pointer relative py-1 touch-none"
          title="Click or drag to seek"
        >
          {bars.map((height, i) => {
            const barPct = (i + 1) / bars.length;
            const isFilled = progress >= barPct;
            return (
              <div
                key={i}
                className="flex-1 rounded-full transition-colors duration-75"
                style={{
                  height: `${height}%`,
                  minHeight: "4px",
                  maxHeight: "22px",
                  background: isFilled ? activeWaveColor : inactiveWaveColor,
                }}
              />
            );
          })}
        </div>

        {/* Bottom Details Row: Time / Duration + Speed Toggle + Mic Icon */}
        <div className="flex items-center justify-between text-[11px] font-medium leading-none">
          <div className="flex items-center gap-1 font-mono tracking-tight text-[11px]">
            <span style={{ color: textColor }}>
              {formatAudioTime(isPlaying || currentTime > 0 ? currentTime : duration)}
            </span>
            {isPlaying && duration > 0 && (
              <span className="opacity-70 text-[10px]" style={{ color: mutedTextColor }}>
                / {formatAudioTime(duration)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Speed Pill Toggle */}
            <button
              type="button"
              onClick={cycleSpeed}
              title="Change playback speed"
              className="text-[10px] font-bold px-1.5 py-0.5 rounded-full transition-opacity hover:opacity-80 cursor-pointer"
              style={{
                background: speedBtnBg,
                color: speedBtnColor,
              }}
            >
              {playbackRate}×
            </button>

            {/* Subtle Mic Indicator */}
            <Mic className="w-3 h-3 opacity-60" style={{ color: textColor }} />
          </div>
        </div>
      </div>

      {/* Hidden Native Audio Element */}
      <audio
        key={`${activeSrc || "init"}-${retryNonce}`}
        ref={audioRef}
        src={activeSrc}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onCanPlay={handleCanPlay}
        onDurationChange={handleDurationChange}
        onEnded={handleEnded}
        onPlay={() => {
          if (audioRef.current) {
            audioRef.current.playbackRate = playbackRate;
          }
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onError={handleError}
      />
    </div>
  );
};

