"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Disc3,
  Link2,
  Loader2,
  Mic2,
  Music,
  Play,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  DISCOVERY_PRESETS,
  KOREA_TOP_100_PRESET,
  type DiscoveryKind,
  type PlaylistPreset,
} from "@/lib/presets";
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  getThumbnailUrl,
  type MoodTheme,
  type Track,
} from "@/lib/youtube";

export interface SmartSearchRequest {
  mode: "artist" | "instrument";
  q: string;
  instrument?: string;
}

const INSTRUMENT_CHIPS = [
  "기타",
  "피아노",
  "드럼",
  "베이스",
  "바이올린",
  "일렉기타",
] as const;

const CUSTOM_INSTRUMENT_KEY = "__custom__";

interface DiscoveryViewProps {
  theme: MoodTheme;
  isLoadingPlaylist: boolean;
  isSearchingSmart: boolean;
  hasActiveTrack: boolean;
  currentTrack: Track;
  isPlaying: boolean;
  onSubmitPlaylistUrl: (rawInput: string) => Promise<boolean>;
  onRunSmartSearch: (req: SmartSearchRequest) => Promise<boolean>;
  onSelectPreset: (preset: PlaylistPreset, startIndex?: number) => void;
  onOpenPlayer: () => void;
}

export function DiscoveryView({
  theme,
  isLoadingPlaylist,
  isSearchingSmart,
  hasActiveTrack,
  currentTrack,
  isPlaying,
  onSubmitPlaylistUrl,
  onRunSmartSearch,
  onSelectPreset,
  onOpenPlayer,
}: DiscoveryViewProps) {
  // Search mode tabs: [재생목록 URL | 상세검색]
  const [searchTab, setSearchTab] = useState<"url" | "detail">("url");

  // URL search state
  const [urlInput, setUrlInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);

  // Detailed search (상세검색: 가수 / 악기) state
  const [detailMode, setDetailMode] = useState<"artist" | "instrument">(
    "artist",
  );
  const [artistInput, setArtistInput] = useState("");
  const [selectedInstrument, setSelectedInstrument] = useState<string>("기타");
  const [customInstrumentInput, setCustomInstrumentInput] = useState("");
  const [songInput, setSongInput] = useState("");
  const [detailError, setDetailError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"all" | DiscoveryKind>("all");

  // Live Korea Top 100 preview tracks (top 5)
  const [top100Tracks, setTop100Tracks] = useState<Track[]>([]);
  const [isLoadingChart, setIsLoadingChart] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(
      `/api/playlist?list=${encodeURIComponent(KOREA_TOP_100_PRESET.listId)}`,
      { cache: "no-store" },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tracks?: Track[] } | null) => {
        if (!active) return;
        if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
          setTop100Tracks(data.tracks.slice(0, 5));
        }
      })
      .catch(() => {
        // gracefully keep fallback CTA
      })
      .finally(() => {
        if (active) setIsLoadingChart(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw || isLoadingPlaylist) return;

    const listId = extractYouTubePlaylistId(raw);
    const videoId = extractYouTubeVideoId(raw);
    if (!listId && !videoId) {
      setInputError(
        "올바른 유튜브 재생목록 링크(list=PL...) 또는 단일 곡 링크를 입력해 주세요.",
      );
      return;
    }

    setInputError(null);
    const ok = await onSubmitPlaylistUrl(raw);
    if (ok) {
      setUrlInput("");
    }
  };

  const handleDetailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSearchingSmart) return;

    if (detailMode === "artist") {
      const artist = artistInput.trim();
      if (!artist) {
        setDetailError("가수명을 입력해 주세요.");
        return;
      }
      setDetailError(null);
      await onRunSmartSearch({ mode: "artist", q: artist });
      return;
    }

    const resolvedInstrument =
      selectedInstrument === CUSTOM_INSTRUMENT_KEY
        ? customInstrumentInput.trim()
        : selectedInstrument;

    if (!resolvedInstrument) {
      setDetailError("악기명을 선택하거나 직접 입력해 주세요.");
      return;
    }

    setDetailError(null);
    await onRunSmartSearch({
      mode: "instrument",
      q: songInput.trim(),
      instrument: resolvedInstrument,
    });
  };

  const filteredPresets =
    activeTab === "all"
      ? DISCOVERY_PRESETS
      : DISCOVERY_PRESETS.filter((p) => p.kind === activeTab);

  // Synced with adaptive UI CSS variables (--ui-fg, --ui-fg-muted, --ui-surface, --ui-border, --ui-accent)
  const secondaryText = "text-[var(--ui-fg-muted)]";
  const cardSurface =
    "bg-[var(--ui-surface)] border-[var(--ui-border)] transition-colors duration-1000";
  const cardHover = "hover:bg-[var(--ui-surface-hover)]";
  const primaryBtn =
    "bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] hover:opacity-90 transition-colors duration-1000";
  const subtlePill =
    "bg-[var(--ui-surface)] text-[var(--ui-fg-muted)] transition-colors duration-1000";
  const inputSurface =
    "bg-[var(--ui-surface)] border-[var(--ui-border)] text-[var(--ui-fg)] placeholder:text-[var(--ui-fg-muted)] focus:border-[var(--ui-accent)] transition-colors duration-1000";

  return (
    <div className="w-full max-w-3xl mx-auto px-5 pt-28 pb-16 sm:px-8 sm:pt-28 sm:pb-20 space-y-10 text-[var(--ui-fg)] transition-colors duration-1000">
      {/* Now Playing Return Banner */}
      {hasActiveTrack && isPlaying && (
        <button
          type="button"
          onClick={onOpenPlayer}
          className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-left cursor-pointer ${cardSurface} ${cardHover}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Disc3 className="h-4 w-4 shrink-0 animate-spin opacity-80" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">
                {currentTrack.title}
              </p>
              <p className={`truncate text-[11px] ${secondaryText}`}>
                {currentTrack.author} · 지금 재생 중
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium opacity-80">
            <span>플레이어로</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      )}

      {/* 1. Hero & [재생목록 URL | 상세검색] */}
      <section className="space-y-5 text-center">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            어떤 음악으로 공간을 채울까요?
          </h1>
          <p className={`text-sm ${secondaryText}`}>
            재생목록 링크를 넣거나 가수·악기 상세검색으로 나만의 큐를 바로
            만들어 보세요.
          </p>
        </div>

        {/* Mode Switcher Tabs: [재생목록 URL | 상세검색] */}
        <div className="flex justify-center">
          <div
            role="tablist"
            aria-label="검색 방식 선택"
            className={`inline-flex items-center gap-1 rounded-full border p-1 ${cardSurface}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "url"}
              onClick={() => setSearchTab("url")}
              className={[
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer",
                searchTab === "url"
                  ? primaryBtn
                  : "opacity-75 hover:opacity-100",
              ].join(" ")}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>재생목록 URL</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchTab === "detail"}
              onClick={() => setSearchTab("detail")}
              className={[
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer",
                searchTab === "detail"
                  ? primaryBtn
                  : "opacity-75 hover:opacity-100",
              ].join(" ")}
            >
              <Search className="h-3.5 w-3.5" />
              <span>상세검색</span>
            </button>
          </div>
        </div>

        {searchTab === "url" ? (
          <form onSubmit={handleUrlSubmit} className="mx-auto max-w-xl space-y-2">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 opacity-55" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="음악/재생목록 링크 입력"
                  aria-label="음악 또는 재생목록 링크 입력"
                  className={`w-full rounded-2xl border py-3 pl-10 pr-4 text-sm outline-none ${inputSurface}`}
                />
              </div>

              <button
                type="submit"
                disabled={isLoadingPlaylist || !urlInput.trim()}
                className={`inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold shadow-lg cursor-pointer active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${primaryBtn}`}
              >
                {isLoadingPlaylist ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>불러오는 중</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>재생하기</span>
                  </>
                )}
              </button>
            </div>

            {inputError && (
              <p
                role="alert"
                className={`text-xs font-medium ${
                  theme.isLight ? "text-rose-600" : "text-rose-300"
                }`}
              >
                {inputError}
              </p>
            )}
          </form>
        ) : (
          /* 상세검색 (가수 / 악기 스마트 재생목록 생성) */
          <form
            onSubmit={handleDetailSubmit}
            className={`mx-auto max-w-xl rounded-2xl border p-4 sm:p-5 text-left space-y-3.5 ${cardSurface}`}
          >
            {/* Sub-mode Toggle: [가수 | 악기] */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDetailMode("artist");
                  setDetailError(null);
                }}
                className={[
                  "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold border cursor-pointer",
                  detailMode === "artist"
                    ? `${primaryBtn} border-transparent`
                    : `${cardSurface} ${cardHover} opacity-80`,
                ].join(" ")}
              >
                <Mic2 className="h-3.5 w-3.5" />
                <span>가수</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDetailMode("instrument");
                  setDetailError(null);
                }}
                className={[
                  "inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold border cursor-pointer",
                  detailMode === "instrument"
                    ? `${primaryBtn} border-transparent`
                    : `${cardSurface} ${cardHover} opacity-80`,
                ].join(" ")}
              >
                <Music className="h-3.5 w-3.5" />
                <span>악기</span>
              </button>
            </div>

            {detailMode === "artist" ? (
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={artistInput}
                    onChange={(e) => {
                      setArtistInput(e.target.value);
                      if (detailError) setDetailError(null);
                    }}
                    placeholder="가수명 입력 (예: 아이유, 유우리)"
                    aria-label="가수명 입력"
                    className={`flex-1 rounded-xl border px-3.5 py-2.5 text-sm outline-none ${inputSurface}`}
                  />
                  <button
                    type="submit"
                    disabled={isSearchingSmart || !artistInput.trim()}
                    className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${primaryBtn}`}
                  >
                    {isSearchingSmart ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>생성 중…</span>
                      </>
                    ) : (
                      <span>노래 목록 만들기</span>
                    )}
                  </button>
                </div>
                <p className={`text-[11px] ${secondaryText}`}>
                  원곡·라이브·커버 유튜버 포함 / 비음악 영상 자동 제외
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {INSTRUMENT_CHIPS.map((inst) => {
                    const active = selectedInstrument === inst;
                    return (
                      <button
                        key={inst}
                        type="button"
                        onClick={() => {
                          setSelectedInstrument(inst);
                          setDetailError(null);
                        }}
                        className={[
                          "rounded-full px-3 py-1 text-xs font-medium cursor-pointer",
                          active
                            ? primaryBtn
                            : `${subtlePill} ${cardHover}`,
                        ].join(" ")}
                      >
                        {inst}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInstrument(CUSTOM_INSTRUMENT_KEY);
                      setDetailError(null);
                    }}
                    className={[
                      "rounded-full px-3 py-1 text-xs font-medium cursor-pointer",
                      selectedInstrument === CUSTOM_INSTRUMENT_KEY
                        ? primaryBtn
                        : `${subtlePill} ${cardHover}`,
                    ].join(" ")}
                  >
                    직접 입력
                  </button>
                </div>

                {selectedInstrument === CUSTOM_INSTRUMENT_KEY && (
                  <input
                    type="text"
                    value={customInstrumentInput}
                    onChange={(e) => {
                      setCustomInstrumentInput(e.target.value);
                      if (detailError) setDetailError(null);
                    }}
                    placeholder="악기명 직접 입력 (예: 첼로, 색소폰)"
                    aria-label="악기명 직접 입력"
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${inputSurface}`}
                  />
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={songInput}
                    onChange={(e) => {
                      setSongInput(e.target.value);
                      if (detailError) setDetailError(null);
                    }}
                    placeholder="곡명 입력 (비우면 선택한 악기의 노래 커버 모음)"
                    aria-label="곡명 입력"
                    className={`flex-1 rounded-xl border px-3.5 py-2.5 text-sm outline-none ${inputSurface}`}
                  />
                  <button
                    type="submit"
                    disabled={
                      isSearchingSmart ||
                      (selectedInstrument === CUSTOM_INSTRUMENT_KEY &&
                        !customInstrumentInput.trim())
                    }
                    className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${primaryBtn}`}
                  >
                    {isSearchingSmart ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>생성 중…</span>
                      </>
                    ) : (
                      <span>커버 목록 만들기</span>
                    )}
                  </button>
                </div>
              </div>
            )}

            {detailError && (
              <p
                role="alert"
                className={`text-xs font-medium ${
                  theme.isLight ? "text-rose-600" : "text-rose-300"
                }`}
              >
                {detailError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* 2. Live Korea Top 100 Chart Section */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 opacity-80" />
            <h2 className="text-sm sm:text-base font-semibold tracking-tight">
              현재 한국 인기곡 Top 100
            </h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${subtlePill}`}
            >
              LIVE
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelectPreset(KOREA_TOP_100_PRESET, 0)}
            disabled={isLoadingPlaylist}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 disabled:opacity-50 ${primaryBtn}`}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>Top 100 전체 재생</span>
          </button>
        </div>

        <div className={`rounded-2xl border p-2.5 sm:p-3 ${cardSurface}`}>
          {isLoadingChart ? (
            <div className="space-y-2 py-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="flex items-center gap-3 rounded-xl px-2.5 py-2 animate-pulse"
                >
                  <span className="w-5 text-center text-xs tabular-nums opacity-40">
                    {n}
                  </span>
                  <div className="h-9 w-12 rounded-md bg-current opacity-10" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-40 rounded bg-current opacity-15" />
                    <div className="h-2.5 w-24 rounded bg-current opacity-10" />
                  </div>
                </div>
              ))}
            </div>
          ) : top100Tracks.length > 0 ? (
            <div className="divide-y divide-current/5">
              {top100Tracks.map((track, idx) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectPreset(KOREA_TOP_100_PRESET, idx)}
                  className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${cardHover}`}
                >
                  <span className="w-5 shrink-0 text-center text-xs font-bold tabular-nums opacity-65">
                    {idx + 1}
                  </span>
                  <div className="h-9 w-12 shrink-0 overflow-hidden rounded-md bg-black/25">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getThumbnailUrl(track.id, "mqdefault")}
                      alt={track.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {track.title}
                    </p>
                    <p className={`truncate text-xs ${secondaryText}`}>
                      {track.author}
                    </p>
                  </div>
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-0 transition-opacity group-hover:opacity-85">
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onSelectPreset(KOREA_TOP_100_PRESET, 0)}
              className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition-colors cursor-pointer ${cardHover}`}
            >
              <div>
                <p className="text-sm font-semibold">
                  {KOREA_TOP_100_PRESET.title}
                </p>
                <p className={`text-xs mt-0.5 ${secondaryText}`}>
                  {KOREA_TOP_100_PRESET.subtitle}
                </p>
              </div>
              <Play className="h-4 w-4 fill-current opacity-80" />
            </button>
          )}
        </div>
      </section>

      {/* 3. Mood & Genre Selection Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 opacity-80" />
            <h2 className="text-sm sm:text-base font-semibold tracking-tight">
              분위기 · 장르별 선택
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="분위기 및 장르 필터"
            className={`inline-flex items-center rounded-full border p-0.5 text-xs ${cardSurface}`}
          >
            {(
              [
                { key: "all", label: "전체" },
                { key: "mood", label: "분위기" },
                { key: "genre", label: "장르" },
              ] as const
            ).map((tab) => {
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.key)}
                  className={[
                    "rounded-full px-3 py-1 font-medium cursor-pointer",
                    isSelected ? primaryBtn : "opacity-70 hover:opacity-100",
                  ].join(" ")}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {filteredPresets.map((preset) => (
            <button
              key={preset.listId}
              type="button"
              disabled={isLoadingPlaylist}
              onClick={() => onSelectPreset(preset, 0)}
              className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left cursor-pointer active:scale-[0.98] disabled:opacity-50 ${cardSurface} ${cardHover}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: preset.toneColor }}
                  className="h-3 w-3 rounded-full ring-2 ring-white/25"
                />
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${subtlePill}`}
                >
                  {preset.kind === "mood" ? "분위기" : "장르"}
                </span>
              </div>

              <div className="mt-4 space-y-1">
                <p className="text-sm font-semibold tracking-tight">
                  {preset.label}
                </p>
                <p
                  className={`line-clamp-2 text-[11px] leading-relaxed ${secondaryText}`}
                >
                  {preset.subtitle}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] font-medium opacity-60 transition-opacity group-hover:opacity-100">
                <span>바로 재생</span>
                <Play className="h-3 w-3 fill-current" />
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
