"use client";

interface VerticalEqualizerProps {
  /** Which side of the thumbnail this vertical equalizer attaches to */
  side: "left" | "right";
  isPlaying: boolean;
  /** Hide below md breakpoint when mobile keeps the thumbnail centered */
  hideOnMobile?: boolean;
}

const BARS = [
  { maxWidth: "w-5", resting: "scale-x-[0.35]", duration: "0.78s", delay: "0.04s" },
  { maxWidth: "w-8", resting: "scale-x-[0.52]", duration: "0.62s", delay: "0.20s" },
  { maxWidth: "w-11", resting: "scale-x-[0.44]", duration: "0.84s", delay: "0.10s" },
  { maxWidth: "w-7", resting: "scale-x-[0.58]", duration: "0.58s", delay: "0.34s" },
  { maxWidth: "w-12", resting: "scale-x-[0.54]", duration: "0.70s", delay: "0.15s" },
  { maxWidth: "w-9", resting: "scale-x-[0.48]", duration: "0.65s", delay: "0.27s" },
  { maxWidth: "w-12", resting: "scale-x-[0.56]", duration: "0.76s", delay: "0.08s" },
  { maxWidth: "w-8", resting: "scale-x-[0.46]", duration: "0.60s", delay: "0.30s" },
  { maxWidth: "w-10", resting: "scale-x-[0.42]", duration: "0.80s", delay: "0.18s" },
  { maxWidth: "w-7", resting: "scale-x-[0.50]", duration: "0.66s", delay: "0.24s" },
  { maxWidth: "w-5", resting: "scale-x-[0.34]", duration: "0.74s", delay: "0.12s" },
] as const;

export function VerticalEqualizer({
  side,
  isPlaying,
  hideOnMobile = false,
}: VerticalEqualizerProps) {
  const isRightEdge = side === "right";

  return (
    <div
      data-vertical-equalizer={side}
      aria-label={
        isPlaying ? "재생 중 세로 이퀄라이저" : "일시정지 세로 이퀄라이저"
      }
      className={[
        "pointer-events-none absolute top-1/2 -translate-y-1/2 flex-col justify-center gap-1.5",
        hideOnMobile ? "hidden md:flex" : "flex",
        isRightEdge
          ? "left-full ml-3 sm:ml-4 items-start"
          : "right-full mr-3 sm:mr-4 items-end",
      ].join(" ")}
    >
      {BARS.map((bar, idx) => (
        <span
          key={idx}
          style={
            isPlaying
              ? {
                  animationDuration: bar.duration,
                  animationDelay: bar.delay,
                }
              : undefined
          }
          className={[
            "block h-[6px] rounded-full bg-[var(--ui-accent)] transition-colors duration-1000 ease-in-out",
            bar.maxWidth,
            isRightEdge ? "origin-left" : "origin-right",
            isPlaying
              ? "eq-bar-x opacity-85"
              : `${bar.resting} opacity-35 transition-transform duration-500`,
          ].join(" ")}
        />
      ))}
    </div>
  );
}
