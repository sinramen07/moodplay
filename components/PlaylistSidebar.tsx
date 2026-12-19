"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  ListMusic,
  Loader2,
  Share2,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { MoodTheme, SavedPlaylist, Track } from "@/lib/youtube";
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  getThumbnailUrl,
} from "@/lib/youtube";

interface PlaylistSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  playlistId: string | null;
  playlistTitle: string;
  tracks: Track[];
  currentIndex: number;
  isPlaying: boolean;
  showEqualizer: boolean;
  isLoadingPlaylist: boolean;
  playlistError: string | null;
  theme: MoodTheme;
  favorites: SavedPlaylist[];
  isCurrentFavorited: boolean;
  onClearPlaylistError: () => void;
  onLoadPlaylistUrl: (rawInput: string) => Promise<boolean>;
  onSelectTrack: (index: number) => void;
  onReorderTracks: (fromIndex: number, toIndex: number) => void;
  onToggleFavorite: () => void;
  onSelectFavorite: (saved: SavedPlaylist) => void;
  onDeleteFavorite: (savedId: string) => void;
}

function MiniEqualizer({ isPlaying }: { isPlaying: boolean }) {
  return (
    <span
      aria-label={isPlaying ? "재생 중" : "일시정지됨"}
      className="inline-flex h-3.5 w-3.5 items-end justify-center gap-[2px]"
    >
      <span
        className={`w-[2.5px] rounded-full bg-current origin-bottom ${
          isPlaying ? "h-full eq-bar-1" : "h-[40%] opacity-70"
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-current origin-bottom ${
          isPlaying ? "h-full eq-bar-2" : "h-[70%] opacity-70"
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full bg-current origin-bottom ${
          isPlaying ? "h-full eq-bar-3" : "h-[35%] opacity-70"
        }`}
      />
    </span>
  );
}

export function PlaylistSidebar({
  isOpen,
  onClose,
  iframeRef,
  playlistId,
  playlistTitle,
  tracks,
  currentIndex,
  isPlaying,
  showEqualizer,
  isLoadingPlaylist,
  playlistError,
  theme,
  favorites,
  isCurrentFavorited,
  onClearPlaylistError,
  onLoadPlaylistUrl,
  onSelectTrack,
  onReorderTracks,
  onToggleFavorite,
  onSelectFavorite,
  onDeleteFavorite,
}: PlaylistSidebarProps) {
  const asideRef = useRef<HTMLElement | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [showFavorites, setShowFavorites] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    index: number;
    position: "above" | "below";
  } | null>(null);
  const [shareStatus, setShareStatus] = useState<
    "idle" | "copied" | "no-list" | "smart-only"
  >("idle");

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (asideRef.current?.contains(target)) return;
      if (
        target instanceof Element &&
        target.closest("[data-sidebar-toggle='true']")
      ) {
        return;
      }
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [isOpen, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw || isLoadingPlaylist) return;

    const extractedListId = extractYouTubePlaylistId(raw);
    const extractedVideoId = extractYouTubeVideoId(raw);
    if (!extractedListId && !extractedVideoId) {
      setLocalError(
        "올바른 유튜브 재생목록(list=...) 또는 단일 곡 링크를 입력해 주세요.",
      );
      return;
    }

    setLocalError(null);
    onClearPlaylistError();

    const success = await onLoadPlaylistUrl(raw);
    if (success) {
      setUrlInput("");
    }
  };

  const handleShare = async () => {
    if (!playlistId) {
      setShareStatus("no-list");
      window.setTimeout(() => setShareStatus("idle"), 2400);
      return;
    }

    if (playlistId.startsWith("smart:")) {
      setShareStatus("smart-only");
      window.setTimeout(() => setShareStatus("idle"), 2600);
      return;
    }

    const shareUrl = `${window.location.origin}${window.location.pathname}?list=${encodeURIComponent(playlistId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus("copied");
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setShareStatus("copied");
    }
    window.setTimeout(() => setShareStatus("idle"), 2000);
  };

  const errorToShow = localError || playlistError;

  const panelGlassClass = theme.isLight
    ? "bg-white/75 text-zinc-900 border-black/10"
    : "bg-black/50 text-white border-white/15";
  const borderClass = "border-[var(--ui-border)]";
  const subtleBgClass = "bg-[var(--ui-surface)]";
  const hoverBgClass = "hover:bg-[var(--ui-surface-hover)]";
  const activeBgClass = "bg-[var(--ui-surface-hover)] ring-1 ring-[var(--ui-border)]";
  const mutedTextClass = "text-[var(--ui-fg-muted)]";
  const primaryBtnClass =
    "bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] hover:opacity-90";

  return (
    <>
      {/* Mobile-only Backdrop (< 768px) */}
      <div
        aria-hidden={!isOpen}
        onClick={onClose}
        className={[
          "fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] transition-opacity duration-300 md:hidden",
          isOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        ].join(" ")}
      />

      {/* Responsive Sidebar (PC: translucent w-80 lg:w-96, Mobile: slide overlay drawer) */}
      <aside
        ref={asideRef}
        aria-label="재생목록 및 미니 플레이어"
        className={[
          "fixed inset-y-0 right-0 z-50 flex h-dvh w-[min(92vw,23rem)] md:w-80 lg:w-96 flex-col border-l backdrop-blur-2xl shadow-2xl",
          "transition-[transform,opacity,background-color,color,border-color] duration-500 ease-out",
          panelGlassClass,
          isOpen
            ? "translate-x-0 opacity-100 pointer-events-auto"
            : "translate-x-full opacity-0 pointer-events-none",
        ].join(" ")}
      >
        {/* Sidebar Header */}
        <div
          className={`flex items-center justify-between px-4 py-3.5 border-b ${borderClass}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="h-4 w-4 shrink-0 opacity-75" />
            <span className="truncate text-sm font-semibold tracking-tight">
              재생목록
            </span>
            <span className={`shrink-0 text-xs tabular-nums ${mutedTextClass}`}>
              {tracks.length}곡
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* Favorite Toggle (Star) */}
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={
                isCurrentFavorited ? "즐겨찾기에서 제거" : "즐겨찾기에 저장"
              }
              title={
                isCurrentFavorited
                  ? "즐겨찾기에서 제거"
                  : "현재 재생목록 즐겨찾기"
              }
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${hoverBgClass}`}
            >
              <Star
                className={`h-4 w-4 transition-colors ${
                  isCurrentFavorited
                    ? "fill-amber-400 text-amber-400"
                    : "opacity-80"
                }`}
              />
            </button>

            {/* Share Button (?list=...) */}
            <button
              type="button"
              onClick={handleShare}
              aria-label="재생목록 링크 공유"
              title="재생목록 링크 복사 (?list=...)"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${hoverBgClass}`}
            >
              {shareStatus === "copied" ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Share2 className="h-4 w-4 opacity-80" />
              )}
            </button>

            {/* Close Sidebar */}
            <button
              type="button"
              onClick={onClose}
              aria-label="사이드바 닫기"
              title="닫기 (Esc)"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${hoverBgClass}`}
            >
              <X className="h-4 w-4 opacity-80" />
            </button>
          </div>
        </div>

        {/* Share Toast Feedback */}
        {shareStatus !== "idle" && (
          <div
            role="status"
            className={`px-4 py-1.5 text-[11px] font-medium border-b ${borderClass} ${subtleBgClass}`}
          >
            {shareStatus === "copied"
              ? "✓ ?list= 공유 주소가 클립보드에 복사되었습니다."
              : shareStatus === "smart-only"
                ? "상세검색 목록은 즐겨찾기(★)로 브라우저에 저장할 수 있습니다."
                : "유튜브 재생목록(list=PL...)을 불러온 뒤 공유할 수 있습니다."}
          </div>
        )}

        {/* Top Area: 16:9 Mini Player + Playlist URL Input + Saved Favorites */}
        <div className={`p-3.5 space-y-3 border-b ${borderClass}`}>
          {/* 16:9 Real YouTube Mini Player Card (never display:none) */}
          <div
            className={`relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow-lg ring-1 ${
              theme.isLight ? "ring-black/10" : "ring-white/15"
            }`}
          >
            <iframe
              ref={iframeRef}
              id="moodplay-yt-player"
              title="YouTube Mini Player"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>

          {/* Playlist URL or Single Video Link Input + Load Button */}
          <form onSubmit={handleSubmit} className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (localError) setLocalError(null);
                  if (playlistError) onClearPlaylistError();
                }}
                placeholder="음악/재생목록 링크 입력"
                aria-label="음악 또는 재생목록 링크 입력"
                className={[
                  "min-w-0 flex-1 rounded-xl px-3 py-2 text-xs outline-none border transition-colors",
                  subtleBgClass,
                  borderClass,
                  "placeholder:text-[var(--ui-fg-muted)] focus:border-[var(--ui-accent)]",
                ].join(" ")}
              />
              <button
                type="submit"
                disabled={isLoadingPlaylist || !urlInput.trim()}
                className={`inline-flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${primaryBtnClass}`}
              >
                {isLoadingPlaylist ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>로딩</span>
                  </>
                ) : (
                  <span>불러오기</span>
                )}
              </button>
            </div>

            {errorToShow ? (
              <p
                role="alert"
                className={`text-[11px] leading-relaxed font-medium ${
                  theme.isLight ? "text-rose-600" : "text-rose-300"
                }`}
              >
                {errorToShow}
              </p>
            ) : (
              <p className={`text-[10px] leading-snug ${mutedTextClass}`}>
                재생목록 URL 또는 단일 곡 링크 입력 (비슷한 곡 자동 생성)
              </p>
            )}
          </form>

          {/* Saved Favorites Toggle & List */}
          <div>
            <button
              type="button"
              onClick={() => setShowFavorites((prev) => !prev)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${subtleBgClass} ${hoverBgClass}`}
            >
              <span className="flex items-center gap-1.5">
                <Bookmark className="h-3.5 w-3.5 opacity-75" />
                <span>저장된 즐겨찾기</span>
                <span className="tabular-nums opacity-65">
                  ({favorites.length})
                </span>
              </span>
              {showFavorites ? (
                <ChevronUp className="h-3.5 w-3.5 opacity-70" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              )}
            </button>

            {showFavorites && (
              <div className="mt-1.5 max-h-36 overflow-y-auto space-y-1 pr-0.5">
                {favorites.length === 0 ? (
                  <p className={`px-2.5 py-2 text-[11px] ${mutedTextClass}`}>
                    상단 별(★) 아이콘을 눌러 현재 재생목록을 저장해 보세요.
                  </p>
                ) : (
                  favorites.map((fav) => (
                    <div
                      key={fav.id}
                      className={`group flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors ${hoverBgClass}`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectFavorite(fav)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="truncate text-xs font-medium">
                          {fav.title}
                        </p>
                        <p
                          className={`text-[10px] tabular-nums ${mutedTextClass}`}
                        >
                          {fav.tracks.length}곡
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFavorite(fav.id)}
                        aria-label={`${fav.title} 즐겨찾기 삭제`}
                        className={`rounded-md p-1 opacity-60 hover:opacity-100 transition-opacity cursor-pointer ${hoverBgClass}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Active Playlist Title Subheader */}
        <div
          className={`flex items-center justify-between px-4 py-2 text-[11px] border-b ${borderClass} ${mutedTextClass}`}
        >
          <span title={playlistTitle} className="truncate font-medium">
            {playlistTitle}
          </span>
          {isLoadingPlaylist && (
            <Loader2 className="ml-2 h-3 w-3 shrink-0 animate-spin opacity-75" />
          )}
        </div>

        {/* Bottom Area: Scrollable Tracklist (Drag-and-Drop Reorderable) */}
        <div
          className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1"
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTarget(null);
            }
          }}
        >
          {tracks.map((track, index) => {
            const isCurrent = index === currentIndex;
            const isDragging = dragIndex === index;
            const showAboveLine =
              dropTarget?.index === index &&
              dropTarget.position === "above" &&
              dragIndex !== null &&
              dragIndex !== index;
            const showBelowLine =
              dropTarget?.index === index &&
              dropTarget.position === "below" &&
              dragIndex !== null &&
              dragIndex !== index;

            return (
              <div
                key={`${track.id}-${index}`}
                draggable={tracks.length > 1}
                onDragStart={(e) => {
                  setDragIndex(index);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(index));
                }}
                onDragOver={(e) => {
                  if (dragIndex === null || dragIndex === index) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position =
                    e.clientY < rect.top + rect.height / 2 ? "above" : "below";
                  if (
                    dropTarget?.index !== index ||
                    dropTarget.position !== position
                  ) {
                    setDropTarget({ index, position });
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex === null) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const position =
                    e.clientY < rect.top + rect.height / 2 ? "above" : "below";

                  let targetIndex = position === "below" ? index + 1 : index;
                  if (dragIndex < targetIndex) {
                    targetIndex -= 1;
                  }
                  const clampedTarget = Math.max(
                    0,
                    Math.min(tracks.length - 1, targetIndex),
                  );

                  if (dragIndex !== clampedTarget) {
                    onReorderTracks(dragIndex, clampedTarget);
                  }
                  setDragIndex(null);
                  setDropTarget(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDropTarget(null);
                }}
                className={[
                  "group relative flex w-full items-center gap-1.5 rounded-xl px-1.5 py-2 transition-all",
                  isCurrent ? activeBgClass : hoverBgClass,
                  isDragging ? "opacity-40 scale-[0.98]" : "",
                  showAboveLine ? "ring-0 border-t-2 border-[var(--ui-accent)]" : "",
                  showBelowLine ? "ring-0 border-b-2 border-[var(--ui-accent)]" : "",
                ].join(" ")}
              >
                {/* Drag Handle */}
                {tracks.length > 1 && (
                  <span
                    aria-hidden="true"
                    title="드래그하여 순서 변경"
                    className="flex h-6 w-4 shrink-0 items-center justify-center cursor-grab active:cursor-grabbing opacity-35 transition-opacity group-hover:opacity-80"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onSelectTrack(index)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                >
                  {/* Track Number or Mini Equalizer */}
                  <span className="flex w-5 shrink-0 items-center justify-center text-[11px] font-medium tabular-nums opacity-70">
                    {isCurrent && showEqualizer ? (
                      <MiniEqualizer isPlaying={isPlaying} />
                    ) : (
                      index + 1
                    )}
                  </span>

                  {/* Small Thumbnail */}
                  <div className="relative h-9 w-12 shrink-0 overflow-hidden rounded-md bg-black/25">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getThumbnailUrl(track.id, "mqdefault")}
                      alt={track.title}
                      loading="lazy"
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  {/* Track Title & Channel Name */}
                  <div className="min-w-0 flex-1">
                    <p
                      title={track.title}
                      className={`truncate text-xs leading-snug ${
                        isCurrent ? "font-semibold" : "font-medium"
                      }`}
                    >
                      {track.title}
                    </p>
                    <p
                      title={track.author}
                      className={`mt-0.5 truncate text-[11px] ${mutedTextClass}`}
                    >
                      {track.author}
                    </p>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
