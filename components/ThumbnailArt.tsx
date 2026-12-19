"use client";

import { useState } from "react";
import type { ThumbnailSize } from "@/lib/settingsStore";
import { getThumbnailUrl } from "@/lib/youtube";

interface ThumbnailArtProps {
  videoId: string;
  title: string;
  isPlaying: boolean;
  isLight: boolean;
  size?: ThumbnailSize;
  compact?: boolean;
  onTogglePlay: () => void;
}

/**
 * Viewport-height-aware sizes so the main player NEVER overflows vertically
 * regardless of thumbnail size ("sm" | "md" | "lg") or screen height.
 */
const SIZE_CLASSES: Record<ThumbnailSize, string> = {
  sm: "w-[min(11rem,23dvh)] sm:w-[min(12.5rem,26dvh)] md:w-[min(13.5rem,28dvh)]",
  md: "w-[min(13.5rem,28dvh)] sm:w-[min(15.5rem,32dvh)] md:w-[min(17.5rem,36dvh)]",
  lg: "w-[min(15.5rem,33dvh)] sm:w-[min(18rem,38dvh)] md:w-[min(20.5rem,42dvh)]",
};

const COMPACT_SIZE_CLASSES: Record<ThumbnailSize, string> = {
  sm: "w-[min(8.5rem,18dvh)] md:w-[min(13rem,28dvh)]",
  md: "w-[min(9.5rem,20dvh)] md:w-[min(16rem,34dvh)]",
  lg: "w-[min(10.5rem,22dvh)] md:w-[min(18.5rem,38dvh)]",
};

export function ThumbnailArt({
  videoId,
  title,
  isPlaying,
  isLight,
  size = "md",
  compact = false,
  onTogglePlay,
}: ThumbnailArtProps) {
  const [useFallback, setUseFallback] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);

  const src = getThumbnailUrl(
    videoId,
    useFallback ? "hqdefault" : "maxresdefault",
  );

  return (
    <button
      type="button"
      onClick={(e) => {
        e.currentTarget.blur();
        onTogglePlay();
      }}
      aria-label={isPlaying ? "일시정지" : "재생"}
      className={[
        "group relative aspect-square rounded-2xl overflow-hidden",
        "shadow-2xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-4",
        "transition-[transform,width] duration-500 ease-out will-change-transform",
        compact ? COMPACT_SIZE_CLASSES[size] : SIZE_CLASSES[size],
        isPlaying ? "scale-100" : "scale-[0.94]",
        isLight
          ? "ring-1 ring-black/10 focus-visible:ring-neutral-900"
          : "ring-1 ring-white/15 focus-visible:ring-white",
      ].join(" ")}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={title}
        draggable={false}
        onLoad={(e) => {
          if (!useFallback && e.currentTarget.naturalWidth <= 120) {
            setUseFallback(true);
            return;
          }
          setImageLoaded(true);
        }}
        onError={() => {
          if (!useFallback) {
            setUseFallback(true);
          } else {
            setImageLoaded(true);
          }
        }}
        className={[
          "h-full w-full object-cover select-none transition-all duration-700 ease-out",
          imageLoaded ? "opacity-100" : "opacity-0",
          useFallback ? "scale-[1.35]" : "scale-100",
        ].join(" ")}
      />

      {/* Subtle tactile sheen on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/10"
      />
    </button>
  );
}
