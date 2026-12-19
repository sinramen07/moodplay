"use client";

import { useMemo, useState } from "react";
import { Check, ExternalLink, Loader2, Pencil, Trash2 } from "lucide-react";
import { hasLrcTimestamps, parseLrcLyrics } from "@/lib/lyrics";

interface LyricsPanelProps {
  videoId: string;
  trackTitle: string;
  cleanTitle: string;
  currentTime: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  customLyrics: string | null;
  isLoading: boolean;
  isEditing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveCustomLyrics: (text: string) => void;
  onDeleteCustomLyrics: () => void;
  onSeekTo: (seconds: number) => void;
}

const VISIBLE_SYNCED_WINDOW = 5;

export function LyricsPanel({
  trackTitle,
  cleanTitle,
  currentTime,
  syncedLyrics,
  plainLyrics,
  customLyrics,
  isLoading,
  isEditing,
  onStartEdit,
  onCancelEdit,
  onSaveCustomLyrics,
  onDeleteCustomLyrics,
  onSeekTo,
}: LyricsPanelProps) {
  // Resolve effective lyrics: user custom lyrics always take priority over API
  const effectiveSource = useMemo(() => {
    if (customLyrics) {
      if (hasLrcTimestamps(customLyrics)) {
        const parsed = parseLrcLyrics(customLyrics);
        if (parsed.length > 0) {
          return {
            kind: "synced" as const,
            isCustom: true,
            lines: parsed,
            plain: null,
          };
        }
      }
      return {
        kind: "plain" as const,
        isCustom: true,
        lines: [],
        plain: customLyrics,
      };
    }

    if (syncedLyrics) {
      const parsed = parseLrcLyrics(syncedLyrics);
      if (parsed.length > 0) {
        return {
          kind: "synced" as const,
          isCustom: false,
          lines: parsed,
          plain: null,
        };
      }
    }

    if (plainLyrics) {
      return {
        kind: "plain" as const,
        isCustom: false,
        lines: [],
        plain: plainLyrics,
      };
    }

    return {
      kind: "empty" as const,
      isCustom: false,
      lines: [],
      plain: null,
    };
  }, [customLyrics, syncedLyrics, plainLyrics]);

  const [draftText, setDraftText] = useState(
    () => customLyrics ?? syncedLyrics ?? plainLyrics ?? "",
  );

  // Compute active line index for LRC synced playback
  const activeLineIndex = useMemo(() => {
    if (
      effectiveSource.kind !== "synced" ||
      effectiveSource.lines.length === 0
    ) {
      return -1;
    }
    const lines = effectiveSource.lines;
    const adjustedTime = currentTime + 0.15;
    let active = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= adjustedTime) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [effectiveSource, currentTime]);

  // Fixed centered window around activeLineIndex (zero scrollbar needed)
  const visibleSyncedWindow = useMemo(() => {
    if (effectiveSource.kind !== "synced") return [];
    const lines = effectiveSource.lines;
    const total = lines.length;
    if (total === 0) return [];

    const center = Math.max(0, activeLineIndex);
    const half = Math.floor(VISIBLE_SYNCED_WINDOW / 2);
    let start = Math.max(0, center - half);
    const end = Math.min(total, start + VISIBLE_SYNCED_WINDOW);
    if (end - start < VISIBLE_SYNCED_WINDOW) {
      start = Math.max(0, end - VISIBLE_SYNCED_WINDOW);
    }

    return lines.slice(start, end).map((line, offset) => ({
      line,
      index: start + offset,
      distance: Math.abs(start + offset - center),
    }));
  }, [effectiveSource, activeLineIndex]);

  const plainPreviewLines = useMemo(() => {
    if (effectiveSource.kind !== "plain" || !effectiveSource.plain) return [];
    return effectiveSource.plain
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 8);
  }, [effectiveSource]);

  const handleOpenEdit = () => {
    setDraftText(customLyrics ?? syncedLyrics ?? plainLyrics ?? "");
    onStartEdit();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftText.trim();
    if (!cleaned) return;
    onSaveCustomLyrics(cleaned);
  };

  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(
    `${cleanTitle || trackTitle} 가사`,
  )}`;

  return (
    <section
      aria-label="가사"
      data-lyrics-panel="open"
      className="group relative flex h-[min(12.5rem,24dvh)] sm:h-[min(14.5rem,27dvh)] md:h-[min(23rem,52dvh)] w-full flex-col justify-center overflow-hidden rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-lyrics-bg)] text-[var(--ui-fg)] shadow-xl backdrop-blur-md transition-colors duration-1000 ease-in-out"
    >
      {/* Hover-only subtle edit/delete icons when custom user lyrics are saved */}
      {effectiveSource.isCustom && !isEditing && (
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={handleOpenEdit}
            aria-label="가사 수정"
            title="내 가사 수정"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-hover)] transition-colors cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 opacity-85" />
          </button>
          <button
            type="button"
            onClick={onDeleteCustomLyrics}
            aria-label="저장된 가사 삭제"
            title="저장된 내 가사 삭제"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-hover)] transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5 opacity-85" />
          </button>
        </div>
      )}

      {/* Body (zero scrolling) */}
      {isEditing ? (
        <form
          onSubmit={handleSave}
          className="flex flex-1 flex-col gap-2.5 p-4 overflow-hidden"
        >
          <textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={`가사를 붙여넣어 주세요.\n[00:12.34] 형식의 LRC 타임스탬프를 넣으면 실시간 싱크 가사로 자동 재생됩니다.`}
            aria-label="직접 가사 입력"
            className="flex-1 resize-none rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 text-xs leading-relaxed text-[var(--ui-fg)] placeholder:text-[var(--ui-fg-muted)] outline-none focus:border-[var(--ui-accent)]"
          />

          <div className="flex items-center justify-between gap-2">
            <a
              href={googleSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] underline underline-offset-2 transition-colors"
            >
              <span>가사 검색하기</span>
              <ExternalLink className="h-3 w-3" />
            </a>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded-lg border border-[var(--ui-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ui-surface)] transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={!draftText.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--ui-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--ui-accent-fg)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                <span>저장</span>
              </button>
            </div>
          </div>
        </form>
      ) : isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-[var(--ui-fg-muted)]">
          <Loader2 className="h-5 w-5 animate-spin opacity-75" />
          <span>가사를 찾는 중…</span>
        </div>
      ) : effectiveSource.kind === "synced" ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-3 sm:px-6 sm:py-4 gap-2 sm:gap-3.5">
          {visibleSyncedWindow.map(({ line, index, distance }) => {
            const isActive = index === activeLineIndex;
            const opacityClass = isActive
              ? "opacity-100"
              : distance === 1
                ? "opacity-55 hover:opacity-85"
                : "opacity-25 hover:opacity-70";
            return (
              <button
                key={`${line.time}-${index}`}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSeekTo(line.time);
                }}
                className={[
                  "block w-full truncate text-center leading-snug cursor-pointer origin-center",
                  "transition-all duration-300 ease-out",
                  opacityClass,
                  isActive
                    ? "text-base sm:text-lg font-semibold text-[var(--ui-fg)] scale-[1.03]"
                    : "text-xs sm:text-sm font-normal text-[var(--ui-fg-muted)]",
                ].join(" ")}
              >
                {line.text}
              </button>
            );
          })}
        </div>
      ) : effectiveSource.kind === "plain" ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-hidden px-6 py-4 gap-2 text-center">
          {plainPreviewLines.map((line, idx) => (
            <p
              key={idx}
              className="w-full truncate text-xs sm:text-sm font-medium leading-relaxed text-[var(--ui-fg)] opacity-85"
            >
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
